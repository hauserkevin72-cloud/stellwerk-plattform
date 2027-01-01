// Bahnhof Horb für das Stellwerk Rottweil. Gleise, Weichen und Signale nach OpenStreetMap (ODbL 1.0), Stand siehe Paket. Ost heißt Richtung Eutingen und Mühlen, West Richtung Sulz.
import type { AbschnittDaten, FahrstrassenDaten, HalttafelDaten, Lage, Richtung, SignalDaten, StreckenDaten, WeichenDaten } from '../kern/typen.ts';

export const abschnitte: AbschnittDaten[] = [], weichen: WeichenDaten[] = [], signale: SignalDaten[] = [], halttafeln: HalttafelDaten[] = [], strecken: StreckenDaten[] = [], fahrstrassen: FahrstrassenDaten[] = [];
const n = '18', E = (x: string | null) => x === null ? null : /^(W|\d?[A-Z]$|\d\d$)/.test(x) ? n + x : x;
const gleis = (id: string, laenge: number, west: string | null, ost: string | null, mehr: Partial<AbschnittDaten> = {}) => abschnitte.push({ id: n + id, art: 'gleis', laenge, west: E(west), ost: E(ost), bahnhof: n, ...mehr });
const strecke = (id: string, laenge: number, west: string | null, ost: string | null, mehr: Partial<AbschnittDaten> = {}) => abschnitte.push({ id: n + id, art: 'strecke', laenge, west: E(west), ost: E(ost), ...mehr });
/** `spitze` nennt die Seite der Weichenspitze und das Element davor. */
const weiche = (nr: string, spitze: Richtung, nach: string, plus: string, minus: string, laenge = 45) => weichen.push({ id: `${n}W${nr}`, laenge, spitze, spitzeNach: E(nach)!, plus: E(plus)!, minus: E(minus)!, laufzeit: 6, bahnhof: n });
const V = { vorfeld: true };

// Strecken: Eutingen und Sulz zweigleisig, Mühlen eingleisig
strecke('91', 3000, '22', null); strecke('92', 3000, '23', null); strecke('93', 3600, '21', null, { haltepunkt: { name: 'Mühlen', meter: 2500 } });
strecke('94', 3000, null, '24'); strecke('95', 3000, null, 'W224'); strecke('96', 300, null, 'W102');
// Ostkopf
gleis('21', 335, 'W18', '93', V); gleis('22', 356, 'W1', '91', V); gleis('23', 356, 'W2', '92', V);
weiche('1', 'ost', '22', 'W4', 'W2'); weiche('2', 'west', 'W3', '23', 'W1'); weiche('3', 'ost', 'W2', 'W7', 'W4'); weiche('4', 'west', 'W5', 'W1', 'W3');
weiche('5', 'ost', 'W4', '02', '01', 90); weiche('7', 'ost', 'W3', 'W8', 'W13B', 60); weiche('8', 'west', '03', 'W7', 'W13A', 60);
weiche('18', 'ost', '21', 'W19', 'W12', 60); weiche('12', 'west', 'W13B', 'W18', '3A', 60); weiche('13B', 'west', 'W13A', 'W12', 'W7', 20); weiche('13A', 'ost', 'W13B', 'W14', 'W8', 20);
weiche('14', 'ost', 'W13A', '04', 'W15', 60); weiche('15', 'west', '05', 'W20', 'W14', 60); weiche('19', 'ost', 'W18', 'W20', 'W21', 50); weiche('20', 'ost', 'W19', 'W15', '5A', 60); weiche('21', 'ost', 'W19', '06', '07', 60);
gleis('3A', 100, 'W12', null, V); gleis('5A', 130, null, 'W20', V);
// Bahnhofsgleise
const B = { bahnsteig: true };
gleis('01', 445, 'W54', 'W5', B); gleis('02', 445, 'W55', 'W5', B); gleis('03', 540, 'W70', 'W8', B); gleis('04', 450, 'W68', 'W14'); gleis('05', 405, 'W67', 'W15', B); gleis('06', 430, 'W66', 'W21', B); gleis('07', 400, 'W66', 'W21');
// Westkopf
weiche('54', 'ost', '01', 'W55', '1B', 40); weiche('55', 'west', 'W64', '02', 'W54', 40); weiche('64', 'ost', 'W55', '42', 'W65', 50); weiche('65', 'west', 'W100', 'W70', 'W64', 50);
weiche('66', 'west', 'W67', '06', '07'); weiche('67', 'west', 'W68', '05', 'W66'); weiche('68', 'west', 'W69', '04', 'W67'); weiche('69', 'ost', 'W68', 'W70', 'W101', 60); weiche('70', 'west', 'W65', '03', 'W69', 60);
weiche('100', 'ost', 'W65', '43', 'W101', 50); weiche('101', 'west', 'W102', 'W100', 'W69', 50); weiche('102', 'ost', 'W101', '44', '96', 50); gleis('1B', 120, null, 'W54', V);
gleis('24', 200, '94', '42', V); gleis('42', 800, '24', 'W64', V); gleis('43', 850, 'W224', 'W100', V); gleis('44', 860, 'W224', 'W102', V); weiche('224', 'west', '95', '43', '44', 50);

