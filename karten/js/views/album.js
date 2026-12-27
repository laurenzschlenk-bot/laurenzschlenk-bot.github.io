// Ordner: Speicherkarten zur Auswahl, geöffneter Ordner mit Fächern, Umstecken. Gestaltung in css/album.css
import * as store from '../store.js';
import * as catalog from '../catalog.js';
import * as value from '../value.js';
import { go } from '../app.js';
import { esc, eur, icon, link, names, setInfo, LANGS, langName, langChip, face, tag, priceTag, pocket, row, field, segmented, empty, note, toast, sheet, confirm, plural, date, flip, insert, reduced, raender } from '../ui.js';
import { matches, showCards } from './cards.js';

export const id = 'album';
export const title = args => folderOf(args[0])?.name || 'Ordner';

const S = () => store.state;
const folderOf = i => S().albums.find(a => a.id === i) || null;
const wide = matchMedia('(min-width:861px)');
const own = (k, v) => { try { return v === undefined ? localStorage.getItem('ordner.album.' + k) : localStorage.setItem('ordner.album.' + k, v); } catch { return null; } };
let latest = null;
/** Kurzmeldung, die ihre Vorgängerin ablöst: „Rückgängig" meint immer die letzte Änderung. */
export function say(text, o) { latest?.close(); return latest = toast(text, o); }
export const hush = () => latest?.close();
const oops = e => { say(e?.message || 'Das hat nicht geklappt. Bitte noch einmal versuchen.'); };

/* ---------- Welche Karte steckt wo ---------- */
const PRINTS = { de: ['INT'], en: ['INT'], ja: ['JP'], ko: ['KR', 'JP'], 'zh-Hans': ['CN', 'JP'], 'zh-Hant': ['TW', 'JP'] };
const keyOf = s => s ? s.region + '.' + s.id : '';
/** Satz eines Set-Ordners. Set-IDs gibt es in mehreren Regionen, deshalb entscheidet die Sprache mit. */
function setFor(a) {
  if (a?.kind !== 'set' || !a.setId) return null;
  for (const r of [a.region, ...(PRINTS[a.lang] || [])]) { const s = r && catalog.set(a.setId, r); if (s) return s; }
  return a.lang ? null : catalog.set(a.setId);
}
let memo = {};
/** Verzeichnis: Exemplare je Ordner und je Satz mit Sprache. Gilt, bis sich Karten oder Ordner ändern. */
function places() {
  const { copies, albums } = S(), n = catalog.sets().length;
  if (memo.copies === copies && memo.albums === albums && memo.n === n) return memo;
  const inside = new Map(albums.map(a => [a.id, []])), bySet = new Map(), owner = new Map();
  for (const a of albums) { const s = setFor(a), k = s && keyOf(s) + '|' + (a.lang || ''); if (k && !owner.has(k)) owner.set(k, a); }
  const setKeys = new Map();
  for (const c of copies) {
    inside.get(c.album)?.push(c);
    if (!c.k) continue;
    const cut = c.k.slice(0, c.k.lastIndexOf('.')); let sk = setKeys.get(cut);
    if (sk === undefined) setKeys.set(cut, sk = keyOf(catalog.setOf(c.k)));
    const k = sk + '|' + c.lang, l = bySet.get(k); l ? l.push(c) : bySet.set(k, [c]);
  }
  return memo = { copies, albums, n, inside, bySet, owner, setKeys };
}
/** Ordner eines Exemplars: der zugewiesene, sonst der passende Set-Ordner. null = steckt nirgends. */
export function placeOf(c) {
  const p = places();
  if (c.album && p.inside.has(c.album)) return folderOf(c.album);
  const sk = c.k && p.setKeys.get(c.k.slice(0, c.k.lastIndexOf('.')));
  return sk && (p.owner.get(sk + '|' + c.lang) || p.owner.get(sk + '|')) || null;
}
export const looseCopies = () => S().copies.filter(c => !placeOf(c));

const isBase = (card, s) => { const m = /^(\d+)[a-z]?$/.exec(card.no); return !!(m && s?.total && +m[1] <= s.total); };
const loaded = new Map(); // Satzschlüssel -> Karten
async function loadSets(list) {
  await Promise.all(list.map(async a => { const s = setFor(a); if (!s || loaded.has(keyOf(s))) return; try { const c = await catalog.cardsOf(s); if (c.length) loaded.set(keyOf(s), c); } catch { /* wird im Ordner gemeldet */ } }));
}
const worth = c => { const p = value.price(c, S().settings); return p.status === 'mixed' || p.status === 'manual' ? p.value : -1; };
const byWorth = (a, b) => worth(b) - worth(a);
const looks = c => (c.photo || c.thumb ? 1 : 0);

/** Inhalt eines Ordners: slots = Liste aus null | {copies} | {card, copies} */
function model(a) {
  const p = places(), per = a.per, mine = p.inside.get(a.id) || [];
  if (a.kind !== 'set') {
    const at = new Map(), rest = [], fix = [];
    for (const c of mine) Number.isInteger(c.slot) && c.slot < 500 * per && !at.has(c.slot) ? at.set(c.slot, c) : rest.push(c);
    let i = 0; for (const c of rest) { while (at.has(i)) i++; at.set(i, c); fix.push({ id: c.id, slot: i }); }
    const last = at.size ? Math.max(...at.keys()) : -1, pages = Math.max(a.pages || 1, Math.ceil((last + 1) / per));
    const slots = Array.from({ length: pages * per }, (_, j) => at.has(j) ? { copies: [at.get(j)] } : null);
    return { a, free: true, slots, pages, fix, last, copies: mine, used: at.size, room: pages * per };
  }
  const set = setFor(a), cards = set && loaded.get(keyOf(set)) || [], base = cards.filter(c => isBase(c, set));
  const split = base.length > 0 && base.length < cards.length, scope = split && own('scope.' + a.id) !== 'all' ? 'base' : 'all', shown = scope === 'base' ? base : cards;
  const fits = new Map(), extra = [], have = new Set();
  const add = c => { if (have.has(c.id)) return; have.add(c.id); const l = fits.get(c.k); l ? l.push(c) : fits.set(c.k, [c]); };
  for (const c of p.bySet.get(keyOf(set) + '|' + a.lang) || []) add(c);
  if (set && !a.lang) for (const l of Object.keys(LANGS)) for (const c of p.bySet.get(keyOf(set) + '|' + l) || []) add(c);
  for (const c of mine) if (!have.has(c.id)) set && c.k && cards.length && keyOf(catalog.setOf(c.k)) === keyOf(set) ? add(c) : extra.push(c);
  for (const l of fits.values()) l.sort((x, y) => (y.album === a.id) - (x.album === a.id) || looks(y) - looks(x) || byWorth(x, y));
  const slots = shown.map(card => ({ card, copies: fits.get(card.k) || [] }));
  while (slots.length % per) slots.push(null);
  const extraFrom = extra.length ? slots.length / per + 1 : 0;
  for (const c of extra) slots.push({ copies: [c] });
  while (slots.length % per || !slots.length) slots.push(null);
  const keys = new Set(shown.map(c => c.k)), copies = [...[...fits.values()].flat(), ...extra];
  const outside = [...fits].filter(([k]) => !keys.has(k)).length;
  return { a, free: false, set, cards: shown, all: cards, split, scope, slots, pages: slots.length / per, extraFrom, extra, copies, outside, missingCatalog: !cards.length };
}
const progress = m => value.setProgress(m.set, m.cards, m.copies, S().settings);
/** Günstigster Marktpreis einer Katalogkarte, wie in value.setProgress. */
function guess(card) {
  const l = (card.v || []).filter(v => !/1st[ -]?edition/i.test(v.s || '')).map(v => value.marketPrice(card.k, v.id, S().settings)?.value).filter(n => n != null);
  return l.length ? Math.min(...l) : null;
}

