package bookapp.bookappback.library.service;

import bookapp.bookappback.common.exception.UserExceptions;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Service
@RequiredArgsConstructor
@Transactional
public class UserLibraryService {

    public record MyLibrary(String libCode, String libName) {}

    private final UserRepository users;

    @Transactional(readOnly = true)
    public Optional<MyLibrary> find(Long userId) {
        return Optional.of(load(userId))
                .filter(user -> user.getLibraryCode() != null)
                .map(user -> new MyLibrary(user.getLibraryCode(), user.getLibraryName()));
    }

    public MyLibrary set(Long userId, String libCode, String libName) {
        User user = load(userId);
        user.setLibraryCode(libCode);
        user.setLibraryName(libName.trim());
        return new MyLibrary(user.getLibraryCode(), user.getLibraryName());
    }

    public void clear(Long userId) {
        User user = load(userId);
        user.setLibraryCode(null);
        user.setLibraryName(null);
    }

    private User load(Long userId) {
        return users.findById(userId).orElseThrow(() -> new UserExceptions.UserNotFoundException(userId));
    }
}
