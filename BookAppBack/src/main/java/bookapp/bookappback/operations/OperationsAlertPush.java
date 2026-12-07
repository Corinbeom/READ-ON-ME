package bookapp.bookappback.operations;

import bookapp.bookappback.operations.OperationsAlerts.Alert;
import bookapp.bookappback.push.service.WebPushService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

/** Every morning (KST) sends the operators one push when the dashboard has something to look at; silent days send nothing. */
@Slf4j
@Component
public class OperationsAlertPush {
    static final String URL = "/operations";

    public record Report(boolean ran, int alerts, int pushesOk, int pushesGone) {}

    private final OperationsInsightsService insights;
    private final OperationsAccess access;
    private final WebPushService push;
    private final StringRedisTemplate redis;
    private final boolean enabled;
    Clock clock = Clock.system(OperationsInsights.SEOUL);

    public OperationsAlertPush(OperationsInsightsService insights, OperationsAccess access, WebPushService push,
                               StringRedisTemplate redis, @Value("${app.operations.alert-push.enabled:true}") boolean enabled) {
        this.insights = insights;
        this.access = access;
        this.push = push;
        this.redis = redis;
        this.enabled = enabled;
    }

    @Scheduled(cron = "${app.operations.alert-push.cron:0 0 9 * * *}", zone = "Asia/Seoul")
    public void daily() {
        if (!enabled || access.adminUserIds().isEmpty()) return;
        try {
            Report report = runOnce();
            if (report.ran()) {
                log.info("operations_alert_push alerts={} pushes_ok={} pushes_gone={}",
                        report.alerts(), report.pushesOk(), report.pushesGone());
            }
        } catch (RuntimeException failure) {
            log.warn("operations_alert_push_failed error={}", failure.getClass().getSimpleName());
        }
    }

    Report runOnce() {
        ZonedDateTime now = ZonedDateTime.now(clock);
        // Several instances or a restart on the same morning must not page the operators twice.
        String lock = "ops:alerts:push:" + now.toLocalDate().format(DateTimeFormatter.BASIC_ISO_DATE);
        if (!Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(lock, "1", Duration.ofHours(23)))) {
            return new Report(false, 0, 0, 0);
        }
        List<Alert> alerts = insights.alerts(now);
        if (alerts.isEmpty()) return new Report(true, 0, 0, 0);
        String[] message = OperationsAlerts.pushMessage(alerts);
        int ok = 0;
        int gone = 0;
        for (Long operator : access.adminUserIds()) {
            var delivery = push.deliver(operator, 0, message[0], message[1], URL);
            ok += delivery.ok();
            gone += delivery.gone();
        }
        return new Report(true, alerts.size(), ok, gone);
    }

    /** Lets an operator check, from the dashboard, that this device really receives operations pushes. */
    public WebPushService.Delivery test(long operatorId) {
        return push.deliver(operatorId, 0, "Read On Me 운영 · 알림 확인",
                "이 기기에서 운영 알림을 받을 수 있어요. 확인할 것이 생긴 날 아침 9시에 알려드려요.", URL);
    }
}
