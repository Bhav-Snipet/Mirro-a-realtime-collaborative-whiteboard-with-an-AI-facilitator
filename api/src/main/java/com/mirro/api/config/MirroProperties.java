package com.mirro.api.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.Arrays;
import java.util.List;

@Data
@ConfigurationProperties(prefix = "mirro")
public class MirroProperties {
    private Jwt jwt = new Jwt();
    private Internal internal = new Internal();
    private Cors cors = new Cors();
    private Toggle eval = new Toggle();
    private DevConfig dev = new DevConfig();
    private SecurityConfigProps security = new SecurityConfigProps();
    private Sync sync = new Sync();
    private Redis redis = new Redis();
    private Worker worker = new Worker();

    @Data
    public static class Jwt {
        private String secret;
        private long expirationMs = 604800000L;
    }

    @Data
    public static class Internal {
        private String key;
    }

    @Data
    public static class Cors {
        private String allowedOrigins = "http://localhost:3000,http://localhost:5173";

        public List<String> getOriginList() {
            return Arrays.stream(allowedOrigins.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .toList();
        }
    }

    @Data
    public static class Toggle {
        private boolean enabled;
    }

    @Data
    public static class DevConfig {
        private boolean enabled = true;
        private String loginEmail = "dev@mirro.local";
        private String loginPassword = "MirroDev@2026";
    }

    @Data
    public static class SecurityConfigProps {
        private String encryptionKey = "";
    }

    @Data
    public static class Sync {
        private String internalUrl = "http://localhost:4001";
        private String peerUrls = "http://localhost:4001";

        public List<String> getPeerUrlList() {
            return Arrays.stream(peerUrls.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .toList();
        }
    }

    @Data
    public static class Redis {
        private String url = "";
    }

    @Data
    public static class Worker {
        private boolean embeddedEnabled = false;
    }
}

