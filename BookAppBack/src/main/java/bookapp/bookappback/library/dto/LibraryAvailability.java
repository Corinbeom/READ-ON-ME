package bookapp.bookappback.library.dto;

/** status: OK, UNKNOWN(정보나루 오류·빈 응답), QUOTA_EXHAUSTED(오늘 호출 한도 소진). OK가 아니면 hasBook·loanAvailable은 null. */
public record LibraryAvailability(String libName, Boolean hasBook, Boolean loanAvailable, String asOf, String status) {}
