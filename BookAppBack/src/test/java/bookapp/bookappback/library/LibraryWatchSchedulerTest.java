package bookapp.bookappback.library;

import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.book.repository.BookRepository;
import bookapp.bookappback.book.service.BookService;
import bookapp.bookappback.library.repository.LibraryWatchRepository;
import bookapp.bookappback.library.scheduler.LibraryWatchScheduler;
import bookapp.bookappback.library.service.LibraryLookupService;
import bookapp.bookappback.library.service.LibraryWatchService;
import bookapp.bookappback.notification.entity.NotificationType;
import bookapp.bookappback.notification.repository.NotificationRepository;
import bookapp.bookappback.push.repository.WebPushSubscriptionRepository;
import bookapp.bookappback.push.service.PushGateway;
import bookapp.bookappback.push.service.WebPushService;
import bookapp.bookappback.common.exception.AppException;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import bookapp.bookappback.userbookstatus.entity.ReadingStatus;
import bookapp.bookappback.userbookstatus.entity.UserBookStatus;
import bookapp.bookappback.userbookstatus.repository.UserBookStatusRepository;
import bookapp.bookappback.userbookstatus.service.UserBookStatusService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Clock;
import java.time.Duration;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** 스케줄러 한 번 실행 = 정보나루 조회 → 감시 행 갱신 → 알림함 기록 → 웹 푸시. 날짜는 시계를 바꿔 넘긴다. */
@SpringBootTest
@ActiveProfiles("test")
class LibraryWatchSchedulerTest {
    static final FakeNaru NARU = new FakeNaru();
    static final String ISBN = "9788936434120";
    static final String ON_LOAN = "{\"response\":{\"result\":{\"hasBook\":\"Y\",\"loanAvailable\":\"N\"}}}";
    static final String AVAILABLE = "{\"response\":{\"result\":{\"hasBook\":\"Y\",\"loanAvailable\":\"Y\"}}}";

    @Autowired LibraryWatchScheduler scheduler;
    @Autowired LibraryLookupService lookup;
    @Autowired LibraryWatchService watchService;
    @Autowired WebPushService pushService;
    @Autowired UserBookStatusService shelf;
    @Autowired UserRepository users;
    @Autowired BookRepository books;
    @Autowired UserBookStatusRepository statuses;
    @Autowired LibraryWatchRepository watches;
    @Autowired NotificationRepository notifications;
    @Autowired WebPushSubscriptionRepository subscriptions;
    @MockitoBean StringRedisTemplate redis;
    @MockitoBean PushGateway gateway;
    @MockitoSpyBean BookService bookService;

    FakeRedis store;
    List<byte[]> pushed;
    User reader;
    Book book;
    int day;

    @DynamicPropertySource
    static void naru(DynamicPropertyRegistry registry) {
        registry.add("library.api.base-url", NARU::baseUrl);
    }

    @AfterAll
    static void stop() {
        NARU.close();
    }

    @BeforeEach
    void setUp() throws Exception {
        store = new FakeRedis();
        store.attach(redis);
        pushed = new ArrayList<>();
        when(gateway.enabled()).thenReturn(true);
        when(gateway.send(anyString(), anyString(), anyString(), any())).thenAnswer(call -> {
            pushed.add(call.getArgument(3));
            return 201;
        });
        NARU.existBody.clear();
        // 앞선 테스트의 감시·구독이 이번 실행에 섞이지 않게 비운다.
        watches.deleteAll();
        subscriptions.deleteAll();
        ReflectionTestUtils.setField(lookup, "dailyLimit", 25000L);
        day = 0;
        reader = users.save(User.forKakao(System.nanoTime(), "w" + (System.nanoTime() % 1000000)));
        reader.setLibraryCode("111020");
        reader.setLibraryName("서울특별시교육청정독도서관");
        reader = users.save(reader);
        book = books.findByIsbn13(ISBN).orElseGet(() -> {
            var created = new Book();
            created.setIsbn13(ISBN);
            created.setTitle("소년이 온다");
            return books.save(created);
        });
        var entry = new UserBookStatus();
        entry.setUser(reader);
        entry.setBook(book);
        entry.setStatus(ReadingStatus.TO_READ);
        statuses.save(entry);
        watchService.add(reader.getId(), book.getId());
        pushService.subscribe(reader.getId(), "https://push.example/" + reader.getId(), "p256dh-key", "auth-key");
    }

    private LibraryWatchScheduler.Report runDay(String naruBody) {
        day++;
        var clock = Clock.fixed(ZonedDateTime.of(2027, 1, day, 8, 0, 0, 0, LibraryLookupService.SEOUL).toInstant(),
                LibraryLookupService.SEOUL);
        ReflectionTestUtils.setField(scheduler, "clock", clock);
        ReflectionTestUtils.setField(lookup, "clock", clock);
        NARU.existBody.put(ISBN, naruBody);
        return scheduler.runOnce().block(Duration.ofSeconds(10));
    }

    private long alerts() {
        return notifications.findTop50ByReceiverOrderByCreatedAtDesc(reader).stream()
                .filter(n -> n.getType() == NotificationType.LIBRARY_AVAILABLE).count();
    }

