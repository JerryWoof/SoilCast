import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadProvoz, switchOff, OFF_TEXT } from './work/provoz.js';
import { pickRegime } from './regime.js';
import { createInputs } from './work/inputs.js';
import { withDefaults, DEFAULTS } from './work/defaults.js';
import { demoClock, usableForecast, usableOutlook, decodeTile, tileOf, loadWeather } from './work/weather.js';
import { toSoil } from './work/soil.js';
import { jobCards, airOfDay, hourlyUntil, reasons } from './work/view.js';
import { measures } from './work/measures.js';
import { TILES, nextDate, plotFacts, verdictOf } from './work/pick.js';
import { known, GAP, ADVICE } from './work/words.js';
import { computeWork, loadRules } from './work/compute.js';

// The rules are private and not in this repository: the tests that need them run where a built copy is
// (KARTY=<file>, or the preview data of scripts/copy-stavba-data.mjs) and are reported as skipped elsewhere.
const RULES = process.env.KARTY ? pathToFileURL(process.env.KARTY) : new URL('../public/data/stavba/karty.js', import.meta.url);
const rules = existsSync(RULES) ? (await import(RULES)).default : null;
const needsRules = { skip: !rules && 'no rules here (private engine repository)' };

test('regime: URL beats the saved choice, default is agriculture', () => {
  assert.equal(pickRegime('s', 'z'), 's');
  assert.equal(pickRegime(undefined, 's'), 's');
  assert.equal(pickRegime(undefined, null), 'z');
});

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

test('answers are remembered, shared between jobs and dropped at another place', needsRules, () => {
  const inputs = createInputs(memory());
  const jobs = rules.seznam('stavebnictvi');
  inputs.check(49, 16, '2026-12-24');
  inputs.set(jobs, 'sz-kopani-mraz-skala', 'hloubka_vykopu', 1.5, '2026-12-24');
  assert.equal(inputs.values['sz-vstup-do-vykopu'].hloubka_vykopu, 1.5);
  assert.deepEqual(inputs.check(49.00001, 16, '2026-12-24'), []);
  assert.deepEqual(inputs.check(50, 15, '2026-12-24'), ['place']);
  assert.equal(inputs.values['sz-vstup-do-vykopu'].hloubka_vykopu, undefined);
});

test('old or missing hourly weather is not used', async () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  assert.ok(usableForecast([{ at: '2026-12-23T18:00:00Z' }], now));
  assert.equal(usableForecast([{ at: '2026-12-22T18:00:00Z' }], now), null);
  assert.equal(usableOutlook({ run: '2026-12-21T00:00:00Z' }, now), null);
  const missing = await loadWeather('/', 49, 16, async () => ({ ok: false, status: 404 }));
  assert.deepEqual(missing, { forecast: null, past: null, outlook: null, rules: null });
  await assert.rejects(loadRules('/', missing.rules)); // no published rules = an error, never an empty list of jobs
  const meta = { run: '2026-12-23T18:00:00Z', hours: 1, tile: 2, fields: { tmin: 10 }, nodata: -32768, lat0: 51, lon0: 12, dlat: 1, dlon: 1, ny: 4, nx: 4 };
  assert.deepEqual(decodeTile(Int16Array.from([15, -32768, 0, 1]).buffer, meta, 1)[0].tmin, null);
  assert.deepEqual(tileOf(meta, 48, 15), { file: '1_1.bin.gz', index: 3 });
  assert.equal(tileOf(meta, 40, 15), null);
});

test('the hours before the run come from their own tile and end where the run starts', async () => {
  const meta = { run: '2026-12-24T00:00:00Z', dir: 'd', hours: 1, past: 2, tile: 1, fields: { tmin: 10 }, nodata: -32768, lat0: 49, lon0: 16, dlat: 1, dlon: 1, ny: 1, nx: 1 };
  const bytes = (v) => ({ ok: true, arrayBuffer: async () => Int16Array.from(v).buffer });
  const got = await loadWeather('/', 49, 16, async (url) => (url.includes('meta.json') ? { ok: true, json: async () => meta } : url.includes('p_0_0') ? bytes([-20, -32768]) : url.includes('0_0') ? bytes([30]) : { ok: false }));
  assert.deepEqual(got.past, [{ at: '2026-12-23T22:00:00.000Z', tmin: -2 }, { at: '2026-12-23T23:00:00.000Z', tmin: null }]);
  assert.deepEqual(got.forecast, [{ at: '2026-12-24T00:00:00.000Z', tmin: 3 }]);
});

