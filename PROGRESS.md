# CodeScry AI — Full Codebase Audit & Progress Report

> **Audit Date:** 2026-12-07  
> **Repository:** `c:\codescry-ai` (Monorepo: `apps/web`, `apps/api`, `apps/ai-service`)  
> **Companion Plan:** See [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) for the phased remediation roadmap.

---

## 1. Executive Summary & Progress Scorecard

CodeScry AI has a strong visual foundation (editorial "Red Pen" dark UI in Next.js 16), a working FastAPI + Gemini + LangGraph agentic review service, and an Express/TypeScript API skeleton. However, the repository currently suffers from a **split-brain architecture** (duplicated auth, Mongoose models, and review routes across `apps/web` and `apps/api`), **silent mock fallbacks** (including a 2-second proxy timeout that aborts real LLM calls), **disconnected persistence** (reviews created in `/reviews/new` are never saved to MongoDB), and **critical security/build blockers**.

| Subsystem | Status | Est. Readiness | Primary Blockers |
| :--- | :---: | :---: | :--- |
| **`apps/web` (Next.js 16)** | In Progress | ~60% | Build-breaking named export in `dashboard/page.tsx`; 2s AI proxy timeout; `/reviews/new` never saves to DB; duplicated API routes & dual auth |
| **`apps/api` (Express + TS)** | Partial / Broken Build | ~55% | CORS allows all origins with credentials; missing `axios` in `node_modules` breaks `tsc`; zero tests; no rate limiting |
| **`apps/ai-service` (FastAPI + LangGraph)** | Functional MVP | ~65% | RAG rules & revision feedback never passed to LLM; broken `"revise"` loop; SQLite thread-safety & Dockerfile permission bug; no endpoint auth |
| **Security & Auth** | Needs Hardening | ~35% | Unauthenticated `/api/ai/*` endpoints; hardcoded fallback JWT secrets; open CORS; JWT in `localStorage`; NextAuth v5 half-wired |
| **Testing, CI & DevOps** | Minimal | ~15% | 0 tests in `web`/`api`; 5 happy-path tests in `ai-service` (no mocks, no DB isolation); missing `.env.example` in `web`/`api`; stray SQLite WAL/SHM files |

---

## 2. Verified Environment & Build Health

- **Root / Workspace dependencies**: Installed cleanly via root `npm install` (`507` packages).
- **`apps/api` typecheck & build**: **PASSING** (`npm run typecheck` and `npm run build` exit `0`).
- **`apps/web` lint, typecheck & build**: **PASSING** (`npm run lint` 0 errors, `npx tsc --noEmit` 0 errors, `npm run build` exits `0` across all 16 routes).
- **`apps/ai-service` tests**: No local `.venv` present yet; `requirements.txt` cleaned up and `requirements-dev.txt` added with `pytest` + `pytest-asyncio`.

---

## 3. Architectural Snapshot (Key Structural Mismatches)

1. **Split-Brain Backend (`apps/web/app/api/*` vs `apps/api/src/*`)**
   - Both apps define their own MongoDB connection, `User` and `Review` Mongoose models, JWT helpers, and `/api/auth/*` + `/api/reviews/*` routes.
   - `apps/api` `POST /api/reviews` creates a `"pending"` review and calls `ai-service` (`/api/reviews/analyze`), whereas `apps/web` `POST /api/reviews` **never invokes AI** and inserts placeholder defaults (`score: 85`).
   - `apps/web/models/Review.ts` has `threadId`, `severity_level`, and agent statuses (`pending_approval`, `approved`, `rejected`) that `apps/api/src/models/Review.model.ts` does not have.
2. **Dual Auth Systems**
   - NextAuth v5 (`apps/web/auth.ts`, `app/api/auth/[...nextauth]/route.ts`, `AuthProvider` `SessionProvider`) is installed and mounted, but `login`, `register`, `AuthGuard`, and all API routes exclusively use **custom JWTs stored in `localStorage`**.
3. **Broken AI Proxy & URL Routing**
   - `apps/web/services/review.service.ts` defaults `AI_SERVICE_BASE_URL` to `"/api/ai"` and appends `/api/...`, producing `/api/ai/api/review-code` (a guaranteed 404 before falling back).
   - Every Next.js proxy route under `apps/web/app/api/ai/*` uses an `AbortController` with a **2000ms timeout**, killing real Gemini/LangGraph calls and silently serving hardcoded mock data.

---

## 4. What Is Done

