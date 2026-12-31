// Erzeugt das Datenpaket Rottenburg (Neckar).
// Gleise, Signale und Kilometer: © OpenStreetMap-Mitwirkende, ODbL 1.0. Annahmen stehen in `annahmen`.
import { writeFileSync } from 'node:fs';
import type { FahrplanEintrag, FahrstrassenDaten, Lage, Lupenbild, Stellwerkspaket } from '../kern/typen.ts';

// Westkopf (Horb): 2W4 trennt Gleis 1 von 2/3, 2W3 trennt 2 von 3. Ostkopf (Tübingen): 2W1 und 2W2 entsprechend.
const fs: FahrstrassenDaten[] = [];
type Weg = { nr: string; v: number; west: Record<string, Lage>; ost: Record<string, Lage> };
const wege: Weg[] = [
  { nr: '1', v: 90, west: { '2W4': 'plus' }, ost: { '2W1': 'plus' } },
  { nr: '2', v: 50, west: { '2W4': 'minus', '2W3': 'plus' }, ost: { '2W1': 'minus', '2W2': 'plus' } },
  { nr: '3', v: 40, west: { '2W4': 'minus', '2W3': 'minus' }, ost: { '2W1': 'minus', '2W2': 'minus' } },
];
for (const w of wege) {
  const g = '20' + w.nr, andere = wege.filter(x => x !== w).map(x => x.nr), ein = Object.keys(w.west), aus = Object.keys(w.ost);
  const neu = (d: Omit<FahrstrassenDaten, 'id' | 'zwischensignale'>) => fs.push({ id: d.start + (d.art === 'zug' ? '.' : '-') + d.ziel, zwischensignale: [], ...d });
  const alle = { ...w.west, ...w.ost }, N = '2N' + w.nr, P = '2P' + w.nr;
  neu({ art: 'zug', start: '2F', ziel: P, vmax: w.v, fahrweg: ['211', ...ein, g], durchrutschweg: [...aus].reverse(), lagen: alle, flankenschutz: andere.map(x => '2N' + x) });
  neu({ art: 'zug', start: '2A', ziel: N, vmax: w.v, fahrweg: ['221', ...aus, g], durchrutschweg: [...ein].reverse(), lagen: alle, flankenschutz: andere.map(x => '2P' + x) });
  neu({ art: 'zug', start: N, ziel: 'TBIE', vmax: w.v, fahrweg: [...[...ein].reverse(), '211'], durchrutschweg: [], lagen: w.west, flankenschutz: andere.map(x => '2N' + x), strecke: 'TBIE' });
  neu({ art: 'zug', start: P, ziel: 'TKC', vmax: w.v, fahrweg: [...[...aus].reverse(), '221'], durchrutschweg: [], lagen: w.ost, flankenschutz: andere.map(x => '2P' + x), strecke: 'TKC' });
  neu({ art: 'rangier', start: P, ziel: 'G221X', vmax: 25, fahrweg: [...[...aus].reverse(), '221'], durchrutschweg: [], lagen: w.ost, flankenschutz: [] });
}

