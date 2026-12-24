package bookapp.bookappback.operations;

import bookapp.bookappback.operations.OperationsAlerts.Alert;
import bookapp.bookappback.operations.OperationsAlerts.Signals;
import bookapp.bookappback.operations.OperationsInsights.Cohort;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OperationsAlertsTest {
    private static final ZonedDateTime NOW = ZonedDateTime.parse("2026-12-09T10:00:00+09:00[Asia/Seoul]");
    private static final Signals CALM = new Signals(40, 1, 9000L, 100L, 25000, 0, null,
            new Cohort("2026-11-23", 10, 5, 3, true), List.of(), null);

    @Test
    void aQuietDayRaisesNothing() {
        assertEquals(List.of(), OperationsAlerts.evaluate(CALM, NOW));
    }

    @Test
    void errorRateIsJudgedOnlyWithEnoughJobsAndEscalates() {
        assertEquals(List.of(), OperationsAlerts.evaluate(jobs(4, 4, null), NOW));
        Alert warning = OperationsAlerts.evaluate(jobs(20, 2, null), NOW).get(0);
        assertEquals("warning", warning.level());
        assertEquals("갈피 오류율 10%", warning.title());
        assertEquals("critical", OperationsAlerts.evaluate(jobs(20, 4, null), NOW).get(0).level());
    }

    @Test
    void libraryQuotaWarnsAtEightyAndIsCriticalAtNinetyFivePercent() {
        assertEquals("warning", OperationsAlerts.evaluate(naru(20000L), NOW).get(0).level());
        Alert critical = OperationsAlerts.evaluate(naru(24000L), NOW).get(0);
        assertEquals("critical", critical.level());
        assertEquals("24,000 / 25,000회 · 다 쓰면 소장·대출 표시가 멈춰요", critical.detail());
        assertEquals("naru-unknown", OperationsAlerts.evaluate(naru(null), NOW).get(0).key());
    }

    @Test
    void waitingFeedbackIsRaisedAfterTwoDays() {
        assertEquals(List.of(), OperationsAlerts.evaluate(feedback(OffsetDateTime.parse("2026-12-08T09:00:00+09:00")), NOW));
        Alert waiting = OperationsAlerts.evaluate(feedback(OffsetDateTime.parse("2026-12-05T09:00:00+09:00")), NOW).get(0);
        assertEquals("feedback-wait", waiting.key());
        assertTrue(waiting.detail().contains("4일째"), waiting.detail());
    }

    @Test
    void funnelWarningsUseTheLatestCompleteCohortWithEnoughSignups() {
        Cohort complete = new Cohort("2026-11-23", 10, 2, 1, true);
        Cohort partial = new Cohort("2026-11-30", 50, 0, 0, false);
        assertEquals(complete, OperationsAlerts.latestComplete(List.of(complete, partial)));
        assertNull(OperationsAlerts.latestComplete(List.of()));
        var alerts = OperationsAlerts.evaluate(cohort(complete), NOW);
        assertEquals(List.of("activation", "return"), alerts.stream().map(Alert::key).toList());
        assertTrue(alerts.get(0).detail().startsWith("11/23 주 가입 10명"), alerts.get(0).detail());
        assertEquals(List.of(), OperationsAlerts.evaluate(cohort(new Cohort("2026-11-23", 3, 0, 0, true)), NOW));
    }

    @Test
    void rankingsLeftBehindAreListedByAgeGroup() {
        Alert stale = OperationsAlerts.evaluate(new Signals(0, 0, null, 100L, 25000, 0, null, null, List.of(0, 20, 50), null), NOW).get(0);
        assertEquals("popular-ranking", stale.key());
        assertEquals("warning", stale.level());
        assertEquals("인기 도서 순위 3개가 갱신되지 않았어요", stale.title());
        assertTrue(stale.detail().startsWith("전체·20대·50대 · "), stale.detail());
    }

    @Test
    void aRejectedRankingModelIsRaisedAtOnceButABusyOneOnlyWhenItLasts() {
        for (String busy : List.of("HTTP_529", "HTTP_429", "TIMEOUT")) {
            assertEquals(List.of(), OperationsAlerts.evaluate(model(busy, 1), NOW));
            assertEquals("ranking-model", OperationsAlerts.evaluate(model(busy, 2), NOW).get(0).key());
        }
        for (String rejected : List.of("HTTP_400", "HTTP_401", "HTTP_404", "NOT_CONFIGURED")) {
            assertEquals("ranking-model", OperationsAlerts.evaluate(model(rejected, 1), NOW).get(0).key());
        }
        Alert expired = OperationsAlerts.evaluate(model("HTTP_401", 1), NOW).get(0);
        assertEquals("warning", expired.level());
        assertEquals("갈피 1순위 추천 모델(Sonnet)이 멈췄어요", expired.title());
        assertEquals("API 키가 만료됐거나 막혔어요 (HTTP 401) · 12/9 6:00부터 · 예비 모델이 대신 추천해요", expired.detail());
    }

    @Test
    void criticalItemsComeFirstAndThePushSummarisesTheTopTwo() {
        var alerts = OperationsAlerts.evaluate(new Signals(20, 0, 30000L, 24900L, 25000, 3,
                OffsetDateTime.parse("2026-12-01T09:00:00+09:00"), null, List.of(), null), NOW);
        assertEquals(List.of("naru-quota", "galpi-latency", "feedback-wait"), alerts.stream().map(Alert::key).toList());
        String[] push = OperationsAlerts.pushMessage(alerts);
        assertEquals("Read On Me 운영 · 확인할 것 3건 (위험 1)", push[0]);
        assertEquals("도서관 API 오늘 100% 사용 · 갈피 응답 P95 30.0초 외 1건", push[1]);
    }

    private static Signals jobs(long completed, long errors, Long p95) {
        return new Signals(completed, errors, p95, 100L, 25000, 0, null, null, List.of(), null);
    }

    private static Signals model(String reason, int count) {
        return new Signals(0, 0, null, 100L, 25000, 0, null, null, List.of(),
                new RankingModelCheck.Failure(reason, count, Instant.parse("2026-12-08T21:00:00Z")));
    }

    private static Signals naru(Long calls) {
        return new Signals(0, 0, null, calls, 25000, 0, null, null, List.of(), null);
    }

    private static Signals feedback(OffsetDateTime oldest) {
        return new Signals(0, 0, null, 100L, 25000, 2, oldest, null, List.of(), null);
    }

    private static Signals cohort(Cohort cohort) {
        return new Signals(0, 0, null, 100L, 25000, 0, null, cohort, List.of(), null);
    }
}
