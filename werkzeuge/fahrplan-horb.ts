// Echter Fahrplan des Bahnhofs Horb vom 13.12.2026 bis 11.12.2027: Gäubahn (Kursbuchtabelle 740) und RB 74 (Tabelle 774). Kurzfristige Bauarbeiten sind nicht enthalten.
// Abfahrten und Gleise: Abfahrtstafel Horb, Datenstand 04.11.2026 (db.info). Ankünfte und Zeiten in Sulz: Kursbuch der Deutschen Bahn 2027, Stand 21.11.2026 (mein-move.de).
// Das Kursbuch erlaubt die Weiterverarbeitung nur mit Genehmigung. Vor einer Veröffentlichung klären oder auf offene Daten umstellen.
import type { FahrplanEintrag } from '../kern/typen.ts';
import { zuegeHorb } from './fahrplan-rottenburg.ts';

// Verkehrstage: Kürzel, danach Ausnahmen mit + und -. `SS:13.12..28.2` heißt Samstag und Sonntag in diesem Zeitraum, `8.2..12.2` jeder Tag darin.
// A täglich, W Montag bis Freitag, S Samstag und Sonntag, M Montag bis Samstag, jeweils mit den Feiertagen der Tafel. X wie A, V wie W und N wie M, aber nicht in der Bauzeit 16. Mai bis 12. Juni.
const FREI = '24.12,25.12,31.12,1.1,6.1,26.3,29.3,6.5,17.5,27.5,1.11';
const KUERZEL: Record<string, string> = {
  A: '+A', W: `+MF -${FREI}`, S: `+SS +${FREI}`, M: '+MS -25.12,26.12,1.1,6.1,26.3,29.3,1.5,6.5,17.5,27.5,1.11', X: '+A -16.5..12.6', V: `+MF -${FREI} -16.5..12.6`, So: '+SO',
  N: '+MS -25.12,26.12,1.1,6.1,26.3,29.3,1.5,6.5,1.11 -17.5..21.5 -24.5..28.5 -31.5..4.6 -7.6..11.6',
  EIS: '+A:28.12..10.1 +A:15.2..19.3 +3.4,4.4 +A:12.4..18.4', JUN: '+A:13.6..11.12', BAU: '+A -8.2..14.2 -8.3..4.4', G: '+A:13.12..5.3 -8.2..14.2 +A:16.3..19.3 +A:5.4..11.12',
  SZ: '+SS:13.12..28.2 +24.12,25.12,31.12,1.1 -13.2,14.2 +SS:10.4..11.12 +6.5,17.5', WZ: '+MF:14.12..5.3 -24.12,25.12,31.12,1.1 -8.2..12.2 +MF:5.4..10.12 -6.5,17.5',
};

