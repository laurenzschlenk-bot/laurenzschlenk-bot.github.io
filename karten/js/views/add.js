// Karte hinzufügen: Suche, Foto mit Prüfliste, von Hand.
// Ziel aus dem Album: #neu--platz--<album>--<slot>, mit Karte #neu--<k>--platz--<album>--<slot>.
// Exportiert Karten- und Formularbausteine, die auch wishes.js nutzt.
import * as store from '../store.js';
import * as catalog from '../catalog.js';
import * as value from '../value.js';
import * as platform from '../platform.js';
import { go, dropDrafts } from '../app.js';
import {
  esc, eur, date, icon, link, names, setInfo, face, tag, priceTag, langChip, langName, LANGS, field, segmented, note, reiterRow,
  toast, sheet, confirm, plural, parseMoney, today, insert,
} from '../ui.js';

export const id = 'add', title = 'Neue Karte';
const LANG_LIST = Object.keys(LANGS);
export const CONDS = [['MT', 'Mint'], ['NM', 'Near Mint'], ['EX', 'Excellent'], ['GD', 'Good'], ['LP', 'Light Played'], ['PL', 'Played'], ['PO', 'Poor']];
const OWN_REGION = { de: 'INT', en: 'INT', ja: 'JP', ko: 'KR', 'zh-Hans': 'CN', 'zh-Hant': 'TW' };
const REGION_LANG = { JP: 'ja', KR: 'ko', CN: 'zh-Hans', TW: 'zh-Hant' };
const THIN = new Set(['ko', 'zh-Hans', 'zh-Hant']); // Katalog dort lückenhaft
const PAGE = 24, MAX_QUEUE = 8, MAX_FILE = 40e6;
const $ = (i) => document.getElementById(i);
const settings = () => store.state.settings;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

/* ================= Karten: Varianten, Preise, Bestand ================= */
const BASIC = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse' };
/** Bezeichnungen aller Varianten; gleichlautende bekommen die Cardmarket-Nummer dazu. */
export function variantLabels(card) {
  const raw = (card?.v || []).map((v) => v.l || BASIC[v.t] || v.t || v.id);
  return new Map((card?.v || []).map((v, i) => [v.id, raw.filter((x) => x === raw[i]).length > 1 ? `${raw[i]} (${v.cm ? 'Cardmarket ' + v.cm : v.id})` : raw[i]]));
}
export const variantLabel = (k, v) => (v ? variantLabels(catalog.peek(k)).get(v) || v : '');
/** Ist der Katalogeintrag für diese Sprache nur ein anderer Druck? Dann ist der Preis nur eine Schätzung. */
const foreign = (k, lang) => String(k).split('.')[0] !== OWN_REGION[lang];
export const isEstimate = (k, lang) => THIN.has(lang) || foreign(k, lang);
/** Etikett mit dem Marktpreis einer Katalogkarte; bei mehreren Varianten der niedrigste. */
export function marketTag(k, lang, variant, size = 'm') {
  const card = catalog.peek(k);
  if (!card) return priceTag({}, { mode: 'load', size });
  const vs = variant ? [variant] : card.v.map((v) => v.id);
  const ps = vs.map((v) => value.marketPrice(k, v, settings())).filter((p) => isNum(p?.value));
  if (!ps.length) return tag('offen', { kind: 'none', size, sr: 'Marktpreis', title: card.v.some((v) => v.cm) ? 'Der Preis wurde noch nicht abgerufen' : 'Kein Marktpreis bekannt' });
  const min = Math.min(...ps.map((p) => p.value)), est = isEstimate(k, lang), from = new Set(ps.map((p) => p.value)).size > 1 || ps.length < vs.length;
  const stale = ps.some((p) => p.stale);
  return tag((est ? '≈\u00a0' : '') + (from ? 'ab\u00a0' : '') + eur(min), { kind: est ? 'est' : stale ? 'stale' : '', size, ic: !est && stale ? 'clock' : undefined, sr: est ? 'Schätzung' : 'Marktpreis' });
}
const plain = (s) => catalog.normalize(s);
const cutNo = (s) => plain(String(s ?? '').normalize('NFKC').split('/')[0]).replace(/^([a-z]*)0+(?=\d)/, '$1');
/** Schon vorhandene Exemplare derselben Karte: {same: gleiche Sprache, other} */
export function owned(x) {
  const out = { same: [], other: [] };
  if (x.k) { for (const c of store.state.copies) if (c.k === x.k) (c.lang === x.lang ? out.same : out.other).push(c); return out; }
  const m = x.m || x.manual || {}, a = [m.name, m.orig].map(plain).filter(Boolean), no = cutNo(m.no), set = plain(m.set);
  if (!a.length) return out;
  for (const c of store.state.copies) {
    if (c.lang !== x.lang) continue;
    const n = names(c), i = setInfo(c), b = [n.main, n.orig, n.en, c.manual?.orig].map(plain).filter(Boolean);
    if (!b.some((t) => a.includes(t)) || cutNo(i.no) !== no) continue;
    if (set && plain(i.name) !== set && plain(i.code) !== set) continue;
    out.same.push(c);
  }
  return out;
}
function dupNote(x) {
  const d = owned(x), list = d.same.length ? d.same : d.other;
  if (!list.length) return '';
  const groups = new Map();
  for (const c of list) {
    const al = store.state.albums.find((a) => a.id === c.album)?.name;
    const t = [LANGS[c.lang]?.[0], variantLabel(c.k, c.variant), c.cond, al && `in „${al}“`].filter(Boolean).join(' · ');
    groups.set(t, (groups.get(t) || 0) + 1);
  }
  const items = [...groups].slice(0, 4).map(([t, n]) => `${n}× ${esc(t)}`).join('<br>') + (groups.size > 4 ? '<br>…' : '');
  return note(`<b>${d.same.length ? `Schon ${d.same.length}× in deiner Sammlung` : 'In anderer Sprache schon vorhanden'}</b><br>${items}${d.same.length ? '<br><span class="mut">Speichern legt ein weiteres Exemplar an.</span>' : ''}`, { ic: 'stack' });
}

/* ================= Ordnerplätze ================= */
const albumOf = (i) => store.state.albums.find((a) => a.id === i) || null;
function taken(album) { return new Set(store.state.copies.filter((c) => c.album === album && c.slot !== null).map((c) => c.slot)); }
/** Plätze für neue Karten. Freie Ordner: ab start das nächste leere Fach. Set-Ordner sortieren selbst nach Kartennummer. */
export async function places(albumId, items, start = 0, reserved) {
  const a = albumOf(albumId);
  if (!a) return items.map(() => ({ album: null, slot: null }));
  if (a.kind === 'set') return items.map(() => ({ album: a.id, slot: null }));
  const used = reserved || taken(albumId); let from = start;
  return items.map(() => { while (used.has(from)) from++; used.add(from); return { album: a.id, slot: from }; });
}
const placeText = (a, slot) => `Seite ${Math.floor(slot / a.per) + 1}, Fach ${slot % a.per + 1}`;

/* ================= Entwurf ================= */
const KEY = 'ordner.neu', LAST = 'ordner.neu.zuletzt';
const read = (s, k) => { try { return JSON.parse(s.getItem(k)); } catch { return null; } };
const blank = () => ({ k: null, m: { name: '', orig: '', set: '', no: '' }, variant: null, qty: 1, buy: '', buyDate: '', note: '', by: '', grade: '', first: false, own: '' });
let st = null, el = null, search = null, busy = false, run = null, alive = 0, more = false;
let canRead = null, canPic = null;     // null = noch unbekannt
let photos = [];                       // {id, no, file, url, state, msg}; nur im Speicher
const stripFiles = (k, v) => (k === 'file' || k === 'url' || k === 'asset' ? undefined : v);
function keep() {
  try { sessionStorage.setItem(KEY, JSON.stringify(st, stripFiles)); } catch { /* ohne Zwischenspeicher */ }
  try { localStorage.setItem(LAST, JSON.stringify({ mode: st.mode, lang: st.lang, cond: st.cond, album: st.album })); } catch { /* egal */ }
}
function load() {
  const last = read(localStorage, LAST) || {}, d = read(sessionStorage, KEY) || {};
  const s = { mode: 'suche', lang: 'de', cond: 'NM', album: '', set: null, q: '', rows: [], shots: 0, recent: [], count: 0, target: null, ...last, ...d };
  s.item = { ...blank(), ...(d.item || {}) }; s.item.m = { ...blank().m, ...(d.item?.m || {}) };
  if (!Array.isArray(s.rows)) s.rows = [];
  if (!LANGS[s.lang]) s.lang = 'de';
  if (!CONDS.some(([c]) => c === s.cond)) s.cond = 'NM';
  if (!['suche', 'foto', 'hand'].includes(s.mode)) s.mode = 'suche';
  return s;
}
/** Parameter in beliebiger Reihenfolge: Kartenschlüssel und/oder platz--<album>--<slot> */
function readParams(params) {
  const p = (params || []).join('--').split('--').filter(Boolean), out = { k: null, target: null };
  const at = p.findIndex((x, i) => /^\d+$/.test(p[i + 1] || '') && albumOf(x));
  if (at >= 0) { out.target = { album: p[at], slot: +p[at + 1] }; p.splice(at, 2); }
  out.k = p.find((x) => x.includes('.')) || null;
  out.lang = p.find((x) => LANGS[x]) || null; out.photo = p.includes('foto');
  return out;
}

