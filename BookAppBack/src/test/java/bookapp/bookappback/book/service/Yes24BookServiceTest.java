package bookapp.bookappback.book.service;

import bookapp.bookappback.library.FakeRedis;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.InvalidDataAccessApiUsageException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.reactive.function.client.WebClient;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;

class Yes24BookServiceTest {
    static final String ISBN = "9788954697941";
    static final String FOUND = """
            {"success":true,"errorCode":null,"data":{"items":[{"isbn13":"9788954697941","pages":336,"starScore":9.1,
            "link":"https://www.yes24.com/product/goods/1","cover":"https://image.yes24.com/goods/1/L",
            "sideCover":"https://image.yes24.com/goods/1/SIDE/L","backCover":"https://image.yes24.com/goods/1/BACK/L","contentDetail":{
            "bookIntroduction":"<b>소개</b>입니다.<br/>둘째 줄 &amp; 끝","tableOfContents":"1장 <어린 왕자>\\r\\n2장 "}}]}}""";

    final AtomicInteger calls = new AtomicInteger();
    final FakeRedis redis = new FakeRedis();
    final StringRedisTemplate template = mock(StringRedisTemplate.class);
    HttpServer server;
    volatile int status = 200;
    volatile String body = FOUND;
    volatile long delayMillis = 0;
    volatile String sentKey;

    @BeforeEach
    void start() throws Exception {
        redis.attach(template);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/goods/itemDetail", exchange -> {
            calls.incrementAndGet();
            sentKey = exchange.getRequestHeaders().getFirst("X-Api-Key");
            try { Thread.sleep(delayMillis); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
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

    private Yes24BookService service(String key) {
        var client = new Yes24Client(key, "http://127.0.0.1:" + server.getAddress().getPort(), Duration.ofMillis(500),
                WebClient.builder(), new ObjectMapper());
        return new Yes24BookService(client, template, new ObjectMapper(), Duration.ofHours(24));
    }

    @Test
    void aBookIsCleanedAndAskedOnlyOnceWhileCached() {
        var service = service("test-key");

        var first = service.find(ISBN).block().orElseThrow();
        var second = service.find(ISBN).block().orElseThrow();

        assertEquals(336, first.pages());
        assertEquals(9.1, first.starScore());
        assertEquals("소개입니다.\n둘째 줄 & 끝", first.introduction());
        assertEquals("1장 <어린 왕자>\n2장", first.tableOfContents());
        assertEquals("https://image.yes24.com/goods/1/SIDE/L", first.covers().side());
        assertEquals(first, second);
        assertEquals(1, calls.get());
        assertEquals("test-key", sentKey);
        assertEquals(Duration.ofHours(24), redis.ttl.get("yes24:book:" + ISBN));
    }

    @Test
    void aBookYes24DoesNotHaveIsRememberedForADay() {
        status = 404;
        body = "{\"success\":false,\"data\":null,\"errorCode\":\"GOODS_002\"}";
        var service = service("test-key");

        assertTrue(service.find(ISBN).block().isEmpty());
        assertTrue(service.find(ISBN).block().isEmpty());

        assertEquals(1, calls.get());
        assertEquals(Duration.ofDays(1), redis.ttl.get("yes24:book:" + ISBN));
    }

    @Test
    void failuresAreEmptyAndNotCachedSoTheNextVisitTriesAgain() {
        var service = service("test-key");
        status = 429;
        body = "{\"success\":false,\"errorCode\":\"RATE\"}";
        assertTrue(service.find(ISBN).block().isEmpty());
        status = 502;
        body = "<html>bad gateway</html>";
        assertTrue(service.find(ISBN).block().isEmpty());
        assertTrue(redis.store.isEmpty());

        status = 200;
        body = FOUND;
        assertTrue(service.find(ISBN).block().isPresent());
        assertEquals(3, calls.get());
    }

    @Test
    void aSlowAnswerIsGivenUp() {
        delayMillis = 1500;

        assertTrue(service("test-key").find(ISBN).block(Duration.ofSeconds(5)).isEmpty());
        assertTrue(redis.store.isEmpty());
    }

    @Test
    void anotherBookOrAForeignLinkIsNotShown() {
        body = FOUND.replace(ISBN, "9788936434120");
        assertTrue(service("test-key").find(ISBN).block().isEmpty());
        redis.store.clear();
        body = FOUND.replace("https://www.yes24.com/", "https://example.org/");
        assertTrue(service("test-key").find(ISBN).block().isEmpty());
    }

    @Test
    void imagesFromAnotherHostAreDroppedButTheBookStays() {
        body = FOUND.replace("https://image.yes24.com/goods/1/SIDE", "https://example.org/SIDE");

        assertNull(service("test-key").find(ISBN).block().orElseThrow().covers());
    }

    @Test
    void aBookCachedBeforeCoversWereAddedStillLoads() {
        template.opsForValue().set("yes24:book:" + ISBN,
                "{\"pages\":336,\"starScore\":9.1,\"link\":\"https://www.yes24.com/product/goods/1\"}", Duration.ofHours(1));

        var book = service("test-key").find(ISBN).block().orElseThrow();
        assertEquals(336, book.pages());
        assertNull(book.covers());
        assertEquals(0, calls.get());
    }

    @Test
    void aFullRedisStillShowsTheBook() {
        var values = template.opsForValue();
        doThrow(new InvalidDataAccessApiUsageException("OOM command not allowed"))
                .when(values).set(anyString(), anyString(), any(Duration.class));

        assertTrue(service("test-key").find(ISBN).block().isPresent());
    }

    @Test
    void withoutAKeyNothingIsCalled() {
        assertTrue(service("").find(ISBN).block().isEmpty());
        assertEquals(0, calls.get());
    }
}
