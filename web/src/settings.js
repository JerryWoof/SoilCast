// Per-visitor preferences in localStorage. Every access is guarded: storage
// can be missing or throw (private mode, blocked site data).

const KEY = 'soilcast.settings.v1';

export const DEFAULTS = {
  layer: 'vvk40', // soil moisture 0–40 cm is the first map visitors see
  stations: false, // ČHMÚ station markers off by default; the layer panel checkbox turns them on
  scheme: 'auto', // auto (follows the device) | light | dark; replaces the old 'theme' key, whose stored 'light' was only the old default
  crop: 'kukurice',
  cropThresholds: {}, // {cropId: {temp, days}}
  irrigation: { trigger: 50, layer: '0-40' },
  traffic: { fc: 90 }, // topsoil (0–10 cm) water as % of field capacity
  nvz: 'nevim', // ano | ne | nevim
  nkr: 'auto', // climate region for the N calendar: auto | 0–9
  ntype: 'min', // min | fast | slow
  ngentle: false, // slope up to 5° and a crop on the land
  showTheta: false,
  ctlFolded: false, // phones: the map controls folded down to the days and the legend
  mode: 'simple', // simple (overview) | full (everything); see initialMode
};

// Stored values end up in the page's HTML: keep only the types the defaults have (numbers stay numbers, short plain strings).
const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
const word = (v, d) => (typeof v === 'string' && /^[\w-]{0,24}$/.test(v) ? v : d);
function clean(s) {
  const out = { ...s };
  for (const [k, d] of Object.entries(DEFAULTS)) {
    if (typeof d === 'number') out[k] = num(s[k], d);
    else if (typeof d === 'string') out[k] = word(s[k], d);
    else if (typeof d === 'boolean') out[k] = typeof s[k] === 'boolean' ? s[k] : d;
  }
  out.irrigation = { trigger: num(s.irrigation?.trigger, DEFAULTS.irrigation.trigger), layer: word(s.irrigation?.layer, DEFAULTS.irrigation.layer) };
  out.traffic = { fc: num(s.traffic?.fc, DEFAULTS.traffic.fc) };
  const ct = {};
  for (const [id, v] of Object.entries(s.cropThresholds && typeof s.cropThresholds === 'object' ? s.cropThresholds : {})) {
    if (!/^[\w-]{1,24}$/.test(id) || !v || typeof v !== 'object') continue;
    ct[id] = Object.fromEntries(['temp', 'days', 'rain'].filter((k) => v[k] !== undefined && Number.isFinite(Number(v[k]))).map((k) => [k, Number(v[k])]));
  }
  out.cropThresholds = ct;
  return out;
}

/** Phone-sized viewport (the CSS fold breakpoint) that is also short: the map controls start folded there. */
export function isShortPhone(vp = globalThis.window ? { width: window.innerWidth, height: window.innerHeight } : null) {
  return Boolean(vp) && vp.width <= 900 && vp.height < 760;
}

/** First-time visitors on a short phone start with the controls folded; anyone who has a saved choice keeps it. */
export function initialFolded(stored, vp) {
  return typeof stored?.ctlFolded === 'boolean' ? stored.ctlFolded : isShortPhone(vp);
}

/**
 * New visitors start in the overview; anyone who used the site before the switch existed (stored settings
 * without a mode) keeps the full view, so nothing changes under their hands.
 */
export function initialMode(stored, otherKeys = false) {
  if (stored?.mode === 'simple' || stored?.mode === 'full') return stored.mode;
  return otherKeys || (stored && Object.keys(stored).length) ? 'full' : 'simple';
}

// written only by an earlier visit: the language switch and the opened panel sections
const EARLIER_KEYS = ['soilcast.lang', 'soilcast.panel.open.v2'];
function visitedBefore() {
  try {
    return EARLIER_KEYS.some((k) => (globalThis.localStorage?.getItem(k) ?? null) !== null);
  } catch {
    return false;
  }
}

/** Keeps the first visit's view (only the view: the other defaults must stay unsaved). */
export function rememberMode() {
  const { mode } = loadSettings();
  try {
    const stored = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {};
    if (stored.mode !== mode) globalThis.localStorage?.setItem(KEY, JSON.stringify({ ...stored, mode }));
  } catch {
    /* storage unavailable */
  }
}

let cached = null;

export function loadSettings() {
  if (cached) return cached;
  let stored = {};
  try {
    stored = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {};
  } catch {
    stored = {};
  }
  cached = clean({ ...DEFAULTS, ...stored, ctlFolded: initialFolded(stored), mode: initialMode(stored, visitedBefore()), irrigation: { ...DEFAULTS.irrigation, ...(stored.irrigation ?? {}) }, traffic: { ...DEFAULTS.traffic, ...(stored.traffic ?? {}) } });
  return cached;
}

export function saveSettings(patch) {
  cached = { ...loadSettings(), ...patch };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(cached));
  } catch {
    /* storage unavailable: keep settings for this visit only */
  }
  return cached;
}
