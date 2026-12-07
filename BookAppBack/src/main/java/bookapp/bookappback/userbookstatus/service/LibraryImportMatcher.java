package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.book.dto.KakaoBookDto;
import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.book.util.IsbnNormalizer;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportBook;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportStatus;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.PreviewItem;
import bookapp.bookappback.userbookstatus.service.LibraryImportParser.ParsedLine;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** 카카오 상위 결과와 붙여넣은 한 줄을 비교해 담기 상태를 정한다. */
public final class LibraryImportMatcher {

    static final int SCAN = 5;
    static final int CANDIDATES = 3;

    private LibraryImportMatcher() {}

    public static PreviewItem classify(ParsedLine line, List<KakaoBookDto> documents, Set<String> shelfIsbns) {
        List<ImportBook> books = new ArrayList<>();
        List<KakaoBookDto> sources = new ArrayList<>();
        for (KakaoBookDto document : documents == null ? List.<KakaoBookDto>of() : documents) {
            if (books.size() == SCAN) break;
            String isbn = isbn13(document.getIsbn());
            if (isbn == null) continue;
            books.add(new ImportBook(isbn, document.getTitle(), document.getAuthors() == null ? List.of() : document.getAuthors(),
                    document.getThumbnail(), document.getPublisher(), shelfIsbns.contains(isbn)));
            sources.add(document);
        }
        if (books.isEmpty()) return new PreviewItem(line.line(), ImportStatus.NOT_FOUND, null, List.of());
        for (int i = 0; i < books.size(); i++) {
            if (!line.key().equals(Book.generateGroupTitle(sources.get(i).getTitle()))) continue;
            if (!authorMatches(line.author(), books.get(i).authors())) continue;
            ImportBook match = books.get(i);
            return new PreviewItem(line.line(), match.inLibrary() ? ImportStatus.ALREADY_IN_LIBRARY : ImportStatus.MATCHED,
                    match, List.of());
        }
        return new PreviewItem(line.line(), ImportStatus.AMBIGUOUS, null,
                List.copyOf(books.subList(0, Math.min(CANDIDATES, books.size()))));
    }

    public static PreviewItem failed(ParsedLine line) {
        return new PreviewItem(line.line(), ImportStatus.LOOKUP_FAILED, null, List.of());
    }

    static boolean authorMatches(String lineAuthor, List<String> authors) {
        if (lineAuthor == null) return true;
        String wanted = normalizeAuthor(lineAuthor.split(",")[0]);
        if (wanted.isEmpty()) return true;
        return authors.stream().map(LibraryImportMatcher::normalizeAuthor).anyMatch(author -> author.contains(wanted));
    }

    private static String normalizeAuthor(String author) {
        return author == null ? "" : author.replaceAll("[\\s·,.]", "").toLowerCase(Locale.ROOT);
    }

    private static String isbn13(String raw) {
        try {
            return IsbnNormalizer.toIsbn13(raw);
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }
}