### `apps/web` (Next.js 16 + React 19 + Tailwind CSS v4)
- [x] **Landing Page (`app/page.tsx`)**: Editorial dark "Red Pen" landing page with Navbar, hero ledger preview, principles, workflow steps, and footer.
- [x] **Auth Pages (`app/(auth)/login/page.tsx`, `register/page.tsx`)**: Working email/password login and registration forms connected to `/api/auth/*` with `bcryptjs` (cost 12) and JWT token issuance.
- [x] **Authenticated Shell (`app/(app)/layout.tsx`, `AppSidebar.tsx`, `AuthGuard.tsx`, `LogoutButton.tsx`)**: Responsive desktop sidebar + mobile header layout with client-side route protection.
- [x] **Dashboard (`app/(app)/dashboard/page.tsx`)**: Summary stats cards and recent reviews table backed by `GET /api/reviews`.
- [x] **Review History (`app/(app)/reviews/page.tsx`)**: Searchable, filterable list of user reviews with delete support.
- [x] **New Review Workspace (`app/(app)/reviews/new/page.tsx`)**: Two-tab UI for Autonomous GitHub PR Review and Direct File/Snippet Review with CodeMirror editor (`components/reviews/CodeEditor.tsx`).
- [x] **Review Dossier (`app/(app)/reviews/[id]/page.tsx`)**: 3-column review interface (Manifest, Diff/Improved Code via `CodeBlock.tsx`, Margin Notes via `IssueCard.tsx`) plus `AgentWorkflowTracker.tsx` and `ApprovalPanel.tsx` for human-in-the-loop decisions.
- [x] **Shared TypeScript Contracts (`types/auth.ts`, `types/review.ts`)**: Well-structured interfaces aligned with Pydantic and LangGraph state models.

### `apps/api` (Express + TypeScript + Mongoose)
- [x] **Modular Express Structure**: Clean separation across `routes/`, `controllers/`, `middlewares/`, `models/`, `services/`, `validations/`, and `utils/`.
- [x] **Auth Endpoints (`/api/auth/register`, `/login`, `/me`)**: Zod-validated registration/login with `bcryptjs` password hashing and JWT verification middleware (`authMiddleware`).
- [x] **Review CRUD (`/api/reviews`, `/api/reviews/:id`)**: Authenticated create (triggers `ai-service`), list, get-by-id, and delete with per-user ownership checks (`{ _id, userId }`).
- [x] **Base Middleware & Health**: `helmet`, `morgan`, `1mb` JSON limit, `404` handler, error middleware, and `GET /api/health`.

### `apps/ai-service` (Python FastAPI + Gemini + LangGraph + Qdrant)
- [x] **FastAPI Service & Config (`app/main.py`, `app/core/config.py`)**: Modular router setup, Pydantic v2 settings, and multi-stage non-root `Dockerfile`.
- [x] **Structured Code Review (`POST /api/review-code`)**: Gemini `google-genai` structured output (`response_schema=CodeReviewStructuredResponse`) with 1 validation retry and deterministic rule-based fallback.
- [x] **Legacy Express Review Endpoint (`POST /api/reviews/analyze`)**: Supports `local` deterministic analyzer (`review_analyzer.py`) and LLM analyzer (`llm_review_analyzer.py`).
- [x] **Agentic PR Review Workflow (`app/agents/agent_graph.py`, `app/api/routes/agent.py`)**: LangGraph state machine (`evaluate → pause_for_approval → act_or_route`) with `SqliteSaver` checkpointing, `interrupt()`, and `Command(resume=...)` endpoints (`POST /api/agent/review-pr`, `GET .../state`, `POST .../resume`).
- [x] **RAG & GitHub Scaffolding (`rag_service.py`, `github_service.py`)**: Qdrant collection seeded with 7 best-practice rules, Gemini embedding client, and GitHub REST v3 PR diff fetcher + review poster.
- [x] **Baseline Tests (`tests/test_agentic_review.py`)**: 5 happy-path smoke tests covering Pydantic schemas, structured analyzer, RAG retrieval, `/api/review-code`, and approve lifecycle.

---

## 5. What Is Remaining (Prioritized Bugs, Gaps & Missing Features)

