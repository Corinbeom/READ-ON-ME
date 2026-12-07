package bookapp.bookappback.user.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.ZoneId;

/** Records the last day a member used the app. One conditional write per member per Seoul day keeps it cheap at scale. */
@Component
@RequiredArgsConstructor
public class UserActivity {
    static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private final JdbcClient jdbc;

    /** Returns true only when this call wrote, i.e. the first activity of the member's Seoul day. */
    public boolean touch(Long userId, LocalDateTime now) {
        if (userId == null) return false;
        return jdbc.sql("""
                UPDATE users SET last_seen_at = :now
                WHERE id = :id AND (last_seen_at IS NULL OR last_seen_at < :dayStart)
                """)
                .param("now", now).param("id", userId).param("dayStart", seoulDayStart(now))
                .update() > 0;
    }

    static LocalDateTime seoulDayStart(LocalDateTime storedNow) {
        ZoneId storage = ZoneId.systemDefault();
        return storedNow.atZone(storage).withZoneSameInstant(SEOUL).toLocalDate()
                .atStartOfDay(SEOUL).withZoneSameInstant(storage).toLocalDateTime();
    }
}
