package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.config.MirroProperties;
import com.mirro.api.entity.PlatformLifecycle;
import com.mirro.api.entity.User;
import com.mirro.api.repository.PlatformLifecycleRepository;
import com.mirro.api.repository.UserRepository;
import com.mirro.api.security.AuthPrincipal;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.DevAuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class PlatformController {
    private static final Set<String> VALID_MODES = Set.of(
            "ACTIVE", "MAINTENANCE", "UPDATE_ROLLOUT", "HOTFIX", "CRISIS_PAUSE", "PAYMENT_HOLD", "DISCONTINUED"
    );

    private final PlatformLifecycleRepository lifecycleRepo;
    private final UserRepository userRepo;
    private final MirroProperties props;
    private final DevAuditService auditService;

    @GetMapping("/platform/status")
    public Map<String, Object> getPublicStatus() {
        PlatformLifecycle lc = lifecycleRepo.findById(1).orElseGet(() -> PlatformLifecycle.builder()
                .id(1).status("ACTIVE").mode("ACTIVE")
                .publicTitle("Mirro Studio is Online")
                .publicMessage("All services are operating normally.")
                .build());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", lc.getStatus());
        out.put("mode", lc.getMode());
        out.put("publicTitle", lc.getPublicTitle());
        out.put("publicMessage", lc.getPublicMessage());
        out.put("resumeEstimate", lc.getResumeEstimate());
        out.put("updatedAt", lc.getUpdatedAt());
        return out;
    }

    @PostMapping("/dev/lifecycle")
    public Map<String, Object> updateLifecycle(@RequestBody UpdateLifecycleRequest req) {
        if (!props.getDev().isEnabled()) {
            throw ApiException.notFound("Developer mode is disabled");
        }
        AuthPrincipal principal = CurrentUser.require();
        User actor = userRepo.findById(principal.userId()).orElseThrow(() -> ApiException.unauthorized("Unknown user"));
        if (!actor.isDeveloper()) {
            throw ApiException.forbidden("Developer role required to change platform lifecycle");
        }

        String mode = req.mode() != null ? req.mode().trim().toUpperCase() : "ACTIVE";
        if (!VALID_MODES.contains(mode)) {
            throw ApiException.badRequest("Invalid lifecycle mode: " + mode);
        }
        String status = "ACTIVE".equals(mode) ? "ACTIVE" : "PAUSED";
        PlatformLifecycle lc = lifecycleRepo.findById(1).orElseGet(() -> PlatformLifecycle.builder().id(1).build());
        lc.setStatus(status);
        lc.setMode(mode);
        lc.setPublicTitle(req.publicTitle() != null && !req.publicTitle().isBlank() ? req.publicTitle().trim() : defaultTitle(mode));
        lc.setPublicMessage(req.publicMessage() != null && !req.publicMessage().isBlank() ? req.publicMessage().trim() : defaultMessage(mode));
        lc.setResumeEstimate(req.resumeEstimate() != null && !req.resumeEstimate().isBlank() ? req.resumeEstimate().trim() : null);
        lc.setUpdatedBy(actor.getId());
        lc.setUpdatedAt(Instant.now());
        lifecycleRepo.save(lc);

        auditService.record(actor.getId(), "LIFECYCLE_" + mode, null, "Set platform to " + mode + " (" + lc.getPublicTitle() + ")");
        return getPublicStatus();
    }

    private String defaultTitle(String mode) {
        return switch (mode) {
            case "MAINTENANCE" -> "Scheduled System Maintenance";
            case "UPDATE_ROLLOUT" -> "Rolling Out Mirro Updates";
            case "HOTFIX" -> "Quick Reliability Hotfix in Progress";
            case "CRISIS_PAUSE" -> "Service Temporarily Paused";
            case "PAYMENT_HOLD" -> "Workspace Access Temporarily Held";
            case "DISCONTINUED" -> "Service Discontinued";
            default -> "Mirro Studio is Online";
        };
    }

    private String defaultMessage(String mode) {
        return switch (mode) {
            case "MAINTENANCE" -> "Mirro Studio is undergoing planned maintenance. Your CRDT board state is safely persisted.";
            case "UPDATE_ROLLOUT" -> "We are deploying new improvements and performance upgrades. Access will resume momentarily.";
            case "HOTFIX" -> "Our team is applying a quick fix to keep realtime sync smooth and reliable.";
            case "CRISIS_PAUSE" -> "Platform traffic is temporarily paused during an incident check. All data remains intact.";
            case "PAYMENT_HOLD" -> "Platform access is paused pending account settlement. Contact the developer administrator.";
            case "DISCONTINUED" -> "This deployment has been decommissioned. Historical snapshots remain archived.";
            default -> "All services are operating normally.";
        };
    }

    public record UpdateLifecycleRequest(
            String mode,
            String publicTitle,
            String publicMessage,
            String resumeEstimate
    ) {}
}
