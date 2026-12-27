# Mirro — System Architecture

This document describes how Mirro's services, CRDT state, relational persistence, async AI worker, and security boundaries fit together — plus key engineering trade-offs.

---

## 1. Multi-Service Topology

```mermaid
flowchart LR
    B["Browser (React 18 + Dual Canvas + Yjs + IndexedDB)"] -->|"/ and /api"| N["Nginx Single Origin (:3000)"]
    B -->|"/ws/:boardId?token=JWT"| N
    N -->|"REST"| A["Spring Boot API (:8090)"]
    N -->|"Round-Robin WS"| S1["sync-1 (Node, Yjs, :4001)"]
    N -->|"Round-Robin WS"| S2["sync-2 (Node, Yjs, :4002)"]
    S1 <-->|"Pub/Sub Relay"| R[("Redis 7")]
    S2 <-->|"Pub/Sub Relay"| R
    S1 -->|"Role Check (X-Internal-Key)"| A
    S2 -->|"Role Check (X-Internal-Key)"| A
    A -->|"Internal HTTP: Eval REST, Restore, CommentsRev"| S1
    A --> P[("PostgreSQL 16")]
    S1 -->|"Updates + Advisory-Locked Compaction"| P
    S2 -->|"Updates + Advisory-Locked Compaction"| P
    W["AI Worker (Spring Boot, headless)"] -->|"FOR UPDATE SKIP LOCKED"| P
    W -->|"Atomic Plan + DB Idempotency"| S2
    W -->|"Critique Comments"| A
```

The AI worker intentionally writes plans to `sync-2` while the API writes to `sync-1`, proving cross-instance Redis Pub/Sub relay during normal operation.

---

## 2. Two Kinds of State & Data Model

Mirro intentionally separates **spatial collaborative state** (binary CRDT) from **relational platform state** (SQL):

- **Yjs CRDT Document (`doc` per `boardId`):**
  - `objects`: `Y.Map<objectId, Y.Map<field, value>>` — each field is its own independent register.
  - `aiBatches`: `Y.Map<jobId, { userId, kind, engine, createdIds[], updatedIds[], ts }>` — tracks AI edits for requester-scoped undo.
  - `meta`: `Y.Map` holding `commentsRev` (integer bumped on REST comment changes to trigger live refetch without bypassing API RBAC).

- **PostgreSQL Schema (Flyway `V1`–`V7`, owned exclusively by `api`):**

```mermaid
erDiagram
    users ||--o{ workspaces : owns
    workspaces ||--o{ workspace_members : has
    workspaces ||--o{ boards : contains
    boards ||--o{ board_members : "direct roles"
    boards ||--o{ share_links : has
    boards ||--o{ yjs_updates : "append-only CRDT log"
    boards ||--o{ yjs_snapshots : "compaction + versions"
    boards ||--o{ comments : has
    comments ||--o{ comments : replies
    comments ||--o{ comment_mentions : has
    comments ||--o{ notifications : triggers
    boards ||--o{ ai_jobs : queue
    ai_jobs ||--o| ai_applied_jobs : "exact-once lock"
    users ||--o{ dev_audit_logs : records
    users ||--o{ feedback_reports : submits
    platform_lifecycle
```

---

## 3. Core Engineering Mechanics

### 3.1 How Conflicts Resolve (CRDT)
1. **Concurrent edits to different fields** (e.g., move + recolor): **Both survive**, because every field in an object's `Y.Map` is its own register.
2. **Concurrent edits to the same field**: Deterministic Last-Writer-Wins via Yjs Lamport logical clock + `clientID` tie-breaker. Every replica converges identically without central locking.
3. **Delete vs. concurrent edit**: **Delete wins** across all replicas.
4. **Offline edits**: Persisted in `y-indexeddb` locally; on reconnect, Yjs exchanges state vectors (2-step sync protocol) and merges deltas idempotently in any order.

