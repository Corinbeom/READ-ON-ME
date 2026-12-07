package bookapp.bookappback.userbookstatus.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

public final class LibraryImportDtos {

    private LibraryImportDtos() {}

    public enum ImportStatus { MATCHED, AMBIGUOUS, NOT_FOUND, ALREADY_IN_LIBRARY, LOOKUP_FAILED }

    public record PreviewRequest(@Size(max = 20_000, message = "목록이 너무 깁니다.") String text) {}

    public record ImportBook(String isbn13, String title, List<String> authors, String thumbnail,
                             String publisher, boolean inLibrary) {}

    public record PreviewItem(String line, ImportStatus status, ImportBook match, List<ImportBook> candidates) {}

    public record PreviewSummary(int total, int matched, int ambiguous, int notFound, int alreadyInLibrary,
                                 int failed, int droppedDuplicates, int droppedEmpty) {}

    public record PreviewResponse(List<PreviewItem> items, PreviewSummary summary) {}

    public record CommitRequest(
            @NotEmpty(message = "담을 책을 하나 이상 골라주세요.")
            @Size(max = 50, message = "한 번에 최대 50권까지 담을 수 있습니다.")
            List<String> isbns) {}

    public record CommitResponse(int added, int skipped, int invalid) {}
}
