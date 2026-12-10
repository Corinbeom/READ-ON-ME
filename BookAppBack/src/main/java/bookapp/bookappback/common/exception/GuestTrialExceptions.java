package bookapp.bookappback.common.exception;

import org.springframework.http.HttpStatus;

public class GuestTrialExceptions {

    public static class DailyLimitException extends AppException {
        public DailyLimitException() {
            super(HttpStatus.TOO_MANY_REQUESTS, "GUEST_DAILY_LIMIT", "오늘 체험은 여기까지예요. 가입하면 계속 골라 받을 수 있어요.");
        }
    }

    public static class GalpiBusyException extends AppException {
        public GalpiBusyException() {
            super(HttpStatus.SERVICE_UNAVAILABLE, "GALPI_BUSY", "갈피가 다른 추천을 고르고 있어요. 잠시 후 다시 눌러 주세요.");
        }
    }

    public static class PickFailedException extends AppException {
        public PickFailedException() {
            super(HttpStatus.BAD_GATEWAY, "GUEST_PICK_FAILED", "갈피가 이번에는 고르지 못했어요. 잠시 후 다시 시도해 주세요.");
        }
    }
}
