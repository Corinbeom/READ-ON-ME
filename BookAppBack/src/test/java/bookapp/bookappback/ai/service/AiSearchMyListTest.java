package bookapp.bookappback.ai.service;

import bookapp.bookappback.ai.dto.AiSearchJobResponse;
import bookapp.bookappback.ai.dto.AiSearchOutcome;
import bookapp.bookappback.ai.dto.AiSearchSource;
import bookapp.bookappback.ai.repository.AiSearchJobRepository;
import bookapp.bookappback.common.exception.AppException;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringBootTest
@ActiveProfiles("test")
class AiSearchMyListTest {
    static final Long USER = 7L;

    @Autowired AiSearchJobService service;
    @Autowired AiSearchJobRepository repository;
    @MockBean GalpiAvailability availability;
    @MockBean AiSearchService searchService;
    @MockBean MyListCandidates myList;

    @BeforeEach
    void reset() {
        when(availability.state()).thenReturn(GalpiAvailability.State.AVAILABLE);
        when(availability.release()).thenReturn("reviewed-test-release");
        repository.deleteAll();
        ReflectionTestUtils.setField(service, "dispatchEnabled", false);
    }

    @AfterEach
    void stopDispatch() {
        ReflectionTestUtils.setField(service, "dispatchEnabled", false);
    }

    private static Map<String, Object> book(String isbn) {
        return Map.of("isbn", isbn, "title", "책 " + isbn, "reason", "이유", "ranking_status", "GEMINI");
    }

    private static List<MyListCandidates.ListBook> list(int size) {
        return java.util.stream.IntStream.range(0, size)
                .mapToObj(i -> new MyListCandidates.ListBook("978893643" + (4120 + i), "목록 책 " + i, List.of("저자")))
                .toList();
    }

    private AiSearchJobResponse run(AiSearchSource source) throws Exception {
        var job = service.submit(USER, "조용한 밤에 읽을 책", UUID.randomUUID().toString(), source);
        ReflectionTestUtils.setField(service, "dispatchEnabled", true);
        service.dispatch();
        long deadline = System.currentTimeMillis() + 5000;
        while (!"SUCCEEDED".equals(service.get(USER, job.id()).status()) && System.currentTimeMillis() < deadline)
            Thread.sleep(20);
        var done = service.get(USER, job.id());
        assertEquals("SUCCEEDED", done.status(), String.valueOf(done.errorCode()));
        return done;
    }

    private static List<String> field(JsonNode results, String name) {
        var values = new java.util.ArrayList<String>();
        results.forEach(item -> values.add(item.path(name).asText()));
        return values;
    }

    @Test
    void myListPicksStayInsideTheListAndCarryTheirOrigin() throws Exception {
        var books = list(10);
        when(myList.load(USER)).thenReturn(Mono.just(books));
        when(searchService.pickFromList(anyString(), eq(books), anyString())).thenReturn(Mono.just(new AiSearchOutcome(
                List.of(book(books.get(3).isbn13()), book(books.get(7).isbn13())), "MODEL", "NONE", "MY_LIST")));

        var job = run(AiSearchSource.MY_LIST);

        var listed = books.stream().map(MyListCandidates.ListBook::isbn13).toList();
        assertTrue(listed.containsAll(field(job.results(), "isbn")));
        assertEquals(List.of("MY_LIST", "MY_LIST"), field(job.results(), "origin"));
        assertTrue(field(job.results(), "reason").stream().noneMatch(String::isBlank));
        assertEquals("MODEL", job.resultOutcome());
        verify(searchService, never()).searchWithOutcome(anyString(), anyString());
    }

    @Test
    void aListOfOneFallsBackToTheCorpusWithAReason() throws Exception {
        when(myList.load(USER)).thenReturn(Mono.just(list(1)));
        when(searchService.searchWithOutcome(anyString(), anyString())).thenReturn(Mono.just(
                new AiSearchOutcome(List.of(book("9791111111111")), "MODEL", "NONE", "NONE")));

        var job = run(AiSearchSource.MY_LIST);

        assertEquals("MY_LIST_TOO_SMALL", job.resultReason());
        assertEquals(List.of("CORPUS"), field(job.results(), "origin"));
        verify(searchService, never()).pickFromList(anyString(), any(), anyString());
    }

    @Test
    void noPickOrARejectedPickFallsBackToTheCorpus() throws Exception {
        when(myList.load(USER)).thenReturn(Mono.just(list(3)));
        when(searchService.searchWithOutcome(anyString(), anyString())).thenReturn(Mono.just(
                new AiSearchOutcome(List.of(book("9791111111111")), "MODEL", "NONE", "NONE")));
        when(searchService.pickFromList(anyString(), any(), anyString()))
                .thenReturn(Mono.just(new AiSearchOutcome(List.of(), "NO_MATCH", "MODEL_NO_MATCH", "MY_LIST")));
        assertEquals("MY_LIST_NO_MATCH", run(AiSearchSource.MY_LIST).resultReason());

        var missing = WebClientResponseException.create(404, "Not Found", null, new byte[0], StandardCharsets.UTF_8);
        when(searchService.pickFromList(anyString(), any(), anyString())).thenReturn(Mono.error(missing));
        var job = run(AiSearchSource.MY_LIST);
        assertEquals("MY_LIST_NO_MATCH", job.resultReason());
        assertEquals(List.of("CORPUS"), field(job.results(), "origin"));
    }

    @Test
    void onePickIsJoinedByTheFirstDifferentCorpusBook() throws Exception {
        var books = list(4);
        String mine = books.get(0).isbn13();
        when(myList.load(USER)).thenReturn(Mono.just(books));
        when(searchService.pickFromList(anyString(), any(), anyString()))
                .thenReturn(Mono.just(new AiSearchOutcome(List.of(book(mine)), "MODEL", "NONE", "MY_LIST")));
        when(searchService.searchWithOutcome(anyString(), anyString())).thenReturn(Mono.just(new AiSearchOutcome(
                List.of(book(mine), book("9791111111111")), "MODEL", "NONE", "NONE")));

        var job = run(AiSearchSource.MY_LIST);

        assertEquals("MY_LIST_PARTIAL", job.resultReason());
        assertEquals(List.of(mine, "9791111111111"), field(job.results(), "isbn"));
        assertEquals(List.of("MY_LIST", "CORPUS"), field(job.results(), "origin"));
    }

    @Test
    void corpusJobsNeverReadTheList() throws Exception {
        when(searchService.searchWithOutcome(anyString(), anyString())).thenReturn(Mono.just(
                new AiSearchOutcome(List.of(book("9791111111111")), "MODEL", "NONE", "NONE")));

        var job = run(AiSearchSource.CORPUS);

        assertEquals("NONE", job.resultReason());
        verifyNoInteractions(myList);
    }

    @Test
    void theSameKeyWithAnotherSourceConflictsLikeAnotherQuery() {
        service.submit(USER, "같은 검색어", "shared-key", AiSearchSource.CORPUS);
        assertEquals(service.submit(USER, "같은 검색어", "shared-key").id(),
                service.submit(USER, "같은 검색어", "shared-key", AiSearchSource.CORPUS).id());
        var sourceConflict = assertThrows(AppException.class,
                () -> service.submit(USER, "같은 검색어", "shared-key", AiSearchSource.MY_LIST));
        var queryConflict = assertThrows(AppException.class,
                () -> service.submit(USER, "다른 검색어", "shared-key", AiSearchSource.CORPUS));
        assertEquals(HttpStatus.CONFLICT, sourceConflict.getStatus());
        assertEquals(queryConflict.getCode(), sourceConflict.getCode());
    }
}
