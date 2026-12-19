"""Katalog typow obligacji oraz hierarchia dlugu bankowego w jezyku polskim."""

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


@dataclass(frozen=True)
class BankDebtTier:
    level: int
    name: str
    short_name: str
    safety_label: str
    description: str
    catalyst_note: str


BOND_TYPES_CATALOG: tuple[BondEducationEntry, ...] = (
    BondEducationEntry(
        id="treasury_retail",
        name="Obligacje skarbowe (panstwowe)",
        category="Emitent: Skarb Panstwa",
        market_availability_pl="Pelna dostepnosc (MF detaliczne + hurtowe na Catalyst/TBSP)",
        plain_explanation=(
            "Pozyczasz pieniadze bezposrednio panstwu polskiemu na z gory okreslony czas. "
            "W zamian otrzymujesz odsetki (stale, zmienne lub zalezne od inflacji), a na koncu "
            "zwrot calego pozyczonego kapitalu."
        ),
        formula_label="Zysk realny = (1 + r_netto) / (1 + inflacja) - 1",
        simple_example=(
            "Kupujesz 10 sztuk 3-letnich TOS po 100 zl (razem 1 000 zl) na 6% rocznie z kapitalizacja. "
            "Po 3 latach masz 1 191,02 zl brutto, czyli po 19% podatku Belki 1 154,72 zl (na IKE cale 1 191,02 zl)."
        ),
        risk_note="Najnizsze ryzyko kredytowe w kraju (gwarancja calego majatku Skarbu Panstwa). Glowne ryzyko to inflacja i wahania stop procentowych (w hurtowych).",
    ),
    BondEducationEntry(
        id="municipal",
        name="Obligacje komunalne (gmin i miast)",
        category="Emitent: Jednostki Samorzadu Terytorialnego (JST)",
        market_availability_pl="Ograniczona plynnosc detaliczna (wybrane serie na Catalyst, glownie emisje pod banki)",
        plain_explanation=(
            "Pozyczasz pieniadze gminie, miastu lub powiatowi â€” np. na budowe drog, szkol czy sieci wodociagowej. "
            "Samorzady podlegaja rygorystycznemu nadzorowi Regionalnych Izb Obrachunkowych (RIO) i maja ustawowe limity zadluzenia."
        ),
        formula_label="Oprocentowanie = WIBOR 6M (lub POLSTR) + marza gminy",
        simple_example=(
            "Miasto emituje obligacje na WIBOR 6M + 1,10% marzy. Przy WIBOR 5,80% roczny kupon wynosi 6,90%, "
            "a przy nominale 1 000 zl polroczna wyplata to ok. 34,50 zl brutto."
        ),
        risk_note="Ryzyko niewyplacalnosci jest bardzo niskie, ale na rynku wtornym Catalyst bywa malo ofert â€” trudniej je szybko sprzedac przed terminem.",
    ),
    BondEducationEntry(
        id="corporate",
        name="Obligacje przedsiebiorstw (korporacyjne)",
        category="Emitent: Spolki prywatne i publiczne",
        market_availability_pl="Szeroki rynek na Catalyst (wymagana kontrola plynnosci i zabezpieczen)",
        plain_explanation=(
            "Pozyczasz pieniadze konkretnej firmie (np. deweloperowi, firmie windykacyjnej czy przemyslowej). "
            "W zamian za wyzsze ryzyko niz w Skarbie Panstwa otrzymujesz wyzsza marze ponad stawke rynkowa."
        ),
        formula_label="Cena brudna = Cena czysta + Narosle odsetki (AI)",
        simple_example=(
            "Kupujesz obligacje spolki z kuponem WIBOR 6M + 3,80% po kursie czystym 100,50% w polowie okresu odsetkowego. "
            "Placisz sprzedajacemu 1 005 zl plus odsetki narosle za minione dni, a na koniec okresu dostajesz caly kupon."
        ),
        risk_note="Ryzyko kredytowe zalezy od kondycji firmy i jakosci zabezpieczen (hipoteka, zastaw, kowenanty). Zawsze sprawdzaj date ostatniej transakcji.",
    ),
    BondEducationEntry(
        id="bank",
        name="Obligacje bankow",
        category="Emitent: Banki komercyjne i hipoteczne",
        market_availability_pl="Obecne na Catalyst (szczegolnie serie podporzadkowane Tier 2 i listy zastawne)",
        plain_explanation=(
            "Banki emituja obligacje, by finansowac akcje kredytowa oraz spelniac wymogi kapitalowe (MREL). "
            "Dwie obligacje tego samego banku moga miec zupelnie inne ryzyko w zaleznosci od kolejnosci zaspokajania w razie kryzysu."
        ),
        formula_label="Rentownosc = Stopa bazowa + premia za pozycje w hierarchii splaty",
        simple_example=(
            "Obligacja podporzadkowana (Tier 2) tego samego banku placi wyraznie wyzszy kupon niz jego zwykly dlug "
            "(Senior Preferred), poniewaz w razie przymusowej restrukturyzacji (bail-in) szybciej absorbuje straty."
        ),
        risk_note="Kluczowa jest klasa dlugu w piramidzie MREL â€” nigdy nie porownuj samej wysokosci kuponu bez sprawdzenia statusu papieru.",
    ),
    BondEducationEntry(
        id="covered_bond",
        name="List zastawny (Covered Bond)",
        category="Instrument zabezpieczony â€” Banki hipoteczne",
        market_availability_pl="Notowane na Catalyst (PKO BH, mBank Hipoteczny, Pekao BH, ING BH)",
        plain_explanation=(
            "Najbezpieczniejszy rodzaj obligacji bankowej. Wyplacany jest przez wyspecjalizowany bank hipoteczny "
            "i zabezpieczony podwojnie: zarowno majatkiem samego banku, jak i wydzielona pula kredytow hipotecznych."
        ),
        formula_label="Podwojny regres: pula wierzytelnosci hipotecznych + bilans banku",
        simple_example=(
            "Nawet w przypadku upadlosci banku hipotecznego pula kredytow z rejestru zabezpieczen jest wylaczona "
            "z masy upadlosciowej i sluzy w pierwszej kolejnosci splacie posiadaczy listow zastawnych."
        ),
        risk_note="Bardzo wysokie bezpieczenstwo oznacza zwykle nizsza marze niz w zwyklych obligacjach bankowych czy korporacyjnych.",
    ),
    BondEducationEntry(
        id="convertible",
        name="Obligacja zamienna na akcje (Convertible)",
        category="Instrument hybrydowy (dlug + opcja na akcje)",
        market_availability_pl="Niszowe na GPW â€” w Hetmanie dostepny pelny kalkulator wyceny i premii",
        plain_explanation=(
            "Klasyczna obligacja z wbudowanym prawem (nie obowiazkiem) do zamiany jej na akcje emitenta po z gory "
            "ustalonym przeliczniku. Jesli kurs akcji mocno wzrosnie â€” zarabiasz jak akcjonariusz; jesli spadnie â€” "
            "zostajesz przy bezpieczniejszej obligacji i jej wykupie."
        ),
        formula_label="Wartosc konwersji = Parytet zamiany * Kurs akcji",
        simple_example=(
            "Obligacja o nominale 1 000 zl daje prawo zamiany na 20 akcji (cena konwersji 50 zl). "
            "Gdy kurs akcji wzrosnie do 65 zl, wartosc samej konwersji to 1 300 zl."
        ),
        risk_note="Za prawo do konwersji placisz nizszym kuponem odsetkowym niz przy zwyklej obligacji tej samej firmy.",
    ),
    BondEducationEntry(
        id="put_call",
        name="Obligacja z opcja wczesniejszego wykupu (Put / Call)",
        category="Instrument z wbudowana opcja",
        market_availability_pl="Opcja Call powszechna na Catalyst; Put warunkowy (kowenanty) lub detaliczny wykup MF",
        plain_explanation=(
            "Opcja Put daje obligatariuszowi prawo zazadania wczesniejszej splaty (korzystne dla inwestora â€” chroni przed "
            "wzrostem stop lub pogorszeniem sytuacji firmy). Opcja Call daje to prawo emitentowi (korzystne dla firmy â€” "
            "moze refinansowac dlug taniej, gdy stopy spadna)."
        ),
        formula_label="YTP / YTC = stopa zwrotu liczona do najblizszej daty opcji Put lub Call",
        simple_example=(
            "Spolka emituje obligacje 4-letnie z opcja Call po 2 latach po cenie 101% nominalu. "
            "Jesli stopy mocno spadna, spolka wykupi je wczesniej â€” dlatego obok YTM zawsze liczymy YTC."
        ),
        risk_note="Przy opcji Call ogranicza sie Twoj maksymalny zysk ze spadku stop; przy opcji Put zyskujesz dodatkowa poduszke bezpieczenstwa.",
    ),
    BondEducationEntry(
        id="revenue",
        name="Obligacja przychodowa (Revenue Bond)",
        category="Instrument projektowy (art. 24-29 Ustawy o obligacjach)",
        market_availability_pl="Rzadkie w obrocie detalicznym (glownie spolki komunalne i infrastrukturalne)",
        plain_explanation=(
            "Splata odsetek i kapitalu pochodzi przede wszystkim z przychodow konkretnego przedsiÄ™wziecia "
            "(np. spalarni odpadow, sieci wodociagowej, linii tramwajowej). Posiadacze tych obligacji maja "
            "pierwszenstwo do pieniedzy wygenerowanych przez dany projekt przed innymi wierzycielami."
        ),
        formula_label="DSCR = Przeplywy operacyjne projektu / Obsluga dlugu (odsetki + kapital)",
        simple_example=(
            "Miejskie zaklady wodociagowe emituja obligacje przychodowe zabezpieczone wplywami z taryf za wode. "
            "Srodki te trafiaja na wydzielony rachunek obslugi obligacji."
        ),
        risk_note="Odpowiedzialnosc emitenta moze byc ograniczona wylacznie do przychodow i majatku przedsiewziecia â€” kluczowa jest analiza stabilnosci popytu.",
    ),
    BondEducationEntry(
        id="catastrophe",
        name="Obligacja katastrofowa (Cat Bond)",
        category="Instrument reasekuracyjny (rynek globalny, brak na GPW)",
        market_availability_pl="Brak notowan na GPW â€” w Hetmanie dostepny symulator scenariusza",
        plain_explanation=(
            "Emitowana przez ubezpieczycieli w celu przeniesienia ryzyka ekstremalnych zdarzen (huragany, trzesienia ziemi) "
            "na inwestorow. Placi bardzo wysoki kupon ponad stope wolna od ryzyka, ale jesli zdefiniowana katastrofa "
            "przekroczy prog (trigger), inwestor traci czesc lub calosc kapitalu."
        ),
        formula_label="E[R] = (1 - p) * kupon - p * skala_straty",
        simple_example=(
            "Cat Bond placi 13% rocznie (5% stopa wolna + 8% premii za ryzyko) przy 3% rocznego prawdopodobienstwa "
            "huraganu kasujacego 100% kapitalu. Oczekiwany zwrot to 9,61%, ale rozklad wynikow jest skrajnie asymetryczny."
        ),
        risk_note="Niska korelacja z gielda akcji, ale ogromne ryzyko ogonowe (tail risk) â€” w jednym zdarzeniu mozna stracic 100% kapitalu.",
    ),
)