const y1 = 78, y2 = 113, y3 = 148;
const lupe: Lupenbild = {
  zeichen: 'l90', breite: 500, hoehe: 215,
  titel: { text: 'Rottenburg (TRT) 2', ort: [250, 22] },
  texte: [{ text: 'Bieringen', ort: [8, y1 + 25] }, { text: 'Bad Niedernau', ort: [42, 50] }, { text: 'Kiebingen', ort: [432, 50] }, { text: 'Kilchberg', ort: [468, y1 + 25] }],
  bahnsteige: [{ ort: [52, 60], breite: 16 }, { ort: [440, 60], breite: 16 }, { ort: [244, y1 - 9], breite: 32 }, { ort: [253, y2 - 9], breite: 24 }],
  gleise: {
    '291': { weg: [[6, y1], [104, y1]], nummer: [72, y1] },
    '211': { weg: [[104, y1], [168, y1]], nummer: [134, y1], melder: 104 },
    '201': { weg: [[208, y1], [292, y1]], nummer: [250, y1], melder: 208 },
    '202': { weg: [[222, y2], [278, y2]], nummer: [250, y2], melder: 222 },
    '203': { weg: [[222, y3], [278, y3]], nummer: [250, y3], melder: 222 },
    '221': { weg: [[332, y1], [396, y1]], nummer: [364, y1], melder: 390 },
    '281': { weg: [[396, y1], [494, y1]], nummer: [428, y1] },
  },
  weichen: {
    '2W4': { spitze: [168, y1], knoten: [180, y1], plus: [[208, y1]], minus: [[188.5, (y1 + y2) / 2]], name: [176, y1 - 8], bezeichnung: '4' },
    '2W3': { spitze: [188.5, (y1 + y2) / 2], knoten: [194.1, y2 - 6], plus: [[197, y2], [222, y2]], minus: [[214, y3], [222, y3]], name: [184, y2 - 2], bezeichnung: '3' },
    '2W2': { spitze: [311.5, (y1 + y2) / 2], knoten: [305.9, y2 - 6], plus: [[303, y2], [278, y2]], minus: [[286, y3], [278, y3]], name: [316, y2 - 2], bezeichnung: '2' },
    '2W1': { spitze: [332, y1], knoten: [320, y1], plus: [[292, y1]], minus: [[311.5, (y1 + y2) / 2]], name: [324, y1 - 8], bezeichnung: '1' },
  },
  grenzen: [{ ort: [104, y1] }, { ort: [168, y1] }, { ort: [208, y1] }, { ort: [292, y1] }, { ort: [332, y1] }, { ort: [396, y1] }, { ort: [222, y2] }, { ort: [278, y2] }, { ort: [222, y3] }, { ort: [278, y3] }, { ort: [188.5, (y1 + y2) / 2], steil: true }, { ort: [311.5, (y1 + y2) / 2], steil: true }],
  signale: {
    '2F': { ort: [104, y1], form: 'rund', name: 'F', fuem: [115, y1] }, '2A': { ort: [396, y1], form: 'rund', name: 'A', fuem: [384, y1] },
    '2N1': { ort: [208, y1], form: 'rund', name: 'N1', fuem: [203, y1], zfm: [219, y1] }, '2P1': { ort: [292, y1], form: 'lang', name: 'P1', fuem: [297, y1], zfm: [286, y1] },
    '2N2': { ort: [222, y2], form: 'rund', name: 'N2', fuem: [217, y2], zfm: [233, y2] }, '2P2': { ort: [278, y2], form: 'lang', name: 'P2', fuem: [283, y2], zfm: [272, y2] },
    '2N3': { ort: [222, y3], form: 'rund', name: 'N3', fuem: [217, y3], zfm: [233, y3] }, '2P3': { ort: [278, y3], form: 'lang', name: 'P3', fuem: [283, y3], zfm: [272, y3] },
  },
  vorsignale: [{ ort: [30, y1], richtung: 'ost', signal: '2F' }, { ort: [470, y1], richtung: 'west', signal: '2A' }],
  ziele: {
    TBIE: { ort: [104, y1], art: 'zug', richtung: 'west', name: 'TBIE', zfm: [98, y1], erlaubnis: [88, y1] },
    TKC: { ort: [396, y1], art: 'zug', richtung: 'ost', name: 'TKC', zfm: [402, y1], erlaubnis: [412, y1] },
    G221X: { ort: [349, y1], art: 'rangier', richtung: 'ost', name: 'G221X' },
  },
  bahnuebergaenge: { 'BU59.6': { ort: [156, y1], oben: y1 - 14, unten: y1 + 14 } },
};

const h = (s: string) => { const [a, b] = s.split(':').map(Number); return a! * 3600 + b! * 60; };
const zug = (gattung: string, nr: string, von: string, nach: string, gleis: string, ein: string, ab: string, laenge = 55, vmax = 120): FahrplanEintrag => ({ nr, gattung, von, nach, gleis, einbruch: h(ein), abfahrt: h(ab), laenge, achsen: Math.round(laenge / 7) * 2, vmax });
const fahrplan: FahrplanEintrag[] = [];
for (let s = 6; s < 22; s++) {
  const n = (s - 6) * 2, t = (m: number) => `${s}:${String(m).padStart(2, '0')}`;
  fahrplan.push(zug('RB', String(22801 + n), 'TKC', 'TBIE', '201', t(4), t(12)), zug('RB', String(22802 + n), 'TBIE', 'TKC', '202', t(5), t(13)));
  if (s % 2 === 0) fahrplan.push(zug('RE', String(19001 + n), 'TKC', 'TBIE', '201', t(34), t(39), 100, 140)); else fahrplan.push(zug('G', String(61000 + n), 'TBIE', 'TKC', '203', t(34), t(43), 380, 90));
}
fahrplan.sort((a, b) => a.einbruch - b.einbruch);

