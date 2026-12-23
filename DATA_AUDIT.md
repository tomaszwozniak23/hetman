# Audyt danych i interfejsu HETMAN

Stan pakietów akcji, ETF i portfela po lokalnym eksporcie; poszczególne źródła mają własne daty obserwacji. `null` i brak historii oznaczają brak potwierdzonej wartości, a nie zero.

## Akcje GPW

**Kompletne / dostępne**

- Pakiet zawiera 140 rekordów i plików szczegółowych; 139 jest aktywnych na GPW. **136** cen pochodzi z `eod_prices`, a trzy dodatkowe serie (**CCC→MDV**, **SPL→EBP**, **ELB→ELT**) pobrano z Yahoo Finance i zapisano do projektu w `data/eod_fallback_cache.json`. Wszystkie trzy serie mają po 749 sesji, ostatnia z 2026-12-21; dokładne źródło i symbol są oznaczone polami `price_source` oraz `price_source_symbol`. `C:\HetmanLite` było otwierane tylko do odczytu.
- Skanerowy zestaw metryk technicznych, zwroty, wolumen/obrót i kapitalizacja są dostępne dla **139** spółek z historią.
- FV Pro jest dostępne dla **136/140** rekordów: **27** pochodzi ze snapshotów, a **109** obliczono lokalnie w pamięci na podstawie danych bazy i silnika HetmanLite. Pochodzenie wskazuje `valuation_source`. Trzy aktywne spółki z nowymi cenami aliasów nadal nie mają rekordów fundamentals, a SHP jest wycofana; wyceny pozostają dla nich `null`.
- FV Pro jest wynikiem modelu, nie obserwacją rynkową; założenia i flagi audytowe znajdują się w szczegółach wyceny. Eksport nie uruchamia silnika dla brakującej liczby akcji ani nie używa jego zastępczej wartości jednego miliona akcji.
- Porównywalne spółki dobierane są najpierw według `sector_16`, następnie `bucket_4`. Korelacje Pearsona obejmują ostatnie 252 sesje i dzienne stopy zwrotu z `eod_prices`, bez uzupełniania brakujących sesji; wymagają co najmniej 30 wspólnych obserwacji i podają datę oraz liczebność próby. WIG20 pochodzi z lokalnego `ohlcv_WIG20_10y.csv`, nie z syntetycznego koszyka.
- 28 spółek ma lokalny plik logo powiązany przez `logo_url`; dla pozostałych front może użyć avatara z inicjałami.

**Braki i przyczyny**

- Mapowanie tickerów historycznych jest oznaczone źródłem `user_supplied`: CCC→MDV (2026-02-19), SPL→EBP (2026-10-28), ELB→ELT (bez daty zmiany podanej w mapowaniu). Dla tych trzech spółek cena i metryki rynkowe pochodzą z cache Yahoo Finance, nie z `eod_prices`; Fundamentals i FV Pro pozostają `null`, ponieważ nie ma ich w lokalnych danych.
- SHP ma status `delisted_2026_09_15`, etykietę „Wycofana z GPW · fuzja z CBF” i `active_listing: false`. Nie ma potwierdzonego kursu ani fundamentów i nie wchodzi do licznika aktywnych spółek.
- Wskaźniki `EV/EBITDA`, marża EBIT i dług netto/EBITDA są `null` dla 13 spółek: **ALR, MBK, PEO, PKO, BHW, BNP, ING, MIL, BOS, CCC, SPL, ELB, SHP**. To pola bez potwierdzonych, porównywalnych danych w lokalnym źródle (część z nich nie jest miarodajna dla banków).
- Wzrost przychodów r/r nie jest dostępny dla **CCC, SPL, ELB, MRC, SHP**; brakujące fundamenty i wyniki wyceny pozostają `null`.
- Profile zarządów, opisy działalności, akcjonariat i konsensus nie są pobierane automatycznie. `data/company_profiles.json` zawiera pustą mapę `companies`; istniejący opcjonalny cache Yahoo Finance może zapisać `info` i `major_holders`, ale nie został odświeżony w tym zadaniu. Brak profilu nie jest negatywną informacją o spółce. Logo jest dostępne tylko dla 28 tickerów.

## Obligacje

**Kompletne / dostępne**

- Bundle zawiera 9 typów w katalogu, 916 serii Catalyst oraz krzywe PL, EUR i USA wraz z historią z dostępnych źródeł.
- Po eksporcie licznik kuponów jest wyliczany z rekordów: **23/916** serii Catalyst ma `coupon_known=true`; pozostałe 893 nie mają potwierdzonego kuponu.
- Data świeżości jest wyświetlana osobno przy każdym KPI, zamiast zakładać wspólną datę dla źródeł.

**Braki i przyczyny**

