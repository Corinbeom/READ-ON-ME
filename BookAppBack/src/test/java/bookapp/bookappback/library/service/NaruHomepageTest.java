package bookapp.bookappback.library.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** 화면에서 바로 여는 주소라 http(s)가 아닌 것은 버린다. */
class NaruHomepageTest {
    @Test
    void keepsOnlyWebAddresses() {
        assertEquals("https://lib.hscity.go.kr", NaruLibraryClient.homepage(" https://lib.hscity.go.kr "));
        assertEquals("http://jeongdok.sen.go.kr", NaruLibraryClient.homepage("jeongdok.sen.go.kr"));
        assertNull(NaruLibraryClient.homepage("javascript:alert(1)"));
        assertNull(NaruLibraryClient.homepage("http://user@evil.example"));
        assertNull(NaruLibraryClient.homepage("없음"));
        assertNull(NaruLibraryClient.homepage(""));
        assertNull(NaruLibraryClient.homepage(null));
    }
}
