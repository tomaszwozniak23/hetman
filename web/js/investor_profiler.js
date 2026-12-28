/**
 * HETMAN Ultra Studio — Stage 3A PRO:
 * Investor Profiler (36 questions, 6 axes, 7 deep investor archetypes with famous investors,
 * curated books, good/bad FA & TA matrices, watch/avoid checklists, and live 140 GPW stocks + ETFs).
 */

export const PROFILER_STORAGE_KEY = "hetman_investor_profile_v2";

export const PROFILER_AXES = [
  { id: "horizon", label: "Horyzont i p\u0142ynno\u015b\u0107" },
  { id: "risk", label: "Tolerancja ryzyka i DD" },
  { id: "growth", label: "Value vs Growth/Momentum" },
  { id: "activity", label: "Czas i warsztat" },
  { id: "income", label: "Preferencja dywidend" },
  { id: "quant", label: "Systematyka i dane" },
];

export const PROFILER_QUESTIONS = [
  // =========================================================================
  // BLOK 1: Horyzont czasowy, plynnosc i cel kapitalu (6 pytan)
  // =========================================================================
  {
    id: "q1_horizon",
    axis: "horizon",
    section: "1. Horyzont czasowy, p\u0142ynno\u015b\u0107 i cel kapita\u0142u",
    text: "Kiedy najwcze\u015bniej mo\u017cesz potrzebowa\u0107 wi\u0119kszo\u015bci inwestowanego kapita\u0142u?",
    options: [
      { label: "Poni\u017cej 12 miesi\u0119cy \u2014 potrzebuj\u0119 szybkiego dost\u0119pu bez ryzyka straty", scores: { horizon: 12, risk: 18 } },
      { label: "1\u20133 lata (np. wk\u0142ad w\u0142asny, wi\u0119kszy wydatek w bli\u017cszym czasie)", scores: { horizon: 38, risk: 38 } },
      { label: "3\u20137 lat \u2014 buduj\u0119 maj\u0105tek bez presji na natychmiastow\u0105 wyp\u0142at\u0119", scores: { horizon: 74, risk: 68 } },
      { label: "10+ lat (IKE/IKZE, wolno\u015b\u0107 finansowa, pe\u0142ny procent sk\u0142adany)", scores: { horizon: 96, risk: 84 } },
    ],
  },
  {
    id: "q2_cashflow",
    axis: "horizon",
    section: "1. Horyzont czasowy, p\u0142ynno\u015b\u0107 i cel kapita\u0142u",
    text: "Jak wygl\u0105da Twoja poduszka finansowa i regularne dop\u0142aty do portfela?",
    options: [
      { label: "Brak poduszki \u2014 inwestuj\u0119 jednorazowe oszcz\u0119dno\u015bci i nie mog\u0119 ich zamrozi\u0107", scores: { horizon: 18, risk: 15, income: 62 } },
      { label: "Mam 3\u20136 mies. poduszki, dop\u0142acam co kilka miesi\u0119cy", scores: { horizon: 55, risk: 50 } },
      { label: "Mam 6+ mies. poduszki i sta\u0142e miesi\u0119czne dop\u0142aty (DCA)", scores: { horizon: 85, risk: 74 } },
      { label: "Du\u017ce nadwy\u017cki got\u00f3wki \u2014 ka\u017cd\u0105 bess\u0119 traktuj\u0119 jak wyprzeda\u017c", scores: { horizon: 95, risk: 90 } },
    ],
  },
  {
    id: "q3_goal",
    axis: "income",
    section: "1. Horyzont czasowy, p\u0142ynno\u015b\u0107 i cel kapita\u0142u",
    text: "Co jest Twoim g\u0142\u00f3wnym celem inwestycyjnym?",
    options: [
      { label: "Ochrona si\u0142y nabywczej powy\u017cej inflacji przy minimalnych wahaniach", scores: { risk: 18, income: 74, growth: 18, activity: 18 } },
      { label: "Rosn\u0105cy strumie\u0144 pasywnych dywidend i odsetek co roku", scores: { risk: 44, income: 96, growth: 24 } },
      { label: "D\u0142ugoterminowe pobicie indeksu WIG/MSCI przez selekcj\u0119 \u015bwietnych sp\u00f3\u0142ek", scores: { risk: 70, income: 38, growth: 64, activity: 76 } },
      { label: "Maksymalizacja stopy zwrotu przez dynamiczne trendy i aktywne okazje", scores: { risk: 94, income: 10, growth: 95, activity: 90 } },
    ],
  },
  {
    id: "q4_tax_wrapper",
    axis: "horizon",
    section: "1. Horyzont czasowy, p\u0142ynno\u015b\u0107 i cel kapita\u0142u",
    text: "Jak podchodzisz do cz\u0119stego realizowania zysk\u00f3w (i podatku Belki poza IKE/IKZE)?",
    options: [
      { label: "Wol\u0119 kupi\u0107 raz i trzyma\u0107 latami bez ci\u0105g\u0142ego kr\u0119cenia portfelem", scores: { horizon: 92, activity: 22, income: 68 } },
      { label: "Trzymam sp\u00f3\u0142ki 2\u20135 lat, sprzedaj\u0119 tylko gdy robi\u0105 si\u0119 skrajnie drogie", scores: { horizon: 82, activity: 62, growth: 45 } },
      { label: "Rotuj\u0119 portfelem kwartalnie po wynikach lub zmianie scoringu", scores: { horizon: 58, activity: 78, quant: 82 } },
      { label: "Obracam kapita\u0142em cz\u0119sto (dni/tygodnie) \u2014 liczy si\u0119 tempo obrotu i R-Multiple", scores: { horizon: 24, activity: 95, growth: 90, risk: 85 } },
    ],
  },
  {
    id: "q5_benchmark_need",
    axis: "activity",
    section: "1. Horyzont czasowy, p\u0142ynno\u015b\u0107 i cel kapita\u0142u",
    text: "Gdyby\u015b m\u00f3g\u0142 wybra\u0107 jeden gwarantowany wynik rocznie bez wysi\u0142ku, co wygrywa?",
    options: [
      { label: "Pewne +7\u20138% rocznie z szerokiego rynku i zero my\u015blenia o gie\u0142dzie", scores: { activity: 12, risk: 32, horizon: 84 } },
      { label: "+9% rocznie, w tym 6% w got\u00f3wce z dywidend na konto", scores: { income: 94, risk: 42, growth: 25 } },
      { label: "Szansa na +14\u201318% rocznie w zamian za prac\u0119 nad raportami sp\u00f3\u0142ek", scores: { activity: 82, risk: 72, growth: 60 } },
      { label: "Szansa na +25%+ rocznie przy pe\u0142nej akceptacji bolesnych obsuni\u0119\u0107", scores: { activity: 92, risk: 95, growth: 90 } },
    ],
  },
  {
    id: "q6_income_withdrawal",
    axis: "income",
    section: "1. Horyzont czasowy, p\u0142ynno\u015b\u0107 i cel kapita\u0142u",
    text: "Czy planujesz w ci\u0105gu najbli\u017cszych 5 lat wyp\u0142aca\u0107 regularnie cz\u0119\u015b\u0107 zysk\u00f3w na bie\u017c\u0105ce \u017cycie?",
    options: [
      { label: "Tak \u2014 chc\u0119, \u017ceby portfel ju\u017c nied\u0142ugo dok\u0142ada\u0142 si\u0119 do miesi\u0119cznego bud\u017cetu", scores: { income: 95, horizon: 45, risk: 38 } },
      { label: "Cz\u0119\u015bciowo \u2014 lubi\u0119 widzie\u0107 wp\u0142ywy got\u00f3wki, ale wi\u0119kszo\u015b\u0107 reinwestuj\u0119", scores: { income: 72, horizon: 70 } },
      { label: "Nie \u2014 100% zysk\u00f3w zostaje w portfelu i pracuje dalej", scores: { income: 25, horizon: 90, growth: 70 } },
      { label: "Tak, ale z aktywnego tradingu (regularne wyp\u0142aty z zrealizowanych zysk\u00f3w)", scores: { income: 15, activity: 94, risk: 85, growth: 88 } },
    ],
  },

  // =========================================================================
  // BLOK 2: Psychologia, obsunięcia (Drawdown) i pułapki behawioralne (6 pytan)
  // =========================================================================
  {
    id: "q7_dd25",
    axis: "risk",
    section: "2. Psychologia, obsuni\u0119cia (Drawdown) i b\u0142\u0119dy behawioralne",
    text: "Tw\u00f3j portfel akcji spada w 3 miesi\u0105ce o -25%, mimo \u017ce fundamenty sp\u00f3\u0142ek pozostaj\u0105 bez zmian. Co robisz?",
    options: [
      { label: "Sprzedaj\u0119 wi\u0119kszo\u015b\u0107, \u017ceby nie straci\u0107 wi\u0119cej \u2014 nie mog\u0119 spa\u0107 po nocach", scores: { risk: 10, horizon: 24 } },
      { label: "Redukuj\u0119 najbardziej zmienne pozycje i chowam si\u0119 w obligacjach/got\u00f3wce", scores: { risk: 34, activity: 44 } },
      { label: "Trzymam plan, nic nie zmieniam i rebalansuj\u0119 zgodnie z harmonogramem", scores: { risk: 70, quant: 74 } },
      { label: "Dokupuj\u0119 ze spokojem najlepsze pozycje z wi\u0119kszym marginesem bezpiecze\u0144stwa", scores: { risk: 94, horizon: 90 } },
    ],
  },
  {
    id: "q8_maxdd",
    axis: "risk",
    section: "2. Psychologia, obsuni\u0119cia (Drawdown) i b\u0142\u0119dy behawioralne",
    text: "Jakie maksymalne przej\u015bciowe obsuni\u0119cie ca\u0142ego portfela potrafisz zaakceptowa\u0107 bez z\u0142amania strategii?",
    options: [
      { label: "Maksymalnie -8% do -10%", scores: { risk: 14, income: 80 } },
      { label: "Do -18% (poziom spokojnego portfela mieszanego)", scores: { risk: 44, income: 58 } },
      { label: "Do -30% (normalna cena za pe\u0142n\u0105 ekspozycj\u0119 na akcje)", scores: { risk: 75, growth: 64 } },
      { label: "Nawet -45%, je\u015bli matematyczna asymetria zysku jest po mojej stronie", scores: { risk: 98, growth: 84 } },
    ],
  },
  {
    id: "q9_fomo",
    axis: "quant",
    section: "2. Psychologia, obsuni\u0119cia (Drawdown) i b\u0142\u0119dy behawioralne",
    text: "Gor\u0105ca sp\u00f3\u0142ka z X/forum uros\u0142a +70% w miesi\u0105c przy C/Z = 60 i ujemnym FCF. Twoja pierwsza reakcja?",
    options: [
      { label: "Wchodz\u0119 ma\u0142\u0105 pozycj\u0105 na momentum z ciasnym Stop-Lossem 2\u00d7ATR", scores: { growth: 90, risk: 84, activity: 86, quant: 66 } },
      { label: "Wchodz\u0119, bo boj\u0119 si\u0119, \u017ce poci\u0105g odjedzie beze mnie (FOMO)", scores: { risk: 72, growth: 80, quant: 14 } },
      { label: "Odpalam Reverse DCF, Piotroskiego i sprawdzam \u017ar\u00f3d\u0142o wzrostu \u2014 bez liczb nie tykam", scores: { quant: 92, activity: 82, growth: 44 } },
      { label: "Ca\u0142kowicie ignoruj\u0119 \u2014 takie sp\u00f3\u0142ki \u0142ami\u0105 moje zasady bezpiecze\u0144stwa", scores: { risk: 28, income: 76, growth: 16, quant: 74 } },
    ],
  },
  {
    id: "q10_disposition",
    axis: "growth",
    section: "2. Psychologia, obsuni\u0119cia (Drawdown) i b\u0142\u0119dy behawioralne",
    text: "Twoja sp\u00f3\u0142ka uros\u0142a +45% w p\u00f3\u0142 roku, biznes dalej przyspiesza, a trend jest zdrowy. Co robisz?",
    options: [
      { label: "Sprzedaj\u0119 ca\u0142o\u015b\u0107, \u017ceby \u201ezaksiegowa\u0107 pewny zysk\u201d, zanim spadnie", scores: { risk: 32, growth: 26, horizon: 40 } },
      { label: "Realizuj\u0119 cz\u0119\u015b\u0107 zysku, gdy wycena przekracza moj\u0105 warto\u015b\u0107 godziw\u0105 (FV)", scores: { growth: 35, quant: 76, horizon: 72 } },
      { label: "Trzymam zwyci\u0119zc\u0119 \u2014 najlepsze sp\u00f3\u0142ki mno\u017c\u0105 kapita\u0142 latami", scores: { growth: 75, horizon: 92, risk: 74 } },
      { label: "Podnosz\u0119 trailing stop i dok\u0142adam na zdrowej korekcie (piramidowanie)", scores: { growth: 94, activity: 90, risk: 86, quant: 80 } },
    ],
  },
  {
    id: "q11_checking_freq",
    axis: "activity",
    section: "2. Psychologia, obsuni\u0119cia (Drawdown) i b\u0142\u0119dy behawioralne",
    text: "Jak cz\u0119sto realnie zagl\u0105dasz w notowania swojego portfela?",
    options: [
      { label: "Raz w miesi\u0105cu przy wyp\u0142acie i przelewie na konto maklerskie", scores: { activity: 12, horizon: 90, risk: 45 } },
      { label: "W weekendy i przy publikacji raport\u00f3w kwartalnych", scores: { activity: 48, horizon: 78 } },
      { label: "Raz dziennie po zamkni\u0119ciu sesji GPW (dane EOD)", scores: { activity: 76, quant: 76 } },
      { label: "Kilka razy w trakcie sesji \u2014 lubi\u0119 czu\u0107 puls rynku na \u017cywo", scores: { activity: 96, growth: 86, risk: 82 } },
    ],
  },
  {
    id: "q12_underperformance",
    axis: "horizon",
    section: "2. Psychologia, obsuni\u0119cia (Drawdown) i b\u0142\u0119dy behawioralne",
    text: "Twoja strategia przez 12 miesi\u0119cy stoi w miejscu, a szeroki indeks WIG w tym czasie ur\u00f3s\u0142 +20%. Jak to znosisz?",
    options: [
      { label: "To m\u0119cz\u0105ce \u2014 wol\u0119 kupowa\u0107 sam indeks ETF, \u017ceby nigdy nie odstawa\u0107", scores: { activity: 15, risk: 38, quant: 60 } },
      { label: "Zaczynam nerwowo zmienia\u0107 metod\u0119 i szuka\u0107 nowego stylu", scores: { quant: 18, horizon: 35, risk: 48 } },
      { label: "Sprawdzam statystycznie, czy to normalna wariancja stylu (np. Value bywa poza mod\u0105)", scores: { horizon: 90, quant: 88, growth: 32 } },
      { label: "Nie czekam roku \u2014 rotuj\u0119 kapita\u0142 tam, gdzie aktualnie p\u0142ynie si\u0142a relatywna", scores: { growth: 92, activity: 90, risk: 82 } },
    ],
  },

  // =========================================================================
  // BLOK 3: Filozofia ekonomiczna i zrodlo przewagi (6 pytan)
  // =========================================================================
  {
    id: "q13_emh",
    axis: "activity",
    section: "3. Filozofia ekonomiczna i \u017ar\u00f3d\u0142o przewagi (Edge)",
    text: "Jak oceniasz efektywno\u015b\u0107 rynku kapita\u0142owego (szczeg\u00f3lnie na GPW)?",
    options: [
      { label: "Rynki s\u0105 niemal efektywne \u2014 najlepiej kupi\u0107 tanie ETF-y i nie przep\u0142aca\u0107 za aktywno\u015b\u0107", scores: { activity: 10, quant: 66, risk: 40 } },
      { label: "Blue chipy s\u0105 dobrze wycenione, ale na mWIG40/sWIG80 wci\u0105\u017c wida\u0107 nieefektywno\u015bci", scores: { activity: 76, growth: 54, quant: 72 } },
      { label: "Rynek jest emocjonalny \u2014 czytanie raport\u00f3w i wycena DCF daj\u0105 trwa\u0142\u0105 przewag\u0119", scores: { activity: 86, growth: 40, quant: 76 } },
      { label: "Przewag\u0119 daj\u0105 mierzalne czynniki statystyczne (Value, Momentum, Quality, re\u017cimy)", scores: { activity: 82, quant: 98, growth: 66 } },
    ],
  },
  {
    id: "q14_philosophy",
    axis: "growth",
    section: "3. Filozofia ekonomiczna i \u017ar\u00f3d\u0142o przewagi (Edge)",
    text: "Kt\u00f3ra szko\u0142a inwestowania najbardziej do Ciebie przemawia?",
    options: [
      { label: "Deep Value / Kontrarianizm \u2014 kupuj tanio to, czego wszyscy si\u0119 boj\u0105 (niskie EV/EBITDA, P/B)", scores: { growth: 14, risk: 74, income: 54, activity: 80 } },
      { label: "Quality Compounders (Buffett/Munger) \u2014 wysoki ROIC, fosa, got\u00f3wka, rozs\u0105dna cena", scores: { growth: 46, risk: 56, income: 58, horizon: 88 } },
      { label: "GARP (Peter Lynch) \u2014 szybki wzrost zysk\u00f3w i przychod\u00f3w bez ba\u0144kowych mno\u017cnik\u00f3w", scores: { growth: 74, risk: 70, income: 28, activity: 76 } },
      { label: "Trend Following / Momentum \u2014 kupuj lider\u00f3w w trendzie wzrostowym, tnij straty bez lito\u015bci", scores: { growth: 96, risk: 86, income: 10, activity: 92, quant: 80 } },
    ],
  },
  {
    id: "q15_macro",
    axis: "quant",
    section: "3. Filozofia ekonomiczna i \u017ar\u00f3d\u0142o przewagi (Edge)",
    text: "Jak\u0105 rol\u0119 w Twoich decyzjach odgrywa makroekonomia (stopy NBP, inflacja, PKB, cykl)?",
    options: [
      { label: "Kluczow\u0105 \u2014 przesuwam wagi akcji, obligacji i sektor\u00f3w w zale\u017cno\u015bci od fazy cyklu", scores: { quant: 80, activity: 70, risk: 52 } },
      { label: "Pomocnicz\u0105 \u2014 s\u0142u\u017cy do oceny WACC i ryzyka, ale portfel buduj\u0119 od do\u0142u (bottom-up)", scores: { quant: 72, activity: 78, growth: 54 } },
      { label: "Minimaln\u0105 \u2014 wszystko, co wa\u017cne, wida\u0107 w cenie, wolumenie i sile relatywnej", scores: { growth: 88, activity: 86, quant: 62 } },
      { label: "Ignoruj\u0119 prognozy makro \u2014 regularnie kupuj\u0119 szeroki rynek niezale\u017cnie od nag\u0142\u00f3wk\u00f3w", scores: { activity: 14, horizon: 88, risk: 44 } },
    ],
  },
  {
    id: "q16_valuation_belief",
    axis: "growth",
    section: "3. Filozofia ekonomiczna i \u017ar\u00f3d\u0142o przewagi (Edge)",
    text: "W co bardziej wierzysz: \u201edobra firma w uczciwej cenie\u201d czy \u201e\u015brednia firma za p\u00f3\u0142 ceny\u201d?",
    options: [
      { label: "Zdecydowanie \u015brednia/niechciana firma kupiona za u\u0142amek warto\u015bci ksi\u0119gowej i got\u00f3wki", scores: { growth: 15, risk: 74, income: 55 } },
      { label: "Wybitny biznes o wysokim ROIC w uczciwej cenie \u2014 czas pracuje na jego korzy\u015b\u0107", scores: { growth: 52, horizon: 90, risk: 58 } },
      { label: "M\u0142ody lider wzrostu zdobywaj\u0105cy rynek, nawet je\u015bli mno\u017cnik P/E jest dzi\u015b wy\u017cszy", scores: { growth: 84, risk: 82, income: 15 } },
      { label: "Nie wyceniam firm \u2014 kupuj\u0119 ca\u0142y rynek albo gram czyste wybicia cenowe", scores: { growth: 60, activity: 40, quant: 65 } },
    ],
  },
  {
    id: "q17_contrarian",
    axis: "risk",
    section: "3. Filozofia ekonomiczna i \u017ar\u00f3d\u0142o przewagi (Edge)",
    text: "Jak czujesz si\u0119, kupuj\u0105c sp\u00f3\u0142k\u0119, o kt\u00f3rej media i komentatorzy pisz\u0105 dzi\u015b wy\u0142\u0105cznie \u017ale?",
    options: [
      { label: "\u015awietnie \u2014 kiedy na ulicach leje si\u0119 krew, powstaj\u0105 najlepsze dyskonta", scores: { growth: 18, risk: 82, activity: 78 } },
      { label: "Dobrze, o ile liczby w sprawozdaniu i CFO broni\u0105 tezy", scores: { quant: 82, risk: 68, growth: 40 } },
      { label: "Wol\u0119 poczeka\u0107, a\u017c kurs sam zawr\u00f3ci i przebije \u015bredni\u0105 EMA50/200", scores: { growth: 82, quant: 74, activity: 80 } },
      { label: "Unikam takich sytuacji \u2014 wol\u0119 spokojne, przewidywalne biznesy bez dramat\u00f3w", scores: { risk: 25, income: 78, horizon: 72 } },
    ],
  },
  {
    id: "q18_edge_source",
    axis: "quant",
    section: "3. Filozofia ekonomiczna i \u017ar\u00f3d\u0142o przewagi (Edge)",
    text: "Co uwa\u017casz za najpewniejsz\u0105 podstaw\u0119 decyzji inwestycyjnej?",
    options: [
      { label: "Niskie koszty, szeroka dywersyfikacja i prosty automatyczny plan", scores: { activity: 12, quant: 64, risk: 32 } },
      { label: "Wieloletnia historia wyp\u0142at dywidend i stabilna generacja got\u00f3wki", scores: { income: 94, growth: 22, risk: 42 } },
      { label: "G\u0142\u0119bokie zrozumienie modelu biznesowego, przewag konkurencyjnych i mar\u017c", scores: { activity: 84, growth: 55, horizon: 86 } },
      { label: "Twarde testy historyczne (backtest, Monte Carlo, istotno\u015b\u0107 statystyczna PSR/DSR)", scores: { quant: 98, activity: 88, risk: 74 } },
    ],
  },

  // =========================================================================
  // BLOK 4: Czas, warsztat i narzedzia analityczne (6 pytan)
  // =========================================================================
  {
    id: "q19_time",
    axis: "activity",
    section: "4. Czas, warsztat i narz\u0119dzia analityczne",
    text: "Ile czasu tygodniowo mo\u017cesz realnie i regularnie po\u015bwi\u0119ci\u0107 na rynki?",
    options: [
      { label: "Poni\u017cej 1 godziny miesi\u0119cznie \u2014 chc\u0119 portfela niemal bezobs\u0142ugowego", scores: { activity: 10, horizon: 84 } },
      { label: "1\u20133 godziny tygodniowo (przegl\u0105d weekendowy i wyniki kwartalne)", scores: { activity: 48, quant: 54 } },
      { label: "4\u20138 godzin tygodniowo (raporty, skaner, wyceny, wykresy)", scores: { activity: 80, quant: 76 } },
      { label: "10+ godzin tygodniowo \u2014 aktywnie testuj\u0119 strategie, backtesty i \u015bledz\u0119 rynek", scores: { activity: 98, quant: 90 } },
    ],
  },
  {
    id: "q20_financials",
    axis: "quant",
    section: "4. Czas, warsztat i narz\u0119dzia analityczne",
    text: "Jak pewnie czujesz si\u0119 w czytaniu sprawozda\u0144 finansowych (RZiS, bilans, CFO/FCF)?",
    options: [
      { label: "Dopiero zaczynam \u2014 wol\u0119 proste, gotowe wska\u017aniki i fundusze ETF", scores: { activity: 18, quant: 22 } },
      { label: "Rozumiem podstawy (P/E, ROE, d\u0142ug, dywidenda, przychody)", scores: { activity: 50, quant: 50 } },
      { label: "Samodzielnie oceniam mar\u017ce, konwersj\u0119 FCF, ROIC i komunikaty ESPI", scores: { activity: 84, quant: 80 } },
      { label: "Buduj\u0119 w\u0142asne modele DCF/Reverse DCF, testy statystyczne i skrypty", scores: { activity: 95, quant: 98 } },
    ],
  },
  {
    id: "q21_ta_vs_fa",
    axis: "growth",
    section: "4. Czas, warsztat i narz\u0119dzia analityczne",
    text: "Jak \u0142\u0105czysz analiz\u0119 fundamentaln\u0105 (FA) z analiz\u0105 techniczn\u0105 (TA)?",
    options: [
      { label: "100% fundamenty i wycena \u2014 wykres traktuj\u0119 tylko pogl\u0105dowo", scores: { growth: 28, income: 70, activity: 58 } },
      { label: "80% fundamenty + 20% technika (EMA200/RSI do timingu wej\u015bcia)", scores: { growth: 54, quant: 76, activity: 76 } },
      { label: "50/50 \u2014 szukam zdrowych fundamentalnie sp\u00f3\u0142ek wybijaj\u0105cych si\u0119 technicznie", scores: { growth: 78, quant: 82, activity: 86 } },
      { label: "80%+ technika, struktura trendu, ATR i si\u0142a relatywna", scores: { growth: 96, risk: 86, activity: 94, income: 8 } },
    ],
  },
  {
    id: "q22_espi_reports",
    axis: "activity",
    section: "4. Czas, warsztat i narz\u0119dzia analityczne",
    text: "Czy lubisz czyta\u0107 komunikaty ESPI, prezentacje wynikowe i s\u0142ucha\u0107 konferencji zarz\u0105d\u00f3w?",
    options: [
      { label: "Nie mam na to czasu ani ochoty \u2014 wol\u0119 proste reguly i ETF-y", scores: { activity: 12, quant: 58 } },
      { label: "Tylko przy swoich najwi\u0119kszych pozycjach raz na kwarta\u0142", scores: { activity: 58, horizon: 78 } },
      { label: "Tak \u2014 to tam najcz\u0119\u015bciej wida\u0107 zmian\u0119 trendu w biznesie przed innymi", scores: { activity: 88, growth: 60, horizon: 82 } },
      { label: "Wol\u0119 twarde liczby z tabeli/skanera ni\u017c opowie\u015bci zarz\u0105d\u00f3w", scores: { quant: 94, activity: 74 } },
    ],
  },
  {
    id: "q23_backtesting",
    axis: "quant",
    section: "4. Czas, warsztat i narz\u0119dzia analityczne",
    text: "Jak podchodzisz do testowania pomys\u0142\u00f3w na danych historycznych (backtest, Bar Replay, Monte Carlo)?",
    options: [
      { label: "Nie testuj\u0119 strategii \u2014 opieram si\u0119 na prostym zdrowym rozs\u0105dku i dywersyfikacji", scores: { quant: 28, activity: 22 } },
      { label: "Zerkam na histori\u0119 wykresu na oko, \u017ceby zobaczy\u0107 jak zachowywa\u0142 si\u0119 papier", scores: { quant: 44, activity: 54 } },
      { label: "Zawsze sprawdzam progi ryzyka, zmienno\u015b\u0107 i wycen\u0119 przed zakupem", scores: { quant: 78, activity: 76 } },
      { label: "Bez backtestu, fronttestu i Monte Carlo nie k\u0142ad\u0119 na strategi\u0119 prawdziwych pieni\u0119dzy", scores: { quant: 99, activity: 92, risk: 74 } },
    ],
  },
  {
    id: "q24_journal",
    axis: "quant",
    section: "4. Czas, warsztat i narz\u0119dzia analityczne",
    text: "Czy zapisujesz przed transakcj\u0105 teze, poziom wej\u015bcia i warunki wyj\u015bcia (dziennik / checklista)?",
    options: [
      { label: "Nie ma takiej potrzeby \u2014 kupuj\u0119 sta\u0142y zestaw ETF-\u00f3w co miesi\u0105c", scores: { activity: 15, quant: 66 } },
      { label: "Zwykle mam to w g\u0142owie, bez formalnego zapisywania", scores: { quant: 26, activity: 48 } },
      { label: "Zapisuj\u0119 g\u0142\u00f3wn\u0105 tez\u0119 i Kill Criteria dla ka\u017cdej wi\u0119kszej pozycji", scores: { quant: 82, horizon: 82, activity: 78 } },
      { label: "Prowadz\u0119 pe\u0142ny dziennik z R-Multiple, b\u0142\u0119dami i okresowym audytem", scores: { quant: 96, activity: 94, growth: 78 } },
    ],
  },

  // =========================================================================
  // BLOK 5: Specyfika GPW i preferencje spolek (6 pytan)
  // =========================================================================
  {
    id: "q25_dividends",
    axis: "income",
    section: "5. Specyfika GPW i preferencje sp\u00f3\u0142ek",
    text: "Jak wa\u017cna jest dla Ciebie regularna wyp\u0142ata dywidendy przez sp\u00f3\u0142k\u0119?",
    options: [
      { label: "Kluczowa \u2014 preferuj\u0119 sp\u00f3\u0142ki z dywidend\u0105 5%+ i bezpiecznym cashflow", scores: { income: 98, growth: 18, risk: 38 } },
      { label: "Mile widziana (2\u20135%), ale wa\u017cniejsza jest ca\u0142kowita stopa zwrotu", scores: { income: 64, growth: 48 } },
      { label: "Oboj\u0119tna \u2014 je\u015bli sp\u00f3\u0142ka ma wysoki ROIC, wol\u0119 \u017ceby reinwestowa\u0142a zyski", scores: { income: 24, growth: 78 } },
      { label: "W og\u00f3le na ni\u0105 nie patrz\u0119 \u2014 liczy si\u0119 dynamika kursu i katalizatory", scores: { income: 5, growth: 94, risk: 86 } },
    ],
  },
  {
    id: "q26_liquidity",
    axis: "risk",
    section: "5. Specyfika GPW i preferencje sp\u00f3\u0142ek",
    text: "Jaki segment p\u0142ynno\u015bci na GPW akceptujesz w swoim portfelu?",
    options: [
      { label: "Wy\u0142\u0105cznie najp\u0142ynniejsze blue chipy (WIG20) i fundusze ETF", scores: { risk: 28, activity: 28, income: 66 } },
      { label: "WIG20 + mWIG40 (obroty min. 1\u20132 mln z\u0142 dziennie)", scores: { risk: 58, activity: 66 } },
      { label: "Ca\u0142y rynek g\u0142\u00f3wny z sWIG80 \u2014 akceptuj\u0119 wi\u0119kszy spread za okazj\u0119 wycenow\u0105", scores: { risk: 80, activity: 84, growth: 64 } },
      { label: "Szukam te\u017c mniejszych, niedostrzeganych pere\u0142ek z wysok\u0105 bet\u0105 i asymetri\u0105", scores: { risk: 94, activity: 90, growth: 84 } },
    ],
  },
  {
    id: "q27_governance",
    axis: "quant",
    section: "5. Specyfika GPW i preferencje sp\u00f3\u0142ek",
    text: "Jak podchodzisz do sp\u00f3\u0142ek Skarbu Pa\u0144stwa (SSP) i bran\u017c surowcowo-energetycznych?",
    options: [
      { label: "Unikam ryzyka politycznego \u2014 wol\u0119 prywatne firmy z silnym w\u0142a\u015bcicielem", scores: { quant: 74, growth: 62, income: 40 } },
      { label: "Akceptuj\u0119 je g\u0142\u00f3wnie dla wysokiej dywidendy przy niskich mno\u017cnikach", scores: { income: 86, growth: 24 } },
      { label: "Rozgrywam je taktycznie na do\u0142kach cyklu i przy silnym trendzie technicznym", scores: { risk: 82, activity: 86, growth: 72 } },
      { label: "Nie dziel\u0119 sp\u00f3\u0142ek emocjonalnie \u2014 decyduje wy\u0142\u0105cznie twardy model i wycena", scores: { quant: 95, risk: 70 } },
    ],
  },
  {
    id: "q28_debt_tolerance",
    axis: "risk",
    section: "5. Specyfika GPW i preferencje sp\u00f3\u0142ek",
    text: "Sp\u00f3\u0142ka jest bardzo tania (C/Z = 5), ale ma wysoki d\u0142ug (D\u0142ug netto/EBITDA = 4,2x). Co robisz?",
    options: [
      { label: "Natychmiast odrzucam \u2014 zdrowy bilans to podstawa, bez wyj\u0105tk\u00f3w", scores: { risk: 28, income: 76, quant: 76 } },
      { label: "Odrzucam, chyba \u017ce to regulowana bran\u017ca z bardzo stabilnym cashflow", scores: { risk: 52, quant: 78, horizon: 74 } },
      { label: "Badam harmonogram sp\u0142at i Altman Z-Score \u2014 delewarowanie potrafi da\u0107 +100%", scores: { risk: 84, growth: 26, activity: 86 } },
      { label: "Nie patrz\u0119 g\u0142\u0119boko w bilans, je\u015bli na wykresie jest czyste wybicie i p\u0142ynno\u015b\u0107", scores: { growth: 90, risk: 88, activity: 88, income: 10 } },
    ],
  },
  {
    id: "q29_sector_style",
    axis: "growth",
    section: "5. Specyfika GPW i preferencje sp\u00f3\u0142ek",
    text: "Kt\u00f3ry typ biznesu najch\u0119tniej widzia\u0142by\u015b w rdzeniu swojego portfela?",
    options: [
      { label: "Szeroki koszyk indeksowy ca\u0142ej gospodarki (ETF + obligacje)", scores: { activity: 12, risk: 30, income: 60 } },
      { label: "Dojrza\u0142e, przewidywalne banki, ubezpieczyciele, telekomy i dywidendowi liderzy", scores: { income: 90, growth: 24, risk: 44 } },
      { label: "Eksportuj\u0105ce firmy przemys\u0142owe, IT, medtech i handel o wysokim ROIC", scores: { growth: 68, horizon: 86, activity: 78 } },
      { label: "Szybko rosn\u0105ce sp\u00f3\u0142ki technologiczne, gaming, biotech lub zmienni liderzy momentum", scores: { growth: 94, risk: 92, income: 8 } },
    ],
  },
  {
    id: "q30_global_mix",
    axis: "horizon",
    section: "5. Specyfika GPW i preferencje sp\u00f3\u0142ek",
    text: "Jak widzisz proporcj\u0119 mi\u0119dzy GPW a rynkami zagranicznymi (USA / All-World)?",
    options: [
      { label: "G\u0142\u00f3wnie globalne ETF-y (All-World/S&P500) + polskie obligacje, GPW tylko jako dodatek", scores: { activity: 16, horizon: 88, risk: 40 } },
      { label: "Zr\u00f3wnowa\u017cony miks: globalne ETF-y w rdzeniu + selekcja najlepszych sp\u00f3\u0142ek z GPW", scores: { horizon: 84, activity: 66, quant: 74 } },
      { label: "Mocny nacisk na polskie sp\u00f3\u0142ki dywidendowe i mWIG40, bo dobrze znam lokalny rynek", scores: { income: 72, activity: 78, growth: 44 } },
      { label: "Tam, gdzie aktualnie jest najwy\u017csza zmienno\u015b\u0107, p\u0142ynno\u015b\u0107 i czyste trendy (GPW + USA)", scores: { growth: 88, risk: 86, activity: 92 } },
    ],
  },

  // =========================================================================
  // BLOK 6: Zarzadzanie ryzykiem, pozycja i dyscyplina (6 pytan)
  // =========================================================================
  {
    id: "q31_concentration",
    axis: "risk",
    section: "6. Zarz\u0105dzanie ryzykiem, pozycj\u0105 i dyscyplina",
    text: "Jak\u0105 struktur\u0119 portfela wolisz w praktyce?",
    options: [
      { label: "Szeroka dywersyfikacja (2\u20134 ETF-y + obligacje skarbowe)", scores: { risk: 22, activity: 14, income: 60 } },
      { label: "Zdywersyfikowany portfel 12\u201320 sp\u00f3\u0142ek (max 8\u201310% na sp\u00f3\u0142k\u0119)", scores: { risk: 54, quant: 76 } },
      { label: "Skoncentrowany portfel 6\u201310 najlepszych pomys\u0142\u00f3w (do 15% na pozycj\u0119)", scores: { risk: 80, activity: 86 } },
      { label: "Dynamiczne rotowanie 4\u20138 pozycji z twardym sizingiem ryzyka na transakcj\u0119", scores: { risk: 92, activity: 95, quant: 86, growth: 86 } },
    ],
  },
  {
    id: "q32_stoploss",
    axis: "quant",
    section: "6. Zarz\u0105dzanie ryzykiem, pozycj\u0105 i dyscyplina",
    text: "Kiedy zamykasz stratn\u0105 pozycj\u0119 akcyjn\u0105?",
    options: [
      { label: "Zawsze na sztywnym Stop-Lossie (np. 2\u00d7ATR lub prze\u0142amanie wsparcia)", scores: { quant: 86, growth: 88, activity: 86, risk: 76 } },
      { label: "Gdy zostan\u0105 z\u0142amane fundamentalne Kill Criteria (spadek mar\u017c, dług, utrata tezy)", scores: { quant: 86, horizon: 82, growth: 44 } },
      { label: "Prawie nigdy nie sprzedaj\u0119 ze strat\u0105 \u2014 czekam latami na odbicie", scores: { quant: 18, horizon: 64, risk: 40 } },
      { label: "Nie wybieram pojedynczych sp\u00f3\u0142ek, tylko rebalansuj\u0119 ETF-y i obligacje", scores: { activity: 14, quant: 72, risk: 28 } },
    ],
  },
  {
    id: "q33_averaging",
    axis: "growth",
    section: "6. Zarz\u0105dzanie ryzykiem, pozycj\u0105 i dyscyplina",
    text: "Sp\u00f3\u0142ka, kt\u00f3r\u0105 kupi\u0142e\u015b, spad\u0142a -15%. Jak podchodzisz do u\u015bredniania ceny w d\u00f3\u0142?",
    options: [
      { label: "Nigdy nie dok\u0142adam do stratnej pozycji \u2014 dokładam tylko do zwyci\u0119zc\u00f3w", scores: { growth: 94, quant: 84, activity: 88 } },
      { label: "Dok\u0142adam tylko raz, je\u015bli spadek jest czysto rynkowy, a bilans wzorowy", scores: { growth: 46, horizon: 82, quant: 74 } },
      { label: "Ch\u0119tnie u\u015bredniam w d\u00f3\u0142 \u2014 im ni\u017csza cena dobrej/dywidendowej firmy, tym wy\u017cszy zysk", scores: { growth: 18, income: 78, risk: 68 } },
      { label: "U\u015bredniam wy\u0142\u0105cznie szerokie indeksy ETF w ramach comiesi\u0119cznego DCA", scores: { activity: 16, horizon: 88, risk: 36 } },
    ],
  },
  {
    id: "q34_derivatives",
    axis: "quant",
    section: "6. Zarz\u0105dzanie ryzykiem, pozycj\u0105 i dyscyplina",
    text: "Czy korzystasz (lub chcesz korzysta\u0107) z opcji, kr\u00f3tkiej sprzeda\u017cy lub optymalizacji portfela?",
    options: [
      { label: "Absolutnie nie \u2014 tylko proste akcje/ETF/obligacje bez d\u017awigni", scores: { risk: 28, quant: 38, income: 70 } },
      { label: "Tylko d\u0142ugie pozycje (Long-Only), ale z optymalizacj\u0105 wag, korelacji i VaR", scores: { risk: 58, quant: 82 } },
      { label: "Tak \u2014 chc\u0119 zabezpiecza\u0107 portfel (hedging) lub rozgrywa\u0107 pary relatywne", scores: { risk: 78, quant: 95, activity: 86 } },
      { label: "Tak \u2014 aktywnie handluj\u0119 w obie strony (Long/Short) i testuj\u0119 systemy", scores: { risk: 95, quant: 98, activity: 95, growth: 86 } },
    ],
  },
  {
    id: "q35_risk_per_trade",
    axis: "risk",
    section: "6. Zarz\u0105dzanie ryzykiem, pozycj\u0105 i dyscyplina",
    text: "Ile kapita\u0142u maksymalnie godzisz si\u0119 zaryzykowa\u0107 na jednym, pojedynczym pomy\u015ble?",
    options: [
      { label: "Minimalnie \u2014 nie kupuj\u0119 pojedynczych sp\u00f3\u0142ek, tylko koszyki ETF", scores: { risk: 18, activity: 14 } },
      { label: "0,5\u20131,0% kapita\u0142u ryzyka do Stop-Lossa (twarda matematyka przetrwania)", scores: { quant: 90, risk: 62, growth: 78 } },
      { label: "Pozycja 8\u201312% portfela z dywersyfikacj\u0105 sektorow\u0105", scores: { risk: 60, horizon: 80 } },
      { label: "Nawet 15\u201325% w jeden najmocniejszy strza\u0142 o wysokiej pewno\u015bci", scores: { risk: 95, activity: 84 } },
    ],
  },
  {
    id: "q36_losing_streak",
    axis: "quant",
    section: "6. Zarz\u0105dzanie ryzykiem, pozycj\u0105 i dyscyplina",
    text: "Masz za sob\u0105 4 nieudane decyzje z rz\u0119du. Jak reagujesz nast\u0119pnego dnia?",
    options: [
      { label: "Zatrzymuj\u0119 si\u0119, zmniejszam wielko\u015b\u0107 pozycji o po\u0142ow\u0119 i audytuj\u0119 b\u0142\u0119dy w dzienniku", scores: { quant: 94, activity: 84, risk: 62 } },
      { label: "Sprawdzam, czy nie zmieni\u0142 si\u0119 re\u017cim rynku (WIG20/mWIG40) i trzymam si\u0119 procesu", scores: { quant: 86, horizon: 78 } },
      { label: "Kusi mnie, \u017ceby wej\u015b\u0107 wi\u0119ksz\u0105 kwot\u0105 i szybko si\u0119 odegra\u0107 (revenge trading)", scores: { quant: 12, risk: 86 } },
      { label: "W\u0142a\u015bnie dlatego wol\u0119 pasywne ETF-y i dywidendy zamiast ci\u0105g\u0142ego decydowania", scores: { activity: 18, income: 74, risk: 30 } },
    ],
  },
];

