package bookapp.bookappback.common.exception;

import org.springframework.http.HttpStatus;

public class ReadingProgressExceptions {

    public static class NotReadingException extends AppException {
        public NotReadingException() {
            super(HttpStatus.CONFLICT, "NOT_READING", "읽는 중인 책에만 읽은 쪽을 적을 수 있습니다.");
        }
    }
}
