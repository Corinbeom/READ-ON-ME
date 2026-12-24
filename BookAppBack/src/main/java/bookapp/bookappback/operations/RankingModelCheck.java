package bookapp.bookappback.operations;

import bookapp.bookappback.ai.service.AiSearchService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import reactor.core.scheduler.Schedulers;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;

/** Asks the AI server every three hours whether Claude Sonnet still answers, because Gemini takes over silently when it does not. */
@Slf4j
@Component
public class RankingModelCheck {
    static final String KEY = "ops:ranking-model:failure";
    static final Duration KEEP = Duration.ofHours(12);

    /** Checks failed in a row, the latest reason and when the first of them happened. */
    record Failure(String reason, int count, Instant since) {
        /** The account owner has to act: retrying does not fix a rejected request or a missing key. */
        boolean rejected() {
            return "NOT_CONFIGURED".equals(reason) || reason.startsWith("HTTP_4") && !"HTTP_429".equals(reason);
        }

        String store() {
            return reason + "|" + count + "|" + since;
        }

        static Failure parse(String stored) {
            String[] parts = stored == null ? new String[0] : stored.split("\\|");
            if (parts.length != 3) return null;
            try {
                return new Failure(parts[0], Integer.parseInt(parts[1]), Instant.parse(parts[2]));
            } catch (NumberFormatException | DateTimeParseException broken) {
                return null;
            }
        }
    }

    private final AiSearchService ai;
    private final StringRedisTemplate redis;
    Clock clock = Clock.systemUTC();

    public RankingModelCheck(AiSearchService ai, StringRedisTemplate redis) {
        this.ai = ai;
        this.redis = redis;
    }

    // 배포 직후 약 6분은 서버가 느려 정상인 모델도 시간 초과로 보이므로 15분 뒤에 시작한다.
    @Scheduled(initialDelay = 900_000, fixedDelay = 10_800_000)
    public void check() {
        ai.rankingModelStatus().publishOn(Schedulers.boundedElastic()).subscribe(this::record,
                error -> log.warn("ranking_model_check_unavailable error={}", error.getClass().getSimpleName()));
    }

    void record(String status) {
        try {
            if ("OK".equals(status)) {
                redis.delete(KEY);
                return;
            }
            Failure before = Failure.parse(redis.opsForValue().get(KEY));
            Failure now = new Failure(status, before == null ? 1 : before.count() + 1,
                    before == null ? clock.instant() : before.since());
            redis.opsForValue().set(KEY, now.store(), KEEP);
            log.warn("ranking_model_check_failed reason={} count={}", now.reason(), now.count());
        } catch (RuntimeException failure) {
            log.warn("ranking_model_check_not_stored error={}", failure.getClass().getSimpleName());
        }
    }

    Failure current() {
        try {
            return Failure.parse(redis.opsForValue().get(KEY));
        } catch (RuntimeException failure) {
            log.warn("operations_ranking_model_unavailable reason={}", failure.getClass().getSimpleName());
            return null;
        }
    }
}
