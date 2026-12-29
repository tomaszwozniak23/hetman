# HETMAN — Codzienne odswiezanie danych rynkowych GPW (1-klik lub Harmonogram Windows)
$ErrorActionPreference = "Stop"
$Repo = "C:\Users\tomas\OneDrive\Pulpit\het\hetman"
Set-Location $Repo
$py = if (Test-Path ".\.venv\Scripts\python.exe") { ".\.venv\Scripts\python.exe" } else { "python" }

Write-Host "[0/4] Swieze ceny EOD GPW..." -ForegroundColor Cyan
& $py -m modules.stocks.update_eod_prices

Write-Host "[1/4] Sygnaly EOD..." -ForegroundColor Cyan
& $py -m modules.stocks.build_eod_signals

Write-Host "[2/4] Insider Trading (MAR) + ESPI / EBI..." -ForegroundColor Cyan
& $py -m modules.stocks.fetch_corporate_espi --feeds-only

Write-Host "[3/4] Rekomendacje biur maklerskich GPW..." -ForegroundColor Cyan
& $py -m modules.stocks.fetch_broker_recs

Write-Host "[4/4] Kalendarz sprawozdan (Kiedy sprawozdania?)..." -ForegroundColor Cyan
& $py -m modules.stocks.build_earnings_calendar

git add web/data/stocks_bundle.json web/data/stocks/ web/data/eod_signals_bundle.json web/data/corporate_bundle.json web/data/broker_recs_bundle.json web/data/earnings_calendar.json
$diff = git diff --cached --name-only
if ($diff) {
    $dt = Get-Date -Format "yyyy-MM-dd HH:mm"
    git commit -m "chore(data): auto refresh GPW feeds ($dt)"
    git push origin main
    Write-Host "[OK] Wypchnieto swieze dane na GitHub -> Cloudflare." -ForegroundColor Green
} else {
    Write-Host "[INFO] Brak nowych zmian w JSON-ach." -ForegroundColor Yellow
}