// a flat, dry, warm-looking field with no hourly weather at all
function soil() {
  const days = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'];
  const s = (v) => days.map(() => v);
  const format = {
    static: [{ name: 'land' }, { name: 'cover' }, { name: 'texture' }, { name: 'fc10' }, { name: 'awc10' }, { name: 'clay', components: ['0-5', '5-15'] }],
    daily: [{ name: 'vvk' }, { name: 'precip' }],
  };
  const cell = { static: { land: 1, cover: 0, texture: 4, fc10: 35, awc10: 17, clay: [20, 22] }, daily: { vvk: { '0-10': s(30) }, precip: { mm: s(0) } } };
  return toSoil(cell, { days, analysis_time: '2026-12-24T06:00:00Z', blocks: { format } });
}

const defsOf = () => Object.fromEntries(rules.seznam('stavebnictvi').map((k) => [k.id, k]));
const run = (predpoved, volby = {}) => rules.spocti({ rezim: 'stavebnictvi', puda: soil(), predpoved, ec: null, minulost: null, lat: 49, lon: 16, ted: '2026-12-24T09:00:00Z', volby });
const hours = (from, n, extra = {}) => Array.from({ length: n }, (_, h) => ({ at: new Date(Date.parse(from) + h * 36e5).toISOString(), tmin: 8, tmax: 9, wind: 2, gust: 5, rh: 70, spread: 4, ts: 8, rain: 0, snow: 0, flash: 0, vis: 20000, ...extra }));
const cardsOf = (result, day = '2026-12-24') => jobCards({ result, defs: defsOf(), day, values: {}, bad: {} });
const words = (c) => [c.verdict, ...c.why].join(' ');

test('without hourly weather or with little of it no card turns green', needsRules, () => {
  for (const result of [run(null), run(hours('2026-12-24T00:00:00Z', 6))]) {
    for (const day of result.dny) for (const c of cardsOf(result, day)) assert.notEqual(c.status, 'ok', `${c.id} ${day}`);
  }
});

test('the cards say what is known, never what is not', needsRules, () => {
  const full = hours('2026-12-24T00:00:00Z', 72);
  const scenes = [run(null), run(full), run(hours('2026-12-24T00:00:00Z', 72, { tmin: -8, tmax: -2, gust: 16, rain: 2, rh: 96, spread: 0.5 })), run(full, { 'sz-kopani-mraz-skala': { hloubka_vykopu: 3 }, 'jerab-vitr': { limit: 14, vyska: 30 } })];
  let seen = 0;
  for (const result of scenes) {
    for (const day of result.dny) {
      for (const c of cardsOf(result, day)) {
        seen++;
        assert.ok(!GAP.test(words(c)) && (c.ask || !ADVICE.test(words(c))), `${c.id}: ${words(c)}`);
        assert.ok(!/výstrah|bezpečné|povolen[oý]/i.test(`${c.text} ${c.verdict}`), c.id);
        assert.ok(c.ask || c.verdict || c.days, c.id);
        assert.ok(c.ask || c.status !== 'border' || c.todo.length, c.id); // yellow says what it takes
        assert.ok(c.ask || c.status !== 'none' || c.grey, c.id); // grey says why
      }
    }
  }
  assert.ok(seen > 100);
});

