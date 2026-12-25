// "With precautions" must say which. Each reason of the rules names one short measure; the cards
// list them next to the facts. No instructions on how to build: a few words on what it takes.

// every measure with a short why, in plain words
const M = {
  folie: ['Mít po ruce fólii na zakrytí', 'Déšť nebo vysychání poškodí čerstvý povrch.'],
  zakryti: ['Mít připravené zakrytí', 'Déšť je blízko meze, která práci vadí.'],
  poPraci: ['Po práci zakrýt', 'Po práci má pršet a čerstvé spáry by se vyplavily.'],
  plachta: ['Pracovat pod plachtou', 'Přes den má pršet.'],
  prudky: ['Počítat se zdržením', 'Prudký déšť práci na čas zastaví.'],
  bezDeste: ['Pracovat jen mimo déšť', 'Mokrý materiál se nedá dobře zpracovat.'],
  slabyDest: ['Počítat se slabým deštěm', 'Povrch může být mokrý a kluzký.'],
  hodiny: ['Pracovat jen od $1 do $2 h', 'Mimo tyto hodiny nejsou podmínky v mezích.'],
  rano: ['Začít ráno a beton zakrýt', 'V horku beton rychle vysychá a praská.'],
  vlhcit: ['Čerstvou vrstvu vlhčit a zakrýt', 'V horku rychle vyschne a popraská.'],
  pauzy: ['Dělat přestávky a pít', 'Horko zatěžuje lidi, hlavně ve výšce.'],
  horko: ['Vyhnout se nejteplejším hodinám', 'Teplota se blíží horní mezi materiálu.'],
  hutnit: ['Každou vrstvu hned zhutnit', 'Zmrzlá zemina už zhutnit nejde.'],
  betonTeply: ['Objednat beton aspoň $1 °C teplý', 'Studený beton tvrdne pomalu a může zmrznout.'],
  nocniMraz: ['Hlídat noční mráz', 'Čerstvá práce nesmí prochladnout, podle potřeby ji zakrýt nebo zateplit.'],
  stan: ['Jen ve vytápěném stanu', 'Venku by beton zmrzl.'],
  vysychani: ['Zakrýt povrch', 'Bez zakrytí povrch vyschne a popraská.'],
  teplyMaterial: ['Materiál mít předem v teple', 'Studený materiál se hůř zpracuje a špatně drží.'],
  ram: ['S rámem zacházet opatrně', 'V chladu plast křehne; ostění musí být bez jinovatky.'],
  prvniVrstva: ['Touto maltou jen první vrstvu', 'Na další vrstvy tato malta není.'],
  vzeprit: ['Zeď vzepřít', 'Čerstvou zeď může vítr převrátit.'],
  pritizit: ['Volné role a desky přitížit', 'Vítr je může odnést.'],
  vjezd: ['Zpevnit vjezd, například štěrkem', 'V měkké půdě auto uvázne.'],
  cesta: ['Jezdit jen po zpevněné cestě', 'Půda vedle cesty je rozmočená.'],
  trasa: ['Projít celou trasu aut', 'Na některém místě může být půda měkčí.'],
  hadice: ['Domluvit se se strojníkem čerpadla', 'Kolem nuly mohou zamrznout hadice.'],
  videt: ['Vazač a jeřábník na sebe vidí, nebo mají vysílačky', 'V mlze se nedá spolehnout na znamení.'],
  snih: ['Zkontrolovat a odklidit sníh', 'Sníh překáží a při tání rozmáčí podklad.'],
  kurka: ['Odstranit zmrzlou kůrku', 'Zmrzlá zemina nepatří pod stavbu ani do násypu.'],
  bedneni: ['Odklidit sníh a led z bednění a výztuže', 'Beton by se s výztuží nespojil.'],
  zeminaPodpery: ['Ověřit, že zem pod opěrami unese', 'Na měkké zemi se může stroj naklonit.'],
  cerpadlo: ['Mít čerpadlo na vodu', 'Voda ve výkopu rozbředne dno.'],
  vlhkost: ['Ověřit vlhkost zeminy', 'Rozhoduje, jestli se s ní dá pracovat.'],
  skala: ['Počítat se skálou', 'Kopání bude pomalejší a dražší; upřesní to sonda.'],
  mraz: ['Ověřit, jak hluboko je zem zmrzlá', 'Zmrzlá zem je tvrdá a po rozmrznutí změkne a sedá.'],
  ornice: ['Ornici nejdřív zkusit v ruce', 'Mokrá ornice se shrnováním zničí.'],
  obsyp: ['Do obsypu jen nezmrzlou zeminu', 'Po rozmrznutí by obsyp sedl.'],
  podklad: ['Zkontrolovat, že podklad není rozmočený', 'Na rozbředlý podklad vrstva ani beton nepatří.'],
  led: ['Zkontrolovat námrazu a led', 'Na namrzlém povrchu to klouže a materiál nedrží.'],
  sucho: ['Zkontrolovat, že je povrch suchý', 'Na mokrý podklad materiál nepřilne.'],
  teplotaMat: ['Změřit teplotu materiálu a podkladu', 'Může být studenější než vzduch.'],
  predpovedMraz: ['Sledovat předpověď mrazu', 'Čerstvou práci mráz poškodí.'],
  vitr: ['Sledovat vítr', 'Nárazy mohou na místě překročit mez.'],
  mlha: ['Počítat s horší viditelností', 'Mlha nebo hustý déšť omezí výhled.'],
  bourka: ['Sledovat oblohu a výstrahy ČHMÚ', 'Při bouřce se práce přerušuje.'],
  radar: ['Před prací se podívat na radar', 'Déšť zatím ukazuje jen jedna předpověď.'],
  teplota: ['Hlídat teplotu', 'Je blízko meze, pod kterou práce nejde.'],
  misto: ['Prohlédnout místo', 'Půda může být na místě jiná než na mapě.'],
};

