package com.mirro.api.service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface SyncGateway {
    List<Map<String, Object>> listObjects(UUID boardId);
    String createObject(UUID boardId, Map<String, Object> payload);
    Map<String, Object> updateObject(UUID boardId, String objectId, Map<String, Object> patch);
    void deleteObject(UUID boardId, String objectId);
    void bumpCommentsRevision(UUID boardId);
    Map<String, Object> saveVersionSnapshot(UUID boardId, String label, UUID userId);
    Map<String, Object> restoreSnapshot(UUID boardId, UUID snapshotId, UUID userId);
    Map<String, Object> previewSnapshot(UUID boardId, UUID snapshotId);
    Map<String, Object> compactBoard(UUID boardId);
    Map<String, Object> applyAiPlan(UUID boardId, UUID jobId, UUID userId, String kind, String engine, List<Map<String, Object>> ops);
    List<Map<String, Object>> probeClusterHealth();
}

