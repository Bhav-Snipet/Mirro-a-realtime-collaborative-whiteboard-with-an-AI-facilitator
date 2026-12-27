package com.mirro.api.repository;

import com.mirro.api.entity.AiJob;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AiJobRepository extends JpaRepository<AiJob, UUID> {
    List<AiJob> findTop30ByBoardIdOrderByCreatedAtDesc(UUID boardId);
    long countByStatus(String status);
}

