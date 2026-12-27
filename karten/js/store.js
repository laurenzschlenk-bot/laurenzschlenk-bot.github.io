// Speicher der Sammlung. Anzeige = bestätigter Stand (base) + eigene laufende Änderungen (over).
// Fällt ein Schreibvorgang endgültig aus, wird nur seine Überlagerung entfernt; dadurch erscheint
// wieder der letzte bekannte Stand einschließlich inzwischen eingetroffener Fernänderungen.
import * as platform from './platform.js';
import * as catalog from './catalog.js';
import * as value from './value.js';

const COLLS = ['copies', 'sales', 'wishes', 'albums'];
const ALL = [...COLLS, 'settings'];
const CONDS = ['MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO'];
const PREFIX = 'pks1:';
/** Zeiten in ms; nur für Tests ändern. */
export const config = { loadMs: 10000, retryMs: 1000, resubscribeMs: 5000, parallel: 4 };

export const DEFAULT_SETTINGS = Object.freeze({ factors: value.FACTORS, valueBase: 'trend', hidden: false, seenVersion: null });

/**
 * Nur lesen. Ergänzungen zum Vertrag: message (deutscher Hinweis zum Zustand oder ''),
 * pending (Zahl noch nicht bestätigter Schreibvorgänge), canUndo.
 */
export const state = {
  copies: [], sales: [], wishes: [], albums: [], settings: DEFAULT_SETTINGS,
  mode: 'local', status: 'loading', message: '', pending: 0, canUndo: false,
};

// ---------- Kleine Helfer ----------
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (message, code, extra) => Object.assign(new Error(message), { code: code || 'invalid', ...extra });
const isObj = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const clone = (x) => JSON.parse(JSON.stringify(x));
function freeze(x) {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); }
  return x;
}
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
}
const isDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const goodId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id) && !id.includes('--');
/** Kennungen aus demo.js; sie dürfen nie in eine echte Sammlung gelangen. */
const DEMO_ID = /^[acsw]_demo/;
const DEMO_TEXT = 'Das gehört zur Beispielsammlung und wird nicht in die echte Sammlung übernommen.';
let lastTime = 0;
export function newId(prefix = 'c') {
  lastTime = Math.max(Date.now(), lastTime + 1);
  const r = globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  return `${prefix}_${lastTime.toString(36)}${r.toString(36).padStart(7, '0')}`;
}

