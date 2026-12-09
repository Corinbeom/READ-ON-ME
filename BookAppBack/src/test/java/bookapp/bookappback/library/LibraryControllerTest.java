package bookapp.bookappback.library;

import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 보안 필터와 비동기(Mono) 응답을 거쳐 도서관 설정 → 소장·대출 조회가 이어지는지 확인한다. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LibraryControllerTest {
    static final FakeNaru NARU = new FakeNaru();
    static final String EMAIL = "library-reader@example.com";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder passwords;
    @MockitoBean StringRedisTemplate redis;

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
        new FakeRedis().attach(redis);
        var user = users.findByEmail(EMAIL)
                .orElseGet(() -> new User(EMAIL, passwords.encode("Password1!"), "도서관 독자", null, null));
        user.setLibraryCode(null);
        user.setLibraryName(null);
        users.saveAndFlush(user);
    }

    private String signIn() throws Exception {
        String json = mvc.perform(post("/api/users/signin").contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of("email", EMAIL, "password", "Password1!"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + mapper.readTree(json).get("data").get("access_token").asText();
    }

    @Test
    void availabilityNeedsALibraryThenAnswersAsOfYesterday() throws Exception {
        String auth = signIn();
        mvc.perform(get("/api/library-availability/9788936434120").header("Authorization", auth))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LIBRARY_NOT_SET"));

        mvc.perform(put("/api/users/me/library").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"libCode\":\"111020\",\"libName\":\"정독도서관\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.libName").value("정독도서관"));
        mvc.perform(get("/api/users/profile").header("Authorization", auth))
                .andExpect(jsonPath("$.data.library_code").value("111020"))
                .andExpect(jsonPath("$.data.library_name").value("정독도서관"));

        var pending = mvc.perform(get("/api/library-availability/9788936434120").header("Authorization", auth))
                .andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.libName").value("정독도서관"))
                .andExpect(jsonPath("$.data.hasBook").value(true))
                .andExpect(jsonPath("$.data.status").value("OK"))
                .andExpect(jsonPath("$.data.asOf").value(LocalDate.now(ZoneId.of("Asia/Seoul")).minusDays(1).toString()));
    }

    @Test
    void myLibraryDetailGivesWaysToCheckBeforeGoing() throws Exception {
        String auth = signIn();
        mvc.perform(get("/api/users/me/library").header("Authorization", auth))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LIBRARY_NOT_SET"));
        mvc.perform(put("/api/users/me/library").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"libCode\":\"111020\",\"libName\":\"정독도서관\"}"))
                .andExpect(status().isOk());

        var pending = mvc.perform(get("/api/users/me/library").header("Authorization", auth))
                .andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.libName").value("정독도서관"))
                .andExpect(jsonPath("$.data.tel").value("02-2011-5799"))
                .andExpect(jsonPath("$.data.homepage").value("http://jeongdok.sen.go.kr"))
                .andExpect(jsonPath("$.data.operatingTime").value("평일 07:00~22:00"))
                .andExpect(jsonPath("$.data.closed").value("매월 첫째·셋째 수요일"));
        org.junit.jupiter.api.Assertions.assertTrue(NARU.lastQuery.contains("libCode=111020"));
    }

    @Test
    void batchAnswersEveryBookInRequestOrderOnceALibraryIsSet() throws Exception {
        String auth = signIn();
        String body = "{\"isbns\":[\"9788936434267\",\"9791161571188\",\"9788936434267\"]}";
        mvc.perform(post("/api/library-availability/batch").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LIBRARY_NOT_SET"));

        mvc.perform(put("/api/users/me/library").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"libCode\":\"111020\",\"libName\":\"정독도서관\"}"))
                .andExpect(status().isOk());
        NARU.existBody.put("9791161571188", "{\"response\":{\"result\":{\"hasBook\":\"Y\",\"loanAvailable\":\"N\"}}}");
        try {
            var pending = mvc.perform(post("/api/library-availability/batch").header("Authorization", auth)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(request().asyncStarted()).andReturn();
            mvc.perform(asyncDispatch(pending))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.length()").value(2))
                    .andExpect(jsonPath("$.data['9788936434267'].loanAvailable").value(true))
                    .andExpect(jsonPath("$.data['9791161571188'].hasBook").value(true))
                    .andExpect(jsonPath("$.data['9791161571188'].loanAvailable").value(false))
                    .andExpect(jsonPath("$.data['9791161571188'].libName").value("정독도서관"));
        } finally {
            NARU.existBody.remove("9791161571188");
        }
    }

    @Test
    void batchRejectsBadIsbnsAndOversizedListsWithoutCallingNaru() throws Exception {
        String auth = signIn();
        int before = NARU.existCalls.get();

        mvc.perform(post("/api/library-availability/batch").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"isbns\":[\"9788936434267\",\"12345\"]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_ISBN"));
        String tooMany = mapper.writeValueAsString(Map.of("isbns",
                java.util.stream.IntStream.range(0, 51).mapToObj(i -> String.format("97889364%05d", i)).toList()));
        mvc.perform(post("/api/library-availability/batch").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content(tooMany))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/library-availability/batch").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"isbns\":[\"9788936434267\"]}"))
                .andExpect(status().isForbidden());

        org.junit.jupiter.api.Assertions.assertEquals(before, NARU.existCalls.get());
    }

    @Test
    void badInputIsRejectedWithoutCallingNaru() throws Exception {
        String auth = signIn();
        int before = NARU.existCalls.get() + NARU.listCalls.get();

        mvc.perform(get("/api/library-availability/12345").header("Authorization", auth))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_ISBN"));
        var region = mvc.perform(get("/api/libraries").param("region", "99").header("Authorization", auth))
                .andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(region))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REGION"));
        mvc.perform(put("/api/users/me/library").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"libCode\":\"abc\",\"libName\":\"\"}"))
                .andExpect(status().isBadRequest());

        org.junit.jupiter.api.Assertions.assertEquals(before, NARU.existCalls.get() + NARU.listCalls.get());
    }

    @Test
    void librariesAreListedForSignedInUsersOnly() throws Exception {
        mvc.perform(get("/api/libraries").param("region", "11")).andExpect(status().isForbidden());

        var pending = mvc.perform(get("/api/libraries").param("region", "11").header("Authorization", signIn()))
                .andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].libCode").value("111020"))
                .andExpect(jsonPath("$.data[0].address").value("서울특별시 종로구 북촌로5길 48"));
    }
}
