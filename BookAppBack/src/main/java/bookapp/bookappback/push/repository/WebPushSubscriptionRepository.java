package bookapp.bookappback.push.repository;

import bookapp.bookappback.push.entity.WebPushSubscription;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface WebPushSubscriptionRepository extends JpaRepository<WebPushSubscription, Long> {
    Optional<WebPushSubscription> findByEndpoint(String endpoint);

    List<WebPushSubscription> findByUserId(Long userId);

    long deleteByUserIdAndEndpoint(Long userId, String endpoint);
}