/** „1.234,56 €", „12,50", „12.50" -> Zahl; leer -> null; unlesbar -> NaN. english: Komma trennt Tausender. */
function amount(x, english = false) {
  if (x === null || x === undefined) return null;
  if (typeof x === 'number') return Number.isFinite(x) ? x : NaN;
  let s = String(x).replace(/[\s\u00a0\u202f]|€|EUR/gi, '');
  if (!s) return null;
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (comma >= 0) s = english && /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (dot >= 0 && !english && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN;
}

// ---------- Datensätze prüfen ----------
function money(x, label) {
  const n = amount(x);
  if (n === null) return null;
  if (Number.isNaN(n) || n < 0) throw fail(`${label} ist keine gültige Zahl.`);
  return n;
}
function day(x, label) {
  if (x === null || x === undefined || x === '') return null;
  if (!isDate(x)) throw fail(`${label} ist kein gültiges Datum.`);
  return x;
}
const str = (x) => (x === null || x === undefined ? '' : String(x));
const orNull = (x) => (x === undefined || x === '' ? null : x);
function manualOf(m) {
  if (!isObj(m)) return null;
  const out = { ...m, name: str(m.name), orig: str(m.orig), set: str(m.set), no: str(m.no) };
  return out.name || out.orig || out.no ? out : null;
}
function subject(o) {
  o.k = orNull(o.k);
  if (o.k !== null && typeof o.k !== 'string') throw fail('Ungültige Karte.');
  o.manual = o.k ? null : manualOf(o.manual);
  if (!o.k && !o.manual) throw fail('Bitte eine Karte auswählen oder einen Namen eingeben.');
  o.variant = orNull(o.variant);
  if (!platform.LANGS.includes(o.lang)) throw fail('Bitte eine gültige Sprache wählen.');
  o.note = str(o.note);
  o.created ||= new Date().toISOString();
}
const DEFAULTS = {
  copies: { k: null, manual: null, variant: null, kind: null, lang: 'de', cond: 'NM', grade: null, first: false, buy: null, buyDate: null, album: null, slot: null, photo: null, thumb: null, note: '', own: [] },
  sales: { copy: null, date: null, price: 0, fees: 0, ship: 0 },
  wishes: { k: null, manual: null, variant: null, lang: 'de', max: null, note: '' },
  albums: { name: '', kind: 'free', setId: null, lang: null, pages: 1, per: 9, order: 0 },
  settings: {},
};
const CLEAN = {
  copies(o) {
    subject(o);
    if (!CONDS.includes(o.cond)) throw fail('Bitte einen gültigen Zustand wählen.');
    o.grade = isObj(o.grade) && (str(o.grade.by) || str(o.grade.note)) ? { ...o.grade, by: str(o.grade.by), note: str(o.grade.note) } : null;
    o.first = Boolean(o.first);
    o.kind = typeof o.kind === 'string' && /^[a-z]{1,12}$/.test(o.kind) ? o.kind : null; // Kartentyp von Hand, siehe kinds.js
    o.buy = money(o.buy, 'Der Kaufpreis');
    o.buyDate = day(o.buyDate, 'Das Kaufdatum');
    o.album = orNull(o.album); o.photo = orNull(o.photo); o.thumb = orNull(o.thumb);
    o.slot = o.album === null ? null : orNull(o.slot);
    if (o.slot !== null && (!Number.isInteger(o.slot) || o.slot < 0)) throw fail('Ungültiger Ordnerplatz.');
    if (!Array.isArray(o.own)) throw fail('Ungültige eigene Preise.');
    o.own = o.own.map((e) => {
      const d = day(e?.[0], 'Das Datum des eigenen Preises'), p = money(e?.[1], 'Der eigene Preis');
      if (!d || p === null) throw fail('Eigene Preise brauchen Datum und Betrag.');
      return [d, p];
    });
  },
  sales(o) {
    if (!isObj(o.copy)) throw fail('Dem Verkauf fehlt die Karte.');
    o.copy = clean('copies', o.copy);
    o.date = day(o.date, 'Das Verkaufsdatum');
    if (!o.date) throw fail('Bitte ein Verkaufsdatum angeben.');
    o.price = money(o.price, 'Der Verkaufspreis');
    if (o.price === null) throw fail('Bitte einen Verkaufspreis angeben.');
    o.fees = money(o.fees, 'Die Gebühr') ?? 0;
    o.ship = money(o.ship, 'Das Porto') ?? 0;
  },
  wishes(o) { subject(o); o.max = money(o.max, 'Der Höchstpreis'); },
  albums(o) {
    o.name = str(o.name).trim();
    if (!o.name) throw fail('Bitte einen Namen für den Ordner eingeben.');
    if (!['set', 'free'].includes(o.kind)) throw fail('Ungültige Ordnerart.');
    if (![4, 9, 12].includes(o.per)) throw fail('Bitte 4, 9 oder 12 Fächer je Seite wählen.');
    if (!Number.isInteger(o.pages) || o.pages < 1 || o.pages > 500) throw fail('Bitte 1 bis 500 Seiten wählen.');
    o.setId = orNull(o.setId); o.lang = orNull(o.lang);
    if (!isNum(o.order)) o.order = 0;
  },
  settings() {},
};
function clean(coll, input) {
  const o = { ...DEFAULTS[coll], ...clone(input) };
  if (coll !== 'settings' && !goodId(o.id)) throw fail('Ungültige Kennung.');
  CLEAN[coll](o);
  return freeze(o);
}
/** Gespeichertes nachsichtig lesen: fehlende Felder ergänzen, Unbekanntes behalten. */
const parsed = new WeakMap();
function read(coll, id, raw) {
  let o = parsed.get(raw);
  if (!o) {
    o = { ...DEFAULTS[coll], ...clone(raw) };
    if (coll !== 'settings') o.id = id;
    if (coll === 'copies' && !Array.isArray(o.own)) o.own = [];
    if (coll === 'sales') o.copy = { ...DEFAULTS.copies, ...(isObj(o.copy) ? o.copy : {}) };
    parsed.set(raw, freeze(o));
  }
  return o;
}

// ---------- Schreibwarteschlange ----------
const MESSAGES = {
  quota_exceeded: 'Der Speicher ist voll. Bitte nicht mehr benötigte Einträge löschen.',
  resource_exhausted: 'Zu viele Änderungen auf einmal. Bitte in einer Minute erneut versuchen.',
  revoked: 'Der Zugriff auf die Cloud wurde beendet. Bitte die Seite neu laden.',
  not_granted: 'Diese Ansicht darf nicht in der Cloud speichern.',
  capability_disabled: 'Die Cloud ist in dieser Ansicht nicht verfügbar.',
  capability_removed: 'Die Cloud ist in dieser Ansicht nicht verfügbar.',
  invalid_argument: 'Diese Änderung wurde vom Speicher abgelehnt.',
  conflict: 'Dieser Eintrag wurde inzwischen auf einem anderen Gerät geändert. Bitte noch einmal prüfen.',
  gap: 'Die Verbindung zur Cloud ist unterbrochen. Es wurde nichts gespeichert. Bitte gleich noch einmal versuchen.',
  not_ready: 'Die Sammlung konnte noch nicht aus der Cloud geladen werden. Es wurde nichts gespeichert.',
};
const messageFor = (e) => MESSAGES[e?.code] || 'Die Cloud ist gerade nicht erreichbar.';

/** Je Dokument höchstens ein Schreibvorgang; wartet schon einer, zählt nur der neueste Stand. */
class Writer {
  constructor(send, onWritten) {
    this.send = send; this.onWritten = onWritten;
    this.jobs = new Map(); this.free = config.parallel; this.waiting = []; this.pausedUntil = 0; this.slow = 0;
  }
  submit(coll, id, val) {
    const path = coll + '/' + id;
    return new Promise((resolve, reject) => {
      const job = this.jobs.get(path) || { running: false, next: null };
      job.next = { val, waiters: [...(job.next?.waiters || []), { resolve, reject }] };
      this.jobs.set(path, job);
      if (!job.running) { job.running = true; this.run(path, job, coll, id); }
    });
  }
  async run(path, job, coll, id) {
    while (job.next) {
      if (this.free > 0) this.free--; else await new Promise((r) => this.waiting.push(r));
      const cur = job.next;
      job.next = null;
      let error = null;
      try { await this.attempt(coll, id, cur.val); } catch (e) { error = e || {}; }
      const w = this.waiting.shift();
      if (w) w(); else this.free++;
      if (!error) { this.onWritten(coll, id, cur.val); cur.waiters.forEach((x) => x.resolve()); }
      else if (job.next) job.next.waiters.push(...cur.waiters); // der neuere Stand enthält den alten
      else cur.waiters.forEach((x) => x.reject(error));
    }
    this.jobs.delete(path);
  }
  async attempt(coll, id, val) {
    let limited = 0, again = false;
    for (;;) {
      while (this.pausedUntil > Date.now()) await sleep(this.pausedUntil - Date.now());
      let late = false;
      const timer = setTimeout(() => { late = true; this.slow++; schedule(); }, config.loadMs);
      try { await this.send(coll, id, val); return; } catch (e) {
        if (e?.code === 'resource_exhausted' && limited < 7) {
          const wait = Math.min(30 * config.retryMs, config.retryMs * 2 ** limited++) * (1 + Math.random() * 0.3);
          this.pausedUntil = Math.max(this.pausedUntil, Date.now() + wait); // bremst alle Schreibvorgänge
        } else if ((!e?.code || e.code === 'unavailable') && !again) {
          again = true;
          await sleep(config.retryMs * (0.3 + Math.random() * 0.7));
        } else throw e;
      } finally { clearTimeout(timer); if (late) { this.slow--; schedule(); } }
    }
  }
}

// ---------- Eine Sammlung (echt oder Beispiel) ----------
class World {
  constructor(mode, backend) {
    this.mode = mode; this.backend = backend; backend.world = this;
    this.base = Object.fromEntries(ALL.map((c) => [c, new Map()]));
    this.over = new Map(); this.history = [];
    this.view = { copies: [], sales: [], wishes: [], albums: [], settings: DEFAULT_SETTINGS };
    this.writer = new Writer((c, i, v) => backend.write(c, i, v), (c, i, v) => {
      const o = this.over.get(c + '/' + i);
      if (!(o?.passed && o.value === v)) this.setBase(c, i, v);
    });
  }
  get(coll, id) {
    const o = this.over.get(coll + '/' + id);
    return o ? o.value : this.base[coll].get(id) || null;
  }
  setBase(coll, id, val) { if (val) this.base[coll].set(id, val); else this.base[coll].delete(id); }
  list(coll) {
    const m = new Map(this.base[coll]);
    for (const o of this.over.values()) if (o.coll === coll) { if (o.value) m.set(o.id, o.value); else m.delete(o.id); }
    return [...m.values()];
  }
  refresh(colls = ALL) {
    const byAge = (a, b) => (str(a.created) < str(b.created) ? -1 : str(a.created) > str(b.created) ? 1 : a.id < b.id ? -1 : 1);
    const put = (coll, next) => {
      const old = this.view[coll];
      if (old.length !== next.length || next.some((x, i) => x !== old[i])) this.view[coll] = Object.freeze(next);
    };
    const want = new Set(colls);
    if (want.has('sales')) put('sales', this.list('sales').sort((a, b) => (str(a.date) > str(b.date) ? -1 : str(a.date) < str(b.date) ? 1 : a.id < b.id ? 1 : -1)));
    if (want.has('copies') || want.has('sales')) {
      // Bricht ein Verkauf zwischen seinen zwei Schritten ab, gilt der Verkauf; nichts erscheint doppelt.
      const sold = new Set(this.view.sales.map((s) => s.copy.id));
      put('copies', this.list('copies').filter((c) => !sold.has(c.id)).sort(byAge));
    }
    if (want.has('wishes')) put('wishes', this.list('wishes').sort(byAge));
    if (want.has('albums')) put('albums', this.list('albums').sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1)));
    if (want.has('settings')) {
      const s = this.get('settings', 'settings') || {};
      const next = { ...DEFAULT_SETTINGS, ...s, factors: { ...DEFAULT_SETTINGS.factors, ...(isObj(s.factors) ? s.factors : {}) } };
      if (!same(next, this.view.settings)) this.view.settings = freeze(next);
    }
    if (current === this) { publish(); schedule(); }
  }

  /**
   * changes: [{coll, id, value|null}]. Erst alle neuen Stände schreiben, dann löschen: bricht es ab,
   * ist eher etwas doppelt als verloren. atomic nimmt bei einem Fehler alles zurück; sonst bleiben
   * gelungene Einträge gespeichert, und der Fehler nennt saved und failed.
   */
  async commit(changes, { atomic = false, undoable = true } = {}) {
    const items = changes.map((c) => ({ ...c, path: c.coll + '/' + c.id, before: this.get(c.coll, c.id) }))
      .filter((c) => !same(c.before, c.value));
    if (!items.length) return;
    if (this.mode !== 'demo' && items.some((i) => i.value && DEMO_ID.test(i.id))) throw fail(DEMO_TEXT, 'demo');
    const entry = { items };
    if (undoable) { this.history.push(entry); if (this.history.length > 20) this.history.shift(); }
    const colls = [...new Set(items.map((i) => i.coll))];
    for (const i of items) this.over.set(i.path, i.own = { coll: i.coll, id: i.id, value: i.value });
    this.refresh(colls);
    let error = null;
    const failed = [], done = [];
    const run = (list) => Promise.all(list.map((i) => this.writer.submit(i.coll, i.id, i.value).then(
      () => { if (this.over.get(i.path) === i.own) this.over.delete(i.path); done.push(i); schedule(true); },
      (e) => { if (this.over.get(i.path) === i.own) this.over.delete(i.path); error ||= e; failed.push(i); },
    )));
    await run(items.filter((i) => i.value));
    const later = items.filter((i) => !i.value);
    // Wurde ein Eintrag inzwischen erneut geändert (etwa durch undo), darf er nicht mehr gelöscht werden.
    if (!(atomic && error)) await run(later.filter((i) => this.over.get(i.path) === i.own));
    if (!error) { if (items.some((i) => i.own.passed)) this.refresh(colls); schedule(); return; }

    if (atomic) {
      for (const i of later) if (this.over.get(i.path) === i.own) this.over.delete(i.path);
      const back = done.filter((i) => !this.over.has(i.path));
      for (const i of back) this.over.set(i.path, i.own = { coll: i.coll, id: i.id, value: i.before });
      this.refresh(colls);
      await Promise.all(back.map((i) => this.writer.submit(i.coll, i.id, i.before).catch(() => {}).then(() => {
        if (this.over.get(i.path) === i.own) this.over.delete(i.path);
      })));
    }
    entry.items = atomic ? [] : done;
    if (!entry.items.length) this.history = this.history.filter((h) => h !== entry);
    this.refresh(colls);
    const why = this.mode === 'cloud' ? messageFor(error)
      : error.code === 'quota_exceeded' ? 'Der Speicher dieses Browsers ist voll.' : 'Dieser Browser konnte nicht speichern.';
    const partly = !atomic && done.length;
    throw fail(partly ? `${done.length} von ${items.length} Änderungen gespeichert. ${why}` : `Nicht gespeichert. ${why}`, error.code || 'unavailable',
      { saved: atomic ? [] : done.map((i) => i.id), failed: (atomic ? items : failed).map((i) => i.id), cause: error });
  }

  async undo() {
    const entry = this.history.pop();
    if (!entry) return false;
    // Was seitdem (auch auf einem anderen Gerät) geändert wurde, bleibt unangetastet.
    const items = entry.items.filter((i) => same(this.get(i.coll, i.id), i.value));
    const back = items.map((i) => ({ coll: i.coll, id: i.id, value: i.before }));
    const atomic = new Set(back.map((b) => b.coll)).size > 1;
    if (!items.length || (atomic && items.length !== entry.items.length)) { publish(); schedule(); return false; }
    try { await this.commit(back, { atomic, undoable: false }); } catch (e) { this.history.push(entry); this.refresh([]); throw e; }
    this.refresh([]);
    return true;
  }
}