test('a sentence about a gap keeps the action it asks for', () => {
  assert.equal(known('Druh půdy tu mapa nezná přesně.'), '');
  assert.equal(known(undefined), '');
  for (const [said, shown] of [
    ['Bude až 31 °C: začněte ráno a beton hned zakryjte.', 'Bude až 31 °C.'],
    ['Na povrchu je zmrzlá kůrka, nejdřív ji odstraňte.', 'Na povrchu je zmrzlá kůrka.'],
    ['Kvůli mrazu založte 1,1 až 1,25 m pod upraveným terénem.', 'Nezámrzná hloubka je 1,1 až 1,25 m.'],
    ['Má být sucho, ale víme to z jediné předpovědi. Před prací ověřte radar.', 'Podle jedné předpovědi má být sucho.'],
    ['Dno zakryjte rohožemi už večer předem.', ''],
    ['Nekopejte ani sondu, dokud správci nevytyčili sítě.', ''],
    ['V zimě ověřte vlhkost půdy na místě.', ''],
    ['Pod povrchem může být zmrzlá vrstva.', 'Pod povrchem může být zmrzlá vrstva.'],
    ['V noci má být −5 °C nebo méně.', 'V noci má být −5 °C nebo méně.'],
  ]) assert.equal(known(said), shown, said);
});

test('repeated reasons that differ only in numbers are listed once, others stay', () => {
  const day = { duvod: 'Prší.', duvody: ['Vítr 9 m/s v 8 h.', 'Vítr 11 m/s v 9 h.', 'V noci mrzne.', 'Prší.'] };
  assert.deepEqual(reasons(day), ['Prší.', 'Vítr 9 m/s v 8 h.', 'V noci mrzne.']);
});

test('the air tile never takes the extreme of only a part of the day', () => {
  // the Prague day 2026-12-25 is 24 hours from 23 UTC the day before
  const air = (forecast, now) => airOfDay(forecast, '2026-12-25', Date.parse(now));
  assert.deepEqual(air(hours('2026-12-24T23:00:00Z', 24), '2026-12-24T12:00:00Z'), { min: 8, max: 9, gust: 5 });
  assert.equal(air(hours('2026-12-24T23:00:00Z', 20), '2026-12-24T12:00:00Z'), null);
  const holed = hours('2026-12-24T23:00:00Z', 24);
  holed[14].gust = null;
  assert.equal(air(holed, '2026-12-24T12:00:00Z').gust, null);
  // today: hours already past may be missing
  assert.ok(air(hours('2026-12-25T06:00:00Z', 17), '2026-12-25T06:30:00Z'));
  assert.equal(hourlyUntil(hours('2026-12-24T00:00:00Z', 72), '2026-12-25'), null);
  assert.equal(hourlyUntil(hours('2026-12-24T00:00:00Z', 72), '2026-12-28').day, '2026-12-26');
});

test('computeWork: plain data in, plain data out', needsRules, async () => {
  const out = await computeWork({ rules, place: { lat: 49, lon: 16, soil: soil(), weather: { forecast: null, outlook: null } }, values: {}, now: Date.parse('2026-12-24T09:00:00Z') });
  assert.ok(out.result.karty.length && out.jobs.length);
  assert.deepEqual(JSON.parse(JSON.stringify(out.jobs)), out.jobs);
});

test('provoz.json: the shipped file is valid and names only real jobs; a broken one is an error', needsRules, async () => {
  const file = JSON.parse(readFileSync(new URL('../public/provoz.json', import.meta.url), 'utf8'));
  const ids = rules.seznam('stavebnictvi').map((k) => k.id);
  for (const id of Object.keys(file.vypnuto)) assert.ok(ids.includes(id), id);
  const reply = (body) => async () => ({ ok: true, json: async () => body });
  assert.deepEqual(await loadProvoz('/', reply(file)), file.vypnuto);
  await assert.rejects(loadProvoz('/', reply({})));
  await assert.rejects(loadProvoz('/', async () => ({ ok: false, status: 404 })));
});

test('a switched-off job gets no result, the others stay', () => {
  const result = { dny: ['2026-12-24'], karty: [{ id: 'a', nazev: 'A', dny: [{ stav: 'lze' }] }, { id: 'b', nazev: 'B', dny: [{ stav: 'lze' }] }] };
  const out = switchOff(result, { a: '2026-12-24 chybná mez' });
  assert.equal(out.karty[0].nejde_spocitat, OFF_TEXT);
  assert.equal(out.karty[1].nejde_spocitat, undefined);
});

