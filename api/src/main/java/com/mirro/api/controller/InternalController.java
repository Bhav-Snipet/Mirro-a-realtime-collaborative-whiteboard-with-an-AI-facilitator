package com.mirro.api.controller;

import com.mirro.api.common.BoardRole;
import com.mirro.api.service.AccessService;
import com.mirro.api.service.CommentService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@RestController
@RequestMapping("/internal")
@RequiredArgsConstructor
public class InternalController {
    private final AccessService accessService;
    private final CommentService commentService;

    @GetMapping("/boards/{boardId}/role")
    public Map<String, Object> resolveRole(@PathVariable UUID boardId, @RequestParam UUID userId) {
        Optional<BoardRole> role = accessService.resolveBoardRole(boardId, userId);
        if (role.isEmpty()) {
            return Map.of("allowed", false, "role", "NONE");
        }
        return Map.of("allowed", true, "role", role.get().name());
    }

    @PostMapping("/boards/{boardId}/ai-comments")
    public Map<String, Object> postAiComments(
            @PathVariable UUID boardId,
            @RequestBody AiCommentsRequest req
    ) {
        return commentService.postAiCritiqueComments(
                boardId, req.jobId(), req.notifyUserId(), req.engine(), req.findings()
        );
    }

    public record AiCommentsRequest(
            UUID jobId,
            UUID notifyUserId,
            String engine,
            List<Map<String, Object>> findings
    ) {}
}

