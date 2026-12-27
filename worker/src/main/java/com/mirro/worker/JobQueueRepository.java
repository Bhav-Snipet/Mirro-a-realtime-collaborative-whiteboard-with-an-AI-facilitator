package com.mirro.worker;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Repository
@RequiredArgsConstructor
public class JobQueueRepository {
    private final JdbcTemplate jdbc;

    /**
     * Atomically claims the oldest QUEUED job using PostgreSQL FOR UPDATE SKIP LOCKED
     * so multiple worker replicas never double-process the same job.
     */
    public Optional<JobRecord> claimNextJob(String workerId) {
        List<JobRecord> found = jdbc.query(
                """
                UPDATE ai_jobs
                SET status = 'RUNNING',
                    locked_by = ?,
                    attempts = attempts + 1,
                    heartbeat_at = NOW(),
                    progress = 10,
                    progress_message = 'Worker claimed job…',
                    updated_at = NOW()
                WHERE id = (
                    SELECT id FROM ai_jobs
                    WHERE status = 'QUEUED'
                    ORDER BY created_at ASC
                    FOR UPDATE SKIP LOCKED
                    LIMIT 1
                )
                RETURNING id, board_id, requested_by, kind, params_json, attempts, max_attempts
                """,
                (rs, rowNum) -> new JobRecord(
                        UUID.fromString(rs.getString("id")),
                        UUID.fromString(rs.getString("board_id")),
                        UUID.fromString(rs.getString("requested_by")),
                        rs.getString("kind"),
                        rs.getString("params_json"),
                        rs.getInt("attempts"),
                        rs.getInt("max_attempts")
                ),
                workerId
        );
        return found.isEmpty() ? Optional.empty() : Optional.of(found.get(0));
    }

    public void updateProgress(UUID jobId, int progress, String message) {
        jdbc.update(
                """
                UPDATE ai_jobs
                SET progress = ?, progress_message = ?, heartbeat_at = NOW(), updated_at = NOW()
                WHERE id = ?
                """,
                Math.max(0, Math.min(100, progress)), message, jobId
        );
    }

    public void completeJob(UUID jobId, String engine, String resultJson) {
        jdbc.update(
                """
                UPDATE ai_jobs
                SET status = 'COMPLETED', progress = 100, progress_message = 'Done',
                    engine = ?, result_json = ?, error_message = NULL,
                    heartbeat_at = NOW(), updated_at = NOW()
                WHERE id = ?
                """,
                engine, resultJson, jobId
        );
    }

    public void failJob(UUID jobId, String errorMessage) {
        String msg = errorMessage != null && errorMessage.length() > 480
                ? errorMessage.substring(0, 480) : errorMessage;
        jdbc.update(
                """
                UPDATE ai_jobs
                SET status = 'FAILED', progress_message = 'Failed',
                    error_message = ?, updated_at = NOW()
                WHERE id = ?
                """,
                msg, jobId
        );
    }

    public void requeueStaleJobs(int staleSeconds) {
        int failed = jdbc.update(
                """
                UPDATE ai_jobs
                SET status = 'FAILED', error_message = 'Exceeded max retries after worker timeout',
                    updated_at = NOW()
                WHERE status = 'RUNNING'
                  AND heartbeat_at < NOW() - make_interval(secs => ?)
                  AND attempts >= max_attempts
                """,
                staleSeconds
        );
        int requeued = jdbc.update(
                """
                UPDATE ai_jobs
                SET status = 'QUEUED', locked_by = NULL, progress_message = 'Retrying after timeout…',
                    updated_at = NOW()
                WHERE status = 'RUNNING'
                  AND heartbeat_at < NOW() - make_interval(secs => ?)
                  AND attempts < max_attempts
                """,
                staleSeconds
        );
        if (requeued > 0 || failed > 0) {
            log.warn("Reaped stale AI jobs: requeued={}, failed={}", requeued, failed);
        }
    }
}

