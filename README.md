# HETMAN — Local-First Quantitative Research & GPW Terminal

[![CI](https://github.com/tomaszwozniak23/hetman/actions/workflows/ci.yml/badge.svg)](https://github.com/tomaszwozniak23/hetman/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.11%2B-111111?style=flat-square&logo=python&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-111111?style=flat-square&logo=javascript&logoColor=F7DF1E)
![Charts](https://img.shields.io/badge/Charts-ECharts%205%20%7C%20Lightweight%20Charts%20v5-111111?style=flat-square)
![DataGrid](https://img.shields.io/badge/FINOS%20Perspective-DataGrid-111111?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-111111?style=flat-square)

**Hetman** is a local-first quantitative market workstation built for Warsaw Stock Exchange (GPW) equity research, options pricing, and strategy backtesting. A Python ETL layer compiles read-only SQLite market databases into portable JSON bundles served directly to a zero-backend ES Module frontend—no SaaS dependencies, no cloud lock-in, and full mathematical reproducibility.

![Hetman Terminal Overview](docs/screenshots/intro-page.png)

---

## Flagship Quantitative Engines

While Hetman ships with a broader GPW research workspace (scanner, macro clock, charts, ESPI news), the core engineering focus lies in two mathematically verified engines:

### 1. Derivatives & Quant Lab (`web/js/options_math.js`, `web/js/quant_models.js`)
* **Black-Scholes-Merton & Greeks:** Analytical pricing, first-order Greeks (Delta, Gamma, Vega, Theta, Rho), continuous Put-Call parity checks, and Newton-Raphson / bisection Implied Volatility solver.
* **Hagan (2002) SABR Surface:** Parametric volatility smile and equity-skew calibration across tenors (30D / 90D / 180D).
* **American Options (CRR Binomial Tree):** Multi-step Cox-Ross-Rubinstein tree (`N = 160`) quantifying the Early Exercise Premium against European BSM benchmarks.
* **Exotic Monte Carlo (Heston SV vs. GBM):** Vectorized paths for European, Asian, Knock-Out Barrier, and Digital payoffs with **Antithetic Variates** variance reduction, live MCSE/VRF convergence diagnostics, and Feller condition validation.

![Derivatives and Quant Lab](docs/screenshots/option.png)

### 2. Portfolio Optimization & Backtesting Engine (`modules/portfolio/`, `web/js/stocks.js`)
* **Deterministic Strategy Simulation:** Historical equity curve generation, drawdown profiling, and risk-adjusted return metrics on GPW equities and ETFs.
* **Fee-Aware Portfolio Analytics:** Position sizing, benchmark comparisons, and cross-engine parity verification against reference calculations.

![Backtesting Engine](docs/screenshots/backtesting.png)

<details>
<summary><b>Additional Workspace Modules (Interactive Charts, GPW Scanner, Dossier, Macro, Courses & Forum)</b></summary>

| Module | Preview |
| :--- | :--- |
| **Interactive Charts & Indicators** | ![Interactive Charts](docs/screenshots/chart.png) |
| **GPW Equity Scanner (FINOS Perspective)** | ![GPW Equity Scanner](docs/screenshots/stock-analyze-scanner.png) |
| **Company Valuation Dossier** | ![Company Valuation Dossier](docs/screenshots/stock-analyze-profile.png) |
| **Macro & Business Cycle Lab** | ![Macro Lab](docs/screenshots/macro.png) |
| **Quant Courses & Reference** | ![Courses](docs/screenshots/courses.png) |
| **Research Notes & Forum** | ![Forum](docs/screenshots/forum.png) |

</details>

---

## System Architecture

```mermaid
flowchart LR
    DB[(Read-Only SQLite DB<br/>& ESPI Feed<br/>data/sample_hetman_lite)] --> CFG[modules/config.py<br/>HETMAN_LITE_DIR]
    CFG --> ETL[Python ETL Exporters<br/>stocks · etfs · portfolio · macro · news]
    ETL --> JSON[(Static JSON Bundles<br/>web/data/*.json)]
    JSON --> UI[Browser ES Modules<br/>ECharts · Lightweight Charts · Perspective]
    UI --> MATH[Quant Math Layer<br/>options_math.js · quant_models.js]
    MATH -. Verified by .-> CI[GitHub Actions CI<br/>pytest + Node.js ES Module Tests]
```

---

## Quick Start

### Option A — Instant Frontend Preview (No Setup Required)
Pre-built JSON bundles are already included in `web/data/`. Serve the static frontend locally:

```bash
git clone https://github.com/tomaszwozniak23/hetman.git
cd hetman
python -m http.server 8000 --directory web
```

Open `http://localhost:8000/` in your browser.

### Option B — Python Environment, Sample Data & Full Test Suite
All data exporters read `HETMAN_LITE_DIR` from environment variables or `.env` (see [`.env.example`](.env.example)), falling back automatically to the bundled reproducible fixture in `data/sample_hetman_lite/`.

```bash
python -m venv .venv
# Windows: .venv\Scriptsctivate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt pytest

# Run the full Python + Node.js verification suite
pytest -q
```

---

## Verification & Quality Gates

Automated CI runs on every push via [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (Python 3.13 + Node.js 24):

* **Frontend Syntax Gate:** `node --check` across all ES modules in `web/js/`.
* **Quantitative Math Verification (`tests/test_options_math.py`):** Executes the browser ES modules directly inside Node.js to assert BSM reference values, continuous Put-Call parity, finite-difference Delta accuracy, IV solver round-trips, SABR flat-limit and negative-skew invariants, CRR American early-exercise bounds, Antithetic MCSE reduction, and `3 * MCSE` Monte Carlo convergence against analytical prices.
* **Configuration & Reproducibility (`tests/test_config.py`):** Enforces zero hardcoded local machine paths in Python sources and verifies read-only access to the bundled SQLite sample database.

---

## Repository Structure

```text
hetman/
├── .github/workflows/ci.yml     # Automated pytest + Node.js ES module CI
├── data/sample_hetman_lite/     # Bundled reproducible sample SQLite DB & ESPI JSON
├── docs/screenshots/            # Terminal & module previews
├── modules/
│   ├── config.py                # Centralized HETMAN_LITE_DIR / ESPI path resolver
│   ├── etfs/                    # ETF market-data bundle exporter
│   ├── macro/                   # Macro indicators & business-cycle exporter
│   ├── news/                    # GPW ESPI feed ingestion
│   ├── portfolio/               # Portfolio & benchmark bundle exporter
│   └── stocks/                  # GPW equity fundamentals & valuation exporter
├── tests/                       # ~90 automated pytest + Node.js math tests
├── web/                         # Local-first HTML/CSS/ES Module terminal UI
│   ├── data/                    # Compiled JSON bundles consumed by the UI
│   └── js/                      # Pricing engines (options_math.js, quant_models.js) & views
├── DATA_AUDIT.md                # Data provenance & coverage audit
├── .env.example                 # Environment configuration template
└── requirements.txt             # Python dependencies
```

---

## Data Provenance & Disclaimer

Details on bundle coverage, snapshot fallback logic, and read-only source handling are documented in [`DATA_AUDIT.md`](DATA_AUDIT.md).

This project is built strictly for quantitative research, software engineering, and educational purposes. Nothing in this repository constitutes investment advice or a recommendation to buy or sell financial instruments.

## License

Released under the [MIT License](LICENSE).

<!-- HETMAN_QA_START -->
## Weryfikacja jakości, Next-Level QA i moduły Ultra Studio

Stan na 2026-12-26: **122 passed, 1 skipped, 0 failed** w pełnej suicie `pytest` (w tym **4-modułowy Torture Test Suite**, **5-filarowy Next-Level Suite z Playwrightem w Chromium** oraz dedykowane testy jednostkowe i E2E dla wszystkich 4 modułów **Ultra Studio**).

### Moduły Ultra Studio (nowe funkcje analityczne)
* **Bar Replay & Paper Trading (`charts.html`):** trening zagrań świeca po świecy z fizycznym odcięciem przyszłości (zero lookahead bias), sizingiem po ryzyku `%` i `ATR(14)`, konserwatywną realizacją `SL` przed `TP`, prowizją GPW (`0,19%`) i dziennikiem R-multiple.
* **Strategy Tester (`charts.html`):** 5 wbudowanych strategii (`EMA Cross + SMA200`, `RSI Mean Reversion`, `Donchian Turtle`, `MACD Trend`, `SuperTrend + ADX`), realizacja na otwarciu kolejnej świecy, poślizg cenowy (`bps`), prowizja oraz wykres Plotly Equity Curve vs Buy & Hold + Drawdown.
* **Multi-Chart 2x1 + Wykresy Relatywne i 3D (`charts.html`):** układ top-down `W1 + D1` lub zsynchronizowana para `A / B`, silnik siły względnej (`Ratio`, Z-Score spreadu, korelacja krocząca, beta, OU Half-Life) oraz 3-trybowa powierzchnia 3D Plotly.
* **Reverse DCF & Valuation Football Field (`stocks.html`):** solver bisekcji liczący implikowany CAGR FCF wyceniany przez rynek, macierz wrażliwości `WACC x g` (5x5) oraz wykres boiska wycen ECharts (do 7 metod, w tym mnożniki sektorowe Q25/Mediana/Q75).
* **Lokalny Skaner Alertów / Rule Builder (`watchlist.html`):** kreator reguł techniczno-fundamentalnych na 140 spółkach GPW (18 pól, logika `AND/OR`, 4 presety, zapis w `localStorage`, eksport CSV).

### Pokrycie testowe (Torture + Next-Level + Ultra E2E)

| Pakiet testowy | Zakres weryfikacji |
| :--- | :--- |
| `tests/test_torture_*.py` (17 testów) | UTF-8 i brak mojibake, domknięcie HTML5, brak inline `on*=`/`eval`, balans CSS, graf ES Modules, ścisły JSON RFC 8259, inwarianty 140 spółek GPW i 12 ETF-ów, SQLite `PRAGMA integrity_check`, siatka 300+ opcji BSM/SABR/CRR/MC, fuzzing 500 przypadków Watchlisty i stress-test 100+ wskaźników. |
| `tests/test_nextlevel_lookahead_and_golden.py` | **Anti-Lookahead Bias** (brutalne zniszczenie przyszłości po świecy t=150 bez wpływu na t<=150) + **Cross-Language Golden Reference** (niezależny Python `math.erf` / CRR / wskaźniki vs kod JS). |
| `tests/test_nextlevel_perf_and_memory.py` | Twarde budżety czasowe (Watchlista 6x < 800ms, 2000 BSM < 300ms, cały katalog wskaźników < 2500ms, MC 10k < 2000ms) + stress-test retencji sterty Node (`--expose-gc`). |
| `tests/test_nextlevel_playwright_e2e.py` | Prawdziwy Chromium na wszystkich stronach `web/*.html` (desktop 1440px + mobile 390px): zero `pageerror`, zero `console.error`, zero lokalnych 404/500, zero horizontal overflow oraz audyt wycieków DOM/JSHeap przez Chrome DevTools Protocol. |
| `tests/test_ultra_stage2*.py` (8 testów) | Konserwacja kapitału, SL-before-TP, tożsamości `A/A` i macierze 3D, Cross-Language DCF i sweep 140 spółek GPW, logika `AND/OR` + pełne testy E2E w Chromium dla wszystkich 4 modułów Ultra Studio. |

**Odtworzenie pełnej suity lokalnie:**
```bash
pytest -v
```
<!-- HETMAN_QA_END -->
