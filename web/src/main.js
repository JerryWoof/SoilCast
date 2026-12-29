import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import './style.css';
import { climReference, loadManifest, mapPath, versioned, inDroughtSeason, droughtLabel, manifestStatus, ensureNames, insideGeometry, dayLabels, defaultDayIndex, ageText, pragueToday } from './manifest.js';
import { gridCell } from './laea.js';
import { isWater } from './water.js';
import { loadBlock } from './blocks.js';
import { loadEnsForCell } from './ens.js';
import { loadSettings, saveSettings, rememberMode } from './settings.js';
import { t, has as hasKey, initPage, fmtDateTime, fmtDateDM, getLang } from './i18n.js';
import { loadAnalytics } from './analytics.js';
import { initTheme, isDark, onThemeChange } from './theme.js';
import { renderPanel, panelEvents, resetPanelState } from './panel.js';
import { savedOption, saveOption } from './soil.js';
import { withMeasurements } from './stations.js';
import { registerAgentTools } from './webmcp.js';
import { classLegend, VUMOP_CREDIT } from './erosion.js';
import { initRegime } from './regime.js';
import { resolveMode, linkedView, isMode, isExtraLayer, SIMPLE_LAYER, VIEW_PARAM, LINK_KEY } from './mode.js';

const BASE = import.meta.env.BASE_URL;
const STYLE = { light: 'https://tiles.openfreemap.org/styles/positron', dark: 'https://tiles.openfreemap.org/styles/dark' };
const CZ_BOUNDS = [[12.09, 48.55], [18.86, 51.06]];

setWorkerUrl(workerUrl);
const settings = loadSettings();
initTheme(document.getElementById('theme'));
loadAnalytics();
initPage();
document.querySelector('#hint .hint-long').textContent = t('hint.long', { n: 5 });

const state = {
  manifest: null,
  status: { state: 'missing' },
  labels: [],
  layer: settings.layer,
  day: 0,
  point: null, // {lat, lng, inside, loading, error, cell, noData}
  stations: null,
  mode: settings.mode, // 'simple' | 'full'; a link's ?view= overrides it in this tab (below)
};

// ---------- map ----------
const hash = parseHash();
// Agriculture / Construction: the same map and panel, other decisions
const regime = initRegime(document.getElementById('regime'), hash.r, (r) => {
  state.regime = r;
  drawPanel();
  writeHash();
});
state.regime = regime.get();
const tabStore = (() => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
})();
rememberMode();
state.mode = resolveMode(linkedView(location.search, tabStore), settings.mode);
document.body.dataset.mode = state.mode;
const map = new MapLibreMap({
  container: 'map',
  style: isDark() ? STYLE.dark : STYLE.light,
  bounds: CZ_BOUNDS,
  fitBoundsOptions: { padding: { top: 20, bottom: 20, left: 20, right: 20 } },
  maxBounds: [[8.5, 46.5], [22.5, 53]],
  attributionControl: { compact: true },
  dragRotate: false,
  pitchWithRotate: false,
});
map.touchZoomRotate.disableRotation();
map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

let cz = null;
// the outline is decoration and the inside test: a failed fetch must not stop the map or the panel
const czReady = fetch(`${BASE}cz.geojson`)
  .then((r) => r.json())
  .then((g) => (cz = g.features[0].geometry))
  .catch(() => null);
const manifestReady = loadManifest(BASE).then((m) => {
  state.manifest = m;
  state.status = manifestStatus(m);
  if (state.status.hasData) {
    state.labels = dayLabels(m.days);
    state.day = defaultDayIndex(m.days);
    if (!m.maps?.layers?.some((l) => l.id === state.layer)) state.layer = m.maps?.layers?.[0]?.id ?? null;
    if (hash.l && m.maps?.layers?.some((l) => l.id === hash.l)) state.layer = hash.l;
    if (state.layer === 'drought' && droughtHidden()) state.layer = m.maps.layers.some((l) => l.id === 'pctvvk40') ? 'pctvvk40' : m.maps.layers[0].id; // hidden off season (saved choice or old link)
    if (hash.d !== undefined && hash.d >= 0 && hash.d < m.days.length) state.day = hash.d;
  }
  return m;
});
// fetched on first use (panel comparison, station markers), not on every visit: 61 kB most visitors never need
let stationsP = null;
const stationsReady = () => (stationsP ??= manifestReady.then(async (m) => {
  if (!m?.stations) return null;
  try {
    const r = await fetch(versioned(`${BASE}data/${m.stations}`, m));
    state.stations = r.ok ? withMeasurements(await r.json()) : null;
  } catch {
    state.stations = null;
  }
  return state.stations;
}));

// Data goes under every line/symbol layer of the basemap (waterways, roads, boundaries, labels).
function firstLineOrSymbol() {
  return map.getStyle().layers.find((l) => l.type === 'line' || l.type === 'symbol')?.id;
}