export const INVESTOR_ARCHETYPES = {
  passive_core: {
    id: "passive_core",
    name: "Pasywny Alokator Rdzeniowy (Core ETF + Obligacje)",
    tagline: "Maksymalna dyscyplina, najni\u017csze koszty, zero stresu i pe\u0142ne wykorzystanie procentu sk\u0142adanego.",
    whoYouAre: "Cenisz sw\u00f3j czas, spok\u00f3j g\u0142owy i tward\u0105 statystyk\u0119, wed\u0142ug kt\u00f3rej wi\u0119kszo\u015b\u0107 aktywnych graczy przegrywa z szerokim rynkiem po kosztach i podatkach. Twoj\u0105 supermoc\u0105 nie jest \u015bledzenie ka\u017cdego komunikatu ESPI, tylko automatyczny plan dop\u0142at, ulga podatkowa (IKE/IKZE) i odporno\u015b\u0107 na medialn\u0105 panik\u0119.",
    strengths: [
      "Brak ryzyka pojedynczej sp\u00f3\u0142ki (bankructwa, wpadki zarz\u0105du, emisji ratunkowej).",
      "Najni\u017csze koszty transakcyjne i minimalny czas obs\u0142ugi (~30 minut miesi\u0119cznie).",
      "Wysoka powtarzalno\u015b\u0107 wyniku w horyzoncie 10+ lat dzi\u0119ki globalnej dywersyfikacji.",
    ],
    blindSpots: [
      "Nuda w trakcie hossy: pokusa, \u017ceby \u201ena boku\u201d wrzuci\u0107 du\u017c\u0105 kwot\u0119 w gor\u0105c\u0105 modn\u0105 sp\u00f3\u0142k\u0119.",
      "Przerwanie regularnych dop\u0142at (DCA) dok\u0142adnie w do\u0142ku bessy, kiedy jednostki s\u0105 najta\u0144sze.",
    ],
    famousInvestors: [
      { name: "John C. Bogle", role: "Tw\u00f3rca Vanguard i funduszy indeksowych", note: "Udowodni\u0142, \u017ce w inwestowaniu dostajesz dok\u0142adnie to, za co NIE p\u0142acisz \u2014 tnij koszty TER i trzymaj rynek." },
      { name: "Burton Malkiel", role: "Ekonomista z Princeton", note: "Klasyk podej\u015bcia pasywnego: szeroki koszyk i dyscyplina bij\u0105 wi\u0119kszo\u015b\u0107 drogich prognoz." },
      { name: "Marcin Iwu\u0107", role: "Polski edukator finansowy", note: "Praktyczne prze\u0142o\u017cenie portfela pasywnego na polskie realia: EDO/COI + globalne ETF-y + IKE/IKZE." },
    ],
    books: [
      { title: "Ma\u0142a ksi\u0105\u017ceczka zdroworozs\u0105dkowego inwestowania", author: "John C. Bogle", why: "Najkr\u00f3tszy i najmocniejszy wyk\u0142ad, dlaczego niskokosztowe ETF-y wygrywaj\u0105 w d\u0142ugim terminie." },
      { title: "B\u0142\u0105dz\u0105c po Wall Street", author: "Burton G. Malkiel", why: "Szczepionka przeciwko rynkowym modom, guru i przep\u0142acaniu za aktywne fundusze." },
      { title: "Finansowa Forteca", author: "Marcin Iwu\u0107", why: "Kompletny przewodnik po alokacji, obligacjach detalicznych i podatkach w Polsce." },
    ],
    allocation: "55% ETF akcyjne (All-World / WIG20TR / mWIG40TR) \u00b7 35% Obligacje skarbowe (EDO/COI/TOS) \u00b7 10% Got\u00f3wka / satelity",
    positionRules: "Rebalansing 1\u20132 razy w roku (gdy waga klasy aktyw\u00f3w odchyli si\u0119 o > 5 pp); sta\u0142e miesi\u0119czne dop\u0142aty DCA; max 10% portfela na ewentualne eksperymenty satelitarne.",
    goodFa: [
      "<strong>TER funduszu ETF (&lt; 0,50%/rok)</strong> i realny Tracking Difference wzgl\u0119dem indeksu.",
      "<strong>Realna stopa ponad inflacj\u0119</strong> w cz\u0119\u015bci obligacyjnej (EDO/COI) oraz ochrona podatkowa IKE/IKZE.",
      "<strong>Szeroka wycena ca\u0142ego rynku</strong> (C/Z, C/WK dla WIG i MSCI World) jako orientacja przy rebalansingu.",
      "<strong>Korelacja klas aktyw\u00f3w</strong> (akcje vs obligacje skarbowe), kt\u00f3ra wyg\u0142adza obsuni\u0119cia.",
    ],
    badFa: [
      "<strong>Pr\u00f3by \u201epoliczenia na kolanie\u201d pojedynczej ma\u0142ej sp\u00f3\u0142ki</strong> z forum bez czytania jej sprawozda\u0144.",
      "<strong>Wybieranie funduszu TFI po najwy\u017cszym zwrocie z zesz\u0142ego roku</strong> (najcz\u0119\u015bciej kupujesz lokalny szczyt z op\u0142at\u0105 2%).",
      "<strong>Uzale\u017cnianie comiesi\u0119cznych wp\u0142at od prognoz PKB i recesji</strong> z portali informacyjnych.",
    ],
    goodTa: [
      "<strong>Interwa\u0142 W1/M1 i odleg\u0142o\u015b\u0107 indeksu od SMA200</strong> \u2014 wy\u0142\u0105cznie jako termometr nastroj\u00f3w rynku.",
      "<strong>Max Drawdown ca\u0142ego portfela</strong> mierzony kwartalnie w zak\u0142adce Backtesting.",
    ],
    badTa: [
      "<strong>Wykresy 5-minutowe, intradayowe formacje \u015bwiecowe i oscylatory (Stoch/CCI)</strong> \u2014 generuj\u0105 tylko stres i niepotrzebne klikanie.",
      "<strong>Zbyt ciasne Stop-Lossy na d\u0142ugoterminowych ETF-ach</strong> (wyrzucaj\u0105 Ci\u0119 przed odbiciem).",
    ],
    watchList: [
      "W\u0142asna stopa oszcz\u0119dzania i regularno\u015b\u0107 wp\u0142at na IKE/IKZE.",
      "Utrzymywanie docelowej proporcji akcje/obligacje raz na p\u00f3\u0142 roku.",
      "Spready i koszty przewalutowania przy zakupie ETF-\u00f3w.",
    ],
    avoidList: [
      "Codziennego sprawdzania portfela i czytania panicznych nag\u0142\u00f3wk\u00f3w o krachu.",
      "Spekulacyjnych sp\u00f3\u0142ek o zmienno\u015bci > 50% bez zysk\u00f3w i got\u00f3wki.",
      "D\u017awigni finansowej i skomplikowanych produkt\u00f3w strukturyzowanych.",
    ],
    preferredEtfs: ["ETFBW20TR", "ETFBM40TR", "ETFBS80TR", "ETFBSPXPL", "ETFBTBSP"],
  },

  dividend_rentier: {
    id: "dividend_rentier",
    name: "Rentier Dywidendowy (Income & Fortress Balance Sheet)",
    tagline: "Prawdziwa got\u00f3wka na koncie, mocny bilans i budowanie maszyny dochodu pasywnego.",
    whoYouAre: "Nie interesuj\u0105 Ci\u0119 papierowe obietnice zysk\u00f3w za 10 lat \u2014 wolisz namacalny dow\u00f3d zdrowia firmy w postaci przelewu dywidendy na rachunek maklerski. Dobrze radzisz sobie ze spadkami cen, bo wiesz, \u017ce ta\u0144sze akcje zdrowej sp\u00f3\u0142ki pozwalaj\u0105 dokupi\u0107 wi\u0119cej strumienia got\u00f3wki na przysz\u0142o\u015b\u0107.",
    strengths: [
      "Naturalny filtr jako\u015bci \u2014 firma bez prawdziwej got\u00f3wki (FCF) nie utrzyma dywidend przez lata.",
      "Psychologiczny komfort w bessie: wp\u0142ywy dywidendowe u\u0142atwiaj\u0105 trzymanie portfela bez paniki.",
      "Doskona\u0142e dopasowanie do kont IKE/IKZE (brak 19% podatku od ka\u017cdej dywidendy z GPW).",
    ],
    blindSpots: [
      "Pu\u0142apka wysokiej stopy dywidendy (Dividend Trap): 12% dywidendy z zesz\u0142ego roku cz\u0119sto oznacza, \u017ce kurs run\u0105\u0142 przed jej obci\u0119ciem.",
      "Nadmierna koncentracja w 1\u20132 sektorach GPW (np. same banki albo same sp\u00f3\u0142ki Skarbu Pa\u0144stwa).",
    ],
    famousInvestors: [
      { name: "Geraldine Weiss", role: "\u201eGrande Dame of Dividends\u201d", note: "Stworzy\u0142a metod\u0119 oceny tanio\u015bci sp\u00f3\u0142ek przez historyczne pasmo ich stopy dywidendy." },
      { name: "Lowell Miller", role: "Zarz\u0105dzaj\u0105cy Miller/Howard", note: "Sformu\u0142owa\u0142 triad\u0119: wysoka jako\u015b\u0107 biznesu + przyzwoita bie\u017c\u0105ca dywidenda + jej coroczny wzrost." },
      { name: "John Neff", role: "Legenda funduszu Windsor", note: "\u0141\u0105czy\u0142 niskie C/Z ze stop\u0105 dywidendy jako tarcz\u0105 ochronn\u0105 dla ca\u0142kowitej stopy zwrotu." },
    ],
    books: [
      { title: "The Single Best Investment", author: "Lowell Miller", why: "Biblia inwestowania w rosn\u0105ce dywidendy bez wpadania w pu\u0142apki upadaj\u0105cych firm." },
      { title: "Dividends Don't Lie", author: "Geraldine Weiss", why: "Uczy, dlaczego got\u00f3wka wyp\u0142acana akcjonariuszom k\u0142amie du\u017co rzadziej ni\u017c ksi\u0119gowy zysk netto." },
      { title: "Inteligentny Inwestor", author: "Benjamin Graham", why: "Fundament bezpiecznego bilansu, marginesu bezpiecze\u0144stwa i kontroli emocji." },
    ],
    allocation: "60% Sp\u00f3\u0142ki dywidendowe GPW (10\u201315 pozycji) \u00b7 25% Obligacje / ETF dywidendowe \u00b7 15% Rezerwa got\u00f3wkowa",
    positionRules: "Maks. 8\u201310% w jednej sp\u00f3\u0142ce; maks. 25% w jednym sektorze; reinwestycja 100% dywidend w fazie akumulacji (najlepiej w ramach IKE/IKZE).",
    goodFa: [
      "<strong>Stopa dywidendy (4\u20139%) + Payout z FCF (&lt; 85%)</strong> \u2014 sprawdzaj, czy dywidenda jest z got\u00f3wki, a nie z kredytu.",
      "<strong>D\u0142ug netto / EBITDA (&lt; 2,5x)</strong> oraz solidne pokrycie koszt\u00f3w odsetek.",
      "<strong>Piotroski F-Score (&ge; 6/9) i ROE (&gt; 10%)</strong> jako filtr jako\u015bci zarabiania kapita\u0142u.",
      "<strong>Stabilno\u015b\u0107 przychod\u00f3w i polityki dywidendowej</strong> przez co najmniej 3\u20135 ostatnich lat.",
    ],
    badFa: [
      "<strong>Kupowanie \u201ena \u015blepo\u201d numeru 1 z rankingu najwy\u017cszej dywidendy</strong> (cz\u0119sto jednorazowy zysk albo za\u0142amanie bran\u017cy).",
      "<strong>Ignorowanie rozwodnienia akcji i ujemnego FCF</strong> przy wysokiej wyp\u0142acie z kapita\u0142u zapasowego.",
      "<strong>Zale\u017cno\u015b\u0107 ca\u0142ego dochodu od decyzji politycznych</strong> w 2\u20133 sp\u00f3\u0142kach Skarbu Pa\u0144stwa.",
    ],
    goodTa: [
      "<strong>Dystans do EMA200 (W1)</strong> \u2014 unikasz kupowania w samym \u015brodku pionowego spadku po z\u0142ych wynikach.",
      "<strong>RSI(14) na tygodniowym wykresie w strefie 35\u201348</strong> jako spokojny moment dokupienia zdrowej pozycji.",
      "<strong>Zmienno\u015b\u0107 roczna (&lt; 38%) i obr\u00f3t 20D (&gt; 500 tys. z\u0142)</strong>.",
    ],
    badTa: [
      "<strong>\u0141apanie szybkich wybi\u0107 na minutowych wykresach</strong> i cz\u0119ste przechodzenie w pozycje przed samym dniem ustalenia prawa do dywidendy (odci\u0119cie i tak koryguje kurs).",
      "<strong>Zbyt ciasne Stop-Lossy (1\u00d7ATR)</strong>, kt\u00f3re wyrzucaj\u0105 Ci\u0119 na zwyk\u0142ym szumie.",
    ],
    watchList: [
      "Czy wolna got\u00f3wka (FCF) pokrywa wyp\u0142acan\u0105 dywidend\u0119 w ostatnich 4 kwarta\u0142ach.",
      "Uchwa\u0142y WZA i polityki dywidendowe w komunikatach ESPI.",
      "Dywersyfikacja sektorowa portfela (nie tylko banki i surowce).",
    ],
    avoidList: [
      "Sp\u00f3\u0142ek z zerow\u0105 dywidend\u0105, ujemnym FCF i wycen\u0105 P/E &gt; 40 opart\u0105 na obietnicach.",
      "Sp\u00f3\u0142ek zad\u0142u\u017caj\u0105cych si\u0119 tylko po to, \u017ceby utrzyma\u0107 wysok\u0105 wyp\u0142at\u0119.",
      "Emocjonalnego handlu pod kr\u00f3tkoterminowe plotki.",
    ],
    preferredEtfs: ["ETFBW20TR", "ETFBDIVPL", "ETFBTBSP"],
  },

  quality_value: {
    id: "quality_value",
    name: "Fundamentalny Quality Value (Compounders & Margin of Safety)",
    tagline: "Wysoki ROIC, mocna konwersja got\u00f3wki i kupowanie wybitnych firm z marginesem bezpiecze\u0144stwa.",
    whoYouAre: "\u0141\u0105czysz my\u015blenie w\u0142a\u015bciciela biznesu z ch\u0142odn\u0105 kalkulacj\u0105 analityka. Nie kupujesz taniego z\u0142omu tylko dlatego, \u017ce ma niskie C/WK, ale te\u017c nie przep\u0142acasz za gie\u0142dowe bajki. Szukasz firm z trwa\u0142\u0105 przewag\u0105 konkurencyjn\u0105, kt\u00f3re potrafi\u0105 latami reinwestowa\u0107 zyski na wysoki procent \u2014 i wchodzisz, gdy rynek daje rozs\u0105dn\u0105 cen\u0119.",
    strengths: [
      "Najlepszy stosunek ryzyka do d\u0142ugoterminowego zwrotu w selekcji indywidualnych sp\u00f3\u0142ek.",
      "Odsiewasz wi\u0119kszo\u015b\u0107 bankrut\u00f3w i value trap\u00f3w dzi\u0119ki naciskowi na ROIC, FCF i Piotroski F-Score.",
      "Czas dzia\u0142a na Twoj\u0105 korzy\u015b\u0107 \u2014 warto\u015b\u0107 godziwa takich firm ro\u015bnie co roku sama z siebie.",
    ],
    blindSpots: [
      "Zbyt d\u0142ugie czekanie na \u201eidealn\u0105 promocj\u0119 -40%\u201d, przez co najlepsze compoundery odje\u017cd\u017caj\u0105 bez Ciebie.",
      "Zakochanie si\u0119 w tezie sprzed 3 lat i zignorowanie faktu, \u017ce fosa biznesu w\u0142a\u015bnie p\u0119k\u0142a.",
    ],
    famousInvestors: [
      { name: "Warren Buffett & Charlie Munger", role: "Berkshire Hathaway", note: "Ewolucja od \u201eniedopa\u0142k\u00f3w\u201d do wybitnych biznes\u00f3w w uczciwej cenie z trwa\u0142\u0105 fos\u0105." },
      { name: "Terry Smith", role: "Fundsmith Equity", note: "Prosty manifest 3 krok\u00f3w: kupuj dobre firmy, nie przep\u0142acaj, nic nie r\u00f3b." },
      { name: "Chuck Akre", role: "Akre Capital Management", note: "Koncepcja \u201etr\u00f3jno\u017cnego sto\u0142ka\u201d: wybitny biznes + uczciwy zarz\u0105d + zdolno\u015b\u0107 do reinwestycji zysk\u00f3w." },
    ],
    books: [
      { title: "One Up On Wall Street / Inwestowanie w jako\u015b\u0107 (Quality Investing)", author: "Lawrence Cunningham, Torkell Eide", why: "Konkretny podr\u0119cznik rozpoznawania prawdziwej przewagi konkurencyjnej i wysokiego ROIC." },
      { title: "Almanach Biednego Charliego", author: "Charlie Munger", why: "Modele mentalne, unikanie g\u0142upich b\u0142\u0119d\u00f3w i budowanie odporno\u015bci psychicznej." },
      { title: "Ma\u0142a ksi\u0105\u017ceczka, kt\u00f3ra nadal podbija rynek", author: "Joel Greenblatt", why: "Najprostsze po\u0142\u0105czenie jako\u015bci (ROIC) z wycen\u0105 (Earnings Yield)." },
    ],
    allocation: "70% Sp\u00f3\u0142ki Quality Value (8\u201314 pozycji) \u00b7 20% ETF bazowy \u00b7 10% Got\u00f3wka na korekty",
    positionRules: "8\u201312% na pozycj\u0119; wej\u015bcie przy min. 15% dyskoncie do FV Pro lub niskim Reverse DCF; sprzeda\u017c po z\u0142amaniu Kill Criteria albo skrajnym przewarto\u015bciowaniu.",
    goodFa: [
      "<strong>ROIC (&gt; 12%) i dodatni spread ROIC &minus; WACC</strong> \u2014 dow\u00f3d, \u017ce biznes tworzy realn\u0105 warto\u015b\u0107.",
      "<strong>Reverse DCF (10Y)</strong> \u2014 sprawdzasz, czy rynek nie wpisa\u0142 ju\u017c w cen\u0119 nierealnego wzrostu FCF.",
      "<strong>Konwersja got\u00f3wki (CFO/EBIT &gt; 80%) i Piotroski F-Score (&ge; 7/9)</strong>.",
      "<strong>Upside FV Pro (&gt; 15%) + Valuation Football Field</strong> \u2014 sp\u00f3jno\u015b\u0107 wielu metod wyceny naraz.",
    ],
    badFa: [
      "<strong>Patrzenie wy\u0142\u0105cznie na niskie P/E</strong> bez sprawdzenia zad\u0142u\u017cenia, CAPEX-u i cyklicznego szczytu mar\u017c.",
      "<strong>Budowanie jednego optymistycznego DCF</strong> zamiast sprawdzania rozk\u0142adu Monte Carlo i stress-testu WACC +200 bps.",
      "<strong>Ignorowanie jak zarz\u0105d alokuje kapita\u0142</strong> (przep\u0142acone przej\u0119cia potrafi\u0105 zniszczy\u0107 najlepsz\u0105 firm\u0119).",
    ],
    goodTa: [
      "<strong>Struktura trendu W1 + SMA200</strong> (budujesz pozycj\u0119 po stabilizacji kursu, nie w trakcie pionowej paniki).",
      "<strong>Volume Profile POC (1Y)</strong> \u2014 wida\u0107, gdzie du\u017cy kapita\u0142 akumulowa\u0142 akcje.",
      "<strong>RSI(14) w przedziale 35\u201355</strong> jako rozs\u0105dne okno stopniowego wej\u015bcia.",
    ],
    badTa: [
      "<strong>Skakanie po sp\u00f3\u0142kach co tydzie\u0144</strong> na podstawie pojedynczych krzy\u017cy MACD albo formacji na 1H.",
      "<strong>Ignorowanie p\u0142ynno\u015bci i kosztu wej\u015bcia (sqrt_impact)</strong> na ma\u0142ych sp\u00f3\u0142kach.",
    ],
    watchList: [
      "Czy mar\u017ca EBIT i ROIC utrzymuj\u0105 si\u0119 w raportach kwartalnych.",
      "Rozbie\u017cno\u015b\u0107 mi\u0119dzy zyskiem ksi\u0119gowym a got\u00f3wk\u0105 operacyjn\u0105 (wykres EBIT vs CFO w Raporcie A4).",
      "Bramka Maker-Checker i Kill Criteria przed ka\u017cdym dokupieniem.",
    ],
    avoidList: [
      "Tzw. story stocks z ujemnym FCF i marketingiem zamiast bilansu.",
      "Nadmiernego obracania portfelem pod wp\u0142ywem jednej s\u0142abszej sesji na GPW.",
      "Firm o chronicznie ujemnym spreadzie ROIC &minus; WACC.",
    ],
    preferredEtfs: ["ETFBM40TR", "ETFBW20TR", "ETFBS80TR"],
  },

  garp: {
    id: "garp",
    name: "GARP (Growth at a Reasonable Price)",
    tagline: "Dynamiczny wzrost przychod\u00f3w i zysk\u00f3w w rozs\u0105dnej cenie \u2014 bez p\u0142acenia ba\u0144kowych mno\u017cnik\u00f3w.",
    whoYouAre: "Szukasz firm, kt\u00f3re autentycznie rosn\u0105 \u2014 zdobywaj\u0105 udzia\u0142 w rynku, poprawiaj\u0105 skal\u0119 i dowo\u017c\u0105 coraz wy\u017csze przychody oraz zyski \u2014 ale masz hamulec bezpiecze\u0144stwa w postaci wyceny. Nie kupujesz starych, kurcz\u0105cych si\u0119 biznes\u00f3w, ale te\u017c omijasz przegrzane mody z C/Z = 80.",
    strengths: [
      "Potrafisz z\u0142apa\u0107 przysz\u0142ych lider\u00f3w z mWIG40/sWIG80, zanim odkryj\u0105 ich wielkie fundusze.",
      "Rozs\u0105dna dyscyplina mno\u017cnika (PEG) chroni przed krachem wycen przy podwy\u017ckach st\u00f3p.",
      "\u0141\u0105czysz silne fundamenty z pozytywnym trendem cenowym \u2014 nie mrozisz kapita\u0142u na lata w stagnacji.",
    ],
    blindSpots: [
      "Moment spowolnienia wzrostu (tzw. growth cliff): gdy firma zwalnia z +25% do +6%, rynek tnie mno\u017cnik o po\u0142ow\u0119 w jeden dzie\u0144.",
      "Mylenie jednorazowego boomu cyklicznego ze strukturalnym wzrostem na dekad\u0119.",
    ],
    famousInvestors: [
      { name: "Peter Lynch", role: "Fidelity Magellan (29% \u015br. rocznie)", note: "Ojciec podej\u015bcia GARP i wska\u017anika PEG \u2014 szuka\u0142 prostych, szybko rosn\u0105cych firm w rozs\u0105dnej cenie." },
      { name: "Philip Fisher", role: "Pionier inwestowania wzrostowego", note: "Stawia\u0142 na g\u0142\u0119bokie zrozumienie produkt\u00f3w, mar\u017c i potencja\u0142u skalowania sprzeda\u017cy przez lata." },
      { name: "Tomasz Trela / polscy analitycy mWIG40", role: "Selekcja wzrostowych lider\u00f3w", note: "Szukanie na mWIG40/sWIG80 prywatnych firm z rosn\u0105cym eksportem i d\u017awigni\u0105 operacyjn\u0105." },
    ],
    books: [
      { title: "Pokona\u0107 gie\u0142d\u0119 (One Up On Wall Street)", author: "Peter Lynch", why: "Najlepsza ksi\u0105\u017cka o kategoryzacji sp\u00f3\u0142ek wzrostowych i szukaniu \u201etenbagger\u00f3w\u201d." },
      { title: "Zwyk\u0142e akcje, niezwyk\u0142e zyski", author: "Philip A. Fisher", why: "15 pyta\u0144 kontrolnych o jako\u015b\u0107 wzrostu, badania i rozw\u00f3j oraz przewag\u0119 sprzeda\u017cow\u0105." },
      { title: "100 Baggers", author: "Christopher Mayer", why: "Anatomia cech, kt\u00f3re mia\u0142y najwi\u0119ksze sp\u00f3\u0142ki wzrostowe zanim uros\u0142y kilkadziesi\u0105t razy." },
    ],
    allocation: "75% Sp\u00f3\u0142ki wzrostowe z dodatnim FCF (8\u201312 pozycji) \u00b7 15% ETF indeksowe \u00b7 10% Got\u00f3wka",
    positionRules: "8\u201312% na sp\u00f3\u0142k\u0119; kwartalny audyt dynamiki przychod\u00f3w i mar\u017c; redukcja lub trailing stop, gdy wzrost wyhamuje przez 2 kwarta\u0142y z rz\u0119du.",
    goodFa: [
      "<strong>Dynamika przychod\u00f3w YoY (&gt; 10%) i 3Y CAGR</strong> potwierdzona wzrostem zysku operacyjnego.",
      "<strong>Relacja C/Z do tempa wzrostu (PEG &lt; 1,5)</strong> oraz zdrowy Upside FV Pro (&gt; 10%).",
      "<strong>D\u017awignia operacyjna (rosn\u0105ca mar\u017ca EBIT)</strong> przy dodatnim CFO/FCF.",
      "<strong>ROIC (&gt; 12%) i niski d\u0142ug (D\u0142ug netto / EBITDA &lt; 2,0x)</strong> \u2014 wzrost finansowany z w\u0142asnych zysk\u00f3w.",
    ],
    badFa: [
      "<strong>Kupowanie sp\u00f3\u0142ek, kt\u00f3re \u201erosn\u0105\u201d tylko przez drogie przej\u0119cia na kredyt</strong> bez wzrostu organicznego.",
      "<strong>Ocenianie firmy wzrostowej po wysokiej stopie dywidendy</strong> (szybko rosn\u0105ce firmy cz\u0119sto s\u0142usznie reinwestuj\u0105 100% got\u00f3wki).",
      "<strong>Ignorowanie Reverse DCF</strong>, gdy kurs wymaga 30% wzrostu FCF przez 10 lat bez przerwy.",
    ],
    goodTa: [
      "<strong>Kurs nad EMA50 i EMA200</strong> \u2014 potwierdzenie, \u017ce rynek akceptuje histori\u0119 wzrostu.",
      "<strong>Si\u0142a relatywna (sp\u00f3\u0142ka / mWIG40)</strong> rosn\u0105ca na wykresie relatywnym w Hetmanie.",
      "<strong>ATR(14) do ustawienia logicznego trailing stopu (2\u20132,5\u00d7ATR)</strong>.",
    ],
    badTa: [
      "<strong>U\u015brednianie w d\u00f3\u0142 pod EMA200 po rozczarowuj\u0105cym raporcie kwartalnym</strong>.",
      "<strong>Sprzedawanie zwyci\u0119zcy tylko dlatego, \u017ce RSI przekroczy\u0142o 70</strong> (w silnym trendzie wzrostowym RSI siedzi wysoko miesi\u0105cami).",
    ],
    watchList: [
      "Tempo wzrostu przychod\u00f3w i portfela zam\u00f3wie\u0144 (backlogu) co kwarta\u0142.",
      "Czy wzrost przek\u0142ada si\u0119 na przep\u0142ywy CFO, a nie tylko na rosn\u0105ce nale\u017cno\u015bci i zapasy.",
      "Kwartalne zaskoczenia wynikowe w Harmonogramie GPW.",
    ],
    avoidList: [
      "Dojrza\u0142ych firm ze spadaj\u0105cymi przychodami, nawet przy pozornie tanim P/E.",
      "Nierentownych \u201ewizji przysz\u0142o\u015bci\u201d bez \u015bcie\u017cki do dodatniej got\u00f3wki operacyjnej.",
      "Sp\u00f3\u0142ek z chroniczn\u0105 emisj\u0105 nowych akcji rozwodniaj\u0105c\u0105 dotychczasowych akcjonariuszy.",
    ],
    preferredEtfs: ["ETFBM40TR", "ETFBS80TR", "ETFBSPXPL"],
  },

  deep_value_contrarian: {
    id: "deep_value_contrarian",
    name: "Kontrarianin Deep Value (Dyskonto & Katalizator)",
    tagline: "Kupowanie z g\u0142\u0119bokim marginesem bezpiecze\u0144stwa tam, gdzie rynek wyceni\u0142 ju\u017c najgorszy scenariusz.",
    whoYouAre: "Nie boisz si\u0119 i\u015b\u0107 pod pr\u0105d t\u0142umu. Kiedy ca\u0142a bran\u017ca jest znienawidzona, a kurs le\u017cy -50% od szczytu, Ty otwierasz bilans i liczysz, czy rynek w panice nie wycenia firmy poni\u017cej warto\u015bci jej maj\u0105tku i realnej zdolno\u015bci do przetrwania. Masz cierpliwo\u015b\u0107 i tward\u0105 sk\u00f3r\u0119.",
    strengths: [
      "Kupujesz z najwi\u0119kszym potencjalnym marginesem bezpiecze\u0144stwa \u2014 z\u0142e wiadomo\u015bci s\u0105 ju\u017c w cenie.",
      "Potrafisz zarobi\u0107 +80% do +150% na zwyk\u0142ym powrocie wyceny z \u201ekatastrofy\u201d do \u201enormalno\u015bci\u201d.",
      "Jeste\u015b odporny na FOMO i rynkowe ba\u0144ki \u2014 nigdy nie kupujesz na szczycie euforii.",
    ],
    blindSpots: [
      "Value Trap (pu\u0142apka warto\u015bci): firma mo\u017ce by\u0107 tania przez 5 lat, bo jej biznes naprawd\u0119 umiera.",
      "Wchodzenie za wcze\u015bnie i przepalanie kapita\u0142u na zbyt wczesne u\u015brednianie w d\u00f3\u0142 bez katalizatora.",
    ],
    famousInvestors: [
      { name: "Howard Marks", role: "Oaktree Capital Management", note: "Mistrz cykli rynkowych i \u201emy\u015blenia drugiego rz\u0119du\u201d \u2014 kupuj aktywa niechciane, gdy ryzyko jest ju\u017c zdyskontowane." },
      { name: "Seth Klarman", role: "Baupost Group", note: "Symbol obsesji na punkcie marginesu bezpiecze\u0144stwa, bilansu i trzymania got\u00f3wki na kryzysy." },
      { name: "Michael Burry", role: "Scion Asset Management", note: "Kontraria\u0144ska analiza bilans\u00f3w, nieefektywno\u015bci i bezwzgl\u0119dne opieranie si\u0119 na twardych dokumentach." },
    ],
    books: [
      { title: "Najwa\u017cniejsza rzecz (The Most Important Thing)", author: "Howard Marks", why: "Absolutny kanon kontrarianizmu, oceny ryzyka i psychologii cykli koniunkturalnych." },
      { title: "Margin of Safety", author: "Seth Klarman", why: "Klasyk ochrony kapita\u0142u w g\u0142\u0119bokim value i szukania asymetrii w niechcianych aktywach." },
      { title: "The Acquirer's Multiple", author: "Tobias Carlisle", why: "Dlaczego g\u0142\u0119bokie dyskonto na EV/EBIT historycznie potrafi bi\u0107 nawet sp\u00f3\u0142ki wzrostowe." },
    ],
    allocation: "65% Okazje Deep Value / cykliczne (8\u201312 pozycji) \u00b7 20% ETF / obligacje \u00b7 15% Got\u00f3wka na okazje",
    positionRules: "Maks. 8\u201310% na pozycj\u0119 (wysokie ryzyko pojedynczej tezy); twardy warunek przetrwania bilansowego (Altman/CFO) oraz zdefiniowany katalizator przed zakupem.",
    goodFa: [
      "<strong>Wysoki Upside FV Pro (&gt; 25%) i ujemny/bardzo niski Reverse DCF</strong> (rynek wycenia spadek got\u00f3wki).",
      "<strong>Niskie EV/EBITDA (&lt; 7x) oraz C/WK (&lt; 1,2)</strong> na tle historycznym i sektorowym.",
      "<strong>Test przetrwania: Altman Z-Score (&gt; 2,0), D\u0142ug netto / EBITDA (&lt; 3,0x)</strong> i brak ryzyka emisji ratunkowej.",
      "<strong>Piotroski F-Score (&ge; 5/9)</strong> jako pierwszy dow\u00f3d, \u017ce wyniki przestaj\u0105 si\u0119 pogarsza\u0107.",
    ],
    badFa: [
      "<strong>Kupowanie \u201etanich\u201d sp\u00f3\u0142ek cyklicznych na szczycie cyklu</strong> (niskie P/E przy rekordowej mar\u017cy surowcowej to cz\u0119sto szczyt, nie do\u0142ek!).",
      "<strong>Brak sprawdzenia struktury d\u0142ugu i kowenant\u00f3w</strong> \u2014 jedno refinansowanie potrafi wyzerowa\u0107 akcjonariuszy.",
      "<strong>Wiara w samo C/WK &lt; 0,5</strong>, gdy maj\u0105tek sp\u00f3\u0142ki to stare, nierentowne fabryki lub zawy\u017cony goodwill.",
    ],
    goodTa: [
      "<strong>Wygasanie momentum spadkowego: dywergencja RSI(14) na W1</strong> i wyj\u015bcie z bazy akumulacyjnej nad SMA50.",
      "<strong>Z-Score relatywny A/B &lt; -1,5\u03c3</strong> (skrajne odchylenie od sektora w Multi-Chart 3D).",
      "<strong>Wzrost wolumenu przy minimach 52T</strong> (oznaka kapitulacji s\u0142abych r\u0105k).",
    ],
    badTa: [
      "<strong>Ciasne Stop-Lossy 1\u00d7ATR</strong> \u2014 na do\u0142kach paniki zmienno\u015b\u0107 jest du\u017ca i wybije Ci\u0119 na lokalnym knotcie przed odwr\u00f3ceniem.",
      "<strong>\u015alepe kupowanie na samej cenie -60% bez \u017cadnej stabilizacji</strong> na wykresie tygodniowym.",
    ],
    watchList: [
      "Zakupy akcji przez zarz\u0105d i insider\u00f3w (komunikaty ESPI \u2014 jeden z najlepszych katalizator\u00f3w w Deep Value).",
      "Czy sp\u00f3\u0142ka sp\u0142aca d\u0142ug z bie\u017c\u0105cej got\u00f3wki operacyjnej (CFO).",
      "Oznaki zmiany cyklu w bran\u017cy (ceny surowc\u00f3w, mar\u017ce brutto, redukcja zapas\u00f3w).",
    ],
    avoidList: [
      "Drogich sp\u00f3\u0142ek momentum z P/E &gt; 30 i perfekcyjnymi oczekiwaniami w Reverse DCF.",
      "Firm z Altman Z-Score &lt; 1,5 i ujemnym CFO przez kilka lat z rz\u0119du.",
      "Sp\u00f3\u0142ek bez \u017cadnego realistycznego katalizatora zmiany sentymentu w horyzoncie 12\u201324 miesi\u0119cy.",
    ],
    preferredEtfs: ["ETFBS80TR", "ETFBW20TR", "ETFBM40TR"],
  },

  tactical_swing: {
    id: "tactical_swing",
    name: "Taktyczny Swing & Momentum Trader",
    tagline: "Gra z trendem, wysoka p\u0142ynno\u015b\u0107, twardy Stop-Loss ATR i asymetria zysku do ryzyka (&ge; 2R).",
    whoYouAre: "Nie chcesz siedzie\u0107 latami w boczniaku i czeka\u0107, a\u017c rynek \u201ezrozumie warto\u015b\u0107\u201d. Interesuje Ci\u0119 ruch ceny, si\u0142a relatywna, p\u0142ynno\u015b\u0107 i twarde zarz\u0105dzanie ryzykiem na ka\u017cde wej\u015bcie. Wiesz, \u017ce nie musisz mie\u0107 racji w 80% transakcji \u2014 wystarczy szybko ucina\u0107 pomy\u0142ki i pozwala\u0107 zyskom rosn\u0105\u0107.",
    strengths: [
      "Ma\u0142e, kontrolowane obsuni\u0119cia dzi\u0119ki sztywnemu Stop-Lossowi i sizingowi (0,5\u20131% ryzyka na trade).",
      "Kapita\u0142 pracuje tam, gdzie aktualnie p\u0142yn\u0105 du\u017ce pieni\u0105dze instytucjonalne.",
      "\u015awietne predyspozycje do test\u00f3w prop-tradingowych (FTMO) po zbudowaniu zdyscyplinowanej pr\u00f3by na Bar Replay i frontte\u015bcie.",
    ],
    blindSpots: [
      "Overtrading w trendzie bocznym \u2014 seria ma\u0142ych strat, gdy rynek stoi w miejscu (sieczka na wybijaniu poziom\u00f3w).",
      "Przesuwanie Stop-Lossa w d\u00f3\u0142 i zamiana nieudanego swingu w \u201ed\u0142ugoterminow\u0105 inwestycj\u0119\u201d.",
    ],
    famousInvestors: [
      { name: "Mark Minervini", role: "Mistrz US Investing Championship", note: "Kultowa strategia SEPA: silny trend > EMA200, zacie\u015bnianie zmienno\u015bci (VCP) i bezwzgl\u0119dna kontrola ryzyka." },
      { name: "Nicolas Darvas", role: "Tw\u00f3rca metody pude\u0142ek", note: "Czysta gra z momentum, wybicia na wolumenie i brak przywi\u0105zania emocjonalnego do nazw sp\u00f3\u0142ek." },
      { name: "Ed Seykota", role: "Legenda Trend Followingu (Market Wizards)", note: "Kwintesencja dyscypliny: jed\u017a z trendem, tnij straty, pilnuj sizingu, automatyzuj zasady." },
    ],
    books: [
      { title: "Trade Like a Stock Market Wizard", author: "Mark Minervini", why: "Konkretny, gotowy playbook pod swing trading: filtr trendu, wej\u015bcia na korekcie/wybiciu i prowadzenie pozycji." },
      { title: "Czarodzieje rynku (Market Wizards)", author: "Jack D. Schwager", why: "Wywiady z najlepszymi traderami \u015bwiata \u2014 pokazuje, \u017ce wygrywa zarz\u0105dzanie ryzykiem, nie magiczny wska\u017anik." },
      { title: "W transie inwestowania (Trading in the Zone)", author: "Mark Douglas", why: "Kluczowa ksi\u0105\u017cka o my\u015bleniu w probabilistycznych seriach zamiast prze\u017cywania pojedynczego trejdu." },
    ],
    allocation: "60% Aktywne pozycje Swing (4\u20138 p\u0142ynnych sp\u00f3\u0142ek) \u00b7 20% ETF trendowe \u00b7 20% Got\u00f3wka taktyczna",
    positionRules: "Ryzyko 0,5\u20131,0% kapita\u0142u na transakcj\u0119; pozycja &le; 1% \u015bredniego obrotu 20D; bezwzgl\u0119dny Stop-Loss 1,5\u20132\u00d7ATR; redukcja aktywno\u015bci, gdy WIG20/mWIG40 spada pod EMA50/SMA200.",
    goodFa: [
      "<strong>\u015aredni obr\u00f3t dzienny 20D (&gt; 2 mln z\u0142)</strong> i niski koszt wej\u015bcia (sqrt_impact) \u2014 gwarancja wykonania Stop-Lossa bez gigantycznej luki.",
      "<strong>Kalendarz wynik\u00f3w (Harmonogram)</strong> \u2014 \u015bwiadomo\u015b\u0107, czy za 2 dni nie ma raportu kwartalnego z ryzykiem luki -15%.",
      "<strong>Pozytywne zaskoczenia wynikowe i dynamika EPS/przychod\u00f3w</strong> jako realne paliwo kilkutygodniowego trendu.",
    ],
    badFa: [
      "<strong>Kupowanie \u201etaniej\u201d sp\u00f3\u0142ki w trendzie spadkowym pod EMA200</strong> tylko dlatego, \u017ce ma wysoki Upside DCF (tanie potrafi by\u0107 jeszcze ta\u0144sze).",
      "<strong>Tracenie 10 godzin na 10-letni model DCF</strong> dla pozycji, kt\u00f3r\u0105 planujesz zamkn\u0105\u0107 za 8 sesji.",
      "<strong>Kierowanie si\u0119 stop\u0105 dywidendy</strong> przy zagrywaniu kilkudniowego swingu.",
    ],
    goodTa: [
      "<strong>Uk\u0142ad W1 + D1 i pozycja nad EMA50 / EMA200</strong> (grasz z kierunkiem g\u0142\u00f3wnego trendu).",
      "<strong>ATR(14) % (optymalnie 2,0\u20134,5% dziennie)</strong> do precyzyjnego sizingu i Stop-Lossa.",
      "<strong>Si\u0142a relatywna (A / WIG20)</strong>, wybicia z konsolidacji przy wolumenie RVOL &gt; 1,5x oraz pullbacki RSI 42\u201355.",
    ],
    badTa: [
      "<strong>\u0141apanie prze\u0142amanych wspar\u0107 bez potwierdzenia</strong> i u\u015brednianie straty w d\u00f3\u0142.",
      "<strong>Za\u015bmiecanie wykresu 10 sprzecznymi oscylatorami naraz</strong> (parali\u017c decyzyjny).",
      "<strong>Handel bez sprawdzenia re\u017cimu szerokiego rynku</strong> (granie Long\u00f3w, gdy wszystkie indeksy s\u0105 w bessie).",
    ],
    watchList: [
      "Re\u017cim indeks\u00f3w (WIG20, mWIG40, sWIG80) na g\u00f3rze Watchlisty Okazji.",
      "Dziennik zagra\u0144: \u015brednie R-Multiple, Profit Factor i dyscyplina realizacji Stop-Lossa.",
      "Trening wzorca na Bar Replay i twarda weryfikacja w Strategy Testerze zanim wejdziesz kapita\u0142em.",
    ],
    avoidList: [
      "Niep\u0142ynnych sp\u00f3\u0142ek z obrotem &lt; 500 tys. z\u0142/sesj\u0119 (ogromny spread i po\u015blizg).",
      "Revenge tradingu po serii 3\u20134 strat z rz\u0119du.",
      "Trzymania pozycji przez niespodziewane wyniki kwartalne bez odpowiedniej poduszki zysku.",
    ],
    preferredEtfs: ["ETFBW20TR", "ETFBM40TR", "ETFBSPXPL"],
  },

  systematic_quant: {
    id: "systematic_quant",
    name: "Systematyczny Quant / Multi-Factor",
    tagline: "Zero uznaniowo\u015bci \u2014 twarde dane, wieloczynnikowy scoring, backtesty i kontrola ryzyka VaR/DSR.",
    whoYouAre: "Traktujesz rynki finansowe jak problem statystyczny i in\u017cynieryjny. Nie ufasz intuicji, narracjom z internetu ani pojedynczym wykresom \u2014 ka\u017cd\u0105 hipotez\u0119 chcesz zapisa\u0107 jako mierzaln\u0105 regu\u0142\u0119, przetestowa\u0107 bez lookahead bias, sprawdzi\u0107 w Monte Carlo i oceni\u0107 po kosztach transakcyjnych.",
    strengths: [
      "Eliminujesz wi\u0119kszo\u015b\u0107 b\u0142\u0119d\u00f3w emocjonalnych \u2014 decyzj\u0119 podejmuje model przed otwarciem sesji.",
      "Potrafisz \u0142\u0105czy\u0107 niezale\u017cne czynniki (Value + Quality + Momentum), podnosz\u0105c Sharpe ca\u0142ego portfela.",
      "U\u017cywasz narz\u0119dzi klasy instytucjonalnej: PSR/DSR, korelacje krocz\u0105ce, Half-Life OU, Block Bootstrap i optymalizacj\u0119 wag.",
    ],
    blindSpots: [
      "Overfitting (przeuczenie modelu): zbyt wiele parametr\u00f3w daje genialny backtest i klap\u0119 na \u017cywym rynku.",
      "Zmiana re\u017cimu rynkowego (structural break), przy kt\u00f3rej stare korelacje przestaj\u0105 dzia\u0142a\u0107.",
    ],
    famousInvestors: [
      { name: "Jim Simons", role: "Renaissance Technologies (Medallion Fund)", note: "Udowodni\u0142 pot\u0119g\u0119 bezwzgl\u0119dnej dyscypliny statystycznej, czystych danych i tysi\u0119cy ma\u0142ych przewag." },
      { name: "Cliff Asness", role: "AQR Capital Management", note: "Pionier \u0142\u0105czenia czynnik\u00f3w Value + Momentum + Quality w sp\u00f3jnych, powtarzalnych portfelach." },
      { name: "Marcos L\u00f3pez de Prado", role: "Autor Advances in Financial Machine Learning", note: "Tw\u00f3rca PSR/DSR i metod walki z fa\u0142szywymi odkryciami w backtestingu (dok\u0142adnie to, co masz w qtmath)." },
    ],
    books: [
      { title: "Quantitative Trading / Algorithmic Trading", author: "Ernest P. Chan", why: "Najlepszy praktyczny start do budowy, testowania i wdra\u017cania w\u0142asnych strategii ilo\u015bciowych." },
      { title: "Advances in Financial Machine Learning", author: "Marcos L\u00f3pez de Prado", why: "Obowi\u0105zkowa pozycja o unikaniu overfittingu, lookahead biasu i testowaniu istotno\u015bci (DSR/PSR)." },
      { title: "Quantitative Value", author: "Wesley Gray, Tobias Carlisle", why: "Jak zamieni\u0107 analiz\u0119 fundamentaln\u0105 w powtarzalny, pozbawiony emocji algorytm." },
    ],
    allocation: "65% Portfel wieloczynnikowy (10\u201316 sp\u00f3\u0142ek z top scoringiem) \u00b7 25% ETF / pary relatywne \u00b7 10% Rezerwa / hedging",
    positionRules: "Wagi z optymalizacji Max Sharpe / Inverse Volatility; sztywny kalendarz rebalansingu (miesi\u0119czny/kwartalny); zakaz r\u0119cznego \u201epoprawiania\u201d modelu pod wp\u0142ywem emocji.",
    goodFa: [
      "<strong>Kompozyt czynnikowy:</strong> Upside FV Pro + Reverse DCF spread (Value) + Piotroski F-Score / ROIC (Quality).",
      "<strong>Dane point-in-time (bez lookahead bias)</strong> i bramka Maker-Checker weryfikuj\u0105ca sp\u00f3jno\u015b\u0107 \u017ar\u00f3de\u0142.",
      "<strong>P\u0142ynno\u015b\u0107 20D i model kosztu wej\u015bcia (sqrt_impact)</strong> uwzgl\u0119dniany w ka\u017cdym backte\u015bcie.",
    ],
    badFa: [
      "<strong>Uznaniowe historie bez liczb (storytelling zarz\u0105d\u00f3w)</strong>, kt\u00f3rych nie da si\u0119 zmierzy\u0107 i por\u00f3wna\u0107 na ca\u0142ym uniwersum 140 sp\u00f3\u0142ek.",
      "<strong>Selekcja danych wstecz z b\u0142\u0119dem prze\u017cywalno\u015bci (survivorship bias)</strong> bez sprawdzania sp\u00f3\u0142ek, kt\u00f3re wypad\u0142y z rynku.",
    ],
    goodTa: [
      "<strong>Probabilistic &amp; Deflated Sharpe (PSR / DSR)</strong> oraz statystyka t z pakietu qtmath.",
      "<strong>Z-Score spreadu log(A/B), kointegracja i Half-Life OU</strong> dla par relatywnych.",
      "<strong>EWMA vol (21d/63d), VaR/ES 95%, Volatility Drag i Block Bootstrap Monte Carlo</strong>.",
    ],
    badTa: [
      "<strong>Przeoptymalizowane wska\u017aniki z 5 magicznymi parametrami</strong> dopasowanymi idealnie do jednego wykresu.",
      "<strong>Subiektywne formacje rysowane \u201ena oko\u201d</strong> bez definicji pozwalaj\u0105cej zapisa\u0107 je w kodzie.",
    ],
    watchList: [
      "Testy out-of-sample (fronttest na losowych datach / paper trading) przed wej\u015bciem prawdziwym kapita\u0142em.",
      "Macierz korelacji mi\u0119dzy pozycjami w zak\u0142adce Makro &amp; Statystyka oraz Backtesting.",
      "Realne koszty prowizji, po\u015blizgu i limit\u00f3w drawdownu (szczeg\u00f3lnie pod ewentualny challenge propowy).",
    ],
    avoidList: [
      "Strategii z niskim DSR (wysokie ryzyko, \u017ce wynik to zwyk\u0142y przypadek statystyczny).",
      "R\u0119cznego wy\u0142\u0105czania dzia\u0142aj\u0105cego systemu przy pierwszym normalnym obsuni\u0119ciu.",
      "Braku stress-test\u00f3w dla skrajnych zdarze\u0144 (ogon rozk\u0142adu / CVaR 95%).",
    ],
    preferredEtfs: ["ETFBW20TR", "ETFBM40TR", "ETFBS80TR", "ETFBSPXPL"],
  },
};

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Pure deterministic scoring of 36 answers -> 6 axes (0-100) + best-fitting Archetype.
 */
