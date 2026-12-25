<p align="center">
  <img src="web/assets/hetman-logo.svg" alt="HETMAN Terminal" width="180" />
</p>

<h1 align="center">HETMAN — Otwarty Terminal Analityczny dla Rynku Polskiego (GPW)</h1>

<p align="center">
  <strong>Akcje GPW · ETF-y · Backtesting 1:1 &amp; Monte Carlo · Wykresy AT · Obligacje MF/Catalyst · Laboratorium Makro 3D · Kalendarz · Kurs Maklerski</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript" />
  <img src="https://img.shields.io/badge/ECharts-5-AA344D?style=for-the-badge&logo=apacheecharts&logoColor=white" alt="ECharts 5" />
  <img src="https://img.shields.io/badge/Lightweight%20Charts-v5-2962FF?style=for-the-badge" alt="Lightweight Charts v5" />
  <img src="https://img.shields.io/badge/FINOS%20Perspective-DataGrid-10B981?style=for-the-badge" alt="FINOS Perspective" />
  <img src="https://img.shields.io/badge/Testy%20pytest-20%20modu%C5%82%C3%B3w-00C087?style=for-the-badge" alt="Testy" />
</p>

<p align="center">
  <a href="#zakres-danych-i-silnika">Zakres danych</a> •
  <a href="#architektura-systemu-i-przepływ-danych">Architektura</a> •
  <a href="#moduły-terminala">Moduły terminala</a> •
  <a href="#metodologia-obliczeniowa-latex">Metodologia (LaTeX)</a> •
  <a href="#szybki-start">Szybki start</a> •
  <a href="#zastrzeżenia-prawne">Zastrzeżenia</a>
</p>

---

## Flagship Modules & Visual Preview

> **Focus:** While Hetman includes a full GPW research workspace, the core quantitative engineering lives in two flagship engines: **Derivatives & Quant Lab** (Black-Scholes-Merton, Hagan SABR, CRR American trees, Heston SV vs GBM Monte Carlo with Antithetic Variates) and the **Portfolio & Strategy Backtesting Engine**.

![Hetman Terminal Overview](docs/screenshots/intro-page.png)

### 1. Derivatives & Quant Lab (`web/options.html` · `web/js/quant_models.js`)
* Analytical **Hagan (2002) SABR** implied volatility surface (30D / 90D / 180D skew & smile calibration).
* **CRR Binomial Tree** (`N = 160`) American option pricer with Early Exercise Premium vs European BSM.
* **Heston Stochastic Volatility vs GBM Monte Carlo** for European, Asian, Knock-Out Barrier, and Digital options with **Antithetic Variates**, live MCSE/VRF convergence diagnostics, and Feller condition checks.

![Derivatives and Quant Lab](docs/screenshots/option.png)

### 2. Backtesting Engine (`web/js/backtest*.js` · `modules/portfolio/`)
* Deterministic historical strategy simulation, drawdown profiling, and fee-aware portfolio optimization verified by automated unit and parity tests.

![Backtesting Engine](docs/screenshots/backtesting.png)

<details>
<summary><b>Additional Workspace Modules (Charts, Stock Scanner, Macro, Courses & Forum)</b></summary>

| Module | Preview |
| :--- | :--- |
| **Interactive Charts & Indicators** | ![Charts](docs/screenshots/chart.png) |
| **GPW Equity Scanner** | ![Stock Scanner](docs/screenshots/stock-analyze-scanner.png) |
| **Company Valuation Dossier** | ![Stock Profile](docs/screenshots/stock-analyze-profile.png) |
| **Macro & Cycle Clock** | ![Macro Lab](docs/screenshots/macro.png) |
| **Education & Courses** | ![Courses](docs/screenshots/courses.png) |
| **Research Forum** | ![Forum](docs/screenshots/forum.png) |

</details>

## Dlaczego powstał HETMAN?

