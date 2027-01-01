// Echter Fahrplan der Kursbuchstrecke 774 (RB 74) vom 13.12.2026 bis 11.12.2027. Kurzfristige Bauarbeiten sind nicht enthalten.
// Zeiten und Zugnummern: Kursbuch der Deutschen Bahn 2027, Tabelle 774, Stand 21.11.2026 (mein-move.de).
// Gleise: Abfahrtstafeln Rottenburg, Bieringen und Eyach, Datenstand 14.12.2026 (bahnhof.de).
// Durchgehende Züge nach Stuttgart und Pforzheim und die früheren Zeiten bis 29.1.: Abfahrtstafeln Tübingen und Stuttgart, Datenstand 14.12.2026.
// Das Kursbuch erlaubt die Weiterverarbeitung nur mit Genehmigung. Vor einer Veröffentlichung klären oder auf offene Daten umstellen.
import type { FahrplanEintrag } from '../kern/typen.ts';

// Verkehrstage am Anfang jeder Zeile, Feiertage und Ausnahmen laut Kursbuch:
// A täglich, W Montag bis Freitag, S Samstag und Sonntag, O Sonntag, M Montag bis Samstag, m/z wie M mit und ohne Halt in Bad Niedernau,
// V/X wie W bis und ab dem Zeitenwechsel am 30. Januar, w/s wie W/S mit anderen Feiertagen, NW/NS/NL nach dem nächsten Tag, weil diese Züge um Mitternacht fahren.
// Dann Nr, Tübingen ab, Kiebingen, Rottenburg an, Rottenburg ab, Bad Niedernau, Bieringen, Eyach, Mühlen, Horb an, Gleis in Rottenburg, Bieringen, Eyach
const NACH_HORB = `
W 3851 5:05 5:12 5:16 5:20 5:24 5:27 5:32 5:37 5:41 1 2 2
W 32551 5:16 – 5:29 – – – – – – – – –
A 32553 5:49 5:55 5:58 – – – – – – – – –
W 32503 5:56 – 6:04 6:07 6:11 6:14 6:25 6:30 6:34 2 2 2
S 32505 6:20 6:26 6:29 6:30 6:34 6:37 6:43 6:48 6:51 2 2 1
W 32507 6:29 6:35 6:38 6:40 6:44 6:47 6:52 6:57 7:01 1 2 1
S 32549 6:48 6:54 6:57 – – – – – – – – –
V 3853 6:50 6:56 7:00 – – – – – – – – –
X 3853 6:52 6:58 7:02 – – – – – – – – –
S 32509 7:20 7:26 7:29 7:32 7:35 7:39 7:44 7:49 7:52 2 2 1
W 32511 7:27 7:33 7:36 7:39 7:42 7:46 7:51 7:56 7:59 2 2 2
S 32557 7:48 7:54 7:57 – – – – – – – – –
V 3855 7:47 7:53 7:56 – – – – – – – – –
X 3855 7:48 7:54 7:58 – – – – – – – – –
A 32513 8:19 8:25 8:28 8:32 8:35 8:39 8:44 8:49 8:52 2 2 1
A 32559 8:48 8:54 8:57 – – – – – – – – –
A 32515 9:19 9:25 9:28 9:32 – 9:40 9:45 9:50 9:53 2 2 2
A 32561 9:48 9:54 9:57 – – – – – – – – –
A 32517 10:19 10:25 10:28 10:32 10:35 10:39 10:44 10:49 10:52 1 2 1
A 32563 10:48 10:54 10:57 – – – – – – – – –
S 32519 11:19 11:25 11:28 11:32 – 11:39 11:44 11:49 11:52 1 2 2
W 3857 11:19 11:25 11:28 11:32 – 11:39 11:44 11:49 11:53 1 2 2
A 32591 11:48 11:54 11:57 – – – – – – – – –
A 32521 12:19 12:25 12:28 12:32 12:35 12:39 12:44 12:49 12:52 2 2 2
A 32567 12:48 12:54 12:57 – – – – – – – – –
W 3859 13:02 – 13:14 – – – – – – – – –
S 32523 13:19 13:25 13:28 13:32 – 13:39 13:44 13:49 13:52 2 2 1
W 32525 13:19 13:28 13:31 13:32 – 13:39 13:44 13:49 13:52 2 2 2
A 32571 13:48 13:54 13:57 – – – – – – – – –
A 32527 14:19 14:25 14:28 14:32 14:35 14:39 14:44 14:49 14:52 1 2 2
A 32573 14:48 14:54 14:57 – – – – – – – – –
A 32529 15:19 15:25 15:28 15:32 – 15:39 15:44 15:49 15:52 1 2 2
A 32575 15:48 15:54 15:57 – – – – – – – – –
A 32531 16:19 16:25 16:28 16:32 16:35 16:39 16:44 16:49 16:52 1 2 2
A 32577 16:48 16:54 16:57 – – – – – – – – –
W 3861 17:02 – 17:14 – – – – – – – – –
W 32535 17:18 17:29 17:32 17:34 – 17:41 17:46 17:51 17:54 1 1 2
S 32565 17:19 17:25 17:28 17:32 – 17:39 17:44 17:49 17:52 1 1 2
S 32581 17:48 17:54 17:57 – – – – – – – – –
V 3863 17:46 17:52 17:55 – – – – – – – – –
X 3863 17:48 17:54 17:57 – – – – – – – – –
A 32537 18:19 18:25 18:28 18:32 18:35 18:39 18:44 18:49 18:52 1 2 2
A 32583 18:48 18:54 18:57 – – – – – – – – –
M 32539 19:19 19:25 19:28 19:32 19:35 19:39 19:44 19:49 19:52 1 1 2
O 3865 19:19 19:25 19:28 19:32 – 19:39 19:44 19:49 19:52 1 2 2
A 32585 19:48 19:54 19:57 – – – – – – – – –
S 32541 20:19 20:25 20:28 20:32 20:35 20:39 20:44 20:49 20:52 1 1 2
W 3867 20:19 20:25 20:28 20:32 20:35 20:39 20:44 20:49 20:52 1 2 2
A 32587 20:48 20:54 20:57 – – – – – – – – –
A 32543 21:19 21:25 21:28 21:32 – 21:39 21:44 21:49 21:52 1 2 2
A 32545 22:19 22:25 22:28 22:32 22:35 22:39 22:44 22:49 22:52 1 2 2
NS 32547 23:48 23:54 23:57 23:58 0:01 0:10 0:15 0:20 0:23 1 2 2
NW 32547 23:48 23:54 23:57 – – – – – – – – –
NS 32589 0:48 0:54 0:57 – – – – – – – – –`;
// Dann Nr, Horb ab, Mühlen, Eyach, Bieringen, Bad Niedernau, Rottenburg an, Rottenburg ab, Kiebingen, Tübingen an, Gleis in Rottenburg, Bieringen, Eyach
const NACH_TUEBINGEN = `
A 32500 4:54 4:58 5:03 5:09 5:12 5:16 5:17 5:20 5:27 2 2 1
W 32550 – – – – – – 5:34 5:37 5:44 1 – –
A 32552 – – – – – – 6:05 6:08 6:15 1 – –
W 3852 6:14 6:18 6:24 6:29 6:33 6:37 6:40 6:44 6:49 2 2 2
S 32554 – – – – – – 7:03 7:06 7:13 2 – –
W 3854 – – – – – – 7:06 7:10 7:17 1 – –
W 32506 6:41 6:45 6:58 7:03 7:07 7:11 7:13 – 7:21 2 2 1
S 32508 7:08 7:12 7:17 7:22 7:25 7:29 7:30 7:33 7:40 2 2 2
W 32510 7:16 7:20 7:25 7:30 7:33 7:37 7:38 7:41 7:47 2 2 1
S 32558 – – – – – – 8:03 8:06 8:13 1 – –
W 3856 – – – – – – 8:03 8:06 8:14 1 – –
A 32512 8:08 8:12 8:17 8:22 – 8:29 8:30 8:33 8:40 2 2 2
A 32560 – – – – – – 9:03 9:06 9:13 1 – –
A 32514 9:08 9:12 9:17 9:22 9:25 9:29 9:30 9:33 9:40 2 2 1
A 32562 – – – – – – 10:03 10:06 10:13 1 – –
A 32516 10:08 10:12 10:17 10:22 – 10:29 10:30 10:33 10:40 2 2 2
A 32564 – – – – – – 11:03 11:06 11:13 1 – –
A 32518 11:08 11:12 11:17 11:22 11:25 11:29 11:30 11:33 11:40 2 2 1
A 32566 – – – – – – 12:03 12:06 12:13 1 – –
S 32520 12:08 12:12 12:17 12:22 – 12:29 12:30 12:33 12:40 2 2 2
W 3858 12:09 12:12 12:17 12:22 – 12:29 12:30 12:33 12:40 1 2 2
A 32568 – – – – – – 13:03 13:06 13:13 1 – –
W 3860 – – – – – – 13:20 – 13:28 1 – –
s 32522 13:08 13:12 13:17 13:22 13:25 13:29 13:30 13:33 13:40 2 2 1
w 32522 13:08 13:12 13:17 13:22 13:25 13:29 13:33 13:36 13:43 2 2 1
A 32572 – – – – – – 14:03 14:06 14:13 1 – –
A 32526 14:08 14:12 14:17 14:22 – 14:29 14:30 14:33 14:40 2 2 1
A 32574 – – – – – – 15:03 15:06 15:13 1 – –
A 32528 15:08 15:12 15:17 15:22 15:25 15:29 15:30 15:33 15:40 2 2 2
A 32576 – – – – – – 16:03 16:06 16:13 1 – –
A 32530 16:08 16:12 16:17 16:22 – 16:29 16:30 16:33 16:40 2 2 1
A 32578 – – – – – – 17:03 17:06 17:13 1 – –
W 3862 – – – – – – 17:20 – 17:28 1 – –
s 32532 17:08 17:12 17:17 17:22 17:25 17:29 17:30 17:33 17:40 1 2 2
w 32532 17:08 17:12 17:17 17:22 17:25 17:29 17:33 17:36 17:43 1 2 2
W 3864 – – – – – – 18:01 18:05 18:14 2 – –
S 32582 – – – – – – 18:03 18:06 18:13 1 – –
A 32536 18:08 18:12 18:17 18:22 – 18:29 18:30 18:33 18:40 1 2 2
A 32584 – – – – – – 19:03 19:06 19:13 1 – –
A 32538 19:08 19:12 19:17 19:22 19:25 19:29 19:30 19:33 19:40 1 2 2
A 32586 – – – – – – 20:03 20:06 20:13 1 – –
O 3866 20:08 20:12 20:17 20:22 – 20:29 20:30 20:33 20:41 1 2 2
m 32540 20:08 20:12 20:17 20:22 20:25 20:29 20:30 20:33 20:40 1 2 2
z 32540 20:08 20:12 20:17 20:22 – 20:29 20:30 20:33 20:40 1 2 2
A 32588 – – – – – – 21:03 21:06 21:13 1 – –
S 32542 21:08 21:12 21:17 21:22 21:25 21:29 21:30 21:33 21:40 1 2 2
W 3868 21:08 21:12 21:17 21:22 21:25 21:29 21:30 21:33 21:41 2 2 2
A 32544 22:08 22:12 22:17 22:22 – 22:29 22:30 22:33 22:40 1 2 2
A 32546 23:08 23:12 23:17 23:22 23:25 23:29 23:30 23:33 23:40 1 2 2
NW 32590 – – – – – – 0:03 0:06 0:13 1 – –
NL 32548 23:55 23:59 0:04 0:09 0:12 0:16 0:17 0:20 0:27 1 1 2
NS 32592 – – – – – – 1:03 1:06 1:14 1 – –`;

