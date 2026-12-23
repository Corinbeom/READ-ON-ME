package bookapp.bookappback.book.controller;

import bookapp.bookappback.book.dto.Yes24Bestsellers;
import bookapp.bookappback.book.dto.Yes24BookInfo;
import bookapp.bookappback.book.service.Yes24BestsellerService;
import bookapp.bookappback.book.service.Yes24BookService;
import bookapp.bookappback.library.FakeRedis;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Optional;

import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 로그인하지 않아도 보안 필터와 비동기 응답을 거쳐 예스24 정보를 받는지 확인한다. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class Yes24BookControllerTest {
    static final String PATH = "/api/books/9788954697941/yes24";

    @Autowired MockMvc mvc;
    @MockitoBean StringRedisTemplate redis;
    @MockitoBean Yes24BookService yes24Books;
    @MockitoBean Yes24BestsellerService yes24Bestsellers;

    @BeforeEach
    void setUp() {
        new FakeRedis().attach(redis);
    }

    @Test
    void visitorsGetTheBookInfo() throws Exception {
        when(yes24Books.find("9788954697941")).thenReturn(Mono.just(Optional.of(
                new Yes24BookInfo(336, 9.1, "소개", "목차", "https://www.yes24.com/product/goods/1", null))));

        var pending = mvc.perform(get(PATH)).andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending)).andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.pages").value(336))
                .andExpect(jsonPath("$.data.starScore").value(9.1))
                .andExpect(jsonPath("$.data.tableOfContents").value("목차"))
                .andExpect(jsonPath("$.data.link").value("https://www.yes24.com/product/goods/1"));
    }

    @Test
    void missingInfoIsAnEmptyAnswerNotAnError() throws Exception {
        when(yes24Books.find(anyString())).thenReturn(Mono.just(Optional.empty()));

        var pending = mvc.perform(get(PATH)).andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(nullValue()));
    }

    @Test
    void visitorsGetTheBestsellers() throws Exception {
        when(yes24Bestsellers.find()).thenReturn(Mono.just(Optional.of(new Yes24Bestsellers("2026-12-23", List.of(
                new Yes24Bestsellers.Entry(1, "9788937460586", "싯다르타", "헤르만 헤세 저", null, "https://www.yes24.com/product/goods/1"))))));

        var pending = mvc.perform(get("/api/books/bestsellers")).andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.asOf").value("2026-12-23"))
                .andExpect(jsonPath("$.data.books[0].rank").value(1))
                .andExpect(jsonPath("$.data.books[0].isbn13").value("9788937460586"));
    }

    @Test
    void aWrongIsbnIsRejected() throws Exception {
        var pending = mvc.perform(get("/api/books/12345/yes24")).andExpect(request().asyncStarted()).andReturn();
        mvc.perform(asyncDispatch(pending)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_ISBN"));
    }

    @Test
    void oneVisitorIsLimitedPerMinute() throws Exception {
        when(yes24Books.find(anyString())).thenReturn(Mono.just(Optional.empty()));

        for (int i = 0; i < 60; i++) mvc.perform(get(PATH)).andExpect(status().isOk());
        mvc.perform(get(PATH)).andExpect(status().isTooManyRequests());
    }
}
