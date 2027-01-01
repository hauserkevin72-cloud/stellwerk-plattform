// Gleisbild von Horb. Lage von Gleisen und Weichen nach OpenStreetMap (ODbL 1.0). Blick von Norden: Osten liegt links.
import type { Lupenbild, Punkt } from '../kern/typen.ts';

const Y = { 7: 90, 6: 120, 5: 150, 4: 180, 3: 210, 2: 245, 1: 275 } as const;
export const horbBild: Lupenbild = { zeichen: 'l90', rechts: 'west', name: 'Lupe Horb', breite: 1120, hoehe: 335, titel: [{ bahnhof: '1', text: 'Bf.Horb (THB)', ort: [560, 32] }], texte: [], bahnsteige: [], gleise: {}, weichen: {}, grenzen: [], signale: {}, vorsignale: [], ziele: {}, bahnuebergaenge: {}, fremde: [] };
const b = horbBild;
/** Ohne Angabe steht im Gleis die Nummer des Abschnitts. */
const gleis = (id: string, weg: Punkt[], nr?: string, x?: number) => { b.gleise[id] = { weg, ...(nr ? { bezeichnung: nr } : {}), ...(x ? { nummer: [x, weg[0]![1]] as Punkt } : {}) }; };
const weiche = (nr: string, spitze: Punkt, knoten: Punkt, plus: Punkt[], minus: Punkt[], name: Punkt, bez = nr) => { b.weichen['18W' + nr] = { spitze, knoten, plus, minus, name, bezeichnung: bez }; };