- Osiem produktów detalicznych MF ma status `TEMPLATE_DO_WERYFIKACJI`; lokalny pakiet nie potwierdza ich aktualnych kuponów ani daty obowiązywania. Kalkulator pokazuje założenia scenariusza, a nie gwarantowany wynik.
- Kupon i inne warunki dla 893 serii Catalyst wymagają weryfikacji w dokumentach emisji. Samo notowanie serii nie potwierdza kuponu.
- Źródła mają różne daty: NBP **05.03.2026**, polska krzywa **20.12.2026**, polskie 10Y z ECB **11.2026**, krzywa EUR **17.12.2026**, USA **18.12.2026**. Szczególnie stopa NBP jest starsza od pozostałych odczytów i powinna być interpretowana z widoczną datą źródłową.

## ETF

**Kompletne / dostępne**

- Pakiet obejmuje **14 ETF-ów GPW** i metadane klasy aktywów, waluty, ekspozycji, emitenta oraz dostępnych parametrów historii. Pakiet portfela również zawiera wyłącznie ETF-y dopuszczone przez metadane GPW.
- **12/14** ETF-ów ma historię cenową i wyliczone wskaźniki oparte o tę historię.
- Mapa ciepła ETF-ów indeksowych odtwarza skład z `index_group` w lokalnym `stocks_bundle.json`; pokazuje skład indeksu bazowego, nie rzeczywiste wagi ani udziały ETF. Wielkość kafla i okres zmiany wykorzystują dostępne kapitalizacje/obroty oraz zwroty spółek.

**Braki i przyczyny**

- Historia i cena nie są dostępne dla **ETFBWIGTECH i ETFW20L**. W bieżącym lokalnym bundle’u nie ma dla nich rekordów historii, więc nie wyliczono wskaźników technicznych.
- `TER` (`ter_pct`) jest `null` dla **14/14** ETF-ów. Nie znaleziono potwierdzonych wartości w dostarczonych lokalnych danych; opłaty za zarządzanie nie utożsamiano z TER.

## Portfel i benchmarki

- Bundle inicjalizuje 14 ETF-ów GPW, 3 portfele startowe i 15 ulubionych. Dostępne szeregi benchmarków: WIG20 — 1 987 dat, mWIG40 — 1 818, sWIG80 — 1 253, WIG — 1 255.
- Są to dane startowe projektu, a nie historia rachunku użytkownika ani potwierdzony wynik inwestycyjny. Braki historii ETF z sekcji powyżej nie są uzupełniane syntetycznym kursem.

## Forum i nowe strony

- Ostatni eksport RSS zawiera 1889 unikalnych wpisów: 1750 newsów, 51 analiz fundamentalnych, 78 technicznych i 10 komunikatów ESPI. Spośród 23 zapytań RSS jedno („Kruk”) zwróciło HTTP 429 mimo trzysekundowego odstępu; statusy i błędy są zapisane w pakiecie. Kategorie odzwierciedlają zapytanie, nie niezależną ocenę treści.
- Żaden z wpisów bieżącego eksportu nie zawierał adresu zdjęcia w RSS; forum pokazuje więc grafiki zastępcze. Parser obsługuje miniatury RSS, ale nie pobiera `og:image` z artykułów.
- Tagowanie tickerów opiera się na nazwach/aliasach z lokalnego bundle’a spółek; brak przypisanego tickera nie jest równoznaczny z brakiem związku wpisu z rynkiem.
- Strona Wykresy korzysta z lokalnych historii OHLCV i zamknięć indeksów; wskaźniki i formacje są heurystykami, nie sygnałami inwestycyjnymi. Profil wolumenu i delta są estymacjami EOD, a daty raportów pochodzą z pola `filing_date` i mogą oznaczać koniec okresu. Autorski kurs maklerski zawiera 10 modułów i 55 pytań; nie jest oficjalnym sylabusem KNF. Laboratoria ilustrują wybrane zagadnienia modułów na założeniach dydaktycznych, nie wszystkie wymienione w pierwotnym zakresie symulacje.
- Wykresy Quant: siatka 16×16 porównuje sygnał na zamknięciu z kierunkiem następnej świecy. Wybór sąsiedztwa odbywa się w tej samej próbie i nie dowodzi skuteczności poza nią. Dopasowania mogą nakładać się między sobą; przyszłe 10 okresów musi być znane i nie może nachodzić na fragment bieżący. Churn używa regresji kroczącej wyłącznie na wcześniejszych obserwacjach, a Momentum Thrust jest heurystyką EOD. ARIMA(1,1,0) jest dopasowana do log-stóp, Theil U porównuje błędy kroczące z brakiem zmiany, a Q Ljung–Box nie zawiera testu istotności. Przedziały prognozy zakładają normalne błędy o stałej wariancji; nie są gwarancją.
- Zakres Quant jest częściowy: nie zaimplementowano m.in. Crabel Stretch, odrębnego CHoCH Sweep z SL/TP ATR ani wszystkich wariantów formacji. Churn, Breakdown i Momentum Thrust mogą być oznaczane na wykresie; znaczniki analogii są dobierane retrospektywnie z perspektywy bieżącej świecy.