// ---------- Speicherorte ----------
class MemoryBackend {
  status() { return { status: 'ready', message: this.message || '' }; }
  async available() {}
  fresh() { return true; }
  async write() {}
  retry() {}
}

class LocalBackend extends MemoryBackend {
  constructor(ls) { super(); this.ls = ls; }
  start() {
    const world = this.world;
    this.load();
    globalThis.addEventListener?.('storage', (e) => {
      if (e.storageArea === this.ls && (e.key === null || e.key.startsWith(PREFIX))) { this.load(); world.refresh(); }
    });
  }
  load() {
    const next = Object.fromEntries(ALL.map((c) => [c, new Map()]));
    let bad = 0;
    for (let i = 0; i < this.ls.length; i++) {
      const key = this.ls.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const [coll, id] = key.slice(PREFIX.length).split('/');
      if (!next[coll]) continue;
      try {
        const raw = JSON.parse(this.ls.getItem(key));
        if (!isObj(raw)) throw new Error('kein Objekt');
        const o = read(coll, id, raw), old = this.world.base[coll].get(id);
        next[coll].set(id, same(o, old) ? old : o);
      } catch { bad++; }
    }
    this.world.base = next;
    this.message = bad ? `${bad} gespeicherte Einträge sind nicht lesbar. Sie wurden nicht verändert.` : '';
  }
  async write(coll, id, val) {
    const key = `${PREFIX}${coll}/${id}`;
    try { if (val) this.ls.setItem(key, JSON.stringify(val)); else this.ls.removeItem(key); } catch (e) {
      throw fail('Speicher voll', /quota/i.test(e?.name || '') ? 'quota_exceeded' : 'local_failed');
    }
  }
}

