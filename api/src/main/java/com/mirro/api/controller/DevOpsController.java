package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.config.MirroProperties;
import com.mirro.api.entity.User;
import com.mirro.api.repository.AiJobRepository;
import com.mirro.api.repository.FeedbackReportRepository;
import com.mirro.api.repository.UserRepository;
import com.mirro.api.security.AesGcmCryptoService;
import com.mirro.api.security.AuthPrincipal;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.DevAuditService;
import com.mirro.api.service.SyncGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/dev")
@RequiredArgsConstructor
public class DevOpsController {
    private final UserRepository userRepo;
    private final AiJobRepository aiJobRepo;
    private final FeedbackReportRepository feedbackRepo;
    private final JdbcTemplate jdbc;
    private final SyncGateway syncGateway;
    private final AesGcmCryptoService cryptoService;
    private final PasswordEncoder passwordEncoder;
    private final MirroProperties props;
    private final DevAuditService auditService;

    @GetMapping("/users")
    public Map<String, Object> listUsers() {
        requireDeveloper();
        List<Map<String, Object>> users = userRepo.findAll().stream()
                .filter(u -> !u.isEval())
                .sorted(Comparator.comparing(User::getCreatedAt).reversed())
                .map(u -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", u.getId());
                    m.put("email", u.getEmail());
                    m.put("displayName", u.getDisplayName());
                    m.put("avatarColor", u.getAvatarColor());
                    m.put("isSystem", u.isSystem());
                    m.put("isDeveloper", u.isDeveloper());
                    m.put("blocked", u.isBlocked());
                    m.put("blockedReason", u.getBlockedReason());
                    m.put("blockedAt", u.getBlockedAt());
                    m.put("lastLoginAt", u.getLastLoginAt());
                    m.put("createdAt", u.getCreatedAt());
                    return m;
                }).toList();
        return Map.of("users", users);
    }

    @PostMapping("/users/{targetId}/block")
    public Map<String, Object> blockUser(@PathVariable UUID targetId, @RequestBody(required = false) BlockRequest req) {
        User dev = requireDeveloper();
        User target = userRepo.findById(targetId).orElseThrow(() -> ApiException.notFound("User not found"));
        if (target.getId().equals(dev.getId())) throw ApiException.badRequest("Cannot block your own developer account");
        if (target.isSystem() || target.isDeveloper()) throw ApiException.badRequest("Cannot block system or developer accounts");

        String reason = req != null && req.reason() != null && !req.reason().isBlank()
                ? req.reason().trim()
                : "Suspended by platform developer";
        target.setBlocked(true);
        target.setBlockedReason(reason);
        target.setBlockedAt(Instant.now());
        userRepo.save(target);
        auditService.record(dev.getId(), "USER_BLOCKED", null, "Blocked " + target.getEmail() + ": " + reason);
        return Map.of("id", target.getId(), "blocked", true, "blockedReason", reason);
    }

    @PostMapping("/users/{targetId}/unblock")
    public Map<String, Object> unblockUser(@PathVariable UUID targetId) {
        User dev = requireDeveloper();
        User target = userRepo.findById(targetId).orElseThrow(() -> ApiException.notFound("User not found"));
        target.setBlocked(false);
        target.setBlockedReason(null);
        target.setBlockedAt(null);
        target.setFailedLoginAttempts(0);
        target.setLockedUntil(null);
        userRepo.save(target);
        auditService.record(dev.getId(), "USER_UNBLOCKED", null, "Unblocked " + target.getEmail());
        return Map.of("id", target.getId(), "blocked", false);
    }

    /**
     * Live CRDT persistence inspector for the Dev Observatory:
     * pending append-only yjs_updates rows, latest compaction snapshot size/count,
     * user-visible version count, and exact-once ai_applied_jobs count per board.
     */
    @GetMapping("/crdt-stats")
    public Map<String, Object> crdtStats() {
        requireDeveloper();
        List<Map<String, Object>> boards = jdbc.queryForList("""
                SELECT
                    b.id,
                    b.title,
                    b.updated_at AS "updatedAt",
                    (SELECT COUNT(*) FROM yjs_updates u WHERE u.board_id = b.id) AS "pendingUpdates",
                    (SELECT COUNT(*) FROM yjs_snapshots s WHERE s.board_id = b.id AND s.kind = 'compaction') AS "compactionCount",
                    (SELECT COUNT(*) FROM yjs_snapshots s WHERE s.board_id = b.id AND s.kind = 'version') AS "versionCount",
                    (SELECT COALESCE(octet_length(s.state_bytes), 0) FROM yjs_snapshots s
                        WHERE s.board_id = b.id AND s.kind = 'compaction'
                        ORDER BY s.created_at DESC LIMIT 1) AS "latestSnapshotBytes",
                    (SELECT COALESCE(s.object_count, 0) FROM yjs_snapshots s
                        WHERE s.board_id = b.id AND s.kind = 'compaction'
                        ORDER BY s.created_at DESC LIMIT 1) AS "latestSnapshotObjects",
                    (SELECT s.created_at FROM yjs_snapshots s
                        WHERE s.board_id = b.id AND s.kind = 'compaction'
                        ORDER BY s.created_at DESC LIMIT 1) AS "latestSnapshotAt",
                    (SELECT COUNT(*) FROM ai_applied_jobs a WHERE a.board_id = b.id) AS "aiBatchCount"
                FROM boards b
                ORDER BY "pendingUpdates" DESC, b.updated_at DESC
                LIMIT 25
                """);

        long totalPending = 0L;
        long totalSnapshotBytes = 0L;
        long totalAiBatches = 0L;
        for (Map<String, Object> row : boards) {
            totalPending += toLong(row.get("pendingUpdates"));
            totalSnapshotBytes += toLong(row.get("latestSnapshotBytes"));
            totalAiBatches += toLong(row.get("aiBatchCount"));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("totalBoardsShown", boards.size());
        out.put("totalPendingUpdates", totalPending);
        out.put("totalSnapshotBytes", totalSnapshotBytes);
        out.put("totalAiBatches", totalAiBatches);
        out.put("boards", boards);
        out.put("checkedAt", Instant.now().toString());
        return out;
    }

    @PostMapping("/boards/{boardId}/compact")
    public Map<String, Object> compactBoardAsDev(@PathVariable UUID boardId) {
        User dev = requireDeveloper();
        Map<String, Object> result = syncGateway.compactBoard(boardId);
        auditService.record(dev.getId(), "FORCE_COMPACT", boardId, "Manual advisory-locked compaction triggered via Dev Observatory");
        return result;
    }

    /**
     * One-click cleanup for temporary automated eval / QA / smoke-test records.
     * Never deletes real user accounts, the developer account, or the Mirro AI system user.
     */
    @PostMapping("/cleanup-eval")
    @org.springframework.transaction.annotation.Transactional
    public Map<String, Object> cleanupEvalData() {
        User dev = requireDeveloper();
        String tempUserClause = """
                is_system = false AND is_developer = false AND (
                    is_eval = true OR email LIKE 'qa-%@mirro.test' OR email LIKE 'blk-%@mirro.test' OR email LIKE 'sec-%@mirro.test'
                )
                """;
        int evalBoards = jdbc.update("DELETE FROM boards WHERE title LIKE 'Eval Board %' OR created_by IN (SELECT id FROM users WHERE " + tempUserClause + ")");
        jdbc.update("DELETE FROM workspaces WHERE owner_id IN (SELECT id FROM users WHERE " + tempUserClause + ")");
        int tempUsers = jdbc.update("DELETE FROM users WHERE " + tempUserClause);
        auditService.record(dev.getId(), "CLEANUP_EVAL_DATA", null,
                "Removed " + evalBoards + " eval boards and " + tempUsers + " temporary QA/eval users");
        return Map.of("deletedBoards", evalBoards, "deletedUsers", tempUsers);
    }

    private long toLong(Object v) {
        return v instanceof Number n ? n.longValue() : 0L;
    }

    /**
     * Real live website services integrity suite — executes authentic DB, schema, sync,
     * crypto, BCrypt, AI queue, and feedback checks and returns exact latency metrics.
     */
    @PostMapping("/diagnostics/run")
    public Map<String, Object> runIntegritySuite() {
        User dev = requireDeveloper();
        List<Map<String, Object>> checks = new ArrayList<>();

        // 1. PostgreSQL Connectivity
        checks.add(timedCheck("PostgreSQL Connectivity", () -> {
            Integer v = jdbc.queryForObject("SELECT 1", Integer.class);
            if (!Integer.valueOf(1).equals(v)) throw new IllegalStateException("Unexpected SELECT 1 result");
            return "Connected & responding cleanly";
        }));

        // 2. Schema Integrity
        checks.add(timedCheck("Database Schema Integrity", () -> {
            List<String> required = List.of("users", "workspaces", "boards", "yjs_updates", "yjs_snapshots", "comments", "ai_jobs", "platform_lifecycle", "feedback_reports");
            int present = 0;
            for (String tbl : required) {
                Integer cnt = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_name = ?", Integer.class, tbl);
                if (cnt != null && cnt > 0) present++;
            }
            if (present < required.size()) throw new IllegalStateException("Missing tables: " + (required.size() - present));
            return present + "/" + required.size() + " core tables verified";
        }));

        // 3. Realtime CRDT Sync Cluster
        checks.add(timedCheck("Realtime Yjs Sync Cluster", () -> {
            var nodes = syncGateway.probeClusterHealth();
            long up = nodes.stream().filter(n -> "UP".equals(n.get("status"))).count();
            if (up == 0) throw new IllegalStateException("All sync nodes unreachable");
            return up + "/" + nodes.size() + " sync node(s) online";
        }));

        // 4. AES-256-GCM Encryption Self-Test
        checks.add(timedCheck("AES-256-GCM Encryption", () -> {
            String sample = "integrity-probe-" + UUID.randomUUID();
            String c1 = cryptoService.encrypt(sample);
            String c2 = cryptoService.encrypt(sample);
            if (c1.equals(c2) || !sample.equals(cryptoService.decrypt(c1))) {
                throw new IllegalStateException("AES-GCM roundtrip or IV uniqueness failed");
            }
            return "Random 96-bit IV & authenticated roundtrip OK";
        }));

        // 5. BCrypt Cost-12 Hash Self-Test
        checks.add(timedCheck("BCrypt Password Hashing", () -> {
            String raw = "Probe@1234";
            String hash = passwordEncoder.encode(raw);
            if (!hash.startsWith("$2a$12$") && !hash.startsWith("$2b$12$") || !passwordEncoder.matches(raw, hash)) {
                throw new IllegalStateException("BCrypt cost-12 check failed");
            }
            return "BCrypt cost factor 12 verified";
        }));

        // 6. AI Job Queue Health
        checks.add(timedCheck("Async AI Worker Queue", () -> {
            long completed = aiJobRepo.countByStatus("COMPLETED");
            long failed = aiJobRepo.countByStatus("FAILED");
            long queued = aiJobRepo.countByStatus("QUEUED");
            return "Completed: " + completed + " · Queued: " + queued + " · Failed: " + failed;
        }));

        // 7. Feedback & Eval Readiness
        checks.add(timedCheck("Feedback & Eval Readiness", () -> {
            long openFeedback = feedbackRepo.countByStatus("OPEN");
            return "Open reports: " + openFeedback + " · EVAL_MODE=" + props.getEval().isEnabled();
        }));

        long passedCount = checks.stream().filter(c -> "PASS".equals(c.get("status"))).count();
        auditService.record(dev.getId(), "INTEGRITY_SUITE_RUN", null, passedCount + "/" + checks.size() + " checks passed");

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("passed", passedCount);
        result.put("total", checks.size());
        result.put("overallStatus", passedCount == checks.size() ? "HEALTHY" : "DEGRADED");
        result.put("checks", checks);
        result.put("ranAt", Instant.now().toString());
        return result;
    }

    private Map<String, Object> timedCheck(String name, CheckFn fn) {
        long start = System.currentTimeMillis();
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        try {
            String detail = fn.run();
            row.put("status", "PASS");
            row.put("detail", detail);
        } catch (Exception ex) {
            row.put("status", "FAIL");
            row.put("detail", ex.getMessage());
        }
        row.put("latencyMs", System.currentTimeMillis() - start);
        return row;
    }

    private User requireDeveloper() {
        if (!props.getDev().isEnabled()) throw ApiException.notFound("Developer mode is disabled");
        AuthPrincipal p = CurrentUser.require();
        User u = userRepo.findById(p.userId()).orElseThrow(() -> ApiException.unauthorized("Unknown user"));
        if (!u.isDeveloper()) throw ApiException.forbidden("Developer role required");
        return u;
    }

    @FunctionalInterface
    interface CheckFn {
        String run() throws Exception;
    }

    public record BlockRequest(String reason) {}
}
