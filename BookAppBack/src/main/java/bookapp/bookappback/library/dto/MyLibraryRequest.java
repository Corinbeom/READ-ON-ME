package bookapp.bookappback.library.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record MyLibraryRequest(
        @NotBlank @Pattern(regexp = "\\d{1,20}") String libCode,
        @NotBlank @Size(max = 100) String libName
) {}
