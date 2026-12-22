package bookapp.bookappback.userbookstatus.controller;

import bookapp.bookappback.book.entity.Book;
import bookapp.bookappback.book.repository.BookRepository;
import bookapp.bookappback.common.util.DataLoader;
import bookapp.bookappback.security.UserDetailsImpl;
import bookapp.bookappback.user.entity.User;
import bookapp.bookappback.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class ReadingProgressFlowTest {

    @Autowired MockMvc mockMvc;
    @Autowired UserRepository users;
    @Autowired BookRepository books;
    @MockBean DataLoader dataLoader;
    private Long bookId;

    @BeforeEach
    void setUp() {
        signInAsNewUser();
        Book book = new Book();
        book.setTitle("두 사람의 인터내셔널");
        book.setIsbn13("978" + String.format("%010d", System.nanoTime() % 10_000_000_000L));
        bookId = books.save(book).getId();
    }

    @AfterEach
    void clear() { SecurityContextHolder.clearContext(); }

    private void signInAsNewUser() {
        User user = users.save(User.forKakao(System.nanoTime(), "page" + (System.nanoTime() % 100000)));
        var principal = new UserDetailsImpl(user);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    private void shelve(String status) throws Exception {
        mockMvc.perform(post("/api/library/" + bookId).param("status", status)).andExpect(status().isOk());
    }

    private ResultActions savePage(String page) throws Exception {
        return mockMvc.perform(put("/api/library/" + bookId + "/progress").contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPage\":" + page + "}"));
    }

    @Test
    void savedPageComesBackWithTheLibraryAndZeroClearsIt() throws Exception {
        shelve("READING");
        savePage("120").andExpect(status().isOk()).andExpect(jsonPath("$.data").value(120));
        mockMvc.perform(get("/api/library")).andExpect(jsonPath("$.currentPages['" + bookId + "']").value(120));

        savePage("0").andExpect(status().isOk());
        mockMvc.perform(get("/api/library")).andExpect(jsonPath("$.currentPages").isEmpty());
    }

    @Test
    void pageSurvivesAStatusChange() throws Exception {
        shelve("READING");
        savePage("120");
        shelve("COMPLETED");
        shelve("READING");
        mockMvc.perform(get("/api/library")).andExpect(jsonPath("$.currentPages['" + bookId + "']").value(120));
    }

    @Test
    void onlyBooksBeingReadAcceptAPage() throws Exception {
        savePage("10").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_READING"));
        shelve("TO_READ");
        savePage("10").andExpect(status().isConflict());
    }

    @Test
    void anotherReaderCannotChangeMyPage() throws Exception {
        shelve("READING");
        savePage("120");
        var mine = SecurityContextHolder.getContext().getAuthentication();
        signInAsNewUser();
        savePage("5").andExpect(status().isConflict());
        SecurityContextHolder.getContext().setAuthentication(mine);
        mockMvc.perform(get("/api/library")).andExpect(jsonPath("$.currentPages['" + bookId + "']").value(120));
    }

    @Test
    void rejectsImpossiblePages() throws Exception {
        shelve("READING");
        for (String page : new String[]{"-1", "10000", "null"}) savePage(page).andExpect(status().isBadRequest());
    }
}
