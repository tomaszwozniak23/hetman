/**
 * HETMAN Universal Help Popover (?) — ludzkie wyjasnienia wskaznikow, wzorow i progow.
 * Dziala na report.html, options.html, watchlist.html (i kazdej podstronie z data-help-key).
 */

export const HELP_DICTIONARY = {
  // === RAPORT SPOLKI (KPI, FUNDAMENTY, WYCENA, QTMATH) ===
  ev_12m: {
    title: "Wartość oczekiwana 12M (EV 12M)",
    plain: "Średnia ważona cena docelowa z trzech scenariuszy: pesymistycznego (25%), bazowego (50%) i optymistycznego (25%). Zamiast wróżyć jedną magiczną liczbę, ważymy dobre i złe scenariusze.",
    formula: "EV 12M = 0,25 × Bear + 0,50 × Base + 0,25 × Bull",
    read: "Jeśli EV 12M jest co najmniej 15% powyżej kursu i audyt Maker-Checker jest czysty, masz sensowny margines bezpieczeństwa.",
  },
  reverse_dcf: {
    title: "Reverse DCF (10Y — implikowany wzrost FCF)",
    plain: "Zamiast zgadywać, ile spółka urośnie, odwracamy model DCF: pytamy, jakie tempo wzrostu wolnej gotówki (FCF) przez 10 lat rynek JUŻ wpisał w dzisiejszą cenę akcji.",
    formula: "Szukamy g (metodą bisekcji), dla którego PV(FCF, WACC, g∞=2,5%) − Dług netto = Kapitalizacja",
    read: "Niski lub ujemny wynik oznacza, że rynek wycenia stagnację (łatwo o pozytywne zaskoczenie). Wynik > 20%/rok oznacza bardzo wyśrubowane oczekiwania — spółka nie ma miejsca na potknięcie.",
  },
  volatility: {
    title: "Zmienność roczna (σ)",
    plain: "Miara tego, jak mocno kurs potrafi bujać w skali roku. Nie mówi o kierunku, tylko o skali huśtawki emocji na papierze.",
    formula: "σ_ann = odchylenie standardowe dziennych log-zwrotów × √252",
    read: "Poniżej 25% to spokojny papier; 25–40% to norma na GPW; powyżej 45% to już wysoka zmienność wymagająca mniejszej pozycji.",
  },
  max_dd: {
    title: "Maksymalne obsunięcie (Max Drawdown)",
    plain: "Najgłębszy historyczny spadek od szczytu do dołka w badanym oknie. Pokazuje, ile maksymalnie trzeba było przetrwać na minusie, gdybyś kupił w najgorszym momencie.",
    formula: "Max DD = max_t ((Szczyt_do_t − Kurs_t) / Szczyt_do_t)",
    read: "Jeśli nie zniesiesz psychicznie takiego spadku na swoim koncie, zmniejsz wagę pozycji albo ustaw sztywny Stop-Loss.",
  },
  sharpe_tstat: {
    title: "Sharpe roczny i statystyka t (t-stat)",
    plain: "Sharpe mierzy, ile zysku dostawałeś za każdą jednostkę ryzyka (zmienności). Statystyka t sprawdza, czy ten wynik to realna przewaga, czy zwykły fart.",
    formula: "Sharpe = (μ_d / σ_d) × √252   |   t-stat = (μ_d / σ_d) × √N",
    read: "Sharpe > 0,8 i t-stat > 2,0 sugerują sensowną historyczną przewagę. Ujemny Sharpe znaczy, że kurs długoterminowo nie wynagradzał ryzyka.",
  },
  psr_mintrl: {
    title: "PSR (>0) i MinTRL",
    plain: "Probabilistic Sharpe Ratio (PSR) to prawdopodobieństwo, że prawdziwy Sharpe spółki jest większy od zera (z poprawką na skośność i grube ogony). MinTRL mówi, ile lat historii potrzeba, by mieć 95% pewności.",
    formula: "PSR = Φ( SR × √(N−1) / √(1 − γ₃·SR + ((γ₄−1)/4)·SR²) )",
    read: "PSR ≥ 85% to solidny sygnał. Jeśli MinTRL przekracza 20–50 lat, sama historia kursu nie daje statystycznego dowodu przewagi.",
  },
  dsr: {
    title: "Deflated Sharpe Ratio (DSR, N=10)",
    plain: "Kara za przeglądanie wielu spółek/strategii naraz (multiple testing). Jeśli sprawdzisz 10 wykresów, jakiś zawsze będzie wyglądał świetnie przez przypadek — DSR to koryguje.",
    formula: "DSR = P(SR > E[max SR z N=10 losowych prób])",
    read: "DSR > 60% oznacza, że wynik broni się nawet po uwzględnieniu efektu selekcji. Niski DSR ostrzega przed overfittingiem.",
  },
  ou_halflife: {
    title: "Reżim rynku i OU Half-Life",
    plain: "Sprawdza, czy cena ma tendencję do powrotu do średniej (Mean-Reverting), czy raczej ciągnie w trendzie / błądzi losowo.",
    formula: "Regresja Δln(P_t) = α + β·ln(P_{t−1})   |   HL = −ln(2) / ln(1 + β)",
    read: "Half-Life < 90 dni wskazuje na silny powrót do średniej (lepiej kupować korekty niż wybicia). Brak HL + dodatnia autokorelacja sprzyjają strategiom trendowym.",
  },
  vol_drag: {
    title: "Volatility Drag (podatek od zmienności)",
    plain: "Matematyczny ubytek zysku składanego wynikający z samych wahań kursu. Gdy akcja spada -50%, musi urosnąć +100%, żeby wrócić na zero.",
    formula: "Volatility Drag ≈ ½ × σ_ann²",
    read: "Przy zmienności 50% sam drag zjada aż 12,5% rocznie! Dlatego dwie spółki o tej samej średniej stopie zwrotu dadzą inny wynik końcowy.",
  },
  var_es: {
    title: "VaR 95% i Expected Shortfall (ES 95%, 1D)",
    plain: "VaR 95% to dzienna strata, której nie przekroczysz w 19 na 20 normalnych sesji. ES (CVaR) idzie dalej i mówi, ile średnio tracisz w tym najgorszym 5% dni (ogon rozkładu).",
    formula: "VaR_95 = 5. percentyl dziennych zwrotów   |   ES_95 = średnia ze zwrotów gorszych od VaR",
    read: "Zawsze patrz na ES, nie tylko na VaR — w panice rynkowej straty są grubo większe niż zwykły próg 95%.",
  },
  sqrt_impact: {
    title: "Koszt wejścia (Market Impact — prawo pierwiastka)",
    plain: "Szacuje, o ile punktów bazowych (100 bps = 1%) Twoje własne zlecenie ruszy cenę na arkuszu GPW przy wejściu pozycją 50 tys. lub 250 tys. zł.",
    formula: "Impact [bps] = 10 000 × 0,5 × σ_d × √(Zlecenie / Obrót_20D)",
    read: "Poniżej 15 bps to bardzo płynna spółka. Powyżej 50–80 bps oznacza mały arkusz — trzeba wchodzić zleceniami z limitem w ratach.",
  },
  kelly: {
    title: "Sizing ¼ Kelly (limit 25%)",
    plain: "Wzór Kelly'ego wylicza optymalną wagę pozycji maksymalizującą wzrost kapitału. Ponieważ pełny Kelly jest zbyt agresywny na błędy estymacji, stosujemy bezpieczną ćwiartkę (¼ Kelly).",
    formula: "f* = (μ_ann − r_f) / σ_ann²   |   ¼ Kelly = clamp(0,25 × f*, 0%, 25%)",
    read: "Wynik 0% znaczy, że historyczna stopa zwrotu nie biła nawet obligacji (5%) — nie ma matematycznego uzasadnienia dla dużej pozycji.",
  },
  sl_atr: {
    title: "Stop-Loss 2×ATR(14)",
    plain: "Poziom obronny ustawiony dwa średnie dzienne zakresy wahań (ATR) poniżej bieżącego kursu. Daje pozycji przestrzeń na normalny szum sesyjny, ale ucina stratę, gdy psuje się struktura.",
    formula: "SL = Kurs − 2 × średnia z 14 dni True Range",
    read: "To punkt odniesienia do wyliczenia wielkości pozycji: (Kapitał × Ryzyko%) / (Kurs − SL).",
  },
  roic: {
    title: "ROIC i spread ROIC − WACC",
    plain: "ROIC pokazuje, ile procent zwrotu spółka wyciska z każdej złotówki zainwestowanego kapitału (własnego + długu). Spread ROIC − WACC mówi, czy firma realnie tworzy wartość dla akcjonariuszy.",
    formula: "ROIC = NOPAT / Kapitał zainwestowany   |   Spread = ROIC − WACC",
    read: "ROIC > 12% i dodatni spread to znak mocnego biznesu (compoundera). Ujemny spread znaczy, że wzrost firmy przepala kapitał.",
  },
  fcf_conv: {
    title: "Konwersja gotówki (FCF / Zysk netto)",
    plain: "Sprawdza, czy papierowy zysk z rachunku wyników zamienia się w prawdziwą wolną gotówkę na koncie spółki po wydatkach inwestycyjnych (CAPEX).",
    formula: "Konwersja = (CFO − CAPEX) / Zysk netto × 100%",
    read: "Powyżej 80% to bardzo zdrowa jakość zysków. Trwale niska lub ujemna konwersja przy wysokim zysku netto to sygnał ostrzegawczy (albo ciężki cykl inwestycyjny).",
  },
  football_field: {
    title: "Valuation Football Field (Pole wycen)",
    plain: "Porównuje na jednej skali ceny sprawiedliwe wyliczone różnymi metodami (DCF, mnożniki sektorowe, konsensus BM, zakres 52T) względem aktualnego kursu.",
    formula: "Paski = przedziały [Bear .. Bull] każdej metody; pionowa linia = obecny kurs",
    read: "Jeśli większość pasków leży na prawo od linii kursu, spółka wygląda na niedowartościowaną według wielu niezależnych metod naraz.",
  },
  rdcf_curve: {
    title: "Krzywa Reverse DCF (Co wycenia rynek?)",
    plain: "Pokazuje, jaką cenę akcji daje model DCF dla różnych założeń tempa wzrostu wolnych przepływów (g). Punkt przecięcia z kursem to wzrost wliczony już w cenę.",
    formula: "Szukane g* takie, że DCF(g*, WACC) = Bieżący kurs rynkowy",
    read: "Jeśli rynek wymaga wzrostu np. 18%/rok, a firma historycznie rośnie 6%/rok, cena zawiera bardzo optymistyczne oczekiwania i mały margines błędu.",
  },
  rdcf_matrix: {
    title: "Macierz wrażliwości Reverse DCF (WACC × g)",
    plain: "Tabela scenariuszy pokazująca, jak mocno zmienia się wycena akcji przy przesunięciu kosztu kapitału (WACC) lub tempa wzrostu (g).",
    formula: "Siatka wartości DCF(WACCᵢ, gⱼ) — test odporności wyceny",
    read: "Zielone pola oznaczają potencjał wzrostu powyżej bieżącego kursu, czerwone — przewartościowanie. Dobra okazja broni się nawet przy ostrożniejszym WACC.",
  },
  piotroski: {
    title: "Piotroski F-Score (0–9 pkt)",
    plain: "Klasyczna checklista 9 punktów sprawdzająca rentowność, gotówkę, spadek długu, płynność i poprawę marż rok do roku.",
    formula: "Suma 9 binarnych testów bilansowo-wynikowych (0 = słabo, 9 = wzorowo)",
    read: "7–9 pkt: silna, poprawiająca się kondycja. 4–6 pkt: neutralnie. 0–3 pkt: poważne ryzyko słabnącego biznesu (value trap).",
  },
  altman: {
    title: "Altman Z-Score",
    plain: "Model statystyczny oceniający ryzyko kłopotów z wypłacalnością w perspektywie 2 lat (uwaga: najlepiej działa na spółkach przemysłowych i handlowych, NIE na bankach).",
    formula: "Z = 1,2·X₁ + 1,4·X₂ + 3,3·X₃ + 0,6·X₄ + 1,0·X₅",
    read: "Z > 2,99: strefa bezpieczna. 1,81–2,99: szara strefa. Poniżej 1,81: podwyższone ryzyko bilansowe.",
  },
  nd_ebitda: {
    title: "Dług netto / EBITDA",
    plain: "Ile lat zysku operacyjnego (przed amortyzacją) spółka potrzebowałaby, żeby spłacić całe swoje zadłużenie netto.",
    formula: "(Zadłużenie oprocentowane − Gotówka) / EBITDA",
    read: "Poniżej 0x znaczy, że firma ma więcej gotówki niż długu (forteca). Do 2,5x jest bezpiecznie; powyżej 3,5x rośnie ryzyko przy wysokich stopach.",
  },
  mc_fund: {
    title: "Fundamentalne Monte Carlo (DCF)",
    plain: "Zamiast jednej sztywnej wyceny DCF losujemy 2000 scenariuszy z lekko zaburzonym WACC, tempem wzrostu i bazą FCF. Widzisz cały wachlarz możliwych wartości godziwych.",
    formula: "2000 losowań (WACC ± 1,25 pp, CAGR ± 4 pp, FCF ± 12%) → rozkład FV",
    read: "P(FV > kurs) powyżej 65–70% znaczy, że spółka broni się wycenowo w większości rozsądnych założeń, nie tylko w jednym optymistycznym Excelu.",
  },
  mc_price: {
    title: "Cenowe Monte Carlo (Block Bootstrap 1Y)",
    plain: "Symuluje 1200 możliwych ścieżek kursu na najbliższy rok, losując 10-sesyjne bloki z prawdziwej historii spółki (zachowuje grupowanie zmienności i paniki).",
    formula: "1200 ścieżek po 252 sesje z 10-dniowych bloków log-zwrotów → Mediana, VaR 95%, CVaR 95%",
    read: "To nie prognoza przyszłości, tylko mapa ryzyka: CVaR 95% pokazuje realny ból w złym roku dla Twojej wielkości pozycji.",
  },
  crr_tree: {
    title: "Drzewo Dwumianowe CRR (12 kroków = 1 rok)",
    plain: "Klasyczny model Coxa-Rossa-Rubinsteina dzielący rok na 12 miesięcznych skoków kursu w górę (u) lub w dół (d) na podstawie zmienności.",
    formula: "u = exp(σ·√Δt), d = 1/u, p_RN = (exp(r_f·Δt) − d) / (u − d)",
    read: "Węzły P10–P90 dają teoretyczny korytarz wahań kursu za 12 miesięcy wynikający z samej zmienności instrumentu.",
  },
  poc_1y: {
    title: "Volume Profile POC (1Y)",
    plain: "Point of Control to cena, przy której w ostatnim roku przemielił się największy wolumen obrotu — swoisty magnes i strefa równowagi między kupującymi a sprzedającymi.",
    formula: "Podział rocznego zakresu cen na 24 przedziały i wybór poziomu o maksymalnym wolumenie",
    read: "Kurs nad POC oznacza, że większość graczy z ostatniego roku jest na plusie (POC działa jak wsparcie). Pod POC ten poziom często hamuje odbicia.",
  },
  seasonality: {
    title: "Sezonowość miesięczna",
    plain: "Heatmapa historycznych stóp zwrotu miesiąc po miesiącu. Pomaga wyłapać powtarzalne okresy (np. przed dywidendą, po wynikach rocznych, efekt stycznia).",
    formula: "Zwrot miesięczny = (Zamknięcie_M / Zamknięcie_{M−1}) − 1",
    read: "Traktuj sezonowość jako filtr pomocniczy, nigdy jako samodzielny powód do zakupu — sprawdzaj, czy Win Rate > 65% przy co najmniej 5–6 latach danych.",
  },
  stress_tests: {
    title: "Testy warunków skrajnych (Stress-Testy)",
    plain: "Sprawdzają, co dzieje się z wyceną lub kursem, gdy przyjdzie konkretny cios: skok stóp procentowych (WACC +200 bps), bessa na WIG20 (-20%) albo spadek gotówki o 25%.",
    formula: "WACC shock = przeliczony model DCF dla WACC+2 pp | Bessa = −20% × Beta",
    read: "Jeśli spółka nie wytrzymuje zwykłego podniesienia WACC o 2 pp bez załamania tezy, nie ma wystarczającego marginesu bezpieczeństwa.",
  },
  maker_checker: {
    title: "System audytu Maker-Checker (8 bramek)",
    plain: "Niezależny kontroler jakości, który sprawdza raport po jego wygenerowaniu: weryfikuje zgodność cen z dwóch źródeł, świeżość daty, głębokość historii, płynność, spójność scenariuszy i jakość zysków.",
    formula: "8 niezależnych testów PASS / WARN / FAIL → werdykt końcowy",
    read: "Jeśli widzisz flagę FAIL, nie ignoruj jej — kliknij szczegóły na Stronie 2, bo zwykle wskazuje niski obrót, ujemny FCF lub brak przewagi statystycznej.",
  },

  // === OPCJE (options.html) ===
  opt_iv_solver: {
    title: "Odwrócony Solver Implied Volatility (IV)",
    plain: "Podajesz rynkową cenę opcji z arkusza, a solver wylicza, jaką przyszłą zmienność (IV) rynek w niej wycenia. To jak Reverse DCF, tylko dla opcji.",
    formula: "Szukamy σ (Newton-Raphson / bisekcja), dla którego BSM(S, K, T, r, σ) = Cena rynkowa",
    read: "Wysokie IV znaczy, że opcje są drogie (rynek boi się dużego ruchu — np. przed wynikami). Niskie IV to tanie opcje.",
  },
  opt_parity_greeks: {
    title: "Parytet Put-Call i Greki (1. i 2. rzędu)",
    plain: "Parytet sprawdza, czy ceny Call i Put nie pozwalają na darmowy arbitraż. Greki mówią, jak zmieni się cena opcji przy ruchu kursu (Delta/Gamma), upływie czasu (Theta) i zmianie zmienności (Vega).",
    formula: "C − P = S·e^(−qT) − K·e^(−rT)   |   Vanna = ∂Delta/∂σ, Volga = ∂Vega/∂σ",
    read: "Delta to przybliżona szansa wygaśnięcia ITM. Gamma przyspiesza zysk/stratę blisko wygaśnięcia. Theta codziennie zjada premię kupującemu opcję.",
  },
  opt_spot_profile: {
    title: "Profil wrażliwości względem kursu Spot",
    plain: "Pokazuje, jak zmieniają się cena opcji i Greki w miarę przesuwania kursu instrumentu bazowego w górę i w dół.",
    formula: "Przebieg BSM(S) oraz Δ(S), Γ(S) dla zakresu cen wokół obecnego Spotu",
    read: "Największa Gamma (zakrzywienie) i Vega są zawsze blisko ceny wykonania (ATM, S ≈ K).",
  },
  opt_theta_burn: {
    title: "Zanik wartości czasowej (Theta Burn)",
    plain: "Opcja to topniejąca kostka lodu — im bliżej wygaśnięcia (DTE → 0), tym szybciej znika jej wartość czasowa, szczególnie w ostatnich 30–45 dniach.",
    formula: "Wartość czasowa = Premia opcji − max(0, wartość wewnętrzna), przyspiesza ~ 1/√T",
    read: "Kupujący opcje walczą z czasem (nie trzymaj bez sensu opcji OTM w ostatnim tygodniu). Sprzedający opcje zarabiają właśnie na tym spadku.",
  },
  opt_strategies: {
    title: "Gotowe strategie opcyjne (1-klik)",
    plain: "Łączysz kilka opcji (np. Bull Call Spread, Straddle, Iron Condor), żeby ograniczyć koszt albo zarabiać zarówno na ruchu, jak i na staniu kursu w miejscu.",
    formula: "P&L strategii = suma (kierunek × mnożnik × (Cena_końcowa − Premia_wejścia))",
    read: "Spready tną koszt wejścia i zmniejszają ryzyko spadku IV, ale ograniczają maksymalny zysk.",
  },
  opt_payoff_curve: {
    title: "Profil wypłaty P&L (Dziś vs Połowa czasu vs Wygaśnięcie)",
    plain: "Łamana linia to wynik dokładnie w dniu wygaśnięcia, a gładkie krzywe pokazują Twój zysk/stratę wcześniej — kiedy w cenie siedzi jeszcze wartość czasowa.",
    formula: "Wycena BSM na T, T/2 oraz max(0, S_T − K) na T = 0",
    read: "Dzięki krzywej T/2 widzisz, że nie musisz czekać do samego wygaśnięcia, żeby zamknąć pozycję z zyskiem.",
  },
  opt_pnl_matrix: {
    title: "Macierz P&L (Kurs Spot × Pozostałe dni DTE)",
    plain: "Mapa ciepła zysku i straty w czasie rzeczywistym: oś pionowa to potencjalny kurs, pozioma to upływające dni do wygaśnięcia.",
    formula: "Siatka BSM(S_i, DTE_j) − koszt początkowy pozycji",
    read: "Pozwala błyskawicznie ocenić: ile muszę urosnąć za 2 tygodnie, żeby wyjść na plus mimo upływu Thety.",
  },
  opt_tchain: {
    title: "Teoretyczny łańcuch opcji (T-Chain)",
    plain: "Tabela opcji Call (po lewej) i Put (po prawej) dla różnych cen wykonania (Strike) z uwzględnieniem rynkowego uśmiechu zmienności.",
    formula: "BSM dla każdego Strike K ze skośną zmiennością σ(K)",
    read: "Pozwala szybko porównać koszt opcji ITM (drogie, wysoka Delta), ATM i OTM (tanie, niska szansa realizacji).",
  },
  opt_iv_smile: {
    title: "Uśmiech zmienności (IV Smile) i struktura terminowa",
    plain: "W realnym świecie opcje OTM Put (zabezpieczenie przed krachem) mają wyższe IV niż opcje Call — stąd krzywa wygląda jak krzywy uśmiech (skew).",
    formula: "σ(K, T) jako funkcja moneyness K/S i terminu wygaśnięcia 30D / 90D / 180D",
    read: "Stromy skew w dół oznacza, że rynek mocno płaci za ochronę przed gwałtownym spadkiem.",
  },
  opt_sabr: {
    title: "Model SABR (Hagan 2002)",
    plain: "Standard banków inwestycyjnych do budowania gładkiej powierzchni zmienności. Uwzględnia korelację między spadkiem ceny a skokiem zmienności (ρ) oraz zmienność samej zmienności (ν).",
    formula: "dF = α·F^β·dW₁,  dα = ν·α·dW₂,  corr(dW₁, dW₂) = ρ",
    read: "Ujemne ρ wygina lewe skrzydło w górę (efekt paniki na akcjach). Wyższe ν podnosi oba skrzydła (grube ogony).",
  },
  opt_crr_am: {
    title: "Opcja Amerykańska (Drzewo CRR N=160) vs BSM",
    plain: "Zwykły wzór BSM wycenia tylko opcję europejską (realizacja w dniu wygaśnięcia). Opcję amerykańską można wykonać w dowolnym dniu wcześniej — liczymy to wstecz na drzewie 160 kroków.",
    formula: "V_t = max(Wartość_wewnętrzna, e^(−rΔt)·[p·V_up + (1−p)·V_down])",
    read: "Różnica między CRR a BSM to premia za wcześniejsze wykonanie (istotna głównie dla głębokich Putów i spółek dywidendowych).",
  },
  opt_heston_mc: {
    title: "Monte Carlo Heston vs GBM i zbieżność MCSE",
    plain: "Zwykły GBM zakłada stałą zmienność, co zaniża ryzyko krachów. Model Hestona pozwala zmienności samej skakać i wracać do średniej, generując realistyczne grube ogony. MCSE mierzy dokładność symulacji.",
    formula: "dv_t = κ(θ − v_t)dt + ξ√v_t dW₂   |   MCSE = std(wypłat) / √N_ścieżek",
    read: "Antithetic Variates (pary +Z i −Z) zmniejszają błąd losowania bez zwiększania liczby ścieżek.",
  },

  // === WATCHLISTA OKAZJI (watchlist.html) ===
  wl_regime: {
    title: "Reżim rynku (WIG20 / mWIG40 / sWIG80)",
    plain: "Filtr klimatyczny rynku. Nawet świetna spółka ma pod górkę, gdy cały jej indeks spada pod średnią EMA50/SMA200.",
    formula: "Trend wzrostowy (100% pozycji) vs < EMA50 (50% pozycji) vs < SMA200 (zakaz nowych Longów)",
    read: "Dostosuj wielkość pozycji do koloru paska indeksu, w którym jest spółka — to najprostsza ochrona przed łapaniem noży w bessie.",
  },
  wl_score: {
    title: "Punktacja okazji (0–100 pkt)",
    plain: "Łączny wynik spółki dla wybranego horyzontu (Day / Swing / Long Term) i kierunku (Long / Short), spinający trend, momentum, płynność, zmienność i wycenę FV Pro.",
    formula: "Ważona suma filarów (trend, momentum/RSI, wolumen RVOL, fundamenty/FV Pro)",
    read: "≥ 75 pkt to kandydat pierwszoligowy, 60–74 pkt do obserwacji. Zawsze sprawdź breakdown, żeby wiedzieć, czy punktację ciągnie sam wykres, czy też fundamenty.",
  },
  wl_trade_plan: {
    title: "Plan pozycji (Stop-Loss 2×ATR, Cel 2R, Sizing)",
    plain: "Gotowy kalkulator ryzyka pod Twój kapitał i % ryzyka na transakcję. Wielkość pozycji dobierana jest tak, żeby trafienie Stop-Lossa zabrało dokładnie założony procent portfela.",
    formula: "Sztuki = floor((Kapitał × Ryzyko%) / |Wejście − SL|)   |   Cel 2R = Wejście ± 2 × |Wejście − SL|",
    read: "Przy stosunku Zysk/Ryzyko 2:1 wystarczy trafiać nieco ponad 35% transakcji, żeby system wychodził na plus.",
  },
};

