package com.mirro.worker;

import org.springframework.stereotype.Component;

import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Built-in deterministic offline AI facilitator engine.
 * Guarantees all 4 AI capabilities (clustering, text-to-diagram, summary + action items,
 * and system design critique) work reliably with zero paid API keys.
 * Every output carries an explicit offline engine identifier so the UI can disclose it transparently.
 */
@Component
public class OfflineAiEngine {
    private static final Pattern SPLIT = Pattern.compile("[^a-z0-9]+");

    private static final Map<String, List<String>> THEME_KEYWORDS = new LinkedHashMap<>();
    static {
        THEME_KEYWORDS.put("Performance & Scale", List.of("slow", "latency", "cache", "redis", "scale", "fps", "load", "fast", "speed", "memory", "cpu", "timeout", "lag"));
        THEME_KEYWORDS.put("Reliability & Ops", List.of("bug", "crash", "outage", "deploy", "ci", "cd", "alert", "monitor", "log", "backup", "replica", "fail", "retry", "uptime", "downtime", "test"));
        THEME_KEYWORDS.put("User Experience & UI", List.of("ui", "ux", "design", "mobile", "dark", "theme", "button", "font", "layout", "onboarding", "search", "flow", "navigation", "modal", "color"));
        THEME_KEYWORDS.put("Security & Auth", List.of("auth", "login", "jwt", "token", "role", "permission", "rbac", "encrypt", "secret", "xss", "csrf", "oauth", "security", "access"));
        THEME_KEYWORDS.put("Product & Growth", List.of("feature", "metric", "revenue", "price", "growth", "retention", "analytics", "roadmap", "goal", "launch", "customer", "feedback", "marketing"));
        THEME_KEYWORDS.put("Data & Backend", List.of("db", "database", "sql", "postgres", "api", "endpoint", "schema", "queue", "kafka", "sync", "webhook", "migration", "storage"));
    }

    private static final String[] FRAME_COLORS = {
            "rgba(99,102,241,0.12)", "rgba(16,185,129,0.12)", "rgba(245,158,11,0.12)",
            "rgba(236,72,153,0.12)", "rgba(6,182,212,0.12)", "rgba(139,92,246,0.12)"
    };

    public ClusterResult clusterStickies(List<BoardObj> stickies, double originX, double originY) {
        Map<String, List<BoardObj>> groups = new LinkedHashMap<>();
        for (BoardObj note : stickies) {
            String bestTheme = classifyTheme(note.text());
            groups.computeIfAbsent(bestTheme, k -> new ArrayList<>()).add(note);
        }

        List<Map<String, Object>> ops = new ArrayList<>();
        int col = 0;
        double startX = originX;
        double startY = originY;
        double gapX = 48;
        int noteW = 200;
        int noteH = 150;
        int pad = 28;
        int headerH = 54;

        List<Map<String, Object>> themeSummary = new ArrayList<>();
        for (Map.Entry<String, List<BoardObj>> e : groups.entrySet()) {
            String theme = e.getKey();
            List<BoardObj> notes = e.getValue();
            int innerCols = Math.min(2, Math.max(1, notes.size()));
            int rows = (int) Math.ceil(notes.size() / (double) innerCols);
            double frameW = pad * 2 + innerCols * noteW + (innerCols - 1) * 18;
            double frameH = headerH + pad + rows * noteH + (rows - 1) * 18 + pad;
            String frameId = "ai_cluster_" + UUID.randomUUID().toString().substring(0, 8);
            String color = FRAME_COLORS[col % FRAME_COLORS.length];

            ops.add(Map.of(
                    "op", "create",
                    "id", frameId,
                    "fields", Map.of(
                            "type", "frame",
                            "x", startX,
                            "y", startY,
                            "w", frameW,
                            "h", frameH,
                            "text", theme + " (" + notes.size() + ")",
                            "color", color,
                            "zIndex", 0
                    )
            ));

            for (int i = 0; i < notes.size(); i++) {
                BoardObj n = notes.get(i);
                int r = i / innerCols;
                int c = i % innerCols;
                double nx = startX + pad + c * (noteW + 18);
                double ny = startY + headerH + r * (noteH + 18);
                ops.add(Map.of(
                        "op", "update",
                        "id", n.id(),
                        "fields", Map.of(
                                "x", nx,
                                "y", ny,
                                "parentFrameId", frameId
                        )
                ));
            }

            themeSummary.add(Map.of("theme", theme, "count", notes.size()));
            startX += frameW + gapX;
            col++;
        }

        return new ClusterResult("offline-keywords", ops, themeSummary);
    }

