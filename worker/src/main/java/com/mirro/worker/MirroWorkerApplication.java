package com.mirro.worker;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class MirroWorkerApplication {
    public static void main(String[] args) {
        SpringApplication.run(MirroWorkerApplication.class, args);
    }
}

