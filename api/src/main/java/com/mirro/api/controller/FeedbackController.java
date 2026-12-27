package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.config.MirroProperties;
import com.mirro.api.entity.FeedbackReport;
import com.mirro.api.entity.User;
import com.mirro.api.repository.FeedbackReportRepository;
import com.mirro.api.repository.UserRepository;
import com.mirro.api.security.AuthPrincipal;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.DevAuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class FeedbackController {
    private static final Set<String> VALID_CATEGORIES = Set.of("BUG_REPORT", "COMPLIMENT", "RECOMMENDATION", "SECURITY_CONCERN");
    private static final Set<String> VALID_SEVERITIES = Set.of("LOW", "MEDIUM", "HIGH", "CRITICAL");
    private static final Set<String> VALID_STATUSES = Set.of("OPEN", "REVIEWING", "RESOLVED", "DISMISSED");
    private static final int MAX_SCREENSHOT_CHARS = 2_800_000; // ~2MB base64

    private final FeedbackReportRepository feedbackRepo;
    private final UserRepository userRepo;
    private final MirroProperties props;
    private final DevAuditService auditService;

    @PostMapping("/feedback")
    public ResponseEntity<Map<String, Object>> submit(@RequestBody SubmitFeedbackRequest req) {
        if (req == null || req.title() == null || req.title().isBlank() || req.description() == null || req.description().isBlank()) {
            throw ApiException.badRequest("Title and description are required");
        }
        String category = req.category() != null ? req.category().trim().toUpperCase() : "BUG_REPORT";
        if (!VALID_CATEGORIES.contains(category)) {
            throw ApiException.badRequest("Invalid category. Allowed: BUG_REPORT, COMPLIMENT, RECOMMENDATION, SECURITY_CONCERN");
        }
        String severity = req.severity() != null && !req.severity().isBlank() ? req.severity().trim().toUpperCase() : null;
        if (severity != null && !VALID_SEVERITIES.contains(severity)) {
            severity = "MEDIUM";
        }
        if (req.screenshotData() != null && !req.screenshotData().isBlank()) {
            if (!req.screenshotData().startsWith("data:image/")) {
                throw ApiException.badRequest("Screenshot must be a valid image data URL");
            }
            if (req.screenshotData().length() > MAX_SCREENSHOT_CHARS) {
                throw ApiException.badRequest("Screenshot image is too large (max ~2 MB)");
            }
        }

        UUID userId = null;
        String name = req.reporterName();
        String email = req.reporterEmail();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthPrincipal p) {
            userId = p.userId();
            if (name == null || name.isBlank()) name = p.displayName();
            if (email == null || email.isBlank()) email = p.email();
        }

        FeedbackReport saved = feedbackRepo.save(FeedbackReport.builder()
                .userId(userId)
                .reporterName(trim(name, 120))
                .reporterEmail(trim(email, 255))
                .category(category)
                .severity("BUG_REPORT".equals(category) || "SECURITY_CONCERN".equals(category) ? (severity != null ? severity : "MEDIUM") : null)
                .predictedArea(trim(req.predictedArea(), 80))
                .title(trim(req.title(), 180))
                .description(trim(req.description(), 4000))
                .pageUrl(trim(req.pageUrl(), 400))
                .screenshotData(req.screenshotData() != null && !req.screenshotData().isBlank() ? req.screenshotData() : null)
                .status("OPEN")
                .build());

        auditService.record(userId, "FEEDBACK_SUBMITTED", null, category + ": " + saved.getTitle());
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "id", saved.getId(),
                "status", saved.getStatus(),
                "category", saved.getCategory(),
                "message", "COMPLIMENT".equals(category)
                        ? "Thank you for the compliment! Our team received it."
                        : "Report submitted cleanly — developers will review it shortly."
        ));
    }

    @GetMapping("/dev/feedback")
    public Map<String, Object> listForDev() {
        requireDeveloper();
        return Map.of(
                "reports", feedbackRepo.findTop100ByOrderByCreatedAtDesc(),
                "openCount", feedbackRepo.countByStatus("OPEN")
        );
    }

    @PatchMapping("/dev/feedback/{id}")
    public Map<String, Object> updateStatus(@PathVariable UUID id, @RequestBody UpdateFeedbackRequest req) {
        User dev = requireDeveloper();
        FeedbackReport r = feedbackRepo.findById(id)
                .orElseThrow(() -> ApiException.notFound("Feedback report not found"));
        if (req.status() != null && !req.status().isBlank()) {
            String next = req.status().trim().toUpperCase();
            if (!VALID_STATUSES.contains(next)) throw ApiException.badRequest("Invalid status: " + next);
            r.setStatus(next);
        }
        if (req.devNotes() != null) r.setDevNotes(trim(req.devNotes(), 600));
        feedbackRepo.save(r);
        auditService.record(dev.getId(), "FEEDBACK_" + r.getStatus(), null, "Updated report: " + r.getTitle());
        return Map.of("id", r.getId(), "status", r.getStatus(), "devNotes", r.getDevNotes() != null ? r.getDevNotes() : "");
    }

    private User requireDeveloper() {
        if (!props.getDev().isEnabled()) throw ApiException.notFound("Developer mode is disabled");
        AuthPrincipal p = CurrentUser.require();
        User u = userRepo.findById(p.userId()).orElseThrow(() -> ApiException.unauthorized("Unknown user"));
        if (!u.isDeveloper()) throw ApiException.forbidden("Developer role required");
        return u;
    }

    private String trim(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        return t.length() <= max ? t : t.substring(0, max);
    }

    public record SubmitFeedbackRequest(
            String category,
            String severity,
            String predictedArea,
            String title,
            String description,
            String pageUrl,
            String screenshotData,
            String reporterName,
            String reporterEmail
    ) {}

    public record UpdateFeedbackRequest(String status, String devNotes) {}
}
