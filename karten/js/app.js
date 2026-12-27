// Rahmen und Router. Ansichten: export {id, title, render(el, params), update?(el), navigate?(el, params), destroy?()}
import { modul } from './module.js';
import { loadPsa } from './market.js';
import * as store from './store.js';
import * as platform from './platform.js';
import * as catalog from './catalog.js';
import * as value from './value.js';
import { esc, eur, icon, link, unseg, sheet, toast, empty, skeleton, note, closeSheets, raender, isHidden, names, setInfo, row, setQuery, plural, reduced } from './ui.js';

const $ = id => document.getElementById(id), root = document.documentElement, view = $('view');
const ROUTES = {
  uebersicht: ['home', 'Wert', 'chart'], album: ['album', 'Ordner', 'album'], karten: ['cards', 'Sammlung', 'cards'], wunsch: ['wishes', 'Wunschliste', 'star'], verkauft: ['sales', 'Verkäufe', 'sale'],
  neu: ['add', 'Karte hinzufügen', 'plus'], karte: ['detail', 'Karte', 'cards'], einstellungen: ['settings', 'Einstellungen', 'gear']
};
const KEYS = [['uebersicht', 'Wert'], ['karten', 'Sammlung']], TAB_OF = { karte: 'karten' };
const saved = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { return null; } };

