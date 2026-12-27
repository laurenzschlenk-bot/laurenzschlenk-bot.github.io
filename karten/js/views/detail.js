// Einzelne Karte: #karte--<id>
import * as store from '../store.js';
import * as value from '../value.js';
import * as catalog from '../catalog.js';
import * as platform from '../platform.js';
import * as market from '../market.js';
import { go } from '../app.js';
import {
  esc, eur, date, today, plural, parseMoney, icon, names, setInfo, LANGS, langName, langChip, face, priceTag, psaTag, delta, row,
  field, empty, toast, sheet, insert, turnCard, preload, link, isHidden,
} from '../ui.js';
import { KINDS as ARTEN, kindsOf, kindName, band, legend } from '../kinds.js';
import { lineChart } from '../chart.js';

export const id = 'detail';
export const title = (params) => { const c = find(params?.[0]); return c ? names(c).main : 'Karte'; };

/* ---------- Gemeinsames für die Wert-Ansichten ---------- */
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const find = (cid) => store.state.copies.find((c) => c.id === cid) || null;
const $ = (n) => document.getElementById(n);
const drawn = new WeakMap();
/** Setzt HTML nur, wenn es sich geändert hat: Bilder flackern nicht, Fokus und Aufklappstände bleiben. */
export function put(el, html) {
  if (!el) return false;
  const key = html.replace(/ data-face="f\d+"/g, '');
  if (drawn.get(el) === key) return false;
  drawn.set(el, key); el.innerHTML = html; el.hidden = !html;
  return true;
}
let order = null; // {ids, label, href, fresh}: Reihenfolge, aus der die Karte geöffnet wurde
/** Vor dem Öffnen einer Karte rufen, damit „vorige/nächste" der sichtbaren Liste folgt. */
export function setOrder(ids, label, href) { order = { ids: [...ids], label, href, fresh: true }; }

export const CONDS = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' };
const TYPES = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse', metal: 'Metall' };
const vName = (v) => v.l || TYPES[v.t] || v.t || v.id;
export function variantName(c) {
  if (c.manual || !c.k) return c.variant || '';
  const list = catalog.peek(c.k)?.v || [];
  const v = list.find((x) => x.id === c.variant) || (!c.variant && list.length === 1 ? list[0] : null);
  return v ? vName(v) : c.variant || '';
}
/** Warum fehlt der Preis? Kurz für Listen. */
export const WHY = { graded: 'Gegradet, eigener Preis nötig', first: '1. Edition, eigener Preis nötig', variant: 'Variante wählen', noprice: 'Kein Marktpreis bekannt', nocard: 'Von Hand angelegt', loading: 'Wird geladen' };

/* ---------- Zustand der Ansicht ---------- */
let root = null, cur = '', chart = null, busy = false, formKey = '', photoOk = null, bye = null, lastToast = null;
const dirty = new Set();
/** Nur eine Rückgängig-Meldung zugleich: „Rückgängig“ nimmt stets die letzte Änderung zurück. */
export const done = (text, undo = true) => { lastToast?.close(); lastToast = toast(text, { undo }); };
export const oops = (e) => { lastToast?.close(); lastToast = toast(e?.message || 'Das hat nicht geklappt.'); };

export function render(el, params) {
  root = el; cur = params?.[0] || ''; formKey = ''; busy = false; dirty.clear();
  if (order && !order.fresh) order = null; if (order) order.fresh = false;
  bye?.abort(); bye = new AbortController();
  const o = { signal: bye.signal };
  el.addEventListener('click', onClick, o);
  paint();
  if (!placeOf) import('./album.js').then((m) => { placeOf = m.placeOf || null; if (placeOf && root === el && el.isConnected) paint(); }, () => {});
  market.load().then((ok) => { if (ok && root === el && el.isConnected && find(cur)) seen(find(cur)); });
  if (photoOk === null) platform.canPhoto().then((ok) => { photoOk = ok; if (root === el && el.isConnected) paint(); });
}
export function navigate(el, params) {
  flush(); const c0 = find(cur), was = c0 && $('dt-pocket') ? { i: place(c0).i, face: $('dt-pocket').querySelector('.wende>.face:last-of-type') } : null; cur = params?.[0] || ''; formKey = ''; dirty.clear(); paint(); document.title = title([cur]) + ' · Taschenkartei'; turnTo(was); }
/** Dreht von der vorigen Karte zur jetzigen */
function turnTo(was) {
  const c = find(cur), box = $('dt-pocket')?.querySelector('.wende'), to = box?.lastElementChild; if (!c || !to) return;
  if (!was?.face || was.face === to) return insert($('dt-pocket'));
  const { i, ids } = place(c), d = i - was.i, dir = (Math.abs(d) > 1 && Math.abs(d) === ids.length - 1 ? -d : d) < 0 ? -1 : 1;
  was.face.querySelector('.glanz')?.remove(); was.face.getAnimations().forEach((a) => a.cancel()); was.face.style.visibility = '';
  box.prepend(was.face); turnCard(box, was.face, to, dir, () => was.face.remove());
}
export function update() { if (!busy) paint(); }
export function destroy() { flush(); bye?.abort(); chart?.destroy(); chart = null; root = null; }

let placeOf = null; // Set-Ordner zeigen passende Karten auch ohne Zuweisung; das weiß die Albumansicht
const folder = (c) => { try { if (placeOf) return placeOf(c); } catch { /* dann zählt nur die Zuweisung */ } return (c.album && store.state.albums.find((x) => x.id === c.album)) || null; };
function place(c) {
  const all = store.state.copies, n = (ids, label, href) => ({ ids, label, href, i: ids.indexOf(c.id) });
  if (order?.ids.includes(c.id)) { const ids = order.ids.filter(find); return n(ids, order.label, order.href); }
  const a = folder(c);
  if (a) return n(all.filter((x) => folder(x)?.id === a.id).sort((x, y) => (a.kind === 'set' ? String(x.k).localeCompare(String(y.k), 'de', { numeric: true }) : (x.slot ?? 1e9) - (y.slot ?? 1e9))).map((x) => x.id), a.name, c.slot === null || a.kind === 'set' ? link('album', a.id) : link('album', a.id, Math.floor(c.slot / a.per) + 1));
  return n(all.map((x) => x.id), 'Sammlung', '#karten');
}