Większość popularnych narzędzi ilościowych (Portfolio Visualizer, TradingView, terminale makro) jest projektowana pod rynek amerykański, USD i amerykańskie CPI — bez uwzględnienia realiów **Giełdy Papierów Wartościowych w Warszawie**, polskiej inflacji **GUS**, **podatku Belki (19%)**, detalicznych obligacji **Skarbu Państwa (EDO/COI/TOS)** czy rejestru krótkiej sprzedaży **KNF**.

**HETMAN** łączy lokalny pipeline ETL w Pythonie z szybkim, w 100% przeglądarkowym terminalem analitycznym (bez backendu serwerowego, bez abonamentów i bez paywalla). Wszystkie symulacje portfelowe, ścieżki Monte Carlo, wskaźniki techniczne oraz procedury statystyczne działają lokalnie po stronie przeglądarki na zweryfikowanych szeregach czasowych.

---

## Zakres danych i silnika

Stan bazy wyeksportowanej na dzień **2026-12-23**:

| Obszar | Aktualny zakres | Kluczowe źródła i technologie |
|---|---|---|
| **Spółki GPW (`stocks.html`)** | **140 spółek** (w tym **104** z konsensusem / Target Price BM) | OHLCV + sprawozdania PIT + KNF Short Interest (31 pozycji) + Yahoo Finance |
| **Fundusze ETF (`etf.html`)** | **14 ETF-ów** (GPW & globalne) | OHLCV + metadane emitentów (TER, replikacja, IKE/IKZE, hedgowanie PLN) |
| **Szeregi makro (`macro_lab.html`)** | **393 szeregów czasowych** | GUS DBW & BDL · Eurostat · NBP · Global Macro Database (GMD) · NY Fed GSCPI |
| **Silnik statystyczny i 3D** | **104 metod** (w tym **10 modeli 3D WebGL**) | OLS, kointegracja, ADF, VaR/CVaR, stress-testing, Plotly WebGL |
| **Terminal wykresów (`charts.html`)** | **108+ wskaźników AT** + własne skrypty JS | Lightweight Charts v5 · Auto-Fibonacci · Volume Profile / Delta EOD · Quant Assistant |
| **Kalendarz rynkowy (`calendar.html`)** | **1428 zdarzeń** | Publikacje makro, wyniki kwartalne, dywidendy i dni odcięcia |
| **Zestaw testów (`tests/`)** | **20 plików testowych** | `pytest` (walidacja ETL, matematyki obligacji, silnika portfelowego i wskaźników AT) |

### Pokrycie GPW — segmenty indeksowe i największe sektory

```mermaid
pie showData
    title Pokrycie spółek GPW według segmentu indeksowego (140 spółek)
    "sWIG80" : 80
    "mWIG40" : 40
    "WIG20" : 20
```

```mermaid
xychart-beta
    title "Największe sektory GPW w bazie (liczba spółek)"
    x-axis ["industrials", "tech_it", "retail", "healthcare", "banks", "construction", "real_estate", "gaming"]
    y-axis "Spółki" 0 --> 24
    bar [20, 17, 13, 12, 10, 9, 8, 7]
```

---

## Architektura systemu i przepływ danych

HETMAN oddziela pobieranie i czyszczenie danych (**warstwa ETL w Pythonie**) od interaktywnej analityki (**silniki ES Modules w przeglądarce**). Interfejs działa natychmiastowo bez serwera aplikacji i może być uruchamiany lokalnie jednym poleceniem lub serwowany statycznie.

