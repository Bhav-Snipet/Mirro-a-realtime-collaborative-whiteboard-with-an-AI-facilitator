package com.mirro.api.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "platform_lifecycle")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PlatformLifecycle {
    @Id
    private Integer id;

    @Column(nullable = false, length = 20)
    @Builder.Default
    private String status = "ACTIVE";

    @Column(nullable = false, length = 32)
    @Builder.Default
    private String mode = "ACTIVE";

    @Column(name = "public_title", nullable = false, length = 180)
    @Builder.Default
    private String publicTitle = "Mirro Studio is Online";

    @Column(name = "public_message", nullable = false, length = 600)
    @Builder.Default
    private String publicMessage = "All services are operating normally.";

    @Column(name = "resume_estimate", length = 120)
    private String resumeEstimate;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @PrePersist
    @PreUpdate
    void touch() {
        if (id == null) id = 1;
        updatedAt = Instant.now();
    }
}
