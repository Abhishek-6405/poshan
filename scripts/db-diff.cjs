/**
 * Show SQL needed to make the live database match prisma/schema.prisma.
 * Safe: read-only. Does not apply changes.
 *
 * Usage (from repo root): pnpm db:diff
 * (root script loads .env via dotenv-cli before this runs)
 */

const { spawnSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error(
    "DATABASE_URL is missing. Run via `pnpm db:diff` from the repo root so .env is loaded.",
  );
  process.exit(1);
}

const result = spawnSync(
  "pnpm",
  [
    "exec",
    "prisma",
    "migrate",
    "diff",
    "--from-url",
    databaseUrl,
    "--to-schema-datamodel",
    "prisma/schema.prisma",
    "--script",
  ],
  {
    cwd: path.join(root, "apps", "api"),
    encoding: "utf8",
    shell: true,
  },
);

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

if (!result.stdout?.trim() && (result.status ?? 1) === 0) {
  console.log("-- No difference: database already matches schema.prisma");
}

process.exit(result.status ?? 1);
