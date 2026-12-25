// Operator switches, read from public/provoz.json: {"vypnuto": {"<job id>": "<date and reason>"}}.
// The file is always deployed, so a missing or unreadable one is an error: a job that was switched off
// must never come back because of a typo.

export async function loadProvoz(base, fetchFn = (...a) => fetch(...a)) {
  const res = await fetchFn(`${base}provoz.json`, { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`provoz.json: ${res.status}`);
  const off = (await res.json())?.vypnuto;
  if (!off || typeof off !== 'object' || Array.isArray(off)) throw new Error('provoz.json: missing "vypnuto"');
  return off;
}

export const OFF_TEXT = 'Tuhle práci teď opravujeme, výsledek neukazujeme.';

/** Switched-off jobs keep their name in the list of jobs that are not judged, and get no state. */
export const switchOff = (result, off) => ({
  ...result,
  karty: result.karty.map((k) => (Object.hasOwn(off, k.id) ? { ...k, nejde_spocitat: OFF_TEXT } : k)),
});
