package com.mirro.api.config;

import com.mirro.api.entity.User;
import com.mirro.api.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class SystemUserInitializer implements ApplicationRunner {
    public static final UUID DEV_USER_ID = UUID.fromString("00000000-0000-0000-0000-00000000d301");

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final MirroProperties props;

    @Override
    public void run(ApplicationArguments args) {
        if (!userRepository.existsById(User.AI_USER_ID)) {
            userRepository.save(User.builder()
                    .id(User.AI_USER_ID)
                    .email("mirro-ai@system.internal")
                    .passwordHash("!LOCKED_SYSTEM_ACCOUNT!")
                    .displayName("Mirro AI")
                    .avatarColor("#8B5CF6")
                    .system(true)
                    .eval(false)
                    .developer(false)
                    .build());
        }

        // Seed dedicated Developer account (BCrypt cost 12 hashed) when DEV_MODE=true
        if (props.getDev().isEnabled()) {
            String devEmail = props.getDev().getLoginEmail().trim().toLowerCase();
            if (userRepository.findByEmailIgnoreCase(devEmail).isEmpty()) {
                userRepository.save(User.builder()
                        .id(DEV_USER_ID)
                        .email(devEmail)
                        .passwordHash(passwordEncoder.encode(props.getDev().getLoginPassword()))
                        .displayName("Mirro Developer")
                        .avatarColor("#10B981")
                        .system(false)
                        .eval(false)
                        .developer(true)
                        .build());
                log.info("Seeded Developer Observatory account: {}", devEmail);
            }
        }
    }
}