### P0 — Critical Blockers (Fix Immediately)
- [x] **Fix `apps/web` Next.js build blocker**: Moved `WaxSealBadge` out of `apps/web/app/(app)/dashboard/page.tsx` into `apps/web/components/reviews/WaxSealBadge.tsx`, deleted empty `app/(app)/reviews/CodeEditor.tsx`, and fixed all 7 ESLint errors (`next build` + `eslint` now pass).
- [x] **Fix `apps/api` CORS vulnerability**: Updated `apps/api/src/app.ts` to reject disallowed origins and support `CORS_ORIGINS`.
- [x] **Fix `apps/api` build & dependencies**: Reinstalled workspace dependencies, aligned `@types/express` to `^4.17.21`, added `typecheck` script, and typed Zod transforms in `auth.validation.ts` (`tsc --noEmit` + `tsc` now pass).
- [x] **Fix 2-second AI proxy timeout**: Raised timeouts to 60s–90s across all 4 routes under `apps/web/app/api/ai/**/route.ts` and disabled silent mock fallbacks in production.
- [x] **Fix broken AI URL construction**: Normalized base URLs in `apps/web/services/review.service.ts` so default local routes no longer produce `/api/ai/api/...`.
- [x] **Fix `ai-service` Dockerfile checkpoint path**: Set `ENV CHECKPOINT_DB_PATH=/app/data/review_checkpoints.db` in `apps/ai-service/Dockerfile`, cleaned up `requirements.txt`, added `requirements-dev.txt`, removed stray `.db-shm`/`.db-wal` files, updated `.gitignore` files, and added `.env.example` templates for `apps/api` and `apps/web`.
- [x] **Persist reviews from `/reviews/new`**: Updated `apps/web/app/(app)/reviews/new/page.tsx` so Direct Code Reviews call `createReview` (`POST /api/reviews`) and Autonomous PR Reviews persist via `startAgentPRReview` (`POST /api/ai/agent/review-pr`), both displaying a direct "Open Saved Dossier" link to `/reviews/[id]`.

### P1 — High-Priority Functional & Security Gaps
- [x] **Unify Backend Architecture**: Standardized on `apps/api` as the single backend source of truth (extended `Review.model.ts` with `threadId`, `severity_level`, `prMetadata`, and agent statuses; added `/api/ai/*` and `/api/reviews/pr` orchestration routes with ownership checks). Replaced duplicated Next.js Mongoose/API routes with a single thin BFF proxy at `apps/web/app/api/[...path]/route.ts`.
- [x] **Unify & Harden Authentication**:
  - Removed unused NextAuth v5 (`auth.ts`, `[...nextauth]`, `AuthProvider`) and `localStorage` JWT storage (`utils/auth-storage.ts`).
  - Migrated to `HttpOnly`, `SameSite=Lax` cookie sessions (`codescry_token`) set by `apps/api` (`POST /api/auth/login`, `/register`, `/logout`) with `credentials: "include"` across `apps/web`.
  - Removed all hardcoded JWT fallback secrets and added startup env validation (`MONGO_URI`, `JWT_SECRET`) in `apps/api/src/server.ts`.
  - Protected all `/api/ai/*` routes in `apps/api` with `authMiddleware` + `aiRateLimiter`, and all `/api/*` routes in `apps/ai-service` with `X-Internal-API-Key` (`app/core/security.py`).
  - Fixed `AuthGuard.tsx` to never grant optimistic auth on fetch errors (shows retryable error UI instead, styled in Red Pen theme).
- [x] **Add Rate Limiting**: Added `authRateLimiter` and `aiRateLimiter` in `apps/api/src/middlewares/rate-limit.middleware.ts`.
- [x] **Fix GitHub API Path-Injection Risk**: Enforced `^[A-Za-z0-9_.-]+$` regex validation on `owner` and `repo` in `apps/api/src/validations/review.validation.ts`, `apps/ai-service/app/api/routes/agent.py`, and `apps/ai-service/app/services/github_service.py`.
- [x] **Sanitize 500/502 Error Responses**: Logged internal details server-side and returned safe client messages across `apps/ai-service` and `apps/api`.
- [x] **Wire RAG Rules & Human Feedback into LangGraph `evaluate_node`**:
  - Extended `CodeReviewRequest` (`structured_review.py`) and `structured_analyzer.py` to inject `best_practices`, `reviewer_feedback`, and `prior_summary` into the Gemini prompt.
  - Updated `evaluate_node` (`agent_graph.py`) to pass Qdrant `retrieved_rules` and revision-cycle human feedback into `analyze_code_structured()`.
- [x] **Fix Agent `"revise"` Loop & Invalid `thread_id` Handling**:
  - Added `ThreadNotFoundError` (`404`) and `ThreadNotPausedError` (`409`) checks in `resume_pr_review_run()` and `routes/agent.py`.
  - Fixed `"revise"` re-interrupt status (`pending_approval`), accurate response messages, explicit `max_revisions_reached` handling at cycle 3, and `None`-safe `severity_level` formatting.
- [x] **Remove Silent Mock Fallbacks in Production**: Added `ALLOW_MOCK_FALLBACK` (`False` by default) in `app/core/config.py` and gated fake GitHub diffs (`github_service.py`), fallback score-70 reviews (`agent_graph.py`), and missing-key rule fallbacks (`structured_analyzer.py`).

