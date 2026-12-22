package bookapp.bookappback.userbookstatus.dto;

import bookapp.bookappback.book.dto.BookDto; // Import BookDto
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;
import java.util.Map;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class UserLibraryResponse {
    private List<BookDto> toReadBooks;
    private List<BookDto> readingBooks;
    private List<BookDto> completedBooks;
    /** 책 id별로 읽은 쪽. 적지 않은 책은 빠진다. */
    private Map<Long, Integer> currentPages;
}
