package com.mirro.worker;

import java.util.UUID;

public record JobRecord(
        UUID id,
        UUID boardId,
        UUID requestedBy,
        String kind,
        String paramsJson,
        int attempts,
        int maxAttempts
) {}