/* ---------- Thema ---------- */
let hostTheme = root.dataset.hostTheme ?? root.dataset.theme ?? '';
let theme = saved('ordner.theme') || '';
const isDark = () => (root.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light')) === 'dark';
export const themeChoice = () => theme;
export function setTheme(t) { theme = t === 'dark' || t === 'light' ? t : ''; saved('ordner.theme', theme || null); applyTheme(); }
function applyTheme() {
  const want = theme || hostTheme;
  if ((root.dataset.theme || '') !== want) { if (want) root.dataset.theme = want; else delete root.dataset.theme; }
}
new MutationObserver(() => { const now = root.dataset.theme || ''; if (now !== (theme || hostTheme)) { hostTheme = now; applyTheme(); } }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applyTheme);

/* ---------- Rahmen ---------- */
const STATUS = {
  loading: ['cloudwait', 'Lädt …', 'Deine Sammlung wird geladen.'], cloud: ['cloud', 'Gespeichert', `Alle Änderungen sind in ${platform.ownSite() ? 'deiner Datenbank' : 'deinem Claude-Konto'} gespeichert und auf Handy und PC verfügbar.`],
  local: ['device', 'Nur auf diesem Gerät', 'Die Sammlung liegt nur in diesem Browser. Auf anderen Geräten ist sie nicht zu sehen. Sichere sie in den Einstellungen als Datei.'], demo: ['info', 'Beispiel', 'Du siehst eine erfundene Beispielsammlung. Änderungen werden nicht gespeichert.'],
  offline: ['offline', 'Offline', 'Gerade besteht keine Verbindung zum Speicher. Du siehst den letzten bekannten Stand. Neue Eingaben können erst mit Verbindung dauerhaft gespeichert werden.'], error: ['alert', 'Speicherfehler', 'Der Speicher antwortet mit einem Fehler. Bitte lade die Seite neu, bevor du weitere Karten einträgst.']
};
const statusKey = () => { const s = store.state || {}; return s.mode === 'demo' ? 'demo' : s.status === 'loading' || s.status === 'offline' || s.status === 'error' ? s.status : s.mode === 'local' ? 'local' : 'cloud'; };
let lastStatus = '';
function chrome() {
  const k = statusKey();
  if (k !== lastStatus) {
    const b = $('hdr-status'), s = STATUS[k]; b.dataset.s = k; b.innerHTML = icon(s[0]) + `<span>${s[1]}</span>`; b.title = s[1]; b.setAttribute('aria-label', 'Speicherstatus: ' + s[1]);
    if (lastStatus && (k === 'offline' || k === 'error')) say(s[1]);
    lastStatus = k;
  }
  $('demo').hidden = store.state?.mode !== 'demo';
  // Stand auf den Modulen; erst wenn Preise und Katalog da sind, sonst stünde kurz ein falscher Wert da
  const own = store.state?.copies, t = root.dataset.ready && own ? value.totals(own, store.state.settings) : null, put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  put('m-uebersicht', t?.counted ? eur(t.total) : '\u00a0'); put('m-karten', t ? plural(own.length, 'Karte', 'Karten') : '\u00a0');
}
const say = t => { $('said').textContent = ''; setTimeout(() => { $('said').textContent = t; }, 60); };
function frame() {
  $('fonts').media = 'all';
  $('hdr-find').innerHTML = icon('search');
  $('dock').innerHTML = KEYS.map(([r, t]) => modul(r, t)).join('');
  $('kreuz').innerHTML = [['Up', 'Auswahl nach oben', 'up'], ['Left', 'Auswahl nach links', 'left'], ['Right', 'Auswahl nach rechts', 'right'], ['Down', 'Auswahl nach unten', 'down']].map(([d, t, i]) => `<button type="button" data-d="${d}" aria-label="${t}">${icon(i)}</button>`).join('');
  $('knoepfe').innerHTML = `<div class="schlitze" aria-hidden="true">${'<i></i>'.repeat(5)}</div><div class="paar"><div><button type="button" class="rund b" id="pad-back" aria-label="Zurück">${icon('back')}</button><span aria-hidden="true">Zurück</span></div><div><button type="button" class="rund" id="pad-open" aria-label="Auswahl öffnen">${icon('check')}</button><span aria-hidden="true">Öffnen</span></div></div>`;
  $('hdr-find').onclick = () => finder();
  $('hdr-status').onclick = () => { const s = STATUS[statusKey()]; sheet({ title: s[1], body: `<p>${esc(s[2])}</p>${store.state?.message ? `<p style="margin-top:10px">${esc(store.state.message)}</p>` : ''}${store.state?.copies ? `<p class="mut" style="margin-top:10px">${plural(store.state.copies.length, 'Karte', 'Karten')} in der Sammlung.</p>` : ''}`, actions: [['offline', 'error'].includes(statusKey()) && store.retry ? { label: 'Erneut verbinden', icon: 'refresh', onClick: () => store.retry() } : { label: 'Sicherung öffnen', onClick: () => { go('#einstellungen'); } }, { label: 'Fertig', kind: 'primary' }] }); };
  $('demo-off').onclick = async () => { try { await store.setDemo(false); toast('Zurück in deiner Sammlung.'); } catch { toast('Das Beispiel ließ sich nicht beenden.'); } };
  $('skip').onclick = e => { e.preventDefault(); view.focus(); };
  pad();
  addEventListener('keydown', e => {
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if ((e.key === '/' && !e.ctrlKey && !e.metaKey && !e.target.closest?.('input,textarea,select,[contenteditable]')) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); finder(); }
  });
}

