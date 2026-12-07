package bookapp.bookappback.user.service;

import bookapp.bookappback.common.exception.UserExceptions;
import bookapp.bookappback.config.JwtConfig;
import bookapp.bookappback.user.entity.RefreshToken;
import bookapp.bookappback.user.repository.RefreshTokenRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Issues opaque refresh tokens and rotates them on every use. Presenting a token that was
 * already rotated revokes its whole family, unless it happened within a short grace window
 * in which a second tab or a retried request may legitimately still hold the previous token.
 */
@Service
public class RefreshTokenService {

    static final Duration REUSE_GRACE = Duration.ofSeconds(30);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final RefreshTokenRepository tokens;
    private final JwtConfig jwtConfig;
    private final UserActivity activity;
    private final Clock clock;

    @Autowired
    public RefreshTokenService(RefreshTokenRepository tokens, JwtConfig jwtConfig, UserActivity activity) {
        this(tokens, jwtConfig, activity, Clock.systemDefaultZone());
    }

    RefreshTokenService(RefreshTokenRepository tokens, JwtConfig jwtConfig, UserActivity activity, Clock clock) {
        this.tokens = tokens;
        this.jwtConfig = jwtConfig;
        this.activity = activity;
        this.clock = clock;
    }

    public record Issued(String token, Long userId, long expiresInSeconds) {}

    @Transactional
    public Issued issue(Long userId) {
        return create(userId, UUID.randomUUID());
    }

    // A reused token's family revocation must commit even though the request is rejected.
    @Transactional(noRollbackFor = UserExceptions.InvalidRefreshTokenException.class)
    public Issued rotate(String presented) {
        LocalDateTime now = LocalDateTime.now(clock);
        RefreshToken current = tokens.findForUpdate(digest(presented))
                .orElseThrow(UserExceptions.InvalidRefreshTokenException::new);
        if (current.getRevokedAt() != null) {
            if (current.getRevokedAt().plus(REUSE_GRACE).isBefore(now)) {
                tokens.revokeFamily(current.getFamilyId(), now);
            }
            throw new UserExceptions.InvalidRefreshTokenException();
        }
        if (!current.getExpiresAt().isAfter(now)) {
            current.revoke(now);
            throw new UserExceptions.InvalidRefreshTokenException();
        }
        current.revoke(now);
        return create(current.getUserId(), current.getFamilyId());
    }

    @Transactional
    public void revoke(String presented) {
        tokens.findForUpdate(digest(presented)).ifPresent(token -> tokens.revokeFamily(token.getFamilyId(), LocalDateTime.now(clock)));
    }

    @Transactional
    public void revokeAll(Long userId) {
        tokens.revokeAllForUser(userId, LocalDateTime.now(clock));
    }

    private Issued create(Long userId, UUID family) {
        byte[] secret = new byte[32];
        RANDOM.nextBytes(secret);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
        LocalDateTime now = LocalDateTime.now(clock);
        Duration lifetime = Duration.ofDays(jwtConfig.getRefreshExpirationDays());
        tokens.save(new RefreshToken(userId, family, digest(raw), now, now.plus(lifetime)));
        // Every sign-in and session refresh passes here, so it is the one place that marks a member as seen.
        activity.touch(userId, now);
        return new Issued(raw, userId, lifetime.toSeconds());
    }

    static String digest(String raw) {
        if (raw == null || raw.isBlank() || raw.length() > 200) throw new UserExceptions.InvalidRefreshTokenException();
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
