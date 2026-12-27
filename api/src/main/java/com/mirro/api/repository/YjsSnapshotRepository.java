package com.mirro.api.repository;

import com.mirro.api.entity.YjsSnapshot;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface YjsSnapshotRepository extends JpaRepository<YjsSnapshot, UUID> {
    List<YjsSnapshot> findByBoardIdAndKindOrderByCreatedAtDesc(UUID boardId, String kind);
    Optional<YjsSnapshot> findFirstByBoardIdAndKindOrderByCreatedAtDesc(UUID boardId, String kind);
    long countByBoardIdAndKind(UUID boardId, String kind);
}