```mermaid
flowchart LR
    subgraph SRC["1. Źródła danych"]
        S1["GPW / OHLCV / PIT"]
        S2["GUS DBW & BDL / Eurostat / NBP"]
        S3["KNF Short Interest & MF Obligacje"]
        S4["Yahoo Finance (konsensus BM / bilanse)"]
    end

    subgraph ETL["2. Pipeline ETL (Python · modules/)"]
        E1["export_stocks_bundle.py<br/>+ enrich_extended_metrics.py"]
        E2["export_etf_bundle.py<br/>+ export_portfolio_bundle.py"]
        E3["run_all_macro.py<br/>+ export_macro_lab.py"]
        E4["bonds/* & fetch_calendar.py<br/>+ fetch_gpw_news.py"]
    end

    subgraph DATA["3. Lekkie pakiety JSON (web/data/)"]
        D1["stocks_bundle.json + stocks/*.json"]
        D2["etf_bundle.json + portfolio_bundle.json"]
        D3["macro_lab_bundle.json + bonds_bundle.json"]
        D4["calendar_bundle.json + news_bundle.json"]
    end

    subgraph UI["4. Silniki przeglądarkowe (web/)"]
        U1["Wykresy AT & Quant<br/>(Lightweight Charts v5)"]
        U2["Portfel 1:1 & Monte Carlo<br/>(ECharts 5)"]
        U3["Skaner Akcji & ETF<br/>(FINOS Perspective + 8 zakładek)"]
        U4["Makro Lab 3D, Obligacje,<br/>Kalendarz & Kurs MPW"]
    end

    S1 --> E1 & E2
    S4 --> E1
    S2 --> E3 & E4
    S3 --> E1 & E4

    E1 --> D1
    E2 --> D2
    E3 --> D3
    E4 --> D4

    D1 --> U1 & U3
    D2 --> U1 & U2 & U3
    D3 --> U2 & U4
    D4 --> U3 & U4
```

---

## Moduły terminala

### 1. Portfel & Backtesting 1:1 + Monte Carlo (`web/portfolio.html`)
Symulator portfelowy odwzorowujący **1:1 raporty klasy Portfolio Visualizer**, dopasowany do inwestora w PLN:
* **Realistyczne koszty i podatki:** prowizje maklerskie, roczny TER, koszt pożyczki pozycji SHORT, rebalansowanie (`Brak / M / Q / Y`) oraz opcjonalny **podatek Belki (19%)**.
* **Optymalizacja alokacji:** wagi ręczne lub optymalizatory ilościowe (*Max Sharpe*, *Min Variance*, *Risk Parity*, *Equal Weight*) z limitem maksymalnej wagi pozycji.
* **7 podzakładek raportu (`portfolio_pv_suite.js`):**
  1. **Podsumowanie & Wzrost:** Donut alokacji, kafelki *Highlights*, komentarz wynikowy, *Performance Summary*, wykres **Portfolio Growth** z przełącznikami **skali logarytmicznej** i **korekty o polską inflację CPI (GUS DBW + Eurostat HICP)**, *Annual Returns* i *Trailing Returns* (3M / YTD / 1R / 3L / 5L / 10L / Pełny).
  2. **Aktywny zwrot & Rynek:** *Annualized Active Return*, skumulowana dekompozycja aktywnego zwrotu na składniki, *Rolling Active Return* oraz analiza *Up vs. Down Market* (tabela trafień + decyle benchmarku).
  3. **Metryki (31) & Zwroty:** pełna tabela 31 wskaźników (Sharpe, Sortino, Treynor, Calmar, $M^2$, Tracking Error, Information Ratio, Skewness, Excess Kurtosis, VaR 5% hist./analit., CVaR 5%, Upside/Downside Capture, SWR, PWR, Gain/Loss Ratio) + tabele zwrotów rocznych (z kolumną CPI PL) i miesięcznych.
  4. **Obsunięcia (Drawdowns):** wykres *Underwater*, zachowanie w okresach stresu (COVID-19, 2022 itp.) oraz Top 10 najgorszych obsunięć z czasem spadku, odbudowy i przebywania pod wodą.
  5. **Składniki & Dekompozycja:** klasy aktywów, sektory, macierz korelacji miesięcznych, **Return Decomposition (PLN)** oraz **Risk Decomposition (%)** metodą Eulera.
  6. **Zwroty kroczące (Rolling):** okna 1R / 3L / 5L / 7L / 10L (średnia, max, min) i wykresy porównawcze z benchmarkiem.
  7. **Symulacja Monte Carlo:** 1 000–5 000 ścieżek (**Bootstrap blokowy 3M** zachowujący grube ogony albo **Parametryczny GBM**), dopłaty/wypłaty miesięczne, tryb realny/nominalny, **Fan Chart (P10 / P25 / P50 / P75 / P90)**, histogram kapitału końcowego i tabela percentyli P5–P95.

