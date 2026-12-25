# Stop only the application that owns this checkout's embedded Windows cluster.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$cluster = Join-Path $root '.local\pg'
$bin = Join-Path $root 'node_modules\@embedded-postgres\windows-x64\native\bin'
$pidFile = Join-Path $cluster 'postmaster.pid'
if (-not (Test-Path -LiteralPath $pidFile)) {
    Write-Output 'No local Krikbuzz database is running.'
    exit 0
}
$dbId = [int](Get-Content -LiteralPath $pidFile -TotalCount 1)
$database = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId=$dbId"
if (-not $database) {
    Write-Output 'The previous database process has already exited.'
    exit 0
}
if ($database.ExecutablePath -ne (Join-Path $bin 'postgres.exe') -or
    -not $database.CommandLine.Contains($cluster)) {
    throw 'The process does not belong to this checkout. Nothing stopped.'
}
$ownerId = $database.ParentProcessId
$owner = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId=$ownerId"
if ($owner -and $owner.CreationDate -le $database.CreationDate) {
    if ($owner.Name -ne 'node.exe' -or $owner.CommandLine -notmatch 'server\.ts') {
        throw 'Unrecognized database owner. Nothing stopped.'
    }
    Stop-Process -Id $ownerId -ErrorAction Stop
}
& (Join-Path $bin 'pg_ctl.exe') stop -D $cluster -m fast -w
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL could not finish shutting down.' }
Write-Output 'Krikbuzz Live stopped. Your database is saved.'