const paket: Stellwerkspaket = {
  format: 1, id: 'rottenburg', name: 'Rottenburg (Neckar)', version: '1.0.0', bauart: 'l90', bezirk: '', beginn: h('6:00'), dwegAufloesezeit: 40,
  abschnitte: [
    { id: '291', art: 'strecke', laenge: 5200, west: null, ost: '211' }, { id: '211', art: 'gleis', laenge: 450, west: '291', ost: '2W4' },
    { id: '201', art: 'gleis', laenge: 400, west: '2W4', ost: '2W1', bahnsteig: true }, { id: '202', art: 'gleis', laenge: 460, west: '2W3', ost: '2W2', bahnsteig: true }, { id: '203', art: 'gleis', laenge: 450, west: '2W3', ost: '2W2' },
    { id: '221', art: 'gleis', laenge: 420, west: '2W1', ost: '281' }, { id: '281', art: 'strecke', laenge: 4100, west: '221', ost: null },
  ],
  weichen: [
    { id: '2W4', laenge: 70, spitze: 'west', spitzeNach: '211', plus: '201', minus: '2W3', laufzeit: 6 }, { id: '2W3', laenge: 70, spitze: 'west', spitzeNach: '2W4', plus: '202', minus: '203', laufzeit: 6 },
    { id: '2W2', laenge: 80, spitze: 'ost', spitzeNach: '2W1', plus: '202', minus: '203', laufzeit: 6 }, { id: '2W1', laenge: 80, spitze: 'ost', spitzeNach: '221', plus: '201', minus: '2W2', laufzeit: 6 },
  ],
  signale: [
    { id: '2F', art: 'einfahr', abschnitt: '291', richtung: 'ost' }, { id: '2A', art: 'einfahr', abschnitt: '281', richtung: 'west' },
    ...['1', '2', '3'].flatMap(g => [{ id: '2N' + g, art: 'ausfahr' as const, abschnitt: '20' + g, richtung: 'west' as const }, { id: '2P' + g, art: 'ausfahr' as const, abschnitt: '20' + g, richtung: 'ost' as const }]),
  ],
  halttafeln: [{ id: 'G221X', abschnitt: '221', richtung: 'ost' }],
  strecken: [{ id: 'TBIE', abschnitt: '291', nachbar: 'Bieringen', seite: 'west', vmax: 90, erlaubnisZuBeginn: 'nachbar' }, { id: 'TKC', abschnitt: '281', nachbar: 'Kilchberg', seite: 'ost', vmax: 100, erlaubnisZuBeginn: 'nachbar' }],
  bahnuebergaenge: [{ id: 'BU59.6', name: '59,6', abschnitt: '211', schliesszeit: 35, oeffnungszeit: 10, hoechstzeit: 420 }],
  fahrstrassen: fs, fahrplan, ansichten: { lupe, bereichsuebersicht: lupe },
  quelle: 'Gleise, Signale, Kilometer: © OpenStreetMap-Mitwirkende, ODbL 1.0, Stand 31.12.2026',
  annahmen: ['Weichennummern 1 bis 4', 'Signalnamen 2F, 2N1, 2P1, 2P2', 'Freimeldeabschnitte und Gleisnummern', 'Durchrutschwege und Flankenschutz', 'Rangierfahrstraßen nach G221X', 'Geschwindigkeit in Gleis 1', 'Schließzeit und Einschaltung des Bahnübergangs', 'Fahrplan und Zugnummern', 'Bauart L90 am Ort (belegt ist die Fernsteuerzentrale)'],
};
writeFileSync(new URL('../stellwerke/rottenburg.json', import.meta.url), JSON.stringify(paket, null, 1) + '\n');