### 3.2 Snapshot Storage & Multi-Server Compaction
1. Every CRDT update is buffered in memory and flushed to `yjs_updates` every **50 ms**.
2. Every **50 rows** (or idle room eviction), compaction acquires **`pg_advisory_xact_lock(hashtext(boardId))`**, reads the latest `compaction` snapshot **and all pending `yjs_updates` rows directly from Postgres** (never from one server's potentially lagging memory), merges them with `Y.mergeUpdates`, writes a new `compaction` snapshot, and deletes only the exact folded IDs.
3. **Version Restore never rewinds CRDT history** (peers that already saw newer edits would merge them back in). Instead, Restore saves a `"Before restore"` safety snapshot and applies the diff as a **new forward CRDT transaction**.

### 3.3 Exact-Once Undoable AI Edits Across 2 Sync Servers
1. API verifies `EDITOR+` role and inserts an `ai_jobs` row (`QUEUED`).
2. Worker claims jobs atomically via `UPDATE ... FOR UPDATE SKIP LOCKED`, updates heartbeat progress, and builds a deterministic layout plan.
3. Sync server inserts `job_id` into **`ai_applied_jobs`** (`ON CONFLICT DO NOTHING`) *before* mutating `Y.Doc` — closing the multi-instance race window where two servers might receive the same job within millisecond relay delay.
4. The entire plan lands in **one Yjs transaction**, recorded in `aiBatches` with `userId`. The requester can undo the whole batch cleanly with a single click (`Undo Batch`) or `Ctrl+Z`, which syncs globally while keeping teammates' undo stacks isolated.
5. **AI Design Critique** leaves zero canvas objects; it posts findings via `api`'s internal endpoint (`/internal/boards/{id}/ai-comments`) authored by the locked `Mirro AI` system user.

### 3.4 Canvas Performance at 2,000+ Objects
- **Dual-layer `<canvas>`**: static objects rendered separately from selection handles, drag marquees, freehand strokes, and remote cursors.
- **`rbush` R-Tree spatial index**: viewport culling & pointer hit-testing run in `O(log n)` instead of scanning all 2,000 objects.
- **LOD rendering**: drops shadows and tiny wrapped text when zoomed below `22%`.
- **Luminance contrast engine** (`web/src/lib/contrast.ts`): automatically selects dark (`#0F172A`) or light (`#F8FAFC`) text on every sticky note/shape fill color to prevent invisible text.

---

## 4. Security, Encryption & Firewall Layer

- **Authentication & Passwords:** `BCryptPasswordEncoder(12)` (OWASP cost 12) + `HS256` JWT bearer tokens + **5-attempt / 15-minute brute-force lockout** + strict client & server signup validations (safe name regex, email normalization, reserved domain blocking, strong password policy).
- **Encryption at Rest:** `AesGcmCryptoService` uses authenticated **`AES-256-GCM`** with a random 96-bit IV per value to encrypt sensitive audit metadata (`dev_audit_logs.details`) in PostgreSQL (Flyway `V6`).
- **Application Firewall:** `SecurityHeadersFilter` attaches OWASP headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`, `Referrer-Policy`, `Permissions-Policy: microphone=(self)`) and `RateLimitFilter` enforces sliding-window IP limits (`30 auth/min`, `600 api/min` → `429`).
- **Developer Observatory Access:** `/dev` is gated behind `POST /api/dev/login` (`is_developer = true` BCrypt-12 account, env-configurable via `DEV_LOGIN_EMAIL` / `DEV_LOGIN_PASSWORD`), displaying active security posture and decrypted audit logs.
- **Database Schema (`V1–V7`):** Managed exclusively by Flyway inside `api`, adding `V6__security_developer_role.sql` (developer login, lockout tracking, encrypted audit flags) and `V7__lifecycle_blocking_feedback.sql` (`users.blocked` columns, `platform_lifecycle` lock gate, and `feedback_reports` with optional screenshot payload).
- **Platform Ops & Feedback (`V7`):** `/dev` exposes live lifecycle mode switching (keeps `/dev` unlocked during maintenance/lockout), user block/unblock enforced on every request inside `JwtAuthFilter` (immediate token revocation), a 7-point integrity diagnostics suite (`POST /api/dev/diagnostics/run`), and a structured feedback/bug-report inbox (`POST /api/feedback`) with live screen capture.

---

## 5. Trade-Offs

| Decision | Benefit | Trade-off |
| :--- | :--- | :--- |
| **Dedicated Node Yjs sync service alongside Spring Boot** | Uses canonical `yjs` binary protocol & `y-indexeddb` parity | Polyglot deploy (Java + Node) |
| **Redis as Pub/Sub relay only (never storage)** | Redis outage never loses data; automatic state-vector re-sync on reconnect | Single Redis instance pauses cross-node live updates during outage |
| **Postgres `ai_applied_jobs` idempotency table** | Eliminates duplicate AI application across concurrent sync servers | One lightweight PK insert per AI job |
| **Field-level LWW registers** | Move + recolor merges cleanly | Two users typing simultaneously inside the *exact same* text string pick one winner (character-level `Y.Text` would solve this next) |
| **Bearer JWT + `X-Internal-Key` + `404` anti-enumeration** | Strict server-side RBAC, hidden `/internal/*` behind nginx, role re-checked every 30 s | WebSocket token travels in query string (treat proxy access logs as sensitive) |
| **Offline deterministic AI engine** | Zero paid keys required; evaluates live anywhere | Rule/keyword based, clearly disclosed in UI; real LLM adapters require env keys |

---

## 5. What We Would Build Next
1. Character-level `Y.Text` merging inside sticky notes so simultaneous typists blend seamlessly.
2. Redis Sentinel/Cluster and managed Postgres failover for zero-SPOF enterprise availability.
3. Live OpenTelemetry distributed tracing across `web -> nginx -> api -> sync -> worker`.
4. Vector text layers in exported PDFs and custom user-saved board templates.

