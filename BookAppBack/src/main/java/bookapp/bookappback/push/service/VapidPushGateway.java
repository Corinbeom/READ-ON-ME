package bookapp.bookappback.push.service;

import lombok.extern.slf4j.Slf4j;
import nl.martijndwars.webpush.Encoding;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.security.Security;

/** VAPID 키로 웹 푸시를 보낸다. 키가 없으면 푸시만 끄고 알림함 기록은 계속된다. */
@Slf4j
@Component
public class VapidPushGateway implements PushGateway {

    private final String publicKey;
    private final PushService pushService;

    public VapidPushGateway(@Value("${push.vapid.public-key:}") String publicKey,
                            @Value("${push.vapid.private-key:}") String privateKey,
                            @Value("${push.vapid.subject:}") String subject) {
        PushService service = null;
        if (!publicKey.isBlank() && !privateKey.isBlank() && !subject.isBlank()) {
            try {
                if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
                    Security.addProvider(new BouncyCastleProvider());
                }
                service = new PushService(publicKey, privateKey, subject);
            } catch (Exception failure) {
                log.warn("web_push_disabled reason=invalid_vapid_keys error={}", failure.getClass().getSimpleName());
            }
        } else {
            log.warn("web_push_disabled reason=missing_vapid_keys (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT)");
        }
        this.publicKey = service == null ? "" : publicKey;
        this.pushService = service;
    }

    @Override
    public boolean enabled() {
        return pushService != null;
    }

    @Override
    public String publicKey() {
        return publicKey;
    }

    @Override
    public int send(String endpoint, String p256dh, String auth, byte[] payload) throws Exception {
        var response = pushService.send(new Notification(endpoint, p256dh, auth, payload), Encoding.AES128GCM);
        return response.getStatusLine().getStatusCode();
    }
}
