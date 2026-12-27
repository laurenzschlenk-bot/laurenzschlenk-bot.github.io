// Ersetzt für die eigenen Seiten den Speicher, den die Apps in Claude benutzen (window.claude), durch Firestore über REST.
// Der geheime Schlüssel im Link (#k=…) ist die Zugangsberechtigung. Im Repo stehen weder Schlüssel noch Daten.
(() => {
  const own = document.currentScript.dataset, APP = own.app, TITLE = own.title;
  const DB = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem('wolke.test')) || `https://firestore.googleapis.com/v1/projects/${own.db}/databases/(default)/documents`;
  const PATH = DB.slice(DB.indexOf('projects/')), KEY = /^[a-z0-9]{24,64}$/, PAGE = 300, SLOT = 'wolke.' + APP;
  const fail = (code, message) => Object.assign(new Error(message || code), { code });
  const stamp = s => { const m = /^(.{19})(?:\.(\d+))?/.exec(s || ''); return m ? m[1] + '.' + (m[2] || '').padEnd(9, '0') : ''; };
  const copy = v => JSON.parse(JSON.stringify(v));

  // ---------- Schlüssel ----------
  const secret = t => { t = String(t).trim(); const k = (t.match(/#k=([a-z0-9]+)/) || [, t])[1]; return KEY.test(k) ? k : null; };
  let key = null;
  try { key = secret(location.hash.startsWith('#k=') ? location.hash : '') || secret(localStorage.getItem(SLOT + '.key') || ''); if (key) localStorage.setItem(SLOT + '.key', key); } catch { /* kein Speicher */ }
  const link = () => key ? location.origin + location.pathname + '#k=' + key : '';
  addEventListener('hashchange', () => { const k = location.hash.startsWith('#k=') && secret(location.hash); if (k && k !== key) location.reload(); });

  function gate(text) {
    if (document.getElementById('wolke-tor')) return;
    const put = () => {
      const d = document.createElement('div'); d.id = 'wolke-tor'; d.lang = 'de'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'wolke-t');
      d.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:20px;background:#22301a;color:#1f2817;font:16px/1.5 system-ui,sans-serif';
      d.innerHTML = `<form style="background:#f8f1d8;border-radius:18px;padding:24px;max-width:420px;width:100%;box-sizing:border-box"><h1 id="wolke-t" style="font-size:24px;line-height:1.2;margin:0 0 8px"></h1><p id="wolke-p" style="margin:0 0 14px"></p><label for="wolke-i" style="font-weight:600">Persönlicher Link</label><input id="wolke-i" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="wolke-e" style="font:inherit;width:100%;box-sizing:border-box;padding:12px;margin:6px 0;border:1px solid #6b7556;border-radius:10px;background:#fff;color:#111"><p id="wolke-e" role="alert" style="margin:0 0 10px;color:#8b1f12;min-height:1.5em"></p><button style="font:inherit;font-weight:700;width:100%;padding:13px;border:0;border-radius:10px;background:#4c6227;color:#fff;cursor:pointer">Öffnen</button></form>`;
      d.querySelector('#wolke-t').textContent = TITLE; d.querySelector('#wolke-p').textContent = text;
      d.querySelector('form').onsubmit = e => {
        e.preventDefault(); const k = secret(d.querySelector('input').value);
        if (!k) { d.querySelector('#wolke-e').textContent = 'Das ist kein gültiger Link.'; return; }
        try { localStorage.setItem(SLOT + '.key', k); } catch { /* dann eben nur über den Link */ }
        location.hash = 'k=' + k; location.reload();
      };
      document.body.append(d); d.querySelector('input').focus();
    };
    document.body ? put() : addEventListener('DOMContentLoaded', put);
  }

  // ---------- Verbindung ----------
  async function call(url, body) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
    let r;
    try { r = await fetch(url, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), signal: stop.signal, referrerPolicy: 'no-referrer', cache: 'no-store' }); if (r.ok) return await r.json(); } catch { throw fail('unavailable'); } finally { clearTimeout(t); }
    if (r.status === 403) { gate('Dieser Link hat keinen Zugriff. Bitte füge deinen persönlichen Link noch einmal ein.'); throw fail('permission_denied'); }
    if (r.status === 404) throw fail('not_found');
    if (r.status === 429) throw fail('resource_exhausted');
    let why = ''; try { why = (await r.json()).error?.status; } catch { /* egal */ }
    throw fail(r.status === 409 || why === 'FAILED_PRECONDITION' ? 'conflict' : 'unavailable');
  }

  // ---------- Dokumente: Pfad a/b/c liegt als a~b~c in der Sammlung d ----------
  const docs = new Map(), subs = new Set();   // Pfad -> { t, v }; v null = gelöscht
  let cur = null, live = false, denied = false, known = false, run = null;
  try { const m = JSON.parse(localStorage.getItem(SLOT) || 'null'); if (m && key && m.key === key) { cur = m.cur; known = true; for (const [p, d] of Object.entries(m.docs)) docs.set(p, d); } } catch { /* neu laden */ }
  const keep = () => { try { localStorage.setItem(SLOT, JSON.stringify({ key, cur, docs: Object.fromEntries(docs) })); } catch { /* voll: beim nächsten Start neu laden */ } };
  const parent = p => p.slice(0, p.lastIndexOf('/'));
  const snap = p => { const d = docs.get(p), v = d?.v ?? null; return { id: p.split('/').pop(), exists: v !== null, data: () => v === null ? undefined : copy(v), metadata: { fromCache: !live, hasPendingWrites: false } }; };
  const list = c => { const a = [...docs].filter(([p, d]) => d.v !== null && parent(p) === c).map(([p]) => snap(p)); return { docs: a, empty: !a.length, size: a.length, forEach: f => a.forEach(f), metadata: { fromCache: !live, hasPendingWrites: false } }; };
  const tell = s => { if (subs.has(s) && (known || live)) { try { s.next(s.doc ? snap(s.path) : list(s.path)); } catch (e) { console.error(e); } } };
  const shout = paths => { for (const s of [...subs]) if (!paths || paths.some(p => s.doc ? p === s.path : parent(p) === s.path)) tell(s); };
  function take(p, t, v) { const old = docs.get(p); if (old && stamp(old.t) >= stamp(t)) return false; docs.set(p, { t, v }); return JSON.stringify(old?.v ?? null) !== JSON.stringify(v); }

  async function pull() {
    const hit = [];
    // Etwas überlappen: ein gleichzeitiger Schreibvorgang kann einen etwas älteren Zeitstempel tragen
    let from = cur ? new Date(Date.parse(cur) - 60000).toISOString() : null, last = '';
    for (;;) {
      const q = { from: [{ collectionId: 'd' }], orderBy: [{ field: { fieldPath: 'u' } }, { field: { fieldPath: '__name__' } }], limit: PAGE };
      if (last) q.startAt = { values: [{ timestampValue: from }, { referenceValue: last }], before: false };
      else if (from) q.where = { fieldFilter: { field: { fieldPath: 'u' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: from } } };
      const got = (await call(`${DB}/a/${key}:runQuery`, { structuredQuery: q })).map(x => x.document).filter(Boolean);
      for (const d of got) {
        const p = d.name.split('/').pop().replaceAll('~', '/'), f = d.fields; last = d.name; cur = from = f.u.timestampValue;
        try { if (take(p, d.updateTime, f.d.booleanValue ? null : JSON.parse(f.j.stringValue))) hit.push(p); } catch { /* unlesbar */ }
      }
      if (got.length < PAGE) break;
    }
    keep(); return hit;
  }
  /** Neues holen. Gleichzeitige Aufrufe teilen sich eine Abfrage. */
  const sync = () => run ||= pull().then(hit => { const was = live; live = true; denied = false; if (!was) shout(); else if (hit.length) shout(hit); }, e => {
    if (e.code === 'permission_denied' && !denied) { denied = true; for (const s of [...subs]) s.error?.(e); }
    if (live) { live = false; shout(); } throw e;
  }).finally(() => { run = null; });

  async function put(p, v, before) {
    const w = { update: { name: `${PATH}/a/${key}/d/${p.replaceAll('/', '~')}`, fields: { j: { stringValue: v === null ? '' : JSON.stringify(v) }, d: { booleanValue: v === null } } }, updateTransforms: [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }] };
    if (before) w.currentDocument = { updateTime: before };
    const r = await call(`${DB}:commit`, { writes: [w] });
    if (take(p, r.writeResults[0].updateTime || r.commitTime, v)) { keep(); shout([p]); }
  }
  /** Teil-Änderung auf dem neuesten Stand; schreibt ein anderes Gerät dazwischen, noch einmal lesen. */
  async function update(p, part) {
    part = copy(part);
    for (let i = 0; ; i++) {
      await sync(); const d = docs.get(p);
      if (!d || d.v === null) throw fail('not_found');
      try { return await put(p, { ...d.v, ...part }, d.t); } catch (e) { if (e.code !== 'conflict' || i > 3) throw e; }
    }
  }
  const watch = (path, doc) => (next, error) => { const s = { path, doc, next, error }; subs.add(s); queueMicrotask(() => { tell(s); if (denied) error?.(fail('permission_denied')); }); return () => subs.delete(s); };
  const random = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
  const doc = p => ({ id: p.split('/').pop(), get: async () => { await sync(); return snap(p); }, set: v => put(p, copy(v)), update: v => update(p, v), delete: () => put(p, null), onSnapshot: watch(p, true) });
  const db = { doc, collection: c => ({ doc: id => doc(c + '/' + (id || random(10))), add: async v => { const r = doc(c + '/' + random(10)); await r.set(v); return r; }, get: async () => { await sync(); return list(c); }, onSnapshot: watch(c, false) }) };

  // ---------- Dateien: Fotos und Preislisten in der Sammlung f ----------
  const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const to64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });
  const shelf = async () => { try { return await caches.open(SLOT); } catch { return null; } };
  const spot = id => new URL('datei/' + id, location.href.split('#')[0]).href;
  async function load(id) {
    const d = await call(`${DB}/a/${key}/f/${id}`), f = d.fields;
    if (f.d?.booleanValue) throw fail('not_found');
    const b = new Blob([from64(f.b.bytesValue || '')], { type: f.t.stringValue });
    try { await (await shelf())?.put(spot(id), new Response(b)); } catch { /* Speicher voll */ }
    return b;
  }
  const stored = async id => { try { const r = await (await shelf())?.match(spot(id)); return r ? await r.blob() : null; } catch { return null; } };
  const urls = new Map();
  /** Adresse eines Fotos. Fotos ändern sich nie, darum zuerst aus dem Gerätespeicher. */
  function blobUrl(id) {
    if (!urls.has(id)) { const p = (async () => URL.createObjectURL(await stored(id) || await load(id)))(); p.catch(() => urls.delete(id)); urls.set(id, p); }
    return urls.get(id);
  }
  /** Gepackte JSON-Datei, z. B. Preise. Ohne Netz der letzte Stand. */
  async function file(id) {
    let b; try { b = await load(id); } catch (e) { b = await stored(id); if (!b) throw e; }
    return JSON.parse(await new Response(b.type === 'application/gzip' ? b.stream().pipeThrough(new DecompressionStream('gzip')) : b).text());
  }
  async function smaller(b) {   // Ein Dokument fasst höchstens 1 MB
    const bmp = await createImageBitmap(b).catch(() => { throw fail('unsupported_type'); });
    for (const [edge, q] of [[1600, .82], [1400, .75], [1100, .7], [800, .65]]) {
      const k = Math.min(1, edge / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      const out = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (out && out.size < 700000) return out;
    }
    throw fail('too_large');
  }
  const store = (id, type, bytes, gone) => call(`${DB}:commit`, { writes: [{ update: { name: `${PATH}/a/${key}/f/${id}`, fields: { b: { bytesValue: bytes }, t: { stringValue: type }, d: { booleanValue: gone } } }, updateTransforms: [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }] }] });
  const assets = {
    async upload(blob) {
      if (!(blob.type === 'image/jpeg' && blob.size < 700000)) blob = await smaller(blob);
      const id = random(16); await store(id, 'image/jpeg', await to64(blob), false);
      try { await (await shelf())?.put(spot(id), new Response(blob)); } catch { /* Speicher voll */ }
      return { id, url: await blobUrl(id) };
    },
    async delete(id) { await store(id, '', '', true); urls.delete(id); try { await (await shelf())?.delete(spot(id)); } catch { /* egal */ } return { deleted: true }; }
  };
  const downloads = { async save({ filename, data }) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' })); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } };

  const parts = { db, assets, downloads, user: { id: async () => 'ich' } };
  window.claude = { own: true, use: async n => key ? parts[n] || null : null, blobUrl, file, link };
  // Bilder mit data-blob füllen
  const fill = i => { const id = i.dataset.blob; i.removeAttribute('data-blob'); blobUrl(id).then(u => { i.src = u; const a = i.closest('a[data-bloblink]'); if (a) a.href = u; }, () => { i.alt = 'Foto nicht verfügbar'; }); };
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) (n.matches('img[data-blob]') ? [n] : n.querySelectorAll('img[data-blob]')).forEach(fill); }).observe(document.documentElement, { childList: true, subtree: true });

  if (!key) { gate('Füge hier deinen persönlichen Link ein. Danach merkt sich dieses Gerät ihn.'); return; }
  const tick = () => { if (!document.hidden) sync().catch(() => {}); };
  tick(); setInterval(tick, 30000); for (const e of ['focus', 'online']) addEventListener(e, tick); document.addEventListener('visibilitychange', tick);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
