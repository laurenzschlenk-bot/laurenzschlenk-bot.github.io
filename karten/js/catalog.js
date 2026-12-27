// Kartenkatalog: Sätze, Karten je Datei nach Bedarf, Suche und Zuordnung erkannter Karten.

let load = defaultLoad;
let setList = [];
let setByKey = new Map();      // "INT.sv03.5" (bereinigt) -> Satz
let initP = null, searchP = null;
let index = null;
const files = new Map();       // f -> Promise
const cardByK = new Map();
const bySetKey = new Map();    // Schlüssel -> Karten

async function defaultLoad(path) {
  const base = typeof document !== 'undefined' ? document.baseURI : import.meta.url;
  const res = await fetch(new URL('data/' + path, base));
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
/** Nur für Tests: andere Ladefunktion (path) => Promise<JSON>; setzt den Katalog zurück. */
export function configure(loader) {
  load = loader || defaultLoad;
  setList = []; setByKey = new Map(); initP = searchP = index = null;
  files.clear(); cardByK.clear(); bySetKey.clear();
}
const fail = (what, cause) => Object.assign(new Error(`${what} konnte nicht geladen werden. Bitte später erneut versuchen.`), { cause });
const clean = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, '_');
const setKey = (s) => `${s.region}.${clean(s.id)}`;

export function init() {
  return initP ||= load('sets.json').then((list) => {
    setList = list;
    setByKey = new Map(list.map((s) => [setKey(s), s]));
  }).catch((e) => { initP = null; throw fail('Der Kartenkatalog', e); });
}
export const sets = () => setList;
export function set(id, region) {
  if (region) return setByKey.get(`${region}.${clean(id)}`) || null;
  return setList.find((s) => s.id === id) || setList.find((s) => s.id.toLowerCase() === String(id).toLowerCase()) || null;
}
/** Satz zu einem Kartenschlüssel (Set-IDs dürfen Punkte enthalten). */
export function setOf(k) {
  if (typeof k !== 'string') return null;
  for (let i = k.lastIndexOf('.'); i > 0; i = k.lastIndexOf('.', i - 1)) {
    const s = setByKey.get(k.slice(0, i));
    if (s) return s;
  }
  return null;
}
function loadFile(f) {
  let p = files.get(f);
  if (!p) {
    p = load(`cards/${f}.json`).then((cards) => {
      for (const c of cards) {
        if (cardByK.has(c.k)) continue;
        cardByK.set(c.k, c);
        const s = setOf(c.k);
        if (!s) continue;
        const key = setKey(s), list = bySetKey.get(key);
        if (list) list.push(c); else bySetKey.set(key, [c]);
      }
    }).catch((e) => { files.delete(f); throw fail('Der Kartensatz', e); });
    files.set(f, p);
  }
  return p;
}
export async function cardsOf(s) {
  await init();
  const found = s && setByKey.get(setKey(s));
  if (!found) return [];
  await loadFile(found.f);
  return bySetKey.get(setKey(found)) || [];
}
export const peek = (k) => cardByK.get(k) || null;
export async function card(k) {
  if (cardByK.has(k)) return cardByK.get(k);
  await init();
  const s = setOf(k);
  if (!s) return null;
  await loadFile(s.f);
  return peek(k);
}
/** Lädt alle Dateien zu den Schlüsseln. Wirft nicht; false, wenn etwas nicht geladen werden konnte. */
export async function ensure(keys) {
  try { await init(); } catch { return false; }
  const need = new Set();
  for (const k of keys) { if (k && !cardByK.has(k)) { const s = setOf(k); if (s) need.add(s.f); } }
  const res = await Promise.allSettled([...need].map(loadFile));
  return res.every((r) => r.status === 'fulfilled');
}

// ---------- Suche ----------
const PLAIN = /^[a-z0-9]*$/;
/** Vergleichsform: ohne Akzente, Groß-/Kleinschreibung, Bindestriche, Leerzeichen; Hiragana = Katakana. */
export function normalize(text) {
  let s = String(text ?? '').toLowerCase();
  if (PLAIN.test(s)) return s;
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/ß/g, 'ss');
  return s.replace(/[^\p{L}\p{N}♀♂]/gu, '').replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}
/** „006" = „6", „TG05" = „TG5" */
const normNo = (s) => normalize(s).replace(/0+(?=\d)/g, (z, i, all) => (i > 0 && /\d/.test(all[i - 1]) ? z : ''));

const REGIONS = { de: ['INT'], en: ['INT'], ja: ['JP'], ko: ['KR', 'JP'], 'zh-Hans': ['CN', 'JP'], 'zh-Hant': ['TW', 'JP'] };