/* ---------- Farben der Speicherkarten; die Schlüssel stehen so in gespeicherten Ordnern ---------- */
const CLOTH = { petrol: ['Türkis', '#1B7A88'], nacht: ['Blau', '#3B55A8'], wald: ['Grün', '#37784A'], bordeaux: ['Weinrot', '#9A2F52'], ziegel: ['Orange', '#B2542A'], pflaume: ['Violett', '#6D57AB'], schiefer: ['Grau', '#635D78'] };
const clothOf = a => { if (CLOTH[a.color]) return a.color; let h = 7; for (const ch of a.id) h = h * 31 + ch.charCodeAt(0) >>> 0; return Object.keys(CLOTH)[h % 6]; };
const nextCloth = () => { const used = S().albums.map(clothOf); return Object.keys(CLOTH).map(k => [used.filter(u => u === k).length, k]).sort((a, b) => a[0] - b[0])[0][1]; };

/* ---------- Einsetzen ohne Flackern: unveränderte Fächer behalten ihr Element ---------- */
const norm = h => h.replace(/ data-face="f\d+"/g, '');
function fill(node, html) {
  if (!node) return false;
  const n = norm(html); if (node._h === n) return false; node._h = n;
  const old = new Map(); node.querySelectorAll('.pocket[id]').forEach(p => old.set(p.id, p));
  const box = document.createElement('div'); box.innerHTML = html;
  box.querySelectorAll('.pocket[id]').forEach(p => { p._h = norm(p.outerHTML); const o = old.get(p.id); if (o && o._h === p._h) p.replaceWith(o); });
  node.replaceChildren(...box.childNodes);
  return true;
}
const asButton = (html, attrs = '') => html.replace(/^<(?:a|div)( class="[^"]*")(?: href="[^"]*")?/, `<button type="button"$1 ${attrs}`).replace(/<\/(?:a|div)>$/, '</button>');

/* ---------- Ansicht ---------- */
let el = null, here = [], held = null, arrange = false, mode = own('mode') || 'value', shownPage = 1, shape = '', drag = null, tidy = null;
if (!['value', 'd30', 'gain'].includes(mode)) mode = 'value';

export async function render(box, args) {
  destroy(); el = box; here = args; shape = '';
  tidy = new AbortController(); const o = { signal: tidy.signal };
  document.addEventListener('keydown', keys, o); wide.addEventListener('change', () => draw(), o);
  el.addEventListener('click', click, o); el.addEventListener('change', change, o);
  el.addEventListener('pointerdown', down, o); addEventListener('pointermove', move, o); addEventListener('pointerup', up, o); addEventListener('pointercancel', cancel, o);
  el.addEventListener('touchmove', e => { if (drag?.on || drag?.swipe) e.preventDefault(); }, { ...o, passive: false });
  el.addEventListener('dragstart', e => e.preventDefault(), o);
  el.addEventListener('contextmenu', e => { if (drag?.touch && e.target.closest('.pocket')) e.preventDefault(); }, o);
  await need(); if (el === box) draw();
}
const need = () => loadSets(here[0] ? [folderOf(here[0])].filter(Boolean) : S().albums);
export async function update() { const box = el; if (S().albums.some(a => (!here[0] || a.id === here[0]) && setFor(a) && !loaded.has(keyOf(setFor(a))))) await need(); if (el === box) draw(); }
export function destroy() { stopDrag(); tidy?.abort(); tidy = null; el = null; held = null; arrange = false; }