function paint() {
  const c = find(cur);
  if (!c) return missing();
  if (!$('dt-head')) {
    chart?.destroy(); chart = null; formKey = '';
    root.innerHTML = `<div class="dt"><div class="raster dt-stage"><div class="dt-bar" id="dt-bar"></div><div class="buehne"><div id="dt-left"></div><div id="dt-pocket"></div><div id="dt-right"></div></div></div>
      <div class="dt-side"><section class="fenster" id="dt-head"></section><section class="fenster" id="dt-ask"></section><section class="fenster" id="dt-hist"><h2>Wertverlauf</h2><div id="dt-chart"></div></section><section class="fenster" id="dt-worth" aria-labelledby="dt-worth-h"></section><section class="fenster" id="dt-market" hidden></section>
      <section class="fenster" aria-labelledby="dt-own-h"><h2 id="dt-own-h">Eintragen</h2><form id="dt-form" data-nodraft novalidate></form></section><section class="fenster" id="dt-album"></section><section class="fenster" id="dt-more"></section><section class="fenster" id="dt-acts" aria-label="Aktionen"></section></div></div>
      <input type="file" id="dt-file" accept="image/*" hidden>`;
    $('dt-file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); };
    const form = $('dt-form');
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('input', (e) => dirty.add(e.target.id));
    form.addEventListener('change', (e) => { if (e.target.type !== 'date') commit(e.target.id); });
    form.addEventListener('focusout', (e) => { if (e.target.type === 'date' && dirty.has(e.target.id)) commit(e.target.id); });
    swipe(root.querySelector('.dt-stage'));
  }
  const s = store.state.settings, p = value.price(c, s), at = place(c), n = names(c), info = setInfo(c);
  put($('dt-bar'), `<a class="btn quiet" id="dt-back" href="${esc(at.href)}">${icon('back')}<span class="clip">${esc(at.label)}</span></a>${at.ids.length > 1 ? `<span class="num">${at.i + 1} von ${at.ids.length}</span>` : ''}`);
  const turn = (side, d, text, fid) => { const x = at.ids.length > 1 ? find(at.ids[(at.i + d + at.ids.length) % at.ids.length]) : null; put($('dt-' + side), x ? `<button type="button" class="btn" data-pad="${side}" id="${fid}" aria-label="${text} Karte: ${esc(names(x).main)}">${icon(side)}</button>` : ''); };
  turn('left', -1, 'Vorige', 'dt-prev'); turn('right', 1, 'Nächste', 'dt-next');
  put($('dt-pocket'), `<span class="sleeve wende">${face(c, { size: 'l', lazy: false })}</span>`);
  preload([1, -1, 2, -2].map((d) => find(at.ids[(at.i + d + at.ids.length * 2) % at.ids.length])));
  const gain = isNum(c.buy) && isNum(p.value) && p.status !== 'substitute' ? { abs: p.value - c.buy, pct: c.buy > 0 ? (p.value / c.buy - 1) * 100 : null } : null;
  const derived = c.lang === 'de' && catalog.peek(c.k)?.a?.includes('de');
  // Immer dieselben Felder in derselben Reihenfolge, damit beim Blättern nichts springt
  const facts = [['Kartentyp', kindName(kindsOf(c)[0]), 1], ['Set', info.name && info.code && info.code !== info.name ? `${info.name} (${info.code})` : info.name || info.code, 1], ['Kartennummer', info.no], ['Sprache', langName(c.lang)], ['Zustand', CONDS[c.cond]], ['Grading', c.grade ? [c.grade.by, c.grade.note].filter(Boolean).join(' ') : 'Nicht gegradet'], ['Variante', [variantName(c), c.first ? '1. Edition' : ''].filter(Boolean).join(', '), 1]];
  const under = p.status === 'manual' ? `Eigener Preis vom ${date(p.date)}` : p.status === 'substitute' ? 'Schätzung, zählt nicht zum Gesamtwert' : p.status === 'none' ? esc(WHY[p.reason] || '') : p.factor === 1 && isNum(p.avg30) ? `Schnitt der letzten 30 Tage: ${esc(eur(p.avg30))}` : `Stand ${date(p.date)}`;
  const since = value.tick(c, s), seit = since ? `${delta(since.abs, since.pct)} <span>seit ${date(value.before())}</span>` : p.status === 'none' ? '' : 'Noch kein Vergleich zur vorigen Aktualisierung';
  const other = [n.orig && `<span lang="${esc(n.origLang)}">${esc(n.orig)}</span>`, n.en && n.en !== n.orig && `<span lang="en">${esc(n.en)}</span>`].filter(Boolean).join(' · ');
  put($('dt-head'), `${band(c, { tap: true })}<h1 style="--n:${Math.max(n.main.length, 8)}">${esc(n.main)}</h1><p class="dt-orig">${other || '&nbsp;'}</p><div class="dt-price">${priceTag(c, { size: 'l' })}${psaTag(c)}</div><p class="dt-tick">${seit || '&nbsp;'}</p>
    <p class="dt-under">${under || '&nbsp;'}</p><p class="dt-gain">${gain ? `${delta(gain.abs, gain.pct)} <span>seit dem Kauf</span>` : isNum(c.buy) ? `Gekauft für ${esc(eur(c.buy))}` : 'Kaufpreis noch offen'}</p>
    <dl class="dt-facts">${facts.map(([k, x, w]) => `<div${w ? ' class="w"' : ''}><dt>${k}</dt><dd>${x ? esc(x) : '–'}</dd></div>`).join('')}</dl>`);
  ask(c, p, s); history(c, p, s); worth(c, p, s); seen(c); form(c); album(c, at); others(c);
  const pic = c.photo || c.thumb, act = (what, fid, ic, text) => `<button type="button" class="sel" data-do="${what}" id="${fid}">${icon(ic)}<span>${text}</span></button>`;
  put($('dt-acts'), `<div class="menu">${act('sell', 'dt-sell', 'sale', 'Verkaufen')}${photoOk === false ? '' : act('photo', 'dt-addphoto', 'camera', pic ? 'Foto ersetzen' : 'Foto hinzufügen')}${pic ? act('unphoto', 'dt-unphoto', 'x', 'Foto entfernen') : ''}${act('copy', 'dt-copy', 'copy', 'Duplizieren')}${act('remove', 'dt-remove', 'trash', 'Löschen')}</div>${photoOk === false ? '<p class="sm mut">Eigene Fotos lassen sich hier nicht speichern.</p>' : ''}${derived ? '<p class="sm mut dt-derived">Der deutsche Name ist abgeleitet und kann auf der Karte anders lauten.</p>' : ''}`);
}

function missing() {
  chart?.destroy(); chart = null; formKey = '';
  const sale = store.state.sales.find((s) => s.copy.id === cur), wait = store.state.status === 'loading';
  root.innerHTML = `<section class="fenster"><h1 class="sr">Karte</h1>${wait ? '<p class="mut" role="status">Die Sammlung wird geladen …</p>'
    : sale ? empty({ title: `${names(sale).main} ist verkauft`, text: `Verkauft am ${date(sale.date)}. Unter „Verkäufe“ kannst du das zurücknehmen.`, action: [{ label: 'Zu den Verkäufen', href: '#verkauft', icon: 'sale' }, { label: 'Zur Sammlung', href: '#karten' }] })
      : empty({ title: 'Diese Karte ist nicht in deiner Sammlung', text: 'Vielleicht wurde sie gelöscht oder auf einem anderen Gerät entfernt.', kind: 'search', action: [{ label: 'Zur Sammlung', href: '#karten' }, { label: 'Zum Gesamtwert', href: '#uebersicht' }] })}</section>`;
}

/* ---------- Variante fehlt ---------- */
function ask(c, p, s) {
  const list = c.k && !c.variant ? catalog.peek(c.k)?.v || [] : [];
  put($('dt-ask'), list.length < 2 ? '' : `<h2>Welche Variante hast du?</h2><p class="mut">Jede hat ihren eigenen Preis.</p><div class="dt-vars">${list.map((v) => { const m = value.marketPrice(c.k, v.id, s); return `<button type="button" class="btn" data-variant="${esc(v.id)}" id="dt-v-${esc(v.id)}"><span>${esc(vName(v))}</span><small>${m ? esc(eur(m.value)) : 'ohne Preis'}</small></button>`; }).join('')}</div>`);
}

/* ---------- Beobachtete Verkäufe und Angebote ---------- */
const KIND = { sold: 'Verkauft', offer: 'Angebot', auction: 'Auktion', trend: 'Trend' };
function seen(c) {
  const all = market.forCard(c).filter((r) => r.t !== 'trend'), line = (r) => `<a class="row mk-row" href="${esc(r.u)}" target="_blank" rel="noopener noreferrer"><span><span class="t">${KIND[r.t] || 'Fund'}, ${esc(r.w)}</span><span class="u">${date(r.d)}${r.l ? `, ${esc(langName(r.l))}` : ''}${r.c ? `, ${esc(CONDS[r.c] || r.c)}` : ''}${r.s === null || r.s === undefined ? '' : r.s ? `, Versand ${esc(eur(r.s))}` : ', Versand frei'}</span></span><span class="e">${esc(eur(r.p))}</span></a>`;
  const rows = [...all.filter((r) => r.t === 'sold'), ...all.filter((r) => r.t !== 'sold')];
  const paid = all.filter((r) => r.t === 'sold').map((r) => r.p).sort((a, b) => a - b), mid = paid.length > 2 ? paid.length % 2 ? paid[(paid.length - 1) / 2] : (paid[paid.length / 2 - 1] + paid[paid.length / 2]) / 2 : null;
  put($('dt-market'), !rows.length ? '' : `<h2>Auf Verkaufsplattformen</h2>${mid ? `<p>Zuletzt meist um <b class="num">${esc(eur(mid))}</b> verkauft (${paid.length} Verkäufe${all.some((r) => r.l) ? ', auch andere Sprachen' : ''}).</p>` : ''}<div class="list">${rows.slice(0, 5).map(line).join('')}</div>${rows.length > 5 ? `<details><summary>${rows.length - 5} weitere</summary><div class="list">${rows.slice(5).map(line).join('')}</div></details>` : ''}<p class="sm mut">Stand ${date(market.updated())}. Angebote sind Wunschpreise der Verkäufer und können schon beendet sein.</p>`);
}

/* ---------- Wert und Herkunft ---------- */
function worth(c, p, s) {
  const region = String(c.k || '').split('.')[0], print = { INT: 'internationalen', JP: 'japanischen', KR: 'koreanischen', CN: 'chinesischen', TW: 'taiwanischen' }[region] || 'anderen';
  const m = c.k ? value.marketPrice(c.k, c.variant, s) : null;
  let text = '', extra = '';
  if (p.status === 'manual') {
    const mp = value.price({ ...c, own: [] }, s);
    text = `Eigener Preis vom ${date(p.date)}.${p.stale ? ' Er ist älter als drei Monate, ein neuer Blick lohnt sich.' : ''}`;
    if (isNum(mp.value)) extra = `<p>Ohne ihn gälte ${mp.status === 'substitute' ? 'die Schätzung' : 'der Marktpreis'} von <b class="num">${esc(eur(mp.value))}</b>.</p>`;
  } else if (p.status === 'substitute') {
    const same = { ko: 'KR', 'zh-Hans': 'CN', 'zh-Hant': 'TW' }[c.lang] === region, tongue = langName(c.lang).split(',')[0];
    text = same ? `Schätzung, Stand ${date(p.date)}. Marktpreise für Karten auf ${tongue} sind nicht verlässlich genug, deshalb zählt sie nicht zum Gesamtwert.`
      : `Schätzung nach dem ${print} Druck, Stand ${date(p.date)}. Für ${tongue} gibt es keinen eigenen Marktpreis, deshalb zählt sie nicht zum Gesamtwert.`;
  } else if (p.status === 'mixed') {
    text = `Cardmarket, Stand ${date(p.date)}${p.stale ? '. Seit über einer Woche gab es keinen neuen Preis.' : '.'} ${region === 'JP' ? 'Der Preis gilt für den japanischen Druck.' : 'Der Preis gilt für alle Sprachen dieses Drucks gemeinsam.'}`;
  } else {
    text = {
      graded: 'Marktpreise gelten nur für ungegradete Karten. Trag den Wert dieser Karte selbst ein.',
      first: 'Für die 1. Edition gibt es keinen verlässlichen Marktpreis. Trag den Wert selbst ein.',
      variant: 'Sobald die Variante feststeht, erscheint der Marktpreis.',
      nocard: 'Diese Karte ist von Hand angelegt und hat keinen Marktpreis. Trag den Wert selbst ein.',
      loading: 'Die Kartendaten werden noch geladen.',
    }[p.reason] || 'Für diese Karte ist noch kein Marktpreis bekannt. Du kannst den Wert selbst eintragen.';
  }
  if ((p.status === 'mixed' || p.status === 'substitute') && p.factor !== 1 && m) extra += `<p class="dt-calc"><span class="num">${esc(eur(m.value))}</span> in Near Mint <span class="num">× ${esc(String(Math.round(p.factor * 1000) / 10).replace('.', ','))} %</span> für ${esc(CONDS[c.cond])} <span class="num">= ${esc(eur(p.value))}</span></p>`;
  if (p.outlier) extra += `<p>${icon('alert')} Trend und Ø 30 Tage liegen weit auseinander. ${p.avg7 !== null ? 'Deshalb gilt der mittlere der drei Werte.' : 'Der Preis ist unsicher.'}</p>`;
  const g = market.psa(c);
  if (!c.grade) extra += g ? `<p><b>PSA 10: <span class="num">${esc(eur(g.p, { round: true }))}</span></b>, ${g.n > 1 ? `mittlerer Preis der letzten ${g.n} Verkäufe, zuletzt am` : 'letzter bekannter Verkauf am'} ${date(g.d)}${g.l ? ` (Ausgabe: ${esc(langName(g.l))})` : ''}. <a href="${esc(g.u)}" target="_blank" rel="noopener noreferrer">Zur Quelle</a></p>` : '<p><b>PSA 10: offen.</b> Es ist noch kein Verkauf bekannt.</p>';
  const rows = [['trend', 'Trend'], ['avg1', 'Ø 1 Tag'], ['avg7', 'Ø 7 Tage'], ['avg30', 'Ø 30 Tage'], ['low', 'Günstigstes Angebot']].map(([k, l]) => [k, l, p[k]]).filter((r) => isNum(r[2]));
  const max = Math.max(...rows.map((r) => r[2]), 0), used = m && (p.status === 'mixed' || p.status === 'substitute') ? (p.outlier ? rows.find((r) => r[2] === m.value)?.[0] : m.basis) : '';
  const spread = rows.length > 1 ? `<details class="dt-det dt-spread" id="dt-spread"${$('dt-spread')?.open ? ' open' : ''}><summary>${icon('right')}Preise auf Cardmarket${p.status !== 'mixed' && p.status !== 'substitute' && m ? `, ${esc(date(m.date))}` : ''}</summary><dl>${rows.map(([k, l, x]) => `<div class="${k === used ? 'on' : ''}"><dt>${l}${k === used ? '<span class="sr">, zählt für den Wert</span>' : ''}</dt><dd><i aria-hidden="true"><b style="width:${max ? Math.max(1, x / max * 100).toFixed(1) : 0}%"></b></i><span class="num">${esc(eur(x))}</span></dd></div>`).join('')}</dl><p class="sm mut">Near Mint und ungegradet, ohne Versand.</p></details>` : '';
  const btn = p.status === 'manual' ? `<button type="button" class="btn" data-do="own" id="dt-own">${icon('edit')}Preis ändern</button><button type="button" class="btn quiet" data-do="unown" id="dt-unown">Entfernen</button>`
    : `<button type="button" class="btn ${p.status === 'none' && p.reason !== 'variant' && p.reason !== 'loading' ? 'primary' : ''}" data-do="own" id="dt-own">${icon('edit')}Eigenen Preis setzen</button>`;
  put($('dt-worth'), `<h2 id="dt-worth-h">Preis</h2><div class="stack" style="--gap:12px"><p>${esc(text)}</p>${extra}<div class="acts">${btn}</div>${spread}</div>`);
}

/** Preisverlauf der Karte, unabhängig davon, seit wann sie in der Sammlung ist. */
function points(c, s) {
  const lang = String(c.k || '').startsWith('JP.') ? 'ja' : c.lang === 'ja' || c.lang.startsWith('zh') || c.lang === 'ko' ? 'de' : c.lang;
  return value.series([{ ...c, lang, buyDate: null, created: '0001-01-01' }], s, null).filter((r) => r.value > 0);
}
function history(c, p, s) {
  const rows = p.status === 'none' ? [] : points(c, s), box = $('dt-hist'), el = $('dt-chart');
  box.hidden = !rows.length;
  if (!rows.length) { chart?.destroy(); chart = null; return; }
  const est = p.status === 'substitute', series = [{ name: est ? 'Schätzung' : 'Wert', kind: est ? 'alt' : 'value', points: rows.map((r) => [r.date, r.value]) }];
  if (isNum(c.buy)) series.push({ name: 'Kaufpreis', kind: 'cost', points: rows.map((r) => [r.date, c.buy]) });
  const sig = JSON.stringify([series, isHidden()]);
  if (chart?.sig === sig) return;
  if (chart) chart.update({ series }); else { chart = lineChart(el, { series, height: innerWidth < 861 ? 130 : 190, label: 'Wertverlauf dieser Karte' }); }
  chart.sig = sig;
}

/* ---------- Eigene Angaben, speichern sich beim Verlassen des Feldes ---------- */
const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'ACE', 'AP', 'GSG'];
function form(c) {
  const card = c.k ? catalog.peek(c.k) : null, list = card?.v || [], key = [c.id, c.manual ? 'm' : '', list.length, c.variant && !list.some((v) => v.id === c.variant) ? c.variant : '', GRADERS.includes(c.grade?.by) ? '' : c.grade?.by || ''].join('|');
  if (key !== formKey && !dirty.size) {
    const active = document.activeElement?.id;
    const opts = list.length ? [...(list.length > 1 && !c.variant ? [['', 'Bitte wählen']] : []), ...list.map((v) => [v.id, vName(v)]), ...(c.variant && !list.some((v) => v.id === c.variant) ? [[c.variant, c.variant]] : [])] : null;
    const by = c.grade?.by || '', auto = kindName(kindsOf({ ...c, kind: null })[0]);
    const more = $('dt-moref')?.open ?? !!(c.grade || c.first || c.note);
    $('dt-form').innerHTML = `<div class="fields">${
      field({ id: 'dt-buy', label: 'Kaufpreis', type: 'money', placeholder: 'nicht erfasst' })}${
      field({ id: 'dt-buydate', label: 'Gekauft am', type: 'date', attrs: { max: today(), min: '1996-01-01' } })}${
      field({ id: 'dt-cond', label: 'Zustand', type: 'select', options: Object.entries(CONDS).map(([k, t]) => [k, `${t} (${k})`]) })}${
      opts ? field({ id: 'dt-variant', label: 'Variante', type: 'select', options: opts }) : field({ id: 'dt-variant', label: 'Variante', placeholder: 'z. B. Holo', attrs: { maxlength: 60 } })}${
      field({ id: 'dt-kind', label: 'Kartentyp', type: 'select', options: [['', `Automatisch${auto ? `: ${auto}` : ''}`], ...Object.entries(ARTEN).map(([k, a]) => [k, a[0]])] })}</div><details class="dt-det" id="dt-moref"${more ? ' open' : ''}><summary>${icon('right')}Sprache, Grading, Notiz</summary><div class="stack"><div class="fields">${
      field({ id: 'dt-lang', label: 'Sprache', type: 'select', options: Object.keys(LANGS).map((l) => [l, langName(l)]) })}${
      field({ id: 'dt-by', label: 'Grading', type: 'select', options: [['', 'Nicht gegradet'], ...[...new Set([...GRADERS, by])].filter(Boolean).map((g) => [g, g])] })}${
      field({ id: 'dt-grade', label: 'Note', placeholder: 'z. B. 9,5', attrs: { maxlength: 20 } })}</div>${
      field({ id: 'dt-first', label: '1. Edition', type: 'check' })}${
      field({ id: 'dt-note', label: 'Notiz', type: 'textarea', attrs: { rows: 2, maxlength: 2000 } })}</div></details>${
      c.manual ? `<div class="acts"><button type="button" class="btn quiet" data-do="manual" id="dt-manual">${icon('edit')}Name, Set und Nummer ändern</button></div>` : ''}`;
    formKey = key;
    if (active?.startsWith('dt-')) $(active)?.focus({ preventScroll: true });
  }
  const single = list.length === 1 && !c.variant ? list[0].id : '';
  set('dt-buy', isHidden() ? null : isNum(c.buy) ? eur(c.buy, { always: true }).replace(/[^\d,]/g, '') : '');
  set('dt-buydate', c.buyDate || ''); set('dt-cond', c.cond); set('dt-variant', c.variant || single); set('dt-kind', c.kind || ''); set('dt-lang', c.lang);
  set('dt-by', c.grade?.by || ''); set('dt-grade', c.grade?.note || ''); set('dt-first', c.first); set('dt-note', c.note);
  $('dt-grade').closest('.field').hidden = !c.grade?.by;
  const buy = $('dt-buy'); // ausgeblendete Beträge gelten auch hier
  if (isHidden() && !dirty.has('dt-buy')) { buy.value = ''; buy.disabled = isNum(c.buy); buy.placeholder = isNum(c.buy) ? '•••' : 'nicht erfasst'; } else { buy.disabled = false; buy.placeholder = 'nicht erfasst'; }
}
function set(fid, v) {
  const n = $(fid); if (!n || v === null || dirty.has(fid)) return;
  if (n.type === 'checkbox') n.checked = !!v; else if (n.value !== String(v)) n.value = v;
}
function flag(fid, text, retry) {
  const n = $(fid), box = n?.closest('.field') || n?.closest('.check'); if (!box) return;
  $(fid + '-e')?.remove(); n.removeAttribute('aria-invalid'); n.removeAttribute('aria-describedby');
  if (!text) return;
  n.setAttribute('aria-invalid', 'true'); n.setAttribute('aria-describedby', fid + '-e');
  box.insertAdjacentHTML(box.classList.contains('check') ? 'afterend' : 'beforeend', `<p class="err" id="${fid}-e" role="alert">${icon('alert')}<span>${esc(text)}${retry ? ` <button type="button" class="dt-retry" data-retry="${fid}">Erneut speichern</button>` : ''}</span></p>`);
}
/** Liest ein Feld: {patch} oder {error} */
function patchOf(fid, c) {
  const n = $(fid), v = n.type === 'checkbox' ? n.checked : n.value.trim();
  switch (fid) {
    case 'dt-buy': { const x = parseMoney(v); return Number.isNaN(x) ? { error: 'Bitte einen Betrag wie 12,50 eingeben.' } : { patch: { buy: x } }; }
    case 'dt-buydate':
      if (n.validity.badInput) return { error: 'Bitte ein vollständiges Datum eingeben.' };
      if (v && v > today()) return { error: 'Das Datum liegt in der Zukunft.' };
      return v && v < '1996-01-01' ? { error: 'Das Datum liegt vor den ersten Pokémon-Karten.' } : { patch: { buyDate: v || null } };
    case 'dt-cond': return { patch: { cond: v } };
    case 'dt-variant': return { patch: { variant: v || null } };
    case 'dt-kind': return { patch: { kind: v || null } };
    case 'dt-lang': return { patch: { lang: v } };
    case 'dt-by': return { patch: { grade: v ? { ...(c.grade || {}), by: v, note: c.grade?.note || '' } : null } };
    case 'dt-grade': return { patch: { grade: { ...(c.grade || {}), by: c.grade?.by || $('dt-by').value, note: v } } };
    case 'dt-first': return { patch: { first: v } };
    default: return { patch: { note: n.value } };
  }
}
async function commit(fid) {
  const c = find(cur), at = cur; if (!c || !$(fid)) return;
  const { patch, error } = patchOf(fid, c);
  if (error) { dirty.add(fid); return flag(fid, error); }
  flag(fid);
  if (Object.entries(patch).every(([k, v]) => JSON.stringify(c[k]) === JSON.stringify(v))) { dirty.delete(fid); return; }
  const typed = $(fid).value;
  dirty.delete(fid);
  try { await store.saveCopy({ id: at, ...patch }); done('Gespeichert.'); }
  catch (e) {
    if (cur !== at || !$(fid)) return oops(e);
    if ($(fid).type !== 'checkbox') { $(fid).value = typed; } else $(fid).checked = patch.first;
    dirty.add(fid); flag(fid, e.message, true);
  }
}
function flush() { for (const fid of [...dirty]) if ($(fid) && !$(fid).hasAttribute('aria-invalid')) commit(fid); dirty.clear(); }

