// Kartentyp (Seltenheit) einer Karte und die Pixel-Embleme dazu. Übersicht: docs/06-komponenten.md
import * as catalog from './catalog.js';
import { siegel, shade, SIEGEL } from './embleme.js';

/* id: [Name, Erklärung]. Reihenfolge wie in Filter und Auswahl. */
export const KINDS = {
  common: ['Common', 'Häufige Karte.'], uncommon: ['Uncommon', 'Etwas seltener als Common.'], rare: ['Rare', 'Seltene Karte ohne besondere Gestaltung.'], holo: ['Holo Rare', 'Selten, mit glänzendem Bild.'],
  double: ['Double Rare', 'Die normale Fassung starker ex-Karten.'], triple: ['Triple Rare', 'Seltenheit RRR aus japanischen Sets.'], v: ['Rare V', 'Pokémon-V aus der Schwert-und-Schild-Zeit.'], vmax: ['Rare VMAX', 'Weiterentwicklung einer V-Karte.'], vstar: ['Rare VSTAR', 'V-Karte mit VSTAR-Kraft.'],
  lvx: ['Rare LV.X', 'Hochgestufte Karten aus der Diamant-und-Perl-Zeit.'], prime: ['Rare Prime', 'Besondere Karten der HeartGold-SoulSilver-Zeit.'], legend: ['LEGEND', 'Ein Bild, verteilt auf zwei Karten.'], ultra: ['Ultra Rare', 'Sehr selten, oft mit Bild über die ganze Karte.'], full: ['Full Art', 'Das Bild füllt die ganze Karte.'],
  ir: ['Illustration Rare', 'Eigens gemaltes Bild über die ganze Karte.'], sir: ['Special Illustration Rare', 'Die aufwendigste Bildkarte: besonderes Kunstwerk über die ganze Karte.'], char: ['Character Rare', 'Pokémon zusammen mit seinem Trainer.'], alt: ['Alternative Artwork', 'Anderes Bild als die normale Fassung der Karte.'],
  secret: ['Secret Rare', 'Die Nummer liegt über der offiziellen Setgröße.'], hyper: ['Hyper Rare', 'Goldene Karte.'], megahyper: ['Mega Hyper Rare', 'Goldene Mega-Karte, extrem selten.'], mega: ['Mega Attack Rare', 'Mega-Karte im Stil ihrer Attacke.'],
  shiny: ['Shiny Rare', 'Pokémon in anderer Farbe.'], shinyultra: ['Shiny Ultra Rare', 'Andersfarbig und mit Bild über die ganze Karte.'], radiant: ['Radiant Rare', 'Strahlendes Pokémon, nur eins pro Deck erlaubt.'], amazing: ['Amazing Rare', 'Mit bunten Farbspritzern über den Rahmen hinaus.'],
  ace: ['ACE SPEC Rare', 'Besonders starke Karte, nur eine pro Deck erlaubt.'], classic: ['Classic Collection', 'Neuauflage einer berühmten alten Karte.'], pikachu: ['Pikachu Rare', 'Eigene Seltenheit für Pikachu-Karten.'], bw: ['Black White Rare', 'Einfarbig gestaltet in Schwarz oder Weiß.'], rgb: ['RGB Rare', 'In einer der drei Grundfarben Rot, Grün oder Blau.'], future: ['Futuristic Rare', 'Besonders seltene Karte im futuristischen Stil.'],
  promo: ['Promo', 'Beilage oder Aktionskarte, nicht aus normalen Boostern.'],
};
const RARITY = {
  Common: 'common', Uncommon: 'uncommon', Rare: 'rare', 'Holo Rare': 'holo', 'Rare Holo': 'holo', 'Double rare': 'double', 'Triple Rare': 'triple', 'Holo Rare V': 'v', 'Holo Rare VMAX': 'vmax', 'Holo Rare VSTAR': 'vstar', 'Rare Holo LV.X': 'lvx', 'Rare PRIME': 'prime', LEGEND: 'legend',
  'Ultra Rare': 'ultra', 'Full Art Trainer': 'full', 'Illustration rare': 'ir', 'Special illustration rare': 'sir', 'Character Rare': 'char', 'Character Super Rare': 'char', 'Secret Rare': 'secret', 'Hyper rare': 'hyper', 'Mega Hyper Rare': 'megahyper', 'Mega Attack Rare': 'mega',
  'Shiny rare': 'shiny', 'Shiny rare V': 'shiny', 'Shiny rare VMAX': 'shiny', 'Rare Shining': 'shiny', 'Shiny Ultra Rare': 'shinyultra', 'Radiant Rare': 'radiant', 'Amazing Rare': 'amazing', 'ACE SPEC Rare': 'ace', 'Classic Collection': 'classic', 'Pikachu Rare': 'pikachu', 'Black White Rare': 'bw', 'RGB Rare': 'rgb', 'Futuristic Rare': 'future', Promo: 'promo',
};
const CLASSIC = new Set(['INT.30th-c', 'INT.cel25cc']), PROMO = new Set(['basep', 'np', 'dpp', 'hgssp', 'bwp', 'xyp', 'smp', 'swshp', 'svp', 'mep'].map((s) => 'INT.' + s));
const ART = new Set(['ir', 'sir', 'char']), OVER = new Set(['secret', 'hyper', 'megahyper', 'promo', 'common', 'uncommon']);

