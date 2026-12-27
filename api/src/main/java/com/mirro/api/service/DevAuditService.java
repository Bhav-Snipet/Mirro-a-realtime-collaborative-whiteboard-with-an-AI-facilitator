package com.mirro.api.service;

import com.mirro.api.entity.DevAuditLog;
import com.mirro.api.repository.DevAuditLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DevAuditService {
    private final DevAuditLogRepository auditLogRepository;

    public void record(UUID actorId, String action, UUID targetBoardId, String details) {
        try {
            auditLogRepository.save(DevAuditLog.builder()
                    .actorId(actorId)
                    .action(action)
                    .targetBoardId(targetBoardId)
                    .details(details != null && details.length() > 580 ? details.substring(0, 580) : details)
                    .build());
        } catch (Exception ignored) {
            // Never let non-critical audit logging fail a user operation
        }
    }
}