/* ---------- Album ---------- */
function album(c) {
  const a = folder(c);
  put($('dt-album'), a ? `<h2>Im Ordner</h2><p><a href="${esc(c.slot === null || a.kind === 'set' ? link('album', a.id) : link('album', a.id, Math.floor(c.slot / a.per) + 1))}" id="dt-inalbum">${esc(a.name)}</a>${a.kind === 'set' ? ', am Platz ihrer Nummer' : c.slot === null ? ', noch ohne festen Platz' : `, Seite ${Math.floor(c.slot / a.per) + 1}, Platz ${c.slot % a.per + 1}`}</p><div class="acts"><button type="button" class="btn" data-do="move" id="dt-move">${icon('move')}${c.slot === null && a.kind !== 'set' ? 'Platz wählen' : 'Umstecken'}</button>${c.album && !(a.kind === 'set' && catalog.setOf(c.k)?.id === a.setId) ? '<button type="button" class="btn quiet" data-do="unalbum" id="dt-unalbum">Herausnehmen</button>' : ''}</div>`
    : `<h2>Im Ordner</h2><p class="mut">Diese Karte steckt in keinem Ordner.</p><div class="acts">${store.state.albums.length ? `<button type="button" class="btn" data-do="move" id="dt-move">${icon('album')}In Ordner stecken</button>` : `<a class="btn" href="#album" id="dt-move">${icon('album')}Ordner anlegen</a>`}</div>`);
}
function move() {
  const c = find(cur), albums = store.state.albums; if (!c) return;
  let a = folder(c) || albums.find((x) => x.kind === 'set' && c.k && catalog.setOf(c.k)?.id === x.setId && (!x.lang || x.lang === c.lang)) || albums[0], page = 0, slot = null;
  const inside = () => new Map(store.state.copies.filter((x) => x.album === a.id && x.slot !== null && x.id !== c.id).map((x) => [x.slot, x]));
  const pages = () => { const top = Math.max(-1, ...inside().keys()); const n = Math.max(a.pages || 1, Math.ceil((top + 1) / a.per)); return inside().size >= n * a.per ? n + 1 : n; }; // der Ordner wächst mit
  const start = () => {
    page = 0; slot = a.id === c.album ? c.slot : null; if (a.kind === 'set') return; const used = inside();
    if (slot === null) for (let i = 0; i < pages() * a.per; i++) if (!used.has(i)) { slot = i; break; }
    page = Math.floor((slot ?? 0) / a.per);
  };
  const draw = (focus) => {
    const used = inside();
    sh.body.innerHTML = `${albums.length > 1 ? field({ id: 'mv-album', label: 'Ordner', type: 'select', value: a.id, options: albums.map((x) => [x.id, x.name]) }) : `<p><b>${esc(a.name)}</b></p>`}${a.kind === 'set' ? `<p class="dt-auto">${c.k && catalog.setOf(c.k)?.id === a.setId ? 'In diesem Set-Ordner bekommt die Karte automatisch den Platz ihrer Nummer.' : 'Diese Karte gehört nicht zum Set des Ordners. Sie steckt dann hinten bei den weiteren Karten.'}</p>` : `
      <div class="line between dt-pager"><button type="button" class="icb" id="mv-prev" aria-label="Vorige Seite"${page ? '' : ' disabled'}>${icon('left')}</button><span class="num" role="status">Seite ${page + 1} von ${pages()}</span><button type="button" class="icb" id="mv-next" aria-label="Nächste Seite"${page < pages() - 1 ? '' : ' disabled'}>${icon('right')}</button></div>
      <div class="dt-slots" style="--cols:${{ 4: 2, 9: 3, 12: 4 }[a.per]}" role="group" aria-label="Plätze auf Seite ${page + 1}">${Array.from({ length: a.per }, (_, i) => { const n = page * a.per + i, x = used.get(n); return x ? `<span class="taken" role="img" aria-label="Platz ${i + 1}: ${esc(names(x).main)}">${face(x)}</span>` : `<button type="button" id="mv-${n}" data-slot="${n}" aria-pressed="${n === slot}" aria-label="Platz ${i + 1}, frei">${n === slot ? face(c) : `<span>${i + 1}</span>`}</button>`; }).join('')}</div>`}`;
    if (focus) sh.body.querySelector('#' + focus)?.focus();
  };
  const sh = sheet({ title: c.album ? 'Umstecken' : 'In Ordner stecken', actions: [{ label: 'Abbrechen' }, { label: 'Einstecken', kind: 'primary', async onClick(me) {
    if (a.kind === 'set') { await store.saveCopy({ id: c.id, album: a.id, slot: null }); done(`Steckt jetzt in „${a.name}“.`); return; }
    if (slot === null) { me.fail('Bitte einen freien Platz wählen.'); return false; }
    if (inside().has(slot)) { draw(); me.fail('Dieser Platz wurde gerade belegt. Bitte einen anderen wählen.'); return false; }
    await store.saveCopy({ id: c.id, album: a.id, slot }); done(`Steckt jetzt in „${a.name}“, Seite ${Math.floor(slot / a.per) + 1}.`);
  } }] });
  sh.body.addEventListener('change', (e) => { if (e.target.id === 'mv-album') { a = albums.find((x) => x.id === e.target.value); start(); draw('mv-album'); } });
  sh.body.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'mv-prev') { page--; draw(page ? 'mv-prev' : 'mv-next'); } else if (b.id === 'mv-next') { page++; draw(page < pages() - 1 ? 'mv-next' : 'mv-prev'); } else if (b.dataset.slot) { slot = +b.dataset.slot; draw(b.id); }
  });
  start(); draw();
}