test('a measurement given "N days ago" ages with the calendar', needsRules, () => {
  const storage = memory();
  const inputs = createInputs(storage);
  const jobs = rules.seznam('stavebnictvi');
  inputs.check(49, 16, '2026-12-24');
  inputs.set(jobs, 'misto-voda', 'sonda_dnu', 3, '2026-12-24');
  inputs.check(49, 16, '2027-02-02');
  assert.equal(inputs.values['misto-voda'].sonda_dnu, 43);
  const again = createInputs(storage);
  again.check(49, 16, '2027-02-02');
  assert.equal(again.values['misto-voda'].sonda_dnu, 43);
});

test('only the local demo may stop the clock at its stored forecast', () => {
  const fc = [{ at: '2026-12-24T00:00:00Z' }];
  const later = Date.parse('2026-12-27T00:00:00Z');
  assert.equal(demoClock(fc, later, false), later);
  assert.equal(demoClock(fc, later), later); // tests and the built site are not the dev server
  assert.ok(usableForecast(fc, demoClock(fc, later, true)));
});

test('with the assumed values no card asks for anything, and each says what it assumed', needsRules, () => {
  const values = withDefaults({});
  const result = run(hours('2026-12-24T00:00:00Z', 72), values);
  const cards = jobCards({ result, defs: defsOf(), day: '2026-12-24', values, bad: {} });
  assert.ok(cards.every((c) => !c.ask), cards.filter((c) => c.ask).map((c) => c.id).join());
  for (const id of Object.keys(DEFAULTS)) {
    const card = cards.find((c) => c.id === id);
    // the numbers we filled in are named (choices the rules start from are listed too)
    if (card) assert.ok(card.assumed.filter((a) => /\d/.test(a)).length >= Object.keys(DEFAULTS[id]).length, id);
    for (const key of Object.keys(DEFAULTS[id])) assert.ok(defsOf()[id].volby.some((v) => v.id === key), `${id} ${key}`);
  }
  // the visitor's own value wins
  assert.equal(withDefaults({ 'jerab-vitr': { limit: 20 } })['jerab-vitr'].limit, 20);
  assert.equal(withDefaults({ 'jerab-vitr': { limit: 20 } })['jerab-vitr'].vyska, 20);
});

test('every construction job belongs to an activity', needsRules, () => {
  const ids = new Set(Object.values(TILES).flatMap((x) => [...x.main, ...x.related]));
  assert.deepEqual(Object.values(defsOf()).filter((d) => !ids.has(d.id)).map((d) => d.id), []);
});

test('an activity never looks better than its main jobs', () => {
  const day = (status) => ({ status, text: status });
  const card = (id, a, b) => ({ id, title: id, status: a, days: { d1: day(a), d2: day(b) } });
  const of = (...cards) => verdictOf(cards, 'beton', 'd1');
  assert.equal(of(card('beton-betonaz', 'ok'), card('beton-podklad', 'ok')).status, 'ok');
  assert.equal(of(card('beton-betonaz', 'ok'), card('beton-podklad', 'border')).status, 'border');
  assert.equal(of(card('beton-betonaz', 'ok'), card('beton-podklad', 'none')).status, 'none');
  assert.equal(of(card('beton-betonaz', 'bad'), card('beton-podklad', 'ok')).status, 'bad');
  assert.equal(of(card('beton-betonaz', 'ok'), card('beton-podklad', 'bad')).status, 'part');
  assert.equal(TILES.pozemek, undefined); // the plot is not an activity
  assert.equal(of(card('beton-betonaz', 'bad'), card('beton-podklad', 'bad')).status, 'bad');
  assert.equal(of(card('beton-betonaz', 'ok'), card('beton-cerpadlo', 'bad')).blocker, 'beton-cerpadlo');
  // a job waiting for an answer has no days and keeps the activity uncertain
  assert.equal(of(card('beton-betonaz', 'ok'), { id: 'beton-podklad', status: 'none', days: null, ask: true }).status, 'none');
  assert.equal(nextDate([card('beton-betonaz', 'bad', 'border')], 'beton', ['d1', 'd2'], 0), 'd2');
  assert.equal(nextDate([card('beton-betonaz', 'bad', 'none')], 'beton', ['d1', 'd2'], 0), null);
});

