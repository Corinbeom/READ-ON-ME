package bookapp.bookappback.operations;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.operations.OperationsAlerts.Alert;
import bookapp.bookappback.operations.OperationsInsights.Growth;
import bookapp.bookappback.operations.OperationsInsights.GuestTrial;
import bookapp.bookappback.operations.OperationsInsights.Overview;
import bookapp.bookappback.operations.OperationsInsights.Quality;
import bookapp.bookappback.operations.OperationsInsightsService.Attention;
import bookapp.bookappback.push.service.WebPushService;
import bookapp.bookappback.security.UserDetailsImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.ZonedDateTime;
import java.util.List;
import java.util.Set;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/operations")
public class OperationsInsightsController {
    private final OperationsInsightsService insights;
    private final OperationsAlertPush alertPush;

    @GetMapping("/growth")
    public ApiResponse<Growth> growth() {
        return new ApiResponse<>(true, "성장 지표 조회 완료", insights.growth(ZonedDateTime.now()));
    }

    @GetMapping("/galpi-quality")
    public ApiResponse<Quality> galpiQuality() {
        return new ApiResponse<>(true, "갈피 품질 조회 완료", insights.quality(ZonedDateTime.now()));
    }

    private static final Set<Integer> OVERVIEW_DAYS = Set.of(1, 7, 30);

    @GetMapping("/overview")
    public ApiResponse<Overview> overview(@RequestParam(defaultValue = "7") int days) {
        if (!OVERVIEW_DAYS.contains(days)) throw new IllegalArgumentException("기간은 1일, 7일, 30일 중 하나예요.");
        return new ApiResponse<>(true, "한눈에 보기 조회 완료", insights.overview(ZonedDateTime.now(), days));
    }

    @GetMapping("/guest-trial")
    public ApiResponse<GuestTrial> guestTrial() {
        return new ApiResponse<>(true, "가입 전 체험 지표 조회 완료", insights.guestTrial(ZonedDateTime.now()));
    }

    @GetMapping("/attention")
    public ApiResponse<Attention> attention() {
        return new ApiResponse<>(true, "운영 점검 항목 조회 완료", insights.attention(ZonedDateTime.now()));
    }

    @GetMapping("/alerts")
    public ApiResponse<List<Alert>> alerts() {
        return new ApiResponse<>(true, "운영 경고 조회 완료", insights.alerts(ZonedDateTime.now()));
    }

    @PostMapping("/alerts/test-push")
    public ApiResponse<WebPushService.Delivery> testPush(@AuthenticationPrincipal UserDetailsImpl principal) {
        return new ApiResponse<>(true, "운영 알림 테스트 발송 완료", alertPush.test(principal.getUser().getId()));
    }
}
