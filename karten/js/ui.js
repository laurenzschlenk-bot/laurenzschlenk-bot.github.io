// Gemeinsame Bauteile. Übersicht: docs/06-komponenten.md
import { psa } from './market.js';
import * as store from './store.js';
import * as value from './value.js';
import * as catalog from './catalog.js';
import * as platform from './platform.js';

/* ---------- Text und Zahlen ---------- */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

const settings = () => store.state?.settings || {};
export const isHidden = () => !!settings().hidden;
export const reduced = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

const num = (min, max = min) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: min, maximumFractionDigits: max });
const F0 = num(0), F1 = num(1), F2 = num(2);
const isNum = n => typeof n === 'number' && Number.isFinite(n);
const minus = s => s.replace('-', '−');
/** Betrag. Verdeckt sich selbst, wenn Beträge ausgeblendet sind. o: {round, sign, always} */
export function eur(n, o = {}) {
  if (!isNum(n)) return '–';
  if (isHidden() && !o.always) return '•••\u00a0€';
  const r = o.round ? Math.round(n) : Math.round(n * 100) / 100;
  return (o.sign && r > 0 ? '+' : '') + minus((o.round ? F0 : F2).format(r === 0 ? 0 : r)) + '\u00a0€';
}
/** Prozentpunkte: 12.5 ergibt „+12,5 %" */
export function pct(n, o = {}) {
  if (!isNum(n)) return '–';
  const r = Math.round(n * 10) / 10;
  return (o.sign === false || r <= 0 ? '' : '+') + minus((Math.abs(r) >= 1000 ? F0 : F1).format(r === 0 ? 0 : r)) + '\u00a0%';
}
/** „JJJJ-MM-TT" als lokales Datum. style: 'num' 26.12.2026 | 'short' 26. Dez. | 'long' 26. Dezember 2026 */
export function date(iso, style = 'num') {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || '');
  if (!m) return '–';
  if (style === 'num') return `${m[3]}.${m[2]}.${m[1]}`;
  return new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString('de-DE', style === 'short' ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'long', year: 'numeric' });
}
export function today() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const plural = (n, one, many) => `${F0.format(n)} ${n === 1 ? one : many}`;

/* ---------- Verweise: Hashes erlauben keine Punkte, Kartenschlüssel enthalten welche ---------- */
export const seg = s => String(s).replace(/\./g, '_-_');
export const unseg = s => String(s).replace(/_-_/g, '.');
/** link('karte', id) → "#karte--c_ab12"; link('neu', k) kodiert Punkte */
export const link = (name, ...args) => '#' + [name, ...args.filter(a => a != null && a !== '').map(seg)].join('--');

/* Suchtext, den „Karten" beim Öffnen übernimmt */
let q = '';
export const query = () => q;
export const setQuery = s => { q = String(s || ''); };

