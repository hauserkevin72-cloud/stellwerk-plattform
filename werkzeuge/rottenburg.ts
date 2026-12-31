// Erzeugt das Datenpaket Rottenburg (Neckar) mit den ferngesteuerten Bahnhöfen Kilchberg, Bieringen und Eyach.
// Gleise, Signale und Kilometer: © OpenStreetMap-Mitwirkende, ODbL 1.0. Annahmen stehen in `annahmen`.
import { writeFileSync } from 'node:fs';
import type { AbschnittDaten, BahnuebergangDaten, FahrplanEintrag, FahrstrassenDaten, Lage, Lupenbild, Punkt, SignalDaten, Stellwerkspaket, StreckenDaten, WeichenDaten } from '../kern/typen.ts';

/** Kilometer nehmen nach Westen (Horb) zu. `ost` und `west` nennen Nachbar, Streckenabschnitt und Streckenkennzeichen. */
interface Bahnhof {
  nr: string; name: string; ds: string; gleise: { nr: string; laenge: number; v: number; bahnsteig: boolean }[];
  ostkopf: number; westkopf: number; weichen: { ost: string[]; west: string[] };
  ost: { abschnitt: string; kuerzel: string; nachbar: string; halt?: string }; west: { abschnitt: string; kuerzel: string; nachbar: string; halt?: string };
  bue?: { km: string }; fremdWest: string[]; fremdOst: string[];
}
const kopf = (ostkopf: number, westkopf: number) => ({ ostkopf, westkopf });
const BF: Bahnhof[] = [
  { nr: '1', name: 'Kilchberg', ds: 'TKC', ...kopf(350, 360), gleise: [{ nr: '1', laenge: 610, v: 90, bahnsteig: true }, { nr: '2', laenge: 610, v: 50, bahnsteig: true }], weichen: { ost: ['1'], west: ['2'] },
    ost: { abschnitt: '181', kuerzel: 'TT', nachbar: 'Tübingen' }, west: { abschnitt: '191', kuerzel: 'TRT', nachbar: 'Rottenburg', halt: 'Kiebingen' }, fremdWest: [], fremdOst: [] },
  { nr: '2', name: 'Rottenburg', ds: 'TRT', ...kopf(420, 450), gleise: [{ nr: '1', laenge: 400, v: 90, bahnsteig: true }, { nr: '2', laenge: 460, v: 50, bahnsteig: true }, { nr: '3', laenge: 450, v: 40, bahnsteig: false }], weichen: { ost: ['1', '2'], west: ['4', '3'] },
    ost: { abschnitt: '191', kuerzel: 'TKC', nachbar: 'Kilchberg', halt: 'Kiebingen' }, west: { abschnitt: '291', kuerzel: 'TBIE', nachbar: 'Bieringen', halt: 'Bad Niedernau' }, bue: { km: '59.6' }, fremdWest: ['62,2', '62,8', '64,0'], fremdOst: [] },
  { nr: '4', name: 'Bieringen', ds: 'TBIE', ...kopf(340, 530), gleise: [{ nr: '1', laenge: 530, v: 90, bahnsteig: true }, { nr: '2', laenge: 500, v: 50, bahnsteig: true }], weichen: { ost: ['1'], west: ['2'] },
    ost: { abschnitt: '291', kuerzel: 'TRT', nachbar: 'Rottenburg', halt: 'Bad Niedernau' }, west: { abschnitt: '491', kuerzel: 'TEY', nachbar: 'Eyach' }, bue: { km: '66.5' }, fremdWest: ['68,3'], fremdOst: [] },
  { nr: '5', name: 'Eyach', ds: 'TEY', ...kopf(320, 550), gleise: [{ nr: '1', laenge: 520, v: 90, bahnsteig: true }, { nr: '2', laenge: 520, v: 50, bahnsteig: true }], weichen: { ost: ['1'], west: ['19'] },
    ost: { abschnitt: '491', kuerzel: 'TBIE', nachbar: 'Bieringen' }, west: { abschnitt: '591', kuerzel: 'TH', nachbar: 'Horb' }, fremdWest: ['74,6'], fremdOst: ['71,0'] },
];
const LAENGE: Record<string, number> = { '181': 3000, '191': 4140, '291': 5240, '491': 4820, '591': 4000 };

