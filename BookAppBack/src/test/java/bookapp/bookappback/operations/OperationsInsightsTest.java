package bookapp.bookappback.operations;

import bookapp.bookappback.operations.OperationsInsights.Job;
import bookapp.bookappback.operations.OperationsInsights.Joiner;
import bookapp.bookappback.operations.OperationsInsights.Member;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OperationsInsightsTest {
    private static final ZoneId UTC = ZoneId.of("UTC");
    // Wednesday 2026-12-09 10:00 in Seoul.
    private static final ZonedDateTime NOW = ZonedDateTime.parse("2026-12-09T10:00:00+09:00[Asia/Seoul]");

    private static LocalDateTime utc(String seoulTime) {
        return ZonedDateTime.parse(seoulTime + "+09:00[Asia/Seoul]").withZoneSameInstant(UTC).toLocalDateTime();
    }

    @Test
    void groupsMembersIntoSeoulWeeksAndCountsActivationAndReturn() {
        var growth = OperationsInsights.growth(List.of(
                new Member(utc("2026-12-07T00:30:00"), "threads", 5, true, true),   // Monday this week
                new Member(utc("2026-12-06T23:30:00"), null, 9, false, true),       // Sunday → last week
                new Member(utc("2026-11-24T12:00:00"), "threads", 4, true, false),  // two weeks ago, 4 books is short
                new Member(utc("2026-10-01T12:00:00"), "old", 10, true, true)       // outside the 8 weeks
        ), NOW, UTC, 8);

        assertEquals(8, growth.cohorts().size());
        var thisWeek = growth.cohorts().get(7);
        assertEquals("2026-12-07", thisWeek.weekStart());
        assertEquals(1, thisWeek.signups());
        assertEquals(1, thisWeek.activated());
        assertEquals(1, thisWeek.returned());
        assertFalse(thisWeek.complete());

        var lastWeek = growth.cohorts().get(6);
        assertEquals("2026-11-30", lastWeek.weekStart());
        assertEquals(1, lastWeek.signups());
        assertEquals(0, lastWeek.activated(), "no Galpi request means not activated");
        assertFalse(lastWeek.complete(), "Sunday signups still have return days left");

        var twoWeeksAgo = growth.cohorts().get(5);
        assertEquals("2026-11-23", twoWeeksAgo.weekStart());
        assertEquals(0, twoWeeksAgo.activated());
        assertTrue(twoWeeksAgo.complete());
    }

    @Test
    void ranksSignupSourcesOfTheLastThirtyDaysWithUnattributedAsDirect() {
        var growth = OperationsInsights.growth(List.of(
                new Member(utc("2026-12-08T09:00:00"), "threads", 6, true, false),
                new Member(utc("2026-12-01T09:00:00"), "threads", 0, false, false),
                new Member(utc("2026-12-02T09:00:00"), null, 0, false, false),
                new Member(utc("2026-11-01T09:00:00"), "disquiet", 0, false, false)
        ), NOW, UTC, 8);

        assertEquals(2, growth.sources().size());
        assertEquals("threads", growth.sources().get(0).ref());
        assertEquals(2, growth.sources().get(0).signups());
        assertEquals(1, growth.sources().get(0).activated());
        assertEquals(OperationsInsights.DIRECT, growth.sources().get(1).ref());
    }

    @Test
    void summarisesGalpiOutcomesBySeoulDayAndSource() {
        var jobs = List.of(
                job("2026-12-09T09:00:00", 2_000, "MY_LIST", "success", null, "퇴근길"),
                job("2026-12-09T09:30:00", 4_000, "CORPUS", "fallback", "LOW_CONFIDENCE", "위로"),
                job("2026-12-09T09:40:00", 1_000, "CORPUS", "no_match", "NO_CANDIDATES", "우주 해적 로맨스"),
                job("2026-12-08T22:00:00", 30_000, "CORPUS", "error", null, "잠"),
                job("2026-12-08T23:00:00", 1_000, "MY_LIST", "no_match", "EMPTY_LIST", "짧은 책"),
                job("2026-11-20T12:00:00", 1_000, "CORPUS", "error", null, "outside"));

        var quality = OperationsInsights.quality(jobs, NOW, UTC, 7, 15);

        assertEquals(7, quality.days().size());
        var today = quality.days().get(6);
        assertEquals("2026-12-09", today.date());
        assertEquals(3, today.completed());
        assertEquals(2, today.withResults());
        assertEquals(1, today.noMatch());
        assertEquals(4_000L, today.p95Ms());
        var yesterday = quality.days().get(5);
        assertEquals(1, yesterday.errors());
        assertNull(quality.days().get(0).p95Ms());

        var corpus = quality.sources().get(0);
        assertEquals("CORPUS", corpus.source());
        assertEquals(3, corpus.completed());
        assertEquals(1, corpus.fallback());
        assertEquals(1, corpus.errors());
        var myList = quality.sources().get(1);
        assertEquals("MY_LIST", myList.source());
        assertEquals(1, myList.noMatch());

        assertEquals(3, quality.reasons().size());
        assertEquals(2, quality.misses().size());
        assertEquals("우주 해적 로맨스", quality.misses().get(0).query(), "newest miss first");
    }

    @Test
    void overviewSplitsThisWeekFromLastWeekAndCountsReturnOnlyOnceTheWindowHasPassed() {
        var trial = new java.util.HashMap<java.time.LocalDate, long[]>();
        trial.put(java.time.LocalDate.parse("2026-12-09"), new long[] {4, 2});   // today
        trial.put(java.time.LocalDate.parse("2026-12-03"), new long[] {3, 1});   // first day of this 7-day period
        trial.put(java.time.LocalDate.parse("2026-12-02"), new long[] {5, 0});   // last week
        trial.put(java.time.LocalDate.parse("2026-11-25"), new long[] {9, 9});   // older than both periods
        var overview = OperationsInsights.overview(7, trial, List.of(
                new Joiner(utc("2026-12-08T12:00:00"), true, false, true),
                new Joiner(utc("2026-12-03T00:10:00"), false, false, false),
                new Joiner(utc("2026-12-01T09:00:00"), true, true, false),       // last week
                new Joiner(utc("2026-11-20T09:00:00"), true, true, true)),       // too old
                List.of(job("2026-12-09T09:00:00", 2_000, "CORPUS", "success", null, "q"),
                        job("2026-12-05T09:00:00", 4_000, "MY_LIST", "no_match", null, "q"),
                        job("2026-11-30T09:00:00", 1_000, "CORPUS", "success", null, "q")),
                NOW, UTC);
        assertEquals(new OperationsInsights.Pair(7, 5), overview.trialBorrowable());
        assertEquals(new OperationsInsights.Pair(3, 0), overview.trialPick());
        assertEquals(new OperationsInsights.Pair(2, 1), overview.signups());
        assertEquals(1, overview.signupsViaTrial());
        assertEquals(1, overview.activated());
        assertEquals(0, overview.returnEligible(), "nobody who joined this week has had 7 full days yet");
        assertEquals(new OperationsInsights.Pair(2, 1), overview.galpiCompleted());
        assertEquals(new OperationsInsights.Pair(1, 1), overview.galpiWithResults());
        assertEquals(1, overview.galpiNoMatch());
        assertEquals(7, overview.trialDays().size());
        assertEquals("2026-12-03", overview.galpiDays().get(0).date());
    }

    @Test
    void overviewForThirtyDaysCountsReturnForSignupsOlderThanEightDays() {
        var overview = OperationsInsights.overview(30, java.util.Map.of(), List.of(
                new Joiner(utc("2026-11-20T09:00:00"), true, true, false),
                new Joiner(utc("2026-11-25T09:00:00"), false, false, false),
                new Joiner(utc("2026-12-05T09:00:00"), false, true, false)),
                List.of(), NOW, UTC);
        assertEquals(3, overview.signups().now());
        assertEquals(2, overview.returnEligible());
        assertEquals(1, overview.returned());
        assertNull(overview.galpiP95Ms());
    }

    @Test
    void p95UsesNearestRankAndIgnoresUnfinishedJobs() {
        var jobs = new java.util.ArrayList<Job>();
        for (int i = 1; i <= 20; i++) jobs.add(job("2026-12-09T09:00:00", i * 1_000L, "CORPUS", "success", null, "q"));
        jobs.add(new Job(utc("2026-12-09T09:00:00"), null, "CORPUS", "error", null, "q"));
        assertEquals(19_000L, OperationsInsights.p95(jobs));
        assertNull(OperationsInsights.p95(List.of()));
    }

    private static Job job(String seoulTime, long millis, String source, String outcome, String reason, String query) {
        LocalDateTime created = utc(seoulTime);
        return new Job(created, created.plusNanos(millis * 1_000_000), source, outcome, reason, query);
    }
}