class CloudBackend {
  constructor() {
    this.subs = Object.fromEntries(ALL.map((c) => [c, { fresh: false, confirmed: false, dead: null, off: null, tries: 0 }]));
    this.handle = null; this.missing = false; this.late = false; this.everReady = false;
    this.first = new Promise((r) => { this.settle = r; });
  }
  start() { this.arm(); return this.connect(); }
  connect() {
    this.missing = false;
    return this.connecting = platform.ready().then((h) => {
      this.handle = h;
      if (!h) { this.missing = true; this.settle(); schedule(); return; }
      ALL.forEach((c) => this.subscribe(c));
    });
  }
  arm() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.late = true; this.settle(); schedule(); }, config.loadMs);
  }
  check() {
    const subs = Object.values(this.subs);
    if (subs.every((s) => s.fresh)) {
      clearTimeout(this.timer); this.timer = null; this.late = false; this.everReady = true; this.settle();
    } else if (subs.some((s) => s.dead)) this.settle();
    else if (!this.late) this.arm();
    schedule();
  }
  path(coll) { return `data/users/${this.handle.uid}/${coll === 'settings' ? 'settings' : 'lists/' + coll}`; }
  doc(coll, id) { return coll === 'settings' ? this.handle.db.doc(this.path(coll)) : this.handle.db.collection(this.path(coll)).doc(id); }
  subscribe(coll) {
    const s = this.subs[coll];
    s.off?.();
    s.dead = null; s.fresh = false;
    const token = s.token = {};
    const next = (snap) => { if (s.token === token) this.receive(coll, s, snap); };
    const error = (e) => {
      if (s.token !== token) return;
      s.dead = e || {}; s.fresh = false; s.off = null;
      if (e?.code === 'unavailable') { // laut Vertrag hilft hier nur ein neues Abonnement
        s.timer = setTimeout(() => { if (s.dead) { this.subscribe(coll); this.check(); } }, config.resubscribeMs * Math.min(12, 3 ** s.tries++));
      }
      this.check();
    };
    try {
      s.off = coll === 'settings' ? this.handle.db.doc(this.path(coll)).onSnapshot(next, error)
        : this.handle.db.collection(this.path(coll)).onSnapshot(next, error);
    } catch (e) { error(e); }
  }
  receive(coll, s, snap) {
    const docs = coll === 'settings' ? (snap.exists ? [snap] : []) : snap.docs;
    if (snap.metadata?.fromCache) {
      s.fresh = false;
      // Ein Zwischenspeicher-Stand belegt nie, dass etwas fehlt, und ersetzt keinen bestätigten.
      if (s.confirmed || !docs.length) { this.check(); return; }
    } else { s.fresh = s.confirmed = true; s.tries = 0; }
    const base = this.world.base[coll], next = new Map();
    for (const d of docs) {
      const id = coll === 'settings' ? 'settings' : d.id, old = base.get(id);
      if (d.metadata?.hasPendingWrites && this.world.over.has(coll + '/' + id)) { if (old) next.set(id, old); continue; }
      const raw = d.data();
      if (!isObj(raw)) continue;
      const o = read(coll, id, raw);
      next.set(id, same(o, old) ? old : o);
      this.heard(coll, id, o);
    }
    for (const x of this.world.over.values()) if (x.coll === coll && x.echo && x.value && !next.has(x.id)) x.passed = true;
    for (const [id, old] of base) { // eigenes, noch unbestätigtes Löschen
      const o = this.world.over.get(coll + '/' + id);
      if (o && !o.value && !next.has(id)) next.set(id, old);
    }
    this.world.base[coll] = next;
    this.world.refresh([coll]);
    this.check();
  }
  /** Kam der eigene Stand schon zurück und danach ein anderer, ist die spätere Bestätigung des Schreibens überholt. */
  heard(coll, id, o) {
    const mine = this.world.over.get(coll + '/' + id);
    if (!mine?.value) return;
    if (same(o, mine.value)) mine.echo = true; else if (mine.echo) mine.passed = true;
  }
  status() {
    if (this.missing) return { status: 'error', message: 'Die Cloud ist nicht erreichbar oder nicht freigegeben. Es kann nichts gespeichert werden. Bitte anmelden und die Seite neu laden.' };
    const subs = Object.values(this.subs);
    const dead = subs.find((s) => s.dead && s.dead.code !== 'unavailable');
    if (dead) return { status: 'error', message: messageFor(dead.dead) };
    if (this.world.writer.slow) return { status: 'offline', message: 'Das Speichern dauert ungewöhnlich lange. Bitte die Seite offen lassen.' };
    if (this.late || subs.some((s) => s.dead)) {
      return { status: 'offline', message: this.everReady || this.world.view.copies.length ? 'Die Cloud antwortet nicht. Der angezeigte Stand kann veraltet sein.' : 'Die Cloud antwortet noch nicht. Die Sammlung erscheint, sobald sie erreichbar ist.' };
    }
    return this.everReady ? { status: 'ready', message: '' } : { status: 'loading', message: '' };
  }
  /** Bestätigter Stand bei lebender Verbindung; in einer Lücke könnte ein anderes Gerät weitergeschrieben haben. */
  fresh(coll) { const s = this.subs[coll]; return s.confirmed && s.fresh && !s.dead; }
  /** Wartet begrenzt auf die Verbindung; ohne sie wird nichts angenommen. */
  async available() {
    if (!this.handle && !this.missing) await Promise.race([this.connecting, sleep(config.loadMs)]);
    if (!this.handle) throw fail(this.missing ? this.status().message : MESSAGES.not_ready, 'not_ready');
  }
  write(coll, id, val) {
    const ref = this.doc(coll, id);
    return val ? ref.set(clone(val)) : ref.delete();
  }
  /** Solange kein bestätigter Stand vorliegt: Dokument vor dem Ändern frisch lesen. */
  async fetch(coll, id) {
    let snap = null;
    try { snap = await Promise.race([this.doc(coll, id).get(), sleep(config.loadMs)]); } catch (e) { throw fail(messageFor(e), e?.code || 'unavailable'); }
    if (!snap || snap.metadata?.fromCache) throw fail(this.subs[coll].confirmed ? MESSAGES.gap : MESSAGES.not_ready, 'not_ready');
    return snap.exists ? read(coll, id, snap.data()) : null;
  }
  retry() {
    if (this.missing) { this.connect(); schedule(); return; }
    for (const c of ALL) if (this.subs[c].dead) { clearTimeout(this.subs[c].timer); this.subscribe(c); }
    this.check();
  }
}

// ---------- Zustand und Benachrichtigung ----------
const listeners = new Set();
let current = null, realWorld = null, demoWorld = null, demoRun = 0, initP = null;
let queued = false, progressTimer = null;