function ensureIndex() {
  return searchP ||= init().then(() => load('search.json')).then((rows) => {
    const setIdx = new Map(setList.map((s, i) => [`${s.region}.${s.id}`, i]));
    const n = rows.length;
    const dateOf = rows.map((r) => setList[setIdx.get(`${r[6]}.${r[5]}`)]?.date || '');
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (dateOf[a] < dateOf[b] ? 1 : dateOf[a] > dateOf[b] ? -1 : a - b));
    const ix = { rows: new Array(n), hay: new Array(n), no: new Array(n), set: new Int32Array(n), byNo: new Map(), sets: [] };
    order.forEach((from, i) => {
      const r = rows[from];
      const names = [...new Set([r[2], r[3], r[4]].map((x) => (x ? normalize(x) : '')).filter(Boolean))];
      ix.rows[i] = r;
      ix.hay[i] = '|' + names.join('|') + '|';
      ix.no[i] = normNo(r[1]);
      ix.set[i] = setIdx.get(`${r[6]}.${r[5]}`) ?? -1;
      const same = ix.byNo.get(ix.no[i]);
      if (same) same.push(i); else ix.byNo.set(ix.no[i], [i]);
    });
    ix.sets = setList.map((s) => ({
      code: normalize(s.code), id: normalize(s.id), total: s.total, region: s.region,
      names: Object.values(s.n || {}).filter(Boolean).map(normalize),
    }));
    index = ix;
  }).catch((e) => { searchP = null; throw e?.cause ? e : fail('Die Kartensuche', e); });
}
const entry = (r) => ({ k: r[0], no: r[1], de: r[2] || null, en: r[3] || null, orig: r[4] || null, set: r[5], region: r[6] });

/**
 * Jedes Wort muss passen: Name (jede Sprache), Nummer („151", „151/128"), Setkürzel, Set-ID oder Setname.
 * opts.lang bevorzugt den passenden Druck, blendet andere aber nicht aus.
 */
export async function search(text, { lang, limit = 50 } = {}) {
  const words = String(text ?? '').normalize('NFKC').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  await ensureIndex();
  const ix = index, prefer = REGIONS[lang] || [];
  const tokens = words.map((w) => {
    const frac = /^([^/]+)\/([^/]+)$/.exec(w);
    if (frac && /\d/.test(frac[1])) {
      const total = parseInt(frac[2].replace(/\D/g, ''), 10);
      return { no: normNo(frac[1]), total, name: null, sets: new Uint8Array(ix.sets.length) };
    }
    const name = normalize(w);
    if (!name) return null;
    const flags = new Uint8Array(ix.sets.length);
    ix.sets.forEach((s, i) => {
      if (s.code === name || s.id === name) flags[i] = 3;
      else if (name.length > 1 && s.names.some((x) => x === name)) flags[i] = 2;
      else if (name.length > 2 && s.names.some((x) => x.includes(name))) flags[i] = 1;
    });
    return { no: /\d/.test(name) ? normNo(w) : null, total: null, name, sets: flags };
  }).filter(Boolean);
  if (!tokens.length) return [];
  const whole = normalize(text);
  const regionBoost = ix.sets.map((s) => { const i = prefer.indexOf(s.region); return i < 0 ? 0 : 8 - i * 3; });
  const keys = [];
  for (let i = 0; i < ix.rows.length; i++) {
    let score = 0;
    const hay = ix.hay[i], si = ix.set[i];
    for (const t of tokens) {
      let s = 0;
      if (t.name) {
        const at = hay.indexOf(t.name);
        if (at >= 0) s = hay.includes('|' + t.name) ? (hay.includes('|' + t.name + '|') ? 24 : 20) : 10;
      }
      if (t.no !== null && ix.no[i] === t.no) {
        let q = 22;
        if (t.total) q += si >= 0 && ix.sets[si].total === t.total ? 40 : -12;
        if (q > s) s = q;
      }
      if (si >= 0 && t.sets[si]) { const q = [0, 6, 18, 23][t.sets[si]]; if (q > s) s = q; }
      if (!s) { score = -1; break; }
      score += s;
    }
    if (score < 0) continue;
    if (tokens.length > 1 && hay.includes('|' + whole)) score += 12;
    if (si >= 0) score += regionBoost[si];
    keys.push((1000 - score) * 1e6 + i);
  }
  const sorted = Float64Array.from(keys).sort();
  const out = [];
  for (let j = 0; j < sorted.length && j < limit; j++) out.push(entry(ix.rows[sorted[j] % 1e6]));
  return out;
}

