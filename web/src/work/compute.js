// The calculation of the construction jobs. The rules are not part of this site's sources: the engine publishes
// them with its data (data/stavba/karty.js, its hash in meta.json) and they are loaded when a place is opened.
// Plain data in, plain data out, asynchronous: a server with precomputed results can replace the
// body of computeWork without touching the callers.

import { usableForecast, usableOutlook } from './weather.js';

const load = (url) => import(/* @vite-ignore */ url);

export async function loadRules(base, version, importer = load) {
  if (!version) throw new Error('the rules are not published');
  const url = new URL(`${base}data/stavba/karty.js?v=${encodeURIComponent(version)}`, globalThis.location?.href ?? 'http://localhost/').href;
  return (await importer(url)).default;
}

/**
 * In: rules, place {lat, lon, soil, weather: {forecast, outlook}}, values (the user's answers,
 * {jobId: {inputId: x}}), now (ms).
 * Out: {result (from the rules), jobs (job definitions with their inputs)}.
 */
export async function computeWork({ rules, place: { lat, lon, soil, weather }, values, now }) {
  const forecast = usableForecast(weather.forecast, now);
  const result = rules.spocti({ rezim: 'stavebnictvi', puda: soil, predpoved: forecast, predpoved_stara: Boolean(weather.forecast) && !forecast, ec: usableOutlook(weather.outlook, now), minulost: null, minule: forecast ? weather.past ?? null : null, lat, lon, ted: new Date(now).toISOString(), volby: values });
  return { result, jobs: rules.seznam('stavebnictvi') };
}