/* ---------- Steuerkreuz und Pfeiltasten ---------- */
// Wählbar sind Links und Knöpfe mit der Klasse sel, dazu Zeilen und Karteneinträge. Gibt es davon keine, alle Links und Knöpfe der Ansicht.
const seen = n => n.getClientRects().length && !n.disabled && n.tabIndex >= 0 && getComputedStyle(n).visibility !== 'hidden';
function targets() {
  const l = [...view.querySelectorAll('a.sel,button.sel,a.row,button.row,a.zeile,button.zeile,a.pocket,button.pocket')].filter(seen);
  return l.length ? l : [...view.querySelectorAll('a[href],button')].filter(seen);
}
function pick(n) {
  view.querySelector('.cur')?.classList.remove('cur'); n.classList.add('cur'); n.focus({ preventScroll: true });
  n.addEventListener('blur', () => n.classList.remove('cur'), { once: true });
  n.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
/** Bewegt die Auswahl. d: Up Down Left Right. false, wenn es in der Richtung nichts Nahes gibt */
function move(d) {
  const l = targets(), now = l.includes(document.activeElement) ? document.activeElement : null, side = d === 'Left' || d === 'Right', dir = d === 'Left' || d === 'Up' ? -1 : 1;
  const turn = !now && side && view.querySelector(`[data-pad="${d.toLowerCase()}"]`); if (turn) { turn.click(); return true; } // Blättern, solange nichts ausgewählt ist
  if (!now) { const m = raender(), first = l.find(n => n.getBoundingClientRect().top >= m.oben - 4 && n.getBoundingClientRect().top < innerHeight - m.unten); if (!first) return false; pick(first); return true; }
  const a = now.getBoundingClientRect(), gap = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1); let best = null, min = Infinity;
  for (const n of l) {
    if (n === now) continue; const b = n.getBoundingClientRect(), way = side ? (b.left + b.right - a.left - a.right) / 2 * dir : (b.top + b.bottom - a.top - a.bottom) / 2 * dir;
    const off = side ? gap(a.top, a.bottom, b.top, b.bottom) : gap(a.left, a.right, b.left, b.right), mid = side ? Math.abs(b.top - a.top) : Math.abs(b.left - a.left);
    if (way < 6 || (side && off > 0)) continue; const cost = way + off * 3 + mid * .2; if (cost < min) { min = cost; best = n; }
  }
  if (!best || !side && min > innerHeight * 1.2) return false;
  pick(best); return true;
}
function arrows(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !/^Arrow/.test(e.key) || document.querySelector('dialog[open]')) return;
  if (e.target.closest?.('input,textarea,select,[contenteditable],[role=slider],[data-scroll]')) return;
  if (move(e.key.slice(5))) e.preventDefault();
}
const lastInLine = () => { removeEventListener('keydown', arrows); addEventListener('keydown', arrows); }; // eigene Pfeiltasten der Ansichten gehen vor
function pad() {
  lastInLine();
  for (const id of ['kreuz', 'knoepfe']) $(id).addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); }); // die Auswahl behält den Fokus
  $('kreuz').onclick = e => {
    const d = e.target.closest('button')?.dataset.d; if (!d) return; const n = document.activeElement;
    if (n?.matches?.('input,textarea,select')) n.blur();
    // läuft als Tastendruck durch dieselben Wege; ohne Abnehmer rollt der Bildschirm
    if (n?.closest?.('#kreuz')) { move(d); return; }
    const free = (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Arrow' + d, bubbles: true, cancelable: true }));
    if (free && (d === 'Up' || d === 'Down')) scrollBy({ top: (d === 'Up' ? -1 : 1) * innerHeight * .4, behavior: reduced() ? 'auto' : 'smooth' });
  };
  $('pad-open').onclick = () => { const n = document.activeElement; if (n && view.contains(n) && n.matches('a,button,summary')) n.click(); else move('Down'); };
  $('pad-back').onclick = () => { if (depth > 0) history.back(); else if (cur?.name !== 'uebersicht') go(cur?.name === 'karte' ? '#karten' : '#uebersicht'); };
}

