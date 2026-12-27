package com.mirro.api.repository;

import com.mirro.api.entity.ShareLink;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ShareLinkRepository extends JpaRepository<ShareLink, UUID> {
    List<ShareLink> findByBoardIdOrderByCreatedAtDesc(UUID boardId);
    Optional<ShareLink> findByTokenHash(String tokenHash);
}

