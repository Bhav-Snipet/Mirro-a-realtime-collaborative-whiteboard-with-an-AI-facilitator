package com.mirro.api.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "yjs_snapshots")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class YjsSnapshot {
    @Id
    private UUID id;

    @Column(name = "board_id", nullable = false)
    private UUID boardId;

    @Column(nullable = false, length = 20)
    private String kind;

    @Column(length = 160)
    private String label;

    @Lob
    @Column(name = "state_bytes", nullable = false, columnDefinition = "BYTEA")
    private byte[] stateBytes;

    @Column(name = "last_update_id", nullable = false)
    @Builder.Default
    private long lastUpdateId = 0L;

    @Column(name = "object_count", nullable = false)
    @Builder.Default
    private int objectCount = 0;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    @PrePersist
    void prePersist() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = Instant.now();
    }
}

