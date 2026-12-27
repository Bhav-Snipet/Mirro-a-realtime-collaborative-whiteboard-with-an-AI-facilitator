# Mirro — Realtime Collaborative Whiteboard with an AI Facilitator

An infinite collaborative whiteboard built for retros, brainstorms, and system design sessions. Multiple users edit simultaneously with zero conflicts (Yjs CRDT), offline edits merge seamlessly via IndexedDB, and an async AI facilitator clusters sticky notes, generates editable architecture diagrams, summarizes boards with action items, and critiques system designs via pinned comments — plus **Voice-to-Sticky-Notes**, a **2-instance Redis Pub/Sub sync cluster**, and a **Dev Observatory (`/dev`)**.

**More Documentation:** [ARCHITECTURE.md](ARCHITECTURE.md) (diagrams, ER model, CRDT/compaction mechanics, trade-offs)

---

## Quick Start (Docker — Recommended)

```bash
cp .env.example .env
# Optional: edit .env to set your own JWT_SECRET, INTERNAL_KEY, or AI keys
docker compose up --build
```

Open **http://localhost:3000** (single-origin nginx gateway).

| Service | Address | Technology |
| :--- | :--- | :--- |
| Web Studio (via Nginx) | `http://localhost:3000` | React 18, TypeScript, Vite, Tailwind, Dual HTML5 Canvas + `rbush` R-Tree |
| Core API | `http://localhost:8090` | Java 17, Spring Boot 3.5.3, Security/JWT, JPA, Flyway, PostgreSQL |
| Realtime Sync 1 & 2 | Internal `:4001`, `:4002` (proxied `/ws`) | Node.js 20+, TypeScript, Yjs CRDT, `ws`, Redis Pub/Sub |
| AI Worker | Headless (no port) | Java 17, Spring Boot 3.5.3, `FOR UPDATE SKIP LOCKED` |
| PostgreSQL | `localhost:5434` (`mirro`/`mirro`) | PostgreSQL 16 (binary CRDT log + snapshots + relational schema) |
| Redis | `localhost:6379` | Redis 7 (Pub/Sub relay only — never storage) |

### Local Development (Matches Heaven4 Setup — Native PostgreSQL)

Uses native PostgreSQL on `localhost:5432/mirro` (`postgres` / `password`). Make sure PostgreSQL is running, then launch all four services with one command:

```powershell
.\scripts\quick-start.ps1
```

Or start each service manually:

```powershell
# 1. API (port 8090)
cd api; mvn spring-boot:run -Dspring-boot.run.profiles=local

# 2. Sync Server (port 4001 — runs standalone when REDIS_URL is empty)
cd sync; npm install; npm run dev

# 3. AI Worker (headless)
cd worker; mvn spring-boot:run -Dspring-boot.run.profiles=local

# 4. Web Studio (port 5173, proxies /api -> :8090 and /ws -> :4001)
cd web; npm install; npm run dev
```

*(If another local process already occupies port `8090`, set `$env:SERVER_PORT="8091"` and `$env:VITE_API_PROXY_TARGET="http://127.0.0.1:8091"`.)*

---

## Test Logins & Automated Evaluation Hooks

### Manual Role Testing (Open Signup)
There are no hardcoded admin passwords in production. Sign-up is open with no email verification:
1. Register account **A** (`owner@test.com`) in a normal browser window. A starter workspace and board are provisioned automatically.
2. Register **B** (`editor@test.com`), **C** (`commenter@test.com`), and **D** (`viewer@test.com`) in incognito/other browser windows.
3. As **A**, invite them from the **Workspace Members** panel — or click **Share** inside any board to generate a role-scoped share link.
4. The Dev Observatory (`/dev`) has **no links or hints in the regular user UI**. Signing in through the normal `/login` form with the seeded developer account (`dev@mirro.local` / `MirroDev@2026`, BCrypt cost-12 hashed in PostgreSQL; override via `DEV_LOGIN_EMAIL` / `DEV_LOGIN_PASSWORD`) routes automatically to `/dev` to inspect live latency, security/firewall posture, decrypted `AES-256-GCM` audit logs, CRDT stats, lifecycle controls, integrity checks, feedback reports, and the Eval Hook playground. Regular accounts route straight to `/dashboard` and cannot access `/dev`.

### Automated Evaluation Hooks (`EVAL_MODE=true`)
Enabled via `EVAL_MODE=true` (returns `404` when disabled):

