package bookapp.bookappback.guest;

import bookapp.bookappback.book.dto.KakaoBookDto;
import bookapp.bookappback.book.dto.KakaoBookSearchResponse;
import bookapp.bookappback.book.service.KakaoSearchCacheService;
import bookapp.bookappback.library.FakeNaru;
import bookapp.bookappback.library.FakeRedis;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 로그인 없이 도서관 목록 → 붙여넣은 목록의 대출 여부까지 이어지는지, 아무것도 저장하지 않는지 확인한다. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GuestTrialControllerTest {
    static final FakeNaru NARU = new FakeNaru();
    static final String SONYEON = "9788936434120";
    static final String CHAEKSIK = "9788936433598";

    @Autowired MockMvc mvc;
    @MockitoBean StringRedisTemplate redis;
    @MockitoBean KakaoSearchCacheService kakao;
    FakeRedis store;

    @DynamicPropertySource
    static void naru(DynamicPropertyRegistry registry) {
        registry.add("library.api.base-url", NARU::baseUrl);
    }

    @AfterAll
    static void stop() {
        NARU.close();
    }

    @BeforeEach
    void setUp() {
        store = new FakeRedis();
        store.attach(redis);
        when(kakao.searchBooks(eq("소년이 온다"), anyInt(), anyInt(), anyString(), anyString()))
                .thenReturn(found(book("소년이 온다", SONYEON, "한강")));
        when(kakao.searchBooks(eq("채식주의자"), anyInt(), anyInt(), anyString(), anyString()))
                .thenReturn(found(book("채식주의자", CHAEKSIK, "한강")));
        when(kakao.searchBooks(eq("없는 책 제목"), anyInt(), anyInt(), anyString(), anyString())).thenReturn(found());
    }

    static KakaoBookDto book(String title, String isbn13, String author) {
        var dto = new KakaoBookDto();
        dto.setTitle(title);
        dto.setIsbn(isbn13);
        dto.setAuthors(List.of(author));
        return dto;
    }

    static KakaoBookSearchResponse found(KakaoBookDto... documents) {
        var response = new KakaoBookSearchResponse();
        response.setDocuments(List.of(documents));
        return response;
    }

    @Test
    void anyoneCanListLibrariesAndCheckAPastedListWithoutSigningIn() throws Exception {
        var libraries = mvc.perform(get("/api/libraries").param("region", "11"))
                .andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(libraries))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].libName").value("정독도서관"));

        NARU.existBody.put(CHAEKSIK, "{\"response\":{\"result\":{\"hasBook\":\"Y\",\"loanAvailable\":\"N\"}}}");
        try {
            var pending = mvc.perform(post("/api/guest/borrowable").contentType(MediaType.APPLICATION_JSON)
                            .content("{\"libCode\":\"111020\",\"libName\":\"정독도서관\",\"text\":\"소년이 온다\\n채식주의자\\n없는 책 제목\"}"))
                    .andExpect(request().asyncStarted()).andReturn();
            mvc.perform(asyncDispatch(pending))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.libName").value("정독도서관"))
                    .andExpect(jsonPath("$.data.asOf").value(LocalDate.now(ZoneId.of("Asia/Seoul")).minusDays(1).toString()))
                    .andExpect(jsonPath("$.data.books.length()").value(2))
                    .andExpect(jsonPath("$.data.books[0].isbn13").value(SONYEON))
                    .andExpect(jsonPath("$.data.books[0].loanAvailable").value(true))
                    .andExpect(jsonPath("$.data.books[0].exact").value(true))
                    .andExpect(jsonPath("$.data.books[1].hasBook").value(true))
                    .andExpect(jsonPath("$.data.books[1].loanAvailable").value(false))
                    .andExpect(jsonPath("$.data.missing[0]").value("없는 책 제목"));
        } finally {
            NARU.existBody.remove(CHAEKSIK);
        }
        org.junit.jupiter.api.Assertions.assertTrue(store.store.keySet().stream().anyMatch(key -> key.startsWith("guest:trial:borrowable:")));
    }

    @Test
    void oversizedListsAndOneBookPicksAreRejectedBeforeAnyLookup() throws Exception {
        int before = NARU.existCalls.get();
        String lines = String.join("\\n", java.util.stream.IntStream.range(0, 21).mapToObj(i -> "책 " + i).toList());
        mvc.perform(post("/api/guest/borrowable").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"libCode\":\"111020\",\"libName\":\"정독도서관\",\"text\":\"" + lines + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("IMPORT_TOO_MANY_LINES"));
        mvc.perform(post("/api/guest/pick").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"가볍게\",\"books\":[{\"isbn13\":\"" + SONYEON + "\",\"title\":\"소년이 온다\"}]}"))
                .andExpect(status().isBadRequest());
        org.junit.jupiter.api.Assertions.assertEquals(before, NARU.existCalls.get());
    }
}