// Relief, then water redrawn on top of the (opaque) data image so rivers and lakes stay visible.
function addRelief(dark, before) {
  if (!map.getSource('relief')) {
    map.addSource('relief', {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 512,   // 256 px tiles drawn as 512: a quarter of the requests, relief only a little softer
      maxzoom: 14,
      attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain: Mapzen / AWS Terrain Tiles</a>',
    });
  }
  map.addLayer({
    id: 'hillshade',
    type: 'hillshade',
    source: 'relief',
    paint: dark
      ? { 'hillshade-exaggeration': 0.42, 'hillshade-shadow-color': '#000000', 'hillshade-highlight-color': '#8a96a0', 'hillshade-accent-color': '#000000', 'hillshade-illumination-direction': 315 }
      : { 'hillshade-exaggeration': 0.4, 'hillshade-shadow-color': '#2a2f3a', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#2a2f3a', 'hillshade-illumination-direction': 315 },
  }, before);
  if (map.getSource('openmaptiles')) {
    map.addLayer({ id: 'water-top', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': dark ? '#1d3f5c' : '#a9cbe6', 'fill-outline-color': dark ? '#4f86b0' : '#6fa4cc' } }, before);
    map.addLayer({ id: 'waterway-top', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway', paint: { 'line-color': dark ? '#4f93c8' : '#5b9bd0', 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 6, 0.5, 10, 1.4, 14, 3] } }, before);
  }
}

// The terrain shading (~2 MB of tiles) comes after the data layer has loaded, so the two do not compete on slow links.
function addReliefOnce() {
  if (!map.getLayer('hillshade') && map.getStyle()) addRelief(isDark(), firstLineOrSymbol());   // not isStyleLoaded(): it is false while tiles load
}

function layerDef() {
  return state.manifest?.maps?.layers?.find((l) => l.id === state.layer) ?? null;
}

// Width of the whole map image on the screen now, in device pixels. Phones showing the country get a half-size image.
function imageWidthPx() {
  const [[w, lat], [e]] = state.manifest.maps.bounds;
  return (map.project([e, lat]).x - map.project([w, lat]).x) * (window.devicePixelRatio || 1);
}

const loadedFull = new Set();   // full images already downloaded: no reason to go back to the small one
function dayUrl(L, day) {
  const full = versioned(`${BASE}data/${L.url.replace('{d}', day)}`, state.manifest);
  if (loadedFull.has(full)) return full;
  return versioned(`${BASE}data/${mapPath(L, day, imageWidthPx())}`, state.manifest);
}

let shownUrl = null;
function imageUrl() {
  const L = layerDef();
  return L ? dayUrl(L, state.day) : null;
}

function imageCoords() {
  const [[w, s], [e, n]] = state.manifest.maps.bounds;
  return [[w, n], [e, n], [e, s], [w, s]];
}

// Place names in the page language where OpenStreetMap has them (Czech names for Czech, otherwise English or Latin).
const LABEL_MINZOOM = { label_village: 10, place_village: 10, label_other: 11, place_other: 11, place_suburb: 12 };
function czechLabels() {
  for (const l of map.getStyle().layers) {
    if (LABEL_MINZOOM[l.id]) map.setLayerZoomRange(l.id, LABEL_MINZOOM[l.id], 24);
    if (l.type !== 'symbol' || !l.layout?.['text-field']) continue;
    const font = l.layout['text-font'];
    if (Array.isArray(font) && font.some((f) => /Italic/.test(f))) map.setLayoutProperty(l.id, 'text-font', font.map((f) => f.replace('Italic', 'Regular')));
    const tf = JSON.stringify(l.layout['text-field']);
    if (tf.includes('name')) map.setLayoutProperty(l.id, 'text-field', getLang() === 'cs' ? ['coalesce', ['get', 'name:cs'], ['get', 'name']] : ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]);
    // Labels must stay readable on top of the coloured data layer: strong halo in both themes.
    const dark = isDark();
    map.setPaintProperty(l.id, 'text-color', dark ? '#f4f1ea' : '#1c1a17');
    map.setPaintProperty(l.id, 'text-halo-color', dark ? 'rgba(14,13,12,0.92)' : 'rgba(255,255,255,0.95)');
    map.setPaintProperty(l.id, 'text-halo-width', 1.6);
  }
}

async function addOverlays() {
  czechLabels();
  await Promise.all([czReady, manifestReady]);
  const dark = isDark();
  const before = firstLineOrSymbol();
  if (state.status.hasData && imageUrl() && !map.getSource('soil')) {
    shownUrl = imageUrl();
    map.addSource('soil', { type: 'image', url: shownUrl, coordinates: imageCoords() });
    map.addLayer({ id: 'soil', type: 'raster', source: 'soil', paint: { 'raster-opacity': dark ? 0.82 : 0.88, 'raster-resampling': layerDef()?.legend?.type === 'classes' ? 'nearest' : 'linear', 'raster-fade-duration': 0 } }, map.getLayer('hillshade') ? 'hillshade' : before);
  }
  if (!map.getSource('soil')) addReliefOnce();   // no data layer to wait for
  if (cz && !map.getSource('cz')) {
    // the ERA5-Land reference (Copernicus licence) and the VÚMOP erosion layers (CC BY-SA 4.0) are credited in the map's attribution control while those layers exist
    const credits = [state.manifest?.climatology ? 'ERA5-Land (ECMWF/Copernicus C3S)' : '', state.manifest?.maps?.layers?.some((l) => EROSION_IDS.includes(l.id)) ? VUMOP_CREDIT : ''].filter(Boolean);
    map.addSource('cz', { type: 'geojson', data: { type: 'Feature', geometry: cz, properties: {} }, ...(credits.length ? { attribution: credits.join(' · ') } : {}) });
    map.addLayer({ id: 'cz-line', type: 'line', source: 'cz', paint: { 'line-color': dark ? '#d3e6ee' : '#2b4a5c', 'line-width': 1.4, 'line-opacity': 0.8 } });
  }
  const st = STATIONS_ON_MAP && loadSettings().stations ? await stationsReady() : null;
  if (st && !map.getSource('stations')) {
    map.addSource('stations', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: st.stations.map((s) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { name: s.name, wsi: s.wsi } })) },
    });
    map.addLayer({ id: 'stations', type: 'circle', source: 'stations', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 10, 7], 'circle-color': dark ? '#151412' : '#ffffff', 'circle-stroke-color': dark ? '#d3e6ee' : '#1f1c18', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'stations-label', type: 'symbol', source: 'stations', minzoom: 7.5, layout: { 'text-field': ['get', 'name'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': dark ? '#ece7df' : '#1f1c18', 'text-halo-color': dark ? '#151412' : '#ffffff', 'text-halo-width': 1.4 } });
  }
  setStationsVisible(STATIONS_ON_MAP && loadSettings().stations);
}

// ČHMÚ station markers are hidden on the map for now (owner's call, 2026-11-08); true brings back the checkbox and markers.
const STATIONS_ON_MAP = false;

function setStationsVisible(on) {
  for (const id of ['stations', 'stations-label']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
}

map.on('style.load', addOverlays);
// Keep the attribution collapsed (the expanded text covers the hint and the legend on phones).
map.on('load', () => {
  const at = document.querySelector('.maplibregl-ctrl-attrib');
  at?.classList.remove('maplibregl-compact-show');
  at?.removeAttribute('open');
});
// Warm the HTTP cache with the neighbouring days of the current layer once the map is idle.
// Skipped on data-saver / slow connections: the moisture images are a few MB each.
const prefetched = new Set();
let prefetchTimer = 0;
function prefetchNeighbours() {
  const c = navigator.connection;
  if (c?.saveData || c?.type === 'cellular' || /(^|-)2g|3g/.test(c?.effectiveType ?? '')) return;
  const L = layerDef();
  if (!L) return;
  for (const d of [state.day + 1]) {   // people step forward through the days
    if (d < 0 || d >= (state.manifest?.days?.length ?? 0)) continue;
    const url = dayUrl(L, d);
    if (prefetched.has(url)) continue;
    prefetched.add(url);
    fetch(url, { priority: 'low' }).catch(() => prefetched.delete(url));   // must not compete with the visible day
  }
}
map.on('data', (e) => {
  // an image source reports its decoded picture as 'metadata'; isSourceLoaded stays false for it (no tiles)
  if (e.sourceId !== 'soil' || e.dataType !== 'source' || e.sourceDataType !== 'metadata') return;
  document.body.classList.remove('maploading');
  if (shownUrl && !shownUrl.includes('/half/')) loadedFull.add(shownUrl);
  addReliefOnce();
  clearTimeout(prefetchTimer);
  prefetchTimer = setTimeout(prefetchNeighbours, 1500);
});
// Zoomed in far enough to see the difference: replace the half-size image with the full one.
map.on('zoomend', () => {
  if (map.getSource('soil') && shownUrl && state.manifest && imageUrl() !== shownUrl && shownUrl.includes('/half/')) updateImage();
});
// A map image that is missing or half-written (e.g. while the engine publishes a new cycle) makes the browser
// throw "The source image could not be decoded". Retry a couple of times instead of leaving the layer blank.
let imageRetries = 0;
map.on('error', (e) => {
  const msg = String(e.error?.message ?? e.error ?? '');
  if (e.sourceId === 'soil' || /could not be decoded/i.test(msg)) {
    if (imageRetries++ < 3) setTimeout(updateImage, 2000 * imageRetries);
    else console.warn('Půdoměr: map image could not be loaded', msg);
    return;
  }
  console.error(e.error ?? e);
});
onThemeChange((dark) => {
  map.setStyle(dark ? STYLE.dark : STYLE.light, { diff: false });
});

map.on('mouseenter', 'stations', () => (map.getCanvas().style.cursor = 'pointer'));
map.on('mouseleave', 'stations', () => (map.getCanvas().style.cursor = ''));

// Keyboard: arrows pan the map (MapLibre), Enter or Space opens the place in the middle (a crosshair marks it).
map.getCanvas().setAttribute('aria-label', t('map.kb'));
map.getCanvas().addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  const c = map.getCenter();
  openPoint(c.lat, c.lng);
  saveSettings({ lastPoint: { lat: c.lat, lng: c.lng } });
});

map.on('click', (e) => {
  const hit = map.getLayer('stations') ? map.queryRenderedFeatures(e.point, { layers: ['stations'] }) : [];
  if (hit.length) {
    const [lng, lat] = hit[0].geometry.coordinates;
    openPoint(lat, lng);
    saveSettings({ lastPoint: { lat, lng } });
  } else {
    openPoint(e.lngLat.lat, e.lngLat.lng);
    saveSettings({ lastPoint: { lat: e.lngLat.lat, lng: e.lngLat.lng } });
  }
});

// ---------- controls ----------
const groupsEl = document.getElementById('groups');
const groups2El = document.getElementById('groups2');
const moreRowEl = document.getElementById('morerow');
const depthsEl = document.getElementById('depths');
const depthRowEl = document.getElementById('depthrow');
const daysEl = document.getElementById('days');
const legendEl = document.getElementById('legend');
const stationsEl = document.getElementById('stations');

// Radio rows (days, groups, depths): one Tab stop each, arrows/Home/End move the choice (WAI-ARIA radio group).
const RADIO_ROWS = [daysEl, groupsEl, groups2El, depthsEl];
function roving(el) {
  const bs = [...el.querySelectorAll('[role="radio"]')];
  const on = bs.find((b) => b.getAttribute('aria-checked') === 'true') ?? bs[0];
  bs.forEach((b) => (b.tabIndex = b === on ? 0 : -1));
}
// the rows are re-rendered on every choice: put the focus back on the same choice
const refocus = (el, b) => {
  const k = Object.keys(b.dataset)[0];
  // after every click listener has run (a mouse click runs microtasks between listeners, before the redraw)
  setTimeout(() => el.querySelector(`[data-${k}="${b.dataset[k]}"]`)?.focus(), 0);
};
// Left/Right/Home/End change the choice inside a row; Up/Down move between the rows (days → quantity → more → depth),
// landing on each row's current choice without changing anything.
const STEP = { ArrowRight: 1, ArrowLeft: -1 };
const ROW_STEP = { ArrowDown: 1, ArrowUp: -1 };
const visibleRows = () => RADIO_ROWS.filter((r) => !r.closest('[hidden]') && r.checkVisibility?.() !== false && r.querySelector('[role="radio"]'));   // a folded row (phones) is skipped too
for (const el of RADIO_ROWS) {
  el.addEventListener('keydown', (e) => {
    if (!(e.key in STEP) && !(e.key in ROW_STEP) && e.key !== 'Home' && e.key !== 'End') return;
    const bs = [...el.querySelectorAll('[role="radio"]')];
    const i = bs.indexOf(e.target.closest('[role="radio"]'));
    if (i < 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key in ROW_STEP) {
      const rows = visibleRows();
      const next = rows[rows.indexOf(el) + ROW_STEP[e.key]];
      next?.querySelector('[role="radio"][tabindex="0"]')?.focus();
      return;
    }
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : Math.max(0, Math.min(bs.length - 1, i + STEP[e.key]));
    if (j !== i) bs[j].click();
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[role="radio"]');
    if (b) refocus(el, b);   // mouse too: the arrows then go on from the clicked choice (no focus ring after a mouse click)
  });
}

function renderControls() {
  const m = state.manifest;
  const controls = document.getElementById('controls');
  controls.hidden = !state.status.hasData;
  if (!state.status.hasData) return;
  const ids = m.maps.layers.map((L) => L.id).filter((id) => /^[\w-]{1,24}$/.test(id));   // ids go into attributes
  const cur = groupOf(state.layer);
  const simple = state.mode === 'simple';
  // overview: four quantities, plus the current one if a link or the full view brought another
  const groups = GROUPS.filter((g) => ids.some((id) => groupOf(id) === g) && (!simple || SIMPLE_LAYER[g] || g === cur));
  const groupBtn = (g) => `<button type="button" role="radio" aria-checked="${g === cur}" data-group="${g}">${t(`group.${g}`)}</button>`;
  groupsEl.innerHTML = groups.filter((g) => !MORE_GROUPS.includes(g)).map(groupBtn).join('');
  const more = groups.filter((g) => MORE_GROUPS.includes(g));
  moreRowEl.hidden = !more.length;
  groups2El.innerHTML = more.map(groupBtn).join('');
  const order = SPECIAL_IDS[cur];
  const depths = ids.filter((id) => groupOf(id) === cur && !(id === 'drought' && droughtHidden())).sort((x, y) => (order ? order.indexOf(x) - order.indexOf(y) : depthNum(x) - depthNum(y)));
  document.querySelector('#depthrow .lab').textContent = t(order ? 'pick.clim' : 'pick.depth');
  depthRowEl.hidden = simple || depths.length < 2;
  depthsEl.innerHTML = depths
    .map((id) => `<button type="button" role="radio" aria-checked="${id === state.layer}" data-layer="${id}"${id === 'drought' && droughtOff() ? ' class="off"' : ''}>${depthLabel(id)}</button>`)
    .join('');
  daysEl.innerHTML = state.labels
    .map((d, k) => `<button type="button" role="radio" aria-checked="${k === state.day}" data-day="${k}" title="${d.long}"><span>${d.rel ?? d.weekday}</span><b>${d.dm}</b></button>`)
    .join('');
  for (const el of RADIO_ROWS) roving(el);
  renderFold(depths.length > 1 && (!simple || isExtraLayer(state.layer, cur)) ? `${t(`group.${cur}`)} · ${depthLabel(state.layer)}` : t(`group.${cur}`));
  renderLegend();
  renderExtra(ids);
}

// Overview showing a layer it has no button for (a shared link, or chosen in the full view): say so, offer the way back.
const extraEl = document.getElementById('extralayer');
function renderExtra(ids) {
  const g = groupOf(state.layer);
  const back = [SIMPLE_LAYER[g], SIMPLE_LAYER.moist].find((id) => id && ids.includes(id));
  extraEl.hidden = !(state.mode === 'simple' && isExtraLayer(state.layer, g) && back);
  if (extraEl.hidden) return;
  const L = state.manifest.maps.layers.find((x) => x.id === back);
  extraEl.innerHTML = `<span>${t('mode.extra')}</span> <button type="button" class="linkbtn" data-layer="${back}">${t('mode.back', { name: layerName(L) })}</button>`;
}
extraEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-layer]');
  if (!b) return;
  pickLayer(b.dataset.layer);
  document.querySelector('#controls [data-group][aria-checked="true"]')?.focus(); // the button just removed itself
});

