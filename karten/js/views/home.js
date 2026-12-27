// Wert: #uebersicht
import * as store from '../store.js';
import * as value from '../value.js';
import * as catalog from '../catalog.js';
import { esc, eur, date, plural, icon, names, setInfo, langName, langChip, tag, priceTag, delta, face, row, segmented, sheet, toast, empty, setQuery, isHidden, link, turnCard } from '../ui.js';
import { lineChart, bars } from '../chart.js';
import * as market from '../market.js';
import { put, setOrder, WHY } from './detail.js';
import { showCards } from './cards.js';

export const id = 'home', title = 'Wert';

const $ = (n) => document.getElementById(n);
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
let root = null, chart = null, range = 'all', kind = '', lists = {}, best = [], shown = -1, touch = false, bye = null;

export function render(el) {
  root = el; kind = ''; bye?.abort(); bye = new AbortController();
  el.addEventListener('click', onClick, { signal: bye.signal });
  el.addEventListener('change', (e) => { if (e.target.name === 'hm-range') { range = e.target.value; course(store.state.copies, store.state.settings); } }, { signal: bye.signal });
  // Tippen wählt zuerst aus und dreht die Karte, ein zweiter Tipp oder das Bild öffnet sie
  el.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; const z = touch && e.target.closest?.('.hm-z'); if (z && +z.dataset.i !== shown) z.dataset.fresh = 1; else if (z) delete z.dataset.fresh; }, { signal: bye.signal });
  for (const t of ['focusin', 'mouseover']) el.addEventListener(t, (e) => { const z = e.target.closest?.('.hm-z'); if (z) show(+z.dataset.i); }, { signal: bye.signal });
  paint();
  market.load().then((ok) => { if (ok && root === el && el.isConnected && kind === 'full') offers(); });
}
export function update() { paint(); }
export function destroy() { bye?.abort(); chart?.destroy(); chart = null; root = null; }

function paint() {
  const { copies, status } = store.state;
  const want = copies.length ? 'full' : status === 'loading' ? 'wait' : status === 'offline' || status === 'error' ? 'down' : 'new';
  if (want !== kind) {
    kind = want; chart?.destroy(); chart = null;
    root.innerHTML = { full, new: welcome, wait, down }[want]();
  }
  if (want === 'full') fill();
}

/* ---------- Leere Sammlung ---------- */
const welcome = () => `<section class="fenster hm-start"><div class="raster" aria-hidden="true"><i></i><i></i><i></i></div><div><h1>Noch keine Karten</h1><p>Fotografiere deine Karten oder such sie heraus. Danach siehst du hier, was sie wert sind.</p>
  <div class="hm-ways"><a class="btn primary" href="#neu--foto" id="hm-photo">${icon('camera')}Karten fotografieren</a><button type="button" class="btn" id="hm-find">${icon('search')}Karte suchen</button><button type="button" class="btn quiet" id="hm-demo">Beispielsammlung ansehen</button></div></div></section>`;
const wait = () => '<section class="fenster"><h1>Gesamtwert</h1><p class="mut" role="status">Deine Sammlung wird geladen …</p></section>';
const down = () => `<section class="fenster"><h1 class="sr">Gesamtwert</h1>${empty({ kind: 'offline', title: 'Deine Sammlung ist gerade nicht erreichbar', text: store.state.message || 'Bitte prüfe die Verbindung.', action: { label: 'Erneut verbinden', id: 'hm-retry', icon: 'refresh' } })}</section>`;

/* ---------- Gefüllte Sammlung ---------- */
const full = () => `<div class="hm"><section class="fenster hm-worth"><h1>Gesamtwert</h1><div id="hm-total"></div><div id="hm-gain"></div><div id="hm-course"><div id="hm-ranges"></div><div id="hm-chart"></div><div id="hm-pure"></div><button type="button" id="hm-more" aria-expanded="false" aria-controls="hm-course">Zeitraum und Details</button></div></section>
  <section class="fenster" id="hm-top"></section>
  <section class="fenster" id="hm-deals" hidden></section>
  <section class="fenster" id="hm-new"></section>
  <div class="hm-col"><section class="fenster" id="hm-open"></section><section class="fenster" id="hm-lang"></section><section class="fenster" id="hm-move"></section></div>
  <div class="hm-col"><section class="fenster" id="hm-set"></section></div></div>`;

