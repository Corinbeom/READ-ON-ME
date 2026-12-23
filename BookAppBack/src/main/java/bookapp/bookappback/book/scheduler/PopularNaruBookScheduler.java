package bookapp.bookappback.book.scheduler;

import bookapp.bookappback.book.dto.LibraryBookDto;
import bookapp.bookappback.book.entity.PopularNaruBook;
import bookapp.bookappback.book.repository.PopularNaruBookRepository;
import bookapp.bookappback.book.service.LibraryApiService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Component
@RequiredArgsConstructor
public class PopularNaruBookScheduler {

    private static final List<Integer> AGE_GROUPS = List.of(0, 10, 20, 30, 40, 50, 60);
    private static final ZoneId KOREA = ZoneId.of("Asia/Seoul");

    private final PopularNaruBookRepository popularNaruBookRepository;
    private final LibraryApiService libraryApiService;

    @Scheduled(initialDelay = 0, scheduler = "popularBookScheduler")
    public void initIfEmpty() {
        if (popularNaruBookRepository.count() == 0) {
            log.info("===== [PopularNaruBookScheduler] DB 비어있음 → 즉시 전체 나이대 데이터 수집 시작 =====");
            fetchAndStore(AGE_GROUPS);
        } else {
            log.info("[PopularNaruBookScheduler] DB에 기존 나루 인기 도서 존재. 초기 로드 스킵.");
        }
    }

    // Reload display-only URLs after a restart without delaying a visitor's ranking request.
    @Scheduled(initialDelay = 1000, fixedDelay = 120000, scheduler = "popularBookScheduler")
    public void warmRankingCovers() {
        for (var snapshot : popularNaruBookRepository.findActiveSnapshots()) {
            libraryApiService.refreshCoversIfNeeded(snapshot.getAgeGroup(), snapshot.getFetchedAt().toLocalDate());
        }
    }

    /** 매주 월요일 새벽 3시(한국 시간) 갱신 */
    @Scheduled(cron = "0 0 3 * * MON", zone = "Asia/Seoul", scheduler = "popularBookScheduler")
    public void weeklyRefresh() {
        refreshOverdue(ZonedDateTime.now(KOREA));
    }

    // 배포 직후 약 6분은 서버가 느려 외부 호출이 자주 실패하므로 15분 뒤에 시작한다.
    @Scheduled(initialDelay = 900_000, fixedDelay = 10_800_000, scheduler = "popularBookScheduler")
    public void retryOverdue() {
        refreshOverdue(ZonedDateTime.now(KOREA));
    }

    /** 가장 최근 월요일 3시 뒤로 갱신되지 않은 연령대만 가져온다. DB의 시각으로 판단해 재시작해도 이어진다. */
    void refreshOverdue(ZonedDateTime now) {
        ZonedDateTime due = now.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).with(LocalTime.of(3, 0));
        if (due.isAfter(now)) due = due.minusWeeks(1);
        LocalDateTime dueOnServer = due.withZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime();

        Map<Integer, LocalDateTime> fetchedAt = new HashMap<>();
        for (var snapshot : popularNaruBookRepository.findActiveSnapshots()) {
            fetchedAt.put(snapshot.getAgeGroup(), snapshot.getFetchedAt());
        }
        List<Integer> overdue = AGE_GROUPS.stream()
                .filter(age -> !fetchedAt.containsKey(age) || fetchedAt.get(age).isBefore(dueOnServer))
                .toList();
        if (overdue.isEmpty()) return;
        log.info("===== [PopularNaruBookScheduler] 순위 갱신 시작 ageGroups={} =====", overdue);
        fetchAndStore(overdue);
    }

    private void fetchAndStore(List<Integer> ageGroups) {
        for (int ageGroup : ageGroups) {
            try {
                Integer apiAge = ageGroup == 0 ? null : ageGroup;
                List<LibraryBookDto> books = libraryApiService.getPopularBooks(apiAge);

                if (books.isEmpty()) {
                    log.warn("[PopularNaruBookScheduler] ageGroup={} 결과 없음. 기존 데이터 유지.", ageGroup);
                    continue;
                }

                List<PopularNaruBook> entities = new ArrayList<>();
                for (int i = 0; i < books.size(); i++) {
                    LibraryBookDto dto = books.get(i);
                    entities.add(PopularNaruBook.builder()
                            .ageGroup(ageGroup)
                            .ranking(i + 1)
                            .bookName(dto.getBookName())
                            .authors(dto.getAuthors())
                            .publisher(dto.getPublisher())
                            .publicationYear(dto.getPublicationYear())
                            .isbn13(dto.getIsbn13())
                            .classNm(dto.getClassNm())
                            .loanCount(dto.getLoanCount())
                            .fetchedAt(LocalDateTime.now())
                            .build());
                }
                popularNaruBookRepository.replaceRanking(ageGroup, entities);
                log.info("[PopularNaruBookScheduler] ageGroup={} → {}건 저장 완료", ageGroup, entities.size());

            } catch (Exception e) {
                log.error("[PopularNaruBookScheduler] ageGroup={} 처리 중 오류: {}", ageGroup, e.getMessage());
            }
        }
        log.info("===== [PopularNaruBookScheduler] 순위 수집 완료 =====");
    }
}