function near(a, b, max) { // begrenzte Levenshtein-Distanz <= max
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < low) low = cur[j];
    }
    if (low > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

// Zusätze, die beim Ablesen oft fehlen oder dazukommen, ohne dass es ein anderes Pokémon ist
const AFFIX = /^(ex|gx|v|vmax|vstar|vunion|lvx|break|mega|メガ)*$/;
const sameSubject = (a, b) => { // „Mewtu" passt zu „Mewtu-ex", „Mew" nicht
  const [long, short] = a.length > b.length ? [a, b] : [b, a], at = long.indexOf(short);
  return short.length > 1 && at >= 0 && AFFIX.test(long.slice(0, at)) && AFFIX.test(long.slice(at + short.length));
};
/**
 * Ordnet {name, number, setCode, lang} zu; beste Treffer zuerst (höchstens 12).
 * Einträge wie search(), dazu score und sure: nur beim ersten, eindeutigen Treffer, wenn Nummer und Name
 * passen, Setkürzel oder Setgröße das bestätigen und keine Angabe widerspricht. Mit typed (von Hand
 * getippte Angaben, keine Lesefehler) genügen Name und Nummer, wenn sonst nichts angegeben ist.
 */
export async function match(rec, { typed = false } = {}) {
  await ensureIndex();
  const ix = index;
  let [rawNo, rawTotal] = String(rec?.number ?? '').normalize('NFKC').trim().split('/');
  const isCode = (c) => c && ix.sets.some((s) => s.code === c || s.id === c);
  let lead = /^(\S*\p{L}\S*)\s+(\S*\d\S*)$/u.exec(rawNo.trim()); // „30C 151/128"
  if (!lead && !ix.byNo.has(normNo(rawNo))) lead = /^(\p{L}+)(\d+)$/u.exec(rawNo.trim()); // „MEP100"
  if (lead && !ix.byNo.has(normNo(rawNo)) && isCode(normalize(lead[1]))) rawNo = lead[2]; else lead = null;
  const no = normNo(rawNo), total = rawTotal ? parseInt(rawTotal.replace(/\D/g, ''), 10) || null : null;
  const name = normalize(rec?.name);
  const codes = [...new Set([rec?.setCode, ...String(rec?.setCode ?? '').split(/[\s/]+/), lead?.[1]].map(normalize)
    .filter((c) => c && !(/^\p{L}+$/u.test(c) && no.startsWith(c))))]; // „DP" steckt schon in „DP10"
  if (!no && !name) return [];
  const prefer = REGIONS[rec?.lang] || null;
  const codeHit = ix.sets.map((s) => codes.includes(s.code) || codes.includes(s.id) || s.names.some((x) => codes.includes(x)));
  const codeKnown = codeHit.some(Boolean);
  const cand = no && ix.byNo.has(no) ? ix.byNo.get(no) : null;
  const max = name.length >= 8 ? 2 : name.length >= 4 ? 1 : 0;
  const hits = [];
  let known = null;
  const exact = () => (known ??= ix.hay.some((h) => h.includes('|' + name + '|')));
  const test = (i, numberHit) => {
    const si = ix.set[i], hay = ix.hay[i];
    let score = numberHit ? 40 : 0, named = 0, subject = false;
    if (name) {
      if (hay.includes('|' + name + '|')) named = 50;
      else if (hay.includes(name) && name.length > 1) named = 34;
      else if (numberHit) {
        const names = hay.slice(1, -1).split('|');
        if (names.some((n) => n.length > 2 && name.includes(n))) named = 28;
        else if (max && names.some((n) => near(n, name, max))) named = 24;
      }
      if (!numberHit && !named) return;
      // Ein Buchstabe Abweichung gilt nur dann als Lesefehler, wenn es keine Karte mit genau diesem Namen gibt.
      subject = named === 50 || (named === 24 ? !exact() : named > 0 && hay.slice(1, -1).split('|').some((n) => sameSubject(n, name)));
      score += named || -30;
    }
    const code = si >= 0 && codeHit[si];
    if (codes.length && codeKnown) score += code ? 30 : -15;
    const totalHit = total && si >= 0 && ix.sets[si].total === total;
    if (total) score += totalHit ? 20 : -10;
    if (prefer && si >= 0) { const r = prefer.indexOf(ix.sets[si].region); score += r < 0 ? -20 : 12 - r * 6; }
    if (numberHit && name && !named && !code && !totalHit) return;
    if (score <= 0) return;
    const against = (total && !totalHit) || (codes.length && codeKnown && !code) || (prefer && !(si >= 0 && prefer.includes(ix.sets[si].region)));
    const backed = code || totalHit || (named && !codes.length && !total && (typed || (/^\p{L}+\d/u.test(no) && named !== 24)));
    hits.push({ i, score, found: Boolean(numberHit && (named || code || totalHit)),
      ok: Boolean(numberHit && !against && backed && (name ? subject : code && (totalHit || !total))) });
  };
  if (cand) for (const i of cand) test(i, true);
  if (name && !hits.some((h) => h.ok || (h.found && h.score >= 90))) {
    const seen = new Set(cand || []);
    for (let i = 0; i < ix.rows.length; i++) if (!seen.has(i)) test(i, false);
  }
  hits.sort((a, b) => b.score - a.score || a.i - b.i);
  return hits.slice(0, 12).map((h, j) => ({
    ...entry(ix.rows[h.i]), score: h.score, sure: j === 0 && h.ok && (hits.length === 1 || hits[1].score < h.score),
  }));
}
