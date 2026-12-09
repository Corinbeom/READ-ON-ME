package bookapp.bookappback.library.service;

import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.book.service.BookService;
import bookapp.bookappback.library.dto.LibraryAvailability;
import bookapp.bookappback.library.entity.LibraryWatch;
import bookapp.bookappback.library.repository.LibraryWatchRepository;
import bookapp.bookappback.notification.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 스케줄러가 쓰는 DB 단계. 조회(정보나루)는 트랜잭션 밖에서 하고, 결과 반영과 알림 기록만 여기서 한 번에 커밋한다. */
@Service
@RequiredArgsConstructor
public class LibraryWatchRunner {

    public record Pair(String libCode, String libName, String isbn13) {}

    public record Pending(Long userId, Long notificationId, String title, String body, String url) {}

    private final LibraryWatchRepository watches;
    private final NotificationService notifications;
    private final BookService books;

    @Transactional(readOnly = true)
    public List<Pair> pairs() {
        return watches.findActive().stream()
                .map(watch -> new Pair(watch.getUser().getLibraryCode(), watch.getUser().getLibraryName(), watch.getBook().getIsbn13()))
                .distinct()
                .toList();
    }

    /** 확인된(OK) 결과만 반영한다. UNKNOWN·QUOTA_EXHAUSTED는 상태 변화로 보지 않고 last_available을 그대로 둔다. */
    @Transactional
    public List<Pending> apply(Map<Pair, LibraryAvailability> results, LocalDate today, LocalDateTime now) {
        var pending = new ArrayList<Pending>();
        for (LibraryWatch watch : watches.findActive()) {
            var user = watch.getUser();
            var result = results.get(new Pair(user.getLibraryCode(), user.getLibraryName(), watch.getBook().getIsbn13()));
            if (result == null || !"OK".equals(result.status())) {
                continue;
            }
            boolean available = Boolean.TRUE.equals(result.hasBook()) && Boolean.TRUE.equals(result.loanAvailable());
            if (watch.record(available, today, now)) {
                var notification = notifications.notifyLibraryAvailable(user, watch.getBook(), displayTitle(watch.getBook()),
                        shortName(user.getLibraryName()), LocalDate.parse(result.asOf()));
                pending.add(new Pending(user.getId(), notification.getId(), "대출 가능해졌어요", notification.getMessage(),
                        "/book/" + watch.getBook().getIsbn13() + "?nid=" + notification.getId()));
            }
        }
        return pending;
    }

    // books 행은 ISBN만 들고 있을 수 있어서, 서재 화면과 같은 방식으로 제목을 찾는다. 상태가 바뀐 책에만 부른다.
    private String displayTitle(Book book) {
        if (book.getTitle() != null && !book.getTitle().isBlank()) {
            return book.getTitle();
        }
        String title = books.forDisplay(book).getTitle();
        return title == null || title.isBlank() ? book.getIsbn13() : title;
    }

    static String shortName(String libName) {
        String name = libName == null ? "" : libName.replaceFirst("^.*?교육청\\s*", "").trim();
        return name.isEmpty() ? (libName == null ? "내 도서관" : libName) : name;
    }
}
