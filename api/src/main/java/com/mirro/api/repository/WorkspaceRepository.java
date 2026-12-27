package com.mirro.api.repository;

import com.mirro.api.entity.Workspace;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface WorkspaceRepository extends JpaRepository<Workspace, UUID> {
    @Query("""
        SELECT DISTINCT w FROM Workspace w
        LEFT JOIN WorkspaceMember wm ON wm.workspaceId = w.id AND wm.userId = :userId
        WHERE w.ownerId = :userId OR wm.userId = :userId
        ORDER BY w.updatedAt DESC
    """)
    List<Workspace> findAccessibleByUser(@Param("userId") UUID userId);
}