export function helpBtnHtml(key, extraLabel = "") {
  const entry = HELP_DICTIONARY[key];
  if (!entry) return "";
  const aria = `Wyjaśnienie: ${entry.title}${extraLabel ? ` (${extraLabel})` : ""}`.replace(/"/g, "&quot;");
  return `<button type="button" class="hq-help-btn" data-help-key="${key}" aria-label="${aria}" aria-expanded="false" title="Kliknij, aby zobaczyć jak to liczymy">?</button>`;
}

function ensurePopover() {
  let pop = document.querySelector(".hq-popover[data-hq-singleton='1']");
  if (pop) return pop;
  pop = document.createElement("div");
  pop.className = "hq-popover";
  pop.setAttribute("data-hq-singleton", "1");
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-live", "polite");
  pop.hidden = true;
  document.body.appendChild(pop);
  return pop;
}

let activeTrigger = null;

function closePopover() {
  const pop = document.querySelector(".hq-popover[data-hq-singleton='1']");
  if (pop) pop.hidden = true;
  if (activeTrigger) {
    activeTrigger.setAttribute("aria-expanded", "false");
    activeTrigger = null;
  }
}

function openPopoverFor(btn) {
  const key = btn?.dataset?.helpKey;
  const entry = key ? HELP_DICTIONARY[key] : null;
  if (!entry) return;

  if (activeTrigger === btn) {
    closePopover();
    return;
  }
  if (activeTrigger) activeTrigger.setAttribute("aria-expanded", "false");

  const pop = ensurePopover();
  pop.innerHTML =
    `<div class="hq-pop-head">`
    + `<h4 class="hq-pop-title">${entry.title}</h4>`
    + `<button type="button" class="hq-pop-close" aria-label="Zamknij">&times;</button>`
    + `</div>`
    + `<div class="hq-pop-sec"><span class="hq-pop-lbl">Po ludzku</span><p class="hq-pop-text">${entry.plain}</p></div>`
    + `<div class="hq-pop-sec"><span class="hq-pop-lbl">Jak to liczymy</span><code class="hq-pop-formula">${entry.formula}</code></div>`
    + `<div class="hq-pop-sec"><span class="hq-pop-lbl">Jak to czytać</span><p class="hq-pop-text">${entry.read}</p></div>`;

  pop.hidden = false;
  btn.setAttribute("aria-expanded", "true");
  activeTrigger = btn;

  // Bezpieczne pozycjonowanie w obrebie viewportu (zero horizontal overflow)
  const rect = btn.getBoundingClientRect();
  const pw = pop.offsetWidth || 350;
  const ph = pop.offsetHeight || 220;
  let left = rect.left + rect.width / 2 - pw / 2;
  left = Math.max(12, Math.min(window.innerWidth - pw - 12, left));
  let top = rect.bottom + 8;
  if (top + ph > window.innerHeight - 12) {
    top = Math.max(12, rect.top - ph - 8);
  }
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;

  pop.querySelector(".hq-pop-close")?.addEventListener("click", closePopover);
}

/**
 * Automatycznie dopina przyciski ? do istniejacych naglowkow na options.html i watchlist.html
 */
function autoDecoratePageHelp() {
  const page = (window.location.pathname.split("/").pop() || "").toLowerCase();

  const attachRules = (rules) => {
    for (const [selector, matchText, key] of rules) {
      const nodes = document.querySelectorAll(selector);
      for (const node of nodes) {
        if (node.querySelector(`.hq-help-btn[data-help-key="${key}"]`)) continue;
        const txt = (node.textContent || "").toLowerCase();
        if (!matchText || txt.includes(matchText.toLowerCase())) {
          node.insertAdjacentHTML("beforeend", helpBtnHtml(key));
          break;
        }
      }
    }
  };

  if (page === "options.html") {
    attachRules([
      ["h3", "odwrócony solver", "opt_iv_solver"],
      ["h3", "parytetu put", "opt_parity_greeks"],
      ["h3", "profil wrażliwości", "opt_spot_profile"],
      ["h3", "theta burn", "opt_theta_burn"],
      ["h3", "gotowe strategie", "opt_strategies"],
      ["h3", "profil wypłaty", "opt_payoff_curve"],
      ["h3", "macierz p&l", "opt_pnl_matrix"],
      ["h3", "łańcuch opcji", "opt_tchain"],
      ["h3", "uśmiech zmienności", "opt_iv_smile"],
      ["h3", "model sabr", "opt_sabr"],
      ["h3", "opcja amerykańska", "opt_crr_am"],
      ["h3", "silnik monte carlo", "opt_heston_mc"],
      ["h4", "zbieżność błędu mcse", "opt_heston_mc"],
    ]);
  } else if (page === "watchlist.html") {
    attachRules([
      [".wl-header h1", "", "wl_score"],
      [".wl-regime-card h3, .wl-regime-card strong, .wl-regime-title", "wig20", "wl_regime"],
      [".wl-header p", "", "wl_trade_plan"],
    ]);
  }
}

export function initHelpTooltips() {
  if (typeof document === "undefined") return;
  if (document.documentElement.dataset.hqTooltipsBound === "1") {
    autoDecoratePageHelp();
    return;
  }
  document.documentElement.dataset.hqTooltipsBound = "1";

  document.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".hq-help-btn");
    if (btn) {
      ev.preventDefault();
      ev.stopPropagation();
      openPopoverFor(btn);
      return;
    }
    if (!ev.target.closest(".hq-popover")) {
      closePopover();
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") closePopover();
  });

  window.addEventListener("scroll", () => {
    if (activeTrigger) closePopover();
  }, { passive: true });

  window.addEventListener("resize", () => {
    if (activeTrigger) closePopover();
  });

  autoDecoratePageHelp();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initHelpTooltips());
  } else {
    initHelpTooltips();
  }
}