```mermaid
sequenceDiagram
    actor U as Inwestor (PLN)
    participant UI as portfolio.html / portfolio.js
    participant ENG as portfolio_engine.js
    participant PV as portfolio_pv_suite.js
    participant CPI as macro_lab_bundle.json (GUS CPI)

    U->>UI: Dobór aktywów, wag, rebalansu, Belki i horyzontu
    UI->>ENG: runPortfolioBacktest()
    ENG->>ENG: Wyrównanie sesji, opłaty, TER, SHORT, optymalizacja
    ENG-->>UI: Krzywe dzienne + metryki + pv_raw
    UI->>PV: renderPortfolioVisualizerSuite(result)
    PV->>CPI: Pobranie miesięcznego indeksu CPI PL (GUS + HICP)
    CPI-->>PV: Szereg deflatora inflacyjnego
    PV->>PV: Agregacja miesięczna, 31 metryk, dekompozycja Eulera, Top 10 DD
    PV->>PV: Symulacja Monte Carlo (1000-5000 ścieżek, Bootstrap 3M / GBM)
    PV-->>U: 7 interaktywnych zakładek (ECharts 5) + eksport CSV/XLSX
```

### 2. Skaner Akcji GPW & Karta Spółki (`web/stocks.html`)
* **8 wyspecjalizowanych zakładek kolumn (+ Własny widok i FINOS Perspective):**
  * **Informacje:** Sektor, Debiut/historia, Free Float %, Target Price (BM), Potencjał BM %, Ocena analityków, FV Pro 12M, Upside FV Pro %, Rating Hetman.
  * **Dane rynkowe:** Kurs, 1D %, Open, High/Low, Gap %, śr. wolumen 30D, Cena × Wolumen, stopy zwrotu (1W/1M/3M/6M/YTD/1Y), Beta vs WIG20, zmienność r/r.
  * **Techniczne:** **Aroon** (Up/Down/Osc), **ADR / ADR %**, **Bollinger Bands** (%B i szerokość), **Stochastic RSI**, **SMA (20/50/200)**, **RSI (14)**, **MFI (14)**, Momentum, syntetyczny **Rating oscylatorów** i **Rating średnich**.
  * **Finansowe:** RZiS (przychody, koszt sprzedaży i estymacja, zysk brutto, R&D, EBIT, EBITDA, zysk netto, Basic/Diluted EPS), przepływy (CFO, CFI, CFF, FCF i estymacja, DCF) oraz bilans (gotówka, goodwill, dług netto/całkowity, kapitał własny, zobowiązania).
  * **Wycena:** Earnings Yield (%), EV/MCap %, EV/EBITDA, EV/Sales, EV/FCF, Price/Sales, Price/NWC, P/E, P/B, Strefa MoS.
  * **Wzrost:** dynamiki r/r (przychody, EBITDA, EBIT, zysk netto, EPS, FCF) + CAGR 3Y.
  * **Marże i Zdrowie:** marże (brutto, EBITDA, EBIT, netto, FCF), rentowność (**ROA, ROE, ROCE, ROIC**), płynność (Current/Quick/Cash Ratio), dźwignia (Debt/Assets, Debt/EBITDA, Debt/Capital, Asset/Equity, EBITDA Interest Coverage), BVPS, liczba pracowników, przychód/pracownika oraz modele jakości i ryzyka upadłości (**Piotroski F-Score**, **Altman Z-Score**, **Zmijewski X-Score**).
  * **Dywidendy:** DPS, stopa dywidendy %, Payout / EPS % i Payout / FCF %.
