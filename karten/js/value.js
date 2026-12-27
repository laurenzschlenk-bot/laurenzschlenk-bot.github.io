// Wertlogik: rein, ohne DOM und ohne Speicherzugriff.
// Grundlage: docs/03-wert-tracking.md Abschnitte 5 und 6, docs/05-bauplan.md.
// Beträge in Euro, Prozentangaben in Prozentpunkten (49.05 = 49,05 %).

export const FACTORS = Object.freeze({ MT: 1, NM: 1, EX: 0.8, GD: 0.5, LP: 0.4, PL: 0.25, PO: 0.1 });
export const STALE_DAYS = 7;          // Marktpreis: Hinweis ab mehr als 7 Tagen
export const STALE_MANUAL_DAYS = 90;  // eigener Preis: Erinnerung nach 90 Tagen
const SUBSTITUTE_LANGS = new Set(['ko', 'zh-Hans', 'zh-Hant']);
const DAY = 86400000;

let real = { cards: {}, updated: null };
let demo = null;
let lookup = null;
let fixedNow = null;
let cache = new Map();
let earlier; // Tag der vorletzten Aktualisierung, undefined = noch nicht gesucht

/**
 * @param prices Inhalt von data/prices.json (oder null)
 * @param cardLookup optional (k) => Katalogkarte|null, üblicherweise catalog.peek.
 *   Nur damit ist erkennbar, dass eine Karte mehrere Varianten hat, von denen erst eine einen Preis besitzt.
 */
export function init(prices, cardLookup) {
  real = valid(prices);
  if (cardLookup !== undefined) lookup = cardLookup;
  cache = new Map(); earlier = undefined;
}
/** Preise des Beispielmodus einschalten; null schaltet auf die echten zurück. */
export function setDemo(prices) {
  demo = prices ? valid(prices) : null;
  cache = new Map(); earlier = undefined;
}
/** Nur für Tests: heutiges Datum festlegen (JJJJ-MM-TT), null = echte Uhr. */
export function setToday(iso) { fixedNow = iso || null; }
export function updated() { return (demo || real).updated; }

function valid(p) {
  return p && typeof p === 'object' && p.cards && typeof p.cards === 'object'
    ? { cards: p.cards, updated: p.updated || null } : { cards: {}, updated: null };
}
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const pos = (x) => (isNum(x) && x > 0 ? x : null);
const r2 = (x) => { const y = Math.round((Math.abs(x) + 1e-9) * 100) / 100; return x < 0 ? -y || 0 : y; };
const time = (iso) => Date.parse(iso + 'T00:00:00Z');
const plus = (iso, days) => new Date(time(iso) + days * DAY).toISOString().slice(0, 10);
const between = (a, b) => Math.round((time(b) - time(a)) / DAY);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(time(s));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => fixedNow || localDay(new Date());
const median = (list) => [...list].sort((a, b) => a - b)[1];

/** Preis eines Messpunkts nach Ausreißerregel, oder null. */
function pointPrice(pt, valueBase) {
  if (!Array.isArray(pt) || !isDate(pt[0])) return null;
  const [date, t, a30, a7, a1, lo] = pt;
  const trend = pos(t), avg30 = pos(a30), avg7 = pos(a7);
  const first = valueBase === 'avg30' ? avg30 : trend;
  let value = first ?? (valueBase === 'avg30' ? trend : avg30);
  if (value === null) return null;
  let basis = value === first ? (valueBase === 'avg30' ? 'avg30' : 'trend') : (valueBase === 'avg30' ? 'trend' : 'avg30');
  let outlier = false;
  if (trend !== null && avg30 !== null && Math.max(trend, avg30) >= 1) {
    const q = trend / avg30;
    if (q < 0.5 || q > 2) {
      outlier = true;
      if (avg7 !== null) value = median([trend, avg7, avg30]); // sonst nur markieren
    }
  }
  return { date, value, basis, outlier, trend, avg30, avg7, avg1: pos(a1), low: pos(lo) };
}

/** Welche Variante gilt? {id} oder {reason}. Bei mehreren ohne Auswahl wird nicht geraten. */
function resolveVariant(k, variant) {
  const card = lookup ? lookup(k) : null;
  if (variant) return { id: variant, def: card?.v?.find((v) => v.id === variant) || null };
  const list = card?.v;
  if (Array.isArray(list) && list.length) {
    return list.length === 1 ? { id: list[0].id, def: list[0] } : { reason: 'variant' };
  }
  const cards = (demo || real).cards;
  const ids = own(cards, k) ? Object.keys(cards[k] || {}) : [];
  if (ids.length > 1) return { reason: 'variant' };
  if (!ids.length) return { reason: 'noprice' };
  // Karte noch nicht geladen: die Zahl ihrer Varianten ist unbekannt.
  return lookup ? { reason: 'loading' } : { id: ids[0], def: null };
}

