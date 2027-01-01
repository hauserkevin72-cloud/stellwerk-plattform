// Erzeugt das Übungsstellwerk. Ort, Gleisplan, Nummern und Fahrplan sind frei erfunden und aus keinem anderen Programm übernommen.
// Kilometer nehmen wie in Rottenburg nach „west“ zu. Im Bild liegt Altfeld links und Neuhausen rechts.
import { writeFileSync } from 'node:fs';
import { fahrplanUebung, wocheUebung } from './fahrplan-uebung.ts';
import type { AbschnittDaten, FahrstrassenDaten, Lage, Lupenbild, Punkt, SignalDaten, Stellwerkspaket, WeichenDaten } from '../kern/typen.ts';

/** Anzeigename. Die Kennung `uebung` bleibt, wenn der Name sich ändert, damit Spielstände gültig bleiben. */
const NAME = 'Stellhausen', KUERZEL = 'XSH';
/** Gleis 2 ist das durchgehende Hauptgleis, Gleis 4 das Gütergleis mit Anschluss zum Sägewerk. */
const GLEISE = [{ nr: 1, laenge: 420, v: 60, bahnsteig: true }, { nr: 2, laenge: 440, v: 100, bahnsteig: true }, { nr: 3, laenge: 400, v: 60, bahnsteig: true }, { nr: 4, laenge: 620, v: 40, bahnsteig: false }];
/** Weichen eines Bahnhofskopfs von außen nach innen: Gleis 1 zweigt zuerst ab, dann 3 und 4 gemeinsam. */
const KOPF = { ost: ['1W1', '1W2', '1W3'], west: ['1W6', '1W5', '1W4'] } as const;
const lagen = (k: readonly string[], g: number): Record<string, Lage> => g === 1 ? { [k[0]!]: 'minus' } : g === 2 ? { [k[0]!]: 'plus', [k[1]!]: 'plus' } : { [k[0]!]: 'plus', [k[1]!]: 'minus', [k[2]!]: g === 3 ? 'plus' : 'minus' };
const anschluss = (k: readonly string[], g: number) => k[g === 1 ? 0 : g === 2 ? 1 : 2]!;

// ---------- Stellwerkslogik ----------
const abschnitte: AbschnittDaten[] = [
  { id: '181', art: 'strecke', laenge: 5200, west: '121', ost: null }, { id: '121', art: 'gleis', laenge: 300, west: '1W1', ost: '181', bahnhof: '1' },
  ...GLEISE.map(g => ({ id: `10${g.nr}`, art: 'gleis' as const, laenge: g.laenge, west: anschluss(KOPF.west, g.nr), ost: anschluss(KOPF.ost, g.nr), bahnhof: '1', ...(g.bahnsteig ? { bahnsteig: true } : {}) })),
  { id: '111', art: 'gleis', laenge: 320, west: '191', ost: '1W6', bahnhof: '1' }, { id: '191', art: 'strecke', laenge: 4600, west: null, ost: '111', haltepunkt: { name: 'Mühlgrund', meter: 2100 } },
];
const weichen: WeichenDaten[] = (['ost', 'west'] as const).flatMap(s => { const [a, b, c] = KOPF[s], w = { laenge: 70, spitze: s, laufzeit: 6, bahnhof: '1' }; return [{ id: a, ...w, spitzeNach: s === 'ost' ? '121' : '111', plus: b, minus: '101' }, { id: b, ...w, spitzeNach: a, plus: '102', minus: c }, { id: c, ...w, spitzeNach: b, plus: '103', minus: '104' }]; });
const signale: SignalDaten[] = [{ id: '1A', art: 'einfahr', abschnitt: '181', richtung: 'west' }, { id: '1F', art: 'einfahr', abschnitt: '191', richtung: 'ost' }, ...GLEISE.flatMap(({ nr }) => [{ id: `1N${nr}`, art: 'ausfahr' as const, abschnitt: `10${nr}`, richtung: 'west' as const }, { id: `1P${nr}`, art: 'ausfahr' as const, abschnitt: `10${nr}`, richtung: 'ost' as const }])];
const fahrstrassen: FahrstrassenDaten[] = GLEISE.flatMap(({ nr, v }) => {
  const o = lagen(KOPF.ost, nr), w = lagen(KOPF.west, nr), ein = Object.keys(o), aus = Object.keys(w), g = `10${nr}`, N = `1N${nr}`, P = `1P${nr}`, andere = GLEISE.filter(x => x.nr !== nr).map(x => x.nr);
  const neu = (d: Omit<FahrstrassenDaten, 'id' | 'zwischensignale' | 'vmax'>, vmax = v): FahrstrassenDaten => ({ id: d.start + (d.art === 'zug' ? '.' : '-') + d.ziel, zwischensignale: [], vmax, ...d });
  return [
    neu({ art: 'zug', start: '1A', ziel: N, fahrweg: ['121', ...ein, g], durchrutschweg: [...aus].reverse(), lagen: { ...o, ...w }, flankenschutz: andere.map(x => `1P${x}`) }),
    neu({ art: 'zug', start: '1F', ziel: P, fahrweg: ['111', ...aus, g], durchrutschweg: [...ein].reverse(), lagen: { ...o, ...w }, flankenschutz: andere.map(x => `1N${x}`) }),
    neu({ art: 'zug', start: N, ziel: '1XNH', fahrweg: [...[...aus].reverse(), '111'], durchrutschweg: [], lagen: w, flankenschutz: andere.map(x => `1N${x}`), strecke: '1XNH' }),
    neu({ art: 'zug', start: P, ziel: '1XAF', fahrweg: [...[...ein].reverse(), '121'], durchrutschweg: [], lagen: o, flankenschutz: andere.map(x => `1P${x}`), strecke: '1XAF' }),
    neu({ art: 'rangier', start: P, ziel: 'G121X', fahrweg: [...[...ein].reverse(), '121'], durchrutschweg: [], lagen: o, flankenschutz: [] }, 25),
  ];
});

