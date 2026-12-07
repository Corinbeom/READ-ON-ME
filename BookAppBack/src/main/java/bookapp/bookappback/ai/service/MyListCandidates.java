package bookapp.bookappback.ai.service;

import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.book.service.BookService;
import bookapp.bookappback.userbookstatus.entity.ReadingStatus;
import bookapp.bookappback.userbookstatus.repository.UserBookStatusRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.util.Arrays;
import java.util.List;

/** 갈피가 고를 후보로 사용자의 '읽고 싶은 책'을 최근 담은 순서로 읽는다. 책 소개는 싣지 않는다. */
@Slf4j
@Service
@RequiredArgsConstructor
public class MyListCandidates {

    static final int LIMIT = 50;
    private static final int CONCURRENCY = 5;

    private final UserBookStatusRepository statuses;
    private final BookService books;

    public record ListBook(String isbn13, String title, List<String> authors) {}

    public Mono<List<ListBook>> load(Long userId) {
        return Mono.fromCallable(() -> statuses.findRecentBooks(userId, ReadingStatus.TO_READ, PageRequest.of(0, LIMIT)))
                .subscribeOn(Schedulers.boundedElastic())
                .flatMapMany(Flux::fromIterable)
                .flatMapSequential(book -> Mono.fromCallable(() -> describe(book))
                        .subscribeOn(Schedulers.boundedElastic())
                        .onErrorResume(error -> {
                            log.warn("my_list_book_unavailable reason={}", error.getClass().getSimpleName());
                            return Mono.empty();
                        }), CONCURRENCY)
                .collectList();
    }

    private ListBook describe(Book stored) {
        Book book = stored.getTitle() == null ? books.forDisplay(stored) : stored;
        String title = book.getTitle() == null ? "" : book.getTitle().strip();
        // forDisplay는 카탈로그 조회에 실패하면 ISBN을 제목 자리에 넣는다.
        if (title.isEmpty() || title.equals(stored.getIsbn13())) return null;
        List<String> authors = book.getAuthors() == null ? List.of() : Arrays.stream(book.getAuthors().split(","))
                .map(String::strip).filter(author -> !author.isEmpty()).limit(20).map(author -> clip(author, 100)).toList();
        return new ListBook(stored.getIsbn13(), clip(title, 300), authors);
    }

    private static String clip(String value, int max) {
        return value.codePointCount(0, value.length()) <= max ? value
                : value.substring(0, value.offsetByCodePoints(0, max));
    }
}
