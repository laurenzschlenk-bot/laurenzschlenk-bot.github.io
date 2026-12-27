// Beobachtete Angebote und Verkäufe (data/market.json), einmal pro Woche von außen aktualisiert
import { dataFile } from './platform.js';
let data = null, wait = null;
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d), safe = (u) => typeof u === 'string' && u.startsWith('https://');
export const keyOf = (c) => `${c.k || `${c.manual?.name || ''}#${c.manual?.no || ''}`}|${c.lang}`;
/** Lädt die Datei einmal. Fehlt sie, bleibt alles leer. */
export function load() {
  return wait ||= dataFile('market.json').then((d) => { data = d && d.cards ? d : null; return !!data; }).catch(() => { wait = null; return false; });
}
/** PSA-10-Preise (data/psa10.json). Fehlt die Datei, bleibt alles leer. */
let gem = null;
export const loadPsa = () => dataFile('psa10.json').then((d) => { gem = d?.cards || null; }).catch(() => {});
/** {p Preis, n Verkäufe, d letzter Verkauf, u Quelle, l Sprache falls abweichend} oder null */
export const psa = (c) => { const r = gem?.[keyOf(c)]; return r && r.p > 0 && isDay(r.d) && safe(r.u) ? r : null; };
export const updated = () => data?.updated || null;
/** Funde zu einem Exemplar, neueste zuerst: [{d,t,p,s,w,u,c}] */
export const forCard = (c) => (data?.cards[keyOf(c)] || []).filter((r) => isDay(r.d) && safe(r.u) && r.p > 0);
/** Schnäppchen der letzten zehn Tage */
export function deals(now = new Date()) {
  const from = new Date(now - 10 * 864e5).toISOString().slice(0, 10);
  return (data?.deals || []).filter((d) => isDay(d.d) && d.d >= from && safe(d.u) && d.total > 0);
}