    public DiagramResult planDiagram(String prompt, double originX, double originY) {
        String lower = prompt == null ? "" : prompt.toLowerCase(Locale.ROOT);
        List<NodeSpec> nodes;
        List<EdgeSpec> edges;
        String title;

        if (lower.contains("url") || lower.contains("short")) {
            title = "URL Shortener Architecture";
            nodes = List.of(
                    new NodeSpec("client", "Client / Browser", "ellipse", 0, 1, "#334155"),
                    new NodeSpec("cdn", "CDN & DNS", "rect", 1, 0, "#0E7490"),
                    new NodeSpec("lb", "Load Balancer", "rect", 1, 1, "#4338CA"),
                    new NodeSpec("api", "Shortener API Service", "rect", 2, 1, "#4F46E5"),
                    new NodeSpec("cache", "Redis Cache (Hot Keys)", "rect", 3, 0, "#B45309"),
                    new NodeSpec("db", "Postgres / Sharded KV", "rect", 3, 1, "#047857"),
                    new NodeSpec("queue", "Analytics Queue", "rect", 3, 2, "#7C3AED"),
                    new NodeSpec("worker", "Metrics Worker", "rect", 4, 2, "#6D28D9")
            );
            edges = List.of(
                    new EdgeSpec("client", "cdn", "HTTPS"),
                    new EdgeSpec("cdn", "lb", "miss"),
                    new EdgeSpec("client", "lb", "POST /shorten"),
                    new EdgeSpec("lb", "api", "round-robin"),
                    new EdgeSpec("api", "cache", "GET slug"),
                    new EdgeSpec("api", "db", "read/write"),
                    new EdgeSpec("api", "queue", "click event"),
                    new EdgeSpec("queue", "worker", "async batch")
            );
        } else if (lower.contains("chat") || lower.contains("slack") || lower.contains("messag")) {
            title = "Realtime Chat Architecture";
            nodes = List.of(
                    new NodeSpec("web", "Web & Mobile Clients", "ellipse", 0, 1, "#334155"),
                    new NodeSpec("gw", "API Gateway & Auth", "rect", 1, 0, "#4338CA"),
                    new NodeSpec("ws", "WebSocket Cluster", "rect", 1, 1, "#4F46E5"),
                    new NodeSpec("redis", "Redis Pub/Sub Relay", "rect", 2, 1, "#B45309"),
                    new NodeSpec("msgdb", "Message Store (SQL/NoSQL)", "rect", 2, 0, "#047857"),
                    new NodeSpec("push", "Push Notification Worker", "rect", 2, 2, "#7C3AED")
            );
            edges = List.of(
                    new EdgeSpec("web", "gw", "REST + JWT"),
                    new EdgeSpec("web", "ws", "WSS"),
                    new EdgeSpec("gw", "msgdb", "history"),
                    new EdgeSpec("ws", "redis", "fan-out"),
                    new EdgeSpec("ws", "msgdb", "persist"),
                    new EdgeSpec("redis", "push", "offline user")
            );
        } else if (lower.contains("auth") || lower.contains("oauth") || lower.contains("login")) {
            title = "Auth & RBAC Flow";
            nodes = List.of(
                    new NodeSpec("user", "User Browser", "ellipse", 0, 0, "#334155"),
                    new NodeSpec("spa", "React SPA", "rect", 1, 0, "#4F46E5"),
                    new NodeSpec("auth", "Auth API (JWT)", "rect", 2, 0, "#6D28D9"),
                    new NodeSpec("db", "Users & Roles DB", "rect", 3, 0, "#047857"),
                    new NodeSpec("res", "Protected Service", "rect", 2, 1, "#0E7490")
            );
            edges = List.of(
                    new EdgeSpec("user", "spa", "credentials"),
                    new EdgeSpec("spa", "auth", "POST /login"),
                    new EdgeSpec("auth", "db", "verify hash"),
                    new EdgeSpec("spa", "res", "Bearer JWT")
            );
        } else if (lower.contains("ecom") || lower.contains("shop") || lower.contains("store") || lower.contains("cart")) {
            title = "E-Commerce Platform Architecture";
            nodes = List.of(
                    new NodeSpec("client", "Web & Mobile Storefront", "ellipse", 0, 1, "#334155"),
                    new NodeSpec("cdn", "CDN + Edge Cache", "rect", 1, 0, "#0E7490"),
                    new NodeSpec("gw", "API Gateway & Rate Limiter", "rect", 1, 1, "#4338CA"),
                    new NodeSpec("catalog", "Catalog & Search Service", "rect", 2, 0, "#4F46E5"),
                    new NodeSpec("order", "Orders & Cart Service", "rect", 2, 1, "#6D28D9"),
                    new NodeSpec("pay", "Payment Gateway Adapter", "rect", 2, 2, "#BE123C"),
                    new NodeSpec("db", "Postgres (Primary + Replica)", "rect", 3, 1, "#047857"),
                    new NodeSpec("q", "Event Queue (Fulfillment)", "rect", 3, 2, "#B45309")
            );
            edges = List.of(
                    new EdgeSpec("client", "cdn", "assets"),
                    new EdgeSpec("client", "gw", "HTTPS"),
                    new EdgeSpec("gw", "catalog", "search"),
                    new EdgeSpec("gw", "order", "checkout"),
                    new EdgeSpec("order", "pay", "charge"),
                    new EdgeSpec("order", "db", "ACID tx"),
                    new EdgeSpec("order", "q", "order.paid")
            );
        } else if (lower.contains("video") || lower.contains("stream") || lower.contains("youtube") || lower.contains("netflix")) {
            title = "Video Streaming Architecture";
            nodes = List.of(
                    new NodeSpec("creator", "Creator / Viewer App", "ellipse", 0, 1, "#334155"),
                    new NodeSpec("api", "Upload & Playback API", "rect", 1, 1, "#4F46E5"),
                    new NodeSpec("blob", "Object Storage (Raw)", "rect", 2, 0, "#0E7490"),
                    new NodeSpec("trans", "Transcoding Queue + Worker", "rect", 2, 1, "#7C3AED"),
                    new NodeSpec("cdn", "Global Video CDN", "rect", 3, 0, "#047857"),
                    new NodeSpec("db", "Metadata DB + Replica", "rect", 3, 2, "#B45309")
            );
            edges = List.of(
                    new EdgeSpec("creator", "api", "upload/meta"),
                    new EdgeSpec("api", "blob", "store raw"),
                    new EdgeSpec("api", "trans", "enqueue"),
                    new EdgeSpec("trans", "cdn", "HLS chunks"),
                    new EdgeSpec("cdn", "creator", "stream"),
                    new EdgeSpec("api", "db", "metadata")
            );
        } else if (lower.contains("ci") || lower.contains("cd") || lower.contains("pipeline") || lower.contains("deploy")) {
            title = "CI/CD Release Pipeline";
            nodes = List.of(
                    new NodeSpec("git", "Git Push / PR", "ellipse", 0, 0, "#334155"),
                    new NodeSpec("build", "Build & Unit Tests", "rect", 1, 0, "#4338CA"),
                    new NodeSpec("scan", "Security & Secret Scan", "rect", 2, 0, "#BE123C"),
                    new NodeSpec("img", "Container Registry", "rect", 3, 0, "#0E7490"),
                    new NodeSpec("stage", "Staging Smoke Tests", "rect", 3, 1, "#B45309"),
                    new NodeSpec("prod", "Prod Blue/Green Deploy", "rect", 4, 1, "#047857")
            );
            edges = List.of(
                    new EdgeSpec("git", "build", "webhook"),
                    new EdgeSpec("build", "scan", "pass"),
                    new EdgeSpec("scan", "img", "docker push"),
                    new EdgeSpec("img", "stage", "rollout"),
                    new EdgeSpec("stage", "prod", "approve")
            );
        } else {
            String topic = prompt == null || prompt.isBlank() ? "System" : truncate(prompt.trim(), 36);
            title = "Architecture: " + topic;
            nodes = List.of(
                    new NodeSpec("client", "Client App", "ellipse", 0, 1, "#334155"),
                    new NodeSpec("gateway", "API Gateway", "rect", 1, 1, "#4338CA"),
                    new NodeSpec("service", "Core Service", "rect", 2, 1, "#4F46E5"),
                    new NodeSpec("cache", "Cache Layer", "rect", 3, 0, "#B45309"),
                    new NodeSpec("db", "Primary Database", "rect", 3, 1, "#047857"),
                    new NodeSpec("worker", "Async Worker", "rect", 3, 2, "#7C3AED"),
                    new NodeSpec("obs", "Monitoring & Logs", "rect", 2, 2, "#0E7490")
            );
            edges = List.of(
                    new EdgeSpec("client", "gateway", "HTTPS"),
                    new EdgeSpec("gateway", "service", "JWT"),
                    new EdgeSpec("service", "cache", "hot reads"),
                    new EdgeSpec("service", "db", "SQL"),
                    new EdgeSpec("service", "worker", "jobs"),
                    new EdgeSpec("service", "obs", "metrics")
            );
        }

        List<Map<String, Object>> ops = new ArrayList<>();
        int colW = 240;
        int rowH = 140;
        int nodeW = 190;
        int nodeH = 74;
        int pad = 42;

        int maxCol = nodes.stream().mapToInt(NodeSpec::col).max().orElse(0);
        int maxRow = nodes.stream().mapToInt(NodeSpec::row).max().orElse(0);
        double frameW = pad * 2 + (maxCol + 1) * nodeW + maxCol * (colW - nodeW);
        double frameH = 76 + (maxRow + 1) * nodeH + maxRow * (rowH - nodeH) + pad;
        String frameId = "ai_diag_frame_" + UUID.randomUUID().toString().substring(0, 6);

        ops.add(Map.of(
                "op", "create",
                "id", frameId,
                "fields", Map.of(
                        "type", "frame",
                        "x", originX,
                        "y", originY,
                        "w", frameW,
                        "h", frameH,
                        "text", title + " (AI offline blueprint)",
                        "color", "rgba(99,102,241,0.10)",
                        "zIndex", 0
                )
        ));

        Map<String, String> aliasToId = new HashMap<>();
        Map<String, double[]> posMap = new HashMap<>();
        for (NodeSpec n : nodes) {
            String realId = "ai_n_" + n.alias() + "_" + UUID.randomUUID().toString().substring(0, 5);
            aliasToId.put(n.alias(), realId);
            double x = originX + pad + n.col() * colW;
            double y = originY + 64 + n.row() * rowH;
            posMap.put(n.alias(), new double[]{x, y});
            ops.add(Map.of(
                    "op", "create",
                    "id", realId,
                    "fields", Map.of(
                            "type", n.shape(),
                            "x", x,
                            "y", y,
                            "w", nodeW,
                            "h", nodeH,
                            "text", n.label(),
                            "color", n.color(),
                            "strokeColor", "#94A3B8",
                            "parentFrameId", frameId,
                            "zIndex", 2
                    )
            ));
        }

        for (EdgeSpec e : edges) {
            String fromId = aliasToId.get(e.from());
            String toId = aliasToId.get(e.to());
            double[] fp = posMap.get(e.from());
            double[] tp = posMap.get(e.to());
            if (fromId == null || toId == null) continue;
            Map<String, Object> edgeFields = new LinkedHashMap<>();
            edgeFields.put("type", "connector");
            edgeFields.put("x", fp[0] + nodeW);
            edgeFields.put("y", fp[1] + nodeH / 2.0);
            edgeFields.put("w", Math.max(20, tp[0] - (fp[0] + nodeW)));
            edgeFields.put("h", Math.max(20, Math.abs(tp[1] - fp[1])));
            edgeFields.put("fromId", fromId);
            edgeFields.put("toId", toId);
            edgeFields.put("text", e.label());
            edgeFields.put("color", "#818CF8");
            edgeFields.put("arrowStyle", "arrow");
            edgeFields.put("zIndex", 1);
            ops.add(Map.of(
                    "op", "create",
                    "id", "ai_e_" + UUID.randomUUID().toString().substring(0, 6),
                    "fields", edgeFields
            ));
        }

        return new DiagramResult("offline-architect", title, ops, nodes.size(), edges.size());
    }