export async function navigate(box, args) {
  const from = here, a = folderOf(args[0]); here = args;
  if (a && from[0] === args[0] && shape) return turnTo(clampPage(args[1], model(a)));
  held = null; arrange = false; shape = '';
  await need(); if (el !== box || here !== args) return;
  box.replaceChildren(); draw(); scrollTo(0, 0);
  const h = box.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
const clampPage = (p, m) => Math.min(Math.max(parseInt(p, 10) || 1, 1), m.pages);

function draw() {
  if (!el) return;
  if (!here[0]) return shelf();
  const a = folderOf(here[0]);
  if (!a) { shape = ''; held = null; arrange = false; el.innerHTML = `<div class="spread one"><section class="page"><h1 class="sr">Ordner</h1>${empty({ kind: 'search', title: 'Diesen Ordner gibt es nicht mehr', text: 'Deine Karten sind davon nicht betroffen.', action: { label: 'Alle Ordner', href: '#album' } })}</section></div>`; return; }
  binder(a);
}

/* ---------- Alle Ordner ---------- */
function shelf() {
  const { albums, copies } = S(), first = shape !== 'shelf';
  if (first) { el.innerHTML = '<div class="toolbar" id="sh-bar"></div><div id="sh-loose"></div><div id="sh-main"></div>'; shape = 'shelf'; }
  const loose = albums.length || copies.length ? looseCopies() : [];
  fill(el.querySelector('#sh-bar'), `<h1>Ordner</h1>${albums.length > 1 ? `<button type="button" class="btn" id="sh-sort">${icon('sort')}Ordnen</button>` : ''}`);
  fill(el.querySelector('#sh-loose'), loose.length && albums.length ? `<div class="ab-loose"><p>${loose.length === 1 ? 'Eine Karte steckt' : loose.length + ' Karten stecken'} in keinem Ordner.</p><div class="acts"><button type="button" class="btn" id="sh-see">Ansehen</button><button type="button" class="btn primary" id="sh-auto">Einsortieren</button></div></div>` : '');
  el.querySelector('#sh-loose').hidden = !(loose.length && albums.length);
  let html;
  if (!albums.length) html = `<div class="spread one"><section class="page">${copies.length
    ? empty({ title: 'Noch kein Ordner', text: `${copies.length === 1 ? 'Deine Karte wartet' : `Deine ${copies.length} Karten warten`} auf einen Platz.`, action: [{ label: 'Automatisch einsortieren', id: 'sh-auto', icon: 'stack' }, { label: 'Ordner anlegen', id: 'sh-new', icon: 'plus' }] })
    : empty({ title: 'Noch kein Ordner', text: 'Lege einen Ordner an oder erfasse zuerst eine Karte.', action: [{ label: 'Ordner anlegen', id: 'sh-new', icon: 'plus' }, { label: 'Karte hinzufügen', href: '#neu' }] })}</section></div>`;
  else html = `<div class="ab-alle">${albums.map(tile).join('')}<button type="button" class="ab-neu sel" id="sh-new2">${icon('plus')}Neuer Ordner</button></div>`;
  fill(el.querySelector('#sh-main'), html);
}
function sumTag(copies, size, key) {
  const t = value.totals(copies, S().settings);
  if (t.counted) return tag(eur(t.total, { round: size === 'm' && t.total >= 1000 }), { size, key, sr: 'Wert' });
  if (t.estimatedCount) return tag('≈\u00a0' + eur(t.estimated), { kind: 'est', size, key, sr: 'Schätzung', title: 'Geschätzt aus einem anderen Druck' });
  return copies.length ? tag('offen', { kind: 'none', size, key, sr: 'Wert' }) : '';
}
/** Ein Ordner als Speicherkarte: farbiges Gehäuse mit Aufkleber, darauf die wertvollsten Karten und der Belegungsstand */
function tile(a) {
  const m = model(a), top = [...m.copies].sort((x, y) => looks(y) - looks(x) || byWorth(x, y)).slice(0, 4);
  let have, of, text;
  if (m.free) { have = m.used; of = m.room; text = `${m.used} von ${of} Fächern`; }
  else if (m.missingCatalog) text = plural(m.copies.length, 'Karte', 'Karten');
  else { const p = progress(m); have = p.owned; of = p.total; text = `${have} von ${of} Karten`; }
  return `<a class="ab-karte sel" href="${link('album', a.id)}" id="al-${esc(a.id)}" style="--fc:${CLOTH[clothOf(a)][1]}"><span class="ab-kopf"><i></i>${a.lang ? `<span aria-hidden="true">${esc(LANGS[a.lang]?.[0] || a.lang)}</span>` : ''}</span><span class="ab-schild"><b>${esc(a.name)}</b>${a.lang ? `<span class="sr">${esc(langName(a.lang))},</span>` : ''}<span class="ab-bilder">${top.map(c => face(c, { size: 'xs', alt: '' })).join('')}${'<span class="ab-leer"></span>'.repeat(4 - top.length)}</span>${of ? `<span class="meter" aria-hidden="true"><i style="width:${Math.min(100, have / of * 100).toFixed(1)}%"></i></span>` : ''}<span class="ab-fuss"><span class="sm mut">${text}</span>${sumTag(m.copies, 'm', 'al' + a.id)}</span></span></a>`;
}

/* ---------- Geöffneter Ordner ---------- */
const MODES = [['value', 'Wert'], ['d30', '30 Tage'], ['gain', 'Gewinn']];
function binder(a) {
  const m = model(a), want = a.id + (wide.matches ? '+' : '-');
  shownPage = clampPage(here[1], m);
  if (held && !m.copies.some(c => c.id === held)) held = null;
  if (shape !== want) {
    const bar = '<div class="toolbar alb-bar" id="alb-bar"></div>', hold = '<div id="alb-hold" class="alb-hold" hidden></div>', map = '<div id="alb-plan"></div>', by = '<div id="alb-by"></div>', side = '<section class="page alb-info" id="alb-info" aria-label="Stand des Ordners"></section>', b = '<div class="alb" id="alb-book"></div>';
    el.innerHTML = wide.matches ? `${bar}<div class="alb-zeile">${map}${by}</div>${hold}<div class="alb-zwei">${b}${side}</div>` : `${bar}${by}${hold}${b}${map}${side}`;
    shape = want;
  }
  parts(m); book(m);
}
function parts(m) {
  const a = m.a, $ = s => el.querySelector(s);
  fill($('#alb-bar'), `<a class="icb" href="#album" id="alb-back" aria-label="Alle Ordner" title="Alle Ordner">${icon('back')}</a><h1>${esc(a.name)}</h1><span class="tools">${m.free && m.copies.length ? `<button type="button" class="toggle" id="alb-move" aria-pressed="${arrange}" aria-label="Umstecken" title="Umstecken">${icon('move')}<span>Umstecken</span></button>` : ''}<button type="button" class="icb" id="alb-edit" aria-label="Ordner bearbeiten" title="Ordner bearbeiten">${icon('gear')}</button></span>`);
  fill($('#alb-by'), m.copies.length ? segmented({ id: 'alb-mode', label: 'Unter jeder Karte steht', wide: !wide.matches, options: MODES, value: mode }) : ''); $('#alb-by').hidden = !m.copies.length;
  el.querySelectorAll('#alb-mode input').forEach(i => { i.dataset.nodraft = ''; });
  const h = $('#alb-hold'), c = held && m.copies.find(x => x.id === held); h.hidden = !arrange;
  fill(h, arrange ? `<p role="status">${c ? `<b>${esc(names(c).main)}</b>: Ziel antippen` : 'Karte antippen oder ziehen'}</p><span>${c ? `<button type="button" class="btn quiet" id="hold-out">Herausnehmen</button><button type="button" class="btn quiet" id="hold-to">In Ordner</button>` : ''}<button type="button" class="btn" id="hold-x">${c ? 'Abbrechen' : 'Fertig'}</button></span>` : '');
  const n = m.pages;
  if (fill($('#alb-plan'), n > 1 || m.free ? `<nav class="ab-plan" id="alb-map" data-scroll aria-label="Seiten">${Array.from({ length: n }, (_, i) => mini(m, i + 1, shownPage === i + 1)).join('')}${m.free && n < 500 ? `<button type="button" class="ab-mini add" id="alb-more" aria-label="Seite anhängen" title="Seite anhängen">${icon('plus')}</button>` : ''}</nav>` : '')) {
    const s = $('#alb-map'), q = s?.querySelector('[aria-current]'); if (q && (q.offsetLeft < s.scrollLeft + 40 || q.offsetLeft + q.offsetWidth > s.scrollLeft + s.clientWidth - 40)) s.scrollLeft = q.offsetLeft - s.clientWidth / 2 + 22;
  }
  $('#alb-plan').hidden = !(n > 1 || m.free); fill($('#alb-info'), info(m));
}
function mini(m, p, on) {
  const per = m.a.per, cols = per === 4 ? 2 : per === 9 || !wide.matches ? 3 : 4, rows = per / cols, w = 24 / cols, h = 32 / rows; let full = '', gap = '', n = 0, places = 0;
  m.slots.slice((p - 1) * per, p * per).forEach((s, i) => { if (!s && !m.free) return; places++; const d = `M${(i % cols * w + .8).toFixed(1)} ${(Math.floor(i / cols) * h + .8).toFixed(1)}h${(w - 1.6).toFixed(1)}v${(h - 1.6).toFixed(1)}h-${(w - 1.6).toFixed(1)}z`; if (s?.copies.length) { full += d; n++; } else gap += d; });
  return `<button type="button" class="ab-mini" data-page="${p}" id="mini-${p}"${on ? ' aria-current="page"' : ''} aria-label="Seite ${p}, ${n} von ${places} belegt" title="Seite ${p}"><svg viewBox="0 0 24 32" aria-hidden="true"><path class="g" d="${gap}"/><path class="f" d="${full}"/></svg></button>`;
}
const slotCols = m => m.a.per === 4 ? 2 : m.a.per === 9 || !wide.matches ? 3 : 4;

function book(m) {
  const b = el.querySelector('#alb-book'); fill(b, side(m, shownPage));
  b.classList.toggle('ab-arrange', arrange);
}
function side(m, p) {
  const per = m.a.per, from = (p - 1) * per, cls = per === 4 ? 'p4' : per === 12 ? 'p12' : '';
  const turn = (dir, on) => on ? `<button type="button" class="icb" id="alb-${dir < 0 ? 'prev' : 'next'}" data-pad="${dir < 0 ? 'left' : 'right'}" aria-label="${dir < 0 ? 'Zurückblättern' : 'Weiterblättern'}">${icon(dir < 0 ? 'left' : 'right')}</button>` : '<span></span>';
  return `<section class="page alb-page" aria-label="Seite ${p}"><div class="reiter">${turn(-1, p > 1)}<span>${m.extraFrom && p >= m.extraFrom ? 'Weitere Karten' : `Seite ${p} von ${m.pages}`}</span>${turn(1, p < m.pages)}</div><div class="pockets ${cls}">${m.slots.slice(from, from + per).map((s, j) => cell(m, s, from + j)).join('')}</div></section>`;
}
function cell(m, s, i) {
  const at = `data-slot="${i}"`;
  if (!s) return m.free ? `<button type="button" class="pocket free${held ? ' ab-aim' : ''}" ${at} id="slot-${i}" aria-label="Fach ${i % m.a.per + 1}, Seite ${Math.floor(i / m.a.per) + 1}, frei. ${held ? 'Hier einstecken' : 'Karte einstecken'}"><span class="sleeve"><span class="hole">${icon(held ? 'down' : 'plus')}</span></span></button>` : '<div class="pocket free ab-blank" aria-hidden="true"><span class="sleeve"><span class="hole"></span></span></div>';
  const c = s.copies[0];
  if (!c) return gapCell(m, s.card, at);
  const many = s.copies.length > 1, cls = (held === c.id ? 'sel' : held ? 'ab-aim' : '') + (m.free ? ' ab-can' : ''), h = pocket(c, { mode, qty: s.copies.length, cls });
  const other = !m.free && c.album && c.album !== m.a.id && folderOf(c.album);
  const x = other ? h.replace('<span class="sleeve">', `<span class="sleeve"><span class="ab-else" title="Steckt in „${esc(other.name)}“">${icon('album')}<span class="sr">Steckt in „${esc(other.name)}“</span></span>`) : h;
  if (arrange && m.free) return asButton(x, `${at} aria-pressed="${held === c.id}"`);
  if (many) return asButton(x, `${at} data-many="${esc(c.k)}" aria-haspopup="dialog"`);
  return x.replace(/^<a /, `<a ${at} draggable="false" `);
}
const wished = (k, lang) => S().wishes.find(w => w.k === k && (!lang || w.lang === lang));
function gapCell(m, card, at) {
  const est = guess(card), n = names(card), w = wished(card.k, m.a.lang);
  return `<button type="button" class="pocket free ab-miss" ${at} data-miss="${esc(card.k)}" id="miss-${esc(card.k)}" aria-haspopup="dialog"><span class="sleeve"><span class="hole">${w ? `<span class="ab-star">${icon('star', 'Auf der Wunschliste')}</span>` : ''}<b>${esc(card.no)}</b><span class="sr">fehlt</span></span></span><span class="cap">${esc(n.main)}</span><span class="foot"><span class="num sm mut">${est == null ? 'Preis offen' : 'ca. ' + eur(est)}</span></span></button>`;
}

/** Stand des Ordners */
function info(m) {
  const a = m.a, t = value.totals(m.copies, S().settings), out = [], bits = [];
  if (t.open) bits.push(plural(t.open, 'Karte ohne Preis', 'Karten ohne Preis')); if (t.estimatedCount && t.counted) bits.push(plural(t.estimatedCount, 'geschätzte Karte', 'geschätzte Karten'));
  const aside = bits.length ? `<p class="sm mut">${bits.join(' und ')} ${t.open + (t.counted ? t.estimatedCount : 0) === 1 ? 'zählt' : 'zählen'} nicht mit.</p>` : !t.counted && t.estimatedCount ? '<p class="sm mut">Geschätzt aus einem anderen Druck.</p>' : '';
  const s = m.set, sName = s ? s.n[a.lang] || s.n.de || s.n.en || Object.values(s.n)[0] : '';
  const about = s ? [a.lang && langName(a.lang), sName !== a.name && sName, s.code, s.date && date(s.date, 'long')] : a.kind === 'set' ? ['Set-Ordner', a.lang && langName(a.lang)] : [];
  if (m.copies.length) out.push(`<div class="ab-worth"><h2>${m.copies.length === 1 ? 'Wert der Karte' : `Wert der ${m.copies.length} Karten`}</h2>${sumTag(m.copies, 'hero', 'in' + a.id)}${aside}</div>`);
  if (m.free) out.push(`<div><p class="ab-count"><b class="num">${m.used}</b> von ${m.room} Fächern belegt</p><div class="meter" aria-hidden="true"><i style="width:${m.used / m.room * 100}%"></i></div></div>`);
  else if (m.missingCatalog) out.push(note('Das Kartenverzeichnis dieses Sets ist gerade nicht erreichbar. <button type="button" id="alb-again">Erneut laden</button>', { ic: 'offline' }));
  else {
    const p = progress(m), miss = p.total - p.owned;
    if (m.split) out.push(segmented({ id: 'alb-scope', label: 'Umfang', wide: true, options: [['base', `Grundset ${m.all.filter(c => isBase(c, s)).length}`], ['all', `Alle ${m.all.length}`]], value: m.scope }));
    out.push(`<div><p class="ab-count"><b class="num">${p.owned}</b> von ${p.total} Karten</p><div class="meter" aria-hidden="true"><i style="width:${p.owned / p.total * 100}%"></i></div>${m.outside ? `<p class="sm mut" style="margin-top:8px">${plural(m.outside, 'weitere Karte', 'weitere Karten')} außerhalb des Grundsets</p>` : ''}</div>`);
    if (!miss) out.push(`<p class="ab-done">${icon('check')}Vollständig</p>`);
    else {
      const known = miss - p.missingUnknown, sub = !['de', 'en', 'ja'].includes(a.lang) || (a.lang === 'ja') !== (s.region === 'JP');
      out.push(`<div class="ab-cost"><p>${miss === 1 ? 'Die fehlende Karte kostet' : `Die ${miss} fehlenden kosten`} ${known ? `ungefähr <b class="num">${eur(p.missingCost)}</b>` : '<b>noch offen</b>'}</p><p class="sm mut">${[known ? 'Günstigste Variante in Near Mint, ohne Versand.' : '', p.missingUnknown && known ? `${plural(p.missingUnknown, 'Karte ohne Preis ist', 'Karten ohne Preis sind')} nicht enthalten, es wird also teurer.` : !known ? 'Für diese Karten gibt es noch keinen Preis.' : '', sub && known ? 'Die Preise stammen von einem anderen Druck.' : ''].filter(Boolean).join(' ')}</p><button type="button" class="btn" id="alb-gaps">${icon('search')}${miss === 1 ? 'Fehlende Karte ansehen' : `${miss} fehlende ansehen`}</button></div>`);
    }
  }
  if (mode === 'd30' && m.copies.length && !m.copies.some(c => value.change(c, 30, S().settings))) out.push(note('Für die Veränderung über 30 Tage fehlen noch Messpunkte.', { ic: 'clock' }));
  if (mode === 'gain' && m.copies.length && !m.copies.some(c => c.buy != null)) out.push(note('Trage bei deinen Karten Kaufpreise ein, dann erscheint hier der Gewinn.', { ic: 'info' }));
  const best = m.copies.filter(c => worth(c) > 0).sort(byWorth).slice(0, 4);
  if (best.length > 1) out.push(`<div><h2>Am wertvollsten</h2>${best.map(c => `<a class="zeile" href="${link('karte', c.id)}"><span>${esc(names(c).main)}</span>${priceTag(c, { size: 's' })}</a>`).join('')}</div>`);
  if (!m.copies.length && m.free) out.push('<p class="mut">Tippe auf ein leeres Fach, um Karten einzustecken.</p>');
  if (about.some(Boolean)) out.push(`<p class="sm mut">${about.filter(Boolean).map(esc).join(', ')}</p>`);
  return out.join('');
}

/* ---------- Blättern ---------- */
function goTo(p, replace = true) { const a = folderOf(here[0]); if (a) go(link('album', a.id, p), { replace }); }
function step(dir) {
  const a = folderOf(here[0]); if (!a) return; const p = shownPage + dir;
  if (p < 1 || p > model(a).pages) return bump(dir);
  goTo(p);
}
function bump(dir) { const b = el?.querySelector('#alb-book'); if (b && !reduced()) b.animate([{ transform: 'none' }, { transform: `translateX(${dir * -14}px)` }, { transform: 'none' }], { duration: 240, easing: 'steps(6)' }); }
function turnTo(p) {
  const m = model(folderOf(here[0])), b = el.querySelector('#alb-book'), dir = p - shownPage; shownPage = p;
  const f = document.activeElement?.id, swap = () => { if (el) { book(m); refocus(f); } };
  parts(m); refocus(f);
  if (!dir) return swap();
  b.style.transform = '';
  flip(b, Math.sign(dir), swap)?.catch?.(() => {});
  const y = b.getBoundingClientRect().top; if (y < raender().oben - 60) scrollTo({ top: scrollY + y - raender().oben - 14, behavior: reduced() ? 'auto' : 'smooth' });
}
function refocus(f) { if (!f || !el || document.activeElement?.isConnected && document.activeElement !== document.body) return; (document.getElementById(f) || (/^alb-(prev|next)$/.test(f) && el.querySelector('#alb-next,#alb-prev')) || null)?.focus({ preventScroll: true }); }

function keys(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !here[0] || !el || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape' && (drag?.on || held || arrange)) { e.preventDefault(); if (drag?.on) return stopDrag(); const back = held; if (held) held = null; else arrange = false; draw(); (back ? document.getElementById('p-' + back) : document.getElementById('alb-move'))?.focus(); return; }
  if (e.target.closest?.('input,textarea,select')) return;
  const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key], cellNow = arrange && e.target.closest?.('[data-slot]');
  if (cellNow && e.key.startsWith('Arrow')) {
    const m = model(folderOf(here[0])), i = +cellNow.dataset.slot, to = i + (dir || (e.key === 'ArrowDown' ? 1 : -1) * slotCols(m));
    e.preventDefault(); if (to < 0 || to >= m.slots.length) return;
    const t = el.querySelector(`[data-slot="${to}"]`); if (t) return t.focus();
    wantSlot = to; goTo(Math.floor(to / m.a.per) + 1); setTimeout(focusSlot, 60); return;
  }
  // Steuerkreuz am Rand einer Seite: weiterblättern und in derselben Reihe bleiben. Ohne Auswahl blättert app.js über data-pad.
  const at = dir && e.target.closest?.('.pocket[data-slot]'); if (!at) return;
  const m = model(folderOf(here[0])), cols = slotCols(m), i = +at.dataset.slot, p = shownPage + dir;
  if (i % m.a.per % cols !== (dir > 0 ? cols - 1 : 0) || p < 1 || p > m.pages) return;
  e.preventDefault(); wantSlot = i + dir * (m.a.per - cols + 1); goTo(p); setTimeout(focusSlot, 60);
}
let wantSlot = null;
function focusSlot() { if (wantSlot == null || !el) return; el.querySelector(`.alb-page [data-slot="${wantSlot}"]`)?.focus({ preventScroll: true }); wantSlot = null; }