// The "Podrobně" button (in the header; on narrow phones in the status row): pressed = details shown.
const modeButtons = document.querySelectorAll('[data-mode-toggle]');
function renderModeSwitch() {
  modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(state.mode === 'full')));
}
function setMode(mode, to) {
  if (!isMode(mode) || mode === state.mode) return;
  state.mode = mode;
  saveSettings({ mode });
  // the visitor chose: a link's view ends, or a reload would bring it back
  try {
    tabStore?.removeItem(LINK_KEY);
  } catch {
    /* ignore */
  }
  const url = new URL(location.href);
  if (url.searchParams.has(VIEW_PARAM)) {
    url.searchParams.delete(VIEW_PARAM);
    history.replaceState(history.state, '', url);
  }
  document.body.dataset.mode = mode;
  renderModeSwitch();
  renderControls();
  drawPanel();
  writeHash();
  if (to !== undefined) reveal(to); // the button was inside the panel: take the visitor to what it promised
}
// Scroll to and focus the soil picker or a card's settings; otherwise start the full view from its top.
function reveal(to) {
  const el = to && panel.querySelector(`details[data-id="${CSS.escape(to)}"]`);
  if (!el) {
    panel.scrollTop = 0;
    panel.querySelector('h2')?.focus({ preventScroll: true });
    return;
  }
  for (let d = el; d; d = d.parentElement?.closest('details')) d.open = true;
  const edit = el.querySelector('details.edit');
  if (edit) edit.open = true;
  const target = (edit ?? el).querySelector('summary');
  target.scrollIntoView({ block: 'center' });
  target.focus({ preventScroll: true });
}
modeButtons.forEach((b) => b.addEventListener('click', () => setMode(state.mode === 'full' ? 'simple' : 'full')));
renderModeSwitch();

