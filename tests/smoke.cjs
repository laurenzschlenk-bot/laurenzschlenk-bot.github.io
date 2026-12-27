// Öffnet Startseite und beide Apps ohne persönlichen Link in Handygröße. Es geht keine Anfrage ins Netz.
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const PAGES = [
  { url: '/', title: 'Meine Seiten' },
  { url: '/giessplan/', title: 'Gießplan', gate: true },
  { url: '/karten/', title: 'Taschenkartei', gate: true },
];

const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (p.endsWith(path.sep)) p += 'index.html';
  if (!p.startsWith(ROOT + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

async function check(browser, base, page) {
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'de-DE', serviceWorkers: 'block' });
  try {
    await context.route(u => u.origin !== base && /^https?:$/.test(u.protocol), route => {
      const host = new URL(route.request().url()).hostname;
      if (host === 'firestore.googleapis.com') return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":{"status":"PERMISSION_DENIED"}}' });
      errors.push('Anfrage an fremde Adresse: ' + host);
      return route.abort();
    });
    const tab = await context.newPage();
    tab.setDefaultTimeout(8000);
    tab.on('pageerror', e => errors.push('Seitenfehler: ' + (e.stack || e)));
    tab.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400) errors.push(`${r.status()} für ${new URL(r.url()).pathname}`); });
    const r = await tab.goto(base + page.url, { waitUntil: 'load', timeout: 15000 });
    if (!r.ok()) errors.push('Status ' + r.status());
    const title = await tab.title();
    if (!title.includes(page.title)) errors.push(`Titel ist „${title}“`);
    if (page.gate) {
      const gate = tab.getByRole('dialog', { name: page.title });
      await gate.getByLabel('Persönlicher Link').waitFor({ state: 'visible' });
      await gate.getByLabel('Persönlicher Link').fill('kein Link');
      await gate.getByRole('button', { name: 'Öffnen' }).click();
      await gate.getByText('Das ist kein gültiger Link.').waitFor();
    } else {
      await tab.getByRole('heading', { name: page.title }).waitFor();
    }
    await tab.waitForTimeout(1500);   // Fehler nach dem Start abwarten
    const [wide, view] = await tab.evaluate(() => [Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), document.documentElement.clientWidth]);
    if (wide > view || view > 390) errors.push(`Seite ist ${wide} px breit, sichtbar sind ${view} px`);
  } catch (e) { errors.push(String(e.message || e)); } finally { await context.close(); }
  return errors;
}

// Ein Besuch mit Netz, dann ohne Netz neu laden. Der Schlüssel ist erfunden, die Datenbank wird im Browser nachgestellt.
async function offline(browser, base, url) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'de-DE' }), errors = [];
  try {
    await context.addInitScript(() => {
      const real = globalThis.fetch;
      globalThis.fetch = (u, o) => String(u.url || u).startsWith(location.origin) ? real(u, o) : navigator.onLine ? Promise.resolve(new Response(String(u).includes(':runQuery') ? '[]' : '{}', { status: String(u).includes('/f/') ? 404 : 200 })) : Promise.reject(new TypeError('ohne Netz'));
    });
    const tab = await context.newPage(); tab.setDefaultTimeout(8000);
    await tab.goto(`${base}${url}#k=${'a'.repeat(30)}`, { waitUntil: 'load' });
    await tab.evaluate(async () => { await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 50)); });
    await context.setOffline(true);
    tab.on('pageerror', e => errors.push('Seitenfehler: ' + (e.stack || e)));
    tab.on('requestfailed', r => { if (r.url().startsWith(base)) errors.push('Ohne Netz nicht da: ' + new URL(r.url()).pathname); });
    await tab.reload({ waitUntil: 'load' }); await tab.waitForTimeout(1500);
    const text = await tab.evaluate(() => document.body.innerText);
    if (/startet gerade nicht/.test(text) || text.length < 80) errors.push('Startet nicht: ' + text.slice(0, 120));
  } catch (e) { errors.push(String(e.message || e)); } finally { await context.close(); }
  return errors;
}

(async () => {
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser, bad = 0;
  try {
    browser = await chromium.launch();
    for (const page of PAGES) {
      const errors = await check(browser, base, page);
      console.log((errors.length ? 'FEHLER  ' : 'ok  ') + page.url);
      for (const e of errors) console.error('    ' + e);
      bad += errors.length;
    }
    for (const url of ['/giessplan/', '/karten/']) {
      const errors = await offline(browser, base, url);
      console.log((errors.length ? 'FEHLER  ' : 'ok  ') + url + ' ohne Netz');
      for (const e of errors) console.error('    ' + e);
      bad += errors.length;
    }
  } finally { await browser?.close(); server.closeAllConnections(); server.close(); }
  if (bad) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