const TAG = 86_400_000, plus = (d: Date, n: number) => new Date(+d + n * TAG), md = (d: Date) => `${d.getUTCDate()}.${d.getUTCMonth() + 1}`;
const FREI = ['24.12', '25.12', '31.12', '1.1', '6.1', '26.3', '29.3', '6.5', '17.5', '27.5', '1.11'], SONNTAG = ['25.12', '26.12', '1.1', '6.1', '26.3', '29.3', '1.5', '6.5', '17.5', '27.5', '1.11'];
const we = (d: Date) => d.getUTCDay() % 6 === 0, frei = (d: Date) => we(d) || FREI.includes(md(d)), sonntag = (d: Date) => d.getUTCDay() === 0 || SONNTAG.includes(md(d)), ohneBad = (d: Date) => ['24.12', '31.12', '2.1', '9.12'].includes(md(d)), frei2 = (d: Date) => frei(d) && (we(d) || !['6.1', '27.5', '1.11'].includes(md(d)));
const JANUAR = Date.UTC(2027, 0, 29);
const REGEL: Record<string, (d: Date) => boolean> = {
  A: () => true, W: d => !frei(d), S: frei, O: sonntag, M: d => !sonntag(d), m: d => !sonntag(d) && !ohneBad(d), z: d => !sonntag(d) && ohneBad(d), w: d => !frei2(d), s: frei2,
  V: d => !frei(d) && +d <= JANUAR, X: d => !frei(d) && +d > JANUAR,
  NW: d => !frei(plus(d, 1)), NS: d => frei(plus(d, 1)), NL: d => frei(plus(d, 1)) && !['2.1', '2.5'].includes(md(plus(d, 1))),
};

