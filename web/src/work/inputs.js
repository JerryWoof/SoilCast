// What the visitor entered for the jobs, remembered in this browser only.
// Answers about one field, trench or building are dropped at another place; answers that were true
// only for the day they were given are dropped the next day when keeping them would help the result.

export const KEY_INPUTS = 'pudomer.work.inputs.v1';
export const KEY_PLACE = 'pudomer.work.place.v1';

const SHARED = ['rostla_zemina', 'hloubka_vykopu', 'voda_ve_vykopu', 'orna_lpis', 'dotace', 'nad2ha', 'hodina_od', 'hodina_do', 'nad15', 'hnojivo', 'typ_podkladu', 'odkryto_dnu', 'dno_zakryte', 'eko'];
// the bottom depth is the same thing on both concrete jobs; elsewhere the same id means something else
const SHARED_ONLY = { hloubka_cm: ['beton-podklad', 'beton-betonaz'] };
// may stay at another place: machine, crop, product, way of working, working hours. Anything else is cleared.
const PORTABLE = ['stroj', 'kolo_kombajnu', 'hmotnost_t', 'prejezdy', 'podvozek', 'navijak', 'hmotnost_stroje', 'tlak_pasu', 'vic_prejezdu', 'dotace', 'zadatel', 'plodina', 'nakliceno', 'vysadba', 'skladovani', 'malo_vody', 'hnojivo', 'inhibitor', 'mocovina_neosetrena', 'zapraveno', 'preemergentni', 'trida', 'smes', 'cas', 'hodina', 'hodina_od', 'hodina_do', 'delka_prace', 'zpusob_kopani', 'prvek', 'kryti', 'spodek', 'cement', 'fck', 'teplota_betonu', 'dnu_do_betonu', 'pojivo', 'pena', 'sklo_velke', 'material', 'ohyb', 'druh', 'limit', 'stavba', 'co', 'zarizeni'];
const yes = (x) => x === 'ano';
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const TODAY_ONLY = {
  prohlidka_dnes: (x) => x === false,
  bota_se_bori: yes,
  voda_ve_vykopu: yes,
  prusak: yes,
  navstevovany: yes,
  // the limits are the rules' business (private): without them the reading is asked again
  vlhkost_zeminy: (x, v, rules) => Boolean(rules?.platiDal?.('vlhkost_zeminy', x, v)),
};
const PHASE_DAYS = 3; // a later growth stage stands less frost: ask again after this
const SAME_PLACE_M = 50;

const metres = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111320;
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

/** Does this input accept the value taken over from another job? */
const accepts = (w, x) => (w.typ === 'vyber' ? w.moznosti.some((m) => m.h === x) : w.typ !== 'cislo' || (num(x) && (!num(w.min) || x >= w.min) && (!num(w.max) || x <= w.max)));

// the fertiliser jobs split mineral nitrogen differently: null = ask again, missing = leave as is
function translateFertiliser(x, was) {
  if (x === 'ledek' || x === 'siran') return { hnojivo: 'mineralni', mocovina_neosetrena: false };
  if (x === 'mocovina') return was.hnojivo === 'mocovina_volna' || was.mocovina_neosetrena === true ? {} : { hnojivo: 'mineralni', mocovina_neosetrena: null };
  if (x === 'mocovina_volna') return { hnojivo: 'mocovina', inhibitor: false, zapraveno: false };
  if (x === 'mineralni' && /^(rychly|pomaly)$/.test(was.hnojivo)) return { hnojivo: null };
  return {};
}

export function createInputs(storage = globalThis.localStorage) {
  const read = (k) => {
    try {
      return JSON.parse(storage.getItem(k));
    } catch {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      storage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage unavailable: keep for this visit only */
    }
  };
  let values = {};
  const stored = read(KEY_INPUTS);
  if (isObject(stored)) for (const [k, v] of Object.entries(stored)) if (isObject(v)) values[k] = v;
  let place = read(KEY_PLACE);

  return {
    get values() {
      return values;
    },
    /** Drops what no longer holds at this place and day; returns the reasons ('place' | 'day' | 'phase'). */
    check(lat, lon, today, rules) {
      const u = place ?? {};
      const elsewhere = !(metres({ lat, lon }, u) <= SAME_PLACE_M);
      const newDay = u.den !== today;
      const oldPhase = !(daysBetween(u.faze, today) >= 0 && daysBetween(u.faze, today) <= PHASE_DAYS);
      const gone = new Set();
      let kept = false;
      // "measured N days ago" grows older with the calendar, or an old probe would pass for a fresh one
      const passed = elsewhere ? 0 : Math.round(daysBetween(u.den, today));
      let aged = false;
      for (const v of Object.values(values)) {
        if (passed > 0 && num(v.sonda_dnu)) {
          v.sonda_dnu = Math.min(365, v.sonda_dnu + passed);
          aged = true;
        }
      }
      let crop = u.plodina;
      for (const v of Object.values(values)) {
        const drop = [];
        for (const id of Object.keys(v)) {
          if (PORTABLE.includes(id)) continue;
          if (elsewhere) drop.push([id, 'place']);
          else if (id === 'plodina_faze' && oldPhase && !/\/cela$/.test(v[id])) drop.push([id, 'phase']);
          else if (newDay && Object.hasOwn(TODAY_ONLY, id) && !TODAY_ONLY[id](v[id], v, rules)) drop.push([id, 'day']);
          else kept = true;
        }
        for (const [id, why] of drop) {
          if (id === 'plodina_faze') crop = String(v[id]).split('/')[0];
          delete v[id];
          gone.add(why);
        }
      }
      // until something is entered, the circle follows the selected point
      place = { lat: kept ? u.lat : lat, lon: kept ? u.lon : lon, den: today, faze: u.faze, plodina: crop };
      if (gone.size || aged) {
        write(KEY_INPUTS, values);
        write(KEY_PLACE, place);
      }
      return [...gone];
    },
    /** Stores one answer; answers that hold for the whole place are copied to the other jobs that ask them. */
    set(jobs, jobId, inputId, x, today) {
      if (inputId === 'plodina_faze' && place) place.faze = today;
      const job = jobs.find((j) => j.id === jobId);
      const only = SHARED_ONLY[inputId];
      const empty = x === null || x === undefined;
      const put = (id, key, y) => {
        const q = (values[id] ??= {});
        if (y === null || y === undefined) delete q[key];
        else q[key] = y;
      };
      put(jobId, inputId, x);
      const sharing = only ? only.includes(jobId) : SHARED.includes(inputId);
      const source = job?.volby.find((w) => w.id === inputId);
      for (const c of sharing ? jobs : []) {
        const w = c.volby.find((q) => q.id === inputId);
        if (c.id === jobId || !w || (only && !only.includes(c.id)) || (/^hodina_/.test(inputId) && w.vychozi !== source?.vychozi)) continue;
        if (empty || accepts(w, x)) put(c.id, inputId, x);
        else if (inputId === 'hnojivo') {
          for (const [key, y] of Object.entries(translateFertiliser(x, values[c.id] ?? {}))) {
            const k = c.volby.find((q) => q.id === key);
            if (k && (y === null || accepts(k, y))) put(c.id, key, y);
          }
        }
      }
      write(KEY_INPUTS, values);
      write(KEY_PLACE, place);
    },
    any: () => Object.values(values).some((v) => Object.keys(v).length),
    clear() {
      values = {};
      place = null;
      try {
        storage.removeItem(KEY_INPUTS);
        storage.removeItem(KEY_PLACE);
      } catch {
        /* nothing stored */
      }
    },
  };
}