/* ---------- Suche ---------- */
const flat = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function finder(start = '') {
  const s = sheet({ title: 'Karte suchen', cls: 'finder', focus: '#find-q', body: `<div class="find"><div class="box">${icon('search')}<input class="input" id="find-q" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="Name oder Nummer, z. B. 151/128" aria-label="Name oder Nummer in jeder Sprache" role="combobox" aria-expanded="false" aria-controls="find-r" aria-autocomplete="list" value="${esc(start)}"></div><div id="find-r" role="group" aria-label="Treffer"></div><p class="sr" id="find-n" role="status"></p></div>` });
  const input = s.el.querySelector('#find-q'), out = s.el.querySelector('#find-r'), count = s.el.querySelector('#find-n'); let no = 0, sel = -1, t;
  const opts = () => [...out.querySelectorAll('[role=option]')];
  const fill = html => { out.innerHTML = html; out.setAttribute('role', opts().length ? 'listbox' : 'group'); }; // eine Auswahlliste ohne Einträge gibt es nicht
  const mark = i => { const o = opts(); sel = o.length ? (i + o.length) % o.length : -1; o.forEach((n, j) => n.setAttribute('aria-selected', j === sel)); if (sel >= 0) { input.setAttribute('aria-activedescendant', o[sel].id); o[sel].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant'); };
  const option = html => html.replace('class="row"', `class="row" role="option" aria-selected="false" id="opt-${++no2}" tabindex="-1"`).replace(/ id="r-[^"]*"/, ''); let no2 = 0;
  const run = async () => {
    const my = ++no, text = input.value.trim(); sel = -1; input.removeAttribute('aria-activedescendant');
    if (!text) { fill('<p class="mut" style="padding:18px 2px">Suche in allen sechs Sprachen: „Glurak“, „Charizard“ und „リザードン“ finden dieselbe Karte.</p>'); input.setAttribute('aria-expanded', 'false'); return; }
    const words = flat(text).split(/\s+/);
    const mine = (store.state?.copies || []).filter(c => { const n = names(c), i = setInfo(c), all = catalog.peek(c.k)?.n; const hay = flat([n.main, n.orig, n.en, ...(all ? Object.values(all) : []), i.label, i.name].join(' ')); return words.every(w => hay.includes(w)); });
    const own = mine.length ? `<h3 role="presentation">In deiner Sammlung</h3>${mine.slice(0, 6).map(c => option(row(c))).join('')}${mine.length > 6 ? option(`<a class="row" href="#karten" data-all><span class="i"></span><span class="t">Alle ${mine.length} Treffer in der Sammlung zeigen</span><span>${icon('right')}</span></a>`) : ''}` : '';
    fill(own + '<h3 role="presentation">Katalog</h3><p class="mut">Wird durchsucht …</p>'); input.setAttribute('aria-expanded', 'true');
    let html; let n = 0;
    try {
      const hits = await catalog.search(text, { limit: 20 }); if (my !== no || !s.el.isConnected) return; n = hits.length;
      html = n ? hits.map(h => option(row(h, { href: link('neu', h.k), right: `<span class="btn quiet" style="pointer-events:none">${icon('plus')}<span class="sr">Hinzufügen</span></span>`, sub: `<span>${esc(setInfo(h).label)}</span>${names(h).orig ? `<span lang="${esc(names(h).origLang)}">${esc(names(h).orig)}</span>` : ''}` }))).join('') : '<p class="mut">Keine passende Karte im Katalog. Unter „Neu“ kannst du sie von Hand eintragen.</p>';
    } catch { if (my !== no) return; html = note('Der Katalog ist gerade nicht erreichbar. Treffer aus deiner Sammlung siehst du trotzdem.', { ic: 'offline' }); }
    const keep = sel; fill(own + '<h3 role="presentation">Im Katalog</h3>' + html); if (keep >= 0) mark(keep);
    count.textContent = `${plural(mine.length, 'Treffer', 'Treffer')} in der Sammlung, ${n} im Katalog`;
  };
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 160); });
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(e.key === 'ArrowDown' ? sel + 1 : sel < 0 ? -1 : sel - 1); }
    if (e.key === 'Enter') { e.preventDefault(); const o = opts()[Math.max(sel, 0)]; if (o) o.click(); }
  });
  out.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; if (a.hasAttribute('data-all')) { setQuery(input.value.trim()); if (location.hash === '#karten') { e.preventDefault(); s.close(); route(true); return; } } s.close(); });
  run();
}

