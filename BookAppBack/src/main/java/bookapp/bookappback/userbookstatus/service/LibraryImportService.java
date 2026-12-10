package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.book.dto.KakaoBookSearchResponse;
import bookapp.bookappback.book.repository.BookRepository;
import bookapp.bookappback.book.service.BookService;
import bookapp.bookappback.book.service.KakaoSearchCacheService;
import bookapp.bookappback.book.util.IsbnNormalizer;
import bookapp.bookappback.user.repository.UserRepository;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.CommitResponse;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportStatus;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.PreviewItem;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.PreviewResponse;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.PreviewSummary;
import bookapp.bookappback.userbookstatus.entity.ReadingStatus;
import bookapp.bookappback.userbookstatus.entity.UserBookStatus;
import bookapp.bookappback.userbookstatus.repository.UserBookStatusRepository;
import bookapp.bookappback.userbookstatus.service.LibraryImportParser.ParsedImport;
import bookapp.bookappback.userbookstatus.service.LibraryImportParser.ParsedLine;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.time.Duration;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
public class LibraryImportService {

    private static final int CONCURRENCY = 5;

    private final KakaoSearchCacheService kakao;
    private final BookService bookService;
    private final UserBookStatusRepository statuses;
    private final UserRepository users;
    private final BookRepository books;
    private final Duration lineTimeout;
    private final Duration totalTimeout;

    @Autowired
    public LibraryImportService(KakaoSearchCacheService kakao, BookService bookService,
                                UserBookStatusRepository statuses, UserRepository users, BookRepository books) {
        this(kakao, bookService, statuses, users, books, Duration.ofSeconds(4), Duration.ofSeconds(20));
    }

    LibraryImportService(KakaoSearchCacheService kakao, BookService bookService, UserBookStatusRepository statuses,
                         UserRepository users, BookRepository books, Duration lineTimeout, Duration totalTimeout) {
        this.kakao = kakao;
        this.bookService = bookService;
        this.statuses = statuses;
        this.users = users;
        this.books = books;
        this.lineTimeout = lineTimeout;
        this.totalTimeout = totalTimeout;
    }

    public Mono<PreviewResponse> preview(Long userId, String text) {
        return preview(LibraryImportParser.parse(text), shelfIsbns(userId));
    }

    /** 가입 전 체험: 서재가 없으니 이미 담은 책 표시 없이 찾기만 한다. */
    public Mono<PreviewResponse> previewGuest(String text, int maxLines) {
        return preview(LibraryImportParser.parse(text, maxLines), Set.of());
    }

    private Mono<PreviewResponse> preview(ParsedImport parsed, Set<String> shelf) {
        List<ParsedLine> lines = parsed.lines();
        PreviewItem[] items = new PreviewItem[lines.size()];
        return Flux.range(0, lines.size())
                .flatMap(index -> lookup(lines.get(index), shelf).map(item -> Map.entry(index, item)), CONCURRENCY)
                .take(totalTimeout)
                .doOnNext(entry -> items[entry.getKey()] = entry.getValue())
                .then(Mono.fromSupplier(() -> {
                    for (int i = 0; i < items.length; i++) {
                        if (items[i] == null) items[i] = LibraryImportMatcher.failed(lines.get(i));
                    }
                    PreviewResponse response = new PreviewResponse(List.of(items), summarize(Arrays.asList(items), parsed));
                    PreviewSummary summary = response.summary();
                    log.info("library_import_preview total={} matched={} ambiguous={} not_found={}",
                            summary.total(), summary.matched(), summary.ambiguous(), summary.notFound());
                    return response;
                }));
    }

    private Mono<PreviewItem> lookup(ParsedLine line, Set<String> shelf) {
        return Mono.fromCallable(() -> kakao.searchBooks(line.title(), 1, LibraryImportMatcher.SCAN, "accuracy", "title"))
                .subscribeOn(Schedulers.boundedElastic())
                .timeout(lineTimeout)
                .map((KakaoBookSearchResponse response) -> LibraryImportMatcher.classify(line, response.getDocuments(), shelf))
                .onErrorResume(error -> {
                    log.warn("library_import_lookup_failed reason={}", error.getClass().getSimpleName());
                    return Mono.just(LibraryImportMatcher.failed(line));
                });
    }

    private static PreviewSummary summarize(List<PreviewItem> items, ParsedImport parsed) {
        Map<ImportStatus, Long> counts = items.stream()
                .collect(Collectors.groupingBy(PreviewItem::status, Collectors.counting()));
        Function<ImportStatus, Integer> count = status -> counts.getOrDefault(status, 0L).intValue();
        return new PreviewSummary(items.size(), count.apply(ImportStatus.MATCHED), count.apply(ImportStatus.AMBIGUOUS),
                count.apply(ImportStatus.NOT_FOUND), count.apply(ImportStatus.ALREADY_IN_LIBRARY),
                count.apply(ImportStatus.LOOKUP_FAILED), parsed.droppedDuplicates(), parsed.droppedEmpty());
    }

    // 책마다 따로 저장해 한 권의 실패가 나머지를 되돌리지 않게 한다(트랜잭션은 저장소·resolveSelectedIsbn 단위).
    public CommitResponse commit(Long userId, List<String> rawIsbns) {
        Set<String> isbns = new LinkedHashSet<>();
        int invalid = 0;
        for (String raw : rawIsbns) {
            try {
                isbns.add(IsbnNormalizer.toIsbn13(raw));
            } catch (IllegalArgumentException malformed) {
                invalid++;
            }
        }
        Set<String> shelf = shelfIsbns(userId);
        int added = 0;
        int skipped = 0;
        for (String isbn : isbns) {
            if (shelf.contains(isbn)) {
                skipped++;
                continue;
            }
            try {
                Long bookId = bookService.resolveSelectedIsbn(isbn);
                if (statuses.findByUserIdAndBookId(userId, bookId).isPresent()) {
                    skipped++;
                    continue;
                }
                UserBookStatus entry = new UserBookStatus();
                entry.setUser(users.getReferenceById(userId));
                entry.setBook(books.getReferenceById(bookId));
                entry.setStatus(ReadingStatus.TO_READ);
                statuses.save(entry);
                added++;
            } catch (RuntimeException failure) {
                log.warn("library_import_commit_item_failed reason={}", failure.getClass().getSimpleName());
                invalid++;
            }
        }
        log.info("library_import_commit added={} skipped={} invalid={}", added, skipped, invalid);
        return new CommitResponse(added, skipped, invalid);
    }

    private Set<String> shelfIsbns(Long userId) {
        return statuses.findShelfEditions(userId).stream()
                .map(UserBookStatusRepository.ShelfEdition::getIsbn)
                .collect(Collectors.toSet());
    }
}
