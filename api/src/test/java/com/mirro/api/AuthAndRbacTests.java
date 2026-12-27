package com.mirro.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthAndRbacTests {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;

    private record RegisteredUser(String token, String id, String email) {}

    private RegisteredUser register(String prefix) throws Exception {
        String email = prefix + "-" + UUID.randomUUID().toString().substring(0, 6) + "@mirro.test";
        MvcResult res = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "SecurePass@123",
                                "displayName", prefix
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.passwordHash").doesNotExist())
                .andReturn();
        JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString());
        return new RegisteredUser(json.get("token").asText(), json.get("user").get("id").asText(), email);
    }

    @Test
    void fullRbacAndShareLinkLifecycle() throws Exception {
        RegisteredUser owner = register("Owner");
        RegisteredUser editor = register("Editor");
        RegisteredUser viewer = register("Viewer");
        RegisteredUser outsider = register("Outsider");

        // Duplicate registration rejected
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", owner.email(),
                                "password", "Another@Pass123",
                                "displayName", "Dup"
                        ))))
                .andExpect(status().isConflict());

        // Owner creates workspace & board
        MvcResult wsRes = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "Core Design"))))
                .andExpect(status().isCreated())
                .andReturn();
        String wsId = objectMapper.readTree(wsRes.getResponse().getContentAsString()).get("id").asText();

        MvcResult boardRes = mockMvc.perform(post("/api/workspaces/" + wsId + "/boards")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("title", "Architecture v1"))))
                .andExpect(status().isCreated())
                .andReturn();
        String boardId = objectMapper.readTree(boardRes.getResponse().getContentAsString()).get("id").asText();

        // Outsider receives 404 (prevents board ID enumeration)
        mockMvc.perform(get("/api/boards/" + boardId)
                        .header("Authorization", "Bearer " + outsider.token()))
                .andExpect(status().isNotFound());

        // Owner invites editor to workspace
        mockMvc.perform(post("/api/workspaces/" + wsId + "/members")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", editor.email(), "role", "EDITOR"))))
                .andExpect(status().isOk());

        // Editor can view & update board, but cannot delete or create share links
        mockMvc.perform(patch("/api/boards/" + boardId)
                        .header("Authorization", "Bearer " + editor.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("title", "Architecture v2"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Architecture v2"));

        mockMvc.perform(delete("/api/boards/" + boardId)
                        .header("Authorization", "Bearer " + editor.token()))
                .andExpect(status().isForbidden());

        // Owner creates VIEWER share link
        MvcResult linkRes = mockMvc.perform(post("/api/boards/" + boardId + "/share-links")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("role", "VIEWER", "expiresInDays", 7))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode linkJson = objectMapper.readTree(linkRes.getResponse().getContentAsString());
        String shareToken = linkJson.get("token").asText();
        String linkId = linkJson.get("id").asText();

        // Viewer joins using share link
        MvcResult joinRes = mockMvc.perform(post("/api/join/" + shareToken)
                        .header("Authorization", "Bearer " + viewer.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("VIEWER"))
                .andReturn();
        assertThat(objectMapper.readTree(joinRes.getResponse().getContentAsString()).get("id").asText()).isEqualTo(boardId);

        // Viewer cannot edit board metadata
        mockMvc.perform(patch("/api/boards/" + boardId)
                        .header("Authorization", "Bearer " + viewer.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("title", "Hacked"))))
                .andExpect(status().isForbidden());

        // Owner revokes share link; outsider can no longer join
        mockMvc.perform(delete("/api/boards/" + boardId + "/share-links/" + linkId)
                        .header("Authorization", "Bearer " + owner.token()))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/join/" + shareToken)
                        .header("Authorization", "Bearer " + outsider.token()))
                .andExpect(status().isForbidden());
    }
}