/* ---------- Router ---------- */
let mod = null, el = null, here = '', cur = null, token = 0, pushed = false, tries = 0, fromLoad = true, depth = 0; // depth: Schritte innerhalb der App, für „Zurück“
const scrolls = new Map();
const parse = h => { const [name, ...args] = h.replace(/^#/, '').split('--'); if (!ROUTES[name]) return { name: 'uebersicht', args: [] }; return name === 'neu' ? { name, args: args.length ? [unseg(args.join('--'))] : [] } : { name, args: args.map(unseg) }; };
/** go('#karte--c_ab12'); replace ersetzt den Verlaufseintrag */
export function go(hash, { replace = false } = {}) {
  if (!hash.startsWith('#')) hash = '#' + hash;
  if (hash === (location.hash || '#uebersicht')) return route(true);
  pushed = true;
  if (replace) { depth--; location.replace(hash); } else location.hash = hash;
}
const y = () => scrollY;
addEventListener('scroll', () => { if (cur && !document.querySelector('dialog[open]')) scrolls.set(here, y()); }, { passive: true });
addEventListener('click', e => { const a = e.target.closest?.('a[href^="#"]'); if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; const h = a.getAttribute('href'); if (h === location.hash) { e.preventDefault(); closeSheets(); route(true); } else pushed = true; });
addEventListener('hashchange', () => { closeSheets(); route(); });

function problem(title, text, again) {
  el.innerHTML = `<div class="spread one"><section class="page">${empty({ kind: 'error', title, text, action: [{ label: 'Erneut versuchen', id: 'view-again', icon: 'refresh' }, { label: 'Zum Wert', href: '#uebersicht' }] })}</section></div>`;
  $('view-again').onclick = again;
}
async function route(force) {
  const my = ++token, hash = location.hash || '#uebersicht', next = parse(hash), info = ROUTES[next.name], back = !pushed && !fromLoad && !force; depth = back ? Math.max(0, depth - 1) : pushed && !force ? depth + 1 : depth; pushed = false;
  const same = cur?.name === next.name && mod && !el?.querySelector('#view-again'), keepY = y(), f = same ? capture() : null;
  if (cur && !same) { try { mod?.destroy?.(); } catch (e) { console.error(e); } mod = null; }
  if (!force && !fromLoad && hash !== here) dropDrafts();
  cur = next; here = hash;
  const tab = TAB_OF[next.name] || next.name;
  document.querySelectorAll('[data-nav]').forEach(n => { const on = n.dataset.nav === tab; on ? n.setAttribute('aria-current', 'page') : n.removeAttribute('aria-current'); });
  const heading = t => { document.title = (t ? t + ' · ' : '') + 'Taschenkartei'; };
  heading(info[1]);
  if (same && typeof mod.navigate === 'function' && !force) {
    try { await mod.navigate(el, next.args); if (my === token) { heading(typeof mod.title === 'function' ? mod.title(next.args) : mod.title || info[1]); await settle(); release(f); } return; } catch (e) { console.error(e); }
  }
  const box = document.createElement('div'); box.className = 'view'; box.dataset.view = info[0];
  if (same) { try { mod.destroy?.(); } catch (e) { console.error(e); } }
  const wait = setTimeout(() => { if (my === token && !box.isConnected) { view.replaceChildren(box); box.innerHTML = `<div class="spread one"><section class="page"><p class="mut" role="status" style="margin-bottom:18px">${esc(info[1])} wird geladen …</p>${skeleton(3)}</section></div>`; } }, 140);
  view.setAttribute('aria-busy', 'true');
  let m;
  try { m = same ? mod : await import(`./views/${info[0]}.js${tries ? '?r=' + tries : ''}`); if (m.default?.render && !m.render) m = m.default; if (typeof m.render !== 'function') throw new Error('render fehlt'); }
  catch (e) {
    clearTimeout(wait); if (my !== token) return; console.error(e); mod = null; el = box; view.replaceChildren(box); view.setAttribute('aria-busy', 'false');
    return problem(`„${info[1]}“ ist gerade nicht verfügbar`, navigator.onLine === false ? 'Du bist offline und dieser Bereich wurde noch nicht geladen.' : 'Dieser Bereich konnte nicht geladen werden. Deine Karten sind davon nicht betroffen.', () => { tries++; route(true); });
  }
  if (my !== token) return clearTimeout(wait);
  clearTimeout(wait); mod = m; el = box; box.innerHTML = ''; view.replaceChildren(box);
  try { await m.render(box, next.args); lastInLine(); }
  catch (e) { if (my !== token) return; console.error(e); problem(`„${info[1]}“ hat einen Fehler`, 'Die Anzeige wurde angehalten, deine Karten sind davon nicht betroffen.', () => route(true)); view.setAttribute('aria-busy', 'false'); return; }
  if (my !== token) return;
  view.setAttribute('aria-busy', 'false');
  const title = typeof m.title === 'function' ? m.title(next.args) : m.title || info[1]; heading(title);
  if (fromLoad) restoreDrafts();
  await settle(); if (my !== token) return;
  if (same) { scrollTo(0, keepY); release(f); }
  else {
    scrollTo(0, back ? scrolls.get(hash) || 0 : 0);
    if (!fromLoad && !document.querySelector('dialog[open]')) { const h = box.querySelector('h1') || view; if (h !== view && !h.hasAttribute('tabindex')) h.tabIndex = -1; if (!box.contains(document.activeElement)) h.focus({ preventScroll: true }); }
  }
  fromLoad = false;
}
const settle = () => new Promise(r => requestAnimationFrame(() => r()));

/* ---------- Fokus, Eingaben und Scrollstand über Neuzeichnungen retten ---------- */
const dirty = new Map(), FIELD = 'input:not([type=file],[type=password]),textarea,select';
const usable = n => n.matches?.(FIELD) && n.id && !n.closest('[data-nodraft],dialog');
const val = n => /checkbox|radio/.test(n.type) ? n.checked : n.value;
const put = (n, v) => { if (val(n) === v) return false; if (/checkbox|radio/.test(n.type)) n.checked = v; else n.value = v; return true; };
view.addEventListener('input', e => { const n = e.target; if (!usable(n)) return; if (n.type === 'radio') view.querySelectorAll(`input[name="${CSS.escape(n.name)}"]`).forEach(r => dirty.delete(r.id)); dirty.set(n.id, val(n)); try { sessionStorage.setItem('ordner.entwurf', JSON.stringify([here, [...dirty]])); } catch { /* ohne Zwischenspeicher */ } });
view.addEventListener('submit', () => dropDrafts()); view.addEventListener('reset', () => dropDrafts());
/** Entwürfe vergessen, z. B. nach dem Speichern ohne <form> */
export function dropDrafts() { dirty.clear(); try { sessionStorage.removeItem('ordner.entwurf'); } catch { /* egal */ } }
function restoreDrafts() {
  try { const [h, list] = JSON.parse(sessionStorage.getItem('ordner.entwurf')) || []; if (h !== here) return; for (const [id, v] of list) { const n = $(id); if (n && view.contains(n) && usable(n) && put(n, v)) for (const x of ['input', 'change']) n.dispatchEvent(new Event(x, { bubbles: true })); } } catch { /* kein Entwurf */ }
}
function capture() {
  const a = document.activeElement, inside = a && el?.contains(a) && a !== el, s = { y: y(), vals: [...dirty], boxes: [...el?.querySelectorAll('[data-scroll][id]') || []].map(n => [n.id, n.scrollTop, n.scrollLeft]) };
  if (inside && a.id) { s.id = a.id; s.node = a; try { s.range = [a.selectionStart, a.selectionEnd, a.selectionDirection]; } catch { /* kein Textfeld */ } }
  return s;
}
function release(s) {
  if (!s) return;
  for (const [id, v] of s.vals) { const n = $(id); if (n && view.contains(n) && usable(n)) put(n, v); }
  for (const [id, t, l] of s.boxes) { const n = $(id); if (n) { n.scrollTop = t; n.scrollLeft = l; } }
  if (s.id && !s.node.isConnected) { const n = $(s.id); if (n && view.contains(n) && (document.activeElement === document.body || !document.activeElement)) { n.focus({ preventScroll: true }); if (s.range?.[0] != null) try { n.setSelectionRange(...s.range); } catch { /* kein Textfeld */ } } }
}

/* ---------- Änderungen im Speicher ---------- */
let queued = false, composing = false, wasHidden = false;
addEventListener('compositionstart', () => { composing = true; }); addEventListener('compositionend', () => { composing = false; if (queued) later(); });
const tagsOf = () => new Map([...el?.querySelectorAll('[data-tag]') || []].map(n => [n.dataset.tag, n.textContent]));
const later = () => requestAnimationFrame(async () => {
  if (composing) return; queued = false; chrome(); if (!mod || !el || el.querySelector('#view-again')) return;
  const my = token, s = capture(), before = tagsOf(), h = isHidden();
  try { if (typeof mod.update === 'function') await mod.update(el); else await mod.render(el, cur.args); }
  catch (e) { console.error(e); if (my === token) problem('Diese Ansicht hat einen Fehler', 'Die Anzeige wurde angehalten, deine Karten sind davon nicht betroffen.', () => route(true)); return; }
  if (my !== token) return;
  release(s); if (Math.abs(y() - s.y) > 1 && !document.querySelector('dialog[open]')) scrollTo(0, s.y);
  if (h === wasHidden && !reduced()) { const f = [...el.querySelectorAll('[data-tag]')].filter(n => before.has(n.dataset.tag) && before.get(n.dataset.tag) !== n.textContent); if (f.length <= 24) f.forEach(n => n.classList.add('fresh')); }
  wasHidden = h;
});
function changed() { if (queued) return; queued = true; const need = missing(); if (need.length) catalog.ensure(need).then(changed, () => {}); later(); }
const asked = new Set();
const missing = () => { const s = store.state || {}, k = [...(s.copies || []), ...(s.wishes || []), ...(s.sales || []).map(x => x.copy || {})].map(x => x.k).filter(k => k && !catalog.peek(k) && !asked.has(k)); k.forEach(x => asked.add(x)); return k; };

/* ---------- Start ---------- */
const limit = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
async function prices() {
  value.init(await platform.dataFile('prices.json'), catalog.peek);
}
async function boot() {
  history.scrollRestoration = 'manual';
  frame(); applyTheme(); chrome();
  document.fonts?.ready?.then(() => {});
  value.init(null, catalog.peek);
  const priceJob = prices().catch(async e => { console.error(e); value.init({ updated: null, cards: {} }, catalog.peek); return 'fehlt'; });
  const catJob = catalog.init().catch(e => { console.error(e); return 'fehlt'; });
  const storeJob = Promise.resolve(store.init()).catch(e => { console.error(e); return 'fehlt'; });
  await storeJob; chrome();
  const [p, c] = await limit(Promise.all([priceJob, catJob, loadPsa()]), 12000) || ['spät', 'spät'];
  if (c !== 'fehlt') await limit(catalog.ensure(missing()), 8000);
  wasHidden = isHidden(); store.on(changed);
  root.dataset.ready = '1'; chrome();
  await route();
  if (p === 'fehlt' || c === 'fehlt') toast(p === 'fehlt' ? 'Marktpreise konnten nicht geladen werden. Eigene Preise gelten weiter.' : 'Der Kartenkatalog konnte nicht geladen werden. Namen fehlen deshalb.', { ms: 9000 });
  if (p === 'spät') Promise.all([priceJob, catJob]).then(() => { asked.clear(); changed(); });
}
boot().catch(e => { console.error(e); if (!root.dataset.ready) throw e; });
