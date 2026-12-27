# =====================================================================
# Mirro Studio - Local High-Speed Launcher (Heaven4 Style)
# Uses native PostgreSQL on localhost:5432/mirro (postgres / password)
# Boots: API (:8090), Sync (:4001), AI Worker (headless), Web (:5173)
# =====================================================================

$ErrorActionPreference = "SilentlyContinue"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "   MIRRO STUDIO - LOCAL LAUNCHER" -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# 0. Load local .env secrets (gitignored) into process env for worker/api
$EnvFile = Join-Path $Root ".env"
if (Test-Path $EnvFile) {
    Get-Content $EnvFile | Where-Object { $_ -match "^[A-Z0-9_]+=" } | ForEach-Object {
        $k, $v = $_ -split "=", 2
        Set-Item -Path "Env:$k" -Value $v.Trim()
    }
}

# 1. Clear stale listeners on 8090/4001/5173 (fallback to 8091 if 8090 is held by another system app)
$ApiPort = 8090
Write-Host " [1/5] Checking ports (8090, 4001, 5173)..." -ForegroundColor Gray
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 8090, 4001, 5173 } | ForEach-Object {
    if ($_.OwningProcess -gt 4) {
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}
Start-Sleep -Milliseconds 500
$stillBusy = Get-NetTCPConnection -LocalPort 8090 -State Listen -ErrorAction SilentlyContinue
if ($stillBusy) {
    $ApiPort = 8091
    Write-Host "       Port 8090 is busy with another app - using fallback port $ApiPort for API." -ForegroundColor Yellow
}

# 2. Check PostgreSQL on 5432 (matching heaven4 local setup)
Write-Host " [2/5] Checking PostgreSQL on localhost:5432..." -ForegroundColor Gray
$pgUp = Test-NetConnection -ComputerName "localhost" -Port 5432 -InformationLevel Quiet -WarningAction SilentlyContinue
if (-not $pgUp) {
    Write-Host "       PostgreSQL not listening on 5432. Start the PostgreSQL service first." -ForegroundColor Red
    exit 1
}
$env:PGPASSWORD = "password"
$dbExists = psql -h localhost -p 5432 -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='mirro'" 2>$null
if ($dbExists -ne "1") {
    Write-Host "       Creating database 'mirro'..." -ForegroundColor Yellow
    psql -h localhost -p 5432 -U postgres -c "CREATE DATABASE mirro;" 2>$null | Out-Null
}
Write-Host "       PostgreSQL ready (localhost:5432/mirro)." -ForegroundColor Green

# 3. Start Spring Boot API with local profile
Write-Host " [3/5] Starting Mirro API on :$ApiPort..." -ForegroundColor Gray
$env:SERVER_PORT = "$ApiPort"
Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "mvn -o spring-boot:run -Dspring-boot.run.profiles=local -Dspring-boot.run.jvmArguments=""-XX:TieredStopAtLevel=1 -Xms256m -Xmx640m""" `
    -WorkingDirectory "$Root\api" `
    -WindowStyle Hidden

# 4. Start Node Yjs Sync Server (:4001) + Headless AI Worker
Write-Host " [4/5] Starting Yjs Sync (:4001) and AI Worker..." -ForegroundColor Gray
$env:PORT = "4001"
$env:INSTANCE_ID = "sync-local"
$env:DATABASE_URL = "postgres://postgres:password@localhost:5432/mirro"
$env:API_INTERNAL_URL = "http://127.0.0.1:$ApiPort"
Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "npm run dev" `
    -WorkingDirectory "$Root\sync" `
    -WindowStyle Hidden

Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "mvn -o spring-boot:run -Dspring-boot.run.profiles=local" `
    -WorkingDirectory "$Root\worker" `
    -WindowStyle Hidden

# 5. Start React Vite Dev Server (:5173)
Write-Host " [5/5] Starting Web Studio on :5173..." -ForegroundColor Gray
$env:VITE_API_PROXY_TARGET = "http://127.0.0.1:$ApiPort"
Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c", "npm run dev" `
    -WorkingDirectory "$Root\web" `
    -WindowStyle Hidden

Write-Host ""
Write-Host " Waiting for services..." -ForegroundColor Yellow -NoNewline
$ready = $false
for ($i = 0; $i -lt 35; $i++) {
    Start-Sleep -Seconds 1
    Write-Host "." -NoNewline -ForegroundColor Yellow
    $apiOk = try { (Invoke-WebRequest -Uri "http://127.0.0.1:$ApiPort/actuator/health" -TimeoutSec 1 -UseBasicParsing).StatusCode } catch { 0 }
    $syncOk = try { (Invoke-WebRequest -Uri "http://127.0.0.1:4001/health" -TimeoutSec 1 -UseBasicParsing).StatusCode } catch { 0 }
    $webOk = try { (Invoke-WebRequest -Uri "http://localhost:5173" -TimeoutSec 1 -UseBasicParsing).StatusCode } catch { 0 }
    if ($apiOk -eq 200 -and $syncOk -eq 200 -and $webOk -eq 200) {
        $ready = $true
        break
    }
}

Write-Host ""
Write-Host ""
if ($ready) {
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "   MIRRO STUDIO IS LIVE!" -ForegroundColor Green
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "   Web Studio:       http://localhost:5173" -ForegroundColor White
    Write-Host "   Dev Observatory:  http://localhost:5173/dev" -ForegroundColor White
    Write-Host "   Core API:         http://localhost:$ApiPort" -ForegroundColor White
    Write-Host "   Yjs Sync Server:  ws://localhost:4001/ws" -ForegroundColor White
    Write-Host "   Database:         localhost:5432/mirro" -ForegroundColor White
    Write-Host "============================================================" -ForegroundColor Green
    Start-Process "http://localhost:5173"
} else {
    Write-Host "Still booting — check http://localhost:5173 in a few seconds." -ForegroundColor Yellow
}
