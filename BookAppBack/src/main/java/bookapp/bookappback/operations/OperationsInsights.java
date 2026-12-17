package bookapp.bookappback.operations;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** Pure aggregation for the operations growth and Galpi quality views, kept apart from SQL so it can be tested alone. */
final class OperationsInsights {
    static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    static final int ACTIVATION_SHELF_BOOKS = 5;
    static final String DIRECT = "direct";

    private OperationsInsights() {}

    record Member(LocalDateTime createdAt, String ref, long shelfBooks, boolean usedGalpi, boolean returned) {
        boolean activated() {
            return shelfBooks >= ACTIVATION_SHELF_BOOKS && usedGalpi;
        }
    }

    record Job(LocalDateTime createdAt, LocalDateTime completedAt, String source, String outcome, String reason, String query) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Cohort(String weekStart, long signups, long activated, long returned, boolean complete) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Source(String ref, long signups, long activated) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Growth(List<Cohort> cohorts, List<Source> sources) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Day(String date, long completed, long withResults, long noMatch, long errors, Long p95Ms) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record SourceQuality(String source, long completed, long withResults, long fallback, long noMatch, long errors) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Reason(String reason, long count) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Miss(@JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime createdAt, String source, String query, String reason) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Quality(List<Day> days, List<SourceQuality> sources, List<Reason> reasons, List<Miss> misses) {}

    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record TrialDay(String date, long borrowable, long pick) {}

    /** newSignups: 가입한 지 하루 안에 체험 목록을 옮긴 계정, existingMembers: 원래 있던 계정으로 로그인해 옮긴 계정. */
    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record GuestTrial(List<TrialDay> days, long newSignups, long existingMembers, List<TrialSource> sources,
                      List<TrialEvent> events) {}

    /** 체험 한 번의 단계별 숫자, 최근 것부터. 대출 확인이면 lines·found·borrowable, 갈피 고르기면 lines(넘긴 책 수)·picked·status. */
    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record TrialEvent(@JsonFormat(shape = JsonFormat.Shape.STRING) OffsetDateTime createdAt, String step, String ref,
                      int lines, Integer found, Integer borrowable, Integer picked, String status) {}

    /** 같은 기간 체험 횟수를 가져온 링크 꼬리표별로. 꼬리표 없이 온 체험은 들어가지 않는다. */
    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record TrialSource(String ref, long borrowable, long pick) {}

    /** A signup seen by the overview: viaTrial = moved a guest-trial list within a day of joining. */
    record Joiner(LocalDateTime createdAt, boolean activated, boolean returned, boolean viaTrial) {}

    /** now = the chosen period, before = the same length just before it, for ▲▼. */
    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Pair(long now, long before) {}

    /**
     * The "한눈에" view for one period: guest trial → signup → activation → 7-day return, plus Galpi outcomes.
     * returnEligible counts the period's signups whose whole day-1..7 window has passed.
     */
    @JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
    record Overview(int days, Pair trialBorrowable, Pair trialPick, Pair signups, long signupsViaTrial, long activated,
                    long returnEligible, long returned, Pair galpiCompleted, Pair galpiWithResults, long galpiNoMatch,
                    long galpiErrors, Long galpiP95Ms, List<TrialDay> trialDays, List<Day> galpiDays) {}

    static Overview overview(int days, Map<LocalDate, long[]> trialCounts, List<Joiner> joiners, List<Job> jobs,
                             ZonedDateTime now, ZoneId storageZone) {
        LocalDate today = now.withZoneSameInstant(SEOUL).toLocalDate();
        LocalDate start = today.minusDays(days - 1L);
        LocalDate previous = start.minusDays(days);
        long[] trial = new long[4];
        trialCounts.forEach((day, count) -> {
            int offset = !day.isBefore(start) && !day.isAfter(today) ? 0 : !day.isBefore(previous) && day.isBefore(start) ? 2 : -1;
            if (offset < 0) return;
            trial[offset] += count[0];
            trial[offset + 1] += count[1];
        });
        long signups = 0, before = 0, viaTrial = 0, activated = 0, eligible = 0, returned = 0;
        for (Joiner joiner : joiners) {
            LocalDate joined = seoulDate(joiner.createdAt(), storageZone);
            if (joined.isBefore(previous) || joined.isAfter(today)) continue;
            if (joined.isBefore(start)) { before++; continue; }
            signups++;
            if (joiner.viaTrial()) viaTrial++;
            if (joiner.activated()) activated++;
            if (!today.isBefore(joined.plusDays(8))) {
                eligible++;
                if (joiner.returned()) returned++;
            }
        }
        List<Job> current = new ArrayList<>();
        long completedBefore = 0, resultsBefore = 0;
        for (Job job : jobs) {
            LocalDate day = seoulDate(job.createdAt(), storageZone);
            if (day.isAfter(today) || day.isBefore(previous)) continue;
            if (!day.isBefore(start)) { current.add(job); continue; }
            completedBefore++;
            if (withResults(job)) resultsBefore++;
        }
        long noMatch = current.stream().filter(job -> "no_match".equals(job.outcome())).count();
        long errors = current.stream().filter(job -> "error".equals(job.outcome())).count();
        return new Overview(days, new Pair(trial[0], trial[2]), new Pair(trial[1], trial[3]), new Pair(signups, before),
                viaTrial, activated, eligible, returned,
                new Pair(current.size(), completedBefore),
                new Pair(current.stream().filter(OperationsInsights::withResults).count(), resultsBefore),
                noMatch, errors, p95(current), trialDays(trialCounts, now, days),
                quality(current, now, storageZone, days, 0).days());
    }