/* ================= Ansicht ================= */
export async function render(box, params) {
  el = box; alive++; busy = false;
  st = load();
  if (st.album && !albumOf(st.album)) st.album = '';
  if (st.target && !albumOf(st.target.album)) st.target = null;
  const p = readParams(params);
  if (p.target) { st.target = p.target; st.album = p.target.album; }
  if (p.k && p.k !== st.item.k) { st.item = blank(); st.item.k = p.k; st.mode = 'suche'; } else if (p.k) st.mode = 'suche';
  const need = [st.item.k, ...st.rows.flatMap((r) => [r.k, ...(r.cands || [])])].filter(Boolean);
  if (need.length) await catalog.ensure([...new Set(need)]).catch(() => null); // Prüfliste nach dem Neuladen
  if (p.lang) st.lang = p.lang; else if (p.k) fitLang(p.k);
  if (p.photo) st.mode = 'foto';
  if (p.k && !st.target) st.album = fitAlbum(p.k);
  box.setAttribute('data-nodraft', '');
  box.innerHTML = `<div class="toolbar"><h1>Neue Karte</h1>${segmented({ id: 'add-mode', label: 'Art der Erfassung', value: st.mode, options: [['foto', 'Foto'], ['suche', 'Suchen'], ['hand', 'Von Hand']] })}</div><div id="add-body"></div>`;
  $('add-mode').addEventListener('change', (e) => { st.mode = e.target.value; keep(); draw(); });
  box.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); box.classList.add('dragging'); } });
  box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('dragging'); });
  box.addEventListener('drop', (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); box.classList.remove('dragging'); toPhoto(e.dataTransfer.files); });
  document.addEventListener('paste', onPaste);
  if (canRead === null) platform.canRecognize().then((v) => { canRead = v; drawShots(); });
  if (canPic === null) platform.canPhoto().then((v) => { canPic = v; el?.querySelectorAll('[data-pic]').forEach((n) => { n.outerHTML = photoField(n.dataset.pic, dataOf(n.dataset.pic)); }); });
  draw();
  const m = p.k && !catalog.peek(p.k) ? 'Diese Karte ließ sich nicht aus dem Katalog laden. Du kannst sie von Hand eintragen.' : '';
  if (m) { st.item = blank(); draw(); toast(m); }
}
export function navigate(_, params) {
  const p = readParams(params);
  if (p.target) { st.target = p.target; st.album = p.target.album; }
  if (p.lang) st.lang = p.lang;
  if (p.photo && st.mode !== 'foto') { st.mode = 'foto'; $('add-mode').querySelector('[value=foto]').checked = true; return draw(); }
  if (p.k) { if (st.mode !== 'suche') { st.mode = 'suche'; $('add-mode').querySelector('[value=suche]').checked = true; draw(); } return pick(p.k); }
  if (p.target) draw();
}
export function update() {
  if (!el || busy) return;
  if (st.album && !albumOf(st.album)) st.album = '';
  if (st.target && !albumOf(st.target.album)) st.target = null;
  live(); drawRecent(); search?.refresh();
  if (st.mode === 'foto' && !$('add-rows')?.contains(document.activeElement)) drawRows();
}
export function destroy() {
  run?.abort(); run = null; alive++;
  document.removeEventListener('paste', onPaste);
  if (st) keep();
  search = null; el = null;
}
function onPaste(e) { const f = [...(e.clipboardData?.files || [])]; if (f.length && !document.querySelector('dialog[open]')) { e.preventDefault(); toPhoto(f); } }
function toPhoto(files) {
  if (st.mode !== 'foto') { st.mode = 'foto'; $('add-mode').querySelector('[value=foto]').checked = true; draw(); }
  addShots(files);
}
function draw() {
  search = null;
  if (st.mode === 'foto') return drawPhoto();
  const hand = st.mode === 'hand';
  $('add-body').innerHTML = `<form class="spread add ${hand ? 'hand' : 'find-mode'}" id="add-form" novalidate>
    <section class="${hand ? 'page ' : ''}add-l" aria-label="${hand ? 'Karte beschreiben' : 'Karte suchen'}">${hand ? `<div class="stack">${langPick('add-lang', st.lang)}${handFields('add', st.item, true)}</div>` : '<div id="add-search"></div>'}</section>
    <section class="page add-r" aria-label="Exemplar"><div class="stack" id="add-right"></div></section></form>`;
  $('add-form').addEventListener('submit', (e) => { e.preventDefault(); save(e.submitter?.value !== 'only'); });
  if (hand) {
    $('add-lang').addEventListener('change', (e) => { setLang(e.target.value); });
    wire($('add-form').querySelector('.add-l'), 'add', () => st.item, live);
  } else {
    search = searcher($('add-search'), { pre: 'add', lang: () => st.lang, setLang, text: st.q, scoped: true, onText: (q) => { st.q = q; keep(); }, onPick: pick, onManual: toHand });
  }
  drawRight();
}
const langSelect = (i, v) => `<span class="field"><span class="box sel"><select id="${i}" aria-label="Sprache der Karte">${LANG_LIST.map((l) => `<option value="${l}"${l === v ? ' selected' : ''}>${esc(langName(l))}</option>`).join('')}</select>${icon('down')}</span></span>`;
const langPick = (i, v) => segmented({ id: i, label: 'Sprache der Karte', showLabel: true, wide: true, value: v, options: LANG_LIST.map((l) => [l, LANGS[l][0]]) }).replace('class="segbox"', 'class="segbox er-langs"').replace(/<label><input([^>]*)value="([^"]+)"/g, (a, b, l) => `<label title="${esc(langName(l))}"><input${b}aria-label="${esc(langName(l))}" value="${l}"`);
function setLang(l) {
  st.lang = l; keep();
  const a = $('add-lang'), r = a?.querySelector(`input[value="${CSS.escape(l)}"]`); if (r) r.checked = true; else if (a?.matches('select')) a.value = l;
  const s = $('add-lang2'); if (s) s.value = l;
  if (st.set && !setFits(catalog.set(...unSet(st.set)), l)) st.set = null;
  search?.run(); live();
  const dl = $('add-sets'); if (dl) dl.innerHTML = setOptions();
}
/** Sprache passend zur gewählten Karte. Koreanisch und Chinesisch bleiben: Dort dient ein anderer Druck als Ersatz. */
function fitLang(k) {
  const s = catalog.setOf(k); if (!s || THIN.has(st.lang) && s.region !== 'INT') return '';
  if (s.region === OWN_REGION[st.lang] && (!s.langs?.length || s.langs.includes(st.lang))) return '';
  const l = REGION_LANG[s.region] || (s.langs?.includes('de') ? 'de' : s.langs?.[0]) || st.lang;
  if (l === st.lang) return '';
  st.lang = l; return l;
}
/** Passender Set-Ordner, sonst der zuletzt gewählte freie Ordner */
function fitAlbum(k) {
  const s = catalog.setOf(k), hit = store.state.albums.find((a) => a.kind === 'set' && a.setId === s?.id && (!a.lang || a.lang === st.lang));
  return hit ? hit.id : albumOf(st.album)?.kind === 'free' ? st.album : '';
}
async function pick(k) {
  const my = ++alive;
  let card = null; try { card = await catalog.card(k); } catch (e) { return toast(e.message); }
  if (my !== alive || !el) return;
  if (!card) return toast('Diese Karte ist im Katalog nicht vorhanden.');
  if (st.item.k !== k) { const keepIt = st.item; st.item = { ...blank(), qty: keepIt.k ? 1 : keepIt.qty, buy: keepIt.k ? '' : keepIt.buy, buyDate: keepIt.buyDate, k }; }
  const changed = fitLang(k);
  if (changed) setLang(changed);
  if (!st.target) st.album = fitAlbum(k);
  keep(); drawRight(); search?.mark(k);
  if (changed) toast(`Dieser Druck ist ${langName(changed)}. Die Sprache wurde umgestellt.`);
  const v = $('add-right').querySelector('.er-vars input:not(:checked)'), one = card.v.length < 2;
  const to = one ? $('add-next') : $('add-right').querySelector('.er-vars input:checked') || v;
  if (matchMedia('(max-width:860px)').matches) { document.activeElement?.blur?.(); scrollTo(0, 0); $('add-chosen')?.focus({ preventScroll: true }); } else to?.focus({ preventScroll: true });
}
/** Suchtext als Vorlage in die Handeingabe übernehmen */
function toHand(text = '') {
  const it = st.item = blank(), words = String(text).trim().split(/\s+/).filter(Boolean), no = words.filter((w) => /\d/.test(w)), rest = words.filter((w) => !/\d/.test(w)).join(' ');
  if (no.length) it.m.no = no.at(-1);
  if (rest) it.m[/[^\u0000-\u024f]/.test(rest) && THIN.has(st.lang) || /[\u3040-\u9fff\uac00-\ud7af]/.test(rest) ? 'orig' : 'name'] = rest;
  if (st.set) it.m.set = setName(catalog.set(...unSet(st.set)));
  st.mode = 'hand'; $('add-mode').querySelector('[value=hand]').checked = true; keep(); draw();
  $(it.m.name ? 'add-no' : 'add-name')?.focus();
}

/* ---------- Set ---------- */
const setId = (s) => `${s.region}|${s.id}`, unSet = (s) => { const [r, ...i] = s.split('|'); return [i.join('|'), r]; };
const setName = (s, l = st.lang) => s?.n?.[l] || s?.n?.de || s?.n?.en || Object.values(s?.n || {})[0] || s?.id || '';
const setFits = (s, l) => !!s && s.region === OWN_REGION[l] && (!s.langs?.length || s.langs.includes(l));
const setsFor = (l) => catalog.sets().filter((s) => setFits(s, l)).sort((a, b) => (a.date < b.date ? 1 : -1));
function setOptions() {
  const mine = new Set(store.state.copies.map((c) => c.manual?.set).filter(Boolean));
  for (const s of setsFor(st.lang)) mine.add(setName(s));
  return [...mine].map((n) => `<option value="${esc(n)}">`).join('');
}
function chooseSet(done) {
  const list = setsFor(st.lang);
  const s = sheet({ title: 'Set eingrenzen', cls: 'finder', focus: '#set-q', body: `<div class="find"><div class="box">${icon('search')}<input class="input" id="set-q" type="search" autocomplete="off" spellcheck="false" placeholder="Name oder Kürzel" aria-label="Set suchen"></div><div class="rows" id="set-r"></div></div>` });
  const show = () => {
    const q = plain($('set-q').value), hit = list.filter((x) => !q || plain(x.code).startsWith(q) || Object.values(x.n).some((n) => plain(n).includes(q)));
    if (q) { const w = (x) => (Object.values(x.n).some((n) => plain(n) === q) || plain(x.code) === q ? 0 : plain(setName(x)).startsWith(q) ? 1 : 2); hit.sort((a, b) => w(a) - w(b)); }
    $('set-r').innerHTML = (st.set ? `<button type="button" class="row er-setrow" data-s=""><span class="t">Alle Sets</span></button>` : '') + (hit.slice(0, 80).map((x) => `<button type="button" class="row er-setrow" data-s="${esc(setId(x))}"${setId(x) === st.set ? ' aria-current="true"' : ''}><span><span class="t">${esc(setName(x))}</span><span class="u"><span class="chip">${esc(x.code)}</span><span>${esc(String(x.date || '').slice(0, 4))}</span>${x.total ? `<span>${x.total} Karten</span>` : ''}</span></span></button>`).join('') || `<p class="mut" style="padding:18px 0">Kein Set auf ${esc(langName(st.lang))} mit diesem Namen im Katalog.</p>`);
  };
  $('set-q').addEventListener('input', show); show();
  $('set-q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('set-r').querySelector('.row')?.click(); } });
  $('set-r').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; s.close(); done(b.dataset.s || null); });
}