const signal = (id: string, art: SignalDaten['art'], ort: string, richtung: Richtung) => signale.push({ id: n + id, art, abschnitt: n + ort, richtung });
signal('A', 'einfahr', '91', 'west'); signal('AA', 'einfahr', '92', 'west'); signal('B', 'einfahr', '93', 'west'); signal('F', 'einfahr', '95', 'ost'); signal('FF', 'einfahr', '94', 'ost'); signal('ZR12', 'einfahr', '96', 'ost');
for (let g = 1; g <= 7; g++) { signal('P' + g, 'ausfahr', '0' + g, 'ost'); signal('ZR' + g, 'zwischen', '0' + g, 'west'); }
for (const g of ['42', '43', '44']) { signal('ZU' + g, 'zwischen', g, 'ost'); signal('N' + g, 'ausfahr', g, 'west'); }
halttafeln.push({ id: 'G1821X', abschnitt: '1821', richtung: 'ost' });
// Das regelmäßig für die Ausfahrt benutzte Gleis steht beim Nachbarn zuerst.
const s = (id: string, abschnitt: string, nachbar: string, seite: Richtung, erlaubnisZuBeginn: 'eigen' | 'nachbar', vmax: number, mehr: Partial<StreckenDaten> = {}) => strecken.push({ id: n + id, abschnitt: n + abschnitt, nachbar, seite, vmax, erlaubnisZuBeginn, bahnhof: n, ...mehr });
s('TET', '92', 'Eutingen im Gäu', 'ost', 'eigen', 110, { zusatz: 'Gleis nach Eutingen' }); s('TETG', '91', 'Eutingen im Gäu', 'ost', 'nachbar', 110, { zusatz: 'Gleis aus Eutingen' }); s('TEY', '93', 'Eyach', 'ost', 'nachbar', 90);
s('TSUL', '94', 'Sulz (Neckar)', 'west', 'eigen', 120, { zusatz: 'Gleis nach Sulz' }); s('TSULG', '95', 'Sulz (Neckar)', 'west', 'nachbar', 120, { zusatz: 'Gleis aus Sulz' }); s('ABST', '96', 'Abstellanlage', 'west', 'eigen', 25, { abstell: true });