// Phones: the quantity and depth rows fold away behind one button (the days and the legend stay), so more of the map shows.
const foldEl = document.getElementById('ctlfold');
function renderFold(current) {
  const folded = loadSettings().ctlFolded;
  document.getElementById('controls').classList.toggle('folded', folded);
  foldEl.setAttribute('aria-expanded', String(!folded));
  foldEl.innerHTML = folded ? `<span>${esc2(current)}</span><b>${t('controls.more')}</b>` : `<b>${t('controls.less')}</b>`;
}
foldEl.addEventListener('click', () => {
  saveSettings({ ctlFolded: !loadSettings().ctlFolded });
  renderControls();
});

// Layers are grouped (temperature, moisture, rainfall, frost); temperature and moisture have one layer per depth.
const GROUPS = ['temp', 'moist', 'precip', 'frost', 'clim', 'erosion'];
const MORE_GROUPS = ['clim', 'erosion']; // second row "Další", so the main row keeps its four quantities
const CLIM_IDS = ['pctvvk40', 'anomt5', 'drought']; // climatology layers (format 1.6); absent in older data
const EROSION_IDS = ['ero', 'eros']; // erosion layers (format 1.7: daily risk, long-term class); absent in older data
const SPECIAL_IDS = { clim: CLIM_IDS, erosion: EROSION_IDS };
const groupOf = (id) => (/^t\d+$/.test(id) ? 'temp' : /^vvk/.test(id) ? 'moist' : CLIM_IDS.includes(id) ? 'clim' : EROSION_IDS.includes(id) ? 'erosion' : id);
const depthNum = (id) => Number(id.replace(/\D/g, ''));
const depthLabel = (id) => CLIM_IDS.includes(id) || EROSION_IDS.includes(id) ? t(`layer.${id}.short`) : (id.startsWith('vvk') && depthNum(id) <= 100 ? `0–${depthNum(id)} cm` : `${depthNum(id)} cm`);
const DEFAULT_OF_GROUP = { temp: 't5', moist: 'vvk40', clim: 'pctvvk40', erosion: 'ero' };
const lastOfGroup = {};