/* ---------- Andere Exemplare ---------- */
function others(c) {
  const en = c.k ? catalog.peek(c.k)?.n?.en : null, rest = store.state.copies.filter((x) => x.id !== c.id);
  const same = c.k ? rest.filter((x) => x.k === c.k) : rest.filter((x) => x.manual && c.manual && x.manual.name === c.manual.name && x.manual.no === c.manual.no && x.manual.set === c.manual.set);
  const kin = en ? rest.filter((x) => x.k && x.k !== c.k && catalog.peek(x.k)?.n?.en === en) : [];
  const line = (x) => row(x, { orig: false, sub: `${langChip(x.lang)}<span>${[CONDS[x.cond], variantName(x), x.grade?.by].filter(Boolean).map(esc).join(' · ')}</span>${x.k !== c.k ? `<span>${esc(setInfo(x).label)}</span>` : ''}` });
  const list = (h, xs) => xs.length ? `<h2>${h}</h2><div class="rows">${xs.slice(0, 6).map(line).join('')}</div>${xs.length > 6 ? `<p class="sm mut">und ${plural(xs.length - 6, 'weitere Karte', 'weitere Karten')}</p>` : ''}` : '';
  put($('dt-more'), list('Weitere Exemplare', same) + list(`${esc(names(c).main)} in anderen Sprachen und Sets`, kin));
}

