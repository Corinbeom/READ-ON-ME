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
    public void count(LocalDate day, String step) {
        if (increment(day, step) > 0) return;
        int inserted = jdbc.sql("INSERT INTO guest_trial_daily (trial_date, step, total) VALUES (:day, :step, 1) ON CONFLICT DO NOTHING")
                .param("day", day).param("step", step).update();
        if (inserted == 0) increment(day, step);
    }

    public void claim(long userId) {
        jdbc.sql("INSERT INTO guest_trial_claim (user_id) VALUES (:userId) ON CONFLICT DO NOTHING")
                .param("userId", userId).update();
    }

    private int increment(LocalDate day, String step) {
        return jdbc.sql("UPDATE guest_trial_daily SET total = total + 1 WHERE trial_date = :day AND step = :step")
                .param("day", day).param("step", step).update();
    }
}
