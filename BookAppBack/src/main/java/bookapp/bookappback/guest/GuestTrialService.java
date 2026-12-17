package bookapp.bookappback.guest;

import bookapp.bookappback.ai.service.AiSearchCapacity;
import bookapp.bookappback.ai.service.AiSearchService;
import bookapp.bookappback.ai.service.GalpiAvailability;
import bookapp.bookappback.ai.service.MyListCandidates;
import bookapp.bookappback.common.exception.AppException;
import bookapp.bookappback.common.exception.GuestTrialExceptions;
import bookapp.bookappback.guest.GuestTrialDtos.BorrowableRequest;
import bookapp.bookappback.guest.GuestTrialDtos.BorrowableResponse;
import bookapp.bookappback.guest.GuestTrialDtos.GuestBook;
import bookapp.bookappback.guest.GuestTrialDtos.PickRequest;
import bookapp.bookappback.guest.GuestTrialDtos.PickResponse;
import bookapp.bookappback.library.service.LibraryLookupService;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportBook;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportStatus;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.PreviewItem;
import bookapp.bookappback.userbookstatus.service.LibraryImportService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 가입 전 체험: 붙여넣은 목록을 고른 도서관의 대출 여부와 맞춰 보고, 갈피가 그중 두 권을 고른다.
 * 계정이 없으니 아무것도 저장하지 않고, 갈피 호출은 IP·전체 하루 횟수와 동시 실행 자리로 막는다.
 */
@Slf4j
@Service
public class GuestTrialService {

    static final int MAX_LINES = 20;
    static final long DAILY_PICKS_PER_SUBJECT = 5;
    private static final int AVAILABILITY_CONCURRENCY = 4;
    private static final DateTimeFormatter DAY = DateTimeFormatter.BASIC_ISO_DATE;

    private final LibraryImportService imports;
    private final LibraryLookupService lookup;
    private final AiSearchService galpi;
    private final AiSearchCapacity capacity;
    private final GalpiAvailability availability;
    private final StringRedisTemplate redis;
    private final GuestTrialLog trialLog;
    private final long dailyPicksTotal;
    Clock clock = Clock.system(LibraryLookupService.SEOUL);

    public GuestTrialService(LibraryImportService imports, LibraryLookupService lookup, AiSearchService galpi,
                             AiSearchCapacity capacity, GalpiAvailability availability, StringRedisTemplate redis, GuestTrialLog trialLog,
                             @Value("${guest.trial.daily-picks:300}") long dailyPicksTotal) {
        this.imports = imports;
        this.lookup = lookup;
        this.galpi = galpi;
        this.capacity = capacity;
        this.availability = availability;
        this.redis = redis;
        this.trialLog = trialLog;
        this.dailyPicksTotal = dailyPicksTotal;
    }

    public Mono<BorrowableResponse> borrowable(BorrowableRequest request) {
        String asOf = LocalDate.now(clock).minusDays(1).toString();
        return imports.previewGuest(request.text(), MAX_LINES).flatMap(preview -> {
            List<String> missing = new ArrayList<>();
            List<Map.Entry<PreviewItem, ImportBook>> found = new ArrayList<>();
            for (PreviewItem item : preview.items()) {
                ImportBook book = chosen(item);
                if (book == null) missing.add(item.line());
                else found.add(Map.entry(item, book));
            }
            return Flux.fromIterable(found)
                    .flatMapSequential(entry -> lookup.availability(request.libCode(), request.libName(), entry.getValue().isbn13())
                            .map(held -> new GuestBook(entry.getKey().line(), entry.getValue().isbn13(), entry.getValue().title(),
                                    entry.getValue().authors(), entry.getValue().thumbnail(),
                                    entry.getKey().status() == ImportStatus.MATCHED,
                                    held.hasBook(), held.loanAvailable(), held.status())), AVAILABILITY_CONCURRENCY)
                    .collectList()
                    .flatMap(books -> {
                        long borrowable = books.stream().filter(book -> Boolean.TRUE.equals(book.loanAvailable())).count();
                        log.info("guest_trial_borrowable lines={} found={} borrowable={}", preview.items().size(), books.size(), borrowable);
                        return counted(GuestTrialLog.Event.borrowable(request.ref(), preview.items().size(), books.size(), (int) borrowable),
                                new BorrowableResponse(request.libName(), asOf, books, missing));
                    });
        });
    }

