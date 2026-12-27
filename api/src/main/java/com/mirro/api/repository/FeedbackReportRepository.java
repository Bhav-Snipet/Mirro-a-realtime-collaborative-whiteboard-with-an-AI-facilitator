package com.mirro.api.repository;

import com.mirro.api.entity.FeedbackReport;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface FeedbackReportRepository extends JpaRepository<FeedbackReport, UUID> {
    List<FeedbackReport> findTop100ByOrderByCreatedAtDesc();
    long countByStatus(String status);
}