    private static boolean withResults(Job job) {
        return "success".equals(job.outcome()) || "fallback".equals(job.outcome());
    }

    /** Oldest day first, with zero-filled days so quiet days still show. */
    static List<TrialDay> trialDays(Map<LocalDate, long[]> counts, ZonedDateTime now, int days) {
        LocalDate today = now.withZoneSameInstant(SEOUL).toLocalDate();
        List<TrialDay> list = new ArrayList<>();
        for (int i = days - 1; i >= 0; i--) {
            LocalDate day = today.minusDays(i);
            long[] count = counts.getOrDefault(day, new long[2]);
            list.add(new TrialDay(day.toString(), count[0], count[1]));
        }
        return list;
    }

    static LocalDate seoulDate(LocalDateTime stored, ZoneId storageZone) {
        return stored.atZone(storageZone).withZoneSameInstant(SEOUL).toLocalDate();
    }

    static LocalDate weekStart(LocalDate day) {
        return day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    /** Oldest week first; a week is complete once its last member has had the whole day-1..7 return window. */
    static Growth growth(List<Member> members, ZonedDateTime now, ZoneId storageZone, int weeks) {
        LocalDate today = now.withZoneSameInstant(SEOUL).toLocalDate();
        LocalDate thisWeek = weekStart(today);
        Map<LocalDate, long[]> buckets = new TreeMap<>();
        for (int i = weeks - 1; i >= 0; i--) buckets.put(thisWeek.minusWeeks(i), new long[3]);
        Map<String, long[]> sources = new LinkedHashMap<>();
        LocalDate sourceSince = today.minusDays(29);
        for (Member member : members) {
            LocalDate joined = seoulDate(member.createdAt(), storageZone);
            long[] bucket = buckets.get(weekStart(joined));
            if (bucket != null) {
                bucket[0]++;
                if (member.activated()) bucket[1]++;
                if (member.returned()) bucket[2]++;
            }
            if (!joined.isBefore(sourceSince)) {
                long[] source = sources.computeIfAbsent(member.ref() == null ? DIRECT : member.ref(), key -> new long[2]);
                source[0]++;
                if (member.activated()) source[1]++;
            }
        }
        List<Cohort> cohorts = new ArrayList<>();
        buckets.forEach((week, counts) -> cohorts.add(new Cohort(week.toString(), counts[0], counts[1], counts[2],
                !today.isBefore(week.plusDays(14)))));
        List<Source> sourceList = new ArrayList<>();
        sources.forEach((ref, counts) -> sourceList.add(new Source(ref, counts[0], counts[1])));
        sourceList.sort(Comparator.comparingLong(Source::signups).reversed().thenComparing(Source::ref));
        return new Growth(cohorts, sourceList);
    }

    static Quality quality(List<Job> jobs, ZonedDateTime now, ZoneId storageZone, int days, int missLimit) {
        LocalDate today = now.withZoneSameInstant(SEOUL).toLocalDate();
        Map<LocalDate, List<Job>> byDay = new TreeMap<>();
        for (int i = days - 1; i >= 0; i--) byDay.put(today.minusDays(i), new ArrayList<>());
        Map<String, long[]> bySource = new TreeMap<>();
        Map<String, Long> reasons = new LinkedHashMap<>();
        List<Job> misses = new ArrayList<>();
        for (Job job : jobs) {
            List<Job> day = byDay.get(seoulDate(job.createdAt(), storageZone));
            if (day == null) continue;
            day.add(job);
            long[] source = bySource.computeIfAbsent(job.source() == null ? "CORPUS" : job.source(), key -> new long[5]);
            source[0]++;
            switch (job.outcome()) {
                case "success" -> source[1]++;
                case "fallback" -> { source[1]++; source[2]++; }
                case "no_match" -> source[3]++;
                default -> source[4]++;
            }
            if (job.reason() != null && !job.reason().isBlank()) reasons.merge(job.reason(), 1L, Long::sum);
            if ("no_match".equals(job.outcome())) misses.add(job);
        }
        List<Day> dayList = new ArrayList<>();
        byDay.forEach((date, list) -> dayList.add(new Day(date.toString(), list.size(),
                list.stream().filter(job -> job.outcome().equals("success") || job.outcome().equals("fallback")).count(),
                list.stream().filter(job -> job.outcome().equals("no_match")).count(),
                list.stream().filter(job -> job.outcome().equals("error")).count(),
                p95(list))));
        List<SourceQuality> sourceList = new ArrayList<>();
        bySource.forEach((source, c) -> sourceList.add(new SourceQuality(source, c[0], c[1], c[2], c[3], c[4])));
        List<Reason> reasonList = reasons.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .limit(6).map(entry -> new Reason(entry.getKey(), entry.getValue())).toList();
        List<Miss> missList = misses.stream().sorted(Comparator.comparing(Job::createdAt).reversed()).limit(missLimit)
                .map(job -> new Miss(job.createdAt().atZone(storageZone).toOffsetDateTime(), job.source(), job.query(), job.reason()))
                .toList();
        return new Quality(dayList, sourceList, reasonList, missList);
    }

    /** Nearest-rank 95th percentile of total job time; null when nothing finished. */
    static Long p95(List<Job> jobs) {
        long[] millis = jobs.stream().filter(job -> job.completedAt() != null)
                .mapToLong(job -> java.time.Duration.between(job.createdAt(), job.completedAt()).toMillis())
                .sorted().toArray();
        if (millis.length == 0) return null;
        int rank = (int) Math.ceil(0.95 * millis.length);
        return millis[Math.max(0, rank - 1)];
    }
}
