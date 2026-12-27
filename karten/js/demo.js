// Erfundene Beispielsammlung aus echten Katalogkarten. Nur für den Beispielmodus, wird nie gespeichert.
// Gleicher Katalog und gleicher Tag ergeben immer dieselbe Sammlung.
import * as catalog from './catalog.js';

const DAY = 86400000;
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r2 = (x) => Math.round(x * 100) / 100;
// Sprache, Anzahl, Druckregionen nach Vorliebe, Zahl der Sätze
const PLAN = [['de', 210, ['INT'], 3], ['en', 90, ['INT'], 2], ['ja', 100, ['JP'], 2], ['ko', 40, ['KR', 'JP'], 1], ['zh-Hans', 30, ['CN', 'JP'], 1], ['zh-Hant', 30, ['TW', 'JP'], 1]];

function chooseSets(lang, regions, count, used) {
  const all = catalog.sets();
  for (const region of regions) {
    const fits = all.filter((s) => s.region === region && s.total >= 1 && (region !== 'INT' || !s.langs || s.langs.includes(lang)))
      .sort((a, b) => Number(b.total >= 60) - Number(a.total >= 60) || (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : 1));
    const fresh = fits.filter((s) => !used.has(s));
    if (fits.length) return (fresh.length ? fresh : fits).slice(0, count);
  }
  return [];
}
/** Erfundener Grundpreis: viele günstige, wenige teure Karten; höhere Nummern eher teurer. */
function basePrice(card, total, rnd) {
  const secret = parseInt(String(card.no).replace(/\D/g, ''), 10) > total;
  const u = rnd();
  return r2(secret ? 4 + 90 * u ** 3 : u < 0.72 ? 0.05 + 0.6 * rnd() : u < 0.95 ? 1 + 7 * rnd() : 9 + 45 * rnd());
}