// Layer names come from the manifest in Czech; known layers are translated by id.
const layerName = (L) => {
  if (L.id === 'drought') return droughtLabel(state.manifest, getLang()) ?? L.name; // the manifest's exact wording, never reworded
  if (hasKey(`layer.${L.id}.name`)) return t(`layer.${L.id}.name`);
  if (/^t\d+$/.test(L.id)) return t('layer.tn.name', { z: depthNum(L.id) });
  if (/^vvk\d+$/.test(L.id)) return t('layer.vvkn.name', { z: depthNum(L.id) });
  return L.name;
};
const unitLabel = (u) => (u === '% VVK' ? t('unit.vvk') : u === 'percentil' ? t('unit.pct') : u);
// no day of this forecast in the drought season (Nov-Mar): the Drought option is hidden, not just greyed
function droughtHidden() {
  const m = state.manifest;
  return Boolean(m?.climatology) && !(m.days ?? []).some((d) => inDroughtSeason(m, d));
}
const droughtOff = () => state.manifest?.climatology && !inDroughtSeason(state.manifest, state.manifest.days?.[state.day]);

const esc2 = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const climRef = () => climReference(state.manifest);

function renderLegend() {
  const L = layerDef();
  if (!L?.legend?.stops?.length) {
    legendEl.innerHTML = '';
    return;
  }
  if (L.id === 'drought') {
    if (droughtOff()) {
      legendEl.innerHTML = `<div class="legend-head"><span class="exact">${layerName(L)}</span></div><p class="legend-note legend-off">${t('drought.off')}</p>`;
      return;
    }
    // categorical: five boxes S0-S4 (class 0 = no drought is transparent)
    const boxes = L.legend.stops.filter(([v]) => v >= 1).map(([v, c]) => `<span class="dbox"><i style="background:${c}"></i>S${v - 1}</span>`).join('');
    legendEl.innerHTML = `<div class="legend-head"><span class="exact">${layerName(L)}</span></div><div class="dboxes">${boxes}</div><p class="legend-note">${t('drought.note')}</p>`;
    return;
  }
  if (L.legend.type === 'classes') {
    // categorical (erosion): one box per class, labels from the manifest (translated by layer and class number)
    const boxes = classLegend(L, t).map(({ color, label }) => `<span class="dbox"><i style="background:${color}"></i>${label}</span>`).join('');
    legendEl.innerHTML = `<div class="legend-head"><span class="exact">${layerName(L)}</span></div><div class="dboxes">${boxes}</div><p class="legend-note">${t(`legend.note.${L.id}`)} <span class="legend-credit">${t('ero.credit.short')}</span></p>`;
    return;
  }
  const stops = L.legend.stops;
  const lo = stops[0][0];
  const hi = stops.at(-1)[0];
  const pos = (v) => ((v - lo) / (hi - lo)) * 100;
  const grad = stops.map(([v, c]) => `${c} ${pos(v).toFixed(1)}%`).join(', ');
  // Label stops that are at least 9 % of the bar apart; always keep the ends.
  const kept = [];
  stops.forEach(([v], k) => {
    const last = k === stops.length - 1;
    if (last) {
      while (kept.length && pos(v) - pos(kept.at(-1)) < 9) kept.pop();
      kept.push(v);
    } else if (!kept.length || pos(v) - pos(kept.at(-1)) >= 9) kept.push(v);
  });
  const marks = kept
    .map((v) => {
      let text = String(v).replace('-', '−');
      if (L.id === 'anomt5' && v > 0) text = `+${v}`;
      if (L.unit === '% VVK' && v === 100) text = t('unit.fc');
      if (L.id === 'frost' && v === hi) text = `${v}+`;
      return `<span style="left:${pos(v)}%">${text}</span>`;
    })
    .join('');
  if (state.mode === 'simple' && L.unit === '% VVK') {
    // overview: the same colour bar, marked with the words the cards use
    const words = [[15, 'vvk.dry'], [60, 'vvk.ok'], [85, 'mode.wet'], [115, 'mode.over']]
      .filter(([v]) => v > lo && v < hi)
      .map(([v, key]) => `<span style="left:${pos(v)}%">${t(key)}</span>`)
      .join('');
    legendEl.innerHTML = `<div class="legend-head"><span>${layerName(L)}</span></div><div class="legend-bar" style="background:linear-gradient(to right, ${grad})"></div><div class="legend-marks">${words}</div>`;
    return;
  }
  const note = L.id === 'pctvvk40' ? `<p class="legend-note" title="${esc2(climRef())}">${t('legend.note.pct')}</p>` : L.id === 'anomt5' ? `<p class="legend-note">${t('legend.note.anom')}</p>` : L.unit === '% VVK' ? `<p class="legend-note">${t('legend.note.vvk')}</p>` : L.id === 'frost' ? `<p class="legend-note">${t('legend.note.frost')}</p>` : '';
  legendEl.innerHTML = `<div class="legend-head"><span>${layerName(L)}</span><span class="muted">${unitLabel(L.unit)}</span></div><div class="legend-bar${L.id === 'frost' ? ' checker' : ''}" style="background:linear-gradient(to right, ${grad})"></div><div class="legend-marks">${marks}</div>${note}`;
}