// ---------- Stellwerkslogik ----------
const abschnitte: AbschnittDaten[] = [], weichen: WeichenDaten[] = [], signale: SignalDaten[] = [], strecken: StreckenDaten[] = [], fs: FahrstrassenDaten[] = [], uebergaenge: BahnuebergangDaten[] = [], halttafeln: Stellwerkspaket['halttafeln'] = [];
for (const [id, laenge] of Object.entries(LAENGE)) abschnitte.push({ id, art: 'strecke', laenge, ost: BF.find(b => b.west.abschnitt === id)?.nr.concat('11') ?? null, west: BF.find(b => b.ost.abschnitt === id)?.nr.concat('21') ?? null });
for (const b of BF) {
  const n = b.nr, W = b.weichen.west.map(x => `${n}W${x}`), O = b.weichen.ost.map(x => `${n}W${x}`), drei = b.gleise.length === 3;
  const g = (i: number) => `${n}0${i}`, an = (k: string[], i: number) => (i === 1 ? k[0]! : k.at(-1)!);
  abschnitte.push({ id: n + '11', art: 'gleis', laenge: b.westkopf, west: b.west.abschnitt, ost: W[0]!, bahnhof: n }, ...b.gleise.map((x, i) => ({ id: g(i + 1), art: 'gleis' as const, laenge: x.laenge, west: an(W, i + 1), ost: an(O, i + 1), bahnhof: n, ...(x.bahnsteig ? { bahnsteig: true } : {}) })), { id: n + '21', art: 'gleis', laenge: b.ostkopf, west: O[0]!, ost: b.ost.abschnitt, bahnhof: n });
  for (const [k, spitze, nach] of [[W, 'west', n + '11'], [O, 'ost', n + '21']] as const) {
    weichen.push({ id: k[0]!, laenge: 75, spitze, spitzeNach: nach, plus: g(1), minus: drei ? k[1]! : g(2), laufzeit: 6, bahnhof: n });
    if (drei) weichen.push({ id: k[1]!, laenge: 75, spitze, spitzeNach: k[0]!, plus: g(2), minus: g(3), laufzeit: 6, bahnhof: n });
  }
  signale.push({ id: n + 'F', art: 'einfahr', abschnitt: b.west.abschnitt, richtung: 'ost' }, { id: n + 'A', art: 'einfahr', abschnitt: b.ost.abschnitt, richtung: 'west' });
  halttafeln.push({ id: `G${n}21X`, abschnitt: n + '21', richtung: 'ost' });
  const bezug = (seite: 'west' | 'ost') => n + b[seite].kuerzel;
  for (const seite of ['west', 'ost'] as const) {
    const gegen = BF.find(x => x !== b && x[seite === 'west' ? 'ost' : 'west'].abschnitt === b[seite].abschnitt);
    strecken.push({ id: bezug(seite), abschnitt: b[seite].abschnitt, nachbar: b[seite].nachbar, seite, vmax: seite === 'west' && n !== '1' ? 90 : 100, bahnhof: n, ...(gegen ? { gegen: gegen.nr + gegen[seite === 'west' ? 'ost' : 'west'].kuerzel, erlaubnisZuBeginn: seite === 'west' ? 'eigen' as const : 'nachbar' as const } : { erlaubnisZuBeginn: 'nachbar' as const }) });
  }
  if (b.bue) uebergaenge.push({ id: 'BU' + b.bue.km, name: b.bue.km.replace('.', ','), abschnitt: n + '11', schliesszeit: 35, oeffnungszeit: 10, hoechstzeit: 420 });
  for (const [i, x] of b.gleise.entries()) {
    const nr = i + 1, lage = (k: string[]): Record<string, Lage> => nr === 1 ? { [k[0]!]: 'plus' } : drei ? { [k[0]!]: 'minus', [k[1]!]: nr === 2 ? 'plus' : 'minus' } : { [k[0]!]: 'minus' };
    const w = lage(W), o = lage(O), ein = Object.keys(w), aus = Object.keys(o), N = `${n}N${nr}`, P = `${n}P${nr}`, andere = b.gleise.map((_, j) => j + 1).filter(j => j !== nr);
    signale.push({ id: N, art: 'ausfahr', abschnitt: g(nr), richtung: 'west' }, { id: P, art: 'ausfahr', abschnitt: g(nr), richtung: 'ost' });
    const neu = (d: Omit<FahrstrassenDaten, 'id' | 'zwischensignale' | 'vmax'>, vmax = x.v) => fs.push({ id: d.start + (d.art === 'zug' ? '.' : '-') + d.ziel, zwischensignale: [], vmax, ...d });
    neu({ art: 'zug', start: n + 'F', ziel: P, fahrweg: [n + '11', ...ein, g(nr)], durchrutschweg: [...aus].reverse(), lagen: { ...w, ...o }, flankenschutz: andere.map(j => `${n}N${j}`) });
    neu({ art: 'zug', start: n + 'A', ziel: N, fahrweg: [n + '21', ...aus, g(nr)], durchrutschweg: [...ein].reverse(), lagen: { ...w, ...o }, flankenschutz: andere.map(j => `${n}P${j}`) });
    neu({ art: 'zug', start: N, ziel: bezug('west'), fahrweg: [...[...ein].reverse(), n + '11'], durchrutschweg: [], lagen: w, flankenschutz: andere.map(j => `${n}N${j}`), strecke: bezug('west') });
    neu({ art: 'zug', start: P, ziel: bezug('ost'), fahrweg: [...[...aus].reverse(), n + '21'], durchrutschweg: [], lagen: o, flankenschutz: andere.map(j => `${n}P${j}`), strecke: bezug('ost') });
    if (n === '2') neu({ art: 'rangier', start: P, ziel: `G${n}21X`, fahrweg: [...[...aus].reverse(), n + '21'], durchrutschweg: [], lagen: o, flankenschutz: [] }, 25);
  }
}