function publish() {
  const w = current;
  if (!w) return;
  for (const c of ALL) state[c] = w.view[c];
  Object.assign(state, { mode: w.mode, ...w.backend.status(), pending: w.writer.jobs.size, canUndo: w.history.length > 0 });
}
/** Meldungen bündeln: eine je Mikrotask; reiner Fortschritt (viele Schreibvorgänge) höchstens alle 300 ms, Unverändertes gar nicht. */
let told = [];
function schedule(progressOnly = false) {
  if (progressOnly) { progressTimer ||= setTimeout(() => { progressTimer = null; told = []; schedule(); }, 300); return; }
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    publish();
    const now = [...ALL.map((c) => state[c]), state.mode, state.status, state.message, state.canUndo, state.pending > 0];
    if (told.length && now.every((x, i) => x === told[i])) return;
    told = now;
    for (const fn of [...listeners]) { try { fn(state); } catch (e) { console.error(e); } }
  });
}
export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Löst auf, sobald der bestätigte Stand da ist, die Cloud endgültig fehlt oder nach 10 Sekunden. */
export function init() {
  return initP ||= (async () => {
    if (platform.hasCloud()) {
      const b = new CloudBackend();
      realWorld = new World('cloud', b);
      current ||= realWorld;
      publish();
      globalThis.addEventListener?.('beforeunload', (e) => { if (realWorld.writer.jobs.size) { e.preventDefault(); e.returnValue = ''; } });
      b.start();
      await b.first;
    } else {
      let ls = null;
      try { ls = globalThis.localStorage; const k = PREFIX + 'test'; ls.setItem(k, '1'); ls.removeItem(k); } catch { ls = null; }
      const b = ls ? new LocalBackend(ls) : new MemoryBackend();
      if (!ls) b.message = 'Dieser Browser speichert nichts. Eingaben gehen beim Schließen verloren.';
      realWorld = new World('local', b);
      current ||= realWorld;
      b.start?.();
      realWorld.refresh();
    }
    publish();
    schedule();
  })();
}
/** Unterbrochene Verbindung erneut aufbauen (für eine Schaltfläche „Erneut versuchen"). */
export function retry() { realWorld?.backend.retry(); }

/** Im Normalfall ohne await, damit Änderungen schon beim Aufruf im Zustand stehen. */
const usable = () => (current && (!(current.backend instanceof CloudBackend) || current.backend.handle) ? current : null);
async function writable() {
  if (!current) await init();
  const w = current;
  await w.backend.available();
  return w;
}
/** Bestehende Einträge nur auf Grundlage eines bestätigten Standes ändern. */
async function verify(w, coll, ids) {
  if (w.backend.fresh(coll) || !ids.length) return;
  if (ids.length > 25) throw fail(w.backend.subs?.[coll].confirmed ? MESSAGES.gap : MESSAGES.not_ready, 'not_ready');
  for (const id of ids) {
    const seen = w.get(coll, id), now = await w.backend.fetch(coll, id);
    if (same(seen, now)) continue;
    w.setBase(coll, id, now);
    w.refresh([coll]);
    if (coll !== 'settings') throw fail(MESSAGES.conflict, 'conflict');
  }
}
const needsCheck = (w, coll) => !w.backend.fresh(coll);
const isSold = (w, id) => w.view.sales.some((s) => s.copy.id === id);

// ---------- Schreibfunktionen ----------
async function saveMany(coll, list, prefix) {
  const w = usable() || await writable();
  const items = list.map((o) => (o?.id ? o : { ...o, id: newId(prefix) }));
  if (needsCheck(w, coll)) await verify(w, coll, items.map((o) => o.id).filter((id) => w.get(coll, id)));
  const byId = new Map();
  for (const o of items) {
    if (coll === 'copies' && isSold(w, o.id)) throw fail('Dieses Exemplar ist bereits verkauft.', 'sold');
    byId.set(o.id, clean(coll, { ...(byId.get(o.id) || w.get(coll, o.id) || {}), ...o }));
  }
  const out = [...byId.values()];
  await w.commit(out.map((o) => ({ coll, id: o.id, value: o })));
  return out;
}
/** Neu (ohne id) oder Änderung. Bei bekannter id genügen die geänderten Felder. Liefert das Exemplar. */
export const saveCopy = async (o) => (await saveMany('copies', [o], 'c'))[0];
/** Massenänderung; scheitert ein Teil, nennt der Fehler saved und failed. */
export const saveCopies = (list) => saveMany('copies', list, 'c');
export const saveWish = async (o) => (await saveMany('wishes', [o], 'w'))[0];
export const saveAlbum = async (o) => (await saveMany('albums', [o], 'a'))[0];

async function removeMany(coll, ids) {
  const w = usable() || await writable();
  const have = [...new Set(ids)].filter((id) => w.get(coll, id));
  if (needsCheck(w, coll)) await verify(w, coll, have);
  await w.commit(have.map((id) => ({ coll, id, value: null })));
}
/** Fotos bleiben gespeichert, damit undo() vollständig ist. */
export const removeCopies = (ids) => removeMany('copies', ids);
export const removeWish = (id) => removeMany('wishes', [id]);
/** Löscht das Album; seine Exemplare bleiben erhalten und verlieren nur Album und Platz. */
export async function removeAlbum(id) {
  const w = usable() || await writable();
  if (!w.get('albums', id)) return;
  const inside = w.view.copies.filter((c) => c.album === id);
  if (needsCheck(w, 'albums')) await verify(w, 'albums', [id]);
  if (needsCheck(w, 'copies')) await verify(w, 'copies', inside.map((c) => c.id));
  await w.commit([...inside.map((c) => ({ coll: 'copies', id: c.id, value: freeze({ ...c, album: null, slot: null }) })),
    { coll: 'albums', id, value: null }], { atomic: true });
}
export async function sell(id, { date, price, fees = 0, ship = 0 } = {}) {
  const w = usable() || await writable();
  if (needsCheck(w, 'copies')) await verify(w, 'copies', [id]);
  const copy = w.get('copies', id);
  if (!copy || isSold(w, id)) throw fail('Dieses Exemplar ist nicht mehr in der Sammlung.', 'missing');
  const sale = clean('sales', { id: newId('s'), copy, date, price: price ?? null, fees, ship });
  await w.commit([{ coll: 'sales', id: sale.id, value: sale }, { coll: 'copies', id, value: null }], { atomic: true });
  return sale;
}
/** Holt das Exemplar zurück. Ist sein Albumplatz inzwischen belegt oder das Album weg, bleibt der Platz leer. */
export async function unsell(saleId) {
  const w = usable() || await writable();
  if (needsCheck(w, 'sales')) await verify(w, 'sales', [saleId]);
  const sale = w.get('sales', saleId);
  if (!sale) throw fail('Dieser Verkauf ist nicht mehr vorhanden.', 'missing');
  let copy = sale.copy;
  const taken = w.view.copies.some((c) => c.album === copy.album && c.slot === copy.slot);
  if (copy.album && !w.get('albums', copy.album)) copy = { ...copy, album: null, slot: null };
  else if (copy.album && copy.slot !== null && taken) copy = { ...copy, slot: null };
  copy = clean('copies', copy);
  await w.commit([{ coll: 'copies', id: copy.id, value: copy }, { coll: 'sales', id: saleId, value: null }], { atomic: true });
  return copy;
}
export async function saveSettings(patch) {
  const w = usable() || await writable();
  if (needsCheck(w, 'settings')) await verify(w, 'settings', ['settings']);
  const old = w.get('settings', 'settings') || {};
  const next = { ...old, ...clone(patch) };
  if (isObj(patch.factors)) next.factors = { ...(old.factors || {}), ...clone(patch.factors) };
  await w.commit([{ coll: 'settings', id: 'settings', value: freeze(next) }], { undoable: false });
}
/** Letzte Änderung (nicht Einstellungen) zurücknehmen; bis zu 20 Schritte. false, wenn nichts zurückzunehmen ist. */
export async function undo() { return current ? current.undo() : false; }