/** Günstige Angebote aus der wöchentlichen Marktbeobachtung */
function offers() {
  const list = market.deals();
  put($('hm-deals'), !list.length ? '' : `<h2>Gerade günstig</h2><div class="list">${list.slice(0, 6).map((d) => `<a class="row mk-row" href="${esc(d.u)}" target="_blank" rel="noopener noreferrer"><span><span class="t">${esc(d.name)} ${esc(d.no)}</span><span class="u">${langChip(d.lang)}<span>${esc(d.w)}, ${d.ship ? 'mit Versand' : 'Versand geschätzt'}${d.value ? `, Marktwert ${esc(eur(d.value))}` : ''}</span></span></span><span class="e">${esc(eur(d.total))}</span></a>`).join('')}</div><p class="sm mut">Gefunden am ${date(market.updated())}. Prüfe Zustand und Verkäufer, bevor du kaufst.</p>`);
}
function fill() {
  offers();
  const { copies, settings } = store.state, t = value.totals(copies, settings);
  const day = value.updated();
  const since = value.tickTotal(copies, settings), dir = !since || Math.abs(since.pct) < .005 ? '' : since.pct > 0 ? 'up' : 'down';
  const side = since ? `<p class="hm-tick">${delta(null, since.pct)}${isHidden() ? '' : `<span class="delta ${dir}">${esc(eur(since.abs, { sign: true }))}</span>`}<small>seit ${value.before().split('-').reverse().slice(0, 2).join('.')}.</small></p>` : '';
  put($('hm-total'), `${t.counted ? `<div class="hm-zahl">${tag(eur(t.total), { size: 'hero', key: 'total', sr: 'Gesamtwert' })}${side}</div>` : '<p class="pixel hm-none">Noch offen</p>'}
    <p class="line between hm-sub"><span>${plural(copies.length, 'Karte', 'Karten')}</span>${day && t.counted > t.manual ? `<span>Stand ${date(day, 'long')}</span>` : ''}</p>`);

  const missing = copies.filter((c) => !isNum(c.buy));
  put($('hm-gain'), t.gainCount ? `<p class="hm-gain">${delta(t.gain, t.gainPct)}<span>gegenüber Kaufpreis${t.gainCount < copies.length ? ` (${t.gainCount} von ${copies.length} Karten)` : ''}</span></p>` : '');

  const open = [], est = [];
  for (const c of copies) { const p = value.price(c, settings); if (p.status === 'none') open.push([c, p]); else if (p.status === 'substitute') est.push([c, p]); }
  lists = { open, est };
  const job = (key, id, n, text, sub) => `<button type="button" class="sel" data-list="${key}" id="${id}"><b class="pixel">${n}</b><span>${text}<small>${sub}</small></span>${icon('right')}</button>`;
  put($('hm-open'), (open.length || est.length || missing.length || t.staleCount) ? `<h2>Noch offen</h2><div class="menu hm-jobs">${
    open.length ? job('open', 'hm-openlist', open.length, `${open.length === 1 ? 'Karte' : 'Karten'} ohne Preis`, open.length === 1 ? 'Zählt nicht zum Gesamtwert' : 'Zählen nicht zum Gesamtwert') : ''}${
    est.length ? job('est', 'hm-estlist', est.length, `${est.length === 1 ? 'Karte' : 'Karten'} nur geschätzt`, `Zusammen etwa ${esc(eur(t.estimated))}, nicht im Gesamtwert`) : ''}${
    missing.length ? job('buy', 'hm-buy', missing.length, `${missing.length === 1 ? 'Kaufpreis' : 'Kaufpreise'} nachtragen`, 'Erst damit lässt sich Gewinn berechnen') : ''}</div>${
    t.staleCount ? `<p class="sm mut hm-stale">${plural(t.staleCount, 'Preis ist', 'Preise sind')} älter und ${t.staleCount === 1 ? 'zählt' : 'zählen'} weiter mit.</p>` : ''}` : '');
  course(copies, settings, t); top(copies, settings, t); moves(copies, settings); recent(copies); groups(copies, settings);
}

