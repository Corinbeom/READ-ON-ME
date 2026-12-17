package bookapp.bookappback.guest;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/** 가입 전 체험의 날짜별 횟수, 체험 한 번의 단계별 숫자, 체험 목록을 서재로 옮긴 계정을 남긴다. 체험 내용 자체는 남기지 않는다. */
@Component
@RequiredArgsConstructor
public class GuestTrialLog {
    static final int EVENT_KEEP_DAYS = 30;
    private final JdbcClient jdbc;

    /** lines: 붙여넣은 줄 수(대출 확인) 또는 갈피에 넘긴 책 수(고르기). 고르기에는 found·borrowable이 없다. */
    public record Event(String step, String ref, int lines, Integer found, Integer borrowable, Integer picked, String status) {
        static Event borrowable(String ref, int lines, int found, int borrowable) {
            return new Event("borrowable", ref, lines, found, borrowable, null, null);
        }

        static Event pick(String ref, int booksIn, int picked, String status) {
            return new Event("pick", ref, booksIn, null, null, picked, status);
        }
    }

    public void record(OffsetDateTime at, Event event) {
        jdbc.sql("""
                INSERT INTO guest_trial_event (created_at, step, ref, line_count, found_count, borrowable_count, picked_count, pick_status)
                VALUES (:at, :step, :ref, :lines, :found, :borrowable, :picked, :status)
                """)
                .param("at", at).param("step", event.step()).param("ref", event.ref()).param("lines", event.lines())
                .param("found", event.found()).param("borrowable", event.borrowable()).param("picked", event.picked())
                .param("status", event.status() == null ? null : event.status().substring(0, Math.min(32, event.status().length())))
                .update();
        jdbc.sql("DELETE FROM guest_trial_event WHERE created_at < :cutoff").param("cutoff", at.minusDays(EVENT_KEEP_DAYS)).update();
    }

    /** H2(테스트)와 PostgreSQL 모두에서 돌도록 ON CONFLICT DO UPDATE 대신 갱신 → 없으면 넣기 → 경합이면 다시 갱신. */
    public void count(LocalDate day, String step, String ref) {
        bump("guest_trial_daily", "", day, step, null);
        if (ref != null) bump("guest_trial_ref_daily", " AND ref = :ref", day, step, ref);
    }

    private void bump(String table, String refClause, LocalDate day, String step, String ref) {
        if (increment(table, refClause, day, step, ref) > 0) return;
        String columns = ref == null ? "trial_date, step, total" : "trial_date, step, ref, total";
        String values = ref == null ? ":day, :step, 1" : ":day, :step, :ref, 1";
        var insert = jdbc.sql("INSERT INTO " + table + " (" + columns + ") VALUES (" + values + ") ON CONFLICT DO NOTHING")
                .param("day", day).param("step", step);
        if (ref != null) insert = insert.param("ref", ref);
        if (insert.update() == 0) increment(table, refClause, day, step, ref);
    }

    public void claim(long userId) {
        jdbc.sql("INSERT INTO guest_trial_claim (user_id) VALUES (:userId) ON CONFLICT DO NOTHING")
                .param("userId", userId).update();
    }

    private int increment(String table, String refClause, LocalDate day, String step, String ref) {
        var update = jdbc.sql("UPDATE " + table + " SET total = total + 1 WHERE trial_date = :day AND step = :step" + refClause)
                .param("day", day).param("step", step);
        if (ref != null) update = update.param("ref", ref);
        return update.update();
    }
}
