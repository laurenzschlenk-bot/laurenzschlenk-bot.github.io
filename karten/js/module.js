// Die zwei Spielmodule im Menü: Aufkleber als Pixelbild (50 × 20 Punkte), dazu Name und eine Zeile mit aktuellem Stand
const px = (c, ...r) => `<path fill="${c}" d="${r.map(([x, y, w, h = 1]) => `M${x} ${y}h${w}v${h}h-${w}z`).join('')}"/>`;
const g = (cls, ...p) => `<g class="${cls}">${p.join('')}</g>`;
const scene = (body) => `<svg viewBox="0 0 50 20" preserveAspectRatio="xMaxYMid slice" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
const star = (x, y, c = '#fff') => px(c, [x, y - 1, 1, 3], [x - 1, y, 3]);

function coin(x, y) {
  return px('#6B3D06', [x + 2, y, 5], [x + 1, y + 1, 7], [x, y + 2, 9, 5], [x + 1, y + 7, 7], [x + 2, y + 8, 5])
    + px('#FFC933', [x + 2, y + 1, 5, 7], [x + 1, y + 2, 7, 5]) + px('#FFF2B0', [x + 2, y + 1, 3], [x + 1, y + 2, 1, 3])
    + px('#D98A12', [x + 7, y + 4, 1, 3], [x + 4, y + 7, 3]) + px('#8A4B08', [x + 3, y + 3, 3], [x + 3, y + 5, 3], [x + 3, y + 3, 1, 3]);
}
// Abendhimmel in Streifen, Häuser aus Balken, darüber die Münze
const wert = scene(px('#2A1052', [0, 0, 50, 5]) + px('#4B1A78', [0, 5, 50, 4]) + px('#8A2A86', [0, 9, 50, 3]) + px('#D2477A', [0, 12, 50, 3]) + px('#FF8A5C', [0, 15, 50, 5])
  + star(5, 3) + px('#fff', [13, 2, 1], [21, 5, 1], [28, 2, 1], [47, 7, 1]) + g('blink', star(17, 6, '#FFE9A0'), star(30, 5, '#FFE9A0'))
  + px('#5A1E4E', [0, 17, 6, 3], [6, 15, 5, 5], [11, 18, 5, 2], [16, 16, 5, 4])
  + g('saeulen', ...[[23, 15], [28, 13], [33, 14], [38, 11], [43, 9]].map(([x, y]) => px('#7A3E04', [x, y - 1, 5, 21 - y]) + px('#FFC933', [x, y, 4, 20 - y]) + px('#FFF2B0', [x, y, 4], [x, y, 1, 20 - y]) + px('#E39A1B', [x + 3, y + 1, 1, 19 - y])))
  + g('huepf', coin(33, 1)));

const card = (x, y, a, b, c) => px('#0B2038', [x, y, 10, 14]) + px('#FFF8E0', [x + 1, y + 1, 8, 12]) + px(a, [x + 2, y + 2, 6, 6]) + px(b, [x + 3, y + 4, 4, 4], [x + 4, y + 3, 2]) + px(c, [x + 2, y + 9, 6], [x + 2, y + 11, 4]);
// Tiefsee mit Lichtstrahlen, davor drei aufgefächerte Karten
const sammlung = scene(px('#062A52', [0, 0, 50, 6]) + px('#0B4778', [0, 6, 50, 5]) + px('#12709F', [0, 11, 50, 5]) + px('#25A3BF', [0, 16, 50, 4])
  + px('#ffffff1c', [8, 0, 3, 6], [6, 6, 3, 5], [4, 11, 3, 5], [2, 16, 3, 4], [24, 0, 4, 6], [22, 6, 4, 5], [20, 11, 4, 5], [18, 16, 4, 4])
  + px('#8FE9F2', [3, 4, 1], [15, 8, 1], [11, 14, 1], [22, 3, 1]) + g('blink', star(18, 4, '#D6FBFF'), star(47, 3, '#D6FBFF'))
  + g('links', card(29, 6, '#FF9B54', '#C4303C', '#B79A6A')) + g('rechts', card(40, 7, '#8BE08A', '#1F7A55', '#B79A6A')) + g('huepf', card(35, 2, '#B892FF', '#5B2FB0', '#B79A6A'), px('#FFD75E', [41, 4, 1], [37, 6, 1])));

const ART = { uebersicht: wert, karten: sammlung };
export const modul = (id, name) => `<a href="#${id}" data-nav="${id}" class="m-${id}"><b>${ART[id]}<span class="mn">${name}</span><span class="ms" id="m-${id}">&nbsp;</span></b></a>`;
