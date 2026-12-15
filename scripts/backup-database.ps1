param(
    [string]$BackupDirectory = (Join-Path $env:LOCALAPPDATA 'POSHAN-Backups'),
    [string]$KeyDirectory = (Join-Path $env:LOCALAPPDATA 'POSHAN-Backup-Key'),
    [string]$PostgresBin,
    [string]$ExpectedDatabase = 'poshan'
)
. "$PSScriptRoot\local-common.ps1"
$bin = Get-PostgresBin $PostgresBin
$backup = Get-ProtectedDirectory $BackupDirectory
$keys = Get-ProtectedKeyDirectory $KeyDirectory
Invoke-PortableDatabase backup $bin $backup $keys $ExpectedDatabase