/* ---------- Symbole: Pixelbilder im Raster 11 × 11, „|" trennt Zeilen ---------- */
const I = {
  chart: '...........|.........##|.........##|......##.##|......##.##|......##.##|...##.##.##|...##.##.##|##.##.##.##|##.##.##.##|##.##.##.##',
  album: '.####......|######.....|###########|#.........#|#.........#|#.........#|#.........#|#.........#|#.........#|###########',
  cards: '...########|...#......#|####......#|#..#......#|#..#......#|#..#......#|#..#......#|#..########|#......#...|#......#...|########...',
  plus: '....###....|....###....|....###....|....###....|###########|###########|###########|....###....|....###....|....###....|....###....',
  more: '###########|###########|...........|...........|###########|###########|...........|...........|###########|###########',
  search: '..####.....|.######....|##....##...|##....##...|##....##...|##....##...|.######....|..######...|......###..|.......###.|........##.',
  eye: '...........|...#####...|..#.....#..|.#..###..#.|#..#####..#|#..#####..#|.#..###..#.|..#.....#..|...#####...',
  eyeoff: '#..........|.#.#####...|..#.....#..|.#.#.##..#.|#..##.##..#|#..###.#..#|.#..###.#.#|..#.....#..|...#####.#.|..........#',
  sun: '.....#.....|.#...#...#.|..#.....#..|....###....|...#####...|##.#####.##|...#####...|....###....|..#.....#..|.#...#...#.|.....#.....',
  moon: '...####....|..###......|.###.......|.###.......|####.......|####.......|####......#|.####....##|.#########.|..#######..|....###....',
  star: '.....#.....|.....#.....|....###....|....###....|###########|.#########.|..#######..|..#######..|.####.####.|.##.....##.|.#.......#.',
  sale: '.....######|....#.....#|...#...##.#|..#....##.#|.#........#|#.........#|#........#.|.#......#..|..#....#...|...#..#....|....##.....',
  gear: '....###....|.##.###.##.|.#########.|..###.###..|####...####|###.....###|####...####|..###.###..|.#########.|.##.###.##.|....###....',
  edit: '........##.|.......####|......####.|.....#.##..|....#...#..|...#...#...|..#...#....|.#...#.....|.#..#......|####.......|##.........',
  trash: '....###....|###########|...........|.#########.|.#.#.#.#.#.|.#.#.#.#.#.|.#.#.#.#.#.|.#.#.#.#.#.|.#.#.#.#.#.|.#########.|.#########.',
  clock: '...#####...|..#.....#..|.#...#...#.|#....#....#|#....#....#|#....###..#|#.........#|#.........#|.#.......#.|..#.....#..|...#####...',
  check: '...........|..........#|.........##|........###|.......###.|#.....###..|##...###...|###.###....|.#####.....|..###......|...#.......',
  x: '##.......##|###.....###|.###...###.|..###.###..|...#####...|....###....|...#####...|..###.###..|.###...###.|###.....###|##.......##',
  left: '.......##..|......###..|.....####..|....#####..|...######..|..#######..|...######..|....#####..|.....####..|......###..|.......##..',
  right: '..##.......|..###......|..####.....|..#####....|..######...|..#######..|..######...|..#####....|..####.....|..###......|..##.......',
  down: '...........|...........|###########|###########|.#########.|..#######..|...#####...|....###....|.....#.....',
  up: '...........|...........|.....#.....|....###....|...#####...|..#######..|.#########.|###########|###########',
  back: '...#.......|..##.......|.###.......|#########..|##########.|.###....###|..##.....##|...#.....##|........###|...#######.|...######..',
  camera: '...........|...####....|..######...|###########|#.........#|#...###...#|#..#...#..#|#..#...#..#|#..#...#..#|#...###...#|###########',
  image: '###########|#.........#|#.##......#|#.##...#..#|#.....###.#|#..#.######|#.#########|###########|###########',
  upload: '.....#.....|....###....|...#####...|..#######..|....###....|....###....|....###....|....###....|##.......##|##.......##|###########',
  download: '....###....|....###....|....###....|....###....|..#######..|...#####...|....###....|.....#.....|##.......##|##.......##|###########',
  cloud: '...........|....###....|...#...##..|..#......#.|.#.......##|#......#..#|#..#..#...#|#...##....#|.#########.',
  cloudwait: '...........|....###....|...#...##..|..#......#.|.#.......##|#.........#|#.#..#..#.#|#.........#|.#########.',
  offline: '#..........|.#..###....|..##...##..|..##.....#.|.#..#....##|#....#....#|#.....#...#|#......#..#|.#######.#.|.........#.|..........#',
  device: '..#######..|..#.....#..|..#.....#..|..#.....#..|..#.....#..|..#.....#..|..#.....#..|..#######..|..###.###..|..#######..',
  alert: '.....#.....|....###....|....###....|...##.##...|...##.##...|..###.###..|..###.###..|.#########.|.####.####.|###########',
  undo: '...#.......|..##.......|.########..|##########.|.########..|..##....##.|...#....##.|.......###.|..#######..|..######...',
  filter: '...........|###########|###########|.#########.|..#######..|...#####...|....###....|....###....|....###....|....##.....|....#......',
  sort: '...#...###.|..###..###.|.#####.###.|...#...###.|...#...###.|...#...###.|...#...###.|...#..#####|...#...###.|...#....#..',
  info: '...#####...|..#.....#..|.#...#...#.|#.........#|#...##....#|#....#....#|#....#....#|#...###...#|.#.......#.|..#.....#..|...#####...',
  move: '.......#...|.......##..|##########.|###########|.......##..|...#...#...|..##.......|###########|.##########|..##.......|...#.......',
  copy: '########...|#......#...|#......#...|#..########|#..#......#|#..#......#|#..#......#|####......#|...#......#|...#......#|...########',
  refresh: '...####...#|..######.##|.##....####|##.....####|##....#####|...........|#####....##|####.....##|####....##.|##.######..|#...####...',
  theme: '...#####...|..#...###..|.#....####.|#.....#####|#.....#####|#.....#####|#.....#####|#.....#####|.#....####.|..#...###..|...#####...',
  stack: '.....#.....|...#####...|.#########.|###########|.#########.|#..#####..#|.##..#..##.|#..##.##..#|.##..#..##.|...##.##...|.....#.....'
};
const shapes = new Map();
function shape(name) { // zusammenhängende Pixel einer Zeile werden ein Rechteck, alles in einem Pfad
  if (!I[name]) name = 'info';
  if (!shapes.has(name)) { const rows = I[name].split('|'), top = Math.floor((11 - rows.length) / 2); let d = ''; rows.forEach((r, y) => { for (const m of r.matchAll(/#+/g)) d += `M${m.index} ${y + top}h${m[0].length}v1h-${m[0].length}z`; }); shapes.set(name, d); }
  return shapes.get(name);
}
export const icon = (name, label) => `<svg class="i" viewBox="0 0 11 11" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><path d="${shape(name)}"/></svg>`;

/* ---------- Sprachen und Namen ---------- */
export const LANGS = { de: ['DE', 'Deutsch'], en: ['EN', 'Englisch'], ja: ['JA', 'Japanisch'], ko: ['KO', 'Koreanisch'], 'zh-Hans': ['ZH-S', 'Chinesisch, vereinfacht'], 'zh-Hant': ['ZH-T', 'Chinesisch, traditionell'] };
export const langName = l => LANGS[l]?.[1] || String(l || '');
export const langChip = l => l ? `<span class="lang" title="${esc(langName(l))}"><span aria-hidden="true">${esc(LANGS[l]?.[0] || l)}</span><span class="sr">${esc(langName(l))}</span></span>` : '';

const REGION = { JP: 'ja', KR: 'ko', CN: 'zh-Hans', TW: 'zh-Hant' };
const peek = k => { try { return k ? catalog.peek(k) : null; } catch { return null; } };
const cardOf = x => !x ? null : x.n ? x : peek(x.k);
const same = (a, b) => a.toLowerCase().replace(/[-\s]/g, '') === b.toLowerCase().replace(/[-\s]/g, ''); // „Mew-ex“ und „Mew ex“ sind derselbe Name
/** {main, orig, en, origLang} für Exemplar, Wunsch, Katalogkarte, Verkauf oder Suchtreffer */
export function names(x) {
  if (x?.copy) x = x.copy;
  if (!x) return { main: 'Unbekannte Karte', orig: '', en: '', origLang: '' };
  if (x.manual) return { main: x.manual.name || x.manual.orig || 'Ohne Namen', orig: x.manual.orig && x.manual.orig !== x.manual.name ? x.manual.orig : '', en: '', origLang: x.lang || '' };
  const c = cardOf(x), region = String(x.k || c?.k || '').split('.')[0];
  if (!c) {
    const main = x.de || x.en || x.orig;
    return { main: main || (x.k ? 'Karte ' + x.k.split('.').slice(1).join(' ') : 'Unbekannte Karte'), orig: x.orig && x.orig !== main ? x.orig : '', en: x.en && x.en !== main ? x.en : '', origLang: x.orig && x.orig !== x.en ? REGION[region] || '' : 'en' };
  }
  const n = c.n || {}, main = n.de || n.en || Object.values(n)[0] || 'Ohne Namen';
  let l = x.lang && n[x.lang] ? x.lang : REGION[region] && n[REGION[region]] ? REGION[region] : Object.keys(n).find(k => k !== 'de' && k !== 'en') && region !== 'INT' ? Object.keys(n).find(k => k !== 'de' && k !== 'en') : 'en';
  if (l === 'de') l = 'en';
  return { main, orig: n[l] && !same(n[l], main) ? n[l] : '', en: n.en && !same(n.en, main) ? n.en : '', origLang: l };
}
// Lesbare Namen für Sets, die der Katalog nur auf Japanisch kennt
const LATEIN = { 'JP.M2a': 'MEGA Dream ex', 'JP.M6': 'Storm Emeralda' };
/** {name, code, no, label:"30C 151/128"} */
export function setInfo(x) {
  if (x?.copy) x = x.copy;
  if (x?.manual) return { name: x.manual.set || '', code: '', no: x.manual.no || '', label: [x.manual.set, x.manual.no].filter(Boolean).join(' ') };
  const k = String(x?.k || ''), p = k.split('.'), id = x?.set?.id || x?.set || p.slice(1, -1).join('.');
  let s = null; try { s = catalog.setOf?.(k) || catalog.set(id, x?.region || p[0]); } catch { /* Katalog noch nicht geladen */ }
  const raw = cardOf(x)?.no ?? x?.no ?? p.at(-1) ?? '', no = String(raw) + (s?.total && /^\d+$/.test(raw) ? '/' + s.total : '');
  const code = s?.code || String(id || ''), n = s?.n || {};
  return { name: n.de || n.en || LATEIN[`${p[0]}.${id}`] || Object.values(n)[0] || String(id || ''), code, no, label: [code, no].filter(Boolean).join(' ') };
}

/* ---------- Platzhalterkarte: eigene Pixellandschaften, Farbwelt nach Name, Aufbau nach Kartenschlüssel ---------- */
//  Himmel oben, Himmel unten, fern, mittel, nah, Licht, Namensfeld
const W = [
  '#0E5A7A #8FD0DC #4BA5BE #1F7896 #0F4F6E #F0FAFD #0A3047', '#A03018 #F6B063 #E0662B #B83F1C #7A2413 #FFEBC4 #47130B', '#5E8F4E #DDE8A4 #94BA5E #4F8446 #285A3A #FAFBDD #163524',
  '#3F327A #E0A0C2 #9668B4 #5D428F #34265F #FFE9F0 #1F1740', '#B97A3C #F5DEB2 #D9A869 #A8743F #6D4826 #FFF8E8 #3A2614', '#6FA3C9 #E8F3F8 #B2D3E4 #7EACC9 #47779B #FFFFFF #1E3F5C',
  '#A83C5E #F9C4BE #DD7A86 #B24766 #742744 #FFF1ED #43132A', '#101B3E #4C6DA8 #33508A #1F3468 #111E44 #E9EEFF #0A1129', '#1F7F74 #C6ECD8 #62BBA2 #2E8F7F #145A54 #F3FFF8 #0B3634',
  '#D86C42 #F9DDB4 #4E9C99 #20666B #123F49 #FFF5E4 #0B2A33', '#4A5560 #CBD3D8 #8B98A3 #5E6B77 #343E48 #F5F8FA #1B2229', '#7B4A9E #F2D3EC #B98AD0 #8456A8 #4D2C6B #FDF3FF #2E1742'
].map(s => s.split(' '));
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ h >>> 13) >>> 0; };
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const NX = 20, NY = 18; // Blöcke
const LAND = [ // Höhe einer Schicht an der Stelle x (0 bis 1), Ergebnis 0 bis 1
  (x, a, n) => .5 + .5 * Math.sin((x * n + a) * 6.283),                    // Hügel
  (x, a, n) => 1 - Math.abs(((x * n + a) % 1) * 2 - 1),                    // Gipfel
  (x, a, n) => ((Math.floor(x * n * 4 + a * 9) * 37) % 11) / 10,           // Türme
  (x, a, n) => Math.abs(Math.sin((x * n + a) * 6.283)),                    // Wellen
  (x, a, n) => (x * n + a) % 1                                             // Klippen
];
function scene(r, w) {
  const land = LAND[Math.floor(r() * LAND.length)], g = Array.from({ length: NY }, (_, y) => Array.from({ length: NX }, (_, x) => y > 6 || y > 4 && (x + y) % 2 ? 1 : 0)); // Farbnummer je Block, Himmel gerastert
  const sx = 4 + Math.floor(r() * 12), sy = 4 + Math.floor(r() * 2), R = 2 + r() * 1.4;
  g.forEach((row, y) => row.forEach((_, x) => { if ((x - sx) ** 2 + (y - sy) ** 2 <= R * R) row[x] = 5; }));
  for (let i = 0; i < 5; i++) g[Math.floor(r() * 5)][Math.floor(r() * NX)] = 5;
  for (const [y, h, c] of [[7, 6, 2], [10, 5, 3], [14, 4, 4]]) { const a = r(), n = 1 + Math.floor(r() * 2); for (let x = 0; x < NX; x++) { const t = Math.min(NY - 1, Math.round(y + h * (1 - land(x / NX, a, n)))); for (let j = t; j < NY; j++) g[j][x] = c; if (c < 4 && (x + t) % 3 === 0) g[t][x] = c === 2 ? 5 : 2; } }
  const d = {}; g.forEach((row, y) => { for (let x = 0, e; x < NX; x = e) { e = x + 1; while (e < NX && row[e] === row[x]) e++; d[row[x]] = (d[row[x]] || '') + `M${x} ${y}h${e - x}v1h${x - e}z`; } });
  return Object.entries(d).map(([c, path]) => `<path fill="${w[c]}" d="${path}"/>`).join('');
}
const arts = new Map();
function art(seedName, seedKey) {
  const id = seedName + '|' + seedKey; let a = arts.get(id);
  if (!a) {
    const w = W[hash(seedName) % W.length], r = rng(hash(seedKey + 'x'));
    a = { w, svg: `<svg viewBox="0 0 ${NX} ${NY}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">${scene(r, w)}</svg>` };
    if (arts.size > 1500) arts.clear();
    arts.set(id, a);
  }
  return a;
}
function placeholder(x) {
  if (x?.copy) x = x.copy;
  const n = names(x), s = setInfo(x), a = art(cardOf(x)?.n?.en || x?.en || n.main, x?.k || cardOf(x)?.k || s.label || n.main);
  return { style: a.w.map((c, i) => `--f${i + 1}:${c}`).join(';'), html: `<span class="edge"></span><span class="art">${a.svg}</span><span class="plate"><b${n.main.length > 13 ? ' class="long"' : ''}>${esc(n.main)}</b>${n.orig ? `<i lang="${esc(n.origLang)}">${esc(n.orig)}</i>` : ''}<small><span>${esc(s.name)}</span><span>${esc(s.no)}</span></small></span>` };
}
const faces = new Map();
let faceNo = 0;
/** Kartenbild im Format 63:88. size: xs 46 px | s 72 px | m füllt den Rahmen | l groß mit Schatten. lazy:false lädt sofort. */
export function face(x, { size = 'm', lazy = true, alt } = {}) {
  if (x?.copy) x = x.copy;
  const n = names(x), label = esc(alt ?? n.main);
  const thumb = typeof x?.thumb === 'string' && /^(data\/|blob:|data:image\/)/.test(x.thumb) ? x.thumb : '', own = typeof cardOf(x)?.img === 'string' && cardOf(x).img.startsWith('data/') ? cardOf(x).img : '';
  const src = thumb || own;
  if (!src && !x?.photo) { const p = placeholder(x); return `<span class="face ${size}" style="${p.style}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${p.html}</span>`; }
  const id = 'f' + ++faceNo; faces.set(id, x); if (faces.size > 4000) faces.delete(faces.keys().next().value);
  const asset = x?.photo && (!src || size === 'l') ? ` data-asset="${esc(x.photo)}"` : '';
  return `<span class="face ${size}" data-face="${id}">${src || asset ? `<img alt="${label}" decoding="async"${lazy && size !== 'l' ? ' loading="lazy"' : ''}${src ? ` src="${esc(src)}"` : ''}${asset}>` : ''}</span>`;
}
function fallback(img) {
  const el = img.closest('.face'), x = faces.get(el?.dataset.face); if (!el || !x) return;
  const p = placeholder(x); el.setAttribute('style', p.style); if (img.alt) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', img.alt); } else el.setAttribute('aria-hidden', 'true'); el.innerHTML = p.html;
}
const urls = new Map();
async function loadAsset(img) {
  const id = img.dataset.asset; img.removeAttribute('data-asset');
  try {
    if (!urls.has(id)) urls.set(id, Promise.resolve(platform.photoUrl(id)));
    const u = await urls.get(id); if (!u) throw 0;
    if (!img.getAttribute('src')) img.src = u;
    else { const t = new Image(); t.onload = () => { img.src = u; }; t.src = u; } // erst scharf laden, dann tauschen
  } catch { urls.delete(id); if (!img.getAttribute('src')) fallback(img); }
}
if (typeof document !== 'undefined') {
  document.addEventListener('error', e => { if (e.target?.matches?.('.face>img')) fallback(e.target); }, true);
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); loadAsset(e.target); } }), { rootMargin: '400px' });
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) (n.matches('img[data-asset]') ? [n] : n.querySelectorAll('img[data-asset]')).forEach(i => io.observe(i)); }).observe(document.documentElement, { childList: true, subtree: true });
}

