// Sammlung: alle Karten als Bilder oder Liste, mit Suche, Filtern, Sammelaktionen und Eintragen in der Liste. Gestaltung in css/album.css
import * as store from '../store.js';
import * as catalog from '../catalog.js';
import * as value from '../value.js';
import { go } from '../app.js';
import { esc, eur, icon, names, setInfo, LANGS, langName, langChip, tag, priceTag, kurs, psaTag, delta, pocket, row, field, segmented, empty, sheet, confirm, plural, parseMoney, today, isHidden, query, setQuery, raender } from '../ui.js';
import { placeOf, putInto, say, hush } from './album.js';
import { KINDS as ARTEN, kindsOf, kindName, band, emblem } from '../kinds.js';
import { setOrder } from './detail.js';

export const id = 'cards', title = 'Sammlung';

const S = () => store.state;
const wide = matchMedia('(min-width:861px)'), roomy = matchMedia('(min-width:1300px)');
const CONDS = [['MT', 'Mint'], ['NM', 'Near Mint'], ['EX', 'Excellent'], ['GD', 'Good'], ['LP', 'Light Played'], ['PL', 'Played'], ['PO', 'Poor']];
const KINDS = { mixed: 'Marktpreis', manual: 'Eigener Preis', none: 'Preis offen', substitute: 'Schätzung' };
const FLAGS = { grade: 'Gegradet', nophoto: 'Ohne Foto', nobuy: 'Ohne Kaufpreis' };
const SORTS = { value: ['Nach Wert'], no: ['Nach Nr.'], name: ['A bis Z', 'Z bis A'], gain: ['Gewinn'], d30: ['Veränderung'], added: ['Älteste', 'Neueste'] }; // Beschriftung aufsteigend, absteigend
const MAIN = ['value', 'no', 'name']; // immer sichtbar, der Rest auf dem Handy unter „Filter“
const DOWN = { value: 1, gain: 1, d30: 1, added: 1 }; // beginnt mit dem größten Wert
const NONE = { q: '', lang: '', set: '', album: '', cond: '', art: '', kind: '', grade: false, nophoto: false, nobuy: false };
const STEP = 48;

/* ---------- Zustand, bleibt beim Verlassen erhalten ---------- */
let F = { ...NONE }, sort = 'value', desc = true, look = 'grid', keepY = 0, shown = STEP, returning = false, restored = false, startEntry = false;
const LOOK = 'ordner.sammlung';
/** Filter gelten für diese Sitzung, Darstellung und Sortierung bleiben auf dem Gerät gemerkt. */
const remember = () => { try { sessionStorage.setItem('ordner.karten', JSON.stringify({ F })); localStorage.setItem(LOOK, JSON.stringify({ sort, desc, look })); } catch { /* ohne Zwischenspeicher */ } };
function prefer() { try { const o = JSON.parse(localStorage.getItem(LOOK)); if (!o) return; if (Object.hasOwn(SORTS, o.sort)) sort = o.sort; desc = !!o.desc; if (o.look === 'list') look = 'list'; } catch { /* nichts gemerkt */ } }
prefer();
function recall() {
  if (restored) return; restored = true;
  try { const o = JSON.parse(sessionStorage.getItem('ordner.karten')); if (!o) return; for (const k in NONE) if (typeof o.F?.[k] === typeof NONE[k] && !changedF(k)) F[k] = o.F[k]; } catch { /* nichts gemerkt */ }
}
const changedF = k => F[k] !== NONE[k];
/** Öffnet die Sammlung mit genau diesen Filtern, z. B. {album:'-'} für Karten ohne Ordner. {entry:true} beginnt gleich mit dem Eintragen. */
export function showCards({ entry, ...f } = {}) { startEntry = !!entry; restored = true; F = { ...NONE, ...f }; shown = STEP; keepY = 0; returning = false; remember(); go('#karten'); }

/** Wechsel zwischen Beispiel und eigener Sammlung: Filter der einen passen nicht zur anderen. */
let world = null;
function switched() { const demo = S().mode === 'demo', yes = world !== null && world !== demo; world = demo; if (yes) { F = { ...NONE }; shown = STEP; keepY = 0; returning = false; remember(); } return yes; }

