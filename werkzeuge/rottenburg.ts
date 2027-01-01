// Erzeugt das Datenpaket Rottenburg (Neckar) mit den ferngesteuerten Bahnhöfen Kilchberg, Bieringen und Eyach.
// Gleise, Signale und Kilometer: © OpenStreetMap-Mitwirkende, ODbL 1.0. Annahmen stehen in `annahmen`.
import { writeFileSync } from 'node:fs';
import { fahrplanRottenburg, fahrplanjahr } from './fahrplan-rottenburg.ts';
import type { AbschnittDaten, BahnuebergangDaten, FahrstrassenDaten, HaltepunktDaten, Lage, Lupenbild, Punkt, SignalDaten, Stellwerkspaket, StreckenDaten, WeichenDaten } from '../kern/typen.ts';

/** Kilometer nehmen nach Westen (Horb) zu. `ost` und `west` nennen Nachbar, Streckenabschnitt und Streckenkennzeichen. */
interface Bahnhof {
  /** Durchgehendes Hauptgleis zuerst. `seite`: 1, wenn die übrigen Gleise im Bild darunter liegen, sonst -1. */
  nr: string; name: string; ds: string; seite: 1 | -1; gleise: { nr: string; laenge: number; v: number; bahnsteig: boolean }[];
  ostkopf: number; westkopf: number; weichen: { ost: string[]; west: string[] };
  ost: { abschnitt: string; kuerzel: string; nachbar: string; halt?: string }; west: { abschnitt: string; kuerzel: string; nachbar: string; halt?: string };
  bue?: { km: string }; fremdWest: string[]; fremdOst: string[];
}
const kopf = (ostkopf: number, westkopf: number) => ({ ostkopf, westkopf });
const BF: Bahnhof[] = [
  { nr: '1', name: 'Kilchberg', ds: 'TKC', seite: -1, ...kopf(350, 360), gleise: [{ nr: '2', laenge: 610, v: 100, bahnsteig: true }, { nr: '1', laenge: 610, v: 60, bahnsteig: true }], weichen: { ost: ['1'], west: ['2'] },
    ost: { abschnitt: '181', kuerzel: 'TT', nachbar: 'Tübingen' }, west: { abschnitt: '191', kuerzel: 'TRT', nachbar: 'Rottenburg', halt: 'Kiebingen' }, fremdWest: [], fremdOst: [] },
  { nr: '2', name: 'Rottenburg', ds: 'TRT', seite: -1, ...kopf(420, 450), gleise: [{ nr: '1', laenge: 400, v: 90, bahnsteig: true }, { nr: '2', laenge: 460, v: 50, bahnsteig: true }, { nr: '3', laenge: 450, v: 40, bahnsteig: false }], weichen: { ost: ['1', '2'], west: ['4', '3'] },
    ost: { abschnitt: '191', kuerzel: 'TKC', nachbar: 'Kilchberg', halt: 'Kiebingen' }, west: { abschnitt: '291', kuerzel: 'TBIE', nachbar: 'Bieringen', halt: 'Bad Niedernau' }, bue: { km: '59.6' }, fremdWest: ['62,2', '62,8', '64,0'], fremdOst: [] },
  { nr: '4', name: 'Bieringen', ds: 'TBIE', seite: 1, ...kopf(340, 530), gleise: [{ nr: '2', laenge: 500, v: 100, bahnsteig: true }, { nr: '1', laenge: 530, v: 50, bahnsteig: true }], weichen: { ost: ['1'], west: ['2'] },
    ost: { abschnitt: '291', kuerzel: 'TRT', nachbar: 'Rottenburg', halt: 'Bad Niedernau' }, west: { abschnitt: '491', kuerzel: 'TEY', nachbar: 'Eyach' }, bue: { km: '66.5' }, fremdWest: ['68,3'], fremdOst: [] },
  { nr: '5', name: 'Eyach', ds: 'TEY', seite: -1, ...kopf(320, 550), gleise: [{ nr: '2', laenge: 520, v: 90, bahnsteig: true }, { nr: '1', laenge: 510, v: 60, bahnsteig: true }], weichen: { ost: ['1'], west: ['19'] },
    ost: { abschnitt: '491', kuerzel: 'TBIE', nachbar: 'Bieringen' }, west: { abschnitt: '591', kuerzel: 'TH', nachbar: 'Horb', halt: 'Mühlen' }, fremdWest: ['74,6', '76,9', '79,1'], fremdOst: ['71,0'] },
];
const HALTEPUNKT: Record<string, HaltepunktDaten> = { '191': { name: 'Kiebingen', meter: 2130 }, '291': { name: 'Bad Niedernau', meter: 2370 }, '591': { name: 'Mühlen', meter: 2670 } };
const LAENGE: Record<string, number> = { '181': 2890, '191': 4140, '291': 5240, '491': 4820, '591': 6340 };

