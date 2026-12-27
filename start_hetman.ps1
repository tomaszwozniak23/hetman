param([int]$Port = 8000)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$pidFile = Join-Path $root ".hetman_server.pid"
$pyExe = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $pyExe)) { $pyExe = "python" }

$existing = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if (-not $existing) {
    $proc = Start-Process -FilePath $pyExe `
        -ArgumentList @("-m", "http.server", "$Port", "--bind", "127.0.0.1", "--directory", (Join-Path $root "web")) `
        -WorkingDirectory $root `
        -WindowStyle Hidden `
        -PassThru
    Set-Content -Path $pidFile -Value $proc.Id -Encoding ascii
    Start-Sleep -Milliseconds 600
    Write-Host "[OK] Serwer HETMAN uruchomiony w tle (PID $($proc.Id)) -> http://127.0.0.1:$Port/index.html" -ForegroundColor Green
} else {
    Write-Host "[OK] Serwer HETMAN juz dziala na http://127.0.0.1:$Port/index.html" -ForegroundColor Cyan
}
Start-Process "http://127.0.0.1:$Port/index.html"