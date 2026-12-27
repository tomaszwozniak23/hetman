/**
 * HETMAN Ultra Studio — Stage 3A:
 * Investor Profiler (18 questions, 6 axes, 7 archetypes, live 140 GPW stocks + 12 ETFs recommendation & avoidance engine)
 */

export const PROFILER_STORAGE_KEY = "hetman_investor_profile_v1";

export const PROFILER_AXES = [
  { id: "horizon", label: "Horyzont i p\u0142ynno\u015b\u0107" },
  { id: "risk", label: "Tolerancja ryzyka i DD" },
  { id: "growth", label: "Value vs Growth/Momentum" },
  { id: "activity", label: "Czas i warsztat" },
  { id: "income", label: "Preferencja dywidend" },
  { id: "quant", label: "Systematyka i dane" },
];

export const PROFILER_QUESTIONS = [
  // 1. Horyzont i plynnosc
  {
    id: "q1_horizon",
    axis: "horizon",
    section: "1. Horyzont czasowy i p\u0142ynno\u015b\u0107 kapita\u0142u",
    text: "Kiedy najwcze\u015bniej mo\u017cesz potrzebowa\u0107 wi\u0119kszo\u015bci inwestowanego kapita\u0142u?",
    options: [
      { label: "Poni\u017cej 12 miesi\u0119cy — potrzebuj\u0119 szybkiego dost\u0119pu", scores: { horizon: 15, risk: 20 } },
      { label: "1\u20133 lata (np. wk\u0142ad w\u0142asny, wi\u0119kszy wydatek)", scores: { horizon: 40, risk: 40 } },
      { label: "3\u20137 lat — buduj\u0119 maj\u0105tek bez presji na natychmiastow\u0105 wyp\u0142at\u0119", scores: { horizon: 75, risk: 70 } },
      { label: "10+ lat (IKE/IKZE, wolno\u015b\u0107 finansowa, procent sk\u0142adany)", scores: { horizon: 95, risk: 85 } },
    ],
  },
  {
    id: "q2_cashflow",
    axis: "horizon",
    section: "1. Horyzont czasowy i p\u0142ynno\u015b\u0107 kapita\u0142u",
    text: "Jak wygl\u0105da Twoja poduszka finansowa i regularne dop\u0142aty do portfela?",
    options: [
      { label: "Brak poduszki — inwestuj\u0119 jednorazowe oszcz\u0119dno\u015bci", scores: { horizon: 20, risk: 15, income: 60 } },
      { label: "Mam 3\u20136 mies. poduszki, dop\u0142acam nieregularnie", scores: { horizon: 55, risk: 50 } },
      { label: "Mam 6+ mies. poduszki i sta\u0142e miesi\u0119czne dop\u0142aty (DCA)", scores: { horizon: 85, risk: 75 } },
      { label: "Du\u017ce nadwy\u017cki got\u00f3wki — spadki traktuj\u0119 jako okazj\u0119 do zakup\u00f3w", scores: { horizon: 95, risk: 90 } },
    ],
  },
  {
    id: "q3_goal",
    axis: "income",
    section: "1. Horyzont czasowy i p\u0142ynno\u015b\u0107 kapita\u0142u",
    text: "Co jest Twoim g\u0142\u00f3wnym celem inwestycyjnym na GPW i rynkach globalnych?",
    options: [
      { label: "Ochrona si\u0142y nabywczej powy\u017cej inflacji przy niskiej zmienno\u015bci", scores: { risk: 20, income: 75, growth: 20, activity: 20 } },
      { label: "Regularny strumie\u0144 dywidend i odsetek co roku", scores: { risk: 45, income: 95, growth: 25 } },
      { label: "D\u0142ugoterminowe pobicie indeksu WIG/MSCI przez selekcj\u0119 dobrych sp\u00f3\u0142ek", scores: { risk: 70, income: 40, growth: 65, activity: 75 } },
      { label: "Maksymalizacja stopy zwrotu przez dynamiczne trendy i okazje", scores: { risk: 95, income: 10, growth: 95, activity: 90 } },
    ],
  },

  // 2. Psychologia i drawdown
  {
    id: "q4_dd25",
    axis: "risk",
    section: "2. Psychologia i odporno\u015b\u0107 na obsuni\u0119cia (Drawdown)",
    text: "Tw\u00f3j portfel akcji spada w 3 miesi\u0105ce o -25% mimo \u017ce fundamenty sp\u00f3\u0142ek pozostaj\u0105 bez zmian. Co robisz?",
    options: [
      { label: "Sprzedaj\u0119 wi\u0119kszo\u015b\u0107, \u017ceby nie straci\u0107 wi\u0119cej — nie mog\u0119 spa\u0107", scores: { risk: 10, horizon: 25 } },
      { label: "Redukuj\u0119 najbardziej zmienne pozycje i czekam w got\u00f3wce/obligacjach", scores: { risk: 35, activity: 45 } },
      { label: "Nic nie zmieniam, trzymam plan i rebalansuj\u0119 zgodnie z harmonogramem", scores: { risk: 70, quant: 70 } },
      { label: "Dokupuj\u0119 ze spokojem najlepsze pozycje z wi\u0119kszym marginesem bezpiecze\u0144stwa", scores: { risk: 95, horizon: 90 } },
    ],
  },
  {
    id: "q5_maxdd",
    axis: "risk",
    section: "2. Psychologia i odporno\u015b\u0107 na obsuni\u0119cia (Drawdown)",
    text: "Jakie maksymalne przej\u015bciowe obsuni\u0119cie ca\u0142ego portfela potrafisz zaakceptowa\u0107 bez z\u0142amania strategii?",
    options: [
      { label: "Maksymalnie -8% do -10%", scores: { risk: 15, income: 80 } },
      { label: "Do -18% (poziom zbalansowanego portfela)", scores: { risk: 45, income: 60 } },
      { label: "Do -30% (typowy rynek akcji)", scores: { risk: 75, growth: 65 } },
      { label: "Nawet -45%, je\u015bli oczekiwana asymetria zysku jest tego warta", scores: { risk: 98, growth: 85 } },
    ],
  },
  {
    id: "q6_fomo",
    axis: "quant",
    section: "2. Psychologia i odporno\u015b\u0107 na obsuni\u0119cia (Drawdown)",
    text: "Gor\u0105ca sp\u00f3\u0142ka z X/forum uros\u0142a +70% w miesi\u0105c przy C/Z = 60 i ujemnym FCF. Twoja reakcja?",
    options: [
      { label: "Wchodz\u0119 ma\u0142\u0105 pozycj\u0105 na momentum z ciasnym Stop-Lossem ATR", scores: { growth: 90, risk: 85, activity: 85, quant: 65 } },
      { label: "Wchodz\u0119, bo boj\u0119 si\u0119, \u017ce poci\u0105g odjedzie (FOMO)", scores: { risk: 75, growth: 80, quant: 15 } },
      { label: "Sprawdzam najpierw Reverse DCF, F-Score i \u017ar\u00f3d\u0142o wzrostu — bez danych nie tykam", scores: { quant: 90, activity: 80, growth: 45 } },
      { label: "Ca\u0142kowicie ignoruj\u0119 — takie sp\u00f3\u0142ki \u0142ami\u0105 moje zasady bezpiecze\u0144stwa", scores: { risk: 30, income: 75, growth: 15, quant: 75 } },
    ],
  },

  // 3. Poglad ekonomiczny i filozofia
  {
    id: "q7_emh",
    axis: "activity",
    section: "3. Pogl\u0105d ekonomiczny i filozofia rynkowa",
    text: "Jak oceniasz efektywno\u015b\u0107 rynku kapita\u0142owego (szczeg\u00f3lnie na GPW)?",
    options: [
      { label: "Rynki s\u0105 niemal efektywne — najlepiej kupi\u0107 tanie ETF-y i nie przep\u0142aca\u0107 za aktywno\u015b\u0107", scores: { activity: 10, quant: 65, risk: 40 } },
      { label: "Du\u017ce sp\u00f3\u0142ki s\u0105 dobrze wycenione, ale na mWIG40/sWIG80 cz\u0119sto wida\u0107 nieefektywno\u015bci", scores: { activity: 75, growth: 55, quant: 70 } },
      { label: "Rynek jest emocjonalny — dobre sprawozdania i DCF daj\u0105 trwa\u0142\u0105 przewag\u0119", scores: { activity: 85, growth: 40, quant: 75 } },
      { label: "Przewag\u0119 daj\u0105 mierzalne czynniki statystyczne (Value, Momentum, Quality, re\u017cimy)", scores: { activity: 80, quant: 98, growth: 65 } },
    ],
  },
  {
    id: "q8_philosophy",
    axis: "growth",
    section: "3. Pogl\u0105d ekonomiczny i filozofia rynkowa",
    text: "Kt\u00f3ra filozofia inwestycyjna jest najbli\u017csza Twojemu sercu?",
    options: [
      { label: "Deep Value / Kontrarianizm — kupuj tanio to, czego inni si\u0119 boj\u0105 (niskie P/E, P/B, du\u017cy MoS)", scores: { growth: 15, risk: 75, income: 55, activity: 80 } },
      { label: "Quality Compounders (Buffett/Munger) — wysoki ROIC, mocna got\u00f3wka, rozs\u0105dna cena", scores: { growth: 45, risk: 55, income: 60, horizon: 85 } },
      { label: "GARP (Peter Lynch) — dynamiczny wzrost zysk\u00f3w, ale bez absurdalnych mno\u017cnik\u00f3w", scores: { growth: 72, risk: 70, income: 30, activity: 75 } },
      { label: "Trend Following / Momentum — kupuj lider\u00f3w w trendzie wzrostowym, tnij straty szybko", scores: { growth: 95, risk: 85, income: 10, activity: 90, quant: 80 } },
    ],
  },
  {
    id: "q9_macro",
    axis: "quant",
    section: "3. Pogl\u0105d ekonomiczny i filozofia rynkowa",
    text: "Jak\u0105 rol\u0119 w Twoich decyzjach odgrywa makroekonomia (stopy NBP, inflacja, cykl koniunkturalny)?",
    options: [
      { label: "Kluczow\u0105 — dostosowuj\u0119 alokacj\u0119 akcji, obligacji i sektor\u00f3w do cyklu makro", scores: { quant: 80, activity: 70, risk: 50 } },
      { label: "Pomocnicz\u0105 — makro s\u0142u\u017cy mi do oceny ryzyka i WACC, ale wybieram konkretne sp\u00f3\u0142ki", scores: { quant: 70, activity: 75, growth: 55 } },
      { label: "Minimaln\u0105 — skupiam si\u0119 na wykresie, cenie i sile relatywnej", scores: { growth: 85, activity: 85, quant: 60 } },
      { label: "Ignoruj\u0119 prognozy makro — po prostu regularnie kupuj\u0119 szeroki rynek", scores: { activity: 15, horizon: 85, risk: 45 } },
    ],
  },

  // 4. Czas i warsztat
  {
    id: "q10_time",
    axis: "activity",
    section: "4. Czas i warsztat analityczny",
    text: "Ile czasu tygodniowo mo\u017cesz realnie i regularnie po\u015bwi\u0119ci\u0107 na rynki?",
    options: [
      { label: "Mniej ni\u017c 1 godzin\u0119 miesi\u0119cznie — chc\u0119 systemu niemal bezobs\u0142ugowego", scores: { activity: 10, horizon: 80 } },
      { label: "1\u20133 godziny tygodniowo (przegl\u0105d weekendowy i wyniki kwartalne)", scores: { activity: 50, quant: 55 } },
      { label: "4\u20138 godzin tygodniowo (raporty sp\u00f3\u0142ek, skaner, wykresy)", scores: { activity: 80, quant: 75 } },
      { label: "10+ godzin tygodniowo — aktywnie testuj\u0119 strategie, backtesty i \u015bledz\u0119 sesje", scores: { activity: 98, quant: 90 } },
    ],
  },
  {
    id: "q11_financials",
    axis: "quant",
    section: "4. Czas i warsztat analityczny",
    text: "Jak pewnie czujesz si\u0119 w czytaniu sprawozda\u0144 finansowych (RZiS, bilans, przep\u0142ywy CFO/FCF)?",
    options: [
      { label: "Dopiero si\u0119 ucz\u0119 — wol\u0119 proste, gotowe wska\u017aniki i fundusze ETF", scores: { activity: 20, quant: 25 } },
      { label: "Rozumiem podstawy (P/E, ROE, zad\u0142u\u017cenie, dywidenda)", scores: { activity: 50, quant: 50 } },
      { label: "Samodzielnie oceniam mar\u017ce, konwersj\u0119 FCF, ROIC i komunikaty ESPI", scores: { activity: 85, quant: 80 } },
      { label: "Buduj\u0119 w\u0142asne modele DCF/Reverse DCF, testy statystyczne i backtesty", scores: { activity: 95, quant: 98 } },
    ],
  },
  {
    id: "q12_ta_vs_fa",
    axis: "growth",
    section: "4. Czas i warsztat analityczny",
    text: "Jak \u0142\u0105czysz analiz\u0119 fundamentaln\u0105 (FA) z analiz\u0105 techniczn\u0105 (TA)?",
    options: [
      { label: "100% fundamenty i wycena — wykres s\u0142u\u017cy mi najwy\u017cej do podgl\u0105du historii", scores: { growth: 30, income: 70, activity: 60 } },
      { label: "80% fundamenty + 20% technika (EMA200/RSI do timingu wej\u015bcia)", scores: { growth: 55, quant: 75, activity: 75 } },
      { label: "50/50 — szukam mocnych fundamentalnie sp\u00f3\u0142ek wybijaj\u0105cych si\u0119 technicznie", scores: { growth: 78, quant: 80, activity: 85 } },
      { label: "80%+ technika, price action, zmienno\u015b\u0107 ATR i si\u0142a relatywna", scores: { growth: 95, risk: 85, activity: 95, income: 10 } },
    ],
  },

  // 5. Specyfika GPW
  {
    id: "q13_dividends",
    axis: "income",
    section: "5. Preferencje strukturalne na GPW",
    text: "Jak wa\u017cna jest dla Ciebie regularna wyp\u0142ata dywidendy przez sp\u00f3\u0142k\u0119?",
    options: [
      { label: "Kluczowa — preferuj\u0119 sp\u00f3\u0142ki z dywidend\u0105 5%+ i stabilnym cashflow", scores: { income: 98, growth: 20, risk: 40 } },
      { label: "Mile widziana (2\u20135%), ale wa\u017cniejsza jest ca\u0142kowita stopa zwrotu", scores: { income: 65, growth: 50 } },
      { label: "Oboj\u0119tna — je\u015bli sp\u00f3\u0142ka ma wysoki ROIC, wol\u0119 \u017ceby reinwestowa\u0142a zyski", scores: { income: 25, growth: 78 } },
      { label: "Nie patrz\u0119 na dywidend\u0119 — liczy si\u0119 dynamika kursu i katalizatory", scores: { income: 5, growth: 92, risk: 85 } },
    ],
  },
  {
    id: "q14_liquidity",
    axis: "risk",
    section: "5. Preferencje strukturalne na GPW",
    text: "Jaki segment p\u0142ynno\u015bci na GPW akceptujesz w swoim portfelu?",
    options: [
      { label: "Wy\u0142\u0105cznie najp\u0142ynniejsze blue chipy (WIG20) i fundusze ETF", scores: { risk: 30, activity: 30, income: 65 } },
      { label: "WIG20 + mWIG40 (obroty min. 1\u20132 mln z\u0142 dziennie)", scores: { risk: 60, activity: 65 } },
      { label: "Ca\u0142y rynek g\u0142\u00f3wny z sWIG80 — akceptuj\u0119 wi\u0119kszy spread za okazj\u0119 wycenow\u0105", scores: { risk: 80, activity: 85, growth: 65 } },
      { label: "Szukam te\u017c ma\u0142ych, niedostrzeganych sp\u00f3\u0142ek z wysok\u0105 bet\u0105 i asymetri\u0105", scores: { risk: 95, activity: 90, growth: 85 } },
    ],
  },
  {
    id: "q15_governance",
    axis: "quant",
    section: "5. Preferencje strukturalne na GPW",
    text: "Jak podchodzisz do sp\u00f3\u0142ek Skarbu Pa\u0144stwa i bran\u017c cyklicznych (surowce, energetyka)?",
    options: [
      { label: "Unikam ryzyka politycznego i wysokiej cykliczno\u015bci — wol\u0119 prywatne biznesy quality", scores: { quant: 75, growth: 60, income: 40 } },
      { label: "Akceptuj\u0119 je g\u0142\u00f3wnie dla wysokiej dywidendy przy niskiej wycenie", scores: { income: 85, growth: 25 } },
      { label: "Rozgrywam je taktycznie na do\u0142kach cyklu i przy silnym trendzie technicznym", scores: { risk: 80, activity: 85, growth: 70 } },
      { label: "Nie dziel\u0119 sp\u00f3\u0142ek emocjonalnie — decyduje twardy model i wycena", scores: { quant: 95, risk: 70 } },
    ],
  },

  // 6. Zarzadzanie ryzykiem
  {
    id: "q16_concentration",
    axis: "risk",
    section: "6. Zarz\u0105dzanie ryzykiem i pozycj\u0105",
    text: "Jak\u0105 struktur\u0119 portfela wolisz w praktyce?",
    options: [
      { label: "Szeroka dywersyfikacja (2\u20134 globalne/polskie ETF-y + obligacje skarbowe)", scores: { risk: 25, activity: 15, income: 60 } },
      { label: "Zdywersyfikowany portfel 12\u201320 sp\u00f3\u0142ek (max 8\u201310% na sp\u00f3\u0142k\u0119)", scores: { risk: 55, quant: 75 } },
      { label: "Skoncentrowany portfel 6\u201310 najlepszych pomys\u0142\u00f3w (do 15% na pozycj\u0119)", scores: { risk: 80, activity: 85 } },
      { label: "Dynamiczne rotowanie 4\u20138 pozycji z twardym sizingiem ryzyka na transakcj\u0119", scores: { risk: 92, activity: 95, quant: 85, growth: 85 } },
    ],
  },
  {
    id: "q17_stoploss",
    axis: "quant",
    section: "6. Zarz\u0105dzanie ryzykiem i pozycj\u0105",
    text: "Kiedy zamykasz stratn\u0105 pozycj\u0119 akcyjn\u0105?",
    options: [
      { label: "Zawsze na sztywnym Stop-Lossie (np. 2\u00d7ATR lub prze\u0142amanie wsparcia)", scores: { quant: 85, growth: 85, activity: 85, risk: 75 } },
      { label: "Gdy zostan\u0105 z\u0142amane fundamentalne Kill Criteria (spadek mar\u017c, zad\u0142u\u017cenie, utrata tezy)", scores: { quant: 85, horizon: 80, growth: 45 } },
      { label: "Prawie nigdy nie sprzedaj\u0119 ze strat\u0105 — czekam latami na odbicie", scores: { quant: 20, horizon: 65, risk: 40 } },
      { label: "Nie wybieram pojedynczych sp\u00f3\u0142ek, tylko rebalansuj\u0119 ETF-y i obligacje", scores: { activity: 15, quant: 70, risk: 30 } },
    ],
  },
  {
    id: "q18_derivatives",
    axis: "quant",
    section: "6. Zarz\u0105dzanie ryzykiem i pozycj\u0105",
    text: "Czy korzystasz (lub chcesz korzysta\u0107) z opcji, kr\u00f3tkiej sprzeda\u017cy albo symulacji portfelowych?",
    options: [
      { label: "Absolutnie nie — tylko proste akcje/ETF/obligacje bez d\u017awigni", scores: { risk: 30, quant: 40, income: 70 } },
      { label: "Tylko d\u0142ugie pozycje (Long-Only), ale z optymalizacj\u0105 wag i VaR", scores: { risk: 60, quant: 80 } },
      { label: "Tak — chc\u0119 zabezpiecza\u0107 portfel (hedging) lub rozgrywa\u0107 pary relatywne", scores: { risk: 80, quant: 95, activity: 85 } },
      { label: "Tak — aktywnie handluj\u0119 w obie strony (Long/Short) i testuj\u0119 algorytmy", scores: { risk: 95, quant: 98, activity: 95, growth: 85 } },
    ],
  },
];

