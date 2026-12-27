package com.mirro.api.repository;

import com.mirro.api.entity.Comment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CommentRepository extends JpaRepository<Comment, UUID> {
    List<Comment> findByBoardIdOrderByCreatedAtAsc(UUID boardId);
    List<Comment> findByBoardIdAndAiJobId(UUID boardId, UUID aiJobId);
    List<Comment> findByParentId(UUID parentId);
    long countByParentIdIn(List<UUID> parentIds);
    boolean existsByAiJobId(UUID aiJobId);
}

