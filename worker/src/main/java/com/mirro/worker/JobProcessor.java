package com.mirro.worker;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.*;

@Slf4j
@Component
@RequiredArgsConstructor
public class JobProcessor {
    private final WorkerProperties props;
    private final JobQueueRepository queue;
    private final ServiceClients clients;
    private final OfflineAiEngine offlineEngine;
    private final GeminiLlmClient geminiClient;
    private final ObjectMapper mapper;

    private int tick = 0;

    @Scheduled(fixedDelayString = "${mirro.worker.poll-interval-ms:800}")
    public void poll() {
        tick++;
        if (tick % 30 == 0) {
            try {
                queue.requeueStaleJobs(props.getStaleSeconds());
            } catch (Exception ex) {
                log.debug("Stale job reap skipped: {}", ex.getMessage());
            }
        }

        Optional<JobRecord> claimed;
        try {
            claimed = queue.claimNextJob(props.getInstanceId());
        } catch (Exception ex) {
            log.debug("DB poll waiting: {}", ex.getMessage());
            return;
        }
        claimed.ifPresent(this::execute);
    }

    public void execute(JobRecord job) {
        log.info("Processing AI job {} (kind={}, board={})", job.id(), job.kind(), job.boardId());
        try {
            queue.updateProgress(job.id(), 25, "Reading live board state…");
            List<BoardObj> objects = clients.fetchObjects(job.boardId());
            Map<String, Object> params = parseParams(job.paramsJson());

            double maxRight = objects.stream().mapToDouble(o -> o.x() + o.w()).max().orElse(80);
            double originX = maxRight + 120;
            double originY = objects.stream().mapToDouble(BoardObj::y).min().orElse(80);

            switch (job.kind()) {
                case "CLUSTER" -> {
                    queue.updateProgress(job.id(), 55, "Grouping sticky notes into themes…");
                    List<BoardObj> stickies = filterSelectedStickies(objects, params);
                    if (stickies.isEmpty()) {
                        throw new IllegalArgumentException("No sticky notes found to cluster");
                    }
                    double cx = stickies.stream().mapToDouble(BoardObj::x).min().orElse(100);
                    double cy = stickies.stream().mapToDouble(BoardObj::y).min().orElse(100);
                    var res = offlineEngine.clusterStickies(stickies, cx, cy);
                    queue.updateProgress(job.id(), 82, "Applying single CRDT transaction…");
                    clients.applyAiPlan(job.boardId(), job.id(), job.requestedBy(), job.kind(), res.engine(), res.ops());
                    queue.completeJob(job.id(), res.engine(), mapper.writeValueAsString(Map.of(
                            "engine", res.engine(),
                            "note", "Offline keyword clustering (set GEMINI_API_KEY, ANTHROPIC_API_KEY, or OPENAI_API_KEY for LLM mode)",
                            "themes", res.themes(),
                            "clusteredCount", stickies.size()
                    )));
                }
                case "DIAGRAM" -> {
                    String prompt = String.valueOf(params.getOrDefault("prompt", "URL shortener architecture"));
                    queue.updateProgress(job.id(), 55, "Synthesizing editable diagram layout…");
                    var res = offlineEngine.planDiagram(prompt, objects.isEmpty() ? 100 : originX, objects.isEmpty() ? 100 : originY);
                    queue.updateProgress(job.id(), 82, "Applying diagram as undoable CRDT batch…");
                    clients.applyAiPlan(job.boardId(), job.id(), job.requestedBy(), job.kind(), res.engine(), res.ops());
                    queue.completeJob(job.id(), res.engine(), mapper.writeValueAsString(Map.of(
                            "engine", res.engine(),
                            "title", res.title(),
                            "nodeCount", res.nodeCount(),
                            "edgeCount", res.edgeCount(),
                            "note", "Offline architecture blueprint engine"
                    )));
                }
                case "SUMMARY" -> {
                    queue.updateProgress(job.id(), 55, geminiClient.isConfigured()
                            ? "Summarizing board with Gemini…"
                            : "Extracting themes and action items…");
                    var gemSum = geminiClient.summarizeWithGemini(objects);
                    var res = offlineEngine.summarizeBoard(objects, objects.isEmpty() ? 100 : originX, objects.isEmpty() ? 100 : originY);
                    String usedEngine = res.engine();
                    String summaryText = res.summary();
                    List<String> actions = res.actionItems();
                    List<Map<String, Object>> ops = res.ops();
                    String note = "Offline extractive summarizer (set GEMINI_API_KEY for live Gemini summaries)";
                    if (gemSum.isPresent()) {
                        usedEngine = geminiClient.modelName();
                        summaryText = String.valueOf(gemSum.get().get("summary"));
                        @SuppressWarnings("unchecked")
                        List<String> gemActions = (List<String>) gemSum.get().get("actionItems");
                        actions = gemActions;
                        double ox = objects.isEmpty() ? 100 : originX;
                        double oy = objects.isEmpty() ? 100 : originY;
                        String frameId = "ai_sum_" + UUID.randomUUID().toString().substring(0, 6);
                        ops = List.of(
                                Map.of("op", "create", "id", frameId, "fields", Map.of(
                                        "type", "frame", "x", ox, "y", oy, "w", 520, "h", 340,
                                        "text", "Board Summary & Actions (" + usedEngine + ")",
                                        "color", "rgba(34,211,238,0.10)", "zIndex", 0
                                )),
                                Map.of("op", "create", "fields", Map.of(
                                        "type", "sticky", "x", ox + 24, "y", oy + 58, "w", 224, "h", 250,
                                        "text", summaryText, "color", "#E0E7FF", "parentFrameId", frameId, "zIndex", 1
                                )),
                                Map.of("op", "create", "fields", Map.of(
                                        "type", "sticky", "x", ox + 270, "y", oy + 58, "w", 226, "h", 250,
                                        "text", "Action Items:\n" + String.join("\n", actions), "color", "#BBF7D0", "parentFrameId", frameId, "zIndex", 1
                                ))
                        );
                        note = "Generated by Google Gemini (" + usedEngine + ")";
                    }
                    queue.updateProgress(job.id(), 82, "Adding summary frame to canvas…");
                    clients.applyAiPlan(job.boardId(), job.id(), job.requestedBy(), job.kind(), usedEngine, ops);
                    queue.completeJob(job.id(), usedEngine, mapper.writeValueAsString(Map.of(
                            "engine", usedEngine,
                            "summary", summaryText,
                            "actionItems", actions,
                            "note", note
                    )));
                }
                case "CRITIQUE" -> {
                    String focus = String.valueOf(params.getOrDefault("focus", ""));
                    queue.updateProgress(job.id(), 55, geminiClient.isConfigured()
                            ? "Reviewing architecture with Gemini…"
                            : "Auditing system architecture graph…");
                    Optional<List<Map<String, Object>>> gemFindings = geminiClient.critiqueWithGemini(objects, focus);
                    String usedEngine;
                    List<Map<String, Object>> findings;
                    String note;
                    if (gemFindings.isPresent()) {
                        usedEngine = geminiClient.modelName();
                        findings = gemFindings.get();
                        note = "Reviewed by Google Gemini (" + usedEngine + ")";
                    } else {
                        var res = offlineEngine.critiqueDesign(objects, focus);
                        usedEngine = res.engine();
                        findings = res.findings();
                        note = "Offline mode: fixed design rules (set GEMINI_API_KEY for live Gemini review)";
                    }
                    queue.updateProgress(job.id(), 82, "Posting pinned critique comments…");
                    Map<String, Object> posted = clients.postAiComments(
                            job.boardId(), job.id(), job.requestedBy(), usedEngine, findings
                    );
                    queue.completeJob(job.id(), usedEngine, mapper.writeValueAsString(Map.of(
                            "engine", usedEngine,
                            "findingCount", findings.size(),
                            "posted", posted.getOrDefault("posted", 0),
                            "note", note
                    )));
                }
                default -> throw new IllegalArgumentException("Unsupported AI job kind: " + job.kind());
            }
            log.info("Completed AI job {}", job.id());
        } catch (Exception ex) {
            log.error("AI job {} failed: {}", job.id(), ex.getMessage());
            queue.failJob(job.id(), ex.getMessage());
        }
    }

    private List<BoardObj> filterSelectedStickies(List<BoardObj> objects, Map<String, Object> params) {
        Object sel = params.get("selectedIds");
        Set<String> selected = new HashSet<>();
        if (sel instanceof List<?> list) {
            list.forEach(it -> selected.add(String.valueOf(it)));
        }
        return objects.stream()
                .filter(o -> "sticky".equals(o.type()))
                .filter(o -> selected.isEmpty() || selected.contains(o.id()))
                .toList();
    }

    private Map<String, Object> parseParams(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return mapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return Map.of();
        }
    }
}

