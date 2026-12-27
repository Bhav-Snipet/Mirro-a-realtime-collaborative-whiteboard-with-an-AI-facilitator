package com.mirro.api.repository;

import com.mirro.api.entity.CommentMention;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface CommentMentionRepository extends JpaRepository<CommentMention, CommentMention.MentionId> {
    List<CommentMention> findByCommentIdIn(Collection<UUID> commentIds);
}

