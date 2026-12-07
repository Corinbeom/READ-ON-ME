package bookapp.bookappback.library;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** StringRedisTemplate 목에 메모리 맵을 붙여 get/set/increment가 실제처럼 동작하게 한다. */
public final class FakeRedis {
    public final Map<String, String> store = new ConcurrentHashMap<>();
    public final Map<String, Duration> ttl = new ConcurrentHashMap<>();

    @SuppressWarnings("unchecked")
    public void attach(StringRedisTemplate redis) {
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(values.get(anyString())).thenAnswer(call -> store.get((String) call.getArgument(0)));
        doAnswer(call -> {
            store.put(call.getArgument(0), call.getArgument(1));
            ttl.put(call.getArgument(0), call.getArgument(2));
            return null;
        }).when(values).set(anyString(), anyString(), any(Duration.class));
        when(values.increment(anyString())).thenAnswer(call ->
                Long.parseLong(store.merge(call.getArgument(0), "1", (old, one) -> String.valueOf(Long.parseLong(old) + 1))));
        when(values.setIfAbsent(anyString(), anyString(), any(Duration.class))).thenAnswer(call ->
                store.putIfAbsent(call.getArgument(0), call.getArgument(1)) == null);
        when(redis.expireAt(anyString(), any(java.time.Instant.class))).thenReturn(true);
    }
}
