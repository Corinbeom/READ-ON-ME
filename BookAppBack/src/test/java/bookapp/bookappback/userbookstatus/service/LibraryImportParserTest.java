package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.common.exception.AppException;
import bookapp.bookappback.userbookstatus.service.LibraryImportParser.ParsedLine;
import org.junit.jupiter.api.Test;

import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

class LibraryImportParserTest {

    private ParsedLine only(String text) {
        var parsed = LibraryImportParser.parse(text);
        assertEquals(1, parsed.lines().size());
        return parsed.lines().get(0);
    }

    @Test
    void stripsNumbersBulletsAndCheckboxesOnlyAtLineStart() {
        var parsed = LibraryImportParser.parse("1. 소년이 온다\n2) 불편한 편의점\n- 아몬드\n• 파친코\n[x] 채식주의자\n[ ] 작별하지 않는다");
        assertEquals(java.util.List.of("소년이 온다", "불편한 편의점", "아몬드", "파친코", "채식주의자", "작별하지 않는다"),
                parsed.lines().stream().map(ParsedLine::title).toList());
    }

    @Test
    void splitsAuthorOnDashSlashAndPipe() {
        assertEquals("한강", only("소년이 온다 - 한강").author());
        assertEquals("김호연", only("불편한 편의점 / 김호연").author());
        assertEquals("손원평", only("- 아몬드 | 손원평").author());
        assertEquals("아몬드", only("- 아몬드 | 손원평").title());
    }

    @Test
    void trailingParenthesesAreAuthorUnlessNumeric() {
        ParsedLine authored = only("작별하지 않는다 (한강)");
        assertEquals("작별하지 않는다", authored.title());
        assertEquals("한강", authored.author());

        ParsedLine volume = only("토지 (2)");
        assertEquals("토지 (2)", volume.title());
        assertNull(volume.author());
    }

    @Test
    void parenthesisWinsOverSeparator() {
        ParsedLine line = only("달러구트 꿈 백화점 - 주문 받습니다 (이미예)");
        assertEquals("달러구트 꿈 백화점 - 주문 받습니다", line.title());
        assertEquals("이미예", line.author());
    }

    @Test
    void titleWithoutSpacedSeparatorKeepsHyphen() {
        ParsedLine line = only("82년생 김지영");
        assertEquals("82년생 김지영", line.title());
        assertNull(line.author());
    }

    @Test
    void dropsDuplicatesByNormalizedTitleAndCountsEmptyTitles() {
        var parsed = LibraryImportParser.parse("소년이 온다\n소년이온다 - 한강\n\n-\n!!!\n파친코");
        assertEquals(2, parsed.lines().size());
        assertEquals(1, parsed.droppedDuplicates());
        assertEquals(1, parsed.droppedEmpty());
    }

    @Test
    void rejectsEmptyText() {
        assertEquals("IMPORT_EMPTY", assertThrows(AppException.class, () -> LibraryImportParser.parse("  \n - \n")).getCode());
        assertEquals("IMPORT_EMPTY", assertThrows(AppException.class, () -> LibraryImportParser.parse(null)).getCode());
    }

    @Test
    void rejectsMoreThanFiftyDistinctLines() {
        String fifty = IntStream.rangeClosed(1, 50).mapToObj(i -> "책 제목 " + i).collect(Collectors.joining("\n"));
        assertEquals(50, LibraryImportParser.parse(fifty).lines().size());
        assertEquals("IMPORT_TOO_MANY_LINES",
                assertThrows(AppException.class, () -> LibraryImportParser.parse(fifty + "\n책 제목 51")).getCode());
    }
}