/* ---------- Kennwerte je Exemplar ---------- */
let facts = new WeakMap(), stamp = [], span = 0, spanOf = null;
function fresh() {
  const now = [S().settings, S().mode, value.updated()];
  if (now.some((x, i) => x !== stamp[i])) { facts = new WeakMap(); stamp = now; spanOf = null; }
  if (spanOf === S().copies) return; spanOf = S().copies;
  // Zeitraum der Veränderung: 30 Tage, in den ersten Wochen 7, ohne ältere Messung keiner
  const was = span; span = [30, 7].find(d => spanOf.some(c => value.change(c, d, S().settings))) || 0;
  if (was !== span) facts = new WeakMap();
}
function fact(c) {
  let f = facts.get(c); if (f && f.known === !!(c.k && catalog.peek(c.k))) return f;
  const card = c.k ? catalog.peek(c.k) : null, n = names(c), s = setInfo(c), set = c.k ? catalog.setOf(c.k) : null, p = value.price(c, S().settings), no = String(card?.no ?? c.manual?.no ?? s.no).split('/')[0];
  const hay = '|' + [n.main, n.orig, n.en, ...Object.values(card?.n || {}), c.manual?.set, s.code, set?.id, ...Object.values(set?.n || {}), c.note].filter(Boolean).map(catalog.normalize).join('|') + '|';
  facts.set(c, f = { known: !!card, n, s, hay, no: catalog.normalize(no).replace(/^0+(?=.)/, ''), total: set?.total || 0, num: parseInt(no.replace(/\D/g, ''), 10) || 0, date: set?.date || '', set: set ? set.region + '.' + set.id : c.manual?.set ? 'm:' + c.manual.set : '', arten: kindsOf(c), kind: p.status, price: p.value, counts: p.status === 'mixed' || p.status === 'manual' });
  return f;
}
const gainOf = c => { const f = fact(c); return c.buy != null && f.counts ? f.price - c.buy : null; };
const changeOf = c => { const f = fact(c); return f.d30 === undefined ? f.d30 = span ? value.change(c, span, S().settings) : null : f.d30; };
/** Passt ein Exemplar zum Suchtext? Jedes Wort muss in Name (jede Sprache), Set, Notiz oder Nummer vorkommen. */
export function matches(c, text) {
  const words = String(text || '').normalize('NFKC').trim().split(/\s+/).filter(Boolean); if (!words.length) return true;
  fresh(); const f = fact(c);
  return words.every(w => {
    const m = /^(.+)\/(\d+)$/.exec(w); if (m) return catalog.normalize(m[1]).replace(/^0+(?=.)/, '') === f.no && (!f.total || +m[2] === f.total);
    const t = catalog.normalize(w); return !t || f.no === t.replace(/^0+(?=.)/, '') || f.hay.includes(t) && !/^\d$/.test(t);
  });
}
function choose() {
  fresh();
  const l = S().copies.filter(c => {
    const f = fact(c);
    if (F.lang && c.lang !== F.lang || F.set && f.set !== F.set || F.cond && c.cond !== F.cond || F.kind && f.kind !== F.kind || F.art && !f.arten.includes(F.art)) return false;
    if (F.grade && !c.grade || F.nophoto && (c.photo || c.thumb) || F.nobuy && c.buy != null) return false;
    if (F.album) { const a = placeOf(c); if (F.album === '-' ? a : a?.id !== F.album) return false; }
    return matches(c, F.q);
  });
  const key = { value: c => fact(c).price, gain: gainOf, d30: c => changeOf(c)?.abs ?? null }[sort], dir = desc ? -1 : 1, col = new Intl.Collator('de', { numeric: true });
  const pos = new Map(S().copies.map((c, i) => [c, i])), tie = (a, b) => col.compare(fact(a).n.main, fact(b).n.main) || pos.get(a) - pos.get(b);
  if (key) return l.map(c => [key(c), c]).sort((a, b) => a[0] == null || b[0] == null ? (a[0] == null) - (b[0] == null) || tie(a[1], b[1]) : (a[0] - b[0]) * dir || tie(a[1], b[1])).map(x => x[1]);
  if (sort === 'name') return l.sort((a, b) => dir * col.compare(fact(a).n.main, fact(b).n.main) || pos.get(a) - pos.get(b));
  if (sort === 'no') return l.sort((a, b) => { const x = fact(a), y = fact(b); return (x.date < y.date ? 1 : x.date > y.date ? -1 : 0) || col.compare(x.set, y.set) || dir * (x.num - y.num || col.compare(x.no, y.no)) || pos.get(a) - pos.get(b); });
  return l.sort((a, b) => dir * (a.created < b.created ? -1 : a.created > b.created ? 1 : pos.get(a) - pos.get(b)));
}