export const INVESTOR_ARCHETYPES = {
  passive_core: {
    id: "passive_core",
    name: "Pasywny Alokator Rdzeniowy (Core ETF + Obligacje)",
    tagline: "Maksymalna dyscyplina, niskie koszty, zero stresu i pe\u0142ne wykorzystanie procentu sk\u0142adanego.",
    allocation: "55% ETF akcyjne (All-World / WIG20TR / mWIG40TR) \u00b7 35% Obligacje skarbowe (EDO/COI/TOS) \u00b7 10% Got\u00f3wka / satelity",
    positionRules: "Brak selekcji pojedynczych sp\u00f3\u0142ek o wysokiej zmienno\u015bci; rebalansing 1\u20132 razy w roku; sta\u0142e dop\u0142aty miesi\u0119czne (DCA).",
    approach: "Twoj\u0105 najwi\u0119ksz\u0105 przewag\u0105 nie jest wy\u015bcig z algorytmami, lecz niski koszt (TER), ulga podatkowa (IKE/IKZE) oraz brak b\u0142\u0119d\u00f3w behawioralnych. Trzon portfela buduj na szerokich indeksach i obligacjach detalicznych.",
    fundamentalMetrics: [
      "Koszt ca\u0142kowity TER funduszu ETF (< 0,50% rocznie) oraz b\u0142\u0105d odwzorowania (Tracking Difference)",
      "Realna stopa zwrotu ponad inflacj\u0119 CPI (wzorzec Fishera dla obligacji EDO/COI)",
      "Szeroka wycena ca\u0142ego rynku (C/Z i C/WK dla WIG / MSCI World) przy rocznym rebalansingu",
      "Korelacja mi\u0119dzy klasami aktyw\u00f3w (akcje vs obligacje skarbowe)",
    ],
    technicalMetrics: [
      "Wy\u0142\u0105cznie interwa\u0142 tygodniowy/miesi\u0119czny (W1/M1) i odleg\u0142o\u015b\u0107 od SMA200 do oceny klimatu rynkowego",
      "Max Drawdown portfela (monitorowany kwartalnie, nie codziennie)",
    ],
    avoidNoise: [
      "Codzienne wykresy \u015bwiecowe, oscylatory kr\u00f3tkoterminowe (Stoch/CCI) i szum z medi\u00f3w spo\u0142eczno\u015bciowych",
      "Spekulacyjne sp\u00f3\u0142ki o zmienno\u015bci > 50% rocznie bez stabilnych przep\u0142yw\u00f3w",
    ],
    preferredEtfs: ["ETFBW20TR", "ETFBM40TR", "ETFBS80TR", "ETFBSPXPL", "ETFBTBSP"],
  },
  dividend_rentier: {
    id: "dividend_rentier",
    name: "Rentier Dywidendowy (Income & Fortress Balance Sheet)",
    tagline: "Stabilna got\u00f3wka na koncie, mocny bilans i ochrona przed inflacj\u0105 przez rosn\u0105ce dywidendy.",
    allocation: "60% Sp\u00f3\u0142ki dywidendowe GPW (10\u201315 pozycji) \u00b7 25% Obligacje / ETF dywidendowe \u00b7 15% Rezerwa got\u00f3wkowa",
    positionRules: "Maksymalnie 8\u201310% portfela w jednej sp\u00f3\u0142ce; maks. 25% w jednym sektorze; reinwestycja dywidend na IKE/IKZE.",
    approach: "Szukasz biznes\u00f3w dojrza\u0142ych, generuj\u0105cych realn\u0105 got\u00f3wk\u0119 (FCF) z bezpiecznym wska\u017anikiem wyp\u0142aty. Twoim g\u0142\u00f3wnym wrogiem jest tzw. pu\u0142apka dywidendowa (wysoka stopa wynikaj\u0105ca z za\u0142amania kursu i spadaj\u0105cych zysk\u00f3w).",
    fundamentalMetrics: [
      "Stopa dywidendy (4\u20139%) w po\u0142\u0105czeniu ze wska\u017anikiem wyp\u0142aty z FCF (Payout FCF < 85%)",
      "D\u0142ug netto / EBITDA (< 2,5x) oraz pokrycie odsetek",
      "ROE (> 10%) i stabilno\u015b\u0107 przep\u0142yw\u00f3w operacyjnych (CFO > Zysk netto)",
      "Piotroski F-Score (>= 6/9) jako filtr kondycji finansowej",
    ],
    technicalMetrics: [
      "Dystans do EMA200 (unikanie \u0142apania spadaj\u0105cych no\u017cy w g\u0142\u0119bokiej bessie)",
      "RSI(14) na interwale W1 (dokupowanie w strefie 35\u201348 przy zdrowych fundamentach)",
      "Roczna zmienno\u015b\u0107 (< 38%) i p\u0142ynno\u015b\u0107 20D (> 500 tys. z\u0142)",
    ],
    avoidNoise: [
      "Sp\u00f3\u0142ki z zerow\u0105 dywidend\u0105, ujemnym FCF i wycen\u0105 opart\u0105 na obietnicach za 5 lat",
      "Intradayowe wybicia i goni\u0119ce za hype'em sp\u00f3\u0142ki o P/E > 40",
    ],
    preferredEtfs: ["ETFBW20TR", "ETFBDIVPL", "ETFBTBSP"],
  },
  quality_value: {
    id: "quality_value",
    name: "Fundamentalny Quality Value (Compounders & Margin of Safety)",
    tagline: "Wysoki ROIC, konwersja got\u00f3wki i kupowanie \u015bwietnych firm z marginesem bezpiecze\u0144stwa.",
    allocation: "70% Selekcjonowane sp\u00f3\u0142ki Quality/Value (8\u201314 pozycji) \u00b7 20% ETF bazowy \u00b7 10% Got\u00f3wka na okazje",
    positionRules: "8\u201312% na pozycj\u0119; wej\u015bcie przy min. 15% dyskoncie do FV Pro / Reverse DCF; sprzeda\u017c przy z\u0142amaniu Kill Criteria lub skrajnym przewarto\u015bciowaniu.",
    approach: "\u0141\u0105czysz szko\u0142\u0119 Buffetta i analiz\u0119 instytucjonaln\u0105: najpierw odsiewasz s\u0142abe bilanse (Piotroski, Altman, dług), potem sprawdzasz w Reverse DCF, czy rynek nie wycenia ju\u017c perfekcyjnej przysz\u0142o\u015bci.",
    fundamentalMetrics: [
      "ROIC (> 12%) i spread ROIC \u2212 WACC (> 0 pp)",
      "Reverse DCF (implikowany CAGR FCF ni\u017cszy od historycznego 3Y CAGR)",
      "Upside do FV Pro (> 15%) i pozycja kursu na Valuation Football Field",
      "Piotroski F-Score (>= 7/9), EV/EBITDA vs sektor oraz konwersja CFO/EBIT",
    ],
    technicalMetrics: [
      "Struktura trendu W1 + SMA200 (wej\u015bcie po stabilizacji, nie w panicznej wyprzeda\u017cy)",
      "Volume Profile POC (identyfikacja stref akumulacji kapita\u0142u instytucjonalnego)",
      "RSI(14) w przedziale 35\u201355 dla stopniowego budowania pozycji",
    ],
    avoidNoise: [
      "Kierowanie si\u0119 wy\u0142\u0105cznie niskim C/Z bez sprawdzenia zad\u0142u\u017cenia i got\u00f3wki (value traps)",
      "Nadmierny obr\u00f3t portfelem pod wp\u0142ywem pojedynczej sesji lub newsa",
    ],
    preferredEtfs: ["ETFBM40TR", "ETFBW20TR", "ETFBS80TR"],
  },
  garp: {
    id: "garp",
    name: "GARP (Growth at a Reasonable Price)",
    tagline: "Dynamiczny wzrost przychod\u00f3w i zysk\u00f3w w rozs\u0105dnej cenie — bez p\u0142acenia ba\u0144kowych mno\u017cnik\u00f3w.",
    allocation: "75% Sp\u00f3\u0142ki wzrostowe z dodatnim FCF (8\u201312 pozycji) \u00b7 15% ETF indeksowe \u00b7 10% Got\u00f3wka",
    positionRules: "8\u201312% na sp\u00f3\u0142k\u0119; kontrola dynamiki przychod\u00f3w i mar\u017c co kwarta\u0142; trailing stop lub redukcja przy wyhamowaniu wzrostu.",
    approach: "Szukasz firm skaluj\u0105cych biznes (wzrost przychod\u00f3w i EPS > 10% YoY), kt\u00f3re potrafi\u0105 finansowa\u0107 rozw\u00f3j z w\u0142asnych przep\u0142yw\u00f3w, a ich mno\u017cnik P/E nie odrywa si\u0119 od tempa wzrostu.",
    fundamentalMetrics: [
      "Wzrost przychod\u00f3w YoY (> 10%) oraz 3Y CAGR przychod\u00f3w",
      "Mar\u017ca EBIT / EBITDA (rosn\u0105ca lub stabilna) i dodatni FCF",
      "Relacja C/Z do wzrostu (PEG < 1,5) oraz Upside FV Pro (> 10%)",
      "ROIC (> 12%) i niski d\u0142ug netto / EBITDA (< 2,0x)",
    ],
    technicalMetrics: [
      "Kurs powy\u017cej EMA50 i EMA200 (potwierdzenie akceptacji wzrostu przez rynek)",
      "Si\u0142a relatywna sp\u00f3\u0142ki wzgl\u0119dem WIG20 / mWIG40 (wykres A/B)",
      "ATR(14) do ustawienia logicznego marginesu waha\u0144 (2\u20132,5\u00d7ATR)",
    ],
    avoidNoise: [
      "Sp\u00f3\u0142ki dojrza\u0142e ze spadaj\u0105cymi przychodami, nawet je\u015bli maj\u0105 wysok\u0105 dywidend\u0119",
      "Nierentowne historie wzrostowe bez \u015bcie\u017cki do dodatniego CFO",
    ],
    preferredEtfs: ["ETFBM40TR", "ETFBS80TR", "ETFBSPXPL"],
  },
  deep_value_contrarian: {
    id: "deep_value_contrarian",
    name: "Kontrarianin Deep Value (Dyskonto & Katalizator)",
    tagline: "Kupowanie z g\u0142\u0119bokim marginesem bezpiecze\u0144stwa tam, gdzie rynek wyceni\u0142 ju\u017c najgorszy scenariusz.",
    allocation: "65% Okazje Deep Value / cykliczne (8\u201312 pozycji) \u00b7 20% ETF / obligacje \u00b7 15% Got\u00f3wka na dokupywanie",
    positionRules: "Maks. 8\u201310% na pozycj\u0119 (wysokie ryzyko pojedynczej tezy); twardy warunek przetrwania bilansowego przed wej\u015bciem.",
    approach: "Polujesz na du\u017ce dyskonto wobec warto\u015bci godziwej (FV Pro, C/WK, EV/EBITDA), ale Twoj\u0105 tarcz\u0105 przed bankrutami s\u0105 Altman Z-Score, przep\u0142ywy CFO i realny katalizator zmiany sentymentu.",
    fundamentalMetrics: [
      "Wysoki Upside FV Pro (> 25%) i ujemny spread Reverse DCF (rynek wycenia spadek FCF)",
      "Niskie EV/EBITDA (< 7x) i C/WK (P/B < 1,2) wzgl\u0119dem sektora",
      "Altman Z-Score (> 2,0) oraz Piotroski F-Score (>= 5/9 — oznaki zwrotu)",
      "D\u0142ug netto / EBITDA (< 3,0x) i brak ryzyka emisji ratunkowej",
    ],
    technicalMetrics: [
      "Wygasanie momentum spadkowego: dywergencja RSI(14) na W1 i powr\u00f3t nad SMA50",
      "Z-Score relatywny A/B < -1,5\u03c3 (skrajne wyprzedanie wobec sektora)",
      "Obroty akumulacyjne w pobli\u017cu minim\u00f3w 52W",
    ],
    avoidNoise: [
      "Drogie sp\u00f3\u0142ki momentum z P/E > 30 i ekstremalnymi oczekiwaniami w Reverse DCF",
      "Zbyt ciasne Stop-Lossy, kt\u00f3re wyrzucaj\u0105 na lokalnym szumie przed odbiciem",
    ],
    preferredEtfs: ["ETFBS80TR", "ETFBW20TR", "ETFBM40TR"],
  },
  tactical_swing: {
    id: "tactical_swing",
    name: "Taktyczny Swing & Momentum Trader",
    tagline: "Gra z trendem, wysoka p\u0142ynno\u015b\u0107, twardy Stop-Loss ATR i asymetria zysku do ryzyka (>= 2R).",
    allocation: "60% Aktywne pozycje Swing (4\u20138 p\u0142ynnych sp\u00f3\u0142ek) \u00b7 20% ETF trendowe \u00b7 20% Got\u00f3wka taktyczna",
    positionRules: "Ryzyko 0,75\u20131,5% kapita\u0142u na transakcj\u0119; limit p\u0142ynno\u015bci (pozycja <= 1% obrotu 20D); bezwzgl\u0119dny Stop-Loss 1,5\u20132\u00d7ATR.",
    approach: "Interesuje Ci\u0119 przede wszystkim p\u0142ynno\u015b\u0107, zmienno\u015b\u0107 pozwalaj\u0105ca zarobi\u0107 i wyra\u017any trend kierunkowy. Fundamenty s\u0142u\u017c\u0105 Ci jako filtr bezpiecze\u0144stwa (brak katastrofy przed wynikami), a timing daj\u0105 wykresy i Bar Replay.",
    fundamentalMetrics: [
      "\u015aredni obrót dzienny 20D (> 2 mln z\u0142 — brak po\u015blizgu przy wej\u015bciu i wyj\u015bciu)",
      "Brak krytycznych ostrze\u017ce\u0144 bilansowych i znajomo\u015b\u0107 dat publikacji wynik\u00f3w (Harmonogram)",
      "Dynamika zysk\u00f3w / pozytywne zaskoczenia kwartalne jako paliwo trendu",
    ],
    technicalMetrics: [
      "Kurs > EMA200 i uk\u0142ad W1 + D1 (Multi-Chart 2x1)",
      "ATR(14) % (optymalnie 2,0\u20134,5% dziennie) do sizingu pozycji i Stop-Loss",
      "RSI(14) pullback 40\u201355 w trendzie wzrostowym, ADX > 20, wybicia Donchian / SuperTrend",
      "Si\u0142a relatywna (A/WIG20) — grasz tylko silniejsze sp\u00f3\u0142ki od indeksu",
    ],
    avoidNoise: [
      "Niep\u0142ynne sp\u00f3\u0142ki z obrotem < 500 tys. z\u0142/dzie\u0144 (ryzyko luki cenowej na Stop-Lossie)",
      "U\u015brednianie stratnych pozycji w d\u00f3\u0142 wbrew trendowi g\u0142\u00f3wnemu",
    ],
    preferredEtfs: ["ETFBW20TR", "ETFBM40TR", "ETFBSPXPL"],
  },
  systematic_quant: {
    id: "systematic_quant",
    name: "Systematyczny Quant / Multi-Factor",
    tagline: "Zero uznaniowo\u015bci — weryfikacja statystyczna, wieloczynnikowy scoring, backtesty i kontrola ryzyka VaR.",
    allocation: "65% Portfel czynnikowy (10\u201316 sp\u00f3\u0142ek z najwy\u017cszym scoringiem) \u00b7 25% ETF / pary relatywne \u00b7 10% Rezerwa / hedging",
    positionRules: "Wagi z optymalizacji Shrinkage / Max Sharpe lub r\u00f3wnowa\u017cone ryzykiem (Volatility Targeting); cykliczny rebalansing co miesi\u0105c/kwarta\u0142.",
    approach: "Traktujesz rynek jak problem optymalizacji pod niepewno\u015bci\u0105. \u0141\u0105czysz ortogonalne czynniki (Value + Quality + Momentum), pilnujesz korelacji mi\u0119dzy pozycjami i odrzucasz sygna\u0142y, kt\u00f3re nie przechodz\u0105 testu istotno\u015bci (DSR/PSR).",
    fundamentalMetrics: [
      "Kompozyt czynnikowy: Upside FV Pro (Value) + Piotroski/ROIC (Quality)",
      "Reverse DCF spread (implikowany CAGR vs historia) jako miara oczekiwa\u0144",
      "P\u0142ynno\u015b\u0107 20D (koszt wpływu rynkowego sqrt_impact) i stabilno\u015b\u0107 mar\u017c",
    ],
    technicalMetrics: [
      "Korelacja krocz\u0105ca i Beta wzgl\u0119dem WIG20 (dywersyfikacja czynnikowa)",
      "Z-Score spreadu log(A/B) oraz Half-Life OU dla strategii relatywnych",
      "Zmienno\u015b\u0107 roczna, VaR/ES 95% oraz momentum 1M\u201312M bez lookahead bias",
    ],
    avoidNoise: [
      "Uznaniowe historie bez danych (story stocks) i nieprzetestowane regu\u0142y bez backtestu",
      "Przeoptymalizowane wska\u017aniki z wysokim ryzykiem overfittingu (niski Deflated Sharpe)",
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
 * Pure deterministic scoring of 18 answers -> 6 axes (0-100) + best-fitting Archetype.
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

  // Deterministic archetype classification with clear distance / priority rules
  const { horizon, risk, growth, activity, income, quant } = axes;
  let archetypeId = "quality_value";

  if (activity <= 36 && risk <= 55) {
    archetypeId = "passive_core";
  } else if (income >= 68 && risk <= 62 && growth <= 52) {
    archetypeId = "dividend_rentier";
  } else if (quant >= 78 && activity >= 70 && growth >= 48 && growth <= 82) {
    archetypeId = "systematic_quant";
  } else if (growth >= 76 && activity >= 68 && risk >= 68) {
    archetypeId = "tactical_swing";
  } else if (growth <= 40 && risk >= 58 && income < 68) {
    archetypeId = "deep_value_contrarian";
  } else if (growth >= 60 && horizon >= 55) {
    archetypeId = "garp";
  } else {
    archetypeId = "quality_value";
  }

  // Risk tier label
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
  const maxComfortVol = 26 + riskScore * 0.42; // ~32% for conservative up to ~66% for aggressive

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

    // Universal liquidity & balance-sheet hygiene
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

    // Archetype-specific scoring rules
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
      // systematic_quant: multi-factor balanced (Value + Quality + Momentum + Liquidity)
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
    if (modeBtn) modeBtn.textContent = showAllSteps ? "Widok krok po kroku" : "Poka\u017c wszystkie pytania";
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
        radius: "66%",
        indicator: PROFILER_AXES.map((a) => ({ name: a.label, max: 100 })),
        axisName: { color: "#cbd5e1", fontSize: 11 },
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
        + `<h2>${arch.name}</h2>`
        + `<p style="color:#089981;font-size:13px;margin:0 0 10px;">${arch.tagline}</p>`
        + `<p style="color:#aeb4bf;font-size:13px;line-height:1.55;margin:0 0 12px;">${arch.approach}</p>`
        + `<div class="ultra-kpi-grid">`
        + `<div class="ultra-kpi-card"><div class="ultra-kpi-label">Modelowa alokacja</div><div style="font-size:12.5px;color:#f4f6f9;line-height:1.4;">${arch.allocation}</div></div>`
        + `<div class="ultra-kpi-card"><div class="ultra-kpi-label">Zasady pozycji i ryzyka</div><div style="font-size:12.5px;color:#f4f6f9;line-height:1.4;">${arch.positionRules}</div></div>`
        + `</div>`;
    }

    const faList = el("profiler-fa-list");
    if (faList) faList.innerHTML = arch.fundamentalMetrics.map((m) => `<li>${m}</li>`).join("");

    const taList = el("profiler-ta-list");
    if (taList) taList.innerHTML = arch.technicalMetrics.map((m) => `<li>${m}</li>`).join("");

    const avoidList = el("profiler-avoid-list");
    if (avoidList) avoidList.innerHTML = arch.avoidNoise.map((m) => `<li>${m}</li>`).join("");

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
            + `<td><a class="ultra-link-pill" href="charts.html?ticker=${encodeURIComponent(c.ticker)}">Wykres</a><a class="ultra-link-pill" href="stocks.html?ticker=${encodeURIComponent(c.ticker)}">Wycena</a></td>`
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

  function scrollToWizardTop() {
    (el("profiler-stepper") || el("profiler-questions-host"))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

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

  el("profiler-submit-btn")?.addEventListener("click", () => {
    renderResult();
    el("profiler-results-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  el("profiler-demo-fill-btn")?.addEventListener("click", () => {
    // Fill balanced Quality Value defaults for quick preview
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
      if (Object.keys(answers).length >= 6) {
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
