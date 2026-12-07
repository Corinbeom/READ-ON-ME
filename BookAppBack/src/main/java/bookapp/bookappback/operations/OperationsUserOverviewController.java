package bookapp.bookappback.operations;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.common.exception.AppException;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import lombok.RequiredArgsConstructor;
import bookapp.bookappback.security.UserDetailsImpl;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/operations/users")
public class OperationsUserOverviewController {
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int PAGE_SIZE = 30;
    private static final int RECENT_BOOKS = 5;
    private static final int RECENT_REQUESTS = 10;
    private final JdbcClient jdbc;
    private final OperationsAccessLog accessLog;

    @GetMapping
    public ApiResponse<UserOverview> overview() {
        ZonedDateTime now = ZonedDateTime.now();
        UserOverview overview = jdbc.sql("""
                WITH accounts AS (
                    SELECT count(*) AS total_users,
                           count(CASE WHEN created_at >= :today AND created_at <= :now THEN 1 END) AS joined_today,
                           count(CASE WHEN created_at >= :week AND created_at <= :now THEN 1 END) AS joined_last_seven_days,
                           count(CASE WHEN kakao_id IS NULL THEN 1 END) AS email_accounts,
                           count(kakao_id) AS kakao_accounts,
                           count(CASE WHEN last_seen_at >= :today THEN 1 END) AS active_today,
                           count(CASE WHEN last_seen_at >= :week THEN 1 END) AS active_last_seven_days,
                           count(CASE WHEN last_seen_at >= :month THEN 1 END) AS active_last_thirty_days
                    FROM users
                ), shelf AS (
                    SELECT count(DISTINCT user_id) AS shelf_users,
                           count(CASE WHEN status = 'TO_READ' THEN 1 END) AS to_read_books,
                           count(CASE WHEN status = 'READING' THEN 1 END) AS reading_books,
                           count(CASE WHEN status = 'COMPLETED' THEN 1 END) AS completed_books
                    FROM user_book_status
                ), galpi AS (
                    SELECT count(DISTINCT user_id) AS galpi_users_last_day
                    FROM ai_search_jobs
                    WHERE created_at >= :lastDay AND created_at <= :now
                )
                SELECT accounts.*, shelf.*, galpi.*
                FROM accounts CROSS JOIN shelf CROSS JOIN galpi
                """)
                .param("today", seoulDayStart(now, 0))
                .param("week", seoulDayStart(now, 6))
                .param("month", seoulDayStart(now, 29))
                .param("lastDay", now.minusHours(24).toLocalDateTime())
                .param("now", now.toLocalDateTime())
                .query(UserOverview.class).single();
        return new ApiResponse<>(true, "유저 현황 조회 완료", overview);
    }

    @GetMapping("/list")
    public ApiResponse<UserPage> list(@RequestParam(name = "before_id", defaultValue = "9223372036854775807") long beforeId) {
        if (beforeId <= 0) throw new IllegalArgumentException("유저 목록 조회 위치가 올바르지 않습니다.");
        ZoneId storageZone = ZoneId.systemDefault();
        var rows = jdbc.sql("""
                SELECT id, nickname, created_at, last_seen_at, kakao_id IS NOT NULL AS kakao_account
                FROM users
                WHERE id < :beforeId
                ORDER BY id DESC
                LIMIT :limit
                """).param("beforeId", beforeId).param("limit", PAGE_SIZE + 1)
                .query((row, index) -> new UserItem(row.getLong("id"), row.getString("nickname"),
                        row.getObject("created_at", LocalDateTime.class).atZone(storageZone).toOffsetDateTime(),
                        row.getBoolean("kakao_account") ? "KAKAO" : "EMAIL",
                        zoned(row.getObject("last_seen_at", LocalDateTime.class), storageZone))).list();
        UserPage page = rows.size() <= PAGE_SIZE ? new UserPage(rows, null)
                : new UserPage(rows.subList(0, PAGE_SIZE), rows.get(PAGE_SIZE - 1).id());
        return new ApiResponse<>(true, "유저 목록 조회 완료", page);
    }

