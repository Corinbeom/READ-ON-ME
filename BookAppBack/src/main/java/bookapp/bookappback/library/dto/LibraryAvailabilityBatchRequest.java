package bookapp.bookappback.library.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

/** 서재 목록 한 화면 분량(최대 50권)의 소장·대출 여부를 한 번에 묻는다. */
public record LibraryAvailabilityBatchRequest(@NotEmpty @Size(max = 50) List<String> isbns) {}
