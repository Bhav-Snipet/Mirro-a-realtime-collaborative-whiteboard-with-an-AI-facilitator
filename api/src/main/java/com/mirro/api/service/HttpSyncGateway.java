package com.mirro.api.service;

import com.mirro.api.common.ApiException;
import com.mirro.api.config.MirroProperties;
import com.mirro.api.security.InternalKeyFilter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.*;

@Slf4j
@Service
public class HttpSyncGateway implements SyncGateway {
    private final MirroProperties props;
    private final RestClient client;

    public HttpSyncGateway(MirroProperties props) {
        this.props = props;
        HttpClient httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(3))
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(15));
        this.client = RestClient.builder()
                .baseUrl(props.getSync().getInternalUrl())
                .requestFactory(factory)
                .defaultHeader(InternalKeyFilter.HEADER_NAME, props.getInternal().getKey())
                .build();
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> listObjects(UUID boardId) {
        try {
            Map<String, Object> res = client.get()
                    .uri("/internal/boards/{id}/objects", boardId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (res == null || !(res.get("objects") instanceof List<?> list)) {
                return List.of();
            }
            return (List<Map<String, Object>>) list;
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            log.warn("Sync listObjects failed for board {}: {}", boardId, ex.getMessage());
            throw ApiException.unavailable("Realtime sync service is unavailable");
        }
    }

    @Override
    public String createObject(UUID boardId, Map<String, Object> payload) {
        try {
            Map<String, Object> res = client.post()
                    .uri("/internal/boards/{id}/objects", boardId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (res == null || res.get("id") == null) {
                throw ApiException.unavailable("Sync server did not return created object id");
            }
            return String.valueOf(res.get("id"));
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Sync createObject failed for board {}: {}", boardId, ex.getMessage());
            throw ApiException.unavailable("Realtime sync service is unavailable");
        }
    }

    @Override
    public Map<String, Object> updateObject(UUID boardId, String objectId, Map<String, Object> patch) {
        try {
            Map<String, Object> res = client.patch()
                    .uri("/internal/boards/{id}/objects/{objId}", boardId, objectId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(patch)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return res != null ? res : Map.of("id", objectId);
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            log.warn("Sync updateObject failed for board {}: {}", boardId, ex.getMessage());
            throw ApiException.unavailable("Realtime sync service is unavailable");
        }
    }

    @Override
    public void deleteObject(UUID boardId, String objectId) {
        try {
            client.delete()
                    .uri("/internal/boards/{id}/objects/{objId}", boardId, objectId)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            log.warn("Sync deleteObject failed for board {}: {}", boardId, ex.getMessage());
            throw ApiException.unavailable("Realtime sync service is unavailable");
        }
    }

    @Override
    public void bumpCommentsRevision(UUID boardId) {
        try {
            client.post()
                    .uri("/internal/boards/{id}/comments-changed", boardId)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ex) {
            log.debug("Non-fatal comments-changed notify failed for board {}: {}", boardId, ex.getMessage());
        }
    }

    @Override
    public Map<String, Object> saveVersionSnapshot(UUID boardId, String label, UUID userId) {
        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("label", label != null ? label : "Saved version");
            body.put("userId", userId.toString());
            return client.post()
                    .uri("/internal/boards/{id}/versions", boardId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            throw ApiException.unavailable("Unable to create snapshot on sync server");
        }
    }

    @Override
    public Map<String, Object> previewSnapshot(UUID boardId, UUID snapshotId) {
        try {
            return client.get()
                    .uri("/internal/boards/{id}/versions/{snapId}/preview", boardId, snapshotId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            throw ApiException.unavailable("Unable to preview snapshot on sync server");
        }
    }

    @Override
    public Map<String, Object> restoreSnapshot(UUID boardId, UUID snapshotId, UUID userId) {
        try {
            return client.post()
                    .uri("/internal/boards/{id}/versions/{snapId}/restore", boardId, snapshotId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("userId", userId.toString()))
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            throw ApiException.unavailable("Unable to restore snapshot on sync server");
        }
    }

    @Override
    public Map<String, Object> compactBoard(UUID boardId) {
        try {
            return client.post()
                    .uri("/internal/boards/{id}/compact", boardId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            throw ApiException.unavailable("Unable to trigger compaction on sync server");
        }
    }

    @Override
    public Map<String, Object> applyAiPlan(UUID boardId, UUID jobId, UUID userId, String kind, String engine, List<Map<String, Object>> ops) {
        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("jobId", jobId.toString());
            body.put("userId", userId.toString());
            body.put("kind", kind);
            body.put("engine", engine);
            body.put("ops", ops);
            return client.post()
                    .uri("/internal/boards/{id}/apply-ai-plan", boardId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
        } catch (RestClientResponseException ex) {
            throw translate(ex);
        } catch (Exception ex) {
            throw ApiException.unavailable("Unable to apply AI plan on sync server");
        }
    }

    @Override
    public List<Map<String, Object>> probeClusterHealth() {
        List<Map<String, Object>> results = new ArrayList<>();
        for (String url : props.getSync().getPeerUrlList()) {
            long start = System.currentTimeMillis();
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("url", url);
            try {
                HttpClient probeHttp = HttpClient.newBuilder()
                        .version(HttpClient.Version.HTTP_1_1)
                        .connectTimeout(Duration.ofMillis(1200))
                        .build();
                JdkClientHttpRequestFactory rf = new JdkClientHttpRequestFactory(probeHttp);
                rf.setReadTimeout(Duration.ofMillis(1500));
                RestClient probe = RestClient.builder()
                        .baseUrl(url)
                        .requestFactory(rf)
                        .defaultHeader(InternalKeyFilter.HEADER_NAME, props.getInternal().getKey())
                        .build();
                Map<String, Object> info = probe.get()
                        .uri("/internal/health")
                        .retrieve()
                        .body(new ParameterizedTypeReference<>() {});
                entry.put("status", "UP");
                entry.put("latencyMs", System.currentTimeMillis() - start);
                if (info != null) entry.putAll(info);
            } catch (Exception ex) {
                entry.put("status", "DOWN");
                entry.put("latencyMs", System.currentTimeMillis() - start);
                entry.put("error", ex.getMessage());
            }
            results.add(entry);
        }
        return results;
    }

    private ApiException translate(RestClientResponseException ex) {
        int code = ex.getStatusCode().value();
        if (code == 404) return ApiException.notFound("Object or snapshot not found");
        if (code == 400) return ApiException.badRequest("Invalid canvas payload: " + ex.getResponseBodyAsString());
        return ApiException.unavailable("Sync server returned HTTP " + code);
    }
}

