package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.entity.AiJob;
import com.mirro.api.entity.Notification;
import com.mirro.api.repository.AiJobRepository;
import com.mirro.api.repository.NotificationRepository;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.CommentService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class CommentController {
    private final CommentService commentService;
    private final NotificationRepository notificationRepository;
    private final AiJobRepository aiJobRepository;

    @GetMapping("/boards/{boardId}/comments")
    public Map<String, Object> list(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        return Map.of("threads", commentService.listBoardThreads(boardId, userId));
    }

    @PostMapping("/boards/{boardId}/comments")
    public ResponseEntity<Map<String, Object>> create(
            @PathVariable UUID boardId,
            @RequestBody CreateCommentRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        Map<String, Object> created = commentService.createComment(
                boardId, userId, req.parentId(), req.anchorObjectId(), req.anchorX(), req.anchorY(),
                req.body(), req.mentionedUserIds()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/boards/{boardId}/comments/{commentId}")
    public Map<String, Object> resolve(
            @PathVariable UUID boardId,
            @PathVariable UUID commentId,
            @RequestBody ResolveRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        return commentService.setResolved(boardId, commentId, userId, req.resolved());
    }

    @DeleteMapping("/boards/{boardId}/comments/{commentId}")
    public ResponseEntity<Void> delete(@PathVariable UUID boardId, @PathVariable UUID commentId) {
        UUID userId = CurrentUser.require().userId();
        commentService.deleteComment(boardId, commentId, userId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/boards/{boardId}/ai-critique/{jobId}/comments")
    public Map<String, Object> removeAiCritiqueBatch(@PathVariable UUID boardId, @PathVariable UUID jobId) {
        UUID userId = CurrentUser.require().userId();
        AiJob job = aiJobRepository.findById(jobId)
                .filter(j -> j.getBoardId().equals(boardId))
                .orElseThrow(() -> ApiException.notFound("AI job not found"));
        return commentService.deleteAiCritiqueBatch(boardId, jobId, userId, job.getRequestedBy());
    }

    @GetMapping("/notifications")
    public Map<String, Object> notifications() {
        UUID userId = CurrentUser.require().userId();
        List<Notification> items = notificationRepository.findTop50ByUserIdOrderByCreatedAtDesc(userId);
        long unread = notificationRepository.countByUserIdAndReadAtIsNull(userId);
        return Map.of("notifications", items, "unreadCount", unread);
    }

    @PostMapping("/notifications/{id}/read")
    @Transactional
    public Map<String, Object> markRead(@PathVariable UUID id) {
        UUID userId = CurrentUser.require().userId();
        Notification n = notificationRepository.findById(id)
                .filter(it -> it.getUserId().equals(userId))
                .orElseThrow(() -> ApiException.notFound("Notification not found"));
        if (n.getReadAt() == null) {
            n.setReadAt(Instant.now());
            notificationRepository.save(n);
        }
        return Map.of("id", n.getId(), "readAt", n.getReadAt());
    }

    @PostMapping("/notifications/read-all")
    @Transactional
    public Map<String, Object> markAllRead() {
        UUID userId = CurrentUser.require().userId();
        List<Notification> items = notificationRepository.findTop50ByUserIdOrderByCreatedAtDesc(userId);
        Instant now = Instant.now();
        int updated = 0;
        for (Notification n : items) {
            if (n.getReadAt() == null) {
                n.setReadAt(now);
                updated++;
            }
        }
        notificationRepository.saveAll(items);
        return Map.of("updated", updated);
    }

    @PostMapping("/boards/{boardId}/mentions")
    public Map<String, Object> canvasMentions(
            @PathVariable UUID boardId,
            @RequestBody CanvasMentionRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        return commentService.notifyCanvasMentions(boardId, userId, req.objectId(), req.text());
    }

    public record CanvasMentionRequest(String objectId, String text) {}

    public record CreateCommentRequest(
            UUID parentId,
            String anchorObjectId,
            Double anchorX,
            Double anchorY,
            String body,
            List<UUID> mentionedUserIds
    ) {}

    public record ResolveRequest(boolean resolved) {}
}