/* ---------- Preisetikett ---------- */
/** Etikett aus fertigem Text. kind: ''|manual|stale|est|none|diff|load, size: s|m|l|hero */
export function tag(text, { kind = '', size = 'm', key, title, sr, ic } = {}) {
  const t = `<span class="tag ${kind} ${size}"${key ? ` data-tag="${esc(key)}"` : ''}${title ? ` title="${esc(title)}"` : ''}>${ic ? icon(ic) : ''}${sr ? `<span class="sr">${esc(sr)} </span>` : ''}${text}</span>`;
  return size === 'hero' ? `<span class="tagwrap" style="--n:${Math.max(6, text.replace(/<[^>]*>|&[^;]+;/g, '').length)}">${t}</span>` : t; // --n bestimmt die Schriftgröße
}
const safePrice = c => { try { return value.price(c, settings()); } catch { return { value: null, status: 'none' }; } };
/** Kleiner Zusatz neben dem Preis: was dieselbe Karte mit Note PSA 10 kostet */
export function psaTag(c) {
  if (c.grade) return '';
  const r = psa(c); return `<span class="psa"><small>PSA\u00a010</small> <span class="num">${r ? esc(eur(r.p, { round: true })) : 'offen'}</span></span>`;
}
/** mode: value | d30 (Veränderung 30 Tage) | gain (gegen Kaufpreis) | load */
export function priceTag(copy, { size = 'm', mode = 'value' } = {}) {
  const key = copy?.id ? mode + copy.id : '';
  if (mode === 'load') return tag('00,00\u00a0€', { kind: 'load', size, sr: 'Preis lädt' });
  const p = safePrice(copy), money = n => eur(n, { round: size === 's' && Math.abs(n) >= 1000 });
  if (mode === 'd30' || mode === 'gain') {
    let d = null, why = 'Für 30 Tage fehlen Messpunkte';
    if (mode === 'd30') { try { d = value.change(copy, 30, settings()); } catch { /* keine Daten */ } }
    else if (isNum(copy?.buy) && isNum(p.value) && p.status !== 'substitute') d = { abs: p.value - copy.buy, pct: copy.buy ? (p.value / copy.buy - 1) * 100 : null };
    else why = isNum(copy?.buy) ? 'Wert offen' : 'Kaufpreis nicht erfasst';
    return d && isNum(d.abs) ? tag(delta(d.abs, size === 's' ? null : d.pct), { kind: 'diff', size, key }) : tag('–', { kind: 'none', size, key, title: why, sr: why });
  }
  if (p.reason === 'loading') return priceTag(copy, { size, mode: 'load' });
  if (!isNum(p.value) || p.status === 'none') return tag('offen', { kind: 'none', size, key, title: 'Noch kein Preis bekannt', sr: 'Wert' });
  if (p.status === 'substitute') return tag('≈\u00a0' + money(p.value), { kind: 'est', size, key, title: 'Geschätzt aus einem anderen Druck, zählt nicht zum Gesamtwert', sr: 'Schätzung, zählt nicht mit' });
  if (p.status === 'manual') return tag(money(p.value), { kind: 'manual', size, key, ic: 'edit', title: 'Eigener Preis' + (p.date ? ' vom ' + date(p.date) : ''), sr: 'Eigener Preis' });
  if (p.stale) return tag(money(p.value), { kind: 'stale', size, key, ic: 'clock', title: 'Älterer Marktpreis' + (p.date ? ' vom ' + date(p.date) : ''), sr: 'Älterer Marktpreis' });
  return tag(money(p.value), { size, key, title: 'Marktpreis' + (p.date ? ' vom ' + date(p.date) : ''), sr: 'Marktpreis' });
}
/** Veränderung mit Pfeil und Vorzeichen; pct in Prozentpunkten, beides darf null sein */
export function delta(abs, p) {
  const v = isNum(abs) ? abs : p;
  if (!isNum(v)) return '<span class="delta">–</span>';
  const parts = [isNum(abs) ? eur(abs, { sign: true }) : '', isNum(p) ? pct(p) : ''], dir = Math.abs(v) < .005 ? 0 : Math.sign(v);
  if (isHidden() && isNum(p)) parts[0] = '';
  return `<span class="delta ${dir > 0 ? 'up' : dir < 0 ? 'down' : ''}">${dir ? `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="${dir > 0 ? 'M4 1h2v2h2v2h2v3H0V5h2V3h2z' : 'M4 9h2V7h2V5h2V2H0v3h2v2h2z'}"/></svg>` : ''}${parts.filter(Boolean).join(' · ')}</span>`;
}

