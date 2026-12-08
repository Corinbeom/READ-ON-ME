package bookapp.bookappback.ai.service;

import org.junit.jupiter.api.Test;
import org.reactivestreams.Publisher;
import org.reactivestreams.Subscription;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.RejectedExecutionException;

import static org.junit.jupiter.api.Assertions.*;

/** 2026-12-08: a request thread waited 3020 s in releaseState().block() despite the 3 s operator timeout. */
class AiSearchBlockingBoundTest {

    private static final Duration BOUND = Duration.ofSeconds(8);

    @Test
    void releaseStateIsUnconfirmedWhenTheAiServerAcceptsButNeverAnswers() throws Exception {
        try (var server = new SilentServer()) {
            var client = new AiSearchService(WebClient.builder(), server.baseUrl(), "");
            var state = assertTimeoutPreemptively(BOUND, () -> client.releaseState("v1"));
            assertEquals(GalpiAvailability.State.UNCONFIRMED, state);
            assertNull(assertTimeoutPreemptively(BOUND, () -> client.reviewedDetail("9788936434120", "v1")));
        }
    }

    // Headers arrived, then the channel's event loop died. Reactor Netty's FluxReceive.cancel() calls
    // eventLoop.execute(), which throws on a terminated loop. FluxTimeout cancels upstream before it
    // emits its TimeoutException, so that error is lost and only block(Duration) releases the caller.
    @Test
    void releaseStateIsUnconfirmedEvenWhenCancellingTheBodyThrows() {
        Publisher<DataBuffer> deadLoopBody = subscriber -> subscriber.onSubscribe(new Subscription() {
            @Override public void request(long n) { }
            @Override public void cancel() { throw new RejectedExecutionException("event executor terminated"); }
        });
        var builder = WebClient.builder().filter((request, next) -> Mono.just(ClientResponse.create(HttpStatus.OK)
                .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .body(Flux.from(deadLoopBody)).build()));
        var client = new AiSearchService(builder, "http://127.0.0.1:9", "");

        var state = assertTimeoutPreemptively(BOUND, () -> client.releaseState("v1"));
        assertEquals(GalpiAvailability.State.UNCONFIRMED, state);
        assertNull(assertTimeoutPreemptively(BOUND, () -> client.reviewedDetail("9788936434120", "v1")));
    }

    /** Accepts TCP connections and never writes a byte. */
    private static final class SilentServer implements AutoCloseable {
        private final ServerSocket socket = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        private final List<Socket> held = new ArrayList<>();
        private final Thread acceptor = new Thread(() -> {
            while (!socket.isClosed()) {
                try {
                    Socket accepted = socket.accept();
                    synchronized (held) { held.add(accepted); }
                } catch (Exception ignored) {
                    return;
                }
            }
        }, "silent-ai-server");

        SilentServer() throws Exception {
            acceptor.setDaemon(true);
            acceptor.start();
        }

        String baseUrl() {
            return "http://127.0.0.1:" + socket.getLocalPort();
        }

        @Override
        public void close() throws Exception {
            socket.close();
            synchronized (held) {
                for (Socket s : held) s.close();
            }
        }
    }
}
