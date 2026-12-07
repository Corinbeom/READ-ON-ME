package bookapp.bookappback.library.repository;

import bookapp.bookappback.library.entity.LibraryWatch;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface LibraryWatchRepository extends JpaRepository<LibraryWatch, Long> {

    Optional<LibraryWatch> findByUserIdAndBookId(Long userId, Long bookId);

    long countByUserId(Long userId);

    @Query("select w from LibraryWatch w join fetch w.book where w.user.id = :userId order by w.createdAt desc")
    List<LibraryWatch> findForUser(@Param("userId") Long userId);

    /** 도서관을 고른 사용자의 감시만 스케줄러가 본다. */
    @Query("select w from LibraryWatch w join fetch w.book join fetch w.user u where u.libraryCode is not null")
    List<LibraryWatch> findActive();

    @Modifying
    @Query("delete from LibraryWatch w where w.user.id = :userId and w.book.id = :bookId")
    int deleteByUserIdAndBookId(@Param("userId") Long userId, @Param("bookId") Long bookId);
}
