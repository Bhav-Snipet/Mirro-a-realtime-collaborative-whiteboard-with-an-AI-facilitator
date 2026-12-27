package com.mirro.api.entity;

import jakarta.persistence.*;
import lombok.*;

import java.io.Serializable;
import java.util.UUID;

@Entity
@Table(name = "comment_mentions")
@IdClass(CommentMention.MentionId.class)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CommentMention {
    @Id
    @Column(name = "comment_id", nullable = false)
    private UUID commentId;

    @Id
    @Column(name = "mentioned_user_id", nullable = false)
    private UUID mentionedUserId;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class MentionId implements Serializable {
        private UUID commentId;
        private UUID mentionedUserId;
    }
}