// ---------- Stellwerkslogik ----------
const abschnitte: AbschnittDaten[] = [], weichen: WeichenDaten[] = [], signale: SignalDaten[] = [], strecken: StreckenDaten[] = [], fs: FahrstrassenDaten[] = [], uebergaenge: BahnuebergangDaten[] = [], halttafeln: Stellwerkspaket['halttafeln'] = [];
for (const [id, laenge] of Object.entries(LAENGE)) abschnitte.push({ id, art: 'strecke', laenge, ost: BF.find(b => b.west.abschnitt === id)?.nr.concat('11') ?? null, west: BF.find(b => b.ost.abschnitt === id)?.nr.concat('21') ?? null, ...(HALTEPUNKT[id] ? { haltepunkt: HALTEPUNKT[id] } : {}) });
for (const b of BF) {
  const n = b.nr, W = b.weichen.west.map(x => `${n}W${x}`), O = b.weichen.ost.map(x => `${n}W${x}`), drei = b.gleise.length === 3;
  const g = (i: number) => `${n}0${b.gleise[i - 1]!.nr}`, an = (k: string[], i: number) => (i === 1 ? k[0]! : k.at(-1)!);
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
    const w = lage(W), o = lage(O), ein = Object.keys(w), aus = Object.keys(o), N = `${n}N${x.nr}`, P = `${n}P${x.nr}`, andere = b.gleise.filter(q => q !== x).map(q => q.nr);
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
function zeichne(ganz: Lupenbild, b: Bahnhof, ox: number, y1: number, s: number) {
  const bild = leer('', 0), n = b.nr, klein = s < 1, q = b.seite, X = (x: number) => ox + x * s, drei = b.gleise.length === 3, y2 = y1 + 35 * q, y3 = y1 + 70 * q, mitte = y1 + 17.5 * q, oben = q > 0 ? y1 : drei ? y3 : y2, kurz = n !== '5';
  const y = (i: number) => [y1, y2, y3][i - 1]!, l = (i: number) => (i === 1 || !kurz ? 208 : 222), r = (i: number) => (i === 1 || !kurz ? 292 : 278);
  const p = (x: number, yy: number): Punkt => [X(x), yy];
  bild.titel.push({ bahnhof: n, text: `${klein ? '' : 'Bf.'}${b.name} (${b.ds}) ${n}`, ort: p(250, oben - (klein ? 26 : kurz ? 38 : 56)) });
  bild.gleise[`${b.west.abschnitt}-${n}`] = { id: b.west.abschnitt, weg: [p(klein ? 0 : 6, y1), p(104, y1)], ...(klein && (n === '4' || n === '1') ? {} : { nummer: p(klein ? 36 : 72, y1) }) };
  bild.gleise[`${b.ost.abschnitt}-${n}`] = { id: b.ost.abschnitt, weg: [p(396, y1), p(klein ? 500 : 494, y1)], nummer: p(klein ? (n === '5' || n === '2' ? 500 : 464) : 428, y1) };
  bild.gleise[n + '11'] = { weg: [p(104, y1), p(168, y1)], ...(klein ? {} : { nummer: p(134, y1) }), melder: X(104) };
  bild.gleise[n + '21'] = { weg: [p(332, y1), p(396, y1)], ...(klein ? {} : { nummer: p(364, y1) }), melder: X(390) };
  for (let i = 1; i <= b.gleise.length; i++) {
    const nr = b.gleise[i - 1]!.nr; bild.gleise[`${n}0${nr}`] = { weg: [p(l(i), y(i)), p(r(i), y(i))], nummer: p(250, y(i)), melder: X(l(i)) };
    bild.grenzen.push({ ort: p(l(i), y(i)) }, { ort: p(r(i), y(i)) });
    bild.signale[`${n}N${nr}`] = { ort: p(l(i), y(i)), form: 'rund', name: 'N' + nr, fuem: [X(l(i)) - 5, y(i)], zfm: [X(l(i)) + 11, y(i)] };
    bild.signale[`${n}P${nr}`] = { ort: p(r(i), y(i)), form: 'lang', name: 'P' + nr, fuem: [X(r(i)) + 5, y(i)], zfm: [X(r(i)) - 6, y(i)] };
    if (b.gleise[i - 1]!.bahnsteig) bild.bahnsteige.push({ ort: klein ? [X(250) - 7, y(i) - 6] : [i === 1 ? 224 : kurz ? 223 : 243, y(i) - 9], breite: klein ? 14 : i === 1 ? 32 : kurz ? 24 : 16 });
  }
  bild.grenzen.push(...[104, 168, 332, 396].map(x => ({ ort: p(x, y1) })));
  for (const [k, sp, kn, v] of [[b.weichen.west, 168, 180, 1], [b.weichen.ost, 332, 320, -1]] as const) {
    const e = v > 0 ? 208 : 292, i2 = v > 0 ? l(2) : r(2), bei = (yy: number) => kn + v * 17 * (yy - y1) * q / 35;
    bild.weichen[`${n}W${k[0]}`] = { spitze: p(sp, y1), knoten: p(kn, y1), plus: [p(e, y1)], minus: drei ? [p(bei(mitte), mitte)] : [p(bei(y2), y2), p(i2, y2)], name: [X(sp + 8 * v), y1 - 8 * q], bezeichnung: k[0]! };
    if (drei) {
      bild.grenzen.push({ ort: p(bei(mitte), mitte), steil: true });
      bild.weichen[`${n}W${k[1]}`] = { spitze: p(bei(mitte), mitte), knoten: p(bei(y2 - 6 * q), y2 - 6 * q), plus: [p(bei(y2), y2), p(i2, y2)], minus: [p(bei(y3), y3), p(i2, y3)], name: [X(bei(y2)) - 13 * v, y2 - 2 * q], bezeichnung: k[1]! };
    }
  }
  bild.signale[n + 'F'] = { ort: p(104, y1), form: 'rund', name: 'F', fuem: p(115, y1) };
  bild.signale[n + 'A'] = { ort: p(396, y1), form: 'rund', name: 'A', fuem: p(384, y1) };
  bild.ziele[n + b.west.kuerzel] = { ort: p(104, y1), art: 'zug', richtung: 'west', name: b.west.kuerzel, zfm: p(98, y1) };
  bild.ziele[n + b.ost.kuerzel] = { ort: p(396, y1), art: 'zug', richtung: 'ost', name: b.ost.kuerzel, zfm: p(402, y1) };
  // Erlaubnispfeile nur an den Grenzen zu Tübingen und Horb. Zwischen den eigenen Bahnhöfen wechselt die Erlaubnis selbsttätig.
  if (n === '5') bild.ziele[n + b.west.kuerzel]!.erlaubnis = p(klein ? 80 : 88, y1);
  if (n === '1') bild.ziele[n + b.ost.kuerzel]!.erlaubnis = p(klein ? 420 : 412, y1);
  if (n === '2' && !klein) bild.ziele[`G${n}21X`] = { ort: p(349, y1), art: 'rangier', richtung: 'ost', name: `G${n}21X` };
  if (b.bue) bild.bahnuebergaenge['BU' + b.bue.km] = { ort: p(156, y1), oben: y1 - 14, unten: y1 + 14 };
  if (!klein) { b.fremdWest.forEach((name, i) => bild.fremde.push({ ort: p(52 - i * 16, y1), name })); b.fremdOst.forEach((name, i) => bild.fremde.push({ ort: p(456 + i * 16, y1), name })); }
  if (klein) {
    // Haltepunkte der Strecke nach Westen stehen über der Gleisnummer, die zwei Bahnhöfe einer Zeile gemeinsam haben.
    if (b.west.halt) { const x = X(n === '1' || n === '4' ? 0 : 36); bild.bahnsteige.push({ ort: [x - 7, y1 - 6], breite: 14 }); bild.texte.push({ text: b.west.halt, ort: [x - b.west.halt.length * 1.4, y1 - 14] }); }
    fuege(ganz, bild); return;
  }
  bild.vorsignale.push({ ort: p(30, y1), richtung: 'ost', signal: n + 'F' }, { ort: p(470, y1), richtung: 'west', signal: n + 'A' });
  bild.texte.push({ text: 'n. ' + b.west.nachbar, ort: p(8, y1 + 22) }, { text: 'n. ' + b.ost.nachbar, ort: p(456, y1 + 22) });
  if (b.west.halt) { bild.texte.push({ text: b.west.halt, ort: p(34, y1 - 27) }); bild.bahnsteige.push({ ort: p(44, y1 - 17), breite: 16 }); }
  if (b.ost.halt) { bild.texte.push({ text: b.ost.halt, ort: p(434, y1 - 27) }); bild.bahnsteige.push({ ort: p(440, y1 - 17), breite: 16 }); }
  // Gleisanschluss in Gleis 1: Weiche 11 und Schutzweiche 13 mit Stumpfgleis, dahinter die Strecke nach Hechingen.
  if (n === '5') {
    bild.oertlich = { gleise: [[p(238, y2), p(221, y2 - 17)], [p(238, y2 - 17), p(168, y2 - 17)]], prellboecke: [p(238, y2 - 17)], weichen: [{ ort: p(244, y2 + 7.5), name: '11' }, { ort: p(219, y2 - 23), name: '13' }] };
    bild.schluessel = { '5S11': { ort: p(262, y2 + 9), name: 'S11' } };
    bild.texte.push({ text: 'n. Hechingen', ort: p(128, y2 - 17) });
  }
  fuege(ganz, bild);
}
/** Dreht das gezeichnete Bild so, dass Tübingen links und Horb rechts liegt, und setzt es in das ganze Bild ein. */
function fuege(ganz: Lupenbild, b: Lupenbild) {
  const d = ([x, y]: Punkt): Punkt => [500 - x, y], alle = (w: Punkt[]) => w.map(d);
  ganz.titel.push(...b.titel.map(t => ({ ...t, ort: d(t.ort) }))); ganz.texte.push(...b.texte.map(t => ({ ...t, ort: d(t.ort), rechtsbuendig: true })));
  ganz.bahnsteige.push(...b.bahnsteige.map(x => ({ ...x, ort: [500 - x.ort[0] - x.breite, x.ort[1]] as Punkt })));
  for (const [k, g] of Object.entries(b.gleise)) ganz.gleise[k] = { ...g, weg: alle(g.weg).reverse(), ...(g.nummer ? { nummer: d(g.nummer) } : {}), ...(g.melder === undefined ? {} : { melder: 500 - g.melder }) };
  for (const [k, w] of Object.entries(b.weichen)) ganz.weichen[k] = { ...w, spitze: d(w.spitze), knoten: d(w.knoten), plus: alle(w.plus), minus: alle(w.minus), name: d(w.name) };
  ganz.grenzen.push(...b.grenzen.map(g => ({ ...g, ort: d(g.ort) }))); ganz.vorsignale.push(...b.vorsignale.map(g => ({ ...g, ort: d(g.ort) }))); ganz.fremde.push(...b.fremde.map(g => ({ ...g, ort: d(g.ort) })));
  for (const [k, s] of Object.entries(b.signale)) ganz.signale[k] = { ...s, ort: d(s.ort), ...(s.fuem ? { fuem: d(s.fuem) } : {}), ...(s.zfm ? { zfm: d(s.zfm) } : {}) };
  for (const [k, z] of Object.entries(b.ziele)) ganz.ziele[k] = { ...z, ort: d(z.ort), ...(z.zfm ? { zfm: d(z.zfm) } : {}), ...(z.erlaubnis ? { erlaubnis: d(z.erlaubnis) } : {}) };
  for (const [k, u] of Object.entries(b.bahnuebergaenge)) ganz.bahnuebergaenge[k] = { ...u, ort: d(u.ort) };
  for (const [k, s] of Object.entries(b.schluessel ?? {})) (ganz.schluessel ??= {})[k] = { ...s, ort: d(s.ort) };
  if (b.oertlich) ganz.oertlich = { gleise: b.oertlich.gleise.map(alle), prellboecke: alle(b.oertlich.prellboecke), weichen: b.oertlich.weichen.map(w => ({ ...w, ort: d(w.ort) })) };
}
const leer = (name: string, hoehe: number): Lupenbild => ({ zeichen: 'l90', rechts: 'west', name, breite: 500, hoehe, titel: [], texte: [], bahnsteige: [], gleise: {}, weichen: {}, grenzen: [], signale: {}, vorsignale: [], ziele: {}, bahnuebergaenge: {}, fremde: [] });
const [KIL, ROT, BIE, EYA] = BF as [Bahnhof, Bahnhof, Bahnhof, Bahnhof];
const l1 = leer('L_1', 278), l2 = leer('L_2', 278), bereich = leer('B_1', 278);
zeichne(l1, KIL, 0, 95, 1); zeichne(l1, ROT, 0, 246, 1); zeichne(l2, BIE, 0, 56, 1); zeichne(l2, EYA, 0, 240, 1);
zeichne(bereich, KIL, 250, 115, 0.5); zeichne(bereich, ROT, 0, 115, 0.5); zeichne(bereich, BIE, 250, 210, 0.5); zeichne(bereich, EYA, 0, 210, 0.5);

/** Kürzel nach Ril 100. Kilometer der Strecke 4600, Horb und die Lage der Punkte sind gerundet. */
const BST: NonNullable<Stellwerkspaket['betriebsstellen']> = [
  { id: 'TT', name: 'Tübingen Hbf', km: 49.5, strecke: '1TT', ort: [9.0553, 48.5157] }, { id: 'TKC', name: 'Kilchberg', km: 53.5, bahnhof: '1', ort: [9.008, 48.4896] },
  { id: 'TKBI', name: 'Kiebingen', km: 56.3, halt: 'Kiebingen', ort: [8.975, 48.479] }, { id: 'TRT', name: 'Rottenburg (Neckar)', km: 59.4, bahnhof: '2', ort: [8.936, 48.4725] },
  { id: 'TBN', name: 'Bad Niedernau', km: 62.9, halt: 'Bad Niedernau', ort: [8.8965, 48.4607] }, { id: 'TBIE', name: 'Bieringen (b Horb)', km: 66, bahnhof: '4', ort: [8.862, 48.4492] },
  { id: 'TEY', name: 'Eyach', km: 72.4, bahnhof: '5', ort: [8.7825, 48.4464] }, { id: 'TMUE', name: 'Mühlen (b Horb)', km: 77, halt: 'Mühlen', ort: [8.7269, 48.4499] }, { id: 'THB', name: 'Horb', km: 80.3, strecke: '5TH', ort: [8.6925, 48.444] },
];
const T = (h: number, m: number) => (h * 60 + m) * 60;
const paket: Stellwerkspaket = {
  format: 1, id: 'rottenburg', name: 'Rottenburg (Neckar)', version: '6.0.0', bauart: 'l90', bezirk: '', streckennummer: '4600', beginn: T(3, 30), dwegAufloesezeit: 40, bahnhoefe: BF.map(b => ({ id: b.nr, name: b.name })),
  betriebsstellen: BST, abschnitte, weichen, signale, halttafeln, strecken, bahnuebergaenge: uebergaenge, schluessel: [{ id: '5S11', name: 'S11', abschnitt: '501', weichen: ['11', '13'], nach: 'Hechingen' }], fahrstrassen: fs, fahrplan: fahrplanRottenburg(new Date('2027-01-14T00:00Z')), fahrplanjahr: fahrplanjahr(), echtzeit: true, ansichten: { lupe: l1, lupen: [l1, l2], bereichsuebersicht: bereich },
  quelle: 'Gleise, Signale, Kilometer: © OpenStreetMap-Mitwirkende, ODbL 1.0, Stand 01.01.2027. Fahrplan: Kursbuch 2027, Tabelle 774',
  annahmen: ['Weichennummern, belegt sind nur 1 und 19 in Eyach', 'Signalnamen 1F, 2F, 2N1, 2P1, 2P2, 4P1, 4P2, 5P2', 'Freimeldeabschnitte und Gleisnummern', 'Durchrutschwege und Flankenschutz', 'Rangierfahrstraßen nach G221X', 'Geschwindigkeit in Gleis 1 in Rottenburg', 'Bahnsteige in Kilchberg', 'Schlüsselsperre S11 in Eyach: dass die Weichen 11 und 13 über einen Schlüssel freigegeben werden, ihre Bezeichnung und die Zeiten', 'Die Fahrt auf die Strecke nach Hechingen selbst wird nicht dargestellt', 'Schließzeit und Einschaltung der Bahnübergänge 59,6 und 66,5', 'Bahnübergänge der Strecke sind nicht überwacht dargestellt', 'Gleise einzelner Züge bei Kreuzungen, für die die Abfahrtstafeln zweimal dasselbe Gleis nennen', 'Gleise und Durchfahrzeiten in Kilchberg', 'Länge und Achszahl der Züge', 'Kilometer von Horb und Lage der Betriebsstellen in der Netzübersicht', 'Bauart L90 für die Anzeige aller vier Bahnhöfe, belegt ist sie seit 2007 für den Bedienplatz in Rottenburg'],
};
writeFileSync(new URL('../stellwerke/rottenburg.json', import.meta.url), JSON.stringify(paket, null, 1) + '\n');
