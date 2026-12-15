param(
    [string]$KeyDirectory,
    [string]$WorkDirectory = (Join-Path $env:LOCALAPPDATA 'POSHAN-Restore'),
    [string]$PostgresBin,
    [Parameter(Mandatory)] [string]$TargetDatabase
)
. "$PSScriptRoot\local-common.ps1"
$bin = Get-PostgresBin $PostgresBin
$work = Get-ProtectedDirectory $WorkDirectory
if (!$KeyDirectory) {
    $KeyDirectory = Read-Host 'Protected directory containing poshan-backup.key (enter the directory path)'
}
if (!$KeyDirectory) { throw 'A key directory is required.' }
$keys = Get-ProtectedKeyDirectory $KeyDirectory
Invoke-PortableDatabase restore-check $bin $work $keys $TargetDatabase
$confirmation = Read-Host "Type the exact empty target database name ($TargetDatabase) to restore"
if ($confirmation -cne $TargetDatabase) { throw 'Restore cancelled.' }
Invoke-PortableDatabase restore $bin $work $keys $TargetDatabase
