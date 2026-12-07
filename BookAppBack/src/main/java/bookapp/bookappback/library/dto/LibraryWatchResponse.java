package bookapp.bookappback.library.dto;

import java.time.LocalDate;

public record LibraryWatchResponse(Long bookId, String isbn13, Boolean lastAvailable, LocalDate lastCheckedOn) {}
