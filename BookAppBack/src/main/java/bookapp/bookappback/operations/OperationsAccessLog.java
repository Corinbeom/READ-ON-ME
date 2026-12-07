package bookapp.bookappback.operations;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.Set;

/** Records each look at one member's data, so personal records are only read for a stated reason and that can be checked later. */
@Component
@RequiredArgsConstructor
public class OperationsAccessLog {
    static final Set<String> REASONS = Set.of("SUPPORT", "BUG", "QUALITY");

    private final JdbcClient jdbc;

    void viewedDetail(long operatorId, long targetUserId) {
        insert(operatorId, targetUserId, "VIEW_DETAIL", null);
    }

    void revealed(long operatorId, long targetUserId, String reason) {
        insert(operatorId, targetUserId, "REVEAL", reason);
    }

    private void insert(long operatorId, long targetUserId, String action, String reason) {
        jdbc.sql("""
                INSERT INTO operations_access_log (operator_id, target_user_id, action, reason)
                VALUES (:operator, :target, :action, :reason)
                """).param("operator", operatorId).param("target", targetUserId)
                .param("action", action).param("reason", reason).update();
    }
}