/* ---------- Klicks ---------- */
let mute = 0;
function click(e) {
  if (performance.now() < mute) { e.preventDefault(); e.stopPropagation(); return; }
  const b = e.target.closest('button,a'); if (!b) return;
  const a = folderOf(here[0]), d = b.dataset;
  switch (b.id) {
    case 'sh-new': case 'sh-new2': return void createFolder();
    case 'sh-sort': return sortFolders();
    case 'sh-auto': return autoSort();
    case 'sh-see': return showCards({ album: '-' });
    case 'alb-prev': return step(-1);
    case 'alb-next': return step(1);
    case 'alb-edit': return editFolder(a);
    case 'alb-more': case 'alb-more2': return void addPage(a);
    case 'alb-again': return void loadSets([a]).then(() => { if (!loaded.has(keyOf(setFor(a)))) say('Das Set ließ sich noch nicht laden.'); draw(); });
    case 'alb-gaps': return gaps(a);
    case 'alb-move': arrange = !arrange; held = null; return draw();
    case 'hold-x': if (held) held = null; else arrange = false; draw(); return void document.getElementById('alb-move')?.focus({ preventScroll: true });
    case 'hold-out': return void takeOut(held);
    case 'hold-to': return void putInto([held]);
  }
  if (d.page) return goTo(+d.page);
  if (d.miss) return missing(d.miss, a);
  if (d.many) return several(d.many, a);
  if (d.slot && b.classList.contains('pocket') && a?.kind !== 'set') {
    const slot = +d.slot;
    if (!arrange) { if (!d.id) pickCards(a, slot); return; }
    if (held) return void place(held, slot);
    if (d.id) { held = d.id; draw(); return void document.getElementById('p-' + held)?.focus({ preventScroll: true }); }
    pickCards(a, slot);
  }
}
function change(e) {
  if (e.target.name === 'alb-mode') { mode = e.target.value; own('mode', mode); draw(); }
  if (e.target.name === 'alb-scope') { own('scope.' + here[0], e.target.value); const f = e.target.id; if (shownPage !== 1) goTo(1); draw(); document.getElementById(f)?.focus({ preventScroll: true }); }
}
async function addPage(a) {
  const n = model(a).pages + 1;
  try { await store.saveAlbum({ id: a.id, pages: n }); if (el && here[0] === a.id) goTo(n); say(`Seite ${n} angehängt.`, { undo: true }); } catch (e) { oops(e); }
}