## Zmiany UI i walidacja

- Wspólne menu ma cztery pozycje główne: Analiza (Akcje, Obligacje, ETF, Backtesting), Wykresy, Forum i Szkolenia. Usunięto placeholder „Analizy ekspertów”.
- Interfejs używa teraz czarnego tła i paneli TradingView/Vela, białych aktywnych filtrów i kompaktowych tabel. Karta spółki ma sekcje Przegląd, Finanse, Dane techniczne, Wiadomości i Profil/Porównanie; pozycje finansowe oraz techniczne są wyświetlane tylko z dostępnych danych.
- Eksporty danych korzystają z lokalnych wejść; `C:\HetmanLite` pozostaje źródłem tylko do odczytu. Plik `.env` nie był otwierany ani kopiowany.

## Makro & Statystyka

- `python -m modules.macro.export_macro_lab` buduje lokalny pakiet, a `--refresh-online` odświeża FRED oraz kursy i złoto NBP; błędy źródeł i wcześniejszy cache są zachowywane. Po przekroczeniu czasu połączenia dla pierwszej serii FRED pozostałe są pomijane, by nie blokować eksportu. W tym środowisku FRED zwrócił timeout, a NBP udostępnił wszystkie cztery szeregi. Historia stopy NBP nie jest przedstawiana jako rynkowa rentowność obligacji 3M. PL 10Y ma daty miesięczne; pozostałych tenorów PL nie uzupełniono sztucznie. Lokalne daty makro mogą oznaczać okres statystyczny, a nie datę publikacji.
- Wyrównanie nie uzupełnia braków; miesięczna agregacja wybiera ostatnią dostępną obserwację w miesiącu. Zwroty i różnice obliczane są tylko dla kolejnych punktów wspólnej siatki, więc nieregularne serie mogą dawać małą próbę. Lag dotyczy tej siatki. Selekcja najlepszego lagu jest eksploracyjna, a nie dowodem związku.
- Koszyki sektorowe są równoważonymi indeksami modelowymi z bieżącego składu `universe_140`, bez dywidend i ze świadomym survivorship bias. Jeśli nie ma żadnej pary cen w kolejnych sesjach, seria zaczyna nowy segment; eksportowany jest ostatni ciągły segment.
- Portfel używa zapisanych wag i znaków pozycji, codziennego rebalancingu oraz zerowego zwrotu gotówki, bez kosztów. Brak danych pozycji lub wspólnej próby blokuje pełny wynik. Wpływ w PLN dotyczy zapisanego kapitału początkowego, nie bieżącej wartości rachunku. What-If jest liniową sumą współczynników OLS, bez alfy; model nie uwzględnia zmian korelacji podczas kryzysu.
- Dostępne są cztery widoki 3D, porównanie dostępnych krzywych, Perspective i eksporty, a także jednoczynnikowe OLS w pierwotnej zakładce i Event Study dla własnych dat. Silnik OLS nie oblicza p-value. Dla PL nie można narysować powierzchni krzywej z jednego rzeczywistego tenoru. Sektory o niedostatecznej historii lub liczbie wspólnych obserwacji nie pojawią się w chmurze 3D.

## Harmonogram

- Lokalny kalendarz pokazuje historyczne daty `filing_date` dla aktywnego portfela, ulubionych i instrumentu wybranego komendą, oznaczone jako daty z pakietu, które mogą być końcem okresu zamiast daty publikacji. Odczyty makro są opisane jako obserwacje, nie daty decyzji. Źródłowy plik `data/macro_events.json` nie występuje w bieżącym projekcie; nie dodano fikcyjnych terminów.
- Obecny eksporter Catalyst potrafi wnioskować dzień wykupu jako 25. dzień miesiąca z tickera. Pakiet nie oznacza tych dat indywidualnym potwierdzeniem, dlatego kalendarz pomija je zamiast pokazywać jako fakty. Wpisy użytkownika oraz zewnętrzny widżet TradingView są wyraźnie oddzielone od danych lokalnych.
- Wpisy i status przypomnienia są zapisywane lokalnie w przeglądarce; status nie uruchamia powiadomień. Eksport iCalendar zapisuje godziny bez strefy czasowej jako lokalny czas odbiorcy, a wydarzenia bez godziny jako całodniowe. Kopia JSON obejmuje wyłącznie wpisy użytkownika.
