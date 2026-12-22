package bookapp.bookappback.book.service;

import bookapp.bookappback.book.dto.Yes24BookInfo;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.time.Duration;
import java.util.Optional;

/**
 * 예스24 도서 정보를 Redis에만 잠시 둔다. 약관이 자체 도서 DB로 쌓는 것을 금지하므로 테이블에 저장하지 않는다.
 * 부가 정보라서 어떤 실패든 빈 값으로 답하고, 책 상세는 그대로 보이게 한다.
 */
@Slf4j
@Service
public class Yes24BookService {

    private static final String NOT_FOUND = "-";
    private static final Duration NOT_FOUND_TTL = Duration.ofDays(1);

    private final Yes24Client yes24;
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final Duration cacheTtl;

    public Yes24BookService(Yes24Client yes24, StringRedisTemplate redis, ObjectMapper objectMapper,
                            @Value("${yes24.cache-ttl:1d}") Duration cacheTtl) {
        this.yes24 = yes24;
        this.redis = redis;
        this.objectMapper = objectMapper;
        this.cacheTtl = cacheTtl;
    }

    public Mono<Optional<Yes24BookInfo>> find(String isbn13) {
        if (!yes24.enabled()) return Mono.just(Optional.empty());
        String key = "yes24:book:" + isbn13;
        return Mono.fromCallable(() -> read(key)).subscribeOn(Schedulers.boundedElastic())
                .switchIfEmpty(Mono.defer(() -> yes24.book(isbn13).map(Optional::of).defaultIfEmpty(Optional.empty())
                        .publishOn(Schedulers.boundedElastic())
                        .doOnNext(found -> write(key, found))))
                .onErrorResume(failure -> {
                    log.warn("yes24_book_failed isbn={} error={} message={}", isbn13,
                            failure.getClass().getSimpleName(), failure.getMessage());
                    return Mono.just(Optional.empty());
                });
    }

    /** 캐시에 없거나 읽을 수 없으면 null. 예스24에 없는 책으로 기억해 둔 것이면 빈 Optional. */
    private Optional<Yes24BookInfo> read(String key) {
        try {
            String cached = redis.opsForValue().get(key);
            if (cached == null) return null;
            return NOT_FOUND.equals(cached) ? Optional.empty()
                    : Optional.of(objectMapper.readValue(cached, Yes24BookInfo.class));
        } catch (Exception failure) {
            log.warn("yes24_cache_read_failed error={}", failure.getClass().getSimpleName());
            return null;
        }
    }

    /** 운영 Redis는 가득 차면 쓰기를 거부한다. 저장하지 못해도 받은 정보는 보여 준다. */
    private void write(String key, Optional<Yes24BookInfo> found) {
        try {
            if (found.isPresent()) redis.opsForValue().set(key, objectMapper.writeValueAsString(found.get()), cacheTtl);
            else redis.opsForValue().set(key, NOT_FOUND, NOT_FOUND_TTL);
        } catch (Exception failure) {
            log.warn("yes24_cache_write_failed error={}", failure.getClass().getSimpleName());
        }
    }
}