/** Alle brauchbaren Messpunkte, aufsteigend nach Datum. */
function points(k, variantId, valueBase) {
  const key = `${valueBase === 'avg30' ? 'a' : 't'}|${k}|${variantId}`;
  let list = cache.get(key);
  if (!list) {
    const cards = (demo || real).cards;
    const entry = own(cards, k) && cards[k] && own(cards[k], variantId) ? cards[k][variantId] : null;
    list = (Array.isArray(entry?.p) ? entry.p : []).map((p) => pointPrice(p, valueBase)).filter(Boolean)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    cache.set(key, list);
  }
  return list;
}

/** Marktpreis (Near Mint, ungegradet) einer Variante: {value,date,trend,…,outlier,stale} | null */
export function marketPrice(k, variant, settings) {
  if (!k) return null;
  const v = resolveVariant(k, variant);
  if (!v.id) return null;
  const list = points(k, v.id, settings?.valueBase);
  const p = list[list.length - 1];
  return p ? { ...p, variant: v.id, stale: between(p.date, today()) > STALE_DAYS } : null;
}

function ownPrices(copy) {
  if (!Array.isArray(copy.own)) return [];
  return copy.own.map((e, i) => ({ date: e?.[0], value: e?.[1], i }))
    .filter((e) => isDate(e.date) && isNum(e.value) && e.value >= 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i));
}
export function factorOf(cond, settings) {
  const f = settings?.factors?.[cond];
  return isNum(f) && f >= 0 ? f : FACTORS[cond] ?? 1;
}
const isFirst = (copy, def) => copy.first === true
  || /1st[ -]?edition/i.test(`${copy.variant || ''} ${def?.s || ''}`);
function isSubstitute(copy) {
  if (SUBSTITUTE_LANGS.has(copy.lang)) return true;
  const region = String(copy.k).split('.')[0];
  return copy.lang === 'ja' ? region !== 'JP' : region !== 'INT'; // Preis eines anderen Drucks
}

/** Bewertbare Reihe eines Exemplars: Marktpunkte (falls zulässig) und eigene Preise. */
function track(copy, settings) {
  const mine = ownPrices(copy);
  if (!copy.k) return { mine, market: [], shown: null, reason: 'nocard' };
  const v = resolveVariant(copy.k, copy.variant);
  const list = v.id ? points(copy.k, v.id, settings?.valueBase) : [];
  const shown = list[list.length - 1] || null;
  const reason = copy.grade ? 'graded' : isFirst(copy, v.def) ? 'first' : v.reason || (list.length ? null : 'noprice');
  return { mine, market: reason ? [] : list, shown, reason };
}
function lastUpTo(list, date) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].date <= date) lo = m + 1; else hi = m; }
  return lo ? list[lo - 1] : null;
}
/** Wert eines Exemplars an einem Tag: {value,status,basis,point} | null */
function valueAt(copy, tr, date, factor, sub) {
  const m = lastUpTo(tr.mine, date);
  if (m) return { value: r2(m.value), status: 'manual', basis: 'manual', point: m };
  const p = lastUpTo(tr.market, date);
  if (!p) return null;
  return { value: r2(p.value * factor), status: sub ? 'substitute' : 'mixed', basis: p.basis, point: p };
}

/**
 * Preis eines Exemplars. Zusätzlich zum Vertrag: outlier, reason
 * ('graded'|'first'|'variant'|'loading'|'noprice'|'nocard'|null) und ageDays.
 * Die Marktkennzahlen sind bei status "manual"/"none" nur ein Hinweis.
 */
export function price(copy, settings) {
  const tr = track(copy, settings);
  const s = tr.shown;
  const info = { trend: s?.trend ?? null, avg30: s?.avg30 ?? null, avg7: s?.avg7 ?? null, avg1: s?.avg1 ?? null, low: s?.low ?? null };
  const now = today();
  const m = tr.mine[tr.mine.length - 1];
  if (m) {
    const ageDays = between(m.date, now);
    return { value: r2(m.value), status: 'manual', stale: ageDays > STALE_MANUAL_DAYS, date: m.date, ...info, factor: 1, outlier: false, reason: null, ageDays };
  }
  const factor = factorOf(copy.cond, settings);
  const p = tr.market[tr.market.length - 1];
  if (!p) return { value: null, status: 'none', stale: false, date: s?.date ?? null, ...info, factor, outlier: false, reason: tr.reason, ageDays: null };
  const ageDays = between(p.date, now);
  return {
    value: r2(p.value * factor), status: isSubstitute(copy) ? 'substitute' : 'mixed', stale: ageDays > STALE_DAYS,
    date: p.date, ...info, factor, outlier: p.outlier, reason: null, ageDays,
  };
}

