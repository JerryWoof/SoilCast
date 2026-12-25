// The panel's decoded grid cell (blocks.js) in the shape the job rules read.

const round = (x) => (x === null || x === undefined ? null : Math.round(x * 1000) / 1000);
const NAMES = { cover: 'cover', texture: 'texture', bottom: 'bottom', gw: 'gw_class', quaternary: 'quaternary', geology: 'geology', type: 'soil_type', confidence: 'confidence' };

export function toSoil(cell, manifest) {
  const format = manifest.blocks.format;
  const out = {};
  for (const f of format.static ?? []) {
    const v = cell.static[f.name];
    out[f.name] = f.components ? Object.fromEntries(f.components.map((k, i) => [k, round(v?.[i])])) : Array.isArray(v) ? v.map(round) : round(v);
  }
  for (const f of format.daily ?? []) {
    out[f.name] = Object.fromEntries(Object.entries(cell.daily[f.name] ?? {}).map(([k, series]) => [k, series.map(round)]));
  }
  out.names = {};
  for (const [key, field] of Object.entries(NAMES)) {
    const f = (format.static ?? []).find((x) => x.name === field);
    const labels = f && (f.labels ?? manifest[f.labels_ref]);
    out.names[key] = labels && out[field] !== null && out[field] !== undefined ? labels[out[field]] ?? null : null;
  }
  out.days = manifest.days;
  out.analysis = manifest.analysis_time;
  return out;
}
