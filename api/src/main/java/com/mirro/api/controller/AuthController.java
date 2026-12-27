package com.mirro.api.controller;

import com.mirro.api.common.ApiException;
import com.mirro.api.common.BoardRole;
import com.mirro.api.entity.Board;
import com.mirro.api.entity.User;
import com.mirro.api.entity.Workspace;
import com.mirro.api.entity.WorkspaceMember;
import com.mirro.api.repository.BoardRepository;
import com.mirro.api.repository.UserRepository;
import com.mirro.api.repository.WorkspaceMemberRepository;
import com.mirro.api.repository.WorkspaceRepository;
import com.mirro.api.security.AuthPrincipal;
import com.mirro.api.security.CurrentUser;
import com.mirro.api.security.JwtService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    private static final List<String> AVATAR_COLORS = List.of(
            "#6366F1", "#8B5CF6", "#06B6D4", "#10B981", "#F59E0B", "#EC4899", "#3B82F6"
    );

    private final UserRepository userRepository;
    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceMemberRepository workspaceMemberRepository;
    private final BoardRepository boardRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    @PostMapping("/register")
    @Transactional
    public ResponseEntity<Map<String, Object>> register(@Valid @RequestBody RegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw ApiException.conflict("An account with this email already exists");
        }
        String color = AVATAR_COLORS.get(Math.abs(email.hashCode()) % AVATAR_COLORS.size());
        User user = userRepository.save(User.builder()
                .email(email)
                .passwordHash(passwordEncoder.encode(req.password()))
                .displayName(req.displayName().trim())
                .avatarColor(color)
                .system(false)
                .eval(false)
                .build());

        // Provision a welcoming starter workspace & board so new users land smoothly
        Workspace ws = workspaceRepository.save(Workspace.builder()
                .name(user.getDisplayName() + "'s Studio")
                .description("Personal collaborative whiteboard workspace")
                .ownerId(user.getId())
                .build());
        workspaceMemberRepository.save(WorkspaceMember.builder()
                .workspaceId(ws.getId())
                .userId(user.getId())
                .role(BoardRole.OWNER)
                .build());
        boardRepository.save(Board.builder()
                .workspaceId(ws.getId())
                .title("Welcome Board")
                .description("Your first infinite canvas — invite teammates or launch the AI facilitator.")
                .canvasTheme("blueprint")
                .thumbnailColor("#312E81")
                .createdBy(user.getId())
                .build());

        String token = jwtService.issueToken(user.getId(), user.getEmail(), user.getDisplayName(), false);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "token", token,
                "user", toUserDto(user)
        ));
    }

    @PostMapping("/login")
    public Map<String, Object> login(@Valid @RequestBody LoginRequest req) {
        String email = req.email().trim().toLowerCase();
        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.unauthorized("Invalid email or password"));
        if (user.isSystem() || user.isEval() || user.getPasswordHash() == null
                || !passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw ApiException.unauthorized("Invalid email or password");
        }
        String token = jwtService.issueToken(user.getId(), user.getEmail(), user.getDisplayName(), false);
        return Map.of("token", token, "user", toUserDto(user));
    }

    @GetMapping("/me")
    public Map<String, Object> me() {
        AuthPrincipal principal = CurrentUser.require();
        User user = userRepository.findById(principal.userId())
                .orElseThrow(() -> ApiException.unauthorized("User no longer exists"));
        return Map.of("user", toUserDto(user));
    }

    private Map<String, Object> toUserDto(User u) {
        return Map.of(
                "id", u.getId(),
                "email", u.getEmail(),
                "displayName", u.getDisplayName(),
                "avatarColor", u.getAvatarColor(),
                "isSystem", u.isSystem()
        );
    }

    public record RegisterRequest(
            @NotBlank @Email String email,
            @NotBlank @Size(min = 6, max = 128) String password,
            @NotBlank @Size(min = 1, max = 100) String displayName
    ) {}

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password
    ) {}
}

