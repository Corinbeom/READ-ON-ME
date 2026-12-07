package bookapp.bookappback.operations;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.operations.OperationsInsights.Growth;
import bookapp.bookappback.operations.OperationsInsights.Job;
import bookapp.bookappback.operations.OperationsInsights.Member;
import bookapp.bookappback.operations.OperationsInsights.Quality;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;

@Slf4j
@RestController
@RequestMapping("/api/operations")
public class OperationsInsightsController {
    static final int COHORT_WEEKS = 8;
    static final int QUALITY_DAYS = 7;
    static final int MISS_LIMIT = 15;

    private final JdbcClient jdbc;
    private final StringRedisTemplate redis;
    private final OperationsAccess access;
    private final long naruDailyLimit;

    public OperationsInsightsController(JdbcClient jdbc, StringRedisTemplate redis, OperationsAccess access,
                                        @Value("${library.api.daily-limit:25000}") long naruDailyLimit) {
        this.jdbc = jdbc;
        this.redis = redis;
        this.access = access;
        this.naruDailyLimit = naruDailyLimit;
    }

    // "Returned" means any sign of use on day 1..7 after signup: a rotated session token or a Galpi request.
    // Operator accounts are left out so the team's own sign-ups do not inflate the funnel.
    @GetMapping("/growth")
    public ApiResponse<Growth> growth() {
        ZonedDateTime now = ZonedDateTime.now();
        ZoneId storageZone = ZoneId.systemDefault();
        LocalDateTime since = OperationsInsights.weekStart(now.withZoneSameInstant(OperationsInsights.SEOUL).toLocalDate())
                .minusWeeks(COHORT_WEEKS - 1).atStartOfDay(OperationsInsights.SEOUL)
                .withZoneSameInstant(storageZone).toLocalDateTime();
        var members = jdbc.sql("""
                SELECT u.id, u.created_at, a.ref,
                       (SELECT count(*) FROM user_book_status s WHERE s.user_id = u.id) AS shelf_books,
                       EXISTS (SELECT 1 FROM ai_search_jobs j WHERE j.user_id = u.id) AS used_galpi,
                       (EXISTS (SELECT 1 FROM refresh_tokens r WHERE r.user_id = u.id
                                  AND r.created_at >= u.created_at + INTERVAL '1' DAY
                                  AND r.created_at < u.created_at + INTERVAL '8' DAY)
                        OR EXISTS (SELECT 1 FROM ai_search_jobs j WHERE j.user_id = u.id
                                  AND j.created_at >= u.created_at + INTERVAL '1' DAY
                                  AND j.created_at < u.created_at + INTERVAL '8' DAY)) AS returned
                FROM users u LEFT JOIN signup_attribution a ON a.user_id = u.id
                WHERE u.created_at >= :since
                """).param("since", since)
                .query((row, index) -> access.adminUserIds().contains(row.getLong("id")) ? null
                        : new Member(row.getObject("created_at", LocalDateTime.class), row.getString("ref"),
                        row.getLong("shelf_books"), row.getBoolean("used_galpi"), row.getBoolean("returned")))
                .list().stream().filter(java.util.Objects::nonNull).toList();
        return new ApiResponse<>(true, "성장 지표 조회 완료",
                OperationsInsights.growth(members, now, storageZone, COHORT_WEEKS));
    }

    @GetMapping("/galpi-quality")
    public ApiResponse<Quality> galpiQuality() {
        ZonedDateTime now = ZonedDateTime.now();
        ZoneId storageZone = ZoneId.systemDefault();
        var jobs = jdbc.sql("""
                SELECT created_at, completed_at, source, result_reason, query,
                       CASE
                           WHEN status = 'FAILED' OR result_outcome = 'DEGRADED_EMPTY' THEN 'error'
                           WHEN result_outcome = 'NO_MATCH' THEN 'no_match'
                           WHEN result_outcome = 'FALLBACK' THEN 'fallback'
                           WHEN result_outcome = 'MODEL' THEN 'success'
                           WHEN TRIM(result_json) = '[]' THEN 'no_match'
                           WHEN result_json IS NOT NULL THEN 'success'
                           ELSE 'error'
                       END AS outcome
                FROM ai_search_jobs
                WHERE status IN ('SUCCEEDED', 'FAILED') AND created_at >= :since
                """).param("since", OperationsUserOverviewController.seoulDayStart(now, QUALITY_DAYS - 1))
                .query((row, index) -> new Job(row.getObject("created_at", LocalDateTime.class),
                        row.getObject("completed_at", LocalDateTime.class), row.getString("source"),
                        row.getString("outcome"), row.getString("result_reason"), row.getString("query")))
                .list();
        return new ApiResponse<>(true, "갈피 품질 조회 완료",
                OperationsInsights.quality(jobs, now, storageZone, QUALITY_DAYS, MISS_LIMIT));
    }

    @GetMapping("/attention")
    public ApiResponse<Attention> attention() {
        ZonedDateTime now = ZonedDateTime.now();
        ZoneId storageZone = ZoneId.systemDefault();
        LocalDateTime week = now.minusDays(7).toLocalDateTime();
        var feedback = jdbc.sql("""
                SELECT count(*) AS waiting, min(created_at) AS oldest FROM beta_feedback WHERE status = 'NEW'
                """).query((row, index) -> new Object[] {row.getLong("waiting"), row.getObject("oldest", OffsetDateTime.class)})
                .single();
        var library = jdbc.sql("""
                SELECT (SELECT count(*) FROM library_watch WHERE notified_at IS NULL) AS waiting_watches,
                       (SELECT count(*) FROM notifications WHERE type = 'LIBRARY_AVAILABLE' AND created_at >= :week) AS alerts_sent,
                       (SELECT count(*) FROM notifications WHERE type = 'LIBRARY_AVAILABLE' AND created_at >= :week
                          AND opened_from_push_at IS NOT NULL) AS alerts_opened,
                       (SELECT count(DISTINCT user_id) FROM web_push_subscription) AS push_users
                """).param("week", week)
                .query((row, index) -> new long[] {row.getLong("waiting_watches"), row.getLong("alerts_sent"),
                        row.getLong("alerts_opened"), row.getLong("push_users")})
                .single();
        return new ApiResponse<>(true, "운영 점검 항목 조회 완료", new Attention(
                (Long) feedback[0], (OffsetDateTime) feedback[1],
                naruCallsToday(now), naruDailyLimit,
                library[0], library[1], library[2], library[3]));
    }

    private Long naruCallsToday(ZonedDateTime now) {
        String key = "lib:calls:" + now.withZoneSameInstant(OperationsInsights.SEOUL).toLocalDate()
                .format(DateTimeFormatter.BASIC_ISO_DATE);
        try {
            String value = redis.opsForValue().get(key);
            return value == null ? 0L : Long.parseLong(value);
        } catch (RuntimeException failure) {
            log.warn("operations_naru_usage_unavailable reason={}", failure.getClass().getSimpleName());
            return null;
        }
    }

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record Attention(long newFeedback, @JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime oldestNewFeedbackAt,
                            Long naruCallsToday, long naruDailyLimit,
                            long waitingWatches, long libraryAlertsLastWeek, long libraryAlertsOpenedLastWeek,
                            long pushUsers) {}
}