function pickLayer(id) {
  state.layer = id;
  lastOfGroup[groupOf(id)] = id;
  imageRetries = 0;
  saveSettings({ layer: state.layer });
  updateImage();
  renderControls();
  if (state.mode === 'simple') drawPanel();
  writeHash();
}

const onGroupClick = (e) => {
  const b = e.target.closest('[data-group]');
  if (!b) return;
  const g = b.dataset.group;
  const ids = state.manifest.maps.layers.map((L) => L.id).filter((id) => groupOf(id) === g);
  const pref = state.mode === 'simple' ? [SIMPLE_LAYER[g]] : [lastOfGroup[g], DEFAULT_OF_GROUP[g]];
  pickLayer([...pref, ids[0]].find((id) => id && ids.includes(id)));
};
groupsEl.addEventListener('click', onGroupClick);
groups2El.addEventListener('click', onGroupClick);

depthsEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-layer]');
  if (b) pickLayer(b.dataset.layer);
});

daysEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-day]');
  if (b) setDay(Number(b.dataset.day));
});

function setDay(d) {
  const n = state.manifest?.days?.length ?? 1;
  state.day = Math.max(0, Math.min(n - 1, d));
  imageRetries = 0;
  updateImage();
  renderControls();
  drawPanel();
  writeHash();
}

function updateImage() {
  const src = map.getSource('soil');
  if (map.getLayer('soil')) map.setPaintProperty('soil', 'raster-resampling', layerDef()?.legend?.type === 'classes' ? 'nearest' : 'linear'); // classes stay crisp
  if (src && imageUrl()) {
    document.body.classList.add('maploading');
    setTimeout(() => document.body.classList.remove('maploading'), 10000);
    shownUrl = imageUrl();
    src.updateImage({ url: shownUrl, coordinates: imageCoords() });
  }
}

stationsEl.checked = settings.stations;
stationsEl.addEventListener('change', () => {
  saveSettings({ stations: stationsEl.checked });
  setStationsVisible(stationsEl.checked);
});

// Icon-only "my location" control under the zoom buttons (stays visible on phones, unlike the old text link).
if ('geolocation' in navigator) {
  const grp = document.createElement('div');
  grp.className = 'maplibregl-ctrl maplibregl-ctrl-group';
  const locateBtn = document.createElement('button');
  locateBtn.type = 'button';
  locateBtn.className = 'locatebtn';
  locateBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/></svg>';
  const setLabel = (key) => {
    locateBtn.title = t(key);
    locateBtn.setAttribute('aria-label', t(key));
  };
  setLabel('locate');
  locateBtn.addEventListener('click', () => {
    locateBtn.disabled = true;
    locateBtn.classList.remove('err');
    setLabel('locate.busy');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        locateBtn.disabled = false;
        setLabel('locate');
        openPoint(pos.coords.latitude, pos.coords.longitude, { fly: true });
      },
      () => {
        locateBtn.disabled = false;
        locateBtn.classList.add('err');
        setLabel('locate.fail');
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  });
  grp.append(locateBtn);
  map.addControl({ onAdd: () => grp, onRemove: () => grp.remove() }, 'top-right');
}

// ---------- status ----------
function renderStatus() {
  const el = document.getElementById('status');
  const s = state.status;
  const date = fmtDateDM;
  el.className = `status ${s.state}`;
  if (s.state === 'missing' || s.state === 'preview' || !s.hasData) {
    const dev = `<span class="dot"></span>${t('status.dev')}`;
    if (el.dataset.html !== dev) el.innerHTML = el.dataset.html = dev;
    return;
  }
  const sat = s.lastSsm ? t('status.sat', { date: date(s.lastSsm) }) : t('status.nosat');
  const age = s.generated ? t('status.updated', { ago: ageText((Date.now() - Date.parse(s.generated)) / 3_600_000) }) : '';
  const info = `<strong>${t('status.asof', { time: fmtDateTime(s.analysisTime) })}</strong><span class="sep xs-hide">·</span><span class="xs-hide">${sat}</span>${age ? `<span class="sep${s.state === 'stale' ? '' : ' xs-hide'}">·</span><span${s.state === 'stale' ? '' : ' class="xs-hide"'}>${age}</span>` : ''}`;
  const warn = (s.state === 'stale' && !s.test ? `<span class="warnword">${t('status.stale')}</span><span class="sep"></span>` : '')
    + (s.newerFormat ? `<span class="warnword">${t('status.newer')}</span><span class="sep"></span>` : '')
    + (s.fallback && !s.test ? `<span class="warnword" title="${t('status.fallbacktip', { time: fmtDateTime(s.fallback.stationsUntil) })}">${t('status.fallback')}</span><span class="sep"></span>` : '');
  const synth = s.synthetic ? `<span class="tag">${t('status.synth')}</span>` : s.test ? `<a class="tag" href="presnost.html" title="${t('status.testtip')}">${t('status.test')}</a>` : '';
  const html = `<span class="dot"></span>${synth}${warn}${info}`;
  if (el.dataset.html !== html) el.innerHTML = el.dataset.html = html;   // role=status: rewrite only on a real change, or it is read out every minute
}

// ---------- point ----------
const panel = document.getElementById('panel');
const hint = document.getElementById('hint');
let marker = null;

const optCache = new Map();
/** Soil/cover options for a block (opts/{br}_{bc}.json); null when the block has none. */
function loadOptions(br, bc) {
  const tpl = state.manifest?.opts?.url;
  if (!tpl) return Promise.resolve(null);
  const url = versioned(`${BASE}data/${tpl.replace('{br}', br).replace('{bc}', bc)}`, state.manifest);
  if (!optCache.has(url)) {
    optCache.set(
      url,
      fetch(url)
        .then(async (res) => {
          if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) return null;
          const j = await res.json();
          return Array.isArray(j.options) ? j.options : null;
        })
        .catch(() => null),
    );
  }
  return optCache.get(url);
}

