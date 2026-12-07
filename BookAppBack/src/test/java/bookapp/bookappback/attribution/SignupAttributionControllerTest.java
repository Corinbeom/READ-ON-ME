package bookapp.bookappback.attribution;

import bookapp.bookappback.common.exception.GlobalExceptionHandler;
import bookapp.bookappback.security.UserDetailsImpl;
import bookapp.bookappback.user.entity.User;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SignupAttributionControllerTest {
    private final JdbcClient jdbc = mock(JdbcClient.class);
    private final JdbcClient.StatementSpec insert = mock(JdbcClient.StatementSpec.class, RETURNS_SELF);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new SignupAttributionController(jdbc))
            .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    @BeforeEach
    void signIn() {
        User user = new User("reader@example.com", "pw", "reader", null, null);
        user.setId(7L);
        UserDetailsImpl principal = new UserDetailsImpl(user);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void recordsTheRefForTheSignedInUser() throws Exception {
        when(jdbc.sql(anyString())).thenReturn(insert);
        mvc.perform(post("/api/attribution").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ref\":\"threads\"}"))
                .andExpect(status().isNoContent());
        verify(insert).param("ref", "threads");
        verify(insert).param("userId", 7L);
        verify(insert).update();
    }

    @Test
    void rejectsMissingOrMalformedRefs() throws Exception {
        for (String body : new String[] {
                "{",
                "{}",
                "{\"ref\":\"\"}",
                "{\"ref\":\"Threads\"}",
                "{\"ref\":\"a b\"}",
                "{\"ref\":\"" + "x".repeat(33) + "\"}"
        }) {
            mvc.perform(post("/api/attribution").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        verifyNoInteractions(jdbc);
    }
}