// Fernverkehr und durchfahrende Regionalzüge. Regel; Zug; Gattung; Linie; Start; Ziel; Horb an; Horb ab; Sulz; Gleis. `n` vor der Regel: gilt für den nächsten Tag, weil der Zug nach Mitternacht fährt.
const NACH_SULZ = `
W;22961;MEX;MEX 14;Stuttgart Hbf;Tuttlingen;5:37;5:38;5:49;2
W;17613;MEX;MEX 14;Stuttgart Hbf;Rottweil;6:39;6:40;6:50;2
+MS -25.12,26.12,1.1 -1.3..5.3 -13.3 -16.3..3.4 -6.5,17.5;181;IC;IC;Stuttgart Hbf;Zürich HB;7:03;7:04;7:16;2
+MF:14.12..5.3 -24.12,25.12,31.12,1.1 -11.1..29.1 -8.2..12.2 +MF:5.4..10.12 -6.5,17.5;481;IC;IC;Stuttgart Hbf;Zürich HB;8:03;8:04;8:16;2
S;22963;RE;RE 87;Stuttgart Hbf;Konstanz;8:34;8:35;8:46;2
+A -8.3..4.4;183;IC;IC;Stuttgart Hbf;Zürich HB;9:03;9:04;9:16;2
EIS;2083;IC;IC;Stuttgart Hbf;Singen (Hohentwiel);10:04;10:05;10:16;2
JUN;483;IC;IC;Stuttgart Hbf;Zürich HB;10:03;10:04;10:16;2
+A -8.3..4.4;185;IC;IC;Stuttgart Hbf;Zürich HB;11:03;11:04;11:16;2
EIS;2085;IC;IC;Stuttgart Hbf;Radolfzell;12:03;12:04;12:16;2
JUN;485;IC;IC;Stuttgart Hbf;Zürich HB;12:03;12:04;12:16;2
+A -8.3..4.4;187;IC;IC;Stuttgart Hbf;Zürich HB;13:05;13:06;13:17;2
EIS -17.4,18.4;2087;IC;IC;Stuttgart Hbf;Radolfzell;14:03;14:04;14:16;2
JUN;487;IC;IC;Stuttgart Hbf;Zürich HB;14:03;14:04;14:16;2
+SS +24.12,25.12,31.12,1.1,6.5,17.5 -13.3..4.4;1089;IC;IC;Stuttgart Hbf;Zürich HB;15:03;15:04;15:16;2
+MF:14.12..5.3 -24.12,25.12,31.12,1.1 +MF:5.4..10.12 -6.5,17.5;2383;IC;IC;Stuttgart Hbf;Konstanz;15:03;15:04;15:16;2
+A:28.12..19.3 +3.4,4.4 +A:12.4..18.4;2089;IC;IC;Stuttgart Hbf;Radolfzell;16:04;16:05;16:16;2
JUN;489;IC;IC;Stuttgart Hbf;Zürich HB;16:03;16:04;16:16;2
+A -8.3..4.4;281;IC;IC;Stuttgart Hbf;Zürich HB;17:03;17:04;17:16;2
EIS -17.4,18.4;2081;IC;IC;Stuttgart Hbf;Singen (Hohentwiel);18:03;18:04;18:15;2
JUN;381;IC;IC;Stuttgart Hbf;Zürich HB;18:03;18:04;18:16;2
+A -8.3..4.4;283;IC;IC;Stuttgart Hbf;Zürich HB;19:03;19:04;19:16;2
A;22971;RE;RE 87;Stuttgart Hbf;Singen (Hohentwiel);19:26;19:30;19:46;2
+SO:13.12..7.3 +A:14.12..9.1 +A:1.2..6.2 +A:15.2..6.3 -17.1..31.1 -14.2 +A:3.4..11.12;389;IC;IC;Stuttgart Hbf;Zürich HB;20:03;20:04;20:16;2
+A -14.12 -11.1..17.1 -8.3..4.4;285;IC;IC;Stuttgart Hbf;Zürich HB;21:03;21:04;21:16;2
+A:13.12..7.1 -14.12 +SS:6.2..7.3 +A:1.2..5.2 +A:15.2..26.2 -13.2,14.2 +A:5.4..11.12;2385;IC;IC;Stuttgart Hbf;Konstanz;22:03;22:04;22:16;2
A;17693;MEX;MEX 14;Stuttgart Hbf;Rottweil;23:26;23:27;23:40;2
n+MF:14.12..4.2 -15.12,24.12,25.12,31.12,1.1,20.1,27.1 -18.1..21.1 +MF:16.2..1.3 +MF:6.4..10.12 -17.5;2387;IC;IC;Stuttgart Hbf;Rottweil;0:30;0:31;0:42;2
n+SS +24.12,25.12,31.12,1.1,26.3,29.3,17.5 -16.10..11.12;22975;RE;RE 87;Stuttgart Hbf;Konstanz;0:30;0:31;0:42;2
n+SS:16.10..11.12;22973;RE;RE 87;Stuttgart Hbf;Rottweil;0:30;0:31;0:42;2`;
// Regel; Zug; Gattung; Linie; Start; Ziel; Sulz; Horb an; Horb ab; Gleis
const VON_SULZ = `
+MF -24.12,25.12,31.12,1.1,19.1 -8.2..12.2 -4.3,5.3 -22.3..2.4 -17.5;2388;IC;IC;Rottweil;Stuttgart Hbf;5:29;5:39;5:40;3
S;22962;MEX;MEX 14;Rottweil;Stuttgart Hbf;5:29;5:39;5:40;3
+MF -24.12,25.12,31.12,1.1 -8.2..12.2 -2.3 -22.3..2.4 -6.5,17.5;1184;IC;IC;Singen (Hohentwiel);Stuttgart Hbf;6:29;6:39;6:40;3
S;22964;MEX;MEX 14;Rottweil;Stuttgart Hbf;6:29;6:39;6:40;3
W;17618;MEX;MEX 14;Rottweil;Stuttgart Hbf;6:50;7:00;7:01;3
So;22966;MEX;MEX 14;Rottweil;Stuttgart Hbf;7:45;7:54;7:56;3
+MS:14.12..13.3 -15.12,25.12,26.12,1.1,9.1 -8.2..13.2 -6.3..12.3 +MS:19.4..11.12 -6.5,17.5;2386;IC;IC;Konstanz;Stuttgart Hbf;7:46;7:56;7:57;3
W;17628;MEX;MEX 14;Rottweil;Stuttgart Hbf;8:16;8:26;8:31;3
+A -9.1,10.1 -8.2..14.2 -6.3..2.4;284;IC;IC;Singen (Hohentwiel);Stuttgart Hbf;8:46;8:56;8:57;3
SZ;388;IC;IC;Zürich HB;Stuttgart Hbf;9:46;9:56;9:57;3
WZ +A:16.3..19.3;2384;IC;IC;Konstanz;Stuttgart Hbf;9:46;9:56;9:57;3
W;17638;MEX;MEX 14;Rottweil;Stuttgart Hbf;10:01;10:13;10:31;3
BAU -9.1,10.1;282;IC;IC;Zürich HB;Stuttgart Hbf;10:46;10:56;10:57;3
G;380;IC;IC;Zürich HB;Stuttgart Hbf;11:46;11:56;11:57;3
BAU;280;IC;IC;Zürich HB;Stuttgart Hbf;12:45;12:55;12:56;3
G;488;IC;IC;Zürich HB;Stuttgart Hbf;13:46;13:56;13:57;3
BAU;188;IC;IC;Zürich HB;Stuttgart Hbf;14:46;14:56;14:57;3
G;486;IC;IC;Zürich HB;Stuttgart Hbf;15:46;15:56;15:57;3
BAU;186;IC;IC;Zürich HB;Stuttgart Hbf;16:46;16:56;16:57;3
G;484;IC;IC;Zürich HB;Stuttgart Hbf;17:46;17:56;17:57;3
S;22976;RE;RE 87;Konstanz;Stuttgart Hbf;18:15;18:25;18:26;3
+A -8.2..14.2 -29.3..4.4;184;IC;IC;Zürich HB;Stuttgart Hbf;18:46;18:56;18:57;3
SZ;1082;IC;IC;Zürich HB;Stuttgart Hbf;19:46;19:56;19:57;3
WZ +15.3;2382;IC;IC;Konstanz;Stuttgart Hbf;19:46;19:56;19:57;3
+A -26.1,4.2 -8.2..14.2 -8.3..14.3 -16.3..4.4;182;IC;IC;Zürich HB;Stuttgart Hbf;20:46;20:56;20:57;3
+A:13.12..15.3 -14.12,10.1,26.1 -5.2..9.2 -11.2..14.2 -6.3,7.3,13.3,14.3 +2.4 +A:19.4..11.12;480;IC;IC;Zürich HB;Stuttgart Hbf;21:46;21:56;21:57;3
A;22978;RE;RE 87;Singen (Hohentwiel);Stuttgart Hbf;22:45;22:54;22:56;3`;
// Regel; Zug; Start; Horb an
const MEX_AN = `
nA;17601;Stuttgart Hbf;3:19
S;17603;Stuttgart Hbf;5:13
W;17607;Eutingen im Gäu;5:59
A;17617;Stuttgart Hbf;7:26
W;17623;Stuttgart Hbf;8:51
A;17625;Stuttgart Hbf;9:26
M;17633;Stuttgart Hbf;10:52
A;17635;Stuttgart Hbf;11:26
M;17643;Stuttgart Hbf;12:52
A;17645;Stuttgart Hbf;13:26
M;17653;Stuttgart Hbf;14:52
A;17655;Stuttgart Hbf;15:26
A;17663;Stuttgart Hbf;16:33
M;17665;Stuttgart Hbf;16:52
A;17667;Stuttgart Hbf;17:26
A;17675;Stuttgart Hbf;18:33
M;17677;Stuttgart Hbf;18:52
A;17683;Stuttgart Hbf;20:33
A;17685;Stuttgart Hbf;21:26
A;17691;Stuttgart Hbf;22:33
nA;17699;Stuttgart Hbf;1:33`;
// Regel; Zug; Ziel; Horb ab; Gleis
const MEX_AB = `
n+SS:19.12..15.5 +24.12,25.12,31.12,1.1,6.1,26.3,29.3,6.5 +SS:13.6..11.12 +1.11;17600;Herrenberg;1:46;2
S;17602;Herrenberg;3:46;3
V;17604;Stuttgart Hbf;4:31;1
V;17606;Herrenberg;5:01;1
A;17610;Stuttgart Hbf;5:31;3
V;17614;Stuttgart Hbf;6:18;1
V;17624;Stuttgart Hbf;7:34;1
N;17630;Herrenberg;9:03;1
S -16.5..11.12;17638;Stuttgart Hbf;10:31;1
S -13.12..15.5;17638;Stuttgart Hbf;10:31;3
N;17640;Herrenberg;11:03;1
X;17648;Stuttgart Hbf;12:31;1
N;17650;Herrenberg;13:01;1
X;17658;Stuttgart Hbf;14:31;1
V;17660;Herrenberg;15:02;1
X;17668;Stuttgart Hbf;16:31;1
N;17670;Herrenberg;17:02;1
X;17672;Stuttgart Hbf;18:02;1
X;17680;Stuttgart Hbf;18:31;5
X;17682;Stuttgart Hbf;19:02;1
X;17688;Stuttgart Hbf;20:31;5
A;17690;Stuttgart Hbf;21:22;3
A;17696;Stuttgart Hbf;22:31;3`;
// RB 74 aus Pforzheim. Regel; Zug; Horb an
const RB_AN = `
nS;17963;1:18
W;17903;7:41
W;17905;8:09
S;17907;8:15
W;17911;8:58
A;17915;9:58
A;17917;10:58
A;17919;11:58
A;17923;12:58
A;17927;13:58
A;17931;14:58
A;17935;15:58
A;17939;16:58
A;17943;17:58
A;17947;18:58
W;17949;19:20
A;17951;19:58
A;17955;20:58
A;17957;21:54
A;17959;22:55
A;17961;23:50`;
// RB 74 nach Pforzheim. Regel; Zug; Horb ab; Gleis
const RB_AB = `
W;17900;4:24;5
S;17906;5:46;5
W;17908;6:13;5
W;17910;6:46;5
S;17912;7:05;5
A;17916;8:06;5
A;17920;9:08;5
X;17922;10:08;5
X;17924;11:08;5
W;17926;11:30;3
A;17928;12:08;5
X;17932;13:08;5
A;17936;14:08;5
X;17940;15:08;5
X;17944;16:08;5
X;17948;17:08;5
X;17952;18:08;5
X;17956;19:08;5
S;17958;20:08;5
+MO,FR,SS +23.12,24.12 +30.12..7.1 +9.3..11.3 +25.3,30.3,5.5,6.5,18.5,26.5,27.5,2.11;17960;21:03;5
X;17962;22:06;5`;

