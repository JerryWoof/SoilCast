// The construction cards of one place and day as plain data; panel.js draws them with the same
// card, pill and day strip as the agriculture cards.

import { t, locale, getLang, fmtNum } from '../i18n.js';
import { known } from './words.js';
import { DEFAULTS } from './defaults.js';
import { NAMES } from './names.js';
import { measures } from './measures.js';
import { OFF_TEXT } from './provoz.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const cs = () => (getLang() === 'cs' ? '' : ' lang="cs"');

// state of the rules -> look of a card (the classes of the agriculture cards) and its word
const LOOK = { lze: 'ok', nizke: 'ok', s_opatrenim: 'border', overit: 'border', zvysene: 'border', nelze: 'bad', vysoke: 'bad' };
const BETTER = ['nelze', 's_opatrenim', 'overit', 'lze'];
export const dayState = (stav) => (LOOK[stav] ? { status: LOOK[stav], text: t(`work.s.${stav}`) } : { status: 'none', text: '—' });

const dayName = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale(), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'numeric' });

function field(job, input, values, missing, bad) {
  const id = `w-${job.id}-${input.id}`;
  const label = `<span${cs()}>${esc(input.popis)}</span>`;
  let v = values[job.id]?.[input.id];
  const data = `id="${id}" data-wv="${job.id}/${input.id}"${missing ? ' class="missing" aria-required="true"' : ''}${bad[`${job.id}/${input.id}`] !== undefined ? ` aria-invalid="true" aria-describedby="${id}-range"` : ''}`;
  if (input.typ === 'cislo') {
    const wrong = bad[`${job.id}/${input.id}`];
    if (!num(v) || (num(input.min) && v < input.min) || (num(input.max) && v > input.max)) v = input.vychozi;
    const range = wrong !== undefined ? `<span class="wrange" id="${id}-range">${t('work.range', { min: fmtNum(input.min, 2), max: fmtNum(input.max, 2) })}</span>` : '';
    return `<label class="wfield">${label}<span class="inp"><input type="number" inputmode="decimal" min="${input.min ?? ''}" max="${input.max ?? ''}" step="${input.krok || 'any'}" value="${esc(wrong ?? (num(v) ? v : ''))}" ${data}/> <span${cs()}>${esc(input.jednotka ?? '')}</span></span>${range}</label>`;
  }
  const options = input.typ === 'anone' ? [{ h: true, t: 'Ano' }, { h: false, t: input.ne || 'Ne' }] : input.moznosti ?? [];
  if (!options.some((o) => o.h === v)) v = input.vychozi;
  const empty = v === null || v === undefined ? `<option value="">${t('work.choose')}</option>` : '';
  return `<label class="wfield">${label}<select ${data}>${empty}${options.map((o, j) => `<option value="${j}"${cs()}${o.h === v ? ' selected' : ''}>${esc(o.t)}</option>`).join('')}</select></label>`;
}

// the same sentence for another hour differs only in its numbers
const shape = (s) => s.replace(/\d+(?:[.,]\d+)?/g, '#');
export function reasons(day) {
  const seen = new Set();
  return [day.duvod, ...(day.duvody ?? [])].map(known).filter((x) => x && !seen.has(shape(x)) && seen.add(shape(x))).slice(0, 4);
}

/**
 * The cards for one day. `result` comes from the rules, `defs` are the job definitions by id.
 * A job with nothing known for the day has no card; a job waiting for an answer asks for it.
 */