/* ---------- Umstecken ---------- */
async function place(cid, slot) {
  const a = folderOf(here[0]); if (!a) return; const m = model(a), from = m.slots.findIndex(s => s?.copies[0].id === cid), c = m.slots[from]?.copies[0], there = m.slots[slot]?.copies[0];
  held = null; if (!c || from === slot) return draw();
  const ch = new Map(m.fix.map(f => [f.id, f])); ch.set(c.id, { id: c.id, slot }); if (there) ch.set(there.id, { id: there.id, slot: from });
  const job = store.saveCopies([...ch.values()]); draw();
  const n = document.getElementById('p-' + c.id); insert(n); if (arrange) n?.focus({ preventScroll: true });
  if (there) insert(document.getElementById('p-' + there.id));
  try { await job; say(there ? `${names(c).main} und ${names(there).main} getauscht.` : `${names(c).main} umgesteckt.`, { undo: true }); } catch (e) { oops(e); }
}
async function takeOut(cid) {
  const c = S().copies.find(x => x.id === cid); if (!c) return; held = null;
  try { const j = store.saveCopy({ id: cid, album: null, slot: null }); draw(); await j; const p = placeOf(S().copies.find(x => x.id === cid) || c); say(`${names(c).main} herausgenommen.${p ? ` Zu sehen in „${p.name}“.` : ''}`, { undo: true }); } catch (e) { oops(e); }
}

/* Ziehen (Maus sofort, Touch nach kurzem Halten) und Wischen */
function down(e) {
  if (!here[0] || !e.isPrimary || e.button || drag) return;
  const b = e.target.closest('#alb-book'); if (!b) return;
  const p = e.target.closest('.pocket.ab-can[data-id]'), touch = e.pointerType !== 'mouse';
  if (!p && !touch) return;
  drag = { x: e.clientX, y: e.clientY, id: p?.dataset.id, node: p, touch, book: b, pid: e.pointerId };
  if (touch && p) drag.timer = setTimeout(() => { if (drag) lift(drag.x, drag.y); }, 330);
}
function lift(x, y) {
  const r = drag.node.querySelector('.face').getBoundingClientRect(), g = drag.node.querySelector('.face').cloneNode(true);
  clearTimeout(drag.timer); drag.on = true; drag.dx = x - r.left; drag.dy = y - r.top; drag.ghost = g;
  g.classList.add('alb-ghost'); g.style.width = r.width + 'px'; document.body.append(g); drag.book.classList.add('ab-dragging'); drag.node.classList.add('ab-lifted');
  try { if (drag.touch) navigator.vibrate?.(12); } catch { /* egal */ }
  put(x, y);
}
function put(x, y) {
  drag.lx = x; drag.ly = y; drag.ghost.style.transform = `translate(${x - drag.dx}px,${y - drag.dy - (drag.touch ? 24 : 0)}px) scale(1.05)`;
  const under = document.elementFromPoint(x, y), t = under?.closest('#alb-book .alb-page [data-slot]') || null;
  if (t !== drag.over) { drag.over?.classList.remove('ab-drop'); drag.over = t; if (t && t.dataset.id !== drag.id) t.classList.add('ab-drop'); }
  // Über Pfeil, Seitenknopf oder Bildschirmrand halten blättert weiter
  const v = el.getBoundingClientRect(), edgeL = v.left + 8, edgeR = v.right - 8, page = under?.closest('[data-page]')?.dataset.page, edge = under?.closest('#alb-prev') || x < edgeL ? -1 : under?.closest('#alb-next') || x > edgeR ? 1 : 0, key = page ? 'p' + page : edge || '';
  if (key !== drag.edge) { drag.edge = key; clearInterval(drag.turn); if (key) drag.turn = setInterval(() => { if (page) { clearInterval(drag.turn); goTo(+page); } else step(edge); }, page ? 420 : 750); }
}
function move(e) {
  if (!drag || e.pointerId !== drag.pid) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (drag.on) return put(e.clientX, e.clientY);
  if (drag.swipe) { drag.sx = dx; if (!reduced()) drag.book.style.transform = `translateX(${Math.round(dx * .4)}px)`; return; }
  if (!drag.touch) { if (Math.hypot(dx, dy) > 6) lift(e.clientX, e.clientY); return; }
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) { clearTimeout(drag.timer); drag.swipe = true; drag.t = performance.now(); } else if (Math.hypot(dx, dy) > 12) stopDrag();
}
function up(e) {
  if (!drag || e.pointerId !== drag.pid) return; const d = drag;
  if (d.on) { mute = performance.now() + 120; const slot = d.over?.dataset.slot, cid = d.id; stopDrag(); if (slot != null) place(cid, +slot); return; }
  if (d.swipe) { mute = performance.now() + 120; const fast = Math.abs(d.sx) / (performance.now() - d.t + 1) > .5; stopDrag(); if (Math.abs(d.sx) > 70 || fast && Math.abs(d.sx) > 24) step(d.sx < 0 ? 1 : -1); return; }
  stopDrag();
}
function cancel(e) { if (drag && e.pointerId === drag.pid) stopDrag(); }
function stopDrag() {
  if (!drag) return; const d = drag; drag = null; clearTimeout(d.timer); clearInterval(d.turn);
  d.ghost?.remove(); d.over?.classList.remove('ab-drop'); d.node?.classList.remove('ab-lifted'); d.book.classList.remove('ab-dragging');
  if (d.swipe && d.book.style.transform) { const t = d.book.style.transform; d.book.style.transform = ''; if (Math.abs(d.sx) <= 70) d.book.animate([{ transform: t }, { transform: 'none' }], { duration: 200, easing: 'ease-out' }); }
}