/* ---------- Ansicht ---------- */
let el = null, list = [], picking = false, entering = false, chosen = new Set(), last = null, tidy = null, io = null, drawn = 0, timer = 0;
export async function render(box) {
  destroy(); recall(); if (S().status !== 'loading') switched(); el = box; const q = query(); if (q) { F = { ...NONE, q }; setQuery(''); shown = STEP; keepY = 0; returning = false; remember(); }
  tidy = new AbortController(); const o = { signal: tidy.signal };
  if (!S().copies.length) { frame(); return; }
  frame(); if (startEntry) entry(true); else { paint(true); if (S().status !== 'loading') redraft(); } startEntry = false;
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }, o); el.addEventListener('keydown', key, o);
  el.addEventListener('focusout', e => { if (entering && e.target.dataset.e && e.target.hasAttribute('aria-invalid')) commit(e.target); }, o); // zweiter Versuch, „change“ bleibt dann aus
  el.addEventListener('click', click, o); el.addEventListener('input', input, o); el.addEventListener('change', change, o);
  for (const m of [wide, roomy]) m.addEventListener('change', () => { flush(); frame(); paint(true); }, o);
  addEventListener('scroll', () => { if (el) keepY = scrollY; }, { ...o, passive: true });
  if (returning && keepY) { const y = keepY; setTimeout(() => { if (el === box && scrollY < 2) scrollTo(0, y); }, 40); } else if (!returning) keepY = 0;
  returning = false;
}
export function destroy() { flush(); entering = false; tidy?.abort(); io?.disconnect(); clearTimeout(timer); tidy = io = el = null; picking = false; chosen.clear(); last = null; }
export function update() {
  if (!el) return;
  if (S().status !== 'loading' && switched()) { const b = el; entering = false; b.innerHTML = ''; return render(b); }
  if (!S().copies.length || !el.querySelector('#kd-list')) { const b = el; b.innerHTML = ''; return render(b); }
  if (entering) { filters(); return sync(); }
  for (const i of [...chosen]) if (!S().copies.some(c => c.id === i)) chosen.delete(i);
  filters(); paint();
}
function frame() {
  if (!S().copies.length) { el.innerHTML = `<div class="spread one"><section class="page"><h1 class="sr">Sammlung</h1>${empty({ title: 'Noch keine Karten', text: 'Hier stehen bald alle deine Karten mit ihrem Wert.', action: { label: 'Karte hinzufügen', href: '#neu', icon: 'plus' } })}</section></div>`; return; }
  const seek = `<div class="kd-suche"><div class="find-box">${icon('search')}<input class="input" id="kd-q" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" data-nodraft aria-label="Sammlung durchsuchen" placeholder="Suchen" value="${esc(F.q)}"></div><button type="button" class="btn" id="kd-filter"></button></div>`, by = '<div class="kd-sort" id="kd-sort" role="group" aria-label="Sortieren"></div>';
  // Auf dem Handy haften Suche und Filter unten, in Reichweite des Daumens
  el.innerHTML = `<div class="kd-kopf"><div class="toolbar"><h1>Sammlung</h1><button type="button" class="btn" id="kd-look"></button></div><div class="kd-sum" id="kd-sum"></div>${wide.matches ? `<div class="kd-werk">${by}${seek}</div>` : by}<div id="kd-chips" class="kd-chips"></div></div>
  <div class="kd" id="kd-list"></div><div class="kd-end" id="kd-end"></div><div class="kd-unten"><div id="kd-bar" class="kd-bar" hidden></div>${wide.matches ? '' : seek}</div>`;
  filters();
  io?.disconnect(); io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && drawn < list.length) { shown = drawn + STEP; more(); io.unobserve(es[0].target); io.observe(es[0].target); } }, { rootMargin: '900px' });
  io.observe(el.querySelector('#kd-end'));
}
const has = s => el?.querySelector(s);
const set = (n, h) => { if (n && n._h !== h) { n._h = h; n.innerHTML = h; } };
/** Auswahlfelder; nur Werte, die in der Sammlung vorkommen */
function form() {
  fresh(); const c = S().copies, tally = f => { const m = new Map(); c.forEach(x => { const k = f(x); if (k) m.set(k, (m.get(k) || 0) + 1); }); return m; };
  const L = tally(x => x.lang), T = tally(x => fact(x).set), C = tally(x => x.cond), K = tally(x => fact(x).kind), A = tally(x => placeOf(x)?.id || '-'), R = new Map(); c.forEach(x => fact(x).arten.forEach(k => R.set(k, (R.get(k) || 0) + 1)));
  const setLabel = new Map(); c.forEach(x => { const f = fact(x); if (f.set && !setLabel.has(f.set)) setLabel.set(f.set, f.s.name + (f.s.code ? ` (${f.s.code})` : '')); });
  const sel = (k, label, all, options) => field({ id: 'kf-' + k, label, type: 'select', value: F[k], options: [['', all], ...options], attrs: { 'data-f': k, 'data-nodraft': true } }), n = (t, m) => `${t} · ${m}`;
  const by = wide.matches ? '' : field({ id: 'kf-sort', label: 'Sortieren', type: 'select', value: sort, options: sorts().map(k => [k, sortName(k, !!DOWN[k])]), attrs: { 'data-nodraft': true } });
  return `<div class="kd-filters">${by}${sel('lang', 'Sprache', 'Alle', Object.keys(LANGS).filter(l => L.has(l)).map(l => [l, n(langName(l), L.get(l))]))}${sel('album', 'Ordner', 'Alle', [...(A.get('-') || F.album === '-' ? [['-', n('In keinem Ordner', A.get('-') || 0)]] : []), ...S().albums.map(a => [a.id, n(a.name, A.get(a.id) || 0)])])}${sel('set', 'Set', 'Alle', [...T].sort((a, b) => b[1] - a[1]).map(([k, m]) => [k, n(setLabel.get(k), m)]))}${sel('art', 'Kartentyp', 'Alle', Object.keys(ARTEN).filter(k => R.has(k) || k === F.art).map(k => [k, n(kindName(k), R.get(k) || 0)]))}${sel('cond', 'Zustand', 'Alle', CONDS.filter(([k]) => C.has(k)).map(([k, t]) => [k, n(t, C.get(k))]))}${sel('kind', 'Preis', 'Alle', Object.keys(KINDS).filter(k => K.has(k)).map(k => [k, n(KINDS[k], K.get(k))]))}<div class="kd-flags">${Object.entries(FLAGS).map(([k, t]) => `<button type="button" class="toggle" id="kf-${k}" data-flag="${k}" aria-pressed="${F[k]}">${t}</button>`).join('')}</div></div>`;
}
const active = () => Object.keys(NONE).filter(k => k !== 'q' && changedF(k));
const label = k => ({ lang: () => langName(F.lang), set: () => { const c = S().copies.find(x => fact(x).set === F.set); return c ? fact(c).s.name : F.set; }, album: () => F.album === '-' ? 'In keinem Ordner' : S().albums.find(a => a.id === F.album)?.name || 'Ordner', cond: () => CONDS.find(x => x[0] === F.cond)?.[1], kind: () => KINDS[F.kind], art: () => kindName(F.art) }[k]?.() || FLAGS[k]);
const sorts = () => Object.keys(SORTS).filter(k => k === sort || (k !== 'd30' || span) && (k !== 'gain' || S().copies.some(c => c.buy != null)));
const sortName = (k, down) => SORTS[k][down ? 1 : 0] || SORTS[k][0];
function filters() {
  if (F.album && F.album !== '-' && !S().albums.some(a => a.id === F.album)) F.album = '';
  fresh();
  const on = active(), arrow = `<span class="${desc ? '' : 'ab-upp'}">${icon('down')}</span>`;
  set(has('#kd-look'), look === 'grid' ? 'Als Liste' : 'Als Bilder');
  // Noch einmal auf die gewählte Sortierung tippen kehrt sie um
  const chip = k => `<button type="button" class="toggle" id="ks-${k}" data-sort="${k}" aria-pressed="${sort === k}"${sort === k ? ` title="Umkehren"` : ''}>${sortName(k, sort === k ? desc : !!DOWN[k])}${sort === k ? (SORTS[k][1] ? '' : arrow) + `<span class="sr">${desc ? 'absteigend' : 'aufsteigend'}, umkehren</span>` : ''}</button>`, extra = !wide.matches && !MAIN.includes(sort);
  set(has('#kd-sort'), sorts().filter(k => wide.matches || MAIN.includes(k)).map(chip).join(''));
  set(has('#kd-filter'), icon('filter') + 'Filter' + (on.length ? ` ${on.length}` : ''));
  set(has('#kd-chips'), (extra ? chip(sort) : '') + on.map(k => `<button type="button" class="toggle" data-drop="${k}" id="kc-${k}"><span class="clip">${esc(label(k))}</span>${icon('x')}<span class="sr">entfernen</span></button>`).join('') + (on.length > 1 ? '<button type="button" class="btn quiet" id="kd-reset">Alle entfernen</button>' : ''));
  has('#kd-chips').hidden = !on.length && !extra;
}
/** Kopfzeile: Wert der gezeigten Karten, Anzahl, Veränderung und Gewinn */
function total() {
  const t = value.totals(list, S().settings), left = [t.open && `${t.open} offen`, t.estimatedCount && `${t.estimatedCount} geschätzt`].filter(Boolean), all = list.length === S().copies.length;
  const moved = list.filter(c => fact(c).counts).map(changeOf).filter(Boolean), diff = moved.reduce((a, d) => a + d.abs, 0);
  const lines = [moved.length ? `<span>${delta(diff, null)} in ${span} Tagen</span>` : '', t.gainCount && t.counted ? `<span title="${plural(t.gainCount, 'Karte', 'Karten')} mit Kaufpreis">${delta(t.gain, t.gainPct)} Gewinn</span>` : ''].join('');
  const tools = wide.matches ? `<button type="button" class="toggle" id="kd-enter" aria-pressed="${entering}">${icon('edit')}Eintragen</button><button type="button" class="toggle" id="kd-pick" aria-pressed="${picking}">${icon('check')}Auswählen</button>` : `<button type="button" class="btn quiet" id="kd-more" aria-haspopup="dialog">Bearbeiten</button>`;
  set(has('#kd-sum'), `<div class="kd-wert">${t.counted ? tag(eur(t.total), { key: 'karten-summe', sr: 'Wert' }) : ''}<p role="status">${all ? '' : `${list.length} von `}${plural(S().copies.length, 'Karte', 'Karten')}${left.length ? `, <span class="mut">${left.join(', ')}</span>` : ''}</p></div><div class="kd-tun">${tools}</div>${lines ? `<p class="kd-diff">${lines}</p>` : ''}`);
}
function paint(reset) {
  if (!el || !has('#kd-list')) return;
  list = choose(); total();
  const box = has('#kd-list'); box.className = !list.length || entering || look === 'list' ? 'kd page' : 'kd';
  if (!list.length) { drawn = 0; box.innerHTML = empty({ kind: 'search', title: 'Keine passende Karte', text: F.q ? `Zu „${F.q}“ gibt es ${active().length ? 'mit diesen Filtern ' : ''}nichts in deiner Sammlung.` : 'Mit diesen Filtern bleibt nichts übrig.', action: [{ label: 'Alle Karten zeigen', id: 'kd-clear' }, ...(F.q ? [{ label: 'Neue Karte hinzufügen', href: '#neu', icon: 'plus' }] : [])] }); return bar(); }
  const n = Math.min(Math.max(shown, STEP), list.length), view = entering ? 'list' : look, key = view + picking + entering + sort + span + roomy.matches, keep = !reset && box._k === key ? new Map([...box.querySelectorAll('[data-id]')].map(x => [x.dataset.id, x])) : new Map();
  box._k = key; drawn = 0;
  cols = columns(); box.style.setProperty('--sp', cols.map(([k]) => ({ cond: '62px', value: '112px' }[k] || (roomy.matches ? '172px' : '88px'))).join(' ') + (picking ? ' 28px' : ''));
  const head = entering ? entryHead() : look === 'list' && wide.matches ? headRow() : '', wrap = document.createElement('div');
  wrap.className = entering ? 'rows kd-form' : look === 'grid' ? 'kd-grid' : 'rows kd-list'; wrap.id = 'kd-items';
  add(wrap, n, keep);
  box.innerHTML = head; box.append(wrap); bar();
}
const htmlOf = c => entering ? entryRow(c) : look === 'grid' ? gridCell(c) : listRow(c), plain = h => h.replace(/ data-face="f\d+"/g, '');
function add(wrap, n, keep) {
  const parts = document.createElement('div'); let html = ''; const order = [];
  for (const c of list.slice(drawn, n)) { const h = htmlOf(c), p = plain(h), o = keep?.get(c.id); if (o && o._h === p) order.push(o); else { html += h; order.push(p); } }
  parts.innerHTML = html; const made = [...parts.children]; let i = 0;
  wrap.append(...order.map(x => { if (typeof x !== 'string') return x; const e = made[i++]; e._h = x; return e; })); drawn = n;
}
function more() { const w = has('#kd-items'); if (w) add(w, Math.min(shown, list.length)); }

