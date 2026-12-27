package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.entity.User;
import com.mirro.api.entity.YjsSnapshot;
import com.mirro.api.repository.UserRepository;
import com.mirro.api.repository.YjsSnapshotRepository;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.AccessService;
import com.mirro.api.service.SyncGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/boards/{boardId}/versions")
@RequiredArgsConstructor
public class VersionController {
    private final YjsSnapshotRepository snapshotRepository;
    private final UserRepository userRepository;
    private final AccessService accessService;
    private final SyncGateway syncGateway;

    @GetMapping
    public Map<String, Object> list(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.VIEWER);
        List<YjsSnapshot> snaps = snapshotRepository.findByBoardIdAndKindOrderByCreatedAtDesc(boardId, "version");
        Set<UUID> creators = snaps.stream().map(YjsSnapshot::getCreatedBy).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<UUID, User> users = creators.isEmpty() ? Map.of() :
                userRepository.findByIdIn(creators).stream().collect(Collectors.toMap(User::getId, u -> u));

        List<Map<String, Object>> out = snaps.stream().map(s -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", s.getId());
            m.put("label", s.getLabel());
            m.put("objectCount", s.getObjectCount());
            m.put("sizeBytes", s.getStateBytes() != null ? s.getStateBytes().length : 0);
            m.put("createdAt", s.getCreatedAt());
            User u = s.getCreatedBy() != null ? users.get(s.getCreatedBy()) : null;
            m.put("createdByName", u != null ? u.getDisplayName() : "Auto-checkpoint");
            return m;
        }).toList();
        return Map.of("versions", out);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> saveVersion(
            @PathVariable UUID boardId,
            @RequestBody(required = false) SaveVersionRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);
        String label = (req != null && req.label() != null && !req.label().isBlank())
                ? req.label().trim()
                : "Manual checkpoint";
        return ResponseEntity.status(HttpStatus.CREATED).body(syncGateway.saveVersionSnapshot(boardId, label, userId));
    }

    @GetMapping("/{snapshotId}/preview")
    public Map<String, Object> preview(@PathVariable UUID boardId, @PathVariable UUID snapshotId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.VIEWER);
        ensureSnapshotBelongsToBoard(boardId, snapshotId);
        return syncGateway.previewSnapshot(boardId, snapshotId);
    }

    @PostMapping("/{snapshotId}/restore")
    public Map<String, Object> restore(@PathVariable UUID boardId, @PathVariable UUID snapshotId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);
        ensureSnapshotBelongsToBoard(boardId, snapshotId);
        return syncGateway.restoreSnapshot(boardId, snapshotId, userId);
    }

    private void ensureSnapshotBelongsToBoard(UUID boardId, UUID snapshotId) {
        YjsSnapshot snap = snapshotRepository.findById(snapshotId)
                .orElseThrow(() -> ApiException.notFound("Version snapshot not found"));
        if (!snap.getBoardId().equals(boardId) || !"version".equals(snap.getKind())) {
            throw ApiException.notFound("Version snapshot not found");
        }
    }

    public record SaveVersionRequest(String label) {}
}

