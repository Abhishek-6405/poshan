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

# Build shared packages once (also runs via pnpm prepare)
pnpm --filter @poshan/shared build
pnpm --filter @poshan/api-client build
```

## Database

Requires PostgreSQL with `DATABASE_URL` set in `.env`.

```bash
# Apply migrations
pnpm db:migrate

# Show SQL difference: live DB vs schema.prisma (read-only, safe)
pnpm db:diff

# Seed Indian foods + streak kinds + companion defaults (safe to re-run)
pnpm db:seed

# Browse data in Prisma Studio (http://localhost:5555)
pnpm db:studio

# Wipe DB and re-apply migrations + seed
pnpm db:reset
```

## Local INDB Food Data

Keep the three supplied XLSX files in `data/indb/` and run `pnpm db:import-indb`
after applying migrations. The entire `data/` directory is ignored by Git;
source workbooks, the original-value baseline and review reports stay local.
No model calls or external data requests are used by this command.

| Workbook | Columns | Data rows | Contents |
|----------|---------|-----------|----------|
| `INDB.xlsx` | 82 | 1,014 | Per-100 g and unit-serving recipe nutrients |
| `recipes_names.xlsx` | 5 | 1,014 | Original and standardized recipe names/codes |
| `recipes_servingsize.xlsx` | 13 | 1,014 | Batch serving counts, sizes, labels and remarks |

All nutrient codes join the recipe metadata: **0 raw foods and 1,014 unique
recipes**. Primary sources are `asc_manual` (490), `bfp_manual` (376) and
`open_source_recipes` (148).

`recipes_names.xlsx` columns:
`recipe_code_org`, `recipe_code`, `recipe_name_org`, `recipe_name`, `primarysource`.

`recipes_servingsize.xlsx` columns:
`recipe_code_org`, `recipe_code`, `recipe_name_org`, `recipe_name`, `primarysource`,
`no_of_servings_org`, `no_of_servings`, `size_of_servings_org`, `size_of_servings`,
`servings_unit_org`, `servings_unit`, `remarks_1`, `remarks_2`.

`INDB.xlsx` has `food_code`, `food_name`, `primarysource`, `servings_unit`,
and these 39 nutrient columns, each also repeated with a `unit_serving_` prefix:

```text
energy_kj, energy_kcal, carb_g, protein_g, fat_g, freesugar_g, fibre_g,
sfa_mg, mufa_mg, pufa_mg, cholesterol_mg, calcium_mg, phosphorus_mg,
magnesium_mg, sodium_mg, potassium_mg, iron_mg, copper_mg, selenium_ug,
chromium_mg, manganese_mg, molybdenum_mg, zinc_mg, vita_ug, vite_mg,
vitd2_ug, vitd3_ug, vitk1_ug, vitk2_ug, folate_ug, vitb1_mg, vitb2_mg,
vitb3_mg, vitb5_mg, vitb6_mg, vitb7_ug, vitb9_ug, vitc_mg, carotenoids_ug
```

Units are explicit in the suffixes: kcal/kJ for energy, g for macros/fibre,
mg for iron/calcium and the other marked minerals, and micrograms for `_ug`.
Vitamin D is D2 + D3, without a serving factor. B12 is absent and remains
`null`. Missing nutrients remain `null`; reported zeros remain zero. Free sugar
is not substituted for total sugar.

Serving sizes are household counts/labels, not necessarily gram weights. There
are 97 empty labels and some explicitly guessed units. Household gram equivalents
are imported only when multiple serving-to-per-100 g nutrient ratios agree
within 2%; implausible masses or missing density use grams only, with review notes.
Existing matched foods retain IDs, English/Hindi/Marathi names, aliases and units.
Only unique exact normalized names/aliases can update them; fuzzy, ambiguous or
raw-versus-prepared matches are left unchanged. New diet tags remain unknown
rather than inferred from recipe names.

`data/indb/review-report.csv` includes every original existing food, its best
candidate/alternatives, decision, old and candidate nutrients, percentage changes,
and unsure/>20% flags. Proposed changes for unchanged foods are clearly marked.
Percentages are empty for missing or zero baselines; changes from zero are flagged.
`existing-food-baseline.json` preserves the original comparison across repeat runs.
Imported catalog entries also appear in the report.

The new migration defaults existing foods to `ESTIMATED`. Imports set `SOURCED`,
never `EXPERT_VERIFIED`. Expert-reviewed and independently sourced foods are
protected; reseeding cannot replace sourced values or refill missing nutrients.
Meal logs retain their saved nutrition snapshots. Profile links to source credits
for INDB and ICMR-NIN IFCT 2017, and food displays distinguish Estimate, Source
and Verified. SOURCED does not mean the source has been independently verified.

## Auth (Phase 1)

Email signup/login is live. Refresh tokens are stored hashed in the DB and sent
to the browser as an httpOnly cookie. Google login needs `GOOGLE_CLIENT_ID` in
`.env`. Phone OTP uses a terminal stub in development (code printed in the API log).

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

**Phase 1 · Module 1 (Authentication)** — email signup/login, JWT + refresh
cookies, Google + OTP stubs, protected `/me`.
Next: Onboarding flow and user profile / goals.
