package bookapp.bookappback.userbookstatus.controller;

import bookapp.bookappback.book.dto.KakaoBookDto;
import bookapp.bookappback.book.dto.KakaoBookSearchResponse;
import bookapp.bookappback.book.service.KakaoSearchCacheService;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 보안 필터를 켠 채로, 비동기(Mono) preview 응답이 로그인 사용자에게 그대로 전달되는지 확인한다. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LibraryImportSecurityTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwords;
    @MockitoBean StringRedisTemplate redis;
    @MockitoBean KakaoSearchCacheService kakao;

    @BeforeEach
    void setUp() {
        @SuppressWarnings("unchecked")
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(values.increment(anyString())).thenReturn(1L);
        if (users.findByEmail("import@example.com").isEmpty()) {
            users.saveAndFlush(new User("import@example.com", passwords.encode("Password1!"), "목록 독자", null, null));
        }
        var book = new KakaoBookDto();
        book.setTitle("소년이 온다");
        book.setIsbn("8936434128 9788936434120");
        book.setAuthors(List.of("한강"));
        var response = new KakaoBookSearchResponse();
        response.setDocuments(List.of(book));
        when(kakao.searchBooks(anyString(), anyInt(), anyInt(), anyString(), anyString())).thenReturn(response);
    }

    @Test
    void signedInPreviewSurvivesAsyncDispatch() throws Exception {
        String json = mvc.perform(post("/api/users/signin").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("email", "import@example.com", "password", "Password1!"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String access = mapper.readTree(json).get("data").get("access_token").asText();

        var pending = mvc.perform(post("/api/library/import/preview").header("Authorization", "Bearer " + access)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"text\":\"소년이 온다 - 한강\"}"))
                .andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].status").value("MATCHED"));
    }

    @Test
    void anonymousPreviewIsRejectedBeforeAnyLookup() throws Exception {
        mvc.perform(post("/api/library/import/preview").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"소년이 온다\"}"))
                .andExpect(status().isForbidden())
                .andExpect(request().asyncNotStarted());
    }
}
