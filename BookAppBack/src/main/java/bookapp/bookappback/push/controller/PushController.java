package bookapp.bookappback.push.controller;

import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.push.dto.PushSubscriptionRequest;
import bookapp.bookappback.push.dto.PushUnsubscribeRequest;
import bookapp.bookappback.push.service.WebPushService;
import bookapp.bookappback.security.UserDetailsImpl;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/push")
@Tag(name = "Push", description = "웹 푸시 구독")
@SecurityRequirement(name = "bearerAuth")
@RequiredArgsConstructor
public class PushController {

    private final WebPushService pushService;

    @GetMapping("/vapid-public-key")
    @Operation(summary = "VAPID 공개 키", description = "키가 설정되지 않았으면 빈 문자열(푸시 꺼짐).")
    public ResponseEntity<ApiResponse<Map<String, String>>> publicKey() {
        return ResponseEntity.ok(new ApiResponse<>(true, "VAPID 공개 키", Map.of("key", pushService.publicKey())));
    }

    @PostMapping("/subscriptions")
    @Operation(summary = "푸시 구독 등록", description = "같은 endpoint가 있으면 현재 사용자로 바꾼다.")
    public ResponseEntity<ApiResponse<Void>> subscribe(@AuthenticationPrincipal UserDetailsImpl principal,
                                                       @Valid @RequestBody PushSubscriptionRequest request) {
        pushService.subscribe(principal.getUser().getId(), request.endpoint(), request.keys().p256dh(), request.keys().auth());
        return ResponseEntity.status(HttpStatus.CREATED).body(new ApiResponse<>(true, "푸시 구독을 등록했습니다."));
    }

    @DeleteMapping("/subscriptions")
    @Operation(summary = "푸시 구독 해제")
    public ResponseEntity<ApiResponse<Void>> unsubscribe(@AuthenticationPrincipal UserDetailsImpl principal,
                                                         @Valid @RequestBody PushUnsubscribeRequest request) {
        pushService.unsubscribe(principal.getUser().getId(), request.endpoint());
        return ResponseEntity.ok(new ApiResponse<>(true, "푸시 구독을 해제했습니다."));
    }
}
