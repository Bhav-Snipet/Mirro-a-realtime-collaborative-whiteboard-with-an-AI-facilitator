package com.mirro.api.repository;

import com.mirro.api.entity.BoardMember;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BoardMemberRepository extends JpaRepository<BoardMember, BoardMember.MemberId> {
    List<BoardMember> findByBoardId(UUID boardId);
    Optional<BoardMember> findByBoardIdAndUserId(UUID boardId, UUID userId);
    void deleteByBoardIdAndUserId(UUID boardId, UUID userId);
}