const check = '<span class="ab-tick" aria-hidden="true">' + icon('check') + '</span>';
const button = (h, c) => h.replace(/^<(?:a|div)( class="[^"]*")(?: href="[^"]*")?/, `<button type="button" role="checkbox" aria-checked="${chosen.has(c.id)}"$1`).replace(/<\/(?:a|div)>$/, '</button>');
const stateOf = c => esc(c.grade ? `${c.grade.by} ${c.grade.note}`.trim() : c.cond);
/** Spalten am PC: Veränderung und Gewinn nur, wenn es dafür Daten gibt */
const columns = () => [['cond', 'Zustand'], ...(span ? [['d30', `${span} Tage`]] : []), ...(S().copies.some(c => c.buy != null) ? [['gain', 'Gewinn']] : []), ['value', 'Wert']];
let cols = [];
function listRow(c) {
  const f = fact(c), s = f.s, d = changeOf(c), g = gainOf(c), pct = c.buy ? g / c.buy * 100 : null;
  let right, sub = `${langChip(c.lang)}${f.arten[0] ? emblem(f.arten[0]) : ''}<span>${esc(s.label).replace(/^(\S+) (\S+)$/, '$1\u00a0$2')}</span>`;
  if (wide.matches) {
    const none = '<span class="mut">–</span>', cell = { cond: `<span class="c1">${stateOf(c)}</span>`, d30: `<span>${d ? delta(d.abs, roomy.matches ? d.pct : null) : none}</span>`, gain: `<span>${g == null ? none : delta(g, roomy.matches ? pct : null)}</span>`, value: `<span class="kd-w">${priceTag(c)}${kurs(c)}${psaTag(c)}</span>` };
    right = `<span class="cols">${cols.map(([k]) => cell[k]).join('')}${picking ? check : ''}</span>`;
    if (f.n.orig) sub += `<span lang="${esc(f.n.origLang)}">${esc(f.n.orig)}</span>`;
  } else {
    const x = sort === 'gain' ? g == null ? '' : delta(g, null) : sort === 'd30' && d ? delta(d.abs, null) : kurs(c);
    right = picking ? `<span class="kd-r">${priceTag(c)}${check}</span>` : priceTag(c) + x + psaTag(c); if (c.grade || c.cond !== 'NM') sub += `<span>${stateOf(c)}</span>`;
  }
  const h = row(c, { right, sub }).replace('class="row"', 'class="row kd-row"');
  return picking ? button(h, c) : h;
}
function gridCell(c) {
  const d = sort === 'gain' ? gainOf(c) : sort === 'd30' ? changeOf(c)?.abs : null, h = pocket(c).replace('<span class="cap">', `${band(c)}<span class="cap">`).replace('</span><span class="foot">', `<small>${esc(fact(c).s.name)}</small></span><span class="foot">`).replace(/<\/span><\/(a|div)>$/, `</span><span class="kz">${d == null ? sort === 'gain' ? '' : kurs(c) : delta(d, null)}</span>${psaTag(c)}</$1>`);
  return picking ? button(h, c).replace('<span class="sleeve">', '<span class="sleeve">' + check) : h;
}
function headRow() {
  const b = (k, t) => k === 'cond' ? `<span>${t}</span>` : `<button type="button" id="kh-${k}" data-sort="${k}" aria-pressed="${sort === k}">${t}${sort === k ? `<span class="${desc ? '' : 'ab-upp'}">${icon('down')}</span>` : ''}</button>`;
  return `<div class="kd-head">${b('name', 'Karte')}<div class="cols">${cols.map(x => b(...x)).join('')}${picking ? '<span></span>' : ''}</div></div>`;
}
function bar() {
  const b = has('#kd-bar'); if (!b) return; b.hidden = !picking; el.classList.toggle('kd-picking', picking); if (!picking) { el.classList.remove('kd-seek'); return set(b, ''); }
  const l = S().copies.filter(c => chosen.has(c.id)), t = value.totals(l, S().settings);
  set(b, `<p role="status">${l.length ? `<b>${l.length} ausgewählt</b>${t.counted ? `<span class="num">${eur(t.total)}</span>` : ''}` : 'Karten antippen'}</p><button type="button" class="icb" id="ka-seek" aria-label="Suchen und filtern">${icon('search')}</button><button type="button" class="btn quiet" id="kd-all">${allChosen() ? 'Keine' : 'Alle'}</button><button type="button" class="btn" id="ka-end">Fertig</button><button type="button" class="btn primary" id="ka-do" aria-haspopup="dialog"${l.length ? '' : ' disabled'}>Ändern</button>`);
}
const allChosen = () => list.length > 0 && list.every(c => chosen.has(c.id));
/** Was mit den ausgewählten Karten geschehen soll */
function doMany() {
  const s = sheet({ title: plural(chosen.size, 'Karte', 'Karten') + ' ändern', body: `<div class="menu">${[['put', 'album', 'In einen Ordner stecken'], ['buy', 'sale', 'Kaufpreis eintragen'], ['cond', 'check', 'Zustand ändern'], ['lang', 'edit', 'Sprache ändern'], ['del', 'trash', 'Löschen']].map(([k, i, t]) => `<button type="button" id="ka-${k}">${icon(i)}<span>${t}</span></button>`).join('')}</div>` });
  s.body.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; s.close();
    ({ 'ka-put': () => putInto([...chosen]).then(ok => { if (ok && el) mode(false); }), 'ka-buy': buyMany, 'ka-cond': () => setMany('cond'), 'ka-lang': () => setMany('lang'), 'ka-del': remove })[b.id]();
  });
}
/** Handy: selten Gebrauchtes hinter einem Knopf */
function moreSheet() {
  const lack = S().copies.filter(c => c.buy == null).length;
  const s = sheet({ title: 'Sammlung', body: `<div class="menu"><button type="button" id="km-enter">${icon('edit')}<span>Kaufpreise eintragen<small>${lack ? `Bei ${plural(lack, 'Karte', 'Karten')} noch offen` : 'Auch Zustand und eigener Preis'}</small></span></button><button type="button" id="km-pick">${icon('check')}<span>Karten auswählen<small>Mehrere auf einmal ändern</small></span></button><a href="#album">${icon('album')}<span>Ordner</span></a></div>` });
  s.el.querySelector('#km-enter').onclick = () => { s.close(); entry(true); };
  s.el.querySelector('#km-pick').onclick = () => { s.close(); mode(true); };
}

