"""Generator pelnej bazy Kursu 02: QUANT — Od zera do strategii (9 rozdzialow, 49 tematow, 27 zadan, egzamin 43 pkt)."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_PATH = ROOT / "web" / "data" / "quant_course_full.json"


def lesson(
    lid: str,
    title: str,
    plain: str,
    what: str,
    why: str,
    formulas: list[str],
    legend: str,
    finance_use: str,
    example: str,
    steps: list[str],
    trap: str,
    is_code_formula: bool = False,
) -> dict:
    return {
        "id": lid,
        "title": title,
        "plain": plain,
        "what": what,
        "why": why,
        "formulas": formulas,
        "is_code_formula": is_code_formula,
        "legend": legend,
        "finance_use": finance_use,
        "example": example,
        "steps": steps,
        "trap": trap,
    }


def build_course() -> dict:
    return {
        "id": "quant-course",
        "code": "02",
        "title": "QUANT — Od zera do strategii",
        "subtitle": "Łopatologicznie · po co · wzory · przykłady · kod · zadania · test końcowy",
        "version": "2.0",
        "origin": "Program oparty na materiale „Quant — Od zera do strategii” (seria @tahir.quant, rozwinięta i uzupełniona o interaktywne laboratoria HETMAN).",
        "disclaimer": "Materiał ma charakter wyłącznie edukacyjny i nie stanowi porady ani rekomendacji inwestycyjnej. Przykłady kodu korzystają z numpy, pandas i scikit-learn.",
        "intro_roles": [
            {"role": "Quant Researcher", "desc": "Szuka strategii, testuje hipotezy statystyczne i waliduje sygnały na danych historycznych."},
            {"role": "Quant Developer", "desc": "Buduje szybkie systemy przetwarzania danych, silniki backtestingu i infrastrukturę wykonania."},
            {"role": "Quant Trader", "desc": "Podejmuje decyzje rynkowe, zarządza ekspozycją i pilnuje limitów ryzyka w czasie rzeczywistym."},
        ],
        "roadmap": [
            {"stage": "Fundamenty", "chapters": "Rozdziały 1, 2, 3", "time": "4–6 miesięcy"},
            {"stage": "Dane i rynki", "chapters": "Rozdziały 4, 6", "time": "3–4 miesiące"},
            {"stage": "Zaawansowane", "chapters": "Rozdziały 5, 7, 8", "time": "4–6 miesięcy"},
            {"stage": "Własny projekt", "chapters": "Rozdział 9", "time": "2–3 miesiące"},
        ],
        "symbols": [
            {"sym": r"\Sigma", "meaning": "suma: dodaj wszystko po kolei"},
            {"sym": r"\sqrt{x}", "meaning": "pierwiastek, np. √9 = 3"},
            {"sym": r"x^2", "meaning": "x razy x (kwadrat liczby)"},
            {"sym": r"e", "meaning": "ok. 2,718 — podstawa wzrostu ciągłego"},
            {"sym": r"\ln", "meaning": "logarytm naturalny — odwrotność e do potęgi"},
            {"sym": r"\sigma", "meaning": "odchylenie standardowe, zmienność (sigma)"},
            {"sym": r"\mu", "meaning": "średnia / dryf (mi)"},
            {"sym": r"\alpha", "meaning": "wynik niewyjaśniony czynnikami rynkowymi (alfa)"},
            {"sym": r"\beta", "meaning": "wrażliwość na czynnik, np. rynek (beta)"},
            {"sym": r"\rho", "meaning": "korelacja, od −1 do +1 (ro)"},
            {"sym": r"dx", "meaning": "bardzo mała zmiana x"},
            {"sym": r"P(A \mid B)", "meaning": "szansa zajścia A, gdy wiemy, że zaszło B"},
            {"sym": r"@", "meaning": "operator mnożenia macierzy w Pythonie (NumPy)"},
        ],
        "glossary": [
            {"term": "Aktywo", "def": "Coś o wartości rynkowej, czym można handlować (akcja, obligacja, waluta, surowiec)."},
            {"term": "Arbitraż", "def": "Zysk z różnicy cen tego samego lub powiązanego aktywa bez ryzyka (w teorii)."},
            {"term": "Backtest", "def": "Test reguł strategii na danych historycznych z uwzględnieniem kosztów i poślizgu."},
            {"term": "Benchmark", "def": "Punkt odniesienia do oceny wyników, np. WIG20, mWIG40TR lub S&P 500."},
            {"term": "Dźwignia", "def": "Handel kwotą większą niż własny wkład — powiększa zarówno zyski, jak i straty."},
            {"term": "Hedging", "def": "Zabezpieczanie portfela przed niekorzystnym ruchem ceny lub ryzykiem rynkowym."},
            {"term": "Kowariancja", "def": "Miara wspólnego kierunku i skali zmian dwóch wielkości."},
            {"term": "Long", "def": "Pozycja długa — zarabia na wzroście ceny instrumentu."},
            {"term": "Short", "def": "Pozycja krótka — zarabia na spadku ceny instrumentu."},
            {"term": "Portfel", "def": "Zestaw wszystkich posiadanych pozycji i gotówki wraz z ich wagami."},
            {"term": "Poślizg (slippage)", "def": "Różnica między ceną oczekiwaną a faktycznie uzyskaną przy realizacji zlecenia."},
            {"term": "Sharpe", "def": "Zysk ponad stopę bez ryzyka przypadający na jednostkę zmienności (ryzyka)."},
            {"term": "Sygnał", "def": "Jednoznaczna reguła lub liczba mówiąca systemowi, jaką zająć pozycję."},
            {"term": "Zwrot", "def": "Procentowa zmiana wartości instrumentu lub portfela w danym okresie."},
            {"term": "Zmienność", "def": "Wielkość wahań ceny (zwykle odchylenie standardowe zwrotów) — bez wskazania kierunku."},
        ],
        "modules": [
            # ============================================================
            # ROZDZIAŁ 1: MATEMATYKA
            # ============================================================
            {
                "id": "01",
                "title": "Matematyka",
                "stage": "Fundamenty",
                "minutes": 55,
                "tagline": "Matematyka to język, którym quant opisuje rynek. Nie musisz być geniuszem, ale musisz rozumieć, co liczysz.",
                "lab_id": "lab_math",
                "lab_title": "Lab 01: Portfel wektorowy, Optimum zysku i Metoda Newtona",
                "warmup": [
                    {
                        "title": "Rozgrzewka: Algebra liniowa od zera",
                        "points": [
                            "Wektor ilości q = (10, 5, 2) i wektor cen p = (20, 40, 100) → wartość portfela to iloczyn skalarny: 10×20 + 5×40 + 2×100 = 600 zł.",
                            "Dodawanie wektorów (10, 5, 2) + (1, −5, 0) = (11, 0, 2) oznacza transakcję: dokup 1 A, sprzedaj wszystkie B.",
                            "Mnożenie macierzy 3×2 przez wektor o 2 wagach daje wektor 3 zwrotów dziennych portfela.",
                            "Ryzyko 2 spółek: wariancja = w1²·σ1² + w2²·σ2² + 2·w1·w2·cov. Dla w=(0,5; 0,5), σ=(20%, 10%), cov=0,01 daje √0,0175 ≈ 13,2%.",
                        ],
                    },
                    {
                        "title": "Rozgrzewka: Pochodne i całki od zera",
                        "points": [
                            "Dla f(x)=x² przy x=3 wynik to 9; przy x=3,01 wynik to 9,0601. Przyrost 0,0601 / 0,01 = 6,01 → w granicy 2x = 6.",
                            "Całka z y=x na [0, 2] to pole trójkąta równe 2. Dla dowolnej krzywej całka dzieli pole na cienkie paski i je sumuje.",
                        ],
                    },
                ],
                "lessons": [
                    lesson(
                        "1.1", "Algebra liniowa",
                        "To Excel, który liczy całą tabelę jednym ruchem.",
                        "Praca z listami liczb (wektorami) i tabelami liczb (macierzami). Skalar to jedna liczba (np. 100 zł), wektor to uporządkowana lista (np. wagi portfela), a macierz to tabela dni × spółek. Wartości własne (eigenvalues) macierzy kowariancji pokazują najsilniejsze wspólne siły ruszające rynkiem.",
                        "Żeby policzyć zwrot i ryzyko setek spółek naraz jednym działaniem zamiast w powolnej pętli.",
                        [r"R_p = w^T r = \sum_i w_i r_i", r"\sigma_p^2 = w^T \Sigma w", r"A v = \lambda v"],
                        "w — wagi portfela, r — zwroty, Σ — macierz kowariancji, v — wektor własny, λ — wartość własna",
                        "Fundusz ma 500 akcji i chce codziennie jednym ruchem policzyć zwrot oraz wariancję całego portfela.",
                        "60% w akcji A (+10%) i 40% w akcji B (+5%). Zwrot portfela = 0,6 × 10% + 0,4 × 5% = 8%.",
                        [
                            "Dzień 1: spółka A +1%, B +2%. Dzień 2: A −1%, B +3%. Wagi: 0,6 i 0,4.",
                            "Dzień 1: 0,6 × 1% + 0,4 × 2% = 1,4%.",
                            "Dzień 2: 0,6 × (−1%) + 0,4 × 3% = 0,6%.",
                            "Wartości własne macierzy [[2, 1], [1, 2]]: dla (1, 1) daje (3, 3) → λ=3; dla (1, −1) daje (1, −1) → λ=1.",
                        ],
                        "Mylenie kolejności indeksów oraz operatorów: w NumPy `@` to mnożenie macierzowe, a `*` mnoży element po elemencie."
                    ),
                    lesson(
                        "1.2", "Rachunek różniczkowy i całkowy",
                        "Prędkościomierz (pochodna) i licznik kilometrów (całka).",
                        "Pochodna mówi, jak szybko zmienia się funkcja po małym ruchu argumentu. Na szczycie górki pochodna wynosi 0. Całka sumuje małe kawałki w pole pod krzywą (np. prawdopodobieństwo). Gradient to lista pochodnych dla wielu zmiennych wskazująca kierunek najszybszego wzrostu.",
                        "Pochodną szukasz maksimum zysku i liczysz wrażliwości (np. Deltę opcji); całką liczysz wartości oczekiwane.",
                        [r"f'(x) = \lim_{h \to 0} \frac{f(x+h) - f(x)}{h}", r"\frac{d}{dx} x^n = n x^{n-1}", r"E[X] = \int x f(x)\,dx"],
                        "h — mały krok, f(x) — gęstość rozkładu w całce",
                        "Trader sprawdza, o ile zmieni się cena opcji, gdy kurs akcji bazowej wzrośnie o 1 zł.",
                        "Funkcja zysku P(q) = 10q − q². Pochodna: 10 − 2q = 0 ⇒ q = 5. Maksymalny zysk P(5) = 25.",
                        [
                            "Zapisz funkcję zysku: P(q) = 10q − q².",
                            "Sprawdź wartości wokół szczytu: P(3) = 21, P(5) = 25, P(7) = 21.",
                            "Pochodna P'(q) = 10 − 2q: dla q=3 dodatnia (warto zwiększać), dla q=7 ujemna (za dużo).",
                            "Miejsce zerowe pochodnej wyznacza optimum: q = 5.",
                        ],
                        "Zero pochodnej nie zawsze oznacza maksimum — może być minimum lub punktem przegięcia. Zawsze sprawdź wartości obok lub drugą pochodną."
                    ),
                    lesson(
                        "1.3", "Równania różniczkowe",
                        "Przepis mówiący: jak szybko coś rośnie, zależnie od tego, ile już jest.",
                        "Zwykłe równanie daje liczbę, a równanie różniczkowe daje całą funkcję w czasie. Zapis dK/dt = 0,05·K czytaj jak zdanie: kapitał rośnie w każdej chwili w tempie 5% bieżącej wartości. Liczba e ≈ 2,718 pojawia się naturalnie przy kapitalizacji ciągłej.",
                        "Pozwalają opisać ewolucję kapitału, dyskontowanie ciągłe oraz równania wyceny opcji (Black-Scholes).",
                        [r"\frac{dK}{dt} = r K", r"K(t) = K_0 e^{r t}"],
                        "K — kapitał, r — stopa roczna w ułamku dziesiętnym, t — czas w latach",
                        "Liczenie wartości instrumentu z kapitalizacją ciągłą oraz dyskontowanie przyszłych przepływów w modelach ilościowych.",
                        "1000 zł przy r = 5% przez t = 10 lat przy wzroście ciągłym daje 1000 × e^0,5 ≈ 1648,72 zł (wobec 1628,89 zł przy kapitalizacji rocznej).",
                        [
                            "K₀ = 1000 zł, r = 0,05, t = 10 lat.",
                            "Policz wykładnik: r · t = 0,5.",
                            "Oblicz e^0,5 ≈ 1,64872.",
                            "Pomnóż: 1000 × 1,64872 = 1648,72 zł.",
                        ],
                        "Wstawianie 5 zamiast 0,05. Procenty we wzorach matematycznych zawsze zamieniaj na ułamek dziesiętny."
                    ),
                    lesson(
                        "1.4", "Optymalizacja",
                        "Pakowanie plecaka: jak najwięcej korzyści przy limicie.",
                        "Szukanie najlepszego rozwiązania przy ograniczeniach. Składa się z 3 elementów: funkcji celu (np. minimalizacja ryzyka), zmiennych decyzyjnych (wagi) i ograniczeń (suma wag = 100%, brak shortów).",
                        "Pozwala wyznaczyć optymalny podział kapitału (np. portfel minimalnej wariancji) spośród nieskończenie wielu kombinacji.",
                        [r"\min_{w}\; w^T \Sigma w \quad \text{gdy } \sum_i w_i = 1", r"w_A = \frac{\sigma_B^2}{\sigma_A^2 + \sigma_B^2}"],
                        "Drugi wzór daje wagę A dla dwóch nieskorelowanych aktywów w portfelu min-variance",
                        "Zarządzający dzieli 1 mln zł między akcje i obligacje tak, aby zminimalizować zmienność portfela.",
                        "Dwie niezależne akcje: σ_A = 20%, σ_B = 10%. Waga A = 0,1² / (0,2² + 0,1²) = 20%. Ryzyko portfela spada do 8,9% — mniej niż każdej akcji osobno!",
                        [
                            "Oznacz wagę A jako w, a wagę B jako 1 − w.",
                            "Wariancja portfela: 0,04w² + 0,01(1 − w)².",
                            "Przyrównaj pochodną do zera: 0,08w − 0,02(1 − w) = 0 ⇒ 0,10w = 0,02.",
                            "Wynik: w = 0,2 (20% w A, 80% w B).",
                        ],
                        "Optymalizator ślepo ufa danym wejściowym — drobny błąd w szacunku oczekiwanych zwrotów daje skrajne, niestabilne wagi."
                    ),
                    lesson(
                        "1.5", "Metody numeryczne",
                        "Gra w ciepło-zimno z komputerem.",
                        "Przybliżone rozwiązywanie równań krok po kroku (iteracyjnie), gdy nie istnieje prosty wzór analityczny. Najprostsza metoda to bisekcja (dzielenie przedziału na pół), a znacznie szybsza to metoda Newtona korzystająca ze stycznej (pochodnej).",
                        "Niezbędne, gdy trzeba odwrócić skomplikowany wzór — np. wyznaczyć zmienność implikowaną (IV) z ceny rynkowej opcji albo IRR z przepływów.",
                        [r"x_{n+1} = x_n - \frac{f(x_n)}{f'(x_n)}"],
                        "Metoda Newtona-Raphsona szukająca miejsca zerowego f(x) = 0",
                        "Wyznaczanie zmienności implikowanej (Implied Volatility) z rynkowej ceny opcji na GPW/CBOE.",
                        "Pierwiastek z 2 metodą Newtona: x_nowe = (x + 2/x) / 2. Start od 1: 1 → 1,5 → 1,4167 → 1,4142.",
                        [
                            "Szukamy x spełniającego x² − 2 = 0.",
                            "Bisekcja na [1, 2]: środek 1,5 daje 2,25 (za dużo) → zostaje [1; 1,5].",
                            "Kolejny środek 1,25 daje 1,5625 (za mało) → zostaje [1,25; 1,5].",
                            "Newton dochodzi do 1,41421 w zaledwie 3–4 iteracjach.",
                        ],
                        "Zbyt luźna tolerancja lub zły punkt startowy (gdzie f'(x) ≈ 0). Zawsze sprawdź wynik, podstawiając go z powrotem do równania."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Iloczyn skalarny zwrotu portfela w NumPy",
                    "code": "import numpy as np\n\nwagi = np.array([0.6, 0.4])\nzwroty = np.array([0.10, 0.05])\nprint(wagi @ zwroty)  # 0.08 (czyli 8%)",
                },
                "exercises": [
                    {"id": "1.1", "prompt": "Portfel: 50% A (+4%), 30% B (−2%), 20% C (+10%). Jaki jest zwrot portfela (w %)?", "answer_type": "number", "expected": 3.4, "tolerance": 0.05, "unit": "%", "solution": "0,5 × 4% + 0,3 × (−2%) + 0,2 × 10% = 2,0% − 0,6% + 2,0% = 3,4%."},
                    {"id": "1.2", "prompt": "Dla jakiego q funkcja P(q) = 20q − 2q² osiąga maksimum? (Podaj wartość maksymalnego zysku P_max).", "answer_type": "number", "expected": 50, "tolerance": 0.1, "unit": "", "solution": "Pochodna: 20 − 4q = 0 ⇒ q = 5. Maksymalny zysk: P(5) = 20×5 − 2×25 = 100 − 50 = 50."},
                    {"id": "1.3", "prompt": "Wykonaj jeden krok metody Newtona dla √10, zaczynając od x = 3. Podaj wynik z dokładnością do 4 miejsc.", "answer_type": "number", "expected": 3.1667, "tolerance": 0.005, "unit": "", "solution": "x₁ = (3 + 10/3) / 2 = 19/6 ≈ 3,1667 (dokładna wartość √10 ≈ 3,1623)."},
                ],
                "quiz": [
                    {"q": "Co robi operator `@` w bibliotece NumPy?", "options": ["Mnoży element po elemencie", "Wykonuje mnożenie macierzowe / iloczyn skalarny", "Oblicza pochodną funkcji"], "answer": 1, "explain": "Operator `@` to mnożenie macierzowe, natomiast `*` mnoży tablice element po elemencie."},
                    {"q": "Jeśli kapitał rośnie ciągle w tempie dK/dt = rK, to wzór na K(t) wynosi:", "options": ["K₀ · (1 + r·t)", "K₀ · e^(r·t)", "K₀ + r · ln(t)"], "answer": 1, "explain": "Rozwiązaniem równania różniczkowego dK/dt = rK jest funkcja wykładnicza K(t) = K₀·e^(rt)."},
                    {"q": "Dwie niezależne akcje mają zmienność 20% i 10%. Jaka jest waga pierwszej w portfelu minimalnej wariancji?", "options": ["50%", "20%", "80%"], "answer": 1, "explain": "w_A = 0,1² / (0,2² + 0,1²) = 0,01 / 0,05 = 20%."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 2: STATYSTYKA I PRAWDOPODOBIEŃSTWO
            # ============================================================
            {
                "id": "02",
                "title": "Statystyka i prawdopodobieństwo",
                "stage": "Fundamenty",
                "minutes": 55,
                "tagline": "Na rynku nic nie jest pewne. Myślisz o wielu możliwych wynikach i ich szansach (rozkładach).",
                "lab_id": "lab_stats",
                "lab_title": "Lab 02: Symulator Monte Carlo, Statystyka t i Aktualizacja Bayesa",
                "lessons": [
                    lesson(
                        "2.1", "Teoria prawdopodobieństwa",
                        "Liczenie, co się opłaca, gdy nie wiesz, co się stanie.",
                        "Zmienna losowa to wynik nieznany z góry (np. jutrzejszy zwrot). Wartość oczekiwana E[X] to średni wynik w długiej serii powtórzeń, a wariancja i odchylenie standardowe σ (zmienność) mierzą rozrzut wokół tej średniej.",
                        "Pozwala oceniać transakcje i zakłady jednocześnie przez pryzmat oczekiwanego zysku i ryzyka wahań.",
                        [r"E[X] = \sum_i p_i x_i", r"\mathrm{Var}(X) = E\big[(X - E[X])^2\big]", r"\sigma = \sqrt{\mathrm{Var}(X)}"],
                        "p_i — prawdopodobieństwo (od 0 do 1), x_i — możliwy wynik",
                        "Przed otwarciem pozycji liczysz prawdopodobieństwa zysku i straty oraz oczekiwaną wartość transakcji.",
                        "Wygrywasz +10 zł (40%) lub tracisz −5 zł (60%). E[X] = +1 zł, ale wariancja = 54, czyli σ ≈ 7,35 zł — duży rozrzut.",
                        [
                            "Wyniki: +10 (p = 0,4) i −5 (p = 0,6).",
                            "Średnia: 0,4×10 − 0,6×5 = 4 − 3 = +1 zł.",
                            "Odległości od średniej: +9 i −6; ich kwadraty: 81 i 36.",
                            "Wariancja: 0,4×81 + 0,6×36 = 54; pierwiastek σ ≈ 7,35 zł.",
                        ],
                        "Dodatnia wartość oczekiwana nie gwarantuje zysku za każdym razem — szansa na 3 przegrane z rzędu wynosi tu 0,6³ = 21,6%."
                    ),
                    lesson(
                        "2.2", "Wnioskowanie statystyczne",
                        "Próbowanie łyżki zupy, żeby ocenić garnek.",
                        "Na podstawie ograniczonej próbki danych szacujesz nieznany parametr populacji. Błąd standardowy SE = s / √n mówi, jak dokładny jest ten szacunek — aby zmniejszyć niepewność o połowę, potrzebujesz aż 4 razy więcej danych.",
                        "Każdy szacunek średniego zwrotu strategii bez przedziału niepewności może być złudny.",
                        [r"\bar{x} = \frac{1}{n}\sum_{i=1}^n x_i", r"\mathrm{SE} = \frac{s}{\sqrt{n}}", r"\bar{x} \pm 1{,}96 \cdot \mathrm{SE}"],
                        "x̄ — średnia z próby, s — odchylenie z próby, n — liczba obserwacji",
                        "Masz 2 lata historii strategii i oceniasz 95% przedział ufności dla jej prawdziwego średniego zwrotu.",
                        "Średni dzienny zwrot 0,1%, σ = 2%, n = 400 dni → SE = 2%/20 = 0,1%. Przedział 95%: od −0,10% do +0,30% — prawdziwa średnia może być ujemna!",
                        [
                            "Dane: σ = 2%, n = 400 → √n = 20.",
                            "Błąd standardowy: SE = 2% / 20 = 0,1%.",
                            "Przedział 95%: 0,1% ± 1,96 × 0,1% = [−0,096%; +0,296%].",
                        ],
                        "Traktowanie średniej z krótkiej próbki jak prawdy objawionej — dodatkowo reżimy rynkowe zmieniają się w czasie."
                    ),
                    lesson(
                        "2.3", "Testowanie hipotez",
                        "Sąd: strategia jest bezwartościowa, póki dowody nie pokażą inaczej.",
                        "Hipoteza zerowa H₀ zakłada brak przewagi (średni zysk = 0). Statystyka t mierzy, ile błędów standardowych dzieli Twój wynik od zera (próg orientacyjny to ~2). p-value to szansa zobaczenia tak skrajnego wyniku, gdyby H₀ była prawdziwa.",
                        "Chroni przed pomyleniem zwykłego szczęścia z trwałą przewagą statystyczną.",
                        [r"t = \frac{\bar{x} - 0}{s / \sqrt{n}}", r"P(\text{fałszywy sukces}) = 1 - 0{,}95^{20} \approx 0{,}64"],
                        "Drugi wzór pokazuje problem wielokrotnego testowania przy 20 niezależnych strategiach na poziomie 5%",
                        "Zanim włożysz kapitał, sprawdzasz, czy średni zwrot strategii jest istotnie większy od zera.",
                        "Przy średniej 0,1% i SE = 0,1% mamy t = 1 (< 2) → brak dowodu przewagi. Testując 20 losowych strategii masz ok. 64% szans, że któraś „wyjdzie” przypadkiem.",
                        [
                            "Policz t = 0,1% / 0,1% = 1,0.",
                            "Porównaj z progiem krytycznym ok. 2.",
                            "1 < 2, więc nie odrzucamy hipotezy zerowej H₀.",
                            "Uwaga: to nie dowodzi braku przewagi — dowodów jest po prostu za mało.",
                        ],
                        "Sprawdzanie dziesiątek wariantów i raportowanie tylko najlepszego (p-hacking / data snooping)."
                    ),
                    lesson(
                        "2.4", "Statystyka bayesowska",
                        "Zmieniasz zdanie tym bardziej, im mocniejszy jest nowy dowód.",
                        "Łączy wcześniejsze przekonanie (prior) z nowymi danymi (likelihood), dając zaktualizowaną ocenę (posterior). Nawet dobry wynik rzadko czyni mało prawdopodobną hipotezę pewną.",
                        "Pozwala racjonalnie aktualizować wiarę w strategię po kolejnym kwartale wyników na żywo.",
                        [r"P(H \mid D) = \frac{P(D \mid H)\,P(H)}{P(D)}"],
                        "H — hipoteza (np. strategia ma przewagę), D — nowe dane (np. dobry kwartał)",
                        "Po jednym świetnym kwartale strategii aktualizujesz prawdopodobieństwo, że nadal ma realną alfę.",
                        "Tylko 10% strategii ma przewagę. Dobry kwartał trafia się w 80% przy przewadze i 20% bez niej. Po dobrym kwartale szansa przewagi rośnie tylko do 31%, nie 80%.",
                        [
                            "Wyobraź sobie 100 strategii: 10 ma przewagę, 90 nie ma.",
                            "Dobry kwartał ma 80% z 10 = 8 prawdziwych strategii.",
                            "Oraz 20% z 90 = 18 bezwartościowych strategii.",
                            "Razem 26 dobrych kwartałów, z czego prawdziwych jest 8: 8 / 26 ≈ 31%.",
                        ],
                        "Ignorowanie stopy bazowej (prior) — zapominanie, jak rzadkie są na rynku prawdziwe przewagi."
                    ),
                    lesson(
                        "2.5", "Symulacja Monte Carlo",
                        "Rozgrywasz przyszłość 10 000 razy i patrzysz, co wychodzi.",
                        "Zamiast liczyć jedną prognozę ze wzoru, komputer losuje tysiące ścieżek przyszłości i buduje cały rozkład wyników — dzięki czemu widzisz zarówno medianę, jak i rzadkie scenariusze skrajne.",
                        "Umożliwia ocenę ryzyka ogonowego (np. jak często portfel straci ponad 20% w rok) i wycenę złożonych instrumentów.",
                        [r"E[g(X)] \approx \frac{1}{N}\sum_{i=1}^N g(X_i)"],
                        "N — liczba symulacji (ścieżek), g — badana metryka (np. kapitał końcowy lub obsunięcie)",
                        "Testowanie portfela emerytalnego lub strategii na 10 000 możliwych ścieżek rynkowych.",
                        "10 000 losowań po 252 dni przy średnim dziennym zwrocie 0,04% i σ = 1% pozwala zmierzyć medianę i prawdopodobieństwo straty.",
                        [
                            "Zdefiniuj model zwrotu (np. rozkład normalny μ = 0,04%, σ = 1% dziennie).",
                            "Wylosuj 252 dni i przemnóż (1 + r) dzień po dniu.",
                            "Powtórz procedurę 10 000 razy.",
                            "Policz medianę i odsetek ścieżek kończących poniżej kapitału startowego.",
                        ],
                        "Wiara w wynik symulacji bardziej niż w jej założenia. Błędny model powtórzony 10 000 razy nadal daje błędną odpowiedź."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Symulacja Monte Carlo (10 000 ścieżek po 252 dni)",
                    "code": 'import numpy as np\n\nrng = np.random.default_rng(42)\nr = rng.normal(0.0004, 0.01, size=(10000, 252))\nkoniec = np.prod(1 + r, axis=1)\nprint("Mediana:", round(float(np.median(koniec)), 4))\nprint("Szansa straty:", round(float(np.mean(koniec < 1)), 4))',
                },
                "exercises": [
                    {"id": "2.1", "prompt": "Gra: +20 zł z szansą 25%, −8 zł z szansą 75%. Ile wynosi wartość oczekiwana E[X] (w zł)?", "answer_type": "number", "expected": -1, "tolerance": 0.05, "unit": "zł", "solution": "E[X] = 0,25 × 20 − 0,75 × 8 = 5 − 6 = −1 zł. Nie warto grać wielokrotnie."},
                    {"id": "2.2", "prompt": "Dane strategii: σ = 1,5%, n = 225 dni, średnia = 0,3%. Ile wynosi statystyka t?", "answer_type": "number", "expected": 3, "tolerance": 0.05, "unit": "", "solution": "SE = 1,5% / √225 = 1,5% / 15 = 0,1%. Statystyka t = 0,3% / 0,1% = 3,0 (mocny sygnał, o ile nie testowano wielu wariantów)."},
                    {"id": "2.3", "prompt": "Rzucasz uczciwą monetą 3 razy. Jaka jest szansa (w %) na 3 orły z rzędu?", "answer_type": "number", "expected": 12.5, "tolerance": 0.1, "unit": "%", "solution": "(1/2)³ = 1/8 = 0,125 = 12,5%."},
                ],
                "quiz": [
                    {"q": "Aby zmniejszyć błąd standardowy estymacji średniej o połowę, ile razy więcej danych potrzebujesz?", "options": ["2 razy więcej", "4 razy więcej", "10 razy więcej"], "answer": 1, "explain": "SE = s / √n, więc skrócenie błędu 2-krotnie wymaga 2² = 4 razy większej próbki."},
                    {"q": "Statystyka t = 0,8 dla wyników strategii oznacza:", "options": ["Mocny dowód przewagi", "Zbyt słaby dowód na odrzucenie H₀", "Pewną stratę 0,8%"], "answer": 1, "explain": "Próg istotności na poziomie 5% to ok. t ≈ 2; wynik 0,8 nie pozwala odrzucić przypadku."},
                    {"q": "W twierdzeniu Bayesa P(H|D) to:", "options": ["Przekonanie przed zobaczeniem danych (prior)", "Zaktualizowane prawdopodobieństwo hipotezy po zobaczeniu danych (posterior)", "Odchylenie standardowe próby"], "answer": 1, "explain": "Posterior P(H|D) łączy prior P(H) z wiarygodnością danych P(D|H)."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 3: PROGRAMOWANIE
            # ============================================================
            {
                "id": "03",
                "title": "Programowanie",
                "stage": "Fundamenty",
                "minutes": 50,
                "tagline": "Kod zamienia pomysł w działający system. Zacznij od Pythona, potem SQL, a C++ dopiero tam, gdzie liczą się mikrosekundy.",
                "lab_id": "lab_code",
                "lab_title": "Lab 03: Symulator sygnału shift(1) — look-ahead vs uczciwy backtest",
                "lessons": [
                    lesson(
                        "3.1", "Python",
                        "Instrukcja dla bardzo posłusznego i bardzo dosłownego pomocnika.",
                        "Najpopularniejszy język do badań ilościowych, analiz danych i automatyzacji. Fundamenty: zmienne, listy, słowniki, funkcje, pętle, warunki i praca z plikami.",
                        "Pozwala zastąpić ręczne liczenie powtarzalnymi skryptami uruchamianymi jednym kliknięciem.",
                        ["def zwrot(p0, p1): return p1 / p0 - 1"],
                        "p0 — cena wcześniejsza, p1 — cena późniejsza",
                        "Codziennie przed otwarciem sesji skrypt pobiera dane EOD i przelicza sygnały dla spółek.",
                        "Dla cen 100 → 105 funkcja zwrot(100, 105) zwraca 0,05 (+5%).",
                        [
                            "ceny = [100, 105, 102] — lista notowań.",
                            "Pętla for i in range(1, len(ceny)) przechodzi od drugiego elementu.",
                            "ceny[i] / ceny[i-1] - 1 daje 0,05 oraz ok. −0,0286.",
                        ],
                        "Liczenie indeksów od 1. W Pythonie pierwszy element listy ma zawsze indeks 0.",
                        is_code_formula=True,
                    ),
                    lesson(
                        "3.2", "C++",
                        "Sportowe auto: szybkie, ale trudniej się prowadzi.",
                        "Język kompilowany dający bezpośrednią kontrolę nad pamięcią i typami danych. Wymaga większej dyscypliny niż Python, ale wygrywa tam, gdzie liczą się mikrosekundy.",
                        "Kluczowy w systemach wykonania zleceń (HFT/market making) oraz bardzo ciężkich silnikach wyceny.",
                        ["double r = p1 / p0 - 1.0;"],
                        "double — liczba zmiennoprzecinkowa podwójnej precyzji",
                        "System market makera przelicza i modyfikuje oferty w arkuszu w ułamkach milisekundy.",
                        "Milion ścieżek symulacji w C++ potrafi wykonać się wielokrotnie szybciej niż czysta pętla w Pythonie.",
                        [
                            "Zadeklaruj zmienne: double p0 = 100.0, p1 = 105.0;",
                            "Policz zwrot: double r = p1 / p0 - 1.0;",
                            "Wypisz wynik: std::cout << r; → 0.05.",
                        ],
                        "Nauka C++ i Pythona jednocześnie od pierwszego dnia. Najpierw opanuj biegle Pythona, dopiero potem sięgaj po C++.",
                        is_code_formula=True,
                    ),
                    lesson(
                        "3.3", "NumPy i Pandas",
                        "Excel i kalkulator na sterydach, obsługiwane z kodu.",
                        "NumPy wykonuje szybkie operacje na całych tablicach liczb, a Pandas dostarcza DataFrame — tabele z etykietami kolumn i indeksami dat. Wektoryzacja eliminuje wolne pętle.",
                        "Umożliwiają czyszczenie, łączenie i przeliczanie milionów wierszy notowań w ułamku sekundy.",
                        ["df['sr20'] = df['cena'].rolling(20).mean()"],
                        "rolling(20) — ruchome okno 20 ostatnich obserwacji",
                        "Wczytanie 10 lat dziennych notowań spółek GPW i natychmiastowe wyliczenie zwrotów oraz średnich kroczących.",
                        "df['zwrot'] = df['cena'].pct_change() liczy zwroty dla całej kolumny jedną linijką.",
                        [
                            "ceny = np.array([100, 105, 102]).",
                            "zwroty = ceny[1:] / ceny[:-1] - 1.",
                            "NumPy dzieli (105, 102) przez (100, 105) parami bez jawnej pętli.",
                        ],
                        "Niezauważone braki danych (NaN) oraz łączenie tabel o niedopasowanych datach sesji.",
                        is_code_formula=True,
                    ),
                    lesson(
                        "3.4", "Algorytmy i struktury danych",
                        "Porządek w szafie i sprytny sposób szukania skarpetek.",
                        "Struktura danych określa sposób organizacji informacji (lista, słownik/hash mapa, kolejka, sterta), a złożoność O(n) pokazuje, jak rośnie czas obliczeń wraz z rozmiarem danych.",
                        "Zapobiega „zadławieniu” się kodu przy dużych zbiorach ticków i arkuszach zleceń.",
                        [r"O(1) < O(\log n) < O(n) < O(n \log n) < O(n^2)"],
                        "Skala złożoności obliczeniowej od najszybszej do najwolniejszej",
                        "Arkusz zleceń musi błyskawicznie utrzymywać i zwracać najlepsze ceny kupna i sprzedaży.",
                        "Wyszukiwanie binarne w milionie posortowanych cen wymaga ok. 20 kroków zamiast nawet miliona.",
                        [
                            "Szukasz 70 w posortowanej liście [10, 20, 30, 40, 50, 60, 70, 80].",
                            "Sprawdzasz środek (40): za mało → odrzucasz lewą połowę.",
                            "Kolejny środek (60): za mało → przechodzisz w prawo.",
                            "Trafiasz 70 w zaledwie 3 krokach.",
                        ],
                        "Przedwczesna optymalizacja kodu, zanim w ogóle działa poprawnie. Najpierw poprawność, potem szybkość."
                    ),
                    lesson(
                        "3.5", "SQL",
                        "Pytania do wielkiego archiwum.",
                        "Deklaratywny język odpytywania relacyjnych baz danych: SELECT (kolumny), FROM (tabela), WHERE (filtr), GROUP BY (agregacja), ORDER BY (sortowanie), JOIN (łączenie tabel).",
                        "Pozwala wyciągnąć z wielkiej bazy tylko ten wycinek historii, którego potrzebuje analiza.",
                        ["SELECT kolumny FROM tabela WHERE warunek ORDER BY kolumna;"],
                        "Podstawowy wzorzec zapytania SQL",
                        "Pobranie wszystkich transakcji wybranej spółki z ostatniego miesiąca lub średnich cen po tickerach.",
                        "SELECT symbol, AVG(cena) FROM notowania GROUP BY symbol;",
                        [
                            "Dane: (ABC, 10), (ABC, 14), (XYZ, 50).",
                            "GROUP BY symbol tworzy osobne grupy dla ABC i XYZ.",
                            "AVG(cena) zwraca ABC = 12 oraz XYZ = 50.",
                        ],
                        "JOIN bez precyzyjnego warunku złączenia — mnoży wiersze (iloczyn kartezjański) i cicho zafałszowuje statystyki.",
                        is_code_formula=True,
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Prosta strategia średniej kroczącej z ochroną shift(1)",
                    "code": 'import pandas as pd\n\ndf = pd.DataFrame({"cena": [100, 102, 101, 105, 107, 106]})\ndf["zwrot"] = df["cena"].pct_change()\ndf["srednia3"] = df["cena"].rolling(3).mean()\n# Sygnał z dnia t działa dopiero od dnia t+1 (brak look-ahead!)\ndf["pozycja"] = (df["cena"] > df["srednia3"]).astype(int).shift(1)\ndf["wynik"] = df["pozycja"] * df["zwrot"]\nprint(df)',
                },
                "exercises": [
                    {"id": "3.1", "prompt": "Napisz jedno-linijkową funkcję Pythona zwracającą średnią z listy x (wpisz samo wyrażenie po return).", "answer_type": "text", "expected": "sum(x)/len(x)", "solution": "def srednia(x): return sum(x) / len(x)"},
                    {"id": "3.2", "prompt": "Jakie słowo kluczowe SQL służy do grupowania wierszy pod sumy lub średnie?", "answer_type": "text", "expected": "GROUP BY", "solution": "SELECT * FROM notowania WHERE symbol = 'ABC' AND cena > 50 ORDER BY data DESC; (a do grupowania służy GROUP BY)."},
                    {"id": "3.3", "prompt": "Przed jakim błędem chroni `.shift(1)` przy liczeniu pozycji w Pandas? (podaj nazwę błędu)", "answer_type": "text", "expected": "look-ahead", "solution": "Chroni przed błędem podglądania przyszłości (look-ahead bias): sygnał z zamknięcia dnia t możesz wykorzystać najwcześniej od dnia t+1."},
                ],
                "quiz": [
                    {"q": "Dlaczego w backteście na cenach zamknięcia stosujemy `.shift(1)` na kolumnie sygnału?", "options": ["Żeby przyspieszyć kod", "Żeby nie handlować w dniu t na podstawie informacji dostępnej dopiero po zamknięciu dnia t", "Żeby usunąć wartości ujemne"], "answer": 1, "explain": "Bez shift(1) strategia kupowałaby dzień wcześniej, zanim sygnał w ogóle powstał (look-ahead bias)."},
                    {"q": "Wyszukiwanie binarne wymaga, aby dane były:", "options": ["Posortowane", "Losowe", "O rozkładzie normalnym"], "answer": 0, "explain": "Bez posortowania nie da się w każdym kroku odrzucić połowy zbioru."},
                    {"q": "Która złożoność rośnie najwolniej (jest najszybsza dla dużych n)?", "options": ["O(n²)", "O(n)", "O(log n)"], "answer": 2, "explain": "O(log n) rośnie logarytmicznie — dla n = 1 000 000 to zaledwie ok. 20 kroków."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 4: EKONOMETRIA
            # ============================================================
            {
                "id": "04",
                "title": "Ekonometria",
                "stage": "Dane i rynki",
                "minutes": 60,
                "tagline": "Ekonometria mierzy zależności w danych rynkowych, pamięć w czasie i klastry zmienności.",
                "lab_id": "lab_econ",
                "lab_title": "Lab 04: Symulator GARCH(1,1) / EWMA i Z-Score Kointegracji",
                "lessons": [
                    lesson(
                        "4.1", "Regresja liniowa",
                        "Linijka przyłożona do chmury punktów.",
                        "Dopasowanie prostej y = α + βx + ε minimalizującej sumę kwadratów błędów w pionie. Beta (β) to nachylenie (wrażliwość na czynnik), alfa (α) to wyraz wolny, a R² mówi, jaką część wariancji wyjaśnia model.",
                        "Pozwala zmierzyć, ile wyniku pochodzi z ekspozycji na rynek (beta), a ile z unikalnej przewagi (alfa).",
                        [r"y = \alpha + \beta x + \varepsilon", r"\beta = \frac{\mathrm{Cov}(x, y)}{\mathrm{Var}(x)}", r"\alpha = \bar{y} - \beta \bar{x}"],
                        "ε — reszta (błąd niewyjaśniony przez czynnik)",
                        "Sprawdzasz, czy fundusz akcyjny naprawdę generuje alfę, czy po prostu jedzie na hossie z wysoką betą.",
                        "Akcja = 0,1% + 1,2 × rynek. Gdy rynek rośnie o +2%, model przewiduje +2,5%.",
                        [
                            "Parametry: α = 0,1%, β = 1,2, zwrot rynku = +2%.",
                            "Część rynkowa: 1,2 × 2% = 2,4%.",
                            "Dodaj alfę: 2,4% + 0,1% = 2,5%.",
                            "Jeśli akcja zrobiła +3%, reszta (błąd) wynosi +0,5%.",
                        ],
                        "Mylenie korelacji/regresji z przyczynowością — dwie zmienne mogą poruszać się razem przez wspólny trzeci czynnik."
                    ),
                    lesson(
                        "4.2", "Analiza szeregów czasowych",
                        "Czytanie pamiętnika cen: czy przeszłość coś podpowiada?",
                        "Badanie danych uporządkowanych w czasie, których kolejności nie wolno mieszać. Kluczowe pojęcia: trend, sezonowość, autokorelacja (związek dziś z wczoraj) i stacjonarność (stała średnia i wariancja w czasie).",
                        "Ceny mają zwykle trend (są niestacjonarne), dlatego modele buduje się na zwrotach lub różnicach.",
                        [r"r_t = \frac{P_t}{P_{t-1}} - 1", r"\rho_1 = \mathrm{Corr}(r_t, r_{t-1})"],
                        "P_t — cena w dniu t, ρ₁ — autokorelacja opóźnienia 1",
                        "Badanie, czy po dużych dziennych spadkach częściej występuje kontynuacja czy odbicie (mean reversion).",
                        "Zamiast korelować poziomy cen [100, 102, 101], analizujesz szereg zwrotów [+2,00%, −0,98%].",
                        [
                            "Ceny: 100, 102, 101.",
                            "Zwrot 1: 102 / 100 − 1 = +2,00%.",
                            "Zwrot 2: 101 / 102 − 1 = −0,98%.",
                            "Wszystkie testy statystyczne prowadzisz na zwrotach.",
                        ],
                        "Korelowanie dwóch niestacjonarnych serii cen z trendem — wyjdzie pozorna korelacja (spurious regression), nawet gdy spółki nic nie łączy."
                    ),
                    lesson(
                        "4.3", "Modele ARIMA",
                        "Prognoza: trochę z wczoraj, trochę z wczorajszej pomyłki.",
                        "Łączy autoregresję AR(p) (zależność od przeszłych wartości), różnicowanie I(d) (usuwanie trendu) oraz średnią ruchomą błędów MA(q) (reakcja na wcześniejsze niespodzianki).",
                        "Daje szybki, przejrzysty benchmark prognozowania dla szeregów z pamięcią (np. spready stóp, wolumen).",
                        [r"x_t = c + \phi x_{t-1} + \theta \varepsilon_{t-1} + \varepsilon_t"],
                        "φ — siła AR, θ — siła MA, ε — błąd prognozy",
                        "Prognozowanie spreadu stóp procentowych lub dziennego wolumenu obrotu jako punktu odniesienia.",
                        "Model AR(1): r_jutro = 0,1 × r_dziś. Po dniu +2% prognoza na jutro to +0,2%, a na pojutrze +0,02%.",
                        [
                            "Zapisz AR(1): r(t+1) = 0,1 × r(t).",
                            "Dla r(t) = +2% dostajesz +0,2%.",
                            "Dla kolejnego kroku: 0,1 × 0,2% = +0,02%.",
                            "Wpływ szoku szybko wygasa do zera.",
                        ],
                        "Zbyt wysoki rząd (p, q) dopasowuje się do szumu z historii i słabo prognozuje przyszłość."
                    ),
                    lesson(
                        "4.4", "Modele GARCH",
                        "Po burzy zwykle jeszcze buja.",
                        "Zmienność rynkowa grupuje się w klastry — po dniach o wielkich wahaniach częściej przychodzą kolejne nerwowe sesje. GARCH prognozuje jutrzejszą wariancję (nie kierunek!) z trzech składników: stałej ω, świeżego szoku α·r² oraz pamięci β·σ².",
                        "Pozwala dynamicznie zmniejszać pozycje, gdy na rynku narasta burza, zamiast trzymać stałe ryzyko.",
                        [r"\sigma_t^2 = \omega + \alpha r_{t-1}^2 + \beta \sigma_{t-1}^2"],
                        "ω — baza wariancji, α — waga szoku, β — pamięć wariancji (inne niż α, β z CAPM)",
                        "Po gwałtownym spadku model podnosi prognozę zmienności i automatycznie tnie wielkość pozycji.",
                        "ω = 0,000002, α = 0,08, β = 0,90; wczoraj r = 3% i σ = 1% ⇒ σ² = 0,000164 ⇒ nowa σ ≈ 1,28%.",
                        [
                            "Kwadrat szoku: 0,03² = 0,0009; × 0,08 = 0,000072.",
                            "Pamięć wariancji: 0,01² = 0,0001; × 0,90 = 0,000090.",
                            "Dodaj ω = 0,000002 → razem 0,000164.",
                            "Pierwiastek: √0,000164 ≈ 0,0128 = 1,28%.",
                        ],
                        "Mylenie wariancji (σ²) ze zmiennością (σ). Zmienność to zawsze pierwiastek z wariancji."
                    ),
                    lesson(
                        "4.5", "Kointegracja",
                        "Pies na smyczy: odbiega, ale wraca.",
                        "Dwie ceny mogą osobno błądzić losowo (być niestacjonarne), ale ich kombinacja (spread S = A − βB) jest stacjonarna i wraca do średniej — jak pies na smyczy. Weryfikuje się to np. testem Engle-Grangera.",
                        "Stanowi fundament strategii pairs trading i arbitrażu statystycznego (to coś mocniejszego niż zwykła korelacja).",
                        [r"S_t = A_t - \beta B_t", r"z_t = \frac{S_t - \mu_S}{\sigma_S}"],
                        "S_t — spread pary, z_t — liczba odchyleń standardowych od średniej spreadu",
                        "Dwa banki z WIG20 chwilowo rozjechały się mocniej niż zwykle (z > 2) — otwierasz parę na powrót spreadu.",
                        "Spread = A − 2B (μ = 0, σ = 1). Przy S = 2,5 (z = +2,5) sprzedajesz A i kupujesz 2×B, czekając na powrót do 0.",
                        [
                            "Spread ma średnią 0, σ = 1, a obecnie wynosi 2,5.",
                            "Z-score = (2,5 − 0) / 1 = +2,5 (nietypowo wysoko).",
                            "Zajmujesz short A oraz long 2×B.",
                            "Przy powrocie spreadu do 0 zamykasz obie nogi z zyskiem ~2,5 jednostki minus koszty.",
                        ],
                        "Wiara, że relacja kointegracyjna jest wieczna — fuzja, kryzys albo zmiana modelu biznesowego może trwale zerwać „smycz”."
                    ),
                    lesson(
                        "4.6", "Modelowanie zmienności",
                        "Termometr nerwowości rynku.",
                        "Bieżące śledzenie rozmiaru wahań (bez kierunku). Zmienność roczną przybliża się przez σ_dzień × √252. Prosty model EWMA (RiskMetrics, λ = 0,94) nadaje większą wagę najnowszym sesjom.",
                        "Umożliwia volatility targeting — skalowanie wielkości pozycji odwrotnie do aktualnej zmienności.",
                        [r"\sigma_{\text{rok}} = \sigma_{\text{dzień}} \sqrt{252}", r"\sigma_t^2 = \lambda \sigma_{t-1}^2 + (1 - \lambda) r_{t-1}^2"],
                        "λ — współczynnik zaniku (standardowo 0,94 dla danych dziennych)",
                        "Gdy bieżąca zmienność się podwaja, system automatycznie zmniejsza wielkość pozycji o połowę.",
                        "Zmienność dzienna 1% to ok. 15,9% rocznie. Po szoku 3% w EWMA (λ=0,94) rośnie z 1% do ~1,22%.",
                        [
                            "Stara σ = 1% → wariancja 0,0001.",
                            "Nowy zwrot 3% → kwadrat 0,0009.",
                            "EWMA: 0,94 × 0,0001 + 0,06 × 0,0009 = 0,000148.",
                            "Pierwiastek: √0,000148 ≈ 1,22%.",
                        ],
                        "Zakładanie, że niska zmienność z ostatniego spokojnego miesiąca utrzyma się na stałe."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Estymacja alfy i bety regresją liniową w NumPy",
                    "code": "import numpy as np\n\nrng = np.random.default_rng(1)\nrynek = rng.normal(0, 0.01, 500)\nakcja = 0.001 + 1.2 * rynek + rng.normal(0, 0.005, 500)\nbeta, alfa = np.polyfit(rynek, akcja, 1)\nprint(f'alfa={alfa:.5f}, beta={beta:.3f}')  # blisko 0.001 i 1.2",
                },
                "exercises": [
                    {"id": "4.1", "prompt": "Model: akcja = 0,8 × rynek. Rynek spada o −3%. Jaka jest prognoza zwrotu akcji (w %)?", "answer_type": "number", "expected": -2.4, "tolerance": 0.05, "unit": "%", "solution": "0,8 × (−3%) = −2,4%."},
                    {"id": "4.2", "prompt": "Zmienność dzienna wynosi 2%. Ile wynosi zmienność roczna (w %, przy 252 sesjach)?", "answer_type": "number", "expected": 31.75, "tolerance": 0.25, "unit": "%", "solution": "2% × √252 ≈ 2% × 15,8745 ≈ 31,75%."},
                    {"id": "4.3", "prompt": "Spread ma średnią 10 i σ = 4, obecnie wynosi 2. Ile wynosi Z-score?", "answer_type": "number", "expected": -2, "tolerance": 0.05, "unit": "", "solution": "z = (2 − 10) / 4 = −2,0. Spread jest nisko, więc grasz na jego wzrost (long spread)."},
                ],
                "quiz": [
                    {"q": "Co prognozuje model GARCH(1,1)?", "options": ["Kierunek jutrzejszej ceny", "Przyszłą wariancję / zmienność zwrotów", "Wysokość dywidendy"], "answer": 1, "explain": "GARCH opisuje grupowanie się zmienności (klastry), nie kierunek ruchu."},
                    {"q": "Czym jest kointegracja dwóch niestacjonarnych serii cen?", "options": ["Sytuacją, w której istnieje ich stacjonarna kombinacja (spread wracający do średniej)", "Identyczną ceną obu spółek", "Wysoką korelacją w jednym dniu"], "answer": 0, "explain": "Kointegracja oznacza stacjonarny spread S_t = A_t − βB_t mimo niestacjonarności samych cen."},
                    {"q": "Jak przeliczamy zmienność dzienną na roczną (przy niezależnych dniach)?", "options": ["Mnożymy przez 252", "Mnożymy przez √252 ≈ 15,87", "Dzielimy przez 12"], "answer": 1, "explain": "Dodają się wariancje, więc odchylenie standardowe skaluje się jak pierwiastek z liczby sesji (√252)."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 5: MATEMATYKA FINANSOWA
            # ============================================================
            {
                "id": "05",
                "title": "Matematyka finansowa",
                "stage": "Zaawansowane",
                "minutes": 65,
                "tagline": "Wycena instrumentów i ryzyka za pomocą modeli losowych. Najtrudniejszy rozdział — idź krok po kroku.",
                "lab_id": "lab_finmath",
                "lab_title": "Lab 05: Ruch Browna (±√t), Volatility Drag oraz Wycena Opcji (BS + Drzewo)",
                "lessons": [
                    lesson(
                        "5.1", "Procesy stochastyczne",
                        "Film, w którym każda następna klatka jest trochę losowa.",
                        "Ciąg zmiennych losowych rozwijających się w czasie (ścieżka). W łańcuchu Markowa prawdopodobieństwo kolejnego stanu zależy wyłącznie od stanu bieżącego, a nie od całej wcześniejszej historii.",
                        "Pozwalają formalnie modelować ewolucję cen oraz przełączanie reżimów rynku (spokój vs panika).",
                        [r"P(X_{t+1} \mid X_t, X_{t-1}, \dots) = P(X_{t+1} \mid X_t)"],
                        "Własność Markowa — przyszłość zależy tylko od stanu obecnego",
                        "Model reżimowy przełączający się między rynkiem niskiej i wysokiej zmienności.",
                        "Po wzroście kolejny wzrost ma 90%, po spadku kolejny spadek ma 80%. Dziś wzrost → szansa na wzrost za 2 dni = 0,9×0,9 + 0,1×0,2 = 83%.",
                        [
                            "Droga 1 (wzrost → wzrost): 0,9 × 0,9 = 0,81.",
                            "Droga 2 (spadek → wzrost): 0,1 × 0,2 = 0,02.",
                            "Suma wszystkich dróg prowadzących do celu: 0,81 + 0,02 = 83%.",
                        ],
                        "Liczenie tylko jednej ścieżki zamiast zsumowania wszystkich dróg prowadzących do stanu końcowego."
                    ),
                    lesson(
                        "5.2", "Rachunek stochastyczny",
                        "Matematyka dla bardzo poszarpanych linii.",
                        "Klasyczny rachunek zakłada gładkie krzywe, tymczasem trajektoria ceny jest poszarpana w każdej skali. Całka Itô sumuje pozycję × zmianę ceny, gdzie pozycję ustalasz przed ruchem. Martyngał to „uczciwa gra”, której oczekiwana wartość przyszła równa się obecnej.",
                        "Fundament wyceny instrumentów pochodnych i ciągłego delta-hedgingu.",
                        [r"\int_0^T H_t \, dW_t", r"E[M_t \mid \mathcal{F}_s] = M_s \quad (s < t)"],
                        "H_t — pozycja przed ruchem, W_t — ruch Browna, F_s — informacja do chwili s, M — martyngał",
                        "Rozliczanie wyniku dynamicznego zabezpieczania opcji poprawianego wielokrotnie w ciągu dnia.",
                        "Rzut uczciwą monetą (+1 lub −1 zł): oczekiwany majątek po dowolnej liczbie rzutów to stan obecny → martyngał.",
                        [
                            "Masz 2 sztuki, cena rośnie o +1 → wynik +2.",
                            "Zmieniasz pozycję na 3 sztuki, cena spada o −2 → wynik −6.",
                            "Suma (dyskretna całka Itô): +2 − 6 = −4.",
                        ],
                        "Wiara, że manipulowanie stawką (np. podwajanie po stracie) zamieni martyngał w pewny zysk — przy skończonym kapitale to prowadzi do ruiny."
                    ),
                    lesson(
                        "5.3", "Ruch Browna",
                        "Spacer po omacku: krok w lewo lub w prawo, bez końca.",
                        "Ciągła granica błądzenia losowego z niezależnymi przyrostami o rozkładzie normalnym. W geometrycznym ruchu Browna (GBM) zwrot składa się z dryfu μ dt oraz szumu σ dW, a rozrzut rośnie jak pierwiastek z czasu (√t).",
                        "Podstawowy klocek modeli wyceny opcji i szacowania przedziałów wahań cen.",
                        [r"W_t - W_s \sim \mathcal{N}(0,\, t - s)", r"dS = \mu S\,dt + \sigma S\,dW"],
                        "S — cena aktywa, μ — dryf, σ — zmienność, dW — przyrost ruchu Browna",
                        "Szacowanie oczekiwanego zakresu wahań kursu w horyzoncie 10 czy 100 sesji.",
                        "Zmienność 1 dnia = 1% ⇒ dla 4 dni = 2%, a dla 100 dni = 10% (skalowanie √t).",
                        [
                            "Wariancja 1 dnia: 1² = 1.",
                            "Wariancja 4 niezależnych dni: 4.",
                            "Odchylenie standardowe: √4 = 2%.",
                        ],
                        "Mnożenie zmienności przez liczbę dni zamiast przez pierwiastek z liczby dni — oraz zapominanie, że realne rynki mają grubsze ogony niż rozkład normalny."
                    ),
                    lesson(
                        "5.4", "Lemat Itô",
                        "Pochodna z poprawką na drżącą rękę.",
                        "Reguła różniczkowania funkcji procesu losowego — do zwykłego wzoru dochodzi dodatkowy człon drugiego rzędu zależny od ½σ². Dlatego procentowe wzrosty i spadki nie są symetryczne (+10% i −10% daje −1%), a zmienność „zjada” wzrost złożony (volatility drag).",
                        "Bezpośredni krok prowadzący od GBM do równania Blacka-Scholesa oraz zrozumienia różnicy między średnią arytmetyczną a geometryczną.",
                        [r"df = \left(f_t + \mu S f_S + \frac{1}{2}\sigma^2 S^2 f_{SS}\right)dt + \sigma S f_S\,dW", r"d(\ln S) = \left(\mu - \frac{1}{2}\sigma^2\right)dt + \sigma\,dW"],
                        "f_t, f_S, f_SS — pochodne po czasie i cenie; −½σ² to koszt zmienności (volatility drag)",
                        "Wyprowadzenie wzoru Blacka-Scholesa oraz analiza długoterminowej stopy wzrostu lewarowanych ETF-ów.",
                        "Przy μ = 10% i σ = 30% typowy (medianowy) wzrost logarytmiczny to 10% − 0,09/2 = 5,5% rocznie.",
                        [
                            "100 zł rośnie o +10% → 110 zł.",
                            "110 zł spada o −10% → 99 zł (strata 1% mimo średniej 0%).",
                            "Dla μ = 10% i σ = 30%: 0,10 − 0,30²/2 = 0,055 (5,5%).",
                        ],
                        "Stosowanie zwykłej reguły łańcuchowej bez poprawki ½σ² — prowadzi do zawyżania długoterminowych prognoz zwrotu."
                    ),
                    lesson(
                        "5.5", "Numeryczne metody wyceny",
                        "Trzy sposoby, by wycenić obietnicę przyszłej wypłaty.",
                        "Drzewa dwumianowe (krok w górę/w dół), siatki PDE oraz symulacja Monte Carlo w świecie neutralnym wobec ryzyka (gdzie cena wynika z replikacji i braku arbitrażu, a nie z subiektywnej szansy wzrostu).",
                        "Pozwalają wyznaczyć sprawiedliwą cenę opcji waniliowych (Black-Scholes) i egzotycznych.",
                        [r"q = \frac{e^{r\Delta t} - d}{u - d}, \qquad V = e^{-r\Delta t}\big[q V_u + (1-q)V_d\big]", r"C = S N(d_1) - K e^{-rT} N(d_2)", r"d_1 = \frac{\ln(S/K) + (r + \sigma^2/2)T}{\sigma\sqrt{T}}, \quad d_2 = d_1 - \sigma\sqrt{T}"],
                        "u, d — mnożniki w górę/dół, K — cena wykonania (strike), N — dystrybuanta normalna",
                        "Bank wycenia opcję walutową lub strukturyzowaną dla firmy eksportującej.",
                        "Akcja 100 zł, za rok 120 lub 80, r = 0%, Call K = 100 → q = 0,5, wypłaty 20 lub 0 ⇒ uczciwa cena = 10 zł.",
                        [
                            "Wypłata Call: 20 (gdy S=120) lub 0 (gdy S=80).",
                            "Portfel replikujący: kup 0,5 akcji i pożycz 40 zł.",
                            "W górę: 0,5×120 − 40 = 20; w dół: 0,5×80 − 40 = 0 (idealna replikacja).",
                            "Koszt dziś: 0,5×100 − 40 = 10 zł.",
                        ],
                        "Mylenie prawdopodobieństwa neutralnego wobec ryzyka q z prawdziwym prawdopodobieństwem rynkowym — q to wyłącznie narzędzie wyceny bez arbitrażu."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Wycena europejskiej opcji Call metodą Monte Carlo (vs Black-Scholes)",
                    "code": "import numpy as np\n\nS, K, r, sig, T = 100, 100, 0.05, 0.2, 1.0\nZ = np.random.default_rng(0).standard_normal(1_000_000)\nST = S * np.exp((r - sig**2 / 2) * T + sig * np.sqrt(T) * Z)\ncena = np.exp(-r * T) * np.maximum(ST - K, 0).mean()\nprint(round(float(cena), 2))  # ok. 10.45 (zgodne ze wzorem Blacka-Scholesa)",
                },
                "exercises": [
                    {"id": "5.1", "prompt": "Zmienność dzienna wynosi 2%. Ile wynosi zmienność dla 25 dni (w %)?", "answer_type": "number", "expected": 10, "tolerance": 0.1, "unit": "%", "solution": "2% × √25 = 2% × 5 = 10%."},
                    {"id": "5.2", "prompt": "Drzewo 1-krokowe: akcja 50 zł, za okres 60 lub 40 zł, stopa 0%, Call K = 50. Ile wynosi cena opcji (w zł)?", "answer_type": "number", "expected": 5, "tolerance": 0.05, "unit": "zł", "solution": "q = (1 − 0,8)/(1,2 − 0,8) = 0,5. Wypłaty Call: 10 i 0 ⇒ cena = 0,5 × 10 + 0,5 × 0 = 5 zł."},
                    {"id": "5.3", "prompt": "Dryf μ = 8%, zmienność σ = 20%. Ile wynosi medianowe tempo wzrostu μ − σ²/2 (w %)?", "answer_type": "number", "expected": 6, "tolerance": 0.05, "unit": "%", "solution": "8% − (0,20²)/2 = 8% − 2% = 6%."},
                ],
                "quiz": [
                    {"q": "W ruchu Browna odchylenie standardowe rozkładu pozycji rośnie w czasie proporcjonalnie do:", "options": ["t (liniowo)", "√t (pierwiastka z czasu)", "t² (kwadratu czasu)"], "answer": 1, "explain": "Wariancja rośnie liniowo z t, więc rozrzut (odchylenie standardowe) rośnie jak √t."},
                    {"q": "Dlaczego lewarowany ETF 2x na bocznym, zmiennym rynku potrafi tracić wartość?", "options": ["Przez efekt −½σ² z lematu Itô (volatility drag)", "Bo ma zerową korelację z indeksem", "Bo jest martyngałem"], "answer": 0, "explain": "Wyższa zmienność σ² odejmuje ½σ² od geometrycznej stopy wzrostu."},
                    {"q": "Prawdopodobieństwo neutralne wobec ryzyka q w drzewie dwumianowym służy do:", "options": ["Prognozowania, czy jutro będzie hossa", "Wyceny opcji na zasadzie braku arbitrażu", "Liczenia podatku Belki"], "answer": 1, "explain": "q odzwierciedla wagi replikacji portfela bez arbitrażu, nie realną szansę wzrostu."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 6: RYNKI FINANSOWE
            # ============================================================
            {
                "id": "06",
                "title": "Rynki finansowe",
                "stage": "Dane i rynki",
                "minutes": 55,
                "tagline": "Zanim zaczniesz handlować lub kodować sygnały, musisz dokładnie rozumieć mechanikę instrumentów.",
                "lab_id": "lab_markets",
                "lab_title": "Lab 06: Profil wypłat Opcji Call/Put, Duration Obligacji i CAPM",
                "lessons": [
                    lesson(
                        "6.1", "Klasy aktywów",
                        "Różne półki w sklepie z inwestycjami.",
                        "Akcje (udział w firmie i zyskach), obligacje (pożyczka z kuponem i zwrotem nominału), FX (waluty) oraz towary (ropa, złoto, miedź). Każda klasa ma inne godziny handlu, strukturę płynności i źródło zwrotu.",
                        "Żeby wiedzieć, z czego pochodzi zysk (dywidenda, odsetki, zmiana kursu) i jak działa dźwignia.",
                        [r"R = \frac{P_1 - P_0 + D}{P_0}"],
                        "D — dywidenda lub odsetki otrzymane w okresie (Total Return)",
                        "Polski importer zabezpiecza kurs EUR/PLN przed wzrostem, kupując walutę lub kontrakt terminowy.",
                        "Kurs EUR/PLN rośnie z 4,30 do 4,40 → na 100 EUR zysk wynosi +10 zł przed kosztami.",
                        [
                            "EUR/PLN = 4,30 oznacza koszt 430 zł za 100 EUR.",
                            "Przy wzroście do 4,40 wartość pakietu to 440 zł.",
                            "Wynik brutto: +10 zł (+2,33%).",
                        ],
                        "Niedocenianie dźwigni finansowej: przy lewarze 10× spadek ceny o 10% zeruje cały kapitał własny."
                    ),
                    lesson(
                        "6.2", "Wycena aktywów",
                        "Cennik ryzyka.",
                        "Modele określające oczekiwany zwrot za ponoszone ryzyko. CAPM opiera się na jednym czynniku — ryzyku rynkowym (β), natomiast APT i modele wieloczynnikowe uwzględniają wiele źródeł ryzyka (inflacja, stopy, wielkość spółki, value).",
                        "Pozwalają ocenić, czy potencjalny zwrot adekwatnie wynagradza ryzyko danego aktywa.",
                        [r"E[R_i] = R_f + \beta_i\big(E[R_m] - R_f\big)", r"E[R_i] = R_f + \beta_1 \lambda_1 + \beta_2 \lambda_2 + \dots"],
                        "R_f — stopa bez ryzyka, R_m — rynek, λ — premia za czynnik",
                        "Analityk wyznacza koszt kapitału własnego w modelu DCF dla ryzykownej spółki GPW.",
                        "R_f = 4%, rynek = 10%, β = 1,5 ⇒ E[R] = 4% + 1,5 × (10% − 4%) = 13% oczekiwanego zwrotu.",
                        [
                            "Premia rynkowa: 10% − 4% = 6%.",
                            "Pomnóż przez β = 1,5 → 9%.",
                            "Dodaj stopę bez ryzyka 4% → 13%.",
                        ],
                        "Traktowanie wyniku CAPM jako gwarancji — to wyłącznie niepewna wartość oczekiwana obarczona dużym błędem estymacji."
                    ),
                    lesson(
                        "6.3", "Teoria portfela",
                        "Nie wkładaj wszystkich jajek do jednego koszyka.",
                        "Dywersyfikacja łączy aktywa o niskiej korelacji ρ (od −1 do +1), dzięki czemu zmienność portfela jest mniejsza niż średnia zmienność składników. Granica efektywna to zbiór portfeli o najwyższym zwrocie dla danego ryzyka.",
                        "Obniża ryzyko specyficzne portfela bez proporcjonalnej rezygnacji z oczekiwanego zysku.",
                        [r"\sigma_p^2 = w_1^2\sigma_1^2 + w_2^2\sigma_2^2 + 2 w_1 w_2 \rho \sigma_1 \sigma_2"],
                        "ρ — korelacja między zwrotami aktywów",
                        "Konstruowanie portfela łączącego akcje GPW, obligacje skarbowe EDO/TOS i złoto.",
                        "Dwie nieskorelowane (ρ = 0) akcje po 20% zmienności w proporcji 50/50 dają ryzyko tylko 14,1%.",
                        [
                            "Wariancja: 0,25×0,04 + 0,25×0,04 = 0,02.",
                            "Odchylenie standardowe: √0,02 ≈ 14,1%.",
                            "Dla porównania przy ρ = 1 ryzyko pozostałoby na poziomie 20%.",
                        ],
                        "W czasie kryzysu korelacje między ryzykownymi aktywami gwałtownie rosną w stronę +1, osłabiając dywersyfikację wtedy, gdy jest najbardziej potrzebna."
                    ),
                    lesson(
                        "6.4", "Obligacje i stały dochód",
                        "Pożyczka, którą można odsprzedać.",
                        "Cena obligacji to zdyskontowana suma kuponów i nominału. Gdy stopy rynkowe rosną, ceny obligacji stałokuponowych spadają. Duration (zmodyfikowana) mierzy liniową wrażliwość ceny na zmianę rentowności, a wypukłość (convexity) poprawkę na krzywiznę.",
                        "Niezbędne do zarządzania ryzykiem stóp procentowych i wyceny obligacji skarbowych/Catalyst.",
                        [r"P = \sum_{t=1}^n \frac{CF_t}{(1 + y)^t}", r"\frac{\Delta P}{P} \approx -D\,\Delta y + \frac{1}{2}C\,(\Delta y)^2"],
                        "CF_t — przepływ w roku t, y — rentowność (YTM), D — duration zmodyfikowana, C — wypukłość",
                        "RPP podnosi lub obniża stopy procentowe — liczysz natychmiastowy wpływ na wycenę portfela obligacji.",
                        "Duration = 7, stopy +1 p.p. ⇒ cena spada o ok. 7%. Obligacja 2-letnia (kupon 5, nominał 100, YTM 4%): 5/1,04 + 105/1,04² = 101,89.",
                        [
                            "Rok 1: 5 / 1,04 = 4,81.",
                            "Rok 2: 105 / 1,0816 = 97,08.",
                            "Cena godziwa dziś: 4,81 + 97,08 = 101,89.",
                        ],
                        "Przekonanie, że obligacje „nie tracą” — przed terminem wykupu ich cena rynkowa waha się silnie, a emitent korporacyjny może zbankrutować."
                    ),
                    lesson(
                        "6.5", "Opcje i instrumenty pochodne",
                        "Zadatek: płacisz mało i masz prawo, nie obowiązek.",
                        "Call to prawo kupna, Put to prawo sprzedaży po cenie wykonania K. Greki opisują wrażliwość ceny opcji: Delta (na cenę), Gamma (zmiana Delty), Vega (na zmienność), Theta (upływ czasu).",
                        "Służą do ubezpieczania portfela (hedging) oraz budowania asymetrycznych profili wypłaty.",
                        [r"\text{Call} = \max(S_T - K,\, 0), \qquad \text{Put} = \max(K - S_T,\, 0)", r"\Delta = \frac{\partial V}{\partial S}"],
                        "S_T — cena w dniu wygaśnięcia, K — strike; zysk netto = wypłata − zapłacona premia",
                        "Posiadacz portfela akcji WIG20 kupuje opcję Put jako polisę na wypadek silnej bessy.",
                        "Call K = 100 kupiony za premię 5 zł. Przy S_T = 120: wypłata 20 − premia 5 = +15 zł. Próg rentowności = 105 zł. Poniżej 100 strata ograniczona do 5 zł.",
                        [
                            "Delta 0,5 oznacza: ruch akcji +1 zł podnosi opcję o ok. +0,50 zł.",
                            "100 opcji Call zachowuje się lokalnie jak 50 akcji.",
                            "Sprzedając 50 akcji zabezpieczasz małe ruchy (delta hedging).",
                            "Ponieważ Delta zmienia się (Gamma), zabezpieczenie trzeba regularnie korygować.",
                        ],
                        "Kupowanie „tanich” opcji daleko OTM bez świadomości, że statystycznie bardzo często wygasają bezwartościowe (Theta zjada premię)."
                    ),
                    lesson(
                        "6.6", "Premie za ryzyko",
                        "Dodatek za trudne warunki pracy.",
                        "Dodatkowy oczekiwany zwrot ponad stopę bez ryzyka za przejęcie ryzyka, którego inni nie chcą (premia akcyjna, terminowa, kredytowa, carry). Działa często jak ubezpieczyciel: małe regularne zyski przerywane rzadkimi silnymi stratami.",
                        "Tłumaczy fundamentalne źródło długoterminowych stóp zwrotu strategii pasywnych i czynnikowych.",
                        [r"\text{premia} = E[R] - R_f"],
                        "Wartość oczekiwana w długim terminie — nigdy gwarancja",
                        "Ocena opłacalności carry trade lub premii za ryzyko akcji względem detalicznych obligacji skarbowych.",
                        "Lokata 4%, akcje oczekiwane 9% ⇒ premia 5 p.p. W carry: pożyczka 2%, lokata 7% (+5%), ale osłabienie waluty o 10% daje wynik −5%.",
                        [
                            "Pożyczasz walutę na 2%, lokujesz w walucie na 7%.",
                            "Różnica odsetkowa (carry): +5% rocznie.",
                            "Nagłe osłabienie waluty docelowej o −10% zamienia zysk w −5% straty.",
                        ],
                        "Uznanie długiej serii drobnych zysków z carry za dowód braku ryzyka („zbieranie groszy przed walcem”)."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Profil wypłaty opcji Call dla różnych cen wygaśnięcia",
                    "code": "def call_wyplata(S, K=100, premia=5):\n    return max(S - K, 0) - premia\n\nfor cena in [80, 100, 105, 120]:\n    print(f'S_T={cena:>3} -> zysk netto: {call_wyplata(cena):+} zł')",
                },
                "exercises": [
                    {"id": "6.1", "prompt": "Stopa bez ryzyka 3%, rynek 8%, β = 0,6. Jaki jest oczekiwany zwrot wg CAPM (w %)?", "answer_type": "number", "expected": 6, "tolerance": 0.05, "unit": "%", "solution": "3% + 0,6 × (8% − 3%) = 3% + 3% = 6%."},
                    {"id": "6.2", "prompt": "Opcja Put z ceną wykonania K = 50 kupiona za 3 zł. Cena na wygaśnięciu 40 zł. Jaki jest zysk netto (w zł)?", "answer_type": "number", "expected": 7, "tolerance": 0.05, "unit": "zł", "solution": "Wypłata Put = max(50 − 40, 0) = 10 zł. Zysk netto = 10 − 3 = +7 zł."},
                    {"id": "6.3", "prompt": "Duration zmodyfikowana obligacji wynosi 4. Stopy spadają o 0,5 p.p. O ile procent w przybliżeniu wzrośnie cena obligacji?", "answer_type": "number", "expected": 2, "tolerance": 0.05, "unit": "%", "solution": "ΔP/P ≈ −D × Δy = −4 × (−0,5%) = +2%."},
                ],
                "quiz": [
                    {"q": "Gdy stopy procentowe rosną, cena obligacji o stałym kuponie:", "options": ["Rośnie", "Spada", "Pozostaje zawsze równa nominałowi"], "answer": 1, "explain": "Nowe obligacje płacą wyższy kupon, więc stare ze słabszym kuponem muszą stanieć."},
                    {"q": "Który „Grek” mierzy wrażliwość ceny opcji na zmianę ceny instrumentu bazowego?", "options": ["Delta", "Theta", "Vega"], "answer": 0, "explain": "Delta = ∂V/∂S; Theta dotyczy czasu, a Vega zmienności."},
                    {"q": "Dywersyfikacja portfela pozwala przede wszystkim:", "options": ["Usunąć każde ryzyko rynkowe", "Zmniejszyć ryzyko specyficzne pojedynczych spółek", "Zagwarantować wyższy zwrot niż najlepsza akcja"], "answer": 1, "explain": "Dywersyfikacja redukuje ryzyko specyficzne, ale ryzyko systematyczne (rynkowe) pozostaje."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 7: MIKROSTRUKTURA RYNKU
            # ============================================================
            {
                "id": "07",
                "title": "Mikrostruktura rynku",
                "stage": "Zaawansowane",
                "minutes": 60,
                "tagline": "Jak naprawdę dochodzi do transakcji w arkuszu zleceń i ile kosztuje samo wejście na rynek.",
                "lab_id": "lab_micro",
                "lab_title": "Lab 07: Symulator Arkusza Zleceń (Imbalance, Spread, Slippage, VWAP & Market Impact)",
                "lessons": [
                    lesson(
                        "7.1", "Dynamika arkusza zleceń",
                        "Kolejka kupujących i kolejka sprzedających.",
                        "Arkusz (Limit Order Book) to tablica ofert kupna (bid) i sprzedaży (ask) wraz z wolumenem (głębokością). Zlecenie z limitem czeka w arkuszu (dodaje płynność), a zlecenie rynkowe bierze od razu to, co stoi naprzeciwko.",
                        "Pozwala ocenić realną cenę wykonania i krótkoterminową nierównowagę stron (imbalance).",
                        [r"I = \frac{Q_{\text{bid}} - Q_{\text{ask}}}{Q_{\text{bid}} + Q_{\text{ask}}}"],
                        "Q_bid, Q_ask — liczba sztuk na najlepszych poziomach kupna i sprzedaży",
                        "Algorytm krótkoterminowy wykrywa silną przewagę ofert kupna na najlepszym poziomie arkusza.",
                        "Najlepsze kupno: 99,90 (200 szt.), sprzedaż: 100,10 (100 szt.) ⇒ Imbalance = (200 − 100) / 300 = +0,33.",
                        [
                            "Q_bid = 200 szt., Q_ask = 100 szt.",
                            "Różnica = +100, suma = 300.",
                            "Imbalance = +0,33 (przewaga po stronie kupna).",
                        ],
                        "Bezgraniczne ufanie widocznej głębokości — oferty z limitem mogą zostać anulowane w ułamku sekundy (spoofing / wycofanie płynności)."
                    ),
                    lesson(
                        "7.2", "Spread bid-ask",
                        "Marża kantoru.",
                        "Różnica między najlepszą ceną sprzedaży (ask) a kupna (bid). Środek (mid) to ich średnia. 1 punkt bazowy (bps) to 0,01%.",
                        "To ukryty, natychmiastowy koszt wejścia i wyjścia — kluczowy w strategiach o wysokiej rotacji.",
                        [r"\text{spread} = P_{\text{ask}} - P_{\text{bid}}, \qquad \text{mid} = \frac{P_{\text{ask}} + P_{\text{bid}}}{2}"],
                        "ask — cena natychmiastowego kupna, bid — cena natychmiastowej sprzedaży",
                        "Strategia daytradingowa generująca kilkanaście transakcji dziennie potrafi oddać cały zysk w samym spreadzie.",
                        "Bid 99,90, Ask 100,10 ⇒ spread = 0,20 zł (20 bps), mid = 100,00 zł. Kupno i natychmiastowa sprzedaż 100 szt. kosztuje 20 zł.",
                        [
                            "Spread = 100,10 − 99,90 = 0,20 zł przy mid = 100,00 zł (0,20% = 20 bps).",
                            "Natychmiastowy obrót 100 szt. oznacza stratę 100 × 0,20 = 20 zł.",
                        ],
                        "Pomijanie spreadu w backtestach na małych spółkach (sWIG80 / NewConnect), gdzie spread często sięga 1–3%."
                    ),
                    lesson(
                        "7.3", "Płynność",
                        "Czy da się szybko sprzedać bez wielkiej obniżki?",
                        "Zdolność rynku do wchłonięcia zlecenia bez gwałtownego przesunięcia ceny. Płynny rynek ma wąski spread, dużą głębokość i wysoki obrót. Poślizg (slippage) mierzy odchylenie średniej ceny wykonania od ceny mid.",
                        "Chroni przed utknięciem w niepłynnym walorze, z którego nie da się wyjść w trakcie paniki.",
                        [r"\text{slippage (bps)} = \frac{\bar{p} - \text{mid}}{\text{mid}} \cdot 10\,000"],
                        "p̄ — średnia ważona cena realizacji zlecenia (dla kupna)",
                        "Fundusz wychodzi ze średniej spółki GPW i liczy realny poślizg po „zjedzeniu” kilku poziomów arkusza.",
                        "Kupno rynkowe 300 szt.: 100 po 100,10 + 200 po 100,20 ⇒ średnia 100,17 zł (~17 bps powyżej mid 100,00).",
                        [
                            "100 × 100,10 = 10 010 zł.",
                            "200 × 100,20 = 20 040 zł.",
                            "Razem 30 050 zł / 300 szt. = 100,17 zł (slippage ~17 bps).",
                        ],
                        "Testowanie strategii na małych spółkach z założeniem nieograniczonej płynności po cenie zamknięcia."
                    ),
                    lesson(
                        "7.4", "Przepływ zleceń (Order Flow)",
                        "Kto się bardziej pcha: kupujący czy sprzedający?",
                        "Identyfikuje, która strona transakcji była agresywna (wysłanie zlecenia rynkowego kosztem spreadu). Order Flow Imbalance (OFI) mierzy przewagę agresywnego wolumenu kupna nad sprzedażą.",
                        "Pomaga wyczuć krótkoterminową presję popytowo-podażową na cenę.",
                        [r"\mathrm{OFI} = \frac{V_{\text{kupno}} - V_{\text{sprz}}}{V_{\text{kupno}} + V_{\text{sprz}}}"],
                        "V_kupno, V_sprz — wolumen agresywnych transakcji po stronie ask i bid",
                        "W krótkim oknie minutowym wyraźnie dominują agresywne zakupy z prawej strony arkusza.",
                        "8000 szt. agresywnego kupna vs 5000 szt. sprzedaży ⇒ przepływ netto +3000 szt., OFI = 3000 / 13000 = +23%.",
                        [
                            "Agresywne kupno = 8000, sprzedaż = 5000.",
                            "Przepływ netto = +3000 szt.",
                            "OFI = 3000 / (8000 + 5000) = +23,1%.",
                        ],
                        "Traktowanie pojedynczego dużego zlecenia jako pewnego sygnału trendu — może być częścią hedgingu albo zamknięcia pozycji."
                    ),
                    lesson(
                        "7.5", "Wpływ na cenę (Market Impact)",
                        "Słoń w basenie robi fale.",
                        "Twoje własne zlecenie przesuwa rynek przeciwko Tobie. Popularne prawo pierwiastka kwadratowego (square-root law) przybliża wpływ jako c · σ · √(Q/V), gdzie Q to rozmiar zlecenia, a V dzienny obrót.",
                        "Określa pojemność strategii (capacity) — dlaczego strategia świetna na 100 tys. zł przestaje działać na 100 mln zł.",
                        [r"\text{impact} \approx c \cdot \sigma \sqrt{\frac{Q}{V}}"],
                        "c — stała rynkowa (~1 w przybliżeniach), σ — zmienność dzienna, Q/V — udział w dziennym obrocie",
                        "Szacowanie maksymalnego kapitału, jaki strategia może obsłużyć na spółkach mWIG40/sWIG80.",
                        "Dla σ = 2% i zlecenia równego 1% obrotu (Q/V = 0,01): wpływ ≈ 2% × √0,01 = 0,2%. Zlecenie 4× większe daje wpływ 0,4%.",
                        [
                            "Q / V = 0,01 → pierwiastek = 0,1.",
                            "Wpływ = 2% × 0,1 = 0,20%.",
                            "Czterokrotnie większe zlecenie (4% obrotu) daje √0,04 = 0,2 → wpływ 0,40%.",
                        ],
                        "Zapominanie, że market impact płacisz dwa razy — przy wejściu w pozycję i przy wyjściu z niej."
                    ),
                    lesson(
                        "7.6", "Animowanie rynku (Market Making)",
                        "Sklepikarz giełdy.",
                        "Animator wystawia jednocześnie oferty kupna i sprzedaży, dostarczając płynność i zarabiając na spreadzie. Jego dwa główne ryzyka to zalegający zapas (inventory risk) oraz handel z lepiej poinformowanymi (adverse selection).",
                        "Wyjaśnia, skąd bierze się płynność na ETF-ach i kontraktach oraz jak przesuwają się kwotowania.",
                        [r"\mathrm{PnL} = \text{spread zrealizowany} + \Delta\text{wartość zapasu} - \text{koszty}"],
                        "PnL — zysk i strata animatora",
                        "Firma HFT stale kwotuje bid/ask na funduszach Beta ETF na GPW.",
                        "Kupno 99,90 i sprzedaż 100,10 daje +0,20 zł marży, ale nagły spadek do 99,00 (−0,90 zł) zjada ponad 4 udane obroty.",
                        [
                            "Zrealizowany spread na 1 szt.: +0,20 zł.",
                            "Gdy po kupnie kurs spada z 99,90 do 99,00: strata na zapasie −0,90 zł.",
                            "Jedna niekorzystna transakcja z lepiej poinformowanym kasuje zysk z kilku udanych obrotów.",
                        ],
                        "Liczenie samego spreadu bez ryzyka gwałtownej zmiany wartości zapasu w trakcie newsów."
                    ),
                    lesson(
                        "7.7", "Algorytmy wykonania (TWAP / VWAP)",
                        "Jedzenie słonia po kawałku.",
                        "Dzielenie dużego zlecenia na drobne paczki, by nie spłoszyć rynku. TWAP rozkłada zlecenie równo w czasie, a VWAP proporcjonalnie do profilu obrotu w ciągu sesji.",
                        "Minimalizują koszt wykonania i ślad zostawiany w arkuszu zleceń.",
                        [r"\mathrm{VWAP} = \frac{\sum_i P_i Q_i}{\sum_i Q_i}, \qquad \mathrm{TWAP} = \frac{1}{n}\sum_{i=1}^n P_i"],
                        "P_i — cena transakcji, Q_i — wolumen, n — liczba równych odcinków czasu",
                        "Fundusz skupuje 1% akcji spółki przez całą sesję bez gwałtownego podbijania kursu.",
                        "100 szt. po 10 zł i 300 szt. po 11 zł ⇒ VWAP = 10,75 zł, podczas gdy TWAP (2 równe odcinki) = 10,50 zł.",
                        [
                            "Do kupienia 6000 szt. w godzinę.",
                            "TWAP co 10 min kupuje stałe 1000 szt.",
                            "VWAP: jeśli w pierwszych 10 min przypada 30% obrotu godziny, kupuje wtedy 1800 szt.",
                        ],
                        "Sztywny, przewidywalny harmonogram (np. równe paczki co pełną minutę), który inne algorytmy łatwo wykrywają i wyprzedzają."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Obliczanie ceny VWAP w Pythonie",
                    "code": "transakcje = [(10, 100), (11, 300)]  # (cena, ilość)\nvwap = sum(c * q for c, q in transakcje) / sum(q for _, q in transakcje)\nprint(round(vwap, 2))  # 10.75",
                },
                "exercises": [
                    {"id": "7.1", "prompt": "Bid = 49,95 zł, Ask = 50,05 zł. Ile wynosi spread (w zł)?", "answer_type": "number", "expected": 0.10, "tolerance": 0.005, "unit": "zł", "solution": "Spread = 50,05 − 49,95 = 0,10 zł (mid = 50,00 zł)."},
                    {"id": "7.2", "prompt": "Transakcje: 200 szt. po 20 zł oraz 600 szt. po 22 zł. Ile wynosi VWAP (w zł)?", "answer_type": "number", "expected": 21.50, "tolerance": 0.02, "unit": "zł", "solution": "(200×20 + 600×22) / (200 + 600) = (4000 + 13200) / 800 = 21,50 zł."},
                    {"id": "7.3", "prompt": "W arkuszu kupno stoi na 99,90 (200 szt.) i 99,80 (500 szt.). Sprzedajesz rynkowo 400 szt. Jaka będzie średnia cena wykonania?", "answer_type": "number", "expected": 99.85, "tolerance": 0.01, "unit": "zł", "solution": "(200×99,90 + 200×99,80) / 400 = 39 940 / 400 = 99,85 zł."},
                ],
                "quiz": [
                    {"q": "Czym jest VWAP?", "options": ["Średnią ceną ważoną czasem", "Średnią ceną ważoną wolumenem obrotu", "Różnicą między Ask i Bid"], "answer": 1, "explain": "VWAP = Volume-Weighted Average Price."},
                    {"q": "Co robi market maker (animator rynku)?", "options": ["Kwotuje jednocześnie stronę kupna i sprzedaży, zarabiając na spreadzie", "Wyłącznie kupuje i trzyma długoterminowo", "Ustala stopy procentowe"], "answer": 0, "explain": "Animator dostarcza płynność po obu stronach arkusza i zarządza ryzykiem zapasu."},
                    {"q": "Jak zmienia się przybliżony market impact (σ√(Q/V)), gdy zlecenie Q wzrośnie 4-krotnie?", "options": ["Rośnie 4-krotnie", "Rośnie 2-krotnie", "Nie zmienia się"], "answer": 1, "explain": "Przez pierwiastek kwadratowy √4 = 2 — wpływ na cenę podwaja się."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 8: UCZENIE MASZYNOWE
            # ============================================================
            {
                "id": "08",
                "title": "Uczenie maszynowe",
                "stage": "Zaawansowane",
                "minutes": 55,
                "tagline": "Komputer szuka wzorców w danych. W finansach szum jest ogromny, a największym wrogiem jest przeuczenie.",
                "lab_id": "lab_ml",
                "lab_title": "Lab 08: Przeuczenie (Train vs Test) & Wynik Oczekiwany po Kosztach",
                "lessons": [
                    lesson(
                        "8.1", "Uczenie nadzorowane",
                        "Nauka z kluczem odpowiedzi.",
                        "Model uczy się z par (cechy X → znana etykieta y). Regresja przewiduje liczbę (np. zwrot), a klasyfikacja kategorię (wzrost/spadek). Zawsze zaczynaj od prostych modeli bazowych.",
                        "Pozwala oceniać prawdopodobieństwo przyszłego wyniku na podstawie cech historycznych.",
                        [r"\min_{\theta}\frac{1}{n}\sum_i \big(y_i - f_\theta(x_i)\big)^2", r"E = p \cdot Z - (1 - p) \cdot S - k"],
                        "θ — parametry modelu, p — trafność, Z — zysk, S — strata, k — koszt transakcji",
                        "Model ocenia, które spółki GPW mają najwyższe prawdopodobieństwo pobicia indeksu w kolejnym miesiącu.",
                        "Trafność 53%, Z = 1%, S = 1%, koszt k = 0,1% ⇒ E = 0,53 − 0,47 − 0,10 = −0,04% (strata mimo >50% trafności!).",
                        [
                            "Na 100 transakcji: 53 zyskowne (+1%) i 47 stratnych (−1%).",
                            "Wynik brutto: +6%.",
                            "Koszty transakcyjne: 100 × 0,1% = −10%.",
                            "Wynik netto: −4%.",
                        ],
                        "Wybieranie modelu po samej trafności (accuracy) zamiast po wyniku netto po kosztach i ryzyku."
                    ),
                    lesson(
                        "8.2", "Uczenie nienadzorowane",
                        "Sortowanie klocków bez instrukcji.",
                        "Brak z góry zadanych etykiet — algorytm (np. k-średnich) sam grupuje obserwacje według podobieństwa.",
                        "Pomaga wykrywać ukryte klastry spółek oraz reżimy zmienności rynku (spokój vs stres).",
                        [r"\min \sum_{k} \sum_{x \in C_k} \|x - \mu_k\|^2"],
                        "C_k — klaster, μ_k — jego środek (centroid)",
                        "Podział historii sesji GPW na reżimy niskiej, średniej i kryzysowej zmienności.",
                        "Dzienne zmienności [0,5; 0,6; 3,0; 3,2] k-means dzieli na grupę spokoju (środek 0,55) i paniki (środek 3,1).",
                        [
                            "Wektor cech: dzienna zmienność i obrót.",
                            "Algorytm przypisuje dni do najbliższego środka i przesuwa środki.",
                            "Powstają 2 wyraźne reżimy: rynek spokojny i nerwowy.",
                        ],
                        "Dorabianie ekonomicznej historii do przypadkowych klastrów — każdą grupę trzeba zweryfikować na danych."
                    ),
                    lesson(
                        "8.3", "Sieci neuronowe",
                        "Wiele małych kalkulatorków połączonych w łańcuch.",
                        "Warstwy kombinacji liniowych przepuszczanych przez nieliniowe funkcje aktywacji (np. ReLU). Wagi są dostrajane gradientem, by zmniejszać błąd.",
                        "Potrafią wychwycić nieliniowe interakcje (np. momentum działające inaczej w niskiej i wysokiej zmienności).",
                        [r"a = g(w^T x + b), \qquad g(z) = \max(0, z)"],
                        "w — wagi, x — wejścia, b — bias, g — funkcja aktywacji ReLU",
                        "Krótkoterminowy model łączący dziesiątki cech z mikrostruktury arkusza zleceń.",
                        "Wejścia (2, 1), wagi (0,5; −0,4) → suma 1,0 − 0,4 = 0,6 → ReLU(0,6) = 0,6.",
                        [
                            "Pomnóż wejścia przez wagi: 2×0,5 + 1×(−0,4) = 0,6.",
                            "Przepuść przez ReLU: liczby dodatnie zostają, ujemne stają się 0.",
                            "Wynik aktywacji neuronu = 0,6.",
                        ],
                        "Sięganie po głęboką sieć neuronową, zanim zbudujesz i przetestujesz prosty model liniowy jako punkt odniesienia."
                    ),
                    lesson(
                        "8.4", "Inżynieria cech (Feature Engineering)",
                        "Robienie z surowych warzyw gotowego dania.",
                        "Przekształcanie surowych cen i wolumenów w informatywne, stacjonarne cechy mające sens ekonomiczny i policzalne wyłącznie z danych znanych w chwili decyzji.",
                        "W finansach jakość cech decyduje o wyniku znacznie mocniej niż wybór samego algorytmu ML.",
                        [r"\mathrm{mom}_5 = \frac{P_t}{P_{t-5}} - 1, \qquad \mathrm{RVOL} = \frac{V_t}{\bar{V}_{20}}"],
                        "RVOL — obrót względny względem średniej z 20 poprzednich sesji",
                        "Tworzenie cech momentum, zmienności zrealizowanej i relatywnego obrotu dla spółek WIG.",
                        "Średni obrót z 20 sesji = 100, dziś = 250 ⇒ RVOL = 2,5 (wyraźne ożywienie).",
                        [
                            "Policz średni wolumen z ostatnich 20 dni (bez dnia t lub z przesunięciem): 100.",
                            "Dzisiejszy wolumen = 250.",
                            "RVOL = 250 / 100 = 2,5.",
                        ],
                        "Standaryzowanie cech średnią i odchyleniem z całego zbioru (łącznie z przyszłością) — to ukryty wyciek danych (data leakage)!"
                    ),
                    lesson(
                        "8.5", "Uczenie ze wzmocnieniem (RL)",
                        "Tresura: dobra decyzja to smakołyk.",
                        "Agent obserwuje stan środowiska, wybiera akcję i otrzymuje nagrodę. Metodą prób i błędów (balansując eksplorację i wykorzystanie) uczy się optymalnej polityki sekwencyjnych decyzji.",
                        "Przydatne w zadaniach ciągłego podejmowania decyzji, np. optymalnego rozkładania dużego zlecenia w czasie.",
                        [r"Q(s,a) \leftarrow Q(s,a) + \eta\Big[r + \gamma \max_{a'} Q(s',a') - Q(s,a)\Big]"],
                        "s — stan, a — akcja, r — nagroda, η — tempo nauki, γ — dyskonto przyszłości",
                        "Agent decyduje co minutę, jaką paczkę akcji dokupić w zależności od bieżącego spreadu.",
                        "Nagroda = minus koszt wykonania — agent uczy się zwalniać zakupy przy szerokim spreadzie i przyspieszać na wąskim.",
                        [
                            "Stan: zostało 500 szt., 10 minut do końca, spread szeroki.",
                            "Możliwe akcje: kup 0, 50 lub 100 szt.",
                            "Nagroda: ujemny poślizg/koszt transakcji.",
                            "Po tysiącach epizodów powstaje adaptacyjna reguła wykonania.",
                        ],
                        "Trenowanie agenta w symulatorze ignorującym wpływ własnych zleceń na rynek."
                    ),
                    lesson(
                        "8.6", "Walidacja modelu (Walk-Forward)",
                        "Egzamin z pytań, których uczeń nie widział.",
                        "Rygorystyczny podział w porządku chronologicznym na zbiór treningowy (nauka), walidacyjny (dobór hiperparametrów) i testowy (ostateczna ocena). Dla szeregów czasowych nigdy nie mieszamy dat losowo — używamy walk-forward.",
                        "Chroni przed oszukiwaniem samego siebie i wypuszczeniem przeuczonego modelu na realny rynek.",
                        [r"\text{gap} = \text{błąd}_{\text{test}} - \text{błąd}_{\text{trening}}"],
                        "Duża dodatnia luka (gap) jest sygnałem przeuczenia (overfittingu)",
                        "Coroczne przesuwanie okna treningowego i testowanie modelu na kolejnym, niewidzianym wcześniej roku.",
                        "Trening 2018–2020 → test 2021; potem trening 2018–2021 → test 2022.",
                        [
                            "Masz dane 2018–2024.",
                            "Trening: 2018–2021.",
                            "Walidacja parametrów: 2022.",
                            "Ostateczny test: 2023–2024 (otwierasz tylko raz!).",
                        ],
                        "Losowe dzielenie szeregów czasowych (`train_test_split` z `shuffle=True`), przez co model podgląda sąsiednie dni z przyszłości."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Walk-forward w scikit-learn (TimeSeriesSplit na losowym szumie)",
                    "code": "import numpy as np\nfrom sklearn.linear_model import LogisticRegression\nfrom sklearn.model_selection import TimeSeriesSplit\n\nrng = np.random.default_rng(0)\nX = rng.normal(size=(1000, 3))   # losowe cechy\ny = rng.integers(0, 2, 1000)     # losowy kierunek\n\nfor tr, te in TimeSeriesSplit(5).split(X):\n    m = LogisticRegression().fit(X[tr], y[tr])\n    print(round(float(m.score(X[te], y[te])), 3))  # ok. 0.50 -> brak przewagi",
                },
                "exercises": [
                    {"id": "8.1", "prompt": "Przewidywanie jutrzejszego kierunku ceny na podstawie etykiet historycznych to uczenie: (nadzorowane / nienadzorowane)?", "answer_type": "text", "expected": "nadzorowane", "solution": "Uczenie nadzorowane — mamy znane etykiety (kierunek jutrzejszej ceny) w danych historycznych."},
                    {"id": "8.2", "prompt": "Trafność 55%, zysk i strata po 2%, koszt 0,1%. Ile wynosi oczekiwany wynik na 1 transakcję (w %)?", "answer_type": "number", "expected": 0.1, "tolerance": 0.02, "unit": "%", "solution": "0,55 × 2% − 0,45 × 2% − 0,1% = 1,1% − 0,9% − 0,1% = +0,1%."},
                    {"id": "8.3", "prompt": "Model ma 90% trafności na treningu i 50% na teście. Jak nazywa się to zjawisko?", "answer_type": "text", "expected": "przeuczenie", "solution": "Przeuczenie (overfitting) — model zapamiętał szum danych treningowych zamiast ogólnego wzorca."},
                ],
                "quiz": [
                    {"q": "Grupowanie sesji giełdowych w reżimy zmienności bez gotowych etykiet to:", "options": ["Uczenie nadzorowane", "Uczenie nienadzorowane", "Backtesting"], "answer": 1, "explain": "Brak etykiet oznacza uczenie nienadzorowane (np. k-średnich)."},
                    {"q": "Co oznacza walidacja walk-forward w szeregach czasowych?", "options": ["Losowe przetasowanie dni przed podziałem", "Trening na przeszłości i testowanie na późniejszym, niewidzianym okresie", "Testowanie wyłącznie na zbiorze treningowym"], "answer": 1, "explain": "Walk-forward zachowuje strzałkę czasu i zapobiega podglądaniu przyszłości."},
                    {"q": "Dlaczego skalowanie cech średnią z całego zbioru danych jest błędem?", "options": ["Bo wprowadza wyciek informacji z przyszłości (data leakage)", "Bo spowalnia Pandas", "Bo zwiększa spread"], "answer": 0, "explain": "Parametry skalera wolno wyliczać wyłącznie na części treningowej."},
                ],
            },
            # ============================================================
            # ROZDZIAŁ 9: BADANIA ILOŚCIOWE
            # ============================================================
            {
                "id": "09",
                "title": "Badania ilościowe",
                "stage": "Własny projekt",
                "minutes": 70,
                "tagline": "Droga od hipotezy ekonomicznej do zweryfikowanej strategii z pasami bezpieczeństwa. Tu łączysz wszystko.",
                "lab_id": "lab_research",
                "lab_title": "Lab 09: Pozycjonowanie (N = Kf/d), Kryterium Kelly'ego i Asymetria Drawdownu",
                "lessons": [
                    lesson(
                        "9.1", "Poszukiwanie alfy",
                        "Szukanie przewagi, której inni nie wykorzystali.",
                        "Alfa to nadwyżkowy zwrot niewyjaśniony przez znane czynniki ryzyka. Badanie zawsze zaczynaj od hipotezy ekonomicznej: kto stoi po drugiej stronie transakcji i dlaczego oddaje przewagę?",
                        "Daje realne uzasadnienie, dlaczego strategia ma w ogóle zarabiać po kosztach.",
                        [r"\alpha = R_p - \big[R_f + \beta(R_m - R_f)\big]"],
                        "R_p — zwrot portfela, R_m — zwrot rynku, R_f — stopa bez ryzyka",
                        "Badanie opóźnionej reakcji kursu po zaskakujących wynikach kwartalnych (PEAD) lub wymuszonych wyprzedażach funduszy.",
                        "Portfel +15%, rynek +10%, β = 1,2, R_f = 0% ⇒ sam rynek tłumaczy 12%, więc alfa = +3% (wymaga jeszcze testu istotności!).",
                        [
                            "Zwrot portfela = +15%, rynek = +10%, β = 1,2.",
                            "Część wyjaśniona rynkiem: 1,2 × 10% = 12%.",
                            "Alfa = 15% − 12% = +3%.",
                        ],
                        "Ślepe przeszukiwanie danych bez hipotezy ekonomicznej — prawie zawsze kończy się znalezieniem szumu."
                    ),
                    lesson(
                        "9.2", "Modele czynnikowe",
                        "Rozkładanie wyniku na składniki.",
                        "Tłumaczą zwroty wspólnymi cechami spółek (czynnikami): Value (niska wycena), Momentum (siła relatywna), Quality (marże i bilans), Carry (dochód z utrzymania).",
                        "Pozwalają sprawdzić, czy Twój portfel generuje nową alfę, czy po prostu płacisz za zwykłe momentum lub value.",
                        [r"r_i = \alpha_i + \sum_k \beta_{ik} F_k + \varepsilon_i"],
                        "F_k — stopa zwrotu czynnika k, β_ik — ekspozycja aktywa na czynnik",
                        "Ranking 100 spółek według 12-miesięcznego momentum (z wyłączeniem ostatniego miesiąca).",
                        "Ekspozycja 1,0 na rynek (+4%) i 0,5 na momentum (+2%) ⇒ model tłumaczy 4% + 1% = 5%.",
                        [
                            "Składnik rynkowy: 1,0 × 4% = 4%.",
                            "Składnik momentum: 0,5 × 2% = 1%.",
                            "Łączny zwrot czynnikowy: 5%.",
                        ],
                        "Kupowanie „taniej” spółki bez sprawdzenia jakości biznesu (pułapka wartości / value trap)."
                    ),
                    lesson(
                        "9.3", "Arbitraż statystyczny",
                        "Rozciągnięta gumka zwykle wraca.",
                        "Granie na powrót do średniej na koszyku wielu par lub grup spółek jednocześnie. Ponieważ pojedyncza „gumka” może pęknąć, dywersyfikuje się ryzyko na wiele małych pozycji ze sztywnym stop-lossem.",
                        "Pozwala zarabiać na przejściowych dyslokacjach cenowych niezależnie od kierunku szerokiego rynku.",
                        [r"z > 2:\; \text{short}, \qquad z < -2:\; \text{long}, \qquad z \approx 0:\; \text{exit}"],
                        "Przykładowe progi wejścia i wyjścia oparte na Z-score spreadu",
                        "Koszyk banków GPW: short przegrzanych liderów, long chwilowo przecenionych odpowiedników.",
                        "Średnia spreadu 0, σ = 2. Wejście przy S = 5 (z = 2,5), wyjście przy 0, stop przy S = 8 (z = 4).",
                        [
                            "Spread osiąga 5 (z = +2,5) → wejście short spread.",
                            "Powrót do 0 → zamknięcie z zyskiem.",
                            "Rozszerzenie do 8 (z = +4) → automatyczny stop-loss.",
                        ],
                        "Dokładanie do stratnej pozycji bez limitu (uśrednianie w dół na pękniętej relacji)."
                    ),
                    lesson(
                        "9.4", "Budowa strategii",
                        "Przepis kuchenny na handel.",
                        "Jednoznaczna specyfikacja wejścia, wyjścia i wielkości pozycji — na tyle precyzyjna, by dwie osoby lub dwa komputery podjęły dokładnie tę samą decyzję.",
                        "Usuwa emocje z procesu decyzyjnego i czyni pomysł w pełni testowalnym.",
                        [r"N = \frac{K \cdot f}{d}"],
                        "N — liczba akcji, K — kapitał, f — ułamek ryzyka na transakcję, d — odległość do stop-lossa na akcję",
                        "Zapisanie kompletnej reguły pozycji i wielkości zlecenia jeszcze przed pierwszą transakcją.",
                        "Kapitał K = 10 000 zł, ryzyko f = 1% (100 zł), stop d = 5 zł/akcję ⇒ kupujesz dokładnie 20 akcji.",
                        [
                            "Sygnał: zamknięcie powyżej SMA(50).",
                            "Wejście: otwarcie kolejnej sesji.",
                            "Wyjście: zamknięcie poniżej SMA(50) lub stop.",
                            "Wielkość pozycji: N = (10 000 × 0,01) / 5 = 20 akcji.",
                        ],
                        "Ręczne zmienianie reguł w trakcie trwania pozycji pod wpływem strachu lub chciwości."
                    ),
                    lesson(
                        "9.5", "Backtesting",
                        "Próba generalna na starych danych.",
                        "Uczciwa symulacja strategii na historii z uwzględnieniem prowizji, spreadu, poślizgu i realnych opóźnień wykonania. Jakość mierzymy m.in. wskaźnikiem Sharpe'a po kosztach.",
                        "Pozwala tanio odrzucić słabe pomysły, zanim stracisz na nich prawdziwe pieniądze.",
                        [r"\mathrm{Sharpe} = \frac{\bar{R} - R_f}{\sigma}, \qquad R_{\text{netto}} = R_{\text{brutto}} - \text{koszty}"],
                        "Miary roczne: średni zwrot, stopa bez ryzyka, zmienność",
                        "Test średniej kroczącej na 15 latach GPW z realistyczną prowizją 0,19%–0,39% i poślizgiem.",
                        "Zwrot 12%, R_f = 4%, σ = 16% ⇒ Sharpe = 0,5. Przy 20 transakcjach/mies. po 0,1% koszty zjadają aż ~24% rocznie!",
                        [
                            "Policz liczbę obrotów: 20 transakcji/mies.",
                            "Koszt jednostkowy 0,1% daje ~2% miesięcznie.",
                            "Rocznie to ok. 24% progu, który strategia musi najpierw odrobić.",
                        ],
                        "Zakładanie wykonania po cenie zamknięcia bez kosztów i bez sprawdzenia płynności."
                    ),
                    lesson(
                        "9.6", "Test poza próbą (Out-of-Sample)",
                        "Zamknięta koperta z egzaminem.",
                        "Odkładasz wydzielony kawałek najnowszej historii (np. ostatnie 3 lata) do sejfu i otwierasz go dopiero po całkowitym zamrożeniu reguł strategii.",
                        "Weryfikuje, czy wynik z backtestu był realną przewagą, czy dopasowaniem do historii.",
                        [r"\text{degradacja} = 1 - \frac{\mathrm{Sharpe}_{\text{OOS}}}{\mathrm{Sharpe}_{\text{IS}}}"],
                        "IS — In-Sample (w próbie), OOS — Out-of-Sample (poza próbą)",
                        "Ostateczny audyt strategii na ostatnich 3 latach GPW przed startem paper tradingu.",
                        "Spadek Sharpe'a z 2,0 (IS) do 0,2 (OOS) oznacza degradację 90% — wyraźna czerwona flaga.",
                        [
                            "Masz 10 lat historii: 7 lat przeznaczasz na budowę.",
                            "3 lata trzymasz zamknięte w sejfie.",
                            "Otwierasz je raz i podejmujesz decyzję (a potem paper trading).",
                        ],
                        "Wielokrotne „poprawianie jeszcze jednego parametru” po zajrzeniu do zbioru testowego — zbiór OOS przestaje wtedy być niewidziany."
                    ),
                    lesson(
                        "9.7", "Przeuczenie i błędy w danych",
                        "Wkuwanie na pamięć zamiast rozumienia.",
                        "Trzy najgroźniejsze pułapki badań ilościowych: look-ahead bias (użycie danych z przyszłości), survivorship bias (pominięcie spółek, które zbankrutowały/zostały wycofane) oraz data snooping (testowanie setek wariantów).",
                        "Uczy rozpoznawać „zbyt piękne” krzywe kapitału, które natychmiast załamują się na żywo.",
                        [r"P(\ge 1 \text{ fałszywy sukces}) = 1 - (1 - \alpha)^m"],
                        "α — poziom istotności testu, m — liczba niezależnych prób / wariantów",
                        "Audyt gotowego backtestu przed podjęciem decyzji o alokacji kapitału.",
                        "Jeśli działa wyłącznie średnia 47-dniowa, a 45 i 50 tracą — to przeuczony samotny szczyt, a nie stabilna przewaga.",
                        [
                            "Przetestuj parametry z sąsiedztwa (np. okno 40–55 dni).",
                            "Stabilna strategia powinna działać na płaskowyżu parametrów, nie w jednym punkcie.",
                            "Sprawdź, czy baza uwzględnia spółki delistowane i realne daty publikacji raportów (PIT).",
                        ],
                        "Ręczne usuwanie „dziwnych dni” (krachów), które psują wynik — to właśnie wtedy ryzyko naprawdę boli."
                    ),
                    lesson(
                        "9.8", "Zarządzanie ryzykiem",
                        "Pasy bezpieczeństwa.",
                        "Pierwsza zasada: nie wypaść z gry. Obsunięcie (drawdown) jest asymetryczne — po stracie 50% trzeba zarobić 100%, a po stracie 90% aż 900%. VaR określa próg straty przekraczany w zadanej części dni (nie stratę maksymalną), a kryterium Kelly'ego stosuje się zwykle w ułamku (np. ½ lub ¼ Kelly).",
                        "Chroni portfel przed serią strat kończącą karierę inwestora.",
                        [r"\mathrm{DD}_t = \frac{K_t}{\max_{s \le t} K_s} - 1", r"f^* = p - \frac{1 - p}{b}"],
                        "DD — obsunięcie od szczytu; Kelly: p — szansa wygranej, b — zysk na 1 zł ryzyka",
                        "Automatyczne zmniejszenie wielkości pozycji po przekroczeniu limitu obsunięcia portfela (np. −10%).",
                        "Kapitał 100 → 130 → 91 → 110: maksymalne obsunięcie = (91 − 130)/130 = −30%. 10 strat z rzędu przy ryzyku 1% zostawia 9044 zł, a przy 10% tylko 3487 zł!",
                        [
                            "Kapitał 10 000 zł, ryzyko 1% na transakcję.",
                            "10 strat z rzędu: 10 000 × 0,99¹⁰ ≈ 9044 zł (łatwe do odrobienia).",
                            "Przy ryzyku 10%: 10 000 × 0,90¹⁰ ≈ 3487 zł (strata 65%!).",
                        ],
                        "Zwiększanie stawek po serii strat, żeby „szybko się odegrać” (tilt / martyngał)."
                    ),
                ],
                "code_example": {
                    "language": "python",
                    "title": "Obliczanie rocznego Sharpe'a i Maksymalnego Obsunięcia (Max Drawdown)",
                    "code": "import numpy as np\n\ndef statystyki(r):\n    k = np.cumprod(1 + r)\n    szczyt = np.maximum.accumulate(np.maximum(k, 1.0))\n    sharpe = r.mean() / r.std(ddof=1) * np.sqrt(252)\n    max_dd = (k / szczyt - 1).min()\n    return round(float(sharpe), 2), round(float(max_dd) * 100, 2)\n\nr = np.random.default_rng(3).normal(0.0004, 0.01, 1000)\nprint('Sharpe, MaxDD (%):', statystyki(r))",
                },
                "exercises": [
                    {"id": "9.1", "prompt": "Kapitał 20 000 zł, ryzyko 0,5% na transakcję, odległość do stopa 4 zł/akcję. Ile akcji kupujesz?", "answer_type": "number", "expected": 25, "tolerance": 0.1, "unit": "szt.", "solution": "Ryzyko w zł = 20 000 × 0,005 = 100 zł. Liczba akcji N = 100 / 4 = 25 szt."},
                    {"id": "9.2", "prompt": "Zwrot roczny 15%, stopa bez ryzyka 5%, zmienność 10%. Ile wynosi wskaźnik Sharpe'a?", "answer_type": "number", "expected": 1.0, "tolerance": 0.02, "unit": "", "solution": "Sharpe = (15% − 5%) / 10% = 1,0."},
                    {"id": "9.3", "prompt": "Portfel stracił 20%. Ile procent musisz zarobić, aby wrócić do punktu wyjścia?", "answer_type": "number", "expected": 25, "tolerance": 0.1, "unit": "%", "solution": "1 / (1 − 0,20) − 1 = 1 / 0,80 − 1 = +25%."},
                ],
                "quiz": [
                    {"q": "Czym jest survivorship bias w backteście?", "options": ["Pominięciem firm, które zbankrutowały lub zostały wycofane z giełdy", "Zbyt wysoką prowizją maklerską", "Brakiem dywidend"], "answer": 0, "explain": "Testowanie wyłącznie na spółkach, które przetrwały do dziś, sztucznie zawyża wyniki historyczne."},
                    {"q": "Co oznacza VaR 95% (Value at Risk)?", "options": ["Maksymalną możliwą stratę w historii", "Próg straty przekraczany w ok. 5% przypadków", "Zysk osiągany w 95% dni"], "answer": 1, "explain": "VaR 95% to kwantyl straty — w najgorszych 5% dni strata może być jeszcze znacznie większa."},
                    {"q": "Która cecha świadczy o przeuczeniu strategii średniej kroczącej?", "options": ["Działa dobrze dla okien 40–60 dni", "Daje świetny wynik wyłącznie dla 47 dni, a 45 i 50 tracą", "Ma stabilny Sharpe w IS i OOS"], "answer": 1, "explain": "Samotny ostry szczyt parametru to niemal pewny overfitting do szumu."},
                ],
            },
        ],
        "final_exam": {
            "title": "Test końcowy — QUANT (Od zera do strategii)",
            "time_minutes": 60,
            "max_points": 43,
            "part_a_points": 1,
            "part_b_points": 2,
            "part_a": [
                {"id": 1, "q": "Co pokazuje pochodna?", "options": ["Sumę wszystkich wartości", "Tempo zmiany funkcji", "Średnią z danych"], "answer": 1, "explain": "Pochodna to lokalne tempo zmiany funkcji (jak prędkościomierz)."},
                {"id": 2, "q": "Czym jest macierz?", "options": ["Pojedynczą liczbą", "Wykresem w czasie", "Prostokątną tabelą liczb"], "answer": 2, "explain": "Macierz to prostokątna tabela liczb (np. wiersze = dni, kolumny = spółki)."},
                {"id": 3, "q": "Kiedy używamy metod numerycznych?", "options": ["Tylko gdy dane są całkowite", "Gdy brak wygodnego wzoru dokładnego", "Gdy nie mamy komputera"], "answer": 1, "explain": "Metody iteracyjne (bisekcja, Newton) stosujemy, gdy równania nie da się rozwiązać prostym wzorem."},
                {"id": 4, "q": "Wartość oczekiwana to:", "options": ["Najczęściej wygrywana kwota", "Średni wynik przy wielu powtórzeniach", "Największy możliwy wynik"], "answer": 1, "explain": "E[X] = Σ p_i · x_i to średnia ważona prawdopodobieństwami w długiej serii powtórzeń."},
                {"id": 5, "q": "Odchylenie standardowe mierzy:", "options": ["Średni zysk", "Rozrzut wyników", "Liczbę obserwacji"], "answer": 1, "explain": "Odchylenie standardowe σ mierzy rozrzut wyników wokół średniej (zmienność)."},
                {"id": 6, "q": "Statystyka t równa 0,8 oznacza:", "options": ["Pewną przewagę", "Słaby dowód na przewagę", "Stratę 0,8%"], "answer": 1, "explain": "Próg istotności statystycznej to ok. 2; t = 0,8 nie pozwala odrzucić przypadku."},
                {"id": 7, "q": "Testując setki strategii na tych samych danych:", "options": ["Zawsze znajdziesz trwałą alfę", "Zmniejszasz ryzyko przeuczenia", "Łatwo trafić na wynik przypadkowy"], "answer": 2, "explain": "Wielokrotne testowanie (data snooping) drastycznie podnosi szansę fałszywego sukcesu."},
                {"id": 8, "q": "Metoda Monte Carlo polega na:", "options": ["Losowaniu wielu scenariuszy", "Kopiowaniu historii bez zmian", "Liczeniu jednej prognozy"], "answer": 0, "explain": "Monte Carlo generuje tysiące losowych ścieżek i bada rozkład wyników."},
                {"id": 9, "q": "Do analizy tabel z datami w Pythonie służy:", "options": ["Pandas", "SQL Server Agent", "HTML"], "answer": 0, "explain": "Pandas dostarcza DataFrame z pełnym wsparciem dla szeregów czasowych."},
                {"id": 10, "q": "GROUP BY w SQL:", "options": ["Grupuje wiersze do podsumowań", "Usuwa grupę tabel", "Sortuje malejąco"], "answer": 0, "explain": "GROUP BY tworzy grupy rekordów pod funkcje agregujące (AVG, SUM, COUNT)."},
                {"id": 11, "q": "Wyszukiwanie binarne wymaga:", "options": ["Danych losowych", "Posortowanych danych", "Sieci neuronowej"], "answer": 1, "explain": "Aby w każdym kroku odrzucać połowę przedziału, dane muszą być posortowane."},
                {"id": 12, "q": "Beta 1,5 oznacza, że akcja:", "options": ["Zarabia zawsze 1,5%", "Ma 1,5 razy wyższą cenę", "Reaguje średnio 1,5 razy mocniej niż rynek"], "answer": 2, "explain": "Beta mierzy wrażliwość zwrotu akcji na ruch szerokiego rynku."},
                {"id": 13, "q": "GARCH modeluje głównie:", "options": ["Dywidendy", "Płynność arkusza", "Zmienność"], "answer": 2, "explain": "GARCH prognozuje warunkową wariancję / zmienność (grupowanie się burz)."},
                {"id": 14, "q": "Kointegracja to:", "options": ["Stacjonarna kombinacja niestacjonarnych cen", "Identyczne ceny dwóch spółek", "Wysoka korelacja w jednym dniu"], "answer": 0, "explain": "Dwa szeregi błądzą losowo, ale ich spread wraca do stałej średniej."},
                {"id": 15, "q": "Własność Markowa mówi, że przyszłość zależy od:", "options": ["Całej historii cen", "Obecnego stanu", "Niczego, co da się opisać"], "answer": 1, "explain": "W procesie Markowa cały wpływ przeszłości zawiera się w stanie bieżącym."},
                {"id": 16, "q": "W ruchu Browna rozrzut rośnie:", "options": ["Jak kwadrat czasu", "Wcale się nie zmienia", "Jak pierwiastek z czasu"], "answer": 2, "explain": "Wariancja rośnie jak t, a odchylenie standardowe jak √t."},
                {"id": 17, "q": "Martyngał to proces, w którym oczekiwana przyszła wartość:", "options": ["Zawsze rośnie", "Równa się obecnej", "Zawsze wynosi zero"], "answer": 1, "explain": "Martyngał to formalny opis „uczciwej gry”: E[M_t | F_s] = M_s."},
                {"id": 18, "q": "Opcja call daje:", "options": ["Prawo do kupna", "Obowiązek sprzedaży", "Gwarancję zysku"], "answer": 0, "explain": "Call to prawo (nie obowiązek) kupna po ustalonej cenie wykonania K."},
                {"id": 19, "q": "Gdy stopy rosną, ceny obligacji o stałym kuponie:", "options": ["Spadają", "Rosną", "Są zawsze stałe"], "answer": 0, "explain": "Wyższa stopa dyskontowa obniża wartość bieżącą stałych przyszłych kuponów."},
                {"id": 20, "q": "Dywersyfikacja:", "options": ["Zmniejsza ryzyko specyficzne", "Usuwa każde ryzyko", "Gwarantuje wyższy zwrot"], "answer": 0, "explain": "Łączenie słabo skorelowanych aktywów redukuje ryzyko specyficzne, nie rynkowe."},
                {"id": 21, "q": "Premia za ryzyko jest:", "options": ["Gwarantowana co roku", "Oczekiwana, ale niepewna", "Opłatą dla brokera"], "answer": 1, "explain": "Premia to długoterminowa wartość oczekiwana, która w krótszych okresach bywa ujemna."},
                {"id": 22, "q": "Spread to:", "options": ["Cena minus dywidenda", "Ask minus bid", "Obrót dzienny"], "answer": 1, "explain": "Spread bid-ask to różnica między najlepszą ofertą sprzedaży a kupna."},
                {"id": 23, "q": "Market maker:", "options": ["Kwotuje obie strony rynku", "Tylko kupuje i trzyma", "Ustala stopy procentowe"], "answer": 0, "explain": "Animator wystawia równocześnie bid i ask, dostarczając płynność za spread."},
                {"id": 24, "q": "VWAP to średnia cena ważona:", "options": ["Czasem", "Zmiennością", "Obrotem"], "answer": 2, "explain": "Volume-Weighted Average Price waży ceny wolumenem transakcji."},
                {"id": 25, "q": "Duże zlecenie kupna zwykle:", "options": ["Podnosi cenę, po której kupujesz", "Obniża cenę zakupu", "Nie ma żadnego wpływu"], "answer": 0, "explain": "Zjawisko market impact — zjadanie kolejnych poziomów podaży podbija średnią cenę zakupu."},
                {"id": 26, "q": "Grupowanie dni w reżimy bez etykiet to:", "options": ["Uczenie nadzorowane", "Backtest", "Uczenie nienadzorowane"], "answer": 2, "explain": "Bez etykiet model sam odkrywa strukturę (klasteryzacja / uczenie nienadzorowane)."},
                {"id": 27, "q": "Walk-forward oznacza:", "options": ["Losowe mieszanie dat", "Test na danych treningowych", "Trening na przeszłości, test na późniejszych danych"], "answer": 2, "explain": "Chronologiczne uczenie na przeszłości i weryfikacja na kolejnym okresie."},
                {"id": 28, "q": "Uczenie ze wzmocnieniem opiera się na:", "options": ["Wyłącznie etykietach", "Regresji jednej zmiennej", "Nagrodach i próbach"], "answer": 2, "explain": "Agent uczy się sekwencji działań poprzez interakcję ze środowiskiem i funkcję nagrody."},
                {"id": 29, "q": "Błąd look-ahead to:", "options": ["Zbyt długa historia", "Użycie informacji z przyszłości", "Zbyt niskie koszty brokera"], "answer": 1, "explain": "Podglądanie przyszłości (np. brak shift(1) lub użycie przyszłych raportów)."},
                {"id": 30, "q": "Survivorship bias to:", "options": ["Brak dywidend w modelu", "Zbyt częsty handel", "Pominięcie firm, które zniknęły"], "answer": 2, "explain": "Analiza wyłącznie spółek przetrwałych sztucznie zawyża wyniki historyczne."},
                {"id": 31, "q": "Backtest powinien uwzględniać:", "options": ["Koszty i poślizg", "Tylko transakcje zyskowne", "Wyłącznie najlepszy okres"], "answer": 0, "explain": "Bez prowizji, spreadu i poślizgu wiele strategii wygląda dobrze tylko na papierze."},
                {"id": 32, "q": "Maksymalne obsunięcie (Max Drawdown) to:", "options": ["Największy spadek od szczytu", "Największa strata jednego dnia", "Suma wszystkich strat"], "answer": 0, "explain": "DD_t = K_t / max(K_s) − 1 mierzy najgłębsze zejście kapitału od lokalnego szczytu."},
                {"id": 33, "q": "VaR 95% to:", "options": ["Maksymalna możliwa strata", "Zysk osiągany w 95% dni", "Próg straty przekraczany w ok. 5% przypadków"], "answer": 2, "explain": "VaR 95% określa kwantyl straty, nie absolutne maksimum straty."},
            ],
            "part_b": [
                {"id": "B1", "prompt": "Portfel: 70% aktywa A (+6%) i 30% aktywa B (−4%). Ile wynosi zwrot portfela (w %)?", "expected": 3.0, "tolerance": 0.05, "unit": "%", "solution": "0,7 × 6% + 0,3 × (−4%) = 4,2% − 1,2% = 3,0%."},
                {"id": "B2", "prompt": "Zysk +50 zł z szansą 30%, strata −20 zł z szansą 70%. Ile wynosi wartość oczekiwana (w zł)?", "expected": 1.0, "tolerance": 0.05, "unit": "zł", "solution": "0,3 × 50 − 0,7 × 20 = 15 − 14 = +1 zł."},
                {"id": "B3", "prompt": "Stopa bez ryzyka 5%, rynek 11%, β = 1,2. Ile wynosi oczekiwany zwrot wg CAPM (w %)?", "expected": 12.2, "tolerance": 0.05, "unit": "%", "solution": "5% + 1,2 × (11% − 5%) = 5% + 7,2% = 12,2%."},
                {"id": "B4", "prompt": "Kupiono 100 szt. po 30 zł, 100 szt. po 34 zł, a potem 200 szt. po 31 zł. Ile wynosi VWAP (w zł)?", "expected": 31.5, "tolerance": 0.02, "unit": "zł", "solution": "(100×30 + 100×34 + 200×31) / 400 = 12 600 / 400 = 31,50 zł."},
                {"id": "B5", "prompt": "Ścieżka kapitału: 200 → 250 → 175 → 220. Ile wynosi maksymalne obsunięcie (w %, podaj z minusem lub bez)?", "expected": -30.0, "tolerance": 0.1, "abs_match": True, "unit": "%", "solution": "Szczyt = 250, dołek = 175 ⇒ (175 − 250) / 250 = −30%."},
            ],
            "grading": [
                {"min": 37, "max": 43, "label": "Bardzo dobrze", "advice": "Świetne opanowanie fundamentów — możesz zaczynać własny projekt badawczy."},
                {"min": 29, "max": 36, "label": "Dobrze", "advice": "Solidna baza — powtórz słabsze tematy przed budową własnej strategii."},
                {"min": 20, "max": 28, "label": "Wymaga utrwalenia", "advice": "Wróć do rozdziałów, w których pojawiły się błędy, i przelicz przykłady ręcznie."},
                {"min": 0, "max": 19, "label": "Powtórka podstaw", "advice": "Zacznij spokojnie od rozdziałów 1–3 z zadaniami i laboratoriami."},
            ],
            "capstone_project": "Pobierz dzienne ceny jednego instrumentu GPW (możesz użyć danych z Hetmana), zbuduj prostą strategię średniej kroczącej z shift(1), dolicz realne koszty transakcyjne i poślizg, podziel dane chronologicznie na część budowy (IS) i testu (OOS), policz Sharpe'a oraz Max Drawdown, porównaj z „kup i trzymaj” i opisz uczciwie wnioski — także negatywne.",
        },
    }


def main() -> None:
    course = build_course()
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(course, ensure_ascii=False, indent=2), encoding="utf-8")
    n_mods = len(course["modules"])
    n_lessons = sum(len(m["lessons"]) for m in course["modules"])
    n_ex = sum(len(m["exercises"]) for m in course["modules"])
    n_a = len(course["final_exam"]["part_a"])
    n_b = len(course["final_exam"]["part_b"])
    print(f"[OK] Wygenerowano {OUT_PATH.relative_to(ROOT)} ({OUT_PATH.stat().st_size:,} B)")
    print(f"     {n_mods} rozdziałów · {n_lessons} tematów · {n_ex} zadań · egzamin: {n_a} + {n_b} zadań (43 pkt)")


if __name__ == "__main__":
    main()