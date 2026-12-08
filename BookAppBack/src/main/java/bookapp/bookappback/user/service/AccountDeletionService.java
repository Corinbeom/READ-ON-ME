package bookapp.bookappback.user.service;

import bookapp.bookappback.common.exception.UserExceptions;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Deletes a member and everything tied to their account in one transaction.
 * Every child table is cleared explicitly (not left to ON DELETE CASCADE) so the order is visible and the
 * same code works on the test schema. Kept on purpose: the operator access log (1 year, see V19) and
 * recommendation ratings, which hold no user id once the 24-hour Galpi job is gone.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AccountDeletionService {

    private final JdbcClient jdbc;
    private final PasswordEncoder passwordEncoder;

    @Transactional
    public void delete(Long userId, String password) {
        String stored = jdbc.sql("SELECT password FROM users WHERE id = :id").param("id", userId)
                .query((row, index) -> new String[] {row.getString("password")}).optional()
                .orElseThrow(() -> new UserExceptions.UserNotFoundException(userId))[0];
        // Email accounts confirm with their password; Kakao accounts have none and confirm by being signed in.
        if (stored != null && (password == null || !passwordEncoder.matches(password, stored))) {
            throw new UserExceptions.PasswordMismatchException();
        }

        String ownReviews = "SELECT id FROM book_review WHERE user_id = :id";
        jdbc.sql("DELETE FROM notifications WHERE receiver_id = :id OR review_id IN (" + ownReviews + ")")
                .param("id", userId).update();
        jdbc.sql("UPDATE notifications SET sender_id = NULL WHERE sender_id = :id").param("id", userId).update();
        jdbc.sql("""
                UPDATE book_review SET like_count = GREATEST(like_count - 1, 0)
                WHERE id IN (SELECT review_id FROM review_like WHERE user_id = :id)
                """).param("id", userId).update();
        jdbc.sql("DELETE FROM review_like WHERE user_id = :id OR review_id IN (" + ownReviews + ")")
                .param("id", userId).update();
        jdbc.sql("DELETE FROM book_review WHERE user_id = :id").param("id", userId).update();
        for (String table : new String[] {"user_book_status", "ai_search_jobs", "library_watch",
                "web_push_subscription", "refresh_tokens", "signup_attribution"}) {
            jdbc.sql("DELETE FROM " + table + " WHERE user_id = :id").param("id", userId).update();
        }
        jdbc.sql("DELETE FROM users WHERE id = :id").param("id", userId).update();
        log.info("account_deleted user_id={}", userId);
    }
}
