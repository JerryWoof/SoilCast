// The construction jobs of one place. Loaded only in the Construction regime (the rules are large).

import { computeWork, loadRules } from './compute.js';
import { toSoil } from './soil.js';
import { loadWeather, usableForecast, demoClock } from './weather.js';
import { createInputs } from './inputs.js';
import { withDefaults } from './defaults.js';
import { loadProvoz, switchOff } from './provoz.js';
import { jobCards, airOfDay, hourlyUntil } from './view.js';
import { getLang } from '../i18n.js';

let inputs = null;
const AGAIN_MS = 6e5; // the same question is asked again after this, because time passes
const praguedate = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });

/** Everything that is fetched once per place. `redraw` is called when a new result has arrived. */
export async function openWork(base, lat, lon, redraw) {
  inputs ??= createInputs();
  const [weather, off] = await Promise.all([loadWeather(base, lat, lon), loadProvoz(base)]);
  const rules = await loadRules(base, weather.rules);
  const bad = {};
  const tr = getLang() === 'cs' || !rules.anglicky ? (s) => s : rules.anglicky;
  let answer = null; // the last finished computation: {out} or {error}
  let asked = null;
  let jobs = [];

  /** The newest result (possibly the one from before the last change), or null. */
  function latest(soil, now) {
    const values = withDefaults(inputs.values);
    const key = JSON.stringify([soil, values, Math.floor(now / AGAIN_MS)]);
    if (key !== asked) {
      asked = key;
      const done = (x) => {
        if (asked !== key) return;
        answer = x;
        if (x.out) jobs = x.out.jobs;
        redraw();
      };
      computeWork({ rules, place: { lat, lon, soil, weather }, values: structuredClone(values), now }).then(
        (out) => done({ out }),
        (error) => {
          console.error(error);
          done({ error });
        },
      );
    }
    return answer;
  }

  return {
    /** What the panel shows; `cell` = its (possibly user-adjusted) grid cell, `day` = the chosen date. */
    view({ cell, manifest, day }) {
      inputs.check(lat, lon, praguedate(Date.now()), rules);
      const now = demoClock(weather.forecast, Date.now());
      const soil = toSoil(cell, manifest);
      const forecast = usableForecast(weather.forecast, now);
      const current = latest(soil, now);
      const out = current?.out;
      const cards = out ? jobCards({ result: switchOff(out.result, off), defs: Object.fromEntries(out.jobs.map((k) => [k.id, k])), day, values: withDefaults(inputs.values), bad, tr }) : [];
      return {
        loading: !current,
        error: Boolean(current?.error),
        cards,
        tr,
        // today's lowest value also needs the hours before the run
        air: airOfDay(forecast && [...(weather.past ?? []), ...forecast], day, now),
        updating: !forecast,
        until: hourlyUntil(forecast, day),
        run: forecast ? weather.forecast[0].at : null,
        stored: inputs.any(),
      };
    },
    clear() {
      inputs.clear();
      for (const k of Object.keys(bad)) delete bad[k];
    },
    /** A changed input of a card. */
    change(el) {
      const key = el.dataset.wv;
      const [jobId, inputId] = key.split('/');
      const input = jobs.find((j) => j.id === jobId)?.volby.find((v) => v.id === inputId);
      if (!input) return;
      let x = null;
      delete bad[key];
      if (input.typ === 'cislo') {
        if (el.value !== '') x = Number(el.value);
        if (el.validity?.badInput || (x !== null && ((input.min !== undefined && x < input.min) || (input.max !== undefined && x > input.max)))) {
          bad[key] = el.value;
          // the earlier value must not keep answering beside a number that does not count
          inputs.set(jobs, jobId, inputId, null, praguedate(Date.now()));
          return;
        }
        // the forecast is hourly: a start rounds down, everything else up, so the whole period is judged
        if (x !== null && input.jednotka === 'h' && input.krok === 1) x = inputId === 'hodina_od' || inputId === 'hodina' ? Math.floor(x) : Math.ceil(x);
      } else if (el.value !== '') {
        const options = input.typ === 'anone' ? [{ h: true }, { h: false }] : input.moznosti;
        x = options[Number(el.value)]?.h ?? null;
      }
      const today = praguedate(Date.now());
      inputs.check(lat, lon, today, rules);
      inputs.set(jobs, jobId, inputId, x, today);
    },
  };
}
