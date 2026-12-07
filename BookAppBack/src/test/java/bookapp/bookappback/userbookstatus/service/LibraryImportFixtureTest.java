package bookapp.bookappback.userbookstatus.service;

import bookapp.bookappback.book.dto.KakaoBookSearchResponse;
import bookapp.bookappback.userbookstatus.dto.LibraryImportDtos.ImportStatus;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** 녹화한 실제 카카오 응답으로 50줄 고정 목록의 매칭률을 확인한다(재녹화: ./gradlew recordImportFixtures). */
class LibraryImportFixtureTest {

    private final ObjectMapper json = new ObjectMapper().configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

    private InputStream resource(String path) {
        InputStream stream = getClass().getResourceAsStream("/import/" + path);
        assertNotNull(stream, path);
        return stream;
    }

    @Test
    void atLeastFortyOfFiftyLinesMatch() throws Exception {
        String text = new String(resource("sample-50.txt").readAllBytes(), StandardCharsets.UTF_8);
        var lines = LibraryImportParser.parse(text).lines();
        assertEquals(50, lines.size());

        List<String> unmatched = new ArrayList<>();
        int matched = 0;
        for (int i = 0; i < lines.size(); i++) {
            var response = json.readValue(resource(String.format("kakao/%02d.json", i + 1)), KakaoBookSearchResponse.class);
            var item = LibraryImportMatcher.classify(lines.get(i), response.getDocuments(), Set.of());
            if (item.status() == ImportStatus.MATCHED) matched++;
            else unmatched.add(item.line() + "=" + item.status());
        }
        assertTrue(matched >= 40, "matched=" + matched + " unmatched=" + unmatched);
    }
}
