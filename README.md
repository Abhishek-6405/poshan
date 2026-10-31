# Poshan

AI-powered nutrition & fitness tracking — eat smarter without feeling like homework.

**Spec:** [`PROJECT_SPEC.md`](./PROJECT_SPEC.md)  
**Approved plan:** [`docs/PLAN.md`](./docs/PLAN.md)

## Stack

| Layer    | Tech                                       |
| -------- | ------------------------------------------ |
| Web      | React + Vite + TypeScript + Tailwind       |
| API      | NestJS + Prisma + PostgreSQL               |
| Shared   | Zod schemas & constants (`@poshan/shared`) |
| Monorepo | pnpm workspaces + Turborepo                |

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

## Khel Games

Thali Challenge uses shared food icons on a steel thali, a countdown ring,
animated target meters and buddy reactions. Pick a regional theme before
starting; theme food pools come from the existing database and respect the
user's diet. Best scores are saved per user/theme in existing completed game
sessions, so no migration is required. Which has more uses the same icons and
reveals the server's answer after each choice.

Sounds are off by default and use three small local WAV assets. Regenerate them
with `node scripts/generate-khel-audio.cjs`. Reduced motion replaces flights,
confetti and shakes with fades. Game scoring, the first-five-game coin cap and
the no-game-XP rule are unchanged. The result's time bonus remains zero because
the existing scoring rules do not award a time bonus. Decorative streak coins
never change the real coin balance.

## Living Buddy Room

Open `/buddy` for an articulated fruit buddy, room activities, device-time lighting,
streak plant growth and positive meal/water/steps reactions. Reduced motion keeps
the buddy stationary with fades. Outfits and furniture use the existing server
coin ledger and ownership checks; room interactions never award XP or coins.
Apply the additive `20261027130000_buddy_living_room_catalog` migration for the
new catalog items. No reset or reseed is needed for an existing database.

Festival windows for 2026/2027 and monsoon months live in
`apps/web/src/features/world/buddy-life.ts`; update the explicit lunar-festival
date windows each year for your region rather than repeating Gregorian dates.
Parivaar visitors expose only buddy name, type and equipped cosmetics. Photo mode
renders a separate cosmetic scene with a fixed decorative plant, never logs,
streaks, XP or health values. Share uses the device share sheet where supported,
with PNG download as fallback.

Run `pnpm e2e -- e2e/buddy-room.spec.ts` for desktop/mobile room workflows,
screenshots and `room-performance.json` frame-p95 samples in `test-results`.

## Orange 3D Buddy

The Santra buddy uses `apps/web/public/buddies/orange/orange.glb`; other buddy
types keep the SVG renderer. The GLB is built locally from Mixamo FBX sources,
kept outside this repository. With Blender 5.2 installed, run from the repo root:

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe' -b --python scripts/build-orange-buddy.py -- 'D:\Development\poshan-assets' 'apps/web/public/buddies/orange/orange.glb'
pnpm --dir apps/web exec gltf-transform optimize public/buddies/orange/orange.glb public/buddies/orange/orange-final.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify true --simplify-ratio 0.8 --simplify-error 0.001 --meshopt-level high
Move-Item apps/web/public/buddies/orange/orange-final.glb apps/web/public/buddies/orange/orange.glb -Force
```

The room lazy-loads the 3D renderer/model, keeps the illustrated buddy visible
until the model is ready, and falls back when WebGL2 is unavailable, the browser
reports a software renderer, or reduced motion is enabled. Integrated laptop
GPUs are not rejected by a memory heuristic. In development,
`/buddy?preview3d=1` forces the 3D preview on software WebGL; this flag is
disabled in production. A development-only line reports buddy id, model-file
availability, renderer name, and the active/fallback reason. `buddy-room.spec.ts`
records model transfer time and sampled frame p95 for desktop and mobile.

## Personal Food Logging

The Foods screen provides Scan (SnapLog and barcode), Search, AI describe/voice,
and Quick add tabs. Favorites remain available. Recent shows up to ten distinct
foods from the signed-in user's log, with one-tap reuse of their last portion.
Time picks rank that user's foods logged within two hours of the current local
hour, including midnight wraparound; new users see neither list.

Profile > My foods creates, edits, or deletes private foods with a food icon
and per-serving nutrients. Values are stored per 100 g. Large energy
versus macro discrepancies produce a warning; impossible values are rejected.
Quick add writes directly to the chosen meal without creating a database food.
Saved meal names, icons and nutrition are snapshots; editing or deleting a food
does not rewrite old logs. Private foods are included in account exports and
removed with their owner on account deletion.

Apply the additive migration with `prisma migrate deploy` using the existing
database environment, then run `pnpm dev`. Do not reset or seed to enable this
feature. Food icons use local Microsoft Fluent Emoji 3D PNGs, with original SVGs
only for idli, dosa/uttapam, vada pav, pav bhaji, misal, poha, upma and dhokla.
Names in English, Hindi and Marathi match dish forms first, then ingredients,
food group, and a plate fallback. Unicode word boundaries avoid partial-name
collisions. Saved icon choices remain compatible. Lists and detail sheets use
the same fixed-size renderer; the My foods picker offers both sets.
See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for the MIT license credit.
Typing in Search hides Recent and Picks until the box is cleared. Empty searches
offer Quick add and Create my food without altering the existing logging flow.

## Local INDB Food Data

Keep the three supplied XLSX files in `data/indb/` and run `pnpm db:import-indb`
after applying migrations. The entire `data/` directory is ignored by Git;
source workbooks, the original-value baseline and review reports stay local.
No model calls or external data requests are used by this command.

| Workbook                   | Columns | Data rows | Contents                                        |
| -------------------------- | ------- | --------- | ----------------------------------------------- |
| `INDB.xlsx`                | 82      | 1,014     | Per-100 g and unit-serving recipe nutrients     |
| `recipes_names.xlsx`       | 5       | 1,014     | Original and standardized recipe names/codes    |
| `recipes_servingsize.xlsx` | 13      | 1,014     | Batch serving counts, sizes, labels and remarks |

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
