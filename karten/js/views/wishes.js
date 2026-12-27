// Wunschliste. #wunsch--<k> öffnet das Formular gleich mit dieser Karte.
import * as store from '../store.js';
import * as catalog from '../catalog.js';
import * as value from '../value.js';
import { go } from '../app.js';
import { esc, eur, icon, link, names, setInfo, face, tag, langChip, langName, field, segmented, note, empty, toast, sheet, plural, parseMoney, today, isHidden } from '../ui.js';
import { pickCard, variants, variantLabel, isEstimate, condPick, condName, showErrs, clearErr, albumOptions, places } from './add.js';

export const id = 'wishes', title = 'Wunschliste';
const $ = (i) => document.getElementById(i);
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
let el = null, sort = 'treffer';

/** Marktpreis eines Wunsches; ohne feste Variante zählt die günstigste. */
export function wishPrice(w) {
  const card = w.k && catalog.peek(w.k); if (!card) return null;
  const list = (w.variant ? [w.variant] : card.v.map((v) => v.id)).map((v) => value.marketPrice(w.k, v, store.state.settings)).filter((p) => isNum(p?.value));
  if (!list.length) return null;
  const p = list.reduce((a, b) => (b.value < a.value ? b : a));
  return { ...p, from: !w.variant && card.v.length > 1, est: isEstimate(w.k, w.lang) };
}
const hit = (w) => { const p = wishPrice(w); return isNum(w.max) && p && p.value <= w.max ? w.max - p.value : null; };

export async function render(box, params) {
  el = box; await draw();
  const k = (params || []).find((x) => x.includes('.'));
  if (k) edit(null, { k });
}
export const update = () => draw();
export function navigate(_, params) { const k = (params || []).find((x) => x.includes('.')); if (k) edit(null, { k }); }
export function destroy() { el = null; }