export async function build(today = new Date().toISOString().slice(0, 10)) {
  await catalog.init();
  const end = Date.parse(today + 'T00:00:00Z');
  const ago = (d) => new Date(end - d * DAY).toISOString().slice(0, 10);
  const rnd = random(20261226);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const copies = [], sales = [], wishes = [], albums = [], prices = {}, used = new Set();
  const chosen = PLAN.map(([lang, n, regions, count]) => {
    const list = chooseSets(lang, regions, count, used);
    list.forEach((s) => used.add(s));
    return { lang, n, list };
  });
  await catalog.ensure(chosen.flatMap(({ list }) => list.map((s) => `${s.region}.${s.id}.1`)));
  const id = (p) => `${p}_demo${String(p === 'c' ? copies.length : p === 's' ? sales.length : p === 'w' ? wishes.length : albums.length).padStart(4, '0')}`;

  function priceFor(card, set) {
    if (prices[card.k]) return;
    prices[card.k] = {};
    for (const v of card.v) {
      const r = random(hash(card.k + v.id)), base = basePrice(card, set.total, r) * (/masterball/.test(v.id) ? 6 : /reverse/.test(v.id) ? 1.4 : 1);
      if (r() < 0.04) continue; // auch im Beispiel gibt es offene Preise
      const p = [], hist = [];
      let x = base;
      const drift = (r() - 0.45) * 0.006;
      for (let d = 150; d >= 0; d -= 1) {
        x = Math.max(0.02, x * (1 + drift + (r() - 0.5) * 0.05));
        hist.push(x);
        if (d % 5 === 0 && d <= 120) {
          const mean = (n) => r2(Math.max(0.02, hist.slice(-n).reduce((a, b) => a + b, 0) / n));
          p.push([ago(d), r2(Math.max(0.02, x)), mean(30), mean(7), mean(1), r2(Math.max(0.02, x * 0.6))]);
        }
      }
      prices[card.k][v.id] = { cm: v.cm ?? null, p };
    }
  }
  function makeCopy(card, lang, extra) {
    const variant = card.v.length > 1 && rnd() < 0.02 ? null : (card.v.length > 1 && rnd() < 0.3 ? pick(card.v) : card.v[0])?.id ?? null;
    const last = prices[card.k][variant || card.v[0]?.id]?.p.at(-1)?.[1] ?? 1;
    const u = rnd(), bought = Math.floor(rnd() * 400) + 1, dated = rnd() < 0.8;
    const c = {
      id: id('c'), k: card.k, manual: null, variant, lang, cond: u < 0.75 ? 'NM' : u < 0.9 ? 'EX' : u < 0.95 ? 'GD' : u < 0.98 ? 'LP' : 'PL',
      grade: null, first: false, buy: rnd() < 0.75 ? r2(last * (0.5 + rnd() * 0.8)) : null, buyDate: dated ? ago(bought) : null,
      album: null, slot: null, photo: null, thumb: null, note: '', own: [], created: ago(dated ? bought : 60) + 'T12:00:00.000Z', ...extra,
    };
    if (['ko', 'zh-Hans', 'zh-Hant'].includes(lang) && rnd() < 0.4) c.own = [[ago(70), r2(last * 0.8)], [ago(Math.floor(rnd() * 30)), r2(last * (0.7 + rnd() * 0.3))]];
    if (rnd() < 0.012) { c.grade = { by: pick(['PSA', 'CGC', 'BGS']), note: pick(['10', '9', '8']) }; if (c.buy != null) c.buy = r2(15 + rnd() * 90); if (rnd() < 0.6) c.own = [[ago(20), r2((c.buy ?? 50) * (0.8 + rnd() * 0.7))]]; }
    return c;
  }

  for (const { lang, n, list } of chosen) {
    const pool = [];
    for (const s of list) for (const card of await catalog.cardsOf(s)) if (lang !== 'de' || card.n.de || list.length === 1) pool.push([card, s]);
    if (!pool.length) continue;
    const first = pool.filter(([, s]) => s === list[0]);
    let album = null;
    if (['de', 'ja'].includes(lang)) {
      const s = list[0], per = 9;
      album = { id: id('a'), name: (s.n[lang] || s.n.en || s.id) + (lang === 'ja' ? ' (Japanisch)' : ''), kind: 'set', setId: s.id, lang, pages: Math.max(1, Math.ceil(first.length / per)), per, order: albums.length };
      albums.push(album);
    }
    const order = pool.map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const filled = new Set();
    for (let i = 0; i < n; i++) {
      const [card, s] = order[i % order.length];
      priceFor(card, s);
      const slot = album && s === list[0] ? first.findIndex(([c]) => c === card) : -1;
      const free = slot >= 0 && !filled.has(slot);
      if (free) filled.add(slot);
      copies.push(makeCopy(card, lang, free ? { album: album.id, slot } : {}));
    }
    const rest = order.slice(n);
    for (const [card, s] of rest.slice(0, 2)) {
      priceFor(card, s);
      wishes.push({ id: id('w'), k: card.k, manual: null, variant: null, lang, max: rnd() < 0.6 ? r2(1 + rnd() * 20) : null, note: '', created: ago(30) + 'T12:00:00.000Z' });
    }
    for (const [card, s] of rest.slice(2, 4)) {
      priceFor(card, s);
      const copy = makeCopy(card, lang, { id: `c_demosold${sales.length}`, buyDate: ago(200), created: ago(200) + 'T12:00:00.000Z' });
      const price = r2(2 + rnd() * 25);
      sales.push({ id: id('s'), copy, date: ago(5 + Math.floor(rnd() * 90)), price, fees: r2(price * 0.05), ship: 1.25 });
    }
  }
  if (!copies.length) throw new Error('Die Beispielsammlung konnte nicht geladen werden, weil der Katalog keine Karten liefert.');
  const loose = copies.filter((c) => !c.album && c.lang === 'en').slice(0, 24);
  const free = { id: id('a'), name: 'Lieblingskarten', kind: 'free', setId: null, lang: null, pages: 4, per: 9, order: albums.length };
  albums.push(free);
  loose.forEach((c, slot) => { c.album = free.id; c.slot = slot + Math.floor(slot / 7); });
  return { copies, sales, wishes, albums, settings: {}, prices: { updated: today, cards: prices } };
}
