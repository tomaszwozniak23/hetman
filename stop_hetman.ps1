$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$pidFile = Join-Path $root ".hetman_server.pid"
if (Test-Path $pidFile) {
    $srvPid = Get-Content $pidFile -Raw
    Stop-Process -Id ([int]$srvPid.Trim()) -Force -ErrorAction SilentlyContinue
    Remove-Item $pidFile -ErrorAction SilentlyContinue
    Write-Host "[OK] Zatrzymano serwer HETMAN (PID $($srvPid.Trim()))" -ForegroundColor Yellow
} else {
    Write-Host "Brak pliku .hetman_server.pid"
}