/** Reine Zuordnung. x: {kind, r, set:'INT.30th', name, no, total}; Ergebnis: Kennungen, die wichtigste zuerst */
export function sortOut({ kind, r, set = '', name = '', no = '', total = 0 }) {
  let main = KINDS[kind] ? kind : null; const promo = r === 'Promo' || PROMO.has(set);
  if (!main) {
    if (CLASSIC.has(set)) main = 'classic';
    else if (/\bLV\.\s?X$/i.test(name)) main = 'lvx'; // die Datenquelle führt manche LV.X-Promos als „Common“
    else if (set === 'JP.M2a' && r === 'Ultra Rare' && /^Mega[ -]/.test(name)) main = 'mega'; // dort „MA“; die Datenquelle kennt es nur international
    else if (promo) main = 'promo';
    else main = RARITY[r] || null;
  }
  const over = /^\d+$/.test(no) && total > 0 && +no > total, out = main ? [main] : [];
  if (ART.has(main)) out.push('alt');
  if (over && !promo && !OVER.has(main)) out.push('secret');
  if (promo && main !== 'promo') out.push('promo');
  return out;
}
/** Kartentypen eines Exemplars, einer Katalogkarte oder eines Suchtreffers */
export function kindsOf(x) {
  if (x?.copy) x = x.copy; if (!x) return [];
  if (x.manual) { const [no, total] = String(x.manual.no || '').split('/'); return sortOut({ kind: x.kind, name: x.manual.orig || x.manual.name, no: no.trim(), total: parseInt(total, 10) || 0 }); }
  const c = x.n ? x : x.k ? catalog.peek(x.k) : null; if (!c) return KINDS[x.kind] ? [x.kind] : [];
  const s = catalog.setOf(c.k);
  return sortOut({ kind: x.kind, r: c.r, set: s ? `${s.region}.${s.id}` : '', name: c.n?.de || c.n?.en || '', no: String(c.no ?? ''), total: s?.total || 0 });
}
export const kindName = (k) => KINDS[k]?.[0] || '';

/* ---------- Siegel: Pixelbilder 24 × 24 aus embleme.js, jedes liegt nur einmal im Dokument ---------- */
let store = null; const drawn = new Set();
export function paths({ p, r }) {
  const d = {}; r.forEach((row, y) => { for (const m of row.matchAll(/([^.])\1*/g)) d[m[1]] = (d[m[1]] || '') + `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`; });
  return Object.entries(d).map(([c, x]) => `<path fill="${p[c]}" d="${x}"/>`).join('');
}
function ready(k) {
  if (drawn.has(k) || typeof document === 'undefined') return; drawn.add(k);
  if (!store) { store = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); store.setAttribute('aria-hidden', 'true'); store.style.cssText = 'position:absolute;width:0;height:0'; document.body.append(store); }
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'symbol'); s.id = 'e-' + k; s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('shape-rendering', 'crispEdges'); s.innerHTML = paths(siegel()[k]); store.append(s);
}
/** Ein Siegel. size: Kantenlänge in Pixeln, Vielfaches von 24; 0 = Größe kommt aus dem CSS */
export function emblem(k, size = 24) {
  if (!KINDS[k] || !SIEGEL[k]) return ''; ready(k);
  return `<svg class="emb"${size ? ` width="${size}" height="${size}"` : ''} role="img" aria-label="${KINDS[k][0]}"><title>${KINDS[k][0]}</title><use href="#e-${k}"/></svg>`;
}
/** Band um den Kasten mit Namen und Angaben, darauf gleich große Siegel. tap: antippbar (Kartenseite) */
export function band(x, { tap = false, max = 3 } = {}) {
  const l = kindsOf(x).slice(0, max); if (!l.length) return '';
  const c = SIEGEL[l[0]][0], t = tap ? 'button' : 'span';
  return `<${t} class="band"${tap ? ` type="button" data-do="kinds" id="dt-kinds" aria-label="Kartentyp: ${l.map(kindName).join(', ')}"` : ''} style="--s:${l.length};--b:${c};--bh:${shade(c, .34)};--bd:${shade(c, -.42)}"><span class="stoff"></span>${l.map((k) => emblem(k, 0)).join('')}</${t}>`;
}
/** Erklärung zu allen Emblemen eines Exemplars */
export const legend = (x) => `<div class="emb-list">${kindsOf(x).map((k) => `<div>${emblem(k, 72)}<p><b>${KINDS[k][0]}</b><span>${KINDS[k][1]}</span></p></div>`).join('')}</div>`;