* **Pojedynek na Karcie Spółki:** zestawienie **Rekomendacji Biur Maklerskich** (Target min/mediana/max, rozkład głosów, lista ostatnich raportów) obok **Wyceny modelowej Hetman (FV Pro / FV Std / Strefa MoS)** na wspólnej osi cenowej, uzupełnione o *Football Pitch*, kalkulator DCF / Reverse DCF, radar krótkiej sprzedaży **KNF**, zegar cyklu makro i backtest PIT.

### 3. Terminal Wykresów AT & Quant (`web/charts.html`)
* **Silnik Lightweight Charts v5** + **Plotly.js (3D WebGL)**, tryby świecowe / Heikin-Ashi / OHLC / obszar / linia.
* **108+ wskaźników technicznych**, resizowalne i zwijane panele pod wykresem z podglądem wartości *live* przy ruchu kursora.
* **1-klikowe Auto-Fibonacci** (wykrywanie widocznego impulsu, odwracanie kierunku, strefa 38,2%–61,8%) oraz rysunki zapisywane per instrument.
* **Edytor własnych skryptów JS (`Moje skrypty`):** proste wzory 1-linijkowe (`EMA(20) - EMA(50)`) oraz wieloliniowe skrypty JavaScript z dostępem do `bars`, `Open`, `High`, `Low`, `Close`, `Volume`, `SMA`, `EMA`, `RSI`, `ATR`, `STDEV`, `HIGHEST`, `LOWEST` — jako panel albo nakładka na cenę.
* **Quant Assistant:** deterministyczna analiza struktury rynku (SMC, churn, momentum thrust, ARIMA, Volume Profile / Delta EOD).

### 4. ETF-y, Obligacje, Laboratorium Makro 3D, Kalendarz i Szkolenia
* **ETF-y (`web/etf.html`):** skaner z zakładkami *Informacje*, *Dane rynkowe*, *Techniczne* (Aroon, ADR%, Stoch RSI, MFI, ratingi), *Ryzyko i Jakość* oraz *Koszty i Dywidendy*; składniki indeksu, kalkulator DCA (konto zwykłe / IKE / IKZE) i macierz korelacji.
* **Obligacje (`web/bonds.html`):** kalkulator i porównywarka detalicznych obligacji skarbowych MF (EDO, COI, TOS, ROR, DOR, OTS) oraz rynku Catalyst z uwzględnieniem inflacji i podatku Belki.
* **Laboratorium Makro & Statystyka (`web/macro_lab.html`):** 393 szeregów makroekonomicznych, 104 procedur statystycznych (OLS, ADF, kointegracja, VaR/CVaR) i 10 powierzchni 3D WebGL.
* **Kalendarz (`web/calendar.html`) & Kurs Maklerski (`web/broker_course.html`, `web/training.html`):** kalendarz 1428 zdarzeń rynkowych oraz interaktywny moduł przygotowania do egzaminu KNF (Makler Papierów Wartościowych).

---

## Metodologia obliczeniowa (LaTeX)

<details>
<summary><strong>1. Dekompozycja ryzyka Eulera i miary portfelowe (Portfolio Visualizer 1:1)</strong></summary>

Dla portfela o wektorze wag $w = (w_1, \dots, w_n)^T$ i macierzy kowariancji miesięcznych stóp zwrotu $\Sigma$:

$$\sigma_p = \sqrt{w^T \Sigma w}, \qquad \text{RC}_i = \frac{w_i \, (\Sigma w)_i}{w^T \Sigma w} \cdot 100\%, \qquad \sum_{i=1}^{n} \text{RC}_i = 100\%$$

Wybrane miary ryzyka i efektywności (annualizowane z danych miesięcznych):

$$\text{Sharpe} = \frac{\bar{r}_p - r_f}{\sigma_p}\sqrt{12}, \qquad \text{Sortino} = \frac{\bar{r}_p - r_f}{\sigma_{\text{down}}}\sqrt{12}, \qquad \text{IR} = \frac{\text{CAGR}_p - \text{CAGR}_b}{\text{TE}}$$

$$M^2 = r_f + \text{Sharpe}_p \cdot \sigma_b, \qquad \text{VaR}^{\text{analit.}}_{5\%} = -\left(\bar{r}_p - 1{,}6449 \cdot \sigma_{p,m}\right)$$

