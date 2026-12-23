package bookapp.bookappback.book.service;

import bookapp.bookappback.book.dto.Yes24BookInfo;
import bookapp.bookappback.book.dto.Yes24Bestsellers;
import bookapp.bookappback.library.service.LibraryLookupService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.HtmlUtils;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/** 예스24 Open API 상품 상세·베스트셀러 호출과 응답 해석. 캐시는 각 서비스가 맡는다. */
@Component
public class Yes24Client {

    public static class Yes24Exception extends RuntimeException {
        public Yes24Exception(String message) {
            super(message);
        }
    }

    private static final String PRODUCT_URL = "https://www.yes24.com/";
    private static final String IMAGE_URL = "https://image.yes24.com/";
    // 국내도서 종합 순위는 상위권에 수험서가 많아 "국내도서 > 소설/시/희곡"을 쓴다.
    private static final String LITERATURE = "001001046";

    private final String apiKey;
    private final Duration timeout;
    private final WebClient webClient;
    private final ObjectMapper objectMapper;

    public Yes24Client(
            @Value("${yes24.api.key:}") String apiKey,
            @Value("${yes24.api.base-url:https://apis.yes24.com}") String baseUrl,
            @Value("${yes24.api.timeout:3s}") Duration timeout,
            WebClient.Builder webClientBuilder,
            ObjectMapper objectMapper
    ) {
        this.apiKey = apiKey.trim();
        this.timeout = timeout;
        this.webClient = webClientBuilder.clone().baseUrl(baseUrl).build();
        this.objectMapper = objectMapper;
    }

    public boolean enabled() {
        return !apiKey.isEmpty();
    }

    /** 예스24에 없는 책이면 빈 Mono, 호출이 실패하면 오류. */
    public Mono<Yes24BookInfo> book(String isbn13) {
        return webClient.get()
                .uri(uri -> uri.path("/v1/goods/itemDetail").queryParam("searchType", "ISBN13")
                        .queryParam("query", isbn13).queryParam("detail", "Y").build())
                .header("X-Api-Key", apiKey)
                .exchangeToMono(response -> response.bodyToMono(String.class).defaultIfEmpty("")
                        .flatMap(body -> Mono.justOrEmpty(parse(response.statusCode().value(), body, isbn13))))
                .timeout(timeout);
    }

    Yes24BookInfo parse(int status, String body, String isbn13) {
        JsonNode response = json(status, body);
        if (status == 404 && "GOODS_002".equals(response.path("errorCode").asText())) return null;
        requireSuccess(status, response);
        for (JsonNode item : response.path("data").path("items")) {
            String link = item.path("link").asText("");
            if (!isbn13.equals(item.path("isbn13").asText()) || !link.startsWith(PRODUCT_URL)) continue;
            JsonNode content = item.path("contentDetail");
            int pages = item.path("pages").asInt();
            double starScore = item.path("starScore").asDouble();
            return new Yes24BookInfo(pages > 0 ? pages : null, starScore > 0 ? starScore : null,
                    plainText(content.path("bookIntroduction")), plainText(content.path("tableOfContents")), link, covers(item));
        }
        return null;
    }

    /** 소설/시/희곡 종합 베스트셀러. 성인 상품과 ISBN·링크가 맞지 않는 항목은 빼므로 넉넉히 받는다. */
    public Mono<List<Yes24Bestsellers.Entry>> bestsellers(int size) {
        return webClient.get()
                .uri(uri -> uri.path("/v1/category/bestseller").queryParam("categoryId", LITERATURE)
                        .queryParam("pageSize", size * 2).build())
                .header("X-Api-Key", apiKey)
                .exchangeToMono(response -> response.bodyToMono(String.class).defaultIfEmpty("")
                        .map(body -> parseBestsellers(response.statusCode().value(), body, size)))
                .timeout(timeout);
    }

    private List<Yes24Bestsellers.Entry> parseBestsellers(int status, String body, int size) {
        JsonNode response = json(status, body);
        requireSuccess(status, response);
        List<Yes24Bestsellers.Entry> books = new ArrayList<>();
        for (JsonNode item : response.path("data").path("items")) {
            String isbn13 = item.path("isbn13").asText("");
            String title = item.path("title").asText("").strip();
            String link = item.path("link").asText("");
            String cover = item.path("cover").asText("");
            int rank = item.path("sortOrder").asInt();
            if (books.size() == size) break;
            if (rank < 1 || title.isEmpty() || !LibraryLookupService.isIsbn13(isbn13) || !link.startsWith(PRODUCT_URL)
                    || !"N".equals(item.path("adultYn").asText())) continue;
            books.add(new Yes24Bestsellers.Entry(rank, isbn13, title, item.path("author").asText("").strip(),
                    cover.startsWith(IMAGE_URL) ? cover : null, link));
        }
        return books;
    }

    private JsonNode json(int status, String body) {
        try {
            return objectMapper.readTree(body);
        } catch (JsonProcessingException failure) {
            throw new Yes24Exception("invalid_json_" + status);
        }
    }

    private static void requireSuccess(int status, JsonNode response) {
        if (status != 200 || !response.path("success").asBoolean()) {
            throw new Yes24Exception("http_" + status + "_" + response.path("errorCode").asText("unknown"));
        }
    }

    private static Yes24BookInfo.Covers covers(JsonNode item) {
        String front = item.path("cover").asText("");
        String side = item.path("sideCover").asText("");
        String back = item.path("backCover").asText("");
        return front.startsWith(IMAGE_URL) && side.startsWith(IMAGE_URL) && back.startsWith(IMAGE_URL)
                ? new Yes24BookInfo.Covers(front, side, back) : null;
    }

    /** 소개와 목차에는 HTML 태그가 섞여 온다. "<어린 왕자>" 같은 제목은 태그가 아니므로 남긴다. */
    static String plainText(JsonNode node) {
        if (!node.isTextual()) return null;
        String text = node.asText().replace("\r\n", "\n").replace('\r', '\n')
                .replaceAll("(?i)<br\\s*/?>\\n?|</(p|div|li)>\\n?", "\n")
                .replaceAll("</?[a-zA-Z][^>]*>", "");
        text = HtmlUtils.htmlUnescape(text).replace('\u00a0', ' ')
                .replaceAll("[ \\t]+\\n", "\n").replaceAll("\\n{3,}", "\n\n").strip();
        return text.isEmpty() ? null : text;
    }
}
