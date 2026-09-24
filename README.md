# Poshan

AI-powered nutrition & fitness tracking — eat smarter without feeling like homework.

**Spec:** [`PROJECT_SPEC.md`](./PROJECT_SPEC.md)  
**Approved plan:** [`docs/PLAN.md`](./docs/PLAN.md)

## Stack

| Layer | Tech |
|-------|------|
| Web | React + Vite + TypeScript + Tailwind |
| API | NestJS + Prisma + PostgreSQL |
| Shared | Zod schemas & constants (`@poshan/shared`) |
| Monorepo | pnpm workspaces + Turborepo |

## Prerequisites

- Node.js 20+
- pnpm 9+ (`npm install -g pnpm`)
- Git
- PostgreSQL (needed from Step C onward)
- Redis (needed when caching/streaks land)

## Setup

```bash
# From repo root
pnpm install

# Copy env template (fill secrets locally; never commit .env)
copy .env.example .env
# macOS/Linux: cp .env.example .env

# Build shared packages once
pnpm --filter @poshan/shared build
pnpm --filter @poshan/api-client build
```

## Run

```bash
# Web + API together
pnpm dev

# Or separately
pnpm dev:web    # http://localhost:5173
pnpm dev:api    # http://localhost:3000  → GET /health
```

Quick check: open http://localhost:3000/health — you should see
`{"status":"ok","version":"0.0.1","app":"Poshan"}`.

## Packages

- `apps/web` — React frontend
- `apps/api` — NestJS backend
- `apps/mobile` — Expo (Phase 3 stub)
- `packages/shared` — shared types & safety constants
- `packages/api-client` — typed API client

## Current step

**Step B (setup)** — monorepo scaffold. Next: Step C (Prisma + seed).
