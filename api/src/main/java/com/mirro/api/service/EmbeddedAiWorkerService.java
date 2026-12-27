package com.mirro.api.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Optional embedded AI job runner enabled ONLY when ENABLE_EMBEDDED_WORKER=true
 * (e.g., single-service Render free-tier deployments without a paid Background Worker).
 * In local and Docker Compose stacks, this stays disabled so the dedicated Spring Boot
 * `worker` service handles all AI jobs.
 */
@Slf4j
@Service
@ConditionalOnProperty(name = "mirro.worker.embedded-enabled", havingValue = "true")
@RequiredArgsConstructor
public class EmbeddedAiWorkerService {
    private final JdbcTemplate jdbc;
    private final SyncGateway syncGateway;
    private final CommentService commentService;
    private final ObjectMapper mapper;

    private static final Map<String, List<String>> THEME_KEYWORDS = Map.of(
            "Performance & Scale", List.of("slow", "latency", "cache", "scale", "fps", "fast", "load", "redis", "bottleneck"),
            "Reliability & Security", List.of("bug", "error", "fail", "crash", "auth", "security", "lock", "backup", "retry", "fix"),
            "UX & Collaboration", List.of("ui", "ux", "cursor", "comment", "mobile", "design", "theme", "color", "dark", "zoom"),
            "AI & Automation", List.of("ai", "llm", "gemini", "summary", "cluster", "diagram", "voice", "prompt", "automate")
    );

    @Scheduled(fixedDelayString = "${mirro.worker.embedded-poll-ms:1200}")
    public void pollNextJob() {
        Optional<Map<String, Object>> rowOpt = claimNext();
        rowOpt.ifPresent(this::process);
    }