// ---------- Gleisbilder ----------
const BREITE = 600, Y: Record<number, number> = { 1: 105, 2: 140, 3: 175, 4: 210 }, L: Record<number, number> = { 1: 234, 2: 244, 3: 252, 4: 256 }, M = BREITE / 2;
function bild(name: string, klein: boolean): Lupenbild {
  const b: Lupenbild = { zeichen: 'l90', rechts: 'west', name, breite: BREITE, hoehe: 290, titel: [{ bahnhof: '1', text: `${klein ? '' : 'Bf.'}${NAME} (${KUERZEL}) 1`, ort: [M, 52] }], texte: [], bahnsteige: [], gleise: {}, weichen: {}, grenzen: [], signale: {}, vorsignale: [], ziele: {}, bahnuebergaenge: {}, fremde: [] }, y = Y[2]!;
  /** Spiegelt die Seite nach Altfeld auf die Seite nach Neuhausen. */
  const s = (links: boolean, x: number) => links ? x : BREITE - x;
  for (const [links, str, kopf, k, nach, halt] of [[true, '181', '121', KOPF.ost, 'Altfeld', ''], [false, '191', '111', KOPF.west, 'Neuhausen', 'Mühlgrund']] as const) {
    const p = (x: number, yy = y): Punkt => [s(links, x), yy], weg = (...q: Punkt[]) => links ? q : q.reverse(), v = links ? 1 : -1;
    b.gleise[str] = { weg: weg(p(6), p(104)), nummer: p(72) }; b.gleise[kopf] = { weg: weg(p(104), p(172)), ...(klein ? {} : { nummer: p(links ? 130 : 128) }), melder: s(links, 104) };
    b.weichen[k[0]] = { spitze: p(172), knoten: p(184), plus: [p(204)], minus: [p(201, Y[1]), p(L[1]!, Y[1])], name: p(181, y + 8), bezeichnung: k[0].slice(2) };
    b.weichen[k[1]] = { spitze: p(204), knoten: p(216), plus: [p(L[2]!)], minus: [p(224.5, y + 17.5)], name: p(214, y - 8), bezeichnung: k[1].slice(2) };
    b.weichen[k[2]] = { spitze: p(224.5, y + 17.5), knoten: p(230.1, y + 29), plus: [p(233, Y[3]), p(L[3]!, Y[3])], minus: [p(250, Y[4]), p(L[4]!, Y[4])], name: p(222, y + 32), bezeichnung: k[2].slice(2) };
    b.grenzen.push(...[104, 172, 204].map(x => ({ ort: p(x) })), { ort: p(224.5, y + 17.5), steil: true }, ...GLEISE.map(g => ({ ort: p(L[g.nr]!, Y[g.nr]) })));
    const e = links ? '1A' : '1F', z = links ? '1XAF' : '1XNH';
    b.signale[e] = { ort: p(104), form: 'rund', name: e.slice(1), fuem: p(115) }; b.vorsignale.push({ ort: p(28), richtung: links ? 'west' : 'ost', signal: e });
    b.ziele[z] = { ort: p(104), art: 'zug', richtung: links ? 'ost' : 'west', name: z.slice(1), zfm: p(98), erlaubnis: p(89) };
    for (const g of GLEISE) { const n = `1${links ? 'P' : 'N'}${g.nr}`, x = L[g.nr]!, yy = Y[g.nr]!; b.signale[n] = { ort: p(x, yy), form: links ? 'lang' : 'rund', name: n.slice(1), fuem: p(x - 5, yy), zfm: p(x + 9, yy) }; }
    if (!klein || links) b.texte.push({ text: `${klein ? '' : 'n. '}${nach}`, ort: p(8, y + 22), ...(links ? {} : { rechtsbuendig: true }) }); else b.texte.push({ text: nach, ort: p(8, y + 22), rechtsbuendig: true });
    if (halt) { const x = s(links, 50); b.bahnsteige.push({ ort: [x - 8, y - 17], breite: 16 }); b.texte.push({ text: halt, ort: [x - 13 * v - 26, y - 27] }); }
  }
  for (const g of GLEISE) {
    const x = L[g.nr]!, yy = Y[g.nr]!; b.gleise[`10${g.nr}`] = { weg: [[x, yy], [BREITE - x, yy]], nummer: [M, yy], melder: x };
    if (g.bahnsteig) b.bahnsteige.push({ ort: [M - 14, yy - 9], breite: 28 });
  }
  b.bahnuebergaenge['BU25.1'] = { ort: [BREITE - 156, y], oben: y - 14, unten: y + 14 };
  b.oertlich = { gleise: [[[278, Y[4]!], [295, Y[4]! + 20]], [[278, Y[4]! + 20], [392, Y[4]! + 20]]], prellboecke: [[278, Y[4]! + 20], [392, Y[4]! + 20]], weichen: klein ? [] : [{ ort: [271, Y[4]! + 6], name: '11' }, { ort: [302, Y[4]! + 26], name: '13' }] };
  if (!klein) { b.ziele.G121X = { ort: [155, y], art: 'rangier', richtung: 'ost', name: 'G121X' }; b.schluessel = { '1S1': { ort: [262, Y[4]! + 20], name: 'S1' } }; }
  b.texte.push({ text: 'Sägewerk', ort: [396, Y[4]! + 20] });
  return b;
}

