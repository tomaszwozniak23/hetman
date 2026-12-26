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
## Weryfikacja jakości i Torture Test Suite

Stan na 2026-12-26: **wszystkie 109/109 testów automatycznych przechodzą (100% pass)**, w tym **4-modułowy Torture Test Suite (17/17)** weryfikujący cały stos od HTML/CSS i grafu ES Modules po inwarianty danych GPW oraz matematykę wyceny i wskaźników.

| Moduł testowy | Testy | Co weryfikuje (tryb restrykcyjny) |
| :--- | :---: | :--- |
| tests/test_torture_html_and_wiring.py | 7/7 | Ścisły UTF-8 i brak mojibake w całym repo, domknięcie tagów HTML5 i unikalność id, istnienie wszystkich lokalnych href/src, audyt bezpieczeństwa (brak inline on*= i eval), balans klamer CSS, składnia node --check + pełny graf import/export ES Modules, brak martwych getElementById(). |
| tests/test_torture_backend_and_data.py | 5/5 | Kompilacja AST Pythona i brak zaszytych ścieżek dyskowych, ścisły JSON RFC 8259 (zero NaN/Infinity), głębokie inwarianty 140 spółek GPW (ceny, RSI, ATR, wstęgi Bollingera, MoS, monotoniczność scenariuszy 3Y bear <= base <= bull, obecność plików detail_file), kompletność metadanych i historii OHLC 12 ETF-ów, PRAGMA integrity_check oraz reguły OHLC w SQLite. |
| tests/test_torture_quant_math.py | 3/3 | Siatka 300+ kombinacji Black-Scholes-Merton (parytet Put-Call, granice braku arbitrażu Mertona, weryfikacja numeryczna wszystkich 5 Greków różnicami skończonymi, 40 round-tripów solvera IV, Iron Condor), SABR (dodatniość i skośność), drzewo CRR (American >= European i >= intrinsic w 24 wariantach), Monte Carlo egzotyków (determinizm ziarna, redukcja MCSE przez Antithetic Variates) oraz fuzzing 500 złośliwych przypadków w silniku Watchlisty Okazji (limity płynności 1% obrotu 20D, koncentracji 10% w Long Term, blokada Swing Long poniżej SMA200, monotoniczność FV Pro). |
| tests/test_torture_indicators_and_stats.py | 2/2 | Inwarianty wskaźników technicznych na seriach skrajnych (płaska, czysty trend wzrostowy/spadkowy, losowa, zerowy wolumen, mikro-seria 5 świec), stress-test pełnego katalogu INDICATOR_CATALOG (100+ wywołań bez Infinity i wyjątków) oraz sanity-check modułów statystycznych i portfelowych. |

**Błędy wykryte i usunięte w trakcie audytu:**
* naprawiono podwójne kodowanie UTF-8 (mojibake) w modules/bonds/*.py oraz web/data/bonds_bundle.json,
* znormalizowano 27 odwróconych scenariuszy 3Y (bear <= base <= bull) w danych wycen spółek i dodano stały guard _enforce_3y_order w eksporterze,
* usunięto ostatnie inline handlery onerror z web/index.html (przeniesione na czyste listenery w web/js/app.js) oraz SyntaxWarning w modules/macro_open_sources.py.

**Odtworzenie testów lokalnie:**
```bash
pytest -q
pytest -v tests/test_torture_html_and_wiring.py tests/test_torture_backend_and_data.py tests/test_torture_quant_math.py tests/test_torture_indicators_and_stats.py
```
<!-- HETMAN_QA_END -->
