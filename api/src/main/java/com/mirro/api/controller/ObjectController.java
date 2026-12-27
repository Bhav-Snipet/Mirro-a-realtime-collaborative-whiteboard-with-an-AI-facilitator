package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.AccessService;
import com.mirro.api.service.SyncGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/boards/{boardId}/objects")
@RequiredArgsConstructor
public class ObjectController {
    private static final Set<String> ALLOWED_TYPES = Set.of(
            "sticky", "rect", "ellipse", "text", "connector", "frame", "pen"
    );

    private final AccessService accessService;
    private final SyncGateway syncGateway;

    @GetMapping
    public Map<String, Object> list(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.VIEWER);
        return Map.of("objects", syncGateway.listObjects(boardId));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(
            @PathVariable UUID boardId,
            @RequestBody Map<String, Object> payload
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);

        String type = payload.get("type") != null ? String.valueOf(payload.get("type")).toLowerCase(Locale.ROOT) : "";
        if (!ALLOWED_TYPES.contains(type)) {
            throw ApiException.badRequest("Invalid object type. Allowed: sticky, rect, ellipse, text, connector, frame, pen");
        }
        Map<String, Object> enriched = new LinkedHashMap<>(payload);
        enriched.put("type", type);
        enriched.putIfAbsent("createdBy", userId.toString());
        String id = syncGateway.createObject(boardId, enriched);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", id));
    }

    @PatchMapping("/{objectId}")
    public Map<String, Object> update(
            @PathVariable UUID boardId,
            @PathVariable String objectId,
            @RequestBody Map<String, Object> patch
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);
        return syncGateway.updateObject(boardId, objectId, patch);
    }

    @DeleteMapping("/{objectId}")
    public ResponseEntity<Void> delete(
            @PathVariable UUID boardId,
            @PathVariable String objectId
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);
        syncGateway.deleteObject(boardId, objectId);
        return ResponseEntity.noContent().build();
    }
}

