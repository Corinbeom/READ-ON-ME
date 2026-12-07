package bookapp.bookappback.library.entity;

import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.user.entity.User;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "library_watch", uniqueConstraints =
        @UniqueConstraint(name = "uk_library_watch_user_book", columnNames = {"user_id", "book_id"}))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LibraryWatch {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "book_id", nullable = false)
    private Book book;

    /** null: 아직 스케줄러가 조회하지 않음 */
    @Column(name = "last_available")
    private Boolean lastAvailable;

    @Column(name = "last_checked_on")
    private LocalDate lastCheckedOn;

    @Column(name = "notified_at")
    private LocalDateTime notifiedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public LibraryWatch(User user, Book book) {
        this.user = user;
        this.book = book;
        this.createdAt = LocalDateTime.now();
    }

    /** 오늘 결과를 기록하고, 알려야 하는 전환(false → true)이면 true. 첫 조회(null → true)는 알리지 않는다. */
    public boolean record(boolean available, LocalDate today, LocalDateTime now) {
        boolean becameAvailable = Boolean.FALSE.equals(lastAvailable) && available
                && (notifiedAt == null || !notifiedAt.toLocalDate().equals(today));
        lastAvailable = available;
        lastCheckedOn = today;
        if (becameAvailable) {
            notifiedAt = now;
        }
        return becameAvailable;
    }
}
