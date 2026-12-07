package bookapp.bookappback.library;

import bookapp.bookappback.common.exception.LibraryExceptions;
import bookapp.bookappback.library.service.LibraryLookupService;
import bookapp.bookappback.library.service.NaruLibraryClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Flux;

import java.time.Clock;
import java.time.Duration;
import java.time.ZonedDateTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

class LibraryLookupServiceTest {
    static final String ISBN = "9788936434120";
    static final ZonedDateTime NOW = ZonedDateTime.of(2026, 12, 7, 14, 0, 0, 0, LibraryLookupService.SEOUL);

    FakeNaru naru;
    FakeRedis redis;

    @BeforeEach
    void start() {
        naru = new FakeNaru();
        redis = new FakeRedis();
    }

    @AfterEach
    void stop() {
        naru.close();
    }

    private LibraryLookupService service(long dailyLimit) {
        var template = mock(StringRedisTemplate.class);
        redis.attach(template);
        var client = new NaruLibraryClient("test-key", naru.baseUrl(), WebClient.builder(), new ObjectMapper());
        var service = new LibraryLookupService(client, template, new ObjectMapper(), dailyLimit);
        ReflectionTestUtils.setField(service, "clock", Clock.fixed(NOW.toInstant(), LibraryLookupService.SEOUL));
        return service;
    }

    @Test
    void aHundredLookupsOfOnePairOnTheSameDayCallNaruOnce() {
        var service = service(25000);

        var results = Flux.range(0, 100)
                .flatMap(i -> service.availability("111020", "정독도서관", ISBN), 10)
                .collectList().block(Duration.ofSeconds(10));

        assertEquals(1, naru.existCalls.get());
        assertEquals(100, results.size());
        var first = results.get(0);
        assertEquals("OK", first.status());
        assertEquals("2026-12-06", first.asOf());
        assertTrue(first.hasBook() && first.loanAvailable());
        assertEquals("1", redis.store.get("lib:calls:20261207"));
        // 캐시는 다음 날 08:00 KST까지 유지된다.
        assertEquals(Duration.ofHours(18), redis.ttl.get("lib:exist:111020:" + ISBN + ":20261207"));
        assertTrue(naru.lastQuery.contains("libCode=111020") && naru.lastQuery.contains("isbn13=" + ISBN));
    }

    @Test
    void notHoldingABookIsNeverReportedAsLoanable() {
        naru.existBody.put(ISBN, "{\"response\":{\"result\":{\"hasBook\":\"N\",\"loanAvailable\":\"Y\"}}}");

        var result = service(25000).availability("111020", "정독도서관", ISBN).block();

        assertFalse(result.hasBook());
        assertFalse(result.loanAvailable());
    }

    @Test
    void naruErrorsAndEmptyResultsAreUnknownAndNotCached() {
        naru.existBody.put(ISBN, "{\"response\":{\"errCode\":\"authErr\",\"error\":\"인증정보가 일치하지 않습니다.\"}}");
        var service = service(25000);

        var first = service.availability("111020", "정독도서관", ISBN).block();
        naru.existBody.put(ISBN, "{\"response\":{\"result\":{}}}");
        var second = service.availability("111020", "정독도서관", ISBN).block();

        assertEquals("UNKNOWN", first.status());
        assertNull(first.hasBook());
        assertEquals("UNKNOWN", second.status());
        assertEquals(2, naru.existCalls.get());
        assertTrue(redis.store.keySet().stream().noneMatch(key -> key.startsWith("lib:exist:")));
    }

    @Test
    void theDailyLimitStopsFurtherCallsButKeepsCachedAnswers() {
        var service = service(2);

        service.availability("111020", "정독도서관", "9788936434120").block();
        service.availability("111020", "정독도서관", "9788936434267").block();
        var stopped = service.availability("111020", "정독도서관", "9791161571188").block();
        var cached = service.availability("111020", "정독도서관", "9788936434120").block();

        assertEquals("QUOTA_EXHAUSTED", stopped.status());
        assertEquals("OK", cached.status());
        assertEquals(2, naru.existCalls.get());
    }

    @Test
    void libraryListsAreCachedPerRegionAndRegionsAreChecked() {
        var service = service(25000);

        var first = service.libraries("11").block();
        var second = service.libraries("11").block();

        assertEquals(1, naru.listCalls.get());
        assertEquals("정독도서관", first.get(0).libName());
        assertEquals(first, second);
        assertTrue(naru.lastQuery.contains("region=11") && naru.lastQuery.contains("pageSize=1000"));
        assertEquals(Duration.ofDays(7), redis.ttl.get("lib:list:11"));
        assertThrows(LibraryExceptions.InvalidRegionException.class, () -> service.libraries("51").block());
        assertThrows(LibraryExceptions.InvalidIsbnException.class, () -> service.availability("1", "x", "12345").block());
    }

    @Test
    void anEmptyOrFailedLibraryListIsUnavailableNotEmpty() {
        naru.listBody = "{\"response\":{\"error\":\"지역코드를 확인해 주시기 바랍니다.\"}}";

        assertThrows(LibraryExceptions.LibraryListUnavailableException.class, () -> service(25000).libraries("11").block());
        assertFalse(redis.store.containsKey("lib:list:11"));
    }
}
