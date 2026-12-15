# Move POSHAN to another Windows computer

The private repo contains the React app, NestJS API, shared package, API client, Prisma schema and migrations, localizations, scripts, and approved assets including the Orange buddy. The pnpm lockfile pins dependencies and fonts. The encrypted snapshot supplies the current food catalogue, nutrients, recipes, and all existing application records.

## 1. Install prerequisites and clone

Install Git for Windows, Node.js 24 LTS, and PostgreSQL 18.6 or a later PostgreSQL 18 patch release including its command-line tools. Use Windows PowerShell 5.1. System software installation is manual.

~~~powershell
npm install --global pnpm@12.6.0
git clone --branch me-studio https://github.com/Abhishek-6405/poshan.git
Set-Location poshan
node --version
pnpm --version
~~~

The clone requires GitHub access to the private repo.

## 2. Create an empty PostgreSQL database

Connect to the destination computer's PostgreSQL instance as the administrator. Enter the password at the prompt.

~~~powershell
$pgBin = Join-Path $env:ProgramFiles 'PostgreSQL\18\bin'
& "$pgBin\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -W -d postgres
~~~

For a fresh installation, run:

~~~sql
CREATE ROLE poshan_app LOGIN;
\password poshan_app
CREATE DATABASE poshan OWNER poshan_app TEMPLATE template0;
\q
~~~

Use a strong, unique local password. If either name already exists, choose a new role or a fresh database and use those names consistently below. The PostgreSQL role and password are separate from application accounts in the archive.

## 3. Configure the checkout

~~~powershell
Copy-Item .env.example .env
notepad .env
~~~

- Set **DATABASE_URL** to the new local role and empty database. Use the format in the template and percent-encode reserved characters in the username and password.
- Set **JWT_ACCESS_SECRET** to a strong random value of at least 32 characters. Transfer the original signing secret separately only if existing access tokens must remain valid until expiry. Existing users can sign in again with their current passwords. Browser cookies do not transfer with the database.
- Configure optional integrations you use. Transfer the relevant Anthropic or Gemini API key separately, or install Ollama and its configured vision model for local photo recognition. Google sign-in requires the existing Google client ID and compatible local origin settings. Core startup does not require Redis or object storage.
- Use **APP_URL=http://localhost:5173** and **API_PORT=3000** with the startup script. The web app defaults to that API. See [the web template](apps/web/.env.example) for a local override.
- Keep **VITE_MEAL_IDEMPOTENCY** unset until you verify the local backend. Frontend configuration is visible to the browser.

Transfer the binary **poshan-backup.key** through an encrypted transfer or secure vault, separately from GitHub. Keep a recoverable copy. Create a protected destination directory and copy the key there so it inherits permissions for your Windows account and SYSTEM.

~~~powershell
. .\scripts\local-common.ps1
$keyDirectory = Get-ProtectedDirectory (Join-Path $env:LOCALAPPDATA 'POSHAN-Backup-Key')
~~~

## 4. Install, restore and start

~~~powershell
.\scripts\setup-local.ps1
.\scripts\restore-database.ps1 -TargetDatabase poshan -KeyDirectory $keyDirectory
.\scripts\start-local.ps1
~~~

Pass **-PostgresBin $pgBin** to any script if the PostgreSQL tools are outside PATH and the normal installation directory. Setup installs from the frozen lockfile, builds shared packages and the API client, and generates Prisma Client.

Restore checks the encrypted SHA-256, the AES-GCM authentication tag, the archive inventory, and the local database identity. It requires the exact empty target database name and restores in one transaction under the local application role. It then checks the public table inventory and migration names and checksums. It refuses a populated target. The archive includes the seed data and the migration history.

Open [POSHAN](http://localhost:5173/) and sign in with an existing account. Check the profile, a historical Food Log day, and reward balances. The [API health endpoint](http://localhost:3000/health) should return HTTP 200. The startup script verifies migrations and reuses recognized POSHAN listeners on both ports.

### Verify and enable meal idempotency

Check local CORS preflight:

~~~powershell
curl.exe -i -X OPTIONS http://localhost:3000/meals -H "Origin: http://localhost:5173" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: authorization,content-type,idempotency-key,idempotency-local-date"
~~~

Verify both **POST /meals** and **POST /meals/log-again** with a disposable test account. Use the existing API client request types, a canonical UUIDv4 for **Idempotency-Key**, the matching date for **Idempotency-Local-Date**, and an explicit ISO timestamp for **loggedAt**. Confirm the first response exposes **Idempotency-Status: created** and that the same key and body return **Idempotency-Status: replayed**. Confirm the retry leaves a single meal.

After verification, add this line to the ignored file **apps/web/.env.development.local** and restart Vite. Preserve any settings already in that file.

~~~dotenv
VITE_MEAL_IDEMPOTENCY=verified
~~~

If running servers in separate consoles, stop the relevant command with Ctrl+C before restarting. For background servers, identify the existing POSHAN process before stopping it.

~~~powershell
pnpm dev:api
# In a separate PowerShell window:
pnpm dev:web
~~~

## 5. Back up again and update from GitHub

~~~powershell
.\scripts\backup-database.ps1 -ExpectedDatabase poshan -KeyDirectory $keyDirectory
Get-FileHash database-backup\latest.dump.aes -Algorithm SHA256
git status --short
~~~

The script validates a consistent full PostgreSQL snapshot before replacing the repo's encrypted snapshot. It keeps the original plaintext in a protected directory outside the checkout, under **%LOCALAPPDATA%\POSHAN-Backups** by default. The first backup generates a binary key if the protected key directory has none. Preserve the key matching every snapshot you intend to keep. Upload the encrypted files only after checking that the destination repo is private. Replacing the latest snapshot leaves older encrypted copies in Git history.

Before updating, preserve any local changes and inspect the incoming commits.

~~~powershell
git status --short
git fetch origin
git log --oneline HEAD..origin/me-studio
git merge --ff-only origin/me-studio
pnpm install --frozen-lockfile
~~~

If the update includes migrations, back up the current database and review the pending migrations before applying them. Run setup again if the generated client or package builds are out of date. Only restore a snapshot into an empty database.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| PostgreSQL tools missing | Pass their directory via **-PostgresBin**. |
| Database connection fails | Check the service, local role password, database ownership, percent encoding, and inherited PostgreSQL or Prisma overrides. |
| Restore refuses the target | Create a different empty database owned by the application role and point the local configuration at it. |
| Checksum or authentication fails | Verify the encrypted archive checksum, re-fetch if damaged, and use the original matching binary key. |
| Migration mismatch | Inspect the migration history before starting the API. A PostgreSQL restore error rolls back the restore transaction. If post-restore checks fail, inspect the target before using it. |
| Prisma engine DLL locked | Stop the POSHAN API watcher and worker before regenerating Prisma Client, then restart the API. |
| Web cannot reach API | Check the health endpoint, Vite API URL, CORS origin, and process ownership on ports 3000 and 5173. |

The Amrood model and its three uncommitted integration files are excluded while asset rights are unresolved. Transfer them privately in an encrypted local archive with their repo-relative paths. Transfer handoff files privately if needed. Keep both archives outside the checkout and retain an untouched copy before applying the files on the destination.
