package bookapp.bookappback.book.scheduler;

import bookapp.bookappback.book.repository.PopularNaruBookRepository.RankingSnapshot;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 인기 순위의 갱신 기한. 스케줄러의 재시도와 운영 알림이 같은 기준을 쓴다. */
public final class PopularRankingSchedule {

    static final List<Integer> AGE_GROUPS = List.of(0, 10, 20, 30, 40, 50, 60);
    private static final ZoneId KOREA = ZoneId.of("Asia/Seoul");

    private PopularRankingSchedule() {}

    /** at 시점에 이미 지난 가장 최근 월요일 3시(한국 시간) 뒤로 갱신되지 않은 연령대. */
    public static List<Integer> overdue(List<RankingSnapshot> snapshots, ZonedDateTime at) {
        ZonedDateTime korean = at.withZoneSameInstant(KOREA);
        ZonedDateTime due = korean.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).with(LocalTime.of(3, 0));
        if (due.isAfter(korean)) due = due.minusWeeks(1);
        LocalDateTime dueOnServer = due.withZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime();

        Map<Integer, LocalDateTime> fetchedAt = new HashMap<>();
        for (var snapshot : snapshots) fetchedAt.put(snapshot.getAgeGroup(), snapshot.getFetchedAt());
        return AGE_GROUPS.stream()
                .filter(age -> !fetchedAt.containsKey(age) || fetchedAt.get(age).isBefore(dueOnServer))
                .toList();
    }
}
