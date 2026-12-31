// Erzeugt das Datenpaket des erfundenen Testbahnhofs Lindental.
import { writeFileSync } from 'node:fs';
import type { FahrstrassenDaten, Lage, Stellwerkspaket, Ansicht, Punkt, FahrplanEintrag } from '../kern/typen.ts';

const fs: FahrstrassenDaten[] = [];
type Weg = { gleis: string; west: Record<string, Lage>; westWeg: string[]; ost: Record<string, Lage>; ostWeg: string[] };
const wege: Weg[] = [
  { gleis: '1', west: { W1: 'minus' }, westWeg: ['W1'], ost: { W4: 'minus' }, ostWeg: ['W4'] },
  { gleis: '2', west: { W1: 'plus', W2: 'plus' }, westWeg: ['W1', 'W2'], ost: { W3: 'plus', W4: 'plus' }, ostWeg: ['W3', 'W4'] },
  { gleis: '3', west: { W1: 'plus', W2: 'minus' }, westWeg: ['W1', 'W2'], ost: { W3: 'minus', W4: 'plus' }, ostWeg: ['W3', 'W4'] },
];
for (const w of wege) {
  const g = 'G' + w.gleis, andere = wege.filter(x => x !== w).map(x => x.gleis), v = w.gleis === '2' ? 100 : 60;
  const flankeW = andere.map(x => 'P' + x), flankeO = andere.map(x => 'N' + x);
  const rueckO = [...w.ostWeg].reverse(), rueckW = [...w.westWeg].reverse();
  const neu = (d: Omit<FahrstrassenDaten, 'id'>) => fs.push({ id: d.start + (d.art === 'zug' ? '.' : '-') + d.ziel, ...d });
  neu({ art: 'zug', start: 'A', ziel: 'N' + w.gleis, vmax: v, fahrweg: ['GA', ...w.westWeg, g], durchrutschweg: w.ostWeg, lagen: { ...w.west, ...w.ost }, flankenschutz: flankeW, zwischensignale: ['LA'] });
  neu({ art: 'zug', start: 'F', ziel: 'P' + w.gleis, vmax: v, fahrweg: ['GF', ...rueckO, g], durchrutschweg: rueckW, lagen: { ...w.west, ...w.ost }, flankenschutz: flankeO, zwischensignale: ['LF'] });
  neu({ art: 'zug', start: 'N' + w.gleis, ziel: 'NH', vmax: v, fahrweg: [...w.ostWeg, 'GF'], durchrutschweg: [], lagen: w.ost, flankenschutz: flankeO, zwischensignale: [], strecke: 'NH' });
  neu({ art: 'zug', start: 'P' + w.gleis, ziel: 'AF', vmax: v, fahrweg: [...rueckW, 'GA'], durchrutschweg: [], lagen: w.west, flankenschutz: flankeW, zwischensignale: [], strecke: 'AF' });
  neu({ art: 'rangier', start: 'N' + w.gleis, ziel: 'RF', vmax: 25, fahrweg: [...w.ostWeg, 'GF'], durchrutschweg: [], lagen: w.ost, flankenschutz: [], zwischensignale: [] });
  neu({ art: 'rangier', start: 'P' + w.gleis, ziel: 'RA', vmax: 25, fahrweg: [...rueckW, 'GA'], durchrutschweg: [], lagen: w.west, flankenschutz: [], zwischensignale: [] });
  neu({ art: 'rangier', start: 'LA', ziel: 'N' + w.gleis, vmax: 25, fahrweg: [...w.westWeg, g], durchrutschweg: [], lagen: w.west, flankenschutz: [], zwischensignale: [] });
  neu({ art: 'rangier', start: 'LF', ziel: 'P' + w.gleis, vmax: 25, fahrweg: [...rueckO, g], durchrutschweg: [], lagen: w.ost, flankenschutz: [], zwischensignale: [] });
}

const y: Record<string, number> = { '1': 150, '2': 260, '3': 370 };
const lupe: Ansicht = {
  breite: 1600, hoehe: 520,
  gleise: {
    AF1: [[40, 260], [255, 260]], GA: [[285, 260], [400, 260]],
    G1: [[520, 150], [1080, 150]], G2: [[620, 260], [980, 260]], G3: [[620, 370], [980, 370]],
    GF: [[1200, 260], [1315, 260]], NH1: [[1345, 260], [1560, 260]],
  },
  weichen: {
    W1: { spitze: [410, 260], plus: [500, 260], minus: [510, 150] }, W2: { spitze: [510, 260], plus: [610, 260], minus: [610, 370] },
    W3: { spitze: [1090, 260], plus: [990, 260], minus: [990, 370] }, W4: { spitze: [1190, 260], plus: [1100, 260], minus: [1090, 150] },
  },
  signale: { A: [262, 260], LA: [392, 260], F: [1338, 260], LF: [1208, 260], ...Object.fromEntries(Object.entries(y).flatMap(([g, yy]) => [['N' + g, [g === '1' ? 1062 : 962, yy] as Punkt], ['P' + g, [g === '1' ? 538 : 638, yy] as Punkt]])) },
  ziele: { AF: [150, 260], NH: [1450, 260], RA: [345, 260], RF: [1255, 260] },
  zugnummern: { AF1: [90, 260], GA: [342, 260], G1: [800, 150], G2: [800, 260], G3: [800, 370], GF: [1258, 260], NH1: [1510, 260] },
  texte: [{ text: 'Altfeld', ort: [40, 175] }, { text: 'Lindental', ort: [760, 60] }, { text: 'Neuhausen', ort: [1430, 175] }],
};
const f = 0.5, m = ([a, b]: Punkt): Punkt => [a * f, b * f + 40];
const abbild = <T,>(o: Record<string, T>, g: (t: T) => T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, g(v)]));
const beru: Ansicht = {
  breite: 800, hoehe: 300,
  gleise: abbild(lupe.gleise, p => p.map(m)), weichen: abbild(lupe.weichen, w => ({ spitze: m(w.spitze), plus: m(w.plus), minus: m(w.minus) })),
  signale: abbild(Object.fromEntries(Object.entries(lupe.signale).filter(([k]) => !k.startsWith('L'))), m), ziele: abbild({ AF: lupe.ziele.AF!, NH: lupe.ziele.NH! }, m),
  zugnummern: abbild(lupe.zugnummern, m), texte: lupe.texte.map(t => ({ ...t, ort: m(t.ort) })),
};