/* ================= Suche (Seite und Dialog) ================= */
/** Treffer als Karteneintrag: Nummer und Setkürzel im Reiter, großes Bild. Ein eigenes Foto derselben Karte ersetzt das gezeichnete Bild. */
function hitTile(h, lang, on) {
  const x = { ...h, lang }, n = names(x), i = setInfo(h), [no, of] = String(i.no).split('/'), v = catalog.peek(h.k)?.v.length || 0, mine = store.state.copies.filter((c) => c.k === h.k);
  const have = mine.filter((c) => c.lang === lang).length, pic = mine.find((c) => c.lang === lang && (c.thumb || c.photo));
  return `<button type="button" class="pocket er-hit" data-k="${esc(h.k)}"${on ? ' aria-current="true"' : ''}>${reiterRow(esc(no) + (of && no.length < 5 ? `<i>/${esc(of)}</i>` : ''), esc(i.code))}<span class="sleeve">${face(pic ? { ...x, thumb: pic.thumb, photo: pic.photo } : x, { alt: '' })}</span><span class="cap">${esc(n.main)}${/[^\u0000-\u024f]/.test(n.orig) ? `<small lang="${esc(n.origLang)}">${esc(n.orig)}</small>` : ''}<small>${esc(i.name)}</small></span><span class="foot">${marketTag(h.k, lang)}${have ? `<span class="er-have">${icon('check')}${have}× da</span>` : v > 1 ? `<span class="sm mut">${v} Varianten</span>` : ''}</span></button>`;
}
const tiles = (html) => `<div class="pockets er-hits">${html}</div>`;
function searcher(box, { pre, lang, setLang: choose, text = '', scoped = false, onText, onPick, onManual, first = '' }) {
  box.innerHTML = `<div class="stack er-search"><div class="find"><div class="box">${icon('search')}<input class="input" id="${pre}-q" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Name oder Nummer, z. B. 151/128" aria-label="Karte suchen: Name in jeder Sprache oder Nummer" value="${esc(text)}"></div></div>
    <div class="er-filter">${langSelect(pre + '-lang', lang())}${scoped ? `<button type="button" class="toggle er-setbtn" id="${pre}-set"></button>` : ''}</div>
    <div id="${pre}-hits" aria-live="off"></div><p class="sr" role="status" id="${pre}-n"></p></div>`;
  const input = $(pre + '-q'), out = $(pre + '-hits'), said = $(pre + '-n');
  let no = 0, t, hits = [], others = [], outside = false, show = PAGE, chosen = null, loading = null, error = '';
  const scope = () => (scoped && st.set ? catalog.set(...unSet(st.set)) : null);
  const label = () => { const b = $(pre + '-set'); if (!b) return; const s = scope(); b.innerHTML = s ? `<span class="clip">${esc(s.code || setName(s))}</span>${icon('down')}` : `Alle Sets${icon('down')}`; b.setAttribute('aria-pressed', !!s); b.setAttribute('aria-label', s ? `${s.code || setName(s)}, ${setName(s)}. Set ändern` : 'Alle Sets, eingrenzen'); };
  const line = (h) => hitTile(h, lang(), h.k === chosen);
  const manual = (txt) => `<button type="button" class="btn wide" data-hand>${icon('edit')}${esc(txt)}</button>`;
  const paint = () => {
    label();
    const q = input.value.trim(), s = scope();
    if (loading === 'wait') { out.innerHTML = '<p class="mut" role="status">Wird durchsucht …</p>'; return; }
    if (error) { out.innerHTML = note(`${esc(error)} <button type="button" data-again>Erneut versuchen</button>`, { bad: true }) + manual('Von Hand eintragen'); return; }
    if (!q && !s) {
      out.innerHTML = first || `<p class="mut add-hint">${THIN.has(lang()) ? `Der Katalog kennt nur wenige Karten auf ${esc(langName(lang()))}. Meist geht es von Hand schneller.` : 'Mehrere Karten aus einem Set? Wähle es oben aus, dann genügt die Nummer.'}</p>${THIN.has(lang()) ? manual('Von Hand eintragen') : ''}`;
      return;
    }
    const all = hits.length, x = others.length;
    let html = all ? `${outside ? `<p class="add-none"><b>Nicht in „${esc(setName(s))}“.</b> Treffer aus allen Sets: <button type="button" class="btn quiet" data-all>Set aufheben</button></p>` : ''}${tiles(hits.slice(0, show).map(line).join(''))}${all > show ? `<button type="button" class="btn wide" data-more>${plural(Math.min(PAGE, all - show), 'weiteren Treffer', 'weitere Treffer')} zeigen</button>` : ''}`
      : `<p class="add-none"><b>${s ? `Nicht in „${esc(setName(s))}“ gefunden.` : `Kein Druck auf ${esc(langName(lang()))} gefunden.`}</b>${s ? ' <button type="button" class="btn quiet" data-all>In allen Sets suchen</button>' : ''}</p>`;
    if (x) html += `<h3 class="add-sub">${THIN.has(lang()) ? 'Ersatzweise ein anderer Druck, Preis nur geschätzt' : 'In anderen Sprachen'}</h3>${tiles(others.slice(0, all ? 6 : 12).map(line).join(''))}`;
    out.innerHTML = html + (all && !THIN.has(lang()) ? `<p class="mut sm">Nicht dabei? <button type="button" class="er-linkbtn" data-hand>Von Hand eintragen</button></p>` : manual(all || x ? 'Nicht dabei? Von Hand eintragen' : 'Von Hand eintragen'));
    said.textContent = plural(all, 'Treffer', 'Treffer') + (x ? `, ${x} in anderen Drucken` : '');
  };
  const fill = async (my) => { const ks = [...hits.slice(0, show), ...others.slice(0, 12)].map((h) => h.k).filter((k) => !catalog.peek(k)); if (!ks.length) return; await catalog.ensure(ks); if (my === no && box.isConnected) keepFocus(paint); };
  const keepFocus = (fn) => { const k = document.activeElement?.closest?.('[data-k]')?.dataset.k, in_ = k && out.contains(document.activeElement); fn(); if (in_) out.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); };
  const go_ = async () => {
    clearTimeout(t);
    const my = ++no, q = input.value.trim(), s = scope(), l = lang(); show = PAGE; error = '';
    onText?.(q);
    if (!q && !s) { hits = []; others = []; loading = null; paint(); return; }
    const slow = setTimeout(() => { if (my === no) { loading = 'wait'; paint(); } }, 180);
    let h = [], o = [], err = '', out_ = false;
    try {
      if (s) {
        const cards = await catalog.cardsOf(s), w = q.split(/\s+/).filter(Boolean);
        const score = (c) => { let r = 0; const nn = Object.values(c.n).map(plain); for (const x of w) { const p = plain(x), z = cutNo(x), cn = cutNo(c.no); const a = z && /\d/.test(x) ? (cn === z ? 9 : cn.startsWith(z) ? 4 : 0) : 0, b = p ? (nn.some((n) => n === p) ? 6 : nn.some((n) => n.startsWith(p)) ? 5 : nn.some((n) => n.includes(p)) ? 3 : 0) : 0; if (!a && !b) return 0; r += Math.max(a, b); } return r; };
        h = w.length ? cards.map((c, i) => [score(c), i, c]).filter((x) => x[0]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[2]) : [...cards];
      }
      if (!s || !h.length) {
        out_ = !!s;
        const res = await catalog.search(q, { lang: l, limit: 300 });
        for (const x of res) (setFits(catalog.setOf(x.k), l) ? h : o).push(x);
        if (THIN.has(l)) o.sort((a, b) => (b.region === 'JP') - (a.region === 'JP'));
      }
    } catch (e) { err = e.message; }
    clearTimeout(slow);
    if (my !== no || !box.isConnected) return;
    hits = h; others = o; outside = out_; error = err; loading = null; paint(); await fill(my);
  };
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(go_, 140); });
  input.addEventListener('keydown', async (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); if (!input.value.trim()) return; const q = input.value; await go_(); if (q !== input.value || !box.isConnected) return; if (hits[0] && !outside) onPick(hits[0].k); }
    if (e.key === 'ArrowDown') { e.preventDefault(); out.querySelector('.er-hit')?.focus(); }
  });
  out.addEventListener('keydown', (e) => {
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key], way = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!side && !way) return;
    const l = [...out.querySelectorAll('.er-hit')], now = document.activeElement, i = l.indexOf(now); if (i < 0) return;
    let to = l[i + side];
    if (way) { // nächste Reihe, gleiche Spalte
      const a = now.getBoundingClientRect(), rest = (way > 0 ? l.slice(i + 1) : l.slice(0, i).reverse()).map((n) => [n, n.getBoundingClientRect()]).filter(([, b]) => (b.top - a.top) * way > 4), row = rest.filter(([, b]) => Math.abs(b.top - rest[0][1].top) < 4);
      to = row.sort((p, q) => Math.abs(p[1].left - a.left) - Math.abs(q[1].left - a.left))[0]?.[0] || (way < 0 ? input : null);
    }
    e.preventDefault(); if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' }); }
  });
  out.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.k) return onPick(b.dataset.k);
    if ('hand' in b.dataset) return onManual(input.value.trim());
    if ('more' in b.dataset) { show += PAGE; paint(); fill(no); }
    if ('all' in b.dataset) { st.set = null; keep(); go_(); input.focus(); }
    if ('again' in b.dataset) go_();
  });
  $(pre + '-set')?.addEventListener('click', () => chooseSet((v) => { st.set = v; keep(); go_(); input.focus(); }));
  $(pre + '-lang').addEventListener('change', (e) => choose(e.target.value));
  if (text || scope()) go_(); else paint();
  return {
    run: go_, focus: () => input.focus(), refresh: () => { if (!out.contains(document.activeElement)) paint(); },
    mark(k) { chosen = k; out.querySelectorAll('.er-hit').forEach((n) => (n.dataset.k === k ? n.setAttribute('aria-current', 'true') : n.removeAttribute('aria-current'))); },
    clear() { input.value = ''; chosen = null; return go_(); },
  };
}
/** Dialog zur Kartenauswahl. Ergebnis: {k} | {hand:true,text} | null */
export function pickCard({ title: head = 'Karte wählen', lang = 'de', text = '', cands = [] } = {}) {
  return new Promise((res) => {
    let r = null, l = lang;
    const s = sheet({ title: head, cls: 'finder', focus: '#pick-q', body: '<div id="pick-s"></div>', onClose: () => res(r) });
    const first = cands.length ? `<h3 class="add-sub">Vorschläge</h3>${tiles(cands.map((k) => hitTile({ k }, l)).join(''))}<button type="button" class="btn wide" data-hand>${icon('edit')}Nicht dabei, von Hand eintragen</button>` : '';
    const se = searcher($('pick-s'), { pre: 'pick', lang: () => l, setLang: (v) => { l = v; se.run(); }, text, first, onPick: (k) => { r = { k, lang: l }; s.close(); }, onManual: (t) => { r = { hand: true, text: t, lang: l }; s.close(); } });
  });
}