// ---------- Gleisbilder ----------
/** Zeichnet einen Bahnhof in ein Bild. `s` staucht waagerecht, damit die Bereichsübersicht zwei Bahnhöfe je Zeile fasst. */
function zeichne(bild: Lupenbild, b: Bahnhof, ox: number, y1: number, s: number) {
  const n = b.nr, klein = s < 1, X = (x: number) => ox + x * s, drei = b.gleise.length === 3, y2 = y1 + 35, y3 = y1 + 70, mitte = y1 + 17.5;
  const y = (i: number) => [y1, y2, y3][i - 1]!, l = (i: number) => (i === 1 ? 208 : 222), r = (i: number) => (i === 1 ? 292 : 278);
  const p = (x: number, yy: number): Punkt => [X(x), yy];
  bild.titel.push({ bahnhof: n, text: `${klein ? '' : 'Bf.'}${b.name} (${b.ds}) ${n}`, ort: p(250, y1 - (klein ? 26 : 38)) });
  bild.gleise[`${b.west.abschnitt}-${n}`] = { id: b.west.abschnitt, weg: [p(klein ? 0 : 6, y1), p(104, y1)], ...(klein && (n === '4' || n === '1') ? {} : { nummer: p(klein ? 36 : 72, y1) }) };
  bild.gleise[`${b.ost.abschnitt}-${n}`] = { id: b.ost.abschnitt, weg: [p(396, y1), p(klein ? 500 : 494, y1)], nummer: p(klein ? (n === '5' || n === '2' ? 500 : 464) : 428, y1) };
  bild.gleise[n + '11'] = { weg: [p(104, y1), p(168, y1)], ...(klein ? {} : { nummer: p(134, y1) }), melder: X(104) };
  bild.gleise[n + '21'] = { weg: [p(332, y1), p(396, y1)], ...(klein ? {} : { nummer: p(364, y1) }), melder: X(390) };
  for (let i = 1; i <= b.gleise.length; i++) {
    bild.gleise[`${n}0${i}`] = { weg: [p(l(i), y(i)), p(r(i), y(i))], nummer: p(250, y(i)), melder: X(l(i)) };
    bild.grenzen.push({ ort: p(l(i), y(i)) }, { ort: p(r(i), y(i)) });
    bild.signale[`${n}N${i}`] = { ort: p(l(i), y(i)), form: 'rund', name: 'N' + i, fuem: [X(l(i)) - 5, y(i)], zfm: [X(l(i)) + 11, y(i)] };
    bild.signale[`${n}P${i}`] = { ort: p(r(i), y(i)), form: 'lang', name: 'P' + i, fuem: [X(r(i)) + 5, y(i)], zfm: [X(r(i)) - 6, y(i)] };
    if (b.gleise[i - 1]!.bahnsteig) bild.bahnsteige.push({ ort: [X(i === 1 ? 244 : 253) - (klein ? 6 : 0), y(i) - (klein ? 6 : 9)], breite: klein ? 14 : i === 1 ? 32 : 24 });
  }
  bild.grenzen.push(...[104, 168, 332, 396].map(x => ({ ort: p(x, y1) })));
  for (const [k, sp, kn, v] of [[b.weichen.west, 168, 180, 1], [b.weichen.ost, 332, 320, -1]] as const) {
    const e = v > 0 ? 208 : 292, i2 = v > 0 ? 222 : 278, bei = (yy: number) => kn + v * 17 * (yy - y1) / 35;
    bild.weichen[`${n}W${k[0]}`] = { spitze: p(sp, y1), knoten: p(kn, y1), plus: [p(e, y1)], minus: drei ? [p(bei(mitte), mitte)] : [p(bei(y2), y2), p(i2, y2)], name: [X(sp + 8 * v), y1 - 8], bezeichnung: k[0]! };
    if (drei) {
      bild.grenzen.push({ ort: p(bei(mitte), mitte), steil: true });
      bild.weichen[`${n}W${k[1]}`] = { spitze: p(bei(mitte), mitte), knoten: p(bei(y2 - 6), y2 - 6), plus: [p(bei(y2), y2), p(i2, y2)], minus: [p(bei(y3), y3), p(i2, y3)], name: [X(bei(y2)) - 13 * v, y2 - 2], bezeichnung: k[1]! };
    }
  }
  bild.signale[n + 'F'] = { ort: p(104, y1), form: 'rund', name: 'F', fuem: p(115, y1) };
  bild.signale[n + 'A'] = { ort: p(396, y1), form: 'rund', name: 'A', fuem: p(384, y1) };
  bild.ziele[n + b.west.kuerzel] = { ort: p(104, y1), art: 'zug', richtung: 'west', name: b.west.kuerzel, zfm: p(98, y1), erlaubnis: p(klein ? 80 : 88, y1) };
  bild.ziele[n + b.ost.kuerzel] = { ort: p(396, y1), art: 'zug', richtung: 'ost', name: b.ost.kuerzel, zfm: p(402, y1), erlaubnis: p(klein ? 420 : 412, y1) };
  if (n === '2' && !klein) bild.ziele[`G${n}21X`] = { ort: p(349, y1), art: 'rangier', richtung: 'ost', name: `G${n}21X` };
  if (b.bue) bild.bahnuebergaenge['BU' + b.bue.km] = { ort: p(156, y1), oben: y1 - 14, unten: y1 + 14 };
  if (!klein) { b.fremdWest.forEach((name, i) => bild.fremde.push({ ort: p(52 - i * 16, y1), name })); b.fremdOst.forEach((name, i) => bild.fremde.push({ ort: p(456 + i * 16, y1), name })); }
  if (klein) return;
  bild.vorsignale.push({ ort: p(30, y1), richtung: 'ost', signal: n + 'F' }, { ort: p(470, y1), richtung: 'west', signal: n + 'A' });
  bild.texte.push({ text: 'n. ' + b.west.nachbar, ort: p(8, y1 + 22) }, { text: 'n. ' + b.ost.nachbar, ort: p(456, y1 + 22) });
  if (b.west.halt) { bild.texte.push({ text: b.west.halt, ort: p(34, y1 - 27) }); bild.bahnsteige.push({ ort: p(44, y1 - 17), breite: 16 }); }
  if (b.ost.halt) { bild.texte.push({ text: b.ost.halt, ort: p(434, y1 - 27) }); bild.bahnsteige.push({ ort: p(440, y1 - 17), breite: 16 }); }
}
const leer = (name: string, hoehe: number): Lupenbild => ({ zeichen: 'l90', name, breite: 500, hoehe, titel: [], texte: [], bahnsteige: [], gleise: {}, weichen: {}, grenzen: [], signale: {}, vorsignale: [], ziele: {}, bahnuebergaenge: {}, fremde: [] });
const [KIL, ROT, BIE, EYA] = BF as [Bahnhof, Bahnhof, Bahnhof, Bahnhof];
const l1 = leer('L_1', 278), l2 = leer('L_2', 278), bereich = leer('B_1', 278);
zeichne(l1, KIL, 0, 56, 1); zeichne(l1, ROT, 0, 178, 1); zeichne(l2, EYA, 0, 56, 1); zeichne(l2, BIE, 0, 178, 1);
zeichne(bereich, EYA, 0, 56, 0.5); zeichne(bereich, BIE, 250, 56, 0.5); zeichne(bereich, ROT, 0, 178, 0.5); zeichne(bereich, KIL, 250, 178, 0.5);