const lupe = bild('L_1', false), plan = fahrplanUebung('werktag');
const paket: Stellwerkspaket = {
  format: 1, id: 'uebung', name: `${NAME} (Übungsstellwerk)`, version: '1.0.0', bauart: 'l90', bezirk: '', streckennummer: '9999', beginn: 3.5 * 3600, dwegAufloesezeit: 40, bahnhoefe: [{ id: '1', name: NAME }],
  betriebsstellen: [{ id: 'XAF', name: 'Altfeld', km: 18.2, strecke: '1XAF' }, { id: KUERZEL, name: NAME, km: 24.6, bahnhof: '1' }, { id: 'XMG', name: 'Mühlgrund', km: 27.9, halt: 'Mühlgrund' }, { id: 'XNH', name: 'Neuhausen', km: 31.4, strecke: '1XNH' }],
  abschnitte, weichen, signale, halttafeln: [{ id: 'G121X', abschnitt: '121', richtung: 'ost' }],
  strecken: [{ id: '1XAF', abschnitt: '181', nachbar: 'Altfeld', seite: 'ost', vmax: 100, bahnhof: '1', erlaubnisZuBeginn: 'nachbar' }, { id: '1XNH', abschnitt: '191', nachbar: 'Neuhausen', seite: 'west', vmax: 100, bahnhof: '1', erlaubnisZuBeginn: 'nachbar' }],
  bahnuebergaenge: [{ id: 'BU25.1', name: '25,1', abschnitt: '111', schliesszeit: 35, oeffnungszeit: 10, hoechstzeit: 420 }], schluessel: [{ id: '1S1', name: 'S1', abschnitt: '104', weichen: ['11', '13'], nach: 'Sägewerk' }],
  fahrstrassen, fahrplan: plan, fahrplanjahr: wocheUebung(), echtzeit: true, ansichten: { lupe, lupen: [lupe], bereichsuebersicht: bild('B_1', true) },
  quelle: 'Ort, Gleisplan und Fahrplan sind frei erfunden', annahmen: ['Alles in diesem Stellwerk ist erfunden, es hat kein reales Vorbild'],
};
writeFileSync(new URL('../stellwerke/uebung.json', import.meta.url), JSON.stringify(paket, null, 1) + '\n');
