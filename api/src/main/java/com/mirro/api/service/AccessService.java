package com.mirro.api.service;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.entity.Board;
import com.mirro.api.entity.BoardMember;
import com.mirro.api.entity.Workspace;
import com.mirro.api.entity.WorkspaceMember;
import com.mirro.api.repository.BoardMemberRepository;
import com.mirro.api.repository.BoardRepository;
import com.mirro.api.repository.WorkspaceMemberRepository;
import com.mirro.api.repository.WorkspaceRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AccessService {
    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceMemberRepository workspaceMemberRepository;
    private final BoardRepository boardRepository;
    private final BoardMemberRepository boardMemberRepository;

    public Optional<BoardRole> resolveWorkspaceRole(UUID workspaceId, UUID userId) {
        Workspace ws = workspaceRepository.findById(workspaceId).orElse(null);
        if (ws == null) return Optional.empty();
        if (ws.getOwnerId().equals(userId)) {
            return Optional.of(BoardRole.OWNER);
        }
        return workspaceMemberRepository.findByWorkspaceIdAndUserId(workspaceId, userId)
                .map(WorkspaceMember::getRole);
    }

    public BoardRole requireWorkspaceRole(UUID workspaceId, UUID userId, BoardRole minimum) {
        BoardRole role = resolveWorkspaceRole(workspaceId, userId)
                .orElseThrow(() -> ApiException.notFound("Workspace not found"));
        if (role.level() < minimum.level()) {
            throw ApiException.forbidden("Requires workspace role " + minimum + " or higher");
        }
        return role;
    }

    public Optional<BoardRole> resolveBoardRole(UUID boardId, UUID userId) {
        Board board = boardRepository.findById(boardId).orElse(null);
        if (board == null) return Optional.empty();

        BoardRole wsRole = resolveWorkspaceRole(board.getWorkspaceId(), userId).orElse(null);
        BoardRole directRole = boardMemberRepository.findByBoardIdAndUserId(boardId, userId)
                .map(BoardMember::getRole)
                .orElse(null);
        return Optional.ofNullable(BoardRole.max(wsRole, directRole));
    }

    public BoardAccess requireBoardRole(UUID boardId, UUID userId, BoardRole minimum) {
        Board board = boardRepository.findById(boardId)
                .orElseThrow(() -> ApiException.notFound("Board not found"));

        BoardRole wsRole = resolveWorkspaceRole(board.getWorkspaceId(), userId).orElse(null);
        BoardRole directRole = boardMemberRepository.findByBoardIdAndUserId(boardId, userId)
                .map(BoardMember::getRole)
                .orElse(null);
        BoardRole effective = BoardRole.max(wsRole, directRole);

        // Return 404 when caller has zero access so board IDs cannot be enumerated
        if (effective == null) {
            throw ApiException.notFound("Board not found");
        }
        if (effective.level() < minimum.level()) {
            throw ApiException.forbidden("Requires " + minimum + " role or higher");
        }
        return new BoardAccess(board, effective);
    }

    public record BoardAccess(Board board, BoardRole role) {}
}