Korekta realna (siła nabywcza w PLN) bazuje na miesięcznym indeksie CPI GUS DBW (uzupełnionym wstecz o Eurostat HICP):

$$W^{\text{real}}_t = \frac{W^{\text{nom}}_t}{\prod_{k=1}^{t} (1 + \pi_k)}$$

</details>

<details>
<summary><strong>2. Symulacja Monte Carlo (Bootstrap blokowy 3M vs. Parametryczny GBM)</strong></summary>

Silnik generuje $N \in [1000, 5000]$ trajektorii miesięcznych dla horyzontu $T$ lat z opcjonalnym przepływem miesięcznym $C$ (dopłata/wypłata) i deflatorem inflacyjnym $\pi_m$:

$$W_{t} = \max\!\left(0,\; W_{t-1}\left(\frac{1 + r_t}{1 + \pi_m}\right) + C\right)$$

* **Bootstrap blokowy (3M):** losowanie ciągłych 3-miesięcznych bloków z empirycznego rozkładu zwrotów — zachowuje skośność, grube ogony (excess kurtosis) i krótkookresową autokorelację zmienności.
* **Parametryczny GBM:** losowanie log-normalne $r_t = \exp\!\left((\ln(1+\mu) - \tfrac{1}{2}\sigma^2) + \sigma Z_t\right) - 1$, gdzie $Z_t \sim \mathcal{N}(0,1)$ (transformacja Boxa-Mullera).

</details>

<details>
<summary><strong>3. Modele jakości finansowej i ryzyka upadłości (Piotroski, Altman, Żmijewski)</strong></summary>

* **Piotroski F-Score ($0$–$9$):** suma 9 binarnych kryteriów z obszarów rentowności ($\text{NI}>0$, $\text{CFO}>0$, $\text{CFO}>\text{NI}$, $\Delta \text{ROA}>0$), dźwigni i płynności ($\Delta \text{Leverage}\le 0$, $\Delta \text{CR}>0$, brak rozwodnienia akcji) oraz efektywności operacyjnej ($\Delta \text{Marża}>0$, $\Delta \text{Rotacja aktywów}>0$).
* **Altman Z-Score** *(dla spółek niefinansowych)*:

$$Z = 1{,}2\,\frac{\text{NWC}}{\text{TA}} + 1{,}4\,\frac{\text{RE}}{\text{TA}} + 3{,}3\,\frac{\text{EBIT}}{\text{TA}} + 0{,}6\,\frac{\text{MCap}}{\text{TL}} + 1{,}0\,\frac{\text{Rev}}{\text{TA}}$$

* **Zmijewski X-Score** *(model probitowy — niższa wartość oznacza bezpieczniejszy bilans)*:

$$X = -4{,}336 - 4{,}513\,\frac{\text{NI}}{\text{TA}} + 5{,}679\,\frac{\text{TL}}{\text{TA}} + 0{,}004\,\frac{\text{CA}}{\text{CL}}$$

</details>

<details>
<summary><strong>4. Wskaźniki techniczne i syntetyczne ratingi</strong></summary>

* **Aroon (25):** $\text{Aroon Up} = \frac{25 - d_{\max}}{25}\cdot 100$, $\text{Aroon Down} = \frac{25 - d_{\min}}{25}\cdot 100$, $\text{Osc} = \text{Up} - \text{Down}$.
* **ADR % (14):** $\text{ADR\%} = \left(\frac{1}{14}\sum_{i=1}^{14} \frac{H_i}{L_i} - 1\right)\cdot 100\%$.
* **Bollinger %B (20, 2):** $\%B = \frac{C - \text{BB}_{\text{lower}}}{\text{BB}_{\text{upper}} - \text{BB}_{\text{lower}}}\cdot 100\%$.
* **Rating oscylatorów & średnich:** agregacja sygnałów z RSI(14), Stoch RSI, MFI(14), Momentum(10), Aroon Osc i MACD Hist (oscylatory) oraz położenia ceny względem SMA/EMA dla okresów 10, 20, 50, 100 i 200 (średnie).

