// Hourly weather for the job list, read from the data published by the engine (data/stavba/).
// Missing or old weather is never replaced by a guess: the rules then answer "unknown".

import { gunzipIfNeeded } from '../blocks.js';

const DIR = 'data/stavba/';
const HOUR = 36e5;
export const FORECAST_MAX_H = 24;
export const OUTLOOK_MAX_H = 48;

const ageH = (iso, now) => (now - Date.parse(iso)) / HOUR;
/**
 * The local demo (dev server only) has one stored forecast and no server renewing it: its clock stops
 * before that forecast gets too old. The built site always uses the real time.
 */
export const demoClock = (fc, now, demo = Boolean(import.meta.env?.DEV)) => (demo && fc?.length ? Math.min(now, Date.parse(fc[0].at) + (FORECAST_MAX_H - 1) * HOUR) : now);
export const usableForecast = (fc, now = Date.now()) => (fc?.length && ageH(fc[0].at, now) <= FORECAST_MAX_H ? fc : null);
export const usableOutlook = (ec, now = Date.now()) => (ec?.run && ageH(ec.run, now) <= OUTLOOK_MAX_H ? ec : null);

export function decodeTile(buffer, meta, index) {
  const values = new Int16Array(buffer);
  const names = Object.keys(meta.fields);
  const n = meta.tile * meta.tile;
  if (values.length !== names.length * meta.hours * n) throw new Error('unexpected forecast format');
  const t0 = Date.parse(meta.run);
  return Array.from({ length: meta.hours }, (_, h) => {
    const row = { at: new Date(t0 + h * HOUR).toISOString() };
    names.forEach((name, f) => {
      const x = values[(f * meta.hours + h) * n + index];
      row[name] = x === meta.nodata ? null : x / meta.fields[name];
    });
    return row;
  });
}

export function tileOf(meta, lat, lon) {
  const r = Math.round((meta.lat0 - lat) / meta.dlat);
  const c = Math.round((lon - meta.lon0) / meta.dlon);
  if (r < 0 || c < 0 || r >= meta.ny || c >= meta.nx) return null;
  const tr = Math.floor(r / meta.tile);
  const tc = Math.floor(c / meta.tile);
  return { file: `${tr}_${tc}.bin.gz`, index: (r - tr * meta.tile) * meta.tile + c - tc * meta.tile };
}

async function get(url, fetchFn) {
  // a hanging request must not keep the job list waiting for ever: it ends as missing data
  const res = await fetchFn(url, { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
  // dev servers answer missing files with the HTML app shell
  if (!res.ok || (res.headers?.get?.('content-type') ?? '').includes('text/html')) return null;
  return res;
}

/** {forecast, past, outlook, rules (version of the published rules)} for a place; each is null when its files are missing or broken. */
export async function loadWeather(base, lat, lon, fetchFn = (...a) => fetch(...a)) {
  const json = async (name) => {
    try {
      const res = await get(base + DIR + name, fetchFn);
      return res ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const [meta, outlook] = await Promise.all([json('meta.json'), json('ec.json')]);
  const tile = async (prefix, decode) => {
    try {
      const t = meta && tileOf(meta, lat, lon);
      if (!t) return null;
      const res = await get(`${base}${DIR}f/${meta.dir ? `${meta.dir}/` : ''}${prefix}${t.file}?v=${encodeURIComponent(meta.run)}`, fetchFn);
      return res ? decode(await gunzipIfNeeded(await res.arrayBuffer()), meta, t.index) : null;
    } catch {
      return null;
    }
  };
  // the hours before the run have the same fields; a tile of its own, so the forecast still starts at the run
  const before = (buffer, m, index) => decodeTile(buffer, { ...m, hours: m.past, run: new Date(Date.parse(m.run) - m.past * HOUR).toISOString() }, index);
  const [forecast, past] = await Promise.all([tile('', decodeTile), meta?.past ? tile('p_', before) : null]);
  return { forecast, past, outlook, rules: meta?.rules ?? null };
}
