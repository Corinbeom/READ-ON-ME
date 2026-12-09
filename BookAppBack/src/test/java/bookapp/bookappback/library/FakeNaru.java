package bookapp.bookappback.library;

import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** 정보나루 대역 서버. 경로별 응답 본문을 바꿀 수 있고 호출 수를 센다. */
public final class FakeNaru implements AutoCloseable {
    public final AtomicInteger existCalls = new AtomicInteger();
    public final AtomicInteger listCalls = new AtomicInteger();
    public final Map<String, String> existBody = new ConcurrentHashMap<>();
    public volatile String listBody = "{\"response\":{\"libs\":[{\"lib\":{\"libCode\":\"111020\",\"libName\":\"정독도서관\",\"address\":\"서울특별시 종로구 북촌로5길 48\",\"tel\":\"02-2011-5799\",\"homepage\":\"jeongdok.sen.go.kr\",\"operatingTime\":\"평일 07:00~22:00\",\"closed\":\"매월 첫째·셋째 수요일\"}}]}}";
    public volatile String lastQuery = "";
    private final HttpServer server;

    public FakeNaru() {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException failure) {
            throw new IllegalStateException(failure);
        }
        server.createContext("/api/bookExist", exchange -> {
            existCalls.incrementAndGet();
            String query = exchange.getRequestURI().getQuery();
            lastQuery = query;
            String isbn = query.replaceAll(".*isbn13=(\\d+).*", "$1");
            respond(exchange, existBody.getOrDefault(isbn,
                    "{\"response\":{\"result\":{\"hasBook\":\"Y\",\"loanAvailable\":\"Y\"}}}"));
        });
        server.createContext("/api/libSrch", exchange -> {
            listCalls.incrementAndGet();
            lastQuery = exchange.getRequestURI().getQuery();
            respond(exchange, listBody);
        });
        server.start();
    }

    private static void respond(com.sun.net.httpserver.HttpExchange exchange, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json;charset=UTF-8");
        exchange.sendResponseHeaders(200, bytes.length);
        try (var out = exchange.getResponseBody()) { out.write(bytes); }
    }

    public String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
