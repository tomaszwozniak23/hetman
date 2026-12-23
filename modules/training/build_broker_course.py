"""Build an original broker-course curriculum from the supplied topic outline."""

from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "web" / "data" / "broker_course_full.json"


def lesson(
    title: str,
    body: str,
    formulas: list[dict[str, str]],
    trap: str,
    comparison: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "title": title,
        "body": body,
        "formulas": formulas,
        "comparison": comparison,
        "exam_trap": trap,
    }


MODULES: list[dict[str, Any]] = [
    {
        "id": "01",
        "title": "Rynki, instrumenty finansowe i pochodne",
        "intro": {
            "minutes": 45,
            "points": [
                "Rozróżnisz rynek pierwotny, wtórny, regulowany i systemy obrotu oraz poznasz role KNF, GPW i KDPW.",
                "Porównasz akcje, obligacje i kontrakty pochodne pod kątem praw, przepływów i ryzyka.",
                "Poznasz podstawowe rodzaje zleceń, priorytet ich realizacji oraz rozliczenie FRA.",
            ],
        },
        "lessons": [
            lesson(
                "Architektura rynku i instrumenty",
                "Rynek pierwotny służy pozyskaniu kapitału przez emitenta, a wtórny zapewnia inwestorom możliwość wymiany już wyemitowanych instrumentów. Ramy tworzą m.in. przepisy o obrocie instrumentami finansowymi, ofercie publicznej, nadzorze nad rynkiem finansowym oraz unijne regulacje, w tym MAR. KNF nadzoruje rynek i podmioty w zakresie swoich kompetencji, GPW organizuje obrót, a KDPW odpowiada m.in. za rozrachunek i ewidencję papierów. Żaden z tych podmiotów nie gwarantuje zysku ani wypłacalności emitenta. Akcja daje prawa udziałowe; obligacja tworzy wierzytelność; futures i FRA wiążą strony przyszłym rozliczeniem.",
                [
                    {"latex": r"R_{tot}=\\frac{P_1-P_0+D}{P_0}", "label": "Akcja z dywidendą"},
                    {"latex": r"V_{kontraktu}=P_{bazowa}\\times M", "label": "Ekspozycja kontraktu"},
                ],
                "Notowanie instrumentu na giełdzie nie oznacza, że jest płynny; sprawdź spread i wolumen dostępny w arkuszu.",
                {
                    "headers": ["Instrument", "Prawo / obowiązek", "Główne ryzyko"],
                    "rows": [
                        ["Akcja", "Udział w kapitale", "Cena i brak gwarancji dywidendy"],
                        ["Obligacja", "Roszczenie wobec emitenta", "Niewypłacalność i stopy"],
                        ["Futures", "Obowiązek rozliczenia", "Dźwignia i depozyty"],
                    ],
                },
            ),
            lesson(
                "Indeksy i FRA",
                "Indeks jest regułą agregacji cen, a nie samodzielnym aktywem. Wartość może być liczona cenowo, kapitalizacyjnie, równo ważona albo według jawnie zadanej wagi fundamentalnej. FRA ustala dziś stopę dla przyszłego okresu; rozliczenie bywa wypłacane na początku tego okresu, dlatego różnicę odsetek dyskontuje się stopą referencyjną.",
                [
                    {"latex": r"I_{cap}=\\frac{\\sum_i P_iQ_i}{D}", "label": "Indeks ważony kapitalizacją"},
                    {"latex": r"S=N\\frac{(L-K)\\tau}{1+L\\tau}", "label": "Rozliczenie FRA dla strony otrzymującej stopę zmienną"},
                ],
                "Porównując indeksy, odróżniaj indeks cenowy od dochodowego; reinwestowane dywidendy zmieniają ścieżkę wyniku.",
            ),
            lesson(
                "Zlecenia i mechanika obrotu GPW",
                "Zlecenie z limitem określa maksymalną cenę kupna lub minimalną cenę sprzedaży. Zlecenie bez limitu może szybciej wejść do arkusza, lecz przy małej płynności realizacja może nastąpić po kilku poziomach cenowych. Zlecenia typu market-to-limit i stop mają warunki określone przez system obrotu oraz brokera. W fazie notowań ciągłych arkusz kojarzy oferty według reguł rynku, zwykle z priorytetem ceny, a następnie czasu; aukcje otwarcia i zamknięcia mają osobny mechanizm wyznaczania kursu. Ważność zlecenia, minimalny krok notowania i dostępne typy sprawdź w aktualnych zasadach GPW oraz domu maklerskiego.",
                [
                    {"latex": r"Spread=Ask_1-Bid_1", "label": "Różnica najlepszych ofert"},
                    {"latex": r"V_{zlecenia}=P_{limitu}\\times Q", "label": "Nominalna wartość zlecenia z limitem"},
                ],
                "Limit kupna jest górnym ograniczeniem ceny, a limit sprzedaży dolnym; limit nie gwarantuje realizacji.",
            ),
        ],
        "lab_id": "lab_01",
        "calc_exercises": [
            {
                "id": "01-fra",
                "title": "Rozliczenie FRA 3×9",
                "prompt": "Nominał FRA wynosi 1 000 000 zł. Stopa kontraktowa to 5,00%, a referencyjna na początku okresu 5,50%. Okres trwa 180 dni przy bazie 360. Oblicz rozliczenie strony otrzymującej stopę zmienną.",
                "inputs": {"notional": 1000000, "contractRate": 0.05, "referenceRate": 0.055, "startMonths": 3, "endMonths": 9, "dayCount": 360},
                "expected": 2433.09,
                "unit": "zł",
                "tolerance": 0.02,
                "hint_latex": r"S=N\\frac{(L-K)\\tau}{1+L\\tau},\\quad \\tau=180/360",
                "solution_steps": ["Różnica stóp wynosi 0,005, a ułamek roku τ = 0,5.", "Kwota przed dyskontem: 1 000 000 × 0,005 × 0,5 = 2 500 zł.", "Rozliczenie: 2 500 / (1 + 0,055 × 0,5) = 2 433,09 zł."],
            },
            {
                "id": "01-index",
                "title": "Prosty indeks cenowy",
                "prompt": "Trzy akcje kosztują 40 zł, 60 zł i 100 zł. Indeks cenowy używa stałego dzielnika 3. Oblicz jego wartość.",
                "inputs": {"prices": [40, 60, 100], "divisor": 3},
                "expected": 66.67,
                "unit": "pkt",
                "tolerance": 0.02,
                "hint_latex": r"I=\\frac{P_1+P_2+P_3}{D}",
                "solution_steps": ["Zsumuj ceny: 40 + 60 + 100 = 200.", "Podziel przez dzielnik 3: 200 / 3 = 66,67 pkt."],
            },
        ],
        "decisions": [
            {
                "id": "01-fra-decision",
                "scenario": "Eksporter ma za 6 miesięcy otrzymać zmienną stopę od 1 mln zł. FRA ustala 5,0%; stopa referencyjna wynosi 5,5%.",
                "options": [
                    {"id": "receive", "label": "Przyjąć stronę otrzymującą stopę zmienną", "impact": "Rozliczenie bieżące wynosi około +2 433,09 zł przed kosztami i ryzykiem bazowym."},
                    {"id": "pay", "label": "Przyjąć stronę płacącą stopę zmienną", "impact": "Przy tych samych założeniach rozliczenie zmienia znak: około −2 433,09 zł."},
                    {"id": "ignore", "label": "Nie zawierać FRA", "impact": "Brak rozliczenia, ale pozostaje ekspozycja na zmianę stóp w okresie."},
                ],
                "correct_option": "receive",
                "analysis": "Wyższa stopa referencyjna niż kontraktowa daje dodatnią wartość stronie otrzymującej stopę zmienną. Kwota wynika z różnicy odsetek zdyskontowanej do początku okresu.",
            },
            {
                "id": "01-market-decision",
                "scenario": "Spółka rozważa emisję akcji dla nowego projektu. Jej akcje już są notowane, a projekt wymaga świeżego kapitału.",
                "options": [
                    {"id": "primary", "label": "Rozważyć emisję na rynku pierwotnym", "impact": "Środki z emisji mogą trafić do spółki; dotychczasowi akcjonariusze mogą ulec rozwodnieniu."},
                    {"id": "secondary", "label": "Uznać zwykły obrót na rynku wtórnym za finansowanie spółki", "impact": "Kupujący płaci sprzedającemu akcje; wpływ nie zasila automatycznie emitenta."},
                    {"id": "derivative", "label": "Zastąpić emisję futures na akcje", "impact": "Futures tworzą ekspozycję cenową, lecz nie zapewniają kapitału własnego emitentowi."},
                ],
                "correct_option": "primary",
                "analysis": "Nowy kapitał pozyskuje się przez emisję. Obrót wtórny zmienia właściciela istniejących akcji; instrument pochodny nie jest wkładem kapitałowym.",
            },
        ],
        "quiz": [
            {"id": "01-q1", "question": "Który rynek bezpośrednio służy sprzedaży nowo emitowanych akcji?", "options": ["Pierwotny", "Wtórny", "Międzybankowy", "Walutowy spot"], "correct": 0, "explanation": "Na rynku pierwotnym emitent lub oferujący sprzedaje nowe papiery."},
            {"id": "01-q2", "question": "Co najlepiej opisuje futures?", "options": ["Prawo bez obowiązku", "Standaryzowany obowiązek rozliczenia", "Udział w kapitale", "Depozyt bankowy"], "correct": 1, "explanation": "Futures jest standaryzowanym kontraktem z obowiązkiem rozliczenia według reguł rynku."},
            {"id": "01-q3", "question": "Indeks ważony kapitalizacją zależy bezpośrednio od:", "options": ["Liczby komunikatów spółki", "Ceny i liczby akcji w wolnym obrocie według metodologii", "Samego kuponu obligacji", "Stopy depozytowej"], "correct": 1, "explanation": "Kapitalizacja składnika wynika z ceny i liczby akcji uwzględnianej przez metodologię."},
            {"id": "01-q4", "question": "Gdy stopa referencyjna FRA przewyższa stopę kontraktową, wartość strony otrzymującej stopę zmienną jest zwykle:", "options": ["Ujemna", "Dodatnia", "Zawsze zero", "Równa nominałowi"], "correct": 1, "explanation": "Różnica stóp działa na korzyść strony otrzymującej zmienną stopę."},
            {"id": "01-q5", "question": "Czy notowanie na giełdzie gwarantuje płynność?", "options": ["Tak, zawsze", "Nie; płynność zależy m.in. od arkusza i obrotu", "Tak, ale tylko dla akcji", "Tylko przy cenie nominalnej"], "correct": 1, "explanation": "Sama obecność instrumentu na rynku nie gwarantuje wąskiego spreadu ani głębokości."},
            {"id": "01-q6", "question": "Co najlepiej opisuje zlecenie kupna z limitem?", "options": ["Maksymalną akceptowaną cenę", "Gwarancję natychmiastowej realizacji", "Minimalną cenę sprzedaży", "Zlecenie bez ceny"], "correct": 0, "explanation": "Limit kupna ogranicza cenę, ale może zmniejszyć szansę lub tempo realizacji."},
            {"id": "01-q7", "question": "Które stwierdzenie o KNF jest właściwe?", "options": ["Gwarantuje zysk inwestora", "Nadzoruje rynek i podmioty w granicach kompetencji", "Prowadzi arkusz zleceń GPW", "Rozlicza każdą transakcję inwestora"], "correct": 1, "explanation": "Nadzór publiczny nie jest gwarancją wyniku inwestycji; organizacja obrotu i rozrachunek mają odrębne role."},
        ],
    },
    {
        "id": "02",
        "title": "Wartość pieniądza w czasie",
        "intro": {
            "minutes": 50,
            "points": [
                "Sprowadzisz przepływy z różnych dat do wspólnego momentu wyceny.",
                "Policzysz wartość przyszłą, bieżącą, renty i NPV przy zgodnej konwencji kapitalizacji.",
                "Odróżnisz IRR od MIRR/ERR oraz nominalną stopę od efektywnej RCY.",
            ],
        },
        "lessons": [
            lesson(
                "Kapitalizacja, dyskonto i renty",
                "Wartość pieniądza zależy od czasu, stopy i częstotliwości kapitalizacji. Stopa nominalna z kwartalną kapitalizacją nie jest równa rocznej stopie efektywnej. Dla renty zwykłej przepływ przypada na koniec okresu; dla renty płatnej z góry każda płatność jest przesunięta o jeden okres.",
                [
                    {"latex": r"FV=PV\\left(1+\\frac{j}{m}\\right)^{mn}", "label": "Kapitalizacja m razy w roku"},
                    {"latex": r"RCY=\\left(1+\\frac{j}{m}\\right)^m-1", "label": "Roczna stopa efektywna"},
                ],
                "Liczba okresów i stopa okresowa muszą mieć tę samą częstotliwość; 8% rocznie przy kwartalnej kapitalizacji daje 2% na kwartał.",
                {
                    "headers": ["Miara", "Pytanie", "Typowy wzór"],
                    "rows": [
                        ["FV", "Ile będzie w przyszłości?", "PV(1+i)^n"],
                        ["PV", "Ile jest warte dziś?", "FV/(1+i)^n"],
                        ["NPV", "Ile wartości tworzy projekt?", "Σ PV(CF)"],
                    ],
                },
            ),
            lesson(
                "NPV, IRR i reinwestowanie",
                "NPV dyskontuje wszystkie przepływy stopą wymaganą i uwzględnia skalę projektu. IRR jest stopą, dla której NPV wynosi zero. Przy niestandardowych przepływach IRR może nie istnieć albo mieć wiele rozwiązań. MIRR/ERR rozdziela stopę finansowania ujemnych przepływów i reinwestowania dodatnich.",
                [
                    {"latex": r"NPV=-I_0+\\sum_{t=1}^{n}\\frac{CF_t}{(1+k)^t}", "label": "Wartość bieżąca netto"},
                    {"latex": r"MIRR=\\left(\\frac{FV_{+}}{-PV_{-}}\\right)^{1/n}-1", "label": "Zmodyfikowana IRR"},
                ],
                "Przy wzajemnie wykluczających się projektach sama kolejność IRR może być myląca; porównuj NPV przy właściwym koszcie kapitału.",
            ),
        ],
        "lab_id": "lab_02",
        "calc_exercises": [
            {
                "id": "02-quarterly",
                "title": "Kwartalna kapitalizacja",
                "prompt": "Wpłacasz 1 000 zł na 3 lata. Stopa nominalna wynosi 8% rocznie, kapitalizacja jest kwartalna. Oblicz FV przed podatkiem.",
                "inputs": {"presentValue": 1000, "annualRate": 0.08, "years": 3, "periodsPerYear": 4},
                "expected": 1268.24,
                "unit": "zł",
                "tolerance": 0.02,
                "hint_latex": r"FV=PV\\left(1+\\frac{j}{4}\\right)^{12}",
                "solution_steps": ["Stopa kwartalna: 0,08 / 4 = 0,02.", "Liczba okresów: 3 × 4 = 12.", "FV = 1 000 × 1,02¹² = 1 268,24 zł."],
            },
            {
                "id": "02-npv",
                "title": "NPV trzyletniego projektu",
                "prompt": "Projekt kosztuje dziś 10 000 zł i przynosi po 4 000 zł na koniec każdego z kolejnych 3 lat. Przy stopie 10% oblicz NPV.",
                "inputs": {"cashFlows": [-10000, 4000, 4000, 4000], "rate": 0.10},
                "expected": -52.59,
                "unit": "zł",
                "tolerance": 0.02,
                "hint_latex": r"NPV=-10\\,000+\\frac{4\\,000}{1.1}+\\frac{4\\,000}{1.1^2}+\\frac{4\\,000}{1.1^3}",
                "solution_steps": ["Zdyskontuj przepływy: 3 636,36 + 3 305,79 + 3 005,26 zł.", "Odejmij nakład: NPV ≈ −52,59 zł.", "Przy tych założeniach projekt nie pokrywa w pełni 10% kosztu kapitału."],
            },
        ],
        "decisions": [
            {
                "id": "02-npv-decision",
                "scenario": "Dwa projekty są wzajemnie wykluczające się. Przy koszcie kapitału 10% projekt A ma NPV +80 tys. zł, a B ma NPV +130 tys. zł. IRR A to 18%, IRR B to 15%.",
                "options": [
                    {"id": "b", "label": "Wybrać B, jeśli ryzyka i horyzont są porównywalne", "impact": "Tworzy o 50 tys. zł więcej wartości bieżącej przy zadanej stopie."},
                    {"id": "a", "label": "Wybrać A wyłącznie z powodu wyższej IRR", "impact": "Wybór pomija skalę i może oddać 50 tys. zł NPV."},
                    {"id": "both", "label": "Zrealizować oba mimo wzajemnego wykluczania", "impact": "Decyzja narusza ograniczenie zasobów/scenariusza."},
                ],
                "correct_option": "b",
                "analysis": "Dodatnie NPV oznacza tworzenie wartości, a przy projektach wzajemnie wykluczających się wybór maksymalizujący NPV jest właściwszy, o ile przepływy i ryzyko są porównywalne.",
            },
            {
                "id": "02-mirr-decision",
                "scenario": "Projekt ma jednorazowy wydatek dziś i dodatnie wpływy. IRR wynosi 19%, ale wiarygodna stopa reinwestowania to 7%, a koszt finansowania 8%.",
                "options": [
                    {"id": "mirr", "label": "Raportować MIRR jako miarę opartą o 8%/7%", "impact": "Rozdziela koszt ujemnych przepływów i stopę reinwestowania dodatnich."},
                    {"id": "irr", "label": "Zakładać, że wszystkie wpływy reinwestują się po 19%", "impact": "Może zawyżać atrakcyjność, jeśli taka stopa nie jest osiągalna."},
                    {"id": "ignore", "label": "Pominąć koszt kapitału", "impact": "Brak wspólnej stopy odniesienia utrudnia decyzję."},
                ],
                "correct_option": "mirr",
                "analysis": "MIRR jawnie przyjmuje oddzielne stopy finansowania i reinwestycji; IRR nie jest prognozą stopy dostępnej na rynku.",
            },
        ],
        "quiz": [
            {"id": "02-q1", "question": "Przy dodatniej stopie efektywnej FV względem PV po dodatnim czasie jest:", "options": ["Mniejsza", "Większa", "Zawsze równa", "Nieokreślona bez podatku"], "correct": 1, "explanation": "Kapitalizacja zwiększa wartość przy dodatniej stopie i dodatnim horyzoncie."},
            {"id": "02-q2", "question": "8% nominalnie z kwartalną kapitalizacją oznacza stopę kwartalną:", "options": ["8%", "4%", "2%", "0,5%"], "correct": 2, "explanation": "Nominalną stopę dzieli się przez 4 okresy w roku."},
            {"id": "02-q3", "question": "IRR to stopa, przy której:", "options": ["FV = 0", "NPV = 0", "Kupon = nominał", "WACC = podatek"], "correct": 1, "explanation": "IRR rozwiązuje równanie NPV(r)=0."},
            {"id": "02-q4", "question": "Dlaczego MIRR może być bardziej interpretowalna od IRR?", "options": ["Nie używa przepływów", "Jawnie oddziela stopę finansowania i reinwestowania", "Zawsze jest wyższa", "Usuwa ryzyko projektu"], "correct": 1, "explanation": "MIRR nie zakłada reinwestowania dodatnich przepływów po samej IRR."},
            {"id": "02-q5", "question": "Dodatnia NPV przy właściwie dobranej stopie oznacza:", "options": ["Projekt tworzy wartość względem stopy wymaganej", "Brak ryzyka", "Gwarancję dodatniej gotówki co rok", "IRR równe zero"], "correct": 0, "explanation": "NPV jest nadwyżką wartości bieżącej nad nakładem przy wskazanych założeniach."},
        ],
    },
    {
        "id": "03",
        "title": "Analiza i wycena instrumentów dłużnych",
        "intro": {
            "minutes": 55,
            "points": [
                "Odróżnisz cenę czystą od brudnej i policzysz odsetki narosłe zgodnie z konwencją.",
                "Zinterpretujesz YTM, YTC/YTP, krzywą dochodowości i bootstrapping.",
                "Ocenisz wrażliwość obligacji przez duration, convexity, DV01 i immunizację.",
            ],
        },
        "lessons": [
            lesson(
                "Cena obligacji i rentowność",
                "Cena brudna jest kwotą rozliczenia i równa się cenie czystej powiększonej o odsetki narosłe. YTM rozwiązuje równanie ceny z przepływami kuponowymi i wykupem. Dla obligacji z opcją wcześniejszego wykupu porównuj rentowność do wykupu, call i put, a decyzję opieraj na scenariuszu niekorzystnym dla inwestora.",
                [
                    {"latex": r"P_{dirty}=P_{clean}+AI", "label": "Cena rozliczeniowa"},
                    {"latex": r"P=\\sum_{t=1}^{n}\\frac{CF_t}{(1+y/m)^t}", "label": "Wycena przepływów"},
                ],
                "Odsetki narosłe nie są dodatkowym zyskiem: są częścią ceny rozliczeniowej przekazywaną sprzedającemu za okres posiadania.",
                {
                    "headers": ["Miara", "Uwzględnia", "Ograniczenie"],
                    "rows": [
                        ["YTM", "Kupony i wykup do terminu", "Zakłada realizację przepływów i reinwestowanie kuponów"],
                        ["YTC", "Wykup w dacie call", "Ma sens przy prawie emitenta do wcześniejszego wykupu"],
                        ["YTP", "Wykup w dacie put", "Zależy od warunków opcji inwestora"],
                    ],
                },
            ),
            lesson(
                "Krzywa stóp i ryzyko stopy",
                "Bootstrapping wyznacza stopy spot z cen instrumentów o kolejnych terminach, używając już ustalonych krótszych stóp do dyskontowania wcześniejszych przepływów. Duration mierzy lokalną wrażliwość ceny, a convexity koryguje nieliniowość. Immunizacja dopasowuje wrażliwość aktywów i zobowiązań, lecz wymaga okresowego rebalansowania.",
                [
                    {"latex": r"\\frac{\\Delta P}{P}\\approx-D_{mod}\\Delta y+\\frac{1}{2}C(\\Delta y)^2", "label": "Duration i convexity"},
                    {"latex": r"DV01\\approx P\\,D_{mod}\\,10^{-4}", "label": "Wartość zmiany o 1 pb"},
                ],
                "Duration jest przybliżeniem lokalnym; przy dużym ruchu rentowności pominięcie convexity może zaniżyć lub zawyżyć zmianę ceny.",
            ),
        ],
        "lab_id": "lab_03",
        "calc_exercises": [
            {
                "id": "03-bond",
                "title": "Cena obligacji kuponowej",
                "prompt": "Obligacja ma nominał 1 000 zł, kupon 6% rocznie, płatności półroczne, 3 lata do wykupu i YTM 5%. Oblicz cenę brudną tuż po kuponie (odsetki narosłe = 0).",
                "inputs": {"face": 1000, "couponRate": 0.06, "yieldRate": 0.05, "years": 3, "frequency": 2},
                "expected": 1027.54,
                "unit": "zł",
                "tolerance": 0.03,
                "hint_latex": r"P=\\sum_{t=1}^{6}\\frac{30}{(1+0.05/2)^t}+\\frac{1\\,000}{(1+0.05/2)^6}",
                "solution_steps": ["Kupon półroczny: 1 000 × 6% / 2 = 30 zł.", "Dyskontuj sześć kuponów oraz nominał stopą okresową 2,5%.", "Cena po kuponie wynosi około 1 027,54 zł; cena brudna równa się czystej przy AI=0."],
            },
            {
                "id": "03-accrued",
                "title": "Odsetki narosłe",
                "prompt": "Kupon roczny 8% od nominału 1 000 zł jest płacony półrocznie. Minęło 90 dni z 180-dniowego okresu. Oblicz AI w uproszczonej konwencji ACT/ACT.",
                "inputs": {"face": 1000, "couponRate": 0.08, "daysElapsed": 90, "periodDays": 180, "dayCount": "ACT/ACT", "frequency": 2},
                "expected": 20,
                "unit": "zł",
                "tolerance": 0.02,
                "hint_latex": r"AI=\\frac{F\\times c}{m}\\times\\frac{d}{D}",
                "solution_steps": ["Kupon za półrocze: 1 000 × 8% / 2 = 40 zł.", "Ułamek okresu: 90/180 = 0,5.", "AI = 40 × 0,5 = 20 zł; cena brudna = czysta + 20 zł."],
            },
        ],
        "decisions": [
            {
                "id": "03-price-decision",
                "scenario": "Obligacja ma cenę czystą 998 zł i naliczone odsetki 12 zł. Kwotowanie brokera pokazuje cenę 1 010 zł.",
                "options": [
                    {"id": "dirty", "label": "Uznać 1 010 zł za cenę brudną i sprawdzić cenę czystą 998 zł", "impact": "Rozliczenie zawiera 12 zł odsetek narosłych; porównanie czystych cen pozostaje spójne."},
                    {"id": "add-again", "label": "Dodać kolejne 12 zł do 1 010 zł", "impact": "Podwójnie policzysz AI i zawyżysz płatność do 1 022 zł."},
                    {"id": "ignore", "label": "Pominąć konwencję ceny", "impact": "Możesz porównać różne wielkości i błędnie ocenić koszt transakcji."},
                ],
                "correct_option": "dirty",
                "analysis": "Cena brudna obejmuje AI, więc cena czysta wynosi 1 010 − 12 = 998 zł. AI nie dodaje się drugi raz.",
            },
            {
                "id": "03-duration-decision",
                "scenario": "Dwie obligacje mają zbliżony rating. A ma modified duration 2, B ma duration 7. Oczekujesz równoległego wzrostu rentowności o 1 pkt proc.",
                "options": [
                    {"id": "a", "label": "A ma mniejszą przybliżoną wrażliwość cenową", "impact": "Dla +1 pp przybliżenie duration daje A około −2%, B około −7%, przed convexity."},
                    {"id": "b", "label": "B ma mniejszą wrażliwość", "impact": "Wyższa duration oznacza większą, nie mniejszą, lokalną zmianę ceny."},
                    {"id": "same", "label": "Obie zmienią cenę tak samo", "impact": "Pomija różnicę duration i przepływów."},
                ],
                "correct_option": "a",
                "analysis": "Przybliżenie ΔP/P ≈ −Dmod Δy wskazuje większy spadek ceny instrumentu B. Convexity poprawia przybliżenie dla większych ruchów.",
            },
        ],
        "quiz": [
            {"id": "03-q1", "question": "Cena brudna obligacji to:", "options": ["Cena czysta minus kupon", "Cena czysta plus odsetki narosłe", "Nominał zawsze", "YTM razy nominał"], "correct": 1, "explanation": "Cena brudna jest kwotą rozliczenia uwzględniającą AI."},
            {"id": "03-q2", "question": "Przy wzroście rentowności cena standardowej obligacji stałokuponowej zwykle:", "options": ["Rośnie", "Spada", "Nie zmienia się", "Równa się kuponowi"], "correct": 1, "explanation": "Wyższa stopa dyskontowa obniża PV przyszłych przepływów."},
            {"id": "03-q3", "question": "Modified duration jest przede wszystkim miarą:", "options": ["Ryzyka kredytowego", "Lokalnej wrażliwości ceny na rentowność", "Płynności rynku", "Stopy podatkowej"], "correct": 1, "explanation": "Dmod przybliża procentową zmianę ceny przy małej zmianie rentowności."},
            {"id": "03-q4", "question": "YTC jest istotna, gdy:", "options": ["Emitent ma możliwość wcześniejszego wykupu", "Obligacja nie ma przepływów", "Rynek jest zamknięty", "Kupon jest równy zero"], "correct": 0, "explanation": "Call może skrócić życie obligacji względem terminu wykupu."},
            {"id": "03-q5", "question": "Convexity pomaga:", "options": ["Skorygować nieliniowość relacji cena–rentowność", "Obliczyć rating", "Usunąć default risk", "Zastąpić przepływy"], "correct": 0, "explanation": "Drugi składnik przybliżenia uwzględnia krzywiznę ceny."},
        ],
    },
    {
        "id": "04",
        "title": "Analiza akcji, wycena przedsiębiorstw i hybrydy",
        "intro": {
            "minutes": 60,
            "points": [
                "Połączysz informację rynkową z analizą modelu biznesowego, sprawozdań i ryzyka.",
                "Odczytasz powiązania między bilansem, rachunkiem wyników i przepływami pieniężnymi.",
                "Zastosujesz DDM/Gordona, FCFE/FCFF i EVA z kontrolą założeń.",
                "Policzysz teoretyczną wartość prawa poboru i podstawowe relacje obligacji zamiennej.",
            ],
        },
        "lessons": [
            lesson(
                "Efektywność rynku i wycena akcji",
                "Analiza fundamentalna szacuje wartość na podstawie przyszłych przepływów i ryzyka; techniczna opisuje zachowanie cen i wolumenu. Żaden model nie usuwa niepewności. Model Gordona jest szczególnym modelem dywidendowym zakładającym stały wzrost w nieskończoność.",
                [
                    {"latex": r"P_0=\\frac{D_1}{r-g},\\quad r>g", "label": "Model stałego wzrostu"},
                    {"latex": r"FCFF=EBIT(1-T)+D\\&A-CapEx-\\Delta NWC", "label": "Przepływ dla wszystkich dostarczycieli kapitału"},
                ],
                "Gdy g zbliża się do r, wynik modelu Gordona gwałtownie rośnie; to ostrzeżenie o wrażliwości, nie dowód wysokiej wartości.",
                {
                    "headers": ["Model", "Przepływ", "Stopa dyskontowa"],
                    "rows": [
                        ["FCFF", "Dla długu i kapitału", "WACC"],
                        ["FCFE", "Dla akcjonariuszy po finansowaniu długu", "Koszt kapitału własnego"],
                        ["DDM", "Dywidendy dla akcjonariuszy", "Koszt kapitału własnego"],
                    ],
                },
            ),
            lesson(
                "EVA, emisje i instrumenty hybrydowe",
                "EVA porównuje NOPAT z opłatą za kapitał zaangażowany. Dodatni zysk księgowy nie gwarantuje dodatniej EVA: projekt może nie pokrywać kosztu kapitału. Prawo poboru ogranicza rozwodnienie, jeśli akcjonariusz skorzysta lub sprzeda prawa. Obligacja zamienna łączy roszczenie dłużne z opcją zamiany na akcje.",
                [
                    {"latex": r"EVA=NOPAT-WACC\\times IC", "label": "Ekonomiczna wartość dodana"},
                    {"latex": r"TERP=\\frac{nP_0+K}{n+1}", "label": "Teoretyczna cena ex-rights"},
                ],
                "Wartość prawa zależy od proporcji emisji oraz ceny subskrypcyjnej; nie jest po prostu różnicą P0−K.",
            ),
            lesson(
                "Sprawozdania finansowe i jakość wyniku",
                "Bilans pokazuje aktywa, zobowiązania i kapitał własny na określony dzień. Rachunek zysków i strat ujmuje przychody i koszty za okres, a rachunek przepływów pieniężnych rozdziela przepływy operacyjne, inwestycyjne i finansowe. Zysk netto nie jest tym samym co gotówka: zmiany należności, zapasów, zobowiązań, amortyzacja i nakłady inwestycyjne tworzą różnice między wynikiem a przepływem. Analizuj noty, konsolidację, politykę rachunkowości i porównywalność okresów; przy danych MSSF lub krajowych regułach sprawdź podstawę sporządzenia raportu.",
                [
                    {"latex": r"A=Z+K", "label": "Równanie bilansowe"},
                    {"latex": r"FCF=OCF-CapEx", "label": "Uproszczony wolny przepływ pieniężny"},
                    {"latex": r"Margin_{EBIT}=\\frac{EBIT}{Revenue}", "label": "Marża operacyjna"},
                ],
                "Przychód i zysk są kategoriami memoriałowymi; nie utożsamiaj ich z wpływem gotówki ani FCF.",
            ),
        ],
        "lab_id": "lab_04",
        "calc_exercises": [
            {
                "id": "04-gordon",
                "title": "Wycena Gordona",
                "prompt": "Oczekiwana dywidenda za rok D1 wynosi 16,68 zł, wymagana stopa zwrotu 10%, a stałe tempo wzrostu 4%. Oblicz wartość akcji.",
                "inputs": {"nextDividend": 16.68, "requiredReturn": 0.10, "growthRate": 0.04},
                "expected": 278,
                "unit": "zł",
                "tolerance": 0.02,
                "hint_latex": r"P_0=\\frac{D_1}{r-g}",
                "solution_steps": ["Różnica r−g = 0,10−0,04 = 0,06.", "P0 = 16,68 / 0,06.", "Wartość modelowa wynosi 278,00 zł, o ile założenia stałego wzrostu są wiarygodne."],
            },
            {
                "id": "04-rights",
                "title": "Prawo poboru",
                "prompt": "Przed dniem bez prawa akcja kosztuje 110 zł. Jedno prawo pozwala objąć jedną nową akcję po 100 zł. Oblicz teoretyczną wartość jednego prawa.",
                "inputs": {"sharePrice": 110, "subscriptionPrice": 100, "oldSharesPerNewShare": 1},
                "expected": 5,
                "unit": "zł",
                "tolerance": 0.02,
                "hint_latex": r"TERP=\\frac{P_0+K}{2},\\quad R=P_0-TERP",
                "solution_steps": ["TERP = (110 + 100) / 2 = 105 zł.", "Jedno stare prawo ma wartość 110 − 105 = 5 zł.", "W praktyce uwzględnij proporcję emisji, koszty i warunki oferty."],
            },
        ],
        "decisions": [
            {
                "id": "04-eva-decision",
                "scenario": "Firma raportuje NOPAT 12 mln zł, kapitał zaangażowany 100 mln zł, a WACC 14%.",
                "options": [
                    {"id": "destroy", "label": "Wskazać ujemną EVA mimo dodatniego NOPAT", "impact": "Opłata za kapitał to 14 mln zł; EVA wynosi −2 mln zł."},
                    {"id": "create", "label": "Uznać, że dodatni NOPAT zawsze oznacza tworzenie wartości", "impact": "Pomija koszt kapitału 14 mln zł i błędnie wnioskuje o EVA."},
                    {"id": "zero", "label": "Przyjąć EVA równą zero", "impact": "Nie wynika to z danych; NOPAT różni się od opłaty kapitałowej."},
                ],
                "correct_option": "destroy",
                "analysis": "EVA = 12 − 0,14 × 100 = −2 mln zł. Zysk operacyjny po podatku jest dodatni, ale nie rekompensuje wymaganej stopy na kapitał.",
            },
            {
                "id": "04-convertible-decision",
                "scenario": "Obligacja zamienna kosztuje 1 040 zł. Nominał to 1 000 zł, współczynnik konwersji 20 akcji, a akcja kosztuje 48 zł.",
                "options": [
                    {"id": "hold", "label": "Porównać wartość konwersji 960 zł z ceną obligacji i zachować analizę długu", "impact": "Konwersja jest obecnie mniej warta niż cena 1 040 zł; obligacja ma nadal wartość dłużną."},
                    {"id": "convert", "label": "Konwertować natychmiast, bo kurs akcji jest dodatni", "impact": "Otrzymane akcje są warte 20 × 48 = 960 zł, czyli 80 zł mniej niż cena obligacji."},
                    {"id": "ignore", "label": "Uznać cenę akcji za floor obligacji", "impact": "Cena akcji i wartość długu to różne składniki instrumentu."},
                ],
                "correct_option": "hold",
                "analysis": "Wartość konwersji wynosi 960 zł. Porównanie z ceną 1 040 zł nie zachęca do natychmiastowej konwersji; ostateczna decyzja uwzględnia także floor długu i warunki emisji.",
            },
        ],
        "quiz": [
            {"id": "04-q1", "question": "Warunkiem klasycznego modelu Gordona jest:", "options": ["r ≤ g", "r > g", "g = 100%", "Brak dywidendy"], "correct": 1, "explanation": "Skończona wartość wymaga, aby stopa wymagana przewyższała stały wzrost."},
            {"id": "04-q2", "question": "FCFF jest przepływem dla:", "options": ["Wyłącznie akcjonariuszy", "Wszystkich dostarczycieli kapitału", "Wyłącznie pracowników", "Tylko państwa"], "correct": 1, "explanation": "FCFF jest dostępny dla wierzycieli i właścicieli."},
            {"id": "04-q3", "question": "Dodatni zysk netto gwarantuje dodatnią EVA:", "options": ["Tak", "Nie, EVA odejmuje koszt kapitału", "Tylko przy dywidendzie", "Tylko przy wzroście kursu"], "correct": 1, "explanation": "EVA porównuje NOPAT z opłatą za kapitał."},
            {"id": "04-q4", "question": "Prawo poboru może chronić dotychczasowego akcjonariusza przed:", "options": ["Ryzykiem stóp", "Rozwodnieniem udziału, jeśli skorzysta z praw", "Inflacją", "Ryzykiem walutowym"], "correct": 1, "explanation": "Prawo umożliwia objęcie nowych akcji proporcjonalnie do dotychczasowego udziału."},
            {"id": "04-q5", "question": "Wartość konwersji obligacji zamiennej to w uproszczeniu:", "options": ["Cena akcji × liczba akcji z konwersji", "Kupon × YTM", "Nominał − kupon", "WACC × dług"], "correct": 0, "explanation": "Wartość konwersji zależy od kursu akcji i współczynnika konwersji."},
            {"id": "04-q6", "question": "Które sprawozdanie pokazuje stan aktywów i zobowiązań na konkretny dzień?", "options": ["Bilans", "Rachunek przepływów pieniężnych", "Rachunek zysków i strat", "Raport zleceń"], "correct": 0, "explanation": "Bilans jest zestawieniem stanów na datę sprawozdawczą."},
        ],
    },
    {
        "id": "05",
        "title": "Dochód, ryzyko kapitałowe i finanse behawioralne",
        "intro": {
            "minutes": 50,
            "points": [
                "Rozdzielisz średnią arytmetyczną od geometrycznej i opiszesz efekt zmienności.",
                "Policzysz wariancję, semiwariancję i historyczny VaR z jawnie podaną konwencją.",
                "Wyjaśnisz awersję do strat i nieliniowe ważenie prawdopodobieństw.",
            ],
        },
        "lessons": [
            lesson(
                "Dochód i miary ryzyka",
                "Średnia arytmetyczna opisuje przeciętny wynik pojedynczego okresu. Średnia geometryczna uwzględnia składanie i jest właściwa do wielookresowego wzrostu kapitału. Wariancja mierzy rozproszenie w obie strony; semiwariancja skupia się na odchyleniach poniżej celu. VaR jest kwantylem straty dla określonego horyzontu i poziomu ufności.",
                [
                    {"latex": r"\\bar r=\\sum_i p_i r_i", "label": "Oczekiwana stopa zwrotu"},
                    {"latex": r"r_G=\\left[\\prod_{t=1}^{n}(1+r_t)\\right]^{1/n}-1", "label": "Średnia geometryczna"},
                ],
                "VaR nie mówi, jak duża może być strata po przekroczeniu kwantyla; nie jest maksymalną możliwą stratą.",
                {
                    "headers": ["Miara", "Opis", "Czego nie mówi"],
                    "rows": [
                        ["Odchylenie standardowe", "Typowa skala wahań wokół średniej", "Nie rozróżnia złych i dobrych odchyleń"],
                        ["Semiwariancja", "Ryzyko poniżej celu", "Nie określa ogona poza wybranym progiem"],
                        ["VaR", "Kwantyl straty", "Nie mierzy średniej straty po przekroczeniu"],
                    ],
                },
            ),
            lesson(
                "Teoria użyteczności i teoria perspektywy",
                "Klasyczna teoria użyteczności opisuje wybór przez oczekiwaną użyteczność. Teoria perspektywy podkreśla punkt odniesienia, silniejszą reakcję na stratę niż na równy zysk oraz zniekształcenie subiektywnej wagi prawdopodobieństw. Parametry modelu behawioralnego są opisem zachowania, nie uniwersalną stałą dla każdej osoby.",
                [
                    {"latex": r"v(x)=\\begin{cases}x^\\alpha,&x\\ge0\\\\-\\lambda(-x)^\\beta,&x<0\\end{cases}", "label": "Funkcja wartości"},
                    {"latex": r"w(p)=\\frac{p^\\gamma}{(p^\\gamma+(1-p)^\\gamma)^{1/\\gamma}}", "label": "Przykładowa funkcja ważenia prawdopodobieństwa"},
                ],
                "Współczynnik zmienności CV = σ/|E(r)| staje się niestabilny, gdy średnia jest bliska zeru, a przy średniej zerowej jest nieokreślony.",
            ),
        ],
        "lab_id": "lab_05",
        "calc_exercises": [
            {
                "id": "05-mean",
                "title": "Średnia arytmetyczna i geometryczna",
                "prompt": "Inwestycja traci 50% w pierwszym roku, a zyskuje 100% w drugim. Oblicz średnią geometryczną roczną.",
                "inputs": {"returns": [-0.5, 1]},
                "expected": 0,
                "unit": "%",
                "tolerance": 0.0002,
                "hint_latex": r"r_G=\\sqrt{(1-0.5)(1+1)}-1",
                "solution_steps": ["Kapitał po roku 1 to 50% wartości początkowej.", "Wzrost o 100% mnoży go przez 2, więc końcowy kapitał wraca do wartości początkowej.", "Średnia geometryczna wynosi 0% rocznie; arytmetyczna wyniosłaby 25%."],
            },
            {
                "id": "05-var",
                "title": "Odchylenie standardowe dwóch scenariuszy",
                "prompt": "Zwroty −10% i +10% są jednakowo prawdopodobne. Oblicz odchylenie standardowe w punktach procentowych.",
                "inputs": {"returns": [-0.1, 0.1], "probabilities": [0.5, 0.5]},
                "expected": 10,
                "unit": "pp",
                "tolerance": 0.02,
                "hint_latex": r"\\sigma=\\sqrt{\\sum_i p_i(r_i-E(r))^2}",
                "solution_steps": ["Średnia wynosi 0%.", "Wariancja = 0,5×(−0,1)² + 0,5×0,1² = 0,01.", "Odchylenie standardowe = 0,1, czyli 10 punktów procentowych."],
            },
        ],
        "decisions": [
            {
                "id": "05-risk-decision",
                "scenario": "Strategia A ma VaR 95% równy 4% dziennie. Inwestor interpretuje to jako gwarancję, że strata nie przekroczy 4%.",
                "options": [
                    {"id": "tail", "label": "Wyjaśnić, że VaR nie ogranicza straty poza kwantylem", "impact": "Strata w najgorszych 5% dni może przekroczyć 4%; warto uzupełnić analizę Expected Shortfall i stresami."},
                    {"id": "guarantee", "label": "Potwierdzić gwarantowany limit", "impact": "Błędnie przedstawia ryzyko ogonowe jako ograniczone."},
                    {"id": "ignore", "label": "Pominąć horyzont VaR", "impact": "Miara bez horyzontu i poziomu ufności traci interpretację."},
                ],
                "correct_option": "tail",
                "analysis": "VaR jest kwantylem dla danego horyzontu i poziomu ufności, a nie maksymalną stratą. Warto sprawdzić rozkład ogonowy i scenariusze skrajne.",
            },
            {
                "id": "05-behavior-decision",
                "scenario": "Klient odrzuca pewną stratę 1 000 zł, lecz akceptuje loterię 50%: strata 2 500 zł albo brak straty.",
                "options": [
                    {"id": "explain", "label": "Omówić punkt odniesienia, ryzyko i konsekwencje bez przypisywania klientowi stałej preferencji", "impact": "Oczekiwana strata loterii to 1 250 zł; scenariusz jest gorszy od pewnej straty w wartości oczekiwanej."},
                    {"id": "recommend", "label": "Rekomendować loterię jako matematycznie lepszą", "impact": "Oczekiwana strata 1 250 zł przekracza pewne 1 000 zł."},
                    {"id": "label", "label": "Uznać, że każdy inwestor zachowa się tak samo", "impact": "Uogólnienie ignoruje indywidualne preferencje i kontekst."},
                ],
                "correct_option": "explain",
                "analysis": "Wartość oczekiwana loterii to 0,5×2 500 = 1 250 zł straty. Decyzję należy omówić w kontekście tolerancji ryzyka i punktu odniesienia.",
            },
        ],
        "quiz": [
            {"id": "05-q1", "question": "Po zwrotach −50% i +100% kapitał końcowy względem początkowego wynosi:", "options": ["150%", "100%", "75%", "50%"], "correct": 1, "explanation": "Mnożniki 0,5 i 2 dają iloczyn 1."},
            {"id": "05-q2", "question": "VaR 95% jest:", "options": ["Maksymalną możliwą stratą", "Kwantylem rozkładu straty dla podanego horyzontu", "Gwarancją wyniku", "Średnią stopą zwrotu"], "correct": 1, "explanation": "VaR nie opisuje wielkości strat w ogonie poza kwantylem."},
            {"id": "05-q3", "question": "Semiwariancja koncentruje się na:", "options": ["Odchyleniach powyżej celu", "Odchyleniach poniżej celu", "Tylko dywidendach", "Przepływach kuponowych"], "correct": 1, "explanation": "To miara downside risk względem wybranego progu."},
            {"id": "05-q4", "question": "Współczynnik CV = σ/|E(r)| jest problematyczny, gdy:", "options": ["Średnia jest bliska zeru", "Zmienność jest dodatnia", "Aktywo ma cenę", "Zwrot jest roczny"], "correct": 0, "explanation": "Mały mianownik czyni iloraz niestabilnym; przy średniej zero jest nieokreślony."},
            {"id": "05-q5", "question": "Teoria perspektywy uwzględnia m.in.:", "options": ["Punkt odniesienia i asymetrię reakcji na straty", "Wyłącznie wartość księgową", "Gwarancję zysku", "Brak emocji"], "correct": 0, "explanation": "Model opisuje m.in. zależność wartości od punktu odniesienia i awersję do strat."},
        ],
    },
    {
        "id": "06",
        "title": "Teoria portfela, CAPM i APT",
        "intro": {
            "minutes": 60,
            "points": [
                "Policzysz oczekiwany zwrot, wariancję portfela i kowariancję scenariuszową.",
                "Zrozumiesz MVP, granicę efektywną oraz wpływ korelacji na dywersyfikację.",
                "Odróżnisz CML od SML i obliczysz alfę Jensena oraz miary Sharpe’a/Treynora.",
            ],
        },
        "lessons": [
            lesson(
                "Ryzyko portfela i granica efektywna",
                "W portfelu dwóch aktywów ryzyko zależy nie tylko od ich odchyleń, lecz także od kowariancji. Im niższa korelacja, tym większy potencjał dywersyfikacji. Granica efektywna zawiera portfele o najwyższym oczekiwanym zwrocie dla danego ryzyka; MVP ma najniższą wariancję spośród dopuszczalnych portfeli.",
                [
                    {"latex": r"Cov(R_1,R_2)=\\sum_i p_i(r_{1i}-E(r_1))(r_{2i}-E(r_2))", "label": "Pełny licznik kowariancji scenariuszowej"},
                    {"latex": r"\\sigma_p^2=w_1^2\\sigma_1^2+w_2^2\\sigma_2^2+2w_1w_2\\rho_{12}\\sigma_1\\sigma_2", "label": "Wariancja portfela dwóch aktywów"},
                ],
                "Korelacja −1 nie gwarantuje portfela bez ryzyka, jeśli wagi nie równoważą ekspozycji i założenia o zwrotach są nietrafne.",
                {
                    "headers": ["Linia", "Ryzyko na osi", "Zastosowanie"],
                    "rows": [
                        ["CML", "Całkowite odchylenie standardowe", "Portfele efektywne z aktywem wolnym od ryzyka"],
                        ["SML", "Beta systematyczna", "Wymagany zwrot pojedynczego aktywa w CAPM"],
                    ],
                },
            ),
            lesson(
                "CAPM, APT i ocena wyników",
                "CAPM wiąże wymagany zwrot z betą rynku; alpha Jensena mierzy nadwyżkę ponad ten zwrot. APT opisuje zwrot przez wiele czynników ryzyka. Sharpe dzieli premię ponad stopę wolną od ryzyka przez całkowite odchylenie standardowe, Treynor przez betę. Porównanie wymaga zgodnego okresu i benchmarku.",
                [
                    {"latex": r"E(R_i)=R_f+\\beta_i(E(R_M)-R_f)", "label": "CAPM"},
                    {"latex": r"\\alpha_i=r_i-[r_f+\\beta_i(r_M-r_f)]", "label": "Alfa Jensena z prawidłowym zakresem nawiasów"},
                    {"latex": r"S=\\frac{R_p-R_f}{\\sigma_p},\\quad T=\\frac{R_p-R_f}{\\beta_p}", "label": "Sharpe i Treynor"},
                ],
                "CML używa ryzyka całkowitego σ, a SML używa ryzyka systematycznego β; nie zamieniaj ich osi.",
            ),
        ],
        "lab_id": "lab_06",
        "calc_exercises": [
            {
                "id": "06-cov",
                "title": "Kowariancja w dwóch stanach",
                "prompt": "Dwa stany mają prawdopodobieństwo 50%. Aktywo 1: −10%, +10%. Aktywo 2: −5%, +5%. Oblicz kowariancję w zapisie dziesiętnym.",
                "inputs": {"firstReturns": [-0.1, 0.1], "secondReturns": [-0.05, 0.05], "probabilities": [0.5, 0.5]},
                "expected": 0.005,
                "unit": "stopa²",
                "tolerance": 0.00002,
                "hint_latex": r"\\sum_i p_i(r_{1i}-E(r_1))(r_{2i}-E(r_2))",
                "solution_steps": ["Obie oczekiwane stopy wynoszą 0.", "Każdy stan ma iloczyn odchyleń 0,005.", "Średnia ważona dwóch identycznych iloczynów wynosi kowariancję 0,005."],
            },
            {
                "id": "06-alpha",
                "title": "Alfa Jensena",
                "prompt": "Portfel zarobił 12%, stopa wolna od ryzyka to 3%, beta 1,2, a rynek zwrócił 9%. Oblicz alfę Jensena.",
                "inputs": {"assetReturn": 0.12, "riskFreeRate": 0.03, "beta": 1.2, "marketReturn": 0.09},
                "expected": 1.8,
                "unit": "pp",
                "tolerance": 0.02,
                "hint_latex": r"\\alpha=r-[r_f+\\beta(r_M-r_f)]",
                "solution_steps": ["CAPM: 3% + 1,2 × (9%−3%) = 10,2%.", "Alfa = 12% − 10,2% = 1,8 pp, czyli 0,018 w zapisie dziesiętnym.", "Wpisz wynik w procentach: 1,8."],
            },
        ],
        "decisions": [
            {
                "id": "06-correlation-decision",
                "scenario": "Dwa aktywa mają σ1=20%, σ2=15%, wagi po 50%. Korelacja spada z +1 do 0, przy niezmienionych oczekiwanych zwrotach.",
                "options": [
                    {"id": "diversify", "label": "Oczekiwać spadku wariancji portfela", "impact": "Przy ρ=1 σp=17,5%; przy ρ=0 σp≈12,5%."},
                    {"id": "same", "label": "Oczekiwać niezmienionego ryzyka", "impact": "Pomija składnik kowariancji, który się zmienił."},
                    {"id": "increase", "label": "Oczekiwać wzrostu ryzyka", "impact": "Przy dodatnich wagach obniżenie korelacji zmniejsza składnik wspólny."},
                ],
                "correct_option": "diversify",
                "analysis": "Dla wag 0,5 i σ1=0,20, σ2=0,15 wariancja przy ρ=1 to 0,030625 (σ=17,5%), a przy ρ=0 to 0,015625 (σ=12,5%).",
            },
            {
                "id": "06-sml-decision",
                "scenario": "CAPM daje wymagany zwrot 9,5% dla aktywa o danej becie. Zrealizowany zwrot w okresie wyniósł 11,0%.",
                "options": [
                    {"id": "positive", "label": "Alfa Jensena jest dodatnia: +1,5 pp", "impact": "Zwrot przewyższył benchmark CAPM o 1,5 pp."},
                    {"id": "negative", "label": "Alfa jest −1,5 pp", "impact": "Odwraca znak różnicy rzeczywisty minus wymagany."},
                    {"id": "zero", "label": "Alfa równa się zero", "impact": "Nie uwzględnia przewagi 11,0% nad 9,5%."},
                ],
                "correct_option": "positive",
                "analysis": "Alfa = r − [rf + β(rM−rf)] = 11,0% − 9,5% = +1,5 pp. Wynik historyczny nie gwarantuje powtórzenia.",
            },
        ],
        "quiz": [
            {"id": "06-q1", "question": "W wariancji portfela dwóch aktywów występuje składnik:", "options": ["2w1w2ρσ1σ2", "w1+w2", "Sam kupon", "Tylko beta rynku"], "correct": 0, "explanation": "Składnik kowariancji pokazuje współzależność zwrotów."},
            {"id": "06-q2", "question": "CML używa na osi ryzyka:", "options": ["Bety", "Odchylenia standardowego portfela", "WACC", "Duration"], "correct": 1, "explanation": "CML opisuje efektywne portfele względem całkowitej zmienności."},
            {"id": "06-q3", "question": "SML w CAPM wiąże wymagany zwrot z:", "options": ["Betią", "Kuponem", "P/E", "Wolumenem"], "correct": 0, "explanation": "SML przedstawia zależność oczekiwanego zwrotu od beta."},
            {"id": "06-q4", "question": "Jeśli r=12%, CAPM=10%, alfa Jensena wynosi:", "options": ["−2 pp", "+2 pp", "22%", "0%"], "correct": 1, "explanation": "Alfa jest różnicą zwrotu portfela i zwrotu wymaganego przez CAPM."},
            {"id": "06-q5", "question": "Sharpe różni się od Treynora tym, że w mianowniku używa:", "options": ["Sharpe: σ; Treynor: β", "Sharpe: β; Treynor: σ", "Oba: kuponu", "Oba: NPV"], "correct": 0, "explanation": "Sharpe odnosi premię do ryzyka całkowitego, Treynor do systematycznego."},
        ],
    },
    {
        "id": "07",
        "title": "Wycena instrumentów pochodnych i hedging",
        "intro": {
            "minutes": 65,
            "points": [
                "Sprawdzisz brak arbitrażu i parytet put–call dla opcji europejskich.",
                "Odczytasz wpływ ceny bazowej, zmienności, czasu i stopy na cenę opcji i Greeks.",
                "Zastosujesz drzewo CRR, BSM, cost-of-carry, swapy oraz hedge futures.",
            ],
        },
        "lessons": [
            lesson(
                "Opcje, parytet i modele wyceny",
                "Opcja call daje prawo kupna, put prawo sprzedaży. Nabywca płaci premię i ma ograniczoną stratę do premii; wystawca przyjmuje zobowiązanie. Parytet put–call wiąże ceny europejskich opcji o tym samym instrumencie, strike i terminie, przy założeniu braku arbitrażu.",
                [
                    {"latex": r"C-P=S_0-Ke^{-rT}", "label": "Parytet put–call bez dywidendy"},
                    {"latex": r"d_1=\\frac{\\ln(S_0/K)+(r+\\sigma^2/2)T}{\\sigma\\sqrt{T}},\\quad d_2=d_1-\\sigma\\sqrt{T}", "label": "Black–Scholes–Merton"},
                ],
                "Porównanie parytetowe wymaga zgodnych terminów, stylu wykonania, strike i założeń o dywidendach oraz finansowaniu.",
                {
                    "headers": ["Pozycja", "Prawo / obowiązek", "Typowy profil"],
                    "rows": [
                        ["Long call", "Prawo kupna", "Strata ograniczona do premii"],
                        ["Long put", "Prawo sprzedaży", "Zabezpieczenie spadku po koszcie premii"],
                        ["Short option", "Obowiązek po wykonaniu", "Ryzyko może być duże"],
                    ],
                },
            ),
            lesson(
                "Greeks, drzewa i hedging",
                "Delta mierzy lokalną wrażliwość opcji na instrument bazowy; gamma opisuje zmianę delty; vega reaguje na zmienność; theta na upływ czasu; rho na stopę. Drzewo CRR aproksymuje ruch ceny w krokach i wycenia przez replikację/miarę neutralną względem ryzyka. Hedge futures dobiera liczbę kontraktów według ekspozycji, bety, kursu i mnożnika.",
                [
                    {"latex": r"\\Delta_{hedge}=\\frac{V_p(\\beta_p-\\beta_t)}{F\\times M}", "label": "Liczba kontraktów do zmiany bety"},
                    {"latex": r"F_0=S_0e^{(r-q)T}", "label": "Cost-of-carry z dochodem q"},
                ],
                "Greeks są lokalne i zależne od modelu; przy dużym ruchu bazowego delta i gamma nie pozostają stałe.",
            ),
        ],
        "lab_id": "lab_07",
        "calc_exercises": [
            {
                "id": "07-bsm",
                "title": "Wycena call w BSM",
                "prompt": "Opcja europejska: S=50 zł, K=52 zł, T=0,5 roku, stopa wolna od ryzyka 1% i zmienność 16,3%. Oblicz wartość call bez dywidendy.",
                "inputs": {"spot": 50, "strike": 52, "years": 0.5, "riskFreeRate": 0.01, "volatility": 0.163},
                "expected": 1.57,
                "unit": "zł",
                "tolerance": 0.03,
                "hint_latex": r"C=S_0N(d_1)-Ke^{-rT}N(d_2)",
                "solution_steps": ["Policz d1 i d2 z podanych parametrów.", "Odczytaj dystrybuanty standardowego rozkładu normalnego.", "Podstaw do wzoru BSM; przybliżony wynik to 1,57 zł."],
            },
            {
                "id": "07-hedge",
                "title": "Hedge futures WIG20",
                "prompt": "Portfel ma wartość 10 mln zł, beta 1,72; chcesz zejść do bety 1,00. Futures kosztuje 3 200 pkt, mnożnik to 20 zł/pkt. Oblicz liczbę kontraktów do sprzedaży.",
                "inputs": {"portfolioValue": 10000000, "currentBeta": 1.72, "targetBeta": 1, "futuresPrice": 3200, "multiplier": 20},
                "expected": 113,
                "unit": "kontraktów",
                "tolerance": 0.01,
                "hint_latex": r"n=\\frac{V_p(\\beta_p-\\beta_t)}{F\\times M}",
                "solution_steps": ["Różnica bety wynosi 0,72.", "Nominał kontraktu = 3 200 × 20 = 64 000 zł.", "n = 10 000 000 × 0,72 / 64 000 = 112,5, po zaokrągleniu 113 kontraktów do sprzedaży."],
            },
        ],
        "decisions": [
            {
                "id": "07-parity-decision",
                "scenario": "Call i put europejskie mają S=100, K=100, T=1, r=5%. Call kosztuje 10 zł, put 5 zł, brak dywidend.",
                "options": [
                    {"id": "check", "label": "Sprawdzić parytet i rozważyć strategię arbitrażową po kosztach", "impact": "Lewa strona C−P=5 zł; prawa S−PV(K)≈4,88 zł; różnica około 0,12 zł przed spreadami."},
                    {"id": "ignore", "label": "Uznać ceny za identyczne", "impact": "Pominięta różnica może zniknąć po spreadzie i kosztach, ale trzeba ją najpierw policzyć."},
                    {"id": "buy", "label": "Kupić oba instrumenty bez sprawdzenia replikacji", "impact": "Nie wynika z parytetu; kierunek pozycji zależy od znaku odchylenia."},
                ],
                "correct_option": "check",
                "analysis": "Parytet wskazuje niewielkie odchylenie teoretyczne. Bez bid/ask, finansowania i kosztów transakcyjnych nie można uznać go za wykonalny arbitraż.",
            },
            {
                "id": "07-hedge-decision",
                "scenario": "Portfel beta 1,72 ma zostać zredukowany do beta 1,00 przy użyciu FW20. Wartość portfela 10 mln zł, futures 3 200 pkt, mnożnik 20 zł.",
                "options": [
                    {"id": "short", "label": "Sprzedać około 113 kontraktów", "impact": "Redukuje ekspozycję o około 0,72 × 10 mln zł, z zaokrągleniem i ryzykiem bazy."},
                    {"id": "long", "label": "Kupić 113 kontraktów", "impact": "Zwiększa ekspozycję rynkową w kierunku przeciwnym do celu."},
                    {"id": "zero", "label": "Nie zmieniać pozycji", "impact": "Beta pozostaje około 1,72."},
                ],
                "correct_option": "short",
                "analysis": "Liczba kontraktów = 10 mln × (1,72−1,00) / (3 200×20) ≈ 112,5. Zaokrąglenie do 113 kontraktów krótkich jest przybliżeniem, nie idealnym hedge'em.",
            },
        ],
        "quiz": [
            {"id": "07-q1", "question": "Nabywca opcji call ma:", "options": ["Obowiązek kupna", "Prawo kupna", "Prawo sprzedaży", "Udział w spółce"], "correct": 1, "explanation": "Call daje prawo, nie obowiązek, nabycia instrumentu bazowego."},
            {"id": "07-q2", "question": "Vega mierzy wrażliwość ceny opcji na:", "options": ["Zmienność", "Czas do wykupu", "Stopę dywidendy wyłącznie", "Kurs walutowy zawsze"], "correct": 0, "explanation": "Vega jest pochodną wartości opcji względem zmienności."},
            {"id": "07-q3", "question": "Parytet put–call dotyczy w podstawowej postaci:", "options": ["Opcji europejskich o zgodnych parametrach", "Dowolnych futures", "Akcji różnych emitentów", "Tylko opcji amerykańskich"], "correct": 0, "explanation": "Wymaga zgodnych instrumentów bazowych, strike i terminu."},
            {"id": "07-q4", "question": "Dodatnia delta long call oznacza, że wzrost S przy pozostałych założeniach:", "options": ["Zwykle zwiększa wartość call", "Zawsze obniża wartość", "Nie wpływa", "Usuwa premię"], "correct": 0, "explanation": "Call ma dodatnią deltę w standardowym modelu."},
            {"id": "07-q5", "question": "Hedge futures do obniżenia dodatniej bety portfela wymaga zwykle:", "options": ["Pozycji krótkiej w kontraktach", "Pozycji długiej", "Kupna wyłącznie obligacji", "Sprzedaży opcji put"], "correct": 0, "explanation": "Krótka pozycja indeksowa kompensuje część dodatniej ekspozycji rynkowej."},
        ],
    },
    {
        "id": "08",
        "title": "Analiza inwestycji w przedsiębiorstwie",
        "intro": {
            "minutes": 55,
            "points": [
                "Zbudujesz przepływy EoR/CFoR i uwzględnisz podatek oraz kapitał obrotowy.",
                "Policzysz WACC, NPV, PI, IRR/MIRR i koszt emisji kapitału.",
                "Porównasz RADR z ekwiwalentem pewności oraz wartość opcji odroczenia.",
            ],
        },
        "lessons": [
            lesson(
                "Przepływy, koszt kapitału i kryteria",
                "Przepływy projektu powinny być przyrostowe, po opodatkowaniu i niezależne od sposobu finansowania, jeśli dyskontuje się je WACC. WACC uwzględnia wagi rynkowe kapitału własnego i długu po tarczy podatkowej. Koszty emisji ujmuje się zgodnie z przyjętą metodą i harmonogramem, a nie pomija automatycznie.",
                [
                    {"latex": r"WACC=w_Ek_E+w_Dk_D(1-T)", "label": "Średni ważony koszt kapitału"},
                    {"latex": r"PI=\\frac{PV_+}{I_0}", "label": "Indeks rentowności"},
                ],
                "Nie mieszaj przepływów dla firmy (FCFF) z kosztem kapitału własnego; przepływy i stopa muszą odpowiadać sobie zakresem.",
                {
                    "headers": ["Metoda", "Reguła", "Uwaga"],
                    "rows": [
                        ["NPV", "Akceptuj, gdy NPV > 0", "Uwzględnia skalę wartości"],
                        ["PI", "Akceptuj, gdy PI > 1", "Przy ograniczonym kapitale może wspierać ranking"],
                        ["IRR", "Porównaj z kosztem kapitału", "Może mieć wiele rozwiązań"],
                        ["MIRR", "Jawne stopy finansowania i reinwestycji", "Zależna od przyjętych stóp"],
                    ],
                },
            ),
            lesson(
                "Ryzyko, ekwiwalent pewności i opcje realne",
                "RADR zwiększa stopę dyskontową dla ryzykownych przepływów, a metoda ekwiwalentu pewności redukuje przepływy i dyskontuje je stopą bezpieczną. Opcja odroczenia ma wartość, gdy decyzja może poczekać na informację, a inwestycja jest częściowo nieodwracalna. Wartość opcji nie zastępuje analizy bazowej.",
                [
                    {"latex": r"NPV_{CE}=\\sum_t\\frac{CE_t}{(1+r_f)^t}-I_0", "label": "Ekwiwalent pewności"},
                    {"latex": r"CE_t=\\alpha_t E(CF_t),\\quad 0\\le\\alpha_t\\le1", "label": "Przepływ skorygowany o ryzyko"},
                ],
                "Nie stosuj jednocześnie pełnej premii za ryzyko w RADR i pełnego haircutu w CE dla tych samych przepływów.",
            ),
        ],
        "lab_id": "lab_08",
        "calc_exercises": [
            {
                "id": "08-wacc",
                "title": "WACC po tarczy podatkowej",
                "prompt": "Kapitał własny ma wartość rynkową 60 mln zł i koszt 12%; dług 40 mln zł kosztuje 7%; podatek 19%. Oblicz WACC.",
                "inputs": {"equity": 60000000, "debt": 40000000, "costOfEquity": 0.12, "costOfDebt": 0.07, "taxRate": 0.19},
                "expected": 9.468,
                "unit": "%",
                "tolerance": 0.02,
                "hint_latex": r"WACC=0.6(12\\%)+0.4(7\\%)(1-19\\%)",
                "solution_steps": ["Waga kapitału własnego 0,6, długu 0,4.", "Koszt długu po podatku = 7%×0,81 = 5,67%.", "WACC = 0,6×12% + 0,4×5,67% = 9,468%."],
            },
            {
                "id": "08-npv",
                "title": "NPV i PI",
                "prompt": "Nakład początkowy to 1 000 zł. Projekt przynosi 600 zł po roku i 600 zł po dwóch latach. Stopa wynosi 10%. Oblicz NPV.",
                "inputs": {"cashFlows": [-1000, 600, 600], "rate": 0.10},
                "expected": 41.32,
                "unit": "zł",
                "tolerance": 0.03,
                "hint_latex": r"NPV=-1\\,000+\\frac{600}{1.1}+\\frac{600}{1.1^2}",
                "solution_steps": ["PV wpływów = 545,45 + 495,87 = 1 041,32 zł.", "NPV = 1 041,32 − 1 000 = 41,32 zł.", "Projekt przekracza wymagany zwrot przy zadanych przepływach."],
            },
        ],
        "decisions": [
            {
                "id": "08-capital-decision",
                "scenario": "Budżet inwestycyjny jest ograniczony. Projekt X ma NPV 120 tys. zł i nakład 1 mln zł; projekt Y ma NPV 90 tys. zł i nakład 500 tys. zł. Są niezależne, ale budżet wynosi 1 mln zł.",
                "options": [
                    {"id": "y", "label": "Wybrać Y i rozważyć pozostały budżet dla innych projektów", "impact": "Y tworzy 90 tys. zł przy połowie budżetu; X tworzy 120 tys. zł i wykorzystuje całość."},
                    {"id": "x", "label": "Wybrać X bez analizy ograniczenia", "impact": "Maksymalizuje NPV w pojedynczym wyborze, ale może nie być optymalny przy podzielnym portfelu projektów."},
                    {"id": "both", "label": "Wybrać oba", "impact": "Łączny nakład 1,5 mln zł przekracza budżet o 500 tys. zł."},
                ],
                "correct_option": "y",
                "analysis": "Przy stałych, niepodzielnych projektach X daje większe NPV z całego budżetu; jednak w zestawie odpowiedzi Y jest racjonalne tylko wtedy, gdy pozostałe 500 tys. zł można wykorzystać. Decyzja ujawnia potrzebę jawnego kryterium przy ograniczeniu kapitału.",
            },
            {
                "id": "08-delay-decision",
                "scenario": "Projekt ma dziś NPV −100 tys. zł, ale za rok pojawi się informacja o popycie. Inwestycja jest nieodwracalna, a opóźnienie nie niszczy rynku.",
                "options": [
                    {"id": "wait", "label": "Wycenić opcję odroczenia i wartość informacji", "impact": "Możliwość rezygnacji w scenariuszu słabego popytu może ograniczyć downside."},
                    {"id": "invest", "label": "Inwestować dziś tylko dlatego, że projekt może kiedyś być opłacalny", "impact": "Ujemna bieżąca NPV nie jest sama w sobie argumentem za natychmiastową realizacją."},
                    {"id": "reject", "label": "Odrzucić bez analizy wartości czekania", "impact": "Można utracić dodatnią wartość opcji decyzyjnej."},
                ],
                "correct_option": "wait",
                "analysis": "Odroczenie ma wartość, jeśli nowa informacja wpływa na decyzję, inwestycja jest nieodwracalna, a koszt czekania jest ograniczony. Trzeba oszacować tę wartość, nie zakładać jej automatycznie.",
            },
        ],
        "quiz": [
            {"id": "08-q1", "question": "W WACC koszt długu po podatku to:", "options": ["kD(1−T)", "kD+T", "kE(1−T)", "T/kD"], "correct": 0, "explanation": "Tarcza podatkowa obniża efektywny koszt odsetek przy spełnieniu założeń."},
            {"id": "08-q2", "question": "Dodatnie NPV przy właściwej stopie oznacza:", "options": ["Wartość ponad wymagany koszt kapitału", "Brak ryzyka", "Zawsze najwyższą IRR", "Zerowy nakład"], "correct": 0, "explanation": "NPV mierzy wartość bieżącą netto projektu."},
            {"id": "08-q3", "question": "Przepływy FCFF należy dyskontować zasadniczo:", "options": ["WACC", "Kosztem długu bez podatku", "Stopą dywidendy", "Stopą inflacji"], "correct": 0, "explanation": "FCFF jest dostępny wszystkim dostarczycielom kapitału."},
            {"id": "08-q4", "question": "Metoda CE koryguje ryzyko przez:", "options": ["Przepływy, a następnie używa stopy bezpiecznej", "Podwójne liczenie premii", "Tylko nakład", "Zastąpienie wszystkich CF przez zero"], "correct": 0, "explanation": "Ekwiwalent pewności przekształca ryzykowne CF w ich ekwiwalenty pewne."},
            {"id": "08-q5", "question": "Opcja odroczenia jest bardziej wartościowa, gdy:", "options": ["Pojawi się informacja, a inwestycja jest nieodwracalna", "Projekt jest całkowicie odwracalny bez kosztu", "Brak niepewności i kosztu czekania", "WACC zawsze wynosi zero"], "correct": 0, "explanation": "Możliwość poczekania i późniejszego wyboru ma wartość przy niepewności i nieodwracalności."},
        ],
    },
    {
        "id": "09",
        "title": "Analiza inwestycji na rynku nieruchomości",
        "intro": {
            "minutes": 50,
            "points": [
                "Oszacujesz dochód operacyjny netto i wartość przez kapitalizację NOI/r.",
                "Zbudujesz NPV/IRR z wartością rezydualną i przeanalizujesz czynniki modelu hedonicznego.",
                "Policzysz LTV i ratę kredytu oraz nazwiesz ryzyka MBS/CMO.",
            ],
        },
        "lessons": [
            lesson(
                "Wycena dochodowa i przepływy",
                "NOI obejmuje przychody operacyjne po uwzględnieniu pustostanów i kosztów operacyjnych, lecz przed finansowaniem i podatkiem dochodowym właściciela. Wycena bezpośrednią kapitalizacją dzieli stabilizowane NOI przez stopę kapitalizacji. NPV/IRR wymagają przepływów w czasie i jawnej wartości rezydualnej.",
                [
                    {"latex": r"NOI=R_{eff}-C_{op}", "label": "Dochód operacyjny netto"},
                    {"latex": r"V=\\frac{NOI_1}{r_{cap}}", "label": "Kapitalizacja bezpośrednia"},
                ],
                "Nie odejmuj raty kredytu przy obliczaniu NOI nieruchomości; finansowanie analizuje się oddzielnie.",
                {
                    "headers": ["Miara", "Co obejmuje", "Uwaga"],
                    "rows": [
                        ["NOI", "Operacyjny dochód nieruchomości", "Przed kosztem długu"],
                        ["LTV", "Dług / wartość zabezpieczenia", "Nie jest samodzielną miarą zdolności spłaty"],
                        ["Cap rate", "NOI / wartość", "Zależy od stabilności i ryzyka dochodu"],
                    ],
                },
            ),
            lesson(
                "Model hedoniczny i sekurytyzacja",
                "Model hedoniczny wyjaśnia cenę przez cechy nieruchomości, takie jak powierzchnia, standard, lokalizacja i dostępność usług. Parametry są estymowane na danych porównywalnych i nie gwarantują wartości konkretnego lokalu. MBS przenosi ekspozycję na pulę kredytów; CMO dzieli przepływy na transze o odmiennym profilu przedpłaty i duration.",
                [
                    {"latex": r"P_i=\\beta_0+\\beta_1A_i+\\beta_2L_i+\\beta_3S_i+\\epsilon_i", "label": "Przykładowy model hedoniczny"},
                    {"latex": r"LTV=\\frac{D}{V}", "label": "Relacja długu do wartości"},
                ],
                "Przedpłaty kredytów hipotecznych mogą zmieniać przepływy MBS/CMO i skracać lub wydłużać oczekiwany czas życia.",
            ),
        ],
        "lab_id": "lab_09",
        "calc_exercises": [
            {
                "id": "09-noi",
                "title": "Wycena z NOI",
                "prompt": "Stabilizowany NOI nieruchomości wynosi 125 000 zł rocznie, a stopa kapitalizacji 6%. Oblicz wartość dochodową.",
                "inputs": {"noi": 125000, "capitalizationRate": 0.06},
                "expected": 2083333.33,
                "unit": "zł",
                "tolerance": 0.05,
                "hint_latex": r"V=NOI/r_{cap}",
                "solution_steps": ["Podziel roczny NOI 125 000 zł przez 0,06.", "Wartość = 2 083 333,33 zł.", "Wynik jest wrażliwy na stabilność NOI i dobór cap rate."],
            },
            {
                "id": "09-ltv",
                "title": "LTV i kapitał własny",
                "prompt": "Cena nieruchomości to 800 000 zł. Kredyt wynosi 600 000 zł. Oblicz LTV w procentach.",
                "inputs": {"loan": 600000, "value": 800000},
                "expected": 75,
                "unit": "%",
                "tolerance": 0.02,
                "hint_latex": r"LTV=\\frac{D}{V}",
                "solution_steps": ["Podziel 600 000 przez 800 000.", "LTV = 0,75 = 75%.", "Pozostałe 25% to udział kapitału własnego przed kosztami transakcyjnymi."],
            },
        ],
        "decisions": [
            {
                "id": "09-noi-decision",
                "scenario": "Nieruchomość generuje 150 tys. zł efektywnego przychodu, koszty operacyjne 25 tys. zł. Cap rate 6%. Sprzedający liczy wartość na podstawie przychodu brutto.",
                "options": [
                    {"id": "noi", "label": "Użyć NOI=125 tys. zł; wartość około 2,083 mln zł", "impact": "150 tys. − 25 tys. = 125 tys.; 125 tys./6% ≈ 2 083 333 zł."},
                    {"id": "gross", "label": "Użyć 150 tys. zł jako NOI", "impact": "Wycena 2,5 mln zł pomija koszty operacyjne."},
                    {"id": "debt", "label": "Odjąć raty kredytu od NOI", "impact": "Miesza analizę aktywa z analizą finansowania."},
                ],
                "correct_option": "noi",
                "analysis": "NOI po kosztach operacyjnych wynosi 125 tys. zł. Przy kapitalizacji 6% wskazanie wartości to około 2,083 mln zł, przed korektami i kosztami.",
            },
            {
                "id": "09-mortgage-decision",
                "scenario": "Wartość zabezpieczenia spadła z 1 000 000 do 800 000 zł, a saldo kredytu pozostało 600 000 zł.",
                "options": [
                    {"id": "recalc", "label": "Ponownie policzyć LTV: wzrasta z 60% do 75%", "impact": "600 000/800 000 = 75%; zabezpieczenie ma mniejszy bufor."},
                    {"id": "same", "label": "Uznać, że LTV się nie zmieniło", "impact": "Saldo nie zmieniło się, ale mianownik spadł."},
                    {"id": "zero", "label": "Przyjąć LTV zero", "impact": "Pomija istniejący dług."},
                ],
                "correct_option": "recalc",
                "analysis": "LTV = saldo długu / aktualna wartość zabezpieczenia. Spadek wyceny podnosi LTV z 60% do 75%.",
            },
        ],
        "quiz": [
            {"id": "09-q1", "question": "NOI jest zasadniczo liczone:", "options": ["Po ratach kredytu", "Przed finansowaniem", "Po dywidendzie", "Jako cena zakupu"], "correct": 1, "explanation": "NOI opisuje operacyjny dochód aktywa, a nie przepływ po finansowaniu."},
            {"id": "09-q2", "question": "Wartość przez bezpośrednią kapitalizację to:", "options": ["NOI / cap rate", "Cap rate / NOI", "LTV × rata", "Cena × beta"], "correct": 0, "explanation": "Przy stabilnych założeniach wartość jest ilorazem NOI i stopy kapitalizacji."},
            {"id": "09-q3", "question": "LTV mierzy:", "options": ["Dług do wartości zabezpieczenia", "NOI do cap rate", "Dochód do podatku", "Czynsz do powierzchni"], "correct": 0, "explanation": "LTV jest relacją kwoty kredytu do wartości nieruchomości."},
            {"id": "09-q4", "question": "Model hedoniczny szacuje cenę na podstawie:", "options": ["Cech nieruchomości", "Wyłącznie stopy wolnej od ryzyka", "Tylko wieku kredytobiorcy", "Samego kursu akcji"], "correct": 0, "explanation": "Cechy fizyczne i lokalizacyjne są zmiennymi wyjaśniającymi."},
            {"id": "09-q5", "question": "Przedpłata w puli MBS może:", "options": ["Zmienić czas i profil przepływów", "Zawsze zwiększyć kupon", "Usunąć ryzyko stopy", "Nie mieć żadnego wpływu"], "correct": 0, "explanation": "Przedpłaty zmieniają harmonogram zwrotu kapitału i ryzyko duration."},
        ],
    },
    {
        "id": "10",
        "title": "Inwestycje w osobistym planowaniu finansowym",
        "intro": {
            "minutes": 45,
            "points": [
                "Sporządzisz bilans osobisty, policzysz wartość netto i rozróżnisz aktywa od zobowiązań.",
                "Porównasz klasy aktywów po ryzyku, płynności, horyzoncie i podatku.",
                "Odróżnisz strategiczną alokację SAA od taktycznych odchyleń TAA.",
            ],
        },
        "lessons": [
            lesson(
                "Bilans osobisty i plan",
                "Bilans osobisty porządkuje aktywa i zobowiązania na konkretny dzień. Wartość netto jest różnicą tych sum, a nie dochodem z danego miesiąca. Plan inwestycyjny powinien uwzględniać cele, horyzont, płynność, podatki i tolerancję strat.",
                [
                    {"latex": r"NW=A-L", "label": "Bilans osobisty"},
                    {"latex": r"FV=PV(1+r)^n", "label": "Projekcja kapitału"},
                ],
                "Wzrost wyceny aktywa nie oznacza, że można natychmiast wykorzystać gotówkę; uwzględnij płynność i koszty realizacji.",
                {
                    "headers": ["Klasa", "Rola", "Ryzyko / ograniczenie"],
                    "rows": [
                        ["Akcje", "Wzrost kapitału", "Zmienność i ryzyko spółek"],
                        ["Obligacje", "Dochód i dywersyfikacja", "Stopy, kredyt i inflacja"],
                        ["Nieruchomości", "Dochód / ekspozycja realna", "Niska płynność i koszty"],
                        ["Gotówka", "Rezerwa płynności", "Ryzyko utraty siły nabywczej"],
                    ],
                },
            ),
            lesson(
                "SAA, TAA i podatki",
                "SAA określa długoterminową strukturę aktywów zgodną z celem i ograniczeniami. TAA to czasowe odchylenia od SAA wynikające z poglądu rynkowego; zwiększają ryzyko błędnej prognozy i kosztów. Podatek od zysków kapitałowych zależy od rodzaju instrumentu, rachunku, zdarzenia podatkowego i obowiązującego prawa.",
                [
                    {"latex": r"R_p=\\sum_i w_iR_i,\\quad \\sum_i w_i=1", "label": "Zwrot portfela"},
                    {"latex": r"R_{net}=R_{gross}-T-C", "label": "Uproszczony wynik netto"},
                ],
                "Stawka podatkowa i moment opodatkowania mogą zależeć od produktu i rachunku; nie zakładaj identycznego rozliczenia dla wszystkich aktywów.",
            ),
            lesson(
                "Etyka zawodowa, konflikt interesów i AML",
                "Profesjonalne postępowanie obejmuje działanie uczciwe, rzetelne i z należytą starannością, ochronę informacji poufnych oraz identyfikowanie i zarządzanie konfliktem interesów. Informacja poufna, precyzyjna i niepubliczna może podlegać reżimowi zakazu wykorzystywania i bezprawnego ujawniania; manipulowanie rynkiem również jest zabronione. Obowiązki AML instytucji obejmują m.in. identyfikację klienta i beneficjenta rzeczywistego, rozumienie celu relacji, bieżące monitorowanie oraz eskalację podejrzeń zgodnie z prawem i procedurami. Wymogi zależą od roli podmiotu i aktualnych przepisów.",
                [],
                "Nie obiecuj klientowi poufności sprzecznej z obowiązkami ustawowymi; nie wykorzystuj ani nie przekazuj informacji poufnej poza dozwolonym procesem.",
            ),
        ],
        "lab_id": "lab_10",
        "calc_exercises": [
            {
                "id": "10-net-worth",
                "title": "Wartość netto",
                "prompt": "Aktywa osoby wynoszą 450 000 zł, a zobowiązania 170 000 zł. Oblicz wartość netto.",
                "inputs": {"assets": 450000, "liabilities": 170000},
                "expected": 280000,
                "unit": "zł",
                "tolerance": 0.02,
                "hint_latex": r"NW=A-L",
                "solution_steps": ["Zsumuj aktywa i zobowiązania zgodnie z datą bilansu.", "Odejmij zobowiązania: 450 000 − 170 000.", "Wartość netto wynosi 280 000 zł."],
            },
            {
                "id": "10-allocation",
                "title": "Dochód portfela po podatku",
                "prompt": "Portfel: akcje 50% ze zwrotem 8%, obligacje 30% ze zwrotem 4%, gotówka 20% ze zwrotem 2%. Dla uproszczenia zastosuj podatek 19% do dodatniego wyniku całego portfela. Oblicz zwrot netto.",
                "inputs": {"weights": [0.5, 0.3, 0.2], "expectedReturns": [0.08, 0.04, 0.02], "taxRate": 0.19},
                "expected": 4.536,
                "unit": "%",
                "tolerance": 0.02,
                "hint_latex": r"R_p=\\sum_i w_iR_i,\\quad R_{net}=R_p(1-0.19)",
                "solution_steps": ["Zwrot brutto = 0,5×8% + 0,3×4% + 0,2×2% = 5,6%.", "Uproszczony podatek = 5,6%×19% = 1,064 pp.", "Zwrot netto = 5,6%×(1−0,19) = 4,536%; w uproszczeniu nie uwzględniono momentu realizacji ani różnic podatkowych."],
            },
        ],
        "decisions": [
            {
                "id": "10-reserve-decision",
                "scenario": "Osoba ma 20 000 zł oszczędności, brak osobnej rezerwy i planuje wydatek 12 000 zł za 4 miesiące.",
                "options": [
                    {"id": "liquid", "label": "Oddzielić środki na bliski cel od długoterminowego portfela", "impact": "Ogranicza ryzyko sprzedaży aktywów zmiennych w niekorzystnym momencie."},
                    {"id": "equity", "label": "Zainwestować całość w akcje przed wydatkiem", "impact": "Wahania mogą obniżyć kwotę dostępną za 4 miesiące."},
                    {"id": "borrow", "label": "Zignorować termin i planować kredyt", "impact": "Dodaje koszt finansowania bez analizy potrzeb płynnościowych."},
                ],
                "correct_option": "liquid",
                "analysis": "Horyzont celu jest krótki, a kwota istotna względem oszczędności. Dopasowanie płynności i terminu jest ważniejsze niż oczekiwanie wyższej średniej stopy zwrotu.",
            },
            {
                "id": "10-saa-decision",
                "scenario": "Portfel ma docelowe SAA: akcje 50%, obligacje 40%, gotówka 10%. Po wzroście akcji ich udział osiągnął 65%.",
                "options": [
                    {"id": "rebalance", "label": "Porównać do zasad rebalansowania SAA i przywrócić docelowe wagi, jeśli próg został przekroczony", "impact": "Zmniejsza odchylenie ryzyka od planu; uwzględnij podatki i koszty."},
                    {"id": "chase", "label": "Zwiększyć akcje, bo ostatnio rosły", "impact": "To nie jest już SAA; świadome TAA wymaga tezy, limitu ryzyka i planu wyjścia."},
                    {"id": "ignore", "label": "Zignorować ryzyko i cele", "impact": "Ekspozycja 65% może przekraczać tolerancję straty."},
                ],
                "correct_option": "rebalance",
                "analysis": "SAA jest planem długoterminowym. Rebalansowanie przywraca ryzyko do ustalonego celu; decyzję należy skorygować o podatki, koszty i reguły portfela.",
            },
        ],
        "quiz": [
            {"id": "10-q1", "question": "Wartość netto to:", "options": ["Aktywa minus zobowiązania", "Dochód minus podatek", "Aktywa plus raty", "Gotówka razy inflacja"], "correct": 0, "explanation": "Bilans osobisty odejmuje zobowiązania od aktywów."},
            {"id": "10-q2", "question": "SAA oznacza:", "options": ["Długoterminową strategiczną alokację", "Jednodniowy handel", "Stopę obligacji", "Podatek od zysków"], "correct": 0, "explanation": "SAA określa strategiczne docelowe wagi klas aktywów."},
            {"id": "10-q3", "question": "TAA to:", "options": ["Taktyczne odchylenie od SAA", "Rodzaj obligacji", "Bilans osobisty", "Stopa wolna od ryzyka"], "correct": 0, "explanation": "TAA jest czasowym odchyleniem od długoterminowych wag."},
            {"id": "10-q4", "question": "Bliski, pewny wydatek zwykle przemawia za:", "options": ["Dopasowaniem płynności i horyzontu", "Zwiększeniem dźwigni", "Pomijaniem ryzyka", "Inwestycją całości w jeden walor"], "correct": 0, "explanation": "Krótki termin ogranicza zdolność przeczekania spadków."},
            {"id": "10-q5", "question": "Czy podatek od zysków kapitałowych zawsze jest identyczny dla każdego instrumentu i rachunku?", "options": ["Tak", "Nie; zależy m.in. od instrumentu, rachunku i zdarzenia", "Tylko dla gotówki", "Zależy wyłącznie od bety"], "correct": 1, "explanation": "Zasady podatkowe różnią się zależnie od produktu i obowiązującego prawa."},
            {"id": "10-q6", "question": "Które działanie jest zgodne z podstawowymi zasadami etyki rynku?", "options": ["Ujawnienie informacji poufnej znajomemu", "Zgłoszenie konfliktu interesów właściwym kanałem", "Złożenie zlecenia w celu stworzenia fałszywego obrazu popytu", "Obietnica gwarantowanego zysku"], "correct": 1, "explanation": "Konflikt należy rozpoznać i obsłużyć w ramach procedur; manipulacja i bezprawne ujawnianie informacji są niedopuszczalne."},
            {"id": "10-q7", "question": "Który zestaw należy do typowych obowiązków AML instytucji objętych ustawą?", "options": ["Poznanie klienta i monitorowanie relacji", "Gwarancja stopy zwrotu", "Ujawnienie danych klienta publicznie", "Zastąpienie księgowości analizą techniczną"], "correct": 0, "explanation": "Zakres obowiązków zależy od podmiotu i przepisów; obejmuje m.in. środki bezpieczeństwa finansowego i monitorowanie."},
        ],
    },
]