const counts = (status) => status === 'mixed' || status === 'manual';

/**
 * Kennzahlen. cost/gain nur für Exemplare mit zählendem Preis UND bekanntem Kaufpreis.
 * counted/open/manual/gainCount sind Stückzahlen; estimated ist die Summe der Ersatzpreise.
 * Ergänzung: count, estimatedCount, staleCount, staleValue.
 */
export function totals(copies, settings) {
  const t = { total: 0, estimated: 0, counted: 0, open: 0, manual: 0, cost: 0, gain: 0, gainPct: null, gainCount: 0, count: copies.length, estimatedCount: 0, staleCount: 0, staleValue: 0 };
  let base = 0;
  for (const c of copies) {
    const p = price(c, settings);
    if (p.status === 'none') { t.open++; continue; }
    if (p.status === 'substitute') { t.estimated += p.value; t.estimatedCount++; continue; }
    t.counted++; t.total += p.value;
    if (p.status === 'manual') t.manual++;
    if (p.stale) { t.staleCount++; t.staleValue += p.value; }
    if (isNum(c.buy)) { t.gainCount++; t.cost += c.buy; base += p.value; }
  }
  t.gain = r2(base - t.cost);
  t.gainPct = t.cost > 0 ? (t.gain / t.cost) * 100 : null;
  t.total = r2(t.total); t.estimated = r2(t.estimated); t.cost = r2(t.cost); t.staleValue = r2(t.staleValue);
  return t;
}

/** Ab wann zählt ein Exemplar? Kaufdatum, sonst Tag der Erfassung. */
function startOf(copy) {
  if (isDate(copy.buyDate)) return copy.buyDate;
  // Ein Zeitpunkt zählt nach Ortszeit wie today(), ein reines Datum gilt, wie es dasteht.
  const at = typeof copy.created === 'number' || String(copy.created).includes('T') ? new Date(copy.created) : null;
  const c = at && !Number.isNaN(at.getTime()) ? localDay(at) : copy.created;
  const d = typeof c === 'string' ? c.slice(0, 10) : null;
  return isDate(d) ? d : '0000-01-01';
}
function timeline(copies, settings, days, sales) {
  const now = today();
  const from = isNum(days) && days > 0 ? plus(now, -days) : '0000-01-01';
  const rows = [...copies.map((c) => ({ copy: c, end: null })),
    ...(sales || []).filter((s) => s?.copy).map((s) => ({ copy: s.copy, end: s.date }))]
    .map((r) => ({ ...r, start: startOf(r.copy), tr: track(r.copy, settings), f: factorOf(r.copy.cond, settings), sub: isSubstitute(r.copy) }));
  const dates = new Set();
  for (const r of rows) for (const list of [r.tr.mine, r.tr.market]) for (const p of list) {
    if (p.date >= from && p.date <= now && p.date >= r.start && (!r.end || p.date < r.end)) dates.add(p.date);
  }
  return [...dates].sort().map((date) => ({
    date,
    held: rows.map((r) => {
      if (r.start > date || (r.end && r.end <= date)) return null;
      const v = valueAt(r.copy, r.tr, date, r.f, r.sub);
      return v && counts(v.status) ? { ...v, buy: r.copy.buy } : null;
    }),
  }));
}
/**
 * Gesamtwert an echten Messtagen (keine aufgefüllten Tage). cost = bekannter Einstand der an dem
 * Tag bewerteten Exemplare. Mit sales (optional) zählen verkaufte Exemplare bis zum Verkaufstag.
 */
export function series(copies, settings, days, sales) {
  // Tage, an denen nichts Zählbares bewertet ist, sind keine Messtage mit 0 €
  return timeline(copies, settings, days, sales).filter(({ held }) => held.some(Boolean)).map(({ date, held }) => {
    let value = 0, cost = 0;
    for (const h of held) if (h) { value += h.value; if (isNum(h.buy)) cost += h.buy; }
    return { date, value: r2(value), cost: r2(cost) };
  });
}
/** Wertentwicklung ohne Käufe und Verkäufe (Index, Start 100), docs/03 Abschnitt 6.3. */
export function performance(copies, settings, days, sales) {
  let prev = null, index = 100;
  return timeline(copies, settings, days, sales).map(({ date, held }) => {
    if (prev) {
      let a = 0, b = 0;
      held.forEach((h, i) => { const o = prev[i]; if (h && o && h.basis === o.basis) { a += o.value; b += h.value; } });
      if (a > 0) index *= b / a;
    }
    prev = held;
    return { date, index };
  });
}