    public SummaryResult summarizeBoard(List<BoardObj> objects, double originX, double originY) {
        long stickies = objects.stream().filter(o -> "sticky".equals(o.type())).count();
        long shapes = objects.stream().filter(o -> List.of("rect", "ellipse").contains(o.type())).count();
        long connectors = objects.stream().filter(o -> "connector".equals(o.type())).count();
        long frames = objects.stream().filter(o -> "frame".equals(o.type())).count();

        Map<String, Integer> themeCounts = new LinkedHashMap<>();
        List<String> actionItems = new ArrayList<>();
        for (BoardObj o : objects) {
            if (o.text() == null || o.text().isBlank()) continue;
            String theme = classifyTheme(o.text());
            themeCounts.merge(theme, 1, Integer::sum);
            String lower = o.text().toLowerCase(Locale.ROOT);
            if (lower.contains("todo") || lower.contains("fix") || lower.contains("add")
                    || lower.contains("need") || lower.contains("should") || lower.contains("build")
                    || lower.contains("investigate") || lower.contains("ship")) {
                actionItems.add("• " + truncate(o.text().trim(), 76));
            }
        }
        if (actionItems.isEmpty()) {
            actionItems.add("• Prioritize the top-voted cluster and assign owners.");
            actionItems.add("• Review architecture bottlenecks with AI Design Critique.");
            actionItems.add("• Save a named version checkpoint before next sprint.");
        }

        StringBuilder summary = new StringBuilder();
        summary.append("Overview: ").append(objects.size()).append(" items (")
                .append(stickies).append(" stickies, ").append(shapes).append(" shapes, ")
                .append(connectors).append(" connectors, ").append(frames).append(" frames).\n\n");
        summary.append("Key Themes:\n");
        themeCounts.entrySet().stream()
                .sorted((a, b) -> b.getValue().compareTo(a.getValue()))
                .limit(4)
                .forEach(e -> summary.append("• ").append(e.getKey()).append(" (").append(e.getValue()).append(")\n"));

        String actionText = "Action Items:\n" + actionItems.stream().limit(6).collect(Collectors.joining("\n"));

        String frameId = "ai_sum_" + UUID.randomUUID().toString().substring(0, 6);
        List<Map<String, Object>> ops = List.of(
                Map.of("op", "create", "id", frameId, "fields", Map.of(
                        "type", "frame", "x", originX, "y", originY, "w", 520, "h", 340,
                        "text", "Board Summary & Actions (AI offline)",
                        "color", "rgba(34,211,238,0.10)", "zIndex", 0
                )),
                Map.of("op", "create", "fields", Map.of(
                        "type", "sticky", "x", originX + 24, "y", originY + 58, "w", 224, "h", 250,
                        "text", summary.toString().trim(), "color", "#E0E7FF", "parentFrameId", frameId, "zIndex", 1
                )),
                Map.of("op", "create", "fields", Map.of(
                        "type", "sticky", "x", originX + 270, "y", originY + 58, "w", 226, "h", 250,
                        "text", actionText, "color", "#BBF7D0", "parentFrameId", frameId, "zIndex", 1
                ))
        );
        return new SummaryResult("offline-extractive", ops, summary.toString().trim(), actionItems);
    }