/* ---------- Dialoge zu einem Platz im Set ---------- */
function missing(k, a, changed, leave) {
  const card = catalog.peek(k); if (!card) return; const n = names(card), w = wished(k, a.lang), vs = card.v || [];
  const price = v => { const p = value.marketPrice(k, v.id, S().settings); return p ? 'ca. ' + eur(p.value) : 'offen'; };
  const s = sheet({
    title: n.main, body: `<div class="ab-miss-card">${face(card, { size: 's' })}<div><p>${esc(setInfo(card).label)}</p>${n.orig ? `<p class="mut" lang="${esc(n.origLang)}">${esc(n.orig)}</p>` : ''}<p class="mut sm">Fehlt in „${esc(a.name)}“</p></div></div><dl class="kv">${vs.map(v => `<dt>${esc(v.l || 'Normal')}</dt><dd class="num">${price(v)}</dd>`).join('')}</dl>${vs.length ? '<p class="sm mut" style="margin-top:8px">Marktpreis in Near Mint, Sprachen gemischt.</p>' : ''}`,
    actions: [w ? { label: 'Von der Wunschliste nehmen', icon: 'star', async onClick() { await store.removeWish(w.id); changed?.(); say('Von der Wunschliste genommen.', { undo: true }); } }
      : { label: 'Auf die Wunschliste', icon: 'star', async onClick() { await store.saveWish({ k, lang: a.lang || 'de', variant: vs.length === 1 ? vs[0].id : null }); changed?.(); say(`${n.main} steht auf der Wunschliste.`, { undo: true }); } },
    { label: 'Hinzufügen', icon: 'plus', kind: 'primary', onClick() { leave?.(); go(a.lang ? link('neu', k, a.lang) : link('neu', k)); } }]
  });
  return s;
}
/** Alle fehlenden Karten eines Set-Ordners als Liste, nach Nummer oder Preis. */
function gaps(a) {
  const l = model(a).slots.filter(x => x?.card && !x.copies.length).map(x => ({ card: x.card, est: guess(x.card) })); let by = 'no', limit = 60;
  const s = sheet({ title: `Fehlt in „${a.name}“`, cls: 'ab-pick', focus: '#gap-by input:checked', body: `<div class="pick-top">${segmented({ id: 'gap-by', label: 'Sortieren nach', wide: true, value: by, options: [['no', 'Nummer'], ['low', 'Günstigste'], ['high', 'Teuerste']] })}</div><div class="rows" id="gap-list"></div>` }), out = s.el.querySelector('#gap-list');
  const paint = () => {
    const o = by === 'no' ? l : [...l].sort((x, y) => (x.est == null) - (y.est == null) || (by === 'low' ? x.est - y.est : y.est - x.est));
    out.innerHTML = o.slice(0, limit).map(x => row(x.card, { href: null, orig: false, sub: `<span>${esc(setInfo(x.card).label)}</span>`, right: `<span class="line" style="--gap:8px;flex-wrap:nowrap">${wished(x.card.k, a.lang) ? icon('star', 'Auf der Wunschliste') : ''}<span class="num">${x.est == null ? 'Preis offen' : 'ca. ' + eur(x.est)}</span></span>` }).replace(/^<div class="row"/, `<button type="button" class="row" data-gap="${esc(x.card.k)}"`).replace(/<\/div>$/, '</button>')).join('') + (o.length > limit ? `<button type="button" class="btn wide" id="gap-more">Weitere ${o.length - limit} zeigen</button>` : '');
  };
  s.el.addEventListener('change', e => { if (e.target.name === 'gap-by') { by = e.target.value; paint(); } });
  out.addEventListener('click', e => { if (e.target.closest('#gap-more')) { limit += 120; return paint(); } const b = e.target.closest('[data-gap]'); if (b) missing(b.dataset.gap, a, () => { if (s.el.isConnected) paint(); }, () => s.close()); });
  paint();
}
function several(k, a) {
  const l = model(a).slots.find(s => s?.card?.k === k)?.copies || []; if (!l.length) return;
  sheet({ title: `${names(l[0]).main}, ${l.length} Exemplare`, body: `<div class="rows">${l.map(c => { const v = catalog.peek(c.k)?.v?.find(x => x.id === c.variant), p = c.album && c.album !== a.id && folderOf(c.album); return row(c, { sub: `<span>${esc([c.grade ? `${c.grade.by} ${c.grade.note}`.trim() : c.cond, v?.l].filter(Boolean).join(' · '))}</span>${p ? `<span>in „${esc(p.name)}“</span>` : ''}` }).replace(/ id="r-[^"]*"/, ''); }).join('')}</div>` });
}

/* ---------- Karten einstecken ---------- */
const checkRow = (c, on, sub) => row(c, { href: null, sub, right: `<span class="ab-tick" aria-hidden="true">${icon('check')}</span>` }).replace(/^<div class="row"/, `<button type="button" role="checkbox" aria-checked="${on}" class="row"`).replace(/ id="r-[^"]*"/, '').replace(/<\/div>$/, '</button>');
function pickCards(a, slot) {
  const all = S().copies.filter(c => c.album !== a.id), loose = all.filter(c => !placeOf(c)); let only = loose.length > 0, chosen = [], limit = 60;
  if (!all.length) return void sheet({ title: 'Karte einstecken', body: empty({ title: S().copies.length ? 'Alle Karten stecken schon hier' : 'Noch keine Karten', text: 'Neue Karten erfasst du unter „Neu“.' }), actions: [{ label: 'Karte hinzufügen', icon: 'plus', kind: 'primary', onClick() { go(link('neu', a.id, slot)); } }] });
  const s = sheet({
    title: 'Karten einstecken', cls: 'ab-pick',
    body: `<div class="pick-top">${field({ id: 'pick-q', label: 'Suchen', type: 'search', placeholder: 'Name oder Nummer', attrs: { autocomplete: 'off' } })}${loose.length && loose.length < all.length ? segmented({ id: 'pick-only', label: 'Welche Karten', wide: true, options: [['1', `Ohne Ordner ${loose.length}`], ['0', `Alle ${all.length}`]], value: '1' }) : ''}</div><div class="rows" id="pick-list"></div>`,
    actions: [{ label: 'Neue Karte', kind: 'quiet', icon: 'plus', onClick() { go(link('neu', a.id, slot)); } }, {
      label: 'Einstecken', kind: 'primary', id: 'pick-go', async onClick() {
        if (!chosen.length) { s.fail('Wähle zuerst eine Karte aus.'); return false; }
        const m = model(folderOf(a.id) || a), taken = new Set(m.slots.map((x, i) => x ? i : -1)), ch = new Map(m.fix.map(f => [f.id, f])); let at = slot; const list = [];
        for (const cid of chosen) { while (taken.has(at)) at++; taken.add(at); ch.set(cid, { id: cid, album: a.id, slot: at }); list.push(cid); }
        await store.saveCopies([...ch.values()]);
        say(chosen.length === 1 ? 'Karte eingesteckt.' : `${chosen.length} Karten eingesteckt.`, { undo: true });
        requestAnimationFrame(() => list.forEach(i => insert(document.getElementById('p-' + i))));
      }
    }]
  });
  const out = s.el.querySelector('#pick-list'), btn = s.el.querySelector('#pick-go'), q = s.el.querySelector('#pick-q');
  const paint = () => {
    const l = (only ? loose : all).filter(c => matches(c, q.value));
    out.innerHTML = l.slice(0, limit).map(c => { const p = placeOf(c); return checkRow(c, chosen.includes(c.id), `${langChip(c.lang)}<span>${esc(setInfo(c).label)}</span>${p ? `<span>in „${esc(p.name)}“</span>` : ''}`); }).join('') + (l.length > limit ? `<button type="button" class="btn wide" id="pick-more">Weitere ${l.length - limit} zeigen</button>` : '') || '<p class="mut" style="padding:18px 0">Keine passende Karte.</p>';
    btn.textContent = chosen.length > 1 ? `${chosen.length} einstecken` : 'Einstecken';
  };
  s.el.addEventListener('input', e => { if (e.target === q) { limit = 60; paint(); } });
  s.el.addEventListener('change', e => { if (e.target.name === 'pick-only') { only = e.target.value === '1'; limit = 60; paint(); } });
  out.addEventListener('click', e => { if (e.target.closest('#pick-more')) { limit += 120; return paint(); } const r = e.target.closest('[data-id]'); if (!r) return; const i = r.dataset.id, on = !chosen.includes(i); chosen = on ? [...chosen, i] : chosen.filter(x => x !== i); r.setAttribute('aria-checked', on); btn.textContent = chosen.length > 1 ? `${chosen.length} einstecken` : 'Einstecken'; s.el.querySelector('.oops')?.remove(); });
  paint();
}
/** Dialog „In Ordner stecken" für beliebige Exemplare. Löst mit true auf, wenn etwas geändert wurde. */
export function putInto(ids) {
  return new Promise(done => {
    const list = S().copies.filter(c => ids.includes(c.id)), albums = S().albums; let ok = false;
    const fits = a => { const s = keyOf(setFor(a)); return list.filter(c => c.k && keyOf(catalog.setOf(c.k)) === s).length; };
    const sub = a => a.kind === 'set' ? (fits(a) === list.length ? 'Set-Ordner, passt' : fits(a) ? `${fits(a)} passen, der Rest kommt auf die letzten Seiten` : 'Set-Ordner, kommt auf die letzten Seiten') : plural(model(a).room - model(a).used, 'Fach frei', 'Fächer frei');
    const s = sheet({
      title: list.length === 1 ? 'In welchen Ordner?' : `${list.length} Karten in welchen Ordner?`, onClose: () => done(ok),
      body: `<div class="menu">${albums.map(a => `<button type="button" data-to="${esc(a.id)}"><i class="ab-swatch" style="--fc:${CLOTH[clothOf(a)][1]}"></i><span>${esc(a.name)}<small>${esc(sub(a))}</small></span></button>`).join('')}<button type="button" data-to="+">${icon('plus')}<span>Neuer Ordner</span></button>${list.some(c => c.album) ? `<button type="button" data-to="-">${icon('x')}<span>Aus dem Ordner nehmen</span></button>` : ''}</div>`
    });
    s.body.addEventListener('click', async e => {
      const b = e.target.closest('[data-to]'); if (!b || s.busy) return; let a = folderOf(b.dataset.to);
      if (b.dataset.to === '+') { a = await createFolder(true); if (!a) return; }
      s.busy = true; b.setAttribute('aria-busy', 'true');
      try {
        await store.saveCopies(a ? slotsFor(a, list) : list.filter(c => c.album).map(c => ({ id: c.id, album: null, slot: null })));
        ok = true; held = null; s.close(); draw();
        say(a ? `${list.length === 1 ? names(list[0]).main : list.length + ' Karten'} in „${a.name}“ gesteckt.` : 'Aus dem Ordner genommen.', { undo: true });
      } catch (err) { s.fail(err.message); }
      s.busy = false; b.removeAttribute('aria-busy');
    });
  });
}
function slotsFor(a, list) {
  if (a.kind === 'set') return list.map(c => ({ id: c.id, album: a.id, slot: null }));
  const m = model(a), here = new Set(m.copies.map(c => c.id)), taken = new Set(m.slots.map((x, i) => x ? i : -1)), out = [...m.fix]; let at = 0;
  for (const c of list) { if (here.has(c.id)) continue; while (taken.has(at)) at++; taken.add(at); out.push({ id: c.id, album: a.id, slot: at }); }
  return out;
}

