package bookapp.bookappback.common.exception;

import org.springframework.http.HttpStatus;

public class LibraryImportExceptions {

    public static class EmptyImportException extends AppException {
        public EmptyImportException() {
            super(HttpStatus.BAD_REQUEST, "IMPORT_EMPTY", "붙여넣은 목록에 책 제목이 없습니다.");
        }
    }

    public static class TooManyLinesException extends AppException {
        public TooManyLinesException(int max) {
            super(HttpStatus.BAD_REQUEST, "IMPORT_TOO_MANY_LINES", "한 번에 최대 " + max + "권까지 담을 수 있습니다.");
        }
    }
}