    public CritiqueResult critiqueDesign(List<BoardObj> objects, String focus) {
        List<BoardObj> nodes = objects.stream()
                .filter(o -> List.of("rect", "ellipse", "sticky").contains(o.type()) && !o.text().isBlank())
                .toList();
        List<BoardObj> edges = objects.stream().filter(o -> "connector".equals(o.type())).toList();

        List<Map<String, Object>> findings = new ArrayList<>();
        boolean hasDb = false, hasReplica = false, hasCache = false, hasLb = false,
                hasAuth = false, hasMonitoring = false, hasQueue = false;
        BoardObj firstDb = null, firstService = null, firstQueue = null;

        for (BoardObj n : nodes) {
            String t = n.text().toLowerCase(Locale.ROOT);
            if (t.matches(".*\\b(db|database|postgres|mysql|mongo|sql|storage)\\b.*")) {
                hasDb = true;
                if (firstDb == null) firstDb = n;
            }
            if (t.matches(".*\\b(replica|backup|failover|standby|cluster|sharded)\\b.*")) hasReplica = true;
            if (t.matches(".*\\b(cache|redis|memcached|cdn)\\b.*")) hasCache = true;
            if (t.matches(".*\\b(load balancer|lb|gateway|nginx|ingress|proxy)\\b.*")) hasLb = true;
            if (t.matches(".*\\b(auth|oauth|jwt|iam|sso|rbac)\\b.*")) hasAuth = true;
            if (t.matches(".*\\b(monitor|metric|log|prometheus|grafana|alert|observability|tracing)\\b.*")) hasMonitoring = true;
            if (t.matches(".*\\b(queue|kafka|rabbit|sqs|pubsub|worker)\\b.*")) {
                hasQueue = true;
                if (firstQueue == null) firstQueue = n;
            }
            if (t.matches(".*\\b(api|service|server|backend|app)\\b.*") && firstService == null) {
                firstService = n;
            }
        }

        if (hasDb && !hasReplica && firstDb != null) {
            findings.add(finding(firstDb.id(), "HIGH",
                    "Single point of failure: '" + truncate(firstDb.text(), 32) + "' has no replica, standby, or backup shown. Consider read replicas or automated failover."));
        }
        if (hasDb && !hasCache && firstService != null) {
            findings.add(finding(firstService.id(), "MEDIUM",
                    "No caching layer (Redis/CDN) sits between services and database. Hot reads may saturate DB connections under peak traffic."));
        }
        if (nodes.size() >= 3 && !hasLb && firstService != null) {
            findings.add(finding(firstService.id(), "MEDIUM",
                    "No Load Balancer or API Gateway is shown in front of application servers for routing, rate limiting, and horizontal scaling."));
        }
        if (nodes.size() >= 4 && !hasAuth) {
            findings.add(Map.of(
                    "anchorX", 120, "anchorY", 80, "severity", "MEDIUM",
                    "body", "Security gap: No Authentication/Authorization component (JWT, OAuth, RBAC) is explicitly modeled."
            ));
        }
        if (nodes.size() >= 4 && !hasMonitoring) {
            findings.add(Map.of(
                    "anchorX", 120, "anchorY", 130, "severity", "LOW",
                    "body", "Observability gap: Consider adding monitoring, metrics, and centralized logging for production readiness."
            ));
        }
        if (hasQueue && firstQueue != null) {
            final String qId = firstQueue.id();
            long touches = edges.stream().filter(e -> qId.equals(e.fromId()) || qId.equals(e.toId())).count();
            if (!edges.isEmpty() && touches < 2) {
                findings.add(finding(qId, "MEDIUM",
                        "Async queue '" + truncate(firstQueue.text(), 28) + "' appears unconnected to both producer and consumer."));
            }
        }

        if (edges.size() >= 2) {
            long unlabeled = edges.stream().filter(e -> e.text() == null || e.text().isBlank()).count();
            if (unlabeled > edges.size() / 2) {
                findings.add(Map.of(
                        "anchorX", 160, "anchorY", 180, "severity", "LOW",
                        "body", "Clarity: Most connectors lack protocol/data labels (e.g., HTTPS, SQL, Pub/Sub). Labeling arrows helps reviewers trace data flow."
                ));
            }
        }

        // Sort HIGH -> MEDIUM -> LOW
        Map<String, Integer> rank = Map.of("HIGH", 0, "MEDIUM", 1, "LOW", 2);
        findings.sort(Comparator.comparingInt(f -> rank.getOrDefault(String.valueOf(f.get("severity")), 2)));

        if (findings.isEmpty()) {
            findings.add(Map.of(
                    "anchorX", 120, "anchorY", 80, "severity", "LOW",
                    "body", "Clean baseline architecture detected — all core reliability checks passed" +
                            (focus != null && !focus.isBlank() ? " (focus: " + focus + ")." : ".")
            ));
        }

        return new CritiqueResult("offline-rules", findings);
    }

