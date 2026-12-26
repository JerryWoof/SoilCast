// What the visitor came to do decides which construction cards are shown.
// Activities go in the order of building. `main` jobs decide whether it can be done, `related`
// ones are worth a look; a job may belong to several (a lorry matters for concrete and gravel).

const tile = (main, related = []) => ({ main, related });
export const TILES = {
  vykop: tile(['sz-vstup-do-vykopu', 'sz-kopani-mraz-skala', 'sz-skryvka-ornice'], ['sz-pasovy-stroj', 'sz-nasyp-hutneni', 'sz-stabilizace-zeminy', 'misto-zaklady', 'misto-puda-podlozi', 'misto-voda']),
  // concreting itself decides: with it impossible there is no concreting, whatever the trench says
  beton: { ...tile(['beton-betonaz', 'beton-podklad'], ['beton-cerpadlo', 'sz-prijezd-auta', 'sz-zakladova-spara', 'sz-zazimovani']), lead: true },
  zdeni: tile(['zdeni'], ['zed-nedozdena', 'vysky', 'jerab-vitr']),
  strecha: tile(['strecha', 'vysky'], ['jerab-vitr', 'sz-prijezd-auta']),
  fasada: tile(['fasada', 'okna'], ['vysky', 'nater']),
  obklady: tile(['terasa', 'nater'], ['fasada', 'vysky']),
  dlazba: tile(['zpevnene-plochy', 'zpevnene-dlazba'], ['sz-nasyp-hutneni', 'sz-stabilizace-zeminy', 'sz-prijezd-auta', 'povrch-tani-blato']),
  doprava: tile(['sz-prijezd-auta', 'povrch-tani-blato', 'jerab-vitr'], ['sz-pasovy-stroj', 'beton-cerpadlo']),
  site: tile(['site-v-chladu', 'mraz-u-potrubi'], ['sz-kopani-mraz-skala', 'sz-vstup-do-vykopu', 'misto-vsak']),
};
// a related job that stops the whole activity when it cannot be done
const BLOCKERS = new Set(['beton-cerpadlo', 'sz-prijezd-auta', 'jerab-vitr']);

/** The cards of one activity, in its order. */
export function cardsOf(cards, key) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const list = (ids) => ids.filter((id) => byId.has(id)).map((id) => byId.get(id));
  return { main: list(TILES[key].main), related: list(TILES[key].related) };
}

/** Activities that have at least one main card. */
export const offered = (cards) => Object.keys(TILES).filter((key) => cardsOf(cards, key).main.length);

const statusOn = (card, date) => (card.days ? (card.days[date]?.status ?? 'none') : card.status);

/**
 * One activity on one day, never better than its main cards:
 * {status: bad|part|none|border|ok|map, blocker: title of a related job that stops it}.
 */
export function verdictOf(cards, key, date) {
  const { main, related } = cardsOf(cards, key);
  const dated = main.filter((c) => c.days || c.ask || c.off); // map cards have no days at all
  const all = dated.map((c) => statusOn(c, date));
  const bad = all.filter((x) => x === 'bad').length;
  const status = !all.length ? 'map' : bad ? (bad === all.length || (TILES[key].lead && dated[0].id === TILES[key].main[0] && all[0] === 'bad') ? 'bad' : 'part') : all.includes('none') ? 'none' : all.includes('border') ? 'border' : 'ok';
  const blocker = status !== 'bad' && related.find((c) => BLOCKERS.has(c.id) && statusOn(c, date) === 'bad')?.title || null;
  return { status, blocker };
}

/** The last later date about which the activity is known, or null. */
export function knownUntil(cards, key, dates, from) {
  return dates.slice(from + 1).findLast((date) => verdictOf(cards, key, date).status !== 'none') ?? null;
}

/** The first later date on which every main job can be done, or null. */
export function nextDate(cards, key, dates, from) {
  return dates.slice(from + 1).find((date) => ['ok', 'border'].includes(verdictOf(cards, key, date).status)) ?? null;
}

/**
 * The plot in a few values, taken from the facts of the map cards; a value not known is absent.
 * What else a map card says stands under the value it belongs to (`notes`).
 */
export function plotFacts(cards) {
  const said = (id) => {
    const c = cards.find((x) => x.id === id);
    return c ? [c.verdict, ...(c.why ?? [])].filter(Boolean) : [];
  };
  const out = { water: null, frost: null, clayFrost: null, soak: null, notes: { water: [], frost: [], soak: [] } };
  for (const s of said('misto-zaklady')) {
    const all = /^Nezámrzná hloubka je (.+)\.$/.exec(s);
    const clay = /^V jílu je nezámrzná hloubka aspoň (.+)\.$/.exec(s);
    if (all) out.frost = all[1];
    else if (clay) out.clayFrost = clay[1];
    else out.notes.frost.push(s);
  }
  for (const s of said('misto-voda')) {
    if (s === 'Podzemní voda tu může být.') out.water = 'může tu být';
    // "the bottom" means nothing outside a trench card
    else out.notes.water.push(s === 'Dno může být pod vodou.' ? 'Výkop tu může zaplavit voda.' : s);
  }
  for (const s of said('misto-vsak')) {
    const m = /^(?:Dešťovka se tu (nejspíš vsákne|spíš nevsákne)|Vsáknutí dešťovky je tu (nejisté))\.$/.exec(s);
    if (m) out.soak = { 'nejspíš vsákne': 'nejspíš půjde', 'spíš nevsákne': 'spíš nepůjde' }[m[1]] ?? m[2];
    else out.notes.soak.push(s);
  }
  for (const k of Object.keys(out.notes)) out.notes[k] = [...new Set(out.notes[k])];
  return out;
}