export function evaluateInvestorProfile(answersMap) {
  const buckets = {};
  for (const ax of PROFILER_AXES) buckets[ax.id] = [];

  let answeredCount = 0;
  for (const q of PROFILER_QUESTIONS) {
    const optIdx = Number(answersMap?.[q.id]);
    if (!Number.isInteger(optIdx) || optIdx < 0 || optIdx >= q.options.length) continue;
    answeredCount += 1;
    const chosen = q.options[optIdx];
    for (const [axisId, val] of Object.entries(chosen.scores || {})) {
      if (buckets[axisId]) buckets[axisId].push(Number(val));
    }
  }

  const axes = {};
  for (const ax of PROFILER_AXES) {
    const arr = buckets[ax.id];
    axes[ax.id] = arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 50;
  }

  const { horizon, risk, growth, activity, income, quant } = axes;
  let archetypeId = "quality_value";

  if (activity <= 36 && risk <= 55) {
    archetypeId = "passive_core";
  } else if (income >= 66 && risk <= 62 && growth <= 52) {
    archetypeId = "dividend_rentier";
  } else if (quant >= 76 && activity >= 68 && growth >= 46 && growth <= 82) {
    archetypeId = "systematic_quant";
  } else if (growth >= 74 && activity >= 68 && risk >= 66) {
    archetypeId = "tactical_swing";
  } else if (growth <= 42 && risk >= 56 && income < 66) {
    archetypeId = "deep_value_contrarian";
  } else if (growth >= 58 && horizon >= 54) {
    archetypeId = "garp";
  } else {
    archetypeId = "quality_value";
  }

  let riskBand = "Umiarkowany";
  if (risk < 35) riskBand = "Konserwatywny";
  else if (risk >= 75) riskBand = "Dynamiczny / Agresywny";
  else if (risk >= 58) riskBand = "Zr\u00f3wnowa\u017cony wzrostowy";

  return {
    answeredCount,
    totalQuestions: PROFILER_QUESTIONS.length,
    axes,
    riskBand,
    archetype: INVESTOR_ARCHETYPES[archetypeId],
  };
}