// Ostkopf
gleis('1891', [[10, Y[2]], [68, Y[2]]], '', 40); gleis('1822', [[68, Y[2]], [88, Y[2]]]); gleis('1892', [[10, Y[3]], [68, Y[3]]], '', 40); gleis('1823', [[68, Y[3]], [120, Y[3]]]); gleis('1893', [[10, Y[5]], [68, Y[5]]], '', 40); gleis('1821', [[68, Y[5]], [150, Y[5]]], '', 125);
weiche('1', [88, Y[2]], [98, Y[2]], [[155, Y[2]]], [[115, 228]], [98, 254]);
weiche('2', [143, Y[3]], [133, Y[3]], [[120, Y[3]]], [[115, 228]], [133, 201]);
weiche('3', [143, Y[3]], [153, Y[3]], [[200, Y[3]]], [[170.5, 227.5]], [155, 201]);
weiche('4', [198, Y[2]], [188, Y[2]], [[155, Y[2]]], [[170.5, 227.5]], [188, 254]);
weiche('5', [198, Y[2]], [235, Y[2]], [[285, Y[2]]], [[265, Y[1]], [285, Y[1]]], [235, 236]);
weiche('7', [200, Y[3]], [210, Y[3]], [[255, Y[3]]], [[223, 196]], [206, 219]);
weiche('8', [285, Y[3]], [275, Y[3]], [[255, Y[3]]], [[262, 196]], [279, 219]);
weiche('18', [150, Y[5]], [160, Y[5]], [[180, Y[5]]], [[190, Y[4]]], [160, 141]);
weiche('12', [212, Y[4]], [204, Y[4]], [[190, Y[4]]], [[195, 190], [180, 190]], [204, 171]);
weiche('13B', [242, Y[4]], [237, Y[4]], [[212, Y[4]]], [[223, 196]], [242, 171], '13');
weiche('13A', [242, Y[4]], [247, Y[4]], [[285, Y[4]]], [[262, 196]], [242, 171], '');
weiche('19', [180, Y[5]], [190, Y[5]], [[225, Y[5]]], [[208, 132]], [188, 159]);
weiche('21', [208, 132], [220, Y[6]], [[285, Y[6]]], [[250, Y[7]], [285, Y[7]]], [226, 129]);
weiche('20', [225, Y[5]], [235, Y[5]], [[300, Y[5]]], [[245, 161], [255, 161]], [235, 141]);
weiche('14', [285, Y[4]], [295, Y[4]], [[345, Y[4]]], [[307, 168]], [295, 189]);
weiche('15', [345, Y[5]], [325, Y[5]], [[300, Y[5]]], [[307, 168]], [325, 141]);
gleis('183A', [[150, 190], [180, 190]]); gleis('185A', [[255, 161], [282, 161]]);
// Bahnhofsgleise
gleis('1807', [[285, Y[7]], [580, Y[7]]], '7', 450); gleis('1806', [[285, Y[6]], [600, Y[6]]], '6', 450); gleis('1805', [[345, Y[5]], [635, Y[5]]], '5', 450); gleis('1804', [[345, Y[4]], [670, Y[4]]], '4', 450);
gleis('1803', [[285, Y[3]], [735, Y[3]]], '3', 450); gleis('1802', [[285, Y[2]], [640, Y[2]]], '2', 450); gleis('1801', [[285, Y[1]], [590, Y[1]]], '1', 450);
// Westkopf
weiche('66', [626, Y[6]], [615, Y[6]], [[600, Y[6]]], [[585, Y[7]], [580, Y[7]]], [618, 111]);
weiche('67', [665, Y[5]], [655, Y[5]], [[635, Y[5]]], [[626, Y[6]]], [660, 141]);
weiche('68', [700, Y[4]], [690, Y[4]], [[670, Y[4]]], [[665, Y[5]]], [694, 171]);
weiche('69', [700, Y[4]], [710, Y[4]], [[730, 195]], [[760, Y[4]]], [712, 171]);
weiche('70', [765, Y[3]], [750, Y[3]], [[735, Y[3]]], [[730, 195]], [752, 219]);
weiche('54', [590, Y[1]], [600, Y[1]], [[625, 260]], [[625, Y[1]]], [600, 266]);
gleis('181B', [[625, Y[1]], [690, Y[1]]], '1B', 658);
weiche('55', [660, Y[2]], [650, Y[2]], [[640, Y[2]]], [[625, 260]], [652, 236]);
weiche('64', [660, Y[2]], [755, Y[2]], [[830, Y[2]]], [[772, 228]], [755, 254]);
weiche('65', [805, Y[3]], [790, Y[3]], [[765, Y[3]]], [[772, 228]], [790, 201]);
weiche('100', [805, Y[3]], [815, Y[3]], [[870, Y[3]]], [[830, 195]], [815, 219]);
weiche('101', [860, Y[4]], [845, Y[4]], [[830, 195]], [[760, Y[4]]], [845, 171]);
weiche('102', [860, Y[4]], [870, Y[4]], [[890, Y[4]]], [[890, Y[5]]], [872, 189]);
// Freie Strecke Richtung Sulz und Gleis 1R
gleis('1842', [[830, Y[2]], [1012, Y[2]]], '42', 955); gleis('1824', [[1012, Y[2]], [1045, Y[2]]]); gleis('1894', [[1045, Y[2]], [1110, Y[2]]], '', 1080); gleis('1843', [[870, Y[3]], [1000, Y[3]]], '43', 955); gleis('1844', [[890, Y[4]], [985, Y[4]]], '1R', 955);
weiche('224', [1030, Y[3]], [1018, Y[3]], [[1000, Y[3]]], [[985, 180]], [1018, 219]);
gleis('1895', [[1030, Y[3]], [1110, Y[3]]], '', 1080); gleis('1896', [[890, Y[5]], [960, Y[5]]], '', 935);
b.oertlich = { gleise: [[[960, Y[5]], [1060, Y[5]]], [[960, Y[5]], [975, Y[6]], [1060, Y[6]]]], prellboecke: [[1060, Y[5]], [1060, Y[6]], [150, 190], [282, 161], [690, Y[1]]], weichen: [{ ort: [1030, 143], name: '12R' }, { ort: [1030, 113], name: '13R' }] };

