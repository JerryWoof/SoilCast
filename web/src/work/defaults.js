// What the cards assume until the visitor says otherwise: the common case on a small building site,
// and where one value is riskier than another, the riskier one. The card states what it assumed.
export const DEFAULTS = {
  'sz-pasovy-stroj': { hmotnost_stroje: 14, tlak_pasu: 0.45 }, // a mid-size tracked excavator, the heavier side
  'sz-kopani-mraz-skala': { hloubka_vykopu: 1.2 }, // a house foundation trench, deep enough to need shoring
  'sz-vstup-do-vykopu': { hloubka_vykopu: 1.2 },
  'sz-zazimovani': { kryti_zakladu_cm: 30 }, // little cover over the base
  'jerab-vitr': { limit: 10, vyska: 20 }, // a truck crane with a low wind limit
};

/** The visitor's answers laid over the assumptions. */
export function withDefaults(values) {
  const out = { ...values };
  for (const [job, d] of Object.entries(DEFAULTS)) out[job] = { ...d, ...values[job] };
  return out;
}
