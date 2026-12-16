package bookapp.bookappback.guest;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.LocalDate;

/** 가입 전 체험의 날짜별 횟수와, 체험 목록을 서재로 옮긴 계정을 남긴다. 체험 내용 자체는 남기지 않는다. */
@Component
@RequiredArgsConstructor
public class GuestTrialLog {
    private final JdbcClient jdbc;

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