// Züge, die über Tübingen oder Horb hinaus fahren: erster oder letzter Bahnhof, Zeit dort, Verkehrstage des langen Laufs.
const HERKUNFT: Record<string, [string, string, (d: Date) => boolean]> = { 3859: ['Stuttgart Hbf', '12:07', d => d.getUTCDay() === 5], 3861: ['Stuttgart Hbf', '16:07', () => true] };
const ENDZIEL: Record<string, [string, string, (d: Date) => boolean]> = { 3852: ['Stuttgart Hbf', '7:53', () => true], 32509: ['Pforzheim Hbf', '9:23', () => true], 32515: ['Pforzheim Hbf', '11:23', d => !frei(d)], 32543: ['Pforzheim Hbf', '23:23', () => true] };

interface Fahrt { nr: string; west: boolean; tue: number | null; kie: number | null; an: number | null; ab: number | null; bad: number | null; bie: number | null; eya: number | null; mue: number | null; horb: number | null; gleis: { rot: string; bie: string; eya: string } }
/** Zeiten nach Mitternacht zählen zum Vortag weiter, 0:03 ist also 24:03. */
const zeit = (t: string) => { if (t === '–') return null; const [h, m] = t.split(':').map(Number) as [number, number]; return ((h < 4 ? h + 24 : h) * 60 + m) * 60; };
const lies = (tafel: string, west: boolean, tag: Date) => tafel.trim().split('\n').map(z => z.split(' ')).filter(z => REGEL[z[0]!]!(tag)).map((z): Fahrt => {
  const s = z.slice(1), q = s.slice(1, 10).map(zeit) as (number | null)[], [tue, kie, an, ab, bad, bie, eya, mue, horb] = (west ? q : [q[8], q[7], q[5], q[6], q[4], q[3], q[2], q[1], q[0]]) as (number | null)[];
  return { nr: s[0]!, west, tue: tue!, kie: kie!, an: an!, ab: ab!, bad: bad!, bie: bie!, eya: eya!, mue: mue!, horb: horb!, gleis: { rot: s[10]!, bie: s[11]!, eya: s[12]! } };
});