/**
 * Preisänderung eines Exemplars über `days` Tage bei gleicher Preisbasis, sonst null.
 * Verglichen wird der letzte Messpunkt mit dem letzten, der mindestens `days` Tage älter ist.
 * Liegt der letzte Messpunkt selbst außerhalb des Zeitraums, gibt es keine Änderung zu melden.
 */
export function change(copy, days, settings) {
  const c = compare(copy, days, settings);
  return c ? { abs: c.abs, pct: c.pct } : null;
}
function compare(copy, days, settings) {
  const tr = track(copy, settings), f = factorOf(copy.cond, settings), sub = copy.k ? isSubstitute(copy) : false;
  const cur = valueAt(copy, tr, '9999-12-31', f, sub);
  if (!cur) return null;
  const span = Math.max(7, days);
  if (between(cur.point.date, today()) > span) return null;
  const list = cur.status === 'manual' ? tr.mine : tr.market;
  const refDate = plus(cur.point.date, -days);
  const old = lastUpTo(list, refDate);
  if (!old) return null;
  if (cur.status !== 'manual' && between(old.date, refDate) > span) return null; // Vergleichspunkt zu alt
  const oldValue = cur.status === 'manual' ? { value: r2(old.value), basis: 'manual' } : { value: r2(old.value * f), basis: old.basis };
  if (oldValue.basis !== cur.basis) return null;
  if (isDate(copy.buyDate) && copy.buyDate > old.date) return null; // damals noch nicht im Besitz
  const abs = r2(cur.value - oldValue.value);
  return { abs, pct: oldValue.value > 0 ? (cur.value / oldValue.value - 1) * 100 : null, value: cur.value, old: oldValue.value, status: cur.status };
}
/** Tag der Aktualisierung vor der letzten (jüngster Messtag davor) | null */
export function before() {
  if (earlier !== undefined) return earlier;
  const { cards, updated: last } = demo || real;
  earlier = null;
  for (const card of Object.values(cards)) for (const v of Object.values(card || {})) for (const [d] of v?.p || []) if (d < last && !(d <= earlier)) earlier = d;
  return earlier;
}
/**
 * Preisänderung eines Exemplars seit der vorigen Aktualisierung: {abs, pct, value, status} | null.
 * Verglichen wird nur bei gleicher Preisbasis; ohne früheren oder mit veraltetem Marktpreis gibt es nichts zu melden.
 */
export function tick(copy, settings) {
  const day = before();
  if (!day) return null;
  const tr = track(copy, settings), f = factorOf(copy.cond, settings), sub = copy.k ? isSubstitute(copy) : false;
  const cur = valueAt(copy, tr, '9999-12-31', f, sub), old = valueAt(copy, tr, day, f, sub);
  if (!cur || !old || cur.basis !== old.basis || !(old.value > 0)) return null;
  if (cur.status !== 'manual' && between(cur.point.date, today()) > STALE_DAYS) return null;
  return { abs: r2(cur.value - old.value), pct: (cur.value / old.value - 1) * 100, value: cur.value, status: cur.status };
}
/** Änderung des Gesamtwerts seit der vorigen Aktualisierung. Karten ohne Vergleich gelten als unverändert. */
export function tickTotal(copies, settings) {
  let abs = 0, n = 0;
  for (const c of copies) { const d = tick(c, settings); if (d && counts(d.status)) { abs += d.abs; n++; } }
  const now = totals(copies, settings).total, then = now - abs;
  return n && then > 0 ? { abs: r2(abs), pct: abs / then * 100, count: n } : null;
}
/**
 * Größte Veränderungen, stärkste zuerst: [{copy, copies, count, abs, pct, value}].
 * Gleiche Exemplare sind zusammengefasst, abs ist deren Summe, value der Wert je Exemplar.
 * Nur ab 1 €, 5 % und 2 € Kartenwert; Ersatzpreise bleiben außen vor.
 */
