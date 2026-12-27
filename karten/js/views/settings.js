// Einstellungen: Sichern, Import, Wertbasis, Preisstand, Darstellung.
import * as store from '../store.js';
import * as catalog from '../catalog.js';
import * as value from '../value.js';
import * as platform from '../platform.js';
import { setTheme, themeChoice } from '../app.js';
import { esc, eur, date, icon, field, segmented, note, toast, sheet, confirm, plural, today, langChip, isHidden, delta, names, setInfo } from '../ui.js';

export const id = 'settings', title = 'Einstellungen';
const $ = (i) => document.getElementById(i);
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const CONDS = [['MT', 'Mint'], ['NM', 'Near Mint'], ['EX', 'Excellent'], ['GD', 'Good'], ['LP', 'Light Played'], ['PL', 'Played'], ['PO', 'Poor']];
const MARK = 'ordner.sicherung';
const lastBackup = () => { try { return JSON.parse(localStorage.getItem(MARK)); } catch { return null; } };
let el = null, canSave = null;

export function render(box) {
  el = box; const s = store.state.settings;
  box.setAttribute('data-nodraft', '');
  const it = (id, ic, label, small = '') => `<button type="button" class="sel" id="${id}">${icon(ic)}<span class="er-mt">${label}${small ? `<em id="${id}-sub">${small}</em>` : ''}</span><small id="${id}-v"></small></button>`;
  box.innerHTML = `<div class="toolbar"><h1>Einstellungen</h1></div><div class="spread set">
    <section class="page"><h2 class="reiter">Sicherung</h2><div class="menu">${it('s-json', 'download', 'Sicherung speichern', ' ')}${it('s-restore', 'upload', 'Sicherung einlesen')}${it('s-csv', 'download', 'Tabelle für Excel speichern')}${it('s-table', 'upload', 'Karten aus Tabelle einlesen')}${it('s-store', 'cloud', 'Speicher', ' ')}</div></section>
    <div class="er-col"><section class="page"><h2 class="reiter">Preise</h2><div class="menu">${it('s-prices', 'clock', 'Preisstand')}${it('s-value', 'chart', 'Bewertung', ' ')}</div></section>
    <section class="page"><h2 class="reiter">Anzeige</h2><div class="stack">${segmented({ id: 's-theme', label: 'Darstellung', showLabel: true, wide: true, value: themeChoice(), options: [['', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']] })}
      ${field({ id: 's-hide', label: 'Beträge ausblenden', type: 'check', value: s.hidden })}</div><div class="menu er-demo">${it('s-demo', 'eye', 'Beispielsammlung', 'etwa 500 erfundene Karten')}</div></section></div></div>`;
  $('s-json').onclick = (e) => out(e.currentTarget, 'json'); $('s-csv').onclick = (e) => out(e.currentTarget, 'csv');
  $('s-restore').onclick = restoreSheet; $('s-table').onclick = tableSheet; $('s-store').onclick = storeSheet; $('s-prices').onclick = priceSheet; $('s-value').onclick = valueSheet;
  $('s-theme').addEventListener('change', (e) => setTheme(e.target.value));
  $('s-hide').onchange = (e) => put({ hidden: e.target.checked });
  $('s-demo').onclick = demo;
  if (canSave === null) platform.canSave().then((v) => { canSave = v; });
  update();
}
/* ---------- Unterpunkte ---------- */
const DONE = [{ label: 'Fertig', kind: 'primary' }];
const openFile = (id, label, accept) => `<label class="btn primary">${icon('upload')}${label}<input type="file" class="sr" id="${id}" accept="${accept}"></label>`;
function restoreSheet() {
  const s = sheet({ title: 'Sicherung einlesen', body: `<div class="stack"><p>Öffne eine Sicherungsdatei dieser App. Vor dem Übernehmen siehst du, was sich ändert.</p><div class="acts">${openFile('s-open', 'Datei öffnen', '.json,application/json,text/plain')}<button type="button" class="btn" id="s-paste">Text einfügen</button></div></div>` });
  $('s-open').onchange = (e) => file(e.target, (...a) => { s.close(); restore(...a); }); $('s-paste').onclick = () => { s.close(); paste('Sicherung einfügen', restore); };
}
function tableSheet() {
  const s = sheet({ title: 'Karten aus Tabelle', body: `<div class="stack"><p>Vorlage in Excel ausfüllen, als CSV speichern und hier öffnen. Name oder Nummer genügt, alles andere ist freiwillig.</p><div class="acts">${openFile('s-csvopen', 'CSV öffnen', '.csv,.tsv,.txt,text/csv,text/plain')}<button type="button" class="btn" id="s-template">${icon('download')}Vorlage</button><button type="button" class="btn" id="s-csvpaste">Text einfügen</button></div></div>` });
  $('s-template').onclick = () => give('taschenkartei-vorlage.csv', TEMPLATE, 'Vorlage'); $('s-csvopen').onchange = (e) => file(e.target, (...a) => { s.close(); preview(...a); });
  $('s-csvpaste').onclick = () => { s.close(); paste('Tabelle einfügen', preview, 'Name;Set;Nummer;Sprache\nGlurak ex;MEW;006/165;DE'); };
}
const kv = (rows) => `<dl class="kv">${rows.filter(Boolean).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
function storeSheet() {
  const st = store.state, [, head, text] = STATUS(st), off = ['offline', 'error'].includes(st.status);
  sheet({ title: 'Speicher', body: `<div class="stack"><p><b>${esc(head)}</b><br>${esc(st.message || text)}</p>${kv([['Karten', st.copies.length], ['Ordner', st.albums.length], ['Wünsche', st.wishes.length], ['Verkäufe', st.sales.length], st.pending && ['Wird noch gespeichert', st.pending]])}
    <p class="hint">Eine Sicherung enthält all das und die Einstellungen. Eigene Fotos bleiben ${platform.ownSite() ? 'in deiner Datenbank' : 'bei Claude'}, gesichert wird nur der Verweis darauf.</p></div>`, actions: [platform.deviceLink() ? { label: 'Link für weiteres Gerät', icon: 'copy', close: false, async onClick() { const l = platform.deviceLink(); try { await navigator.clipboard.writeText(l); toast('Link kopiert. Wer ihn hat, kann alles sehen und ändern.'); } catch { prompt('Link kopieren', l); } } } : null, off ? { label: 'Erneut verbinden', icon: 'refresh', onClick() { store.retry(); toast('Verbindung wird neu aufgebaut.'); } } : null, ...DONE].filter(Boolean) });
}
const ageOf = (up) => (up ? Math.round((Date.parse(today()) - Date.parse(up)) / 864e5) : null);
function priceSheet() {
  const st = store.state, t = value.totals(st.copies, st.settings), up = value.updated(), age = ageOf(up);
  sheet({ title: 'Preisstand', body: `<div class="stack">${kv([['Stand', up ? `${date(up, 'long')}${age > 0 ? ` <span class="mut">(vor ${plural(age, 'Tag', 'Tagen')})</span>` : ''}` : 'nicht geladen'], ['Quelle', st.mode === 'demo' ? 'erfundene Beispielpreise' : 'Cardmarket, über TCGdex'], ['Mit Marktpreis', `${t.count - t.open - t.manual} von ${t.count}`], t.estimatedCount && ['davon nur geschätzt', t.estimatedCount], t.manual && ['Mit eigenem Preis', t.manual], t.open && ['Wert offen', t.open]])}
    ${note('Neue Preise holt Claude. Schreib im Chat: „Aktualisiere die Preise in meiner Taschenkartei.“', { ic: age > 7 ? 'clock' : 'info' })}
    <p class="hint">Die Preise gelten für Near Mint und unterscheiden nicht nach Deutsch oder Englisch. Für koreanische und chinesische Drucke gibt es kaum Daten, dort hilft ein eigener Preis.</p></div>`, actions: DONE });
}
function valueSheet() {
  const s = store.state.settings;
  const d = sheet({ title: 'Bewertung', body: `<div class="stack">${segmented({ id: 's-base', label: 'Rechnen mit', showLabel: true, wide: true, value: s.valueBase === 'avg30' ? 'avg30' : 'trend', options: [['trend', 'Trend'], ['avg30', 'Ø 30 Tage']] })}
    <p class="hint">Der Trend reagiert schneller, der Schnitt schwankt weniger. Weichen beide stark ab, zählt der mittlere Wert.</p>
    <fieldset class="er-facs"><legend>Prozent vom Marktpreis je Zustand</legend><div class="er-facgrid">${CONDS.map(([c, t]) => `<div class="er-fac"><label for="f-${c}">${c}<span class="sr"> ${t}</span></label><input class="input" id="f-${c}" data-c="${c}" type="text" inputmode="decimal" autocomplete="off" value="${pctOf(s, c)}" title="${t}"></div>`).join('')}</div><p class="err" id="f-err" hidden></p></fieldset>
    <p class="hint">Richtwerte, keine Marktdaten. Eigene Preise bleiben unberührt.</p><p id="s-total"></p></div>`,
    actions: [{ label: 'Vorgaben', kind: 'quiet', id: 'f-reset', close: false, async onClick() { for (const [c] of CONDS) { $('f-' + c).value = pctOf({ factors: value.FACTORS }, c); $('f-' + c).removeAttribute('aria-invalid'); } $('f-err').hidden = true; await put({ factors: { ...value.FACTORS } }, 'Vorgaben wiederhergestellt.'); } }, ...DONE] });
  $('s-base').addEventListener('change', (e) => put({ valueBase: e.target.value }));
  d.el.querySelector('.er-facgrid').addEventListener('change', (e) => factor(e.target)); update();
}
const pctOf = (s, c) => String(Math.round((s.factors[c] ?? 1) * 1000) / 10).replace('.', ',');
export function destroy() { el = null; }
export function update() {
  if (!el) return;
  const st = store.state, s = st.settings, b = lastBackup(), t = value.totals(st.copies, s), since = b ? st.copies.filter((c) => c.created > b.at).length : 0;
  const put_ = (id, text) => { const n = $(id); if (n) n.textContent = text; };
  put_('s-json-sub', st.mode === 'demo' ? 'enthält gerade nur die Beispielsammlung' : b ? `zuletzt am ${date(b.at)}${since ? `, seitdem ${plural(since, 'neue Karte', 'neue Karten')}` : ''}` : st.copies.length ? 'auf diesem Gerät noch nie gesichert' : 'noch nichts zu sichern');
  const [ic, head] = STATUS(st); put_('s-store-sub', head); $('s-store').querySelector('.i').outerHTML = icon(ic);
  const up = value.updated(); put_('s-prices-v', up ? date(up) : 'nicht geladen');
  put_('s-value-v', s.valueBase === 'avg30' ? 'Ø 30 Tage' : 'Trend'); put_('s-value-sub', 'Marktpreis und Zustand');
  $('s-hide').checked = !!s.hidden;
  const th = $('s-theme').querySelector(`[value="${themeChoice()}"]`); if (th) th.checked = true;
  put_('s-demo-v', st.mode === 'demo' ? 'Beenden' : 'Ansehen');
  if (!$('s-base')) return; // Dialog „Bewertung“
  $('s-total').innerHTML = t.counted ? `Gesamtwert damit: <b class="num">${eur(t.total)}</b>` : '';
  for (const [c] of CONDS) { const n = $('f-' + c); if (n !== document.activeElement && !n.hasAttribute('aria-invalid')) n.value = pctOf(s, c); }
  $('s-base').querySelector(`[value="${s.valueBase === 'avg30' ? 'avg30' : 'trend'}"]`).checked = true;
}
const STATUS = (s) => (s.mode === 'demo' ? ['info', 'Beispielsammlung', 'Änderungen gehen beim Beenden verloren.'] : s.status === 'loading' ? ['cloudwait', 'Lädt …', 'Deine Sammlung wird geladen.'] : s.status === 'offline' ? ['offline', 'Offline', 'Zurzeit besteht keine Verbindung zum Speicher.'] : s.status === 'error' ? ['alert', 'Speicherfehler', 'Der Speicher antwortet mit einem Fehler.']
  : s.mode === 'local' ? ['device', 'Nur auf diesem Gerät', 'Die Sammlung liegt nur in diesem Browser. Sichere sie regelmäßig als Datei.'] : ['cloud', platform.ownSite() ? 'In deiner Datenbank gespeichert' : 'In deinem Claude-Konto gespeichert', 'Handy und PC zeigen denselben Stand.']);
async function put(patch, text) { try { await store.saveSettings(patch); if (text) toast(text); } catch (e) { toast(e.message); update(); } }
function factor(n) {
  const x = Number(String(n.value).replace(/[%\s]/g, '').replace(',', '.')), ok = String(n.value).trim() !== '' && Number.isFinite(x) && x >= 0 && x <= 200, er = $('f-err');
  if (!ok) { n.setAttribute('aria-invalid', 'true'); n.setAttribute('aria-describedby', 'f-err'); er.hidden = false; er.innerHTML = `${icon('alert')}<span>${n.dataset.c}: bitte 0 bis 200 eintragen.</span>`; return; }
  n.removeAttribute('aria-invalid'); if (!document.querySelector('.er-facgrid [aria-invalid]')) er.hidden = true;
  put({ factors: { [n.dataset.c]: Math.round(x * 10) / 1000 } });
}
async function demo(e) {
  const b = e.currentTarget, on = store.state.mode !== 'demo'; if (b.getAttribute('aria-busy')) return; b.setAttribute('aria-busy', 'true');
  try { await store.setDemo(on); toast(on ? 'Du siehst jetzt die Beispielsammlung.' : 'Zurück in deiner Sammlung.'); } catch (x) { toast(x.message); } finally { b.removeAttribute('aria-busy'); }
}

/* ---------- Ausgeben ---------- */
const stamp = () => today();
async function out(b, kind) {
  if (b.getAttribute('aria-busy')) return; b.setAttribute('aria-busy', 'true');
  try {
    if (kind === 'json') {
      const text = store.exportJSON(), whole = JSON.parse(text).complete !== false;
      if (!whole && !await confirm('Die Sammlung ist noch nicht vollständig geladen. In dieser Sicherung könnten Karten fehlen.', { title: 'Trotzdem sichern?', ok: 'Trotzdem sichern' })) return;
      if (await give(`taschenkartei-${stamp()}${store.state.mode === 'demo' ? '-beispiel' : ''}.json`, text, 'Sicherung') && whole && store.state.mode !== 'demo') { try { localStorage.setItem(MARK, JSON.stringify({ at: new Date().toISOString() })); } catch { /* egal */ } update(); }
    } else if (JSON.parse(store.exportJSON()).complete || await confirm('Die Sammlung ist noch nicht vollständig geladen. In dieser Tabelle könnten Karten fehlen.', { title: 'Trotzdem speichern?', ok: 'Trotzdem speichern' })) await give(`taschenkartei-${stamp()}${store.state.mode === 'demo' ? '-beispiel' : ''}.csv`, await store.exportCSV(), 'Tabelle');
  } catch (e) { toast(e.message); } finally { b.removeAttribute('aria-busy'); }
}
/** Als Datei speichern oder, wenn das nicht geht, den Text zum Kopieren zeigen. true, wenn der Text beim Nutzer ist. */
async function give(name, text, what) {
  if (canSave !== false) { if (await platform.save(name, text)) { toast(`${what} gespeichert.`); return true; } const why = platform.saveMessage(); if (!why) { toast('Nicht gespeichert.'); return false; } return copyText(name, text, what, why); }
  return copyText(name, text, what, 'Dateien können hier nicht gespeichert werden.');
}
const copyText = (name, text, what, why) => new Promise((res) => {
  let ok = false;
  const s = sheet({
    title: `${what} kopieren`, cls: 'wide', onClose: () => res(ok), body: `<div class="stack">${note(`${esc(why)} Kopiere den Text stattdessen und lege ihn als Datei „${esc(name)}“ oder in einer Notiz ab.`)}<div class="field"><label for="cp-t">Inhalt, ${Math.max(1, Math.round(text.length / 1024))} KB</label><textarea id="cp-t" class="er-code" readonly rows="9"></textarea></div></div>`,
    actions: [{ label: 'Schließen' }, {
      label: 'Alles kopieren', kind: 'primary', icon: 'copy', close: false, async onClick() {
        const n = $('cp-t'); let done = false;
        try { await navigator.clipboard.writeText(text); done = true; } catch { n.focus(); n.select(); n.setSelectionRange(0, text.length); try { done = document.execCommand('copy'); } catch { /* unten */ } }
        if (!done) throw new Error('Kopieren ging nicht automatisch. Der Text ist markiert, bitte selbst kopieren.');
        ok = true; toast('Kopiert.');
      },
    }],
  });
  s.el.querySelector('#cp-t').value = text;
});

/* ---------- Einlesen ---------- */
async function file(input, then) {
  const f = input.files[0]; input.value = ''; if (!f) return;
  if (f.size > 20e6) return toast('Diese Datei ist zu groß für eine Sammlung.');
  const buf = await f.arrayBuffer(); let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder(new Uint8Array(buf)[0] === 0xff ? 'utf-16le' : 'windows-1252').decode(buf); } // Excel speichert CSV oft nicht als UTF-8
  then(text, f.name);
}
function paste(head, then, example = '') {
  const s = sheet({ title: head, cls: 'wide', focus: '#pa-t', body: `<div class="field"><label for="pa-t">Inhalt</label><textarea id="pa-t" class="er-code" rows="9" spellcheck="false" placeholder="${esc(example)}"></textarea></div>`, actions: [{ label: 'Abbrechen' }, { label: 'Prüfen', kind: 'primary', onClick() { const t = $('pa-t').value; if (!t.trim()) throw new Error('Bitte zuerst den Text einfügen.'); s.close(); then(t, 'Eingefügter Text'); return true; } }] });
}
const badList = (head, list, max = 40) => note(`<b>${head}</b><ul class="er-errs">${list.slice(0, max).map((x) => `<li>${esc(x)}</li>`).join('')}${list.length > max ? `<li>und ${list.length - max} weitere</li>` : ''}</ul>`, { bad: true });
function restore(text, name) {
  const stop = (t) => sheet({ title: 'Das ist keine Sicherung', body: `<p>${esc(t)}</p>`, actions: [{ label: 'Verstanden', kind: 'primary' }] });
  const p = store.previewJSON(text), d = p.data;
  if (p.error) return stop(/gültiges JSON/.test(p.error) ? 'Der Inhalt lässt sich nicht lesen. Bitte eine JSON-Sicherung aus dieser App öffnen. Tabellen gehören unter „Karten aus Tabelle einlesen“.' : p.error);
  const kinds = [['copies', 'Karten'], ['albums', 'Ordner'], ['wishes', 'Wünsche'], ['sales', 'Verkäufe']];
  let add = 0, diff = 0;
  const lines = kinds.map(([k, t]) => { const n = p.counts[k]; add += n.add; diff += n.differ; return [t, n.file, n.add, n.differ, n.same]; });
  const run = (overwrite) => async () => { const r = await store.importJSON(text, { overwrite }); if (!r.ok && !r.added) throw new Error(r.errors[0] || 'Es wurde nichts übernommen.'); s.close(); result(r, { what: 'Einträge', undo: true }); return true; };
  const s = sheet({
    title: 'Sicherung übernehmen?', cls: 'wide', body: `<div class="stack"><p class="mut">${esc(name)}${d.exported ? `, gesichert am ${date(d.exported)}` : ''}</p>${d.complete === false ? note('Diese Sicherung entstand, bevor alles geladen war. Es können Karten fehlen.', { bad: true }) : ''}
      <table class="t"><thead><tr><th>Inhalt</th><th>Datei</th><th>neu</th><th>anders</th><th>gleich</th></tr></thead><tbody>${lines.map((l) => `<tr>${l.map((x, i) => (i ? `<td>${x}</td>` : `<td>${x}</td>`)).join('')}</tr>`).join('')}</tbody></table>
      <p>${add || diff ? 'Neues wird ergänzt. Nichts wird gelöscht, auch wenn es in der Sicherung fehlt.' : p.blocked || p.errors.length ? 'Aus dieser Sicherung lässt sich nichts übernehmen.' : 'Alles aus dieser Sicherung ist schon vorhanden.'}</p>${diff ? note(`${plural(diff, 'Eintrag ist', 'Einträge sind')} hier anders als in der Sicherung. „Nur Neues“ lässt ${diff === 1 ? 'ihn' : 'sie'}, wie ${diff === 1 ? 'er' : 'sie'} jetzt ${diff === 1 ? 'ist' : 'sind'}. „Auch ersetzen“ holt den Stand der Sicherung zurück, spätere Änderungen daran gehen verloren.`) : ''}${p.blocked ? note(`${plural(p.blocked, 'Eintrag passt', 'Einträge passen')} nicht zum jetzigen Stand, etwa weil die Karte inzwischen verkauft oder zurückgeholt ist, und ${p.blocked === 1 ? 'bleibt' : 'bleiben'} aus.`) : ''}${p.errors.length ? badList(`${plural(p.errors.length, 'Eintrag ist', 'Einträge sind')} nicht lesbar und ${p.errors.length === 1 ? 'bleibt' : 'bleiben'} aus`, p.errors) : ''}</div>`,
    actions: [{ label: add || diff ? 'Abbrechen' : 'Schließen' }, diff ? { label: 'Auch ersetzen', kind: add ? '' : 'danger', onClick: run(true) } : null, add ? { label: diff ? 'Nur Neues' : 'Übernehmen', kind: 'primary', onClick: run(false) } : null].filter(Boolean),
  });
}
function result(r, { what, undo, skipped = 0, open = 0 }) {
  const bad = r.errors.length, count = plural(r.added, what === 'Karten' ? 'Karte' : 'Eintrag', what);
  if (!bad && !r.unmatched && !open) return toast(r.added ? `${count} übernommen.` : 'Nichts Neues, alles war schon da.', { undo: undo && r.added > 0 });
  sheet({ title: r.added ? `${count} übernommen` : 'Nichts übernommen', cls: 'wide', body: `<div class="stack">${r.skipped ? `<p>${plural(r.skipped, 'Eintrag war', 'Einträge waren')} schon vorhanden.</p>` : ''}${r.unmatched ? note(`${plural(r.unmatched, 'Karte steht', 'Karten stehen')} nicht eindeutig im Katalog. ${r.unmatched === 1 ? 'Sie ist' : 'Sie sind'} mit deinen Angaben gespeichert, aber ohne Marktpreis. Ein eigener Preis hilft.`) : ''}${open ? note(`${plural(open, 'Karte braucht', 'Karten brauchen')} noch die Angabe der Variante, vorher bleibt der Wert offen.`) : ''}${bad ? note(`<b>${plural(bad, 'Zeile wurde', 'Zeilen wurden')} ausgelassen</b><ul class="er-errs">${r.errors.slice(0, 60).map((x) => `<li>${esc(x)}</li>`).join('')}${bad > 60 ? `<li>und ${bad - 60} weitere</li>` : ''}</ul>`, { bad: true }) : ''}</div>`,
    actions: [r.added && undo ? { label: 'Rückgängig', icon: 'undo', async onClick() { if (!await store.undo()) throw new Error('Das ließ sich nicht mehr rückgängig machen.'); toast('Import zurückgenommen.'); } } : null, { label: 'Fertig', kind: 'primary' }].filter(Boolean) });
}

/* ---------- CSV-Vorschau: store.readCSV liest, store.importCSV übernimmt genau dieses Ergebnis ---------- */
const TEMPLATE = '\ufeffName;Originalname;Set;Nummer;Sprache;Variante;Zustand;Anzahl;Kaufpreis;Kaufdatum;Notiz\r\nGlurak ex;;MEW;006/165;DE;holo;NM;1;24,90;03.05.2025;Beispielzeile, bitte löschen\r\n;리자몽 ex;SV2a;006/165;KO;;NM;1;;;Beispielzeile, bitte löschen\r\n';
async function preview(text, name) {
  const table = store.readCSV(text); const stop = (t) => sheet({ title: 'So lässt sich die Tabelle nicht lesen', body: `<p>${esc(t)}</p>`, actions: [{ label: 'Vorlage holen', onClick() { give('taschenkartei-vorlage.csv', TEMPLATE, 'Vorlage'); } }, { label: 'Verstanden', kind: 'primary' }] });
  if (table.error) return stop(table.error);
  const good = table.rows.filter((r) => !r.err), bad = table.rows.filter((r) => r.err), there = good.filter((r) => r.there).length, n = good.reduce((a, r) => a + r.qty, 0) - there;
  let shown = 8, gone = false;
  const s = sheet({
    title: 'Tabelle prüfen', cls: 'wide', onClose: () => { gone = true; }, body: `<div class="stack"><p><b>${plural(n, 'Karte', 'Karten')}</b> in ${plural(good.length, 'Zeile', 'Zeilen')} <span class="mut">aus ${esc(name)}</span></p><p class="sm mut" id="pv-m" role="status">Der Katalog wird abgeglichen …</p>
      ${there ? note(`${plural(there, 'Karte ist', 'Karten sind')} schon vorhanden und ${there === 1 ? 'bleibt' : 'bleiben'} unverändert.`) : ''}
      ${bad.length ? badList(`${plural(bad.length, 'Zeile hat', 'Zeilen haben')} einen Fehler und ${bad.length === 1 ? 'bleibt' : 'bleiben'} aus`, bad.map((r) => `Zeile ${r.line}: ${r.err}`)) : ''}
      <ul class="er-pv" id="pv-l"></ul><button type="button" class="btn wide" id="pv-more">Mehr zeigen</button>
      ${table.ignored.length ? `<p class="hint">Nicht verwendete Spalten: ${esc(table.ignored.join(', '))}</p>` : ''}</div>`,
    actions: [{ label: 'Abbrechen' }, n ? { label: `${plural(n, 'Karte', 'Karten')} übernehmen`, kind: 'primary', id: 'pv-ok', async onClick() {
      const before = new Set(store.state.copies.map((c) => c.id)), r = await store.importCSV(table); if (!r.ok && !r.added) throw new Error(r.errors[0] || 'Es wurde nichts übernommen.');
      const fresh = store.state.copies.filter((c) => !before.has(c.id)); await catalog.ensure(fresh.map((c) => c.k)); s.close();
      result(r, { what: 'Karten', undo: true, open: fresh.filter((c) => c.k && !c.variant && catalog.peek(c.k)?.v.length > 1).length }); return true;
    } } : null].filter(Boolean),
  });
  const draw = () => {
    $('pv-l').innerHTML = good.slice(0, shown).map((r) => { const o = r.raw, m = o.manual, c = { k: o.k, manual: m, lang: o.lang }, x = names(c), i = setInfo(c); return `<li><span class="sm mut num">${r.line}</span><span><b>${esc(x.main)}</b>${x.orig ? ` <span lang="${esc(x.origLang)}">${esc(x.orig)}</span>` : ''}<span class="u sm mut">${langChip(o.lang)} ${esc([i.label, o.variant, o.cond].filter(Boolean).join(' · '))}</span></span><span class="r sm">${r.qty > 1 ? `<b>${r.qty}×</b> ` : ''}${isNum(o.buy) ? eur(o.buy) : ''}<span class="m ${r.hit ? 'yes' : 'mut'}">${r.there ? 'schon da' : r.hit === undefined ? '' : r.hit ? `${icon('check')}Katalog` : 'ohne Katalog'}</span></span></li>`; }).join('');
    $('pv-more').hidden = shown >= good.length; $('pv-more').textContent = `${Math.min(40, good.length - shown)} weitere zeigen`;
  };
  $('pv-more').onclick = () => { shown += 40; draw(); }; draw();
  let ok = 0, t0 = performance.now();
  try {
    for (const r of good) {
      await store.matchRow(table, r); if (r.hit) ok++;
      if (performance.now() - t0 > 24) { await new Promise((x) => setTimeout(x)); t0 = performance.now(); if (gone) return; }
    }
    if (gone) return; await catalog.ensure(good.slice(0, 200).map((r) => r.raw.k)); if (gone) return; draw(); $('pv-m').textContent = `${ok} von ${good.length} Zeilen eindeutig im Katalog erkannt.${ok < good.length ? ' Die übrigen übernimmt die App mit deinen Angaben, aber ohne Marktpreis.' : ''}`;
  } catch { if (!gone) $('pv-m').textContent = 'Der Katalog ist gerade nicht erreichbar. Alle Karten kämen ohne Zuordnung und Marktpreis in die Sammlung.'; }
}
