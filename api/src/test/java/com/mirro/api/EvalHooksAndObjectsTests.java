package com.mirro.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mirro.api.service.SyncGateway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EvalHooksAndObjectsTests {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;

    @MockitoBean SyncGateway syncGateway;

    @Test
    void evalSessionReturnsExactContractAndEnforcesObjectRoles() throws Exception {
        MvcResult sessionRes = mockMvc.perform(post("/api/eval/session"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.board_id").isNotEmpty())
                .andExpect(jsonPath("$.owner_token").isNotEmpty())
                .andExpect(jsonPath("$.editor_token").isNotEmpty())
                .andExpect(jsonPath("$.commenter_token").isNotEmpty())
                .andExpect(jsonPath("$.viewer_token").isNotEmpty())
                .andReturn();

        JsonNode s = objectMapper.readTree(sessionRes.getResponse().getContentAsString());
        String boardId = s.get("board_id").asText();
        String editorTok = s.get("editor_token").asText();
        String commenterTok = s.get("commenter_token").asText();
        String viewerTok = s.get("viewer_token").asText();

        UUID boardUuid = UUID.fromString(boardId);
        when(syncGateway.createObject(eq(boardUuid), anyMap())).thenReturn("obj-123");
        when(syncGateway.listObjects(boardUuid)).thenReturn(List.of(Map.of(
                "id", "obj-123", "type", "sticky", "x", 100, "y", 200, "w", 180, "h", 140, "text", "Hello CRDT"
        )));
        when(syncGateway.updateObject(eq(boardUuid), eq("obj-123"), anyMap()))
                .thenReturn(Map.of("id", "obj-123", "text", "Updated"));

        // Editor POST succeeds and returns {"id"}
        mockMvc.perform(post("/api/boards/" + boardId + "/objects")
                        .header("Authorization", "Bearer " + editorTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "type", "sticky", "x", 100, "y", 200, "w", 180, "h", 140, "text", "Hello CRDT"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("obj-123"));

        // Viewer GET succeeds
        mockMvc.perform(get("/api/boards/" + boardId + "/objects")
                        .header("Authorization", "Bearer " + viewerTok))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.objects[0].id").value("obj-123"))
                .andExpect(jsonPath("$.objects[0].type").value("sticky"));

        // Commenter & Viewer cannot POST or PATCH
        mockMvc.perform(post("/api/boards/" + boardId + "/objects")
                        .header("Authorization", "Bearer " + commenterTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"rect\",\"x\":0,\"y\":0,\"w\":50,\"h\":50,\"text\":\"Nope\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/boards/" + boardId + "/objects/obj-123")
                        .header("Authorization", "Bearer " + viewerTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Nope\"}"))
                .andExpect(status().isForbidden());

        // Editor PATCH succeeds
        mockMvc.perform(patch("/api/boards/" + boardId + "/objects/obj-123")
                        .header("Authorization", "Bearer " + editorTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Updated\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value("Updated"));

        // Internal route requires valid X-Internal-Key
        mockMvc.perform(get("/internal/boards/" + boardId + "/role")
                        .param("userId", UUID.randomUUID().toString()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/internal/boards/" + boardId + "/role")
                        .header("X-Internal-Key", "test-internal-key-secret")
                        .param("userId", UUID.randomUUID().toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(false));
    }
}

