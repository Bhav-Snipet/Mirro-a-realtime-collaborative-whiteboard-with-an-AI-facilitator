package com.mirro.api.entity;

import com.mirro.api.common.BoardRole;
import jakarta.persistence.*;
import lombok.*;

import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "board_members")
@IdClass(BoardMember.MemberId.class)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BoardMember {
    @Id
    @Column(name = "board_id", nullable = false)
    private UUID boardId;

    @Id
    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private BoardRole role;

    @Column(name = "added_at", nullable = false)
    @Builder.Default
    private Instant addedAt = Instant.now();

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class MemberId implements Serializable {
        private UUID boardId;
        private UUID userId;
    }
}

