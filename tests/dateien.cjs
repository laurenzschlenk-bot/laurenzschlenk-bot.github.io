// Prüft ohne Browser: Jede Datei aus FILES in den Service Workern existiert, und alle Programmdateien sind gültiges JavaScript.
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const errors = [];

const all = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else all.push(p);
  }
})(ROOT);
const rel = p => path.relative(ROOT, p);

// ---------- Service Worker ----------
const workers = all.filter(p => path.basename(p) === 'sw.js');
if (workers.length < 2) errors.push('Weniger als zwei sw.js gefunden');
for (const sw of workers) {
  const m = /const FILES = (\[[^\]]*\])/.exec(fs.readFileSync(sw, 'utf8'));
  const files = m ? vm.runInNewContext(m[1]) : [];
  if (!files.length) errors.push(`${rel(sw)}: FILES nicht gefunden oder leer`);
  for (const f of files) {
    const p = path.join(path.dirname(sw), f, f.endsWith('/') ? 'index.html' : '');
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) errors.push(`${rel(sw)}: ${f} fehlt`);
  }
}

// Die Taschenkartei muss nach dem ersten Besuch ohne Netz starten: Programm und Stile gehören in FILES
{
  const files = new Set(vm.runInNewContext(/const FILES = (\[[^\]]*\])/.exec(fs.readFileSync(path.join(ROOT, 'karten/sw.js'), 'utf8'))[1]));
  for (const p of all.map(rel).filter(p => /^karten\/(css|js)\//.test(p))) if (!files.has(p.slice(7))) errors.push(`karten/sw.js: ${p.slice(7)} fehlt in FILES`);
}

// ---------- Syntax ----------
// Module werden als .mjs geprüft, sonst hält Node sie je nach Version für klassische Skripte.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seiten-'));
const scripts = all.filter(p => /\.(js|cjs|mjs)$/.test(p));
try {
  for (const p of scripts) {
    const code = fs.readFileSync(p, 'utf8');
    const module = !p.endsWith('.cjs') && /^\s*(import[\s{*'"]|export[\s{*])|[;}]export\s*\{/m.test(code);
    const copy = path.join(tmp, module ? 'datei.mjs' : 'datei.cjs');
    fs.writeFileSync(copy, code);
    const r = spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
    if (r.status !== 0) errors.push(`${rel(p)}: ${r.stderr.trim()}`);
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`ok  ${workers.length} Service Worker, ${scripts.length} Programmdateien`);
