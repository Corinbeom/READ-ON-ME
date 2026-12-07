package bookapp.bookappback.attribution;

import bookapp.bookappback.security.UserDetailsImpl;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/attribution")
public class SignupAttributionController {
    private final JdbcClient jdbc;

    // Only accounts made in the last day count, so an old user opening a ?ref link is not re-attributed.
    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void record(@AuthenticationPrincipal UserDetailsImpl user, @Valid @RequestBody Submission submission) {
        jdbc.sql("""
                INSERT INTO signup_attribution (user_id, ref)
                SELECT id, :ref FROM users
                WHERE id = :userId AND created_at >= LOCALTIMESTAMP - INTERVAL '1 day'
                ON CONFLICT (user_id) DO NOTHING
                """)
                .param("ref", submission.ref())
                .param("userId", user.getUser().getId())
                .update();
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public void malformedSubmission() {}

    public record Submission(@NotNull @Pattern(regexp = "[a-z0-9_-]{1,32}") String ref) {}
}
