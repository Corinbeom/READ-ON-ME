package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.book.dto.KakaoBookDto;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class LibraryImportMatcherTest {

    static final String SONYEON = "9788936434120";
    static final String OTHER = "9788936433673";

    static KakaoBookDto book(String title, String isbn13, String... authors) {
        var dto = new KakaoBookDto();
        dto.setTitle(title);
        dto.setIsbn("8936434128 " + isbn13);
        dto.setAuthors(List.of(authors));
        return dto;
    }

    static LibraryImportParser.ParsedLine line(String text) {
        return LibraryImportParser.parse(text).lines().get(0);
    }

    @Test
    void firstNormalizedTitleMatchInTopFiveWins() {
        var item = LibraryImportMatcher.classify(line("소년이 온다"), List.of(
                book("소년이 온다 해설서", OTHER, "누군가"),
                book("소년이 온다(리커버)", SONYEON, "한강")), Set.of());
        assertEquals(ImportStatus.MATCHED, item.status());
        assertEquals(SONYEON, item.match().isbn13());
        assertTrue(item.candidates().isEmpty());
    }

    @Test
    void authorMismatchMakesLineAmbiguousWithTopThree() {
        var item = LibraryImportMatcher.classify(line("소년이 온다 - 김영하"), List.of(
                book("소년이 온다", SONYEON, "한강"), book("소년이 온다", OTHER, "한강"),
                book("소년", "9791190090018", "가"), book("소년2", "9788954651134", "나")), Set.of());
        assertEquals(ImportStatus.AMBIGUOUS, item.status());
        assertNull(item.match());
        assertEquals(3, item.candidates().size());
    }

    @Test
    void authorIsSubstringAfterRemovingSpacesAndPunctuation() {
        var item = LibraryImportMatcher.classify(line("파친코 - 이민진, 신승철"),
                List.of(book("파친코", SONYEON, "이 민진")), Set.of());
        assertEquals(ImportStatus.MATCHED, item.status());
    }

    @Test
    void emptyResultIsNotFound() {
        var item = LibraryImportMatcher.classify(line("없는 책"), List.of(), Set.of());
        assertEquals(ImportStatus.NOT_FOUND, item.status());
        assertEquals(List.of(), item.candidates());
    }

    @Test
    void matchAlreadyOnShelfStopsSearchAndCandidatesAreFlagged() {
        var owned = LibraryImportMatcher.classify(line("소년이 온다"),
                List.of(book("소년이 온다", SONYEON, "한강"), book("소년이 온다", OTHER, "한강")), Set.of(SONYEON));
        assertEquals(ImportStatus.ALREADY_IN_LIBRARY, owned.status());
        assertEquals(SONYEON, owned.match().isbn13());

        var ambiguous = LibraryImportMatcher.classify(line("소년"),
                List.of(book("소년이 온다", SONYEON, "한강")), Set.of(SONYEON));
        assertTrue(ambiguous.candidates().get(0).inLibrary());
    }
}