// [pattern of a reason, measure, weight: 2 something to do, 1 something to check, 0 only when nothing else]
const TABLE = [
  [/fólii|Než beton ztuhne, může pršet|Kvůli bouřce/, 'folie', 2],
  [/Déšť je na hraně|mějte připravené zakrytí/, 'zakryti', 2],
  [/Po práci má pršet/, 'poPraci', 2],
  [/pracujte jen pod plachtou/, 'plachta', 2],
  [/Prudký déšť|jak prudce bude pršet/, 'prudky', 2],
  [/Jen v hodinách, kdy neprší/, 'bezDeste', 2],
  [/Má slabě pršet/, 'slabyDest', 2],
  [/^Jen od (\d+) do (\d+) h/, 'hodiny', 2],
  [/^Bude až .*začněte ráno/, 'rano', 2],
  [/Bude horko, čerstvou/, 'vlhcit', 2],
  [/Bude horko/, 'pauzy', 2],
  [/horní hranici/, 'horko', 2],
  [/každou vrstvu hned zhutněte/, 'hutnit', 2],
  [/beton teplý aspoň (\d+) °C/, 'betonTeply', 2],
  [/Zmrzlá zemina nesmí/, 'obsyp', 2],
  [/izolaci|zeď raději zateplete|hlídejte mráz|V noci po práci|Po práci může teplota|noční mráz|v noci klesne pod|těsně před ztvrdnutím/i, 'nocniMraz', 2],
  [/vytápěným stanem/, 'stan', 2],
  [/Mráz nehrozí, povrch ale/, 'vysychani', 2],
  [/Povrch (může popraskat|rychle vysychá)/, 'folie', 2],
  [/Materiál bude studený|Studený materiál|Materiál chce aspoň/, 'teplyMaterial', 2],
  [/plast křehne/, 'ram', 2],
  [/založení první vrstvy/, 'prvniVrstva', 2],
  [/zeď musí být vzepřená|Tenkou zeď/, 'vzeprit', 2],
  [/volné role a desky/, 'pritizit', 2],
  [/Po štěrku|zpevněte vjezd/, 'vjezd', 2],
  [/Jen po zpevněné cestě/, 'cesta', 2],
  [/Bota se neboří|Půda pod štěrkem/, 'trasa', 2],
  [/zamrznutí hadic/, 'hadice', 2],
  [/Vazač a jeřábník/, 'videt', 2],
  [/Z bednění a výztuže/, 'bedneni', 2],
  [/Leží .* sněhu|včerejší sníh|údaj o sněhu/, 'snih', 2],
  [/zmrzlá kůrka/, 'kurka', 2],
  [/na čem stroj stojí|opěry mohou zajet|unese zem pod opěrami|Zem pod opěrami/, 'zeminaPodpery', 1],
  [/připravte čerpadlo|voda může být blízko/, 'cerpadlo', 2],
  [/Vlhkost zeminy|vlhkost půdy/, 'vlhkost', 2],
  [/cenu dohodněte|Skála je|Dno vychází do skály/, 'skala', 1],
  [/promrzla|promrznut|Zem je promrzlá|zmrzlá vrstva/i, 'mraz', 1],
  [/Ornice je na hraně/, 'ornice', 1],
  [/podklad po včerejšku|Včera pršelo|déšť minulých dnů(?!.*Podklad)|déšť od chvíle|Půda je nad polní kapacitou|Zem na dně je nasáklá|prohlédněte dno/i, 'podklad', 1],
  [/povrch suchý|Podklad musí být suchý/i, 'sucho', 1],
  [/(?<!\p{L})led(u|em)?(?!\p{L})|námraz/iu, 'led', 1],
  [/Teplotu (cihel|podkladu)/, 'teplotaMat', 1],
  [/do 24 hodin po pokládce|mráz v příštím týdnu/i, 'predpovedMraz', 1],
  [/Vítr|vítr|větru/, 'vitr', 1],
  [/bouřk|upozornění ČHMÚ/i, 'bourka', 1],
  [/mlha|hustý déšť/, 'mlha', 1],
  [/jediné předpovědi|ověřte radar/, 'radar', 1],
  [/bez výhrad až od|těsně u hranice|Bude jen|Bude mrznout|blízko meze|Teplota platí pro okolí/, 'teplota', 1],
  [/kamení|jílu|mapa|čtverci|Před prací prohlédněte/i, 'misto', 0],
];

/** The measures of one day, the things to do first; each a name and a short why. */
export function measures(day) {
  const found = new Map();
  for (const said of [day.duvod, ...(day.duvody ?? [])].filter(Boolean)) {
    for (const [re, key, weight] of TABLE) {
      const m = re.exec(said);
      if (!m) continue;
      const [name, why] = M[key].map((x) => x.replace(/\$(\d)/g, (_, i) => m[i]));
      found.set(name, { name, why, weight });
      break;
    }
  }
  const list = [...found.values()].sort((a, b) => b.weight - a.weight);
  const useful = list.filter((x) => x.weight > 0);
  return (useful.length ? useful : list).map(({ name, why }) => ({ name, why }));
}
