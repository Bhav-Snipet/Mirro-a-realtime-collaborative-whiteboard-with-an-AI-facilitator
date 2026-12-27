package com.mirro.worker;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Data
@Configuration
@ConfigurationProperties(prefix = "mirro.worker")
public class WorkerProperties {
    private String instanceId = "worker-1";
    private long pollIntervalMs = 800;
    private int staleSeconds = 60;
    private String apiInternalUrl = "http://localhost:8090";
    private String syncInternalUrl = "http://localhost:4002";
    private String internalKey = "dev-only-internal-service-key-override-in-prod";
}

