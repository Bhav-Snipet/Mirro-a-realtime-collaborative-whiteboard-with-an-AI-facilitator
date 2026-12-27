package com.mirro.api.security;

import java.util.UUID;

public record AuthPrincipal(UUID userId, String email, String displayName, boolean eval) {
}