/** Kursanzeige neben einem Preis: Änderung in Prozent seit der vorigen Aktualisierung, leer ohne Vergleich */
export function kurs(copy) {
  let d = null; try { d = value.tick(copy, settings()); } catch { /* keine Daten */ }
  if (!d) return '';
  const text = `seit der Aktualisierung vom ${date(value.before())}`;
  return `<span class="kurs" title="${esc(`${isHidden() ? '' : eur(d.abs, { sign: true }) + ' '}${text}`)}">${delta(null, d.pct)}<span class="sr"> ${text}</span></span>`;
}

/* ---------- Karteneintrag und Listenzeile ---------- */
/** Reiter: links Kartennummer, rechts Sprachkürzel; ohne Karte: reiterRow(links, rechts) mit fertigem HTML */
export const reiterRow = (left, right = '') => `<span class="reiter"><span>${left}</span>${right ? `<span>${right}</span>` : ''}</span>`;
export function reiter(x) { const [a, ...b] = String(setInfo(x).no || '').split('/'), l = (x?.copy || x)?.lang; return reiterRow(esc(a) + (b.length ? `<i>/${esc(b.join('/'))}</i>` : ''), l ? `<span aria-hidden="true">${esc(LANGS[l]?.[0] || l)}</span><span class="sr">${esc(langName(l))}</span>` : ''); }
/** Karteneintrag im Raster. o: {mode, qty, href, cls, size} */
export function pocket(x, { mode = 'value', qty = 1, href, cls = '', size = 's', orig = false } = {}) {
  const n = names(x), h = href ?? (x.id ? link('karte', x.id) : null), t = h ? 'a' : 'div';
  return `<${t} class="pocket ${cls}"${h ? ` href="${esc(h)}"` : ''}${x.id ? ` data-id="${esc(x.id)}" id="p-${esc(x.id)}"` : ''}>${reiter(x)}${qty > 1 ? `<span class="qty">${qty}×</span>` : ''}<span class="sleeve">${face(x)}</span><span class="cap">${esc(n.main)}${orig && n.orig ? `<small lang="${esc(n.origLang)}">${esc(n.orig)}</small>` : ''}</span><span class="foot">${priceTag(x, { size, mode })}</span></${t}>`;
}
/** Freier Platz. o: {no, name, text, href, est} */
export function pocketFree({ no, name = '', text = 'frei', href, est, ic, cls = '', id } = {}) {
  const t = href ? 'a' : 'div';
  return `<${t} class="pocket free ${cls}"${href ? ` href="${esc(href)}"` : ''}${id ? ` id="${esc(id)}"` : ''}><span class="sleeve"><span class="hole">${ic ? icon(ic) : ''}${no != null ? `<b>${esc(no)}</b>` : ''}<span>${esc(text)}</span></span></span>${name ? `<span class="cap">${esc(name)}</span>` : ''}${est != null ? `<span class="foot"><span class="num sm mut">ca. ${eur(est)}</span></span>` : ''}</${t}>`;
}
/** Listenzeile. right: HTML statt Etikett, sub: HTML statt Set und Sprache */
export function row(x, { href, mode = 'value', right, sub, orig = true } = {}) {
  const n = names(x), s = setInfo(x), h = href === undefined ? (x.id ? link('karte', x.id) : null) : href, t = h ? 'a' : 'div';
  return `<${t} class="row"${h ? ` href="${esc(h)}"` : ''}${x.id ? ` data-id="${esc(x.id)}" id="r-${esc(x.id)}"` : ''}>${face(x, { size: 'xs' })}<span><span class="t">${esc(n.main)}</span><span class="u">${sub ?? `${langChip(x.lang)}<span>${esc(s.label)}</span>${orig && n.orig ? `<span lang="${esc(n.origLang)}">${esc(n.orig)}</span>` : ''}`}</span></span><span class="e">${right ?? priceTag(x, { mode })}</span></${t}>`;
}

