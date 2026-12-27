package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.common.TokenUtils;
import com.mirro.api.entity.Board;
import com.mirro.api.entity.BoardMember;
import com.mirro.api.entity.ShareLink;
import com.mirro.api.entity.User;
import com.mirro.api.repository.BoardMemberRepository;
import com.mirro.api.repository.BoardRepository;
import com.mirro.api.repository.ShareLinkRepository;
import com.mirro.api.repository.UserRepository;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.service.AccessService;
import com.mirro.api.service.CommentService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class BoardController {
    private static final List<String> THUMB_COLORS = List.of(
            "#312E81", "#1E3A8A", "#134E4A", "#4C1D95", "#0F172A", "#3F275C"
    );

    private final BoardRepository boardRepository;
    private final BoardMemberRepository boardMemberRepository;
    private final ShareLinkRepository shareLinkRepository;
    private final UserRepository userRepository;
    private final AccessService accessService;
    private final CommentService commentService;

    @GetMapping("/boards")
    public Map<String, Object> listAllAccessible() {
        UUID userId = CurrentUser.require().userId();
        List<Board> boards = boardRepository.findAccessibleByUser(userId);
        return Map.of("boards", boards.stream().map(b -> toDto(b, userId)).toList());
    }

    @GetMapping("/workspaces/{workspaceId}/boards")
    public Map<String, Object> listInWorkspace(@PathVariable UUID workspaceId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireWorkspaceRole(workspaceId, userId, BoardRole.VIEWER);
        List<Board> boards = boardRepository.findByWorkspaceIdOrderByUpdatedAtDesc(workspaceId);
        return Map.of("boards", boards.stream().map(b -> toDto(b, userId)).toList());
    }

    @PostMapping("/workspaces/{workspaceId}/boards")
    @Transactional
    public ResponseEntity<Map<String, Object>> create(
            @PathVariable UUID workspaceId,
            @Valid @RequestBody CreateBoardRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireWorkspaceRole(workspaceId, userId, BoardRole.EDITOR);
        String thumb = THUMB_COLORS.get(Math.abs(req.title().hashCode()) % THUMB_COLORS.size());
        Board board = boardRepository.save(Board.builder()
                .workspaceId(workspaceId)
                .title(req.title().trim())
                .description(req.description() != null ? req.description().trim() : "")
                .canvasTheme(req.canvasTheme() != null ? req.canvasTheme() : "blueprint")
                .thumbnailColor(thumb)
                .createdBy(userId)
                .build());
        return ResponseEntity.status(HttpStatus.CREATED).body(toDto(board, userId));
    }

    @GetMapping("/boards/{boardId}")
    public Map<String, Object> getBoard(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, userId, BoardRole.VIEWER);
        return toDto(access.board(), access.role());
    }

    @PatchMapping("/boards/{boardId}")
    @Transactional
    public Map<String, Object> updateBoard(
            @PathVariable UUID boardId,
            @RequestBody UpdateBoardRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, userId, BoardRole.EDITOR);
        Board b = access.board();
        if (req.title() != null && !req.title().isBlank()) b.setTitle(req.title().trim());
        if (req.description() != null) b.setDescription(req.description().trim());
        if (req.canvasTheme() != null && Set.of("blueprint", "paper", "slate").contains(req.canvasTheme())) {
            b.setCanvasTheme(req.canvasTheme());
        }
        boardRepository.save(b);
        return toDto(b, access.role());
    }

    @DeleteMapping("/boards/{boardId}")
    @Transactional
    public ResponseEntity<Void> deleteBoard(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, userId, BoardRole.OWNER);
        boardRepository.delete(access.board());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/boards/{boardId}/participants")
    public Map<String, Object> listParticipants(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, userId, BoardRole.VIEWER);
        Set<UUID> ids = commentService.getBoardParticipantIds(access.board());
        List<Map<String, Object>> users = userRepository.findByIdIn(ids).stream().map(u -> {
            BoardRole role = accessService.resolveBoardRole(boardId, u.getId()).orElse(BoardRole.VIEWER);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", u.getId());
            m.put("displayName", u.getDisplayName());
            m.put("email", u.getEmail());
            m.put("avatarColor", u.getAvatarColor());
            m.put("role", role.name());
            return m;
        }).toList();
        return Map.of("participants", users);
    }

    @PostMapping("/boards/{boardId}/members")
    @Transactional
    public Map<String, Object> inviteBoardMember(
            @PathVariable UUID boardId,
            @Valid @RequestBody InviteBoardMemberRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.OWNER);
        BoardRole role = BoardRole.parse(req.role());
        User target = userRepository.findByEmailIgnoreCase(req.email().trim())
                .orElseThrow(() -> ApiException.notFound("No registered account found for " + req.email()));
        boardMemberRepository.save(BoardMember.builder()
                .boardId(boardId)
                .userId(target.getId())
                .role(role)
                .build());
        return Map.of(
                "userId", target.getId(),
                "email", target.getEmail(),
                "displayName", target.getDisplayName(),
                "role", role.name()
        );
    }

    @GetMapping("/boards/{boardId}/share-links")
    public Map<String, Object> listShareLinks(@PathVariable UUID boardId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.OWNER);
        List<Map<String, Object>> links = shareLinkRepository.findByBoardIdOrderByCreatedAtDesc(boardId)
                .stream().map(l -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", l.getId());
                    m.put("role", l.getRole().name());
                    m.put("tokenPreview", l.getTokenPreview());
                    m.put("revoked", l.isRevoked());
                    m.put("useCount", l.getUseCount());
                    m.put("expiresAt", l.getExpiresAt());
                    m.put("createdAt", l.getCreatedAt());
                    return m;
                }).toList();
        return Map.of("shareLinks", links);
    }

    @PostMapping("/boards/{boardId}/share-links")
    @Transactional
    public ResponseEntity<Map<String, Object>> createShareLink(
            @PathVariable UUID boardId,
            @Valid @RequestBody CreateShareLinkRequest req
    ) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.OWNER);
        BoardRole role = BoardRole.parse(req.role());
        if (role == BoardRole.OWNER) {
            throw ApiException.badRequest("Share links cannot grant OWNER role");
        }
        String rawToken = TokenUtils.generateShareToken();
        String hash = TokenUtils.sha256Hex(rawToken);
        Instant expiresAt = req.expiresInDays() != null && req.expiresInDays() > 0
                ? Instant.now().plus(req.expiresInDays(), ChronoUnit.DAYS)
                : null;

        ShareLink link = shareLinkRepository.save(ShareLink.builder()
                .boardId(boardId)
                .tokenHash(hash)
                .tokenPreview(rawToken.substring(0, 8) + "...")
                .role(role)
                .createdBy(userId)
                .expiresAt(expiresAt)
                .build());

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", link.getId());
        body.put("token", rawToken);
        body.put("joinPath", "/join/" + rawToken);
        body.put("role", role.name());
        body.put("expiresAt", expiresAt);
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    @DeleteMapping("/boards/{boardId}/share-links/{linkId}")
    @Transactional
    public ResponseEntity<Void> revokeShareLink(@PathVariable UUID boardId, @PathVariable UUID linkId) {
        UUID userId = CurrentUser.require().userId();
        accessService.requireBoardRole(boardId, userId, BoardRole.OWNER);
        ShareLink link = shareLinkRepository.findById(linkId)
                .filter(l -> l.getBoardId().equals(boardId))
                .orElseThrow(() -> ApiException.notFound("Share link not found"));
        link.setRevoked(true);
        shareLinkRepository.save(link);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/join/{token}")
    @Transactional
    public Map<String, Object> joinViaShareLink(@PathVariable String token) {
        UUID userId = CurrentUser.require().userId();
        String hash = TokenUtils.sha256Hex(token);
        ShareLink link = shareLinkRepository.findByTokenHash(hash)
                .orElseThrow(() -> ApiException.notFound("Share link is invalid or expired"));
        if (link.isRevoked() || (link.getExpiresAt() != null && link.getExpiresAt().isBefore(Instant.now()))) {
            throw ApiException.forbidden("This share link has expired or been revoked");
        }
        BoardMember existing = boardMemberRepository.findByBoardIdAndUserId(link.getBoardId(), userId).orElse(null);
        BoardRole effective = BoardRole.max(existing != null ? existing.getRole() : null, link.getRole());
        boardMemberRepository.save(BoardMember.builder()
                .boardId(link.getBoardId())
                .userId(userId)
                .role(effective)
                .build());
        link.setUseCount(link.getUseCount() + 1);
        shareLinkRepository.save(link);
        Board board = boardRepository.findById(link.getBoardId()).orElseThrow();
        return toDto(board, effective);
    }

    private Map<String, Object> toDto(Board b, UUID userId) {
        BoardRole role = accessService.resolveBoardRole(b.getId(), userId).orElse(BoardRole.VIEWER);
        return toDto(b, role);
    }

    private Map<String, Object> toDto(Board b, BoardRole role) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", b.getId());
        m.put("workspaceId", b.getWorkspaceId());
        m.put("title", b.getTitle());
        m.put("description", b.getDescription());
        m.put("canvasTheme", b.getCanvasTheme());
        m.put("thumbnailColor", b.getThumbnailColor());
        m.put("createdBy", b.getCreatedBy());
        m.put("role", role.name());
        m.put("createdAt", b.getCreatedAt());
        m.put("updatedAt", b.getUpdatedAt());
        return m;
    }

    public record CreateBoardRequest(
            @NotBlank @Size(max = 180) String title,
            @Size(max = 500) String description,
            String canvasTheme
    ) {}

    public record UpdateBoardRequest(
            @Size(max = 180) String title,
            @Size(max = 500) String description,
            String canvasTheme
    ) {}

    public record InviteBoardMemberRequest(
            @NotBlank @Email String email,
            @NotBlank String role
    ) {}

    public record CreateShareLinkRequest(
            @NotBlank String role,
            Integer expiresInDays
    ) {}
}