    private Optional<Map<String, Object>> claimNext() {
        try {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    WITH picked AS (
                        SELECT id FROM ai_jobs
                        WHERE status = 'QUEUED'
                        ORDER BY created_at ASC
                        LIMIT 1
                        FOR UPDATE SKIP LOCKED
                    )
                    UPDATE ai_jobs j
                    SET status = 'RUNNING',
                        progress = 20,
                        progress_message = 'Embedded worker claimed job…',
                        locked_by = 'api-embedded',
                        locked_at = NOW(),
                        heartbeat_at = NOW(),
                        attempts = j.attempts + 1,
                        updated_at = NOW()
                    FROM picked
                    WHERE j.id = picked.id
                    RETURNING j.id, j.board_id, j.requested_by, j.kind, j.params::text AS params_json
                    """);
            return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
        } catch (Exception ex) {
            log.debug("Embedded AI poll skipped: {}", ex.getMessage());
            return Optional.empty();
        }
    }

    private void process(Map<String, Object> job) {
        UUID jobId = UUID.fromString(String.valueOf(job.get("id")));
        UUID boardId = UUID.fromString(String.valueOf(job.get("board_id")));
        UUID userId = UUID.fromString(String.valueOf(job.get("requested_by")));
        String kind = String.valueOf(job.get("kind"));

        try {
            Map<String, Object> params = parseJson(String.valueOf(job.get("params_json")));
            List<Map<String, Object>> objects = syncGateway.listObjects(boardId);
            double maxRight = objects.stream().mapToDouble(o -> num(o, "x") + num(o, "w")).max().orElse(80);
            double originX = objects.isEmpty() ? 100 : maxRight + 120;
            double originY = objects.isEmpty() ? 100 : objects.stream().mapToDouble(o -> num(o, "y")).min().orElse(80);

            switch (kind) {
                case "CLUSTER" -> {
                    List<Map<String, Object>> stickies = objects.stream()
                            .filter(o -> "sticky".equals(o.get("type")))
                            .toList();
                    if (stickies.isEmpty()) throw new IllegalArgumentException("No sticky notes found to cluster");
                    List<Map<String, Object>> ops = buildClusterOps(stickies, originX, originY);
                    syncGateway.applyAiPlan(boardId, jobId, userId, kind, "embedded-offline-keywords", ops);
                    complete(jobId, "embedded-offline-keywords", Map.of("clusteredCount", stickies.size()));
                }
                case "DIAGRAM" -> {
                    String prompt = String.valueOf(params.getOrDefault("prompt", "System architecture"));
                    List<Map<String, Object>> ops = buildDiagramOps(prompt, originX, originY);
                    syncGateway.applyAiPlan(boardId, jobId, userId, kind, "embedded-offline-architect", ops);
                    complete(jobId, "embedded-offline-architect", Map.of("title", prompt));
                }
                case "SUMMARY" -> {
                    List<Map<String, Object>> ops = buildSummaryOps(objects, originX, originY);
                    syncGateway.applyAiPlan(boardId, jobId, userId, kind, "embedded-offline-extractive", ops);
                    complete(jobId, "embedded-offline-extractive", Map.of("objectCount", objects.size()));
                }
                case "CRITIQUE" -> {
                    List<Map<String, Object>> findings = buildCritiqueFindings(objects);
                    commentService.postAiCritiqueComments(boardId, jobId, userId, "embedded-offline-rules", findings);
                    complete(jobId, "embedded-offline-rules", Map.of("findingsCount", findings.size()));
                }
                default -> throw new IllegalArgumentException("Unsupported AI job kind: " + kind);
            }
        } catch (Exception ex) {
            jdbc.update("""
                    UPDATE ai_jobs SET status = 'FAILED', progress = 100, progress_message = 'Failed',
                    error_message = ?, updated_at = NOW() WHERE id = ?
                    """, ex.getMessage(), jobId);
        }
    }

    private List<Map<String, Object>> buildClusterOps(List<Map<String, Object>> stickies, double originX, double originY) {
        Map<String, List<Map<String, Object>>> buckets = new LinkedHashMap<>();
        for (Map<String, Object> s : stickies) {
            String txt = String.valueOf(s.getOrDefault("text", "")).toLowerCase();
            String best = "General Ideas";
            for (var e : THEME_KEYWORDS.entrySet()) {
                if (e.getValue().stream().anyMatch(txt::contains)) {
                    best = e.getKey();
                    break;
                }
            }
            buckets.computeIfAbsent(best, k -> new ArrayList<>()).add(s);
        }
        List<Map<String, Object>> ops = new ArrayList<>();
        int col = 0;
        for (var e : buckets.entrySet()) {
            double fx = originX + col * 300;
            int rows = Math.max(1, e.getValue().size());
            ops.add(Map.of("op", "create", "id", UUID.randomUUID().toString(),
                    "object", Map.of("type", "frame", "x", fx, "y", originY, "w", 260, "h", 80 + rows * 165,
                            "text", e.getKey(), "color", "#1E293B", "strokeColor", "#6366F1")));
            for (int i = 0; i < e.getValue().size(); i++) {
                ops.add(Map.of("op", "update", "id", String.valueOf(e.getValue().get(i).get("id")),
                        "patch", Map.of("x", fx + 30, "y", originY + 55 + i * 160)));
            }
            col++;
        }
        return ops;
    }

    private List<Map<String, Object>> buildDiagramOps(String prompt, double originX, double originY) {
        String frameId = UUID.randomUUID().toString();
        List<String> labels = List.of("Client App", "API Gateway", "Core Service", "PostgreSQL", "Redis Cache");
        List<String> ids = new ArrayList<>();
        List<Map<String, Object>> ops = new ArrayList<>();
        ops.add(Map.of("op", "create", "id", frameId,
                "object", Map.of("type", "frame", "x", originX, "y", originY, "w", 980, "h", 340,
                        "text", "Diagram: " + prompt, "color", "#0F172A", "strokeColor", "#22D3EE")));
        for (int i = 0; i < labels.size(); i++) {
            String id = UUID.randomUUID().toString();
            ids.add(id);
            ops.add(Map.of("op", "create", "id", id,
                    "object", Map.of("type", "rect", "x", originX + 40 + i * 185, "y", originY + 120, "w", 145, "h", 80,
                            "text", labels.get(i), "color", "#312E81", "strokeColor", "#818CF8")));
        }
        for (int i = 0; i < ids.size() - 1; i++) {
            ops.add(Map.of("op", "create", "id", UUID.randomUUID().toString(),
                    "object", Map.of("type", "connector", "fromId", ids.get(i), "toId", ids.get(i + 1),
                            "x", 0, "y", 0, "w", 1, "h", 1, "strokeColor", "#22D3EE", "arrowStyle", "end")));
        }
        return ops;
    }

    private List<Map<String, Object>> buildSummaryOps(List<Map<String, Object>> objects, double originX, double originY) {
        long stickies = objects.stream().filter(o -> "sticky".equals(o.get("type"))).count();
        long connectors = objects.stream().filter(o -> "connector".equals(o.get("type"))).count();
        String text = "Board Summary\n\nObjects: " + objects.size()
                + "\nSticky notes: " + stickies
                + "\nConnectors: " + connectors
                + "\n\nNext steps:\n• Assign owners to top themes\n• Confirm dependencies";
        return List.of(Map.of("op", "create", "id", UUID.randomUUID().toString(),
                "object", Map.of("type", "sticky", "x", originX, "y", originY, "w", 300, "h", 220,
                        "text", text, "color", "#E9D5FF")));
    }

    private List<Map<String, Object>> buildCritiqueFindings(List<Map<String, Object>> objects) {
        List<Map<String, Object>> findings = new ArrayList<>();
        long rects = objects.stream().filter(o -> "rect".equals(o.get("type"))).count();
        long conns = objects.stream().filter(o -> "connector".equals(o.get("type"))).count();
        if (rects >= 2 && conns == 0) {
            Map<String, Object> target = objects.stream().filter(o -> "rect".equals(o.get("type"))).findFirst().orElse(objects.get(0));
            findings.add(Map.of("objectId", target.get("id"), "severity", "HIGH",
                    "body", "Components are not connected yet. Add connectors to clarify data flow and failure boundaries.",
                    "x", num(target, "x"), "y", num(target, "y")));
        }
        boolean hasCache = objects.stream().anyMatch(o -> String.valueOf(o.getOrDefault("text", "")).toLowerCase().contains("cache")
                || String.valueOf(o.getOrDefault("text", "")).toLowerCase().contains("redis"));
        if (!hasCache && !objects.isEmpty()) {
            Map<String, Object> target = objects.get(0);
            findings.add(Map.of("objectId", target.get("id"), "severity", "MEDIUM",
                    "body", "Consider adding a caching tier (e.g., Redis) to protect the primary database under read spikes.",
                    "x", num(target, "x"), "y", num(target, "y")));
        }
        if (findings.isEmpty()) {
            findings.add(Map.of("severity", "LOW",
                    "body", "Baseline architecture looks clean. Consider documenting SLO targets and alerting thresholds.",
                    "x", 100.0, "y", 100.0));
        }
        return findings;
    }

    private void complete(UUID jobId, String engine, Map<String, Object> result) throws Exception {
        jdbc.update("""
                UPDATE ai_jobs SET status = 'COMPLETED', progress = 100, progress_message = 'Completed',
                engine = ?, result = ?::jsonb, updated_at = NOW() WHERE id = ?
                """, engine, mapper.writeValueAsString(result), jobId);
    }

    private Map<String, Object> parseJson(String raw) {
        try {
            if (raw == null || raw.isBlank() || "null".equals(raw)) return Map.of();
            return mapper.readValue(raw, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    private double num(Map<String, Object> obj, String key) {
        Object v = obj.get(key);
        return v instanceof Number n ? n.doubleValue() : 0.0;
    }
}