const h = (s: string) => { const [a, b] = s.split(':').map(Number); return a! * 3600 + b! * 60; };
const zug = (gattung: string, nummer: string, von: string, nach: string, gleis: string, ein: string, ab: string, laenge = 120, vmax = 120): FahrplanEintrag =>
  ({ nr: nummer, gattung, von, nach, gleis, einbruch: h(ein), abfahrt: h(ab), laenge, achsen: Math.round(laenge / 7) * 2, vmax });

const paket: Stellwerkspaket = {
  format: 1, id: 'lindental', name: 'Lindental (Testbahnhof)', version: '1.1.0', bauart: 'siemens', bezirk: '22', beginn: h('6:00'), dwegAufloesezeit: 40,
  abschnitte: [
    { id: 'AF1', art: 'strecke', laenge: 3000, west: null, ost: 'GA' }, { id: 'GA', art: 'gleis', laenge: 200, west: 'AF1', ost: 'W1' },
    { id: 'G1', art: 'gleis', laenge: 420, west: 'W1', ost: 'W4', bahnsteig: true }, { id: 'G2', art: 'gleis', laenge: 420, west: 'W2', ost: 'W3', bahnsteig: true },
    { id: 'G3', art: 'gleis', laenge: 420, west: 'W2', ost: 'W3' }, { id: 'GF', art: 'gleis', laenge: 200, west: 'W4', ost: 'NH1' }, { id: 'NH1', art: 'strecke', laenge: 3000, west: 'GF', ost: null },
  ],
  weichen: [
    { id: 'W1', laenge: 100, spitze: 'west', spitzeNach: 'GA', plus: 'W2', minus: 'G1', laufzeit: 6 }, { id: 'W2', laenge: 100, spitze: 'west', spitzeNach: 'W1', plus: 'G2', minus: 'G3', laufzeit: 6 },
    { id: 'W3', laenge: 100, spitze: 'ost', spitzeNach: 'W4', plus: 'G2', minus: 'G3', laufzeit: 6 }, { id: 'W4', laenge: 100, spitze: 'ost', spitzeNach: 'GF', plus: 'W3', minus: 'G1', laufzeit: 6 },
  ],
  signale: [
    { id: 'A', art: 'einfahr', abschnitt: 'AF1', richtung: 'ost', sb: 'A.N2' }, { id: 'F', art: 'einfahr', abschnitt: 'NH1', richtung: 'west', sb: 'F.P2' },
    { id: 'LA', art: 'sperr', abschnitt: 'GA', richtung: 'ost' }, { id: 'LF', art: 'sperr', abschnitt: 'GF', richtung: 'west' },
    ...['1', '2', '3'].flatMap(g => [
      { id: 'N' + g, art: 'ausfahr' as const, abschnitt: 'G' + g, richtung: 'ost' as const, ...(g === '2' ? { sb: 'N2.NH' } : {}) },
      { id: 'P' + g, art: 'ausfahr' as const, abschnitt: 'G' + g, richtung: 'west' as const, ...(g === '2' ? { sb: 'P2.AF' } : {}) }]),
  ],
  halttafeln: [{ id: 'RA', abschnitt: 'GA', richtung: 'west' }, { id: 'RF', abschnitt: 'GF', richtung: 'ost' }],
  strecken: [{ id: 'AF', abschnitt: 'AF1', nachbar: 'Altfeld', seite: 'west', vmax: 120, erlaubnisZuBeginn: 'nachbar' }, { id: 'NH', abschnitt: 'NH1', nachbar: 'Neuhausen', seite: 'ost', vmax: 120, erlaubnisZuBeginn: 'eigen' }],
  fahrstrassen: fs,
  fahrplan: [
    zug('RB', '12301', 'AF', 'NH', 'G2', '6:02', '6:07'), zug('RB', '12302', 'NH', 'AF', 'G1', '6:12', '6:18'),
    zug('RE', '4711', 'AF', 'NH', 'G2', '6:22', '6:27', 180, 140), zug('G', '45678', 'NH', 'AF', 'G3', '6:32', '6:40', 380, 100),
    zug('RB', '12303', 'AF', 'NH', 'G1', '6:44', '6:49'),
  ],
  ansichten: { lupe, bereichsuebersicht: beru },
};
writeFileSync(new URL('../stellwerke/lindental.json', import.meta.url), JSON.stringify(paket, null, 1) + '\n');
