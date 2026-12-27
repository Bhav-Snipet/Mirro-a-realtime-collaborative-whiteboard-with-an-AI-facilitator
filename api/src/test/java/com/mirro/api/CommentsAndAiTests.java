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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CommentsAndAiTests {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;

    @MockitoBean SyncGateway syncGateway;

    @Test
    void commentMentionsRepliesAndIdempotentAiCritique() throws Exception {
        MvcResult sessionRes = mockMvc.perform(post("/api/eval/session"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode s = objectMapper.readTree(sessionRes.getResponse().getContentAsString());
        String boardId = s.get("board_id").asText();
        String ownerTok = s.get("owner_token").asText();
        String commenterTok = s.get("commenter_token").asText();
        String viewerTok = s.get("viewer_token").asText();

        // Viewer cannot comment
        mockMvc.perform(post("/api/boards/" + boardId + "/comments")
                        .header("Authorization", "Bearer " + viewerTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "anchorObjectId", "node-1",
                                "body", "Should fail"
                        ))))
                .andExpect(status().isForbidden());

        // Commenter posts root comment mentioning @EvalOwner
        MvcResult rootRes = mockMvc.perform(post("/api/boards/" + boardId + "/comments")
                        .header("Authorization", "Bearer " + commenterTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "anchorObjectId", "node-1",
                                "body", "Check this API gateway bottleneck @EvalOwner"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String rootId = objectMapper.readTree(rootRes.getResponse().getContentAsString()).get("id").asText();

        // Owner receives mention notification
        mockMvc.perform(get("/api/notifications")
                        .header("Authorization", "Bearer " + ownerTok))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(1));

        // Enqueue AI critique job
        MvcResult jobRes = mockMvc.perform(post("/api/boards/" + boardId + "/ai/jobs")
                        .header("Authorization", "Bearer " + ownerTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("kind", "CRITIQUE", "params", Map.of()))))
                .andExpect(status().isAccepted())
                .andReturn();
        String jobId = objectMapper.readTree(jobRes.getResponse().getContentAsString()).get("id").asText();

        // Worker posts critique comments twice (second call must be idempotent skip)
        String aiPayload = objectMapper.writeValueAsString(Map.of(
                "jobId", jobId,
                "engine", "offline-rules",
                "findings", List.of(Map.of(
                        "anchorObjectId", "db-1",
                        "severity", "HIGH",
                        "body", "Single database without replica creates a single point of failure."
                ))
        ));

        mockMvc.perform(post("/internal/boards/" + boardId + "/ai-comments")
                        .header("X-Internal-Key", "test-internal-key-secret")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(aiPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.posted").value(1))
                .andExpect(jsonPath("$.idempotentSkip").value(false));

        mockMvc.perform(post("/internal/boards/" + boardId + "/ai-comments")
                        .header("X-Internal-Key", "test-internal-key-secret")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(aiPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.posted").value(0))
                .andExpect(jsonPath("$.idempotentSkip").value(true));

        // Owner bulk-removes AI critique comments
        mockMvc.perform(delete("/api/boards/" + boardId + "/ai-critique/" + jobId + "/comments")
                        .header("Authorization", "Bearer " + ownerTok))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deletedThreads").value(1));

        // Reply under commenter's thread works
        mockMvc.perform(post("/api/boards/" + boardId + "/comments")
                        .header("Authorization", "Bearer " + ownerTok)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "parentId", rootId,
                                "body", "Good catch, adding Redis cache!"
                        ))))
                .andExpect(status().isCreated());
    }
}

