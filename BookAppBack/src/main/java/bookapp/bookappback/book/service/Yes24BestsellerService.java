package bookapp.bookappback.book.service;

import bookapp.bookappback.book.dto.Yes24Bestsellers;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;

/** 홈의 예스24 베스트셀러. 약관상 순위를 쌓을 수 없어 Redis에 최신 목록 하나만 잠시 둔다. */
@Slf4j
@Service
public class Yes24BestsellerService {

    static final String KEY = "yes24:bestsellers";
    private static final int SIZE = 10;
    private static final String UNAVAILABLE = "-";
    // 장애 때 홈을 여는 사람마다 예스24를 다시 부르지 않게 한다.
    private static final Duration UNAVAILABLE_TTL = Duration.ofMinutes(5);

    private final Yes24Client yes24;
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final Duration cacheTtl;

    public Yes24BestsellerService(Yes24Client yes24, StringRedisTemplate redis, ObjectMapper objectMapper,
                                  @Value("${yes24.cache-ttl:1d}") Duration cacheTtl) {
        this.yes24 = yes24;
        this.redis = redis;
        this.objectMapper = objectMapper;
        this.cacheTtl = cacheTtl;
    }

    /** 가져오지 못하면 빈 Optional. 화면은 이 목록만 숨긴다. */
    public Mono<Optional<Yes24Bestsellers>> find() {
        if (!yes24.enabled()) return Mono.just(Optional.empty());
        return Mono.fromCallable(this::read).subscribeOn(Schedulers.boundedElastic())
                .switchIfEmpty(Mono.defer(this::fetch));
    }

    private Mono<Optional<Yes24Bestsellers>> fetch() {
        return yes24.bestsellers(SIZE)
                .map(books -> books.isEmpty() ? Optional.<Yes24Bestsellers>empty()
                        : Optional.of(new Yes24Bestsellers(LocalDate.now(ZoneId.of("Asia/Seoul")).toString(), books)))
                .onErrorResume(failure -> {
                    log.warn("yes24_bestsellers_failed error={} message={}",
                            failure.getClass().getSimpleName(), failure.getMessage());
                    return Mono.just(Optional.empty());
                })
                .publishOn(Schedulers.boundedElastic())
                .doOnNext(this::write);
    }

    /** 캐시에 없거나 읽을 수 없으면 null. */
    private Optional<Yes24Bestsellers> read() {
        try {
            String cached = redis.opsForValue().get(KEY);
            if (cached == null) return null;
            return UNAVAILABLE.equals(cached) ? Optional.empty()
                    : Optional.of(objectMapper.readValue(cached, Yes24Bestsellers.class));
        } catch (Exception failure) {
            log.warn("yes24_cache_read_failed error={}", failure.getClass().getSimpleName());
            return null;
        }
    }

    private void write(Optional<Yes24Bestsellers> found) {
        try {
            if (found.isPresent()) redis.opsForValue().set(KEY, objectMapper.writeValueAsString(found.get()), cacheTtl);
            else redis.opsForValue().set(KEY, UNAVAILABLE, UNAVAILABLE_TTL);
        } catch (Exception failure) {
            log.warn("yes24_cache_write_failed error={}", failure.getClass().getSimpleName());
        }
    }
}
