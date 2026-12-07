package bookapp.bookappback.library.scheduler;

import bookapp.bookappback.library.dto.LibraryAvailability;
import bookapp.bookappback.library.service.LibraryLookupService;
import bookapp.bookappback.library.service.LibraryWatchRunner;
import bookapp.bookappback.push.service.WebPushService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 매일 08:00(KST) 감시 중인 책의 대출 가능 여부를 확인하고, 대출 중 → 가능으로 바뀐 책을 알린다. */
@Slf4j
@Component
public class LibraryWatchScheduler {

    public record Report(boolean ran, int pairs, int checked, int transitions, int pushesOk, int pushesGone, boolean quotaStopped) {
        static Report skipped() {
            return new Report(false, 0, 0, 0, 0, 0, false);
        }
    }

    private final LibraryWatchRunner runner;
    private final LibraryLookupService lookup;
    private final WebPushService push;
    private final StringRedisTemplate redis;
    private final boolean enabled;
    Clock clock = Clock.system(LibraryLookupService.SEOUL);

    public LibraryWatchScheduler(LibraryWatchRunner runner, LibraryLookupService lookup, WebPushService push,
                                 StringRedisTemplate redis, @Value("${library.watch.enabled:true}") boolean enabled) {
        this.runner = runner;
        this.lookup = lookup;
        this.push = push;
        this.redis = redis;
        this.enabled = enabled;
    }

    @Scheduled(cron = "${library.watch.cron:0 0 8 * * *}", zone = "Asia/Seoul")
    public void daily() {
        if (!enabled) {
            return;
        }
        runOnce().subscribe(
                report -> {
                    if (report.ran()) {
                        log.info("library_watch_run pairs={} calls={} transitions={} pushes_ok={} pushes_gone={} quota_stopped={}",
                                report.pairs(), report.checked(), report.transitions(), report.pushesOk(),
                                report.pushesGone(), report.quotaStopped());
                    }
                },
                failure -> log.warn("library_watch_run_failed error={}", failure.getClass().getSimpleName()));
    }

    public Mono<Report> runOnce() {
        LocalDate today = LocalDate.now(clock);
        // 인스턴스가 여럿이거나 같은 날 다시 불려도 하루 한 번만 돈다.
        return blocking(() -> Boolean.TRUE.equals(redis.opsForValue()
                        .setIfAbsent("lib:watch:run:" + today.format(DateTimeFormatter.BASIC_ISO_DATE), "1", Duration.ofHours(23))))
                .flatMap(locked -> locked ? check(today) : Mono.just(Report.skipped()));
    }

    private Mono<Report> check(LocalDate today) {
        return blocking(runner::pairs).flatMap(pairs -> Flux.fromIterable(pairs)
                .flatMap(pair -> lookup.availability(pair.libCode(), pair.libName(), pair.isbn13())
                        .map(result -> Map.entry(pair, result)), 4)
                .collectList()
                .flatMap(results -> {
                    Map<LibraryWatchRunner.Pair, LibraryAvailability> byPair = new HashMap<>();
                    results.forEach(entry -> byPair.put(entry.getKey(), entry.getValue()));
                    int checked = (int) results.stream().filter(entry -> "OK".equals(entry.getValue().status())).count();
                    boolean quotaStopped = results.stream().anyMatch(entry -> "QUOTA_EXHAUSTED".equals(entry.getValue().status()));
                    return blocking(() -> runner.apply(byPair, today, LocalDateTime.now(clock)))
                            .flatMap(pending -> deliver(pending).map(delivered -> new Report(true, pairs.size(), checked,
                                    pending.size(), delivered[0], delivered[1], quotaStopped)));
                }));
    }

    private Mono<int[]> deliver(List<LibraryWatchRunner.Pending> pending) {
        return Flux.fromIterable(pending)
                .concatMap(item -> blocking(() -> push.deliver(item.userId(), item.notificationId(), item.title(), item.body(), item.url())))
                .reduce(new int[]{0, 0}, (sum, delivery) -> new int[]{sum[0] + delivery.ok(), sum[1] + delivery.gone()});
    }

    private interface Blocking<T> {
        T get() throws Exception;
    }

    private static <T> Mono<T> blocking(Blocking<T> call) {
        return Mono.fromCallable(call::get).subscribeOn(Schedulers.boundedElastic());
    }
}
