// The two views of the map page: the overview ('simple') and everything ('full', the site as it was).
// Only what is shown differs: data, numbers and card verdicts are the same in both.
// Pure rules (which layers, which warnings); main.js and panel.js turn them into markup.

import { winter } from './cards.js';
import { forecastDays, hasErosion } from './erosion.js';

export const MODES = ['simple', 'full'];
export const isMode = (v) => MODES.includes(v);

/** The one layer the overview offers per quantity; a quantity not listed here has no button there. */
export const SIMPLE_LAYER = { temp: 't5', moist: 'vvk40', precip: 'precip', frost: 'frost' };

/** A layer the overview cannot pick itself (another depth, climatology, erosion): it is shown with a way back. */
export const isExtraLayer = (id, group) => SIMPLE_LAYER[group] !== id;

/** The panel section holding the values of a map layer the overview has no button for, or null. */
export function linkedSection(layer) {
  if (/^(t|vvk)\d+$/.test(layer ?? '')) return Object.values(SIMPLE_LAYER).includes(layer) ? null : 'profile';
  if (['pctvvk40', 'anomt5', 'drought'].includes(layer)) return 'clim';
  return layer === 'ero' || layer === 'eros' ? 'erosion' : null;
}

/** A link's `?view=` wins for this tab (never saved over the visitor's own choice); the same as meteoverdict.cz. */
export const VIEW_PARAM = 'view';
export const LINK_KEY = 'soilcast.mode.link';
export const resolveMode = (linked, saved) => (isMode(linked) ? linked : isMode(saved) ? saved : 'simple');

/** The view a link asked for in this tab: from the address, else remembered for the tab; null without one. */
export function linkedView(search, store) {
  const q = new URLSearchParams(search).get(VIEW_PARAM);
  try {
    if (isMode(q)) store?.setItem(LINK_KEY, q);
    const kept = store?.getItem(LINK_KEY);
    if (isMode(kept)) return kept;
  } catch {
    /* no tab storage: the address still works */
  }
  return isMode(q) ? q : null;
}

/** Lowest drought class (1 = S0 'abnormally dry') the overview mentions; 3 = S2 'severe'. */
export const DROUGHT_NOTE_FROM = 3;

/** Winter card in the overview: November to March, or any frost or snow among the shown days. */
export function winterMatters(p, days, month) {
  if (month >= 11 || month <= 3) return true;
  return days.some((_, k) => {
    const w = winter(p, k);
    return w.frozenMorning || w.frostDepth > 0 || w.snow > 0;
  });
}

/**
 * Erosion in the overview: shown when any day has a raised risk, and also when a forecast exists but the
 * selected day has no value (missing data is said, not hidden). Low risk on all days: nothing to say.
 */
export function erosionMatters(p, d) {
  if (!hasErosion(p)) return false;
  const days = forecastDays(p.daily);
  if (days.some((x) => x.level >= 1)) return true;
  return days.some((x) => x.level !== null) && (days[d]?.level ?? null) === null;
}