/* ---------- Bedienung ---------- */
function step(d) {
  const c = find(cur); if (!c) return; const at = place(c); if (at.ids.length < 2) return;
  go(link('karte', at.ids[(at.i + d + at.ids.length) % at.ids.length]), { replace: true });
}
function swipe(el) {
  let x = null, y = 0;
  el.addEventListener('touchstart', (e) => { x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => { if (x === null) return; const t = e.changedTouches[0], dx = t.clientX - x; x = null; if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(t.clientY - y)) step(dx < 0 ? 1 : -1); }, { passive: true });
}
async function save(btn, patch, text) {
  btn?.setAttribute('aria-busy', 'true');
  try { await store.saveCopy({ id: cur, ...patch }); done(text); } catch (e) { oops(e); }
  btn?.removeAttribute('aria-busy');
}
function onClick(e) {
  const b = e.target.closest('button'); if (!b || b.getAttribute('aria-busy')) return;
  if (b.id === 'dt-prev') return step(-1);
  if (b.id === 'dt-next') return step(1);
  if (b.dataset.retry) return commit(b.dataset.retry);
  if (b.dataset.variant) return save(b, { variant: b.dataset.variant }, 'Variante gespeichert.');
  const c = find(cur); if (!c) return;
  switch (b.dataset.do) {
    case 'photo': return $('dt-file').click();
    case 'unphoto': return save(b, { photo: null, thumb: null }, 'Foto entfernt.');
    case 'kinds': return sheet({ title: 'Kartentyp', body: legend(c) });
    case 'own': return ownPrice(c);
    case 'unown': return save(b, { own: [] }, 'Eigener Preis entfernt.');
    case 'move': return move();
    case 'unalbum': return save(b, { album: null, slot: null }, 'Aus dem Ordner genommen.');
    case 'manual': return manual(c);
    case 'sell': return sell(c);
    case 'copy': return duplicate(b, c);
    case 'remove': return remove(c);
  }
}
/** Eingabetaste im Dialog löst die Hauptaktion aus. */
const enter = (sh) => sh.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); sh.el.querySelector('footer .primary')?.click(); } });
const wrong = (me, fid, text) => { me.fail(text); const n = me.body.querySelector('#' + fid); n?.setAttribute('aria-invalid', 'true'); n?.focus(); return false; };