BANK_DEBT_HIERARCHY: tuple[BankDebtTier, ...] = (
    BankDebtTier(
        level=1,
        name="Listy zastawne (Covered Bonds)",
        short_name="Covered",
        safety_label="Najwyzsze bezpieczenstwo",
        description="Podwojne zabezpieczenie: rejestr kredytow hipotecznych + odpowiedzialnosc banku hipotecznego. Wylaczone z procedury bail-in.",
        catalyst_note="Dostepne na Catalyst (m.in. PKO BH, mBank Hipoteczny, Pekao BH, ING BH).",
    ),
    BankDebtTier(
        level=2,
        name="Senior Preferred (Niepodporzadkowane uprzywilejowane)",
        short_name="SP",
        safety_label="Wysokie bezpieczenstwo",
        description="Standardowy, uprzywilejowany dlug niezabezpieczony banku. Splacany przed kategoria SNP i dlugiem podporzadkowanym.",
        catalyst_note="Czestsze na rynku euroobligacji; na Catalyst pojawiaja sie wybrane serie.",
    ),
    BankDebtTier(
        level=3,
        name="Senior Non-Preferred (Niepodporzadkowane podporzadkowane ustawowo)",
        short_name="SNP",
        safety_label="Srednie ryzyko (MREL)",
        description="Dlug emitowany pod wymogi MREL. W razie przymusowej restrukturyzacji banku pokrywa straty przed obligacjami Senior Preferred.",
        catalyst_note="Glownie rynek instytucjonalny (wysokie nominaly) oraz wybrane serie krajowe.",
    ),
    BankDebtTier(
        level=4,
        name="Podporzadkowane (Tier 2)",
        short_name="Tier 2",
        safety_label="Podwyzszone ryzyko",
        description="Zaliczane do kapitalu uzupelniajacego banku. Wyzszy kupon kosztem dalekiej kolejnosci zaspokajania w razie problemow banku.",
        catalyst_note="Popularne wsrod inwestorow indywidualnych na rynku Catalyst.",
    ),
    BankDebtTier(
        level=5,
        name="Additional Tier 1 (AT1 / CoCo)",
        short_name="AT1",
        safety_label="Najwyzsze ryzyko dluzne",
        description="Obligacje wieczyste z mozliwoscia wstrzymania kuponu, trwalego umorzenia lub konwersji na akcje po spadku wspolczynnika kapitalowego banku.",
        catalyst_note="Instrumenty dla inwestorow profesjonalnych; praktycznie poza detalem na GPW.",
    ),
)