package bookapp.bookappback.ai.service;

import bookapp.bookappback.ai.dto.AiSearchJobResponse;
import bookapp.bookappback.ai.dto.AiSearchClientTiming;
import bookapp.bookappback.ai.dto.AiSearchOutcome;
import bookapp.bookappback.ai.dto.AiSearchSource;
import bookapp.bookappback.ai.entity.AiSearchJob;
import bookapp.bookappback.ai.repository.AiSearchJobRepository;
import bookapp.bookappback.common.exception.AppException;
import bookapp.bookappback.notification.service.NotificationService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Comparator;
import java.util.HashMap;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

@Service
@RequiredArgsConstructor
@Slf4j
public class AiSearchJobService {
    private final GalpiAvailability availability;
    private final AiSearchJobRepository repository;
    private final AiSearchService searchService;
    private final AiSearchCapacity capacity;
    private final TransactionTemplate transactions;
    private final ObjectMapper objectMapper;
    private final NotificationService notificationService;
    private final MyListCandidates myList;
    private final ReentrantLock admissionLock = new ReentrantLock();
    private volatile boolean ready;
    private static final int MY_LIST_MINIMUM = 2;
    private static final int MY_LIST_PICKS = 2;
    @Value("${ai.jobs.dispatch-enabled:true}")
    private boolean dispatchEnabled;

    public AiSearchJobResponse submit(Long userId, String query, String key) {
        return submit(userId, query, key, AiSearchSource.CORPUS);
    }