/** Zugfahrten eines Betriebstags für den Stellbereich Kilchberg, Rottenburg, Bieringen und Eyach. Der Tag steht in UTC. */
export function fahrplanRottenburg(tag: Date): FahrplanEintrag[] {
  const W = lies(NACH_HORB, true, tag), O = lies(NACH_TUEBINGEN, false, tag), plan: FahrplanEintrag[] = [];
  // Züge, die in Rottenburg enden, fahren als nächster dort beginnender Zug zurück.
  const wird = new Map<Fahrt, Fahrt>(), offen = O.filter(o => o.horb === null);
  for (const w of W) if (w.ab === null) { const o = offen.find(x => x.ab! > w.an! && ![...wird.values()].includes(x))!; wird.set(w, o); w.gleis.rot = o.gleis.rot; }
  // Zwei Züge, die sich kreuzen, brauchen verschiedene Gleise. Nennen die Tafeln dasselbe, bekommt der Zug nach Horb Gleis 1, der andere Gleis 2.
  const kilchberg = new Set<Fahrt>();
  for (const w of W) for (const o of O) {
    if (w.ab !== null && o.an !== null && w.an! <= o.ab! && o.an <= w.ab && w.gleis.rot === o.gleis.rot) { w.gleis.rot = '1'; o.gleis.rot = '2'; }
    if (w.ab !== null && o.an !== null && w.bie! < o.bie! && w.horb! > o.horb! && w.gleis.eya === o.gleis.eya) { w.gleis.eya = '1'; o.gleis.eya = '2'; }
    if (w.an! > o.ab! && w.tue! < o.tue!) kilchberg.add(w);
  }
  const lauf = (t: typeof HERKUNFT, nr: string) => { const x = t[nr]; return x?.[2](tag) ? { ort: x[0], zeit: zeit(x[1])! } : undefined; };
  for (const z of [...W, ...O]) {
    const ganz = z.horb !== null, rot = '20' + z.gleis.rot, halte: NonNullable<FahrplanEintrag['halte']> = [];
    const kie = () => { if (z.kie !== null) halte.push({ gleis: '191', halt: 'Kiebingen', abfahrt: z.kie }); }, bad = () => { if (z.bad !== null) halte.push({ gleis: '291', halt: 'Bad Niedernau', abfahrt: z.bad }); };
    const mue = () => { if (z.mue !== null) halte.push({ gleis: '591', halt: 'Mühlen', abfahrt: z.mue }); };
    const bie = { gleis: '40' + z.gleis.bie, abfahrt: z.bie! }, eya = { gleis: '50' + z.gleis.eya, abfahrt: z.eya! };
    if (z.west) { kie(); halte.push({ gleis: rot, ankunft: z.an!, abfahrt: z.ab ?? z.an! }); if (ganz) { bad(); halte.push(bie, eya); mue(); } }
    else { if (ganz) { mue(); halte.push(eya, bie); bad(); } halte.push({ gleis: rot, ...(z.an === null ? {} : { ankunft: z.an }), abfahrt: z.ab! }); kie(); }
    const folge = wird.get(z)?.nr, herkunft = lauf(HERKUNFT, z.nr), endziel = lauf(ENDZIEL, z.nr);
    plan.push({
      nr: z.nr, gattung: 'RB', linie: 'RB 74', start: z.west ? 'Tübingen Hbf' : ganz ? 'Horb' : 'Rottenburg (Neckar)', ziel: z.west ? ganz ? 'Horb' : 'Rottenburg (Neckar)' : 'Tübingen Hbf',
      von: z.west ? '1TT' : ganz ? '5TH' : rot, nach: z.west ? ganz ? '5TH' : rot : '1TT', gleis: halte[0]!.gleis,
      startzeit: z.west ? z.tue! : ganz ? z.horb! : z.ab!, zielzeit: z.west ? ganz ? z.horb! : z.an! : z.tue!,
      einbruch: z.west ? z.tue! + 90 : ganz ? z.horb! + 60 : z.ab!, abfahrt: halte[0]!.abfahrt, laenge: 55, achsen: 16, vmax: 120, halte,
      durchfahrten: [{ gleis: kilchberg.has(z) ? '101' : '102', zeit: z.west ? (z.kie ?? z.an! - 180) - 120 : (z.kie ?? z.ab! + 180) + 120 }], ...(folge ? { wird: folge } : {}), ...(herkunft ? { herkunft } : {}), ...(endziel ? { endziel } : {}),
    });
  }
  return plan.sort((a, b) => a.einbruch - b.einbruch);
}

/** Alle Betriebstage des Fahrplanjahrs. Gleiche Züge und gleiche Tage stehen nur einmal darin. */
export function fahrplanjahr() {
  const zuege: FahrplanEintrag[] = [], plaene: number[][] = [], kalender: Record<string, number> = {}, zugNr = new Map<string, number>(), planNr = new Map<string, number>();
  for (let d = new Date('2026-12-13T00:00Z'); d <= new Date('2027-12-11T00:00Z'); d = plus(d, 1)) {
    const plan = fahrplanRottenburg(d).map(x => { const k = JSON.stringify(x); if (!zugNr.has(k)) { zugNr.set(k, zuege.length); zuege.push(x); } return zugNr.get(k)!; }), k = plan.join();
    if (!planNr.has(k)) { planNr.set(k, plaene.length); plaene.push(plan); } kalender[d.toISOString().slice(0, 10)] = planNr.get(k)!;
  }
  return { zuege, plaene, kalender };
}
