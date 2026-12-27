package com.mirro.worker;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class ServiceClients {
    private final WorkerProperties props;
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    public List<BoardObj> fetchObjects(UUID boardId) throws Exception {
        String url = stripSlash(props.getSyncInternalUrl()) + "/internal/boards/" + boardId + "/objects";
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(15))
                .header("X-Internal-Key", props.getInternalKey())
                .GET()
                .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() >= 300) {
            throw new IllegalStateException("Sync fetchObjects returned HTTP " + res.statusCode());
        }
        Map<String, Object> body = mapper.readValue(res.body(), new TypeReference<>() {});
        Object rawList = body.get("objects");
        if (!(rawList instanceof List<?> list)) return List.of();
        return list.stream()
                .filter(Map.class::isInstance)
                .map(it -> BoardObj.fromMap((Map<String, Object>) it))
                .toList();
    }

    public Map<String, Object> applyAiPlan(
            UUID boardId,
            UUID jobId,
            UUID userId,
            String kind,
            String engine,
            List<Map<String, Object>> ops
    ) throws Exception {
        String url = stripSlash(props.getSyncInternalUrl()) + "/internal/boards/" + boardId + "/apply-ai-plan";
        String payload = mapper.writeValueAsString(Map.of(
                "jobId", jobId.toString(),
                "userId", userId.toString(),
                "kind", kind,
                "engine", engine,
                "ops", ops
        ));
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(20))
                .header("Content-Type", "application/json")
                .header("X-Internal-Key", props.getInternalKey())
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() >= 300) {
            throw new IllegalStateException("Sync applyAiPlan returned HTTP " + res.statusCode() + ": " + res.body());
        }
        return mapper.readValue(res.body(), new TypeReference<>() {});
    }

    public Map<String, Object> postAiComments(
            UUID boardId,
            UUID jobId,
            UUID notifyUserId,
            String engine,
            List<Map<String, Object>> findings
    ) throws Exception {
        String url = stripSlash(props.getApiInternalUrl()) + "/internal/boards/" + boardId + "/ai-comments";
        String payload = mapper.writeValueAsString(Map.of(
                "jobId", jobId.toString(),
                "notifyUserId", notifyUserId.toString(),
                "engine", engine,
                "findings", findings
        ));
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(20))
                .header("Content-Type", "application/json")
                .header("X-Internal-Key", props.getInternalKey())
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() >= 300) {
            throw new IllegalStateException("API ai-comments returned HTTP " + res.statusCode() + ": " + res.body());
        }
        return mapper.readValue(res.body(), new TypeReference<>() {});
    }

    private String stripSlash(String s) {
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }
}