    public AiSearchJobResponse submit(Long userId, String query, String key, AiSearchSource source) {
        availability.requireAvailable();
        if (key == null || key.isBlank()) key = UUID.randomUUID().toString();
        if (key.length() > 100) throw new IllegalArgumentException("Idempotency-Key는 100자 이하로 입력해주세요");
        String finalKey = key;
        admissionLock.lock();
        try {
            return transactions.execute(status -> {
                var existing = repository.findByUserIdAndIdempotencyKey(userId, finalKey);
                if (existing.isPresent()) {
                    if (!existing.get().getQuery().equals(query) || existing.get().getSource() != source) {
                        throw new AppException(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT", "같은 요청 키에 다른 검색어를 사용할 수 없습니다");
                    }
                    return toResponse(existing.get(), GalpiAvailability.State.AVAILABLE);
                }
                if (repository.countByStatusAndExpiresAtAfter("QUEUED", LocalDateTime.now()) >= 10) {
                    throw new AiSearchCapacityException();
                }
                var job = new AiSearchJob();
                var now = LocalDateTime.now();
                job.setId(UUID.randomUUID());
                job.setUserId(userId);
                job.setCorpusRelease(availability.release());
                job.setIdempotencyKey(finalKey);
                job.setQuery(query);
                job.setSource(source);
                job.setStatus("QUEUED");
                job.setCreatedAt(now);
                job.setExpiresAt(now.plusHours(24));
                return toResponse(repository.save(job), GalpiAvailability.State.AVAILABLE);
            });
        } finally {
            admissionLock.unlock();
        }
    }

    public void recordClientTiming(Long userId, UUID id, AiSearchClientTiming timing) {
        repository.recordClientTiming(id, userId, LocalDateTime.now(), timing);
    }

    public AiSearchJobResponse get(Long userId, UUID id) {
        return repository.findByIdAndUserIdAndExpiresAtAfter(id, userId, LocalDateTime.now())
                .map(job -> toResponse(job, availability.state()))
                .orElseThrow(() -> new AppException(HttpStatus.NOT_FOUND, "AI_JOB_NOT_FOUND", "검색 작업을 찾을 수 없습니다"));
    }

    public List<AiSearchJobResponse> recent(Long userId) {
        var now = LocalDateTime.now();
        var byId = new HashMap<UUID, AiSearchJob>();
        repository.findTop20ByUserIdAndExpiresAtAfterOrderByCreatedAtDesc(userId, now)
                .forEach(job -> byId.put(job.getId(), job));
        repository.findByUserIdAndStatusInAndExpiresAtAfter(userId, List.of("QUEUED", "RUNNING"), now)
                .forEach(job -> byId.put(job.getId(), job));
        if (byId.isEmpty()) return List.of();
        var state = availability.state();
        return byId.values().stream().sorted(Comparator.comparing(AiSearchJob::getCreatedAt).reversed())
                .map(job -> toResponse(job, state)).toList();
    }

    public boolean hasQueuedJobs() {
        return repository.countByStatusAndExpiresAtAfter("QUEUED", LocalDateTime.now()) > 0;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recover() {
        if (availability.state() == GalpiAvailability.State.MAINTENANCE) {
            transactions.executeWithoutResult(tx -> repository.failForMaintenance(GalpiAvailability.MAINTENANCE, LocalDateTime.now()));
            ready = availability.release() != null && !availability.release().isBlank();
            return;
        }
        transactions.executeWithoutResult(tx -> repository.failInterrupted(LocalDateTime.now()));
        ready = true;
    }

    @Scheduled(fixedDelay = 1000)
    public void dispatch() {
        if (!ready || !dispatchEnabled || !hasQueuedJobs() || availability.underMaintenance()) return;
        while (capacity.tryAcquire()) {
            AiSearchJob job;
            try {
                job = transactions.execute(tx -> {
                    var next = repository.lockNextQueued(LocalDateTime.now());
                    if (next.isEmpty()) return null;
                    var selected = next.get();
                    selected.setStatus("RUNNING");
                    selected.setStartedAt(LocalDateTime.now());
                    return repository.save(selected);
                });
            } catch (Exception ex) {
                capacity.release();
                log.error("AI 검색 작업을 가져오지 못했습니다", ex);
                return;
            }
            if (job == null) {
                capacity.release();
                return;
            }
            UUID jobId = job.getId();
            var timing = new FinishTiming();
            if (!java.util.Objects.equals(availability.release(), job.getCorpusRelease())) {
                finish(jobId, null, new IllegalStateException(GalpiAvailability.MAINTENANCE), timing);
                continue;
            }
            try {
                search(job)
                        .doOnNext(result -> timing.upstreamEndedAt = System.nanoTime())
                        .doOnError(error -> timing.upstreamEndedAt = System.nanoTime())
                        .publishOn(Schedulers.boundedElastic())
                        .subscribe(
                                results -> finish(jobId, results, null, timing),
                                error -> finish(jobId, null, error, timing)
                        );
            } catch (Exception ex) {
                finish(jobId, null, ex, timing);
            }
        }
    }

    private Mono<AiSearchOutcome> search(AiSearchJob job) {
        String query = job.getQuery();
        String requestId = job.getId().toString();
        if (job.getSource() != AiSearchSource.MY_LIST) return corpus(query, requestId);
        return myList.load(job.getUserId()).flatMap(books -> {
            if (books.size() < MY_LIST_MINIMUM) return corpus(query, requestId).map(found -> instead(found, "MY_LIST_TOO_SMALL"));
            return searchService.pickFromList(query, books, requestId)
                    .onErrorResume(WebClientResponseException.class, error -> {
                        if (error.getStatusCode().value() == 503) return Mono.error(error);
                        log.warn("my_list_pick_failed request_id={} status={}", requestId, error.getStatusCode().value());
                        return Mono.just(new AiSearchOutcome(List.of(), "NO_MATCH", "PICK_FAILED", "MY_LIST"));
                    })
                    .flatMap(picked -> {
                        List<Object> mine = tagged(picked.books(), AiSearchSource.MY_LIST);
                        if (mine.isEmpty()) return corpus(query, requestId).map(found -> instead(found, "MY_LIST_NO_MATCH"));
                        if (mine.size() >= MY_LIST_PICKS) {
                            return Mono.just(new AiSearchOutcome(mine, picked.status(), picked.reasonCode(), picked.basis()));
                        }
                        return corpus(query, requestId).map(found -> {
                            var combined = new ArrayList<Object>(mine);
                            found.books().stream().filter(book -> !sameIsbn(book, mine.get(0))).findFirst().ifPresent(combined::add);
                            return new AiSearchOutcome(combined, picked.status(), "MY_LIST_PARTIAL", picked.basis());
                        });
                    });
        });
    }

    private Mono<AiSearchOutcome> corpus(String query, String requestId) {
        return searchService.searchWithOutcome(query, requestId)
                .map(found -> new AiSearchOutcome(tagged(found.books(), AiSearchSource.CORPUS), found.status(),
                        found.reasonCode(), found.basis()));
    }

    private static AiSearchOutcome instead(AiSearchOutcome found, String reasonCode) {
        return new AiSearchOutcome(found.books(), found.status(), reasonCode, found.basis());
    }

    private static List<Object> tagged(List<?> books, AiSearchSource origin) {
        return books.stream().map(book -> {
            if (!(book instanceof Map<?, ?> fields)) return (Object) book;
            var copy = new LinkedHashMap<Object, Object>(fields);
            copy.put("origin", origin.name());
            return copy;
        }).toList();
    }

    private static boolean sameIsbn(Object left, Object right) {
        return left instanceof Map<?, ?> a && right instanceof Map<?, ?> b && a.get("isbn") != null && a.get("isbn").equals(b.get("isbn"));
    }

    // Confined to one job. Reactor publishes the upstream timestamp to the completion worker.
    private static final class FinishTiming {
        Long upstreamEndedAt;
        long serializeNanos;
    }

    private void finish(UUID id, AiSearchOutcome result, Throwable error, FinishTiming timing) {
        long workerAt = System.nanoTime();
        boolean committed = false;
        Long userId;
        try {
            userId = transactions.execute(tx -> {
                var job = repository.findById(id).orElseThrow();
                if (error == null) {
                    long serializeStart = System.nanoTime();
                    try {
                        job.setResultJson(objectMapper.writeValueAsString(result.books()));
                        job.setResultOutcome(result.status());
                        job.setResultReason(result.reasonCode());
                        job.setResultBasis(result.basis());
                        job.setStatus("SUCCEEDED");
                    } catch (Exception ex) {
                        job.setStatus("FAILED");
                        job.setErrorCode("RESULT_ERROR");
                    } finally {
                        timing.serializeNanos = System.nanoTime() - serializeStart;
                    }
                } else {
                    job.setStatus("FAILED");
                    job.setErrorCode(error instanceof java.util.concurrent.TimeoutException ? "TIMEOUT" : "UPSTREAM_ERROR");
                }
                job.setCompletedAt(LocalDateTime.now());
                repository.save(job);
                return job.getUserId();
            });
            committed = true;
        } catch (Exception ex) {
            log.error("AI 검색 결과 저장 실패 [{}]", id, ex);
            return;
        } finally {
            long transactionNanos = System.nanoTime() - workerAt;
            capacity.release();
            log.info("reviewed_finish request_id={} handoff_ms={} serialize_ms={} store_ms={} committed={}",
                    id, timing.upstreamEndedAt == null ? null : TimeUnit.NANOSECONDS.toMillis(workerAt - timing.upstreamEndedAt),
                    TimeUnit.NANOSECONDS.toMillis(timing.serializeNanos),
                    TimeUnit.NANOSECONDS.toMillis(transactionNanos - timing.serializeNanos), committed);
        }
        if (error != null) log.warn("AI 검색 작업 실패 [{}]: {}", id, error.toString());
        try {
            notificationService.notifyAiSearchFinished(userId, id);
        } catch (RuntimeException ex) {
            log.warn("AI 검색 완료 신호 전송 실패 [{}]", id, ex);
        }
    }

    @Scheduled(fixedDelay = 3600000)
    public void cleanup() {
        if (ready) transactions.executeWithoutResult(tx -> repository.deleteExpired(availability.release(), LocalDateTime.now()));
    }

    private AiSearchJobResponse toResponse(AiSearchJob job, GalpiAvailability.State state) {
        if (!java.util.Objects.equals(availability.release(), job.getCorpusRelease()) || !state.confirmedAvailable()) {
            return new AiSearchJobResponse(job.getId(), job.getQuery(), "FAILED", null,
                    GalpiAvailability.MAINTENANCE, null, null, null, job.getCreatedAt(),
                    job.getStartedAt(), job.getCompletedAt(), job.getExpiresAt());
        }
        JsonNode results = null;
        if (job.getResultJson() != null) {
            try { results = objectMapper.readTree(job.getResultJson()); }
            catch (Exception ex) { log.error("AI 검색 결과 파싱 실패 [{}]", job.getId(), ex); }
        }
        return new AiSearchJobResponse(job.getId(), job.getQuery(), job.getStatus(), results,
                job.getErrorCode(), job.getResultOutcome(), job.getResultReason(), job.getResultBasis(),
                job.getCreatedAt(), job.getStartedAt(), job.getCompletedAt(), job.getExpiresAt());
    }
}
