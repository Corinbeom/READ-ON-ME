package bookapp.bookappback.userbookstatus.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** 0은 적어 둔 쪽을 지운다는 뜻이다. */
public record ReadingProgressRequest(
        @NotNull(message = "읽은 쪽을 입력해주세요.")
        @Min(value = 0, message = "읽은 쪽은 0 이상이어야 합니다.")
        @Max(value = 9999, message = "읽은 쪽은 9999 이하여야 합니다.")
        Integer currentPage) {}
