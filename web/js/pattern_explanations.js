function candle(x, open, close, high, low) {
  const color = close < open ? "#36c99a" : close > open ? "#f26872" : "#f4f6f9";
  const top = Math.min(open, close);
  return `<line x1="${x}" y1="${high}" x2="${x}" y2="${low}" stroke="${color}" stroke-width="3"/>
    <rect x="${x - 11}" y="${top}" width="22" height="${Math.max(3, Math.abs(close - open))}" rx="1" fill="${color}"/>`;
}

const illustrations = {
  inside: () => candle(75, 35, 98, 20, 115) + candle(145, 80, 62, 48, 101),
  outside: () => candle(75, 62, 82, 50, 95) + candle(145, 102, 39, 20, 120),
  hammer: () => candle(110, 53, 43, 38, 118),
  inverted: () => candle(110, 86, 75, 18, 91),
  bull: () => candle(110, 110, 25, 23, 112),
  bear: () => candle(110, 25, 110, 23, 112),
  engulfBull: () => candle(75, 43, 88, 30, 94) + candle(145, 100, 30, 22, 111),
  engulfBear: () => candle(75, 88, 43, 30, 98) + candle(145, 30, 100, 21, 112),
  doji: () => candle(110, 66, 66, 20, 112),
  dragonfly: () => candle(110, 35, 35, 32, 113),
  gravestone: () => candle(110, 105, 105, 20, 108),
  doubleBottom: () => '<path d="M20 30 L55 105 L85 53 L125 105 L155 53 L200 20" fill="none" stroke="#36c99a" stroke-width="4"/><path d="M20 53 H200" stroke="#aeb4bf" stroke-dasharray="6 5"/>',
  doubleTop: () => '<path d="M20 110 L55 30 L85 80 L125 30 L155 80 L200 115" fill="none" stroke="#f26872" stroke-width="4"/><path d="M20 80 H200" stroke="#aeb4bf" stroke-dasharray="6 5"/>',
  structureUp: () => '<path d="M20 62 H200" stroke="#aeb4bf" stroke-dasharray="6 5"/><path d="M20 110 L48 78 L72 94 L104 62 L129 79 L160 43 L199 20" fill="none" stroke="#36c99a" stroke-width="4"/>',
  structureDown: () => '<path d="M20 68 H200" stroke="#aeb4bf" stroke-dasharray="6 5"/><path d="M20 20 L48 50 L72 34 L104 68 L129 51 L160 89 L199 112" fill="none" stroke="#f26872" stroke-width="4"/>',
  fakeout: () => '<path d="M20 62 H200" stroke="#aeb4bf" stroke-dasharray="6 5"/><path d="M20 108 L65 82 L95 98 L140 35 L162 75 L200 95" fill="none" stroke="#f4f6f9" stroke-width="4"/>',
};

