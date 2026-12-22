package bookapp.bookappback.userbookstatus.controller;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.security.UserDetailsImpl;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos;
import bookapp.bookappback.userbookstatus.dto.ReadingProgressRequest;
import bookapp.bookappback.userbookstatus.service.LibraryImportService;
import jakarta.validation.Valid;
import reactor.core.publisher.Mono;
import bookapp.bookappback.userbookstatus.entity.ReadingStatus;
import bookapp.bookappback.userbookstatus.entity.UserBookStatus;
import bookapp.bookappback.userbookstatus.service.UserBookStatusService;
import bookapp.bookappback.userbookstatus.dto.UserLibraryResponse; // Import the new DTO
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/library")
@RequiredArgsConstructor
public class UserBookStatusController {

    private final UserBookStatusService userBookStatusService;
    private final LibraryImportService libraryImportService;

    @Value("${internal.api.token:}")
    private String internalApiToken;

    @PostMapping("/isbn/{isbn}")
    public ResponseEntity<Long> updateByIsbn(@AuthenticationPrincipal UserDetailsImpl principal,
            @PathVariable String isbn, @RequestParam ReadingStatus status) {
        return ResponseEntity.ok(userBookStatusService.updateStatusByIsbn(principal.getUser().getId(), isbn, status));
    }

    @PostMapping("/import/preview")
    public Mono<ResponseEntity<ApiResponse<LibraryImportDtos.PreviewResponse>>> previewImport(
            @AuthenticationPrincipal UserDetailsImpl principal,
            @RequestBody @Valid LibraryImportDtos.PreviewRequest request) {
        return libraryImportService.preview(principal.getUser().getId(), request.text())
                .map(preview -> ResponseEntity.ok(new ApiResponse<>(true, "목록을 확인했습니다.", preview)));
    }

    @PostMapping("/import/commit")
    public ResponseEntity<ApiResponse<LibraryImportDtos.CommitResponse>> commitImport(
            @AuthenticationPrincipal UserDetailsImpl principal,
            @RequestBody @Valid LibraryImportDtos.CommitRequest request) {
        var result = libraryImportService.commit(principal.getUser().getId(), request.isbns());
        return ResponseEntity.ok(new ApiResponse<>(true, result.added() + "권을 읽고 싶은 책에 담았습니다.", result));
    }

    @PostMapping("/{bookId}")
    public ResponseEntity<UserBookStatus> updateBookStatus(
            @AuthenticationPrincipal UserDetailsImpl userDetails,
            @PathVariable Long bookId,
            @RequestParam ReadingStatus status) {
        UserBookStatus updatedStatus = userBookStatusService.updateStatus(userDetails.getUser().getId(), bookId, status);
        return ResponseEntity.ok(updatedStatus);
    }

    @PutMapping("/{bookId}/progress")
    public ResponseEntity<ApiResponse<Integer>> updateProgress(
            @AuthenticationPrincipal UserDetailsImpl userDetails,
            @PathVariable Long bookId,
            @RequestBody @Valid ReadingProgressRequest request) {
        Integer page = userBookStatusService.updateCurrentPage(userDetails.getUser().getId(), bookId, request.currentPage());
        return ResponseEntity.ok(new ApiResponse<>(true, "읽은 쪽을 저장했습니다.", page));
    }

    @DeleteMapping("/{bookId}")
    public ResponseEntity<Void> removeBook(@AuthenticationPrincipal UserDetailsImpl userDetails, @PathVariable Long bookId) {
        userBookStatusService.removeBook(userDetails.getUser().getId(), bookId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping
    public ResponseEntity<UserLibraryResponse> getLibrary(
            @AuthenticationPrincipal UserDetailsImpl userDetails) {
        UserLibraryResponse userLibrary = userBookStatusService.getUserLibrary(userDetails.getUser().getId());
        return ResponseEntity.ok(userLibrary);
    }

    @GetMapping("/all")
    public ResponseEntity<Map<Long, List<Long>>> getAllUserLibraries(
            @RequestHeader(value = "X-Internal-Token", required = false) String token
    ) {
        // 운영 환경에서 추천용 전체 라이브러리는 내부 통신만 허용
        if (!StringUtils.hasText(internalApiToken) || !internalApiToken.equals(token)) {
            return ResponseEntity.status(401).build();
        }

        Map<Long, List<Long>> allUserLibraries = userBookStatusService.getAllUserLibraries();
        return ResponseEntity.ok(allUserLibraries);
    }
}
