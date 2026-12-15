param([string]$PostgresBin)
. "$PSScriptRoot\local-common.ps1"
$nodeVersion = & node --version
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v24\.') { throw 'Install Node.js 24 LTS.' }
$pnpmVersion = & pnpm --version
if ($LASTEXITCODE -ne 0 -or $pnpmVersion -ne '12.6.0') { throw 'Install pnpm 12.6.0.' }
$bin = Get-PostgresBin $PostgresBin
Push-Location -LiteralPath $PoshanRoot
try {
    if (!(Test-Path -LiteralPath '.env')) {
        Copy-Item -LiteralPath '.env.example' -Destination '.env'
        throw 'Created .env from the template. Fill in DATABASE_URL and JWT_ACCESS_SECRET, then rerun setup.'
    }
    Invoke-PortableDatabase config $bin
    Invoke-Checked pnpm install --frozen-lockfile
    Invoke-Checked pnpm --filter '@poshan/shared' build
    Invoke-Checked pnpm --filter '@poshan/api-client' build
    Invoke-Checked pnpm --filter '@poshan/api' exec prisma generate --schema prisma/schema.prisma
    Write-Host 'Dependencies and Prisma Client are ready. Follow SETUP.md to provision and restore the database.'
}
finally { Pop-Location }
