package bookapp.bookappback.operations;

import bookapp.bookappback.operations.OperationsAlerts.Alert;
import bookapp.bookappback.push.service.WebPushService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OperationsAlertPushTest {
    private final OperationsInsightsService insights = mock(OperationsInsightsService.class);
    private final WebPushService push = mock(WebPushService.class);
    private final StringRedisTemplate redis = mock(StringRedisTemplate.class);
    @SuppressWarnings("unchecked")
    private final ValueOperations<String, String> values = mock(ValueOperations.class);
    private OperationsAlertPush job;

    @BeforeEach
    void setUp() {
        when(redis.opsForValue()).thenReturn(values);
        when(push.deliver(anyLong(), anyLong(), anyString(), anyString(), anyString())).thenReturn(new WebPushService.Delivery(1, 0));
        job = new OperationsAlertPush(insights, new OperationsAccess(Set.of(5L, 12L)), push, redis, true);
        job.clock = Clock.fixed(Instant.parse("2026-12-09T00:00:00Z"), OperationsInsights.SEOUL);
    }

    @Test
    void sendsOneSummaryToEveryOperatorOncePerDay() {
        when(values.setIfAbsent(eq("ops:alerts:push:20261209"), eq("1"), any(Duration.class))).thenReturn(true, false);
        when(insights.alerts(any())).thenReturn(List.of(new Alert("naru-quota", "critical", "도서관 API 오늘 96% 사용", "d")));

        var report = job.runOnce();
        assertEquals(new OperationsAlertPush.Report(true, 1, 2, 0), report);
        verify(push).deliver(5L, 0, "Read On Me 운영 · 확인할 것 1건 (위험 1)", "도서관 API 오늘 96% 사용", "/operations");
        verify(push).deliver(eq(12L), eq(0L), anyString(), anyString(), eq("/operations"));

        assertFalse(job.runOnce().ran());
    }

    @Test
    void aQuietDaySendsNothing() {
        when(values.setIfAbsent(anyString(), anyString(), any(Duration.class))).thenReturn(true);
        when(insights.alerts(any())).thenReturn(List.of());

        assertEquals(new OperationsAlertPush.Report(true, 0, 0, 0), job.runOnce());
        verify(push, never()).deliver(anyLong(), anyLong(), anyString(), anyString(), anyString());
    }
}
