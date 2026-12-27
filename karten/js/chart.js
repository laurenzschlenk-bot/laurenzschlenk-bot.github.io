// Diagramme ohne Bibliothek. Übersicht: docs/06-komponenten.md
import { esc, eur, date, icon, isHidden, langChip } from './ui.js';

const DAY = 864e5;
const t = iso => Date.UTC(+iso.slice(0, 4), iso.slice(5, 7) - 1, +iso.slice(8, 10));
const ok = v => typeof v === 'number' && Number.isFinite(v);
const observers = new WeakMap();

/* Eingabe vereinheitlichen: Zeilen aus value.series() oder [{name, kind, points}] */
function normal(series) {
  series = series || [];
  if (series[0]?.date || !series.length) {
    const out = [{ name: 'Wert', kind: 'value', points: series.map(r => [r.date, r.value]) }];
    if (series.some(r => ok(r.cost) && r.cost > 0)) out.push({ name: 'Kaufpreis', kind: 'cost', points: series.map(r => [r.date, r.cost]) });
    return out;
  }
  return series.map((s, i) => ({ name: s.name || 'Wert', kind: s.kind || (i ? 'cost' : 'value'), points: (s.points || []).map(p => Array.isArray(p) ? p : [p.date, p.value]) }));
}
const STEPS = [.01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 1e5];

/* Messtage auf gleich breite Zeitfächer verteilen. Leere Fächer bleiben leer, mehrere Tage im selben Fach zeigen den letzten. */
function slots(days, max, min) {
  const x = days.map(t), x0 = x[0], span = x.at(-1) - x0, gaps = x.slice(1).map((v, i) => v - x[i]).sort((a, b) => a - b);
  let unit = gaps.length ? gaps.length < 12 ? gaps[0] : gaps[gaps.length >> 1] : 7 * DAY;
  if (span / unit + 1 > max) unit = span / (max - 1);
  const at = x.map(v => Math.round((v - x0) / unit)), cols = new Map(); days.forEach((d, i) => cols.set(at[i], d));
  return { n: Math.max(min, at.at(-1) + 1), cols: [...cols].map(([i, d]) => ({ i, d })) };
}

/**
 * Verlauf aus Blöcken: eine Säule je Messtag, an der Zeitachse maßstäblich, Nulllinie unten.
 * o: {series, range:Tage|null, label, height, table:true, empty, format} → {update(o), destroy()}
 */
