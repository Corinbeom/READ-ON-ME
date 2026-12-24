package bookapp.bookappback.operations;

import bookapp.bookappback.book.repository.PopularNaruBookRepository;
import bookapp.bookappback.book.scheduler.PopularRankingSchedule;
import bookapp.bookappback.operations.OperationsAlerts.Alert;
import bookapp.bookappback.operations.OperationsAlerts.Signals;
import bookapp.bookappback.operations.OperationsInsights.GuestTrial;
import bookapp.bookappback.operations.OperationsInsights.Growth;
import bookapp.bookappback.operations.OperationsInsights.Job;
import bookapp.bookappback.operations.OperationsInsights.Joiner;
import bookapp.bookappback.operations.OperationsInsights.Member;
import bookapp.bookappback.operations.OperationsInsights.Overview;
import bookapp.bookappback.operations.OperationsInsights.Quality;
import bookapp.bookappback.operations.OperationsInsights.TrialEvent;
import bookapp.bookappback.operations.OperationsInsights.TrialSource;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Reads the numbers behind the growth, Galpi quality and attention views, and turns them into alerts. */
@Slf4j
@Service
public class OperationsInsightsService {
    static final int COHORT_WEEKS = 8;
    static final int QUALITY_DAYS = 7;
    static final int MISS_LIMIT = 15;
    static final int TRIAL_DAYS = 14;
    static final int TRIAL_CLAIM_DAYS = 30;
    static final int TRIAL_EVENT_LIMIT = 50;
    private static final String OUTCOME = """
            CASE
                WHEN status = 'FAILED' OR result_outcome = 'DEGRADED_EMPTY' THEN 'error'
                WHEN result_outcome = 'NO_MATCH' THEN 'no_match'
                WHEN result_outcome = 'FALLBACK' THEN 'fallback'
                WHEN result_outcome = 'MODEL' THEN 'success'
                WHEN TRIM(result_json) = '[]' THEN 'no_match'
                WHEN result_json IS NOT NULL THEN 'success'
                ELSE 'error'
            END""";

    private final JdbcClient jdbc;
    private final StringRedisTemplate redis;
    private final OperationsAccess access;
    private final PopularNaruBookRepository popularBooks;
    private final RankingModelCheck rankingModel;
    private final long naruDailyLimit;

    public OperationsInsightsService(JdbcClient jdbc, StringRedisTemplate redis, OperationsAccess access,
                                     PopularNaruBookRepository popularBooks, RankingModelCheck rankingModel,
                                     @Value("${library.api.daily-limit:25000}") long naruDailyLimit) {
        this.jdbc = jdbc;
        this.redis = redis;
        this.access = access;
        this.popularBooks = popularBooks;
        this.rankingModel = rankingModel;
        this.naruDailyLimit = naruDailyLimit;
    }

    // "Returned" means any sign of use on day 1..7 after signup: a rotated session token or a Galpi request.
    // Operator accounts are left out so the team's own sign-ups do not inflate the funnel.
    public Growth growth(ZonedDateTime now) {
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
                .list().stream().filter(Objects::nonNull).toList();
        return OperationsInsights.growth(members, now, storageZone, COHORT_WEEKS);
    }

    public Quality quality(ZonedDateTime now) {
        var jobs = finishedJobs(OperationsUserOverviewController.seoulDayStart(now, QUALITY_DAYS - 1));
        return OperationsInsights.quality(jobs, now, ZoneId.systemDefault(), QUALITY_DAYS, MISS_LIMIT);
    }

    // A claim within a day of signing up counts as a signup that came through the trial; operators are left out.
    public GuestTrial guestTrial(ZonedDateTime now) {
        LocalDate today = now.withZoneSameInstant(OperationsInsights.SEOUL).toLocalDate();
        Map<LocalDate, long[]> counts = new HashMap<>();
        jdbc.sql("SELECT trial_date, step, total FROM guest_trial_daily WHERE trial_date >= :since")
                .param("since", today.minusDays(TRIAL_DAYS - 1))
                .query((row, index) -> {
                    long[] day = counts.computeIfAbsent(row.getObject("trial_date", LocalDate.class), key -> new long[2]);
                    day["pick".equals(row.getString("step")) ? 1 : 0] = row.getLong("total");
                    return day;
                }).list();
        ZoneId storageZone = ZoneId.systemDefault();
        long[] claims = new long[2];
        jdbc.sql("""
                SELECT c.user_id, c.created_at AS claimed_at, u.created_at AS joined_at
                FROM guest_trial_claim c JOIN users u ON u.id = c.user_id
                WHERE c.created_at >= :since
                """).param("since", now.minusDays(TRIAL_CLAIM_DAYS).toOffsetDateTime())
                .query((row, index) -> {
                    if (access.adminUserIds().contains(row.getLong("user_id"))) return claims;
                    OffsetDateTime claimed = row.getObject("claimed_at", OffsetDateTime.class);
                    OffsetDateTime joined = row.getObject("joined_at", LocalDateTime.class).atZone(storageZone).toOffsetDateTime();
                    claims[claimed.isAfter(joined.plusDays(1)) ? 1 : 0]++;
                    return claims;
                }).list();
        List<TrialSource> sources = jdbc.sql("""
                SELECT ref,
                       SUM(CASE WHEN step = 'borrowable' THEN total ELSE 0 END) AS borrowable,
                       SUM(CASE WHEN step = 'pick' THEN total ELSE 0 END) AS pick
                FROM guest_trial_ref_daily WHERE trial_date >= :since
                GROUP BY ref ORDER BY borrowable DESC, pick DESC, ref
                """).param("since", today.minusDays(TRIAL_DAYS - 1))
                .query((row, index) -> new TrialSource(row.getString("ref"), row.getLong("borrowable"), row.getLong("pick")))
                .list();
        List<TrialEvent> events = jdbc.sql("""
                SELECT created_at, step, ref, line_count, found_count, borrowable_count, picked_count, pick_status
                FROM guest_trial_event ORDER BY created_at DESC, id DESC LIMIT :limit
                """).param("limit", TRIAL_EVENT_LIMIT)
                .query((row, index) -> new TrialEvent(
                        row.getObject("created_at", OffsetDateTime.class).atZoneSameInstant(OperationsInsights.SEOUL).toOffsetDateTime(),
                        row.getString("step"), row.getString("ref"), row.getInt("line_count"),
                        row.getObject("found_count", Integer.class), row.getObject("borrowable_count", Integer.class),
                        row.getObject("picked_count", Integer.class), row.getString("pick_status")))
                .list();
        return new GuestTrial(OperationsInsights.trialDays(counts, now, TRIAL_DAYS), claims[0], claims[1], sources, events);
    }