/* ---------- Ordner anlegen, bearbeiten, ordnen ---------- */
const swatches = v => `<fieldset class="ab-swatches"><legend>Farbe</legend>${Object.entries(CLOTH).map(([k, [n, c]]) => `<label title="${n}"><input type="radio" name="al-color" value="${k}"${k === v ? ' checked' : ''}><i style="--fc:${c}"></i><span class="sr">${n}</span></label>`).join('')}</fieldset>`;
const PER = [['4', '4'], ['9', '9'], ['12', '12']];
const picked = (s, n) => s.el.querySelector(`input[name="${n}"]:checked`)?.value;
const nextOrder = () => Math.max(-1, ...S().albums.map(a => a.order || 0)) + 1;
const setName = (s, l) => s.n[l] || s.n.de || s.n.en || Object.values(s.n)[0] || s.id;
function nameFor(s, l) { const n = setName(s, l === 'de' ? 'de' : l); const same = S().albums.some(a => a.name === n); return same ? `${n} (${langName(l)})` : n; }

/** Dialog „Neuer Ordner". quiet: nur anlegen, nicht aufschlagen. Löst mit dem Ordner oder null auf. */
export function createFolder(quiet = false) {
  return new Promise(done => {
    let made = null, set = null, kind = 'free', touched = false;
    const count = {}; S().copies.forEach(c => { count[c.lang] = (count[c.lang] || 0) + 1; });
    const lang0 = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || 'de';
    const s = sheet({
      title: 'Neuer Ordner', onClose: () => done(made), focus: '#al-kind input:checked',
      body: `<div class="stack">${segmented({ id: 'al-kind', label: 'Art', wide: true, options: [['free', 'Freier Ordner'], ['set', 'Set-Ordner']], value: 'free' })}<p class="sm mut" id="al-say"></p><div id="al-set" class="stack" hidden>${field({ id: 'al-lang', label: 'Sprache', type: 'select', value: lang0, options: Object.keys(LANGS).map(l => [l, langName(l)]) })}${field({ id: 'al-find', label: 'Set', type: 'search', placeholder: 'Name oder Kürzel', attrs: { autocomplete: 'off' } })}<div class="ab-setlist" id="al-list" role="radiogroup" aria-label="Sets"></div></div>${field({ id: 'al-name', label: 'Name', required: true, attrs: { maxlength: 60, autocomplete: 'off' } })}${segmented({ id: 'al-per', label: 'Fächer je Seite', showLabel: true, wide: true, options: PER, value: '9' })}${swatches(nextCloth())}</div>`,
      actions: [{ label: 'Abbrechen' }, {
        label: 'Anlegen', kind: 'primary', async onClick() {
          const name = s.el.querySelector('#al-name').value.trim(), l = s.el.querySelector('#al-lang').value;
          if (kind === 'set' && !set) { s.fail('Wähle zuerst ein Set aus.'); return false; }
          if (!name) { s.fail('Gib dem Ordner einen Namen.'); s.el.querySelector('#al-name').focus(); return false; }
          made = await store.saveAlbum({ name, kind, per: +picked(s, 'al-per'), pages: 2, color: picked(s, 'al-color'), order: nextOrder(), setId: set && kind === 'set' ? set.id : null, lang: kind === 'set' ? l : null, ...(kind === 'set' ? { region: set.region } : {}) });
          if (!quiet) { go(link('album', made.id)); say(`„${name}“ angelegt.`); }
        }
      }]
    });
    const $ = q => s.el.querySelector(q), list = $('#al-list');
    const paint = () => {
      const l = $('#al-lang').value, q = catalog.normalize($('#al-find').value), have = new Map(); S().copies.forEach(c => { if (c.k && c.lang === l) { const k = keyOf(catalog.setOf(c.k)); have.set(k, (have.get(k) || 0) + 1); } });
      const all = catalog.sets().filter(x => PRINTS[l].includes(x.region) && (x.region !== 'INT' || x.langs.includes(l)) && (!q || [x.code, x.id, ...Object.values(x.n)].some(n => catalog.normalize(n).includes(q))));
      all.sort((a, b) => (have.get(keyOf(b)) || 0) - (have.get(keyOf(a)) || 0) || (a.date < b.date ? 1 : -1));
      list.innerHTML = all.slice(0, 40).map(x => `<label><input type="radio" name="al-pick" value="${esc(keyOf(x))}"${set && keyOf(set) === keyOf(x) ? ' checked' : ''}><span><b>${esc(setName(x, l))}</b><small>${esc([x.code, x.date?.slice(0, 4), have.get(keyOf(x)) && `du hast ${plural(have.get(keyOf(x)), 'Karte', 'Karten')}`].filter(Boolean).join(' · '))}</small></span></label>`).join('') || `<p class="mut">${catalog.sets().length ? 'Kein passendes Set.' : 'Das Set-Verzeichnis ist gerade nicht erreichbar.'}</p>`;
    };
    const explain = () => { $('#al-say').textContent = kind === 'set' ? 'Jede Karte hat ihren festen Platz nach Nummer. Passende Karten erscheinen von selbst darin.' : 'Du bestimmst selbst, welche Karte in welchem Fach steckt.'; $('#al-set').hidden = kind !== 'set'; };
    s.el.addEventListener('change', e => {
      if (e.target.name === 'al-kind') { kind = e.target.value; explain(); if (kind === 'set') paint(); }
      if (e.target.id === 'al-lang') { set = null; paint(); }
      if (e.target.name === 'al-pick') { set = catalog.sets().find(x => keyOf(x) === e.target.value); if (!touched) $('#al-name').value = nameFor(set, $('#al-lang').value); s.el.querySelector('.oops')?.remove(); }
    });
    s.el.addEventListener('input', e => { if (e.target.id === 'al-find') paint(); if (e.target.id === 'al-name') touched = !!e.target.value; });
    explain();
  });
}
function editFolder(a) {
  if (!a) return; const m = model(a);
  const s = sheet({
    title: 'Ordner bearbeiten', body: `<div class="stack">${field({ id: 'al-name', label: 'Name', value: a.name, required: true, attrs: { maxlength: 60, autocomplete: 'off' } })}${segmented({ id: 'al-per', label: 'Fächer je Seite', showLabel: true, wide: true, options: PER, value: a.per })}${m.free ? field({ id: 'al-pages', label: 'Seiten', type: 'number', value: m.pages, attrs: { min: 1, max: 500, inputmode: 'numeric' } }) : ''}${swatches(clothOf(a))}<button type="button" class="btn quiet" id="al-del" style="justify-self:start">${icon('trash')}Ordner löschen</button></div>`,
    actions: [{ label: 'Abbrechen' }, {
      label: 'Speichern', kind: 'primary', async onClick() {
        const name = s.el.querySelector('#al-name').value.trim(), per = +picked(s, 'al-per'), p = { id: a.id, name, per, color: picked(s, 'al-color') };
        if (!name) { s.fail('Gib dem Ordner einen Namen.'); return false; }
        if (m.free) {
          const n = Number(s.el.querySelector('#al-pages').value), min = Math.max(1, Math.ceil((m.last + 1) / per));
          if (!Number.isInteger(n) || n < 1 || n > 500) { s.fail('Bitte 1 bis 500 Seiten eingeben.'); return false; }
          if (n < min) { if (per === a.per) { s.fail(`Bis Seite ${min} stecken Karten. Stecke sie zuerst um.`); return false; } p.pages = min; } else p.pages = n;
        }
        await store.saveAlbum(p); say('Ordner gespeichert.', { undo: true });
        if (el && here[0]) goTo(1); document.title = name + ' · Taschenkartei';
      }
    }]
  });
  s.el.querySelector('#al-del').onclick = async () => {
    const n = S().copies.filter(c => c.album === a.id).length;
    if (!await confirm(n ? `${n === 1 ? 'Die Karte bleibt' : `Die ${n} Karten bleiben`} in deiner Sammlung, nur der Ordner verschwindet.` : 'Es wird nur der Ordner gelöscht, keine Karte.', { title: `„${a.name}“ löschen?`, ok: 'Löschen', danger: true })) return;
    try { await store.removeAlbum(a.id); s.close(); go('#album', { replace: true }); say(`„${a.name}“ gelöscht.`, { undo: true }); } catch (e) { s.fail(e.message); }
  };
}
function sortFolders() {
  let list = [...S().albums];
  const s = sheet({
    title: 'Ordner ordnen', body: '<ol class="ab-order" id="al-order"></ol>', actions: [{ label: 'Abbrechen' }, {
      label: 'Fertig', kind: 'primary', async onClick() {
        for (const [i, a] of list.entries()) { const now = folderOf(a.id); if (now && now.order !== i) await store.saveAlbum({ id: a.id, order: i }); }
      }
    }]
  });
  const out = s.el.querySelector('#al-order');
  const paint = f => { out.innerHTML = list.map((a, i) => `<li><i class="ab-swatch" style="--fc:${CLOTH[clothOf(a)][1]}"></i><span class="clip">${esc(a.name)}</span><button type="button" class="icb" id="up-${i}" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="${esc(a.name)} nach vorn"><span class="ab-upp">${icon('down')}</span></button><button type="button" class="icb" id="dn-${i}" data-i="${i}" data-d="1" ${i < list.length - 1 ? '' : 'disabled'} aria-label="${esc(a.name)} nach hinten">${icon('down')}</button></li>`).join(''); if (f) { const b = out.querySelector(f); (b?.disabled ? b.parentNode.querySelector('button:not(:disabled)') : b)?.focus(); } };
  out.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const i = +b.dataset.i, j = i + +b.dataset.d; [list[i], list[j]] = [list[j], list[i]]; paint(`#${b.dataset.d < 0 ? 'up' : 'dn'}-${j}`); });
  paint();
}