const TAG = 86_400_000, plus = (d: Date, n: number) => new Date(+d + n * TAG), BEGINN = 3 * 60 + 30;
/** Lage eines Datums im Fahrplanjahr, das am 13.12. beginnt. */
const platz = (t: string) => { const [d, m] = t.split('.').map(Number) as [number, number]; return (m * 31 + d - 12 * 31 - 13 + 372) % 372; };
const WOCHE: Record<string, (w: number) => boolean> = { A: () => true, MF: w => w > 0 && w < 6, SS: w => w % 6 === 0, MS: w => w > 0, SO: w => w === 0, MO: w => w === 1, FR: w => w === 5 };
function verkehrt(regel: string, tag: Date): boolean {
  const spaeter = regel.startsWith('n'), d = spaeter ? plus(tag, 1) : tag, teile = (spaeter ? regel.slice(1) : regel).split(' ').flatMap(t => /^[+-]/.test(t) ? [t] : KUERZEL[t]!.split(' ')), w = d.getUTCDay(), p = platz(`${d.getUTCDate()}.${d.getUTCMonth() + 1}`); let ja = false;
  for (const t of teile) {
    const trifft = t.slice(1).split(',').some(x => { const [a, b] = x.includes(':') ? x.split(':') as [string, string] : /^\d/.test(x) ? ['A', x] : [x, undefined]; if (!WOCHE[a]!(w)) return false; if (!b) return true; const [von, bis] = b.split('..') as [string, string?]; return p >= platz(von) && p <= platz(bis ?? von); });
    if (trifft) ja = t[0] === '+';
  }
  return ja;
}
/** Zeiten vor Beginn des Betriebstags zählen zum Vortag weiter, 0:30 ist also 24:30. */
const zeit = (t: string) => { const [h, m] = t.split(':').map(Number) as [number, number], x = h * 60 + m; return (x < BEGINN ? x + 1440 : x) * 60; };
const lies = (tafel: string, tag: Date) => tafel.trim().split('\n').map(z => z.split(';')).filter(z => verkehrt(z[0]!, tag)).map(z => z.slice(1));