const signal = (id: string, x: number, y: number, form: 'rund' | 'lang', mehr: { fuem?: Punkt; zfm?: Punkt } = {}) => { b.signale['18' + id] = { ort: [x, y], form, name: id, ...mehr }; };
for (const [id, x, y] of [['P1', 300, 1], ['P2', 300, 2], ['P3', 300, 3], ['P4', 357, 4], ['P5', 357, 5], ['P6', 300, 6], ['P7', 300, 7]] as const) signal(id, x, Y[y], 'lang', { fuem: [x + 48, Y[y]], zfm: [x + 60, Y[y]] });
for (const [id, x, y] of [['ZR1', 580, 1], ['ZR2', 602, 2], ['ZR3', 722, 3], ['ZR4', 660, 4], ['ZR5', 625, 5], ['ZR6', 590, 6], ['ZR7', 570, 7]] as const) signal(id, x, Y[y], 'lang', { fuem: [x - 52, Y[y]], zfm: [x - 64, Y[y]] });
for (const [g, y] of [['42', 2], ['43', 3], ['44', 4]] as const) { signal('ZU' + g, 893, Y[y], 'lang'); signal('N' + g, g === '42' ? 1007 : g === '43' ? 995 : 980, Y[y], 'lang'); }
signal('A', 64, Y[2], 'rund'); signal('AA', 64, Y[3], 'rund'); signal('B', 64, Y[5], 'rund'); signal('F', 1050, Y[3], 'rund'); signal('FF', 1050, Y[2], 'rund'); signal('ZR12', 900, Y[5], 'lang');
for (const [y, x, r] of [[1, 395, 130], [2, 395, 130], [3, 395, 130], [5, 395, 130], [6, 395, 130]] as const) b.bahnsteige.push({ ort: [x, Y[y] + 10], breite: r });
for (const [id, y, name] of [['18TETG', 2, 'Eutingen'], ['18TET', 3, 'Eutingen'], ['18TEY', 5, 'Mühlen']] as const) b.ziele[id] = { ort: [12, Y[y]], art: 'zug', richtung: 'ost', name, erlaubnis: [19, Y[y]] };
for (const [id, y, name, x] of [['18TSUL', 2, 'Sulz', 1108], ['18TSULG', 3, 'Sulz', 1108], ['18ABST', 5, 'Abstellanlage', 958]] as const) b.ziele[id] = { ort: [x, Y[y]], art: 'zug', richtung: 'west', name, ...(y === 5 ? {} : { erlaubnis: [x - 7, Y[y]] as Punkt }) };
b.ziele.G1821X = { ort: [100, Y[5]], art: 'rangier', richtung: 'ost', name: 'X' };
for (const g of Object.values(b.gleise)) for (const p of [g.weg[0]!, g.weg.at(-1)!]) if (p[0] > 20 && p[0] < 1105 && !b.oertlich.prellboecke.some(q => q[0] === p[0] && q[1] === p[1])) b.grenzen.push({ ort: p });

/** Waagerechter Ausschnitt des Bildes als eigene Lupe. Gleise, die über den Rand laufen, werden dort abgeschnitten. */
export function ausschnitt(name: string, teil: string, von: number, bis: number, mitte: number): Lupenbild {
  const drin = (x: number) => x >= von && x <= bis, p = ([x, y]: Punkt): Punkt => [x - von, y], hoehe = Math.round((bis - von) * 278 / 500);
  const filter = <T>(o: Record<string, T>, ort: (t: T) => Punkt, neu: (t: T) => T) => Object.fromEntries(Object.entries(o).filter(([, t]) => drin(ort(t)[0])).map(([k, t]) => [k, neu(t)]));
  const gleise: Lupenbild['gleise'] = {};
  for (const [id, g] of Object.entries(b.gleise)) { const x0 = Math.max(von, g.weg[0]![0]), x1 = Math.min(bis, g.weg.at(-1)![0]); if (x1 - x0 < 1) continue; const y = g.weg[0]![1], nr = !g.nummer ? undefined : drin(g.nummer[0]) ? g.nummer : x1 - x0 > 60 ? [(x0 + x1) / 2, y] as Punkt : undefined; gleise[id] = { weg: [p([x0, y]), p([x1, y])], ...(g.bezeichnung ? { bezeichnung: g.bezeichnung } : {}), ...(nr ? { nummer: p(nr) } : {}) }; }
  const o = b.oertlich!;
  return { ...b, name, teil, breite: bis - von, hoehe, titel: [{ ...b.titel[0]!, ort: [mitte - von, 32] }], texte: [], gleise, bahnsteige: b.bahnsteige.filter(q => drin(q.ort[0]) && drin(q.ort[0] + q.breite)).map(q => ({ ...q, ort: p(q.ort) })),
    weichen: filter(b.weichen, w => w.knoten, w => ({ ...w, spitze: p(w.spitze), knoten: p(w.knoten), plus: w.plus.map(p), minus: w.minus.map(p), name: p(w.name) })),
    signale: filter(b.signale, q => q.ort, q => ({ ...q, ort: p(q.ort), ...(q.fuem ? { fuem: p(q.fuem) } : {}), ...(q.zfm ? { zfm: p(q.zfm) } : {}) })),
    ziele: filter(b.ziele, q => q.ort, q => ({ ...q, ort: p(q.ort), ...(q.erlaubnis ? { erlaubnis: p(q.erlaubnis) } : {}) })), grenzen: b.grenzen.filter(g => drin(g.ort[0])).map(g => ({ ...g, ort: p(g.ort) })),
    oertlich: { gleise: o.gleise.filter(g => g.every(q => drin(q[0]))).map(g => g.map(p)), prellboecke: o.prellboecke.filter(q => drin(q[0])).map(p), weichen: o.weichen.filter(w => drin(w.ort[0])).map(w => ({ ...w, ort: p(w.ort) })) } };
}
