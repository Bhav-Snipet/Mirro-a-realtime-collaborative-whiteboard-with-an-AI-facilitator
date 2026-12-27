package com.mirro.api.repository;

import com.mirro.api.entity.DevAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface DevAuditLogRepository extends JpaRepository<DevAuditLog, UUID> {
    List<DevAuditLog> findTop40ByOrderByCreatedAtDesc();
}

