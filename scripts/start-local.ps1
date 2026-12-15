param([string]$PostgresBin)
. "$PSScriptRoot\local-common.ps1"
$bin = Get-PostgresBin $PostgresBin
Invoke-PortableDatabase ready $bin

function Start-PoshanServer([int]$Port, [string]$Script, [string]$HealthUrl) {
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
    if ($listeners.Count) {
        $known = foreach ($listener in $listeners) {
            $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
            $servicePattern = if ($Script -eq 'dev:web') { 'vite' } else { '[\\/]main(?:\.js)?(?:["\s]|$)' }
            ($process.CommandLine -and $process.CommandLine.IndexOf($PoshanRoot, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
                $process.CommandLine -match $servicePattern)
        }
        if ($known -contains $false) { throw "Port $Port belongs to an unrecognized process." }
        Write-Host "Reusing POSHAN on port $Port."
    }
    else {
        $logs = Get-ProtectedDirectory (Join-Path $env:LOCALAPPDATA 'POSHAN-Dev-Logs')
        $base = Join-Path $logs ("$($Script.Replace(':','-'))-" + [guid]::NewGuid().ToString('N'))
        Start-Process cmd.exe -ArgumentList "/d /c pnpm $Script" -WorkingDirectory $PoshanRoot -WindowStyle Hidden `
            -RedirectStandardOutput "$base.out.log" -RedirectStandardError "$base.err.log"
        Write-Host "Starting $Script. Local logs are under $logs."
    }
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        try {
            if ((Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200) { return }
        }
        catch { Start-Sleep -Seconds 1 }
    }
    throw "POSHAN did not respond at $HealthUrl. Inspect the local server logs."
}

$mutex = [Threading.Mutex]::new($false, 'Local\POSHAN-Dev-3000-5173')
$owned = $false
try {
    try { $owned = $mutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { throw 'Another POSHAN startup is in progress.' }
    Start-PoshanServer 3000 'dev:api' 'http://localhost:3000/health'
    Start-PoshanServer 5173 'dev:web' 'http://localhost:5173/'
}
finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
Write-Host 'API: http://localhost:3000/health'
Write-Host 'Web: http://localhost:5173/'
