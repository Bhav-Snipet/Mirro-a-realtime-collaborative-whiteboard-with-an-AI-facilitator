Write-Host "Stopping Mirro local services (ports 8090, 4001, 4002, 5173)..." -ForegroundColor Yellow
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 8090, 4001, 4002, 5173 } | ForEach-Object {
    if ($_.OwningProcess -gt 4) {
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}
Write-Host "Stopped local dev listeners." -ForegroundColor Green