/* ================= Felder eines Exemplars ================= */
const dataOf = (pre) => (pre === 'add' ? st.item : sheetItem);
let sheetItem = null;
const handFields = (pre, d, wide) => `<div class="fields er-two">${field({ id: pre + '-name', label: 'Name', value: d.m.name, placeholder: 'z. B. Glurak ex', attrs: { autocomplete: 'off', autocapitalize: 'words', 'data-f': 'm.name' } })}
  ${field({ id: pre + '-no', label: 'Nummer', value: d.m.no, placeholder: 'z. B. 006/165', attrs: { autocomplete: 'off', autocapitalize: 'characters', 'data-f': 'm.no' } })}
  ${field({ id: pre + '-setname', label: 'Set', value: d.m.set, placeholder: 'z. B. MEW', attrs: { autocomplete: 'off', list: pre + '-sets', 'data-f': 'm.set' } })}
  ${field({ id: pre + '-orig', label: 'Originalname', value: d.m.orig, placeholder: 'freiwillig', attrs: { autocomplete: 'off', 'data-f': 'm.orig' } })}</div><datalist id="${pre}-sets">${setOptions()}</datalist>
  <div id="${pre}-known"></div>${wide ? `<div class="fields er-two">${ownField(pre, d)}${photoField(pre, d)}</div>` : ''}`;
