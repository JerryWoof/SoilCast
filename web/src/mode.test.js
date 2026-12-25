import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// panel.js imports its stylesheet, which node cannot load
registerHooks({
  load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)),
});

const { resolveMode, linkedView, isExtraLayer, linkedSection, winterMatters, erosionMatters, SIMPLE_LAYER } = await import('./mode.js');
const { initialMode } = await import('./settings.js');
const { renderPanel } = await import('./panel.js');
const { dayLabels } = await import('./manifest.js');

const DAYS = ['2026-07-10', '2026-07-11', '2026-07-12'];
const same = (v) => DAYS.map(() => v);

/** A summer arable cell; `over` replaces daily fields, `stat` static ones. */
function cell(over = {}, stat = {}) {
  return {
    static: { land: 1, cover: 0, elev: 250, texture: 7, awc40: 70, awc100: 180, fc10: 30, awc10: 15, confidence: 1, kr: 3, soil_src: 1, ...stat },
    daily: {
      t: { t2_min: same(12), t2_max: same(25), t5_min: same(14), t5_max: same(22), t10_min: same(15), t10_max: same(20) },
      vvk: { '0-10': same(55), '0-40': same(60), '0-100': same(65) },
      precip: { mm: same(0) },
      ...over,
    },
  };
}

function render(mode, p = cell(), manifest = {}, days = DAYS, extra = {}) {
  const el = { scrollTop: 0, innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  renderPanel(el, {
    mode, day: 0, status: { hasData: true }, manifest, labels: dayLabels(days, days[0]),
    point: { lat: 50, lng: 15, inside: true, cell: p, ...extra.point }, layer: extra.layer ?? 'vvk40',
  });
  return el.innerHTML;
}

test('new visitors get the overview, people who used the site before keep the full view', () => {
  assert.equal(initialMode({}), 'simple');
  assert.equal(initialMode(undefined), 'simple');
  assert.equal(initialMode({ layer: 'vvk40' }), 'full'); // settings saved before the switch existed
  assert.equal(initialMode({ layer: 'vvk40', mode: 'simple' }), 'simple');
  assert.equal(initialMode({ mode: 'full' }), 'full');
  assert.equal(initialMode({ mode: '<b>' }), 'full');
  assert.equal(initialMode({}, true), 'full'); // only the language or an opened section stored
});

test('a link overrides the saved view; an unknown value does not', () => {
  assert.equal(resolveMode('full', 'simple'), 'full');
  assert.equal(resolveMode('simple', 'full'), 'simple');
  assert.equal(resolveMode('expert', 'full'), 'full');
  assert.equal(resolveMode(undefined, undefined), 'simple');
});

test('the overview offers one layer per quantity; anything else counts as extra', () => {
  assert.equal(isExtraLayer('t5', 'temp'), false);
  assert.equal(isExtraLayer('t50', 'temp'), true);
  assert.equal(isExtraLayer('ero', 'erosion'), true);
  assert.deepEqual(Object.keys(SIMPLE_LAYER), ['temp', 'moist', 'precip', 'frost']);
});

test('the winter card: in the cold half of the year, or whenever there is frost or snow', () => {
  assert.equal(winterMatters(cell(), DAYS, 7), false);
  assert.equal(winterMatters(cell(), DAYS, 12), true);
  assert.equal(winterMatters(cell({ snow: { value: [0, 0, 3] } }), DAYS, 4), true);
  assert.equal(winterMatters(cell({ frost_depth: { value: [2, 0, 0] } }), DAYS, 10), true);
});

test('erosion: raised risk or a missing value is shown, a quiet week is not', () => {
  const ero = (local) => cell({ ero: { local } }, { ero_cls: 2 });
  assert.equal(erosionMatters(ero([0, 0, 0]), 0), false);
  assert.equal(erosionMatters(ero([0, 0, 2]), 0), true);
  assert.equal(erosionMatters(ero([null, 0, 0]), 0), true);
  assert.equal(erosionMatters(cell(), 0), false);
});

test('full view has every section, the overview only the essentials plus caveats', () => {
  const full = render('full');
  const simple = render('simple');
  for (const id of ['card-sow', 'card-traffic', 'card-irr', 'card-winter', 'card-n', 'profile', 'charts', 'soil']) assert.match(full, new RegExp(`data-id="${id}"`));
  for (const id of ['card-sow', 'card-traffic', 'card-irr']) assert.match(simple, new RegExp(`data-id="${id}"`));
  for (const id of ['card-winter', 'card-n', 'profile', 'charts', 'soil']) assert.doesNotMatch(simple, new RegExp(`data-id="${id}"`));
  assert.doesNotMatch(simple, /class="edit"/);
  assert.match(simple, /data-act="mode-full"/);
  // the closing caveats are word for word the same
  const foot = (h) => h.slice(h.indexOf('<footer class="pfoot">'));
  assert.equal(foot(simple), foot(full));
  assert.doesNotMatch(simple, /undefined|NaN/);
});

test('the overview says what must not be missed: no soil map, low confidence, own thresholds do not hide it', () => {
  const h = render('simple', cell({}, { soil_src: 0, confidence: 0, water: 1 }));
  assert.match(h, /Půdní mapa zde nemá údaj/);
  assert.match(h, /snote soil warn/);
  assert.match(h, /Vodní plocha/);
});

test('the overview mentions severe drought only in season', () => {
  const manifest = { climatology: { drought_season: [4, 10], drought_label: { cs: 'sucho oproti 1991–2020' } } };
  assert.match(render('simple', cell({ drought: { '0-100': same(3) } }), manifest), /Sucho oproti 1991–2020:<\/b> S2/);
  assert.doesNotMatch(render('simple', cell({ drought: { '0-100': same(2) } }), manifest), /S1 ·/);
  const winter = ['2026-12-24', '2026-12-25', '2026-12-26'];
  assert.doesNotMatch(render('simple', cell({ drought: { '0-100': same(4) } }), manifest, winter), /S3 ·/);
});

test('a missing value stays a dash in the overview, never a word', () => {
  const h = render('simple', cell({ vvk: { '0-10': same(null), '0-40': same(null), '0-100': same(null) } }));
  assert.match(h, /<span class="tv">—/);
  assert.doesNotMatch(h, /tv word/);
});

test('a linked layer brings the section with its values into the overview', () => {
  assert.equal(linkedSection('vvk40'), null);
  assert.equal(linkedSection('t50'), 'profile');
  assert.equal(linkedSection('anomt5'), 'clim');
  assert.equal(linkedSection('eros'), 'erosion');
  assert.equal(linkedSection('precip'), null);
  assert.match(render('simple', cell(), {}, DAYS, { layer: 't50' }), /data-id="profile"/);
  assert.doesNotMatch(render('simple'), /data-id="profile"/);
});

test('a chosen crop cover does not silence the missing soil map', () => {
  const p = cell({}, { soil_src: 0 });
  const options = { status: 'ready', list: [{ id: 'c1', kind: 'cover', cover: 1 }] };
  assert.match(render('simple', p, {}, DAYS, { point: { options, optId: 'c1' } }), /Půdní mapa zde nemá údaj/);
});

test('?view= holds for the tab; nonsense is ignored', () => {
  const tab = new Map();
  const store = { getItem: (k) => tab.get(k) ?? null, setItem: (k, v) => tab.set(k, v) };
  assert.equal(linkedView('?view=pro', store), null);
  assert.equal(linkedView('?view=full', store), 'full');
  assert.equal(linkedView('?lang=en', store), 'full'); // the next load in the same tab
  assert.equal(linkedView('?view=simple', null), 'simple');
});
