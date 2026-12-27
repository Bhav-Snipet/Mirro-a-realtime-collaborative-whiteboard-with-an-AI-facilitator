package com.mirro.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mirro.api.security.AesGcmCryptoService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityFirewallTests {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired AesGcmCryptoService cryptoService;

    @Test
    void encryptsAndDecryptsSensitiveDataWithAes256GcmAndRandomIv() {
        String c1 = cryptoService.encrypt("sensitive-board-audit");
        String c2 = cryptoService.encrypt("sensitive-board-audit");
        assertThat(c1).startsWith("enc:v1:");
        assertThat(c1).isNotEqualTo(c2); // random 96-bit IV guarantees semantic security
        assertThat(cryptoService.decrypt(c1)).isEqualTo("sensitive-board-audit");
    }

    @Test
    void attachesOwaspFirewallHeadersAndEnforcesStrongPasswordPolicy() throws Exception {
        mockMvc.perform(get("/api/dev/health"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().exists("Content-Security-Policy"))
                .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"));

        // Weak password rejected
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "weak@mirro.test",
                                "password", "password123",
                                "displayName", "Weak User"
                        ))))
                .andExpect(status().isBadRequest());

        // Reserved system domain rejected
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "fake@system.internal",
                                "password", "Strong@Pass123",
                                "displayName", "Attacker"
                        ))))
                .andExpect(status().isBadRequest());

        // Script tag in display name rejected
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "xss@mirro.test",
                                "password", "Strong@Pass123",
                                "displayName", "<script>alert(1)</script>"
                        ))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void developerLoginWorksWithSeededBcryptAccountAndRejectsBadPassword() throws Exception {
        mockMvc.perform(post("/api/dev/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "dev@mirro.local",
                                "password", "wrong-password"
                        ))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/dev/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "dev@mirro.local",
                                "password", "MirroDev@2026"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.isDeveloper").value(true))
                .andExpect(jsonPath("$.user.passwordHash").doesNotExist());
    }
}

