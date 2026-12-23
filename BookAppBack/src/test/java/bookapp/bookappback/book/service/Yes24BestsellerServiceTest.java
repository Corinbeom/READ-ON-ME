package bookapp.bookappback.book.service;

import bookapp.bookappback.library.FakeRedis;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.reactive.function.client.WebClient;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

class Yes24BestsellerServiceTest {
    final AtomicInteger calls = new AtomicInteger();
    final FakeRedis redis = new FakeRedis();
    final StringRedisTemplate template = mock(StringRedisTemplate.class);
    HttpServer server;
    volatile int status = 200;
    volatile String body = page(IntStream.rangeClosed(1, 20).mapToObj(rank -> item(rank, "N", "https://www.yes24.com/product/goods/" + rank)).collect(Collectors.joining(",")));
    volatile String query;

    @BeforeEach
    void start() throws Exception {
        redis.attach(template);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/category/bestseller", exchange -> {
            calls.incrementAndGet();
            query = exchange.getRequestURI().getQuery();
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            try (var out = exchange.getResponseBody()) { out.write(bytes); }
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private Yes24BestsellerService service(String key) {
        var client = new Yes24Client(key, "http://127.0.0.1:" + server.getAddress().getPort(), Duration.ofSeconds(2),
                WebClient.builder(), new ObjectMapper());
        return new Yes24BestsellerService(client, template, new ObjectMapper(), Duration.ofHours(24));
    }

    @Test
    void tenLiteratureBooksAreAskedOnlyOnceWhileCached() {
        var service = service("test-key");

        var first = service.find().block().orElseThrow();
        var second = service.find().block().orElseThrow();

        assertEquals(10, first.books().size());
        assertEquals("책 1", first.books().get(0).title());
        assertEquals("https://image.yes24.com/goods/1/L", first.books().get(0).cover());
        assertEquals(first, second);
        assertEquals(1, calls.get());
        assertTrue(query.contains("categoryId=001001046"));
        assertEquals(Duration.ofHours(24), redis.ttl.get(Yes24BestsellerService.KEY));
    }

    @Test
    void adultGoodsAndForeignLinksAreSkippedAndRanksStayTrue() {
        body = page(String.join(",", item(1, "Y", "https://www.yes24.com/product/goods/1"),
                item(2, "N", "https://example.org/2"), item(3, "N", "https://www.yes24.com/product/goods/3")));

        var books = service("test-key").find().block().orElseThrow().books();
        assertEquals(1, books.size());
        assertEquals(3, books.get(0).rank());
    }

    @Test
    void aFailureIsRememberedBrieflySoVisitorsDoNotKeepCallingYes24() {
        status = 502;
        body = "<html>bad gateway</html>";
        var service = service("test-key");

        assertTrue(service.find().block().isEmpty());
        assertTrue(service.find().block().isEmpty());
        assertEquals(1, calls.get());
        assertEquals(Duration.ofMinutes(5), redis.ttl.get(Yes24BestsellerService.KEY));
    }

    @Test
    void withoutAKeyNothingIsCalled() {
        assertTrue(service("").find().block().isEmpty());
        assertEquals(0, calls.get());
    }

    private static String page(String items) {
        return "{\"success\":true,\"errorCode\":null,\"data\":{\"items\":[" + items + "]}}";
    }

    private static String item(int rank, String adult, String link) {
        return """
                {"sortOrder":%d,"isbn13":"9788937460586","title":"책 %d","author":"저자 저","adultYn":"%s","link":"%s",
                "cover":"https://image.yes24.com/goods/%d/L"}""".formatted(rank, rank, adult, link, rank);
    }
}
