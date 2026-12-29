/**
 * HETMAN — 4-Etapowy Kreator i Backtester Strategii v3
 * - 108 wbudowanych wskaznikow podpietych 1:1 pod chart_indicators.js
 * - Wyszukiwarka + filtry kategorii + tryb sygnalu (Auto/Trend/Mean-Rev/Odwrocony)
 * - Edytor wlasnego wskaznika (JavaScript natywnie + translator wyrazen Python/pandas)
 */
import { calculateIndicator } from "./chart_indicators.js?v=2";

const INDICATOR_CATALOG = [{"id": "sma", "cat": "Trend", "name": "SMA", "kind": "overlay", "desc": "Średnia arytmetyczna zamknięć w zadanym oknie.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "ema", "cat": "Trend", "name": "EMA", "kind": "overlay", "desc": "Średnia wykładnicza nadająca większą wagę ostatnim zamknięciom.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "wma", "cat": "Trend", "name": "WMA", "kind": "overlay", "desc": "Średnia ważona liniowo, z największą wagą ostatniej obserwacji.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "hma", "cat": "Trend", "name": "HMA (Hull MA)", "kind": "overlay", "desc": "Średnia Hulla łączy dwie WMA i wygładzenie pierwiastkiem z okresu.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "dema", "cat": "Trend", "name": "DEMA", "kind": "overlay", "desc": "Podwójna średnia wykładnicza ogranicza opóźnienie pojedynczej EMA.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "tema", "cat": "Trend", "name": "TEMA", "kind": "overlay", "desc": "Potrójna średnia wykładnicza łączy trzy kolejne wygładzenia.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "kama", "cat": "Trend", "name": "KAMA (Kaufman)", "kind": "overlay", "desc": "Adaptacyjna średnia zmienia szybkość zgodnie ze współczynnikiem efektywności ruchu.", "viewOnly": false, "params": [{"key": "fast", "label": "Szybka", "value": 2, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "slow", "label": "Wolna", "value": 30, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "vwma", "cat": "Trend", "name": "VWMA", "kind": "overlay", "desc": "Średnia ceny ważona wolumenem, dostępna tylko przy danych wolumenowych.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "rma", "cat": "Trend", "name": "RMA / SMMA", "kind": "overlay", "desc": "Średnia Wildera z wagą 1/n i inicjalizacją średnią prostą.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "zlema", "cat": "Trend", "name": "ZLEMA", "kind": "overlay", "desc": "EMA ceny skorygowanej o opóźnienie okresowe.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "alma", "cat": "Trend", "name": "ALMA", "kind": "overlay", "desc": "Średnia ważona gaussowsko; przesunięcie i szerokość określają kształt wag.", "viewOnly": false, "params": [{"key": "offset", "label": "Offset", "value": 0.85, "min": 0.0, "max": 1.0, "step": 0.01, "isInt": false}, {"key": "sigma", "label": "Sigma", "value": 6.0, "min": 0.1, "max": 50.0, "step": 0.5, "isInt": false}]}, {"id": "t3", "cat": "Trend", "name": "T3", "kind": "overlay", "desc": "Sześciokrotnie wygładzana średnia Tillsona z regulowanym współczynnikiem.", "viewOnly": false, "params": [{"key": "factor", "label": "Współcz.", "value": 0.7, "min": 0.0, "max": 1.0, "step": 0.01, "isInt": false}]}, {"id": "ema-ribbon", "cat": "Trend", "name": "EMA Ribbon (8/13/21/34/55)", "kind": "overlay", "desc": "Pięć średnich EMA opisuje układ trendu w różnych horyzontach.", "viewOnly": false, "params": []}, {"id": "supertrend", "cat": "Trend", "name": "Supertrend", "kind": "overlay", "desc": "Linia trendu z pasm opartych na ATR i mnożniku.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 10, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "parabolic-sar", "cat": "Trend", "name": "Parabolic SAR", "kind": "overlay", "desc": "Kroczący poziom SAR zależy od ekstremum i współczynnika przyspieszenia.", "viewOnly": false, "params": [{"key": "step", "label": "Krok", "value": 0.02, "min": 0.001, "max": 0.2, "step": 0.01, "isInt": false}, {"key": "maximum", "label": "Maks.", "value": 0.2, "min": 0.01, "max": 1.0, "step": 0.01, "isInt": false}]}, {"id": "ichimoku", "cat": "Trend", "name": "Ichimoku Cloud", "kind": "overlay", "desc": "Tenkan, Kijun oraz przesunięte Senkou A i B z zakresów high-low.", "viewOnly": false, "params": [{"key": "conversion", "label": "Tenkan", "value": 9, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "base", "label": "Kijun", "value": 26, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "span", "label": "Span B", "value": 52, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "displacement", "label": "Przesunięcie", "value": 26, "min": 1, "max": 500, "step": 1, "isInt": true}]}, {"id": "rsi", "cat": "Momentum & Oscylatory", "name": "RSI", "kind": "panel", "desc": "Oscylator Wildera porównujący wygładzone wzrosty i spadki.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "rsi-2", "cat": "Momentum & Oscylatory", "name": "RSI (2)", "kind": "panel", "desc": "Krótkookresowy RSI z domyślnym okresem dwóch sesji.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 2, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "connors-rsi", "cat": "Momentum & Oscylatory", "name": "Connors RSI", "kind": "panel", "desc": "Średnia RSI ceny, RSI długości serii oraz percentyla dziennej zmiany.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 100, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "stochastic", "cat": "Momentum & Oscylatory", "name": "Stochastic (%K / %D)", "kind": "panel", "desc": "Pozycja zamknięcia w zakresie high-low i jej średnia sygnałowa.", "viewOnly": false, "params": [{"key": "smooth", "label": "Wygładz.", "value": 3, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "stochastic-rsi", "cat": "Momentum & Oscylatory", "name": "Stochastic RSI", "kind": "panel", "desc": "Normalizacja RSI w jego własnym zakresie oraz wygładzenie.", "viewOnly": false, "params": [{"key": "stochPeriod", "label": "stochPeriod", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "smooth", "label": "Wygładz.", "value": 3, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "macd", "cat": "Momentum & Oscylatory", "name": "MACD", "kind": "panel", "desc": "Różnica szybkiej i wolnej EMA, linia sygnału oraz histogram.", "viewOnly": false, "params": [{"key": "fast", "label": "Szybka", "value": 12, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "slow", "label": "Wolna", "value": 26, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "signal", "label": "Sygnał", "value": 9, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "ppo", "cat": "Momentum & Oscylatory", "name": "PPO", "kind": "panel", "desc": "Procentowa różnica szybkiej i wolnej EMA oraz sygnał.", "viewOnly": false, "params": [{"key": "fast", "label": "Szybka", "value": 12, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "slow", "label": "Wolna", "value": 26, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "signal", "label": "Sygnał", "value": 9, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "cci", "cat": "Momentum & Oscylatory", "name": "CCI", "kind": "panel", "desc": "Odległość ceny typowej od średniej w jednostkach średniego odchylenia.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "williams-r", "cat": "Momentum & Oscylatory", "name": "Williams %R", "kind": "panel", "desc": "Pozycja zamknięcia między maksimum i minimum zakresu w skali −100 do 0.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "roc", "cat": "Momentum & Oscylatory", "name": "ROC", "kind": "panel", "desc": "Procentowa zmiana ceny względem wskazanej liczby okresów.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 12, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "momentum", "cat": "Momentum & Oscylatory", "name": "Momentum (MOM)", "kind": "panel", "desc": "Różnica między obecną i wcześniejszą ceną zamknięcia.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 10, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "cmo", "cat": "Momentum & Oscylatory", "name": "CMO (Chande)", "kind": "panel", "desc": "Stosunek różnicy sum wzrostów i spadków do ich łącznej wartości.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "trix", "cat": "Momentum & Oscylatory", "name": "TRIX", "kind": "panel", "desc": "Procentowa zmiana potrójnie wygładzonej EMA.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 15, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "tsi", "cat": "Momentum & Oscylatory", "name": "TSI (True Strength)", "kind": "panel", "desc": "Podwójnie wygładzona zmiana ceny względem wygładzonej zmiany bezwzględnej.", "viewOnly": false, "params": [{"key": "slow", "label": "Wolna", "value": 25, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "fast", "label": "Szybka", "value": 13, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "ultimate", "cat": "Momentum & Oscylatory", "name": "Ultimate Oscillator", "kind": "panel", "desc": "Ważone ciśnienie kupujących w trzech oknach 7, 14 i 28.", "viewOnly": false, "params": [{"key": "short", "label": "Krótki", "value": 7, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "middle", "label": "middle", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "long", "label": "Długi", "value": 28, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "awesome", "cat": "Momentum & Oscylatory", "name": "Awesome Oscillator", "kind": "panel", "desc": "Różnica średnich ceny medianowej z okien 5 i 34.", "viewOnly": false, "params": [{"key": "fast", "label": "Szybka", "value": 5, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "slow", "label": "Wolna", "value": 34, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "kst", "cat": "Momentum & Oscylatory", "name": "KST", "kind": "panel", "desc": "Ważona suma wygładzonych stóp zmian z czterech horyzontów.", "viewOnly": false, "params": [{"key": "signal", "label": "Sygnał", "value": 9, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "fisher", "cat": "Momentum & Oscylatory", "name": "Fisher Transform", "kind": "panel", "desc": "Transformacja logarytmiczna położenia ceny medianowej w zakresie.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 10, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "dpo", "cat": "Momentum & Oscylatory", "name": "DPO", "kind": "panel", "desc": "Cena opóźniona o pół okresu minus bieżąca średnia prosta.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "bop", "cat": "Momentum & Oscylatory", "name": "BOP (Balance of Power)", "kind": "panel", "desc": "Różnica zamknięcia i otwarcia podzielona przez zakres świecy.", "viewOnly": false, "params": []}, {"id": "elder-impulse", "cat": "Momentum & Oscylatory", "name": "Elder Impulse", "kind": "panel", "desc": "Stan 1, 0 lub −1 zgodny ze zmianą EMA i histogramu MACD.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 13, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "adx", "cat": "Kierunek & Siła Trendu", "name": "ADX / +DI / -DI", "kind": "panel", "desc": "Kierunkowe ruchy Wildera i wygładzona siła trendu ADX.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "aroon", "cat": "Kierunek & Siła Trendu", "name": "Aroon Up / Down / Osc", "kind": "panel", "desc": "Czas od ostatniego maksimum i minimum w oknie.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 25, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "vortex", "cat": "Kierunek & Siła Trendu", "name": "Vortex (VI+ / VI-)", "kind": "panel", "desc": "Ruchy pomiędzy kolejnymi ekstremami względem sumy true range.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "regression-slope", "cat": "Kierunek & Siła Trendu", "name": "Linear Regression Slope", "kind": "panel", "desc": "Nachylenie regresji liniowej zamknięć w oknie.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "regression-r2", "cat": "Kierunek & Siła Trendu", "name": "Linear Regression R²", "kind": "panel", "desc": "Udział zmienności zamknięć wyjaśniany liniowym dopasowaniem.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "mass-index", "cat": "Kierunek & Siła Trendu", "name": "Mass Index", "kind": "panel", "desc": "Suma stosunków pojedynczej i podwójnej EMA dziennego zakresu.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 25, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "bollinger", "cat": "Zmienność & Kanały", "name": "Bollinger Bands", "kind": "overlay", "desc": "Średnia i pasma odchyleń standardowych zamknięć.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "bollinger-width", "cat": "Zmienność & Kanały", "name": "Bollinger Bandwidth", "kind": "panel", "desc": "Szerokość pasm Bollingera w relacji do średniej.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "bollinger-percent", "cat": "Zmienność & Kanały", "name": "Bollinger %B", "kind": "panel", "desc": "Pozycja zamknięcia względem dolnej i górnej wstęgi.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "keltner", "cat": "Zmienność & Kanały", "name": "Keltner Channel", "kind": "overlay", "desc": "EMA z pasmami opartymi na wielokrotności ATR.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "donchian", "cat": "Zmienność & Kanały", "name": "Donchian Channel", "kind": "overlay", "desc": "Najwyższe maksimum i najniższe minimum w oknie.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "starc", "cat": "Zmienność & Kanały", "name": "STARC Bands", "kind": "overlay", "desc": "Średnia prosta z pasmami opartymi na ATR.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "envelopes", "cat": "Zmienność & Kanały", "name": "Moving Average Envelopes", "kind": "overlay", "desc": "Procentowe pasma wokół średniej prostej.", "viewOnly": false, "params": [{"key": "percent", "label": "Procent", "value": 2.5, "min": 0.01, "max": 100.0, "step": 0.1, "isInt": false}]}, {"id": "atr", "cat": "Zmienność & Kanały", "name": "ATR", "kind": "panel", "desc": "Średni rzeczywisty zakres Wildera, obejmujący luki.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "natr", "cat": "Zmienność & Kanały", "name": "NATR (ATR %)", "kind": "panel", "desc": "ATR podzielony przez cenę zamknięcia, w procentach.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "true-range", "cat": "Zmienność & Kanały", "name": "True Range", "kind": "panel", "desc": "Największy z zakresu świecy i odległości ekstremów od poprzedniego zamknięcia.", "viewOnly": false, "params": []}, {"id": "chaikin-volatility", "cat": "Zmienność & Kanały", "name": "Chaikin Volatility", "kind": "panel", "desc": "Procentowa zmiana EMA zakresu high-low.", "viewOnly": false, "params": [{"key": "changePeriod", "label": "changePeriod", "value": 10, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "historical-volatility", "cat": "Zmienność & Kanały", "name": "Historical Volatility (HV 20/60)", "kind": "panel", "desc": "Roczne odchylenie standardowe logarytmicznych stóp zwrotu.", "viewOnly": false, "params": [{"key": "longPeriod", "label": "longPeriod", "value": 60, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "ulcer-index", "cat": "Zmienność & Kanały", "name": "Ulcer Index", "kind": "panel", "desc": "Pierwiastek średniego kwadratu procentowych obsunięć od maksimum okna.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "chandelier", "cat": "Zmienność & Kanały", "name": "Chandelier Exit", "kind": "overlay", "desc": "Ekstrema okresu pomniejszone lub powiększone o wielokrotność ATR.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 22, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "volume", "cat": "Wolumen & Orderflow EOD", "name": "Wolumen", "kind": "panel", "desc": "Raportowany wolumen świec; brak danych nie jest zerem.", "viewOnly": false, "params": []}, {"id": "relative-volume", "cat": "Wolumen & Orderflow EOD", "name": "Średnia wolumenu / RelVol", "kind": "panel", "desc": "Średni wolumen i stosunek bieżącego wolumenu do tej średniej.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "vwap-week", "cat": "Wolumen & Orderflow EOD", "name": "Anchored VWAP · tygodniowy", "kind": "overlay", "desc": "Cena typowa ważona wolumenem od początku tygodnia; przybliżenie EOD.", "viewOnly": false, "params": []}, {"id": "vwap-month", "cat": "Wolumen & Orderflow EOD", "name": "Anchored VWAP · miesięczny", "kind": "overlay", "desc": "Cena typowa ważona wolumenem od początku miesiąca; przybliżenie EOD.", "viewOnly": false, "params": []}, {"id": "vwap-swing", "cat": "Wolumen & Orderflow EOD", "name": "Anchored VWAP · od swingu", "kind": "overlay", "desc": "Cena typowa ważona wolumenem od ostatniego potwierdzonego swingu.", "viewOnly": false, "params": []}, {"id": "volume-profile", "cat": "Wolumen & Orderflow EOD", "name": "Volume Profile (VPVR)", "kind": "overlay", "desc": "Estymowany profil wolumenu ze świec EOD i poziomy POC / VAH / VAL.", "viewOnly": true, "params": [{"key": "bins", "label": "bins", "value": 24, "min": 8, "max": 80, "step": 1, "isInt": true}, {"key": "valueArea", "label": "valueArea", "value": 0.7, "min": 0.5, "max": 0.9, "step": 0.01, "isInt": false}]}, {"id": "delta-cvd", "cat": "Wolumen & Orderflow EOD", "name": "Estymowana Delta Wolumenu & CVD (EOD)", "kind": "panel", "desc": "Delta z położenia zamknięcia w zakresie i jej suma; nie są to zlecenia bid/ask.", "viewOnly": false, "params": []}, {"id": "obv", "cat": "Wolumen & Orderflow EOD", "name": "OBV", "kind": "panel", "desc": "Kumulacja wolumenu według kierunku zmiany zamknięcia.", "viewOnly": false, "params": []}, {"id": "mfi", "cat": "Wolumen & Orderflow EOD", "name": "MFI (Money Flow Index)", "kind": "panel", "desc": "Oscylator dodatnich i ujemnych przepływów ceny typowej oraz wolumenu.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "cmf", "cat": "Wolumen & Orderflow EOD", "name": "CMF (Chaikin Money Flow)", "kind": "panel", "desc": "Wolumen ważony pozycją zamknięcia w zakresie świecy.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "ad-line", "cat": "Wolumen & Orderflow EOD", "name": "A/D Line", "kind": "panel", "desc": "Kumulowany wolumen ważony pozycją zamknięcia w zakresie.", "viewOnly": false, "params": []}, {"id": "chaikin-oscillator", "cat": "Wolumen & Orderflow EOD", "name": "Chaikin Oscillator", "kind": "panel", "desc": "Różnica EMA 3 i EMA 10 linii akumulacji/dystrybucji.", "viewOnly": false, "params": []}, {"id": "vpt", "cat": "Wolumen & Orderflow EOD", "name": "VPT (Volume Price Trend)", "kind": "panel", "desc": "Kumulowana stopa zwrotu ważona wolumenem.", "viewOnly": false, "params": []}, {"id": "force-index", "cat": "Wolumen & Orderflow EOD", "name": "Force Index", "kind": "panel", "desc": "Wygładzony iloczyn zmiany ceny i wolumenu.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 13, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "emv", "cat": "Wolumen & Orderflow EOD", "name": "Ease of Movement (EMV)", "kind": "panel", "desc": "Ruch ceny medianowej względem wolumenu i zakresu świecy.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "pvo", "cat": "Wolumen & Orderflow EOD", "name": "PVO", "kind": "panel", "desc": "Procentowa różnica szybkiej i wolnej EMA wolumenu.", "viewOnly": false, "params": [{"key": "fast", "label": "Szybka", "value": 12, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "slow", "label": "Wolna", "value": 26, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "signal", "label": "Sygnał", "value": 9, "min": 2, "max": 500, "step": 1, "isInt": true}, {"key": "radius", "label": "Promień", "value": 3, "min": 1, "max": 12, "step": 1, "isInt": true}]}, {"id": "swings", "cat": "Struktura & Smart Money Concepts", "name": "Swing High / Low (HH/HL/LH/LL)", "kind": "structure", "desc": "Potwierdzone lokalne ekstrema i ich relacja do poprzedniego swingu.", "viewOnly": false, "params": []}, {"id": "bos-choch", "cat": "Struktura & Smart Money Concepts", "name": "BOS / CHoCH", "kind": "structure", "desc": "Wybicia potwierdzonych ekstremów zgodne lub przeciwne poprzedniej strukturze.", "viewOnly": false, "params": []}, {"id": "strong-high-low", "cat": "Struktura & Smart Money Concepts", "name": "Strong High / Low", "kind": "structure", "desc": "Potwierdzony pivot poprzedzający wybicie struktury; opis heurystyczny.", "viewOnly": false, "params": []}, {"id": "equal-high-low", "cat": "Struktura & Smart Money Concepts", "name": "Equal Highs / Lows (EQH/EQL)", "kind": "structure", "desc": "Kolejne potwierdzone ekstrema znajdujące się w zadanej tolerancji.", "viewOnly": false, "params": [{"key": "radius", "label": "Promień", "value": 3, "min": 1, "max": 12, "step": 1, "isInt": true}, {"key": "tolerance", "label": "tolerance", "value": 0.2, "min": 0.01, "max": 10.0, "step": 0.01, "isInt": false}]}, {"id": "fvg", "cat": "Struktura & Smart Money Concepts", "name": "Fair Value Gaps (FVG)", "kind": "structure", "desc": "Luki między zakresami pierwszej i trzeciej świecy; strefa kończy się po wypełnieniu.", "viewOnly": false, "params": []}, {"id": "order-blocks", "cat": "Struktura & Smart Money Concepts", "name": "Order Blocks", "kind": "structure", "desc": "Heurystyczna strefa ostatniej przeciwnej świecy przed wybiciem struktury.", "viewOnly": false, "params": [{"key": "radius", "label": "Promień", "value": 3, "min": 1, "max": 12, "step": 1, "isInt": true}, {"key": "period", "label": "Okres", "value": 10, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "support-resistance", "cat": "Struktura & Smart Money Concepts", "name": "Strefy Wsparcia i Oporu (S/R)", "kind": "structure", "desc": "Poziomy wynikające z klastrów potwierdzonych pivotów.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 180, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "liquidity-sweep", "cat": "Struktura & Smart Money Concepts", "name": "CHoCH Liquidity Sweep", "kind": "structure", "desc": "Przekroczenie poziomu i powrót zamknięcia do zakresu przy podwyższonym wolumenie.", "viewOnly": false, "params": []}, {"id": "fib-quarters", "cat": "Struktura & Smart Money Concepts", "name": "MS Fib Quarters", "kind": "structure", "desc": "Ćwiartki 0/25/50/75/100% między ostatnimi przeciwnymi pivotami.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 120, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "auto-fibonacci", "cat": "Struktura & Smart Money Concepts", "name": "Auto Fibonacci", "kind": "structure", "desc": "Zniesienia między ostatnimi potwierdzonymi przeciwnymi pivotami.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 120, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "pivot-points", "cat": "Struktura & Smart Money Concepts", "name": "Pivot Points", "kind": "structure", "desc": "Punkty Standard, Fibonacci lub Camarilla z poprzedniej świecy.", "viewOnly": false, "params": []}, {"id": "wyckoff-churn", "cat": "Wyckoff & Formacje Cenowe", "name": "Wyckoff Churn (Effort vs Result)", "kind": "structure", "desc": "Heurystyka wolumenu i zakresu względem wcześniejszej regresji.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 60, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "breakdown-replay", "cat": "Wyckoff & Formacje Cenowe", "name": "Breakdown Replay", "kind": "structure", "desc": "Historia sekwencji wsparcie → wybicie → nieudany retest → powrót.", "viewOnly": false, "params": []}, {"id": "momentum-thrust", "cat": "Wyckoff & Formacje Cenowe", "name": "Momentum Thrust", "kind": "structure", "desc": "Historyczny silny ruch względem ATR i RSI.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 14, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "volatility-breakout", "cat": "Wyckoff & Formacje Cenowe", "name": "Volatility Breakout (Williams / Crabel)", "kind": "structure", "desc": "Przekroczenie poziomów od otwarcia wyznaczonych z poprzedniego zakresu oraz średniego stretchu.", "viewOnly": false, "params": [{"key": "multiplier", "label": "Mnożnik", "value": 0.5, "min": 0.1, "max": 10.0, "step": 0.01, "isInt": false}, {"key": "period", "label": "Okres", "value": 10, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "dead-cat-bounce", "cat": "Wyckoff & Formacje Cenowe", "name": "Dead Cat Bounce", "kind": "structure", "desc": "Heurystyczne odbicie po wcześniejszym silnym spadku; nie przesądza dalszego kierunku.", "viewOnly": false, "params": []}, {"id": "pattern-match", "cat": "Wyckoff & Formacje Cenowe", "name": "Price Pattern Match (9 świec)", "kind": "view", "desc": "Historyczne, niepokrywające się analogie dziewięciu świec; nie są prognozą.", "viewOnly": true, "params": []}, {"id": "triangles-channels", "cat": "Wyckoff & Formacje Cenowe", "name": "Trójkąty i Kanały", "kind": "structure", "desc": "Dopasowanie geometrycznych linii do ostatnich potwierdzonych pivotów.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 120, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "double-top-bottom", "cat": "Wyckoff & Formacje Cenowe", "name": "Podwójne Dno / Szczyt", "kind": "structure", "desc": "Para podobnych ekstremów oraz ewentualne wybicie linii szyi.", "viewOnly": false, "params": [{"key": "radius", "label": "Promień", "value": 3, "min": 1, "max": 12, "step": 1, "isInt": true}]}, {"id": "candles-reversal", "cat": "Wyckoff & Formacje Cenowe", "name": "Formacje świecowe — Odwrócenie", "kind": "structure", "desc": "Młot, objęcie i formacje z luką rozpoznawane z danych OHLC.", "viewOnly": false, "params": []}, {"id": "candles-continuation", "cat": "Wyckoff & Formacje Cenowe", "name": "Formacje świecowe — Kontynuacja", "kind": "structure", "desc": "Marubozu, Inside/Outside Bar, Doji oraz trzy kolejne świece kierunkowe.", "viewOnly": false, "params": []}, {"id": "pin-bar", "cat": "Wyckoff & Formacje Cenowe", "name": "Pin Bar", "kind": "structure", "desc": "Długi cień co najmniej 2,5 razy większy od korpusu; kierunek wskazuje przeciwną stronę cienia.", "viewOnly": false, "params": []}, {"id": "abandoned-baby", "cat": "Wyckoff & Formacje Cenowe", "name": "Abandoned Baby", "kind": "structure", "desc": "Trzy świece z doji oddzielonym lukami i przeciwnym kierunkiem trzeciej świecy.", "viewOnly": false, "params": []}, {"id": "sensitivity-3d", "cat": "Statystyka & Quant 3D", "name": "3D Parameter Sensitivity", "kind": "view", "desc": "Siatka 16×16 parametrów SMA lub Supertrend i wyniki w tej samej próbie.", "viewOnly": true, "params": []}, {"id": "volume-surface-3d", "cat": "Statystyka & Quant 3D", "name": "Temporal Volume Profile 3D", "kind": "view", "desc": "Powierzchnia estymowanego profilu wolumenu w kolejnych oknach.", "viewOnly": true, "params": []}, {"id": "momentum-terrain-3d", "cat": "Statystyka & Quant 3D", "name": "Momentum Terrain 3D", "kind": "view", "desc": "Historyczne zmiany ceny dla horyzontów 5–60 sesji.", "viewOnly": true, "params": []}, {"id": "arima-fan", "cat": "Statystyka & Quant 3D", "name": "ARIMA Forecast Fan", "kind": "view", "desc": "Model ARIMA(1,1,0), przedziały 80%/95% i kroczący Theil U.", "viewOnly": true, "params": []}, {"id": "zscore", "cat": "Statystyka & Quant 3D", "name": "Z-Score Ceny", "kind": "panel", "desc": "Odległość zamknięcia od średniej w odchyleniach standardowych.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 20, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "relative-strength", "cat": "Statystyka & Quant 3D", "name": "Siła względna vs WIG20", "kind": "panel", "desc": "Stosunek ceny do indeksu, znormalizowany do 100 na pierwszej wspólnej sesji.", "viewOnly": false, "params": []}, {"id": "rolling-beta", "cat": "Statystyka & Quant 3D", "name": "Krocząca Beta vs WIG20", "kind": "panel", "desc": "Kowariancja stóp zwrotu z indeksem podzielona przez wariancję indeksu.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 60, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "range-52w", "cat": "Statystyka & Quant 3D", "name": "Odchylenie od 52W High/Low", "kind": "panel", "desc": "Odległość ceny od maksimum i minimum z 252 obserwacji.", "viewOnly": false, "params": [{"key": "period", "label": "Okres", "value": 252, "min": 2, "max": 500, "step": 1, "isInt": true}]}, {"id": "drawdown", "cat": "Statystyka & Quant 3D", "name": "Drawdown %", "kind": "panel", "desc": "Procentowe obsunięcie od dotychczasowego maksimum zamknięcia.", "viewOnly": false, "params": []}, {"id": "monthly-heatmap", "cat": "Statystyka & Quant 3D", "name": "Heatmapa Zwrotów Miesięcznych & Sezonowość GPW", "kind": "view", "desc": "Rzeczywiste historyczne stopy miesięczne i średnie dzienne bez imputacji.", "viewOnly": true, "params": []}, {"id": "correlation-heatmap", "cat": "Statystyka & Quant 3D", "name": "Korelacje sektorowe i indeksy", "kind": "view", "desc": "Korelacje stóp zwrotu na wspólnych sesjach, bez imputowania braków.", "viewOnly": true, "params": []}, {"id": "market-cloud-3d", "cat": "Statystyka & Quant 3D", "name": "GPW · zwrot, ATR i obrót 3D", "kind": "view", "desc": "Przekrój dostępnych danych o zwrocie, zmienności ATR i obrocie spółek.", "viewOnly": true, "params": []}];

const GPW_UNIVERSE = [
  { ticker: "PKN", label: "ORLEN", theme: "Trend surowcowo-paliwowy" },
  { ticker: "PKO", label: "PKO BP", theme: "Sektor bankowy - trend i korekta" },
  { ticker: "KGH", label: "KGHM", theme: "Wysoka zmienność miedziowa" },
  { ticker: "ALE", label: "Allegro", theme: "Wybicie z konsolidacji" },
  { ticker: "CDR", label: "CD Projekt", theme: "Szok zmienności / momentum" },
  { ticker: "PZU", label: "PZU", theme: "Defensywny rytm dywidendowy" },
  { ticker: "PEO", label: "Bank Pekao", theme: "Retest wsparcia w hossie" },
  { ticker: "DNP", label: "Dino Polska", theme: "Długi trend wzrostowy i korekty" },
  { ticker: "LPP", label: "LPP", theme: "Silne ruchy impulsowe" },
  { ticker: "ALR", label: "Alior Bank", theme: "Głębokie cofnięcia i odbicia" },
];

const OVERLAY_COLORS = ["#38bdf8", "#f59e0b", "#a78bfa", "#26a69a", "#f472b6", "#eab308", "#fb7185", "#94a3b8"];
const CUSTOM_STORAGE_KEY = "hetman_sw_custom_indicators_v1";

const PRESETS = {
  trend: {
    name: "Trend Follower GPW", mode: "majority",
    items: [
      { id: "ema", params: { period: 21 } },
      { id: "supertrend", params: {} },
      { id: "sma", params: { period: 100 } },
      { id: "adx", params: {} },
    ],
  },
  reversion: {
    name: "Mean Reversion (RSI + BB)", mode: "at_least_2",
    items: [
      { id: "rsi", params: { period: 14 } },
      { id: "bollinger", params: { period: 20 } },
      { id: "stochastic", params: {} },
      { id: "mfi", params: {} },
    ],
  },
  breakout: {
    name: "Breakout + Wolumen", mode: "majority",
    items: [
      { id: "donchian", params: { period: 20 } },
      { id: "macd", params: {} },
      { id: "relative-volume", params: {} },
      { id: "candles-reversal", params: {} },
    ],
  },
  ict: {
    name: "Price Action / SMC", mode: "at_least_2",
    items: [
      { id: "bos-choch", params: {} },
      { id: "fvg", params: {} },
      { id: "order-blocks", params: {} },
      { id: "pin-bar", params: {} },
    ],
  },
};

const CUSTOM_TEMPLATES = {
  js_ema_rsi: {
    name: "Mój EMA+RSI (JS)",
    lang: "js",
    placement: "panel",
    code: [
      "// Zwróć tablicę sygnałów: +1 (LONG), -1 (SHORT), 0 (NEUTRAL)",
      "// Dostępne: close, open, high, low, volume, sma, ema, wma, rsi, atr, std, highest, lowest, shift, zscore, crossUp, crossDown",
      "const fast = ema(close, 9);",
      "const slow = ema(close, 21);",
      "const r = rsi(close, 14);",
      "return close.map((_, i) => {",
      "  if (fast[i] == null || slow[i] == null || r[i] == null) return 0;",
      "  if (fast[i] > slow[i] && r[i] < 72) return 1;",
      "  if (fast[i] < slow[i] && r[i] > 28) return -1;",
      "  return 0;",
      "});",
    ].join("\n"),
  },
  py_pandas: {
    name: "Mój Pandas Cross (Python)",
    lang: "python",
    placement: "panel",
    code: [
      "# Translator Python/pandas: obsluguje rolling().mean/std/max/min, ewm(span=).mean(), shift(), np.where(), & | ~, rsi(), atr()",
      "fast = df['close'].rolling(10).mean()",
      "slow = df['close'].rolling(30).mean()",
      "r = rsi(close, 14)",
      "signal = np.where((fast > slow) & (r < 70), 1, np.where(fast < slow, -1, 0))",
    ].join("\n"),
  },
  js_zscore: {
    name: "Mój Z-Score Rev (JS)",
    lang: "js",
    placement: "panel",
    code: [
      "// Zwracamy obiekt z wartościami linii i sygnałami (albo samą tablicę liczb)",
      "const z = zscore(close, 20);",
      "const signals = z.map((v) => (v == null ? 0 : v <= -1.6 ? 1 : v >= 1.6 ? -1 : 0));",
      "return { values: z, signals };",
    ].join("\n"),
  },
};

// ---------------- Helpers ----------------
function num(v, fb = 0) { const n = Number(v); return Number.isFinite(n) ? n : fb; }
function r2(v) { return Math.round(num(v, 0) * 100) / 100; }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m])); }
function normSearch(s) { return String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }

function normalizeBars(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const b = raw[i];
    if (!b) continue;
    const c = Number(b.close);
    const o = Number.isFinite(Number(b.open)) ? Number(b.open) : c;
    const h = Number.isFinite(Number(b.high)) ? Number(b.high) : Math.max(o, c);
    const l = Number.isFinite(Number(b.low)) ? Number(b.low) : Math.min(o, c);
    const t = String(b.time ?? b.trade_date ?? b.date ?? "").slice(0, 10);
    if (!t || !Number.isFinite(c) || c <= 0) continue;
    out.push({ time: t, date: t, trade_date: t, open: o, high: Math.max(h, o, c), low: Math.min(l, o, c), close: c, volume: Math.max(0, num(b.volume, 0)) });
  }
  out.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  const dedup = [];
  for (const bar of out) {
    if (!dedup.length || dedup[dedup.length - 1].time !== bar.time) dedup.push(bar);
    else dedup[dedup.length - 1] = bar;
  }
  return dedup;
}

// Helper math kit for custom indicators & ATR sizing
function hSma(arr, p) {
  const n = Math.max(1, Math.round(p));
  const out = new Array(arr.length).fill(null);
  let sum = 0, cnt = 0;
  for (let i = 0; i < arr.length; i += 1) {
    const v = arr[i];
    if (v != null && Number.isFinite(v)) { sum += v; cnt += 1; }
    if (i >= n) { const pv = arr[i - n]; if (pv != null && Number.isFinite(pv)) { sum -= pv; cnt -= 1; } }
    if (i >= n - 1 && cnt === n) out[i] = sum / n;
  }
  return out;
}
function hEma(arr, p) {
  const n = Math.max(1, Math.round(p)), k = 2 / (n + 1);
  const out = new Array(arr.length).fill(null);
  let ema = null, seen = 0;
  for (let i = 0; i < arr.length; i += 1) {
    const v = arr[i];
    if (v == null || !Number.isFinite(v)) continue;
    ema = ema === null ? v : v * k + ema * (1 - k);
    seen += 1;
    if (seen >= n) out[i] = ema;
  }
  return out;
}
function hWma(arr, p) {
  const n = Math.max(1, Math.round(p)), out = new Array(arr.length).fill(null), denom = (n * (n + 1)) / 2;
  for (let i = n - 1; i < arr.length; i += 1) {
    let s = 0, ok = true;
    for (let j = 0; j < n; j += 1) {
      const v = arr[i - n + 1 + j];
      if (v == null || !Number.isFinite(v)) { ok = false; break; }
      s += v * (j + 1);
    }
    if (ok) out[i] = s / denom;
  }
  return out;
}
function hStd(arr, p) {
  const n = Math.max(2, Math.round(p)), m = hSma(arr, n), out = new Array(arr.length).fill(null);
  for (let i = n - 1; i < arr.length; i += 1) {
    if (m[i] == null) continue;
    let s = 0, ok = true;
    for (let j = i - n + 1; j <= i; j += 1) {
      const v = arr[j];
      if (v == null || !Number.isFinite(v)) { ok = false; break; }
      s += (v - m[i]) ** 2;
    }
    if (ok) out[i] = Math.sqrt(s / n);
  }
  return out;
}
function hHighest(arr, p) {
  const n = Math.max(1, Math.round(p)), out = new Array(arr.length).fill(null);
  for (let i = n - 1; i < arr.length; i += 1) {
    let hi = -Infinity;
    for (let j = i - n + 1; j <= i; j += 1) if (arr[j] != null && arr[j] > hi) hi = arr[j];
    out[i] = Number.isFinite(hi) ? hi : null;
  }
  return out;
}
function hLowest(arr, p) {
  const n = Math.max(1, Math.round(p)), out = new Array(arr.length).fill(null);
  for (let i = n - 1; i < arr.length; i += 1) {
    let lo = Infinity;
    for (let j = i - n + 1; j <= i; j += 1) if (arr[j] != null && arr[j] < lo) lo = arr[j];
    out[i] = Number.isFinite(lo) ? lo : null;
  }
  return out;
}
function hRsum(arr, p) {
  const n = Math.max(1, Math.round(p)), m = hSma(arr, n);
  return m.map((v) => (v == null ? null : v * n));
}
function hShift(arr, k = 1) {
  const s = Math.round(k), out = new Array(arr.length).fill(null);
  for (let i = 0; i < arr.length; i += 1) {
    const src = i - s;
    if (src >= 0 && src < arr.length) out[i] = arr[src];
  }
  return out;
}
function hRoc(arr, p = 10) {
  const n = Math.max(1, Math.round(p)), out = new Array(arr.length).fill(null);
  for (let i = n; i < arr.length; i += 1) if (arr[i] != null && arr[i - n]) out[i] = ((arr[i] - arr[i - n]) / arr[i - n]) * 100;
  return out;
}
function hDiff(arr, p = 1) {
  const n = Math.max(1, Math.round(p)), out = new Array(arr.length).fill(null);
  for (let i = n; i < arr.length; i += 1) if (arr[i] != null && arr[i - n] != null) out[i] = arr[i] - arr[i - n];
  return out;
}
function hZscore(arr, p = 20) {
  const m = hSma(arr, p), sd = hStd(arr, p);
  return arr.map((v, i) => (v != null && m[i] != null && sd[i] && sd[i] > 1e-12 ? (v - m[i]) / sd[i] : null));
}
function hAtr(barsOrClose, p = 14) {
  const isBars = Array.isArray(barsOrClose) && typeof barsOrClose[0] === "object";
  if (!isBars) return hSma(barsOrClose.map(() => 0), p);
  const tr = barsOrClose.map((b, i) => {
    if (i === 0) return b.high - b.low;
    const pc = barsOrClose[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  });
  return hEma(tr, p);
}
function hRsi(arr, p = 14) {
  const n = Math.max(2, Math.round(p)), out = new Array(arr.length).fill(null);
  let ag = 0, al = 0;
  for (let i = 1; i < arr.length; i += 1) {
    if (arr[i] == null || arr[i - 1] == null) continue;
    const ch = arr[i] - arr[i - 1], g = ch > 0 ? ch : 0, l = ch < 0 ? -ch : 0;
    if (i <= n) { ag += g; al += l; if (i === n) { ag /= n; al /= n; out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } }
    else { ag = (ag * (n - 1) + g) / n; al = (al * (n - 1) + l) / n; out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); }
  }
  return out;
}
function hCrossUp(a, b) {
  return a.map((v, i) => (i > 0 && v != null && b[i] != null && a[i - 1] != null && b[i - 1] != null && v > b[i] && a[i - 1] <= b[i - 1] ? 1 : 0));
}
function hCrossDown(a, b) {
  return a.map((v, i) => (i > 0 && v != null && b[i] != null && a[i - 1] != null && b[i - 1] != null && v < b[i] && a[i - 1] >= b[i - 1] ? 1 : 0));
}

// ---------------- Custom Indicator Loader & Python Translator ----------------
function loadCustomIndicators() {
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function saveCustomIndicators(arr) {
  try { localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(arr)); } catch {}
}

function replaceNpWhere(expr) {
  let s = expr;
  let guard = 0;
  while (s.includes("np.where(") && guard < 20) {
    guard += 1;
    const idx = s.indexOf("np.where(");
    const start = idx + 9;
    let depth = 1, i = start;
    const commas = [];
    while (i < s.length && depth > 0) {
      const ch = s[i];
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      else if (ch === "," && depth === 1) commas.push(i);
      i += 1;
    }
    if (depth !== 0 || commas.length !== 2) break;
    const a = s.slice(start, commas[0]).trim();
    const b = s.slice(commas[0] + 1, commas[1]).trim();
    const c = s.slice(commas[1] + 1, i - 1).trim();
    s = s.slice(0, idx) + `((${a}) ? (${b}) : (${c}))` + s.slice(i);
  }
  return s;
}

function transpilePythonToJs(pyCode) {
  const rawLines = String(pyCode || "").split(/\r?\n/);
  const seriesLines = [];
  const signalLines = [];
  const seriesVars = new Set(["close", "open", "high", "low", "volume"]);
  let lastAssigned = null;
  let hoistCount = 0;

  for (let raw of rawLines) {
    const hashIdx = raw.indexOf("#");
    const line = (hashIdx >= 0 ? raw.slice(0, hashIdx) : raw).trim();
    if (!line || line.startsWith("import ") || line.startsWith("from ")) continue;

    let s = line
      .replace(/df\s*\[\s*['"]close['"]\s*\]/g, "close")
      .replace(/df\s*\[\s*['"]open['"]\s*\]/g, "open")
      .replace(/df\s*\[\s*['"]high['"]\s*\]/g, "high")
      .replace(/df\s*\[\s*['"]low['"]\s*\]/g, "low")
      .replace(/df\s*\[\s*['"]volume['"]\s*\]/g, "volume")
      .replace(/\bdf\.(close|open|high|low|volume)\b/g, "$1")
      .replace(/([a-zA-Z_]\w*)\.rolling\(\s*([^)]+?)\s*\)\.mean\(\)/g, "sma($1, $2)")
      .replace(/([a-zA-Z_]\w*)\.rolling\(\s*([^)]+?)\s*\)\.std\(\)/g, "std($1, $2)")
      .replace(/([a-zA-Z_]\w*)\.rolling\(\s*([^)]+?)\s*\)\.max\(\)/g, "highest($1, $2)")
      .replace(/([a-zA-Z_]\w*)\.rolling\(\s*([^)]+?)\s*\)\.min\(\)/g, "lowest($1, $2)")
      .replace(/([a-zA-Z_]\w*)\.rolling\(\s*([^)]+?)\s*\)\.sum\(\)/g, "rsum($1, $2)")
      .replace(/([a-zA-Z_]\w*)\.ewm\([^)]*span\s*=\s*([^,)]+)[^)]*\)\.mean\(\)/g, "ema($1, $2)")
      .replace(/([a-zA-Z_]\w*)\.shift\(\s*([^)]+?)\s*\)/g, "shift($1, $2)")
      .replace(/([a-zA-Z_]\w*)\.pct_change\(\s*([^)]*)\s*\)/g, "roc($1, $2 || 1)")
      .replace(/([a-zA-Z_]\w*)\.diff\(\s*([^)]*)\s*\)/g, "diff($1, $2 || 1)")
      .replace(/\bnp\.abs\(/g, "Math.abs(")
      .replace(/\babs\(/g, "Math.abs(")
      .replace(/\bTrue\b/g, "true")
      .replace(/\bFalse\b/g, "false")
      .replace(/\bNone\b/g, "null")
      .replace(/\breturn\s+/g, "signal = ");

    s = replaceNpWhere(s);

    const assignM = s.match(/^([a-zA-Z_]\w*)\s*=\s*([\s\S]+)$/);
    const lhs = assignM ? assignM[1] : "signal";
    let rhs = assignM ? assignM[2].trim() : s;
    const isSignal = /^(signal|sig|out|result|buy|sell|cond_long|cond_short)$/.test(lhs)
      || /[?<>]|==|!=|\band\b|\bor\b|\bnot\b|&|\||cross_up|cross_down|crossUp|crossDown/.test(rhs);

    if (!isSignal && assignM) {
      seriesLines.push(`const ${lhs} = (${rhs});`);
      seriesVars.add(lhs);
      lastAssigned = lhs;
    } else {
      // Hoist direct indicator calls inside signal expression
      rhs = rhs.replace(/\b(sma|ema|wma|rsi|atr|std|highest|lowest|rsum|shift|roc|diff|zscore|crossUp|crossDown|cross_up|cross_down)\(([^()]+)\)/g, (_, fn, args) => {
        const tmp = `_h${hoistCount++}`;
        const jsFn = fn === "cross_up" ? "crossUp" : fn === "cross_down" ? "crossDown" : fn;
        seriesLines.push(`const ${tmp} = ${jsFn}(${args});`);
        seriesVars.add(tmp);
        return tmp;
      });

      // Boolean operator translation
      rhs = rhs
        .replace(/(?<![&])&(?![&])/g, "&&")
        .replace(/(?<![|])\|(?![|])/g, "||")
        .replace(/~\s*\(/g, "!(")
        .replace(/\band\b/g, "&&")
        .replace(/\bor\b/g, "||")
        .replace(/\bnot\s+/g, "!");

      // Replace series var tokens with indexed access inside bar loop
      const names = Array.from(seriesVars).sort((a, b) => b.length - a.length);
      if (names.length) {
        const rx = new RegExp(`(?<!\\.)\\b(${names.join("|")})\\b(?!\\s*[:(])`, "g");
        rhs = rhs.replace(rx, "$1[i]");
      }
      signalLines.push(`const _v_${lhs} = (${rhs});`);
      if (lhs === "signal" || lhs === "sig" || lhs === "out" || lhs === "result") {
        signalLines.push(`_out[i] = _v_${lhs} ? Number(_v_${lhs}) : 0;`);
      } else if (lhs === "buy" || lhs === "cond_long") {
        signalLines.push(`if (_v_${lhs}) _out[i] = 1;`);
      } else if (lhs === "sell" || lhs === "cond_short") {
        signalLines.push(`if (_v_${lhs}) _out[i] = -1;`);
      } else {
        signalLines.push(`_out[i] = _v_${lhs} ? Number(_v_${lhs}) : 0;`);
      }
    }
  }

  if (!signalLines.length && lastAssigned) {
    return `${seriesLines.join("\n")}\nreturn ${lastAssigned};`;
  }
  return [
    ...seriesLines,
    `const _out = new Array(close.length).fill(0);`,
    `for (let i = 0; i < close.length; i += 1) {`,
    `  try {`,
    `    ${signalLines.join("\n    ")}`,
    `  } catch {}`,
    `}`,
    `return _out;`,
  ].join("\n");
}

function executeCustomIndicator(def, bars) {
  const close = bars.map((b) => b.close);
  const open = bars.map((b) => b.open);
  const high = bars.map((b) => b.high);
  const low = bars.map((b) => b.low);
  const volume = bars.map((b) => b.volume);
  const jsBody = def.lang === "python" ? transpilePythonToJs(def.code) : String(def.code || "");
  const fn = new Function(
    "bars", "close", "open", "high", "low", "volume",
    "sma", "ema", "wma", "std", "highest", "lowest", "rsum", "shift", "roc", "diff", "zscore",
    "atr", "rsi", "crossUp", "crossDown", "cross_up", "cross_down", "Math",
    `"use strict";\n${jsBody}`
  );
  const atrWrap = (x, p) => (Array.isArray(x) && typeof x[0] === "object" ? hAtr(x, p) : hAtr(bars, typeof x === "number" ? x : (p || 14)));
  const raw = fn(
    bars, close, open, high, low, volume,
    hSma, hEma, hWma, hStd, hHighest, hLowest, hRsum, hShift, hRoc, hDiff, hZscore,
    atrWrap, hRsi, hCrossUp, hCrossDown, hCrossUp, hCrossDown, Math
  );

  const len = bars.length;
  let values = null;
  let signals = null;
  if (raw && !Array.isArray(raw) && typeof raw === "object") {
    values = Array.isArray(raw.values) ? raw.values : null;
    signals = Array.isArray(raw.signals) ? raw.signals : null;
  } else if (Array.isArray(raw)) {
    const nums = raw.filter((x) => typeof x === "number" && Number.isFinite(x));
    const isDiscrete = nums.length > 0 && nums.every((v) => v === -1 || v === 0 || v === 1);
    if (isDiscrete) signals = raw;
    else values = raw;
  } else {
    throw new Error("Kod musi zwrócić tablicę liczb/sygnałów albo obiekt { values, signals }.");
  }

  const votes = new Int8Array(len);
  if (signals) {
    for (let i = 0; i < Math.min(len, signals.length); i += 1) {
      const v = Number(signals[i]);
      votes[i] = v > 0 ? 1 : v < 0 ? -1 : 0;
    }
  } else if (values) {
    for (let i = 1; i < Math.min(len, values.length); i += 1) {
      const v = values[i], pv = values[i - 1];
      if (v == null || !Number.isFinite(v)) continue;
      if (def.placement === "overlay") votes[i] = close[i] > v ? 1 : close[i] < v ? -1 : 0;
      else votes[i] = v > 0 ? 1 : v < 0 ? -1 : (pv != null ? (v > pv ? 1 : -1) : 0);
    }
  }
  return { votes, values, signals, transpiled: jsBody };
}

// ---------------- Universal Adapter for ALL 108 Built-in Indicators ----------------
function cleanParamsForIndicator(meta, rawParams) {
  const out = {};
  for (const pm of meta.params || []) {
    let v = rawParams?.[pm.key];
    if (v === undefined || v === null || v === "" || !Number.isFinite(Number(v))) v = pm.value;
    else v = Number(v);
    if (pm.min !== undefined) v = Math.max(pm.min, v);
    if (pm.max !== undefined) v = Math.min(pm.max, v);
    if (pm.isInt) v = Math.round(v);
    out[pm.key] = v;
  }
  return out;
}

function getAllCatalogItems() {
  const customItems = state.customIndicators.map((ci) => ({
    id: `custom:${ci.id}`,
    customId: ci.id,
    cat: "Własne (JS / Python)",
    name: ci.name,
    kind: ci.placement || "panel",
    desc: `Własny kod (${ci.lang === "python" ? "Python/pandas" : "JavaScript"}) zapisany lokalnie.`,
    params: [],
    isCustom: true,
    viewOnly: false,
    def: ci,
  }));
  return [...customItems, ...INDICATOR_CATALOG];
}

function findMeta(id) {
  if (id.startsWith("custom:")) {
    const cid = id.slice(7);
    const ci = state.customIndicators.find((x) => x.id === cid);
    if (ci) return { id, customId: cid, cat: "Własne (JS / Python)", name: ci.name, kind: ci.placement || "panel", isCustom: true, def: ci, params: [] };
  }
  return INDICATOR_CATALOG.find((x) => x.id === id) || null;
}

function deriveRuleSignal(meta, bars, rawParams, mode = "auto", colorIdx = 0) {
  const len = bars.length;
  const closes = bars.map((b) => b.close);
  const votes = new Int8Array(len);
  const overlays = [];
  let markers = [];
  let readout = () => `${meta.name}: -`;

  if (meta.isCustom) {
    try {
      const res = executeCustomIndicator(meta.def, bars);
      for (let i = 0; i < len; i += 1) votes[i] = mode === "invert" ? -res.votes[i] : res.votes[i];
      if (meta.def.placement === "overlay" && res.values) {
        overlays.push({ name: meta.name, color: OVERLAY_COLORS[colorIdx % OVERLAY_COLORS.length], data: res.values });
      }
      readout = (i) => {
        const vv = res.values?.[i];
        const sig = votes[i] > 0 ? "BYK" : votes[i] < 0 ? "NIEDŹW." : "—";
        return vv != null && Number.isFinite(vv) ? `${meta.name}: ${vv.toFixed(2)} (${sig})` : `${meta.name}: ${sig}`;
      };
      return { votes, overlays, markers, readout, ok: true };
    } catch (err) {
      return { votes, overlays, markers, readout: () => `${meta.name}: BŁĄD`, ok: false, error: err?.message || String(err) };
    }
  }

  if (meta.viewOnly) {
    return { votes, overlays, markers, readout: () => `${meta.name}: (podgląd 3D)`, ok: true, isViewOnly: true };
  }

  let result;
  try {
    const cleanP = cleanParamsForIndicator(meta, rawParams);
    result = calculateIndicator(meta.id, bars, cleanP, {});
  } catch (err) {
    return { votes, overlays, markers, readout: () => `${meta.name}: błąd (${err.message.slice(0, 28)})`, ok: false, error: err.message };
  }

  const lines = Array.isArray(result?.lines) ? result.lines : [];
  const rawMarkers = Array.isArray(result?.markers) ? result.markers : [];
  const isOverlay = result?.placement === "overlay" || meta.kind === "overlay";
  const id = meta.id;

  // Prepare overlay plotting series (up to 3 lines per indicator to keep Replay clean)
  if (isOverlay && lines.length) {
    const toPlot = lines.slice(0, 3);
    toPlot.forEach((ln, idx) => {
      if (Array.isArray(ln.values)) {
        overlays.push({
          name: `${meta.name}${toPlot.length > 1 ? ` · ${ln.name}` : ""}`,
          color: OVERLAY_COLORS[(colorIdx + idx) % OVERLAY_COLORS.length],
          data: ln.values,
        });
      }
    });
  }

  // Convert markers to causal vote persistence (4 bars)
  if (rawMarkers.length) {
    markers = rawMarkers.filter((m) => Number.isInteger(m.index) && m.index >= 0 && m.index < len);
    const holdBars = 4;
    for (const m of markers) {
      const d = m.direction === "up" ? 1 : m.direction === "down" ? -1 : 0;
      if (!d) continue;
      for (let k = 0; k < holdBars && m.index + k < len; k += 1) {
        votes[m.index + k] = d;
      }
    }
  }

  // Derive line-based votes if lines present (overrides only where numeric values exist)
  if (lines.length && !(rawMarkers.length && !lines.some((l) => Array.isArray(l.values) && l.values.some((x) => typeof x === "number")))) {
    const l0 = lines[0]?.values || [];
    const l1 = lines[1]?.values || null;
    const finiteVals = l0.filter((x) => typeof x === "number" && Number.isFinite(x));
    const minV = finiteVals.length ? Math.min(...finiteVals) : 0;
    const maxV = finiteVals.length ? Math.max(...finiteVals) : 0;
    const hasNeg = minV < -1e-6;

    const isBand = /bollinger|keltner|donchian|starc|envelopes/.test(id) && lines.length >= 2;
    const isBounded100 = !isOverlay && !hasNeg && maxV <= 105 && minV >= -5;
    const isWillR = id === "williams-r" || (!isOverlay && maxV <= 5 && minV >= -105 && minV < -50);
    const isCum = /obv|ad-line|vpt|delta-cvd|relative-strength/.test(id);
    const isNonDir = /atr|natr|true-range|volatility|ulcer-index|mass-index|regression-r2|relative-volume|^volume$/.test(id);
    const isTwoLineCross = /macd|ppo|kst|tsi|vortex|aroon|adx|ema-ribbon|ichimoku/.test(id) && lines.length >= 2;

    if (id === "adx" && lines.length >= 3) {
      const adxV = lines[0].values, pdiV = lines[1].values, mdiV = lines[2].values;
      for (let i = 0; i < len; i += 1) {
        if (adxV[i] != null && adxV[i] >= 20 && pdiV[i] != null && mdiV[i] != null) {
          votes[i] = pdiV[i] > mdiV[i] ? 1 : -1;
        }
      }
    } else if (isBand) {
      const upper = lines.find((l) => /gór|upper|high|top/i.test(l.name))?.values || lines[0].values;
      const lower = lines.find((l) => /dol|lower|low|bot/i.test(l.name))?.values || lines[lines.length - 1].values;
      const mid = lines.find((l) => /śr|mid|basis|sma|ema/i.test(l.name))?.values || null;
      const breakoutStyle = id === "donchian" || mode === "trend";
      for (let i = 1; i < len; i += 1) {
        if (upper[i] == null || lower[i] == null) continue;
        if (breakoutStyle) {
          if (closes[i] >= upper[i - 1] || (mid && closes[i] > mid[i])) votes[i] = 1;
          else if (closes[i] <= lower[i - 1] || (mid && closes[i] < mid[i])) votes[i] = -1;
        } else {
          if (closes[i] <= lower[i] * 1.008) votes[i] = 1;
          else if (closes[i] >= upper[i] * 0.992) votes[i] = -1;
          else if (mid && mid[i] != null) votes[i] = closes[i] > mid[i] ? 1 : -1;
        }
      }
    } else if (isOverlay) {
      for (let i = 0; i < len; i += 1) {
        const ref = l0[i];
        if (ref == null || !Number.isFinite(ref)) continue;
        const rawDir = closes[i] > ref ? 1 : closes[i] < ref ? -1 : 0;
        votes[i] = mode === "reversion" ? -rawDir : rawDir;
      }
    } else if (isTwoLineCross && l1) {
      for (let i = 0; i < len; i += 1) {
        if (l0[i] == null || l1[i] == null) continue;
        const rawDir = l0[i] > l1[i] ? 1 : l0[i] < l1[i] ? -1 : 0;
        votes[i] = mode === "reversion" ? -rawDir : rawDir;
      }
    } else if (isWillR) {
      for (let i = 0; i < len; i += 1) {
        if (l0[i] == null) continue;
        if (mode === "trend") votes[i] = l0[i] > -50 ? 1 : -1;
        else votes[i] = l0[i] <= -80 ? 1 : l0[i] >= -20 ? -1 : 0;
      }
    } else if (isBounded100) {
      const lo = /rsi-2|connors|stochastic-rsi/.test(id) ? 20 : 34;
      const hi = /rsi-2|connors|stochastic-rsi/.test(id) ? 80 : 66;
      for (let i = 0; i < len; i += 1) {
        if (l0[i] == null) continue;
        if (mode === "trend") votes[i] = l0[i] > 50 ? 1 : -1;
        else votes[i] = l0[i] <= lo ? 1 : l0[i] >= hi ? -1 : 0;
      }
    } else if (id === "zscore" || id === "cci") {
      const thr = id === "zscore" ? 1.4 : 100;
      for (let i = 0; i < len; i += 1) {
        if (l0[i] == null) continue;
        if (mode === "trend") votes[i] = l0[i] > thr ? 1 : l0[i] < -thr ? -1 : (l0[i] > 0 ? 1 : -1);
        else votes[i] = l0[i] <= -thr ? 1 : l0[i] >= thr ? -1 : 0;
      }
    } else if (isCum) {
      const ma = hSma(l0, 10);
      for (let i = 0; i < len; i += 1) {
        if (l0[i] == null || ma[i] == null) continue;
        votes[i] = l0[i] > ma[i] ? 1 : -1;
      }
    } else if (isNonDir) {
      const ma = hSma(l0, 20);
      for (let i = 1; i < len; i += 1) {
        if (l0[i] == null || ma[i] == null) continue;
        if (l0[i] >= ma[i]) votes[i] = closes[i] >= closes[i - 1] ? 1 : -1;
      }
    } else if (hasNeg) {
      for (let i = 0; i < len; i += 1) {
        if (l0[i] == null) continue;
        votes[i] = l0[i] > 0 ? 1 : l0[i] < 0 ? -1 : 0;
      }
    } else {
      const ma = hSma(l0, 10);
      for (let i = 0; i < len; i += 1) {
        if (l0[i] == null || ma[i] == null) continue;
        votes[i] = l0[i] > ma[i] ? 1 : -1;
      }
    }

    readout = (i) => {
      const v = l0[i];
      if (v == null || !Number.isFinite(v)) return `${meta.name}: -`;
      const s = votes[i] > 0 ? "↑" : votes[i] < 0 ? "↓" : "·";
      return `${meta.name}: ${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)} ${s}`;
    };
  } else if (rawMarkers.length) {
    readout = (i) => votes[i] > 0 ? `${meta.name}: BYK ↑` : votes[i] < 0 ? `${meta.name}: NIEDŹW. ↓` : `${meta.name}: brak`;
  } else {
    readout = () => `${meta.name}: —`;
  }

  if (mode === "invert") {
    for (let i = 0; i < len; i += 1) votes[i] = -votes[i];
  }

  return { votes, overlays, markers, readout, ok: true };
}

function computeStrategySignals(bars, rules, combineMode) {
  const len = bars.length;
  const atr14 = hAtr(bars, 14);
  const overlays = [];
  const allMarkers = [];
  const perRuleVotes = [];

  rules.forEach((rule, idx) => {
    const meta = findMeta(rule.id);
    if (!meta) return;
    const res = deriveRuleSignal(meta, bars, rule.params || {}, rule.mode || "auto", idx);
    if (res.isViewOnly) {
      perRuleVotes.push({ id: rule.id, votes: res.votes, readout: res.readout, isViewOnly: true });
      return;
    }
    res.overlays.forEach((ov) => overlays.push(ov));
    res.markers.forEach((m) => allMarkers.push({ ...m, source: meta.name }));
    perRuleVotes.push({ id: rule.id, votes: res.votes, readout: res.readout, isViewOnly: false });
  });

  const activeVoters = perRuleVotes.filter((r) => !r.isViewOnly);
  const totalRules = Math.max(1, activeVoters.length);
  const signals = new Int8Array(len);
  const voteCounts = new Array(len);

  for (let i = 0; i < len; i += 1) {
    let bull = 0, bear = 0;
    for (const rv of activeVoters) {
      if (rv.votes[i] > 0) bull += 1;
      else if (rv.votes[i] < 0) bear += 1;
    }
    voteCounts[i] = { bull, bear, total: totalRules };
    let sig = 0;
    if (combineMode === "all") {
      if (bull === totalRules && activeVoters.length > 0) sig = 1;
      else if (bear === totalRules && activeVoters.length > 0) sig = -1;
    } else if (combineMode === "at_least_2") {
      const need = Math.min(2, totalRules);
      if (bull >= need && bull > bear) sig = 1;
      else if (bear >= need && bear > bull) sig = -1;
    } else {
      const need = Math.max(1, Math.ceil(totalRules * 0.5));
      if (bull >= need && bull > bear) sig = 1;
      else if (bear >= need && bear > bull) sig = -1;
    }
    signals[i] = sig;
  }

  return { signals, voteCounts, overlays, markers: allMarkers, atr14, perRuleVotes };
}

// ---------------- Backtest Engine (Strict Next-Bar Open Execution) ----------------
function runCausalBacktest(bars, cfg) {
  if (!bars || bars.length < 40) return { valid: false, reason: "Za mało świec historycznych (<40)." };
  const { signals, overlays, atr14, voteCounts } = computeStrategySignals(bars, cfg.rules, cfg.combineMode);
  const capital0 = Math.max(1000, num(cfg.capital, 100000));
  const riskPct = Math.max(0.1, Math.min(10, num(cfg.riskPct, 1.0))) / 100;
  const slMult = Math.max(0.5, num(cfg.slAtr, 2.0));
  const tpR = Math.max(0.5, num(cfg.tpR, 2.5));
  const comm = Math.max(0, num(cfg.commPct, 0.19)) / 100;
  const slip = Math.max(0, num(cfg.slippageBps, 5)) / 10000;
  const allowShort = cfg.direction === "long_short";

  let equity = capital0, peak = capital0, maxDdPct = 0, pos = null;
  const trades = [], eqCurve = [], monthly = new Map();
  const startIdx = Math.min(35, Math.floor(bars.length * 0.15));
  const bhBase = bars[startIdx].close;

  for (let i = startIdx; i < bars.length - 1; i += 1) {
    const b = bars[i], next = bars[i + 1];
    if (pos) {
      let exitPx = null, reason = null;
      if (pos.dir === 1) {
        if (b.low <= pos.sl) { exitPx = pos.sl * (1 - slip); reason = "Stop Loss"; }
        else if (b.high >= pos.tp) { exitPx = pos.tp * (1 - slip); reason = "Take Profit"; }
        else if (signals[i] === -1) { exitPx = next.open * (1 - slip); reason = "Sygnał odwrotny"; }
      } else {
        if (b.high >= pos.sl) { exitPx = pos.sl * (1 + slip); reason = "Stop Loss"; }
        else if (b.low <= pos.tp) { exitPx = pos.tp * (1 + slip); reason = "Take Profit"; }
        else if (signals[i] === 1) { exitPx = next.open * (1 + slip); reason = "Sygnał odwrotny"; }
      }
      if (exitPx !== null) {
        const gross = pos.dir === 1 ? (exitPx - pos.entryPx) * pos.qty : (pos.entryPx - exitPx) * pos.qty;
        const fees = (pos.entryPx * pos.qty + exitPx * pos.qty) * comm;
        const net = gross - fees;
        const rMult = pos.riskCash > 0 ? net / pos.riskCash : 0;
        const retPct = pos.entryPx > 0 ? ((pos.dir === 1 ? exitPx - pos.entryPx : pos.entryPx - exitPx) / pos.entryPx - 2 * comm) * 100 : 0;
        equity += net;
        trades.push({ dir: pos.dir === 1 ? "LONG" : "SHORT", entryTime: pos.entryTime, entryPx: r2(pos.entryPx), exitTime: reason === "Sygnał odwrotny" ? next.time : b.time, exitPx: r2(exitPx), pnlCash: r2(net), retPct: r2(retPct), rMult: r2(rMult), barsHeld: i - pos.entryIdx, reason });
        pos = null;
      }
    }
    if (!pos && atr14[i] && atr14[i] > 0) {
      const sig = signals[i];
      if (sig === 1 || (sig === -1 && allowShort)) {
        const dir = sig;
        const entryPx = next.open * (dir === 1 ? 1 + slip : 1 - slip);
        const stopDist = Math.max(entryPx * 0.008, slMult * atr14[i]);
        const sl = dir === 1 ? entryPx - stopDist : entryPx + stopDist;
        const tp = dir === 1 ? entryPx + stopDist * tpR : entryPx - stopDist * tpR;
        const riskCash = equity * riskPct, maxNotional = equity * 0.95;
        const qty = Math.max(1, Math.floor(Math.min(riskCash / stopDist, maxNotional / entryPx)));
        pos = { dir, entryIdx: i + 1, entryTime: next.time, entryPx, sl, tp, qty, riskCash: stopDist * qty };
      }
    }
    const mtm = pos ? equity + (pos.dir === 1 ? (b.close - pos.entryPx) : (pos.entryPx - b.close)) * pos.qty : equity;
    if (mtm > peak) peak = mtm;
    const dd = peak > 0 ? ((mtm - peak) / peak) * 100 : 0;
    if (dd < maxDdPct) maxDdPct = dd;
    eqCurve.push({ time: b.time, eq: r2(mtm), bh: r2(capital0 * (b.close / bhBase)) });
    const ym = b.time.slice(0, 7);
    if (!monthly.has(ym)) monthly.set(ym, { start: mtm, end: mtm });
    else monthly.get(ym).end = mtm;
  }

  if (pos) {
    const last = bars[bars.length - 1], exitPx = last.close;
    const gross = pos.dir === 1 ? (exitPx - pos.entryPx) * pos.qty : (pos.entryPx - exitPx) * pos.qty;
    const fees = (pos.entryPx * pos.qty + exitPx * pos.qty) * comm;
    const net = gross - fees;
    equity += net;
    trades.push({ dir: pos.dir === 1 ? "LONG" : "SHORT", entryTime: pos.entryTime, entryPx: r2(pos.entryPx), exitTime: last.time, exitPx: r2(exitPx), pnlCash: r2(net), retPct: r2(((pos.dir === 1 ? exitPx - pos.entryPx : pos.entryPx - exitPx) / pos.entryPx - 2 * comm) * 100), rMult: r2(pos.riskCash > 0 ? net / pos.riskCash : 0), barsHeld: bars.length - 1 - pos.entryIdx, reason: "Koniec historii" });
  }

  const wins = trades.filter((t) => t.pnlCash > 0), losses = trades.filter((t) => t.pnlCash <= 0);
  const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnlCash, 0), grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlCash, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 9.99 : 0);
  const totalRetPct = ((equity - capital0) / capital0) * 100;
  const bhRetPct = ((bars[bars.length - 1].close - bhBase) / bhBase) * 100;
  const avgR = trades.length ? trades.reduce((s, t) => s + t.rMult, 0) / trades.length : 0;
  const avgHold = trades.length ? trades.reduce((s, t) => s + t.barsHeld, 0) / trades.length : 0;
  const dRets = [];
  for (let i = 1; i < eqCurve.length; i += 1) if (eqCurve[i - 1].eq > 0) dRets.push((eqCurve[i].eq - eqCurve[i - 1].eq) / eqCurve[i - 1].eq);
  const meanR = dRets.length ? dRets.reduce((a, b) => a + b, 0) / dRets.length : 0;
  const varR = dRets.length > 2 ? dRets.reduce((a, b) => a + (b - meanR) ** 2, 0) / (dRets.length - 1) : 0;
  const sharpe = varR > 1e-12 ? (meanR / Math.sqrt(varR)) * Math.sqrt(252) : 0;

  const monthGrid = new Map(), yearsSet = new Set();
  for (const [ym, obj] of monthly.entries()) {
    yearsSet.add(ym.slice(0, 4));
    monthGrid.set(ym, obj.start > 0 ? ((obj.end - obj.start) / obj.start) * 100 : 0);
  }
  return {
    valid: true, trades, eqCurve, overlays, signals, voteCounts,
    kpi: { tradesCount: trades.length, winRate: r2(winRate), profitFactor: r2(profitFactor), totalRetPct: r2(totalRetPct), bhRetPct: r2(bhRetPct), maxDdPct: r2(maxDdPct), avgR: r2(avgR), sharpe: r2(sharpe), avgHold: r2(avgHold), finalEq: r2(equity) },
    heatmap: { years: Array.from(yearsSet).sort(), grid: monthGrid },
  };
}

const stockCache = new Map();
async function fetchStockBars(ticker) {
  const tk = String(ticker || "").toUpperCase();
  if (stockCache.has(tk)) return stockCache.get(tk);
  try {
    const resp = await fetch(`data/stocks/${tk}.json`, { cache: "no-store" });
    if (!resp.ok) return [];
    const data = await resp.json();
    const bars = normalizeBars(data.history || data.ohlc || []);
    stockCache.set(tk, bars);
    return bars;
  } catch { return []; }
}

async function build10GpwScenarios(activeSymbol, activeBars) {
  const fetched = await Promise.all(GPW_UNIVERSE.map(async (item) => {
    const bars = item.ticker === activeSymbol && activeBars.length >= 160 ? activeBars : await fetchStockBars(item.ticker);
    return { ...item, bars };
  }));
  const usable = fetched.filter((x) => x.bars.length >= 160);
  const scenarios = [];
  if (usable.length >= 6) {
    for (let i = 0; i < 10; i += 1) {
      const src = usable[i % usable.length], len = src.bars.length;
      const frac = 0.35 + ((i * 7) % 10) * 0.048;
      const cutIdx = Math.max(90, Math.min(len - 35, Math.floor(len * frac)));
      const winStart = Math.max(0, cutIdx - 110), winEnd = Math.min(len, cutIdx + 30);
      const slice = src.bars.slice(winStart, winEnd), localCut = cutIdx - winStart;
      scenarios.push({ id: i + 1, ticker: src.ticker, name: src.label, title: `${src.ticker} (${src.label}) - ${src.theme}`, periodLabel: `${slice[localCut]?.time || ""}`, bars: slice, startCut: localCut });
    }
  } else if (activeBars.length >= 150) {
    const themes = ["Konsolidacja przed wybiciem", "Silny impuls trendowy", "Korekta w trendzie", "Test lokalnego wsparcia", "Strefa wyprzedania RSI", "Wybicie zmienności ATR", "Pułapka popytowa", "Powrót do średniej", "Zmiana struktury rynku", "Finał impulsu"];
    for (let i = 0; i < 10; i += 1) {
      const len = activeBars.length, frac = 0.25 + (i / 10) * 0.62;
      const cutIdx = Math.max(80, Math.min(len - 32, Math.floor(len * frac)));
      const winStart = Math.max(0, cutIdx - 100), winEnd = Math.min(len, cutIdx + 28);
      const slice = activeBars.slice(winStart, winEnd);
      scenarios.push({ id: i + 1, ticker: activeSymbol || "GPW", name: activeSymbol || "GPW", title: `${activeSymbol || "GPW"} #${i + 1} - ${themes[i]}`, periodLabel: `${slice[cutIdx - winStart]?.time || ""}`, bars: slice, startCut: cutIdx - winStart });
    }
  }
  return scenarios;
}

function generatePythonCode(cfg, ticker) {
  const rulesText = cfg.rules.map((r) => `    {"id": "${r.id}", "mode": "${r.mode || "auto"}", "params": ${JSON.stringify(r.params || {})}}`).join(",\n");
  const customBlock = state.customIndicators.length
    ? "\n# Wlasne wskazniki:\n" + state.customIndicators.map((ci) => `# --- ${ci.name} (${ci.lang}) ---\n` + ci.code.split("\n").map((l) => `# ${l}`).join("\n")).join("\n")
    : "";
  return [
    `# HETMAN - Wyeksportowana Strategia GPW (${ticker})`,
    `import json, pandas as pd`,
    `TICKER = "${ticker}"`,
    `COMBINE_MODE = "${cfg.combineMode}"`,
    `DIRECTION = "${cfg.direction}"`,
    `CAPITAL = ${cfg.capital}`,
    `RISK_PCT = ${cfg.riskPct} / 100.0`,
    `SL_ATR = ${cfg.slAtr}`,
    `TP_R = ${cfg.tpR}`,
    `COMMISSION = ${cfg.commPct} / 100.0`,
    `SLIPPAGE = ${cfg.slippageBps} / 10000.0`,
    `RULES = [`, rulesText, `]`,
    customBlock,
    ``,
    `if __name__ == "__main__":`,
    `    raw = json.load(open(f"web/data/stocks/{TICKER}.json", encoding="utf-8"))`,
    `    df = pd.DataFrame(raw.get("history", []))`,
    `    print(f"Zaladowano {len(df)} sesji dla {TICKER}. Reguly: {len(RULES)}")`,
  ].join("\n");
}

// ---------------- State ----------------
const state = {
  step: 1, symbol: "PKN", bars: [],
  combineMode: "majority", direction: "long_only",
  capital: 100000, riskPct: 1.0, slAtr: 2.0, tpR: 2.5, commPct: 0.19, slippageBps: 5,
  rules: [
    { id: "ema", mode: "auto", params: { period: 21 } },
    { id: "supertrend", mode: "auto", params: {} },
    { id: "rsi", mode: "auto", params: { period: 14 } },
  ],
  search: "",
  activeCat: "__ALL__",
  hideViewOnly: false,
  showCustomEditor: false,
  customIndicators: loadCustomIndicators(),
  customDraft: { name: CUSTOM_TEMPLATES.py_pandas.name, lang: "python", placement: "panel", code: CUSTOM_TEMPLATES.py_pandas.code, status: "", statusType: "" },
  backtest: null, eventResults: [], scenarios: [], waivedGate: false,
  roundIdx: 0, barIdx: 0, showHint: true, playTimer: null, activePos: null, roundLogs: [], chartApi: null,
};

function getCfg() { return { rules: state.rules, combineMode: state.combineMode, direction: state.direction, capital: state.capital, riskPct: state.riskPct, slAtr: state.slAtr, tpR: state.tpR, commPct: state.commPct, slippageBps: state.slippageBps }; }
function stopAutoPlay() { if (state.playTimer) { clearInterval(state.playTimer); state.playTimer = null; } }

// ---------------- Renderers ----------------
function renderRoot() {
  const root = document.getElementById("sw-root");
  if (!root) return;
  stopAutoPlay();

  const totalAvail = INDICATOR_CATALOG.length + state.customIndicators.length;
  const stepMeta = [
    { n: 1, t: "1. Zbuduj wskaźniki", s: `${state.rules.length} wybrane z ${totalAvail}` },
    { n: 2, t: "2. Backtest & Bramka 50%", s: state.backtest ? `WR ${state.backtest.kpi.winRate}% &middot; PF ${state.backtest.kpi.profitFactor}` : "Silnik + 10 wydarzeń GPW" },
    { n: 3, t: "3. Trening (10 Replayów)", s: `${state.roundLogs.filter((x) => x?.done).length}/10 ukończonych` },
    { n: 4, t: "4. Audyt Plusy/Minusy", s: "Ocena Twoich wejść i wyjść" },
  ];

  let bodyHtml = "";
  if (state.step === 1) bodyHtml = renderStep1();
  else if (state.step === 2) bodyHtml = renderStep2();
  else if (state.step === 3) bodyHtml = renderStep3();
  else bodyHtml = renderStep4();

  root.innerHTML = `
    <div class="sw-stepper">
      ${stepMeta.map((m) => {
        const active = state.step === m.n ? "is-active" : "";
        const done = (m.n === 1 && state.rules.length > 0 && state.step > 1) || (m.n === 2 && state.backtest && state.step > 2) || (m.n === 3 && state.roundLogs.filter((x) => x?.done).length >= 10) ? "is-done" : "";
        return `<button type="button" class="sw-step-btn ${active} ${done}" data-sw-goto="${m.n}">
          <span class="sw-step-num">${m.n}</span>
          <span class="sw-step-meta"><span class="sw-step-title">${m.t}</span><span class="sw-step-sub">${m.s}</span></span>
        </button>`;
      }).join("")}
    </div>
    <div id="sw-body">${bodyHtml}</div>
  `;
  bindEvents();
  if (state.step === 3) mountReplayChart();
}

function renderCatalogListHtml() {
  const all = getAllCatalogItems();
  const q = normSearch(state.search);
  const selectedIds = new Set(state.rules.map((r) => r.id));

  const filtered = all.filter((it) => {
    if (state.hideViewOnly && it.viewOnly) return false;
    if (state.activeCat === "__SELECTED__" && !selectedIds.has(it.id)) return false;
    if (state.activeCat !== "__ALL__" && state.activeCat !== "__SELECTED__" && it.cat !== state.activeCat) return false;
    if (q) {
      const hay = normSearch(`${it.name} ${it.id} ${it.cat} ${it.desc}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    return `<div class="sw-muted" style="padding:18px 0;">Brak wskaźników pasujących do filtra &bdquo;${esc(state.search)}&rdquo;.</div>`;
  }

  const byCat = new Map();
  for (const it of filtered) {
    if (!byCat.has(it.cat)) byCat.set(it.cat, []);
    byCat.get(it.cat).push(it);
  }

  return Array.from(byCat.entries()).map(([cat, items]) => `
    <div class="sw-cat-title"><span>${esc(cat)}</span><span class="sw-muted">${items.length}</span></div>
    <div class="sw-ind-grid">
      ${items.map((it) => {
        const sel = selectedIds.has(it.id);
        const badge = it.isCustom ? "CUSTOM" : it.viewOnly ? "3D/VIEW" : String(it.kind || "IND").toUpperCase();
        return `<button type="button" class="sw-ind-tile ${sel ? "is-selected" : ""} ${it.viewOnly ? "is-viewonly" : ""}" data-sw-toggle="${esc(it.id)}">
          <div class="sw-ind-top">
            <span class="sw-ind-name">${sel ? "&check; " : "+ "}${esc(it.name)}</span>
            <span class="sw-ind-badge ${it.isCustom ? "sw-badge-custom" : ""}">${badge}</span>
          </div>
          <span class="sw-ind-desc">${esc(it.desc)}</span>
          <span class="sw-ind-id">${esc(it.isCustom ? (it.def.lang === "python" ? "python-transpiler" : "js-native") : it.id)}</span>
        </button>`;
      }).join("")}
    </div>
  `).join("");
}

function renderCustomEditorHtml() {
  if (!state.showCustomEditor) return "";
  const d = state.customDraft;
  const statusCls = d.statusType === "ok" ? "sw-status-ok" : d.statusType === "err" ? "sw-status-err" : "";
  return `
    <div class="sw-custom-box">
      <div class="sw-card-head" style="margin-bottom:0;">
        <div>
          <strong style="color:#7dd3fc;font-size:13px;">Własny wskaźnik (JavaScript natywnie / translator Python pandas)</strong>
          <div class="sw-muted">Wklej własny kod &mdash; przeglądarka wykona go lokalnie na świecach OHLCV i doda do biblioteki.</div>
        </div>
        <div class="sw-presets">
          <button type="button" class="sw-chip" data-sw-tpl="py_pandas">Szablon: Python pandas</button>
          <button type="button" class="sw-chip" data-sw-tpl="js_ema_rsi">Szablon: JS EMA+RSI</button>
          <button type="button" class="sw-chip" data-sw-tpl="js_zscore">Szablon: JS Z-Score</button>
          <button type="button" class="sw-btn-icon-del" id="sw-close-custom" title="Zamknij">&times;</button>
        </div>
      </div>
      <div class="sw-custom-row">
        <label class="sw-param"><span>Nazwa wskaźnika</span><input id="sw-ci-name" type="text" value="${esc(d.name)}" /></label>
        <label class="sw-param"><span>Język</span><select id="sw-ci-lang"><option value="python" ${d.lang === "python" ? "selected" : ""}>Python / pandas (translator)</option><option value="js" ${d.lang === "js" ? "selected" : ""}>JavaScript (natywny)</option></select></label>
        <label class="sw-param"><span>Umiejscowienie</span><select id="sw-ci-place"><option value="panel" ${d.placement === "panel" ? "selected" : ""}>Panel (oscylator / sygnał)</option><option value="overlay" ${d.placement === "overlay" ? "selected" : ""}>Na wykresie (overlay)</option></select></label>
      </div>
      <textarea id="sw-ci-code" class="sw-code-editor" spellcheck="false">${esc(d.code)}</textarea>
      <div class="sw-actions" style="margin-top:0;">
        <span class="sw-muted">Dla Pythona wspierane: <code>rolling().mean/std/max/min</code>, <code>ewm(span=).mean()</code>, <code>shift()</code>, <code>np.where()</code>, <code>rsi()</code>, <code>atr()</code>, <code>cross_up/down</code>.</span>
        <button type="button" id="sw-ci-save" class="sw-btn sw-btn-gold sw-btn-sm">Testuj i dodaj do strategii</button>
      </div>
      ${d.status ? `<div class="sw-status-msg ${statusCls}">${esc(d.status)}</div>` : ""}
    </div>
  `;
}

function renderStep1() {
  const all = getAllCatalogItems();
  const cats = Array.from(new Set(all.map((x) => x.cat)));
  const selectedIds = new Set(state.rules.map((r) => r.id));

  const rulesHtml = state.rules.length
    ? state.rules.map((r, idx) => {
        const meta = findMeta(r.id);
        if (!meta) return "";
        const params = meta.params || [];
        return `<div class="sw-rule-item">
          <div class="sw-rule-head">
            <strong style="font-size:12.5px;">${idx + 1}. ${esc(meta.name)}${meta.isCustom ? ' <span class="sw-ind-badge sw-badge-custom">CUSTOM</span>' : ""}</strong>
            <button type="button" class="sw-btn-icon-del" data-sw-remove="${esc(r.id)}" title="Usuń">&times;</button>
          </div>
          <div class="sw-rule-params">
            <label class="sw-param">
              <span>Tryb sygnału</span>
              <select data-sw-mode="${esc(r.id)}">
                <option value="auto" ${(r.mode || "auto") === "auto" ? "selected" : ""}>Auto</option>
                <option value="trend" ${r.mode === "trend" ? "selected" : ""}>Trend</option>
                <option value="reversion" ${r.mode === "reversion" ? "selected" : ""}>Mean-Rev</option>
                <option value="invert" ${r.mode === "invert" ? "selected" : ""}>Odwrócony</option>
              </select>
            </label>
            ${params.map((pm) => `<label class="sw-param">
              <span>${esc(pm.label)}</span>
              <input type="number" data-sw-param="${esc(r.id)}:${esc(pm.key)}" value="${r.params?.[pm.key] ?? pm.value}" min="${pm.min}" max="${pm.max}" step="${pm.step}" />
            </label>`).join("")}
          </div>
        </div>`;
      }).join("")
    : `<div class="sw-muted" style="padding:14px 0;">Wybierz dowolną liczbę wskaźników z listy <strong>${all.length}</strong> dostępnych albo wklej własny kod JS/Python.</div>`;

  return `<div class="sw-grid-2">
    <div class="sw-card">
      <div class="sw-card-head">
        <div>
          <h3 class="sw-card-title">Pełna biblioteka wskaźników (${INDICATOR_CATALOG.length} wbudowanych${state.customIndicators.length ? ` + ${state.customIndicators.length} własnych` : ""})</h3>
          <div class="sw-muted">Podpięte 1:1 pod silnik <code>chart_indicators.js</code> &mdash; wyszukuj, filtruj kategorie i łącz dowolną liczbę reguł.</div>
        </div>
        <div class="sw-presets">
          <button type="button" class="sw-chip sw-chip-custom" id="sw-open-custom">+ Własny wskaźnik (JS / Python)</button>
          <button type="button" class="sw-chip" data-sw-preset="trend">Trend GPW</button>
          <button type="button" class="sw-chip" data-sw-preset="reversion">RSI + BB</button>
          <button type="button" class="sw-chip" data-sw-preset="breakout">Breakout</button>
          <button type="button" class="sw-chip" data-sw-preset="ict">SMC / PA</button>
          <button type="button" class="sw-chip" data-sw-preset="clear">Wyczyść</button>
        </div>
      </div>

      ${renderCustomEditorHtml()}

      <div class="sw-toolbar">
        <input id="sw-search" class="sw-search" type="search" placeholder="Szukaj wśród ${all.length} wskaźników (np. ichimoku, rsi, fvg, supertrend, macd, wolumen...)" value="${esc(state.search)}" />
        <label class="sw-muted" style="display:flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;">
          <input id="sw-hide-view" type="checkbox" ${state.hideViewOnly ? "checked" : ""} /> Ukryj 3D/podglądowe
        </label>
      </div>

      <div class="sw-cat-tabs">
        <button type="button" class="sw-chip ${state.activeCat === "__ALL__" ? "is-active" : ""}" data-sw-cat="__ALL__">Wszystkie (${all.length})</button>
        <button type="button" class="sw-chip ${state.activeCat === "__SELECTED__" ? "is-active" : ""}" data-sw-cat="__SELECTED__">Wybrane (${selectedIds.size})</button>
        ${cats.map((c) => {
          const cnt = all.filter((x) => x.cat === c).length;
          return `<button type="button" class="sw-chip ${state.activeCat === c ? "is-active" : ""}" data-sw-cat="${esc(c)}">${esc(c)} (${cnt})</button>`;
        }).join("")}
      </div>

      <div id="sw-catalog-list">${renderCatalogListHtml()}</div>
    </div>

    <div class="sw-card sw-sticky-card">
      <div class="sw-card-head">
        <h3 class="sw-card-title">Twoja strategia (${state.rules.length})</h3>
        <span class="sw-muted">Walor: <strong>${esc(state.symbol)}</strong> (${state.bars.length} sesji)</span>
      </div>
      <div class="sw-selected-list">${rulesHtml}</div>
      <div class="sw-risk-grid">
        <div class="sw-field"><label>Logika sygnałów</label><select id="sw-combine"><option value="majority" ${state.combineMode === "majority" ? "selected" : ""}>Większość (&ge;50%)</option><option value="all" ${state.combineMode === "all" ? "selected" : ""}>Wszystkie (AND)</option><option value="at_least_2" ${state.combineMode === "at_least_2" ? "selected" : ""}>Min. 2 zgodne</option></select></div>
        <div class="sw-field"><label>Kierunek</label><select id="sw-dir"><option value="long_only" ${state.direction === "long_only" ? "selected" : ""}>Tylko LONG (GPW)</option><option value="long_short" ${state.direction === "long_short" ? "selected" : ""}>LONG + SHORT</option></select></div>
        <div class="sw-field"><label>Kapitał (PLN)</label><input type="number" id="sw-cap" value="${state.capital}" min="5000" step="5000" /></div>
        <div class="sw-field"><label>Ryzyko / trade (%)</label><input type="number" id="sw-risk" value="${state.riskPct}" min="0.2" max="10" step="0.25" /></div>
        <div class="sw-field"><label>Stop Loss (x ATR)</label><input type="number" id="sw-sl" value="${state.slAtr}" min="0.5" max="6" step="0.25" /></div>
        <div class="sw-field"><label>Take Profit (R)</label><input type="number" id="sw-tp" value="${state.tpR}" min="0.5" max="10" step="0.5" /></div>
        <div class="sw-field"><label>Prowizja GPW (%)</label><input type="number" id="sw-comm" value="${state.commPct}" min="0" max="2" step="0.01" /></div>
        <div class="sw-field"><label>Poślizg (bps)</label><input type="number" id="sw-slip" value="${state.slippageBps}" min="0" max="100" step="1" /></div>
      </div>
      <div class="sw-actions">
        <span class="sw-muted">Egzekucja na otwarciu kolejnej świecy</span>
        <button type="button" id="sw-run-bt" class="sw-btn sw-btn-gold" ${state.rules.length ? "" : "disabled"}>Uruchom Backtest i 10 wydarzeń GPW &rarr;</button>
      </div>
    </div>
  </div>`;
}

function buildEquitySvg(curve) {
  if (!curve || curve.length < 2) return `<div class="sw-muted" style="padding:20px;">Brak krzywej kapitału.</div>`;
  const W = 900, H = 220, pad = 26;
  const vals = curve.flatMap((p) => [p.eq, p.bh]);
  const mn = Math.min(...vals), mx = Math.max(...vals), span = Math.max(1, mx - mn);
  const xOf = (i) => pad + (i / (curve.length - 1)) * (W - pad * 2);
  const yOf = (v) => H - pad - ((v - mn) / span) * (H - pad * 2);
  const eqPts = curve.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.eq).toFixed(1)}`).join(" ");
  const bhPts = curve.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.bh).toFixed(1)}`).join(" ");
  const areaPts = `${xOf(0).toFixed(1)},${H - pad} ${eqPts} ${xOf(curve.length - 1).toFixed(1)},${H - pad}`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none">
    <defs><linearGradient id="swEqGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#26a69a" stop-opacity="0.34"/><stop offset="100%" stop-color="#26a69a" stop-opacity="0.02"/></linearGradient></defs>
    <line x1="${pad}" y1="${yOf(curve[0].eq).toFixed(1)}" x2="${W - pad}" y2="${yOf(curve[0].eq).toFixed(1)}" stroke="rgba(255,255,255,0.12)" stroke-dasharray="4 4"/>
    <polygon points="${areaPts}" fill="url(#swEqGrad)"/>
    <polyline points="${bhPts}" fill="none" stroke="rgba(148,163,184,0.55)" stroke-width="1.6" stroke-dasharray="4 3"/>
    <polyline points="${eqPts}" fill="none" stroke="#26a69a" stroke-width="2.4"/>
    <text x="${pad + 4}" y="16" fill="#26a69a" font-size="11" font-weight="700">Strategia: ${curve[curve.length - 1].eq.toLocaleString("pl-PL")} zł</text>
    <text x="${pad + 205}" y="16" fill="#94a3b8" font-size="11">Buy &amp; Hold: ${curve[curve.length - 1].bh.toLocaleString("pl-PL")} zł</text>
    <text x="${pad}" y="${H - 6}" fill="#64748b" font-size="10">${curve[0].time}</text>
    <text x="${W - pad - 68}" y="${H - 6}" fill="#64748b" font-size="10">${curve[curve.length - 1].time}</text>
  </svg>`;
}

function buildHeatmapHtml(hm) {
  if (!hm || !hm.years.length) return `<div class="sw-muted">Brak danych do heatmapy miesięcznej.</div>`;
  const months = ["Sty", "Lut", "Mar", "Kwi", "Maj", "Cze", "Lip", "Sie", "Wrz", "Paź", "Lis", "Gru"];
  const cellStyle = (v) => {
    if (v === undefined) return "background:rgba(255,255,255,0.02);color:#475569;";
    const intensity = Math.min(0.75, 0.14 + Math.abs(v) / 14);
    return v >= 0 ? `background:rgba(38,166,154,${intensity.toFixed(2)});color:#ecfdf5;` : `background:rgba(239,83,80,${intensity.toFixed(2)});color:#fef2f2;`;
  };
  return `<div class="sw-heatmap-wrap"><table class="sw-heatmap">
    <thead><tr><th>Rok</th>${months.map((m) => `<th>${m}</th>`).join("")}<th>Rok &Sigma;</th></tr></thead>
    <tbody>${hm.years.map((yr) => {
      let sum = 0;
      const cells = months.map((_, idx) => {
        const v = hm.grid.get(`${yr}-${String(idx + 1).padStart(2, "0")}`);
        if (v !== undefined) sum += v;
        return `<td style="${cellStyle(v)}">${v !== undefined ? `${v >= 0 ? "+" : ""}${v.toFixed(1)}%` : "&mdash;"}</td>`;
      }).join("");
      return `<tr><th>${yr}</th>${cells}<td style="${cellStyle(sum)}">${sum >= 0 ? "+" : ""}${sum.toFixed(1)}%</td></tr>`;
    }).join("")}</tbody>
  </table></div>`;
}

function renderStep2() {
  const bt = state.backtest;
  if (!bt || !bt.valid) {
    return `<div class="sw-card"><div class="sw-muted">${bt?.reason || "Uruchom backtest w Etapie 1."}</div><div style="margin-top:12px"><button class="sw-btn" data-sw-goto="1">&larr; Wróć do Etapu 1</button></div></div>`;
  }
  const k = bt.kpi;
  const evWins = state.eventResults.filter((e) => e.winRate >= 50).length;
  const evAvgWr = state.eventResults.length ? r2(state.eventResults.reduce((s, e) => s + e.winRate, 0) / state.eventResults.length) : k.winRate;
  const effectiveWr = k.tradesCount >= 5 ? k.winRate : evAvgWr;
  const passGate = effectiveWr >= 50;

  const gateHtml = passGate
    ? `<div class="sw-gate sw-gate-pass">
        <div>
          <h4 class="sw-pos">&check; Bramka jakości zaliczona: Win Rate ${effectiveWr.toFixed(1)}% (próg sugerowany: &ge; 50%)</h4>
          <p>Konfiguracja ${state.rules.length} reguł przeszła weryfikację (${k.tradesCount} transakcji na ${esc(state.symbol)}, ${evWins}/10 wydarzeń GPW &ge; 50% WR).</p>
        </div>
        <div class="sw-btn-group">
          <button type="button" class="sw-btn" data-sw-goto="1">Dostrój wskaźniki</button>
          <button type="button" id="sw-go-step3" class="sw-btn sw-btn-gold">Przejdź do Etapu 3: 10 Replayów GPW &rarr;</button>
        </div>
      </div>`
    : `<div class="sw-gate sw-gate-warn">
        <div>
          <h4 style="color:#fcd34d;">UWAGA: Win Rate ${effectiveWr.toFixed(1)}% poniżej sugerowanego progu 50%</h4>
          <p>Silnik sugeruje osiągnięcie min. 50% Win Rate przed treningiem. Możesz poprawić wskaźniki w Etapie 1 albo przejść dalej na własną odpowiedzialność.</p>
        </div>
        <div class="sw-btn-group">
          <button type="button" class="sw-btn sw-btn-gold" data-sw-goto="1">&larr; Popraw wskaźniki (Etap 1)</button>
          <button type="button" id="sw-go-step3-waive" class="sw-btn sw-btn-warn">Przejdź na własną odpowiedzialność &rarr;</button>
        </div>
      </div>`;

  return `${gateHtml}
    <div class="sw-kpi-grid">
      <div class="sw-kpi"><div class="sw-kpi-lbl">Win Rate (${esc(state.symbol)})</div><div class="sw-kpi-val ${k.winRate >= 50 ? "sw-pos" : "sw-neg"}">${k.winRate.toFixed(1)}%</div><div class="sw-kpi-sub">${k.tradesCount} transakcji</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Zwrot netto vs B&amp;H</div><div class="sw-kpi-val ${k.totalRetPct >= 0 ? "sw-pos" : "sw-neg"}">${k.totalRetPct >= 0 ? "+" : ""}${k.totalRetPct.toFixed(1)}%</div><div class="sw-kpi-sub">B&amp;H: ${k.bhRetPct >= 0 ? "+" : ""}${k.bhRetPct.toFixed(1)}%</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Profit Factor</div><div class="sw-kpi-val ${k.profitFactor >= 1.3 ? "sw-pos" : "sw-gold"}">${k.profitFactor.toFixed(2)}</div><div class="sw-kpi-sub">Śr. R: ${k.avgR >= 0 ? "+" : ""}${k.avgR.toFixed(2)}R</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Max Drawdown</div><div class="sw-kpi-val sw-neg">${k.maxDdPct.toFixed(1)}%</div><div class="sw-kpi-sub">Sharpe: ${k.sharpe.toFixed(2)}</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">10 Wydarzeń GPW</div><div class="sw-kpi-val ${evAvgWr >= 50 ? "sw-pos" : "sw-gold"}">${evAvgWr.toFixed(1)}% WR</div><div class="sw-kpi-sub">${evWins}/10 wydarzeń &ge; 50%</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Kapitał końcowy</div><div class="sw-kpi-val">${k.finalEq.toLocaleString("pl-PL")} zł</div><div class="sw-kpi-sub">Śr. czas: ${k.avgHold} sesji</div></div>
    </div>
    <div class="sw-card">
      <div class="sw-card-head">
        <h3 class="sw-card-title">Krzywa kapitału (${esc(state.symbol)}) vs Buy &amp; Hold</h3>
        <button type="button" id="sw-export-py" class="sw-btn sw-btn-sm">Pobierz kod strategii (.py)</button>
      </div>
      <div class="sw-equity-box">${buildEquitySvg(bt.eqCurve)}</div>
    </div>
    <div class="sw-grid-2">
      <div class="sw-card">
        <div class="sw-card-head"><h3 class="sw-card-title">Heatmapa stóp zwrotu (Rok x Miesiąc)</h3><span class="sw-muted">Miesięczna zmiana kapitału</span></div>
        ${buildHeatmapHtml(bt.heatmap)}
      </div>
      <div class="sw-card">
        <div class="sw-card-head"><h3 class="sw-card-title">Test krzyżowy: 10 wydarzeń / reżimów GPW</h3><span class="sw-muted">Ta sama strategia na 10 oknach GPW</span></div>
        <div class="sw-table-wrap"><table class="sw-table">
          <thead><tr><th>#</th><th>Wydarzenie GPW</th><th>Trans.</th><th>Win Rate</th><th>Zwrot</th></tr></thead>
          <tbody>${state.eventResults.map((e, i) => `<tr><td>${i + 1}</td><td><strong>${esc(e.ticker)}</strong> <span class="sw-muted">${esc(e.theme)}</span></td><td>${e.trades}</td><td class="${e.winRate >= 50 ? "sw-pos" : "sw-neg"}"><strong>${e.winRate.toFixed(0)}%</strong></td><td class="${e.retPct >= 0 ? "sw-pos" : "sw-neg"}">${e.retPct >= 0 ? "+" : ""}${e.retPct.toFixed(1)}%</td></tr>`).join("")}</tbody>
        </table></div>
      </div>
    </div>`;
}

function renderStep3() {
  const sc = state.scenarios[state.roundIdx];
  if (!sc) return `<div class="sw-card"><div class="sw-muted">Brak załadowanych scenariuszy GPW.</div><button class="sw-btn" data-sw-goto="1">&larr; Wróć</button></div>`;
  const bars = sc.bars, curBar = bars[Math.min(state.barIdx, bars.length - 1)];
  const comp = computeStrategySignals(bars.slice(0, state.barIdx + 1), state.rules, state.combineMode);
  const lastI = comp.signals.length - 1, sysSig = comp.signals[lastI] || 0;
  const vc = comp.voteCounts[lastI] || { bull: 0, bear: 0, total: state.rules.length };
  const sigText = sysSig > 0 ? `Sygnał systemu: LONG (${vc.bull}/${vc.total})` : sysSig < 0 ? `Sygnał systemu: SHORT (${vc.bear}/${vc.total})` : `Sygnał systemu: CZEKAJ (${vc.bull} UP / ${vc.bear} DN)`;
  const sigCls = sysSig > 0 ? "sw-signal-long" : sysSig < 0 ? "sw-signal-short" : "sw-signal-flat";
  const readouts = comp.perRuleVotes.map((rv) => `<span class="sw-readout-tag">${esc(rv.readout(lastI))}</span>`).join("");
  const log = state.roundLogs[state.roundIdx], doneCount = state.roundLogs.filter((x) => x?.done).length;

  let posBadge = `<span class="sw-muted">Brak otwartej pozycji</span>`;
  if (state.activePos) {
    const p = state.activePos;
    const uPnlPct = ((p.dir === 1 ? curBar.close - p.entryPx : p.entryPx - curBar.close) / p.entryPx) * 100;
    const uR = p.stopDist > 0 ? ((p.dir === 1 ? curBar.close - p.entryPx : p.entryPx - curBar.close) / p.stopDist) : 0;
    posBadge = `<strong class="${uPnlPct >= 0 ? "sw-pos" : "sw-neg"}">${p.dir === 1 ? "LONG" : "SHORT"} @ ${p.entryPx.toFixed(2)} zł &middot; ${uPnlPct >= 0 ? "+" : ""}${uPnlPct.toFixed(2)}% (${uR >= 0 ? "+" : ""}${uR.toFixed(2)}R) &middot; SL ${p.sl.toFixed(2)} / TP ${p.tp.toFixed(2)}</strong>`;
  } else if (log?.done) {
    posBadge = `<strong class="${log.rMult > 0 ? "sw-pos" : log.rMult < 0 ? "sw-neg" : "sw-gold"}">Runda zakończona (${log.action}): ${log.rMult >= 0 ? "+" : ""}${log.rMult.toFixed(2)}R &middot; ${esc(log.reason)}</strong>`;
  }

  return `<div class="sw-card" style="display:flex;flex-direction:column;gap:12px;">
    <div class="sw-card-head" style="margin-bottom:0;">
      <div>
        <h3 class="sw-card-title">Trening Replay ${state.roundIdx + 1}/10 &mdash; ${esc(sc.title)}</h3>
        <div class="sw-muted">Świeca ${state.barIdx + 1}/${bars.length} &middot; Data: <strong>${curBar.time}</strong> &middot; Kurs: <strong>${curBar.close.toFixed(2)} zł</strong> (przyszłość ukryta)</div>
      </div>
      <div class="sw-round-dots">
        ${state.scenarios.map((_, idx) => {
          const rl = state.roundLogs[idx];
          const cls = idx === state.roundIdx ? "is-current" : rl?.done ? (rl.action === "PASS" ? "is-pass" : rl.rMult >= 0 ? "is-win" : "is-loss") : "";
          return `<button type="button" class="sw-dot ${cls}" data-sw-round="${idx}">${idx + 1}</button>`;
        }).join("")}
      </div>
    </div>
    <div class="sw-replay-hud">
      <div class="sw-ind-readouts">${readouts}</div>
      <div class="sw-btn-group">
        ${state.showHint ? `<span class="sw-signal-pill ${sigCls}">${sigText}</span>` : `<span class="sw-signal-pill sw-signal-flat">Tryb ślepy</span>`}
        <button type="button" id="sw-toggle-hint" class="sw-btn sw-btn-sm">${state.showHint ? "Ukryj podpowiedź" : "Pokaż podpowiedź"}</button>
      </div>
    </div>
    <div id="sw-replay-chart" class="sw-replay-chart"></div>
    <div class="sw-replay-hud"><div>${posBadge}</div><div class="sw-muted">Ukończono: <strong>${doneCount}/10</strong></div></div>
    <div class="sw-replay-controls">
      <div class="sw-btn-group">
        <button type="button" id="sw-r-long" class="sw-btn sw-btn-long" ${state.activePos || log?.done ? "disabled" : ""}>LONG</button>
        <button type="button" id="sw-r-short" class="sw-btn sw-btn-short" ${state.activePos || log?.done ? "disabled" : ""}>SHORT</button>
        <button type="button" id="sw-r-pass" class="sw-btn" ${state.activePos || log?.done ? "disabled" : ""}>POMIŃ (PASS)</button>
        <button type="button" id="sw-r-close" class="sw-btn sw-btn-warn" ${state.activePos ? "" : "disabled"}>Zamknij pozycję</button>
      </div>
      <div class="sw-btn-group">
        <button type="button" id="sw-r-step1" class="sw-btn">+1 świeca</button>
        <button type="button" id="sw-r-step5" class="sw-btn">+5 świec</button>
        <button type="button" id="sw-r-play" class="sw-btn">${state.playTimer ? "Pauza" : "Auto-Play"}</button>
        ${state.roundIdx < 9
          ? `<button type="button" id="sw-r-next" class="sw-btn sw-btn-gold">Następny replay (${state.roundIdx + 2}/10) &rarr;</button>`
          : `<button type="button" id="sw-go-step4" class="sw-btn sw-btn-gold">Zakończ i zobacz Audyt (Etap 4) &rarr;</button>`}
        ${doneCount >= 3 && state.roundIdx < 9 ? `<button type="button" id="sw-go-step4-early" class="sw-btn sw-btn-sm">Przejdź do Audytu &rarr;</button>` : ""}
      </div>
    </div>
  </div>`;
}

function mountReplayChart() {
  const host = document.getElementById("sw-replay-chart"), sc = state.scenarios[state.roundIdx];
  if (!host || !sc) return;
  const visibleBars = sc.bars.slice(0, state.barIdx + 1);
  const comp = computeStrategySignals(visibleBars, state.rules, state.combineMode);
  if (state.chartApi) { try { state.chartApi.remove(); } catch {} state.chartApi = null; }
  host.innerHTML = "";
  const LW = window.LightweightCharts;
  if (!LW || typeof LW.createChart !== "function") { host.innerHTML = `<div class="sw-muted" style="padding:20px;">Brak biblioteki LightweightCharts.</div>`; return; }

  const chart = LW.createChart(host, {
    width: host.clientWidth || 900, height: host.clientHeight || 430,
    layout: { background: { type: "solid", color: "#070a0f" }, textColor: "#94a3b8" },
    grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.04)" } },
    rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
    timeScale: { borderColor: "rgba(255,255,255,0.08)", rightOffset: 8 },
  });
  state.chartApi = chart;
  const addCandle = () => {
    const opts = { upColor: "#26a69a", downColor: "#ef5350", borderUpColor: "#26a69a", borderDownColor: "#ef5350", wickUpColor: "#26a69a", wickDownColor: "#ef5350" };
    return typeof chart.addCandlestickSeries === "function" ? chart.addCandlestickSeries(opts) : chart.addSeries(LW.CandlestickSeries, opts);
  };
  const addLine = (color, lineWidth = 1.5) => {
    const opts = { color, lineWidth, priceLineVisible: false, lastValueVisible: false };
    return typeof chart.addLineSeries === "function" ? chart.addLineSeries(opts) : chart.addSeries(LW.LineSeries, opts);
  };

  const cs = addCandle();
  cs.setData(visibleBars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));

  // Plot overlays from selected indicators
  for (const ov of comp.overlays.slice(0, 10)) {
    const pts = [];
    for (let i = 0; i < visibleBars.length; i += 1) {
      if (ov.data[i] != null && Number.isFinite(ov.data[i])) pts.push({ time: visibleBars[i].time, value: ov.data[i] });
    }
    if (pts.length > 1) addLine(ov.color, 1.5).setData(pts);
  }

  // Plot markers (patterns / BOS / candles) safely for v4 and v5
  if (comp.markers.length) {
    const mArr = comp.markers
      .filter((m) => m.index >= 0 && m.index < visibleBars.length)
      .slice(-24)
      .map((m) => ({
        time: visibleBars[m.index].time,
        position: m.direction === "down" ? "aboveBar" : "belowBar",
        color: m.direction === "down" ? "#ef5350" : "#26a69a",
        shape: m.direction === "down" ? "arrowDown" : "arrowUp",
        text: String(m.text || m.source || "").slice(0, 16),
      }))
      .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    try {
      if (typeof cs.setMarkers === "function") cs.setMarkers(mArr);
      else if (typeof LW.createSeriesMarkers === "function") LW.createSeriesMarkers(cs, mArr);
    } catch {}
  }

  if (state.activePos && typeof cs.createPriceLine === "function") {
    cs.createPriceLine({ price: state.activePos.entryPx, color: "#e2c285", lineWidth: 1, lineStyle: 2, title: state.activePos.dir === 1 ? "WEJŚCIE LONG" : "WEJŚCIE SHORT" });
    cs.createPriceLine({ price: state.activePos.sl, color: "#ef5350", lineWidth: 1, lineStyle: 2, title: "SL" });
    cs.createPriceLine({ price: state.activePos.tp, color: "#26a69a", lineWidth: 1, lineStyle: 2, title: "TP" });
  }
  chart.timeScale().fitContent();
}

function advanceReplayBars(stepCount) {
  const sc = state.scenarios[state.roundIdx];
  if (!sc) return;
  const maxIdx = sc.bars.length - 1;
  for (let k = 0; k < stepCount; k += 1) {
    if (state.barIdx >= maxIdx) { stopAutoPlay(); if (state.activePos) closeActivePosition("Koniec okna scenariusza"); break; }
    state.barIdx += 1;
    const b = sc.bars[state.barIdx];
    if (state.activePos) {
      const p = state.activePos;
      p.mfeR = Math.max(p.mfeR, p.dir === 1 ? (b.high - p.entryPx) / p.stopDist : (p.entryPx - b.low) / p.stopDist);
      p.maeR = Math.min(p.maeR, p.dir === 1 ? (b.low - p.entryPx) / p.stopDist : (p.entryPx - b.high) / p.stopDist);
      if (p.dir === 1 && b.low <= p.sl) { closeActivePosition("Stop Loss", p.sl); stopAutoPlay(); break; }
      if (p.dir === 1 && b.high >= p.tp) { closeActivePosition("Take Profit", p.tp); stopAutoPlay(); break; }
      if (p.dir === -1 && b.high >= p.sl) { closeActivePosition("Stop Loss", p.sl); stopAutoPlay(); break; }
      if (p.dir === -1 && b.low <= p.tp) { closeActivePosition("Take Profit", p.tp); stopAutoPlay(); break; }
    }
  }
  renderRoot();
}

function openReplayPosition(dir) {
  const sc = state.scenarios[state.roundIdx];
  if (!sc || state.activePos) return;
  const vis = sc.bars.slice(0, state.barIdx + 1), cur = vis[vis.length - 1];
  const comp = computeStrategySignals(vis, state.rules, state.combineMode);
  const lastI = vis.length - 1, atr = comp.atr14[lastI] || cur.close * 0.02;
  const stopDist = Math.max(cur.close * 0.008, state.slAtr * atr), sysSig = comp.signals[lastI] || 0;
  state.activePos = { dir, entryBarIdx: state.barIdx, entryPx: cur.close, sl: dir === 1 ? cur.close - stopDist : cur.close + stopDist, tp: dir === 1 ? cur.close + stopDist * state.tpR : cur.close - stopDist * state.tpR, stopDist, sysSigAtEntry: sysSig, followedSystem: sysSig === dir, mfeR: 0, maeR: 0 };
  renderRoot();
}

function closeActivePosition(reason, forcedPx = null) {
  const sc = state.scenarios[state.roundIdx], p = state.activePos;
  if (!sc || !p) return;
  const cur = sc.bars[Math.min(state.barIdx, sc.bars.length - 1)], exitPx = forcedPx ?? cur.close;
  const rawDiff = p.dir === 1 ? exitPx - p.entryPx : p.entryPx - exitPx;
  const netDiff = rawDiff - (p.entryPx + exitPx) * (state.commPct / 100);
  state.roundLogs[state.roundIdx] = { scenario: sc, action: p.dir === 1 ? "LONG" : "SHORT", entryPx: r2(p.entryPx), exitPx: r2(exitPx), rMult: r2(p.stopDist > 0 ? netDiff / p.stopDist : 0), pnlPct: r2((netDiff / p.entryPx) * 100), followedSystem: p.followedSystem, systemSig: p.sysSigAtEntry, reason, mfeR: r2(p.mfeR), maeR: r2(p.maeR), done: true };
  state.activePos = null;
}

function passReplayRound() {
  const sc = state.scenarios[state.roundIdx];
  if (!sc || state.activePos) return;
  const vis = sc.bars.slice(0, state.barIdx + 1);
  const sysSig = computeStrategySignals(vis, state.rules, state.combineMode).signals[vis.length - 1] || 0;
  state.roundLogs[state.roundIdx] = { scenario: sc, action: "PASS", entryPx: null, exitPx: null, rMult: 0, pnlPct: 0, followedSystem: sysSig === 0, systemSig: sysSig, reason: sysSig === 0 ? "Brak sygnału - słuszny PASS" : "Pominięto sygnał systemu", mfeR: 0, maeR: 0, done: true };
  if (state.roundIdx < 9) loadRound(state.roundIdx + 1); else state.step = 4;
  renderRoot();
}

function loadRound(idx) {
  stopAutoPlay(); state.activePos = null;
  state.roundIdx = Math.max(0, Math.min(state.scenarios.length - 1, idx));
  state.barIdx = state.scenarios[state.roundIdx]?.startCut || 0;
}

function renderStep4() {
  const done = state.roundLogs.filter((x) => x?.done);
  const traded = done.filter((x) => x.action !== "PASS"), passes = done.filter((x) => x.action === "PASS");
  const wins = traded.filter((x) => x.rMult > 0), losses = traded.filter((x) => x.rMult <= 0);
  const wr = traded.length ? (wins.length / traded.length) * 100 : 0;
  const totalR = traded.reduce((s, x) => s + x.rMult, 0), avgR = traded.length ? totalR / traded.length : 0;
  const aligned = done.filter((x) => x.followedSystem).length, disciplinePct = done.length ? (aligned / done.length) * 100 : 0;
  const earlyCutWins = wins.filter((x) => x.reason === "Zamknięcie ręczne" && x.mfeR >= state.tpR * 0.7 && x.rMult < x.mfeR * 0.65);
  const fomoLosses = losses.filter((x) => !x.followedSystem);
  const goodPasses = passes.filter((x) => x.followedSystem), missedPasses = passes.filter((x) => !x.followedSystem);
  const tpHits = wins.filter((x) => x.reason === "Take Profit").length, slHits = losses.filter((x) => x.reason === "Stop Loss").length;

  const pros = [], cons = [];
  if (wr >= 55 && traded.length >= 3) pros.push(`Wysoka skuteczność egzekucji: ${wr.toFixed(0)}% zyskownych zagrań (${wins.length}/${traded.length}) powyżej progu 50%.`);
  if (totalR > 0) pros.push(`Dodatnia wartość oczekiwana treningu: łącznie +${totalR.toFixed(2)}R (średnio +${avgR.toFixed(2)}R na zagranie).`);
  if (disciplinePct >= 70) pros.push(`Silna dyscyplina procesowa: w ${disciplinePct.toFixed(0)}% scenariuszy trzymałeś się własnych wskaźników z Etapu 1.`);
  if (tpHits >= 2) pros.push(`Cierpliwość w prowadzeniu zysków: ${tpHits} razy pozwoliłeś rynkowi dojść do pełnego Take Profit (${state.tpR}R).`);
  if (goodPasses.length >= 1) pros.push(`Dobra selekcja rynku: ${goodPasses.length}x słusznie kliknąłeś PASS przy braku sygnału.`);
  if (!pros.length) pros.push("Ukończyłeś sesję treningową bez podglądu przyszłości - masz konkretny materiał do kalibracji systemu.");

  if (fomoLosses.length >= 1) cons.push(`Wejścia wbrew własnemu systemowi (FOMO): ${fomoLosses.length} stratnych transakcji otwarto bez sygnału z Twoich wskaźników.`);
  if (earlyCutWins.length >= 1) cons.push(`Zamykanie zysków za wcześnie: w ${earlyCutWins.length} zagraniach oddałeś dużą część ruchu (wysokie MFE).`);
  if (wr < 50 && traded.length >= 2) cons.push(`Skuteczność poniżej 50% (${wr.toFixed(0)}%) - wróć do Etapu 1 i dorzuć filtr trendu (np. sma, ema, adx, supertrend).`);
  if (slHits >= 3 && tpHits === 0) cons.push(`Seria ${slHits} trafień w Stop Loss bez pełnego TP - stop-loss (${state.slAtr}x ATR) może być zbyt ciasny dla zmienności GPW.`);
  if (missedPasses.length >= 2) cons.push(`Zbyt zachowawcze decyzje: ${missedPasses.length} razy pominąłeś scenariusze z wyraźnym sygnałem.`);
  if (disciplinePct < 60 && done.length >= 3) cons.push(`Niska zgodność z własnym planem (${disciplinePct.toFixed(0)}%) - uprość zestaw reguł lub trzymaj się ich bardziej rygorystycznie.`);
  if (!cons.length) cons.push("Brak rażących błędów egzekucji w tej serii - przetestuj strategię na kolejnym walorze lub podnieś cel R:R.");

  const grade = (totalR >= 3 && disciplinePct >= 70) ? "A+" : (totalR > 0 && wr >= 50) ? "A" : (totalR >= -1 && disciplinePct >= 60) ? "B" : (traded.length === 0 ? "N/D" : "C");

  return `<div class="sw-kpi-grid">
      <div class="sw-kpi"><div class="sw-kpi-lbl">Ocena egzekucji</div><div class="sw-kpi-val sw-gold">${grade}</div><div class="sw-kpi-sub">${done.length}/10 scenariuszy</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Twój Win Rate</div><div class="sw-kpi-val ${wr >= 50 ? "sw-pos" : "sw-neg"}">${wr.toFixed(1)}%</div><div class="sw-kpi-sub">${wins.length} wygr. / ${losses.length} str. / ${passes.length} PASS</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Wynik łączny (R)</div><div class="sw-kpi-val ${totalR >= 0 ? "sw-pos" : "sw-neg"}">${totalR >= 0 ? "+" : ""}${totalR.toFixed(2)}R</div><div class="sw-kpi-sub">Śr. ${avgR >= 0 ? "+" : ""}${avgR.toFixed(2)}R / trade</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Zgodność ze strategią</div><div class="sw-kpi-val ${disciplinePct >= 70 ? "sw-pos" : "sw-gold"}">${disciplinePct.toFixed(0)}%</div><div class="sw-kpi-sub">${aligned}/${done.length} zgodnych decyzji</div></div>
      <div class="sw-kpi"><div class="sw-kpi-lbl">Benchmark strategii</div><div class="sw-kpi-val">${state.backtest ? `${state.backtest.kpi.winRate.toFixed(1)}% WR` : "&mdash;"}</div><div class="sw-kpi-sub">Z Etapu 2 (${esc(state.symbol)})</div></div>
    </div>
    <div class="sw-audit-cols">
      <div class="sw-audit-box sw-audit-pros"><h4 class="sw-pos">&check; Plusy Twoich wejść i wyjść</h4><ul>${pros.map((p) => `<li>${p}</li>`).join("")}</ul></div>
      <div class="sw-audit-box sw-audit-cons"><h4 class="sw-neg">&times; Minusy i obszary do poprawy</h4><ul>${cons.map((c) => `<li>${c}</li>`).join("")}</ul></div>
    </div>
    <div class="sw-card">
      <div class="sw-card-head">
        <h3 class="sw-card-title">Dziennik 10 scenariuszy treningowych</h3>
        <div class="sw-btn-group">
          <button type="button" class="sw-btn" data-sw-goto="1">&larr; Zmień wskaźniki (Etap 1)</button>
          <button type="button" id="sw-retry-10" class="sw-btn sw-btn-gold">Powtórz trening 10 Replayów</button>
        </div>
      </div>
      <div class="sw-table-wrap"><table class="sw-table">
        <thead><tr><th>#</th><th>Scenariusz GPW</th><th>Twoja decyzja</th><th>Sygnał systemu</th><th>Zgodność</th><th>Wynik R</th><th>Max MFE / MAE</th><th>Komentarz</th></tr></thead>
        <tbody>${state.scenarios.map((sc, i) => {
          const l = state.roundLogs[i];
          if (!l || !l.done) return `<tr><td>${i + 1}</td><td>${esc(sc.title)}</td><td colspan="6" class="sw-muted">Nieukończony</td></tr>`;
          const sTxt = l.systemSig > 0 ? "LONG" : l.systemSig < 0 ? "SHORT" : "CZEKAJ";
          return `<tr><td>${i + 1}</td><td><strong>${esc(sc.ticker)}</strong> <span class="sw-muted">${esc(sc.periodLabel)}</span></td><td><strong>${l.action}</strong></td><td>${sTxt}</td><td class="${l.followedSystem ? "sw-pos" : "sw-neg"}">${l.followedSystem ? "TAK" : "NIE"}</td><td class="${l.rMult > 0 ? "sw-pos" : l.rMult < 0 ? "sw-neg" : ""}"><strong>${l.rMult >= 0 ? "+" : ""}${l.rMult.toFixed(2)}R</strong></td><td class="sw-muted">+${l.mfeR.toFixed(1)}R / ${l.maeR.toFixed(1)}R</td><td>${esc(l.reason)}</td></tr>`;
        }).join("")}</tbody>
      </table></div>
    </div>`;
}

// ---------------- Event Binding ----------------
function bindCatalogTileEvents() {
  const listEl = document.getElementById("sw-catalog-list");
  if (!listEl) return;
  listEl.querySelectorAll("[data-sw-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.swToggle;
      const idx = state.rules.findIndex((r) => r.id === id);
      if (idx >= 0) state.rules.splice(idx, 1);
      else {
        const meta = findMeta(id);
        const params = {};
        for (const pm of meta?.params || []) params[pm.key] = pm.value;
        state.rules.push({ id, mode: "auto", params });
      }
      state.backtest = null;
      renderRoot();
    });
  });
}

function bindEvents() {
  const root = document.getElementById("sw-root");
  if (!root) return;

  root.querySelectorAll("[data-sw-goto]").forEach((btn) => btn.addEventListener("click", () => {
    const target = Number(btn.dataset.swGoto);
    if (target === 2 && !state.backtest) { executeStep2Backtest(); return; }
    if (target === 3 && !state.scenarios.length) { executeStep2Backtest(true); return; }
    state.step = target; renderRoot();
  }));

  bindCatalogTileEvents();

  document.getElementById("sw-search")?.addEventListener("input", (ev) => {
    state.search = ev.target.value;
    const listEl = document.getElementById("sw-catalog-list");
    if (listEl) {
      listEl.innerHTML = renderCatalogListHtml();
      bindCatalogTileEvents();
    }
  });
  document.getElementById("sw-hide-view")?.addEventListener("change", (ev) => {
    state.hideViewOnly = Boolean(ev.target.checked);
    const listEl = document.getElementById("sw-catalog-list");
    if (listEl) {
      listEl.innerHTML = renderCatalogListHtml();
      bindCatalogTileEvents();
    }
  });
  root.querySelectorAll("[data-sw-cat]").forEach((btn) => btn.addEventListener("click", () => {
    state.activeCat = btn.dataset.swCat;
    renderRoot();
  }));

  // Custom Indicator Editor
  document.getElementById("sw-open-custom")?.addEventListener("click", () => {
    state.showCustomEditor = !state.showCustomEditor;
    renderRoot();
  });
  document.getElementById("sw-close-custom")?.addEventListener("click", () => {
    state.showCustomEditor = false;
    renderRoot();
  });
  root.querySelectorAll("[data-sw-tpl]").forEach((btn) => btn.addEventListener("click", () => {
    const tpl = CUSTOM_TEMPLATES[btn.dataset.swTpl];
    if (tpl) {
      state.customDraft = { name: tpl.name, lang: tpl.lang, placement: tpl.placement, code: tpl.code, status: "", statusType: "" };
      renderRoot();
    }
  }));
  document.getElementById("sw-ci-name")?.addEventListener("input", (ev) => { state.customDraft.name = ev.target.value; });
  document.getElementById("sw-ci-lang")?.addEventListener("change", (ev) => { state.customDraft.lang = ev.target.value; });
  document.getElementById("sw-ci-place")?.addEventListener("change", (ev) => { state.customDraft.placement = ev.target.value; });
  document.getElementById("sw-ci-code")?.addEventListener("input", (ev) => { state.customDraft.code = ev.target.value; });
  document.getElementById("sw-ci-save")?.addEventListener("click", async () => {
    if (!state.bars.length) state.bars = await fetchStockBars(state.symbol);
    const d = state.customDraft;
    if (!d.name.trim()) { d.status = "Podaj nazwę wskaźnika."; d.statusType = "err"; renderRoot(); return; }
    try {
      const testRes = executeCustomIndicator({ lang: d.lang, placement: d.placement, code: d.code }, state.bars);
      let longs = 0, shorts = 0;
      for (const v of testRes.votes) { if (v > 0) longs += 1; else if (v < 0) shorts += 1; }
      const cid = `u${Date.now().toString(36)}`;
      const entry = { id: cid, name: d.name.trim(), lang: d.lang, placement: d.placement, code: d.code };
      state.customIndicators.unshift(entry);
      saveCustomIndicators(state.customIndicators);
      state.rules.push({ id: `custom:${cid}`, mode: "auto", params: {} });
      state.backtest = null;
      d.status = `OK! Dodano "${entry.name}" — wykryto ${longs} sesji LONG i ${shorts} sesji SHORT na ${state.symbol}.`;
      d.statusType = "ok";
      renderRoot();
    } catch (err) {
      d.status = `Błąd wykonania: ${err?.message || String(err)}`;
      d.statusType = "err";
      renderRoot();
    }
  });

  // Rule management
  root.querySelectorAll("[data-sw-remove]").forEach((btn) => btn.addEventListener("click", () => {
    const rid = btn.dataset.swRemove;
    state.rules = state.rules.filter((r) => r.id !== rid);
    state.backtest = null;
    renderRoot();
  }));
  root.querySelectorAll("[data-sw-mode]").forEach((sel) => sel.addEventListener("change", () => {
    const r = state.rules.find((x) => x.id === sel.dataset.swMode);
    if (r) { r.mode = sel.value; state.backtest = null; }
  }));
  root.querySelectorAll("[data-sw-param]").forEach((inp) => inp.addEventListener("change", () => {
    const [id, key] = inp.dataset.swParam.split(":");
    const rule = state.rules.find((r) => r.id === id);
    if (rule) {
      rule.params = rule.params || {};
      rule.params[key] = num(inp.value, rule.params[key]);
      state.backtest = null;
    }
  }));
  root.querySelectorAll("[data-sw-preset]").forEach((btn) => btn.addEventListener("click", () => {
    const key = btn.dataset.swPreset;
    if (key === "clear") state.rules = [];
    else if (PRESETS[key]) {
      state.combineMode = PRESETS[key].mode;
      state.rules = PRESETS[key].items
        .filter((it) => Boolean(findMeta(it.id)))
        .map((it) => {
          const meta = findMeta(it.id);
          const params = {};
          for (const pm of meta?.params || []) params[pm.key] = pm.value;
          Object.assign(params, it.params || {});
          return { id: it.id, mode: "auto", params };
        });
    }
    state.backtest = null;
    renderRoot();
  }));

  const bindVal = (id, prop, isNum = true) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("change", () => { state[prop] = isNum ? num(el.value, state[prop]) : el.value; state.backtest = null; });
  };
  bindVal("sw-combine", "combineMode", false); bindVal("sw-dir", "direction", false);
  bindVal("sw-cap", "capital", true); bindVal("sw-risk", "riskPct", true);
  bindVal("sw-sl", "slAtr", true); bindVal("sw-tp", "tpR", true);
  bindVal("sw-comm", "commPct", true); bindVal("sw-slip", "slippageBps", true);

  document.getElementById("sw-run-bt")?.addEventListener("click", () => executeStep2Backtest(false));
  document.getElementById("sw-go-step3")?.addEventListener("click", () => { state.waivedGate = false; loadRound(0); state.step = 3; renderRoot(); });
  document.getElementById("sw-go-step3-waive")?.addEventListener("click", () => { state.waivedGate = true; loadRound(0); state.step = 3; renderRoot(); });
  document.getElementById("sw-export-py")?.addEventListener("click", () => {
    const blob = new Blob([generatePythonCode(getCfg(), state.symbol)], { type: "text/x-python;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `hetman_strategy_${state.symbol.toLowerCase()}.py`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });

  root.querySelectorAll("[data-sw-round]").forEach((btn) => btn.addEventListener("click", () => { loadRound(Number(btn.dataset.swRound)); renderRoot(); }));
  document.getElementById("sw-toggle-hint")?.addEventListener("click", () => { state.showHint = !state.showHint; renderRoot(); });
  document.getElementById("sw-r-long")?.addEventListener("click", () => openReplayPosition(1));
  document.getElementById("sw-r-short")?.addEventListener("click", () => openReplayPosition(-1));
  document.getElementById("sw-r-pass")?.addEventListener("click", passReplayRound);
  document.getElementById("sw-r-close")?.addEventListener("click", () => { closeActivePosition("Zamknięcie ręczne"); renderRoot(); });
  document.getElementById("sw-r-step1")?.addEventListener("click", () => advanceReplayBars(1));
  document.getElementById("sw-r-step5")?.addEventListener("click", () => advanceReplayBars(5));
  document.getElementById("sw-r-play")?.addEventListener("click", () => {
    if (state.playTimer) { stopAutoPlay(); renderRoot(); }
    else { state.playTimer = setInterval(() => advanceReplayBars(1), 420); renderRoot(); }
  });
  document.getElementById("sw-r-next")?.addEventListener("click", () => { if (state.activePos) closeActivePosition("Zamknięcie przy przejściu"); loadRound(state.roundIdx + 1); renderRoot(); });
  document.getElementById("sw-go-step4")?.addEventListener("click", () => { if (state.activePos) closeActivePosition("Zakończenie sesji"); state.step = 4; renderRoot(); });
  document.getElementById("sw-go-step4-early")?.addEventListener("click", () => { if (state.activePos) closeActivePosition("Zakończenie sesji"); state.step = 4; renderRoot(); });
  document.getElementById("sw-retry-10")?.addEventListener("click", () => { state.roundLogs = []; loadRound(0); state.step = 3; renderRoot(); });
}

async function executeStep2Backtest(jumpToStep3 = false) {
  if (!state.rules.length) return;
  const runBtn = document.getElementById("sw-run-bt");
  if (runBtn) { runBtn.disabled = true; runBtn.textContent = "Liczenie backtestu + 10 wydarzeń GPW..."; }
  const cfg = getCfg();
  if (!state.bars.length) state.bars = await fetchStockBars(state.symbol);
  state.backtest = runCausalBacktest(state.bars, cfg);
  state.scenarios = await build10GpwScenarios(state.symbol, state.bars);
  state.eventResults = state.scenarios.map((sc) => {
    const res = runCausalBacktest(sc.bars, cfg);
    return { ticker: sc.ticker, theme: sc.title.split(" - ")[1]?.trim() || sc.name, trades: res.valid ? res.kpi.tradesCount : 0, winRate: res.valid ? res.kpi.winRate : 0, retPct: res.valid ? res.kpi.totalRetPct : 0 };
  });
  state.roundLogs = [];
  if (jumpToStep3) { loadRound(0); state.step = 3; } else state.step = 2;
  renderRoot();
}

function syncChartData(detail) {
  if (!detail) return;
  const sym = String(detail.symbol || detail.ticker || state.symbol || "PKN").toUpperCase();
  const bars = normalizeBars(detail.bars || detail.ohlc || detail.history || []);
  state.symbol = sym;
  if (bars.length) state.bars = bars;
  const symSpan = document.getElementById("ultra-studio-symbol");
  if (symSpan) symSpan.textContent = `${sym} (${state.bars.length} świec)`;
  if (document.getElementById("sw-root")) renderRoot();
}

function initStrategyWizard() {
  const studio = document.getElementById("ultra-replay-strategy-studio");
  if (!studio) return;
  const openBtn = document.getElementById("open-ultra-studio");
  if (openBtn) { openBtn.textContent = "Backtest Strategii"; openBtn.title = "Otwórz 4-etapowy Backtest Strategii (108 wskaźników + JS/Python)"; }
  const titleEl = studio.querySelector(".ultra-studio-title");
  if (titleEl) titleEl.textContent = "Backtest Strategii - 4 Etapy";
  const subEl = studio.querySelector(".ultra-studio-sub");
  if (subEl) subEl.innerHTML = '108 wskaźników + JS/Python &rarr; Backtest &amp; Bramka 50% WR &rarr; 10 Replayów GPW &rarr; Audyt &mdash; <span id="ultra-studio-symbol">' + esc(state.symbol) + '</span>';

  const tabReplay = document.getElementById("ultra-tab-replay");
  const tabStrategy = document.getElementById("ultra-tab-strategy");
  const tabMulti = document.getElementById("ultra-tab-multichart");
  const panelReplay = document.getElementById("ultra-panel-replay");
  const panelStrategy = document.getElementById("ultra-panel-strategy");
  const panelMulti = document.getElementById("ultra-panel-multichart");

  if (tabReplay) tabReplay.textContent = "Backtest Strategii (4 Etapy)";
  if (tabStrategy) tabStrategy.style.display = "none";

  if (panelReplay && !document.getElementById("sw-root")) {
    Array.from(panelReplay.children).forEach((ch) => { ch.style.display = "none"; });
    const host = document.createElement("div");
    host.id = "sw-root";
    panelReplay.prepend(host);
  }

  tabReplay?.addEventListener("click", () => {
    if (panelStrategy) panelStrategy.hidden = true;
    if (panelMulti) panelMulti.hidden = true;
    if (panelReplay) panelReplay.hidden = false;
    tabReplay.classList.add("is-active");
    tabMulti?.classList.remove("is-active");
    renderRoot();
  });

  if (window.__hetmanLastChartData) syncChartData(window.__hetmanLastChartData);
  else renderRoot();
  window.addEventListener("hetman:chart-data", (ev) => syncChartData(ev.detail));
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initStrategyWizard, { once: true });
else initStrategyWizard();
