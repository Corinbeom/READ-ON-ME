package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.book.service.BookService;
import bookapp.bookappback.book.repository.BookRepository;
import bookapp.bookappback.common.exception.BookExceptions;
import bookapp.bookappback.common.exception.ReadingProgressExceptions;
import bookapp.bookappback.common.exception.UserExceptions;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import bookapp.bookappback.userbookstatus.entity.ReadingStatus;
import bookapp.bookappback.userbookstatus.entity.UserBookStatus;
import bookapp.bookappback.userbookstatus.repository.UserBookStatusRepository;
import bookapp.bookappback.userbookstatus.dto.UserBookIsbnDto;
import bookapp.bookappback.userbookstatus.dto.UserLibraryResponse;
import bookapp.bookappback.book.dto.BookDto; // Import BookDto
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class UserBookStatusService {

    private final UserBookStatusRepository userBookStatusRepository;
    private final UserRepository userRepository;
    private final BookRepository bookRepository;
    private final BookService bookService;
    private final bookapp.bookappback.library.repository.LibraryWatchRepository libraryWatchRepository;

    @Transactional
    public Long updateStatusByIsbn(Long userId, String isbn, ReadingStatus status) {
        return updateStatus(userId, bookService.resolveSelectedIsbn(isbn), status).getBook().getId();
    }

    public UserBookStatus updateStatus(Long userId, Long bookId, ReadingStatus status) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UserExceptions.UserNotFoundException(userId));

        Book book = bookRepository.findById(bookId)
                .orElseThrow(() -> new BookExceptions.InvalidBookIdException(bookId));

        UserBookStatus userBookStatus = userBookStatusRepository.findByUserIdAndBookId(user.getId(), bookId)
                .orElseGet(UserBookStatus::new);

        userBookStatus.setUser(user);
        userBookStatus.setBook(book);
        userBookStatus.setStatus(status);

        return userBookStatusRepository.save(userBookStatus);
    }

    @Transactional
    public Integer updateCurrentPage(Long userId, Long bookId, int page) {
        UserBookStatus entry = userBookStatusRepository.findByUserIdAndBookId(userId, bookId)
                .filter(found -> found.getStatus() == ReadingStatus.READING)
                .orElseThrow(ReadingProgressExceptions.NotReadingException::new);
        entry.setCurrentPage(page == 0 ? null : page);
        return entry.getCurrentPage();
    }

    @Transactional
    public void removeBook(Long userId, Long bookId) {
        libraryWatchRepository.deleteByUserIdAndBookId(userId, bookId);
        userBookStatusRepository.removeLibraryEntry(userId, bookId);
    }

    public UserLibraryResponse getUserLibrary(Long userId) {
        List<UserBookStatus> userBookStatuses = userBookStatusRepository.findByUserId(userId);

        List<BookDto> toReadBooks = userBookStatuses.stream()
                .filter(ubs -> ubs.getStatus() == ReadingStatus.TO_READ)
                .map(UserBookStatus::getBook)
                .map(this::convertToDto) // Map Book to BookDto
                .collect(Collectors.toList());

        List<BookDto> readingBooks = userBookStatuses.stream()
                .filter(ubs -> ubs.getStatus() == ReadingStatus.READING)
                .map(UserBookStatus::getBook)
                .map(this::convertToDto) // Map Book to BookDto
                .collect(Collectors.toList());

        List<BookDto> completedBooks = userBookStatuses.stream()
                .filter(ubs -> ubs.getStatus() == ReadingStatus.COMPLETED)
                .map(UserBookStatus::getBook)
                .map(this::convertToDto) // Map Book to BookDto
                .collect(Collectors.toList());

        Map<Long, Integer> currentPages = userBookStatuses.stream()
                .filter(ubs -> ubs.getCurrentPage() != null)
                .collect(Collectors.toMap(ubs -> ubs.getBook().getId(), UserBookStatus::getCurrentPage));

        return new UserLibraryResponse(toReadBooks, readingBooks, completedBooks, currentPages);
    }

    private BookDto convertToDto(Book stored) {
        Book book = stored.getTitle() == null ? bookService.forDisplay(stored) : stored;
        return new BookDto(
                book.getId(),
                book.getTitle(),
                book.getAuthors(),
                book.getPublisher(),
                book.getThumbnail(),
                book.getIsbn13()
        );
    }

    public Map<Long, List<Long>> getAllUserLibraries() {
        List<UserBookStatus> allStatuses = userBookStatusRepository.findAll();

        return allStatuses.stream()
                .filter(status -> status.getStatus() == ReadingStatus.READING || status.getStatus() == ReadingStatus.COMPLETED)
                .collect(Collectors.groupingBy(
                        status -> status.getUser().getId(),
                        Collectors.mapping(status -> status.getBook().getId(), Collectors.toList())
                ));
    }

    public List<UserBookIsbnDto> getUserBooksWithIsbn(Long userId) {
        return userBookStatusRepository.findByUserId(userId).stream()
                .filter(s -> s.getBook().getIsbn13() != null)
                .map(s -> new UserBookIsbnDto(s.getBook().getIsbn13(), s.getStatus().name()))
                .collect(Collectors.toList());
    }

    public Map<Long, Map<Long, Double>> getAllUserLibrariesWeighted() {
        List<UserBookStatus> allStatuses = userBookStatusRepository.findAll();

        Map<Long, Map<Long, Double>> result = new HashMap<>();
        for (UserBookStatus status : allStatuses) {
            ReadingStatus rs = status.getStatus();
            double weight;
            if (rs == ReadingStatus.READING || rs == ReadingStatus.COMPLETED) {
                weight = 1.0;
            } else if (rs == ReadingStatus.TO_READ) {
                weight = 0.5;
            } else {
                continue;
            }
            Long userId = status.getUser().getId();
            Long bookId = status.getBook().getId();
            result.computeIfAbsent(userId, k -> new HashMap<>()).put(bookId, weight);
        }
        return result;
    }
}
