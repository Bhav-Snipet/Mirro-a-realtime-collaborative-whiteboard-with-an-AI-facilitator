package com.mirro.api.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.entity.AiJob;
import com.mirro.api.repository.AiJobRepository;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.AccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/boards/{boardId}/ai/jobs")
@RequiredArgsConstructor
public class AiJobController {
    private static final Set<String> ALLOWED_KINDS = Set.of("CLUSTER", "DIAGRAM", "SUMMARY", "CRITIQUE");

    private final AiJobRepository aiJobRepository;
    private final AccessService accessService;
    private final ObjectMapper objectMapper;

    @PostMapping
    public ResponseEntity<Map<String, Object>> enqueue(
            @PathVariable UUID boardId,
            @RequestBody EnqueueJobRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);
        String kind = req.kind() != null ? req.kind().trim().toUpperCase(Locale.ROOT) : "";
        if (!ALLOWED_KINDS.contains(kind)) {
            throw ApiException.badRequest("Invalid AI job kind. Allowed: CLUSTER, DIAGRAM, SUMMARY, CRITIQUE");
        }
        String paramsJson;
        try {
            paramsJson = objectMapper.writeValueAsString(req.params() != null ? req.params() : Map.of());
        } catch (Exception ex) {
            throw ApiException.badRequest("Invalid params JSON");
        }
        AiJob job = aiJobRepository.save(AiJob.builder()
                .boardId(boardId)
                .requestedBy(userId)
                .kind(kind)
                .status("QUEUED")
                .progress(0)
                .progressMessage("Queued for AI worker...")
                .paramsJson(paramsJson)
                .build());
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(toDto(job));
    }

    @GetMapping
    public Map<String, Object> list(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.VIEWER);
        return Map.of("jobs", aiJobRepository.findTop30ByBoardIdOrderByCreatedAtDesc(boardId).stream().map(this::toDto).toList());
    }

    @GetMapping("/{jobId}")
    public Map<String, Object> get(@PathVariable UUID boardId, @PathVariable UUID jobId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.VIEWER);
        AiJob job = aiJobRepository.findById(jobId)
                .filter(j -> j.getBoardId().equals(boardId))
                .orElseThrow(() -> ApiException.notFound("AI job not found"));
        return toDto(job);
    }

    private Map<String, Object> toDto(AiJob j) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", j.getId());
        m.put("boardId", j.getBoardId());
        m.put("requestedBy", j.getRequestedBy());
        m.put("kind", j.getKind());
        m.put("status", j.getStatus());
        m.put("progress", j.getProgress());
        m.put("progressMessage", j.getProgressMessage());
        m.put("engine", j.getEngine());
        m.put("errorMessage", j.getErrorMessage());
        m.put("createdAt", j.getCreatedAt());
        m.put("updatedAt", j.getUpdatedAt());
        if (j.getResultJson() != null) {
            try {
                m.put("result", objectMapper.readValue(j.getResultJson(), Map.class));
            } catch (Exception ignored) {
                m.put("result", j.getResultJson());
            }
        }
        return m;
    }

    public record EnqueueJobRequest(String kind, Map<String, Object> params) {}
}

