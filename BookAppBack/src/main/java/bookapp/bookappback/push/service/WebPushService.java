package bookapp.bookappback.push.service;

import bookapp.bookappback.common.exception.UserExceptions;
import bookapp.bookappback.push.entity.WebPushSubscription;
import bookapp.bookappback.push.repository.WebPushSubscriptionRepository;
import bookapp.bookappback.user.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class WebPushService {

    public record Delivery(int ok, int gone) {}

    private final WebPushSubscriptionRepository subscriptions;
    private final UserRepository users;
    private final PushGateway gateway;
    private final ObjectMapper objectMapper;

    public String publicKey() {
        return gateway.publicKey();
    }

    @Transactional
    public void subscribe(Long userId, String endpoint, String p256dh, String auth) {
        var user = users.findById(userId).orElseThrow(() -> new UserExceptions.UserNotFoundException(userId));
        subscriptions.findByEndpoint(endpoint).ifPresentOrElse(
                existing -> existing.reassign(user, p256dh, auth),
                () -> subscriptions.save(new WebPushSubscription(user, endpoint, p256dh, auth)));
    }

    @Transactional
    public void unsubscribe(Long userId, String endpoint) {
        subscriptions.deleteByUserIdAndEndpoint(userId, endpoint);
    }

    /**
     * 사용자의 모든 구독에 한 번씩 보낸다. 404·410은 만료된 구독이라 지우고, 그 밖의 실패는 다시 보내지 않는다
     * (알림함에는 이미 남아 있다).
     */
    @Transactional
    public Delivery deliver(Long userId, long notificationId, String title, String body, String url) {
        if (!gateway.enabled()) {
            return new Delivery(0, 0);
        }
        byte[] payload;
        try {
            payload = objectMapper.writeValueAsBytes(Map.of("nid", notificationId, "title", title, "body", body, "url", url));
        } catch (Exception failure) {
            throw new IllegalStateException(failure);
        }
        int ok = 0;
        int gone = 0;
        for (WebPushSubscription subscription : subscriptions.findByUserId(userId)) {
            try {
                int status = gateway.send(subscription.getEndpoint(), subscription.getP256dh(), subscription.getAuth(), payload);
                if (status >= 200 && status < 300) {
                    subscription.delivered(LocalDateTime.now());
                    ok++;
                } else if (status == 404 || status == 410) {
                    subscriptions.delete(subscription);
                    gone++;
                } else {
                    log.warn("web_push_failed subscription={} status={}", subscription.getId(), status);
                }
            } catch (Exception failure) {
                log.warn("web_push_failed subscription={} error={}", subscription.getId(), failure.getClass().getSimpleName());
            }
        }
        return new Delivery(ok, gone);
    }
}