// the panel is not run by these tests: a helper deleted by mistake must not pass them
test('the panel defines every job function it calls', () => {
  const s = readFileSync(new URL('./panel.js', import.meta.url), 'utf8');
  const called = new Set([...s.matchAll(/\b(job[A-Z]\w*|pickJob)\(/g)].map((m) => m[1]));
  for (const name of called) assert.ok(new RegExp(`function ${name}\\(`).test(s), name);
});

test('the plot summary takes its values from the map cards and leaves out what is not known', () => {
  const card = (id, verdict, why = []) => ({ id, verdict, why });
  const none = { water: [], frost: [], soak: [] };
  assert.deepEqual(plotFacts([card('misto-zaklady', 'Nezámrzná hloubka je 1,15 až 1,3 m.'), card('misto-voda', 'Podzemní voda tu může být.'), card('misto-vsak', 'Dešťovka se tu spíš nevsákne.')]), { water: 'může tu být', frost: '1,15 až 1,3 m', clayFrost: null, soak: 'spíš nepůjde', notes: none });
  assert.deepEqual(plotFacts([card('misto-voda', 'Mapa tu hlásí: údolní niva.')]).notes, { ...none, water: ['Mapa tu hlásí: údolní niva.'] });
  assert.equal(plotFacts([card('misto-zaklady', 'V jílu je nezámrzná hloubka aspoň 1,6 m.')]).clayFrost, '1,6 m');
  assert.deepEqual(plotFacts([]), { water: null, frost: null, clayFrost: null, soak: null, notes: none });
});

test('every reason for precautions names its measure and says why', () => {
  const names = (day) => measures(day).map((x) => x.name);
  assert.deepEqual(names({ duvod: 'Než beton ztuhne, může pršet. Mějte připravenou fólii.' }), ['Mít po ruce fólii na zakrytí']);
  assert.deepEqual(names({ duvod: 'Jen od 10 do 14 h. Jindy: podklad může být orosený.' }), ['Pracovat jen od 10 do 14 h']);
  // a map remark gives way to a real measure
  assert.deepEqual(names({ duvod: 'Druh půdy tu mapa nezná přesně.', duvody: ['Po štěrku to půjde, projděte trasu a zpevněte vjezd.'] }), ['Zpevnit vjezd, například štěrkem']);
  assert.deepEqual(names({ duvod: 'Druh půdy tu mapa nezná přesně.' }), ['Prohlédnout místo']);
  // "sledujte" and "posledních" are not ice
  assert.deepEqual(names({ duvod: 'Sledujte mráz v příštím týdnu.' }), ['Sledovat předpověď mrazu']);
  assert.deepEqual(names({ duvod: 'Za posledních 24 hodin bylo jen 2 °C, bez výhrad až od 8 °C.' }), ['Hlídat teplotu']);
  assert.ok(measures({ duvod: 'Nevíme, jestli z noci nezůstal led.' })[0].why.length > 10);
});

test('in English the rules translate every text of a card, inputs included', { skip: !rules }, () => {
  const def = rules.seznam('stavebnictvi').find((k) => k.id === 'beton-betonaz');
  for (const v of def.volby) {
    assert.doesNotMatch(rules.anglicky(v.popis), /[ěščřžůňťď]/i, v.popis);
    for (const o of v.moznosti ?? []) assert.doesNotMatch(rules.anglicky(o.t), /[ěščřžůňťď]/i, o.t);
  }
  assert.equal(rules.anglicky('Jen od 7 do 11 h. Jindy: přes den má sněžit.'), 'Only from 7 to 11 h. Otherwise: snow expected during the day.');
  assert.equal(rules.anglicky('V hloubce 35,9 cm je jen 1,8 °C.'), 'At 35.9 cm depth it is only 1.8 °C.');
});
