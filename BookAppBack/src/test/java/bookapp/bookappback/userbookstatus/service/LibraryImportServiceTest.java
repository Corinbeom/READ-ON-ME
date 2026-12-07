package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.book.dto.KakaoBookSearchResponse;
import bookapp.bookappback.book.repository.BookRepository;
import bookapp.bookappback.book.service.BookService;
import bookapp.bookappback.book.service.KakaoSearchCacheService;
import bookapp.bookappback.common.exception.BookExceptions;
import bookapp.bookappback.user.repository.UserRepository;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportStatus;
import bookapp.bookappback.userbookstatus.entity.ReadingStatus;
import bookapp.bookappback.userbookstatus.entity.UserBookStatus;
import bookapp.bookappback.userbookstatus.repository.UserBookStatusRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

import static bookapp.bookappback.userbookstatus.service.LibraryImportMatcherTest.SONYEON;
import static bookapp.bookappback.userbookstatus.service.LibraryImportMatcherTest.OTHER;
import static bookapp.bookappback.userbookstatus.service.LibraryImportMatcherTest.book;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class LibraryImportServiceTest {

    KakaoSearchCacheService kakao;
    BookService bookService;
    UserBookStatusRepository statuses;
    LibraryImportService service;

    @BeforeEach
    void setUp() {
        kakao = mock(KakaoSearchCacheService.class);
        bookService = mock(BookService.class);
        statuses = mock(UserBookStatusRepository.class);
        when(statuses.findShelfEditions(1L)).thenReturn(List.of());
        service = new LibraryImportService(kakao, bookService, statuses, mock(UserRepository.class),
                mock(BookRepository.class), Duration.ofMillis(300), Duration.ofSeconds(2));
    }

    static KakaoBookSearchResponse response(Object... documents) {
        var response = new KakaoBookSearchResponse();
        response.setDocuments(java.util.Arrays.stream(documents).map(d -> (bookapp.bookappback.book.dto.KakaoBookDto) d).toList());
        return response;
    }

    @Test
    void oneFailingLookupOnlyFailsThatLine() {
        when(kakao.searchBooks(eq("소년이 온다"), anyInt(), anyInt(), anyString(), anyString()))
                .thenReturn(response(book("소년이 온다", SONYEON, "한강")));
        when(kakao.searchBooks(eq("고장난 줄"), anyInt(), anyInt(), anyString(), anyString()))
                .thenThrow(new BookExceptions.ExternalApiException("down"));

        var preview = service.preview(1L, "소년이 온다\n고장난 줄").block();

        assertEquals(List.of(ImportStatus.MATCHED, ImportStatus.LOOKUP_FAILED),
                preview.items().stream().map(item -> item.status()).toList());
        assertEquals(1, preview.summary().matched());
        assertEquals(1, preview.summary().failed());
    }

    @Test
    void slowLookupTimesOutWithoutHoldingOtherLines() {
        when(kakao.searchBooks(eq("느린 책"), anyInt(), anyInt(), anyString(), anyString())).thenAnswer(call -> {
            Thread.sleep(1_000);
            return response(book("느린 책", OTHER, "누군가"));
        });
        when(kakao.searchBooks(eq("소년이 온다"), anyInt(), anyInt(), anyString(), anyString()))
                .thenReturn(response(book("소년이 온다", SONYEON, "한강")));

        var preview = service.preview(1L, "느린 책\n소년이 온다").block();

        assertEquals(ImportStatus.LOOKUP_FAILED, preview.items().get(0).status());
        assertEquals(ImportStatus.MATCHED, preview.items().get(1).status());
    }

    @Test
    void commitKeepsExistingShelfStatusAndCountsInvalidAndFailures() {
        UserBookStatusRepository.ShelfEdition completed = new UserBookStatusRepository.ShelfEdition() {
            public String getIsbn() { return OTHER; }
            public ReadingStatus getStatus() { return ReadingStatus.COMPLETED; }
        };
        when(statuses.findShelfEditions(1L)).thenReturn(List.of(completed));
        when(bookService.resolveSelectedIsbn(SONYEON)).thenReturn(10L);
        when(bookService.resolveSelectedIsbn("9791190090018")).thenThrow(new BookExceptions.BookNotFoundException("x"));
        when(statuses.findByUserIdAndBookId(1L, 10L)).thenReturn(Optional.empty());

        var result = service.commit(1L, List.of(SONYEON, "978-89-364-3412-0", OTHER, "not-an-isbn", "9791190090018"));

        assertEquals(1, result.added());
        assertEquals(1, result.skipped());
        assertEquals(2, result.invalid());
        verify(statuses, times(1)).save(argThat((UserBookStatus saved) -> saved.getStatus() == ReadingStatus.TO_READ));
        verify(bookService, never()).resolveSelectedIsbn(OTHER);
    }
}
