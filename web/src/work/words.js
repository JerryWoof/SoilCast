// The cards only inform: what is and is not suitable, and the fact behind it. The rules also write
// advice, instructions and what they could not see; none of that is shown. The state of a job never
// changes here, only the words around it.

// sentence (or a pattern) -> the fact in it
const FACTS = [
  [/^Bota se boří, auto by uvázlo\.$/, 'Auto by uvázlo.'],
  [/^Bota se neboří, .*$/, 'Půda auto unese.'],
  [/^Po štěrku to půjde, .*$/, 'Po štěrku to půjde.'],
  [/^(Bude až [^,:]+ °C): .*$/, '$1.'],
  [/^(Bude horko), .*$/, '$1.'],
  [/^(Bude mrznout), .*$/, '$1.'],
  [/^(Bude pod [−-]?\d+ °C), plast křehne\..*$/, '$1, plast křehne.'],
  [/^(Bude pod [−-]?\d+ °C), .*$/, '$1.'],
  [/^S rámem zacházejte.*$/, ''],
  [/^(Dno může být pod vodou), .*$/, '$1.'],
  [/^(Dno vychází do skály), .*$/, '$1.'],
  [/^(Déšť je na hraně), .*$/, 'Může zapršet.'],
  [/^(Jen od [^:]+ h\. Jindy: [^,]+), práci ve výšce přerušte\.$/, '$1.'],
  [/^Jen po zpevněné cestě, .*$/, 'Mimo zpevněnou cestu je půda rozmočená.'],
  [/^Kolem nuly hrozí zamrznutí hadic, .*$/, 'Hrozí zamrznutí hadic.'],
  [/^(Krytí pod \d+ cm): počítejte, že potrubí zamrzne\.$/, '$1: potrubí zamrzne.'],
  [/^Kvůli bouřce .*$/, 'Může přijít bouřka.'],
  [/^Kvůli mrazu založte (.+) pod upraveným terénem\.$/, 'Nezámrzná hloubka je $1.'],
  [/^V jílu založte aspoň (.+) hluboko\.$/, 'V jílu je nezámrzná hloubka aspoň $1.'],
  [/^Kvůli otřesům .*$/, 'Stěny ohrožují otřesy.'],
  [/^(Leží \d+ cm sněhu), .*$/, '$1.'],
  [/^Mapa hlásí vodu výš než vaše sonda, .*$/, 'Mapa tu ukazuje vodu výš než vaše sonda.'],
  [/^(Mapa tu hlásí jíl nebo spraš), .*$/, '$1.'],
  [/^(Materiál bude studený), .*$/, '$1.'],
  [/^(Na tak těžký stroj je půda moc měkká), .*$/, '$1.'],
  [/^(Pásy tlačí na zem moc), .*$/, '$1.'],
  [/^(Na jeřábu a břemeni může být led), .*$/, '$1.'],
  [/^(Na povrchu je zmrzlá kůrka), .*$/, '$1.'],
  [/^Vazač a jeřábník .*$/, ''],
  [/^(Mráz nehrozí), .*$/, '$1.'],
  [/^Má být sucho, ale víme to z jediné předpovědi\.$/, 'Podle jedné předpovědi má být sucho.'],
  [/^(Na tuhle noc vychází asi [^,]+ °C), .*$/, '$1.'],
  [/^(Než beton ztuhne, může pršet)\..*$/, '$1.'],
  [/^Nárazy větru vycházejí pod limitem\.$/, 'Vítr je pod limitem.'],
  [/^(Po práci má pršet), .*$/, '$1.'],
  [/^(Povrch může popraskat|Povrch rychle vysychá), .*$/, '$1.'],
  [/^Pro noční mráz .*$/, 'V noci může mrznout.'],
  [/^Prudký déšť, .*$/, 'Čeká se prudký déšť.'],
  [/^Předpověď končí dřív, než beton ztvrdne\.$/, ''],
  [/^Při stejném počasí by zmrzl, .*$/, 'Při stejném počasí by beton zmrzl.'],
  [/^Předpověď (skončí|po hodinách skončí)[^.]*ztvr[^.]*\.$/, ''],
  [/^Rosný bod po práci\.$/, 'Po práci se povrch orosí.'],
  [/^Ručně kopaný výkop hlubší než (.+) musí mít pažení nebo svah\.$/, 'Od hloubky $1 je nutné pažení nebo svah.'],
  [/^Strojně kopaný výkop s lidmi uvnitř musí mít nad (.+) pažení nebo svah\.$/, 'S lidmi uvnitř je nad $1 nutné pažení nebo svah.'],
  [/^(S běžným cementem to vyjde, s pomalým zmrzne)\.$/, '$1.'],
  [/^Svah výkopu tu musí spočítat geotechnik\.$/, 'Svah tu vyžaduje výpočet geotechnika.'],
  [/^(Tahle malta je jen na založení první vrstvy)\.$/, '$1.'],
  [/^Další vrstvy zděte .*$/, ''],
  [/^(V noci bylo pod [−-]?\d+ °C), .*$/, '$1.'],
  [/^(Přes den má pršet, až \d+(?:,\d+)? mm za hodinu), .*$/, '$1.'],
  [/^(Ve výkopu stojí voda), .*$/, '$1.'],
  [/^(Vlhkost zeminy je na hraně), .*$/, '$1.'],
  [/^Vítr má v nárazech ([\d,.]+) m\/s, volné role .*$/, 'Nárazy větru $1 m/s.'],
  [/^(Vítr má v nárazech přes [\d,.]+ m\/s), .*$/, '$1.'],
  [/^Z bednění a výztuže .*$/, 'Na bednění a výztuži je sníh nebo led.'],
  [/^Včera pršelo, .*$|^Zkontrolujte, jestli podklad po včerejšku .*$/, 'Včera pršelo.'],
  [/^Zkontrolujte, že na bednění a výztuži není led\.$/, 'Na výztuži může být led.'],
  [/^(Zem na dně je zmrzlá), .*$/, '$1.'],
  [/^(Zasypaná jáma zadrží dešťovou vodu), .*$/, '$1.'],
  [/^Je tu niva, rašelina nebo neznámé podloží, .*$/, 'Je tu niva nebo rašelina, čekejte vodu.'],
  [/^Podloží vodu špatně propouští nebo ho mapa nezná\.$/, 'Podloží vodu špatně propouští.'],
  [/^Neznamená to, že tu voda není\.$/, 'Podzemní voda tu může být.'],
  [/^Geologická mapa tu hlásí písek nebo štěrk .*$/, 'Geologická mapa tu hlásí písek nebo štěrk.'],
  [/^Zem není zmrzlá a skálu .*$/, 'Zem není zmrzlá.'],
  [/^Půda je nad polní kapacitou, .*$/, 'Půda je přemokřená.'],
  [/^Dosypte ho\.$/, ''],
];