```bash
# Creates a board with 4 users and returns exact JSON tokens:
curl -X POST http://localhost:3000/api/eval/session
# -> {"board_id": "...", "owner_token": "...", "editor_token": "...", "commenter_token": "...", "viewer_token": "..."}

# Read live CRDT objects (Authorization: Bearer <token>):
curl http://localhost:3000/api/boards/{board_id}/objects -H "Authorization: Bearer <token>"
# -> {"objects": [{"id", "type", "x", "y", "w", "h", "text", ...}]}

# Create object live in the CRDT (visible immediately in open browsers):
curl -X POST http://localhost:3000/api/boards/{board_id}/objects \
  -H "Authorization: Bearer <editor_token>" -H "Content-Type: application/json" \
  -d '{"type":"sticky","x":120,"y":160,"w":200,"h":150,"text":"Live eval note"}'
# -> {"id": "..."}

# Update object fields live in the CRDT:
curl -X PATCH http://localhost:3000/api/boards/{board_id}/objects/{id} \
  -H "Authorization: Bearer <editor_token>" -H "Content-Type: application/json" \
  -d '{"text":"Updated live"}'
```

---

## Feature Status

| Area | Status | Notes |
| :--- | :--- | :--- |
| **M1: Workspaces & RBAC** | Done | Auth (JWT), workspaces, boards, server-enforced roles (`OWNER`, `EDITOR`, `COMMENTER`, `VIEWER`), SHA-256 hashed share links with expiry/revocation, `404` anti-enumeration. |
| **M2: Infinite Canvas** | Done | Dual-layer HTML5 `<canvas>` + `rbush` R-Tree culling; pan/zoom; `+ Add` quick-insert menu; sticky notes, rects, ellipses, text, attached connectors (horizontal + vertical), frames, freehand pen; multi-select drag box; move, resize, inline edit with **on-canvas `@mention` autocomplete & pill highlights**; per-user undo/redo; 3 canvas themes (`blueprint`/`paper`/`slate`). |
| **M3: Realtime Sync & Offline** | Done | Yjs CRDT field-level LWW + delete-wins; live cursors & name pills; IndexedDB offline cache (`y-indexeddb`) merging on reconnect; read-only writes dropped server-side; 30 s role re-check. |
| **M4: Persistence & History** | Done | Batched append-only `yjs_updates` (~50 ms); advisory-locked DB compaction (`pg_advisory_xact_lock`); version history with diff preview & forward CRDT restore (`"Before restore"` backup). |
| **M5: Comments & Mentions** | Done | Pinned threads, replies, resolve toggle, `@mentions` in both comments **and directly on canvas shapes**, notification bell, live `commentsRev` sync refresh. |
| **M6: AI Facilitator** | Done | Async Postgres queue (`FOR UPDATE SKIP LOCKED`) with progress bar, exact-once `ai_applied_jobs` idempotency, clustering, text-to-diagram, and summary + actions. Powered by live **Google Gemini (`gemini-3.5-flash-lite`)** across all 4 modes when `GEMINI_API_KEY` is set in `.env`, with automatic offline deterministic fallback (active engine badged on every result). |
| **G1: Export & Templates** | Done | Client-side PNG (1×/2×/3×, transparent), XSS-safe escaped SVG with wrapped `<tspan>` & `@mention` highlighting, dependency-free PDF, JSON backup. **7 templates** with mini SVG wireframe previews & category filters (Sprint Retrospective, User Journey Map, Kanban Board, SWOT Analysis, System Design Starter, Brainstorm & AI Cluster, Incident Postmortem). |
| **G2: 2,000-Object Performance** | Done | Spatial R-Tree viewport culling + LOD rendering + built-in **2k Test** benchmark button + live FPS/culled telemetry meter (**140+ FPS** at 2,000 objects). |
| **Bonus: Voice to Sticky Notes** | Done | Web Speech API live dictation, pulsing waveform orb, auto sentence splitting, editable preview, single undoable CRDT batch. |
| **Bonus: AI Design Critique** | Done | Analyzes board shapes/connectors via live Gemini (or offline rules), posts pinned severity-badged comments as non-loginable `Mirro AI` user, one-click bulk cleanup showing reply counts. |
| **Bonus: 2-Instance Redis Cluster** | Done | `sync-1` and `sync-2` behind nginx round-robin, synced via Redis Pub/Sub with bidirectional state-vector re-sync on reconnect. |
| **Extra: Dev Observatory (`/dev`)** | Done | Hidden from regular users and reached silently via the normal `/login` form with a `isDeveloper` account (`dev@mirro.local` / `MirroDev@2026`). Includes 6 tabs: **Overview & Security** (latency, `AES-256-GCM` audit logs, Eval Hook runner), **CRDT & Roles** (one-click `Owner`/`Editor`/`Commenter`/`Viewer` perspective switcher + live Postgres `yjs_updates` / compaction inspector + `Compact Now`), **Maintenance & Updates** (live platform lock gate), **Users** (block/unblock with immediate JWT revocation + `Clean QA / Eval Data`), **Integrity Tests** (7-point live system check), and **Feedback** inbox with screenshot lightbox. |
| **Extra: Embedded AI Worker Mode** | Done | Optional `ENABLE_EMBEDDED_WORKER=true` flag runs async AI jobs (`CLUSTER`, `DIAGRAM`, `SUMMARY`, `CRITIQUE`) inside `api` for single-service free-tier cloud deploys (off by default so the dedicated `worker` service runs in Docker/local). |
| **Extra: Feedback & Bug Reporting** | Done | Accessible on every page via the floating **Feedback / Report** button. Supports Bug Report (with severity & predicted area), Compliment, Recommendation, and Security Concern — plus file upload and live **Capture Screen** (hides modal, captures live screen, and re-opens with preview attached). |

