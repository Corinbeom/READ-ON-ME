package bookapp.bookappback.user.controller;

import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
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

import java.util.Map;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RefreshTokenFlowTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwords;
    @MockitoBean StringRedisTemplate redis;

    @BeforeEach
    void setUp() {
        @SuppressWarnings("unchecked")
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(values.increment(anyString())).thenReturn(1L);
        if (users.findByEmail("flow@example.com").isEmpty()) {
            users.saveAndFlush(new User("flow@example.com", passwords.encode("Password1!"), "흐름 독자", null, null));
        }
    }

    private JsonNode postOk(String path, Map<String, String> body) throws Exception {
        String json = mvc.perform(post(path)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return mapper.readTree(json).get("data");
    }

    @Test
    void aSignedInUserStaysSignedInByRotatingTheRefreshToken() throws Exception {
        JsonNode signIn = postOk("/api/users/signin", Map.of("email", "flow@example.com", "password", "Password1!"));
        String firstRefresh = signIn.get("refresh_token").asText();

        JsonNode refreshed = postOk("/api/users/token/refresh", Map.of("refresh_token", firstRefresh));
        String access = refreshed.get("access_token").asText();
        String secondRefresh = refreshed.get("refresh_token").asText();

        mvc.perform(get("/api/users/profile").header("Authorization", "Bearer " + access))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").value("flow@example.com"));
        mvc.perform(post("/api/users/token/refresh").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("refresh_token", firstRefresh))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("REFRESH_INVALID"));

        postOk("/api/users/signout", Map.of("refresh_token", secondRefresh));
        mvc.perform(post("/api/users/token/refresh").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("refresh_token", secondRefresh))))
                .andExpect(status().isUnauthorized());
    }
}
