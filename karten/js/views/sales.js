// Verkäufe: #verkauft
import * as store from '../store.js';
import * as value from '../value.js';
import { esc, eur, date, plural, icon, names, setInfo, langChip, delta, row, empty } from '../ui.js';
import { put, done, oops } from './detail.js';

export const id = 'sales', title = 'Verkäufe';
let root = null, bye = null, kind = '';

export function render(el) {
  root = el; kind = ''; bye?.abort(); bye = new AbortController();
  el.addEventListener('click', onClick, { signal: bye.signal });
  paint();
}
export function update() { paint(); }
export function destroy() { bye?.abort(); root = null; }

function paint() {
  const { sales, status } = store.state, want = sales.length ? 'full' : status === 'loading' ? 'wait' : 'empty';
  if (want !== kind) {
    kind = want;
    root.innerHTML = want === 'full' ? '<div class="spread sa"><section class="fenster"><h1>Verkäufe</h1><div id="sa-sum"></div><div id="sa-years"></div></section><section class="fenster" id="sa-list"></section></div>'
      : want === 'wait' ? '<section class="fenster"><h1>Verkäufe</h1><p class="mut" role="status">Deine Sammlung wird geladen …</p></section>'
        : `<section class="fenster sa-none"><h1 class="sr">Verkäufe</h1>${empty({ title: 'Noch nichts verkauft', text: 'Öffne eine Karte und wähle „Verkaufen“. Hier steht dann dein Gewinn: Verkaufspreis minus Gebühren, Versand und Kaufpreis.', action: { label: 'Zur Sammlung', href: '#karten', icon: 'cards' } })}</section>`;
  }
  if (want !== 'full') return;
  const r = value.realized(sales), by = new Map(r.rows.map((x) => [x.id, x])), years = new Map();
  for (const s of sales) { const y = String(s.date).slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(s); }
  put(document.getElementById('sa-sum'), `<p class="mut">Gewinn</p>${r.count ? `<p class="sa-big">${delta(r.gain, null)}</p>` : '<p class="pixel hm-none">Noch offen</p>'}
    <p class="line between hm-sub"><span>${plural(sales.length, 'Verkauf', 'Verkäufe')}</span><span>${esc(eur(r.proceeds))} eingenommen</span></p>${r.unknown ? `<p class="sm mut">${r.unknown === 1 ? 'Ein Verkauf ohne Kaufpreis fehlt' : `${r.unknown} Verkäufe ohne Kaufpreis fehlen`} im Gewinn.</p>` : ''}`);
  put(document.getElementById('sa-years'), years.size < 2 ? '' : `<table class="t sa-table"><thead><tr><th scope="col">Jahr</th><th scope="col">Verkäufe</th><th scope="col">Eingenommen</th><th scope="col">Gewinn</th></tr></thead><tbody>${[...years].map(([y, list]) => { const x = value.realized(list); return `<tr><th scope="row">${esc(y)}</th><td class="num">${list.length}</td><td class="num">${esc(eur(x.proceeds))}</td><td>${x.count ? delta(x.gain, null) : '–'}</td></tr>`; }).join('')}</tbody></table>`);
  put(document.getElementById('sa-list'), [...years].map(([y, list]) => `<h2>${esc(y)}</h2><div class="rows">${list.map((s) => {
    const x = by.get(s.id), cut = (s.fees || 0) + (s.ship || 0);
    return row(s, { href: null, orig: false, sub: `${langChip(s.copy.lang)}<span>${esc(setInfo(s).label)}</span><span>${esc(date(s.date))}</span><span>${esc(eur(s.price))}${cut ? ` abzüglich ${esc(eur(cut))}` : ''}</span>`,
      right: `<span class="sa-end"><span class="sa-gain">${x.gain === null ? `<span class="num">${esc(eur(x.net))}</span><small>Kaufpreis fehlt</small>` : `${delta(x.gain, null)}<small>bei ${esc(eur(x.cost))} Kaufpreis</small>`}</span><button type="button" class="icb" data-undo="${esc(s.id)}" id="su-${esc(s.id)}" aria-label="Verkauf von ${esc(names(s).main)} rückgängig machen" title="Verkauf rückgängig machen">${icon('undo')}</button></span>` });
  }).join('')}</div>`).join(''));
}
async function onClick(e) {
  const b = e.target.closest('[data-undo]'); if (!b || b.getAttribute('aria-busy')) return;
  const s = store.state.sales.find((x) => x.id === b.dataset.undo); if (!s) return;
  b.setAttribute('aria-busy', 'true');
  try { await store.unsell(s.id); done(`${names(s).main} ist wieder in deiner Sammlung.`); } catch (x) { oops(x); }
  b.removeAttribute('aria-busy');
}
