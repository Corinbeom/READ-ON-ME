package bookapp.bookappback.library.service;

import bookapp.bookappback.common.exception.LibraryExceptions;
import bookapp.bookappback.library.dto.LibraryAvailability;
import bookapp.bookappback.library.dto.LibraryDetail;
import bookapp.bookappback.library.dto.LibraryInfo;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * 정보나루 조회에 Redis 캐시와 일일 호출 한도를 씌운다.
 * 소장·대출 데이터는 하루 단위(전날 기준)로만 바뀌므로 같은 날 같은 (도서관, ISBN)은 한 번만 호출한다.
 */
@Slf4j
@Service
public class LibraryLookupService {

    public static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    public static final Map<String, String> REGIONS = Map.ofEntries(
            Map.entry("11", "서울"), Map.entry("21", "부산"), Map.entry("22", "대구"), Map.entry("23", "인천"),
            Map.entry("24", "광주"), Map.entry("25", "대전"), Map.entry("26", "울산"), Map.entry("29", "세종"),
            Map.entry("31", "경기"), Map.entry("32", "강원"), Map.entry("33", "충북"), Map.entry("34", "충남"),
            Map.entry("35", "전북"), Map.entry("36", "전남"), Map.entry("37", "경북"), Map.entry("38", "경남"),
            Map.entry("39", "제주"));

    static final Pattern ISBN13 = Pattern.compile("97[89]\\d{10}");
    private static final DateTimeFormatter DAY = DateTimeFormatter.BASIC_ISO_DATE;
    private static final Duration LIST_TTL = Duration.ofDays(7);

    private final NaruLibraryClient naru;
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final long dailyLimit;
    private final Map<String, Mono<Lookup>> inFlight = new ConcurrentHashMap<>();
    Clock clock = Clock.system(SEOUL);

    public LibraryLookupService(NaruLibraryClient naru, StringRedisTemplate redis, ObjectMapper objectMapper,
                                @Value("${library.api.daily-limit:25000}") long dailyLimit) {
        this.naru = naru;
        this.redis = redis;
        this.objectMapper = objectMapper;
        this.dailyLimit = dailyLimit;
    }

    public static boolean isIsbn13(String isbn) {
        return isbn != null && ISBN13.matcher(isbn).matches();
    }

    public Mono<List<LibraryInfo>> libraries(String region) {
        if (region == null || !REGIONS.containsKey(region)) {
            return Mono.error(new LibraryExceptions.InvalidRegionException());
        }
        String key = "lib:list:" + region;
        return blocking(() -> redis.opsForValue().get(key))
                .flatMap(cached -> Mono.justOrEmpty(readList(cached)))
                .switchIfEmpty(Mono.defer(() -> blocking(this::consumeQuota)
                        .flatMap(allowed -> allowed ? naru.libraries(region) : Mono.error(new LibraryExceptions.LibraryListUnavailableException()))
                        .flatMap(list -> list.isEmpty() ? Mono.error(new LibraryExceptions.LibraryListUnavailableException())
                                : blocking(() -> {
                                    redis.opsForValue().set(key, objectMapper.writeValueAsString(list), LIST_TTL);
                                    return list;
                                }))))
                .onErrorMap(failure -> !(failure instanceof LibraryExceptions.InvalidRegionException
                        || failure instanceof LibraryExceptions.LibraryListUnavailableException), failure -> {
                    log.warn("library_list_failed region={} error={}", region, failure.getClass().getSimpleName());
                    return new LibraryExceptions.LibraryListUnavailableException();
                });
    }

    /** 내 도서관 연락처·운영 정보. 7일 캐시하고, 못 가져오면 이름만 돌려준다(캐시하지 않음). */
    public Mono<LibraryDetail> detail(String libCode, String libName) {
        String key = "lib:info:" + libCode;
        return blocking(() -> redis.opsForValue().get(key))
                .flatMap(cached -> Mono.justOrEmpty(readDetail(cached)))
                .switchIfEmpty(Mono.defer(() -> blocking(this::consumeQuota)
                        .flatMap(allowed -> allowed ? naru.library(libCode) : Mono.empty())
                        .flatMap(found -> blocking(() -> {
                            redis.opsForValue().set(key, objectMapper.writeValueAsString(found), LIST_TTL);
                            return found;
                        }))))
                .map(found -> new LibraryDetail(libCode, libName, found.tel(), found.homepage(), found.operatingTime(), found.closed()))
                .onErrorResume(failure -> {
                    log.warn("library_detail_failed lib={} error={}", libCode, failure.getClass().getSimpleName());
                    return Mono.empty();
                })
                .defaultIfEmpty(LibraryDetail.nameOnly(libCode, libName));
    }