/* ---------- Verlauf ---------- */
/** Am PC füllt der Verlauf, was neben Betrag und Kartenreihe vom Bildschirm übrig bleibt. */
const tall = (long) => (innerWidth >= 1100 ? Math.max(150, Math.min(400, innerHeight - (long ? 780 : 650))) : innerWidth > 860 ? 230 : innerHeight < 700 ? 100 : 128);
function course(copies, s, t = value.totals(copies, s)) {
  const el = $('hm-chart'), days = range === 'all' ? null : +range;
  let all = value.series(copies, s, null, store.state.sales).filter((r) => r.value > 0);
  if (!all.length && t.counted && value.updated()) all = [{ date: value.updated(), value: t.total }];
  const span = all.length ? (Date.parse(all.at(-1).date) - Date.parse(all[0].date)) / 864e5 : 0;
  const opts = [['30', '30 Tage'], ['90', '90 Tage'], ['365', '1 Jahr'], ['all', 'Alles']].filter(([d]) => d === 'all' || +d < span);
  if (!opts.some(([d]) => d === range)) range = 'all';
  put($('hm-ranges'), opts.length > 1 ? segmented({ id: 'hm-range', label: 'Zeitraum', options: opts, value: range, wide: true }) : '');
  $('hm-more').hidden = all.length < 2;
  const rows = range === 'all' ? all : value.series(copies, s, days, store.state.sales).filter((r) => r.value > 0);
  const sig = JSON.stringify([rows, isHidden()]);
  if (chart?.sig !== sig) {
    if (chart) chart.update({ series: rows, height: tall(all.length > 1) }); else chart = lineChart(el, { series: rows, height: tall(all.length > 1), label: 'Gesamtwert der Sammlung', empty: 'Der Verlauf beginnt, sobald die erste Karte einen Preis hat.' });
    chart.sig = sig;
  }
  const perf = all.length > 1 ? value.performance(copies, s, range === 'all' ? null : days, store.state.sales) : [], p = perf.length > 1 ? perf.at(-1).index - 100 : null;
  put($('hm-pure'), p === null ? '' : `<p class="hm-gain">${delta(null, p)}<span>reine Preisentwicklung seit ${date(perf[0].date)}</span></p>`);
}

/* ---------- Wertvollste Karten: Liste links, Bild der gewählten Karte rechts ---------- */
function top(copies, s, t) {
  const seen = new Map();
  for (const c of copies) {
    const p = value.price(c, s); if (p.status !== 'mixed' && p.status !== 'manual') continue;
    const key = JSON.stringify([c.k || c.id, c.variant, c.lang, c.cond, p.value, p.status]), g = seen.get(key);
    if (g) g.qty++; else seen.set(key, { c, v: p.value, qty: 1 });
  }
  best = [...seen.values()].sort((a, b) => b.v - a.v).slice(0, 5);
  for (const g of best) g.share = seen.size > 1 && t.total > 0 ? Math.round(g.v * g.qty / t.total * 100) : 0;
  if (!best.length) { put($('hm-top'), empty({ title: 'Noch keine Karte mit Preis', text: 'Trag bei einer Karte einen eigenen Preis ein, dann steht sie hier.', action: { label: 'Zur Sammlung', href: '#karten' } })); return; }
  if (put($('hm-top'), `<h2>Wertvollste Karten</h2><div class="hm-best"><div class="hm-list" data-order style="--n:${best.length}">${best.map((g, i) => `<a class="zeile hm-z" href="${esc(link('karte', g.c.id))}" data-id="${esc(g.c.id)}" data-i="${i}" id="hm-z-${i}"><span>${g.qty > 1 ? `${g.qty}× ` : ''}${esc(names(g.c).main)}</span>${priceTag(g.c)}</a>`).join('')}</div><a id="hm-pic" tabindex="-1" aria-hidden="true"></a></div>`)) {
    // Alle Bilder liegen fertig geladen übereinander, damit der Wechsel sofort geht
    $('hm-pic').innerHTML = `<span class="wende">${best.map((g) => face(g.c, { size: 'l', lazy: false, alt: '' })).join('')}</span><span class="hm-cap"></span>`;
    shown = -1; show(0);
  }
}
/** Zeigt die gewählte Karte neben der Liste. */
function show(i) {
  const g = best[i], pic = $('hm-pic'); if (!g || !pic || i === shown) return;
  root.querySelectorAll('.hm-z').forEach((z, n) => z.classList.toggle('an', n === i));
  const box = pic.firstElementChild, cards = box.children, from = cards[shown], to = cards[i], dir = i > shown ? 1 : -1, n = setInfo(g.c);
  shown = i; pic.href = link('karte', g.c.id);
  turnCard(box, null, null); // laufenden Wechsel sauber beenden
  for (const c of cards) c.classList.toggle('an', c === to);
  if (from) turnCard(box, from, to, dir);
  pic.lastElementChild.innerHTML = [esc(n.name), [n.no, langName(g.c.lang)].filter(Boolean).map(esc).join(', '), g.share ? `${g.share} % vom Gesamtwert` : ''].filter(Boolean).join('<br>');
}

