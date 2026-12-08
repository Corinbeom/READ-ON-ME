package bookapp.bookappback.user.controller;

import bookapp.bookappback.ai.service.ReadingKeywordService;
import bookapp.bookappback.common.dto.ApiResponse;
import bookapp.bookappback.security.UserDetailsImpl;
import bookapp.bookappback.security.dto.ChangePasswordRequest;
import bookapp.bookappback.security.dto.SignInRequest;
import bookapp.bookappback.security.dto.SignUpRequest;
import bookapp.bookappback.security.dto.TokenResponse;
import bookapp.bookappback.user.dto.UpdateProfileRequest;
import bookapp.bookappback.user.dto.UserResponse;
import bookapp.bookappback.user.service.AccountDeletionService;
import bookapp.bookappback.user.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/users")
@Tag(name = "User", description = "사용자 관리 API")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final ReadingKeywordService readingKeywordService;
    private final AccountDeletionService accountDeletion;

    @PostMapping("/signup")
    @Operation(summary = "회원가입", description = "새로운 사용자를 등록합니다.")
    @ApiResponses({
        @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "회원가입 성공"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "잘못된 요청")
    })
    public ResponseEntity<ApiResponse<UserResponse>> signUp(@Valid @RequestBody SignUpRequest request) {
        UserResponse userResponse = userService.signUp(request);
        return ResponseEntity.ok(new ApiResponse<>(true, "회원가입 성공", userResponse));
    }

    @PostMapping("/signin")
    @Operation(summary = "로그인", description = "사용자 인증을 수행하고 JWT 토큰을 발급합니다.")
    @ApiResponses({
        @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "로그인 성공"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "로그인 실패")
    })
    public ResponseEntity<ApiResponse<TokenResponse>> signIn(@Valid @RequestBody SignInRequest request) {
        TokenResponse tokenResponse = userService.signIn(request);
        return ResponseEntity.ok(new ApiResponse<>(true, "로그인 성공", tokenResponse));
    }

    public record RefreshRequest(@com.fasterxml.jackson.annotation.JsonProperty("refresh_token") @Size(max = 200) String refreshToken) {}

    @PostMapping("/token/refresh")
    @Operation(summary = "로그인 연장", description = "갱신 토큰을 새 갱신 토큰과 접근 토큰으로 교체합니다.")
    public ResponseEntity<ApiResponse<TokenResponse>> refresh(@Valid @RequestBody RefreshRequest request) {
        return ResponseEntity.ok(new ApiResponse<>(true, "로그인 연장", userService.refresh(request.refreshToken())));
    }

    @PostMapping("/signout")
    @Operation(summary = "로그아웃", description = "이 기기의 갱신 토큰 계열을 무효화합니다.")
    public ResponseEntity<ApiResponse<Void>> signOut(@RequestBody(required = false) RefreshRequest request) {
        userService.signOut(request == null ? null : request.refreshToken());
        return ResponseEntity.ok(new ApiResponse<>(true, "로그아웃", null));
    }

    @GetMapping("/profile")
    @Operation(summary = "프로필 조회", description = "현재 로그인한 사용자의 프로필 정보를 조회합니다.")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApiResponse<UserResponse>> getProfile(@AuthenticationPrincipal UserDetailsImpl userDetails) {
        UserResponse userResponse = userService.getUserProfile(userDetails.getUser().getId());
        return ResponseEntity.ok(new ApiResponse<>(true, "프로필 조회 성공", userResponse));
    }

    @PutMapping("/profile")
    @Operation(summary = "프로필 수정", description = "현재 로그인한 사용자의 프로필 정보를 수정합니다.")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApiResponse<UserResponse>> updateProfile(
            @AuthenticationPrincipal UserDetailsImpl userDetails,
            @Valid @RequestBody UpdateProfileRequest request
    ) {
        var profile = userService.updateUserProfile(userDetails.getUser().getId(), request);
        return ResponseEntity.ok(new ApiResponse<>(true, "프로필이 성공적으로 수정되었습니다.", profile));
    }

    @PostMapping("/profile/nickname-suggestion")
    @Operation(summary = "닉네임 제안", description = "현재 입력한 값과 다른, 사용 가능한 닉네임을 제안합니다.")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApiResponse<NicknameSuggestion>> suggestNickname(@Valid @RequestBody NicknameSuggestionRequest request) {
        var suggestion = new NicknameSuggestion(userService.suggestNickname(request.exclude()));
        return ResponseEntity.ok(new ApiResponse<>(true, "닉네임 제안 성공", suggestion));
    }

    public record NicknameSuggestionRequest(@Size(max = 10) String exclude) {}
    public record NicknameSuggestion(String nickname) {}

    @PutMapping("/password")
    @Operation(summary = "비밀번호 변경", description = "현재 로그인한 사용자의 비밀번호를 변경합니다.")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApiResponse<Void>> changePassword(
            @AuthenticationPrincipal UserDetailsImpl userDetails,
            @Valid @RequestBody ChangePasswordRequest request
    ) {
        userService.changePassword(userDetails.getUser().getId(), request);
        return ResponseEntity.ok(new ApiResponse<>(true, "비밀번호가 성공적으로 변경되었습니다."));
    }

    public record DeleteAccountRequest(@Size(max = 100) String password) {}

    @DeleteMapping("/me")
    @Operation(summary = "회원 탈퇴", description = "계정과 서재·리뷰·알림·추천 기록을 지웁니다. 이메일 계정은 비밀번호가 필요합니다.")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApiResponse<Void>> deleteAccount(@AuthenticationPrincipal UserDetailsImpl userDetails,
                                                           @Valid @RequestBody(required = false) DeleteAccountRequest request) {
        accountDeletion.delete(userDetails.getUser().getId(), request == null ? null : request.password());
        return ResponseEntity.ok(new ApiResponse<>(true, "탈퇴가 완료되었습니다."));
    }

    @GetMapping("/reading-keywords")
    @Operation(summary = "독서 키워드 조회", description = "사용자의 서재(완독/읽는중) 책들에서 독서 키워드를 집계합니다.")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getReadingKeywords(@AuthenticationPrincipal UserDetailsImpl userDetails) {
        Map<String, Object> result = readingKeywordService.getReadingKeywords(userDetails.getUser().getId());
        return ResponseEntity.ok(new ApiResponse<>(true, "독서 키워드 조회 성공", result));
    }
}
