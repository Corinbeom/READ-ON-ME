package bookapp.bookappback.userbookstatus.controller;

import bookapp.bookappback.book.dto.KakaoBookDto;
import bookapp.bookappback.book.dto.KakaoBookSearchResponse;
import bookapp.bookappback.book.service.KakaoSearchCacheService;
import bookapp.bookappback.common.util.DataLoader;
import bookapp.bookappback.security.UserDetailsImpl;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.hamcrest.Matchers.hasItem;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class LibraryImportFlowTest {

    static final String ISBN = "9788936434120";

    @Autowired MockMvc mockMvc;
    @Autowired UserRepository users;
    @MockBean KakaoSearchCacheService kakao;
    @MockBean DataLoader dataLoader;

    @AfterEach
    void clear() { SecurityContextHolder.clearContext(); }

    private void signIn() {
        User user = users.save(User.forKakao(System.nanoTime(), "imp" + (System.nanoTime() % 100000)));
        var principal = new UserDetailsImpl(user);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    private static KakaoBookSearchResponse kakaoResult() {
        var dto = new KakaoBookDto();
        dto.setTitle("소년이 온다");
        dto.setIsbn("8936434128 " + ISBN);
        dto.setAuthors(List.of("한강"));
        dto.setPublisher("창비");
        var response = new KakaoBookSearchResponse();
        response.setDocuments(List.of(dto));
        return response;
    }

    @Test
    void previewThenCommitPutsBookOnToReadShelf() throws Exception {
        signIn();
        when(kakao.searchBooks(anyString(), anyInt(), anyInt(), anyString(), anyString())).thenReturn(kakaoResult());
        when(kakao.searchBookByIsbn(anyString())).thenReturn(kakaoResult());

        var pending = mockMvc.perform(post("/api/library/import/preview").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"1. 소년이 온다 - 한강\\n2. 소년이 온다\"}"))
                .andExpect(request().asyncStarted()).andReturn();
        mockMvc.perform(asyncDispatch(pending))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].status").value("MATCHED"))
                .andExpect(jsonPath("$.data.items[0].match.isbn13").value(ISBN))
                .andExpect(jsonPath("$.data.summary.total").value(1))
                .andExpect(jsonPath("$.data.summary.droppedDuplicates").value(1));

        mockMvc.perform(post("/api/library/import/commit").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"isbns\":[\"" + ISBN + "\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.added").value(1));

        mockMvc.perform(get("/api/library"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.toReadBooks[*].isbn13", hasItem(ISBN)));

        mockMvc.perform(post("/api/library/import/commit").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"isbns\":[\"" + ISBN + "\"]}"))
                .andExpect(jsonPath("$.data.added").value(0))
                .andExpect(jsonPath("$.data.skipped").value(1));
    }

    @Test
    void rejectsEmptyAndOversizedLists() throws Exception {
        signIn();
        mockMvc.perform(post("/api/library/import/preview").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"  \\n - \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("IMPORT_EMPTY"));

        StringBuilder lines = new StringBuilder();
        for (int i = 1; i <= 51; i++) lines.append("책 ").append(i).append("\\n");
        mockMvc.perform(post("/api/library/import/preview").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"" + lines + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("IMPORT_TOO_MANY_LINES"));
    }
}