/**
 * Scores every GPW company against the evaluated investor profile -> returns Top Recommended & Top Avoided with numeric reasons.
 */
export function matchStocksForProfile(companies, profileResult, topN = 10) {
  const archId = profileResult?.archetype?.id || "quality_value";
  const riskScore = profileResult?.axes?.risk ?? 50;
  const maxComfortVol = 26 + riskScore * 0.42;

  const scored = [];
  for (const c of companies || []) {
    if (!c || !c.ticker) continue;
    const price = toNum(c.price);
    if (price === null || price <= 0) continue;

    const upside = toNum(c.upside_pro_pct);
    const fScore = toNum(c.piotroski_f_score);
    const roic = toNum(c.roic_pct);
    const roe = toNum(c.roe_pct);
    const divY = toNum(c.div_yield_pct);
    const pe = toNum(c.pe);
    const pb = toNum(c.pb);
    const evEbitda = toNum(c.ev_ebitda);
    const vol = toNum(c.volatility_ann_pct);
    const turn = toNum(c.avg_turnover_20d);
    const ndEbitda = toNum(c.net_debt_ebitda);
    const revG = toNum(c.rev_growth_yoy_pct);
    const distEma = toNum(c.dist_ema200_pct);
    const rsi = toNum(c.rsi_14);
    const fcf = toNum(c.fcf_ttm_mln ?? c.fcf_mln);
    const rdcfSpread = toNum(c.rev_dcf_spread_pp);
    const perf3m = toNum(c.perf_3m_pct);

    let score = 50;
    const pros = [];
    const cons = [];

    if (turn !== null && turn < 120000) {
      score -= 18;
      cons.push(`Niska p\u0142ynno\u015b\u0107 (${Math.round(turn / 1000)} tys. z\u0142/d)`);
    } else if (turn !== null && turn >= 2000000) {
      score += 6;
      pros.push(`Wysoka p\u0142ynno\u015b\u0107 (${(turn / 1e6).toFixed(1)} mln/d)`);
    }

    if (vol !== null && vol > maxComfortVol + 12) {
      score -= 18;
      cons.push(`Zbyt du\u017ca zmienno\u015b\u0107 (${vol.toFixed(0)}% vs pr\u00f3g ${maxComfortVol.toFixed(0)}%)`);
    }

    if (ndEbitda !== null && ndEbitda > 4.0) {
      score -= 14;
      cons.push(`Wysoki d\u0142ug (ND/EBITDA ${ndEbitda.toFixed(1)}x)`);
    }

    if (fScore !== null) {
      if (fScore >= 7) {
        score += 10;
        pros.push(`Piotroski ${fScore}/9`);
      } else if (fScore <= 3) {
        score -= 14;
        cons.push(`S\u0142aby F-Score (${fScore}/9)`);
      }
    }

    if (archId === "dividend_rentier" || archId === "passive_core") {
      if (divY !== null && divY >= 4.5 && divY <= 12) {
        score += 22;
        pros.push(`Dywidenda ${divY.toFixed(1)}%`);
      } else if (divY === null || divY < 1.5) {
        score -= 18;
        cons.push("Brak istotnej dywidendy");
      }
      if (vol !== null && vol <= 32) {
        score += 12;
        pros.push(`Stabilna zmienno\u015b\u0107 (${vol.toFixed(0)}%)`);
      }
      if (roe !== null && roe >= 10) {
        score += 8;
        pros.push(`ROE ${roe.toFixed(1)}%`);
      } else if (roe !== null && roe < 0) {
        score -= 16;
        cons.push(`Ujemne ROE (${roe.toFixed(1)}%)`);
      }
      if (upside !== null && upside >= 10) {
        score += 8;
        pros.push(`Upside FV Pro +${upside.toFixed(0)}%`);
      }
    } else if (archId === "quality_value") {
      if (roic !== null && roic >= 12) {
        score += 16;
        pros.push(`Wysoki ROIC ${roic.toFixed(1)}%`);
      } else if (roic !== null && roic < 3) {
        score -= 12;
        cons.push(`Niski ROIC (${roic.toFixed(1)}%)`);
      }
      if (upside !== null && upside >= 15) {
        score += 18;
        pros.push(`Dyskonto FV Pro +${upside.toFixed(0)}%`);
      } else if (upside !== null && upside < -15) {
        score -= 18;
        cons.push(`Przewarto\u015bciowanie FV Pro (${upside.toFixed(0)}%)`);
      }
      if (fcf !== null && fcf > 0) {
        score += 8;
        pros.push("Dodatni FCF");
      } else if (fcf !== null && fcf < 0) {
        score -= 14;
        cons.push("Ujemny FCF");
      }
      if (rdcfSpread !== null && rdcfSpread <= 0) {
        score += 8;
        pros.push("Niskie oczekiwania w Reverse DCF");
      }
    } else if (archId === "garp") {
      if (revG !== null && revG >= 10) {
        score += 18;
        pros.push(`Wzrost przych. +${revG.toFixed(0)}%`);
      } else if (revG !== null && revG < 0) {
        score -= 16;
        cons.push(`Spadek przychod\u00f3w (${revG.toFixed(0)}%)`);
      }
      if (pe !== null && pe > 4 && pe <= 22) {
        score += 12;
        pros.push(`Rozs\u0105dne P/E ${pe.toFixed(1)}x`);
      } else if (pe !== null && pe > 35) {
        score -= 14;
        cons.push(`Drogie P/E (${pe.toFixed(1)}x)`);
      }
      if (upside !== null && upside >= 10) {
        score += 12;
        pros.push(`Upside FV Pro +${upside.toFixed(0)}%`);
      }
      if (distEma !== null && distEma > 0) {
        score += 8;
        pros.push("Trend > EMA200");
      }
    } else if (archId === "deep_value_contrarian") {
      if (upside !== null && upside >= 25) {
        score += 24;
        pros.push(`G\u0142\u0119bokie dyskonto +${upside.toFixed(0)}%`);
      } else if (upside !== null && upside < 0) {
        score -= 20;
        cons.push(`Brak marginesu bezpiecze\u0144stwa (${upside.toFixed(0)}%)`);
      }
      if (evEbitda !== null && evEbitda > 1 && evEbitda <= 7.5) {
        score += 12;
        pros.push(`Niskie EV/EBITDA ${evEbitda.toFixed(1)}x`);
      }
      if (pb !== null && pb > 0.1 && pb <= 1.2) {
        score += 8;
        pros.push(`Niskie P/B ${pb.toFixed(2)}x`);
      }
      if (pe !== null && pe > 28) {
        score -= 14;
        cons.push(`Wysokie P/E (${pe.toFixed(1)}x)`);
      }
    } else if (archId === "tactical_swing") {
      if (turn !== null && turn < 1000000) {
        score -= 22;
        cons.push(`Za ma\u0142y obr\u00f3t pod Swing (${Math.round(turn / 1000)} tys./d)`);
      } else if (turn !== null && turn >= 3000000) {
        score += 14;
        pros.push(`P\u0142ynno\u015b\u0107 ${(turn / 1e6).toFixed(1)} mln/d`);
      }
      if (distEma !== null && distEma > 0) {
        score += 18;
        pros.push(`Nad EMA200 (+${distEma.toFixed(1)}%)`);
      } else if (distEma !== null && distEma < -5) {
        score -= 20;
        cons.push(`Bessa pod EMA200 (${distEma.toFixed(1)}%)`);
      }
      if (perf3m !== null && perf3m > 5) {
        score += 12;
        pros.push(`Momentum 3M +${perf3m.toFixed(0)}%`);
      } else if (perf3m !== null && perf3m < -10) {
        score -= 12;
        cons.push(`S\u0142abe momentum 3M (${perf3m.toFixed(0)}%)`);
      }
      if (rsi !== null && rsi >= 42 && rsi <= 65) {
        score += 8;
        pros.push(`Zdrowe RSI ${rsi.toFixed(0)}`);
      }
    } else {
      if (upside !== null && upside >= 15) {
        score += 14;
        pros.push(`Factor Value (+${upside.toFixed(0)}%)`);
      } else if (upside !== null && upside < -15) {
        score -= 14;
        cons.push(`Negatywny Value (${upside.toFixed(0)}%)`);
      }
      if (roic !== null && roic >= 10) {
        score += 10;
        pros.push(`Factor Quality (ROIC ${roic.toFixed(0)}%)`);
      }
      if (distEma !== null && distEma > 0) {
        score += 10;
        pros.push("Factor Momentum (> EMA200)");
      } else if (distEma !== null && distEma < -10) {
        score -= 12;
        cons.push("S\u0142aby Momentum (< EMA200)");
      }
      if (turn !== null && turn >= 1000000) {
        score += 8;
        pros.push("Niski market impact");
      }
    }

    if (!pros.length) pros.push("Neutralne parametry rynkowe");
    if (!cons.length) cons.push("Ni\u017csze dopasowanie czynnikowe do tego profilu");

    scored.push({
      company: c,
      fitScore: Math.round(clamp(score, 0, 100)),
      pros: pros.slice(0, 3),
      cons: cons.slice(0, 3),
    });
  }

  const byBest = scored
    .slice()
    .sort((a, b) => b.fitScore - a.fitScore || String(a.company.ticker).localeCompare(String(b.company.ticker)));
  const byWorst = scored
    .slice()
    .sort((a, b) => a.fitScore - b.fitScore || String(a.company.ticker).localeCompare(String(b.company.ticker)));

  return {
    totalEvaluated: scored.length,
    recommended: byBest.slice(0, topN),
    avoided: byWorst.slice(0, topN),
  };
}