/* ---------- Veränderungen ---------- */
function moves(copies, s) {
  let body = '', head = 'Veränderungen', text = '';
  const days = [30, 7, 1].find((d) => copies.some((c) => value.change(c, d, s)));
  const line = (c, abs, p, count = 1) => row(c, { orig: false, sub: `${langChip(c.lang)}<span>${count > 1 ? `${count}× ` : ''}${esc(setInfo(c).label)}</span>`, right: delta(abs, p) });
  if (days) {
    const list = value.movers(copies, days, s);
    text = days === 1 ? 'Seit dem vorigen Preis.' : `In den letzten ${days} Tagen.`;
    body = list.length ? list.slice(0, 4).map((m) => line(m.copy, m.abs, m.pct, m.count)).join('') : '';
  } else {
    // Kein zweiter Messtag: Vergleich zweier Kennzahlen desselben Tages, ausdrücklich so benannt.
    const seen = new Map(); let day = '', known = 0;
    for (const c of copies) {
      const p = value.price(c, s); if (p.status !== 'mixed' || p.outlier || !p.trend || !p.avg30) continue; known++;
      const abs = (p.trend - p.avg30) * p.factor, q = (p.trend / p.avg30 - 1) * 100; if (Math.abs(abs) < 0.1 || Math.abs(q) < 5) continue;
      if (p.date > day) day = p.date;
      const key = [c.k, c.variant, c.lang, c.cond].join('|'), g = seen.get(key); if (g) { g.n++; g.abs += abs; } else seen.set(key, { c, abs, q, n: 1 });
    }
    if (!known) { put($('hm-move'), ''); return; }
    const list = [...seen.values()].sort((a, b) => Math.abs(b.abs) - Math.abs(a.abs)).slice(0, 4);
    head = 'Gerade teurer oder günstiger';
    text = `Preis vom ${date(day)} verglichen mit dem Durchschnitt der letzten 30 Tage.`;
    body = list.map((g) => line(g.c, g.abs, g.q, g.n)).join('');
  }
  put($('hm-move'), body && `<h2>${head}</h2><p class="sm mut">${text}</p><div class="rows" data-order>${body}</div>`);
}

function recent(copies) {
  const list = [...copies].sort((a, b) => (String(a.created) < String(b.created) ? 1 : String(a.created) > String(b.created) ? -1 : a.id < b.id ? 1 : -1)).slice(0, 16);
  put($('hm-new'), `<h2>Zuletzt hinzugefügt</h2><div class="hm-strip" data-order>${list.map((c) => `<a class="sel" href="${esc(link('karte', c.id))}" data-id="${esc(c.id)}" aria-label="${esc(names(c).main)}" title="${esc(names(c).main)}">${face(c, { alt: '' })}</a>`).join('')}</div>`);
}

