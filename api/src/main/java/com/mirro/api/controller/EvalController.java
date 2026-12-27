package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.config.MirroProperties;
import com.mirro.api.entity.*;
import com.mirro.api.repository.*;
import com.mirro.api.security.JwtService;
import com.mirro.api.service.DevAuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/eval")
@RequiredArgsConstructor
public class EvalController {
    private final MirroProperties props;
    private final UserRepository userRepository;
    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceMemberRepository workspaceMemberRepository;
    private final BoardRepository boardRepository;
    private final BoardMemberRepository boardMemberRepository;
    private final JwtService jwtService;
    private final DevAuditService auditService;

    /**
     * Exact automated evaluation hook required by the brief:
     * POST /api/eval/session -> {"board_id", "owner_token", "editor_token", "commenter_token", "viewer_token"}
     * Strictly disabled (returns 404) unless EVAL_MODE=true.
     */
    @PostMapping("/session")
    @Transactional
    public Map<String, Object> createEvalSession() {
        if (!props.getEval().isEnabled()) {
            throw ApiException.notFound("Evaluation endpoint is disabled");
        }
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        User owner = createEvalUser("owner-" + suffix, "Eval Owner", "#6366F1");
        User editor = createEvalUser("editor-" + suffix, "Eval Editor", "#10B981");
        User commenter = createEvalUser("commenter-" + suffix, "Eval Commenter", "#F59E0B");
        User viewer = createEvalUser("viewer-" + suffix, "Eval Viewer", "#64748B");

        Workspace ws = workspaceRepository.save(Workspace.builder()
                .name("Eval Workspace " + suffix)
                .description("Automated evaluation session")
                .ownerId(owner.getId())
                .build());
        workspaceMemberRepository.save(WorkspaceMember.builder()
                .workspaceId(ws.getId())
                .userId(owner.getId())
                .role(BoardRole.OWNER)
                .build());

        Board board = boardRepository.save(Board.builder()
                .workspaceId(ws.getId())
                .title("Eval Board " + suffix)
                .description("Created by POST /api/eval/session")
                .canvasTheme("blueprint")
                .thumbnailColor("#1E3A8A")
                .createdBy(owner.getId())
                .build());

        boardMemberRepository.save(BoardMember.builder().boardId(board.getId()).userId(editor.getId()).role(BoardRole.EDITOR).build());
        boardMemberRepository.save(BoardMember.builder().boardId(board.getId()).userId(commenter.getId()).role(BoardRole.COMMENTER).build());
        boardMemberRepository.save(BoardMember.builder().boardId(board.getId()).userId(viewer.getId()).role(BoardRole.VIEWER).build());

        auditService.record(owner.getId(), "EVAL_SESSION_CREATED", board.getId(), "Created 4-role evaluation session");

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("board_id", board.getId().toString());
        response.put("owner_token", issue(owner));
        response.put("editor_token", issue(editor));
        response.put("commenter_token", issue(commenter));
        response.put("viewer_token", issue(viewer));
        return response;
    }

    private User createEvalUser(String key, String name, String color) {
        return userRepository.save(User.builder()
                .email(key + "@eval.mirro.local")
                .passwordHash("!EVAL_API_ONLY!")
                .displayName(name)
                .avatarColor(color)
                .system(false)
                .eval(true)
                .build());
    }

    private String issue(User u) {
        return jwtService.issueToken(u.getId(), u.getEmail(), u.getDisplayName(), true);
    }
}

