package com.harudle.search.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class OpenAiSearchClientTest {

    private final AtomicInteger requests = new AtomicInteger();
    private HttpServer server;

    @BeforeEach
    void startServer() throws Exception {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            requests.incrementAndGet();
            exchange.getRequestBody().readAllBytes();
            exchange.getResponseHeaders().add("Retry-After", "0");
            exchange.sendResponseHeaders(503, -1);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
    }

    @Test
    @DisplayName("503과 Retry-After: 0을 받아도 같은 요청을 다시 보내지 않고 실패를 알린다")
    void doesNotResendOnRetryableUnavailable() {
        OpenAiSearchClient client = new OpenAiSearchClient(
                OpenAiSearchClient.httpClient(Duration.ofSeconds(5)), JsonMapper.builder().build(), "test-key");
        String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1/responses";

        assertThatThrownBy(() -> client.post(url, Map.of("model", "m")))
                .isInstanceOf(OpenAiSearchException.class)
                .hasMessage("http_503");
        assertThat(requests).hasValue(1);
    }
}