    // One period plus the period before it, so the screen can show ▲▼ without a second request.
    public Overview overview(ZonedDateTime now, int days) {
        LocalDate today = now.withZoneSameInstant(OperationsInsights.SEOUL).toLocalDate();
        LocalDate previous = today.minusDays(2L * days - 1);
        ZoneId storageZone = ZoneId.systemDefault();
        Map<LocalDate, long[]> counts = new HashMap<>();
        jdbc.sql("SELECT trial_date, step, total FROM guest_trial_daily WHERE trial_date >= :since")
                .param("since", previous)
                .query((row, index) -> {
                    long[] day = counts.computeIfAbsent(row.getObject("trial_date", LocalDate.class), key -> new long[2]);
                    day["pick".equals(row.getString("step")) ? 1 : 0] = row.getLong("total");
                    return day;
                }).list();
        LocalDateTime since = previous.atStartOfDay(OperationsInsights.SEOUL).withZoneSameInstant(storageZone).toLocalDateTime();
        var joiners = jdbc.sql("""
                SELECT u.id, u.created_at, c.created_at AS claimed_at,
                       (SELECT count(*) FROM user_book_status s WHERE s.user_id = u.id) AS shelf_books,
                       EXISTS (SELECT 1 FROM ai_search_jobs j WHERE j.user_id = u.id) AS used_galpi,
                       (EXISTS (SELECT 1 FROM refresh_tokens r WHERE r.user_id = u.id
                                  AND r.created_at >= u.created_at + INTERVAL '1' DAY
                                  AND r.created_at < u.created_at + INTERVAL '8' DAY)
                        OR EXISTS (SELECT 1 FROM ai_search_jobs j WHERE j.user_id = u.id
                                  AND j.created_at >= u.created_at + INTERVAL '1' DAY
                                  AND j.created_at < u.created_at + INTERVAL '8' DAY)) AS returned
                FROM users u LEFT JOIN guest_trial_claim c ON c.user_id = u.id
                WHERE u.created_at >= :since
                """).param("since", since)
                .query((row, index) -> {
                    if (access.adminUserIds().contains(row.getLong("id"))) return null;
                    LocalDateTime joined = row.getObject("created_at", LocalDateTime.class);
                    OffsetDateTime claimed = row.getObject("claimed_at", OffsetDateTime.class);
                    boolean viaTrial = claimed != null && !claimed.isAfter(joined.atZone(storageZone).toOffsetDateTime().plusDays(1));
                    return new Joiner(joined, row.getLong("shelf_books") >= OperationsInsights.ACTIVATION_SHELF_BOOKS
                            && row.getBoolean("used_galpi"), row.getBoolean("returned"), viaTrial);
                }).list().stream().filter(Objects::nonNull).toList();
        return OperationsInsights.overview(days, counts, joiners, finishedJobs(since), now, storageZone);
    }

    public Attention attention(ZonedDateTime now) {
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
        return new Attention((Long) feedback[0], (OffsetDateTime) feedback[1], naruCallsToday(now), naruDailyLimit,
                library[0], library[1], library[2], library[3]);
    }

    public List<Alert> alerts(ZonedDateTime now) {
        Attention attention = attention(now);
        var recent = finishedJobs(now.minusHours(24).toLocalDateTime());
        long errors = recent.stream().filter(job -> "error".equals(job.outcome())).count();
        var signals = new Signals(recent.size(), errors, OperationsInsights.p95(recent),
                attention.naruCallsToday(), attention.naruDailyLimit(),
                attention.newFeedback(), attention.oldestNewFeedbackAt(),
                OperationsAlerts.latestComplete(growth(now).cohorts()),
                PopularRankingSchedule.overdue(popularBooks.findActiveSnapshots(),
                        now.minusHours(OperationsAlerts.RANKING_GRACE_HOURS)), rankingModel.current());
        return OperationsAlerts.evaluate(signals, now);
    }

    private List<Job> finishedJobs(LocalDateTime since) {
        return jdbc.sql("SELECT created_at, completed_at, source, result_reason, query, " + OUTCOME + " AS outcome "
                        + "FROM ai_search_jobs WHERE status IN ('SUCCEEDED', 'FAILED') AND created_at >= :since")
                .param("since", since)
                .query((row, index) -> new Job(row.getObject("created_at", LocalDateTime.class),
                        row.getObject("completed_at", LocalDateTime.class), row.getString("source"),
                        row.getString("outcome"), row.getString("result_reason"), row.getString("query")))
                .list();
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