### P2 — Medium-Priority Bugs, Data Integrity & UX Gaps
- [x] **Wire Real Settings Page (`apps/web/app/(app)/settings/page.tsx`)**: Added `preferences` to `User.model.ts`, implemented `PATCH /api/auth/me` in `apps/api`, and wired `settings/page.tsx` profile name + controlled proofreading checkboxes to real DB persistence.
- [x] **Fix Review Dossier (`apps/web/app/(app)/reviews/[id]/page.tsx`)**:
  - Parsed real per-file unified diff hunks and real `+`/`-` addition/deletion counts; clicking a file switches the active diff hunk.
  - Derived `currentStatus` from `agentState?.status || review?.status || "pending"`.
  - Replaced nested `<main>` with `<section>` and fixed pluralization.
- [x] **Fix `ApprovalPanel.tsx` State Sync**: Synced `status` and `actionResult` with incoming props keyed by `threadId` and replaced local-only "Reopen Decision" with a recorded-decision status indicator.
- [x] **Fix UI/UX Polish Issues in `apps/web`**:
  - Fixed `AppSidebar.tsx` active link matching (no duplicate highlight on `/reviews/new`).
  - Removed broken `#features` anchor link in `Navbar.tsx`.
  - Updated `WaxSealBadge.tsx` with distinct accurate labels (`Approved`, `Reviewed`, `Failed`, `Changes requested`, `Max revisions`, `Awaiting review`, `Open`).
  - Added `isDiff` prop to `CodeBlock.tsx` and ignored `+++`/`---` diff headers.
  - Added `#index` numbering to `IssueCard.tsx` and added `app/(app)/error.tsx` + `app/(app)/not-found.tsx` boundaries.
- [ ] **Wire or Remove `IssueCard.tsx` "Raise as comment" Toggle**: Either pass endorsed issues as inline GitHub PR review comments (`post_github_review(..., comments=...)`) or remove the non-persistent toggle.
- [ ] **Fix `apps/api` Data Integrity & Error Handling**:
  - Truncate/validate auto-generated `title` to `<= 120` chars (`review.controller.ts:36-37`).
  - Validate `ai-service` response with Zod and pass `{ runValidators: true }` to `findByIdAndUpdate` (`review.controller.ts:65-81`).
  - Fix `authMiddleware` so DB/config errors return `500` instead of `401` (`auth.middleware.ts:69-74`).
  - Handle Mongo `E11000` as `409` on register (`auth.controller.ts:22-37`), and handle `400` malformed JSON / `413` oversized payload in `error.middleware.ts`.
  - Return `503` from `GET /api/health` when MongoDB is disconnected.
  - Add pagination & filtering to `GET /api/reviews`.
  - Remove duplicate/redundant Mongoose indexes in `User.model.ts` and `Review.model.ts`.
- [ ] **Fix `ai-service` Concurrency & Lifecycle**:
  - Replace shared module-level `sqlite3.connect(..., check_same_thread=False)` with FastAPI `lifespan` + `AsyncSqliteSaver` (or Postgres checkpointer for multi-replica production).
  - Reuse a single `genai.Client` and `httpx.AsyncClient` with explicit timeouts instead of creating new clients per request and initializing Qdrant at import time.
  - Guard `None` values on `severity_level` in `agent_graph.py:160,173`.
  - Fix `_deterministic_hash_vector` fallback or fail explicitly when embeddings are unavailable.
  - Make CORS origins env-configurable in `app/main.py:15-25`.

### P3 — Hygiene, Dead Code, Testing & DevOps
- [ ] **Clean up dead/duplicate files & imports**:
  - Delete empty 0-byte `apps/web/app/(app)/reviews/CodeEditor.tsx`.
  - Remove or use `apps/web/constants/landing.ts` and unused `@codemirror/theme-one-dark`.
  - Clean up unused dependencies in `apps/ai-service/requirements.txt` (`requests`, `langchain`) and add missing `langchain-openai` (or remove deprecated OpenAI fallback) + `requirements-dev.txt` with `pytest`.
  - Remove stray `apps/ai-service/review_checkpoints.db-shm` and `review_checkpoints.db-wal`; update `.gitignore` files to ignore `*.db-shm`, `*.db-wal`, `*.db-journal`, and `apps/api/dist`.
  - Replace in-memory `apps/web/lib/agent-memory.ts` (unbounded Map) once proxy fallback is removed.
- [ ] **Add `.env.example` files** for `apps/api` and `apps/web`, and document full local setup in root `README.md`.
- [ ] **Add Automated Test Suites & CI**:
  - `apps/ai-service`: Mocked unit/integration tests for Gemini retry, GitHub HTTP calls, `/api/reviews/analyze`, `"rejected"`/`"revise"`/404/400 agent branches, with isolated temp SQLite DB.
  - `apps/api`: Vitest/Supertest suite covering auth, ownership checks, validation, and AI error handling + ESLint/typecheck scripts.
  - `apps/web`: Typecheck, lint, `next build`, and Playwright E2E smoke tests for auth, direct code review, and PR review approval flow.
