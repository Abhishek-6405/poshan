$ErrorActionPreference = 'Stop'
$PoshanRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path

function Invoke-Checked {
    param([string]$Program, [Parameter(ValueFromRemainingArguments)] [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program exited with code $LASTEXITCODE." }
}

function Get-PostgresBin([string]$Bin) {
    if (!$Bin) {
        $client = Get-Command pg_dump.exe -ErrorAction SilentlyContinue
        if ($client) { $Bin = Split-Path -Parent $client.Source }
        else { $Bin = Join-Path $env:ProgramFiles 'PostgreSQL\18\bin' }
    }
    foreach ($program in @('pg_dump', 'pg_restore', 'psql')) {
        $exe = Join-Path $Bin "$program.exe"
        if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {
            throw "PostgreSQL 18 tools are required. Pass -PostgresBin for a custom installation."
        }
        $version = & $exe --version
        if ($LASTEXITCODE -ne 0 -or $version -notmatch '\(PostgreSQL\) 18\.') {
            throw "PostgreSQL 18 tools are required. Check $program."
        }
    }
    return (Resolve-Path -LiteralPath $Bin).Path
}

function Get-ProtectedDirectory([string]$Directory) {
    $full = [IO.Path]::GetFullPath($Directory)
    if ($full.TrimEnd('\') -eq $PoshanRoot -or $full.StartsWith("$PoshanRoot\", [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Use a protected directory outside the repository.'
    }
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
    if (!(Test-Path -LiteralPath $full)) {
        $acl = [Security.AccessControl.DirectorySecurity]::new()
        $acl.SetAccessRuleProtection($true, $false)
        foreach ($sid in @($user, $system)) {
            $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
                $sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
        }
        [IO.Directory]::CreateDirectory($full, $acl) | Out-Null
    }
    $item = Get-Item -LiteralPath $full
    $security = Get-Acl -LiteralPath $full
    $rules = $security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
    if (!$item.PSIsContainer -or $item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
        !$security.AreAccessRulesProtected -or $rules.Count -ne 2 -or
        @($rules | Where-Object {
            $_.IdentityReference.Value -notin @($user.Value, $system.Value) -or
            $_.AccessControlType -ne 'Allow' -or $_.FileSystemRights -ne 'FullControl' -or
            $_.InheritanceFlags -ne 'ContainerInherit, ObjectInherit' -or $_.PropagationFlags -ne 'None'
        }).Count -ne 0) {
        throw 'The directory must grant inheritable full access only to the current user and SYSTEM. Choose a new directory or inspect its ACL.'
    }
    return $item.FullName
}

function Invoke-PortableDatabase {
    param([Parameter(ValueFromRemainingArguments)] [string[]]$Arguments)
    Push-Location -LiteralPath $PoshanRoot
    try { Invoke-Checked node (Join-Path $PSScriptRoot 'portable-database.cjs') @Arguments }
    finally { Pop-Location }
}

function Get-ProtectedKeyDirectory([string]$Directory) {
    $keyDir = Get-ProtectedDirectory $Directory
    $keyFile = Join-Path $keyDir 'poshan-backup.key'
    if (Test-Path -LiteralPath $keyFile) {
        $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $item = Get-Item -LiteralPath $keyFile
        $rules = (Get-Acl -LiteralPath $keyFile).GetAccessRules(
            $true, $true, [Security.Principal.SecurityIdentifier])
        if ($item.PSIsContainer -or $item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
            @($rules | Where-Object { $_.IdentityReference.Value -notin @($user, 'S-1-5-18') }).Count -ne 0) {
            throw 'The backup key must be a regular file accessible only to the current user and SYSTEM.'
        }
    }
    return $keyDir
}