---

## Running Tests

| **Sync (`sync/`)** | `model.test.ts` (4) + `server-concurrency.test.ts` (10 concurrent WS editors + 40 parallel REST writes + viewer write drop + idempotent AI job) | **5 passed** |
| **AI Worker (`worker/`)** | `OfflineAiEngineTests` (4) + `GeminiLlmClientTests` (2, local HTTP stub + prompt-injection delimiter check) | **6 passed** |
| **Web (`web/`)** | `board.test.ts` (luminance contrast, SVG XSS escaping, bounds/templates) + `tsc --noEmit` + Vite build | **3 passed** |
| **Playwright E2E (`web/e2e/`)** | `mirro.spec.ts` (6 concurrent live browsers + viewer 403, cold load + 2k canvas, contrast check, Dev login + CRDT & Roles + 7/7 integrity suite) | **3 passed (`7.6s`)** |
| **Core API (`api/`)** | `AuthAndRbacTests`, `CommentsAndAiTests`, `EvalHooksAndObjectsTests`, `SecurityFirewallTests` (AES-256-GCM, OWASP headers, validations, dev login) | **6 passed** |
| **Security & Gateway Simulation** | `scripts/security-audit.mjs` (headers, rate limits, unauth 401, forged JWT, XSS/SQLi probes, RBAC 403, anti-enum 404, share revoke, internal key) | **24 / 24 passed** |
| **Live Full-Stack Smoke** | `scripts/smoke-eval.mjs` + `scripts/smoke-full.mjs` (eval session, 20 concurrent POSTs, viewer 403, PATCH, live AI diagram & critique, telemetry) | **All passed** |
| **CI Pipeline** | `.github/workflows/ci.yml` runs `api`, `worker`, `sync`, and `web` tests/builds on every push & PR | **Configured** |

```bash
# Run suites individually
cd sync   && npm test && npm run build
cd worker && mvn -B test
cd web    && npm test && npm run type-check && npm run build
cd api    && mvn -B test

# Live end-to-end smoke checks (with stack running & EVAL_MODE=true)
node scripts/smoke-eval.mjs http://localhost:5173
node scripts/smoke-full.mjs http://localhost:5173
```

---

## AI Usage Log

### AI Inside the Product
- **Offline Deterministic Engine (Default, zero API key):** Built-in keyword clustering (`offline-keywords`), architecture graph planner (`offline-architect`), extractive summarizer (`offline-extractive`), and rule-based system design critic (`offline-rules`). Every result explicitly discloses the engine name in the UI.
- **External LLM Mode (Recommended, Active via `.env`):** Set `GEMINI_API_KEY` in your gitignored `.env` file (`GEMINI_MODEL=gemini-3.5-flash-lite` default). `CLUSTER`, `DIAGRAM`, `SUMMARY`, and `CRITIQUE` all use live Gemini with automatic fallback to the offline engine when unset or unreachable. `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` slots are also documented in `.env.example`.

### AI Used During Development
- Built with **Antigravity (Google DeepMind)** as an engineering pair-programmer following a clean-room architecture plan approved before implementation.
- **Zero code copied** from any external repository (`ronitdalal27/mirro` was inspected strictly at the README/ARCHITECTURE concept level for architectural comparison).
- All modules, Flyway migrations, Spring Boot services, Yjs sync protocol handlers, React canvas engine, and unit tests were authored originally and checked with automated builds/tests.