function ownPrice(c) {
  const p = value.price(c, store.state.settings), last = c.own.at(-1);
  const sh = sheet({ title: p.status === 'manual' ? 'Eigenen Preis ändern' : 'Eigener Preis', focus: '#ow-price', body: `<div class="stack"><p>Er geht vor dem Marktpreis, zählt zum Gesamtwert und gilt für diese Karte in ihrem jetzigen Zustand.</p><div class="fields">${field({ id: 'ow-price', label: 'Wert', type: 'money', value: p.status === 'manual' && !isHidden() ? p.value : '', placeholder: '0,00' })}${field({ id: 'ow-date', label: 'Stand', type: 'date', value: today(), attrs: { max: today() } })}</div></div>`, actions: [{ label: 'Abbrechen' }, { label: 'Speichern', kind: 'primary', async onClick(me) {
    const x = parseMoney(me.body.querySelector('#ow-price').value), d = me.body.querySelector('#ow-date').value;
    if (!(x > 0)) return wrong(me, 'ow-price', 'Bitte einen Betrag wie 12,50 eingeben.');
    if (!d || d > today()) return wrong(me, 'ow-date', 'Bitte ein Datum bis heute wählen.');
    await store.saveCopy({ id: c.id, own: [...c.own.filter((o) => o[0] !== d), [d, x]].sort((a, b) => (a[0] < b[0] ? -1 : 1)) });
    done(last && d < last[0] ? `Als früherer Preis eingetragen. Es gilt weiter der vom ${date(last[0])}.` : 'Eigener Preis gespeichert.');
  } }] });
  enter(sh);
}
function manual(c) {
  const m = c.manual, sh = sheet({ title: 'Karte beschreiben', focus: '#mn-name', body: `<div class="fields">${field({ id: 'mn-name', label: 'Name', value: m.name })}${field({ id: 'mn-orig', label: 'Aufgedruckter Name', value: m.orig })}${field({ id: 'mn-set', label: 'Set', value: m.set })}${field({ id: 'mn-no', label: 'Nummer', value: m.no })}</div>`, actions: [{ label: 'Abbrechen' }, { label: 'Speichern', kind: 'primary', async onClick(me) {
    const g = (k) => me.body.querySelector('#mn-' + k).value.trim();
    if (!g('name') && !g('orig')) return wrong(me, 'mn-name', 'Bitte einen Namen eingeben.');
    await store.saveCopy({ id: c.id, manual: { ...m, name: g('name'), orig: g('orig'), set: g('set'), no: g('no') } }); done('Gespeichert.');
  } }] });
  enter(sh);
}
function sell(c) {
  const p = value.price(c, store.state.settings), n = names(c);
  const f = (me, k) => parseMoney(me.querySelector('#sl-' + k).value);
  const preview = () => {
    const [x, fees, ship] = ['price', 'fees', 'ship'].map((k) => f(sh.body, k)), out = sh.body.querySelector('#sl-sum');
    if (!isNum(x) || [fees, ship].some(Number.isNaN)) { out.innerHTML = `<p class="mut">${isNum(c.buy) ? 'Gib den Verkaufspreis ein, dann siehst du hier deinen Gewinn.' : 'Gib den Verkaufspreis ein, dann siehst du hier, was dir bleibt.'}</p>`; return; }
    const net = x - (fees || 0) - (ship || 0);
    out.innerHTML = `<dl class="kv"><dt>Dir bleiben</dt><dd class="num">${esc(eur(net))}</dd><dt>Kaufpreis</dt><dd class="num">${isNum(c.buy) ? '− ' + esc(eur(c.buy)) : 'nicht erfasst'}</dd><dt>Gewinn</dt><dd>${isNum(c.buy) ? delta(net - c.buy, c.buy > 0 ? (net - c.buy) / c.buy * 100 : null) : 'nicht berechenbar'}</dd></dl>`;
  };
  const sh = sheet({ title: 'Verkaufen', focus: '#sl-price', body: `<div class="stack"><div class="line dt-sellhead">${face(c, { size: 'xs' })}<div><b class="num">${esc(n.main)}</b><p class="sm mut">${esc(setInfo(c).label)}${isNum(p.value) ? ` · ${p.status === 'substitute' ? 'geschätzt' : p.status === 'manual' ? 'eigener Preis' : 'Marktpreis'} ${esc(eur(p.value))}` : ''}</p></div></div>
    <div class="fields">${field({ id: 'sl-price', label: 'Verkaufspreis', type: 'money', placeholder: '0,00' })}${field({ id: 'sl-date', label: 'Verkauft am', type: 'date', value: today(), attrs: { max: today() } })}${field({ id: 'sl-fees', label: 'Gebühren', type: 'money', placeholder: '0,00' })}${field({ id: 'sl-ship', label: 'Versand, den du zahlst', type: 'money', placeholder: '0,00' })}</div><div class="well" id="sl-sum" aria-live="polite"></div></div>`,
  actions: [{ label: 'Abbrechen' }, { label: 'Als verkauft eintragen', kind: 'primary', async onClick(me) {
    const x = f(me.body, 'price'), fees = f(me.body, 'fees'), ship = f(me.body, 'ship'), d = me.body.querySelector('#sl-date').value;
    if (!isNum(x)) return wrong(me, 'sl-price', 'Bitte den Verkaufspreis eingeben, zum Beispiel 12,50.');
    if (Number.isNaN(fees)) return wrong(me, 'sl-fees', 'Die Gebühren sind kein lesbarer Betrag.');
    if (Number.isNaN(ship)) return wrong(me, 'sl-ship', 'Der Versand ist kein lesbarer Betrag.');
    if (!d || d > today()) return wrong(me, 'sl-date', 'Bitte ein Datum bis heute wählen.');
    busy = true; // die Karte verschwindet sofort aus dem Bestand; der Dialog bleibt bis zur Bestätigung
    try { await store.sell(c.id, { date: d, price: x, fees: fees || 0, ship: ship || 0 }); } finally { busy = false; }
    me.close(); go('#verkauft'); done(`${n.main} ist verkauft.`, async () => { const ok = await store.undo(); if (ok) go(link('karte', c.id)); return ok; });
  } }] });
  sh.body.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); preview(); }); preview(); enter(sh);
}
async function duplicate(b, c) {
  b.setAttribute('aria-busy', 'true');
  const { id: _i, created: _c, ...rest } = c;
  try { const x = await store.saveCopy({ ...rest, album: null, slot: null }); go(link('karte', x.id)); done('Zweites Exemplar angelegt. Du siehst jetzt das neue.', async () => { const ok = await store.undo(); if (ok) go(link('karte', c.id), { replace: true }); return ok; }); } catch (e) { oops(e); }
  b.removeAttribute('aria-busy');
}
async function remove(c) {
  const name = names(c).main, back = place(c).href;
  busy = true;
  const job = store.removeCopies([c.id]);
  go(back);
  try { await job; done(`${name} ist gelöscht.`, async () => { const ok = await store.undo(); if (ok) go(link('karte', c.id)); return ok; }); } catch (e) { oops(e); } finally { busy = false; }
}
async function upload(file) {
  const b = $('dt-addphoto'), at = cur; b?.setAttribute('aria-busy', 'true');
  try { const { id: photo } = await platform.uploadPhoto(file); await store.saveCopy({ id: at, photo, thumb: null }); done('Foto gespeichert.'); } catch (e) { oops(e); }
  $('dt-addphoto')?.removeAttribute('aria-busy');
}