export function lineChart(el, o) {
  observers.get(el)?.disconnect();
  el.classList.add('chart');
  let lastW = 0, S = [], days = [], maps = [], cols = [], cur = 0, tableOpen = false, plot = null;
  const fmt = v => (o.format || eur)(v);

  function data() {
    S = normal(o.series); days = [...new Set(S.flatMap(s => s.points.filter(p => ok(p[1])).map(p => p[0])))].sort();
    if (o.range && days.length) { const from = t(days.at(-1)) - o.range * DAY; days = days.filter(d => t(d) >= from); }
    const set = new Set(days); maps = S.map(s => new Map(s.points.filter(p => ok(p[1]) && set.has(p[0]))));
  }
  function draw() {
    data(); plot = null;
    if (!days.length) { el.innerHTML = `<p class="say">${esc(o.empty || 'Noch keine Messpunkte. Der Verlauf beginnt mit dem ersten Preis.')}</p>`; return; }
    const W = Math.floor(el.clientWidth); lastW = W; if (!W) return;
    const top = Math.max(...maps.flatMap(m => [...m.values()]), .01), hidden = isHidden() && !o.format;
    const axis = v => hidden ? '•••' : o.format ? o.format(v) : (v % 1 ? eur(v) : v.toLocaleString('de-DE') + '\u00a0€');
    // Maßstab: 1 Block ist ein runder Betrag; zwei Blöcke nebeneinander, wenn die Säule breit genug ist
    const scale = two => { const E = STEPS.find(e => top / e / two <= 13) || top / two / 13, R = Math.ceil(top / E / two - 1e-9) + 1; let a = Math.floor(top / E / two) || 1; if (a > 2) a -= a % 2; return { E, R, mark: a > 1 ? [a, a / 2] : [a] }; };
    const room = Math.max(...[1, 2].flatMap(k => scale(k).mark.map(m => axis(+(m * k * scale(k).E).toFixed(2)).length))) * 7.4 + 8, P = W - room;
    const f = slots(days, Math.min(104, Math.floor(P / 6)), Math.max(12, Math.min(26, Math.floor(P / 34)))); cols = f.cols; cur = cols.length - 1;
    const pitch = Math.floor(P / f.n), gap = pitch >= 16 ? 3 : pitch >= 8 ? 2 : 1, two = pitch - gap >= 13 ? 2 : 1, bw = two === 2 ? Math.floor((pitch - gap - 1) / 2) : pitch - gap;
    const { E, R, mark } = scale(two), rh = Math.max(7, Math.floor((o.height || (W < 480 ? 150 : 230)) / R)), H = R * rh - 1, yOf = v => H - v / E / two * rh;
    const cell = (c, x, row, part = 1) => { const h = Math.max(2, Math.round((rh - 1) * part)); return `<rect class="${c}" x="${x}" y="${(R - row) * rh - 1 - h}" width="${bw}" height="${h}"/>`; };
    const byCol = new Map(cols.map((c, i) => [c.i, i])), main = maps[0]; let g = '';
    for (let i = 0; i < f.n; i++) {
      const x = i * pitch, k = byCol.get(i), v = k == null ? null : main.get(cols[k].d), n = ok(v) ? v / E : 0; let s = '';
      for (let j = 0; j < R * two; j++) { const X = x + (j % two) * (bw + 1), row = Math.floor(j / two), part = Math.min(1, n - j); s += part >= 1 ? cell('on', X, row) : cell('off', X, row) + (part > .12 ? cell('on', X, row, Math.ceil(part * 4) / 4) : ''); }
      if (k != null) maps.slice(1).forEach(m => { const c = m.get(cols[k].d); if (ok(c)) s += `<rect class="cost" x="${x - 1}" y="${Math.max(0, Math.round(yOf(c)) - 2)}" width="${pitch}" height="3"/>`; });
      g += `<g${k == null ? '' : ` data-c="${k}"`}>${s}</g>`;
    }
    const first = days[0], last = days.at(-1), used = (cols.at(-1).i + 1) * pitch, tight = used < 150;
    const text = days.length === 1 ? 'Der erste Messtag. Jede Woche kommt eine Säule dazu.' : days.length < 8 || o.range && (t(last) - t(first)) / DAY < o.range - 1.5 ? `Aufzeichnung seit ${date(first)}, ${days.length} Messtage.` : '';
    el.innerHTML = `<div class="lesen" aria-hidden="true"></div><div class="plot" role="slider" tabindex="0" aria-label="${esc(`${o.label || S[0].name}, Messtage`)}" aria-valuemin="1" aria-valuemax="${cols.length}"><svg class="c" width="${P}" height="${H}" aria-hidden="true">${g}</svg>${mark.map(m => `<span class="achse" aria-hidden="true" style="top:${yOf(m * two * E).toFixed(0)}px">${esc(axis(+(m * two * E).toFixed(2)))}</span>`).join('')}</div>` +
      `<div class="tage" aria-hidden="true" style="width:${tight ? P : used - gap}px"><span>${date(first)}</span>${days.length > 1 && !tight ? `<span>${date(last)}</span>` : ''}</div>` +
      `<p class="say">${hidden ? '' : `1 Block = ${esc(axis(E))}. `}${esc(text)}</p>` +
      (o.table === false || days.length < 2 ? '' : `<details${tableOpen ? ' open' : ''}><summary>${icon('right')}Werte als Tabelle</summary><div class="tbl" tabindex="0"></div></details>`);
    plot = el.querySelector('.plot'); show(cur, true);
    const det = el.querySelector('details'); if (det) { det.addEventListener('toggle', () => { tableOpen = det.open; fill(det); }); if (det.open) fill(det); }
    const near = e => { const i = (e.clientX - plot.getBoundingClientRect().left) / pitch - .5; let b = 0; cols.forEach((c, k) => { if (Math.abs(c.i - i) < Math.abs(cols[b].i - i)) b = k; }); show(b); };
    plot.addEventListener('pointermove', near); plot.addEventListener('pointerdown', near);
    plot.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') show(cols.length - 1); }); plot.addEventListener('blur', () => show(cols.length - 1));
    plot.addEventListener('keydown', e => {
      const p = Math.max(1, Math.round(cols.length / 10)), to = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: cols.length - 1, PageUp: cur - p, PageDown: cur + p }[e.key];
      if (to == null || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); show(to);
    });
  }
  function fill(det) {
    const box = det.querySelector('.tbl'); if (!det.open || box.firstChild) return;
    box.innerHTML = `<table><thead><tr><th scope="col">Tag</th>${S.map(s => `<th scope="col">${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${[...days].reverse().map(d => `<tr><th scope="row">${date(d)}</th>${maps.map(m => `<td>${esc(m.has(d) ? fmt(m.get(d)) : '–')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function show(i, force) {
    i = Math.max(0, Math.min(cols.length - 1, i)); if (i === cur && !force) return; cur = i; const d = cols[i].d;
    plot.querySelector('.hier')?.classList.remove('hier'); plot.querySelector(`[data-c="${i}"]`)?.classList.add('hier');
    el.querySelector('.lesen').innerHTML = `<span>${date(d, 'long')}</span><b>${esc(maps[0].has(d) ? fmt(maps[0].get(d)) : '–')}</b>` + S.slice(1).map((s, j) => maps[j + 1].has(d) ? `<span class="k">${esc(s.name)} ${esc(fmt(maps[j + 1].get(d)))}</span>` : '').join('');
    plot.setAttribute('aria-valuenow', i + 1); plot.setAttribute('aria-valuetext', date(d, 'long') + ': ' + S.map((s, j) => maps[j].has(d) ? `${s.name} ${fmt(maps[j].get(d))}` : '').filter(Boolean).join(', '));
  }
  const redraw = () => { const f = document.activeElement === plot; draw(); if (f) plot?.focus({ preventScroll: true }); };
  let raf = 0;
  const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (days.length && Math.floor(el.clientWidth) !== lastW) redraw(); }); });
  observers.set(el, ro); draw(); ro.observe(el);
  return { update(n) { o = { ...o, ...n }; redraw(); }, destroy() { ro.disconnect(); cancelAnimationFrame(raf); el.innerHTML = ''; } };
}

/** Waagrechte Balken. rows: [{label, lang, value, text, sub, href}] ; ohne text wird der Betrag gezeigt */
export function bars(el, rows, { label = '', empty = 'Noch keine Werte.' } = {}) {
  if (!rows?.length) { el.innerHTML = `<p class="mut">${esc(empty)}</p>`; return; }
  const max = Math.max(...rows.map(r => ok(r.value) ? r.value : 0), 0);
  el.classList.add('bars'); if (label) { el.setAttribute('role', 'group'); el.setAttribute('aria-label', label); }
  el.innerHTML = rows.map(r => {
    const w = ok(r.value) && max > 0 ? Math.max(0, r.value) / max * 100 : 0, T = r.href ? 'a' : 'div';
    return `<${T}${r.href ? ` href="${esc(r.href)}"` : ''}><span class="lb">${r.lang ? langChip(r.lang) : esc(r.label)}</span><span class="tr" aria-hidden="true"><i class="${w ? '' : 'zero'}" style="width:${w.toFixed(1)}%"></i></span><span class="v"><span class="num">${esc(r.text ?? (ok(r.value) ? eur(r.value) : 'offen'))}</span>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span></${T}>`;
  }).join('');
}
