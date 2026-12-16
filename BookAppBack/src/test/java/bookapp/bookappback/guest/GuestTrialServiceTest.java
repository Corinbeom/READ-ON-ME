package bookapp.bookappback.guest;

import bookapp.bookappback.ai.dto.AiSearchOutcome;
import bookapp.bookappback.ai.repository.AiSearchJobRepository;
import bookapp.bookappback.ai.service.AiSearchCapacity;
import bookapp.bookappback.ai.service.AiSearchService;
import bookapp.bookappback.ai.service.GalpiAvailability;
import bookapp.bookappback.common.exception.GuestTrialExceptions;
import bookapp.bookappback.guest.GuestTrialDtos.PickBook;
import bookapp.bookappback.guest.GuestTrialDtos.PickRequest;
import bookapp.bookappback.library.FakeRedis;
import bookapp.bookappback.library.service.LibraryLookupService;
import bookapp.bookappback.userbookstatus.service.LibraryImportService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class GuestTrialServiceTest {
    AiSearchService galpi;
    AiSearchCapacity capacity;
    FakeRedis store;
    GuestTrialService service;

    static final PickRequest REQUEST = new PickRequest("퇴근길 30분", List.of(
            new PickBook("9788936434120", "소년이 온다", List.of("한강")),
            new PickBook("9788936433598", "채식주의자", List.of("한강")),
            new PickBook("9788936434120", "소년이 온다", List.of("한강"))), null);

    @BeforeEach
    void setUp() {
        galpi = mock(AiSearchService.class);
        when(galpi.releaseState("release")).thenReturn(GalpiAvailability.State.AVAILABLE);
        capacity = new AiSearchCapacity(1);
        var redis = mock(StringRedisTemplate.class);
        store = new FakeRedis();
        store.attach(redis);
        var availability = new GalpiAvailability(galpi, "release", mock(AiSearchJobRepository.class));
        service = new GuestTrialService(mock(LibraryImportService.class), mock(LibraryLookupService.class), galpi,
                capacity, availability, redis, mock(GuestTrialLog.class), 300);
    }

    @Test
    void picksFromTheGivenBooksOnceEachAndMarksThemAsTheVisitorsList() {
        when(galpi.pickFromList(eq("퇴근길 30분"), anyList(), anyString())).thenReturn(Mono.just(new AiSearchOutcome(
                List.of(Map.of("isbn", "9788936434120", "reason", "짧아요")), "MODEL", null, "MY_LIST")));

        var picked = service.pick(REQUEST, "ip:1").block();

        assertEquals("MY_LIST", ((Map<?, ?>) picked.books().get(0)).get("origin"));
        verify(galpi).pickFromList(eq("퇴근길 30분"), argThat(books -> books.size() == 2), anyString());
        assertTrue(capacity.tryAcquire(), "갈피 자리는 응답 뒤 돌려줘야 한다");
    }

    @Test
    void sixthPickOfTheDayFromOneVisitorIsRefusedAndFreesTheSlot() {
        when(galpi.pickFromList(anyString(), anyList(), anyString()))
                .thenReturn(Mono.just(new AiSearchOutcome(List.of(), "NO_MATCH", null, "MY_LIST")));
        for (int i = 0; i < GuestTrialService.DAILY_PICKS_PER_SUBJECT; i++) service.pick(REQUEST, "ip:1").block();

        assertThrows(GuestTrialExceptions.DailyLimitException.class, () -> service.pick(REQUEST, "ip:1"));
        assertNotNull(service.pick(REQUEST, "ip:2").block(), "다른 방문자는 막지 않는다");
        assertTrue(capacity.tryAcquire());
    }

    @Test
    void busyGalpiIsReportedWithoutSpendingTheVisitorsTries() {
        assertTrue(capacity.tryAcquire());
        assertThrows(GuestTrialExceptions.GalpiBusyException.class, () -> service.pick(REQUEST, "ip:1"));
        assertTrue(store.store.keySet().stream().noneMatch(key -> key.startsWith("guest:pick:")));
    }

    @Test
    void upstreamFailureBecomesAFriendlyErrorAndFreesTheSlot() {
        when(galpi.pickFromList(anyString(), anyList(), anyString())).thenReturn(Mono.error(
                WebClientResponseException.create(HttpStatus.INTERNAL_SERVER_ERROR.value(), "boom", null, null, null)));

        assertThrows(GuestTrialExceptions.PickFailedException.class, () -> service.pick(REQUEST, "ip:1").block());
        assertTrue(capacity.tryAcquire());
    }
}