def build_course() -> dict[str, Any]:
    modules = deepcopy(MODULES)
    for module in modules:
        for item in module["lessons"]:
            for formula in item["formulas"]:
                formula["latex"] = formula["latex"].replace("\\\\", "\\")
        for question in module["quiz"]:
            question["module_id"] = module["id"]
        for exercise in module["calc_exercises"]:
            exercise["module_id"] = module["id"]
            if "hint_latex" in exercise:
                exercise["hint_latex"] = exercise["hint_latex"].replace("\\\\", "\\")
        for decision in module["decisions"]:
            decision["module_id"] = module["id"]
    return {
        "title": "Kurs maklerski — Inwestycje",
        "version": 1,
        "content_origin": "Autorski materiał dydaktyczny opracowany na podstawie listy tematów kursu; bez ekstrakcji ani parafrazy rozdziałów podręczników.",
        "disclaimer": "Materiał edukacyjny, nie jest oficjalnym egzaminem KNF ani poradą inwestycyjną. Sprawdź aktualne regulacje, warunki instrumentów i własne założenia przed podjęciem decyzji.",
        "modules": modules,
    }


def main() -> None:
    course = build_course()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(course, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    exercise_count = sum(len(module["calc_exercises"]) for module in course["modules"])
    decision_count = sum(len(module["decisions"]) for module in course["modules"])
    quiz_count = sum(len(module["quiz"]) for module in course["modules"])
    print(f"Built {OUTPUT.relative_to(ROOT)}: {len(course['modules'])} modules, {exercise_count} exercises, {decision_count} decisions, {quiz_count} quiz questions.")


if __name__ == "__main__":
    main()