/* ---------- Eintragen: Zustand, Kaufpreis, Datum und eigener Preis direkt in der Liste ---------- */
// Die Reihenfolge bleibt beim Eintragen stehen; jedes Feld speichert beim Verlassen, Enter springt eine Zeile tiefer.
const E = { cond: 'Zustand', buy: 'Kaufpreis', day: 'Gekauft am', own: 'Eigener Preis' };
const jobs = new Map(); let warned = false; let doneIds = new Set();
const plainMoney = n => n == null ? '' : eur(n, { always: true }).replace(/[^\d,]/g, '');
const stored = (c, f) => f === 'cond' ? c.cond : f === 'day' ? c.buyDate || '' : plainMoney(f === 'buy' ? c.buy : c.own.at(-1)?.[1]);
function entry(on) {
  if (on) { hush(); document.querySelectorAll('.toast:has(.u) .x').forEach(x => x.click()); picking = false; chosen.clear(); } else flush();
  entering = on; doneIds = new Set(); paint(true); toTop();
}
function entryHead() {
  return `<div class="kd-hint"><p role="status" id="kd-did">${didText()}</p><button type="button" class="btn primary" id="kd-ready">Fertig</button></div><div class="kd-ehead" aria-hidden="true"><span></span>${Object.values(E).map(t => `<span>${t}</span>`).join('')}<span>Wert</span></div>`;
}
const didText = () => doneIds.size ? `${icon('check')}${plural(doneIds.size, 'Karte', 'Karten')} gespeichert` : 'Jedes Feld speichert von selbst. Enter springt zur nächsten Karte.';
function entryRow(c) {
  const f = fact(c), n = esc(f.n.main), off = v => isHidden() && v != null;
  const input = (k, v, x) => `<label class="ke-${k}"><small>${E[k]}</small><input class="input" data-e="${k}" data-nodraft id="ke-${k}-${esc(c.id)}" aria-label="${E[k]}, ${n}" ${x} value="${esc(v)}"></label>`;
  const money = (k, v, hint) => input(k, off(v) ? '' : plainMoney(v), `type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="${off(v) ? '•••' : hint}"${off(v) ? ' disabled title="Beträge sind ausgeblendet"' : ''}`);
  return `<div class="ke-row" data-e-id="${esc(c.id)}">${row(c, { right: '', orig: false, sub: `${langChip(c.lang)}<span>${esc(f.s.label)}</span>` })}<label class="ke-cond"><small>Zustand</small><select class="input" data-e="cond" data-nodraft id="ke-cond-${esc(c.id)}" aria-label="Zustand, ${n}">${CONDS.map(([k, t]) => `<option value="${k}" title="${t}"${k === c.cond ? ' selected' : ''}>${k}</option>`).join('')}</select></label>${money('buy', c.buy, 'offen')}${input('day', c.buyDate || '', `type="date" max="${today()}" min="1996-01-01"`)}${money('own', c.own.at(-1)?.[1], 'keiner')}<span class="ke-val">${priceTag(c)}</span></div>`;
}
/** Nach dem Speichern oder einer Änderung von außen: Werte nachziehen, ohne Felder in Arbeit anzufassen. */
function sync() {
  const by = new Map(S().copies.map(c => [c.id, c]));
  for (const r of el.querySelectorAll('.ke-row')) {
    const c = by.get(r.dataset.eId); if (!c) { r.remove(); continue; }
    const v = r.querySelector('.ke-val'), h = priceTag(c); if (v._h !== h) { v._h = h; v.innerHTML = h; }
    const sum = isHidden();
    for (const n of r.querySelectorAll('[data-e]')) {
      if (n === document.activeElement || n.hasAttribute('aria-invalid') || jobs.has(n.id)) continue;
      const w = stored(c, n.dataset.e), money = n.dataset.e === 'buy' || n.dataset.e === 'own', hide = money && sum && w !== '';
      if (money) { n.disabled = hide; n.placeholder = hide ? '•••' : n.dataset.e === 'buy' ? 'offen' : 'keiner'; }
      const x = hide ? '' : w; if (n.value !== x) n.value = x;
    }
  }
  list = list.map(c => by.get(c.id)).filter(Boolean); drawn = el.querySelectorAll('.ke-row').length; total();
  set(has('#kd-did'), didText());
}
function mark(n, text) {
  const r = n.closest('.ke-row'); r.querySelector(`[id="${n.id}-e"]`)?.remove();
  if (!text) { n.removeAttribute('aria-invalid'); n.removeAttribute('aria-describedby'); return; }
  n.setAttribute('aria-invalid', 'true'); n.setAttribute('aria-describedby', n.id + '-e');
  r.insertAdjacentHTML('beforeend', `<p class="ke-err" role="alert" id="${esc(n.id)}-e">${icon('alert')}<span>${esc(text)}</span></p>`);
}
async function commit(n) {
  if (jobs.has(n.id) && jobs.get(n.id).v === n.value) return;
  const cid = n.closest('.ke-row')?.dataset.eId, c = S().copies.find(x => x.id === cid), f = n.dataset.e, v = n.value.trim(); if (!c || n.disabled) return;
  if (n.validity?.badInput) return mark(n, 'Bitte ein vollständiges Datum eingeben.');
  if (v === stored(c, f)) { draft(null); return mark(n); }
  let patch;
  if (f === 'cond') patch = { cond: v };
  else if (f === 'day') { if (v && (v > today() || v < '1996-01-01')) return mark(n, v > today() ? 'Das Datum liegt in der Zukunft.' : 'Bitte das Jahr prüfen.'); patch = { buyDate: v || null }; }
  else {
    const x = parseMoney(v); if (Number.isNaN(x) || f === 'own' && x === 0) return mark(n, 'Bitte einen Betrag wie 12,50 eingeben.');
    patch = f === 'buy' ? { buy: x } : { own: x == null ? [] : [...c.own.filter(o => o[0] !== today()), [today(), x]] };
    if (x === (f === 'buy' ? c.buy : c.own.at(-1)?.[1] ?? null)) { n.value = stored(c, f); return mark(n); }
  }
  mark(n); const my = { v: n.value }; jobs.set(n.id, my);
  try { const j = store.saveCopy({ id: cid, ...patch }); await j; draft(null); doneIds.add(cid); if (jobs.get(n.id) === my) jobs.delete(n.id); if (el && entering) sync(); }
  catch (e) { if (jobs.get(n.id) === my) jobs.delete(n.id); if (n.isConnected) { n.value = v; mark(n, `${e.message} Deine Eingabe steht noch hier, Enter versucht es erneut.`); } else say(`${names(c).main}: ${e.message}`); }
}
/** Angefangenes Feld merken: Lädt die Seite neu, bevor es gespeichert ist, steht es danach wieder da. */
const DRAFT = 'ordner.eintrag';
const draft = n => { try { n ? sessionStorage.setItem(DRAFT, JSON.stringify([n.id, n.value, S().mode])) : sessionStorage.removeItem(DRAFT); } catch { /* ohne Zwischenspeicher */ } };
function redraft() {
  let d; try { d = JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return; } if (!d) return; draft(null);
  const i = list.findIndex(c => d[0].endsWith('-' + c.id)); if (i < 0 || d[2] !== S().mode) return;
  shown = Math.max(shown, i + 1); entry(true); const n = document.getElementById(d[0]); if (n && !n.disabled) { n.value = d[1]; commit(n); n.scrollIntoView({ block: 'center' }); }
}
/** Offene Eingabe sichern, bevor die Felder verschwinden */
function flush() { const n = document.activeElement; if (entering && el?.contains(n) && n.dataset?.e) commit(n); }
function key(e) {
  const n = e.target; if (!entering || !n.dataset?.e || e.isComposing) return;
  const d = e.key === 'Enter' ? e.shiftKey ? -1 : 1 : n.type === 'text' ? { ArrowDown: 1, ArrowUp: -1 }[e.key] : 0; if (!d) return; e.preventDefault();
  if (n.type === 'text' && Number.isNaN(parseMoney(n.value))) { commit(n); return n.scrollIntoView({ block: 'nearest' }); }
  let r = n.closest('.ke-row'), t = null;
  while (!t) { const was = r; r = d > 0 ? r.nextElementSibling : r.previousElementSibling; if (!r && d > 0 && drawn < list.length) { shown = drawn + STEP; more(); r = was.nextElementSibling; } if (!r) break; t = r.querySelector(`[data-e="${n.dataset.e}"]:not(:disabled)`); }
  if (t) { t.focus({ preventScroll: true }); t.select?.(); t.scrollIntoView({ block: 'nearest' }); } else n.blur();
}