async function draw() {
  if (!el) return;
  const list = store.state.wishes, hits = list.filter((w) => hit(w) !== null), open = list.filter((w) => isNum(w.max) && wishPrice(w));
  const order = { treffer: (a, b) => (hit(b) !== null) - (hit(a) !== null) || (hit(b) ?? 0) - (hit(a) ?? 0) || (a.created < b.created ? 1 : -1), neu: (a, b) => (a.created < b.created ? 1 : -1), name: (a, b) => names(a).main.localeCompare(names(b).main, 'de') }[sort];
  const body = !list.length ? `<div class="spread one"><section class="page">${empty({ kind: 'wish', title: 'Noch keine Wünsche', text: 'Trage Karten ein, die dir fehlen. Mit einem Wunschpreis siehst du hier, sobald der Marktpreis darunter liegt.', action: { label: 'Karte wünschen', id: 'w-first', icon: 'plus' } })}</section></div>`
    : `<div class="spread one"><section class="page"><div class="w-top"><p>${hits.length ? `<b>${plural(hits.length, 'Karte', 'Karten')} zum Wunschpreis</b>` : open.length ? 'Zurzeit keine Karte zum Wunschpreis' : 'Setze einen Wunschpreis, dann zeigt die Liste, was sich lohnt.'}<span class="mut sm">${esc(asOf())}</span></p>${list.length > 2 ? segmented({ id: 'w-sort', label: 'Sortierung', value: sort, options: [['treffer', 'Günstig'], ['neu', 'Neueste'], ['name', 'Name']] }) : ''}</div>
      <ul class="er-wishes">${[...list].sort(order).map(item).join('')}</ul></section></div>`;
  el.innerHTML = `<div class="toolbar"><h1>Wunschliste</h1>${list.length ? `<button type="button" class="btn" id="w-add">${icon('plus')}Karte wünschen</button>` : ''}</div>${body}`;
  for (const i of ['w-add', 'w-first']) $(i)?.addEventListener('click', add);
  $('w-sort')?.addEventListener('change', (e) => { sort = e.target.value; const v = $(`w-sort-${['treffer', 'neu', 'name'].indexOf(sort)}`)?.id; draw().then(() => $(v)?.focus()); });
  el.querySelector('.er-wishes')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]'); if (!b) return; const w = store.state.wishes.find((x) => x.id === b.closest('[data-w]').dataset.w); if (!w) return;
    if (b.dataset.do === 'buy') buy(w); else edit(w);
  });
}
const asOf = () => { const u = value.updated(); return u ? `Marktpreise für Near Mint, Stand ${u.split('-').reverse().join('.')}` : 'Noch keine Marktpreise geladen'; };
function item(w) {
  const n = names(w), i = setInfo(w), p = wishPrice(w), under = hit(w), v = variantLabel(w.k, w.variant), card = w.k && catalog.peek(w.k), id = esc(w.id);
  const t = p ? tag((p.est ? '≈\u00a0' : '') + (p.from ? 'ab\u00a0' : '') + eur(p.value), { kind: p.est ? 'est' : p.stale ? 'stale' : '', ic: !p.est && p.stale ? 'clock' : undefined, sr: p.est ? 'geschätzt' : undefined }) : tag('offen', { kind: 'none' });
  const word = !isNum(w.max) || !p ? '' : under === null ? isHidden() ? 'Noch darüber' : `${eur(p.value - w.max)} zu teuer`
    : `${icon('check')}<span>${isHidden() || under < .005 ? 'Zum Wunschpreis' : `${eur(under)} darunter`}${p.est ? ', geschätzt' : ''}</span>`;
  return `<li class="er-wish${under !== null ? ' er-under' : ''}" data-w="${id}"><button type="button" class="zeile w-main" data-do="edit" id="we-${id}">${face(w, { size: 's', alt: '' })}<span class="w-txt"><b>${esc(n.main)}</b>${n.orig ? `<span class="mut sm" lang="${esc(n.origLang)}">${esc(n.orig)}</span>` : ''}<span class="mut sm">${langChip(w.lang)} ${esc([i.label, v || (card?.v.length > 1 ? 'Variante egal' : '')].filter(Boolean).join(' · '))}</span>${w.note ? `<span class="sm">${esc(w.note)}</span>` : ''}</span>
    <span class="w-price"><span><small>Aktuell</small>${t}</span><span><small>Wunschpreis</small>${isNum(w.max) ? tag(eur(w.max)) : tag('keiner', { kind: 'none' })}</span></span><span class="sr">Wunsch bearbeiten</span></button>
    <div class="w-foot"><p class="w-state${under !== null ? ' yes' : ''}">${word}</p><button type="button" class="btn ${under !== null ? 'primary' : ''}" data-do="buy" id="wb-${id}" aria-label="${esc(n.main)} gekauft">${icon('check')}Gekauft</button></div></li>`;
}
async function add() {
  const p = await pickCard({ title: 'Welche Karte wünschst du dir?', lang: store.state.wishes.at(-1)?.lang || 'de' });
  if (!p) return;
  const w = /\d/.test(p.text || '') ? { no: p.text.split(/\s+/).find((x) => /\d/.test(x)), name: p.text.split(/\s+/).filter((x) => !/\d/.test(x)).join(' ') } : { name: p.text || '', no: '' };
  edit(null, p.k ? { k: p.k, lang: p.lang } : { lang: p.lang, m: { orig: '', set: '', ...w } });
}
const REGION_LANG = { JP: 'ja', KR: 'ko', CN: 'zh-Hans', TW: 'zh-Hant' };
async function edit(w, start = {}) {
  const k = w?.k || start.k || null; if (k) { const c = await catalog.card(k).catch(() => null); if (!c && !w) return toast('Diese Karte ließ sich nicht aus dem Katalog laden.'); }
  if (!el) return;
  const m = { name: '', orig: '', set: '', no: '', ...(w?.manual || start.m || {}) }, s0 = catalog.setOf(k);
  let lang = w?.lang || start.lang || REGION_LANG[s0?.region] || (s0?.langs?.length && !s0.langs.includes('de') ? s0.langs[0] : 'de');
  const card = k && catalog.peek(k), d = { k, variant: w ? w.variant : card?.v.length === 1 ? card.v[0].id : null, lang };
  const dup = !w && k && store.state.wishes.find((x) => x.k === k && x.lang === lang), have = k ? store.state.copies.filter((c) => c.k === k && c.lang === lang).length : 0;
  const newId = w?.id || store.newId('w');
  const s = sheet({
    title: w ? 'Wunsch bearbeiten' : 'Karte wünschen', body: `<form class="stack" id="wf" novalidate>${k ? `<div class="er-chosen"><span class="er-pic1">${face({ k, lang }, { size: 'm', alt: '' })}</span><div><h3>${esc(names({ k, lang }).main)}</h3><p class="mut sm">${esc(setInfo({ k }).label)} · ${esc(setInfo({ k }).name)}</p></div></div>` : `<div class="fields er-two">${[['name', 'Name'], ['orig', 'Originalname'], ['no', 'Nummer'], ['set', 'Set']].map(([f, l]) => field({ id: 'wf-' + (f === 'set' ? 'setname' : f), label: l, value: m[f], attrs: { 'data-m': f, autocomplete: 'off' } })).join('')}</div>`}
      ${dup ? note('Diese Karte steht schon auf deiner Wunschliste.') : ''}${have ? note(`Du hast sie schon ${have}×.`, { ic: 'stack' }) : ''}
      <div class="fields er-two">${field({ id: 'wf-max', label: 'Wunschpreis', type: 'money', value: w?.max ?? '', placeholder: 'keiner', hint: marketHint(d) })}
      ${field({ id: 'wf-lang', label: 'Sprache', type: 'select', value: lang, options: ['de', 'en', 'ja', 'ko', 'zh-Hans', 'zh-Hant'].map((l) => [l, langName(l)]) })}</div>
      ${variants('wf', d).replace('</legend>', `</legend><label class="er-var"><input type="radio" name="wf-variant" value=""${d.variant ? '' : ' checked'}><span>Egal, die günstigste zählt</span></label>`)}
      ${field({ id: 'wf-note', label: 'Notiz', value: w?.note || '', attrs: { autocomplete: 'off' } })}</form>`,
    focus: k ? '#wf-max' : m.name ? '#wf-no' : '#wf-name',
    actions: [w ? { label: 'Entfernen', icon: 'trash', kind: 'quiet', onClick: () => remove(w) } : { label: 'Abbrechen' }, { label: w ? 'Speichern' : 'Auf die Liste', kind: 'primary', id: 'wf-ok', onClick: () => send() }],
  });
  const f = $('wf'); f.addEventListener('input', (e) => clearErr(e.target));
  f.addEventListener('submit', (e) => { e.preventDefault(); $('wf-ok').click(); });
  async function send() {
    const max = parseMoney($('wf-max').value), errs = [], man = { ...m };
    f.querySelectorAll('[data-m]').forEach((n) => { man[n.dataset.m] = n.value.trim(); });
    if (!k && !man.name && !man.orig) errs.push(['name', 'Bitte einen Namen eintragen.']);
    if (Number.isNaN(max)) errs.push(['max', 'Das ist kein Betrag, z. B. 12,50.']);
    if (errs.length) { showErrs('wf', errs); return false; }
    const one = card?.v.length === 1 ? card.v[0].id : null;
    await store.saveWish({ id: newId, k, manual: k ? null : man, variant: f.querySelector('[name=wf-variant]:checked')?.value || one, lang: $('wf-lang').value, max, note: $('wf-note').value.trim(), created: w?.created || new Date().toISOString() });
    s.close(); toast(w ? 'Wunsch gespeichert.' : `${names({ k, manual: k ? null : man }).main} steht auf der Wunschliste.`, w ? {} : { undo: () => store.removeWish(newId) });
    return true;
  }
}
const marketHint = (d) => { const p = d.k && wishPrice(d); return p ? `Aktuell ${p.est ? 'etwa ' : p.from ? 'ab ' : ''}${eur(p.value)}` : ''; };
/** Aus dem Dialog heraus; ein Fehler erscheint dort. */
async function remove(w) { await store.removeWish(w.id); setTimeout(() => toast(`${names(w).main} ist von der Liste.`, { undo: () => store.saveWish(w) })); }
/** Aus dem Wunsch wird ein Exemplar */
function buy(w) {
  const card = w.k && catalog.peek(w.k), d = { k: w.k, variant: w.variant || (card?.v.length === 1 ? card.v[0].id : null), lang: w.lang }, newId = store.newId('c');
  let saved = null;
  const s = sheet({
    title: 'Gekauft', body: `<form class="stack" id="bf" novalidate><div class="er-chosen"><span class="er-pic1">${face(w, { size: 'm', alt: '' })}</span><div><h3>${esc(names(w).main)}</h3><p class="mut sm">${langChip(w.lang)} ${esc(setInfo(w).label)}</p></div></div>
      ${variants('bf', d)}<div>${condPick('bf', 'NM')}<p class="hint er-condname" id="bf-condname"></p></div>
      <div class="fields er-two">${field({ id: 'bf-buy', label: 'Kaufpreis', type: 'money', value: '', placeholder: 'offen' })}${field({ id: 'bf-buydate', label: 'Kaufdatum', type: 'date', value: today(), attrs: { max: today() } })}</div>
      ${field({ id: 'bf-album', label: 'Ordner', type: 'select', value: store.state.albums.find((a) => a.kind === 'set' && a.setId === catalog.setOf(w.k)?.id && (!a.lang || a.lang === w.lang))?.id || '', options: albumOptions() })}</form>`,
    focus: '#bf-buy', actions: [{ label: 'Abbrechen' }, { label: 'In die Sammlung', kind: 'primary', id: 'bf-ok', onClick: () => send() }],
  });
  const f = $('bf'); condName('bf', 'NM');
  f.addEventListener('input', (e) => { clearErr(e.target); if (e.target.name === 'bf-cond') condName('bf', e.target.value); });
  f.addEventListener('submit', (e) => { e.preventDefault(); $('bf-ok').click(); });
  async function send() {
    const v = f.querySelector('[name=bf-variant]:checked')?.value || d.variant, buy_ = parseMoney($('bf-buy').value), day = $('bf-buydate').value, errs = [];
    if (card?.v.length > 1 && !v) errs.push(['variant', 'Bitte die Variante wählen, davon hängt der Preis ab.']);
    if (Number.isNaN(buy_)) errs.push(['buy', 'Das ist kein Betrag, z. B. 12,50.']);
    if (day > today()) errs.push(['buydate', 'Das Datum liegt in der Zukunft.']);
    if (errs.length) { showErrs('bf', errs); return false; }
    if (!saved) {
      const [spot] = await places($('bf-album').value, [w.k]);
      saved = await store.saveCopy({ id: newId, k: w.k, manual: w.manual, variant: v, lang: w.lang, cond: f.querySelector('[name=bf-cond]:checked').value, buy: buy_, buyDate: day || null, note: w.note, ...spot, created: new Date().toISOString() });
    }
    try { await store.removeWish(w.id); } catch (e) { throw new Error('Die Karte ist in der Sammlung, steht aber noch auf der Wunschliste. ' + e.message); }
    s.close(); go(link('karte', newId));
    toast(`${names(w).main} ist jetzt in deiner Sammlung.`, { undo: async () => { await store.saveWish(w); await store.removeCopies([newId]); go('#wunsch'); } });
    return true;
  }
}
