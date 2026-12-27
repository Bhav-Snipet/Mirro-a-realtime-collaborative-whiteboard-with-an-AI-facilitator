package com.mirro.api.repository;

import com.mirro.api.entity.Board;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface BoardRepository extends JpaRepository<Board, UUID> {
    List<Board> findByWorkspaceIdOrderByUpdatedAtDesc(UUID workspaceId);

    @Query("""
        SELECT DISTINCT b FROM Board b
        LEFT JOIN WorkspaceMember wm ON wm.workspaceId = b.workspaceId AND wm.userId = :userId
        LEFT JOIN BoardMember bm ON bm.boardId = b.id AND bm.userId = :userId
        WHERE wm.userId = :userId OR bm.userId = :userId
        ORDER BY b.updatedAt DESC
    """)
    List<Board> findAccessibleByUser(@Param("userId") UUID userId);
}