    // One member at a glance for support questions: no email, Kakao id or birth year, and no question text or book titles
    // until the operator states a reason (see reveal). Every look is logged.
    @GetMapping("/{id}")
    public ApiResponse<UserDetail> detail(@PathVariable long id, @AuthenticationPrincipal UserDetailsImpl principal) {
        ZoneId storageZone = ZoneId.systemDefault();
        var profile = jdbc.sql("""
                SELECT u.id, u.nickname, u.created_at, u.last_seen_at, u.kakao_id IS NOT NULL AS kakao_account,
                       u.library_name, a.ref,
                       (SELECT count(*) FROM web_push_subscription p WHERE p.user_id = u.id) AS push_devices,
                       (SELECT count(CASE WHEN s.status = 'TO_READ' THEN 1 END) FROM user_book_status s WHERE s.user_id = u.id) AS to_read,
                       (SELECT count(CASE WHEN s.status = 'READING' THEN 1 END) FROM user_book_status s WHERE s.user_id = u.id) AS reading,
                       (SELECT count(CASE WHEN s.status = 'COMPLETED' THEN 1 END) FROM user_book_status s WHERE s.user_id = u.id) AS completed,
                       (SELECT count(*) FROM ai_search_jobs j WHERE j.user_id = u.id) AS galpi_requests,
                       (SELECT count(*) FROM library_watch w WHERE w.user_id = u.id AND w.notified_at IS NULL) AS watching,
                       (SELECT count(*) FROM notifications n WHERE n.receiver_id = u.id AND n.type = 'LIBRARY_AVAILABLE') AS library_alerts,
                       (SELECT count(*) FROM notifications n WHERE n.receiver_id = u.id AND n.type = 'LIBRARY_AVAILABLE'
                          AND n.opened_from_push_at IS NOT NULL) AS library_alerts_opened
                FROM users u LEFT JOIN signup_attribution a ON a.user_id = u.id
                WHERE u.id = :id
                """).param("id", id)
                .query((row, index) -> new Profile(row.getLong("id"), row.getString("nickname"),
                        row.getBoolean("kakao_account") ? "KAKAO" : "EMAIL",
                        zoned(row.getObject("created_at", LocalDateTime.class), storageZone),
                        zoned(row.getObject("last_seen_at", LocalDateTime.class), storageZone),
                        row.getString("ref"), row.getString("library_name"), row.getLong("push_devices"),
                        new Shelf(row.getLong("to_read"), row.getLong("reading"), row.getLong("completed")),
                        row.getLong("galpi_requests"),
                        new Library(row.getLong("watching"), row.getLong("library_alerts"), row.getLong("library_alerts_opened"))))
                .optional()
                .orElseThrow(() -> new AppException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "해당 회원을 찾을 수 없어요."));
        accessLog.viewedDetail(principal.getUser().getId(), id);
        var requests = requests(id, storageZone).stream()
                .map(request -> new GalpiRequest(request.createdAt(), request.source(), null, request.outcome(),
                        request.reason(), request.rating())).toList();
        return new ApiResponse<>(true, "회원 상세 조회 완료", new UserDetail(profile, requests));
    }

    // Question text and shelf titles can reveal health, beliefs or family matters, so they open only with a logged reason.
    @PostMapping("/{id}/reveal")
    public ApiResponse<Revealed> reveal(@PathVariable long id, @Valid @RequestBody RevealRequest request,
                                        @AuthenticationPrincipal UserDetailsImpl principal) {
        boolean exists = jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE id = :id)").param("id", id).query(Boolean.class).single();
        if (!exists) throw new AppException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "해당 회원을 찾을 수 없어요.");
        accessLog.revealed(principal.getUser().getId(), id, request.reason());
        ZoneId storageZone = ZoneId.systemDefault();
        var books = jdbc.sql("""
                SELECT b.title, s.status, s.updated_at
                FROM user_book_status s JOIN books b ON b.id = s.book_id
                WHERE s.user_id = :id
                ORDER BY s.updated_at DESC NULLS LAST, s.id DESC
                LIMIT :limit
                """).param("id", id).param("limit", RECENT_BOOKS)
                .query((row, index) -> new RecentBook(row.getString("title"), row.getString("status"),
                        zoned(row.getObject("updated_at", LocalDateTime.class), storageZone))).list();
        return new ApiResponse<>(true, "회원 기록 열람 완료", new Revealed(books, requests(id, storageZone)));
    }

    private List<GalpiRequest> requests(long id, ZoneId storageZone) {
        return jdbc.sql("""
                SELECT j.created_at, j.source, j.query, j.result_reason,
                       CASE
                           WHEN j.status IN ('QUEUED', 'RUNNING') THEN 'pending'
                           WHEN j.status = 'FAILED' OR j.result_outcome = 'DEGRADED_EMPTY' THEN 'error'
                           WHEN j.result_outcome = 'NO_MATCH' OR TRIM(j.result_json) = '[]' THEN 'no_match'
                           WHEN j.result_outcome = 'FALLBACK' THEN 'fallback'
                           WHEN j.result_json IS NOT NULL THEN 'success'
                           ELSE 'error'
                       END AS outcome,
                       (SELECT max(f.rating) FROM recommendation_feedback f WHERE f.job_id = j.id) AS rating
                FROM ai_search_jobs j
                WHERE j.user_id = :id
                ORDER BY j.created_at DESC
                LIMIT :limit
                """).param("id", id).param("limit", RECENT_REQUESTS)
                .query((row, index) -> new GalpiRequest(zoned(row.getObject("created_at", LocalDateTime.class), storageZone),
                        row.getString("source"), row.getString("query"), row.getString("outcome"),
                        row.getString("result_reason"), (Integer) row.getObject("rating", Integer.class))).list();
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, HttpMessageNotReadableException.class})
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public void malformedRequest() {}

    private static OffsetDateTime zoned(LocalDateTime stored, ZoneId storageZone) {
        return stored == null ? null : stored.atZone(storageZone).toOffsetDateTime();
    }

    static LocalDateTime seoulDayStart(ZonedDateTime now, int daysAgo) {
        return now.withZoneSameInstant(SEOUL).toLocalDate().minusDays(daysAgo)
                .atStartOfDay(SEOUL).withZoneSameInstant(now.getZone()).toLocalDateTime();
    }

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record UserOverview(long totalUsers, long joinedToday, long joinedLastSevenDays,
                               long emailAccounts, long kakaoAccounts, long shelfUsers,
                               long toReadBooks, long readingBooks, long completedBooks, long galpiUsersLastDay,
                               long activeToday, long activeLastSevenDays, long activeLastThirtyDays) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record UserItem(long id, String nickname, @JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime joinedAt,
                           String provider, @JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime lastSeenAt) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record UserPage(List<UserItem> items, Long nextBeforeId) {}

    public record Shelf(long toRead, long reading, long completed) {}

    public record Library(long watching, long alerts, long alertsOpened) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record Profile(long id, String nickname, String provider,
                          @JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime joinedAt,
                          @JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime lastSeenAt,
                          String ref, String libraryName, long pushDevices, Shelf shelf, long galpiRequests, Library library) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record RecentBook(String title, String status, @JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime updatedAt) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record GalpiRequest(@JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime createdAt, String source, String query,
                               String outcome, String reason, Integer rating) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record UserDetail(Profile profile, List<GalpiRequest> galpiRequests) {}

    public record RevealRequest(@NotBlank @Pattern(regexp = "SUPPORT|BUG|QUALITY") String reason) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    public record Revealed(List<RecentBook> recentBooks, List<GalpiRequest> galpiRequests) {}
}
