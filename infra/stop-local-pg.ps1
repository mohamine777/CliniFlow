param(
  [string]$PgBin = "C:\Program Files\PostgreSQL\19\bin"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$DataDir = Join-Path $RepoRoot ".local\pgdata"

if (Test-Path (Join-Path $DataDir "PG_VERSION")) {
  & (Join-Path $PgBin "pg_ctl.exe") -D $DataDir stop -m fast
} else {
  Write-Host "No isolated PostgreSQL data directory found at $DataDir."
}
