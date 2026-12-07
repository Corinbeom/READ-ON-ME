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
    @Autowired org.springframework.jdbc.core.simple.JdbcClient jdbc;

    private final MutableClock clock = new MutableClock();
    private RefreshTokenService service;
    private Long userId;

    @BeforeEach
    void setUp() {
        JwtConfig config = new JwtConfig("unused", 3600000L);
        config.setRefreshExpirationDays(30L);
        service = new RefreshTokenService(tokens, config, new UserActivity(jdbc), clock);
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

    @Test
    void signInAndRefreshMarkTheMemberSeenOncePerSeoulDay() {
        // 2026-12-02 09:00 in Seoul.
        service.issue(userId);
        var firstSeen = lastSeen();
        assertEquals(java.time.LocalDateTime.now(clock), firstSeen);

        clock.advance(Duration.ofHours(3));
        var later = service.issue(userId);
        assertEquals(firstSeen, lastSeen(), "a second visit on the same Seoul day writes nothing");

        clock.advance(Duration.ofHours(13)); // 01:00 the next Seoul day
        service.rotate(later.token());
        assertEquals(java.time.LocalDateTime.now(clock), lastSeen());
    }

    private java.time.LocalDateTime lastSeen() {
        return jdbc.sql("SELECT last_seen_at FROM users WHERE id = :id").param("id", userId)
                .query(java.time.LocalDateTime.class).single();
    }

    static class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-12-02T00:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        // Stored timestamps are local to the JVM zone, so the test clock uses it too.
        @Override public ZoneId getZone() { return ZoneId.systemDefault(); }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}