// Base-map water under a point: polygon hit (or null when the map cannot tell), plus the water body's name.
function mapWaterAt(lat, lng) {
  if (!map.getLayer('water-top') || !map.isStyleLoaded()) return { polygon: null, name: null };
  const px = map.project([lng, lat]);
  const polygon = map.queryRenderedFeatures(px, { layers: ['water-top'] }).length > 0;
  let name = null;
  if (polygon) {
    const labels = map.getStyle().layers.filter((l) => l['source-layer'] === 'water_name').map((l) => l.id);
    const box = [[px.x - 60, px.y - 60], [px.x + 60, px.y + 60]];
    const rank = { river: 1, canal: 2, stream: 3 };
    const hits = map
      .queryRenderedFeatures(box, { layers: [...labels, 'waterway-top'] })
      .filter((h) => h.properties?.name && h.properties.brunnel !== 'tunnel')
      .sort((x, y) => (x.sourceLayer === 'water_name' ? 0 : rank[x.properties.class] ?? 4) - (y.sourceLayer === 'water_name' ? 0 : rank[y.properties.class] ?? 4));
    const pr = hits[0]?.properties;
    name = pr ? ((getLang() === 'en' && pr.name_en) || pr.name) : null;
  }
  return { polygon, name };
}

// On phones the point panel is a bottom sheet over the map: keep the pin centred in the strip above it.
const phoneMQ = window.matchMedia('(max-width: 900px)');
let sheetZoom = null;
function focusPoint(duration = 500) {
  const P = state.point;
  if (!P) return;
  const bottom = panel.hidden ? 0 : Math.min(panel.offsetHeight, map.getContainer().clientHeight * 0.8);
  map.easeTo({ center: [P.lng, P.lat], zoom: sheetZoom ?? map.getZoom(), padding: { top: 0, left: 0, right: 0, bottom }, duration });
}
let userPanned = false;
map.on('dragstart', () => {
  sheetZoom = null;
  userPanned = true;
});
new ResizeObserver(() => {
  if (!state.point) return;
  if (phoneMQ.matches) {
    if (!userPanned) focusPoint(200);
  } else if (map.getPadding().bottom) {
    map.easeTo({ padding: { top: 0, left: 0, right: 0, bottom: 0 }, duration: 0 });
  }
}).observe(panel);

async function openPoint(lat, lng, { fly = false, opt = null, noWater = false } = {}) {
  resetPanelState();
  userPanned = false;
  await Promise.all([czReady, manifestReady]);
  hint.hidden = true;
  if (!marker) {
    const el = document.createElement('div');
    el.className = 'pin';
    marker = new Marker({ element: el, anchor: 'bottom' });
  }
  marker.setLngLat([lng, lat]).addTo(map);
  const phone = phoneMQ.matches;
  if (fly && !phone) map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 10) });
  const inside = cz ? insideGeometry([lng, lat], cz) : lat > 48.55 && lat < 51.06 && lng > 12.09 && lng < 18.86;   // no outline: CZ bounding box
  state.point = { lat, lng, inside, loading: inside && state.status.hasData, cell: null };
  drawPanel();
  if (phone) {
    sheetZoom = Math.max(map.getZoom(), fly ? 10 : 8);
    focusPoint();
  }
  writeHash();
  if (!inside || !state.status.hasData) return;
  const token = state.point;
  try {
    const m = state.manifest;
    const c = gridCell(m.grid, lng, lat);
    const [block] = await Promise.all([c ? loadBlock(BASE, m, c.br, c.bc) : null, ensureNames(BASE, m)]);
    const cell = block ? block.cell(c.i) : null;
    if (state.point !== token) return;
    // Open water: say so instead of showing a soil profile (re-checked once the map has settled after a fly-to).
    const checkWater = () => {
      if (noWater || state.point?.lat !== lat || state.point?.lng !== lng) return false;
      const mw = mapWaterAt(lat, lng);
      const wet = isWater({ polygon: fly ? null : mw.polygon, zoom: fly ? 0 : map.getZoom(), cover: cell?.static.cover ?? null });
      if (!wet) return false;
      state.point = { ...state.point, loading: false, cell: null, noData: false, water: { name: mw.name } };
      return true;
    };
    if (fly && !noWater) {
      map.once('idle', () => {
        const cur = state.point;
        if (cur?.lat !== lat || cur?.lng !== lng) return;
        const mw = mapWaterAt(lat, lng);
        const wet = isWater({ polygon: mw.polygon, zoom: map.getZoom(), cover: cell?.static.cover ?? null });
        if (wet && (!cur.water || (mw.name && mw.name !== cur.water.name))) {
          state.point = { ...cur, loading: false, cell: null, noData: false, water: { name: mw.name } };
          drawPanel();
        } else if (!wet && cur.water) {
          openPoint(lat, lng, { noWater: true });
        }
      });
    }
    if (checkWater()) {
      drawPanel();
      return;
    }
    state.point = { ...token, loading: false, cell: cell && cell.static.land ? cell : null, noData: !cell || !cell.static.land };
    if (state.point.cell) {
      const pt = state.point;
      pt.optId = opt ?? savedOption(lat, lng);
      pt.options = { status: 'loading' };
      loadEnsForCell(BASE, m, c.r, c.c).then((ens) => {
        if (state.point !== pt || !ens) return;
        pt.ens = ens;
        drawPanel();
      }).catch(() => {});
      loadOptions(c.br, c.bc).then((list) => {
        if (state.point !== pt) return;
        pt.options = list ? { status: 'ready', list } : { status: 'none', list: [] };
        if (pt.optId && !list?.some((o) => o.id === pt.optId)) pt.optId = null;
        writeHash();
        drawPanel();
      });
    }
  } catch (err) {
    if (state.point !== token) return;
    state.point = { ...token, loading: false, error: String(err.message ?? err) };
  }
  await stationsReady();
  if (state.point.lat === lat && state.point.lng === lng) drawPanel();
}

// Phones: the grab bar folds the sheet down to its header, so more of the map shows; a second tap opens it again.
function toggleSheet() {
  state.sheetCollapsed = !state.sheetCollapsed;
  panel.classList.toggle('collapsed', state.sheetCollapsed);
  drawPanel();
  panel.querySelector('.grab')?.focus({ preventScroll: true });
  if (phoneMQ.matches) focusPoint(300);
}

