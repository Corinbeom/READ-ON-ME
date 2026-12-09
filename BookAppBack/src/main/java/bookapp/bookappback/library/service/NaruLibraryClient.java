package bookapp.bookappback.library.service;

import bookapp.bookappback.library.dto.LibraryDetail;
import bookapp.bookappback.library.dto.LibraryInfo;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/** 도서관 정보나루 libSrch·bookExist 호출과 응답 해석. 캐시·한도는 LibraryLookupService가 맡는다. */
@Component
public class NaruLibraryClient {

    public record Holding(boolean hasBook, boolean loanAvailable) {}

    public static class NaruException extends RuntimeException {
        public NaruException(String message) {
            super(message);
        }
    }

    private static final Duration TIMEOUT = Duration.ofSeconds(10);

    private final String apiKey;
    private final WebClient webClient;
    private final ObjectMapper objectMapper;

    public NaruLibraryClient(
            @Value("${library.api.key}") String apiKey,
            @Value("${library.api.base-url:https://data4library.kr}") String baseUrl,
            WebClient.Builder webClientBuilder,
            ObjectMapper objectMapper
    ) {
        this.apiKey = apiKey;
        this.webClient = webClientBuilder.clone().baseUrl(baseUrl).build();
        this.objectMapper = objectMapper;
    }

    public Mono<List<LibraryInfo>> libraries(String region) {
        return get("/api/libSrch", uri -> uri.queryParam("region", region).queryParam("pageSize", 1000))
                .map(this::parseLibraries);
    }

    /** 도서관 한 곳의 연락처·운영 정보. 정보나루가 모르는 코드면 빈 Mono. */
    public Mono<LibraryDetail> library(String libCode) {
        return get("/api/libSrch", uri -> uri.queryParam("libCode", libCode))
                .flatMap(response -> Mono.justOrEmpty(parseDetail(response, libCode)));
    }

    static LibraryDetail parseDetail(JsonNode response, String libCode) {
        for (JsonNode wrapper : response.path("libs")) {
            JsonNode lib = wrapper.has("lib") ? wrapper.path("lib") : wrapper;
            if (!libCode.equals(lib.path("libCode").asText("").trim())) continue;
            return new LibraryDetail(libCode, lib.path("libName").asText("").trim(), text(lib, "tel"),
                    homepage(lib.path("homepage").asText("")), text(lib, "operatingTime"), text(lib, "closed"));
        }
        return null;
    }

    private static String text(JsonNode lib, String field) {
        String value = lib.path(field).asText("").trim();
        return value.isEmpty() ? null : value.length() > 200 ? value.substring(0, 200) : value;
    }

    /** 화면에서 그대로 여는 주소라 http(s)만 남긴다. 정보나루에는 스킴 없는 주소도 섞여 있다. */
    static String homepage(String raw) {
        String value = raw == null ? "" : raw.trim();
        if (value.isEmpty() || value.length() > 300 || value.chars().anyMatch(Character::isWhitespace)) return null;
        if (!value.matches("(?i)https?://.*")) {
            if (value.contains(":")) return null;
            value = "http://" + value;
        }
        try {
            var uri = java.net.URI.create(value);
            return uri.getHost() != null && uri.getHost().contains(".") && uri.getUserInfo() == null ? value : null;
        } catch (IllegalArgumentException failure) {
            return null;
        }
    }

    public Mono<Holding> holding(String libCode, String isbn13) {
        return get("/api/bookExist", uri -> uri.queryParam("libCode", libCode).queryParam("isbn13", isbn13))
                .map(NaruLibraryClient::parseHolding);
    }

    private Mono<JsonNode> get(String path, java.util.function.UnaryOperator<org.springframework.web.util.UriBuilder> params) {
        return webClient.get()
                .uri(uri -> params.apply(uri.path(path).queryParam("authKey", apiKey).queryParam("format", "json")).build())
                .retrieve()
                .bodyToMono(String.class)
                .timeout(TIMEOUT)
                .map(body -> {
                    try {
                        JsonNode response = objectMapper.readTree(body).path("response");
                        if (response.has("errCode") || response.has("error")) {
                            throw new NaruException(response.path("errCode").asText("error"));
                        }
                        return response;
                    } catch (com.fasterxml.jackson.core.JsonProcessingException failure) {
                        throw new NaruException("invalid_json");
                    }
                });
    }

    List<LibraryInfo> parseLibraries(JsonNode response) {
        var libraries = new ArrayList<LibraryInfo>();
        for (JsonNode wrapper : response.path("libs")) {
            JsonNode lib = wrapper.has("lib") ? wrapper.path("lib") : wrapper;
            String code = lib.path("libCode").asText("").trim();
            String name = lib.path("libName").asText("").trim();
            if (!code.isEmpty() && !name.isEmpty()) {
                libraries.add(new LibraryInfo(code, name, lib.path("address").asText("").trim()));
            }
        }
        return List.copyOf(libraries);
    }

    static Holding parseHolding(JsonNode response) {
        JsonNode result = response.path("result");
        String hasBook = result.path("hasBook").asText("");
        String loanAvailable = result.path("loanAvailable").asText("");
        if (!isFlag(hasBook) || !isFlag(loanAvailable)) {
            throw new NaruException("empty_result");
        }
        return new Holding("Y".equals(hasBook), "Y".equals(hasBook) && "Y".equals(loanAvailable));
    }

    private static boolean isFlag(String value) {
        return "Y".equals(value) || "N".equals(value);
    }
}