    private Map<String, Object> finding(String objectId, String severity, String body) {
        return Map.of("anchorObjectId", objectId, "severity", severity, "body", body);
    }

    private String classifyTheme(String text) {
        if (text == null || text.isBlank()) return "General Ideas";
        Set<String> tokens = Arrays.stream(SPLIT.split(text.toLowerCase(Locale.ROOT)))
                .filter(s -> s.length() > 1)
                .collect(Collectors.toSet());
        String best = "General Ideas";
        int bestScore = 0;
        for (Map.Entry<String, List<String>> e : THEME_KEYWORDS.entrySet()) {
            int score = 0;
            for (String kw : e.getValue()) {
                if (tokens.contains(kw)) score++;
            }
            if (score > bestScore) {
                bestScore = score;
                best = e.getKey();
            }
        }
        return best;
    }

    private String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    private record NodeSpec(String alias, String label, String shape, int col, int row, String color) {}
    private record EdgeSpec(String from, String to, String label) {}

    public record ClusterResult(String engine, List<Map<String, Object>> ops, List<Map<String, Object>> themes) {}
    public record DiagramResult(String engine, String title, List<Map<String, Object>> ops, int nodeCount, int edgeCount) {}
    public record SummaryResult(String engine, List<Map<String, Object>> ops, String summary, List<String> actionItems) {}
    public record CritiqueResult(String engine, List<Map<String, Object>> findings) {}
}
