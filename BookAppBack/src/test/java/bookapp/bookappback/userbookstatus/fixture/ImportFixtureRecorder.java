package bookapp.bookappback.userbookstatus.fixture;

import bookapp.bookappback.userbookstatus.service.LibraryImportParser;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/** 고정 목록의 카카오 응답을 녹화한다. 실행: KAKAO_API_KEY=... ./gradlew recordImportFixtures */
public final class ImportFixtureRecorder {

    public static void main(String[] args) throws Exception {
        String key = System.getenv("KAKAO_API_KEY");
        if (key == null || key.isBlank()) throw new IllegalStateException("KAKAO_API_KEY가 필요합니다.");
        Path root = Path.of(args[0]);
        var lines = LibraryImportParser.parse(Files.readString(root.resolve("sample-50.txt"))).lines();
        HttpClient http = HttpClient.newHttpClient();
        Files.createDirectories(root.resolve("kakao"));
        for (int i = 0; i < lines.size(); i++) {
            String query = URLEncoder.encode(lines.get(i).title(), StandardCharsets.UTF_8);
            HttpRequest request = HttpRequest.newBuilder(URI.create(
                            "https://dapi.kakao.com/v3/search/book?query=" + query + "&page=1&size=5&sort=accuracy&target=title"))
                    .header("Authorization", "KakaoAK " + key).GET().build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) throw new IllegalStateException("Kakao " + response.statusCode() + " at line " + (i + 1));
            Files.writeString(root.resolve("kakao").resolve(String.format("%02d.json", i + 1)), response.body());
            Thread.sleep(150);
        }
        System.out.println("recorded " + lines.size() + " responses");
    }
}