    private static ImportBook chosen(PreviewItem item) {
        if (item.status() == ImportStatus.MATCHED) return item.match();
        if (item.status() == ImportStatus.AMBIGUOUS && !item.candidates().isEmpty()) return item.candidates().get(0);
        return null;
    }

    /** 자리·횟수 확인은 호출한 요청 스레드에서 끝내고, 갈피 응답만 비동기로 기다린다. */
    public Mono<PickResponse> pick(PickRequest request, String subject) {
        availability.requireAvailable();
        if (!capacity.tryAcquire()) throw new GuestTrialExceptions.GalpiBusyException();
        AtomicBoolean released = new AtomicBoolean();
        Runnable release = () -> {
            if (released.compareAndSet(false, true)) capacity.release();
        };
        try {
            consumeDailyPick(subject);
        } catch (RuntimeException rejected) {
            release.run();
            throw rejected;
        }
        Map<String, MyListCandidates.ListBook> books = new LinkedHashMap<>();
        request.books().forEach(book -> books.putIfAbsent(book.isbn13(), new MyListCandidates.ListBook(book.isbn13(),
                book.title().strip(), book.authors() == null ? List.of() : book.authors())));
        String requestId = UUID.randomUUID().toString();
        return galpi.pickFromList(request.query().strip(), List.copyOf(books.values()), requestId)
                .flatMap(picked -> {
                    List<Object> mine = picked.books().stream().map(GuestTrialService::fromList).toList();
                    log.info("guest_trial_pick request_id={} books_in={} picked={} status={}", requestId, books.size(),
                            mine.size(), picked.status());
                    return counted(GuestTrialLog.Event.pick(request.ref(), books.size(), mine.size(), picked.status()),
                            new PickResponse(mine, picked.status(), picked.reasonCode()));
                })
                .onErrorMap(failure -> !(failure instanceof AppException), failure -> {
                    log.warn("guest_trial_pick_failed request_id={} error={}", requestId, failure.getClass().getSimpleName());
                    if (failure instanceof WebClientResponseException upstream && upstream.getStatusCode().value() == 503) {
                        return new AppException(HttpStatus.SERVICE_UNAVAILABLE, GalpiAvailability.MAINTENANCE,
                                "갈피의 추천 도서를 정비하고 있어요");
                    }
                    return new GuestTrialExceptions.PickFailedException();
                })
                // 결과·오류를 내보내기 전에 자리를 돌려준다(doFinally는 구독자가 결과를 받은 뒤에 돈다).
                .doOnNext(result -> release.run())
                .doOnError(failure -> release.run())
                .doFinally(signal -> release.run());
    }

    private static Object fromList(Object book) {
        if (!(book instanceof Map<?, ?> fields)) return book;
        var copy = new LinkedHashMap<Object, Object>(fields);
        copy.put("origin", "MY_LIST");
        return copy;
    }

    private void consumeDailyPick(String subject) {
        String day = LocalDate.now(clock).format(DAY);
        long mine = increment("guest:pick:" + subject + ":" + day, Duration.ofDays(1));
        long all = increment("guest:pick:all:" + day, Duration.ofDays(1));
        if (mine > DAILY_PICKS_PER_SUBJECT || all > dailyPicksTotal) {
            if (all == dailyPicksTotal + 1) log.warn("guest_trial_daily_cap_reached day={} cap={}", day, dailyPicksTotal);
            throw new GuestTrialExceptions.DailyLimitException();
        }
    }

    /** 체험 단계별 하루 횟수와 이번 체험 한 줄을 DB에 남긴다(블로킹이라 응답 스레드에서 비켜 둔다). 실패해도 체험은 막지 않는다. */
    private <T> Mono<T> counted(GuestTrialLog.Event event, T value) {
        return Mono.fromCallable(() -> {
                    trialLog.count(LocalDate.now(clock), event.step(), event.ref());
                    trialLog.record(OffsetDateTime.now(clock), event);
                    return value;
                })
                .subscribeOn(Schedulers.boundedElastic())
                .onErrorResume(failure -> {
                    log.warn("guest_trial_count_failed step={} error={}", event.step(), failure.getClass().getSimpleName());
                    return Mono.just(value);
                });
    }

    private long increment(String key, Duration ttl) {
        Long value = redis.opsForValue().increment(key);
        if (value != null && value == 1) redis.expire(key, ttl);
        return value == null ? 0 : value;
    }
}
