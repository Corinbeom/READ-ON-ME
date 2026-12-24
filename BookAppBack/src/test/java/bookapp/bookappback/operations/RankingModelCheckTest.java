package bookapp.bookappback.operations;

import bookapp.bookappback.ai.service.AiSearchService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RankingModelCheckTest {
    private static final Instant FIRST = Instant.parse("2026-12-24T00:00:00Z");
    private final AiSearchService ai = mock(AiSearchService.class);
    private final StringRedisTemplate redis = mock(StringRedisTemplate.class);
    @SuppressWarnings("unchecked")
    private final ValueOperations<String, String> values = mock(ValueOperations.class);
    private final RankingModelCheck check = new RankingModelCheck(ai, redis);

    @BeforeEach
    void setUp() {
        when(redis.opsForValue()).thenReturn(values);
    }

    @Test
    void failuresInARowKeepTheirFirstTimeAndAnAnswerClearsThem() {
        check.clock = Clock.fixed(FIRST, ZoneOffset.UTC);
        check.record("HTTP_529");
        verify(values).set(RankingModelCheck.KEY, "HTTP_529|1|2026-12-24T00:00:00Z", RankingModelCheck.KEEP);

        when(values.get(RankingModelCheck.KEY)).thenReturn("HTTP_529|1|2026-12-24T00:00:00Z");
        check.clock = Clock.fixed(FIRST.plus(Duration.ofHours(3)), ZoneOffset.UTC);
        check.record("TIMEOUT");
        verify(values).set(RankingModelCheck.KEY, "TIMEOUT|2|2026-12-24T00:00:00Z", RankingModelCheck.KEEP);

        check.record("OK");
        verify(redis).delete(RankingModelCheck.KEY);
    }

    @Test
    void anUnreachableAiServerSaysNothingAboutTheModel() {
        when(ai.rankingModelStatus()).thenReturn(Mono.error(new IllegalStateException("ai down")));
        check.check();
        verify(values, never()).set(anyString(), anyString(), any(Duration.class));
        verify(redis, never()).delete(anyString());
    }

    @Test
    void theScheduledCheckStoresWhatTheAiServerReports() {
        when(ai.rankingModelStatus()).thenReturn(Mono.just("HTTP_401"));
        check.clock = Clock.fixed(FIRST, ZoneOffset.UTC);
        check.check();
        verify(values, timeout(3000)).set(RankingModelCheck.KEY, "HTTP_401|1|2026-12-24T00:00:00Z", RankingModelCheck.KEEP);
    }

    @Test
    void anUnreadableOrMissingRecordIsNoFailure() {
        when(values.get(RankingModelCheck.KEY)).thenReturn(null, "990", "HTTP_401|x|y");
        for (int i = 0; i < 3; i++) assertNull(check.current());
        when(redis.opsForValue()).thenThrow(new IllegalStateException("redis down"));
        assertNull(check.current());
    }

    @Test
    void theAiServerIsAskedWithTheInternalToken() throws Exception {
        var seen = new AtomicReference<String>();
        var code = new AtomicReference<>(200);
        HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/api/ai/ranking-model-check", exchange -> {
            seen.set(exchange.getRequestMethod() + " " + exchange.getRequestHeaders().getFirst("X-Internal-Token"));
            byte[] body = "{\"status\":\"HTTP_401\"}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(code.get(), body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            var client = new AiSearchService(WebClient.builder(), "http://127.0.0.1:" + server.getAddress().getPort(), "token");
            assertEquals("HTTP_401", client.rankingModelStatus().block(Duration.ofSeconds(5)));
            assertEquals("POST token", seen.get());
            code.set(503);
            assertThrows(RuntimeException.class, () -> client.rankingModelStatus().block(Duration.ofSeconds(5)));
        } finally {
            server.stop(0);
        }
    }
}