// ---------- Fahrstraßen: alle Wege von Signal zu Signal aus dem Gleisplan ----------
const A = new Map(abschnitte.map(a => [a.id, a])), W = new Map(weichen.map(w => [w.id, w]));
interface Weg { ziel: string; strecke?: string; weg: string[]; lagen: Record<string, Lage>; minus: number }
function wege(start: SignalDaten, r: Richtung): Weg[] {
  const gefunden: Weg[] = [];
  const geh = (von: string, id: string | null, weg: string[], lagen: Record<string, Lage>) => {
    if (!id) return; const minus = Object.values(lagen).filter(l => l === 'minus').length, w = W.get(id), a = A.get(id);
    if (a) {
      if (a.art === 'strecke') { const q = strecken.find(x => x.abschnitt === id)!; gefunden.push({ ziel: q.id, strecke: q.id, weg, lagen, minus }); return; }
      const z = signale.find(x => x.abschnitt === id && x.richtung === r); if (z) gefunden.push({ ziel: z.id, weg: [...weg, id], lagen, minus }); else geh(id, a[r], [...weg, id], lagen); return;
    }
    if (w!.spitze === r) geh(id, w!.spitzeNach, [...weg, id], { ...lagen, [id]: w!.plus === von ? 'plus' : 'minus' });
    else for (const l of ['plus', 'minus'] as const) geh(id, w![l], [...weg, id], { ...lagen, [id]: l });
  };
  geh(start.abschnitt, A.get(start.abschnitt)![r], [], {});
  // Führen zwei Wege zum selben Ziel, gilt der mit weniger abzweigend befahrenen Weichen.
  const beste = new Map<string, Weg>(); for (const x of gefunden) { const b = beste.get(x.ziel); if (!b || x.minus < b.minus || (x.minus === b.minus && x.weg.length < b.weg.length)) beste.set(x.ziel, x); } return [...beste.values()];
}
/** Signale, die Fahrten aus dem nicht befahrenen Schenkel einer stumpf befahrenen Weiche aufhalten. */
function flanke(weg: string[], lagen: Record<string, Lage>, start: string) {
  const f = new Set<string>();
  for (const id of weg) { const w = W.get(id); if (!w) continue; const a = A.get(w[lagen[id] === 'plus' ? 'minus' : 'plus']), q = a && signale.find(x => x.abschnitt === a.id && x.richtung === w.spitze); if (q && q.id !== start) f.add(q.id); } return [...f];
}
for (const q of signale) for (const x of wege(q, q.richtung)) {
  // Durchrutschweg: die erste Weiche hinter dem Zielsignal.
  const ziel = x.weg.at(-1)!, d = x.strecke ? undefined : W.get(A.get(ziel)![q.richtung]!), dweg = d ? [d.id] : [], dlage: Record<string, Lage> = d ? { [d.id]: d.spitze === q.richtung && d.minus === ziel ? 'minus' : 'plus' } : {};
  fahrstrassen.push({ id: `${q.id}.${x.ziel}`, art: 'zug', start: q.id, ziel: x.ziel, vmax: Math.max(40, x.minus ? 60 : 100), fahrweg: x.weg, durchrutschweg: dweg, lagen: { ...x.lagen, ...dlage }, flankenschutz: flanke(x.weg, x.lagen, q.id), zwischensignale: [], ...(x.strecke ? { strecke: x.strecke } : {}) });
  // Rangieren zum Umsetzen: aus den Gleisen 3 bis 7 über die Rangierhalttafel in Richtung Mühlen.
  if (x.strecke === n + 'TEY') fahrstrassen.push({ id: `${q.id}-G1821X`, art: 'rangier', start: q.id, ziel: 'G1821X', vmax: 25, fahrweg: x.weg, durchrutschweg: [], lagen: x.lagen, flankenschutz: [], zwischensignale: [] });
}
export const annahmen = ['Horb: Signalnamen A, AA, F, FF, P5, P7, ZR2 bis ZR7, ZR12 und N42 bis N44; belegt sind P1, P2, P3, P4, P6, ZR1, ZU42, ZU43, ZU44 und B', 'Horb: Lage der Einfahrsignale und alles westlich davon, die Karte endet kurz vor Weiche 224', 'Horb: Nummern der Freimeldeabschnitte, Durchrutschwege, Flankenschutz, Geschwindigkeiten und Länge der Strecken zu den Nachbarn', 'Horb: welche Gleise einen Bahnsteig haben, aus den Gleisen der Abfahrtstafel geschlossen', 'Horb: Weiche 13 ist eine doppelte Kreuzungsweiche und wird als zwei Weichen 13A und 13B gestellt', 'Horb: Fahrten in die und aus der Abstellanlage, ihre Zugnummern (94… und 95…) und Zeiten', 'Horb: welcher endende Zug als welcher Zug weiterfährt, belegt sind nur die Durchläufe der RB 74', 'Horb: Gleis der endenden Züge; Zug 32514 fährt laut Tafel aus Gleis 5, dort steht zur selben Minute auch Zug 17920, deshalb hier Gleis 6', 'Horb: Länge und Achszahl der Züge', 'Horb: Verkehrstage von IC 2083 wie IC 2085', 'Horb: Nennt die Tafel an einem Feiertag zur selben Minute im selben Gleis zwei Züge, fährt nur einer davon', 'Horb: Nachbar Sulz (Neckar). Ob Sulz ein eigener Stellbereich ist oder auch aus Rottweil gesteuert wird, ist noch offen'];
