package bookapp.bookappback.guest;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.guest.GuestTrialDtos.BorrowableRequest;
import bookapp.bookappback.guest.GuestTrialDtos.BorrowableResponse;
import bookapp.bookappback.guest.GuestTrialDtos.PickRequest;
import bookapp.bookappback.guest.GuestTrialDtos.PickResponse;
import bookapp.bookappback.security.UserDetailsImpl;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

@RestController
@RequestMapping("/api/guest")
@Tag(name = "Guest trial", description = "가입 전 체험: 내 목록 중 빌릴 수 있는 책 → 갈피 두 권")
@RequiredArgsConstructor
public class GuestTrialController {

    private final GuestTrialService trial;
    private final GuestTrialLog trialLog;

    @PostMapping("/borrowable")
    @Operation(summary = "붙여넣은 목록의 대출 여부", description = "최대 20줄. 정보나루 전날 기준. 아무것도 저장하지 않는다.")
    public Mono<ResponseEntity<ApiResponse<BorrowableResponse>>> borrowable(@Valid @RequestBody BorrowableRequest request) {
        return trial.borrowable(request).map(result -> ResponseEntity.ok(new ApiResponse<>(true, "대출 여부", result)));
    }

    @PostMapping("/pick")
    @Operation(summary = "갈피가 목록에서 두 권 고르기", description = "2~20권. IP당 하루 5회.")
    public Mono<ResponseEntity<ApiResponse<PickResponse>>> pick(@Valid @RequestBody PickRequest request,
                                                               HttpServletRequest servlet) {
        return trial.pick(request, "ip:" + servlet.getRemoteAddr())
                .map(result -> ResponseEntity.ok(new ApiResponse<>(true, "갈피가 골랐어요", result)));
    }

    @PostMapping("/claimed")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "체험 목록을 서재로 옮겼음을 남김", description = "로그인 필요. 계정당 한 번만 남는다.")
    public void claimed(@AuthenticationPrincipal UserDetailsImpl user) {
        trialLog.claim(user.getUser().getId());
    }
}