export function jobCards({ result, defs, day, values, bad }) {
  const i = result.dny.indexOf(day);
  if (i < 0) return [];
  const cards = result.karty.filter((k) => !k.nejde_spocitat || k.nejde_spocitat === OFF_TEXT).map((job) => {
    // a switched-off job stays in its place without a result: its activity must not look better for losing it
    if (job.nejde_spocitat === OFF_TEXT) return { id: job.id, group: job.skupina, title: NAMES[job.id]?.[0] ?? job.nazev, about: NAMES[job.id]?.[1] ?? '', status: 'none', text: t('work.s.overit'), verdict: OFF_TEXT, why: [], todo: [], assumed: [], better: null, days: null, inputs: '', ask: false, off: true };
    const today = job.dny[i];
    const def = defs[job.id];
    const ask = (job.zadat ?? []).length > 0 && today.stav !== 'nelze';
    const look = ask ? { status: 'none', text: t('work.ask') } : dayState(today.stav);
    const why = ask ? [] : reasons(today);
    // no verdict for the day: the card stays only when it has something to say about it
    if (!ask && look.status === 'none') {
      // nothing for this day, but the days ahead are judged: the job stays
      const later = job.dny.some((d) => LOOK[d.stav]);
      if ((today.stav === null && later) || (today.stav === 'nevime' && today.duvod)) look.text = t('work.s.overit');
      else return null;
    }
    // a map card is nothing but its facts
    if (!ask && job.bez_dnu && !why.length) return null;
    const n = job.nejblizsi;
    const better = !ask && num(n) && n !== i && result.dny[n] && BETTER.indexOf(job.dny[n].stav) > BETTER.indexOf(today.stav) ? result.dny[n] : null;
    // inputs that were assumed for the visitor are named on the card, with the value in use
    const assumed = (def?.volby ?? []).map((v) => {
      const name = v.popis.replace(/\s*\(.*\)$/, '');
      const given = values[job.id]?.[v.id];
      if (v.typ === 'vyber') {
        const o = (v.moznosti ?? []).find((x) => x.h === (given ?? v.vychozi));
        // "not sure" and "no extra insulation" assume nothing worth naming
        return o && o.h !== 'nevim' && !(v.id === 'spodek' && o.h === 'nic') ? `${name}: ${o.t.replace(/\s*\(.*\)$/, '')}` : '';
      }
      return v.id in (DEFAULTS[job.id] ?? {}) && num(given) ? `${name} ${fmtNum(given, 2)} ${v.jednotka ?? ''}`.trim() : '';
    }).filter(Boolean);
    // yellow always comes with what it takes; a reason the table does not know still sends to the site
    const todo = look.status !== 'border' || ask ? [] : measures(today);
    if (look.status === 'border' && !ask && !todo.length) todo.push({ name: 'Ověřit stav na místě', why: 'Podmínky jsou na hraně.' });
    return {
      assumed,
      todo,
      id: job.id,
      group: job.skupina,
      title: NAMES[job.id]?.[0] ?? job.nazev,
      about: NAMES[job.id]?.[1] ?? '',
      ...look,
      // a grey card says why: the rules' own reason, also when it is about what is missing
      grey: !ask && look.status === 'none' ? today.duvod || '' : '',
      verdict: ask ? known(today.duvod) : why[0] ?? '',
      why: why.slice(1, 3),
      better: better && { day: better, name: dayName(better) },
      days: job.bez_dnu || ask ? null : Object.fromEntries(result.dny.map((d, k) => [d, dayState(job.dny[k].stav)])),
      inputs: def?.volby.length ? `<div class="wform">${def.volby.map((v) => field(job, v, values, (job.zadat ?? []).includes(v.id), bad)).join('')}</div>` : '',
      ask,
    };
  });
  return cards.filter(Boolean);
}

/** The last day the hourly forecast says something about, or null when it covers the chosen one. */
export function hourlyUntil(forecast, day) {
  const last = forecast?.at(-1)?.at;
  if (!last) return null;
  const end = new Date(Date.parse(last) - 12 * 36e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  return day > end ? { day: end, name: dayName(end) } : null;
}

/** Air temperature and gusts of one Prague day; null unless every hour still ahead is there. */
export function airOfDay(forecast, day, now = Date.now()) {
  const pragueDay = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  const byHour = new Map((forecast ?? []).map((x) => [Date.parse(x.at), x]));
  const all = []; // every hour of the Prague day (23 to 25 of them)
  for (let at = Date.parse(`${day}T00:00:00Z`) - 3 * 36e5, k = 0; k < 30; k++, at += 36e5) if (pragueDay(at) === day) all.push(at);
  // a lowest or highest value of part of a day would look milder than the day is
  const best = (key, f) => {
    if (!all.every((at) => at + 36e5 <= now || num(byHour.get(at)?.[key]))) return null;
    const v = all.map((at) => byHour.get(at)?.[key]).filter(num);
    return v.length ? f(...v) : null;
  };
  const air = { min: best('tmin', Math.min), max: best('tmax', Math.max), gust: best('gust', Math.max) };
  return air.min === null || air.max === null ? null : air;
}
