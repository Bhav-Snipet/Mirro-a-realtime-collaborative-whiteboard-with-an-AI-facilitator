package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.config.MirroProperties;
import com.mirro.api.entity.Board;
import com.mirro.api.repository.*;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.AccessService;
import com.mirro.api.service.DevAuditService;
import com.mirro.api.service.SyncGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.lang.management.ManagementFactory;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/dev")
@RequiredArgsConstructor
public class DevController {
    private final MirroProperties props;
    private final JdbcTemplate jdbcTemplate;
    private final UserRepository userRepository;
    private final BoardRepository boardRepository;
    private final WorkspaceRepository workspaceRepository;
    private final AiJobRepository aiJobRepository;
    private final YjsSnapshotRepository snapshotRepository;
    private final DevAuditLogRepository auditLogRepository;
    private final DevAuditService auditService;
    private final AccessService accessService;
    private final SyncGateway syncGateway;

    @GetMapping("/health")
    public Map<String, Object> publicHealth() {
        long dbStart = System.currentTimeMillis();
        boolean dbOk = false;
        try {
            Integer one = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            dbOk = Integer.valueOf(1).equals(one);
        } catch (Exception ignored) {
        }
        return Map.of(
                "status", dbOk ? "UP" : "DEGRADED",
                "service", "mirro-api",
                "db", dbOk ? "UP" : "DOWN",
                "dbLatencyMs", System.currentTimeMillis() - dbStart,
                "evalMode", props.getEval().isEnabled(),
                "devMode", props.getDev().isEnabled(),
                "timestamp", Instant.now().toString()
        );
    }

    @GetMapping("/telemetry")
    public Map<String, Object> telemetry() {
        requireDevMode();
        long dbStart = System.currentTimeMillis();
        boolean dbOk = false;
        long pendingUpdates = 0L;
        try {
            Integer one = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            dbOk = Integer.valueOf(1).equals(one);
            try {
                Long c = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM yjs_updates", Long.class);
                pendingUpdates = c != null ? c : 0L;
            } catch (Exception ignored) {
                // Table absent in H2 unit tests
            }
        } catch (Exception ignored) {
        }
        long dbLatency = System.currentTimeMillis() - dbStart;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", dbOk ? "UP" : "DEGRADED");
        out.put("uptimeSeconds", ManagementFactory.getRuntimeMXBean().getUptime() / 1000L);
        out.put("evalMode", props.getEval().isEnabled());
        out.put("devMode", props.getDev().isEnabled());
        out.put("database", Map.of(
                "status", dbOk ? "UP" : "DOWN",
                "latencyMs", dbLatency,
                "pendingYjsUpdates", pendingUpdates
        ));
        out.put("counts", Map.of(
                "users", userRepository.count(),
                "workspaces", workspaceRepository.count(),
                "boards", boardRepository.count(),
                "snapshots", snapshotRepository.count(),
                "aiQueued", aiJobRepository.countByStatus("QUEUED"),
                "aiRunning", aiJobRepository.countByStatus("RUNNING"),
                "aiCompleted", aiJobRepository.countByStatus("COMPLETED"),
                "aiFailed", aiJobRepository.countByStatus("FAILED")
        ));
        out.put("syncNodes", syncGateway.probeClusterHealth());
        out.put("recentAudits", auditLogRepository.findTop40ByOrderByCreatedAtDesc());
        out.put("timestamp", Instant.now().toString());
        return out;
    }

    @PostMapping("/compact/{boardId}")
    public Map<String, Object> forceCompact(@PathVariable UUID boardId) {
        requireDevMode();
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);
        Map<String, Object> res = syncGateway.compactBoard(boardId);
        auditService.record(userId, "FORCE_COMPACT", boardId, "Triggered compaction from Dev Observatory");
        return res;
    }

    private void requireDevMode() {
        if (!props.getDev().isEnabled()) {
            throw ApiException.notFound("Developer Observatory is disabled");
        }
    }
}

