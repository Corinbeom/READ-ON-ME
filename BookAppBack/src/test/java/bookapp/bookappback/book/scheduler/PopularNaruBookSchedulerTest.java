package bookapp.bookappback.book.scheduler;

import bookapp.bookappback.book.dto.LibraryBookDto;
import bookapp.bookappback.book.repository.PopularNaruBookRepository;
import bookapp.bookappback.book.repository.PopularNaruBookRepository.RankingSnapshot;
import bookapp.bookappback.book.service.LibraryApiService;
import org.junit.jupiter.api.Test;
import org.springframework.scheduling.annotation.Scheduled;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class PopularNaruBookSchedulerTest {

    private static final String BEFORE = "2026-12-21T02:59+09:00";
    private static final String AFTER = "2026-12-21T03:01+09:00";

    private final PopularNaruBookRepository repository = mock(PopularNaruBookRepository.class);
    private final LibraryApiService library = mock(LibraryApiService.class);
    private final PopularNaruBookScheduler scheduler = new PopularNaruBookScheduler(repository, library);

    @Test
    void onlyAgeGroupsLeftBehindByTheLastMondayRefreshAreFetchedAgain() {
        stored(at(0, AFTER), at(10, AFTER), at(20, BEFORE), at(30, AFTER), at(40, AFTER), at(50, BEFORE), at(60, AFTER));
        when(library.getPopularBooks(any())).thenReturn(List.of(mock(LibraryBookDto.class)));

        scheduler.refreshOverdue(ZonedDateTime.parse("2026-12-23T12:00+09:00[Asia/Seoul]"));

        verify(library).getPopularBooks(20);
        verify(library).getPopularBooks(50);
        verifyNoMoreInteractions(library);
        verify(repository).replaceRanking(eq(20), anyList());
        verify(repository).replaceRanking(eq(50), anyList());
    }

    @Test
    void anAgeGroupWithoutARankingIsFetchedAndAFailureKeepsTheOldOne() {
        stored(at(0, BEFORE), at(10, AFTER), at(20, AFTER), at(30, AFTER), at(40, AFTER), at(50, AFTER));
        when(library.getPopularBooks(any())).thenReturn(List.of());

        scheduler.refreshOverdue(ZonedDateTime.parse("2026-12-23T12:00+09:00[Asia/Seoul]"));

        verify(library).getPopularBooks(null);
        verify(library).getPopularBooks(60);
        verifyNoMoreInteractions(library);
        verify(repository, never()).replaceRanking(any(), anyList());
    }

    @Test
    void mondayBeforeThreeStillCountsAsThePreviousWeek() {
        stored(Stream.of(0, 10, 20, 30, 40, 50, 60).map(age -> at(age, "2026-12-14T03:05+09:00")).toArray(RankingSnapshot[]::new));

        scheduler.refreshOverdue(ZonedDateTime.parse("2026-12-21T02:59+09:00[Asia/Seoul]"));
        verifyNoInteractions(library);

        scheduler.refreshOverdue(ZonedDateTime.parse("2026-12-21T03:00+09:00[Asia/Seoul]"));
        verify(library, times(7)).getPopularBooks(any());
    }

    @Test
    void aDayOfGraceKeepsMondayMorningQuietAndReportsWhatIsStillBehindOnTuesday() {
        var snapshots = Stream.of(0, 10, 20, 30, 40, 50, 60).map(age -> at(age, age == 20 ? "2026-12-14T03:05+09:00" : AFTER)).toList();

        assertEquals(List.of(), PopularRankingSchedule.overdue(snapshots, ZonedDateTime.parse("2026-12-21T09:00+09:00").minusHours(24)));
        assertEquals(List.of(20), PopularRankingSchedule.overdue(snapshots, ZonedDateTime.parse("2026-12-22T09:00+09:00").minusHours(24)));
    }

    @Test
    void weeklyRefreshRunsOnKoreanTime() throws Exception {
        var schedule = PopularNaruBookScheduler.class.getMethod("weeklyRefresh").getAnnotation(Scheduled.class);
        assertEquals("Asia/Seoul", schedule.zone());
    }

    private void stored(RankingSnapshot... snapshots) {
        when(repository.findActiveSnapshots()).thenReturn(List.of(snapshots));
    }

    /** DB에는 서버 시간대의 시각이 저장된다. */
    private static RankingSnapshot at(int ageGroup, String time) {
        LocalDateTime onServer = ZonedDateTime.parse(time).withZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime();
        return new RankingSnapshot() {
            @Override public Integer getAgeGroup() { return ageGroup; }
            @Override public LocalDateTime getFetchedAt() { return onServer; }
        };
    }
}
