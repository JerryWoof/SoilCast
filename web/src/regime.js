// The Agriculture / Construction switch. Self-contained: state, storage and the header control.
// The URL key r=z|s wins over the saved choice; only a click saves, never a link someone sent.

import { t } from './i18n.js';

export const REGIMES = ['z', 's'];
export const REGIME_KEY = 'pudomer.regime';

export const pickRegime = (fromUrl, stored) => (REGIMES.includes(fromUrl) ? fromUrl : REGIMES.includes(stored) ? stored : 'z');

const ICONS = {
  z: '<path d="m10 11 11 .9a1 1 0 0 1 .8 1.1l-.665 4.158a1 1 0 0 1-.988.842H20"/><path d="M16 18h-5"/><path d="M18 5a1 1 0 0 0-1 1v5.573"/><path d="M3 4h8.129a1 1 0 0 1 .99.863L13 11.246"/><path d="M4 11V4"/><path d="M7 15h.01"/><path d="M8 10.1V4"/><circle cx="18" cy="18" r="2"/><circle cx="7" cy="15" r="5"/>',
  s: '<path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5"/><path d="M14 6a6 6 0 0 1 6 6v3"/><path d="M4 15v-3a6 6 0 0 1 6-6"/><rect x="2" y="15" width="20" height="4" rx="1"/>',
}; // Lucide icons (ISC)

const read = () => {
  try {
    return globalThis.localStorage?.getItem(REGIME_KEY) ?? null;
  } catch {
    return null;
  }
};

// The header has no room for words on narrow screens: there the switch sits in the status line.
export const NARROW = '(max-width: 900px)';
function moveWhenNarrow(host) {
  const slot = globalThis.document?.getElementById('regimeslot');
  const mq = globalThis.matchMedia?.(NARROW);
  if (!slot || !mq) return;
  const home = document.createComment('regime');
  host.before(home);
  const place = () => (mq.matches ? slot.append(host) : home.after(host));
  mq.addEventListener('change', place);
  place();
}

export function initRegime(host, fromUrl, onChange) {
  let current = pickRegime(fromUrl, read());
  const paint = () => {
    host?.querySelectorAll('[data-r]').forEach((b) => {
      const on = b.dataset.r === current;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
  };
  const set = (r, { save = false } = {}) => {
    if (!REGIMES.includes(r)) return;
    if (save) {
      try {
        globalThis.localStorage?.setItem(REGIME_KEY, r);
      } catch {
        /* keep for this visit only */
      }
    }
    if (r === current) return;
    current = r;
    paint();
    onChange(r);
  };
  if (host) {
    host.className = 'regimesw';
    host.setAttribute('role', 'radiogroup');
    host.setAttribute('aria-label', t('regime.label'));
    host.innerHTML = REGIMES.map((r) => `<button type="button" role="radio" data-r="${r}" title="${t(`regime.${r}`)}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[r]}</svg><span class="long">${t(`regime.${r}`)}</span><span class="short">${t(`regime.${r}.short`)}</span></button>`).join('');
    host.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (b) set(b.dataset.r, { save: true });
    });
    host.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      set(current === 'z' ? 's' : 'z', { save: true });
      host.querySelector(`[data-r="${current}"]`).focus();
    });
    moveWhenNarrow(host);
    paint();
  }
  return { get: () => current, set };
}
