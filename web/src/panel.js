// The point panel: profile, 7-day charts and decision cards for one grid cell.

import './soilpit.css';
import { bandChart, barChart, soilPitChart, pitLegend, pitDetails, seriesChart, attachTooltips } from './charts.js';
import { soilOf, mapSoil, simulatedLine, applyOption, optionLabel, describeTexture, shareText, coverOption, gwText, plainTexture, classColor, textureInk, textureGroup } from './soil.js';
import { t, tp, fmtPct, fmtInt, locale } from './i18n.js';
import { eraEn } from './lang/data-en.js';
import { getLang } from './i18n.js';
import {
  CROPS, RAIN_DEFAULT, coverName, confName, textureOf, STATUS, FLAG, has, fmtNum, vvkWord,
  climRows, pctWord, sowingDay, sowingRegion, winter, trafficability, TRAFFIC_DEFAULT, nConditions, frozenAt, irrigation, IRRIGATION_RAIN, dayRain, rain48,
} from './cards.js';
import { loadSettings, saveSettings, DEFAULTS } from './settings.js';
import { hasErosion, forecastDays, dayLines, longTermText, lpisText, actualLossText, hasVumop, foldHint, LPIS_URL, VUMOP_URL } from './erosion.js';
import { climReference, inDroughtSeason, droughtLabel } from './manifest.js';
import { probText, probLevel } from './ens.js';
import { formatBpej, krLine, calendarBan, typeShort, nTypes, krNames } from './bpej.js';
import { winterMatters, erosionMatters, linkedSection, DROUGHT_NOTE_FROM } from './mode.js';
import { TILES, cardsOf, knownUntil, nextDate, offered, plotFacts, verdictOf } from './work/pick.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const deg = (v) => (v === null || v === undefined ? '—' : `${fmtNum(v)} °C`);
const pct = fmtPct;
const nvzUrl = () => t('nvz.url');
const ICON = { ok: '✓', border: '!', bad: '✕', none: '–' };
// Which ">" sections are open, kept per visitor (storage can be missing or throw). The construction
// rows are kept only while the tab lives: a new visit starts with everything closed.
const OPEN_KEY = 'soilcast.panel.open.v2';
const JOBS_KEY = 'pudomer.jobs.open';
const ofJobs = (id) => /^(card-[arw]-|w-)/.test(id);
const openDetails = new Set([...loadOpen('localStorage', OPEN_KEY), ...loadOpen('sessionStorage', JOBS_KEY)]);
function loadOpen(store, key) {
  try {
    // v1 started with the profile open and stored that default; v2 only holds sections the visitor opened.
    const v = JSON.parse(globalThis[store]?.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function saveOpen() {
  try {
    globalThis.localStorage?.setItem(OPEN_KEY, JSON.stringify([...openDetails].filter((x) => !ofJobs(x))));
    globalThis.sessionStorage?.setItem(JOBS_KEY, JSON.stringify([...openDetails].filter(ofJobs)));
  } catch {
    /* ignore */
  }
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function pill(status, text) {
  return `<span class="pill ${status}"><i aria-hidden="true">${ICON[status]}</i>${esc(text)}</span>`;
}

const CHEV = '<span class="chev" aria-hidden="true">›</span>';

/** A collapsed section: one summary row with a ">" that opens the body. */
function fold(id, title, body, hint = '', cls = '', attrs = '') {
  return `<details class="fold${cls ? ` ${cls}` : ''}" data-id="${id}"${attrs ? ` ${attrs}` : ''}>
    <summary><span class="ftitle">${title}</span>${hint ? `<span class="fhint">${hint}</span>` : ''}${CHEV}</summary>
    <div class="fbody">${body}</div>
  </details>`;
}

function coords(lat, lng) {
  return t('coords', { lat: fmtNum(lat, 4), lng: fmtNum(lng, 4) });
}

function header(state, extra = '') {
  const { lat, lng } = state.point;
  const grab = `<button class="grab" type="button" data-act="collapse" aria-expanded="${!state.sheetCollapsed}" aria-label="${t(state.sheetCollapsed ? 'panel.expand' : 'panel.collapse')}"></button>`;   // phones only (CSS)
  return `${grab}<div class="phead">
      <div><h2 tabindex="-1">${t('panel.title')}</h2><p class="coords">${coords(lat, lng)}${extra}</p></div>
      <button class="close" type="button" data-act="close" aria-label="${t('panel.close')}">×</button>
    </div>`;
}

function message(state, title, text) {
  return `${header(state)}<div class="pmsg"><h3>${esc(title)}</h3><p>${text}</p></div>`;
}

export function renderPanel(el, state) {
  const scroll = el.scrollTop;
  el.innerHTML = panelHtml(state);
  // a message (outside CZ, no data, error) is read together with the focused panel heading
  const msg = el.querySelector('.pmsg');
  if (msg) {
    msg.id = 'pmsg';
    el.querySelector('h2')?.setAttribute('aria-describedby', 'pmsg');
  }
  el.querySelectorAll('details[data-id]').forEach((d) => {
    if (openDetails.has(d.dataset.id)) d.open = true;
  });
  el.scrollTop = scroll;
}

function panelHtml(state) {
  const P = state.point;
  if (!P.inside) return message(state, t('panel.outside'), t('panel.outside.text'));
  if (!state.status.hasData)
    return message(state, t('panel.nodata.title'), t('panel.nodata.text'));
  if (P.loading) return `${header(state)}<div class="pmsg loading"><span class="spinner" aria-hidden="true"></span>${t('panel.loading')}</div>`;
  if (P.error) return message(state, t('panel.error.title'), `${t('panel.error.text')} <span class="muted">(${esc(P.error)})</span>`);
  if (P.water) {
    const w = P.water;
    const name = w.name ? `<p class="wname">${esc(w.name)}</p>` : '';
    return `${header(state)}<div class="pmsg water"><h3>${t('water.title')}</h3>${name}<p>${t('water.text')}</p></div>`;
  }
  if (P.noData) {
    const synth = state.status.synthetic ? ` ${t('panel.none.synth')}` : '';
    return message(state, t('panel.none.title'), `${t('panel.none.text')}${synth}`);
  }

  const anyData = P.cell.daily.t?.t5_min?.some((v) => v !== null && v !== undefined) || P.cell.daily.vvk?.['0-40']?.some((v) => v !== null && v !== undefined);
  if (!anyData) return message(state, t('panel.none.title'), t('panel.none.water'));

  const opt = selectedOption(P);
  const p = applyOption(P.cell, opt, state.manifest?.blocks?.format?.daily);
  if (state.regime === 's') return buildingHtml(state, p, opt);
  if (state.mode === 'simple') return simpleHtml(state, p, opt);
  const s = p.static;
  const d = state.day;
  const lab = state.labels[d];
  const settings = loadSettings();
  const elev = s.elev !== null ? ` · ${Math.round(s.elev)} ${t('elev')}` : '';
  const tex = textureOf(s.texture);

  const chips = [
    `<span class="chip tipped" tabindex="0" data-tip="${esc(t('chip.cover.tip'))}">${t('chip.cover', { cover: coverName(s.cover) ?? '—', how: t(opt ? 'chip.cover.own' : 'chip.cover.est') })}</span>`,
    tex ? `<span class="chip tipped" tabindex="0" data-tip="${esc(t('chip.soil.tip'))}">${t('chip.soil', { name: tex[0], weight: tex[1] })}</span>` : '',
    s.awc100 !== null ? `<span class="chip tipped" tabindex="0" data-tip="${esc(t('chip.awc.tip'))}">${t('chip.awc', { a40: Math.round(s.awc40), a100: Math.round(s.awc100) })}</span>` : '',
    s.confidence !== null ? `<span class="badge conf${s.confidence} tipped" tabindex="0" data-tip="${esc(t('chip.conf.tip'))}">${t('chip.conf', { level: confName(s.confidence) })}</span>` : '',
  ].join('');

  return `${header(state, elev)}
    ${optBanner(P, opt, state)}
    ${dayNav(state)}
    ${heroTiles(p, d, lab)}
    ${dayStrip(p, state)}
    ${profileSection(p, d, settings, state, opt)}
    ${weekSection(p, state, settings)}
    <h3 class="sec">${t('sec.decide')}</h3>
    <div class="cards">
    ${sowingCard(p, state, settings)}
    ${winterCard(p, state)}
    ${trafficCard(p, state, settings)}
    ${nCard(p, state, settings)}
    ${irrigationCard(p, state, settings)}
    </div>
    <h3 class="sec">${t('sec.more')}</h3>
    <div class="folds">
    ${ensSection(state)}
    ${climSection(state, p, d)}
    ${vegSection(state, p, d)}
    ${erosionSection(state, p, d)}
    ${fold('soil', t('sec.soil'), `<div class="chips">${chips}</div>${soilLines(state, p, opt)}`, soilHint(state))}
    ${stationSection(state)}
    </div>
    ${panelFoot()}`;
}

function dayNav(state) {
  const d = state.day;
  const lab = state.labels[d];
  return `<div class="daynav">
      <button type="button" data-day="${d - 1}" ${d === 0 ? 'disabled' : ''} aria-label="${t('daynav.prev')}">‹</button>
      <div><strong>${lab.rel ? `${lab.rel} · ${esc(lab.long)}` : esc(cap(lab.long))}</strong>${d > 0 ? `<span class="muted"> · ${t('daynav.fcday', { n: d })}</span>` : ''}</div>
      <button type="button" data-day="${d + 1}" ${d >= state.labels.length - 1 ? 'disabled' : ''} aria-label="${t('daynav.next')}">›</button>
    </div>`;
}

// Caveats are the same in both views.
function panelFoot() {
  return `<footer class="pfoot">
      <p><span class="beta">${t('beta')}</span> ${t('foot.beta', { links: `<a href="${t('url.intersucho')}" target="_blank" rel="noopener">Intersucho</a>, <a href="https://agropocasi.cz/" target="_blank" rel="noopener">Agropočasí</a>` })}</p>
      <p>${t('foot.soilmap')}</p>
      <p>${t('foot.disclaimer')}</p>
    </footer>`;
}

// ---------- overview ----------
function simpleHtml(state, p, opt) {
  const s = p.static;
  const d = state.day;
  const lab = state.labels[d];
  const settings = loadSettings();
  const elev = s.elev !== null ? ` · ${Math.round(s.elev)} ${t('elev')}` : '';
  const month = Number(String(lab.date).slice(5, 7));
  return `${header(state, elev)}
    ${optBanner(state.point, opt, state)}
    ${dayNav(state)}
    ${heroTiles(p, d, lab, true)}
    ${dayStrip(p, state)}
    ${simpleNotes(state, p, opt)}
    <h3 class="sec">${t('sec.decide')}</h3>
    <div class="cards">
    ${sowingCard(p, state, settings, true)}
    ${trafficCard(p, state, settings, true)}
    ${irrigationCard(p, state, settings, true)}
    ${winterMatters(p, state.labels, month) ? winterCard(p, state, true) : ''}
    </div>
    ${miniProfile(p, d)}
    ${simpleFolds(state, p, opt, settings)}
    <div class="moremode">
      <button type="button" class="linkbtn" data-act="mode-full">${t('mode.more')}</button>
    </div>
    ${panelFoot()}`;
}

/** Erosion when it matters, plus the section with the values of a layer the overview has no button for. */
function simpleFolds(state, p, opt, settings) {
  const d = state.day;
  const linked = linkedSection(state.layer);
  const body = [
    linked === 'profile' ? profileSection(p, d, settings, state, opt) : '',
    linked === 'clim' ? climSection(state, p, d) : '',
    linked === 'erosion' || erosionMatters(p, d) ? erosionSection(state, p, d) : '',
  ].join('');
  return body ? `<div class="folds">${body}</div>` : '';
}

/** What the overview must not lose: drought, water cell, missing soil map, how sure the estimate is. */
function simpleNotes(state, p, opt) {
  const s = p.static;
  const base = state.point.cell.static;
  const out = [];
  const m = state.manifest;
  const c = climRows(p, state.day);
  if (c.drought !== null && c.drought >= DROUGHT_NOTE_FROM && inDroughtSeason(m, state.labels[state.day]?.date)) {
    out.push(`<p class="snote warn"><b>${esc(droughtLabel(m, getLang()) ?? '')}:</b> S${c.drought - 1} · ${t(`drought.c.${c.drought}`)}</p>`);
  }
  if (base.water === 1) out.push(`<p class="snote">${t('line.water')}</p>`);
  if ('soil_src' in base && !base.soil_src && opt?.kind !== 'soil') out.push(`<p class="snote warn">${t('mode.nomap')} <button type="button" class="linkbtn" data-act="mode-full" data-to="picker">${t('mode.nomap.pick')}</button></p>`);
  const tex = textureOf(s.texture);
  const conf = s.confidence !== null && s.confidence !== undefined ? t('chip.conf', { level: confName(s.confidence) }) : '';
  const line = [tex ? t('mode.soil', { name: tex[0] }) : '', conf].filter(Boolean).join(' · ');
  if (line) out.push(`<p class="snote soil${s.confidence === 0 ? ' warn' : ''}">${line}</p>`);
  return out.length ? `<div class="snotes">${out.join('')}</div>` : '';
}

// ---------- simplified soil profile (overview) ----------
// One table: each row has the soil, its moisture and its temperature. The depths are the ones the
// moisture is published for, so no number here is derived from another.
const BANDS = [
  { from: 0, to: 10, label: '0–10', t: 't5', vvk: '0-10' },
  { from: 0, to: 40, label: '0–40', t: 't20', vvk: '0-40' },
  { from: 0, to: 100, label: '0–100', t: 't50', vvk: '0-100' },
  { from: 100, to: 200, label: '100–200', t: 't150', vvk: null },
];

/** The class that fills most of the band. */
function bandClass(layers, from, to) {
  const thick = new Map();
  for (const l of layers) {
    const cm = Math.min(l.to, to) - Math.max(l.from, from);
    if (cm > 0 && l.cls !== null) thick.set(l.cls, (thick.get(l.cls) ?? 0) + cm);
  }
  return [...thick].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function miniProfile(p, d) {
  const soil = soilOf(p.static);
  if (!soil.hasLayers) return '';
  const tt = p.daily.t;
  const temp = (k) => tt[k]?.[d] ?? (tt[`${k}_min`]?.[d] != null && tt[`${k}_max`]?.[d] != null ? (tt[`${k}_min`][d] + tt[`${k}_max`][d]) / 2 : null);
  const rows = BANDS.map((b) => {
    const rock = soil.bedrock !== null && soil.bedrock <= b.from;
    const cls = rock ? null : bandClass(soil.layers, b.from, b.to);
    if (!rock && cls === null) return '';
    const inBand = soil.layers.filter((l) => l.from < b.to && l.to > b.from);
    const stones = rock ? 0 : Math.round(inBand.reduce((a, l) => a + l.cfvo * (Math.min(l.to, b.to) - Math.max(l.from, b.from)), 0) / (b.to - b.from));
    const v = b.vvk && !rock ? p.daily.vvk?.[b.vvk]?.[d] ?? null : null;
    const moist = v === null ? '' : `<span class="mm"><b>${v > 100 ? t('moist.overfc') : pct(v)}</b> ${v > 100 ? pct(v) : vvkWord(v).toLowerCase()}<span class="vtrack"><span class="vfill${v > 100 ? ' over' : ''}" style="width:${Math.max(0, Math.min(100, (v / 130) * 100))}%"></span><span class="vfc" style="left:${(100 / 130) * 100}%"></span></span></span>`;
    const facts = [
      stones >= 5 ? t('soil.stony', { n: stones }) : '',
      !rock && soil.bedrock !== null && soil.bedrock < b.to ? t('soil.rock', { z: Math.round(soil.bedrock) }) : '',
    ].filter(Boolean);
    const value = temp(b.t);
    const colour = rock ? '' : ` style="background:${classColor(cls)};color:${textureInk(textureGroup(cls))}"`;
    return `<li><span class="mz${rock ? ' rock' : ''}"${colour}>${b.label}<small> cm</small></span>
      <span class="mw"><span class="mn"><b>${rock ? cap(t('pit.rock')) : cap(plainTexture(cls))}</b>${facts.length ? ` <span class="muted">${facts.join(' · ')}</span>` : ''}</span>${moist}</span>
      <span class="mt">${value === null ? '' : `${fmtNum(value, 0)} °C`}</span></li>`;
  }).join('');
  const water = soil.gw !== null ? `<p class="snote">${esc(cap(gwText(soil, 'soil.gw')))}</p>` : '';
  return `<h3 class="sec">${t('sec.profile')} <span class="muted">${t('mini.head')}</span></h3><ol class="mprof">${rows}</ol>${water}`;
}

// ---------- construction ----------
// The same header, days, tiles, cards and folds as above; only the decisions differ (work/).
function airTile(air) {
  return `<div class="tile moist">
      <span class="tl">${t('tile.air')}</span>
      <span class="tv">${fmtNum(air.min, 0)} – ${fmtNum(air.max, 0)}<small> °C</small></span>
      <span class="ts">${air.gust === null ? '' : t('tile.gust', { v: fmtNum(air.gust, 0) })}</span>
    </div>`;
}

const czech = () => (getLang() === 'cs' ? '' : ' lang="cs"');

// The basic view keeps what decides: the verdict, its main reason, a better day and the days ahead.
// Further reasons, what it was worked out for and the inputs are in the detailed view; an input the
// job cannot be judged without stays.
// what one job says: the verdict, a better day, the days ahead and what it is judged from
function jobParts(c, state) {
  const simple = state.mode === 'simple';
  const better = c.better ? state.labels.findIndex((l) => l.date === c.better.day) : -1;
  const facts = [...new Set([c.grey, c.verdict, ...c.why].filter(Boolean))].slice(0, simple ? 1 : undefined);
  return {
    simple,
    body: `${facts.map((x, i) => `<p class="${i ? 'fact' : 'verdict'}"${czech()}>${esc(x)}</p>`).join('')}${better >= 0 ? `<p><button type="button" class="linkbtn" data-day="${better}">${t('work.better', { day: esc(c.better.name) })}</button></p>` : ''}${!simple && c.assumed.length ? `<p class="fine">${t('work.assumed')} <span${czech()}>${esc(c.assumed.join(' · '))}</span></p>` : ''}${c.ask ? c.inputs : ''}${c.todo.length ? `<div class="todo"><b>${t('work.todo')}</b><ul${czech()}>${c.todo.slice(0, simple ? 2 : undefined).map((x) => `<li><strong>${esc(x.name)}.</strong> ${esc(x.why)}</li>`).join('')}</ul></div>` : ''}`,
    stripHtml: c.days ? strip(state, (k) => c.days[state.labels[k].date] ?? { status: 'none', text: '—' }) : '',
    settingsHtml: c.ask ? '' : c.inputs,
  };
}

function jobCard(c, state, group) {
  return card({
    id: `w-${group}-${c.id}`,
    title: `<span${czech()}>${esc(c.title)}${c.about ? `<small>${esc(c.about)}</small>` : ''}</span>`,
    status: c.status,
    statusText: c.text,
    editLabel: t('work.edit'),
    ...jobParts(c, state),
  });
}

// the only job of its group needs no row of its own: it stands directly in the group
function jobInline(c, state, group) {
  const x = jobParts(c, state);
  const edit = x.settingsHtml && !x.simple ? `<details class="edit" data-id="w-${group}-${c.id}"><summary>${t('work.edit')}</summary>${x.settingsHtml}</details>` : '';
  return `${x.body}${x.stripHtml}${edit}`;
}

const MARK = { bad: 'bad', part: 'bad', border: 'border', ok: 'ok', none: 'none', map: 'none' };

// the plot itself is not an activity: a few values about it stand on the start screen
function plotSummary({ view, p }) {
  const soil = soilOf(p.static);
  const facts = plotFacts(view.cards);
  const rows = [];
  // the values come from the rules in Czech; in English they are translated here
  const said = { 'může tu být': 'plot.v.may', 'nejspíš půjde': 'plot.v.likely', 'spíš nepůjde': 'plot.v.unlikely', nejisté: 'plot.v.unsure' };
  const word = (x) => (said[x] ? t(said[x]) : x && getLang() === 'en' ? x.replace(' až ', '–').replace(',', '.').replace(',', '.') : x);
  if (soil.hasLayers) {
    const cls = bandClass(soil.layers, 0, 100);
    if (cls !== null) rows.push([t('plot.soil'), cap(plainTexture(cls))]);
    if (soil.bedrock !== null && soil.bedrock < 200) rows.push([t('plot.rock'), `${t('plot.depth')} ${Math.round(soil.bedrock)} cm`]);
  }
  const water = soil.gw !== null ? gwText(soil, 'soil.gw') : word(facts.water);
  if (water) rows.push([t('plot.water'), water]);
  if (facts.frost) rows.push([t('plot.frost'), word(facts.frost)]);
  if (facts.soak) rows.push([t('plot.soak'), word(facts.soak)]);
  if (!rows.length && !facts.more.length) return '';
  return `<h3 class="sec">${t('plot.head')}</h3>
    <dl class="plot">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${facts.more.map((x) => `<p class="fact"${czech()}>${esc(x)}</p>`).join('')}
    <p class="fine">${t('plot.src')}</p>`;
}

// one row for one kind of work, in the form of the farming decisions: it opens into its jobs
function jobGroup(key, view, state) {
  const dates = state.labels.map((l) => l.date);
  const v = verdictOf(view.cards, key, dates[state.day]);
  const { main, related } = cardsOf(view.cards, key);
  const draw = (cards) => cards.map((c) => jobCard(c, state, key)).join('');
  // when it can be done, if not today; a claim about later days only as far as they are known
  const notes = [];
  if (v.status === 'bad' || v.status === 'part') {
    const next = nextDate(view.cards, key, dates, state.day);
    const until = !next && knownUntil(view.cards, key, dates, state.day);
    if (next) notes.push(cap(t('work.next', { day: state.labels[dates.indexOf(next)].long })));
    else if (until) notes.push(cap(t('work.never', { day: new Date(`${until}T12:00:00Z`).toLocaleDateString(locale(), { timeZone: 'UTC', day: 'numeric', month: 'numeric' }) })));
  }
  const watch = v.blocker ? `<span>${t('work.watch')} <span lang="cs">${esc(v.blocker)}</span></span>` : '';
  // a grey group names the job it is unsure about; a single job explains itself right below
  const open = v.status === 'none' && main.length > 1 ? main.filter((c) => (c.days?.[dates[state.day]]?.status ?? c.status) === 'none') : [];
  const unsure = open.length ? `<span>${t('work.unsure')} <span lang="cs">${esc(open.map((c) => c.title).join(', '))}</span></span>` : '';
  const note = [...notes.map(esc), unsure, watch].filter(Boolean).join(' · ');
  return card({
    id: `a-${key}`,
    title: t(`work.a.${key}`),
    status: MARK[v.status],
    statusText: t(`work.v.${v.status}`),
    body: `${note ? `<p class="fact">${note}</p>` : ''}${main.length === 1 ? jobInline(main[0], state, key) : draw(main)}${related.length && state.mode !== 'simple' ? fold(`card-r-${key}`, t('work.related'), draw(related), '', 'related') : ''}`,
  });
}

function jobList(view, state, p) {
  if (!view || view.loading) return `<p class="pmsg loading"><span class="spinner" aria-hidden="true"></span>${t('work.loading')}</p>`;
  if (view.error) return `<p class="snote warn">${t('work.error')}</p>`;
  if (!view.cards.length) {
    // jobs are judged from today on; a past day must say so instead of showing an empty panel
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
    if (state.labels[state.day].date >= today) return '';
    const now = state.labels.findIndex((l) => l.date === today);
    return `<p class="snote">${t('work.past')}</p>${now >= 0 ? `<button type="button" class="jback" data-day="${now}">${t('work.today')}</button>` : ''}`;
  }
  return `<h3 class="sec">${t('sec.decide')}</h3>${offered(view.cards).map((key) => jobGroup(key, view, state)).join('')}${plotSummary({ view, p })}`;
}

function buildingHtml(state, p, opt) {
  const s = p.static;
  const d = state.day;
  const lab = state.labels[d];
  const simple = state.mode === 'simple';
  const elev = s.elev !== null ? ` · ${Math.round(s.elev)} ${t('elev')}` : '';
  let view = null;
  try {
    view = state.point.work?.view({ cell: p, manifest: state.manifest, day: lab.date }) ?? null;
    if (state.point.workError) view = { error: true };
  } catch (err) {
    console.error(err);
    view = { error: true };
  }
  const note = view?.updating ? t('work.updating') : view?.until ? t('work.until', { day: view.until.name }) : '';
  // the same order as in farming: the day, its values, (details), the decisions, the rest
  const settings = loadSettings();
  return `${header(state, elev)}
    ${optBanner(state.point, opt, state)}
    ${dayNav(state)}
    ${heroTiles(p, d, lab, simple, view?.air ? airTile(view.air) : '')}
    ${dayStrip(p, state)}
    ${simple ? '' : `${profileSection(p, d, settings, state, opt)}${weekSection(p, state, settings, false)}`}
    ${note ? `<p class="snote">${note}</p>` : ''}
    <div class="cards">${jobList(view, state, p)}</div>
    ${simple
      ? `${miniProfile(p, d)}<div class="moremode"><button type="button" class="linkbtn" data-act="mode-full">${t('work.more')}</button></div>`
      : `<h3 class="sec">${t('sec.more')}</h3><div class="folds">${fold('soil', t('sec.soil'), soilLines(state, p, opt), soilHint(state))}</div>`}
    <footer class="pfoot">
      <p>${t('foot.soilmap')}</p>
      <p>${t('foot.disclaimer')}</p>
      <p>${t('work.src')} <a href="https://www.ecmwf.int/" target="_blank" rel="noopener">ECMWF</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</p>
      ${view?.stored ? `<p>${t('work.stored')} <button type="button" class="linkbtn" data-act="work-clear">${t('work.clear')}</button></p>` : ''}
    </footer>`;
}

// ---------- hero ----------
function heroTiles(p, d, lab, simple = false, second = '') {
  const tt = p.daily.t;
  const v40 = p.daily.vvk?.['0-40']?.[d];
  const lo = p.daily.vvk_lo?.['0-40']?.[d];
  const hi = p.daily.vvk_hi?.['0-40']?.[d];
  const f = p.daily.flags?.value?.[d];
  const frozen = frozenAt(p, d);
  const rain = dayRain(p, d);
  const r48 = rain48(p, d);
  const rainTile = rain === null || rain === undefined ? '' : `<div class="tile rain">
      <span class="tl">${t('tile.rain')}</span>
      <span class="tv">${fmtNum(rain, 1)}<small> mm</small></span>
      <span class="ts">${r48 !== null ? t(lab?.rel === t('day.today') ? 'tile.rain48' : 'tile.rain48.next', { mm: fmtNum(r48, 1) }) : ''}</span>
    </div>`;
  const w = winter(p, d);
  const flags = [
    frozen || w.frostDepth ? `<span class="flag frost">❄ ${w.frostDepth >= 10 ? t('winter.s.deep', { n: w.frostDepth }) : t('tile.frozen')}</span>` : '',
    w.snow ? `<span class="flag snow">${t('flag.snow', { n: w.snow })}</span>` : '',
  ].join('');
  const has40 = v40 !== null && v40 !== undefined;
  const range = lo !== null && lo !== undefined ? t('tile.range', { lo: Math.round(lo), hi: Math.round(hi) }) : '';
  // the overview leads with the word, the full view with the number
  const moist = simple && has40
    ? `<span class="tv word">${vvkWord(v40)}</span>
      <span class="ts">${t('mode.awc', { v: pct(v40) })}${range ? ` · ${range}` : ''}</span>`
    : `<span class="tv">${has40 ? Math.round(v40) : '—'}<small> ${t('unit.vvk')}</small></span>
      <span class="ts">${vvkWord(v40)}${range ? ` · ${range}` : ''}</span>`;
  return `${flags ? `<div class="flags">${flags}</div>` : ''}<div class="tiles">
    <div class="tile temp">
      <span class="tl">${t('tile.temp')}</span>
      <span class="tv">${fmtNum(tt.t5_min[d])}<small> ${t('to')} </small>${fmtNum(tt.t5_max[d])}<small> °C</small></span>
      <span class="ts">${t('tile.temp.sub')}${frozen ? ` · <b>${t('tile.frozen')}</b>` : ''}</span>
    </div>
    ${second || `<div class="tile moist">
      <span class="tl">${t('tile.moist')} <span class="beta">${t('beta')}</span></span>
      ${moist}
    </div>`}
    ${rainTile}
  </div>`;
}

// ---------- profile ----------
const DEPTH_ROWS = [
  { z: 2, min: 't2_min', max: 't2_max', theta: '2' },
  { z: 5, min: 't5_min', max: 't5_max', theta: '5' },
  { z: 10, min: 't10_min', max: 't10_max', theta: '10' },
  { z: 20, mean: 't20', theta: '20' },
  { z: 30, mean: 't30', theta: '30', interp: true },
  { z: 50, mean: 't50', theta: '50' },
  { z: 75, mean: 't75', theta: '75', interp: true },
  { z: 100, mean: 't100', theta: '100' },
];

function profileSection(p, d, settings, state, opt) {
  const tt = p.daily.t;
  const th = p.daily.theta ?? {};
  const rows = DEPTH_ROWS.map((r) => {
    const min = r.min ? tt[r.min]?.[d] ?? null : null;
    const max = r.max ? tt[r.max]?.[d] ?? null : null;
    const mean = r.mean ? tt[r.mean]?.[d] ?? null : min !== null && max !== null ? (min + max) / 2 : null;
    return { z: r.z, interp: r.interp, min, max, mean, th: th[r.theta]?.[d] ?? null };
  });
  const deep = [150, 200].map((z) => ({ z, mean: tt[`t${z}`]?.[d] ?? null, anom: p.daily.deep_anom?.[String(z)]?.[d] ?? null }));
  const soil = soilOf(p.static);
  const pit = soilPitChart({ soil, depths: [...rows, ...deep], title: t('pit.title', { desc: describeTexture(soil) }) });
  const layers = ['0-10', '0-40', '0-100']
    .map((L) => {
      const v = p.daily.vvk?.[L]?.[d] ?? null;
      const lo = p.daily.vvk_lo?.[L]?.[d] ?? null;
      const hi = p.daily.vvk_hi?.[L]?.[d] ?? null;
      const mm = p.daily.avail_mm?.[L]?.[d] ?? null;
      const scale = (x) => Math.max(0, Math.min(100, (x / 130) * 100));
      const name = state.regime === 's' ? '' : t(`moist.bar.${L}`); // seedbed and root zone are farming words
      return `<div class="vbar tipped" tabindex="0" data-tip="${esc(t('moist.tip', { L, v: pct(v), lo: pct(lo), hi: pct(hi), mm: mm !== null ? t('moist.tip.mm', { mm: Math.round(mm) }) : '' }))}">
        <div class="vlab"><b>${L.replace('-', '–')} cm</b> <span class="muted">${name}</span></div>
        <div class="vtrack">
          <span class="vfill${v > 100 ? ' over' : ''}" style="width:${scale(v ?? 0)}%"></span>
          ${lo !== null && hi !== null ? `<span class="vrange" style="left:${scale(lo)}%;width:${scale(hi) - scale(lo)}%"></span>` : ''}
          <span class="vfc" style="left:${scale(100)}%" title="${t('moist.fc')}"></span>
        </div>
        <div class="vval"><b>${v === null ? '—' : v > 100 ? t('moist.overfc') : pct(v)}</b><span class="muted">${v > 100 ? pct(v) : vvkWord(v)}${mm !== null ? ` · ${Math.round(mm)} mm` : ''}</span></div>
      </div>`;
    })
    .join('');
  const body = `${picker(state, opt)}<div class="pitwrap">${pit}</div>
    ${pitLegend(soil)}
    ${pitDetails(soil)}
    <p class="fine">${t('pit.fine')}</p>
    <h4>${t('moist.title')} <span class="muted">${t('moist.unit')}</span></h4>
    <div class="vbars">${layers}</div>
    <p class="fine">${t('moist.fine')}</p>`;
  return fold('profile', t('sec.profile'), body, esc(describeTexture(soil)));
}

// ---------- climatology, GDD and ET (format 1.6; absent in older data) ----------
const signed = (v, dg = 1) => (v > 0 ? '+' : '') + fmtNum(v, dg);

function climSection(state, p, d) {
  const m = state.manifest;
  const c = climRows(p, d);
  const date = state.labels[d]?.date;
  const season = m?.climatology ? inDroughtSeason(m, date) : false;
  const hasDrought = c.drought !== null && season;
  const offNote = m?.climatology && !season && p.daily.drought ? `<p class="fine">${t('drought.off')}</p>` : '';
  if (c.pct40 === null && c.pct100 === null && c.anom === null && !hasDrought) return '';
  const ref = esc(climReference(m));
  const row = (label, value, extra = '', tip = '') => `<div class="climrow${tip ? ` tipped" tabindex="0" data-tip="${esc(tip)}` : ''}"><span>${label}</span><b>${value}${extra ? ` <span class="muted">${extra}</span>` : ''}</b></div>`;
  const rows = [];
  if (c.pct40 !== null) rows.push(row(t('clim.pct', { L: '0–40' }), t('clim.pct.v', { n: c.pct40 }), pctWord(c.pct40), t('clim.pct.tip', { ref: climReference(m) })));
  if (c.pct100 !== null) rows.push(row(t('clim.pct', { L: '0–100' }), t('clim.pct.v', { n: c.pct100 }), pctWord(c.pct100), t('clim.pct.tip', { ref: climReference(m) })));
  if (c.anom !== null) rows.push(row(t('clim.anom'), `${signed(c.anom)} °C`, '', t('clim.anom.tip')));
  let droughtHtml = '';
  if (hasDrought) {
    const stops = m.maps?.layers?.find((l) => l.id === 'drought')?.legend?.stops ?? [];
    const col = stops.find(([v]) => v === c.drought)?.[1];
    const word = c.drought === 0 ? t('drought.c.0') : `S${c.drought - 1} · ${t(`drought.c.${c.drought}`)}`;
    droughtHtml = `<div class="climrow"><span class="exact">${esc(droughtLabel(m, getLang()) ?? '')}</span><b><span class="dpill"${col && c.drought > 0 ? ` style="background:${col};color:${c.drought >= 4 ? '#fff' : '#1c1a17'}"` : ''}>${esc(word)}</span></b></div><p class="fine">${t('drought.note')}</p>`;
  }
  const hint = c.pct40 !== null ? t('clim.pct.v', { n: c.pct40 }) : c.anom !== null ? `${signed(c.anom)} °C` : '';
  const body = `${rows.join('')}${droughtHtml}${offNote}<p class="fine" title="${ref}">${t('clim.fine', { ref: climReference(m) })}</p>`;
  return fold('clim', t('sec.clim'), body, esc(hint), 'clim');
}

function vegSection(state, p, d) {
  const c = climRows(p, d);
  if (c.et0 === null && c.eta === null && c.etdef === null && !c.gdd) return '';
  let gdd = '';
  if (c.gdd) {
    const cols = [['day', t('gdd.day')], ['jan', t('gdd.jan')], ['mar', t('gdd.mar')]].filter(([k]) => c.gdd.some((b) => b[k] !== null)); // hide columns without data
    const cell = (v) => `<td>${v === null ? '—' : fmtNum(v, 0 + (v < 10 && v % 1 ? 1 : 0))}</td>`;
    gdd = `<table class="climtable"><thead><tr><th>${t('gdd.base')}</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${c.gdd
      .map((b) => `<tr><td>${t('gdd.row', { b: b.base })}</td>${cols.map(([k]) => cell(b[k])).join('')}</tr>`)
      .join('')}</tbody></table><p class="fine">${t('gdd.fine')}</p>`;
  }
  const row = (label, value, tip = '') => `<div class="climrow${tip ? ` tipped" tabindex="0" data-tip="${esc(tip)}` : ''}"><span>${label}</span><b>${value}</b></div>`;
  const et = [
    c.et0 !== null ? row(t('et.et0'), `${fmtNum(c.et0, 1)} mm`, t('et.et0.tip')) : '',
    c.eta !== null ? row(t('et.eta'), `${fmtNum(c.eta, 1)} mm`, t('et.eta.tip')) : '',
    c.etdef !== null ? row(t('et.def'), `${signed(c.etdef, 0)} mm`, t('et.def.tip')) : '',
  ].join('');
  const hint = c.gdd?.find((b) => b.base === 5)?.jan != null ? t('gdd.hint', { n: fmtNum(c.gdd.find((b) => b.base === 5).jan, 0) }) : c.et0 !== null ? `ET₀ ${fmtNum(c.et0, 1)} mm` : '';
  const body = `${gdd}${et ? `<h4>${t('et.title')}</h4>${et}<p class="fine">${t('et.fine')}</p>` : ''}`;
  return fold('veg', t('sec.veg'), body, esc(hint), 'veg');
}

// ---------- experimental 10-day outlook ----------
function ensSection(state) {
  const E = state.point.ens;
  if (!E?.rows?.length) return '';
  const cell = (pr, kind) => {
    if (pr === null) return '<td class="ens-p">—</td>';
    const lv = probLevel(pr);
    const tone = kind === 'frost' ? (lv === 'high' ? 'bad' : lv === 'mid' ? 'warn' : '') : lv === 'high' ? 'ok' : lv === 'mid' ? 'warn' : '';
    return `<td class="ens-p ${tone}" title="${esc(t(`ens.w.${lv}`))}">${esc(probText(pr))}</td>`;
  };
  const rows = E.rows
    .map((r) => {
      const { p10, p50, p90 } = r.t10;
      const temp = p50 === null ? '—' : `<b>${esc(fmtNum(p50, 0))}</b>${p10 !== null && p90 !== null ? ` <span class="muted">(${esc(fmtNum(p10, 0))} … ${esc(fmtNum(p90, 0))})</span>` : ''}`;
      return `<tr><th scope="row"><span class="ew">${esc(cap(r.label.rel ?? r.label.weekday))}</span> <span class="muted">${esc(r.label.dm)}</span></th>${cell(r.frost5, 'frost')}${cell(r.sow, 'sow')}<td class="ens-t">${temp}</td></tr>`;
    })
    .join('');
  const v = E.verdict;
  const verify = v
    ? `<p class="fine">${t('ens.verify')} ${t(`ens.verify.temp.${v.temp}`)}${v.prob ? ` ${t(`ens.verify.prob.${v.prob === 'better' ? 'better' : 'notbetter'}`)}` : ''}</p>`
    : '';
  const body = `<p class="fine ens-note">${t(E.calibrated ? 'ens.note.cal' : 'ens.note')}</p>
    <div class="ens-wrap"><table class="ens-tab"><thead><tr><th scope="col">${t('ens.col.day')}</th><th scope="col">${t('ens.col.frost')}</th><th scope="col">${t('ens.col.sow')}</th><th scope="col">${t('ens.col.temp')}</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${verify}
    <p class="fine ens-credit">${esc(E.attribution)}</p>`;
  return fold('ens', t('ens.title'), body, t('ens.hint'), 'ens');
}

// ---------- erosion ----------
const ERO_LV = ['lv0', 'lv1', 'lv2', 'lv3'];

function erosionSection(state, p, d) {
  if (!hasErosion(p)) return '';
  const days = forecastDays(p.daily);
  // manifest day 0 can be yesterday (cycles at local midnight): the hint shows today
  const today = Math.max(0, state.labels.findIndex((l) => l.rel === t('day.today')));
  const hint = foldHint(p.daily, today);
  const cur = days[today] ?? {};
  const hintHtml = hint ? (cur.level >= 2 ? `<span class="warnword">${esc(hint)}</span>` : esc(hint)) : '';
  const chips = days.length
    ? `<div class="ero-days" role="group" aria-label="${esc(t('ero.fc.aria'))}">${days
        .map((x, k) => {
          const l = state.labels[k];
          if (!l) return '';
          const word = x.level === null ? t('ero.chip.none') : t(`ero.lvl.${x.level}`);
          const tip = x.level === null ? '' : t(x.possible ? 'ero.chip.tip.possible' : 'ero.chip.tip', { day: l.long, level: t(`ero.lvl.${x.level}`) });
          const cls = `ec ${x.level === null ? 'lvn' : ERO_LV[x.level]}${x.possible ? ' possible' : x.unsure ? ' unsure' : ''}${k === d ? ' on' : ''}`;
          return `<button type="button" class="${cls}" data-day="${k}" aria-pressed="${k === d}"${tip ? ` data-tip="${esc(tip)}"` : ''}>
            <span class="ew">${esc(cap(l.rel ?? l.weekday))}</span>
            <span class="el">${esc(word)}</span>
            <span class="ep">${x.possible ? t('ero.chip.possible') : ''}</span>
          </button>`;
        })
        .join('')}</div>`
    : '';
  const lines = dayLines(days[d]).map((x) => `<p class="sline">${esc(x)}</p>`).join('');
  const fc = chips ? `<h4>${t('ero.fc.title')}</h4>${chips}${lines}` : '';
  const lt = longTermText(p.static);
  const loss = actualLossText(p.static);
  const lpis = lpisText(p.static);
  const stat = `${lt ? `<p class="sline ero-lt">${lt}</p>` : ''}${loss ? `<p class="sline ero-loss tipped" tabindex="0" data-tip="${esc(t('ero.loss.tip'))}">${esc(loss)}</p>` : ''}${lpis ? `<p class="sline ero-lpis">${esc(lpis)}</p>` : ''}`;
  const limits = `<details class="ero-limits" data-id="ero-limits"><summary>${t('ero.limits')}</summary><ul>${[1, 2, 3, 4, 5, 6].map((n) => `<li>${t(`ero.limits.${n}`)}</li>`).join('')}</ul></details>`;
  const body = `${fc}${stat ? `<div class="ero-static">${stat}</div>` : ''}${limits}<p class="fine ero-credit">${hasVumop(p.static) ? t('ero.credit.vumop', { vurl: VUMOP_URL, url: LPIS_URL }) : t('ero.credit', { url: LPIS_URL })}</p>`;
  if (!fc && !stat) return '';
  return fold('erosion', t('sec.erosion'), body, hintHtml, 'erosion');
}

function soilHint(state) {
  const base = state.point.cell.static;
  if (!('soil_src' in base) && !('clay' in base)) return '';
  const m = mapSoil(base, state.manifest);
  return m.known ? esc(m.name) : t('map.unknown.short');
}

// ---------- soil map vs. simulated soil, options ----------
function selectedOption(P) {
  return P.optId ? P.options?.list?.find((o) => o.id === P.optId) ?? null : null;
}

function soilLines(state, p, opt) {
  const base = state.point.cell.static;
  if (!('soil_src' in base) && !('clay' in base)) return '';
  const m = mapSoil(base, state.manifest);
  const map = m.known
    ? `<b>${esc(m.lead)}:</b> ${esc(m.label)} – ${t('map.source')}: ${esc(m.credit)}`
    : `<b>${t('map.unknown')}</b>`;
  const g = Number.isFinite(base.geology) ? state.manifest?.geology?.[base.geology] : null;
  const geo = g ? `<p class="sline geo"><b>${t('line.geo')}:</b> ${esc(g.name)}${g.era ? ` <span class="muted">· ${esc(getLang() === 'en' ? eraEn(g.era) : g.era)}</span>` : ''}</p>` : '';
  const code = Number.isFinite(base.bpej) ? formatBpej(base.kr, base.bpej) : null;
  const region = krLine(base.kr);
  const bpej = code
    ? `<p class="sline bpej">${t('line.bpej', { code: esc(code), region: region ? `; ${esc(region)}` : '' })}</p>`
    : '';
  const water = base.water === 1 ? `<p class="sline water">${t('line.water')}</p>` : '';
  return `<div class="soillines">${water}<p class="sline map">${map}</p>${bpej}${geo}<p class="sline sim"><b>${t('line.sim')}:</b> ${esc(simulatedLine(p.static, state.manifest))}${opt ? ` <span class="muted">(${t('line.own')})</span>` : ''}</p></div>`;
}

let pickerPref = null;
export function resetPanelState() {
  pickerPref = null;
}

function optBanner(P, opt, state) {
  if (!opt) return '';
  const key = opt.kind === 'soil' ? 'opt.banner.soil' : 'opt.banner.cover';
  return `<div class="optbar" role="status"><span class="ob-l">${t(key, { label: esc(optionLabel(opt, state.manifest)) })}</span><button type="button" class="linkbtn" data-act="opt-reset">${t('opt.reset')}</button></div>`;
}

function picker(state, opt) {
  const P = state.point;
  const base = P.cell.static;
  const noMap = 'soil_src' in base && !base.soil_src;
  const o = P.options;
  const open = pickerPref ?? (noMap && !opt);
  let body;
  if (!o || o.status === 'loading') body = `<p class="fine"><span class="spinner" aria-hidden="true"></span> ${t('opt.loading')}</p>`;
  else if (o.status === 'none' || !o.list?.length) body = `<p class="fine">${t('opt.none')}</p>`;
  else {
    const soils = o.list.filter((x) => x.kind === 'soil');
    const covers = o.list.filter((x) => x.kind === 'cover');
    const mapName = mapSoil(base, state.manifest);
    const item = (id, name, desc, share, on) =>
      `<button type="button" class="opt" data-opt="${esc(id)}" aria-pressed="${on}"><span class="on" aria-hidden="true">${on ? '●' : '○'}</span><span class="otxt"><b>${esc(name)}</b>${desc ? `<span class="muted">${esc(desc)}</span>` : ''}${share ? `<span class="share">${esc(share)}</span>` : ''}</span></button>`;
    body = `<div class="optlist">${item('', t('opt.default'), mapName.known ? t('opt.default.map', { name: mapName.name }) : t('opt.default.likely'), '', !opt)}
      ${soils.map((x) => item(x.id, optionLabel(x, state.manifest), describeTexture(soilOf(x)), shareText(x), opt?.id === x.id)).join('')}</div>
      ${covers.length ? `<h4>${t('opt.covers')}</h4><div class="covers">${covers.map((x) => `<button type="button" class="cov" data-opt="${esc(x.id)}" aria-pressed="${opt?.id === x.id}">${esc(coverOption(x.cover))}</button>`).join('')}</div>` : ''}`;
  }
  const note = noMap ? `<p class="picknote">${t('opt.nomap')}</p>` : '';
  return `<details class="fold picker${noMap ? ' nomap' : ''}" data-id="picker" ${open ? `open${pickerPref === null ? ' data-auto="1"' : ''}` : ''}>
    <summary><span class="ftitle">${t('opt.summary')}</span>${opt ? `<span class="fhint">${esc(optionLabel(opt, state.manifest))}</span>` : noMap ? `<span class="fhint warnword">${t('opt.nomap.short')}</span>` : ''}${CHEV}</summary>
    <div class="fbody">
    ${note}
    <p class="fine">${t('opt.help')}</p>
    ${body}
    </div>
  </details>`;
}

// ---------- week ----------
// irrigationLine: the threshold of watering means something only in farming
function weekSection(p, state, settings, irrigationLine = true) {
  const labels = state.labels.map((l) => cap(l.rel ?? l.weekday));
  const nDays = state.labels.length;
  const tt = p.daily.t;
  const mid = tt.t5_min.map((v, k) => (v === null || tt.t5_max[k] === null ? null : (v + tt.t5_max[k]) / 2));
  const tChart = bandChart({
    labels,
    lo: tt.t5_min,
    hi: tt.t5_max,
    mid,
    unit: '°C',
    color: 'var(--temp)',
    selected: state.day,
    refs: [{ v: 0, label: '0 °C', cls: 'zero' }],
    tip: (k) => t('week.tip.temp', { day: state.labels[k].long, lo: deg(tt.t5_min[k]), hi: deg(tt.t5_max[k]) }),
    title: t('week.temp.title', { n: nDays }),
  });
  const v = p.daily.vvk?.['0-40'] ?? [];
  const lo = p.daily.vvk_lo?.['0-40'] ?? v;
  const hi = p.daily.vvk_hi?.['0-40'] ?? v;
  const trig = settings.irrigation.trigger;
  const vChart = bandChart({
    labels,
    lo,
    hi,
    mid: v,
    unit: t('unit.vvk'),
    color: 'var(--moist)',
    selected: state.day,
    refs: [{ v: 100, label: t('unit.fc'), cls: 'fc' }, ...(irrigationLine ? [{ v: trig, label: t('week.irr', { n: trig }), cls: 'trig' }] : [])],
    domain: [Math.max(0, Math.min(...lo.filter((x) => x !== null), trig) - 10), Math.max(...hi.filter((x) => x !== null), 100) + 8],
    tip: (k) => t('week.tip.moist', { day: state.labels[k].long, v: pct(v[k]), lo: pct(lo[k]), hi: pct(hi[k]) }),
    title: t('week.moist.title', { n: nDays }),
  });
  const pr = p.daily.precip?.mm ?? p.daily.precip?.value;
  const rainChart = pr
    ? barChart({
        labels,
        values: pr,
        unit: 'mm',
        color: 'var(--moist)',
        selected: state.day,
        tip: (k) => t('week.tip.rain', { day: state.labels[k].long, v: pr[k] === null ? '—' : `${fmtNum(pr[k], 1)} mm` }),
        title: t('week.rain.title', { n: nDays }),
      })
    : '';
  return fold('charts', t('sec.charts', { n: nDays }), `<div class="mini"><div class="minihead"><span class="key temp"></span>${t('week.temp')} <span class="muted">${t('week.temp.sub')}</span></div>${tChart}</div>
    <div class="mini"><div class="minihead"><span class="key moist"></span>${t('week.moist')} <span class="beta">${t('beta')}</span> <span class="muted">${t('week.moist.sub')}</span></div>${vChart}</div>
    ${rainChart ? `<div class="mini"><div class="minihead"><span class="key rain"></span>${t('week.rain')} <span class="muted">${t('week.rain.sub')}</span></div>${rainChart}</div>` : ''}`, '', 'charts');
}

/** Today + 5 days at a glance: 5 cm temperature range, 0–40 cm moisture, rain. Tap a day to select it. */
function dayStrip(p, state) {
  const tt = p.daily.t;
  const v = p.daily.vvk?.['0-40'] ?? [];
  const pr = p.daily.precip?.mm ?? p.daily.precip?.value;
  const r0 = (x) => (x === null || x === undefined ? '—' : Math.round(x));
  const cls = (x) => (x === null || x === undefined ? '' : x > 100 || x >= 70 ? 'wet' : x >= 50 ? 'ok' : x >= 30 ? 'dryish' : 'dry');
  const days = state.labels
    .map((l, k) => {
      const rain = pr?.[k];
      const tip = t('days.tip', { day: l.long, lo: deg(tt.t5_min[k]), hi: deg(tt.t5_max[k]), v: pct(v[k]), w: vvkWord(v[k]) });
      return `<button type="button" class="dd${k === state.day ? ' on' : ''}" data-day="${k}" aria-pressed="${k === state.day}" aria-label="${esc(`${cap(l.rel ?? l.weekday)}: ${tip}`)}">
        <span class="dw">${esc(cap(l.rel ?? l.weekday))}</span>
        <span class="dt">${r0(tt.t5_min[k])}–${r0(tt.t5_max[k])}</span>
        <span class="dv ${cls(v[k])}">${r0(v[k])} %</span>
        <span class="dr">${rain === null || rain === undefined ? '' : rain >= 0.5 ? `${fmtNum(rain, rain < 10 ? 1 : 0)} mm` : '–'}</span>
      </button>`;
    })
    .join('');
  return `<div class="dstrip" role="group" aria-label="${t('days.aria')}">
    <div class="dkey" aria-hidden="true"><span></span><span>${t('days.k.temp')}</span><span>${t('days.k.moist')}</span><span>${t('days.k.rain')}</span></div>
    ${days}</div>`;
}

// ---------- cards ----------
function strip(state, fn) {
  return `<div class="strip" role="group" aria-label="${t('strip.aria')}">${state.labels
    .map((l, k) => {
      const st = fn(k);
      return `<button type="button" class="sd ${st.status}${k === state.day ? ' on' : ''}" data-day="${k}" aria-pressed="${k === state.day}" aria-label="${esc(`${l.weekday}: ${st.text}`)}" data-tip="${esc(`${l.long}: ${st.text}`)}"><span>${esc(l.weekday)}</span><i aria-hidden="true">${ICON[st.status]}</i></button>`;
    })
    .join('')}</div>`;
}

function card({ id, title, status, statusText, body, why, after, settingsHtml, stripHtml, simple = false, own = false, caveat = '', editLabel = t('card.edit') }) {
  return `<details class="card fold ${status}" id="card-${id}" data-id="card-${id}">
    <summary><span class="dot ${status}" aria-hidden="true"></span><span class="ftitle">${title}</span>${pill(status, statusText)}${CHEV}</summary>
    <div class="fbody">
    ${body}
    ${stripHtml ?? ''}
    ${why && !simple ? `<p class="why"><b>${t('card.why')}</b> ${why}</p>` : ''}
    ${simple && caveat ? `<p class="why">${caveat}</p>` : ''}
    ${after ?? ''}
    ${settingsHtml && !simple ? `<details class="edit" data-id="${id}"><summary>${editLabel}</summary>${settingsHtml}</details>` : ''}
    ${simple && own ? `<p class="fine own">${t('mode.own')} <button type="button" class="linkbtn" data-act="mode-full" data-to="card-${id}">${t('card.edit')}</button></p>` : ''}
    </div>
  </details>`;
}

const sowText = (st) => t(`status.${st}`);
/** End a sentence with one full stop (Czech dates such as '10. 5.' already end with one). */
const dot = (s) => (s.endsWith('.') ? s : `${s}.`);

function sowingCard(p, state, settings, simple = false) {
  const crop = CROPS.find((c) => c.id === settings.crop) ?? CROPS[0];
  const th = { temp: crop.temp, days: crop.days, ...(settings.cropThresholds[crop.id] ?? {}) };
  const { kr, basis } = sowingRegion(p.static);
  const sowAt = (k) => sowingDay(p, k, crop, th, state.labels[k]?.date ?? null, kr);
  const r = sowAt(state.day);
  const outText = (x) => (x.season?.phase === 'winter' ? t('sow.s.winter') : x.cond ? t('sow.s.out') : sowText(x.status));
  const options = CROPS.map((c) => `<option value="${c.id}" ${c.id === crop.id ? 'selected' : ''}>${t(`crop.${c.id}.name`)}</option>`).join('');
  // Out of season the pill says so; the details show only what the soil conditions allow.
  const v = r.cond ?? r;
  const details = [...v.reasons, ...v.notes];
  const body = `<div class="cardrow"><label class="sel">${t('sow.crop')} <select data-set="crop">${options}</select></label></div>
    <p class="verdict">${dot(`${cap(t('sow.verdict', { status: sowText(v.status) }))}${details.length ? `: ${esc(details.join(', '))}` : ''}`)}</p>`;
  const srcs = crop.sources.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join(', ');
  const settingsHtml = `<div class="form">
      <label>${t('sow.temp', { depth: crop.depth })} <span class="inp"><input type="number" step="0.5" min="-5" max="25" value="${th.temp}" data-set="crop-temp"/> °C</span></label>
      <label>${t('sow.days')} <span class="inp"><input type="number" step="1" min="1" max="7" value="${th.days}" data-set="crop-days"/></span></label>
      <label>${t('sow.rain')} <span class="inp"><input type="number" step="1" min="1" max="60" value="${th.rain ?? RAIN_DEFAULT.border}" data-set="crop-rain"/> mm</span></label>
      <button type="button" class="linkbtn" data-act="crop-reset">${t('card.default')}</button>
    </div>
    <p class="fine">${t('sow.fine')}</p>`;
  return card({
    id: 'sow',
    simple,
    own: Object.keys(settings.cropThresholds[crop.id] ?? {}).length > 0,
    caveat: `${crop.unresolved ? `<span class="warnword">${t('sow.unresolved')}</span> ` : ''}${t('mode.note.sow')}`,
    title: t('sow.title'),
    status: r.status,
    statusText: outText(r),
    body,
    stripHtml: strip(state, (k) => {
      const x = sowAt(k);
      const c = x.cond ?? x; // out of season the days still show the soil conditions
      return { status: c.status, text: sowText(c.status) };
    }),
    why: `${esc(t(`crop.${crop.id}.why`))}${crop.unresolved ? ` <span class="warnword">${t('sow.unresolved')}</span>` : ''} ${t('sow.sources')}: ${srcs}.`,
    // When the crop is usually sown: information only, it does not change the status above.
    after: r.season ? `<p class="why"><b>${t('sow.when')}</b> ${esc(t(r.season.shift ? `sow.season.${basis}` : 'sow.season', { a: r.season.from, b: r.season.to }))}</p>` : '',
    settingsHtml,
  });
}

function winterCard(p, state, simple = false) {
  const w = winter(p, state.day);
  const statusText = w.frostDepth >= 10 ? t('winter.s.deep', { n: w.frostDepth }) : w.frozenMorning ? t('winter.s.frozen') : t('winter.s.none');
  const lines = [
    t('winter.l.surface', { state: t(w.frozenMorning ? 'winter.frozen' : 'winter.notfrozen'), thaw: w.frozenMorning ? t(w.thaws ? 'winter.thaws' : 'winter.nothaw') : '' }),
    t('winter.l.depth', { v: w.frostDepth ? t('unit.cm', { n: w.frostDepth }) : t('winter.nofrost') }),
    t('winter.l.cycles', { n: w.cycles, risk: w.cycles >= 3 ? t('winter.risk') : '' }),
    t('winter.l.snow', { v: w.snow ? t('unit.cm', { n: w.snow }) : t('winter.nosnow') }),
  ];
  return card({
    id: 'winter',
    simple,
    title: t('winter.title'),
    caveat: t('winter.why'), // includes: construction frost depth follows the standards, not this map
    status: w.status,
    statusText,
    body: `<ul class="facts">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>`,
    stripHtml: strip(state, (k) => {
      const x = winter(p, k);
      return { status: x.status, text: x.frostDepth ? t('winter.t.deep', { n: x.frostDepth }) : x.frozenMorning ? t('winter.t.frozen') : t('winter.t.none') };
    }),
    why: t('winter.why'),
  });
}

function trafficCard(p, state, settings, simple = false) {
  const tf = trafficability(p, state.day, settings.traffic);
  const until = tf.ok ? t('traffic.v.ok') : tf.daysUntil ? t('traffic.v.in', { days: tp('unit.days', tf.daysUntil), day: esc(state.labels[state.day + tf.daysUntil].long) }) : t('traffic.v.never');
  return card({
    id: 'traffic',
    simple,
    own: tf.limit !== TRAFFIC_DEFAULT.fc,
    caveat: t('mode.note.traffic'),
    title: t('traffic.title'),
    status: tf.status,
    statusText: t(tf.ok ? 'traffic.ok' : 'traffic.bad'),
    body: `<p class="verdict">${until}${!tf.ok && tf.reasons.length ? ` <span class="muted">${t('traffic.reason', { r: esc(tf.reasons.join(', ')) })}</span>` : ''}</p>
      ${simple ? '' : `<p class="fine">${t('traffic.fine', { fc: tf.fcPct !== null ? t('traffic.fine.fc', { v: pct(tf.fcPct) }) : '', vvk: pct(tf.vvk10) })}</p>`}`,
    stripHtml: strip(state, (k) => {
      const x = trafficability(p, k, settings.traffic);
      return { status: x.status, text: t(x.ok ? 'traffic.ok' : 'traffic.bad') };
    }),
    settingsHtml: `<div class="form">
        <label>${t('traffic.until')} <span class="inp"><input type="number" min="50" max="130" step="1" value="${tf.limit}" data-set="traffic-fc"/> ${t('traffic.until.unit')}</span></label>
        <button type="button" class="linkbtn" data-act="traffic-reset">${t('card.default')}</button>
      </div>
      <p class="fine">${t('traffic.set.fine')}</p>`,
    why: t('traffic.why', { link: `<a href="https://escholarship.org/uc/item/1590v33s" target="_blank" rel="noopener">${t('traffic.why.link')}</a>` }),
  });
}

function nCard(p, state, settings) {
  const nvz = settings.nvz;
  const binding = nvz !== 'ne';
  const autoKr = Number.isInteger(p.static?.kr) ? p.static.kr : null;
  const kr = settings.nkr === 'auto' || settings.nkr === undefined ? autoKr : Number(settings.nkr);
  const type = settings.ntype ?? 'min';
  const gentle = Boolean(settings.ngentle);
  const calAt = (k) => calendarBan(state.labels[k]?.date, kr, type, gentle);
  const cal = calAt(state.day);
  const n = nConditions(p, state.day, cal, binding);
  const calTxt = cal.known ? t('n.cal.txt', { kr, type: typeShort(type), text: cal.text }) : '';
  const soil = n.reasons.length ? t('n.soil.bad', { r: esc(n.reasons.join(', ')) }) : t('n.soil.ok');
  let calendar;
  if (!cal.known) calendar = t('n.cal.pick');
  else if (cal.inBan) calendar = t(binding ? 'n.cal.ban' : 'n.cal.banNot', { txt: esc(calTxt) });
  else calendar = t('n.cal.free', { txt: esc(calTxt) });
  const scope = t(nvz === 'ne' ? 'n.scope.no' : 'n.scope.yes');
  const yn = ['nevim', 'ano', 'ne'].map((v) => `<option value="${v}" ${v === nvz ? 'selected' : ''}>${t(`n.yn.${v}`)}</option>`).join('');
  const krOpts = [
    autoKr !== null ? `<option value="auto" ${settings.nkr === 'auto' ? 'selected' : ''}>${t('n.kr.auto', { kr: autoKr })}</option>` : `<option value="auto" ${settings.nkr === 'auto' ? 'selected' : ''} disabled>${t('n.kr.pick')}</option>`,
    ...krNames().map((name, i) => `<option value="${i}" ${String(settings.nkr) === String(i) ? 'selected' : ''}>${t('kr.opt', { i, name: esc(name) })}</option>`),
  ].join('');
  const typeOpts = nTypes().map(([v, l]) => `<option value="${v}" ${v === type ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const status = n.status;
  const statusText = status === STATUS.BAD ? t('n.s.bad') : !cal.known ? t('n.s.okSoil') : t('n.s.ok');
  return card({
    id: 'n',
    title: t('n.title'),
    status,
    statusText,
    body: `<p class="verdict">${soil} ${calendar}</p>
      <div class="cardrow"><label class="sel">${t('n.q.nvz')} <select data-set="nvz">${yn}</select></label></div>
      <div class="cardrow"><label class="sel">${t('n.q.kr')} <select data-set="nkr">${krOpts}</select></label></div>
      <div class="cardrow"><label class="sel">${t('n.q.type')} <select data-set="ntype">${typeOpts}</select></label></div>
      <div class="cardrow"><label class="chk"><input type="checkbox" data-set="ngentle" ${gentle ? 'checked' : ''}/> ${t('n.q.gentle')}</label></div>
      <p class="fine">${scope} ${t('n.fine', { url: nvzUrl() })}</p>`,
    stripHtml: strip(state, (k) => {
      const c = calAt(k);
      const x = nConditions(p, k, c, binding);
      const parts = [...x.reasons];
      if (c.inBan) parts.push(t(binding ? 'n.strip.ban' : 'n.strip.banInfo'));
      return { status: x.status, text: parts.length ? parts.join(', ') : t('n.s.ok') };
    }),
  });
}

function irrigationCard(p, state, settings, simple = false) {
  const dateOf = (k) => state.labels[k]?.date ?? null;
  const ir = irrigation(p, state.day, settings.irrigation, dateOf(state.day));
  const layer = ir.layer.replace('-', '–');
  const statusText = ir.reason === 'rain' ? t('irr.s.wait') : t(`irr.s.${ir.status}`);
  const lbl = state.labels[state.day];
  const rainText =
    ir.rain !== null && ir.rain >= IRRIGATION_RAIN
      ? lbl?.rel === t('day.today')
        ? t('irr.rain.today', { mm: fmtNum(ir.rain, 0) })
        : t('irr.rain.day', { mm: fmtNum(ir.rain, 0) })
      : '';
  let when;
  if (ir.vvk === null) when = t('irr.nodata');
  else if (ir.reason === 'rain') {
    const after =
      ir.after === null
        ? ''
        : ir.after < ir.trigger
          ? ` ${t('irr.after.dry', { layer, v: pct(ir.after), trig: ir.trigger, mm: Math.round(ir.refillAfter ?? 0) })}`
          : ` ${t('irr.after.ok', { layer, trig: ir.trigger })}`;
    when = `${rainText}${after}`;
  } else if (ir.reason) {
    const note = rainText ? ` ${t('irr.rain.note', { mm: fmtNum(ir.rain, 0) })}` : '';
    when = `${t(`irr.${ir.reason}`, { layer, v: pct(ir.vvk) })}${note}`;
  } else
    when =
      ir.daysUntil === 0
        ? t('irr.now', { layer, v: pct(ir.vvk), trig: ir.trigger })
        : ir.daysUntil
          ? t('irr.soon', { trig: ir.trigger, days: tp('unit.days', ir.daysUntil) })
          : t('irr.stays', { trig: ir.trigger });
  const refill = ir.refill !== null && ir.status !== STATUS.OK && !ir.reason ? ` ${t('irr.refill', { mm: Math.round(ir.refill) })}` : '';
  const layerOpts = [['0-40', '0–40 cm'], ['0-100', '0–100 cm']].map(([v, l]) => `<option value="${v}" ${v === ir.layer ? 'selected' : ''}>${l}</option>`).join('');
  return card({
    id: 'irr',
    simple,
    own: settings.irrigation.trigger !== DEFAULTS.irrigation.trigger || settings.irrigation.layer !== DEFAULTS.irrigation.layer,
    caveat: t('mode.note.irr'),
    title: `${t('irr.title')} <span class="beta">${t('beta')}</span>`,
    status: ir.status,
    statusText,
    body: `<p class="verdict">${when}${refill}</p>`,
    stripHtml: strip(state, (k) => {
      const v = p.daily.vvk?.[ir.layer]?.[k];
      return { status: irrigation(p, k, settings.irrigation, dateOf(k)).status, text: `${pct(v)} ${t('unit.vvk').replace(/^%\s*/, '')}` };
    }),
    why: t('irr.why'),
    settingsHtml: `<div class="form">
        <label>${t('irr.below')} <span class="inp"><input type="number" min="20" max="95" step="5" value="${ir.trigger}" data-set="irr-trigger"/> ${t('unit.vvk')}</span></label>
        <label>${t('irr.layer')} <select data-set="irr-layer">${layerOpts}</select></label>
      </div>`,
  });
}

// ---------- station ----------
function haversine(a, b) {
  const R = 6371;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function stationSection(state) {
  const list = state.stations?.stations;
  if (!list?.length) return '';
  const here = { lat: state.point.lat, lon: state.point.lng };
  const st = list.map((s) => ({ s, km: haversine(here, s) })).sort((a, b) => a.km - b.km)[0];
  const { s, km } = st;
  const depth = s.depths.includes(5) ? 5 : s.depths[0];
  const time = s.series.time;
  const meas = s.series.measured[depth] ?? [];
  const model = s.series.model[depth] ?? [];
  const split = meas.findLastIndex((v) => v !== null) + 1;
  const sk = s.skill?.[depth];
  const chart = seriesChart({
    time,
    split,
    unit: '°C',
    title: t('st.title', { depth, name: s.name }),
    series: [
      { name: t('st.meas'), values: meas, cls: 'meas' },
      { name: t('st.model'), values: model, cls: 'model' },
    ],
  });
  return fold('station', t('st.nearest', { name: esc(s.name) }), `<p class="fine">${t('st.fine', { depth })}</p>
    <div class="legend2"><span><i class="k meas"></i>${t('st.legend.meas')}</span><span><i class="k model"></i>${t('st.legend.model')}</span></div>
    ${chart}
    ${sk ? `<p class="fine">${t(sk.bias != null ? 'st.skill' : 'st.skill.nobias', { mae: fmtNum(sk.mae), bias: fmtNum(sk.bias), n: fmtInt(sk.n) })} <a href="presnost.html#${encodeURIComponent(s.wsi)}">${t('st.detail')}</a></p>` : ''}`, `${fmtNum(km, 0)} km`, 'station');
}

// ---------- events ----------
export function panelEvents(el, { close, collapse, setDay, redraw, setOption, setMode, work = () => null }) {
  attachTooltips(el);
  el.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') return close();
    if (act === 'collapse') return collapse();
    if (act === 'mode-full') return setMode('full', e.target.closest('[data-act]').dataset.to ?? '');
    if (act === 'work-clear') {
      work()?.clear();
      return redraw();
    }
    if (act === 'opt-reset') return setOption(null);
    const pick = e.target.closest('[data-opt]');
    if (pick) return setOption(pick.dataset.opt || null);
    if (act === 'theta') {
      saveSettings({ showTheta: !loadSettings().showTheta });
      return redraw();
    }
    if (act === 'traffic-reset') {
      saveSettings({ traffic: { fc: 90 } });
      return redraw();
    }
    if (act === 'crop-reset') {
      const s = loadSettings();
      const th = { ...s.cropThresholds };
      delete th[s.crop];
      saveSettings({ cropThresholds: th });
      return redraw();
    }
    const day = e.target.closest('[data-day]');
    if (day && !day.disabled) setDay(Number(day.dataset.day));
  });
  el.addEventListener('toggle', (e) => {
    const id = e.target.dataset?.id;
    if (!id) return;
    if (e.target.dataset.auto && e.target.open) return; // opened for a cell without a soil map, not by the visitor
    if (id === 'picker') pickerPref = e.target.open;
    if (e.target.open) openDetails.add(id);
    else openDetails.delete(id);
    saveOpen();
  }, true);
  el.addEventListener('change', (e) => {
    if (e.target.dataset.wv) {
      work()?.change(e.target);
      return redraw();
    }
    const key = e.target.dataset.set;
    if (!key) return;
    const s = loadSettings();
    const v = e.target.value;
    const num = Number(v);
    if (key === 'crop') saveSettings({ crop: v });
    if (key === 'nvz') saveSettings({ nvz: v });
    if (key === 'nkr') saveSettings({ nkr: v });
    if (key === 'ntype') saveSettings({ ntype: v });
    if (key === 'ngentle') saveSettings({ ngentle: e.target.checked });
    if (key === 'traffic-fc' && Number.isFinite(num) && v !== '') saveSettings({ traffic: { fc: Math.max(50, Math.min(130, Math.round(num))) } });
    if ((key === 'crop-temp' || key === 'crop-days' || key === 'crop-rain') && Number.isFinite(num) && v !== '') {
      const cur = { ...(s.cropThresholds[s.crop] ?? {}) };
      if (key === 'crop-temp') cur.temp = Math.max(-5, Math.min(25, num));
      else if (key === 'crop-rain') cur.rain = Math.max(1, Math.min(60, num));
      else cur.days = Math.max(1, Math.min(7, Math.round(num)));
      saveSettings({ cropThresholds: { ...s.cropThresholds, [s.crop]: cur } });
    }
    if (key === 'irr-trigger' && Number.isFinite(num) && v !== '') saveSettings({ irrigation: { ...s.irrigation, trigger: Math.max(10, Math.min(100, Math.round(num))) } });
    if (key === 'irr-layer') saveSettings({ irrigation: { ...s.irrigation, layer: v } });
    redraw();
  });
}
