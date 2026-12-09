package bookapp.bookappback.library.controller;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.common.exception.LibraryExceptions;
import bookapp.bookappback.library.dto.LibraryAvailability;
import bookapp.bookappback.library.dto.LibraryAvailabilityBatchRequest;
import bookapp.bookappback.library.dto.LibraryDetail;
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
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@Tag(name = "Library", description = "내 도서관과 소장·대출 조회 (도서관 정보나루)")
@SecurityRequirement(name = "bearerAuth")
@RequiredArgsConstructor
public class LibraryController {

    private static final int BATCH_CONCURRENCY = 4;

    private final LibraryLookupService lookup;
    private final UserLibraryService myLibrary;
    private final bookapp.bookappback.library.service.LibraryWatchService watches;

    @GetMapping("/api/libraries")
    @Operation(summary = "시·도 도서관 목록", description = "정보나루 libSrch 결과를 7일 캐시한다.")
    public Mono<ResponseEntity<ApiResponse<List<LibraryInfo>>>> libraries(@RequestParam String region) {
        return lookup.libraries(region).map(list -> ResponseEntity.ok(new ApiResponse<>(true, "도서관 목록", list)));
    }

    @GetMapping("/api/users/me/library")
    @Operation(summary = "내 도서관 연락처·운영 정보", description = "홈페이지·전화·운영시간·휴관일(정보나루 libSrch, 7일 캐시). 미설정 시 409 LIBRARY_NOT_SET.")
    public Mono<ResponseEntity<ApiResponse<LibraryDetail>>> myLibraryDetail(@AuthenticationPrincipal UserDetailsImpl principal) {
        var library = myLibrary.find(principal.getUser().getId()).orElseThrow(LibraryExceptions.LibraryNotSetException::new);
        return lookup.detail(library.libCode(), library.libName())
                .map(detail -> ResponseEntity.ok(new ApiResponse<>(true, "내 도서관", detail)));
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

    @PostMapping("/api/library-availability/batch")
    @Operation(summary = "여러 책의 내 도서관 소장·대출 여부",
            description = "ISBN 최대 50개. 책마다 단건 조회와 같은 캐시·일일 한도를 쓴다. 도서관 미설정 시 409 LIBRARY_NOT_SET.")
    public Mono<ResponseEntity<ApiResponse<Map<String, LibraryAvailability>>>> availabilities(
            @AuthenticationPrincipal UserDetailsImpl principal, @Valid @RequestBody LibraryAvailabilityBatchRequest request) {
        List<String> isbns = request.isbns().stream().distinct().toList();
        if (!isbns.stream().allMatch(LibraryLookupService::isIsbn13)) {
            throw new LibraryExceptions.InvalidIsbnException();
        }
        var library = myLibrary.find(principal.getUser().getId())
                .orElseThrow(LibraryExceptions.LibraryNotSetException::new);
        return Flux.fromIterable(isbns)
                .flatMapSequential(isbn -> lookup.availability(library.libCode(), library.libName(), isbn)
                        .map(result -> Map.entry(isbn, result)), BATCH_CONCURRENCY)
                .<Map<String, LibraryAvailability>>collect(LinkedHashMap::new, (map, entry) -> map.put(entry.getKey(), entry.getValue()))
                .map(results -> ResponseEntity.ok(new ApiResponse<>(true, "소장·대출 여부", results)));
    }

    @GetMapping("/api/library-watches")
    @Operation(summary = "대출 알림을 켠 책 목록")
    public ResponseEntity<ApiResponse<List<bookapp.bookappback.library.dto.LibraryWatchResponse>>> watches(
            @AuthenticationPrincipal UserDetailsImpl principal) {
        return ResponseEntity.ok(new ApiResponse<>(true, "대출 알림 목록", watches.list(principal.getUser().getId())));
    }

    @PostMapping("/api/library-watches/{bookId}")
    @Operation(summary = "대출 가능 알림 켜기", description = "서재에 있는 책만, 사용자당 20권까지.")
    public ResponseEntity<ApiResponse<bookapp.bookappback.library.dto.LibraryWatchResponse>> watch(
            @AuthenticationPrincipal UserDetailsImpl principal, @PathVariable Long bookId) {
        var watch = watches.add(principal.getUser().getId(), bookId);
        return ResponseEntity.status(org.springframework.http.HttpStatus.CREATED)
                .body(new ApiResponse<>(true, "대출 가능해지면 알려드릴게요.", watch));
    }

    @DeleteMapping("/api/library-watches/{bookId}")
    @Operation(summary = "대출 가능 알림 끄기")
    public ResponseEntity<ApiResponse<Void>> unwatch(@AuthenticationPrincipal UserDetailsImpl principal,
                                                     @PathVariable Long bookId) {
        watches.remove(principal.getUser().getId(), bookId);
        return ResponseEntity.ok(new ApiResponse<>(true, "대출 알림을 껐습니다."));
    }
}