/* ---------- Formularteile ---------- */
/** o: {id,label,type,value,hint,error,suffix,options:[[wert,text]],placeholder,required,attrs:{…}} ; type auch select|textarea|money|check */
export function field(o) {
  const { id, label, type = 'text', value: v = '', hint, error, options, placeholder, required, attrs = {} } = o;
  const suffix = o.suffix ?? (type === 'money' ? '€' : ''), d = [hint && id + '-h', error && id + '-e'].filter(Boolean).join(' ');
  const a = `id="${esc(id)}" name="${esc(o.name || id)}"${d ? ` aria-describedby="${esc(d)}"` : ''}${error ? ' aria-invalid="true"' : ''}${required ? ' required' : ''}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${Object.entries(attrs).map(([k, x]) => x === false || x == null ? '' : x === true ? ' ' + k : ` ${k}="${esc(x)}"`).join('')}`;
  if (type === 'check') return `<label class="check"><input type="checkbox" ${a}${v ? ' checked' : ''}><span>${esc(label)}${hint ? `<span class="sm mut" id="${esc(id)}-h" style="display:block">${esc(hint)}</span>` : ''}</span></label>`;
  let c;
  if (type === 'select') c = `<div class="box sel"><select ${a}>${(options || []).map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${icon('down')}</div>`;
  else if (type === 'textarea') c = `<textarea ${a}>${esc(v)}</textarea>`;
  else c = `<div class="box${suffix ? ' has-suf' : ''}"><input type="${type === 'money' ? 'text' : esc(type)}"${type === 'money' ? ' inputmode="decimal" autocomplete="off"' : ''} ${a} value="${esc(type === 'money' && isNum(v) ? F2.format(v).replace(/\./g, '') : v)}">${suffix ? `<span class="suf">${esc(suffix)}</span>` : ''}</div>`;
  return `<div class="field"><label for="${esc(id)}">${esc(label)}</label>${c}${hint ? `<p class="hint" id="${esc(id)}-h">${esc(hint)}</p>` : ''}${error ? `<p class="err" id="${esc(id)}-e">${icon('alert')}<span>${esc(error)}</span></p>` : ''}</div>`;
}
/** „1.234,56" → 1234.56; leer → null; unlesbar → NaN */
export function parseMoney(s) {
  s = String(s ?? '').replace(/[€\s\u00a0]/g, '');
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+$/.test(s) || s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d*)?$|^\.\d+$/.test(s) ? Math.round(+s * 100) / 100 : NaN;
}
/** Auswahl als echte Radioknöpfe; „change" am Element abhören. o: {id,label,options:[[wert,text]],value,wide,showLabel} */
export const segmented = ({ id, label, options, value: v, wide, showLabel }) => `<fieldset class="segbox" id="${esc(id)}"><legend class="${showLabel ? '' : 'sr'}">${esc(label)}</legend><div class="seg${wide ? ' wide' : ''}">${options.map(([k, t], i) => `<label><input type="radio" id="${esc(id)}-${i}" name="${esc(id)}" value="${esc(k)}"${String(k) === String(v) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>`;

/* ---------- Zustände ---------- */
/* Zwei Karten im Pixelraster, auf der vorderen ein Symbol */
const PIC = { empty: 'plus', wish: 'star', search: 'search', offline: 'offline', error: 'alert' };
const pic = kind => `<svg class="pic" viewBox="0 0 30 30" aria-hidden="true"><path fill="var(--raster)" d="M3 1h15v1h1v22h-1v1H3v-1H2V2h1z"/><path fill="var(--kante)" d="M9 4h17v1h1v23h-1v1H9v-1H8V5h1z"/><path fill="var(--papier)" d="M9 5h17v23H9z"/><path fill="var(--geist)" d="M10 6h15v15H10z"/><path fill="var(--ctl)" d="M10 23h11v1H10zM10 25h7v1h-7z"/><g transform="translate(12 8)" fill="var(${kind === 'error' ? '--loss' : '--bar'})"><path d="${shape(PIC[kind] || PIC.empty)}"/></g></svg>`;
/** action: {label, href | id, icon} oder Liste davon; kind: empty|wish|search|offline|error */
export function empty({ title, text = '', action, kind = 'empty' }) {
  const as = [].concat(action || []);
  return `<div class="empty"${kind === 'error' ? ' role="alert"' : ''}>${pic(kind)}<h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${as.length ? `<div class="acts">${as.map((a, i) => { const c = `class="btn ${i ? '' : 'primary'}"${a.id ? ` id="${esc(a.id)}"` : ''}`, t = (a.icon ? icon(a.icon) : '') + esc(a.label); return a.href ? `<a ${c} href="${esc(a.href)}">${t}</a>` : `<button type="button" ${c}>${t}</button>`; }).join('')}</div>` : ''}</div>`;
}
export const skeleton = (n = 9) => `<div class="pockets" aria-hidden="true">${Array.from({ length: n }, () => '<div class="pocket"><span class="sleeve"><span class="skel card"></span></span><span class="skel" style="width:70%"></span></div>').join('')}</div>`;
export const note = (html, { bad = false, ic } = {}) => `<div class="note${bad ? ' bad' : ''}"${bad ? ' role="alert"' : ''}>${icon(ic || (bad ? 'alert' : 'info'))}<div>${html}</div></div>`;

/* ---------- Kurzmeldung ---------- */
let host;
function toastHost() {
  if (!host) { host = document.createElement('div'); host.className = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); }
  const parent = open.at(-1)?.el || document.body; // im Dialog, sonst wäre die Meldung nicht bedienbar
  if (host.parentNode !== parent) parent.append(host);
  return host;
}
/** undo: true ruft store.undo(), eine Funktion wird selbst gerufen */
export function toast(text, { undo, ms } = {}) {
  const h = toastHost(), t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button" class="u">Rückgängig</button>' : ''}<button type="button" class="x" aria-label="Meldung schließen">${icon('x')}</button>`;
  if (undo) for (const old of h.querySelectorAll('.toast')) if (old.querySelector('.u')) old.remove(); // undo() nimmt nur die letzte Änderung zurück
  while (h.children.length > 1) h.firstChild.remove();
  h.append(t);
  let timer; const kill = () => { clearTimeout(timer); t.remove(); }, arm = () => { clearTimeout(timer); timer = setTimeout(kill, ms || (undo ? 9000 : 5500)); };
  t.addEventListener('pointerenter', () => clearTimeout(timer)); t.addEventListener('pointerleave', arm);
  t.addEventListener('focusin', () => clearTimeout(timer)); t.addEventListener('focusout', arm);
  t.querySelector('.x').onclick = kill;
  if (undo) t.querySelector('.u').onclick = async () => { kill(); try { const ok = await (typeof undo === 'function' ? undo() : store.undo()); toast(ok === false ? 'Das ließ sich nicht mehr rückgängig machen.' : 'Rückgängig gemacht.'); } catch { toast('Rückgängig machen hat nicht geklappt.'); } };
  arm(); return { close: kill };
}