// what is left of a sentence that tells the visitor what to do, or what is not known
export const ADVICE = /(?<!\p{L})(?!Zadejte(?!\p{L}))\p{L}*(ejte|ujte|ajte|ijte|ojte|yjte|jte|ěte|ete|ďte|ňte|řte|šte|žte|čte|zte|ste|pte|mte|vte|rte|lte)(?!\p{L})/iu;
export const GAP = /nezn[aáeě]|nevíme|neumíme|nenačít|zatím|neuvádí|nevidí|nehlásí|nerozliší|nesedí|nepřesn|neposuz|neověř|neukazuj|neurčí|nehodnot|nehlídá|jediné předpově[^.]*ale|chybí|mapa[^.]* nemá|posoudit nejde|nejde posoudit|neobsahuje|nemodeluje|našich dat|nevyloučíme|jistota je|nenačetl|předpověď nemá|nesahá/i;
const NOT_FACT = /^(Sklep|Nádrž|Bazén):|^Teplota platí pro okolí|^Radí to článek|^Zelenou zatím|^Zmrzlá zemina nesmí|^Tenkou zeď|^Od října do dubna|^Mokrou nebo sypkou|^Zem pod opěrami|^Šanci mrazu|^Promrznutí nebo sníh|^Ve čtverci je voda|^Půdní mapa je tu málo/;

function sentence(s) {
  const rule = FACTS.find(([re]) => re.test(s));
  if (rule) return s.replace(rule[0], rule[1]);
  return ADVICE.test(s) || GAP.test(s) || NOT_FACT.test(s) ? '' : s;
}

/** The facts of a text, sentence by sentence. */
export function known(text) {
  return String(text ?? '')
    .split(/(?<=\.)\s+(?=\p{Lu})/u)
    .map(sentence)
    .filter(Boolean)
    .join(' ');
}