// ---------- Beispielmodus ----------
export async function setDemo(onOff) {
  const run = ++demoRun;
  if (onOff) {
    if (demoWorld) return;
    const { build } = await import('./demo.js');
    const d = await build();
    if (run !== demoRun) return;
    demoWorld = new World('demo', new MemoryBackend());
    for (const c of COLLS) for (const o of d[c]) demoWorld.base[c].set(o.id, clean(c, o));
    value.setDemo(d.prices);
    platform.setDemo(true);
    current = demoWorld;
  } else {
    if (!demoWorld) return;
    demoWorld = null;
    if (realWorld) realWorld.history = []; // eine Meldung aus dem Beispiel darf hier nichts zurücknehmen
    value.setDemo(null);
    platform.setDemo(false);
    current = realWorld;
    if (!current) { await init(); return; }
  }
  current.refresh();
}

// ---------- Export und Import ----------
function loaded() {
  if (!current || state.status === 'loading') throw fail('Die Sammlung wird noch geladen. Bitte gleich noch einmal versuchen.', 'not_ready');
}
/** Vollständige Sicherung als Text (synchron). Fotos selbst sind nicht enthalten, nur ihre Kennungen. */
export function exportJSON() {
  loaded();
  const w = current;
  return JSON.stringify({
    app: 'pokemon-sammlung', version: 1, exported: new Date().toISOString(), ...(w.mode === 'demo' ? { demo: true } : {}),
    complete: ALL.every((c) => w.backend.fresh(c)),
    copies: w.view.copies, sales: w.view.sales, wishes: w.view.wishes, albums: w.view.albums, settings: w.get('settings', 'settings') || {},
  }, null, 1);
}
const listOf = (x) => (Array.isArray(x) ? x : []);

async function addAll(w, changes, result) {
  if (changes.length) {
    try { await w.commit(changes); result.added = changes.length; } catch (e) {
      result.added = e.saved?.length || 0; result.ok = false; result.errors.push(e.message);
    }
  }
  return result;
}
async function importReady(result) {
  if (!current) await init();
  const w = current;
  try { await w.backend.available(); } catch (e) { result.errors.push(e.message); return null; }
  if (ALL.every((c) => w.backend.fresh(c))) return w;
  result.errors.push('Die Sammlung ist noch nicht vollständig geladen. Es wurde nichts importiert.');
  return null;
}
function readJSON(text, w) {
  let data;
  try { data = JSON.parse(String(text).replace(/^\ufeff/, '')); } catch { return { error: 'Die Datei ist kein gültiges JSON.' }; }
  if (Array.isArray(data)) data = { copies: data };
  if (!isObj(data) || !COLLS.some((c) => Array.isArray(data[c]))) return { error: 'Die Datei enthält keine Sammlung.' };
  if (isNum(data.version) && data.version > 1) return { error: 'Die Datei stammt aus einer neueren Version der App.' };
  if (data.demo && w?.mode !== 'demo') return { error: 'Das ist eine Beispielsammlung. Sie wird nicht in die echte Sammlung übernommen.' };
  return { data };
}
/** Was würde der Import tun? Schreibt nichts. */
function planJSON(data, w, overwrite) {
  const res = { skipped: 0, errors: [], conflicts: [], changes: [] };
  const names = { copies: 'Exemplar', sales: 'Verkauf', wishes: 'Wunsch', albums: 'Ordner' };
  const sold = new Set(w.view.sales.map((s) => s.copy.id)), soldBy = new Map(w.view.sales.map((s) => [s.copy.id, s.id]));
  for (const coll of ['albums', 'sales', 'copies', 'wishes']) {
    const seen = new Set();
    listOf(data[coll]).forEach((raw, i) => {
      try {
        if (!isObj(raw)) throw fail('kein lesbarer Eintrag');
        const o = clean(coll, raw.id === undefined ? { ...raw, id: newId(coll[0]) } : raw);
        if (w.mode !== 'demo' && DEMO_ID.test(o.id)) throw fail(DEMO_TEXT);
        if (seen.has(o.id)) { res.skipped++; return; }
        seen.add(o.id);
        if (coll === 'copies' && sold.has(o.id)) { res.skipped++; return; }
        const old = w.get(coll, o.id);
        if (coll === 'sales') {
          const other = soldBy.get(o.copy.id);
          // hier noch im Besitz, anders verkauft oder unter dieser Kennung eine andere Karte
          if (old ? old.copy.id !== o.copy.id : other || w.get('copies', o.copy.id)) { res.conflicts.push(o.id); res.skipped++; return; }
          sold.add(o.copy.id); soldBy.set(o.copy.id, o.id);
        }
        if (old && (same(old, o) || !overwrite)) { res.skipped++; if (!same(old, o)) res.conflicts.push(o.id); return; }
        res.changes.push({ coll, id: o.id, value: o, fresh: !old });
      } catch (e) { res.errors.push(`${names[coll]} ${i + 1}: ${e.message}`); }
    });
  }
  return res;
}
/** Vorschau: {error} oder {data, errors, blocked, counts:{copies:{file,add,differ,same},…}}; gleiche Regeln wie importJSON. */
export function previewJSON(text) {
  const { data, error } = readJSON(text, current);
  if (error) return { error };
  const plan = planJSON(data, current, true), counts = {};
  let blocked = 0;
  for (const c of COLLS) {
    const mine = plan.changes.filter((x) => x.coll === c), add = mine.filter((x) => x.fresh).length;
    counts[c] = { file: listOf(data[c]).length, add, differ: mine.length - add };
    counts[c].same = listOf(data[c]).filter((x) => { const old = isObj(x) && current.get(c, x.id); try { return old && same(old, clean(c, x)); } catch { return false; } }).length;
    blocked += counts[c].file - mine.length - counts[c].same;
  }
  return { data, errors: plan.errors, blocked: Math.max(0, blocked - plan.errors.length), counts };
}
/**
 * Fügt hinzu, was noch fehlt. Vorhandene Einträge bleiben unverändert und zählen als skipped;
 * weichen sie vom Import ab, stehen sie in conflicts. Nur mit {overwrite:true} werden sie ersetzt.
 */
export async function importJSON(text, { overwrite = false } = {}) {
  const res = { ok: false, added: 0, skipped: 0, errors: [], conflicts: [] };
  const early = readJSON(text, current);
  if (early.error) { res.errors.push(early.error); return res; }
  const w = await importReady(res);
  if (!w) return res;
  const { data, error } = readJSON(text, w);
  if (error) { res.errors.push(error); return res; }
  const { changes, ...plan } = planJSON(data, w, overwrite);
  Object.assign(res, plan, { ok: true });
  await addAll(w, changes, res);
  if (isObj(data.settings) && Object.keys(data.settings).length && w === current && (overwrite || !w.get('settings', 'settings'))) {
    const { factors, valueBase, hidden } = data.settings, patch = {};
    if (isObj(factors)) {
      const f = Object.fromEntries(CONDS.filter((c) => isNum(factors[c]) && factors[c] >= 0 && factors[c] <= 10).map((c) => [c, factors[c]]));
      if (Object.keys(f).length) patch.factors = f;
    }
    if (valueBase === 'trend' || valueBase === 'avg30') patch.valueBase = valueBase;
    if (typeof hidden === 'boolean') patch.hidden = hidden;
    if (typeof data.settings.seenVersion === 'string' || isNum(data.settings.seenVersion)) patch.seenVersion = data.settings.seenVersion;
    if (Object.keys(patch).length) try { await saveSettings(patch); } catch (e) { res.ok = false; res.errors.push('Einstellungen: ' + e.message); }
  }
  return res;
}