export function movers(copies, days, settings) {
  const groups = new Map();
  for (const c of copies) {
    const d = compare(c, days, settings);
    if (!d || !counts(d.status) || d.pct === null) continue;
    const key = JSON.stringify([c.k || c.id, c.variant, c.lang, c.cond, d.value, d.old]);
    const g = groups.get(key);
    if (g) { g.copies.push(c); g.count++; g.abs = r2(g.abs + d.abs); }
    else groups.set(key, { copy: c, copies: [c], count: 1, abs: d.abs, pct: d.pct, value: d.value });
  }
  return [...groups.values()].filter((g) => Math.abs(g.abs) >= 1 && Math.abs(g.pct) >= 5 - 1e-9 && g.value >= 2)
    .sort((a, b) => Math.abs(b.abs) - Math.abs(a.abs));
}

function group(copies, settings, describe) {
  const m = new Map();
  for (const c of copies) {
    const d = describe(c);
    let g = m.get(d.key);
    if (!g) m.set(d.key, g = { ...d, value: 0, count: 0, counted: 0, open: 0, estimated: 0 });
    const p = price(c, settings);
    g.count++;
    if (p.status === 'none') g.open++;
    else if (p.status === 'substitute') g.estimated += p.value;
    else { g.counted++; g.value += p.value; }
  }
  return [...m.values()].map((g) => ({ ...g, value: r2(g.value), estimated: r2(g.estimated) }))
    .sort((a, b) => b.value - a.value || b.count - a.count || (a.key < b.key ? -1 : 1));
}
/** [{key, region, setId, name, value, count, counted, open, estimated}]; name nur bei Karten ohne Katalogeintrag. */
export function bySet(copies, settings) {
  return group(copies, settings, (c) => {
    if (c.k) {
      const a = c.k.indexOf('.'), b = c.k.lastIndexOf('.');
      const region = c.k.slice(0, a), setId = c.k.slice(a + 1, b);
      return { key: `${region}.${setId}`, region, setId, name: null };
    }
    const name = String(c.manual?.set || '').trim() || null;
    return { key: `manual:${name || ''}`, region: null, setId: null, name };
  });
}
/** [{key, lang, value, count, counted, open, estimated}] */
export function byLang(copies, settings) {
  return group(copies, settings, (c) => ({ key: c.lang, lang: c.lang }));
}

/**
 * Fortschritt über die übergebenen Karten (= gewähltes Ziel). value: je Platz das wertvollste
 * Exemplar. missingCost: günstigste bepreiste Variante je fehlender Karte, Near Mint, ohne Versand.
 */
export function setProgress(set, cards, copies, settings) {
  const best = new Map();
  for (const c of copies) {
    if (!c.k) continue;
    const p = price(c, settings);
    best.set(c.k, Math.max(best.get(c.k) ?? 0, counts(p.status) ? p.value : 0));
  }
  const out = { owned: 0, total: cards.length || set?.total || 0, value: 0, missingCost: 0, missingUnknown: 0 };
  for (const card of cards) {
    if (best.has(card.k)) { out.owned++; out.value += best.get(card.k); continue; }
    const list = (card.v || []).map((v) => (/1st[ -]?edition/i.test(v.s || '') ? null : marketPrice(card.k, v.id, settings))).filter(Boolean);
    if (list.length) out.missingCost += Math.min(...list.map((p) => p.value));
    else out.missingUnknown++;
  }
  out.value = r2(out.value); out.missingCost = r2(out.missingCost);
  return out;
}

/**
 * Realisierter Gewinn: price − fees − ship − Einstand. Unbekannter Einstand zählt nicht als Gewinn.
 * {gain, gainPct, cost, proceeds, count, unknown, rows:[{id, net, cost, gain, gainPct}]}
 */
export function realized(sales) {
  const out = { gain: 0, gainPct: null, cost: 0, proceeds: 0, count: 0, unknown: 0, rows: [] };
  for (const s of sales) {
    const net = r2((isNum(s.price) ? s.price : 0) - (isNum(s.fees) ? s.fees : 0) - (isNum(s.ship) ? s.ship : 0));
    const cost = isNum(s.copy?.buy) ? s.copy.buy : null;
    const gain = cost === null ? null : r2(net - cost);
    out.rows.push({ id: s.id, net, cost, gain, gainPct: cost > 0 ? (gain / cost) * 100 : null });
    out.proceeds += net;
    if (cost === null) out.unknown++;
    else { out.count++; out.cost += cost; out.gain += gain; }
  }
  out.gain = r2(out.gain); out.cost = r2(out.cost); out.proceeds = r2(out.proceeds);
  out.gainPct = out.cost > 0 ? (out.gain / out.cost) * 100 : null;
  return out;
}