// ---------- Fahrplan (erfunden) ----------
const T = (h: number, m: number) => (h * 60 + m) * 60, fahrplan: FahrplanEintrag[] = [];
const zug = (gattung: string, nr: number, west: boolean, ein: number, halte: [string, number][], laenge: number, vmax: number) => fahrplan.push({ nr: String(nr), gattung, von: west ? '1TT' : '5TH', nach: west ? '5TH' : '1TT', gleis: halte[0]![0], einbruch: ein, abfahrt: halte[0]![1], laenge, achsen: Math.round(laenge / 7) * 2, vmax, halte: halte.map(([gleis, abfahrt]) => ({ gleis, abfahrt })) });
for (let h = 6; h < 22; h++) {
  const n = (h - 6) * 2;
  zug('RB', 22801 + n, true, T(h, 2), [['101', T(h, 6)], ['201', T(h, 13)], ['401', T(h, 20)], ['501', T(h, 26)]], 55, 120);
  zug('RB', 22802 + n, false, T(h, 48), [['502', T(h, 53)], ['401', T(h, 59)], ['202', T(h + 1, 14)], ['101', T(h + 1, 21)]], 55, 120);
  if (h % 2 === 0) zug('RE', 19001 + n, true, T(h, 28), [['201', T(h, 36)]], 100, 140); else zug('G', 61000 + n, false, T(h, 31), [['203', T(h, 46)]], 380, 90);
}
fahrplan.sort((a, b) => a.einbruch - b.einbruch);

