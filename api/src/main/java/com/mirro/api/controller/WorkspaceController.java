package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.entity.User;
import com.mirro.api.entity.Workspace;
import com.mirro.api.entity.WorkspaceMember;
import com.mirro.api.repository.UserRepository;
import com.mirro.api.repository.WorkspaceMemberRepository;
import com.mirro.api.repository.WorkspaceRepository;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.AccessService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/workspaces")
@RequiredArgsConstructor
public class WorkspaceController {
    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceMemberRepository workspaceMemberRepository;
    private final UserRepository userRepository;
    private final AccessService accessService;

    @GetMapping
    public Map<String, Object> list() {
        UUID userId = CurrentUser.require().userId();
        List<Workspace> workspaces = workspaceRepository.findAccessibleByUser(userId);
        List<Map<String, Object>> dto = workspaces.stream().map(w -> {
            BoardRole role = accessService.resolveWorkspaceRole(w.getId(), userId).orElse(BoardRole.VIEWER);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", w.getId());
            m.put("name", w.getName());
            m.put("description", w.getDescription());
            m.put("ownerId", w.getOwnerId());
            m.put("role", role.name());
            m.put("createdAt", w.getCreatedAt());
            m.put("updatedAt", w.getUpdatedAt());
            return m;
        }).toList();
        return Map.of("workspaces", dto);
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> create(@Valid @RequestBody CreateWorkspaceRequest req) {
        UUID userId = CurrentUser.require().userId();
        Workspace ws = workspaceRepository.save(Workspace.builder()
                .name(req.name().trim())
                .description(req.description() != null ? req.description().trim() : "")
                .ownerId(userId)
                .build());
        workspaceMemberRepository.save(WorkspaceMember.builder()
                .workspaceId(ws.getId())
                .userId(userId)
                .role(BoardRole.OWNER)
                .build());
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "id", ws.getId(),
                "name", ws.getName(),
                "description", ws.getDescription(),
                "ownerId", ws.getOwnerId(),
                "role", BoardRole.OWNER.name(),
                "createdAt", ws.getCreatedAt()
        ));
    }

    @GetMapping("/{workspaceId}/members")
    public Map<String, Object> listMembers(@PathVariable UUID workspaceId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireWorkspaceRole(workspaceId, userId, BoardRole.VIEWER);
        List<WorkspaceMember> members = workspaceMemberRepository.findByWorkspaceId(workspaceId);
        Map<UUID, User> users = userRepository.findByIdIn(members.stream().map(WorkspaceMember::getUserId).toList())
                .stream().collect(Collectors.toMap(User::getId, u -> u));

        List<Map<String, Object>> out = members.stream().map(m -> {
            User u = users.get(m.getUserId());
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("userId", m.getUserId());
            row.put("role", m.getRole().name());
            row.put("joinedAt", m.getJoinedAt());
            if (u != null) {
                row.put("email", u.getEmail());
                row.put("displayName", u.getDisplayName());
                row.put("avatarColor", u.getAvatarColor());
            }
            return row;
        }).toList();
        return Map.of("members", out);
    }

    @PostMapping("/{workspaceId}/members")
    @Transactional
    public Map<String, Object> addMember(
            @PathVariable UUID workspaceId,
            @Valid @RequestBody AddMemberRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireWorkspaceRole(workspaceId, userId, BoardRole.OWNER);
        BoardRole role = BoardRole.parse(req.role());
        User target = userRepository.findByEmailIgnoreCase(req.email().trim())
                .orElseThrow(() -> ApiException.notFound("No registered account found for " + req.email()));
        if (target.isSystem()) {
            throw ApiException.badRequest("Cannot invite a system account");
        }
        workspaceMemberRepository.save(WorkspaceMember.builder()
                .workspaceId(workspaceId)
                .userId(target.getId())
                .role(role)
                .build());
        return Map.of(
                "userId", target.getId(),
                "email", target.getEmail(),
                "displayName", target.getDisplayName(),
                "avatarColor", target.getAvatarColor(),
                "role", role.name()
        );
    }

    @DeleteMapping("/{workspaceId}/members/{targetUserId}")
    @Transactional
    public ResponseEntity<Void> removeMember(@PathVariable UUID workspaceId, @PathVariable UUID targetUserId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireWorkspaceRole(workspaceId, userId, BoardRole.OWNER);
        Workspace ws = workspaceRepository.findById(workspaceId)
                .orElseThrow(() -> ApiException.notFound("Workspace not found"));
        if (ws.getOwnerId().equals(targetUserId)) {
            throw ApiException.badRequest("Cannot remove the workspace owner");
        }
        workspaceMemberRepository.deleteByWorkspaceIdAndUserId(workspaceId, targetUserId);
        return ResponseEntity.noContent().build();
    }

    public record CreateWorkspaceRequest(
            @NotBlank @Size(max = 160) String name,
            @Size(max = 500) String description
    ) {}

    public record AddMemberRequest(
            @NotBlank @Email String email,
            @NotBlank String role
    ) {}
}