/** Vom Gehäuse verdeckte Ränder in Pixeln, für eigenes Scrollen: {oben, unten} */
export function raender() { const f = c => document.querySelector(c)?.getBoundingClientRect().height || 0; return { oben: f('.rand.o'), unten: f('.rand.u') }; }

/* ---------- Dialog ---------- */
const open = [];
let sheetNo = 0;
export const closeSheets = () => [...open].reverse().forEach(s => s.close());
/** body: HTML (bereits maskiert) oder Knoten. actions: [{label, kind:primary|danger|quiet, icon, onClick, close:false}].
    onClick darf async sein; false lässt den Dialog offen, ein Fehler erscheint im Dialog. */
export function sheet({ title, body = '', actions = [], onClose, cls = '', focus } = {}) {
  const el = document.createElement('dialog'), id = 'sh' + ++sheetNo, back = document.activeElement;
  el.className = 'sheet ' + cls; el.setAttribute('aria-labelledby', id);
  el.innerHTML = `<header><h2 id="${id}" tabindex="-1">${esc(title)}</h2><button type="button" class="icb" data-x aria-label="Schließen">${icon('x')}</button></header><div class="body"></div>${actions.length ? '<footer></footer>' : ''}`;
  const b = el.querySelector('.body'); if (typeof body === 'string') b.innerHTML = body; else if (body) b.append(body);
  let done = false;
  const me = {
    el, body: b, close() {
      if (done) return; done = true;
      open.splice(open.indexOf(me), 1);
      if (host && el.contains(host)) (open.at(-1)?.el || document.body).append(host);
      if (el.open) el.close(); el.remove(); viewport();
      if (!open.length) document.documentElement.style.overflow = '';
      const to = back?.isConnected ? back : back?.id ? document.getElementById(back.id) : null;
      (to || document.getElementById('view'))?.focus?.({ preventScroll: true });
      onClose?.();
    }
  };
  const fail = m => { let o = el.querySelector('.oops'); if (!o) { o = document.createElement('div'); o.className = 'oops'; b.after(o); } o.innerHTML = note(esc(m), { bad: true }); };
  me.fail = fail;
  for (const a of actions) {
    const n = document.createElement('button'); n.type = 'button'; n.className = 'btn ' + (a.kind || ''); if (a.id) n.id = a.id;
    n.innerHTML = (a.icon ? icon(a.icon) : '') + esc(a.label);
    n.onclick = async () => {
      if (n.getAttribute('aria-busy')) return;
      try {
        const r = a.onClick?.(me); if (r?.then) n.setAttribute('aria-busy', 'true');
        if (await r !== false && a.close !== false) me.close();
      } catch (e) { fail(e?.message || 'Das hat nicht geklappt. Bitte noch einmal versuchen.'); }
      n.removeAttribute('aria-busy');
    };
    el.querySelector('footer').append(n);
  }
  el.querySelector('[data-x]').onclick = () => me.close();
  el.addEventListener('cancel', e => { e.preventDefault(); me.close(); });
  let down = null; el.addEventListener('pointerdown', e => { down = e.target; });
  el.addEventListener('click', e => { if (e.target === el && down === el) me.close(); });
  el.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')].filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length && !(n.type === 'radio' && !n.checked && n.closest('.seg')?.querySelector(':checked')));
    if (!f.length) return e.preventDefault();
    const a = document.activeElement;
    if (e.shiftKey ? a === f[0] || !f.includes(a) : a === f.at(-1)) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0]).focus(); }
  });
  document.body.append(el); el.showModal(); open.push(me); document.documentElement.style.overflow = 'hidden'; viewport();
  (focus && el.querySelector(focus) || el.querySelector('[autofocus]') || el.querySelector('h2')).focus({ preventScroll: true });
  return me;
}
/** Rückfrage im Dialog. Löst mit true oder false auf. */
export const confirm = (text, { ok = 'Ja', danger = false, title = 'Bist du sicher?', cancel = 'Abbrechen' } = {}) => new Promise(res => {
  let r = false;
  sheet({ title, body: `<p>${esc(text)}</p>`, onClose: () => res(r), focus: 'footer .btn', actions: [{ label: cancel }, { label: ok, kind: danger ? 'danger' : 'primary', onClick() { r = true; } }] });
});
/* Bildschirmtastatur: sichtbare Höhe und verdeckter Rand stehen in --vvh und --vvb */
const typing = () => { const a = document.activeElement; return !!a?.matches?.('input:not([type=checkbox],[type=radio],[type=button],[type=file],[type=range],[type=color]),textarea'); };
function viewport() {
  const v = window.visualViewport, r = document.documentElement; if (!v) return;
  if (v.scale > 1.05) { r.style.removeProperty('--vvh'); r.style.removeProperty('--vvb'); return; }
  r.style.setProperty('--vvh', Math.round(v.height) + 'px'); r.style.setProperty('--vvb', Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) + 'px');
}
if (typeof document !== 'undefined') {
  const vv = window.visualViewport; let t;
  vv?.addEventListener('resize', viewport); vv?.addEventListener('scroll', viewport); viewport();
  const kb = () => { clearTimeout(t); t = setTimeout(() => { const on = typing() && matchMedia('(pointer:coarse)').matches; document.documentElement.classList.toggle('kb', on); if (on && open.length) document.activeElement.scrollIntoView({ block: 'nearest' }); }, 60); };
  document.addEventListener('focusin', kb); document.addEventListener('focusout', kb); vv?.addEventListener('resize', kb);
}

