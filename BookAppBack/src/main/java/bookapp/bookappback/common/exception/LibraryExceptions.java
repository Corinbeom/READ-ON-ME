package bookapp.bookappback.common.exception;

import org.springframework.http.HttpStatus;

public class LibraryExceptions {

    public static class LibraryNotSetException extends AppException {
        public LibraryNotSetException() {
            super(HttpStatus.CONFLICT, "LIBRARY_NOT_SET", "먼저 내 도서관을 골라주세요.");
        }
    }

    public static class InvalidIsbnException extends AppException {
        public InvalidIsbnException() {
            super(HttpStatus.BAD_REQUEST, "INVALID_ISBN", "13자리 ISBN이 필요합니다.");
        }
    }

    public static class InvalidRegionException extends AppException {
        public InvalidRegionException() {
            super(HttpStatus.BAD_REQUEST, "INVALID_REGION", "지역 코드를 확인해주세요.");
        }
    }

    public static class LibraryListUnavailableException extends AppException {
        public LibraryListUnavailableException() {
            super(HttpStatus.SERVICE_UNAVAILABLE, "LIBRARY_LIST_UNAVAILABLE", "도서관 목록을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.");
        }
    }
}