    @Test
    void onlyTheOnLoanToAvailableTransitionNotifiesAndPushes() throws Exception {
        runDay(ON_LOAN);
        var becameAvailable = runDay(AVAILABLE);
        assertEquals(1, alerts());
        assertEquals(1, becameAvailable.transitions());
        assertEquals(1, becameAvailable.pushesOk());
        var payload = new ObjectMapper().readTree(pushed.get(0));
        assertEquals("/book/" + ISBN + "?nid=" + payload.path("nid").asLong(), payload.path("url").asText());
        assertTrue(payload.path("body").asText().matches("『소년이 온다』 \\d+월 \\d+일 기준 정독도서관에서 대출 가능해요"));

        runDay(AVAILABLE);
        assertEquals(1, alerts());
        runDay(ON_LOAN);
        runDay(AVAILABLE);
        assertEquals(2, alerts());
        assertEquals(2, pushed.size());
    }

    @Test
    void aBookStoredOnlyByIsbnIsNamedByItsDisplayTitle() throws Exception {
        var bare = books.save(newBook("9790000058300"));
        bare.setTitle(null);
        bare = books.save(bare);
        shelve(bare);
        watchService.add(reader.getId(), bare.getId());
        var display = new Book();
        display.setIsbn13(bare.getIsbn13());
        display.setTitle("작별하지 않는다");
        doReturn(display).when(bookService).forDisplay(argThat(book -> book != null && "9790000058300".equals(book.getIsbn13())));

        NARU.existBody.put("9790000058300", ON_LOAN);
        runDay(ON_LOAN);
        NARU.existBody.put("9790000058300", AVAILABLE);
        runDay(ON_LOAN);

        assertEquals(1, alerts());
        var payload = new ObjectMapper().readTree(pushed.get(0));
        assertTrue(payload.path("body").asText().startsWith("『작별하지 않는다』"));
    }

    @Test
    void aFirstCheckThatIsAlreadyAvailableStaysQuiet() {
        runDay(AVAILABLE);
        assertEquals(0, alerts());
        assertTrue(pushed.isEmpty());
    }

    @Test
    void anExpiredSubscriptionIsDroppedButTheInboxKeepsTheAlert() throws Exception {
        when(gateway.send(anyString(), anyString(), anyString(), any())).thenReturn(410);
        runDay(ON_LOAN);
        var report = runDay(AVAILABLE);

        assertEquals(1, report.pushesGone());
        assertTrue(subscriptions.findByUserId(reader.getId()).isEmpty());
        assertEquals(1, alerts());
    }

    @Test
    void theSecondRunOnTheSameDayDoesNothing() {
        runDay(ON_LOAN);
        day--;
        var again = runDay(AVAILABLE);
        assertFalse(again.ran());
        assertEquals(0, alerts());
    }

    @Test
    void reachingTheDailyLimitStopsLookupsAndKeepsTheLastState() {
        runDay(ON_LOAN);
        int callsBefore = NARU.existCalls.get();
        ReflectionTestUtils.setField(lookup, "dailyLimit", 0L);

        var report = runDay(AVAILABLE);

        assertTrue(report.quotaStopped());
        assertEquals(callsBefore, NARU.existCalls.get());
        assertEquals(0, alerts());
        assertEquals(Boolean.FALSE, watches.findByUserIdAndBookId(reader.getId(), book.getId()).orElseThrow().getLastAvailable());
    }

    @Test
    void watchesNeedTheShelfStopAtTwentyAndLeaveWithTheBook() {
        var stranger = books.save(newBook("9790000058001"));
        var notShelved = assertThrows(AppException.class, () -> watchService.add(reader.getId(), stranger.getId()));
        assertEquals(HttpStatus.NOT_FOUND, notShelved.getStatus());
        assertEquals("BOOK_NOT_IN_LIBRARY", notShelved.getCode());

        for (int i = 2; i <= 20; i++) {
            var extra = books.save(newBook("97900000581" + String.format("%02d", i)));
            shelve(extra);
            watchService.add(reader.getId(), extra.getId());
        }
        var oneMore = books.save(newBook("9790000058199"));
        shelve(oneMore);
        var limit = assertThrows(AppException.class, () -> watchService.add(reader.getId(), oneMore.getId()));
        assertEquals(HttpStatus.CONFLICT, limit.getStatus());
        assertEquals("WATCH_LIMIT", limit.getCode());

        shelf.removeBook(reader.getId(), book.getId());
        assertTrue(watches.findByUserIdAndBookId(reader.getId(), book.getId()).isEmpty());
        assertEquals(19, watchService.list(reader.getId()).size());
    }

    private static Book newBook(String isbn) {
        var created = new Book();
        created.setIsbn13(isbn);
        created.setTitle("책 " + isbn);
        return created;
    }

    private void shelve(Book target) {
        var entry = new UserBookStatus();
        entry.setUser(reader);
        entry.setBook(target);
        entry.setStatus(ReadingStatus.TO_READ);
        statuses.save(entry);
    }
}
