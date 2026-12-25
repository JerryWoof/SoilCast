// Copies the construction data for the local preview into public/data/stavba/ (ignored by git): the output of
// the engine (python -m soilcast.publish.stavba <folder>): meta.json, ec.json, karty.js and f/<run>/*.bin.gz.
// Usage: node scripts/copy-stavba-data.mjs <data folder>
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const source = process.argv[2];
if (!source || !existsSync(join(source, 'meta.json'))) throw new Error('usage: node scripts/copy-stavba-data.mjs <folder with meta.json>');
const out = resolve(import.meta.dirname, '../public/data/stavba');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'f'), { recursive: true });
const meta = JSON.parse(readFileSync(join(source, 'meta.json'), 'utf8'));
for (const file of ['meta.json', 'ec.json', 'karty.js']) if (existsSync(join(source, file))) cpSync(join(source, file), join(out, file));
const run = meta.dir ?? '';
cpSync(join(source, 'f', run), join(out, 'f', run), { recursive: true });
console.log(`copied run ${meta.run} to ${out}`);