export function matchEtfsForProfile(etfs, profileResult) {
  const preferred = new Set(profileResult?.archetype?.preferredEtfs || []);
  const list = (etfs || []).slice();
  list.sort((a, b) => {
    const pa = preferred.has(String(a.ticker || "").toUpperCase()) ? 1 : 0;
    const pb = preferred.has(String(b.ticker || "").toUpperCase()) ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return String(a.ticker || "").localeCompare(String(b.ticker || ""));
  });
  return list.slice(0, 4);
}

// ==============================================================================
// BROWSER UI CONTROLLER FOR web/profiler.html
// ==============================================================================

function el(id) {
  return document.getElementById(id);
}

function fmtNum(v, digits = 1, suffix = "") {
  const n = toNum(v);
  if (n === null) return "\u2014";
  return `${n.toFixed(digits)}${suffix}`;
}

export function mountInvestorProfiler() {
  const root = el("investor-profiler-app");
  if (!root || root.dataset.mounted === "1") return;
  root.dataset.mounted = "1";

  let companies = [];
  let etfs = [];
  let answers = {};
  let radarChart = null;
  let currentStep = 0;
  let showAllSteps = false;

  const sectionGroups = [];
  {
    const map = new Map();
    for (const q of PROFILER_QUESTIONS) {
      if (!map.has(q.section)) map.set(q.section, []);
      map.get(q.section).push(q);
    }
    for (const [title, qs] of map.entries()) sectionGroups.push({ title, qs });
  }

  try {
    const saved = window.localStorage.getItem(PROFILER_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") answers = parsed;
    }
  } catch (_err) {
    answers = {};
  }

  function scrollToWizardTop() {
    (el("profiler-stepper") || el("profiler-questions-host"))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function updateProgress() {
    const count = Object.keys(answers).filter((k) => PROFILER_QUESTIONS.some((q) => q.id === k)).length;
    const total = PROFILER_QUESTIONS.length;
    const pct = Math.round((count / total) * 100);
    const lbl = el("profiler-progress-label");
    const bar = el("profiler-progress-fill");
    if (lbl) lbl.textContent = `Post\u0119p ankiety: ${count} / ${total} pyta\u0144 (${pct}%)`;
    if (bar) bar.style.width = `${pct}%`;
  }

  function renderStepper() {
    const stepHost = el("profiler-stepper");
    if (stepHost) {
      const shortNames = ["Horyzont", "Psychologia", "Filozofia", "Warsztat", "GPW", "Ryzyko"];
      stepHost.innerHTML = sectionGroups
        .map((grp, idx) => {
          const done = grp.qs.filter((q) => answers[q.id] !== undefined).length;
          const isDone = done === grp.qs.length;
          const isActive = !showAllSteps && idx === currentStep;
          return (
            `<button type="button" class="profiler-step-pill${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}" data-step-idx="${idx}">`
            + `${idx + 1}. ${shortNames[idx] || "Blok"}`
            + `<span>${done}/${grp.qs.length} pyta\u0144</span>`
            + `</button>`
          );
        })
        .join("");
    }
    const prevBtn = el("profiler-prev-btn");
    const nextBtn = el("profiler-next-btn");
    const modeBtn = el("profiler-view-mode-btn");
    if (prevBtn) prevBtn.disabled = showAllSteps || currentStep <= 0;
    if (nextBtn) nextBtn.disabled = showAllSteps || currentStep >= sectionGroups.length - 1;
    if (modeBtn) modeBtn.textContent = showAllSteps ? "Widok krok po kroku" : "Poka\u017c wszystkie 36 pyta\u0144";
  }

  function renderQuestions() {
    const host = el("profiler-questions-host");
    if (!host) return;

    let html = "";
    let qNum = 1;
    sectionGroups.forEach((grp, secIdx) => {
      const isHidden = !showAllSteps && secIdx !== currentStep;
      html += `<section class="profiler-axis-section" data-sec-idx="${secIdx}"${isHidden ? " hidden" : ""}><h2 class="profiler-axis-title">${grp.title}</h2>`;
      for (const q of grp.qs) {
        const chosen = answers[q.id];
        html += `<div class="profiler-q-card"><div class="profiler-q-text">${qNum}. ${q.text}</div><div class="profiler-options">`;
        q.options.forEach((opt, idx) => {
          const isSel = Number(chosen) === idx;
          html += `<label class="profiler-opt-label${isSel ? " is-selected" : ""}">`
            + `<input type="radio" name="${q.id}" value="${idx}" data-qid="${q.id}"${isSel ? " checked" : ""} />`
            + `<span>${opt.label}</span></label>`;
        });
        html += `</div></div>`;
        qNum += 1;
      }
      html += `</section>`;
    });
    host.innerHTML = html;
    renderStepper();
    updateProgress();
  }

  function renderRadar(profile) {
    const host = el("profiler-radar-chart");
    if (!host || !window.echarts) return;
    if (!radarChart || radarChart.isDisposed()) {
      radarChart = window.echarts.init(host, null, { renderer: "canvas" });
    }
    radarChart.setOption({
      backgroundColor: "#0c0d10",
      tooltip: {},
      radar: {
        radius: "65%",
        indicator: PROFILER_AXES.map((a) => ({ name: a.label, max: 100 })),
        axisName: { color: "#aeb4bf", fontSize: 11 },
        splitArea: { areaStyle: { color: ["rgba(8,153,129,0.03)", "rgba(8,153,129,0.08)"] } },
        splitLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } },
        axisLine: { lineStyle: { color: "rgba(148,163,184,0.2)" } },
      },
      series: [
        {
          type: "radar",
          data: [
            {
              value: PROFILER_AXES.map((a) => profile.axes[a.id]),
              name: profile.archetype.name,
              areaStyle: { color: "rgba(8, 153, 129, 0.24)" },
              lineStyle: { color: "#089981", width: 2.2 },
              itemStyle: { color: "#089981" },
            },
          ],
        },
      ],
    }, true);
  }

  function renderResult() {
    const resSection = el("profiler-results-section");
    if (!resSection) return;
    const profile = evaluateInvestorProfile(answers);
    const arch = profile.archetype;
    const matched = matchStocksForProfile(companies, profile, 10);
    const matchedEtfs = matchEtfsForProfile(etfs, profile);

    resSection.hidden = false;

    const summaryEl = el("profiler-archetype-card");
    if (summaryEl) {
      summaryEl.innerHTML =
        `<span class="profiler-archetype-badge">Profil ryzyka: ${profile.riskBand} \u00b7 Odpowiedzi: ${profile.answeredCount}/${profile.totalQuestions}</span>`
        + `<h2 class="profiler-arch-title">${arch.name}</h2>`
        + `<p class="profiler-tagline">${arch.tagline}</p>`
        + `<p class="profiler-portrait">${arch.whoYouAre}</p>`
        + `<div class="profiler-mini-pair">`
        + `<div class="profiler-mini-box is-pos"><div class="profiler-mini-lbl">Twoje naturalne przewagi</div><ul class="profiler-list">${arch.strengths.map((s) => `<li>${s}</li>`).join("")}</ul></div>`
        + `<div class="profiler-mini-box is-neg"><div class="profiler-mini-lbl">Twoje \u015blepe punkty (uwaga!)</div><ul class="profiler-list">${arch.blindSpots.map((s) => `<li>${s}</li>`).join("")}</ul></div>`
        + `</div>`
        + `<div class="ultra-kpi-grid" style="margin-bottom:0;">`
        + `<div class="ultra-kpi-card"><div class="ultra-kpi-label">Modelowa alokacja</div><div style="font-size:12.5px;color:#f4f6f9;line-height:1.45;">${arch.allocation}</div></div>`
        + `<div class="ultra-kpi-card"><div class="ultra-kpi-label">Zasady pozycji i ryzyka</div><div style="font-size:12.5px;color:#f4f6f9;line-height:1.45;">${arch.positionRules}</div></div>`
        + `</div>`;
    }

    const axisBars = el("profiler-axis-bars");
    if (axisBars) {
      axisBars.innerHTML = PROFILER_AXES.map((a) => {
        const val = profile.axes[a.id];
        return (
          `<div class="profiler-axis-bar-item">`
          + `<div class="profiler-axis-bar-top"><span>${a.label}</span><strong>${val}/100</strong></div>`
          + `<div class="profiler-axis-bar-track"><div class="profiler-axis-bar-fill" style="width:${val}%;"></div></div>`
          + `</div>`
        );
      }).join("");
    }

    const mentorsEl = el("profiler-mentors-grid");
    if (mentorsEl) {
      mentorsEl.innerHTML = arch.famousInvestors
        .map(
          (m) =>
            `<div class="profiler-ref-tile">`
            + `<div class="profiler-ref-name">${m.name}</div>`
            + `<div class="profiler-ref-meta">${m.role}</div>`
            + `<p class="profiler-ref-desc">${m.note}</p>`
            + `</div>`,
        )
        .join("");
    }

    const booksEl = el("profiler-books-grid");
    if (booksEl) {
      booksEl.innerHTML = arch.books
        .map(
          (b) =>
            `<div class="profiler-ref-tile">`
            + `<div class="profiler-ref-name">${b.title}</div>`
            + `<div class="profiler-ref-meta">${b.author}</div>`
            + `<p class="profiler-ref-desc">${b.why}</p>`
            + `</div>`,
        )
        .join("");
    }

    const setUl = (id, items) => {
      const node = el(id);
      if (node) node.innerHTML = items.map((x) => `<li>${x}</li>`).join("");
    };
    setUl("profiler-good-fa-list", arch.goodFa);
    setUl("profiler-bad-fa-list", arch.badFa);
    setUl("profiler-good-ta-list", arch.goodTa);
    setUl("profiler-bad-ta-list", arch.badTa);
    setUl("profiler-watch-list", arch.watchList);
    setUl("profiler-avoid-list", arch.avoidList);

    const recBody = el("profiler-recommended-body");
    if (recBody) {
      recBody.innerHTML = matched.recommended
        .map(({ company: c, fitScore, pros }) => {
          const tags = pros.map((p) => `<span class="profiler-tag-ok">${p}</span>`).join("");
          return (
            `<tr>`
            + `<td><b>${c.ticker}</b></td>`
            + `<td>${c.name || ""}</td>`
            + `<td><b>${fitScore}/100</b></td>`
            + `<td>${fmtNum(c.price, 2, " z\u0142")}</td>`
            + `<td>${fmtNum(c.upside_pro_pct, 1, "%")}</td>`
            + `<td>${fmtNum(c.div_yield_pct, 1, "%")}</td>`
            + `<td>${fmtNum(c.volatility_ann_pct, 0, "%")}</td>`
            + `<td><div class="profiler-reason-tags">${tags}</div></td>`
            + `<td>`
            + `<a class="ultra-link-pill" href="report.html?ticker=${encodeURIComponent(c.ticker)}">Raport A4</a>`
            + `<a class="ultra-link-pill" href="charts.html?ticker=${encodeURIComponent(c.ticker)}">Wykres</a>`
            + `<a class="ultra-link-pill" href="stocks.html?ticker=${encodeURIComponent(c.ticker)}">Karta</a>`
            + `</td>`
            + `</tr>`
          );
        })
        .join("");
    }

    const avBody = el("profiler-avoided-body");
    if (avBody) {
      avBody.innerHTML = matched.avoided
        .map(({ company: c, fitScore, cons }) => {
          const tags = cons.map((p) => `<span class="profiler-tag-warn">${p}</span>`).join("");
          return (
            `<tr>`
            + `<td><b>${c.ticker}</b></td>`
            + `<td>${c.name || ""}</td>`
            + `<td>${fitScore}/100</td>`
            + `<td>${fmtNum(c.price, 2, " z\u0142")}</td>`
            + `<td>${fmtNum(c.upside_pro_pct, 1, "%")}</td>`
            + `<td>${fmtNum(c.volatility_ann_pct, 0, "%")}</td>`
            + `<td><div class="profiler-reason-tags">${tags}</div></td>`
            + `</tr>`
          );
        })
        .join("");
    }

    const etfHost = el("profiler-etf-grid");
    if (etfHost) {
      etfHost.innerHTML = matchedEtfs
        .map(
          (e) =>
            `<div class="ultra-kpi-card">`
            + `<div class="ultra-kpi-label">${e.ticker} \u00b7 ${e.category || "ETF GPW"}</div>`
            + `<div style="font-size:13px;font-weight:700;color:#f4f6f9;margin-bottom:4px;">${e.name || e.ticker}</div>`
            + `<div style="font-size:12px;color:#858c98;">Kurs: ${fmtNum(e.price ?? e.last_price, 2, " z\u0142")} \u00b7 TER: ${fmtNum(e.ter_pct ?? e.ter, 2, "%")}</div>`
            + `</div>`,
        )
        .join("");
    }

    setTimeout(() => {
      renderRadar(profile);
      if (radarChart && !radarChart.isDisposed()) radarChart.resize();
    }, 30);
  }

  el("profiler-questions-host")?.addEventListener("change", (ev) => {
    const inp = ev.target;
    if (!inp || !inp.dataset.qid) return;
    answers[inp.dataset.qid] = Number(inp.value);
    try {
      window.localStorage.setItem(PROFILER_STORAGE_KEY, JSON.stringify(answers));
    } catch (_err) {
      // ignore
    }
    const card = inp.closest(".profiler-q-card");
    if (card) {
      card.querySelectorAll(".profiler-opt-label").forEach((l) => l.classList.remove("is-selected"));
      inp.closest(".profiler-opt-label")?.classList.add("is-selected");
    }
    renderStepper();
    updateProgress();
  });

  el("profiler-stepper")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-step-idx]");
    if (!btn) return;
    showAllSteps = false;
    currentStep = Number(btn.dataset.stepIdx) || 0;
    renderQuestions();
    scrollToWizardTop();
  });

  el("profiler-prev-btn")?.addEventListener("click", () => {
    if (currentStep > 0) {
      currentStep -= 1;
      renderQuestions();
      scrollToWizardTop();
    }
  });

  el("profiler-next-btn")?.addEventListener("click", () => {
    if (currentStep < sectionGroups.length - 1) {
      currentStep += 1;
      renderQuestions();
      scrollToWizardTop();
    }
  });

  el("profiler-view-mode-btn")?.addEventListener("click", () => {
    showAllSteps = !showAllSteps;
    renderQuestions();
  });

  el("profiler-print-btn")?.addEventListener("click", () => window.print());

  el("profiler-submit-btn")?.addEventListener("click", () => {
    renderResult();
    el("profiler-results-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  el("profiler-demo-fill-btn")?.addEventListener("click", () => {
    PROFILER_QUESTIONS.forEach((q, idx) => {
      answers[q.id] = idx % 2 === 0 ? 2 : 1;
    });
    try {
      window.localStorage.setItem(PROFILER_STORAGE_KEY, JSON.stringify(answers));
    } catch (_err) {
      // ignore
    }
    renderQuestions();
    renderResult();
  });

  el("profiler-reset-btn")?.addEventListener("click", () => {
    answers = {};
    try {
      window.localStorage.removeItem(PROFILER_STORAGE_KEY);
    } catch (_err) {
      // ignore
    }
    currentStep = 0;
    renderQuestions();
    const res = el("profiler-results-section");
    if (res) res.hidden = true;
  });

  window.addEventListener("resize", () => {
    if (radarChart && !radarChart.isDisposed()) radarChart.resize();
  });

  renderQuestions();

  Promise.all([
    fetch("data/stocks_bundle.json").then((r) => (r.ok ? r.json() : null)),
    fetch("data/etf_bundle.json").then((r) => (r.ok ? r.json() : null)),
  ])
    .then(([sb, eb]) => {
      companies = sb?.companies || [];
      etfs = eb?.etfs || [];
      if (Object.keys(answers).length >= 10) {
        renderResult();
      }
    })
    .catch(() => {
      // Non-blocking fallback
    });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountInvestorProfiler());
  } else {
    mountInvestorProfiler();
  }
}
