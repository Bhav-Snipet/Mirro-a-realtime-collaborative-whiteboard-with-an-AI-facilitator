package com.mirro.api.config;

import com.mirro.api.entity.User;
import com.mirro.api.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class SystemUserInitializer implements ApplicationRunner {
    private final UserRepository userRepository;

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
                    .build());
        }
    }
}