const ownField = (pre, d) => field({ id: pre + '-own', label: 'Eigener Preis je Karte', type: 'money', value: d.own, hint: 'gilt ab heute statt des Marktpreises', attrs: { 'data-f': 'own' } });
function photoField(pre, d) {
  const src = d.url || (d.file ? (d.url = URL.createObjectURL(d.file)) : '');
  const inner = canPic === false ? '<p class="hint">Fotos speichert nur die veröffentlichte App bei Claude.</p>'
    : src ? `<div class="line"><img class="er-mini" src="${esc(src)}" alt="Dein Foto"><button type="button" class="btn quiet" data-unpic>Entfernen</button></div>`
      : `<label class="btn wide er-pic">${icon('camera')}Foto hinzufügen<input type="file" class="sr" accept="image/*" id="${pre}-file" data-file></label><p class="hint">nur diese eine Karte, Hochformat</p>`;
  return `<div class="field" data-pic="${pre}"><span class="er-lbl">Foto</span>${inner}</div>`;
}
export function variants(pre, d) {
  const card = d.k && catalog.peek(d.k); if (!card || card.v.length < 2) return '';
  const l = variantLabels(card), lang = d.lang || st.lang;
  return `<fieldset class="er-vars" id="${pre}-variant"><legend>Welche Variante?</legend>${card.v.map((v, i) => `<label class="er-var"><input type="radio" name="${pre}-variant" id="${pre}-variant-${i}" value="${esc(v.id)}"${d.variant === v.id ? ' checked' : ''}><span>${esc(l.get(v.id))}</span>${marketTag(d.k, lang, v.id, 's')}</label>`).join('')}</fieldset>`;
}
export const albumOptions = () => [['', 'Ohne Ordner'], ...store.state.albums.map((a) => [a.id, a.name])];
export const condPick = (pre, v) => segmented({ id: pre + '-cond', label: 'Zustand', showLabel: true, wide: true, value: v, options: CONDS.map(([c]) => [c, c]) }).replace('class="segbox"', 'class="segbox er-conds"').replace(/<label><input([^>]*)value="([A-Z]{2})"/g, (a, b, c) => `<label title="${CONDS.find((x) => x[0] === c)[1]}"><input${b}aria-label="${CONDS.find((x) => x[0] === c)[1]}" value="${c}"`);
/** Gemeinsame Felder. o: {lang: Sprachauswahl zeigen, own: eigener Preis und Foto unter „Weitere Angaben“} */
function itemFields(pre, d, { lang, own = true, album, cond }) {
  const n = d.qty || 1, filled = d.note || d.buyDate || d.by || d.grade || d.first || own && (d.own || d.file);
  return `<div>${condPick(pre, cond)}<p class="hint er-condname" id="${pre}-condname"></p></div>
  <div class="fields er-two"><div class="field"><label for="${pre}-qty">Menge</label><div class="er-step"><button type="button" class="icb" data-step="-1" aria-label="Eine weniger">−</button><input id="${pre}-qty" type="text" inputmode="numeric" autocomplete="off" value="${esc(n)}" data-f="qty"><button type="button" class="icb" data-step="1" aria-label="Eine mehr">+</button></div></div>
  ${field({ id: pre + '-buy', label: 'Kaufpreis je Karte', type: 'money', value: d.buy, placeholder: 'offen', attrs: { 'data-f': 'buy' } })}
  ${lang ? field({ id: pre + '-lang2', label: 'Sprache', type: 'select', value: lang, options: LANG_LIST.map((l) => [l, langName(l)]) }) : ''}
  ${field({ id: pre + '-album', label: 'Ordner', type: 'select', value: album, options: albumOptions() })}</div><div id="${pre}-place"></div>
  <details class="er-more" id="${pre}-more"${filled || more ? ' open' : ''}><summary>${icon('right')}Weitere Angaben</summary><div class="stack">
  <div class="fields er-two">${field({ id: pre + '-buydate', label: 'Kaufdatum', type: 'date', value: d.buyDate, attrs: { max: today(), 'data-f': 'buyDate' } })}${own ? ownField(pre, d) + photoField(pre, d) : ''}
  ${field({ id: pre + '-by', label: 'Grading', type: 'select', value: d.by, options: [['', 'Nicht gegradet'], ...['PSA', 'BGS', 'CGC', 'SGC', 'PCA', 'AP', 'TAG', 'Andere'].map((x) => [x, x])], attrs: { 'data-f': 'by' } })}
  ${field({ id: pre + '-grade', label: 'Note', value: d.grade, placeholder: 'z. B. 9,5', attrs: { autocomplete: 'off', 'data-f': 'grade' } })}</div>
  ${field({ id: pre + '-first', label: '1. Edition', type: 'check', value: d.first, attrs: { 'data-f': 'first' } })}
  ${field({ id: pre + '-note', label: 'Notiz', type: 'textarea', value: d.note, attrs: { 'data-f': 'note', rows: 2 } })}</div></details>`;
}
/** Verbindet Felder mit dem Datensatz; get() liefert ihn jeweils aktuell. */
function wire(root, pre, get, change) {
  const set = (n) => {
    const f = n.dataset?.f, d = get();
    if (n.name === pre + '-variant') { d.variant = n.value; clearErr(n); } else if (f) {
      const v = n.type === 'checkbox' ? n.checked : n.value;
      if (f.startsWith('m.')) d.m[f.slice(2)] = v; else d[f] = f === 'qty' ? v : v;
      clearErr(n);
    } else return false;
    return true;
  };
  root.addEventListener('input', (e) => { if (set(e.target)) change(e.target); });
  root.addEventListener('change', (e) => {
    const n = e.target;
    if (n.matches('[data-file]') && n.files[0]) {
      const f = n.files[0], d = get(); if (!f.type.startsWith('image/')) return toast('Bitte ein Bild auswählen.');
      if (d.url) URL.revokeObjectURL(d.url);
      d.file = f; d.url = ''; d.asset = null; const w = root.querySelector('[data-pic]'); w.outerHTML = photoField(pre, d); change(n);
    } else if (set(n)) change(n);
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = get();
    if (b.dataset.step) { const q = $(pre + '-qty'); d.qty = Math.min(99, Math.max(1, (parseInt(d.qty, 10) || 1) + +b.dataset.step)); q.value = d.qty; clearErr(q); change(q); }
    if ('unpic' in b.dataset) { if (d.url) URL.revokeObjectURL(d.url); d.file = d.asset = null; d.url = ''; root.querySelector('[data-pic]').outerHTML = photoField(pre, d); change(b); }
  });
  root.querySelector('details.er-more')?.addEventListener('toggle', (e) => { if (pre === 'add') more = e.target.open; });
}
/** Prüft und baut das Exemplar ohne Platz. {copy, qty} oder {errors:[[Feld, Text]]} */
export function build(d, { lang, cond }) {
  const errors = [], m = Object.fromEntries(Object.entries(d.m || {}).map(([k, v]) => [k, String(v || '').trim()])), card = d.k ? catalog.peek(d.k) : null;
  if (!d.k && !m.name && !m.orig) errors.push(['name', 'Bitte Name oder Originalname eintragen.']);
  let variant = null;
  if (d.k) { variant = d.variant || (card?.v.length === 1 ? card.v[0].id : null); if (!variant && card?.v.length > 1) errors.push(['variant', 'Bitte die Variante wählen, davon hängt der Preis ab.']); }
  const qty = Number(String(d.qty ?? 1).trim() || 1); if (!Number.isInteger(qty) || qty < 1 || qty > 99) errors.push(['qty', 'Bitte 1 bis 99.']);
  const buy = parseMoney(d.buy), own = parseMoney(d.own);
  if (Number.isNaN(buy)) errors.push(['buy', 'Das ist kein Betrag, z. B. 12,50.']);
  if (Number.isNaN(own)) errors.push(['own', 'Das ist kein Betrag, z. B. 12,50.']);
  if (d.buyDate && d.buyDate > today()) errors.push(['buydate', 'Das Datum liegt in der Zukunft.']);
  if (d.buyDate && d.buyDate < '1996-01-01') errors.push(['buydate', 'Bitte das Jahr prüfen.']);
  if (errors.length) return { errors };
  return { qty, copy: { k: d.k || null, manual: d.k ? null : m, variant, lang, cond, grade: d.by || String(d.grade || '').trim() ? { by: d.by || '', note: String(d.grade || '').trim() } : null, first: !!d.first, buy, buyDate: d.buyDate || null, note: String(d.note || '').trim(), own: own === null ? [] : [[today(), own]] } };
}
export function clearErr(n) { const f = n.closest?.('.field,.er-vars'); if (!f) return; f.querySelector('.err')?.remove(); f.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid')); f.classList.remove('bad'); }
export function showErrs(pre, errors) {
  let first = null;
  for (const [f, t] of errors) {
    const n = $(`${pre}-${f}`); if (!n) continue;
    const w = n.closest('.field,.er-vars'); clearErr(n); n.closest('details')?.setAttribute('open', '');
    const p = document.createElement('p'); p.className = 'err'; p.id = `${pre}-${f}-e`; p.innerHTML = icon('alert') + `<span>${esc(t)}</span>`;
    if (n.matches('fieldset')) { n.classList.add('bad'); n.querySelector('legend').after(p); n.querySelectorAll('input').forEach((x) => x.setAttribute('aria-describedby', p.id)); } else { w.append(p); n.setAttribute('aria-invalid', 'true'); n.setAttribute('aria-describedby', p.id); }
    first ||= n.matches('fieldset') ? n.querySelector('input') : n;
  }
  if (first) { first.focus({ preventScroll: true }); first.closest('.field,.er-vars').scrollIntoView({ block: 'center' }); }
  return first;
}
/** Kopf mit Bild, Name und aktuellem Wert */
function headOf(d, lang, cond, { change = false } = {}) {
  const x = { k: d.k, manual: d.k ? null : d.m, lang, thumb: d.url || (d.k && store.state.copies.find((c) => c.k === d.k && c.lang === lang && c.thumb)?.thumb) || null }, n = names(x), i = setInfo(x), card = d.k && catalog.peek(d.k), v = d.variant || (card?.v.length === 1 ? card.v[0].id : null);
  const own = parseMoney(d.own), c = { ...x, variant: v, cond, grade: d.by || d.grade ? {} : null, first: d.first, own: isNum(own) ? [[today(), own]] : [] }, p = value.price(c, settings());
  const why = p.status === 'none' ? { variant: 'Nach der Wahl der Variante erscheint der Preis.', first: 'Für 1. Editionen gibt es keinen passenden Marktpreis.', graded: 'Für gegradete Karten gibt es keinen passenden Marktpreis.', noprice: 'Für diese Karte ist noch kein Marktpreis bekannt.' }[p.reason] || 'Ohne eigenen Preis zählt die Karte als offen.'
    : p.status === 'substitute' ? 'Geschätzt aus einem anderen Druck, zählt nicht zum Gesamtwert.' : p.status === 'manual' ? 'Dein eigener Preis.' : `Marktpreis vom ${date(p.date)}${cond !== 'NM' && cond !== 'MT' ? `, auf ${cond} umgerechnet` : ''}.`;
  const empty_ = !d.k && !(d.m.name || d.m.orig).trim();
  return `<div class="er-chosen"><span class="er-pic1">${face(empty_ ? { manual: { name: ' ' }, lang } : x, { size: 'm', lazy: false, alt: '' })}</span><div><h2 id="add-chosen" tabindex="-1">${empty_ ? 'Neue Karte' : esc(n.main)}</h2>${n.orig ? `<p lang="${esc(n.origLang)}">${esc(n.orig)}</p>` : ''}<p class="mut sm">${langChip(lang)} ${esc(d.k ? `${i.label} · ${i.name}` : i.label)}${v && card?.v.length === 1 ? ' · ' + esc(variantLabel(d.k, v)) : ''}</p><p class="er-val">${priceTag(c, { size: 'm' })}<span class="mut sm">${why}</span></p></div>${change ? `<button type="button" class="btn quiet" id="add-other">${icon('back')}Andere Karte</button>` : ''}</div>`;
}

/* ================= Rechte Seite: Suche und Hand ================= */
function drawRight() {
  const r = $('add-right'); if (!r) return;
  const on = st.mode === 'hand' || st.item.k; $('add-form').classList.toggle('picked', !!on);
  if (!on) {
    r.innerHTML = `${targetNote()}<div class="add-idle"><h2>Karte wählen</h2><p class="mut">Hier erscheinen dann Preis und Angaben. Enter nimmt den ersten Treffer, ein weiteres Enter speichert ihn.</p></div><div id="add-recent"></div>`;
    drawRecent(); wireTarget(); return;
  }
  const hand = st.mode === 'hand';
  r.innerHTML = `<div id="add-head">${headOf(hand ? { ...st.item, k: null } : st.item, st.lang, st.cond, { change: !hand })}</div><div id="add-dup"></div>${hand ? '' : variants('add', st.item)}
    ${itemFields('add', st.item, { lang: hand ? null : st.lang, own: !hand, album: st.album, cond: st.cond })}<div id="add-fail"></div>
    <div class="er-savebar"><button class="btn" name="do" value="only" id="add-only" aria-label="Speichern und ansehen">Und ansehen</button><button class="btn primary" name="do" value="next" id="add-next">${icon('check')}Speichern</button></div><div id="add-recent"></div>`;
  // Enter in einem Feld löst den ersten Absendeknopf aus; gemeint ist „und nächste“.
  r.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input') && !e.target.matches('[type=file]')) { e.preventDefault(); save(true); } };
  if (!r.dataset.wired) { r.dataset.wired = 1; wire(r, 'add', () => st.item, live); }
  else r.querySelector('details.er-more').addEventListener('toggle', (e) => { more = e.target.open; });
  $('add-lang2')?.addEventListener('change', (e) => setLang(e.target.value));
  $('add-cond').addEventListener('change', (e) => { st.cond = e.target.value; live(); });
  $('add-album').addEventListener('change', (e) => { st.album = e.target.value; st.target = null; live(); });
  $('add-other')?.addEventListener('click', () => { st.item = { ...blank(), buyDate: st.item.buyDate }; search?.mark(null); keep(); drawRight(); search?.focus(); });
  live(); drawRecent();
}
let knownT = 0;
/** Alles, was von den Eingaben abhängt, ohne die Felder neu zu bauen */
function live() {
  if (!el || st.mode === 'foto') { if (el) keep(); return; }
  keep();
  if (!$('add-head')) return;
  const d = st.mode === 'hand' ? { ...st.item, k: null } : st.item;
  const had = document.activeElement?.id === 'add-chosen', other = document.activeElement?.id === 'add-other';
  if (st.mode === 'hand') $('add-head').innerHTML = headOf(d, st.lang, st.cond);
  else { const t = document.createElement('div'); t.innerHTML = headOf(d, st.lang, st.cond, { change: true }); $('add-head').querySelector('.er-chosen>div').replaceWith(t.querySelector('.er-chosen>div')); }
  if (had) $('add-chosen').focus({ preventScroll: true }); if (other) $('add-other')?.focus({ preventScroll: true });
  $('add-dup').innerHTML = dupNote({ ...d, lang: st.lang });
  condName('add', st.cond);
  const sel = $('add-album'), want = albumOptions().map((o) => o.join()).join('|');
  if (sel.dataset.o !== want) { sel.innerHTML = albumOptions().map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(''); sel.dataset.o = want; }
  sel.value = st.album;
  $('add-variant')?.querySelectorAll('.er-var').forEach((n) => { n.querySelector('.tag').outerHTML = marketTag(d.k, st.lang, n.querySelector('input').value, 's'); });
  placeLine();
  if (st.mode === 'hand') { clearTimeout(knownT); knownT = setTimeout(known, 350); }
}
export const condName = (pre, c) => { const n = $(pre + '-condname'), f = value.factorOf(c, settings()); if (n) n.textContent = `${CONDS.find((x) => x[0] === c)?.[1] || c}: ${Math.round(f * 1000) / 10}\u00a0% des Marktpreises`; };
let placeNo = 0;
async function placeLine() {
  const my = ++placeNo, a = albumOf(st.album), box = $('add-place'); if (!box) return;
  if (!a) { box.innerHTML = ''; return; }
  const n = Math.max(1, Math.min(99, parseInt(st.item.qty, 10) || 1)), [p] = await places(a.id, [st.mode === 'hand' ? null : st.item.k], st.target?.slot ?? 0);
  if (my !== placeNo || !box.isConnected) return;
  const text = p.slot === null ? `Kommt in „${a.name}“${st.mode === 'suche' && catalog.setOf(st.item.k)?.id === a.setId ? ' an ihren Platz im Set' : ' zu den weiteren Karten hinter dem Set'}.`
    : `Kommt in „${a.name}“, ${placeText(a, p.slot)}${n > 1 ? ' und die nächsten freien Fächer' : ''}.`;
  box.innerHTML = `<p class="sm mut er-place">${icon('album')}<span>${esc(text)}</span></p>`;
}
function targetNote() { const a = st.target && albumOf(st.target.album); return a ? note(`Die nächste Karte kommt in „${esc(a.name)}“, ${placeText(a, st.target.slot)}. <button type="button" id="add-untarget">Aufheben</button>`, { ic: 'album' }) : ''; }
function wireTarget() { $('add-untarget')?.addEventListener('click', () => { st.target = null; st.album = ''; keep(); drawRight(); search?.focus(); }); }
/** Während der Handeingabe prüfen, ob die Karte doch im Katalog steht: Dann gibt es einen Marktpreis. */
async function known() {
  const box = $('add-known'), m = st.item.m; if (!box) return;
  const key = JSON.stringify([m, st.lang]); if (box.dataset.key === key) return; box.dataset.key = key;
  let hit = null;
  if (m.no.trim() && (m.name.trim() || m.orig.trim() || m.set.trim())) {
    try { for (const nm of [m.orig, m.name].map((x) => x.trim()).filter(Boolean).concat(m.name || m.orig ? [] : [''])) { const h = (await catalog.match({ name: nm, number: m.no, setCode: m.set, lang: st.lang }, { typed: true }))[0]; if (h?.sure && !(foreign(h.k, st.lang) && !THIN.has(st.lang))) { hit = h; break; } } if (hit) await catalog.card(hit.k); } catch { hit = null; }
  }
  if (!box.isConnected || box.dataset.key !== key) return;
  box.innerHTML = hit ? note(`${foreign(hit.k, st.lang) ? 'Als anderer Druck im Katalog' : 'Diese Karte steht im Katalog'}: <b>${esc(names(hit).main)}</b>, ${esc(setInfo(hit).label)}. <button type="button" id="add-take">Aus dem Katalog nehmen</button>`, { ic: 'search' }) : '';
  $('add-take')?.addEventListener('click', () => { const old = st.item; st.mode = 'suche'; $('add-mode').querySelector('[value=suche]').checked = true; st.item = { ...old, k: hit.k, m: blank().m, variant: null }; st.q = ''; draw(); pick(hit.k); });
}
function drawRecent() {
  const box = $('add-recent'); if (!box) return;
  const list = st.recent.map((i) => store.state.copies.find((c) => c.id === i)).filter(Boolean).slice(0, 5);
  box.innerHTML = list.length ? `<div class="line between add-rhead"><h3>Zuletzt gespeichert</h3><span class="mut sm">${plural(st.count, 'Karte', 'Karten')} in dieser Sitzung</span></div><div class="rows">${list.map((c) => { const o = c; return `<a class="row" href="${esc(link('karte', o.id))}">${face(o, { size: 'xs' })}<span><span class="t">${esc(names(o).main)}</span><span class="u">${langChip(o.lang)}<span>${esc(setInfo(o).label)}</span><span>${esc(o.cond)}</span></span></span><span class="e">${priceTag({ ...o, id: '' })}</span></a>`; }).join('')}</div>` : '';
}

/* ---------- Speichern ---------- */
const lock = (on) => { busy = on; for (const n of ['add-next', 'add-only', 'add-saveall']) { const b = $(n); if (b) { if (on) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); } } };
const failBox = (i, text, extra = '') => { const b = $(i); if (b) { b.innerHTML = note(esc(text) + extra, { bad: true }); b.scrollIntoView({ block: 'center' }); } };
async function upload(d) {
  if (d.asset || !d.file) return d.asset || null;
  return (d.asset = (await platform.uploadPhoto(d.file)).id); // bleibt gemerkt: ein zweiter Versuch lädt nicht doppelt hoch
}
function remember(ids) { st.recent = [...ids].reverse().concat(st.recent).slice(0, 12); st.count += ids.length; }
const undoAdd = (ids) => async () => { await store.removeCopies(ids); if (st) { st.count = Math.max(0, st.count - ids.length); keep(); } };
/** Nach dem Speichern: Zielplatz auf das nächste freie Fach setzen */
function nextTarget() { if (!st.target) return; const a = albumOf(st.target.album), u = a && taken(a.id); let s = st.target.slot; while (a && u.has(s)) s++; st.target = a ? { album: a.id, slot: s } : null; }
async function save(next) {
  if (busy) return;
  const hand = st.mode === 'hand', it = st.item, r = build(hand ? { ...it, k: null } : it, { lang: st.lang, cond: st.cond });
  $('add-fail').innerHTML = '';
  if (r.errors) { showErrs('add', r.errors); return; }
  lock(true);
  const box = el;
  try {
    let photo = null;
    try { photo = await upload(it); } catch (e) {
      failBox('add-fail', e.message + ' Es wurde noch nichts gespeichert.', ' <button type="button" id="add-nopic">Ohne Foto speichern</button>');
      $('add-nopic')?.addEventListener('click', () => { it.file = it.asset = null; it.url = ''; save(next); });
      return;
    }
    const spots = await places(st.album, Array(r.qty).fill(r.copy.k), st.target?.slot ?? 0);
    // Kennungen bleiben bei einem zweiten Versuch gleich, damit nichts doppelt entsteht.
    it.ids = it.ids?.length === r.qty ? it.ids : spots.map(() => store.newId('c'));
    const list = spots.map((p, i) => ({ ...r.copy, ...p, id: it.ids[i], photo: i ? null : photo, created: new Date().toISOString() }));
    await store.saveCopies(list);
    if (it.url) URL.revokeObjectURL(it.url);
    remember(it.ids); nextTarget();
    const n = names(list[0]).main, keepSet = it.m.set, ids = it.ids;
    st.item = blank(); if (hand) st.item.m.set = keepSet;
    st.q = ''; keep(); dropDrafts();
    toast(`${r.qty > 1 ? r.qty + '× ' : ''}${n} gespeichert.`, { undo: undoAdd(ids) });
    if (box !== el) return;
    if (!next) { const p = spots[0]; return go(p.slot !== null && albumOf(p.album) ? link('album', p.album, Math.floor(p.slot / albumOf(p.album).per) + 1) : r.qty > 1 ? link('karten') : link('karte', ids[0]), { replace: true }); }
    if (location.hash !== '#neu') go('#neu', { replace: true });
    if (hand) { for (const [f, v] of [['name', ''], ['orig', ''], ['no', ''], ['own', '']]) { const x = $('add-' + f); if (x) x.value = v; } $('add-known').innerHTML = ''; const w = el.querySelector('.add-l [data-pic]'); if (w) w.outerHTML = photoField('add', st.item); drawRight(); scrollTo(0, 0); $('add-name').focus(); }
    else { drawRight(); scrollTo(0, 0); search.clear(); search.focus(); insert(el.querySelector('#add-recent .row .face')); }
  } catch (e) {
    if (box === el) failBox('add-fail', `${e.message} Deine Eingaben stehen noch hier.`);
    else toast(e.message);
  } finally { lock(false); if (el === box && st.mode !== 'foto') live(); }
}