const paket: Stellwerkspaket = {
  format: 1, id: 'rottenburg', name: 'Rottenburg (Neckar)', version: '2.0.0', bauart: 'l90', bezirk: '', beginn: T(6, 0), dwegAufloesezeit: 40, bahnhoefe: BF.map(b => ({ id: b.nr, name: b.name })),
  abschnitte, weichen, signale, halttafeln, strecken, bahnuebergaenge: uebergaenge, fahrstrassen: fs, fahrplan, ansichten: { lupe: l1, lupen: [l1, l2], bereichsuebersicht: bereich },
  quelle: 'Gleise, Signale, Kilometer: © OpenStreetMap-Mitwirkende, ODbL 1.0, Stand 31.12.2026',
  annahmen: ['Weichennummern, belegt sind nur 1 und 19 in Eyach', 'Signalnamen 1F, 2F, 2N1, 2P1, 2P2, 4P1, 4P2, 5P2', 'Freimeldeabschnitte und Gleisnummern', 'Durchrutschwege und Flankenschutz', 'Rangierfahrstraßen nach G221X', 'Geschwindigkeiten außer Gleis 2 und 3 in Rottenburg', 'Bahnsteige in Kilchberg, Bieringen und Eyach', 'Länge der Strecken nach Tübingen und Horb', 'Ortsgestellte Weichen 11 und 13 in Eyach sind nicht dargestellt', 'Schließzeit und Einschaltung der Bahnübergänge 59,6 und 66,5', 'Bahnübergänge der Strecke sind nicht überwacht dargestellt', 'Fahrplan und Zugnummern', 'Bauart L90 am Ort, belegt ist die Fernsteuerzentrale'],
};
writeFileSync(new URL('../stellwerke/rottenburg.json', import.meta.url), JSON.stringify(paket, null, 1) + '\n');
