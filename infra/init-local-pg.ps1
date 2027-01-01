param(
  [int]$Port = 5439,
  [string]$PgBin = "C:\Program Files\PostgreSQL\19\bin"
)

$ErrorActionPreference = "Stop"
if (-not $env:LOCAL_PG_PASSWORD) { throw "Set LOCAL_PG_PASSWORD to your existing or newly generated local database owner password." }
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$DataDir = Join-Path $RepoRoot ".local\pgdata"
$LogFile = Join-Path $RepoRoot ".local\postgres.log"
$PwFile = Join-Path $RepoRoot ".local\pg_pw.txt"

if (-not (Test-Path (Join-Path $PgBin "initdb.exe"))) {
  throw "PostgreSQL binaries not found at $PgBin. Start Docker Desktop and use infra/docker-compose.yml instead."
}

New-Item -ItemType Directory -Force -Path (Join-Path $RepoRoot ".local") | Out-Null

if (-not (Test-Path (Join-Path $DataDir "PG_VERSION"))) {
  Write-Host "Initializing isolated PostgreSQL cluster in $DataDir ..."
  $ownerPw = $env:LOCAL_PG_PASSWORD
  Set-Content -Path $PwFile -Value $ownerPw -NoNewline -Encoding ascii
  & (Join-Path $PgBin "initdb.exe") `
    -D $DataDir `
    -U cliniflow_owner `
    --encoding=UTF8 `
    --locale=C `
    --auth-local=scram-sha-256 `
    --auth-host=scram-sha-256 `
    --pwfile=$PwFile
  if ($LASTEXITCODE -ne 0) { throw "initdb failed with exit code $LASTEXITCODE" }
  Remove-Item -Force $PwFile -ErrorAction SilentlyContinue

  Add-Content -Path (Join-Path $DataDir "postgresql.conf") -Value @"

# CliniFlow isolated local settings
listen_addresses = '127.0.0.1'
port = $Port
max_connections = 50
timezone = 'UTC'
"@
}

& (Join-Path $PgBin "pg_ctl.exe") -D $DataDir status 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Starting isolated PostgreSQL on 127.0.0.1:$Port ..."
  & (Join-Path $PgBin "pg_ctl.exe") -D $DataDir -l $LogFile -o "-p $Port" start
  if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed with exit code $LASTEXITCODE" }
} else {
  Write-Host "Isolated PostgreSQL is already running."
}

$ready = $false
for ($i = 0; $i -lt 20; $i++) {
  & (Join-Path $PgBin "pg_isready.exe") -h 127.0.0.1 -p $Port -U cliniflow_owner 2>&1 | Out-Null
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  Start-Sleep -Milliseconds 500
}
if (-not $ready) { throw "PostgreSQL did not become ready on 127.0.0.1:$Port" }

$env:PGPASSWORD = $env:LOCAL_PG_PASSWORD
try {
  $dbs = & (Join-Path $PgBin "psql.exe") -h 127.0.0.1 -p $Port -U cliniflow_owner -d postgres -tAc "SELECT datname FROM pg_database;"
  if ($LASTEXITCODE -ne 0) { throw "Failed to query pg_database" }
  $dbList = @($dbs | ForEach-Object { $_.Trim() })
  if ($dbList -notcontains "cliniflow_dev") {
    & (Join-Path $PgBin "psql.exe") -h 127.0.0.1 -p $Port -U cliniflow_owner -d postgres -c "CREATE DATABASE cliniflow_dev;"
    if ($LASTEXITCODE -ne 0) { throw "Failed to create cliniflow_dev" }
  }
  if ($dbList -notcontains "cliniflow_test") {
    & (Join-Path $PgBin "psql.exe") -h 127.0.0.1 -p $Port -U cliniflow_owner -d postgres -c "CREATE DATABASE cliniflow_test;"
    if ($LASTEXITCODE -ne 0) { throw "Failed to create cliniflow_test" }
  }
  Write-Host "Isolated databases cliniflow_dev and cliniflow_test are ready on 127.0.0.1:$Port."
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