function closePanel() {
  state.sheetCollapsed = false;
  panel.classList.remove('collapsed');
  const hadFocus = panel.contains(document.activeElement);
  panel.hidden = true;
  if (hadFocus) map.getCanvas().focus({ preventScroll: true });   // back where the place was picked
  document.body.classList.remove('has-panel');
  state.point = null;
  sheetZoom = null;
  if (map.getPadding().bottom) map.easeTo({ padding: { top: 0, left: 0, right: 0, bottom: 0 }, duration: 300 });
  marker?.remove();
  writeHash();
}

// A selector for the same control after the panel is re-rendered (keyboard focus survives a redraw).
function sameControl(a) {
  if (!a || !panel.contains(a)) return null;
  for (const k of ['act', 'set', 'opt', 'day', 'wv']) if (a.dataset?.[k] !== undefined) return `${a.tagName.toLowerCase()}[data-${k}="${CSS.escape(a.dataset[k])}"]`;
  const det = a.closest('details[data-id]');
  if (a.tagName === 'SUMMARY' && det) return `details[data-id="${CSS.escape(det.dataset.id)}"] > summary`;
  return null;
}

// The construction rules and hourly weather are fetched only when somebody looks at them.
function ensureWork() {
  const P = state.point;
  if (state.regime !== 's' || !P?.cell || P.workAsked) return;
  P.workAsked = true;
  const here = () => state.point?.lat === P.lat && state.point?.lng === P.lng;
  import('./work/index.js')
    .then((m) => m.openWork(BASE, P.lat, P.lng, () => here() && drawPanel()))
    .then(
      (work) => here() && ((state.point.work = work), drawPanel()),
      (err) => {
        console.error(err);
        if (here()) {
          state.point.workError = true;
          drawPanel();
        }
      },
    );
}

function drawPanel() {
  if (!state.point) return;
  ensureWork();
  // focus the heading when the panel opens, and again when the data arrive and the panel is redrawn under it
  const focusHead = panel.hidden || document.activeElement === panel.querySelector('h2');
  const again = focusHead ? null : sameControl(document.activeElement);   // the redraw replaces the button that had focus
  panel.hidden = false;
  document.body.classList.add('has-panel');
  renderPanel(panel, state);
  if (focusHead) panel.querySelector('h2')?.focus({ preventScroll: true });   // screen readers read the new panel
  else if (again) panel.querySelector(again)?.focus({ preventScroll: true });
}

panelEvents(panel, {
  close: closePanel,
  collapse: toggleSheet,
  setDay,
  setMode,
  redraw: drawPanel,
  work: () => state.point?.work ?? null,
  setOption(id) {
    const P = state.point;
    if (!P) return;
    P.optId = id;
    saveOption(P.lat, P.lng, id);
    writeHash();
    drawPanel();
  },
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !panel.hidden) closePanel();
  if (e.target !== document.body || e.altKey || e.ctrlKey || e.metaKey) return;
  // nothing focused yet: Up/Down enter the control rows at the day row
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && state.status.hasData && !document.getElementById('controls').hidden) {
    e.preventDefault();
    return daysEl.querySelector('[role="radio"][tabindex="0"]')?.focus();
  }
  if (e.key === 'ArrowRight' && state.status.hasData) setDay(state.day + 1);
  if (e.key === 'ArrowLeft' && state.status.hasData) setDay(state.day - 1);
});

// ---------- URL hash: #p=lat,lng&l=layer&d=day ----------
function parseHash() {
  const out = {};
  const q = new URLSearchParams(location.hash.slice(1));
  const p = q.get('p')?.split(',').map(Number);
  if (p?.length === 2 && p.every(Number.isFinite)) out.p = p;
  if (q.get('r')) out.r = q.get('r');
  if (q.get('l')) out.l = q.get('l');
  if (q.get('d') !== null && /^\d$/.test(q.get('d'))) out.d = Number(q.get('d'));
  if (/^[\w-]{1,12}$/.test(q.get('o') ?? '')) out.o = q.get('o');
  return out;
}

function writeHash() {
  const q = new URLSearchParams();
  // a link that named the other field of work keeps naming it, or a reload would switch back
  if (state.regime === 's' || hash.r) q.set('r', state.regime);
  if (state.point) q.set('p', `${state.point.lat.toFixed(4)},${state.point.lng.toFixed(4)}`);
  if (state.layer) q.set('l', state.layer);
  if (state.manifest?.days && state.day !== defaultDayIndex(state.manifest.days)) q.set('d', state.day);
  if (state.point?.optId) q.set('o', state.point.optId);
  history.replaceState(null, '', `${location.pathname}${location.search}#${q.toString().replace(/%2C/g, ',')}`);
}

// ---------- start ----------
manifestReady.then(() => {
  renderStatus();
  renderControls();
  registerAgentTools({
    state,
    layerIds: () => state.manifest.maps.layers.map((L) => L.id).filter((id) => !(id === 'drought' && droughtHidden())),
    layerName,
    openPoint,
    pickLayer,
    setDay,
    panel,
  });
  const nd = state.manifest?.days?.length;
  const hl = document.querySelector('#hint .hint-long');
  if (nd && hl) hl.textContent = t('hint.long', { n: nd });
  // "Dnes" / "Včera" labels follow the Prague date: refresh them when it changes while the page stays open.
  let labelDate = pragueToday();
  const refreshLabels = () => {
    const now = pragueToday();
    if (now === labelDate || !state.status.hasData) return;
    labelDate = now;
    state.labels = dayLabels(state.manifest.days, now);
    renderControls();
    drawPanel();
  };
  // construction results age (the forecast goes stale): redraw them unless somebody is typing there
  const refreshWork = () => {
    if (state.regime === 's' && !panel.contains(document.activeElement)) drawPanel();
  };
  setInterval(() => {
    renderStatus();
    refreshLabels();
    refreshWork();
  }, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      renderStatus();
      refreshLabels();
      refreshWork();
    }
  });
  if (hash.p) openPoint(hash.p[0], hash.p[1], { fly: true, opt: hash.o ?? null });
});