/* ---------- Automatisch einsortieren ---------- */
function autoSort() {
  const loose = looseCopies(); if (!loose.length) return say('Alle Karten stecken in einem Ordner.');
  const g = new Map(); for (const c of loose) { const s = c.k && catalog.setOf(c.k); if (!s) continue; const k = keyOf(s) + '|' + c.lang; g.has(k) ? g.get(k).copies.push(c) : g.set(k, { k, s, lang: c.lang, copies: [c] }); }
  const groups = [...g.values()].sort((a, b) => b.copies.length - a.copies.length), free = S().albums.filter(a => a.kind !== 'set'), on = new Set(groups.filter(x => x.copies.length >= 3).map(x => x.k)), made = new Set();
  const s = sheet({
    title: 'Automatisch einsortieren', body: `${groups.length ? `<p class="mut">Lege Set-Ordner an, darin findet jede Karte ihren Platz.</p><div class="ab-auto">${groups.map(x => `<label class="check"><input type="checkbox" value="${esc(x.k)}"${on.has(x.k) ? ' checked' : ''}><span>${esc(setName(x.s, x.lang))} ${langChip(x.lang)}</span><span class="num mut">${x.copies.length}</span></label>`).join('')}</div>` : ''}<div id="au-rest">${field({ id: 'au-to', label: 'Übrige Karten', type: 'select', value: free[0]?.id || '+', options: [...free.map(a => [a.id, `In „${a.name}“`]), ['+', 'In einen neuen freien Ordner'], ['', 'Ohne Ordner lassen']] })}</div>`,
    actions: [{ label: 'Abbrechen' }, {
      label: 'Einsortieren', kind: 'primary', async onClick() {
        let steps = 0, sorted = 0; const pick = groups.filter(x => on.has(x.k)), rest = left(), to = s.el.querySelector('#au-to').value;
        if (!pick.length && (!rest.length || !to)) { s.fail('Wähle mindestens einen Ordner aus.'); return false; }
        for (const x of pick) { sorted += x.copies.length; if (made.has(x.k)) continue; await store.saveAlbum({ name: nameFor(x.s, x.lang), kind: 'set', setId: x.s.id, region: x.s.region, lang: x.lang, per: 9, pages: 1, order: nextOrder(), color: nextCloth() }); made.add(x.k); steps++; }
        if (rest.length && to) {
          let a = folderOf(to === '+' ? made.free : to);
          if (!a) { a = await store.saveAlbum({ name: 'Gemischte Karten', kind: 'free', per: 9, pages: Math.min(500, Math.ceil(rest.length / 9)), order: nextOrder(), color: nextCloth() }); made.free = a.id; steps++; }
          await store.saveCopies(slotsFor(a, rest)); steps++; sorted += rest.length;
        }
        say(`${plural(sorted, 'Karte', 'Karten')} einsortiert.`, steps && steps <= 20 ? { undo: async () => { for (let i = 0; i < steps; i++) if (!await store.undo()) return false; } } : {});
      }
    }]
  });
  const left = () => { const taken = new Set(groups.filter(x => on.has(x.k)).flatMap(x => x.copies.map(c => c.id))); return loose.filter(c => !taken.has(c.id)); };
  const paint = () => { const n = left().length, r = s.el.querySelector('#au-rest'); r.hidden = !n; r.querySelector('label').textContent = n === 1 ? 'Die übrige Karte' : `Die übrigen ${n} Karten`; };
  s.el.addEventListener('change', e => { if (e.target.type === 'checkbox') { e.target.checked ? on.add(e.target.value) : on.delete(e.target.value); paint(); } });
  paint();
}
