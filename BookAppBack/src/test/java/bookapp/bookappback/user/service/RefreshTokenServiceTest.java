package bookapp.bookappback.user.service;

import bookapp.bookappback.common.exception.UserExceptions;
import bookapp.bookappback.config.JwtConfig;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.RefreshTokenRepository;
import bookapp.bookappback.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.ActiveProfiles;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;

import static org.junit.jupiter.api.Assertions.*;

@DataJpaTest
@ActiveProfiles("test")
class RefreshTokenServiceTest {

    @Autowired RefreshTokenRepository tokens;
    @Autowired UserRepository users;

    private final MutableClock clock = new MutableClock();
    private RefreshTokenService service;
    private Long userId;

    @BeforeEach
    void setUp() {
        JwtConfig config = new JwtConfig("unused", 3600000L);
        config.setRefreshExpirationDays(30L);
        service = new RefreshTokenService(tokens, config, clock);
        userId = users.saveAndFlush(new User("refresh@example.com", "x", "갱신 독자", null, null)).getId();
    }

    @Test
    void rotationReplacesTheTokenAndStoresOnlyItsDigest() {
        var first = service.issue(userId);
        var second = service.rotate(first.token());

        assertNotEquals(first.token(), second.token());
        assertEquals(userId, second.userId());
        assertEquals(Duration.ofDays(30).toSeconds(), second.expiresInSeconds());
        assertTrue(tokens.findAll().stream().noneMatch(t -> t.getTokenHash().equals(first.token())));
        assertEquals(2, tokens.count());
    }

    @Test
    void reuseWithinTheGraceWindowIsRejectedWithoutRevokingTheSession() {
        var first = service.issue(userId);
        var second = service.rotate(first.token());
        clock.advance(Duration.ofSeconds(10));

        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate(first.token()));
        assertDoesNotThrow(() -> service.rotate(second.token()));
    }

    @Test
    void reuseAfterTheGraceWindowRevokesTheWholeFamily() {
        var first = service.issue(userId);
        var second = service.rotate(first.token());
        clock.advance(RefreshTokenService.REUSE_GRACE.plusSeconds(1));

        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate(first.token()));
        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate(second.token()));
    }

    @Test
    void expiredUnknownAndBlankTokensAreRejected() {
        var issued = service.issue(userId);
        clock.advance(Duration.ofDays(30));

        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate(issued.token()));
        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate("unknown"));
        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate(" "));
    }

    @Test
    void signOutRevokesOneDeviceAndPasswordChangeRevokesAll() {
        var phone = service.issue(userId);
        var laptop = service.issue(userId);

        service.revoke(phone.token());
        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate(phone.token()));
        var laptopNext = service.rotate(laptop.token());

        service.revokeAll(userId);
        assertThrows(UserExceptions.InvalidRefreshTokenException.class, () -> service.rotate(laptopNext.token()));
    }

    static class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-12-02T00:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override public ZoneId getZone() { return ZoneId.of("UTC"); }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}
