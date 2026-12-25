// Copies the published data of pudomer.cz into public/data (gitignored) for a local demo with real values:
//   node scripts/fetch-live-data.mjs
// The manifest is written last, so an interrupted run leaves the previous data index in place.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { gridCell } from '../src/laea.js';
import { insideGeometry } from '../src/manifest.js';

const BASE = 'https://pudomer.cz/data';
const OUT = resolve(import.meta.dirname, '../public/data');

const get = async (path, v) => {
  const r = await fetch(`${BASE}/${path}?v=${encodeURIComponent(v ?? '')}`);
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
};
const save = async (path, buf) => {
  const f = resolve(OUT, path);
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f, buf);
};

const manifestBuf = await get('manifest.json', Date.now());
const m = JSON.parse(manifestBuf);
const cz = JSON.parse(await readFile(resolve(import.meta.dirname, '../public/cz.geojson'))).features[0].geometry;

// blocks that touch Czechia: sample the country every ~2 km
const blocks = new Set();
for (let lat = 48.5; lat <= 51.1; lat += 0.018) {
  for (let lng = 12; lng <= 18.95; lng += 0.028) {
    if (!insideGeometry([lng, lat], cz)) continue;
    const c = gridCell(m.grid, lng, lat);
    if (c) blocks.add(`${c.br}_${c.bc}`);
  }
}

const files = ['stations.json', 'names.json', 'skill.json'];
for (const L of m.maps.layers) for (let d = 0; d < m.days.length; d++) files.push(L.url.replace('{d}', d));
for (const b of blocks) {
  const [br, bc] = b.split('_');
  files.push(m.blocks.url.replace('{br}', br).replace('{bc}', bc), m.opts.url.replace('{br}', br).replace('{bc}', bc));
}
// optional 10-day outlook files
if (m.ens?.url) for (const b of blocks) files.push(m.ens.url.replace('{br}', b.split('_')[0]).replace('{bc}', b.split('_')[1]));

let done = 0;
let missing = 0;
const queue = [...files];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let f = queue.pop(); f; f = queue.pop()) {
    const buf = await get(f, m.cycle);
    if (buf) await save(f, buf);
    else missing++;
    if (++done % 500 === 0) console.log(`${done}/${files.length}`);
  }
}));
await save('manifest.json', manifestBuf);
console.log(`cycle ${m.cycle}: ${done - missing} files, ${missing} not published, ${blocks.size} blocks`);
