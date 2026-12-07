# CodeScry AI — Phased Implementation Plan

> **Created:** 2026-12-07  
> **Companion Audit:** See [`PROGRESS.md`](./PROGRESS.md) for the full file-by-file audit findings.

---

## 0. Architectural Decisions Required Before Phase 1

Before refactoring backend routes and auth, lock in these two decisions so we eliminate duplication cleanly:

1. **Single Backend Source of Truth**
   - **Recommended Option A (Clean 3-Tier Monorepo):** Keep `apps/api` (Express + Mongoose) as the single backend for Auth, Users, Reviews, and AI orchestration; remove duplicated Mongoose models and `/api/{auth,reviews}/*` handlers from `apps/web/app/api`, keeping Next.js purely as the frontend (plus optional thin BFF cookie proxy).
   - **Option B (Next.js Full-Stack + Python AI):** Consolidate Auth + Reviews into `apps/web/app/api/*` (porting `apps/api`'s Zod validation and AI orchestration) and retire `apps/api`.
   - *The plan below assumes **Option A** as the recommended default, with notes where Option B differs.*

2. **Single Auth Strategy**
   - **Recommended:** Use `HttpOnly`, `Secure`, `SameSite=Lax` cookies (either via NextAuth v5 cleanly wired to `apps/api` or via custom JWT cookie issued by a Next.js BFF route) and remove `localStorage` JWT storage (`utils/auth-storage.ts`) to eliminate XSS token theft.
   - If keeping custom Bearer JWTs short-term, remove unused NextAuth v5 (`apps/web/auth.ts`, `app/api/auth/[...nextauth]/route.ts`, `SessionProvider`) immediately.

---

## Phase 0: Unblock Builds, Dependencies & Critical Safety Fixes

**Goal:** Every app installs, typechecks, lints, and builds cleanly; critical CORS/Docker/timeout blockers are eliminated.

### Tasks
1. **Fix workspace dependencies & build scripts**
   - Run `npm install` at repo root (`c:\codescry-ai`) so `apps/web` and `apps/api` resolve all dependencies (including `axios` and `eslint`).
   - In `apps/api/package.json`: align `@types/express` to `^4.17.21` (matching `express@^4.21.2`) and add `"typecheck": "tsc --noEmit"`.
   - In `apps/ai-service/requirements.txt`: remove unused `requests` and `langchain`; either add `langchain-openai` or remove the deprecated OpenAI branch in `app/services/llm_review_analyzer.py`; create `requirements-dev.txt` with `pytest` and `pytest-asyncio`.
2. **Fix Next.js App Router build blocker**
   - Extract `WaxSealBadge` from `apps/web/app/(app)/dashboard/page.tsx:282-309` into `apps/web/components/reviews/WaxSealBadge.tsx` and update imports in `dashboard/page.tsx` and `reviews/page.tsx`.
   - Delete the empty 0-byte file `apps/web/app/(app)/reviews/CodeEditor.tsx`.
3. **Fix critical CORS vulnerability in `apps/api`**
   - In `apps/api/src/app.ts:24-35`: change the `else` branch from `callback(null, true)` to `callback(new Error("Not allowed by CORS"))` and ensure `CORS_ORIGINS` is env-configurable.
4. **Fix AI proxy timeout & broken URLs in `apps/web`**
   - In `apps/web/services/review.service.ts:16-17,76,106,130,154`: normalize base URLs so default local routes hit `/api/ai/review-code` and `/api/ai/agent/review-pr` without double `/api/ai/api/...`.
   - In `apps/web/app/api/ai/**/route.ts`: raise `AbortController` timeout from `2000ms` to `60000ms` (or `90000ms` for LangGraph PR runs) and disable silent mock fallbacks when `NODE_ENV === "production"`.
5. **Fix `ai-service` Dockerfile & repo hygiene**
   - In `apps/ai-service/Dockerfile`: set `ENV CHECKPOINT_DB_PATH=/app/data/review_checkpoints.db` so `appuser` writes to `/app/data`.
   - Remove stray `apps/ai-service/review_checkpoints.db-shm` and `review_checkpoints.db-wal`.
   - Update `.gitignore` files to ignore `*.db-shm`, `*.db-wal`, `*.db-journal`, and `apps/api/dist`.
   - Add `.env.example` to `apps/api` and `apps/web`.

### Verification Gate
- `npm --prefix apps/api run build` and `tsc --noEmit` exit `0`.
- `npm --prefix apps/web run lint` and `npm --prefix apps/web run build` exit `0`.
- `docker build apps/ai-service` succeeds and container boots without SQLite permission errors.

---

## Phase 1: Unify Backend, Auth & Security Hardening

**Goal:** Eliminate split-brain backend/auth duplication and close all P1 security vulnerabilities.

### Tasks
1. **Unify Backend API (`apps/api` as single source of truth)**
   - Extend `apps/api/src/models/Review.model.ts` to support agentic PR fields (`threadId`, `severityLevel`, `prMetadata`, and statuses `pending_approval`, `approved`, `rejected`, `revised`) so there is one unified `Review` schema.
   - Add authenticated proxy/orchestration endpoints in `apps/api/src/routes/review.routes.ts` for:
     - `POST /api/reviews` (direct structured code review → calls `ai-service /api/review-code` and persists result)
     - `POST /api/reviews/pr` (starts LangGraph PR review via `ai-service /api/agent/review-pr` and persists a `Review` linked by `threadId`)
     - `GET /api/reviews/:id/agent-state` and `POST /api/reviews/:id/agent-resume` (enforces ownership via `{ _id, userId }` before calling `ai-service`, and syncs final status back to MongoDB)
   - Remove duplicated Mongoose models (`apps/web/models/*`), `apps/web/lib/db.ts`, `apps/web/lib/agent-memory.ts`, and duplicated `/api/{auth,reviews,ai}/*` handlers from `apps/web` (or convert to thin cookie-forwarding BFF routes if using `HttpOnly` cookies).
2. **Unify & Harden Auth**
   - Remove hardcoded JWT secret fallbacks everywhere (`apps/web/auth.ts`, `apps/web/app/api/reviews/**`); fail fast at server startup if `JWT_SECRET` or `MONGO_URI` is missing.
   - Standardize on one auth mechanism (recommended: `HttpOnly` cookie session) and delete dead NextAuth or `localStorage` auth code.
   - Fix `apps/web/components/auth/AuthGuard.tsx:55-60` so network/fetch failures show a retryable error state instead of granting `"authenticated"` access.
3. **Service-to-Service Auth & Rate Limiting**
   - Add an `X-Internal-API-Key` (shared `AI_SERVICE_API_KEY` env var) dependency in `apps/ai-service/app/api/routes/{review,agent}.py` and send it from `apps/api/src/services/ai.service.ts`.
   - Add `express-rate-limit` in `apps/api` (strict limits on `/api/auth/login` & `/register`; per-user limits on AI review creation).
   - Validate `owner` and `repo` against `^[A-Za-z0-9_.-]+$` in `apps/ai-service/app/api/routes/agent.py` and `github_service.py` to prevent GitHub API path injection.
   - Sanitize all 500/502 error responses across `ai-service` and `api` (log full details server-side, return safe messages to clients).

### Verification Gate
- Unauthenticated requests to any review or AI endpoint return `401`.
- Direct calls to `ai-service` without `X-Internal-API-Key` return `401`/`403`.
- Invalid `owner`/`repo` values like `../admin` return `422`.

---

## Phase 2: Complete Core End-to-End Review & Agentic PR Workflow

**Goal:** Make both Direct Code Review and Autonomous GitHub PR Review work end-to-end with real RAG, working revision loops, and full DB persistence.

### Tasks
1. **Persist all reviews from `/reviews/new`**
   - Update `apps/web/app/(app)/reviews/new/page.tsx` so:
     - Submitting Tab 2 (Direct Code) calls `POST /api/reviews`, persists to MongoDB, and navigates to `/reviews/[id]` (or displays live results with a direct link to the saved dossier).
     - Submitting Tab 1 (GitHub PR) calls `POST /api/reviews/pr`, persists the `Review` with `threadId` and `status: "pending_approval"`, and routes cleanly to `/reviews/[id]`.
2. **Wire RAG & Human Feedback into LangGraph (`apps/ai-service/app/agents/agent_graph.py`)**
   - Pass `retrieved_rules` from `rag_service.retrieve_relevant_practices()` into `analyze_code_structured()` prompt context so retrieved best practices actually guide the LLM review.
   - On `"revise"`, pass `human_decision["feedback"]` and the prior review summary into `evaluate_node` so re-evaluation actually addresses reviewer feedback.
   - Fix `resume_pr_review_run()` (`agent_graph.py:316-331`) and `routes/agent.py:103-134`:
     - Verify `thread_id` exists and is currently interrupted; return `404` if missing and `409` if already completed.
     - Return accurate `status` (`"pending_approval"` when re-interrupted after `"revise"`) and accurate status message.
     - Handle `revision_cycle_count >= 3` explicitly (return clear max-revisions message/status instead of silently ending with `github_action_result=None`).
   - Guard `None` on `severity_level` (`agent_graph.py:160,173`).
3. **Gate Mock Fallbacks & Support Inline GitHub Comments**
   - In `github_service.py` and `agent_graph.py`: only allow synthetic/mock diffs or fallback reviews when `ENVIRONMENT=development` and `ALLOW_MOCK_FALLBACK=true`; otherwise surface actionable errors (`AgentState.error`).
   - Wire `IssueCard.tsx` "Raise as comment" endorsements into the approval payload so endorsed issues can be posted as inline GitHub PR review comments (`post_github_review(..., comments=...)`), or remove the toggle if out of scope for v1.

### Verification Gate
- Creating a Direct Code Review persists to MongoDB, appears in `/dashboard` and `/reviews`, and renders accurately on `/reviews/[id]`.
- Starting a PR review pauses at `pending_approval`, supports `"revise"` with feedback (producing an updated review), and `"approved"`/`"rejected"` transitions to terminal status and updates the DB record.

---

## Phase 3: UI/UX Fixes, Review Dossier Accuracy & Settings Persistence

**Goal:** Eliminate every mocked UI control, fake metric, and layout/state bug in `apps/web`.

### Tasks
1. **Real Settings Persistence (`apps/web/app/(app)/settings/page.tsx`)**
   - Add `PATCH /api/auth/me` (or `/api/users/me`) in `apps/api` to update user `name` and review preferences (`defaultReviewMode`, `strictMode`, `autoPostComments`, etc. stored on `UserModel`).
   - Wire `settings/page.tsx` form and controlled checkboxes to this endpoint and update cached user state on save.
2. **Fix Review Dossier (`apps/web/app/(app)/reviews/[id]/page.tsx`)**
   - Parse unified diffs into actual per-file hunks with real addition (`+`) and deletion (`-`) counts; clicking a file in the manifest switches the displayed diff hunk.
   - Derive `currentStatus` from `agentState?.status || review?.status || "pending"` (never hardcode `"completed"`).
   - Replace nested `<main>` (`L356`) with `<section>` to fix HTML landmark validity.
3. **Fix Component Bugs & Polish**
   - `ApprovalPanel.tsx`: sync `status` and `actionResult` with prop changes via controlled props (or `useEffect`), and remove local-only "Reopen Decision" reset unless backed by an API action.
   - `AppSidebar.tsx:58-60`: fix active route matching so `/reviews/new` only highlights "New Review" (not "Review History").
   - `Navbar.tsx:26`: fix `#features` link to point to an existing section (`#concept` or `#ledger`).
   - `WaxSealBadge.tsx`: map `"completed"` to `"Reviewed"` (or score-based badge) instead of `"Approved"`, and `"failed"` to `"Failed"`.
   - `CodeBlock.tsx:53-54`: add an explicit `isDiff?: boolean` prop so `+`/`-` diff highlighting only applies to actual diffs (and ignores `+++`/`---` headers).
   - Fix pluralization (`count === 1 ? "" : "s"`) and align `AuthGuard.tsx` loading spinner with the Red Pen dark theme.
   - Add Next.js `error.tsx` and `not-found.tsx` boundaries under `app/(app)/`.

### Verification Gate
- Updating settings persists across page refreshes.
- Multi-file diffs show accurate per-file stats and switch cleanly on click.
- No console errors, hydration warnings, or duplicate active nav states.

---

## Phase 4: Production Reliability, Concurrency & Observability

**Goal:** Make `apps/api` and `apps/ai-service` safe under concurrent load and observable in production.

### Tasks
1. **`apps/ai-service` Async & Lifecycle Refactor**
   - Move Qdrant initialization, SQLite/Postgres checkpointer setup, `genai.Client`, and `httpx.AsyncClient` into a FastAPI `lifespan` context manager (eliminate import-time side effects and per-request client instantiation).
   - Switch LangGraph checkpointer from shared sync `sqlite3.connect(..., check_same_thread=False)` to `AsyncSqliteSaver` (local/single-node) or `AsyncPostgresSaver` (production multi-replica).
   - Add explicit timeouts on Gemini and GitHub HTTP calls, make CORS origins env-configurable (`CORS_ORIGINS`), and add real dependency checks (Qdrant + checkpointer DB) to `GET /health`.
   - Replace `_deterministic_hash_vector` fallback with an explicit configuration error in production (or a lightweight local embedding model in dev).
2. **`apps/api` Reliability & Data Integrity**
   - Truncate/validate auto-generated review titles to `<= 120` chars (`review.controller.ts:36-37`).
   - Validate `ai-service` responses with Zod and pass `{ runValidators: true }` to `ReviewModel.findByIdAndUpdate` (`review.controller.ts:65-81`).
   - Fix `authMiddleware` (`auth.middleware.ts:69-74`) to distinguish JWT errors (`401`) from DB/config errors (`500`).
   - Handle Mongo `E11000` (`409`) in `registerController`, and handle malformed JSON (`400`) + oversized payloads (`413`) + `res.headersSent` in `error.middleware.ts`.
   - Return HTTP `503` from `GET /api/health` when MongoDB is disconnected.
   - Add pagination (`page`, `limit`), search, and `codeType`/`status` filtering to `GET /api/reviews`.
   - Remove duplicate/redundant indexes in `User.model.ts` and `Review.model.ts`.
   - Add graceful shutdown (`SIGINT`/`SIGTERM`), MongoDB connection timeouts, and structured logging (`pino`).

### Verification Gate
- Concurrent requests to `/api/agent/review-pr` do not trigger `sqlite3.OperationalError: database is locked`.
- Disconnecting MongoDB causes `GET /api/health` to return `503`.
- Sending malformed JSON to `apps/api` returns `400`, not `500`.

---

## Phase 5: Automated Testing, CI & Deployment Readiness

**Goal:** Establish automated regression protection across all 3 services and document local/production setup.

### Tasks
1. **`apps/ai-service` Test Suite (`pytest`)**
   - Isolate LangGraph checkpoint tests using `tmp_path` SQLite DB (never touch repo `review_checkpoints.db`).
   - Add mocked unit tests for: Gemini structured output + retry loop, `POST /api/reviews/analyze` (`local` & `llm`), GitHub HTTP success/error paths (`respx`/`unittest.mock`), and all agent branches (`approved`, `rejected`, `revise` + max cycles, `404`/`409`/`422`).
2. **`apps/api` Test Suite (`vitest` + `supertest`)**
   - Add integration tests for auth (`register`, `login`, duplicate `409`, `me`, invalid JWT `401`), review CRUD & cross-user ownership isolation (`404`), Zod validation (`400`), and `ai-service` failure (`502` with `status: "failed"`).
   - Add `lint`, `typecheck`, and `test` scripts to `apps/api/package.json`.
3. **`apps/web` E2E & Verification**
   - Add Playwright smoke tests covering login/register, creating & viewing a direct code review, and reviewing/approving a PR dossier.
4. **CI & Documentation**
   - Add `.github/workflows/ci.yml` running lint, typecheck, build, and tests for `web`, `api`, and `ai-service`.
   - Update root `README.md` with architecture diagram, env var matrix, and single-command local dev instructions.

### Verification Gate
- All unit, integration, and E2E test suites pass in CI on every push/PR.