interface Fahrt { nr: string; gattung: string; linie: string; start: string; ziel: string; von: string; nach: string; an?: number; ab?: number; gleis: string; halt?: FahrplanEintrag['halte']; vorher?: number; nachher?: number; laenge: number; wird?: string }
const LAENGE: Record<string, [number, number, number]> = { IC: [150, 24, 160], MEX: [105, 20, 160], RE: [105, 20, 160], RB: [55, 16, 120], Lr: [0, 0, 60] };
/** Sekunden von der Grenze des Stellbereichs bis zum Halt in Horb. */
export const ZULAUF: Record<string, number> = { '18TETG': 180, '18TSULG': 200, '18TEY': 75, '18ABST': 95 };
const MIN = 60, WENDE = 4 * MIN;

/** Zugfahrten eines Betriebstags in Horb. Der Tag steht in UTC. */
export function fahrplanHorb(tag: Date): FahrplanEintrag[] {
  const F: Fahrt[] = [], neu = (gattung: string, f: Omit<Fahrt, 'gattung' | 'laenge'> & { laenge?: number }) => { const x = { gattung, laenge: LAENGE[gattung]![0], ...f }; F.push(x); return x; };
  for (const [nr, g, linie, start, ziel, an, ab, sulz, gl] of lies(NACH_SULZ, tag) as string[][] as [string, string, string, string, string, string, string, string, string][]) neu(g, { nr, linie, start, ziel, von: '18TETG', nach: '18TSUL', an: zeit(an), ab: zeit(ab), gleis: gl, vorher: zeit(an) - 8 * MIN, nachher: zeit(sulz) });
  for (const [nr, g, linie, start, ziel, sulz, an, ab, gl] of lies(VON_SULZ, tag) as string[][] as [string, string, string, string, string, string, string, string, string][]) neu(g, { nr, linie, start, ziel, von: '18TSULG', nach: '18TET', an: zeit(an), ab: zeit(ab), gleis: gl, vorher: zeit(sulz), nachher: zeit(ab) + 8 * MIN });
  // An einzelnen Feiertagen nennt die Tafel zur selben Minute im selben Gleis einen Fernzug und einen Regionalzug. Dann fährt nur der erste.
  for (let i = F.length - 1; i > 0; i--) if (F.slice(0, i).some(x => x.gleis === F[i]!.gleis && x.von === F[i]!.von && Math.abs(x.an! - F[i]!.an!) <= 2 * MIN)) F.splice(i, 1);
  const enden: Fahrt[] = [], beginnen: Fahrt[] = [];
  for (const [nr, start, an] of lies(MEX_AN, tag) as [string, string, string][]) enden.push(neu('MEX', { nr, linie: 'MEX 14', start, ziel: 'Horb', von: '18TETG', nach: '', an: zeit(an), gleis: '', vorher: zeit(an) - 8 * MIN }));
  for (const [nr, ziel, ab, gl] of lies(MEX_AB, tag) as [string, string, string, string][]) beginnen.push(neu('MEX', { nr, linie: 'MEX 14', start: 'Horb', ziel, von: '', nach: '18TET', ab: zeit(ab), gleis: gl, nachher: zeit(ab) + 8 * MIN }));
  for (const [nr, an] of lies(RB_AN, tag) as [string, string][]) enden.push(neu('RB', { nr, linie: 'RB 74', start: 'Pforzheim Hbf', ziel: 'Horb', von: '18TETG', nach: '', an: zeit(an), gleis: '', vorher: zeit(an) - 9 * MIN }));
  for (const [nr, ab, gl] of lies(RB_AB, tag) as [string, string, string][]) beginnen.push(neu('RB', { nr, linie: 'RB 74', start: 'Horb', ziel: 'Pforzheim Hbf', von: '', nach: '18TET', ab: zeit(ab), gleis: gl, nachher: zeit(ab) + 9 * MIN }));
  for (const z of zuegeHorb(tag)) {
    const halt = [{ gleis: '1893', halt: 'Mühlen', abfahrt: z.mue! }];
    // Die Tafel nennt für 32514 Gleis 5, dort steht zur selben Minute auch 17920. Hier fährt 32514 deshalb aus Gleis 6.
    if (z.west) enden.push(neu('RB', { nr: z.nr, linie: 'RB 74', start: 'Tübingen Hbf', ziel: 'Horb', von: '18TEY', nach: '', an: z.horb!, gleis: '', halt, vorher: z.eya! })); else beginnen.push(neu('RB', { nr: z.nr, linie: 'RB 74', start: 'Horb', ziel: 'Tübingen Hbf', von: '', nach: '18TEY', ab: z.horb!, gleis: z.nr === '3858' ? '3' : z.nr === '32548' ? '5' : '6', halt, nachher: z.eya! }));
  }

  // Endende Züge fahren als nächster passender Zug weiter. Bekannte Durchläufe zuerst, dann bevorzugt dorthin, woher der Zug kam.
  const offen = new Set(enden), DURCH: Record<string, string> = { '17916': '32509', '17922': '32515', '17962': '32543', '32548': '17961' };
  beginnen.sort((a, b) => a.ab! - b.ab!);
  /** Gleis `g` ist von `an` bis `ab` frei, mit etwas Luft für Ein- und Ausfahrt. */
  const frei = (g: string, an: number, ab: number, ...ohne: Fahrt[]) => !F.some(y => !ohne.includes(y) && y.gleis === g && (y.an ?? y.ab! - 5 * MIN) - 3 * MIN < ab && (y.ab ?? (y.wird ? F.find(q => q.nr === y.wird)?.ab : undefined) ?? y.an! + 6 * MIN) + 2 * MIN > an);
  /** Von Eutingen führt kein Weg nach Gleis 6 und 7, aus Mühlen keiner nach Gleis 1 und 2. */
  const erreichbar = (von: string, g: string) => !(von === '18TETG' ? '67' : von === '18TEY' ? '12' : '').includes(g);
  const verbinde = (b: Fahrt, a: Fahrt) => { a.wird = b.nr; a.nach = b.von = '180' + b.gleis; a.gleis = b.gleis; offen.delete(a); };
  for (const b of beginnen) { const a = enden.find(x => x.nr === DURCH[b.nr]); if (a && offen.has(a) && a.an! + WENDE <= b.ab!) verbinde(b, a); }
  for (const gleich of [true, false]) for (const b of beginnen) {
    if (b.von) continue; const aus = b.nach === '18TEY' ? '18TEY' : '18TETG';
    const a = [...offen].filter(x => x.gattung === b.gattung && (!gleich || x.von === aus) && erreichbar(x.von, b.gleis) && x.an! + WENDE <= b.ab! && b.ab! - x.an! <= 40 * MIN && frei(b.gleis, x.an!, b.ab!, x, b)).sort((x, y) => x.an! - y.an!)[0]; if (a) verbinde(b, a);
  }
  // Was übrig bleibt, kommt aus der Abstellanlage oder fährt dorthin.
  for (const b of beginnen) if (!b.von) { b.von = '180' + b.gleis; neu('Lr', { nr: '94' + b.nr.slice(-3), linie: '', start: 'Abstellanlage', ziel: 'Horb', von: '18ABST', nach: b.von, an: b.ab! - 6 * MIN, gleis: b.gleis, laenge: b.laenge, wird: b.nr }); }
  for (const a of [...offen].sort((x, y) => x.an! - y.an!)) {
    const wahl = a.gattung === 'MEX' ? ['1', '5', '2', '3'] : a.von === '18TEY' ? ['6', '5', '3'] : ['5', '1', '3'], g = wahl.find(q => frei(q, a.an!, a.an! + 6 * MIN, a)) ?? wahl[0]!, nr = '95' + a.nr.slice(-3);
    a.gleis = g; a.nach = '180' + g; a.wird = nr; neu('Lr', { nr, linie: '', start: 'Horb', ziel: 'Abstellanlage', von: a.nach, nach: '18ABST', ab: a.an! + 5 * MIN, gleis: g, laenge: a.laenge });
  }

  return F.map((f): FahrplanEintrag => {
    const horb = { gleis: '180' + f.gleis, ...(f.an === undefined ? {} : { ankunft: f.an }), abfahrt: f.ab ?? f.an! }, halte = f.halt ? f.nach === '18TEY' ? [horb, ...f.halt] : [...f.halt, horb] : [horb], [, achsen, vmax] = LAENGE[f.gattung]!, zu = ZULAUF[f.von];
    return {
      nr: f.nr, gattung: f.gattung, ...(f.linie ? { linie: f.linie } : {}), start: f.start, ziel: f.ziel, von: f.von, nach: f.nach, gleis: halte[0]!.gleis, nachbarzeiten: true,
      ...(f.vorher === undefined ? {} : { startzeit: f.vorher }), ...(f.nachher === undefined ? {} : { zielzeit: f.nachher }),
      einbruch: zu === undefined ? f.ab! : (f.halt ? f.halt[0]!.abfahrt : f.an!) - zu, abfahrt: halte[0]!.abfahrt, laenge: f.laenge, achsen: achsen || (f.laenge > 60 ? 20 : 16), vmax, halte, ...(f.wird ? { wird: f.wird } : {}),
    };
  }).sort((a, b) => a.einbruch - b.einbruch);
}