/* ---------- Bildschirmtastatur ohne bekannte Höhe ---------- */
// Eingebettet auf dem iPhone meldet der Browser die Tastatur nicht. Dann rückt das Feld nach oben, damit es und die Treffer darunter sichtbar bleiben.
const full = new Map(), high = () => Math.round(window.visualViewport?.height || innerHeight), tall = () => { const h = Math.max(full.get(innerWidth) || 0, high()); full.set(innerWidth, h); return h; };
if (typeof document !== 'undefined') {
  tall(); addEventListener('resize', tall);
  document.addEventListener('focusin', (e) => {
    const n = e.target, find = n.matches?.('#add-q'); if (!n.matches?.('input:not([type=checkbox],[type=radio],[type=file]),textarea') || !n.closest('.add,#wf,#bf,#ed-form') || !matchMedia('(pointer:coarse)').matches) return;
    setTimeout(() => { if (document.activeElement !== n) return; const known = high() < tall() * .85; if (find || !known && n.getBoundingClientRect().bottom > innerHeight * .45) (n.closest('.field') || n).scrollIntoView({ block: 'start' }); }, 320);
  });
}

/* ================= Foto ================= */
const rowId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function addShots(files) {
  const ok = [], bad = [];
  for (const f of files) (f.type.startsWith('image/') && f.size < MAX_FILE ? ok : bad).push(f);
  const free = MAX_QUEUE - photos.filter((p) => p.state !== 'done').length;
  for (const f of ok.slice(0, Math.max(0, free))) photos.push({ id: rowId(), no: ++st.shots, file: f, url: URL.createObjectURL(f), state: 'new', msg: '' });
  if (bad.length) toast(`${plural(bad.length, 'Datei', 'Dateien')} ausgelassen: kein Bild oder zu groß.`);
  else if (ok.length > free) toast(`Höchstens ${MAX_QUEUE} Fotos auf einmal. Die übrigen bitte danach.`);
  keep(); drawShots();
}
function drawPhoto() {
  $('add-body').innerHTML = `<div class="spread add photo" id="add-photo"><section class="page add-l" aria-label="Fotos"><div class="stack" id="add-shots"></div></section>
    <section class="page add-r" aria-label="Erkannte Karten"><div class="stack" id="add-rows"></div></section></div>`;
  const s = $('add-shots');
  s.addEventListener('change', (e) => { if (e.target.type === 'file') { addShots(e.target.files); e.target.value = ''; } });
  s.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'add-go') recognize();
    if (b.id === 'add-stop') run?.abort();
    if (b.dataset.drop) { const p = photos.find((x) => x.id === b.dataset.drop); if (p) { URL.revokeObjectURL(p.url); photos = photos.filter((x) => x !== p); drawShots(); drawRows(); $('add-cam')?.focus(); } }
    if (b.dataset.big) { const p = photos.find((x) => x.id === b.dataset.big); if (p) sheet({ title: `Foto ${p.no}`, cls: 'wide', body: `<img class="er-bigshot" src="${esc(p.url)}" alt="Foto ${p.no}">` }); }
    if (b.dataset.hand !== undefined) { st.mode = 'hand'; $('add-mode').querySelector('[value=hand]').checked = true; keep(); draw(); }
  });
  wireRows($('add-rows'));
  drawShots(); drawRows();
}
const STATE = { new: '', wait: 'wartet', busy: 'wird gelesen …', done: '', error: '' };
function drawShots() {
  const s = $('add-shots'); if (!s) return;
  const open = photos.filter((p) => p.state === 'new' || p.state === 'error'), running = !!run, focus = document.activeElement?.id;
  const thumbs = photos.length ? `<ul class="er-shots">${photos.map((p) => `<li class="er-${p.state}"><button type="button" class="er-shot" data-big="${p.id}" aria-label="Foto ${p.no} groß zeigen"><img src="${esc(p.url)}" alt=""></button><span class="cap"><b>Foto ${p.no}</b>${p.state === 'done' ? `<span class="sm">${icon('check')}${plural(p.n || 0, 'Karte', 'Karten')}</span>` : p.state === 'error' ? `<span class="sm err">${esc(p.msg)}</span>` : STATE[p.state] ? `<span class="sm mut">${STATE[p.state]}</span>` : ''}</span>${p.state !== 'busy' && p.state !== 'wait' ? `<button type="button" class="icb" data-drop="${p.id}" aria-label="Foto ${p.no} entfernen">${icon('x')}</button>` : '<span class="er-spin" aria-hidden="true"></span>'}</li>`).join('')}</ul>` : '';
  const pickers = `<div class="er-picks"><label class="btn ${photos.length ? '' : 'primary'}">${icon('camera')}Aufnehmen<input type="file" class="sr" id="add-cam" accept="image/*" capture="environment"></label><label class="btn">${icon('image')}Bilder wählen<input type="file" class="sr" id="add-pick" accept="image/*" multiple></label></div>`;
  if (canRead === false && !photos.length && !st.rows.length) {
    s.innerHTML = `<div class="er-drop">${icon('camera')}<h2>Hier geht es nur ohne Foto</h2><p class="mut">Die Erkennung läuft nur in der App bei Claude und braucht deine Zustimmung. Suche und Handeingabe gehen immer.</p><button type="button" class="btn primary" data-hand>${icon('edit')}Von Hand eintragen</button></div>`;
    return;
  }
  s.innerHTML = `${photos.length ? '<h2>Fotos</h2>' + thumbs : `<div class="er-drop">${icon('camera')}<h2>Bis zu neun Karten je Foto</h2><p class="mut">Gerade von oben, ohne Spiegelung. Die Nummer unten auf der Karte muss lesbar sein.</p>${pickers}<p class="mut sm on-pc">Oder Bilder hierher ziehen oder einfügen.</p></div>`}
    ${canRead === false && photos.length ? note('Die Fotoerkennung ist hier nicht verfügbar. Bitte suche die Karten oder trage sie von Hand ein.', { bad: true }) : ''}
    ${running ? `<div class="line between"><p role="status">Claude liest die Karten. Das kann je Foto eine Minute dauern.</p><button type="button" class="btn" id="add-stop">${icon('x')}Abbrechen</button></div>`
    : open.length ? `${note('Die Fotos gehen zum Lesen an Claude und zählen zu deinem Kontingent. Gespeichert werden sie nicht.', { ic: 'upload' })}<button type="button" class="btn primary wide" id="add-go"${canRead ? '' : ' disabled'}>${icon('search')}${canRead === null ? 'Wird vorbereitet …' : plural(open.length, 'Foto', 'Fotos') + ' an Claude senden'}</button>` : ''}
    ${photos.length && !running ? `<div class="er-morepics"><p class="sm mut">Weitere Fotos</p>${pickers}</div>` : ''}
    ${!photos.length ? '<p class="mut sm">Die Fotos gehen zum Lesen an Claude und werden nicht gespeichert. Du prüfst jede Karte, bevor sie dazukommt.</p>' : ''}`;
  if (focus && s.contains($(focus))) $(focus).focus({ preventScroll: true });
}
async function recognize() {
  if (run || !canRead) return;
  const list = photos.filter((p) => p.state === 'new' || p.state === 'error'); if (!list.length) return;
  const ctl = run = new AbortController(); list.forEach((p) => { p.state = 'wait'; p.msg = ''; }); drawShots(); $('add-stop')?.focus();
  let found = 0, stop = '';
  for (const p of list) { // ein Aufruf je Foto: Fehler betreffen nur dieses, und die Karten bleiben zuordenbar
    if (ctl.signal.aborted || stop) { p.state = 'new'; continue; }
    p.state = 'busy'; drawShots();
    try {
      const cards = await Promise.race([platform.recognize([p.file], { signal: ctl.signal }), new Promise((_, no) => ctl.signal.addEventListener('abort', () => no(Object.assign(new Error(''), { code: 'cancelled' })), { once: true }))]);
      const rows = []; for (const c of cards) rows.push(await toRow(c, p));
      if (ctl.signal.aborted) throw Object.assign(new Error(''), { code: 'cancelled' });
      if (!rows.length) { p.state = 'error'; p.msg = 'Keine Karte erkannt. Näher heran oder ohne Spiegelung versuchen.'; continue; }
      p.state = 'done'; p.n = rows.length; found += rows.length; st.rows.push(...rows); keep(); drawRows();
    } catch (e) {
      if (e.code === 'cancelled') p.state = 'new';
      else { p.state = 'error'; p.msg = e.message || 'Hat nicht geklappt.'; if (['rate_limited', 'not_granted', 'sampling_disabled', 'session_expired', 'images_unavailable'].includes(e.code)) stop = p.msg; }
    }
  }
  if (run === ctl) run = null;
  if (!st || !el) return;
  keep(); drawShots();
  if (found && $('add-rows')) { if (matchMedia('(max-width:860px)').matches) $('add-rows').scrollIntoView({ block: 'start' }); $('add-rowhead')?.focus({ preventScroll: true }); }
}
async function toRow(c, p) {
  let h = []; let failed = false;
  try { h = await catalog.match(c); await catalog.ensure(h.slice(0, 6).map((x) => x.k)); } catch { failed = true; }
  const top = h[0]?.sure ? h[0] : null, eastern = /[\u3040-\u9fff\uac00-\ud7af]/.test(c.name);
  const row = { ...blank(), id: rowId(), p: p?.id || '', pn: p?.no || 0, read: c, cands: h.slice(0, 6).map((x) => x.k), k: h[0]?.k || null, lang: c.lang || '', cond: null, on: false, ok: false, soft: [] };
  row.m = { name: eastern ? '' : c.name, orig: eastern ? c.name : '', set: c.setCode, no: c.number };
  if (failed) row.soft.push('Der Katalog war nicht erreichbar');
  if (h[0] && c.lang && foreign(h[0].k, c.lang)) row.soft.push('Nur ein anderer Druck im Katalog'); else if (!top) row.soft.push(h.length ? 'Karte ist nicht eindeutig' : 'Nicht im Katalog gefunden');
  const card = row.k && catalog.peek(row.k);
  if (card?.v.length > 1 && c.variant) { const fit = card.v.filter((v) => v.t === c.variant && !v.s); if (fit.length === 1) { row.variant = fit[0].id; row.soft.push('Variante vom Foto geschätzt'); } }
  const g = /\b(PSA|BGS|CGC|SGC|PCA|AP|TAG)\s*(\d{1,2}(?:[.,]5)?)?/i.exec(c.notes); if (g) { row.by = g[1].toUpperCase(); row.grade = g[2] || ''; row.soft.push('Grading prüfen'); }
  if (/1\.\s*(edition|auflage)|1st/i.test(c.notes)) { row.first = true; row.soft.push('1. Edition prüfen'); }
  if (row.lang && owned(row).same.length) row.soft.push('Schon vorhanden, weiteres Exemplar?');
  row.on = !row.soft.length && !hard(row).length;
  return row;
}
/** Was fehlt, um die Karte überhaupt speichern zu können */
function hard(r) {
  const out = [], card = r.k && catalog.peek(r.k);
  if (!r.k && !r.m.name.trim() && !r.m.orig.trim()) out.push('Karte wählen');
  if (!r.lang) out.push('Sprache wählen');
  if (r.k && !card) out.push('Kartendaten nicht geladen, bitte neu laden');
  if (card?.v.length > 1 && !r.variant) out.push('Variante wählen');
  return out;
}
const rowCond = (r) => r.cond || st.cond, rowAlbum = (r) => r.album ?? st.album;
const touched = (r) => { r.ok = true; r.soft = []; r.on = !hard(r).length; };
function rowHTML(r) {
  const h = hard(r), card = r.k && catalog.peek(r.k), x = { k: r.k, manual: r.k ? null : r.m, lang: r.lang || 'de', thumb: r.url || null }, n = names(x), i = setInfo(x), have = owned({ ...r, lang: r.lang }).same.length;
  const kind = h.length ? 'miss' : r.soft.length && !r.ok ? 'check' : 'good', c = r.read, seen = c && [c.name, c.setCode, c.number].filter(Boolean).join(' ');
  const b = r.k || r.m.name || r.m.orig, l = card && variantLabels(card);
  const v = r.variant || (card?.v.length === 1 ? card.v[0].id : null);
  const p = priceTag({ ...x, variant: v, cond: rowCond(r), grade: r.by || r.grade ? {} : null, first: r.first, own: isNum(parseMoney(r.own)) ? [[today(), parseMoney(r.own)]] : [] });
  return `<li class="er-prow k-${kind}" data-r="${r.id}"><label class="er-tick"><input type="checkbox" id="${r.id}-on"${r.on ? ' checked' : ''}${h.length ? ' disabled' : ''}><span class="sr">${esc(b ? n.main : 'Karte')} übernehmen</span></label>
    <button type="button" class="er-who" data-card>${face(b ? x : { manual: { name: '?' }, lang: 'de' }, { size: 's', alt: '' })}<span><span class="t">${b ? esc(n.main) : 'Karte wählen'}</span>${n.orig && b ? `<span class="o" lang="${esc(n.origLang)}">${esc(n.orig)}</span>` : ''}<span class="u">${b ? esc(r.k ? i.label : [i.label, 'ohne Katalog'].filter(Boolean).join(' · ')) : ''}</span></span><span class="e">${b ? p : ''}<span class="sm er-chg">Ändern</span></span></button>
    <p class="er-flag">${kind === 'good' ? `${icon('check')}<span>${r.ok ? 'Von dir geprüft' : 'Sicher erkannt'}</span>` : `${icon('alert')}<span>${esc([...h, ...(r.ok ? [] : r.soft)].join(' · '))}</span>`}${have && (r.ok || !r.soft.some((x) => x.startsWith('Schon'))) ? `<span class="chip">${icon('stack')}schon ${have}× da</span>` : ''}</p>
    ${seen && (kind !== 'good' || !r.k) ? `<p class="er-seen sm mut">Gelesen: <span${c.lang ? ` lang="${esc(c.lang)}"` : ''}>${esc(seen)}</span>${c.notes ? ` · ${esc(c.notes)}` : ''}</p>` : ''}
    <div class="er-sel3">${mini(r, 'lang', 'Sprache', [...(r.lang ? [] : [['', 'Sprache?']]), ...LANG_LIST.map((q) => [q, LANGS[q][0]])], r.lang, !r.lang)}${card?.v.length > 1 ? mini(r, 'variant', 'Variante', [...(r.variant ? [] : [['', 'Variante?']]), ...card.v.map((q) => [q.id, l.get(q.id)])], r.variant || '', !r.variant) : ''}${mini(r, 'cond', 'Zustand', CONDS.map(([q]) => [q, q]), rowCond(r))}<button type="button" class="btn quiet" data-edit aria-label="Weitere Angaben zu ${esc(b ? n.main : 'dieser Karte')}">${icon('edit')}${r.qty > 1 ? `${esc(r.qty)}×` : 'Mehr'}</button></div></li>`;
}
const mini = (r, f, label, opts, v, bad) => `<span class="field er-mini f-${f}"><span class="box sel"><select id="${r.id}-${f}" data-rf="${f}" aria-label="${label}"${bad ? ' aria-invalid="true"' : ''}>${opts.map(([a, t]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${icon('down')}</span></span>`;
function drawRows() {
  const box = $('add-rows'); if (!box) return;
  const page = box.closest('.page'), rows = st.rows; page.classList.toggle('idle', !rows.length);
  if (!rows.length) { box.innerHTML = `<div class="add-idle"><h2>Karten prüfen</h2><p class="mut">Sicher erkannte Karten sind hier schon angehakt. Unsichere bleiben offen, bis du sie bestätigst.</p></div><div id="add-recent"></div>`; drawRecent(); return; }
  const focus = document.activeElement?.id, groups = new Map(); for (const r of rows) { if (!groups.has(r.pn)) groups.set(r.pn, []); groups.get(r.pn).push(r); }
  const open = rows.filter((r) => !r.on).length;
  box.innerHTML = `<div class="line between"><h2 id="add-rowhead" tabindex="-1">${plural(rows.length, 'Karte', 'Karten')} prüfen</h2><p class="sm mut">${open ? `${open} noch offen` : 'alle ausgewählt'}</p></div>
    <div class="fields er-two forall">${field({ id: 'all-cond', label: 'Zustand für alle', type: 'select', value: st.cond, options: CONDS.map(([c, t]) => [c, `${c} · ${t}`]) })}${field({ id: 'all-album', label: 'Ordner für alle', type: 'select', value: st.album, options: albumOptions() })}</div>
    ${[...groups].map(([no, list]) => { const p = photos.find((q) => q.id === list[0].p); return `<section class="er-pgroup"><div class="line er-pghead">${p ? `<button type="button" class="er-shot sm" data-big="${p.id}" aria-label="Foto ${no} groß zeigen"><img src="${esc(p.url)}" alt=""></button>` : ''}<h3>${no ? 'Foto ' + no : 'Ergänzt'}</h3>${p ? '<span class="mut sm">antippen zum Vergleichen</span>' : no ? '<span class="mut sm">Bild nach dem Neuladen nicht mehr da</span>' : ''}</div><ol class="er-prows">${list.map(rowHTML).join('')}</ol></section>`; }).join('')}
    <div class="acts"><button type="button" class="btn" id="add-row">${icon('plus')}Fehlende Karte ergänzen</button><button type="button" class="btn quiet" id="add-clear">Liste verwerfen</button></div><div id="add-fail"></div>
    <div class="er-savebar"><button type="button" class="btn primary wide" id="add-saveall"></button></div>`;
  saveLabel(); if (busy) lock(true);
  if (focus && box.contains($(focus))) $(focus).focus({ preventScroll: true });
}
function saveLabel() { const b = $('add-saveall'); if (!b) return; const n = st.rows.filter((r) => r.on).reduce((a, r) => a + (parseInt(r.qty, 10) || 1), 0); b.innerHTML = icon('check') + (n ? `${plural(n, 'Karte', 'Karten')} speichern` : 'Noch keine Karte ausgewählt'); b.disabled = !n; }
function wireRows(box) {
  const rowOf = (n) => st.rows.find((r) => r.id === n.closest('[data-r]')?.dataset.r);
  box.addEventListener('change', (e) => {
    const n = e.target, r = rowOf(n);
    if (n.id === 'all-cond') { st.cond = n.value; keep(); return drawRows(); }
    if (n.id === 'all-album') { st.album = n.value; st.target = null; return keep(); }
    if (!r) return;
    if (n.type === 'checkbox') { r.on = n.checked; if (r.on) r.ok = true; }
    else if (n.dataset.rf === 'cond') r.cond = n.value;
    else { r[n.dataset.rf] = n.value || null; touched(r); }
    keep(); drawRows();
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const r = rowOf(b);
    if (b.dataset.big) { const p = photos.find((x) => x.id === b.dataset.big); if (p) sheet({ title: `Foto ${p.no}`, cls: 'wide', body: `<img class="er-bigshot" src="${esc(p.url)}" alt="Foto ${p.no}">` }); }
    else if (b.id === 'add-saveall') saveRows();
    else if (b.id === 'add-clear') { if (await confirm('Alle Karten dieser Liste gehen verloren. Bereits gespeicherte bleiben.', { title: 'Liste verwerfen?', ok: 'Verwerfen', danger: true })) { st.rows = []; clearShots(); keep(); drawShots(); drawRows(); } }
    else if (b.id === 'add-row') {
      const x = { ...blank(), id: rowId(), p: '', pn: 0, read: null, cands: [], lang: st.lang, cond: null, on: false, ok: true, soft: [] };
      if (await chooseFor(x)) { st.rows.push(x); touched(x); keep(); drawRows(); if (!x.k) editRow(x); }
    } else if (r && 'card' in b.dataset) { if (await chooseFor(r)) { touched(r); keep(); drawRows(); if (!r.k) editRow(r); } } else if (r && 'edit' in b.dataset) editRow(r);
  });
}
async function chooseFor(r) {
  const x = await pickCard({ lang: r.lang || st.lang, cands: r.cands, title: 'Welche Karte ist es?' }); if (!x) return false;
  if (x.k) { if (r.k !== x.k) { r.k = x.k; r.variant = null; } await catalog.card(x.k).catch(() => null); const s = catalog.setOf(x.k); r.lang = !THIN.has(x.lang) && foreign(x.k, x.lang) ? REGION_LANG[s?.region] || s?.langs?.[0] || x.lang : x.lang; } else { r.k = null; r.variant = null; r.lang = x.lang; if (x.text && !r.m.name && !r.m.orig) r.m.name = x.text; }
  return true;
}
function editRow(r) {
  const d = sheetItem = { ...r, m: { ...r.m } }; let cond = rowCond(r), lang = r.lang || st.lang, album = rowAlbum(r);
  const s = sheet({
    title: d.k ? 'Angaben zur Karte' : 'Karte von Hand', cls: 'wide', body: '<form class="stack" id="ed-form" novalidate></form>', onClose: () => { sheetItem = null; },
    actions: [{ label: 'Aus der Liste nehmen', kind: 'quiet', onClick() { st.rows = st.rows.filter((x) => x !== r); keep(); drawRows(); } }, { label: 'Übernehmen', kind: 'primary', onClick() { return done(); } }],
  });
  const done = () => { const b = build(d, { lang, cond }); if (b.errors) { showErrs('ed', b.errors); return false; } Object.assign(r, d, { lang, cond: cond === st.cond ? null : cond, album: album === st.album ? undefined : album }); touched(r); keep(); drawRows(); return true; };
  $('ed-form').innerHTML = `${d.k ? `<p><b>${esc(names({ k: d.k, lang }).main)}</b> <span class="mut">${esc(setInfo(d).label)}</span></p>` : handFields('ed', d)}${variants('ed', { ...d, lang })}${itemFields('ed', d, { lang, own: true, album, cond })}`;
  condName('ed', cond); wire($('ed-form'), 'ed', () => d, () => {});
  $('ed-cond').addEventListener('change', (e) => { cond = e.target.value; condName('ed', cond); });
  $('ed-lang2').addEventListener('change', (e) => { lang = e.target.value; }); $('ed-album').addEventListener('change', (e) => { album = e.target.value; });
  $('ed-form').addEventListener('submit', (e) => { e.preventDefault(); if (done()) s.close(); });
}
function clearShots() { photos.forEach((p) => URL.revokeObjectURL(p.url)); photos = []; }
async function saveRows() {
  if (busy) return;
  const rows = st.rows.filter((r) => r.on), built = [];
  $('add-fail').innerHTML = '';
  for (const r of rows) { const b = build(r, { lang: r.lang, cond: rowCond(r) }); if (b.errors) { failBox('add-fail', `${names({ k: r.k, manual: r.k ? null : r.m }).main}: ${b.errors[0][1]}`); return; } built.push([r, b]); }
  if (!built.length) return;
  lock(true); const box = el;
  try {
    const list = [], used = new Map();
    for (const [r, b] of built) {
      let photo = null;
      try { photo = await upload(r); } catch (e) { failBox('add-fail', `${names({ k: r.k, manual: r.k ? null : r.m }).main}: ${e.message} Entferne das Einzelfoto unter „Mehr“ oder versuche es erneut. Es wurde noch nichts gespeichert.`); return; }
      const a = albumOf(rowAlbum(r)) ? rowAlbum(r) : ''; if (a && !used.has(a)) used.set(a, taken(a));
      const spots = await places(a, Array(b.qty).fill(b.copy.k), st.target?.album === a ? st.target.slot : 0, used.get(a));
      r.ids = r.ids?.length === b.qty ? r.ids : spots.map(() => store.newId('c'));
      spots.forEach((p, i) => list.push({ ...b.copy, ...p, id: r.ids[i], photo: i ? null : photo, created: new Date().toISOString() }));
    }
    const finish = (ids) => { const ok = new Set(ids), gone = built.filter(([r]) => r.ids.every((i) => ok.has(i))).map(([r]) => r); st.rows = st.rows.filter((r) => !gone.includes(r)); remember(ids); nextTarget(); photos = photos.filter((p) => { const stay = p.state !== 'done' || st.rows.some((r) => r.p === p.id); if (!stay) URL.revokeObjectURL(p.url); return stay; }); keep(); };
    try { await store.saveCopies(list); } catch (e) {
      if (e.saved?.length) finish(e.saved);
      if (box === el) { drawShots(); drawRows(); failBox('add-fail', `${e.message} Nicht gespeicherte Karten stehen noch in der Liste.`); } else toast(e.message);
      return;
    }
    const ids = list.map((c) => c.id); finish(ids); dropDrafts();
    toast(`${plural(ids.length, 'Karte', 'Karten')} gespeichert.${st.rows.length ? ` ${st.rows.length} noch offen.` : ''}`, { undo: undoAdd(ids) });
    if (box === el) { drawShots(); drawRows(); if (!st.rows.length) scrollTo(0, 0); }
  } catch (e) { if (box === el) failBox('add-fail', e.message); } finally { lock(false); if (el === box) saveLabel(); }
}
