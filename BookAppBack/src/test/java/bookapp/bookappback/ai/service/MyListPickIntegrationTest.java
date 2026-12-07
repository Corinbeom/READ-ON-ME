package bookapp.bookappback.ai.service;

import bookapp.bookappback.ai.dto.AiSearchSource;
import bookapp.bookappback.ai.repository.AiSearchJobRepository;
import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.book.repository.BookRepository;
import bookapp.bookappback.book.service.BookService;
import bookapp.bookappback.common.util.DataLoader;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import bookapp.bookappback.userbookstatus.entity.ReadingStatus;
import bookapp.bookappback.userbookstatus.entity.UserBookStatus;
import bookapp.bookappback.userbookstatus.repository.UserBookStatusRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** 작업 접수부터 FastAPI pick-from-list 호출, 결과 저장까지 실제 경로로 확인한다. */
@SpringBootTest
@ActiveProfiles("test")
class MyListPickIntegrationTest {
    static final HttpServer AI = startAi();
    static final AtomicReference<JsonNode> SENT = new AtomicReference<>();
    static final ObjectMapper JSON = new ObjectMapper();

    @Autowired AiSearchJobService service;
    @Autowired AiSearchJobRepository jobs;
    @Autowired UserRepository users;
    @Autowired BookRepository books;
    @Autowired UserBookStatusRepository statuses;
    @MockBean GalpiAvailability availability;
    @MockBean BookService bookService;
    @MockBean DataLoader dataLoader;

    @DynamicPropertySource
    static void ai(DynamicPropertyRegistry registry) {
        registry.add("ai.base-url", () -> "http://127.0.0.1:" + AI.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        AI.stop(0);
    }

    private static HttpServer startAi() {
        try {
            var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/ai/pick-from-list", exchange -> {
                var request = JSON.readTree(exchange.getRequestBody());
                SENT.set(request);
                var listed = request.path("books");
                byte[] body = JSON.writeValueAsBytes(List.of(
                        java.util.Map.of("isbn", listed.get(1).path("isbn13").asText(), "title", "고른 책",
                                "reason", "근거가 확인된 이유", "reason_evidence", "소개 문구", "ranking_status", "GEMINI")));
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.getResponseHeaders().set("X-Search-Outcome", "MODEL");
                exchange.getResponseHeaders().set("X-Search-Reason", "NONE");
                exchange.getResponseHeaders().set("X-Search-Basis", "MY_LIST");
                exchange.sendResponseHeaders(200, body.length);
                try (var stream = exchange.getResponseBody()) { stream.write(body); }
            });
            server.createContext("/api/ai/search", exchange -> {
                byte[] body = "[{\"isbn\":\"9791111111111\",\"title\":\"새 책\"}]".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.getResponseHeaders().set("X-Search-Outcome", "MODEL");
                exchange.sendResponseHeaders(200, body.length);
                try (var stream = exchange.getResponseBody()) { stream.write(body); }
            });
            server.start();
            return server;
        } catch (IOException failure) {
            throw new IllegalStateException(failure);
        }
    }

    private Book shelve(User user, String isbn, String title, String authors, ReadingStatus status) {
        var book = new Book();
        book.setIsbn13(isbn);
        book.setTitle(title);
        book.setAuthors(authors);
        book = books.save(book);
        var entry = new UserBookStatus();
        entry.setUser(user);
        entry.setBook(book);
        entry.setStatus(status);
        statuses.save(entry);
        return book;
    }

    @Test
    void aMyListJobAsksTheAiServerAboutTheShelfAndStoresItsPick() throws Exception {
        when(availability.state()).thenReturn(GalpiAvailability.State.AVAILABLE);
        when(availability.release()).thenReturn("reviewed-test-release");
        var user = users.save(User.forKakao(System.nanoTime(), "my" + (System.nanoTime() % 100000)));
        shelve(user, "9790000057001", "소년이 온다", "한강", ReadingStatus.TO_READ);
        shelve(user, "9790000057002", "채식주의자", "한강", ReadingStatus.TO_READ);
        shelve(user, "9790000057003", "다 읽은 책", "누군가", ReadingStatus.COMPLETED);
        var identityOnly = shelve(user, "9790000057004", null, null, ReadingStatus.TO_READ);
        var described = new Book();
        described.setIsbn13(identityOnly.getIsbn13());
        described.setTitle("데미안");
        described.setAuthors("헤르만 헤세,전영애");
        when(bookService.forDisplay(any())).thenReturn(described);

        var job = service.submit(user.getId(), "성장 소설", UUID.randomUUID().toString(), AiSearchSource.MY_LIST);
        ReflectionTestUtils.setField(service, "dispatchEnabled", true);
        try {
            service.dispatch();
            long deadline = System.currentTimeMillis() + 5000;
            while (!"SUCCEEDED".equals(service.get(user.getId(), job.id()).status()) && System.currentTimeMillis() < deadline)
                Thread.sleep(20);
        } finally {
            ReflectionTestUtils.setField(service, "dispatchEnabled", false);
        }

        var done = service.get(user.getId(), job.id());
        assertEquals("SUCCEEDED", done.status());
        var sent = SENT.get();
        assertEquals("성장 소설", sent.path("query").asText());
        assertEquals(3, sent.path("books").size());
        sent.path("books").forEach(book -> assertFalse(book.has("contents")));
        assertEquals(List.of("헤르만 헤세", "전영애"),
                JSON.convertValue(sent.path("books").findValues("authors").stream()
                        .filter(node -> node.size() == 2).findFirst().orElseThrow(), List.class));
        String picked = sent.path("books").get(1).path("isbn13").asText();
        // 한 권만 골라 왔으므로 검수 목록 검색 1위와 합쳐진다.
        assertEquals(picked, done.results().get(0).path("isbn").asText());
        assertEquals("MY_LIST", done.results().get(0).path("origin").asText());
        assertEquals("CORPUS", done.results().get(1).path("origin").asText());
        assertEquals("MY_LIST_PARTIAL", done.resultReason());
        verify(bookService, times(1)).forDisplay(any());
        jobs.deleteAll();
    }
}
