package bookapp.bookappback.library.service;

import bookapp.bookappback.common.exception.LibraryExceptions;
import bookapp.bookappback.library.dto.LibraryWatchResponse;
import bookapp.bookappback.library.entity.LibraryWatch;
import bookapp.bookappback.library.repository.LibraryWatchRepository;
import bookapp.bookappback.userbookstatus.repository.UserBookStatusRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
@Transactional
public class LibraryWatchService {

    public static final int WATCH_LIMIT = 20;

    private final LibraryWatchRepository watches;
    private final UserBookStatusRepository library;

    /** 이미 감시 중이면 그대로 둔다. */
    public LibraryWatchResponse add(Long userId, Long bookId) {
        var existing = watches.findByUserIdAndBookId(userId, bookId);
        if (existing.isPresent()) {
            return toResponse(existing.get());
        }
        var entry = library.findByUserIdAndBookId(userId, bookId)
                .orElseThrow(LibraryExceptions.BookNotInLibraryException::new);
        if (watches.countByUserId(userId) >= WATCH_LIMIT) {
            throw new LibraryExceptions.WatchLimitException(WATCH_LIMIT);
        }
        return toResponse(watches.save(new LibraryWatch(entry.getUser(), entry.getBook())));
    }

    public void remove(Long userId, Long bookId) {
        watches.deleteByUserIdAndBookId(userId, bookId);
    }

    @Transactional(readOnly = true)
    public List<LibraryWatchResponse> list(Long userId) {
        return watches.findForUser(userId).stream().map(LibraryWatchService::toResponse).toList();
    }

    private static LibraryWatchResponse toResponse(LibraryWatch watch) {
        return new LibraryWatchResponse(watch.getBook().getId(), watch.getBook().getIsbn13(),
                watch.getLastAvailable(), watch.getLastCheckedOn());
    }
}
