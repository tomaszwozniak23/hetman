"""Katalog 9 typów obligacji (z profilem ryzyka i źródłami naukowymi) oraz hierarchia MREL."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class BondEducationEntry:
    id: str
    name: str
    category: str
    market_availability_pl: str
    plain_explanation: str
    formula_label: str
    simple_example: str
    risk_note: str
    risk_types: tuple[tuple[str, str], ...] = ()  # (nazwa ryzyka, poziom: Niskie / Srednie / Wysokie)
    academic_sources: tuple[tuple[str, str], ...] = ()  # (etykieta zrodla, URL)
    lab_target: str = "fixed"  # fixed | frn | convertible | cat


@dataclass(frozen=True)
class BankDebtTier:
    level: int
    name: str
    short_name: str
    safety_label: str
    description: str
    catalyst_note: str
    filter_segment: str = "bank"


BOND_TYPES_CATALOG: tuple[BondEducationEntry, ...] = (
    BondEducationEntry(
        id="treasury_retail",
        name="Obligacje skarbowe (państwowe)",
        category="Emitent: Skarb Państwa",
        market_availability_pl="Pełna dostępność (MF detaliczne + hurtowe na Catalyst/TBSP)",
        plain_explanation=(
            "Pożyczasz pieniądze bezpośrednio państwu polskiemu na z góry określony czas. "
            "W zamian otrzymujesz odsetki (stałe, zmienne lub zależne od inflacji), a na końcu "
            "zwrot całego pożyczonego kapitału."
        ),
        formula_label="r_realna = (1 + r_netto) / (1 + inflacja) - 1",
        simple_example=(
            "Kupujesz 10 sztuk 3-letnich TOS po 100 zł (1 000 zł) na 5,15% z kapitalizacją roczną. "
            "Po 3 latach otrzymujesz 1 162,59 zł brutto (1 131,70 zł netto po podatku Belki lub 1 162,59 zł na IKE)."
        ),
        risk_note="Najniższe ryzyko kredytowe w kraju (gwarancja Skarbu Państwa). Główne ryzyka to inflacja oraz wahania stóp w seriach hurtowych.",
        risk_types=(
            ("Kredytowe", "Niskie"),
            ("Inflacji", "Średnie"),
            ("Stopy % (hurtowe)", "Średnie"),
            ("Płynności", "Niskie"),
        ),
        academic_sources=(
            ("Ministerstwo Finansów — Listy emisyjne", "https://www.obligacjeskarbowe.pl/"),
            ("K. Jajuga, T. Jajuga — Inwestycje (PWN)", "https://ksiegarnia.pwn.pl/"),
        ),
        lab_target="fixed",
    ),
    BondEducationEntry(
        id="municipal",
        name="Obligacje komunalne (gmin i miast)",
        category="Emitent: Jednostki Samorządu Terytorialnego (JST)",
        market_availability_pl="Ograniczona płynność detaliczna (wybrane serie na Catalyst)",
        plain_explanation=(
            "Pożyczasz pieniądze gminie, miastu lub powiatowi — np. na drogi, szkoły czy sieć wodociągową. "
            "Samorządy podlegają rygorystycznemu nadzorowi Regionalnych Izb Obrachunkowych (RIO) i ustawowym limitom zadłużenia."
        ),
        formula_label="Kupon = Stawka referencyjna (WIBOR 6M / POLSTR) + marża JST",
        simple_example=(
            "Miasto emituje obligacje na WIBOR 6M + 1,15% marży. Przy stawce 4,00% roczny kupon wynosi 5,15%, "
            "czyli półroczna wypłata od 1 000 zł nominału to ok. 25,75 zł brutto."
        ),
        risk_note="Bardzo niskie ryzyko niewypłacalności, ale na rynku wtórnym Catalyst bywa mało ofert — wysokie ryzyko płynności.",
        risk_types=(
            ("Kredytowe", "Niskie"),
            ("Płynności (Catalyst)", "Wysokie"),
            ("Stopy % (FRN)", "Niskie"),
            ("Reinwestycji", "Średnie"),
        ),
        academic_sources=(
            ("Ustawa o finansach publicznych (art. 243 — limit długu JST)", "https://isap.sejm.gov.pl/"),
            ("GPW Catalyst — Obligacje komunalne", "https://gpwcatalyst.pl/notowania-obligacji-obligacje-komunalne"),
        ),
        lab_target="frn",
    ),
    BondEducationEntry(
        id="corporate",
        name="Obligacje przedsiębiorstw (korporacyjne)",
        category="Emitent: Spółki prywatne i publiczne",
        market_availability_pl="Szeroki rynek na Catalyst (konieczna analiza bilansu i płynności)",
        plain_explanation=(
            "Pożyczasz pieniądze konkretnej firmie (deweloperowi, spółce windykacyjnej, energetycznej). "
            "Wyższa marża ponad stawkę rynkową jest wynagrodzeniem za ryzyko kredytowe emitenta."
        ),
        formula_label="Cena brudna = Cena czysta + AI | Implikowane PD = Spread / (1 - Recovery)",
        simple_example=(
            "Obligacja z marżą 4,0 p.p. ponad skarbówki przy założeniu 40% odzysku (Recovery) implikuje "
            "rynkowe roczne prawdopodobieństwo niewypłacalności ok. 6,67%."
        ),
        risk_note="Kluczowe są kowenanty (Net Debt/EBITDA, LTV), zabezpieczenia oraz płynność arkusza. Wysoki YTM przy cenie 75% to sygnał ostrzegawczy, nie okazja.",
        risk_types=(
            ("Kredytowe (Default)", "Wysokie"),
            ("Płynności", "Średnie"),
            ("Przedterminowego wykupu (Call)", "Średnie"),
            ("Stopy % (zmienny kupon)", "Niskie"),
        ),
        academic_sources=(
            ("F. J. Fabozzi — Bond Markets, Analysis, and Strategies", "https://mitpress.mit.edu/"),
            ("Ustawa o obligacjach z 15 stycznia 2015 r. (ISAP)", "https://isap.sejm.gov.pl/"),
        ),
        lab_target="frn",
    ),
    BondEducationEntry(
        id="bank",
        name="Obligacje banków",
        category="Emitent: Banki komercyjne i hipoteczne",
        market_availability_pl="Obecne na Catalyst (szczególnie Tier 2 i listy zastawne)",
        plain_explanation=(
            "Banki emitują obligacje pod akcję kredytową oraz wymogi kapitałowe MREL. "
            "Ryzyko zależy przede wszystkim od miejsca serii w hierarchii zaspokajania (bail-in)."
        ),
        formula_label="Rentowność = Stopa bazowa + premia za pozycję w hierarchii MREL",
        simple_example=(
            "Obligacja podporządkowana (Tier 2) płaci wyższy kupon niż Senior Preferred tego samego banku, "
            "ponieważ w przymusowej restrukturyzacji szybciej absorbuje straty."
        ),
        risk_note="Zawsze sprawdzaj status emisji w piramidzie MREL (SP / SNP / Tier 2 / AT1) oraz współczynnik kapitałowy CET1 banku.",
        risk_types=(
            ("Bail-in / Umorzenia (MREL)", "Średnie"),
            ("Kredytowe (sektorowe)", "Średnie"),
            ("Płynności", "Średnie"),
            ("Stopy % (FRN)", "Niskie"),
        ),
        academic_sources=(
            ("BFG — Przymusowa restrukturyzacja i wymogi MREL (BRRD II)", "https://www.bfg.pl/"),
            ("KNF — Nadzór nad sektorem bankowym", "https://www.knf.gov.pl/"),
        ),
        lab_target="frn",
    ),
    BondEducationEntry(
        id="covered_bond",
        name="List zastawny (Covered Bond)",
        category="Instrument zabezpieczony — Banki hipoteczne",
        market_availability_pl="Notowane na Catalyst (PKO BH, mBank Hipoteczny, Pekao BH, ING BH)",
        plain_explanation=(
            "Najbezpieczniejszy instrument dłużny banku. Posiada podwójny regres: zabezpiecza go wyodrębniona "
            "pula kredytów hipotecznych w rejestrze zabezpieczeń oraz cały majątek banku hipotecznego."
        ),
        formula_label="Podwójny regres: Rejestr zabezpieczeń hipotecznych + Bilans banku",
        simple_example=(
            "W razie upadłości banku hipotecznego pula kredytów hipotecznych jest wyłączona z masy upadłościowej "
            "i w pierwszej kolejności służy spłacie posiadaczy listów zastawnych."
        ),
        risk_note="Wyłączone z procedury bail-in — niskie ryzyko oznacza jednak niższą marżę niż w zwykłych obligacjach bankowych.",
        risk_types=(
            ("Kredytowe", "Niskie"),
            ("Bail-in", "Niskie"),
            ("Rynku nieruchomości (LTV)", "Niskie"),
            ("Płynności", "Średnie"),
        ),
        academic_sources=(
            ("Ustawa o listach zastawnych i bankach hipotecznych (ISAP)", "https://isap.sejm.gov.pl/"),
            ("European Covered Bond Council (ECBC Fact Book)", "https://coveredbondlabel.com/"),
        ),
        lab_target="frn",
    ),
    BondEducationEntry(
        id="convertible",
        name="Obligacja zamienna na akcje (Convertible)",
        category="Instrument hybrydowy (dług + opcja kupna akcji)",
        market_availability_pl="Niszowe na GPW — pełny kalkulator i wykres wypłaty w Laboratorium",
        plain_explanation=(
            "Obligacja z wbudowanym prawem do zamiany na akcje emitenta po ustalonym parytecie. "
            "Gdy akcje rosną — partycypujesz w zyskach; gdy spadają — chroni Cię podłoga zwykłej obligacji."
        ),
        formula_label="Wartość konwersji = Parytet × Kurs akcji | Premia = (Cena - W_konw) / W_konw",
        simple_example=(
            "Nominał 1 000 zł, parytet 20 akcji (cena konwersji 50 zł). Przy kursie 65 zł wartość konwersji to 1 300 zł; "
            "przy spadku kursu do 30 zł zostajesz przy wykupie 1 000 zł."
        ),
        risk_note="Niższy kupon odsetkowy w zamian za opcję zamiany oraz ryzyko rozwodnienia kapitału i kredytowe emitenta.",
        risk_types=(
            ("Rynkowe (kurs akcji)", "Średnie"),
            ("Kredytowe", "Średnie"),
            ("Zmienności (Vega)", "Średnie"),
            ("Płynności", "Wysokie"),
        ),
        academic_sources=(
            ("J. C. Hull — Options, Futures, and Other Derivatives", "https://www-2.rotman.utoronto.ca/~hull/"),
            ("Ustawa o obligacjach (art. 19 — obligacje zamienne)", "https://isap.sejm.gov.pl/"),
        ),
        lab_target="convertible",
    ),
    BondEducationEntry(
        id="put_call",
        name="Obligacja z opcją wykupu (Put / Call)",
        category="Instrument z wbudowaną opcją",
        market_availability_pl="Call powszechny na Catalyst; Put warunkowy (kowenanty) lub detaliczny wykup MF",
        plain_explanation=(
            "Opcja Put daje inwestorowi prawo żądania wcześniejszego wykupu (ochrona przed wzrostem stóp). "
            "Opcja Call daje to prawo emitentowi (firma spłaca dług wcześniej, gdy stopy spadną)."
        ),
        formula_label="YTW = min(YTM, YTC) — konserwatywna rentowność przy opcji Call",
        simple_example=(
            "Obligacja notowana po 104% nominału z opcją Call za 2 lata po 101% ma YTC znacznie niższe niż YTM — "
            "inwestor musi wyceniać papier przez YTW (Yield to Worst)."
        ),
        risk_note="Opcja Call wprowadza ujemną wypukłość (negative convexity) i ryzyko reinwestycji przy spadających stopach.",
        risk_types=(
            ("Reinwestycji (Call)", "Wysokie"),
            ("Ujemnej wypukłości", "Średnie"),
            ("Kredytowe", "Średnie"),
            ("Stopy %", "Średnie"),
        ),
        academic_sources=(
            ("CFA Institute — Fixed Income Valuation (YTC / YTP / OAS)", "https://www.cfainstitute.org/"),
            ("F. J. Fabozzi — Valuation of Fixed Income Securities", "https://mitpress.mit.edu/"),
        ),
        lab_target="fixed",
    ),
    BondEducationEntry(
        id="revenue",
        name="Obligacja przychodowa (Revenue Bond)",
        category="Instrument projektowy (art. 24-29 Ustawy o obligacjach)",
        market_availability_pl="Rzadkie w detalu (spółki komunalne, wodociągi, transport)",
        plain_explanation=(
            "Spłata odsetek i kapitału pochodzi z przychodów konkretnego przedsiÄ™wzięcia infrastrukturalnego. "
            "Obligatariusze mają pierwszeństwo zaspokojenia ze środków na wydzielonym rachunku projektu."
        ),
        formula_label="DSCR = Przepływy operacyjne projektu / (Odsetki + Raty kapitałowe)",
        simple_example=(
            "Miejskie wodociągi emitują obligacje przychodowe obsługiwane z opłat taryfowych za wodę, "
            "utrzymując wskaźnik pokrycia obsługi długu DSCR powyżej 1,3x."
        ),
        risk_note="Odpowiedzialność emitenta bywa ograniczona wyłącznie do majątku i przychodów projektu — kluczowe jest ryzyko popytu i regulacji taryf.",
        risk_types=(
            ("Projektowe / Operacyjne", "Średnie"),
            ("Regulacyjne (taryfy)", "Średnie"),
            ("Ograniczonego regresu", "Średnie"),
            ("Płynności", "Wysokie"),
        ),
        academic_sources=(
            ("Ustawa o obligacjach (Rozdział 3: Obligacje przychodowe)", "https://isap.sejm.gov.pl/"),
            ("J. Sierak — Obligacje przychodowe w finansowaniu JST", "https://www.sgh.waw.pl/"),
        ),
        lab_target="fixed",
    ),
    BondEducationEntry(
        id="catastrophe",
        name="Obligacja katastrofowa (Cat Bond)",
        category="Instrument reasekuracyjny (rynek globalny, brak na GPW)",
        market_availability_pl="Brak notowań na GPW — symulator profilu wypłaty w Laboratorium",
        plain_explanation=(
            "Przenosi ryzyko ekstremalnych katastrof naturalnych (huragany, trzęsienia ziemi) z ubezpieczycieli na rynek kapitałowy. "
            "Wysoki kupon w zamian za utratę części lub całości kapitału po przekroczeniu progu (triggera)."
        ),
        formula_label="E[R] = (1 - p) × Kupon - p × Strata | Multiple = Spread / EL",
        simple_example=(
            "Spread 8% ponad stopę wolną przy oczekiwanej stracie EL = 3% daje mnożnik 2,67x. "
            "Niska korelacja z GPW, ale skrajna asymetria straty w jednym zdarzeniu."
        ),
        risk_note="Ogromne ryzyko ogonowe (tail risk) i ryzyko modelu klimatycznego — wymaga szerokiej dywersyfikacji po regionach i typach zdarzeń.",
        risk_types=(
            ("Ogonowe (Tail Risk)", "Wysokie"),
            ("Modelu katastroficznego", "Wysokie"),
            ("Korelacji z rynkiem akcji", "Niskie"),
            ("Płynności", "Średnie"),
        ),
        academic_sources=(
            ("Artemis — Catastrophe Bond & ILS Market Statistics", "https://www.artemis.bm/"),
            ("Swiss Re Institute — Insurance-Linked Securities Research", "https://www.swissre.com/institute/"),
        ),
        lab_target="cat",
    ),
)


BANK_DEBT_HIERARCHY: tuple[BankDebtTier, ...] = (
    BankDebtTier(
        level=1,
        name="Listy zastawne (Covered Bonds)",
        short_name="Covered",
        safety_label="Najwyższe bezpieczeństwo dłużne",
        description="Podwójne zabezpieczenie: rejestr kredytów hipotecznych + odpowiedzialność banku hipotecznego. Wyłączone z procedury bail-in.",
        catalyst_note="Catalyst: PKO BH, mBank Hipoteczny, Pekao BH, ING BH.",
        filter_segment="bank",
    ),
    BankDebtTier(
        level=2,
        name="Senior Preferred (Uprzywilejowane)",
        short_name="SP",
        safety_label="Wysokie bezpieczeństwo",
        description="Standardowy, uprzywilejowany dług niezabezpieczony banku. Spłacany przed kategorią SNP i długiem podporządkowanym.",
        catalyst_note="Wybrane serie krajowe oraz szeroki rynek euroobligacji.",
        filter_segment="bank",
    ),
    BankDebtTier(
        level=3,
        name="Senior Non-Preferred (MREL)",
        short_name="SNP",
        safety_label="Średnie ryzyko (MREL)",
        description="Dług podporządkowany ustawowo pod wymogi MREL. W przymusowej restrukturyzacji absorbuje straty przed Senior Preferred.",
        catalyst_note="Głównie emisje instytucjonalne i wybrane serie krajowe.",
        filter_segment="bank",
    ),
    BankDebtTier(
        level=4,
        name="Podporządkowane (Tier 2)",
        short_name="Tier 2",
        safety_label="Podwyższone ryzyko",
        description="Zaliczane do kapitału uzupełniającego banku. Wyższy kupon kosztem dalszej kolejności zaspokajania w razie upadłości.",
        catalyst_note="Popularne wśród inwestorów indywidualnych na Catalyst.",
        filter_segment="bank",
    ),
    BankDebtTier(
        level=5,
        name="Additional Tier 1 (AT1 / CoCo)",
        short_name="AT1",
        safety_label="Najwyższe ryzyko dłużne",
        description="Obligacje wieczyste z progiem CET1 (np. 5,125% lub 7%): możliwe wstrzymanie kuponu, trwałe umorzenie lub konwersja na akcje.",
        catalyst_note="Instrumenty dla inwestorów profesjonalnych (poza detalem GPW).",
        filter_segment="bank",
    ),
)