    private LibraryDetail readDetail(String cached) {
        try {
            return objectMapper.readValue(cached, LibraryDetail.class);
        } catch (Exception failure) {
            return null;
        }
    }

    public Mono<LibraryAvailability> availability(String libCode, String libName, String isbn13) {
        if (!isIsbn13(isbn13)) {
            return Mono.error(new LibraryExceptions.InvalidIsbnException());
        }
        LocalDate today = LocalDate.now(clock);
        String asOf = today.minusDays(1).toString();
        String key = "lib:exist:" + libCode + ":" + isbn13 + ":" + today.format(DAY);
        // 캐시가 비어 있을 때 같은 조합을 동시에 여러 번 물어도 정보나루는 한 번만 부른다.
        // Leave the in-flight map before the answer reaches callers, so a request right after it looks again.
        return inFlight.computeIfAbsent(key, ignored -> lookup(key, libCode, isbn13, today)
                        .doOnNext(holding -> inFlight.remove(key))
                        .doFinally(signal -> inFlight.remove(key))
                        .cache())
                .map(holding -> holding.status() == null
                        ? new LibraryAvailability(libName, holding.hasBook(), holding.loanAvailable(), asOf, "OK")
                        : new LibraryAvailability(libName, null, null, asOf, holding.status()));
    }

    private record Lookup(boolean hasBook, boolean loanAvailable, String status) {}

    private Mono<Lookup> lookup(String key, String libCode, String isbn13, LocalDate today) {
        return blocking(() -> redis.opsForValue().get(key))
                .map(LibraryLookupService::readHolding)
                .switchIfEmpty(Mono.defer(() -> blocking(this::consumeQuota).flatMap(allowed -> {
                    if (!allowed) {
                        return Mono.just(new Lookup(false, false, "QUOTA_EXHAUSTED"));
                    }
                    return naru.holding(libCode, isbn13).flatMap(holding -> blocking(() -> {
                        redis.opsForValue().set(key, (holding.hasBook() ? "Y" : "N") + (holding.loanAvailable() ? "Y" : "N"),
                                untilNextMorning(today));
                        return new Lookup(holding.hasBook(), holding.loanAvailable(), null);
                    }));
                })))
                .onErrorResume(failure -> {
                    log.warn("library_availability_failed lib={} error={}", libCode, failure.getClass().getSimpleName());
                    return Mono.just(new Lookup(false, false, "UNKNOWN"));
                });
    }

    private static Lookup readHolding(String cached) {
        return new Lookup(cached.charAt(0) == 'Y', cached.length() > 1 && cached.charAt(1) == 'Y', null);
    }

    private List<LibraryInfo> readList(String cached) {
        try {
            return objectMapper.readValue(cached, new TypeReference<List<LibraryInfo>>() {});
        } catch (Exception failure) {
            return null;
        }
    }

    /** 정보나루 하루 한도(서버 IP 등록 시 30,000)에서 여유를 남긴다. 한도 안이면 true. */
    boolean consumeQuota() {
        LocalDate today = LocalDate.now(clock);
        String key = "lib:calls:" + today.format(DAY);
        Long count = redis.opsForValue().increment(key);
        if (count != null && count == 1) {
            redis.expireAt(key, today.plusDays(1).atTime(0, 10).atZone(SEOUL).toInstant());
        }
        boolean allowed = count != null && count <= dailyLimit;
        if (!allowed && count != null && count == dailyLimit + 1) {
            log.warn("library_quota_exhausted day={} limit={}", today, dailyLimit);
        }
        return allowed;
    }

    private Duration untilNextMorning(LocalDate today) {
        ZonedDateTime next = today.plusDays(1).atTime(LocalTime.of(8, 0)).atZone(SEOUL);
        Duration ttl = Duration.between(ZonedDateTime.now(clock), next);
        return ttl.isNegative() || ttl.isZero() ? Duration.ofMinutes(1) : ttl;
    }

    private interface Blocking<T> {
        T get() throws Exception;
    }

    private static <T> Mono<T> blocking(Blocking<T> call) {
        return Mono.fromCallable(call::get).subscribeOn(Schedulers.boundedElastic());
    }
}
