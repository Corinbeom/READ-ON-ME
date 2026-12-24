package bookapp.bookappback.ai.service;

import bookapp.bookappback.ai.dto.AiSearchOutcome;
import io.netty.channel.ChannelOption;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.netty.http.client.HttpClient;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import reactor.core.publisher.Mono;

@Slf4j
@Service
public class AiSearchService {

    private static final Duration PROBE_TIMEOUT = Duration.ofSeconds(3);
    private static final Duration PROBE_WAIT_CAP = Duration.ofSeconds(4);
    private static final Duration MODEL_CHECK_TIMEOUT = Duration.ofSeconds(20);

    private final WebClient webClient;
    private final String internalToken;
    @Value("${galpi.reviewed-release:}")
    private String release = "";

    public AiSearchService(
            WebClient.Builder webClientBuilder,
            @Value("${ai.base-url}") String aiBaseUrl,
            @Value("${internal.api.token:}") String internalToken
    ) {
        HttpClient httpClient = HttpClient.create()
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, 3_000)
                .responseTimeout(Duration.ofSeconds(65));

        this.webClient = webClientBuilder
                .baseUrl(aiBaseUrl)
                .clientConnector(new ReactorClientHttpConnector(httpClient))
                .build();
        this.internalToken = internalToken;
    }

    public GalpiAvailability.State releaseState(String expected) {
        Mono<GalpiAvailability.State> probe = webClient.get().uri("/api/ai/reviewed-release")
                .header("X-Internal-Token", internalToken)
                .exchangeToMono(response -> {
                    if (response.statusCode().is2xxSuccessful()) {
                        return response.bodyToMono(com.fasterxml.jackson.databind.JsonNode.class).map(body -> {
                            var releaseId = body.path("release");
                            if (!releaseId.isTextual() || releaseId.asText().isBlank()) return GalpiAvailability.State.UNCONFIRMED;
                            return expected.equals(releaseId.asText()) ? GalpiAvailability.State.AVAILABLE : GalpiAvailability.State.MAINTENANCE;
                        });
                    }
                    if (response.statusCode().value() == 503) {
                        return response.bodyToMono(com.fasterxml.jackson.databind.JsonNode.class)
                                .map(body -> GalpiAvailability.MAINTENANCE.equals(body.path("code").asText())
                                        ? GalpiAvailability.State.MAINTENANCE : GalpiAvailability.State.UNCONFIRMED);
                    }
                    return Mono.just(GalpiAvailability.State.UNCONFIRMED);
                })
                .defaultIfEmpty(GalpiAvailability.State.UNCONFIRMED)
                .timeout(PROBE_TIMEOUT).onErrorReturn(GalpiAvailability.State.UNCONFIRMED);
        return awaitProbe(probe, GalpiAvailability.State.UNCONFIRMED);
    }

    public bookapp.bookappback.book.entity.Book reviewedDetail(String isbn, String release) {
        if (release.isBlank()) return null;
        Mono<bookapp.bookappback.book.entity.Book> probe = webClient.get().uri("/api/ai/reviewed-books/{isbn}", isbn)
                .header("X-Internal-Token", internalToken)
                .header("X-Reviewed-Release", release).retrieve()
                .bodyToMono(bookapp.bookappback.book.entity.Book.class)
                .filter(book -> isbn.equals(book.getIsbn13()) && book.getTitle() != null)
                .timeout(PROBE_TIMEOUT).onErrorResume(error -> Mono.empty());
        return awaitProbe(probe, null);
    }

    // FluxTimeout cancels upstream before it emits its error. When that cancel throws (a terminated
    // Netty event loop, 2026-12-08), the error never arrives, so the wait itself needs a hard cap.
    private static <T> T awaitProbe(Mono<T> probe, T fallback) {
        try {
            T value = probe.block(PROBE_WAIT_CAP);
            return value != null ? value : fallback;
        } catch (RuntimeException e) {
            log.warn("ai_probe_wait_capped cap_ms={} error={}", PROBE_WAIT_CAP.toMillis(), e.toString());
            return fallback;
        }
    }

    /** OK when the first-choice ranking model answered; otherwise why it did not. An error means the AI server itself could not say. */
    public Mono<String> rankingModelStatus() {
        return webClient.post().uri("/api/ai/ranking-model-check")
                .header("X-Internal-Token", internalToken)
                .retrieve().bodyToMono(com.fasterxml.jackson.databind.JsonNode.class)
                .map(body -> body.path("status").asText())
                .filter(status -> !status.isBlank())
                .switchIfEmpty(Mono.error(new IllegalStateException("AI server returned no model status")))
                .timeout(MODEL_CHECK_TIMEOUT);
    }

    public Mono<List<?>> search(String query) {
        return search(query, UUID.randomUUID().toString());
    }

    public Mono<List<?>> search(String query, String requestId) {
        return searchWithOutcome(query, requestId).map(AiSearchOutcome::books);
    }

    public Mono<AiSearchOutcome> searchWithOutcome(String query, String requestId) {
        return post("/api/ai/search", Map.of("query", query), requestId);
    }

    public Mono<AiSearchOutcome> pickFromList(String query, List<MyListCandidates.ListBook> books, String requestId) {
        return post("/api/ai/pick-from-list", Map.of("query", query, "books", books), requestId);
    }

    private Mono<AiSearchOutcome> post(String path, Object body, String requestId) {
        return webClient.post()
                    .uri(path)
                    .headers(headers -> {
                        if (internalToken != null && !internalToken.isBlank()) {
                            headers.set("X-Internal-Token", internalToken);
                        }
                        headers.set("X-Request-ID", requestId);
                        headers.set("X-Reviewed-Release", release);
                    })
                    .bodyValue(body)
                    .exchangeToMono(response -> {
                        long headersAt = System.nanoTime();
                        log.info("reviewed_http_headers request_id={} status={}", requestId, response.statusCode().value());
                        if (response.statusCode().value() >= 400) return response.createError();
                        return response.toEntity(new ParameterizedTypeReference<List<?>>() {})
                                .doOnNext(entity -> log.info("reviewed_http_body request_id={} decode_ms={}", requestId,
                                        TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - headersAt)));
                    })
                    .map(response -> {
                        List<?> books = response.getBody();
                        if (books == null) throw new IllegalStateException("AI search returned no body");
                        String status = response.getHeaders().getFirst("X-Search-Outcome");
                        if (status == null) throw new IllegalStateException("AI search returned no outcome");
                        return new AiSearchOutcome(
                                books, status,
                                response.getHeaders().getFirst("X-Search-Reason"),
                                response.getHeaders().getFirst("X-Search-Basis")
                        );
                    })
                    .switchIfEmpty(Mono.error(new IllegalStateException("AI search returned no body")))
                    .timeout(Duration.ofSeconds(60));
    }
}