const explanations = {
  "Inside Bar": ["inside", "Zakres drugiej świecy mieści się wewnątrz poprzedniej: rynek chwilowo się konsoliduje.", "Potwierdzeniem jest zamknięcie poza zakresem świecy macierzystej; kierunek wybicia wskazuje możliwą kontynuację."],
  "Outside Bar": ["outside", "Druga świeca obejmuje cały zakres poprzedniej, co pokazuje wzrost zmienności.", "Znaczenie zależy od kierunku zamknięcia i wybicia, a nie od samego poszerzenia zakresu."],
  "Młot / Wisielec": ["hammer", "Mały korpus i długi dolny cień pokazują odrzucenie niższych cen.", "Po spadkach młot wymaga potwierdzenia wzrostowego; po wzrostach wisielec wymaga potwierdzenia spadkowego."],
  "Odwrócony młot / Spadająca gwiazda": ["inverted", "Długi górny cień pokazuje odrzucenie wyższych cen.", "Po spadkach odwrócony młot wymaga wybicia w górę; po wzrostach spadająca gwiazda — potwierdzenia spadku."],
  "Marubozu bycze": ["bull", "Duży wzrostowy korpus bez istotnych cieni wskazuje przewagę kupujących podczas sesji.", "Utrzymanie wybitego poziomu w kolejnych sesjach wspiera interpretację kontynuacji."],
  "Marubozu niedźwiedzie": ["bear", "Duży spadkowy korpus bez istotnych cieni wskazuje przewagę sprzedających podczas sesji.", "Utrzymanie ceny poniżej wybitego poziomu wspiera interpretację kontynuacji spadku."],
  "Objęcie hossy": ["engulfBull", "Wzrostowy korpus obejmuje poprzedni korpus spadkowy, sygnalizując zmianę równowagi sił.", "Po spadkach zamknięcie powyżej maksimum układu może potwierdzić próbę odwrócenia."],
  "Objęcie bessy": ["engulfBear", "Spadkowy korpus obejmuje poprzedni korpus wzrostowy, sygnalizując przewagę podaży.", "Po wzrostach zamknięcie poniżej minimum układu może potwierdzić próbę odwrócenia."],
  "Doji": ["doji", "Otwarcie i zamknięcie są blisko siebie: żadna strona nie utrzymała przewagi.", "Dopiero wybicie zakresu i kontekst trendu pomagają ocenić kierunek."],
  "Dragonfly Doji": ["dragonfly", "Otwarcie i zamknięcie są blisko maksimum, a długi dolny cień pokazuje odrzucenie spadku.", "Wybicie maksimum może potwierdzić presję kupujących, zwłaszcza po spadkach."],
  "Gravestone Doji": ["gravestone", "Otwarcie i zamknięcie są blisko minimum, a długi górny cień pokazuje odrzucenie wzrostu.", "Wybicie minimum może potwierdzić presję sprzedających, zwłaszcza po wzrostach."],
  "Pin Bar": ["hammer", "Mały korpus i długi cień pokazują odrzucenie ceny w kierunku cienia.", "Wybicie przeciwnego końca świecy może potwierdzić odrzucenie poziomu."],
  "Podwójne dno": ["doubleBottom", "Dwa podobne minima sugerują, że podaż dwukrotnie nie utrzymała niższych cen.", "Formację potwierdza zamknięcie powyżej linii szyi między minimami."],
  "Podwójny szczyt": ["doubleTop", "Dwa podobne maksima sugerują, że popyt dwukrotnie nie utrzymał wyższych cen.", "Formację potwierdza zamknięcie poniżej linii szyi między maksimami."],
  "BOS": ["structure", "Break of Structure to wybicie potwierdzonego ekstremum zgodnie z dotychczasową strukturą.", "Zamknięcie za poziomem wspiera scenariusz kontynuacji, ale możliwe jest fałszywe wybicie."],
  "CHoCH": ["structure", "Change of Character to wybicie ekstremum przeciw wcześniejszemu kierunkowi struktury.", "Kolejny zwrot i obrona wybitego poziomu mogą potwierdzić zmianę charakteru trendu."],
  "Break Resistance": ["structureUp", "Zamknięcie ponad wcześniejszym szczytem przełamuje opór.", "Utrzymanie ceny nad poziomem lub udany retest wspiera interpretację wybicia."],
  "Break Below Support": ["structureDown", "Zamknięcie poniżej wcześniejszego dołka przełamuje wsparcie.", "Utrzymanie ceny pod poziomem lub nieudany retest wspiera interpretację wybicia w dół."],
  "Fakeout / Sweep": ["fakeout", "Cena chwilowo przekracza poziom, ale zamyka się po jego poprzedniej stronie.", "Powrót do zakresu może wskazywać pułapkę; potrzebne jest potwierdzenie kolejnej świecy."],
  "Reclaim": ["structure", "Cena wraca przez wcześniej przełamany poziom.", "Utrzymanie odzyskanego poziomu może wskazywać niepowodzenie poprzedniego wybicia."],
};

export function getPatternExplanation(name, direction) {
  const entry = explanations[name];
  if (!entry) return null;
  const [kind, description, confirmation] = entry;
  const illustration = kind === "structure" ? (direction === "down" ? "structureDown" : "structureUp") : kind;
  return {
    description,
    confirmation,
    svg: `<svg viewBox="0 0 220 140" role="img" aria-label="Schemat: ${name}">
      <rect x="1" y="1" width="218" height="138" rx="8" fill="#101216" stroke="#343a46"/>
      ${illustrations[illustration]()}
    </svg>`,
  };
}