</details>

---

## Struktura projektu

```text
hetman/
├── modules/
│   ├── stocks/           # Eksporter GPW, profile spółek, enrich_extended_metrics.py
│   ├── etfs/             # Eksporter i metryki ETF-ów
│   ├── portfolio/        # Budowa pakietu benchmarków i danych portfelowych
│   ├── bonds/            # Silnik obligacji skarbowych MF i Catalyst
│   ├── macro/            # Eksport laboratorium makro + konektory GUS/Eurostat/NBP/GMD
│   ├── macro_calendar/   # Scraper i parser kalendarza makro/rynkowego
│   ├── news/             # Agregacja komunikatów GPW / ESPI
│   └── training/         # Generator bazy kursu maklerskiego (MPW)
├── web/
│   ├── index.html        # Strona główna terminala
│   ├── charts.html       # Terminal wykresów AT & Quant (Lightweight Charts v5)
│   ├── portfolio.html    # Portfel, Backtesting 1:1 & Monte Carlo (ECharts 5)
│   ├── stocks.html       # Skaner 140 spółek GPW, karta spółki, DCF, KNF shorts
│   ├── etf.html          # Skaner ETF, kalkulator DCA (IKE/IKZE) i korelacje
│   ├── bonds.html        # Obligacje skarbowe MF & Catalyst
│   ├── macro_lab.html    # Laboratorium makro i statystyka 3D WebGL
│   ├── calendar.html     # Kalendarz makro, wyników i dywidend
│   ├── broker_course.html# Kurs i testy pod egzamin Maklera Papierów Wartościowych
│   ├── assets/           # Style CSS, ikony SVG, logotypy spółek
│   └── js/               # Silniki obliczeniowe ES Modules (bez bundlera)
├── data/                 # Metadane i konfiguracje ofert (cache ignorowane przez Git)
└── tests/                # Zestaw 20 modułów testów pytest
```

---

## Szybki start

### 1. Klonowanie i instalacja środowiska (Windows PowerShell)

```powershell
git clone https://github.com/tomaszwozniak23/hetman.git
cd hetman
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Uruchomienie lokalnego terminala

```powershell
python -m http.server 8000 --directory web
```

Następnie otwórz w przeglądarce **`http://localhost:8000/`**.

### 3. Odświeżanie danych i wzbogacanie metryk (ETL)

```powershell
# Przeliczenie rozszerzonych wskaźników AT, finansowych, Piotroski/Altman/Zmijewski (lokalnie, ~3s)
.\.venv\Scripts\python.exe modules\stocks\enrich_extended_metrics.py

# Opcjonalnie: dociągnięcie konsensusu BM, Target Price i rozszerzonych bilansów (z lokalnym cache)
.\.venv\Scripts\python.exe modules\stocks\enrich_extended_metrics.py --sync-yf

# Odświeżenie pakietu makroekonomicznego i kalendarza
.\.venv\Scripts\python.exe modules\run_all_macro.py
.\.venv\Scripts\python.exe -m modules.macro_calendar.fetch_calendar
```

### 4. Testy automatyczne

```powershell
.\.venv\Scripts\pytest.exe -q
```

---

## Zastrzeżenia prawne

> **Nota edukacyjno-analityczna:** Projekt **HETMAN** ma charakter wyłącznie edukacyjny, badawczy i analityczny. Żadne wyceny modelowe (FV Pro, FV Std, DCF, Reverse DCF), scoringi jakościowe, wskaźniki techniczne, backtesty historyczne ani symulacje Monte Carlo **nie stanowią rekomendacji inwestycyjnej**, porady finansowej, podatkowej ani prawnej w rozumieniu rozporządzenia MAR oraz ustawy o obrocie instrumentami finansowymi. Wyniki historyczne nie gwarantują osiągnięcia podobnych stóp zwrotu w przyszłości.