/* ---------- Bedienung ---------- */
function toTop() { const y = has('#kd-list')?.getBoundingClientRect().top, m = raender().oben; if (y < m - 20) scrollBy(0, y - m - 16); }
function anew() { flush(); shown = STEP; remember(); filters(); paint(); toTop(); }
function input(e) { if (e.target.dataset.e) return draft(e.target); if (e.target.id !== 'kd-q') return; F.q = e.target.value; clearTimeout(timer); timer = setTimeout(anew, 90); }
function change(e) {
  const t = e.target;
  if (t.dataset.e) return void commit(t);
  if (t.id === 'kf-sort') { sort = t.value; desc = !!DOWN[sort]; anew(); }
  else if (t.dataset.f) { F[t.dataset.f] = t.value; anew(); }
}
function mode(on) { if (on) { hush(); if (entering) entry(false); } picking = on; chosen.clear(); last = null; paint(); }
function click(e) {
  if (e.target.closest('.kd-form label')) return;
  const b = e.target.closest('button,a'); if (!b) return; const d = b.dataset;
  if (d.id && picking) {
    const i = list.findIndex(c => c.id === d.id), on = !chosen.has(d.id), from = e.shiftKey && last != null ? Math.min(last, i) : i, to = e.shiftKey && last != null ? Math.max(last, i) : i;
    for (const c of list.slice(from, to + 1)) { on ? chosen.add(c.id) : chosen.delete(c.id); const n = has(`#kd-items [data-id="${c.id}"]`); if (n) { n.setAttribute('aria-checked', on); n._h = ''; } }
    last = i; return bar();
  }
  if (d.id) { returning = true; setOrder(list.map(c => c.id), 'Sammlung', '#karten'); return; }
  if (d.flag) { F[d.flag] = !F[d.flag]; return anew(); }
  if (d.drop) { F[d.drop] = NONE[d.drop]; anew(); return void has('#kd-filter')?.focus({ preventScroll: true }); }
  if (d.sort) { if (sort === d.sort) desc = !desc; else { sort = d.sort; desc = !!DOWN[sort]; } anew(); return void document.getElementById(b.id)?.focus({ preventScroll: true }); }
  switch (b.id) {
    case 'kd-look': if (entering) entry(false); look = look === 'grid' ? 'list' : 'grid'; remember(); filters(); paint(true); return toTop();
    case 'kd-more': return moreSheet();
    case 'kd-pick': mode(!picking); return void has('#kd-pick')?.focus({ preventScroll: true });
    case 'ka-end': mode(false); return void has('#kd-pick,#kd-more')?.focus({ preventScroll: true });
    case 'ka-seek': el.classList.toggle('kd-seek'); return;
    case 'ka-do': return doMany();
    case 'kd-enter': case 'kd-ready':
      if (entering && !warned) { const bad = has('.ke-row [aria-invalid]'); if (bad) { warned = true; bad.focus({ preventScroll: true }); bad.scrollIntoView({ block: 'center' }); return say('Ein Feld ist noch nicht gespeichert.'); } } // ein zweites „Fertig“ verwirft es
      if (warned) draft(null);
      warned = false; entry(!entering); if (entering && !wide.matches) return; return void has(entering ? '.kd-form input:not(:disabled)' : '#kd-enter,#kd-more')?.focus({ preventScroll: true });
    case 'kd-reset': F = { ...NONE, q: F.q }; anew(); return void has('#kd-q').focus({ preventScroll: true });
    case 'kd-clear': F = { ...NONE }; has('#kd-q').value = ''; anew(); return void has('#kd-q').focus({ preventScroll: true });
    case 'kd-filter': return filterSheet();
    case 'kd-all': { const all = allChosen(); list.forEach(c => all ? chosen.delete(c.id) : chosen.add(c.id)); paint(); return void has('#kd-all')?.focus({ preventScroll: true }); }
  }
}
function filterSheet() {
  const s = sheet({ title: wide.matches ? 'Filter' : 'Filter und Sortierung', body: form(), actions: [{ label: 'Zurücksetzen', close: false, onClick() { F = { ...NONE, q: F.q }; anew(); s.body.innerHTML = form(); done(); } }, { label: 'Zeigen', kind: 'primary', id: 'kf-done' }] });
  const done = () => { s.el.querySelector('#kf-done').textContent = `${plural(list.length, 'Karte', 'Karten')} zeigen`; };
  s.body.addEventListener('change', e => { change(e); done(); });
  s.body.addEventListener('click', e => { const b = e.target.closest('[data-flag]'); if (!b) return; F[b.dataset.flag] = !F[b.dataset.flag]; b.setAttribute('aria-pressed', F[b.dataset.flag]); anew(); done(); });
  done();
}
/** Preis eines anderen Drucks? Dann zählt er nur als Schätzung (Regel in value.js). */
const strange = (c, l) => c.k && (['ko', 'zh-Hans', 'zh-Hant'].includes(l) || (l === 'ja') !== c.k.startsWith('JP.') || (l !== 'ja' && !c.k.startsWith('INT.')));
function setMany(what) {
  const l = S().copies.filter(c => chosen.has(c.id)); if (!l.length) return; const isLang = what === 'lang';
  const options = isLang ? Object.keys(LANGS).map(k => [k, langName(k)]) : CONDS.map(([k, t]) => [k, `${t} (${k})`]), n = l.length === 1 ? names(l[0]).main : `${l.length} Karten`, common = l.every(c => c[what] === l[0][what]) ? l[0][what] : '';
  const s = sheet({
    title: isLang ? `Sprache für ${n}` : `Zustand für ${n}`, body: field({ id: 'km-v', label: isLang ? 'Sprache' : 'Zustand', type: 'select', value: common, options: common ? options : [['', 'Bitte wählen'], ...options] }) + '<p class="sm mut" id="km-say" style="margin-top:12px"></p>',
    actions: [{ label: 'Abbrechen' }, {
      label: 'Übernehmen', kind: 'primary', async onClick() {
        const v = s.el.querySelector('#km-v').value; if (!v) { s.fail(isLang ? 'Bitte eine Sprache wählen.' : 'Bitte einen Zustand wählen.'); return false; }
        const diff = l.filter(c => c[what] !== v); if (diff.length) await store.saveCopies(diff.map(c => ({ id: c.id, [what]: v })));
        if (el) mode(false); say(diff.length ? `${plural(diff.length, 'Karte', 'Karten')} geändert.` : 'Es gab nichts zu ändern.', { undo: diff.length > 0 });
      }
    }]
  });
  const hint = () => { const v = s.el.querySelector('#km-v').value, k = isLang && v ? l.filter(c => strange(c, v)).length : 0; s.el.querySelector('#km-say').textContent = k ? `Bei ${plural(k, 'Karte', 'Karten')} stammt der Preis dann von einem anderen Druck und zählt nur als Schätzung.` : isLang || !v ? '' : 'Der Marktpreis wird an den Zustand angepasst.'; };
  s.el.addEventListener('change', hint); hint();
}
/** Kaufpreis für alle ausgewählten Karten: je Karte oder als Gesamtpreis, der gleichmäßig verteilt wird. */
function buyMany() {
  const l = S().copies.filter(c => chosen.has(c.id)), had = l.filter(c => c.buy != null).length; if (!l.length) return;
  const s = sheet({
    title: l.length === 1 ? `Kaufpreis für ${names(l[0]).main}` : `Kaufpreis für ${l.length} Karten`, focus: '#km-buy',
    body: `<div class="stack">${l.length > 1 ? segmented({ id: 'km-how', label: 'Betrag gilt', wide: true, value: 'each', options: [['each', 'Je Karte'], ['all', 'Alle zusammen']] }) : ''}<div class="fields">${field({ id: 'km-buy', label: 'Betrag', type: 'money', placeholder: '0,00' })}${field({ id: 'km-day', label: 'Gekauft am', type: 'date', hint: 'freiwillig', attrs: { max: today(), min: '1996-01-01' } })}</div><p class="sm mut" id="km-say"></p></div>`,
    actions: [{ label: 'Abbrechen' }, {
      label: 'Übernehmen', kind: 'primary', id: 'km-go', async onClick() {
        const x = parseMoney(q('#km-buy').value), d = q('#km-day').value; if (x == null || Number.isNaN(x)) { s.fail('Bitte einen Betrag wie 12,50 eingeben.'); q('#km-buy').focus(); return false; }
        if (d && (d > today() || d < '1996-01-01')) { s.fail('Bitte das Datum prüfen.'); return false; }
        const part = split(x); await store.saveCopies(l.map((c, i) => ({ id: c.id, buy: part(i), ...(d ? { buyDate: d } : {}) })));
        if (el) mode(false); say(`Kaufpreis für ${plural(l.length, 'Karte', 'Karten')} gespeichert.`, { undo: true });
      }
    }]
  });
  const q = i => s.el.querySelector(i), all = () => !!q('#km-how [value=all]')?.checked;
  const split = x => { if (!all()) return () => x; const ct = Math.round(x * 100), low = Math.floor(ct / l.length), more = ct - low * l.length; return i => (low + (i < more ? 1 : 0)) / 100; }; // auf den Cent genau verteilt
  const hint = () => { const x = parseMoney(q('#km-buy').value); q('#km-say').textContent = [x > 0 && l.length > 1 ? all() ? `Ergibt rund ${eur(x / l.length, { always: true })} je Karte.` : `Zusammen ${eur(x * l.length, { always: true })}.` : '', had ? `${plural(had, 'Karte hat', 'Karten haben')} schon einen Kaufpreis, er wird ersetzt.` : ''].filter(Boolean).join(' '); };
  s.el.addEventListener('input', hint); s.el.addEventListener('change', hint); hint();
  s.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); q('#km-go').click(); } });
}
async function remove() {
  const ids = [...chosen], l = S().copies.filter(c => chosen.has(c.id)), n = l.length === 1 ? names(l[0]).main : `${l.length} Karten`;
  if (!l.length || !await confirm(`${l.length === 1 ? 'Die Karte verschwindet' : 'Sie verschwinden'} aus deiner Sammlung und aus dem Ordner. Für verkaufte Karten gibt es auf der Kartenseite „Verkaufen“.`, { title: `${n} löschen?`, ok: 'Löschen', danger: true })) return;
  try { const j = store.removeCopies(ids); if (el) mode(false); await j; say(`${n} gelöscht.`, { undo: true }); } catch (e) { say(e.message); }
}
