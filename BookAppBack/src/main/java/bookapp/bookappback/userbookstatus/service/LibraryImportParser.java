package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.common.exception.LibraryImportExceptions;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 붙여넣은 목록을 한 줄에 한 권씩 제목·저자로 나눈다. */
public final class LibraryImportParser {

    public static final int MAX_LINES = 50;

    private static final Pattern LIST_MARKER = Pattern.compile("^\\s*(\\d+[.)]|[-*•·▪︎]|\\[[ xX]\\])\\s*");
    private static final Pattern TRAILING_PAREN = Pattern.compile("^(.+?)\\s*\\(([^()]*)\\)\\s*$");
    private static final Pattern SEPARATOR = Pattern.compile(" (-|/|\\|) ");
    private static final Pattern NUMBER_ONLY = Pattern.compile("\\s*\\d+\\s*");

    private LibraryImportParser() {}

    public record ParsedLine(String line, String title, String author, String key) {}

    public record ParsedImport(List<ParsedLine> lines, int droppedDuplicates, int droppedEmpty) {}

    public static ParsedImport parse(String text) {
        return parse(text, MAX_LINES);
    }

    public static ParsedImport parse(String text, int maxLines) {
        if (text == null || text.isBlank()) throw new LibraryImportExceptions.EmptyImportException();
        List<ParsedLine> lines = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int duplicates = 0;
        int empty = 0;
        for (String raw : text.split("\\R")) {
            String line = raw.strip();
            if (line.isEmpty()) continue;
            String body = LIST_MARKER.matcher(line).replaceFirst("").strip();
            if (body.isEmpty()) continue;
            ParsedLine parsed = split(body);
            if (parsed.key().isEmpty()) {
                empty++;
                continue;
            }
            if (!seen.add(parsed.key())) {
                duplicates++;
                continue;
            }
            lines.add(parsed);
        }
        if (lines.isEmpty()) throw new LibraryImportExceptions.EmptyImportException();
        if (lines.size() > maxLines) throw new LibraryImportExceptions.TooManyLinesException(maxLines);
        return new ParsedImport(List.copyOf(lines), duplicates, empty);
    }

    private static ParsedLine split(String body) {
        String title = body;
        String author = null;
        Matcher paren = TRAILING_PAREN.matcher(body);
        if (paren.matches() && !NUMBER_ONLY.matcher(paren.group(2)).matches() && !paren.group(2).isBlank()) {
            title = paren.group(1);
            author = paren.group(2);
        } else {
            Matcher separator = SEPARATOR.matcher(body);
            if (separator.find()) {
                title = body.substring(0, separator.start());
                author = body.substring(separator.end());
            }
        }
        title = title.strip();
        author = author == null || author.isBlank() ? null : author.strip();
        return new ParsedLine(body, title, author, Book.generateGroupTitle(title));
    }
}
