package bookapp.bookappback.guest;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public final class GuestTrialDtos {

    private GuestTrialDtos() {}

    public record BorrowableRequest(
            @NotBlank @Pattern(regexp = "\\d{1,20}") String libCode,
            @NotBlank @Size(max = 100) String libName,
            @Size(max = 4_000, message = "목록이 너무 깁니다.") String text) {}

    /** exact=false면 제목이 여러 책과 겹쳐 가장 가까운 판을 골랐다는 뜻이다. status는 LibraryAvailability와 같다. */
    public record GuestBook(String line, String isbn13, String title, List<String> authors, String thumbnail,
                            boolean exact, Boolean hasBook, Boolean loanAvailable, String status) {}

    public record BorrowableResponse(String libName, String asOf, List<GuestBook> books, List<String> missing) {}

    public record PickBook(
            @NotBlank @Pattern(regexp = "97[89]\\d{10}") String isbn13,
            @NotBlank @Size(max = 300) String title,
            @Size(max = 20) List<@Size(max = 100) String> authors) {}

    public record PickRequest(
            @NotBlank @Size(max = 200) String query,
            @NotNull @Size(min = 2, max = 20) List<@Valid PickBook> books) {}

    public record PickResponse(List<?> books, String status, String reasonCode) {}
}
