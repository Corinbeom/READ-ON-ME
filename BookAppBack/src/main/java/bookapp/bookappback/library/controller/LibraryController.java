package bookapp.bookappback.library.controller;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.common.exception.LibraryExceptions;
import bookapp.bookappback.library.dto.LibraryAvailability;
import bookapp.bookappback.library.dto.LibraryInfo;
import bookapp.bookappback.library.dto.MyLibraryRequest;
import bookapp.bookappback.library.service.LibraryLookupService;
import bookapp.bookappback.library.service.UserLibraryService;
import bookapp.bookappback.security.UserDetailsImpl;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Mono;

import java.util.List;

@RestController
@Tag(name = "Library", description = "내 도서관과 소장·대출 조회 (도서관 정보나루)")
@SecurityRequirement(name = "bearerAuth")
@RequiredArgsConstructor
public class LibraryController {

    private final LibraryLookupService lookup;
    private final UserLibraryService myLibrary;

    @GetMapping("/api/libraries")
    @Operation(summary = "시·도 도서관 목록", description = "정보나루 libSrch 결과를 7일 캐시한다.")
    public Mono<ResponseEntity<ApiResponse<List<LibraryInfo>>>> libraries(@RequestParam String region) {
        return lookup.libraries(region).map(list -> ResponseEntity.ok(new ApiResponse<>(true, "도서관 목록", list)));
    }

    @PutMapping("/api/users/me/library")
    @Operation(summary = "내 도서관 설정")
    public ResponseEntity<ApiResponse<UserLibraryService.MyLibrary>> setMyLibrary(
            @AuthenticationPrincipal UserDetailsImpl principal, @Valid @RequestBody MyLibraryRequest request) {
        var saved = myLibrary.set(principal.getUser().getId(), request.libCode(), request.libName());
        return ResponseEntity.ok(new ApiResponse<>(true, "내 도서관을 저장했습니다.", saved));
    }

    @DeleteMapping("/api/users/me/library")
    @Operation(summary = "내 도서관 해제")
    public ResponseEntity<ApiResponse<Void>> clearMyLibrary(@AuthenticationPrincipal UserDetailsImpl principal) {
        myLibrary.clear(principal.getUser().getId());
        return ResponseEntity.ok(new ApiResponse<>(true, "내 도서관을 해제했습니다."));
    }

    @GetMapping("/api/library-availability/{isbn13}")
    @Operation(summary = "내 도서관 소장·대출 여부", description = "정보나루 bookExist(조회일 전날 기준). 도서관 미설정 시 409 LIBRARY_NOT_SET.")
    public Mono<ResponseEntity<ApiResponse<LibraryAvailability>>> availability(
            @AuthenticationPrincipal UserDetailsImpl principal, @PathVariable String isbn13) {
        if (!LibraryLookupService.isIsbn13(isbn13)) {
            throw new LibraryExceptions.InvalidIsbnException();
        }
        var library = myLibrary.find(principal.getUser().getId())
                .orElseThrow(LibraryExceptions.LibraryNotSetException::new);
        return lookup.availability(library.libCode(), library.libName(), isbn13)
                .map(result -> ResponseEntity.ok(new ApiResponse<>(true, "소장·대출 여부", result)));
    }
}