const COLUMNS = ['ID', 'Karte', 'Name', 'Original', 'Set', 'Nummer', 'Variante', 'Sprache', 'Zustand', 'Grading', 'Note', '1. Edition',
  'Kaufpreis', 'Kaufdatum', 'Album', 'Platz', 'Foto', 'Vorschau', 'Notiz', 'Eigene Preise', 'Erfasst'];
// Zellen, die eine Tabellenkalkulation als Formel lesen könnte, erhalten ein Hochkomma; der Import nimmt genau eines weg.
const RISKY = /^['\s\u00a0]*[=+\-@\t\r\n＝＋－＠]/;
function cell(x) {
  let s = str(x);
  if (RISKY.test(s)) s = "'" + s;
  return /[";,\r\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const uncell = (s) => (s.startsWith("'") && RISKY.test(s.slice(1)) ? s.slice(1) : s);
const german = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));

/** CSV der Exemplare (Semikolon, BOM, Dezimalkomma). Async, weil Kartennamen nachgeladen werden. */
export async function exportCSV() {
  loaded();
  const w = current, copies = w.view.copies;
  await catalog.ensure(copies.map((c) => c.k).filter(Boolean));
  const rows = copies.map((c) => {
    const card = c.k ? catalog.peek(c.k) : null, set = c.k ? catalog.setOf(c.k) : null, n = card?.n || {}, m = c.manual;
    const main = m ? m.name : n[c.lang] || n.de || n.en || Object.values(n)[0] || '';
    return [c.id, c.k, main, m ? m.orig : n.en && n.en !== main ? n.en : '', m ? m.set : set?.n?.[c.lang] || set?.n?.de || set?.n?.en || set?.id || '',
      m ? m.no : card?.no || '', c.variant, c.lang, c.cond, c.grade?.by, c.grade?.note, c.first ? 'ja' : '', german(c.buy), c.buyDate, c.album, c.slot,
      c.photo, c.thumb, c.note, c.own.map(([d, p]) => `${d}=${german(p)}`).join(' | '), c.created].map(cell).join(';');
  });
  return '\ufeff' + [COLUMNS.join(';'), ...rows].join('\r\n') + '\r\n';
}

/** [{line, cells}] nach RFC 4180; Trennzeichen aus der Kopfzeile. */
function parseCSV(text) {
  const src = text.replace(/^\ufeff/, '');
  const head = src.slice(0, (src.search(/[\r\n]/) + 1 || src.length + 1) - 1).replace(/"[^"]*"/g, '');
  const count = (c) => head.split(c).length;
  const sep = [';', ',', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let cells = [], cur = '', quoted = false, line = 1, start = 1, wasQuoted = false;
  const endRow = () => { cells.push(cur); if (cells.some((c) => c.trim())) rows.push({ line: start, cells }); cells = []; cur = ''; wasQuoted = false; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else { if (ch === '\n') line++; cur += ch; }
    } else if (ch === '"' && !cur && !wasQuoted) quoted = wasQuoted = true;
    else if (ch === sep) { cells.push(cur); cur = ''; wasQuoted = false; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endRow(); line++; start = line;
    } else cur += ch;
  }
  if (cur || cells.length) endRow();
  return { rows, sep, open: quoted };
}
const HEADS = {
  id: ['id'], k: ['karte', 'k', 'kartenschluessel'], name: ['name', 'kartenname', 'card', 'cardname', 'pokemon'], orig: ['original', 'originalname'],
  set: ['set', 'setname', 'setcode', 'edition', 'expansion', 'satz'], no: ['nummer', 'nr', 'no', 'number', 'kartennummer', 'cardnumber', 'collectornumber'],
  variant: ['variante', 'variant', 'version'], lang: ['sprache', 'language', 'lang'], cond: ['zustand', 'condition', 'cond'],
  by: ['grading', 'gradingfirma', 'grader'], grade: ['note', 'grade'], first: ['1edition', 'ersteauflage', 'firstedition', '1stedition'],
  buy: ['kaufpreis', 'einkaufspreis', 'preis', 'purchaseprice', 'price', 'buyprice'], buyDate: ['kaufdatum', 'datum', 'purchasedate', 'date', 'gekauftam'],
  album: ['album'], slot: ['platz', 'slot'], photo: ['foto'], thumb: ['vorschau'], note: ['notiz', 'notizen', 'bemerkung', 'comment', 'comments', 'notes'],
  own: ['eigenepreise'], created: ['erfasst'], qty: ['anzahl', 'menge', 'quantity', 'qty', 'stueck', 'count'],
};
const headKey = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').normalize('NFKD').replace(/[^a-z0-9]/g, '');
const LANG_NAMES = {
  de: 'de deutsch german ger d', en: 'en englisch english eng e', ja: 'ja jp jpn japanisch japanese', ko: 'ko kr kor koreanisch korean',
  'zh-Hans': 'zhhans zhs zhcn cn chinesischvereinfacht vereinfachteschinesisch simplifiedchinese schinese chinesesimplified',
  'zh-Hant': 'zhhant zht zhtw tw chinesischtraditionell traditionelleschinesisch traditionalchinese tchinese chinesetraditional',
};
const LANG_MAP = new Map(Object.entries(LANG_NAMES).flatMap(([l, s]) => s.split(' ').map((n) => [n, l])));
const COND_MAP = new Map(Object.entries({
  MT: 'mt mint m', NM: 'nm nearmint', EX: 'ex excellent', GD: 'gd good', LP: 'lp lightplayed lightlyplayed', PL: 'pl played', PO: 'po poor',
}).flatMap(([c, s]) => s.split(' ').map((n) => [n, c])));
function parseDay(s) {
  const t = s.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(t);
  const iso = m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t;
  if (!isDate(iso)) throw fail(`„${t}" ist kein gültiges Datum`);
  return iso;
}
/**
 * Liest eine Tabelle, ohne etwas zu übernehmen; Vorschau und Import nutzen dasselbe Ergebnis.
 * {error} oder {rows:[{line, raw, qty, id, there, err, hit}], ignored:[Überschriften], ours}.
 */
export function readCSV(text) {
  const { rows, sep, open } = parseCSV(String(text));
  if (open) return { error: 'Ein Anführungszeichen wird nicht geschlossen. Es wurde nichts importiert.' };
  if (rows.length < 2) return { error: 'Die Datei enthält keine Karten.' };
  const heads = rows[0].cells.map(headKey), col = {};
  for (const [field, names] of Object.entries(HEADS)) { const i = names.map((n) => heads.indexOf(n)).find((x) => x >= 0); if (i !== undefined) col[field] = i; }
  // Ohne Spalte „Grading" ist „Note" in fremden Listen meist eine Bemerkung.
  if (col.grade !== undefined && col.by === undefined && heads[col.grade] === 'note' && col.note === undefined) { col.note = col.grade; delete col.grade; }
  if (col.name === undefined && col.k === undefined && col.no === undefined) return { error: 'Keine Spalte für Name, Nummer oder Karte gefunden.' };
  const ours = col.id !== undefined && col.k !== undefined, english = sep === ',', seen = new Set();
  const used = Object.values(col), ignored = rows[0].cells.filter((h, i) => h.trim() && !used.includes(i));
  const out = rows.slice(1).map(({ line, cells }) => {
    const row = { line, raw: null, qty: 1, id: '', there: false, err: '', hit: undefined };
    try {
      const at = (f) => (col[f] === undefined ? '' : uncell(cells[col[f]] ?? ''));
      const get = (f) => at(f).trim();
      const number = (f, label) => {
        const n = amount(get(f), english);
        if (Number.isNaN(n) || n < 0) throw fail(`${label} „${get(f)}" ist keine gültige Zahl`);
        return n;
      };
      const mapped = (map, f, fallback, label) => {
        const s = get(f), v = map.get(headKey(s));
        if (s && !v) throw fail(`${label} „${s}" ist unbekannt`);
        return v || fallback;
      };
      row.id = get('id');
      row.qty = get('qty') ? number('qty', 'Anzahl') : 1;
      if (!Number.isInteger(row.qty) || row.qty < 1 || row.qty > 200) throw fail('Die Anzahl muss zwischen 1 und 200 liegen');
      const slot = get('slot') ? number('slot', 'Platz') : null;
      const raw = {
        k: get('k') || null, manual: null, variant: get('variant') || null,
        lang: mapped(LANG_MAP, 'lang', 'de', 'Sprache'), cond: mapped(COND_MAP, 'cond', 'NM', 'Zustand'),
        grade: at('by') || at('grade') ? { by: at('by'), note: at('grade') } : null,
        first: /^(ja|yes|true|1|x|wahr)$/i.test(get('first')), buy: number('buy', 'Kaufpreis'), buyDate: parseDay(get('buyDate')),
        album: get('album') || null, slot, photo: get('photo') || null, thumb: get('thumb') || null, note: at('note'),
        own: get('own') ? get('own').split('|').map((p) => {
          const [d, v] = p.split('=');
          const n = amount(v);
          if (n === null || Number.isNaN(n)) throw fail('Eigene Preise sind nicht lesbar');
          return [parseDay(d || ''), n];
        }) : [],
        created: get('created') || new Date().toISOString(),
      };
      if (!raw.k) {
        raw.manual = ours ? { name: at('name'), orig: at('orig'), set: at('set'), no: at('no') }
          : { name: get('name'), orig: get('orig'), set: get('set'), no: get('no') };
        if (!raw.manual.name && !raw.manual.orig && !raw.manual.no) throw fail('Name, Nummer und Karte fehlen');
      }
      clean('copies', { ...raw, id: row.id || 'c_probe' });
      if (row.id && current?.mode !== 'demo' && DEMO_ID.test(row.id)) throw fail(DEMO_TEXT);
      row.there = Boolean(row.id) && (seen.has(row.id) || Boolean(current && (current.get('copies', row.id) || isSold(current, row.id))));
      if (row.id) seen.add(row.id);
      row.raw = raw;
    } catch (e) { row.err = e.message.replace(/\.$/, ''); }
    return row;
  });
  return { rows: out, ignored, ours };
}
/** Sucht die Katalogkarte zu einer gelesenen Zeile und trägt sie ein; hit sagt, ob es eine gibt. */
export async function matchRow(table, row) {
  if (row.err || row.hit !== undefined) return;
  const raw = row.raw;
  if (raw.k) { await catalog.init(); row.hit = Boolean(catalog.setOf(raw.k)); return; }
  row.hit = false;
  if (table.ours) return; // im eigenen Export ist „ohne Katalog" eine Entscheidung des Nutzers
  let hit = null;
  for (const name of [raw.manual.name, raw.manual.orig].filter(Boolean).concat(raw.manual.name || raw.manual.orig ? [] : [''])) {
    hit ||= (await catalog.match({ name, number: raw.manual.no, setCode: raw.manual.set, lang: raw.lang }, { typed: true })).find((h) => h.sure);
  }
  if (!hit) return;
  row.hit = true;
  raw.k = hit.k; raw.manual = null;
  const v = raw.variant && (await catalog.card(hit.k).catch(() => null))?.v;
  if (v) raw.variant = (v.find((x) => x.id === raw.variant) || v.find((x) => headKey(x.id) === headKey(raw.variant)
    || headKey(x.id) === { reverseholo: 'reverse', holofoil: 'holo', normal: 'normal' }[headKey(raw.variant)]))?.id || null;
}
/**
 * Liest den eigenen Export verlustfrei zurück und fremde Listen mit üblichen deutschen oder englischen
 * Überschriften. Fehlerhafte Zeilen werden gemeldet und ausgelassen. unmatched: Karten ohne eindeutigen
 * Katalogeintrag; sie werden mit ihren Angaben als Karte ohne Katalogeintrag übernommen.
 * Statt des Textes geht auch das Ergebnis von readCSV().
 */
export async function importCSV(text) {
  const res = { ok: false, added: 0, skipped: 0, errors: [], conflicts: [], unmatched: 0 };
  const table = isObj(text) ? text : readCSV(text);
  if (table.error) { res.errors.push(table.error); return res; }
  const w = await importReady(res);
  if (!w) return res;
  res.ok = true;
  const changes = [], seen = new Set();
  for (const row of table.rows) {
    try {
      if (row.err) throw fail(row.err);
      try { await matchRow(table, row); } catch { row.hit = undefined; /* ohne Katalog bleibt die Karte ohne Zuordnung */ }
      if (!table.ours && !row.hit) res.unmatched += row.qty;
      for (let i = 0; i < row.qty; i++) {
        const id = (i === 0 && row.id) || newId('c');
        const o = clean('copies', { ...row.raw, id, slot: i ? null : row.raw.slot });
        const old = w.get('copies', id);
        if (old || seen.has(id) || isSold(w, id)) { res.skipped++; if (old && !same(old, o)) res.conflicts.push(id); continue; }
        if (w.mode !== 'demo' && DEMO_ID.test(id)) throw fail(DEMO_TEXT);
        seen.add(id);
        changes.push({ coll: 'copies', id, value: o });
      }
    } catch (e) { res.errors.push(`Zeile ${row.line}: ${e.message.replace(/\.$/, '')}.`); }
  }
  return addAll(w, changes, res);
}