/* ---------- Bewegung ---------- */
/** Blättert ein .spread um. dir: 1 vor, -1 zurück. swap() baut den neuen Inhalt in dasselbe Element, der in Stufen hereinrückt. */
export async function flip(spread, dir, swap) {
  if (reduced() || !spread?.animate || spread.classList.contains('turning')) return swap();
  swap(); spread.classList.add('turning');
  try { await spread.animate([{ transform: `translateX(${dir * 28}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'steps(6)' }).finished; } catch { /* abgebrochen */ }
  spread.classList.remove('turning');
}
/** Lädt Kartenfotos im Hintergrund und entpackt sie, damit ein Kartenwechsel sofort scharf ist. */
const ready = new Map();
export function preload(list) {
  for (const x of list) {
    const c = x?.copy || x, src = c?.thumb; if (typeof src !== 'string' || !src || ready.has(src)) continue;
    const i = new Image(); i.src = src; ready.set(src, i); i.decode?.().catch(() => ready.delete(src));
    if (ready.size > 40) ready.delete(ready.keys().next().value);
  }
}
const turns = new WeakMap(); // Behälter -> laufender Kartenwechsel
/** Dreht im Behälter .wende die Karte from weg und to herein. dir: 1 vor, -1 zurück. done() läuft immer genau einmal, auch bei Abbruch. */
export function turnCard(box, from, to, dir = 1, done = () => {}) {
  turns.get(box)?.();
  if (reduced() || !box.animate || !from || from === to) return done();
  const run = [], late = 120, shine = document.createElement('span'); shine.className = 'glanz'; shine.setAttribute('aria-hidden', 'true');
  let over = false;
  const end = () => { if (over) return; over = true; turns.delete(box); shine.remove(); run.forEach((a) => a.cancel()); from.classList.remove('geht'); done(); };
  turns.set(box, end);
  const start = () => {
    if (over) return;
    to.append(shine);
    run.push(from.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .99 }, { transform: `rotateY(${-88 * dir}deg) scale(.96)`, opacity: 0 }], { duration: late, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }),
      to.animate([{ transform: `rotateY(${88 * dir}deg) scale(.96)`, opacity: 0 }, { opacity: 1, offset: .01 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: late, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'backwards' }),
      shine.animate([{ transform: `translateX(${-110 * dir}%)` }, { transform: `translateX(${110 * dir}%)` }], { duration: 460, delay: late + 60, easing: 'ease-out', fill: 'both' }));
    Promise.all(run.map((a) => a.finished)).then(end, () => {});
  };
  from.classList.add('geht');
  const img = to.querySelector('img');
  if (!img || !img.getAttribute('src') || !img.decode) return start();
  to.style.visibility = 'hidden'; // erst drehen, wenn das Foto fertig ist, höchstens 300 ms warten
  Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 300))]).then(() => { to.style.visibility = ''; start(); });
}
/** Karte erscheint zeilenweise; el ist .pocket oder .face */
export function insert(el) { if (!el || reduced()) return; el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh'); el.addEventListener('animationend', () => el.classList.remove('fresh'), { once: true }); }
