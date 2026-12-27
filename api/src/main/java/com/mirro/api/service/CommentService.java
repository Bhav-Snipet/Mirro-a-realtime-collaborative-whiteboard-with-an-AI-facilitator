package com.mirro.api.service;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.entity.*;
import com.mirro.api.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CommentService {
    private static final Pattern MENTION_PATTERN = Pattern.compile("@([\\w.+\\-]{2,64})");

    private final CommentRepository commentRepository;
    private final CommentMentionRepository mentionRepository;
    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final BoardRepository boardRepository;
    private final BoardMemberRepository boardMemberRepository;
    private final WorkspaceMemberRepository workspaceMemberRepository;
    private final WorkspaceRepository workspaceRepository;
    private final AccessService accessService;
    private final SyncGateway syncGateway;

    public List<Map<String, Object>> listBoardThreads(UUID boardId, UUID requesterId) {
        accessService.requireBoardRole(boardId, requesterId, BoardRole.VIEWER);
        List<Comment> all = commentRepository.findByBoardIdOrderByCreatedAtAsc(boardId);
        if (all.isEmpty()) return List.of();

        Set<UUID> authorIds = all.stream().map(Comment::getAuthorId).collect(Collectors.toSet());
        Map<UUID, User> users = userRepository.findByIdIn(authorIds).stream()
                .collect(Collectors.toMap(User::getId, u -> u));

        List<UUID> commentIds = all.stream().map(Comment::getId).toList();
        Map<UUID, List<UUID>> mentionsMap = new HashMap<>();
        for (CommentMention cm : mentionRepository.findByCommentIdIn(commentIds)) {
            mentionsMap.computeIfAbsent(cm.getCommentId(), k -> new ArrayList<>()).add(cm.getMentionedUserId());
        }

        Map<UUID, List<Map<String, Object>>> repliesByParent = new HashMap<>();
        List<Map<String, Object>> roots = new ArrayList<>();

        for (Comment c : all) {
            Map<String, Object> dto = toDto(c, users.get(c.getAuthorId()), mentionsMap.getOrDefault(c.getId(), List.of()));
            if (c.getParentId() == null) {
                dto.put("replies", new ArrayList<Map<String, Object>>());
                roots.add(dto);
            } else {
                repliesByParent.computeIfAbsent(c.getParentId(), k -> new ArrayList<>()).add(dto);
            }
        }

        for (Map<String, Object> root : roots) {
            UUID rootId = UUID.fromString(String.valueOf(root.get("id")));
            root.put("replies", repliesByParent.getOrDefault(rootId, List.of()));
        }
        return roots;
    }

    @Transactional
    public Map<String, Object> createComment(
            UUID boardId,
            UUID authorId,
            UUID parentId,
            String anchorObjectId,
            Double anchorX,
            Double anchorY,
            String body,
            List<UUID> explicitMentionIds
    ) {
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, authorId, BoardRole.COMMENTER);
        if (body == null || body.isBlank()) {
            throw ApiException.badRequest("Comment body cannot be empty");
        }

        Comment parent = null;
        if (parentId != null) {
            parent = commentRepository.findById(parentId)
                    .filter(c -> c.getBoardId().equals(boardId) && c.getParentId() == null)
                    .orElseThrow(() -> ApiException.notFound("Parent comment thread not found"));
        } else if ((anchorObjectId == null || anchorObjectId.isBlank()) && (anchorX == null || anchorY == null)) {
            throw ApiException.badRequest("Root comment must anchor to an object or canvas coordinate");
        }

        Comment comment = commentRepository.save(Comment.builder()
                .boardId(boardId)
                .authorId(authorId)
                .parentId(parentId)
                .anchorObjectId(parentId == null && anchorObjectId != null && !anchorObjectId.isBlank() ? anchorObjectId : null)
                .anchorX(parentId == null ? anchorX : null)
                .anchorY(parentId == null ? anchorY : null)
                .body(body.trim())
                .build());

        User author = userRepository.findById(authorId).orElseThrow();
        Set<UUID> boardMemberIds = getBoardParticipantIds(access.board());

        Set<UUID> mentionedIds = new HashSet<>();
        if (explicitMentionIds != null) {
            for (UUID uid : explicitMentionIds) {
                if (boardMemberIds.contains(uid) && !uid.equals(authorId)) {
                    mentionedIds.add(uid);
                }
            }
        }
        // Parse @name or @emailPrefix mentions from text
        Matcher matcher = MENTION_PATTERN.matcher(body);
        if (matcher.find()) {
            List<User> participants = userRepository.findByIdIn(boardMemberIds);
            matcher.reset();
            while (matcher.find()) {
                String token = matcher.group(1).toLowerCase(Locale.ROOT);
                for (User u : participants) {
                    if (u.getId().equals(authorId)) continue;
                    String nameKey = u.getDisplayName().toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
                    String emailPrefix = u.getEmail().split("@")[0].toLowerCase(Locale.ROOT);
                    if (nameKey.equals(token) || emailPrefix.equals(token) || u.getEmail().equalsIgnoreCase(token)) {
                        mentionedIds.add(u.getId());
                    }
                }
            }
        }

        for (UUID targetId : mentionedIds) {
            mentionRepository.save(CommentMention.builder()
                    .commentId(comment.getId())
                    .mentionedUserId(targetId)
                    .build());
            notificationRepository.save(Notification.builder()
                    .userId(targetId)
                    .boardId(boardId)
                    .commentId(comment.getId())
                    .kind("MENTION")
                    .title(author.getDisplayName() + " mentioned you")
                    .message(truncate(body.trim(), 160))
                    .build());
        }

        // Notify thread participants on replies
        if (parent != null) {
            Set<UUID> threadParticipants = new HashSet<>();
            threadParticipants.add(parent.getAuthorId());
            for (Comment reply : commentRepository.findByParentId(parent.getId())) {
                threadParticipants.add(reply.getAuthorId());
            }
            threadParticipants.remove(authorId);
            threadParticipants.removeAll(mentionedIds);
            threadParticipants.remove(User.AI_USER_ID);
            for (UUID uid : threadParticipants) {
                notificationRepository.save(Notification.builder()
                        .userId(uid)
                        .boardId(boardId)
                        .commentId(comment.getId())
                        .kind("REPLY")
                        .title("New reply from " + author.getDisplayName())
                        .message(truncate(body.trim(), 160))
                        .build());
            }
        }

        syncGateway.bumpCommentsRevision(boardId);
        return toDto(comment, author, new ArrayList<>(mentionedIds));
    }

    /**
     * Parses @mentions typed directly inside canvas sticky notes, shapes, or text objects
     * and dispatches real notifications to matching board participants.
     */
    @Transactional
    public Map<String, Object> notifyCanvasMentions(UUID boardId, UUID authorId, String objectId, String text) {
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, authorId, BoardRole.EDITOR);
        if (text == null || !text.contains("@")) {
            return Map.of("notifiedCount", 0, "mentioned", List.of());
        }
        User author = userRepository.findById(authorId).orElseThrow();
        Set<UUID> participantIds = getBoardParticipantIds(access.board());
        List<User> participants = userRepository.findByIdIn(participantIds);
        Set<UUID> matched = new LinkedHashSet<>();

        Matcher matcher = MENTION_PATTERN.matcher(text);
        while (matcher.find()) {
            String token = matcher.group(1).toLowerCase(Locale.ROOT);
            for (User u : participants) {
                if (u.getId().equals(authorId) || u.isSystem()) continue;
                String nameKey = u.getDisplayName().toLowerCase(Locale.ROOT).replaceAll("\\s+", "");
                String emailPrefix = u.getEmail().split("@")[0].toLowerCase(Locale.ROOT);
                if (nameKey.equals(token) || emailPrefix.equals(token) || u.getEmail().equalsIgnoreCase(token)) {
                    matched.add(u.getId());
                }
            }
        }

        List<String> names = new ArrayList<>();
        Map<UUID, User> byId = participants.stream().collect(Collectors.toMap(User::getId, u -> u));
        for (UUID targetId : matched) {
            User target = byId.get(targetId);
            if (target == null) continue;
            names.add(target.getDisplayName());
            notificationRepository.save(Notification.builder()
                    .userId(targetId)
                    .boardId(boardId)
                    .kind("CANVAS_MENTION")
                    .title(author.getDisplayName() + " mentioned you on the canvas")
                    .message(truncate(text.trim(), 160))
                    .build());
        }
        return Map.of("notifiedCount", matched.size(), "mentioned", names);
    }

    @Transactional
    public Map<String, Object> setResolved(UUID boardId, UUID commentId, UUID userId, boolean resolved) {
        accessService.requireBoardRole(boardId, userId, BoardRole.COMMENTER);
        Comment c = commentRepository.findById(commentId)
                .filter(cm -> cm.getBoardId().equals(boardId))
                .orElseThrow(() -> ApiException.notFound("Comment not found"));
        c.setResolved(resolved);
        c.setResolvedBy(resolved ? userId : null);
        c.setResolvedAt(resolved ? Instant.now() : null);
        commentRepository.save(c);
        syncGateway.bumpCommentsRevision(boardId);
        return toDto(c, userRepository.findById(c.getAuthorId()).orElse(null), List.of());
    }

    @Transactional
    public void deleteComment(UUID boardId, UUID commentId, UUID userId) {
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, userId, BoardRole.COMMENTER);
        Comment c = commentRepository.findById(commentId)
                .filter(cm -> cm.getBoardId().equals(boardId))
                .orElseThrow(() -> ApiException.notFound("Comment not found"));
        if (!access.role().isOwner() && !c.getAuthorId().equals(userId)) {
            throw ApiException.forbidden("Only the comment author or board owner can delete this comment");
        }
        commentRepository.delete(c);
        syncGateway.bumpCommentsRevision(boardId);
    }

    @Transactional
    public Map<String, Object> deleteAiCritiqueBatch(UUID boardId, UUID jobId, UUID userId, UUID requestedBy) {
        AccessService.BoardAccess access = accessService.requireBoardRole(boardId, userId, BoardRole.COMMENTER);
        if (!access.role().isOwner() && !userId.equals(requestedBy)) {
            throw ApiException.forbidden("Only the requester or board owner can remove AI critique comments");
        }
        List<Comment> aiRoots = commentRepository.findByBoardIdAndAiJobId(boardId, jobId);
        if (aiRoots.isEmpty()) {
            return Map.of("deletedThreads", 0, "deletedReplies", 0);
        }
        List<UUID> rootIds = aiRoots.stream().map(Comment::getId).toList();
        long replyCount = commentRepository.countByParentIdIn(rootIds);
        commentRepository.deleteAll(aiRoots);
        syncGateway.bumpCommentsRevision(boardId);
        return Map.of("deletedThreads", aiRoots.size(), "deletedReplies", replyCount);
    }

    @Transactional
    public Map<String, Object> postAiCritiqueComments(
            UUID boardId,
            UUID jobId,
            UUID notifyUserId,
            String engine,
            List<Map<String, Object>> findings
    ) {
        if (commentRepository.existsByAiJobId(jobId)) {
            return Map.of("posted", 0, "idempotentSkip", true);
        }
        int posted = 0;
        for (Map<String, Object> f : findings) {
            String body = String.valueOf(f.getOrDefault("body", "")).trim();
            if (body.isEmpty()) continue;
            String severity = String.valueOf(f.getOrDefault("severity", "MEDIUM")).toUpperCase(Locale.ROOT);
            if (!Set.of("HIGH", "MEDIUM", "LOW").contains(severity)) severity = "MEDIUM";
            String anchorObj = f.get("anchorObjectId") != null ? String.valueOf(f.get("anchorObjectId")) : null;
            Double ax = f.get("anchorX") instanceof Number n ? n.doubleValue() : null;
            Double ay = f.get("anchorY") instanceof Number n ? n.doubleValue() : null;
            if ((anchorObj == null || anchorObj.isBlank()) && (ax == null || ay == null)) {
                ax = 120.0;
                ay = 80.0 + (posted * 40.0);
            }
            commentRepository.save(Comment.builder()
                    .boardId(boardId)
                    .authorId(User.AI_USER_ID)
                    .anchorObjectId(anchorObj != null && !anchorObj.isBlank() ? anchorObj : null)
                    .anchorX(ax)
                    .anchorY(ay)
                    .body(body)
                    .aiJobId(jobId)
                    .aiEngine(engine != null ? engine : "offline-rules")
                    .severity(severity)
                    .build());
            posted++;
        }
        if (posted > 0 && notifyUserId != null) {
            notificationRepository.save(Notification.builder()
                    .userId(notifyUserId)
                    .boardId(boardId)
                    .kind("AI_CRITIQUE")
                    .title("Mirro AI reviewed your design")
                    .message("Posted " + posted + " design critique comment" + (posted == 1 ? "" : "s") + " on your board.")
                    .build());
        }
        syncGateway.bumpCommentsRevision(boardId);
        return Map.of("posted", posted, "idempotentSkip", false);
    }

    public Set<UUID> getBoardParticipantIds(Board board) {
        Set<UUID> ids = new HashSet<>();
        workspaceRepository.findById(board.getWorkspaceId()).ifPresent(ws -> ids.add(ws.getOwnerId()));
        workspaceMemberRepository.findByWorkspaceId(board.getWorkspaceId()).forEach(wm -> ids.add(wm.getUserId()));
        boardMemberRepository.findByBoardId(board.getId()).forEach(bm -> ids.add(bm.getUserId()));
        ids.remove(User.AI_USER_ID);
        return ids;
    }

    private Map<String, Object> toDto(Comment c, User author, List<UUID> mentions) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", c.getId());
        map.put("boardId", c.getBoardId());
        map.put("parentId", c.getParentId());
        map.put("anchorObjectId", c.getAnchorObjectId());
        map.put("anchorX", c.getAnchorX());
        map.put("anchorY", c.getAnchorY());
        map.put("body", c.getBody());
        map.put("resolved", c.isResolved());
        map.put("resolvedAt", c.getResolvedAt());
        map.put("aiJobId", c.getAiJobId());
        map.put("aiEngine", c.getAiEngine());
        map.put("severity", c.getSeverity());
        map.put("createdAt", c.getCreatedAt());
        map.put("updatedAt", c.getUpdatedAt());
        map.put("mentionedUserIds", mentions);
        if (author != null) {
            map.put("author", Map.of(
                    "id", author.getId(),
                    "displayName", author.getDisplayName(),
                    "email", author.getEmail(),
                    "avatarColor", author.getAvatarColor(),
                    "isSystem", author.isSystem()
            ));
        }
        return map;
    }

    private String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 3) + "...";
    }
}