/* ---------- Wert nach Sprache und Set ---------- */
const amount = (g) => (g.counted ? eur(g.value) : g.estimated ? '≈ ' + eur(g.estimated) : 'offen');
const under = (g) => plural(g.count, 'Karte', 'Karten') + (g.counted && g.open ? `, ${g.open} offen` : '') + (g.counted && g.count - g.counted - g.open ? `, ${g.count - g.counted - g.open} geschätzt` : '');
function groups(copies, s) {
  const langs = value.byLang(copies, s), sets = value.bySet(copies, s);
  const nameOf = (g) => { if (!g.setId) return g.name || 'Ohne Set'; const x = catalog.set(g.setId, g.region); return x ? x.n.de || x.n.en || Object.values(x.n)[0] : g.setId; };
  if (langs.length < 2) put($('hm-lang'), '');
  else { if (put($('hm-lang'), `<h2>Wert nach Sprache</h2><div id="hm-lbars" class="hm-bars" data-v="${esc(JSON.stringify([langs, isHidden()]))}"></div>`)) bars($('hm-lbars'), langs.map((g) => ({ lang: g.lang, value: g.value, text: amount(g), sub: under(g) })), { label: 'Wert nach Sprache' }); }
  if (sets.length < 2) { put($('hm-set'), ''); return; }
  const most = sets.slice(0, sets.length > 7 ? 6 : 7), rest = sets.slice(most.length);
  if (put($('hm-set'), `<h2>Wert nach Set</h2><div id="hm-sbars" class="hm-sets hm-bars" data-v="${esc(JSON.stringify([sets.map((g) => [nameOf(g), g]), isHidden()]))}"></div>`)) {
    bars($('hm-sbars'), most.map((g) => ({ label: nameOf(g), value: g.value, text: amount(g), sub: under(g), href: '#karten' })), { label: 'Wert nach Set' });
    [...$('hm-sbars').querySelectorAll('a')].forEach((a, i) => { a.dataset.set = nameOf(most[i]); a.classList.add('sel'); });
    if (rest.length) $('hm-sbars').insertAdjacentHTML('beforeend', `<p class="sm mut">${plural(rest.length, 'weiteres Set', 'weitere Sets')}${rest.some((g) => g.counted) ? `, zusammen ${esc(eur(rest.reduce((a, g) => a + g.value, 0)))}` : ''}</p>`);
  }
}

/* ---------- Bedienung ---------- */
const LISTS = {
  open: ['Karten ohne Preis', 'Tippe eine Karte an, um die Variante zu wählen oder einen eigenen Preis einzutragen.'],
  est: ['Geschätzte Karten', 'Für diese Karten gibt es nur den Preis eines anderen Drucks. Mit einem eigenen Preis zählen sie zum Gesamtwert.'],
};
function openList(which) {
  const [head, text] = LISTS[which], list = lists[which] || []; let shown = 0;
  if (which === 'est') list.sort((a, b) => b[1].value - a[1].value);
  const ids = list.map(([c]) => c.id);
  const part = () => { const h = list.slice(shown, shown + 40).map(([c, p]) => row(c, { orig: false, sub: `${langChip(c.lang)}<span>${esc(setInfo(c).label)}</span>${p?.reason ? `<span>${esc(WHY[p.reason] || '')}</span>` : ''}`, right: which === 'open' ? icon('right') : priceTag(c) }).replace(/ id="r-[^"]*"/, '')).join(''); shown += 40; return h; };
  const sh = sheet({ title: `${head}`, body: `<p class="mut">${esc(text)}</p><div class="rows" id="hl-rows">${part()}</div>${list.length > shown ? `<button type="button" class="btn wide" id="hl-more">Weitere zeigen</button>` : ''}` });
  sh.body.addEventListener('click', (e) => {
    if (e.target.closest('#hl-more')) { sh.body.querySelector('#hl-rows').insertAdjacentHTML('beforeend', part()); if (shown >= list.length) sh.body.querySelector('#hl-more').remove(); return; }
    if (e.target.closest('a.row')) setOrder(ids, 'Wert', '#uebersicht');
  });
}
async function onClick(e) {
  const b = e.target.closest('button,a'); if (!b) return;
  if (b.id === 'hm-more') return b.setAttribute('aria-expanded', b.getAttribute('aria-expanded') !== 'true');
  if (b.dataset.list === 'buy') return showCards({ nobuy: true, entry: true });
  if (b.dataset.list) return openList(b.dataset.list);
  if (b.dataset.set) return setQuery(b.dataset.set);
  if (b.matches('.hm-z') && touch && b.dataset.fresh) { delete b.dataset.fresh; e.preventDefault(); show(+b.dataset.i); return; }
  if (b.dataset.id) { const box = b.closest('[data-order]'); if (box) setOrder([...box.querySelectorAll('[data-id]')].map((n) => n.dataset.id), 'Wert', '#uebersicht'); return; }
  if (b.id === 'hm-find') return $('hdr-find').click();
  if (b.id === 'hm-retry') return store.retry();
  if (b.id === 'hm-demo') { b.setAttribute('aria-busy', 'true'); try { await store.setDemo(true); scrollTo(0, 0); } catch (x) { toast(x?.message || 'Die Beispielsammlung ließ sich nicht laden.'); } b.removeAttribute('aria-busy'); }
}
