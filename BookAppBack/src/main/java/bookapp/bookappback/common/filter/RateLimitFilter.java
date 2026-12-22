package bookapp.bookappback.common.filter;

import bookapp.bookappback.ai.service.GalpiAvailability;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.dao.DataAccessException;
import org.springframework.security.core.context.SecurityContextHolder;
import bookapp.bookappback.security.UserDetailsImpl;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;

/**
 * 로그인 사용자는 사용자 ID, 익명 도서 검색은 연결 IP를 기준으로 Redis INCR/EXPIRE 사용.
 *
 * - /api/books/search, /api/books/reading-keyword-picks, /api/books/daily-choices : 각각 분당 60회
 * - POST /api/ai/search, /api/ai/jobs : 사용자별 분당 20회 (조회 폴링 제외)
 * - POST /api/library/import/preview, /commit : 사용자별 분당 10회 (둘이 한도를 공유)
 * - POST /api/library-availability/batch : 사용자별 분당 10회 (요청마다 최대 50권)
 * - GET /api/books/{isbn}/yes24 : 사용자(비로그인은 IP)별 분당 60회
 * - GET /api/libraries : 사용자(비로그인은 IP)별 분당 30회
 * - POST /api/guest/borrowable : IP별 분당 5회 (요청마다 최대 20권), /api/guest/pick : IP별 분당 3회 (하루 한도는 서비스에서)
 *
 * Redis 키: "rate:{endpoint}:{subject}" — TTL 1분
 * INCR은 원자적 연산이므로 다중 인스턴스 환경에서도 안전.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RateLimitFilter extends OncePerRequestFilter {

    private final StringRedisTemplate redisTemplate;
    private final GalpiAvailability availability;

    private static final long BOOK_SEARCH_LIMIT = 60;
    private static final long YES24_BOOK_LIMIT = 60;
    private static final long AI_SEARCH_LIMIT    = 20;
    private static final long KAKAO_LOGIN_LIMIT = 30;
    private static final long FEEDBACK_LIMIT = 20;
    private static final long TOKEN_REFRESH_LIMIT = 30;
    private static final long LIBRARY_IMPORT_LIMIT = 10;
    private static final long LIBRARY_AVAILABILITY_LIMIT = 60;
    private static final long LIBRARY_LIST_LIMIT = 30;
    private static final long LIBRARY_AVAILABILITY_BATCH_LIMIT = 10;
    private static final long GUEST_BORROWABLE_LIMIT = 5;
    private static final long GUEST_PICK_LIMIT = 3;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();

        boolean publicPicks = "GET".equals(request.getMethod())
                && (path.equals("/api/books/reading-keyword-picks") || path.equals("/api/books/daily-choices"));
        if (path.startsWith("/api/books/search") || publicPicks) {
            String endpoint = publicPicks ? path.substring("/api/books/".length()) : "book-search";
            if (!consumeOrRespond(request, response, endpoint, BOOK_SEARCH_LIMIT)) {
                return;
            }
        } else if ("GET".equals(request.getMethod()) && path.startsWith("/api/books/") && path.endsWith("/yes24")) {
            // 한 사람이 예스24 하루 한도와 Redis 캐시 공간을 다 쓰지 못하게 한다.
            if (!consumeOrRespond(request, response, "yes24-book", YES24_BOOK_LIMIT)) return;
        } else if ("POST".equals(request.getMethod()) &&
                (path.equals("/api/users/kakao/start") || path.equals("/api/users/kakao/exchange"))) {
            if (!consumeOrRespond(request, response, path.endsWith("/start") ? "kakao-start" : "kakao-exchange", KAKAO_LOGIN_LIMIT)) {
                return;
            }
        } else if ("POST".equals(request.getMethod()) && path.equals("/api/users/token/refresh")) {
            if (!consumeOrRespond(request, response, "token-refresh", TOKEN_REFRESH_LIMIT)) return;
        } else if ("POST".equals(request.getMethod()) && path.equals("/api/feedback")) {
            if (!consumeOrRespond(request, response, "feedback", FEEDBACK_LIMIT)) return;
        } else if ("POST".equals(request.getMethod()) &&
                (path.equals("/api/library/import/preview") || path.equals("/api/library/import/commit"))) {
            var auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() instanceof UserDetailsImpl &&
                    !consumeOrRespond(request, response, "library-import", LIBRARY_IMPORT_LIMIT)) {
                return;
            }
        } else if ("GET".equals(request.getMethod()) &&
                (path.startsWith("/api/library-availability/") || path.equals("/api/libraries"))) {
            // 정보나루 일일 호출 한도를 사용자 한 명이 다 쓰지 못하게 한다.
            boolean availabilityLookup = path.startsWith("/api/library-availability/");
            var auth = SecurityContextHolder.getContext().getAuthentication();
            boolean signedIn = auth != null && auth.getPrincipal() instanceof UserDetailsImpl;
            // 도서관 목록은 가입 전 체험에도 열려 있어 비로그인도 IP로 센다.
            if ((signedIn || !availabilityLookup) &&
                    !consumeOrRespond(request, response, availabilityLookup ? "library-availability" : "library-list",
                            availabilityLookup ? LIBRARY_AVAILABILITY_LIMIT : LIBRARY_LIST_LIMIT)) {
                return;
            }
        } else if ("POST".equals(request.getMethod()) && path.equals("/api/library-availability/batch")) {
            var auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() instanceof UserDetailsImpl &&
                    !consumeOrRespond(request, response, "library-availability-batch", LIBRARY_AVAILABILITY_BATCH_LIMIT)) {
                return;
            }
        } else if ("POST".equals(request.getMethod()) &&
                (path.equals("/api/guest/borrowable") || path.equals("/api/guest/pick"))) {
            boolean pick = path.endsWith("/pick");
            if (!consumeOrRespond(request, response, pick ? "guest-pick" : "guest-borrowable",
                    pick ? GUEST_PICK_LIMIT : GUEST_BORROWABLE_LIMIT)) {
                return;
            }
        } else if ("POST".equals(request.getMethod()) &&
                (path.equals("/api/ai/search") || path.equals("/api/ai/jobs"))) {
            // Authorization rejects anonymous AI requests; do not spend Redis/API quota on them.
            var auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() instanceof UserDetailsImpl &&
                    availability.checkSubmission(request) == GalpiAvailability.State.AVAILABLE &&
                    !consumeOrRespond(request, response, "ai-search", AI_SEARCH_LIMIT)) {
                return;
            }
        }

        filterChain.doFilter(request, response);
    }

    private boolean consumeOrRespond(HttpServletRequest request, HttpServletResponse response,
                                     String endpoint, long limit) throws IOException {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        String subject = auth != null && auth.getPrincipal() instanceof UserDetailsImpl principal
                ? "user:" + principal.getUser().getId() : "ip:" + request.getRemoteAddr();
        try {
            if (tryConsume(subject, endpoint, limit)) return true;
            rejectRequest(response, request.getRequestURI());
        } catch (DataAccessException error) {
            log.warn("Rate limit store unavailable endpoint={}", endpoint);
            response.setStatus(HttpStatus.SERVICE_UNAVAILABLE.value());
            response.setHeader("Retry-After", "5");
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"error\":\"요청을 확인할 수 없습니다. 잠시 후 다시 시도해주세요.\"}");
        }
        return false;
    }

    private boolean tryConsume(String ip, String endpoint, long limit) {
        String key = "rate:" + endpoint + ":" + ip;
        Long count = redisTemplate.opsForValue().increment(key);
        if (count != null && count == 1) {
            redisTemplate.expire(key, Duration.ofMinutes(1));
        }
        return count != null && count <= limit;
    }

    private void rejectRequest(HttpServletResponse response, String path) throws IOException {
        log.warn("Rate limit 초과 [path={}]", path);
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", "60");
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"error\":\"요청이 너무 많습니다. 잠시 후 다시 시도해주세요.\"}");
    }

}
