package com.mirro.api.service;

import com.mirro.api.entity.DevAuditLog;
import com.mirro.api.repository.DevAuditLogRepository;
import com.mirro.api.security.AesGcmCryptoService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DevAuditService {
    private final DevAuditLogRepository auditLogRepository;
    private final AesGcmCryptoService cryptoService;

    public void record(UUID actorId, String action, UUID targetBoardId, String details) {
        try {
            String raw = details != null && details.length() > 380 ? details.substring(0, 380) : details;
            String encrypted = raw != null && !raw.isEmpty() ? cryptoService.encrypt(raw) : raw;
            auditLogRepository.save(DevAuditLog.builder()
                    .actorId(actorId)
                    .action(action)
                    .targetBoardId(targetBoardId)
                    .details(encrypted)
                    .detailsEncrypted(raw != null && !raw.isEmpty())
                    .build());
        } catch (Exception ignored) {
            // Never let non-critical audit logging fail a user operation
        }
    }
}
