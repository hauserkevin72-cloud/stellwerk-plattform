// Echter Fahrplan der Kursbuchstrecke 774 (RB 74) für Montag bis Donnerstag, gültig ab 13.12.2026.
// Zeiten und Zugnummern: Kursbuch der Deutschen Bahn 2027, Tabelle 774, Stand 21.11.2026 (mein-move.de).
// Gleise: Abfahrtstafeln Rottenburg, Bieringen und Eyach, Datenstand 14.12.2026 (bahnhof.de).
// Das Kursbuch erlaubt die Weiterverarbeitung nur mit Genehmigung. Vor einer Veröffentlichung klären oder auf offene Daten umstellen.
import type { FahrplanEintrag } from '../kern/typen.ts';

// Nr, Tübingen ab, Kiebingen, Rottenburg an, Rottenburg ab, Bad Niedernau, Bieringen, Eyach, Mühlen, Horb an, Gleis in Rottenburg, Bieringen, Eyach
const NACH_HORB = `
3851 5:05 5:12 5:16 5:20 5:24 5:27 5:32 5:37 5:41 1 2 2
32551 5:16 – 5:29 – – – – – – – – –
32553 5:49 5:55 5:58 – – – – – – – – –
32503 5:56 – 6:04 6:07 6:11 6:14 6:25 6:30 6:34 2 2 2
32507 6:29 6:35 6:38 6:40 6:44 6:47 6:52 6:57 7:01 1 2 1
3853 6:52 6:58 7:02 – – – – – – – – –
32511 7:27 7:33 7:36 7:39 7:42 7:46 7:51 7:56 7:59 2 2 2
3855 7:48 7:54 7:58 – – – – – – – – –
32513 8:19 8:25 8:28 8:32 8:35 8:39 8:44 8:49 8:52 2 2 1
32559 8:48 8:54 8:57 – – – – – – – – –
32515 9:19 9:25 9:28 9:32 – 9:40 9:45 9:50 9:53 2 2 2
32561 9:48 9:54 9:57 – – – – – – – – –
32517 10:19 10:25 10:28 10:32 10:35 10:39 10:44 10:49 10:52 1 2 1
32563 10:48 10:54 10:57 – – – – – – – – –
3857 11:19 11:25 11:28 11:32 – 11:39 11:44 11:49 11:53 1 2 2
32591 11:48 11:54 11:57 – – – – – – – – –
32521 12:19 12:25 12:28 12:32 12:35 12:39 12:44 12:49 12:52 2 2 2
32567 12:48 12:54 12:57 – – – – – – – – –
3859 13:02 – 13:14 – – – – – – – – –
32525 13:19 13:28 13:31 13:32 – 13:39 13:44 13:49 13:52 2 2 2
32571 13:48 13:54 13:57 – – – – – – – – –
32527 14:19 14:25 14:28 14:32 14:35 14:39 14:44 14:49 14:52 1 2 2
32573 14:48 14:54 14:57 – – – – – – – – –
32529 15:19 15:25 15:28 15:32 – 15:39 15:44 15:49 15:52 1 2 2
32575 15:48 15:54 15:57 – – – – – – – – –
32531 16:19 16:25 16:28 16:32 16:35 16:39 16:44 16:49 16:52 1 2 2
32577 16:48 16:54 16:57 – – – – – – – – –
3861 17:02 – 17:14 – – – – – – – – –
32535 17:18 17:29 17:32 17:34 – 17:41 17:46 17:51 17:54 1 1 2
3863 17:48 17:54 17:57 – – – – – – – – –
32537 18:19 18:25 18:28 18:32 18:35 18:39 18:44 18:49 18:52 1 2 2
32583 18:48 18:54 18:57 – – – – – – – – –
32539 19:19 19:25 19:28 19:32 19:35 19:39 19:44 19:49 19:52 1 1 2
32585 19:48 19:54 19:57 – – – – – – – – –
3867 20:19 20:25 20:28 20:32 20:35 20:39 20:44 20:49 20:52 1 2 2
32587 20:48 20:54 20:57 – – – – – – – – –
32543 21:19 21:25 21:28 21:32 – 21:39 21:44 21:49 21:52 1 2 2
32545 22:19 22:25 22:28 22:32 22:35 22:39 22:44 22:49 22:52 1 2 2
32547 23:48 23:54 23:57 – – – – – – 1 2 2`;
// Nr, Horb ab, Mühlen, Eyach, Bieringen, Bad Niedernau, Rottenburg an, Rottenburg ab, Kiebingen, Tübingen an, Gleis in Rottenburg, Bieringen, Eyach
const NACH_TUEBINGEN = `
32500 4:54 4:58 5:03 5:09 5:12 5:16 5:17 5:20 5:27 2 2 1
32550 – – – – – – 5:34 5:37 5:44 1 – –
32552 – – – – – – 6:05 6:08 6:15 1 – –
3852 6:14 6:18 6:24 6:29 6:33 6:37 6:40 6:44 6:49 2 2 2
3854 – – – – – – 7:06 7:10 7:17 1 – –
32506 6:41 6:45 6:58 7:03 7:07 7:11 7:13 – 7:21 2 2 1
32510 7:16 7:20 7:25 7:30 7:33 7:37 7:38 7:41 7:47 2 2 1
3856 – – – – – – 8:03 8:06 8:14 1 – –
32512 8:08 8:12 8:17 8:22 – 8:29 8:30 8:33 8:40 2 2 2
32560 – – – – – – 9:03 9:06 9:13 1 – –
32514 9:08 9:12 9:17 9:22 9:25 9:29 9:30 9:33 9:40 2 2 1
32562 – – – – – – 10:03 10:06 10:13 1 – –
32516 10:08 10:12 10:17 10:22 – 10:29 10:30 10:33 10:40 2 2 2
32564 – – – – – – 11:03 11:06 11:13 1 – –
32518 11:08 11:12 11:17 11:22 11:25 11:29 11:30 11:33 11:40 2 2 1
32566 – – – – – – 12:03 12:06 12:13 1 – –
3858 12:09 12:12 12:17 12:22 – 12:29 12:30 12:33 12:40 1 2 2
32568 – – – – – – 13:03 13:06 13:13 1 – –
3860 – – – – – – 13:20 – 13:28 1 – –
32522 13:08 13:12 13:17 13:22 13:25 13:29 13:33 13:36 13:43 2 2 1
32572 – – – – – – 14:03 14:06 14:13 1 – –
32526 14:08 14:12 14:17 14:22 – 14:29 14:30 14:33 14:40 2 2 1
32574 – – – – – – 15:03 15:06 15:13 1 – –
32528 15:08 15:12 15:17 15:22 15:25 15:29 15:30 15:33 15:40 2 2 2
32576 – – – – – – 16:03 16:06 16:13 1 – –
32530 16:08 16:12 16:17 16:22 – 16:29 16:30 16:33 16:40 2 2 1
32578 – – – – – – 17:03 17:06 17:13 1 – –
3862 – – – – – – 17:20 – 17:28 1 – –
32532 17:08 17:12 17:17 17:22 17:25 17:29 17:33 17:36 17:43 1 2 2
3864 – – – – – – 18:01 18:05 18:14 2 – –
32536 18:08 18:12 18:17 18:22 – 18:29 18:30 18:33 18:40 1 2 2
32584 – – – – – – 19:03 19:06 19:13 1 – –
32538 19:08 19:12 19:17 19:22 19:25 19:29 19:30 19:33 19:40 1 2 2
32586 – – – – – – 20:03 20:06 20:13 1 – –
32540 20:08 20:12 20:17 20:22 20:25 20:29 20:30 20:33 20:40 1 2 2
32588 – – – – – – 21:03 21:06 21:13 1 – –
3868 21:08 21:12 21:17 21:22 21:25 21:29 21:30 21:33 21:41 2 2 2
32544 22:08 22:12 22:17 22:22 – 22:29 22:30 22:33 22:40 1 2 2
32546 23:08 23:12 23:17 23:22 23:25 23:29 23:30 23:33 23:40 1 2 2
32590 – – – – – – 0:03 0:06 0:13 1 – –`;

interface Fahrt { nr: string; west: boolean; tue: number | null; kie: number | null; an: number | null; ab: number | null; bad: number | null; bie: number | null; eya: number | null; mue: number | null; horb: number | null; gleis: { rot: string; bie: string; eya: string } }
/** Zeiten nach Mitternacht zählen zum Vortag weiter, 0:03 ist also 24:03. */
const zeit = (t: string) => { if (t === '–') return null; const [h, m] = t.split(':').map(Number) as [number, number]; return ((h < 4 ? h + 24 : h) * 60 + m) * 60; };
const lies = (tafel: string, west: boolean) => tafel.trim().split('\n').map((z): Fahrt => {
  const s = z.split(' '), q = s.slice(1, 10).map(zeit) as (number | null)[], [tue, kie, an, ab, bad, bie, eya, mue, horb] = (west ? q : [q[8], q[7], q[5], q[6], q[4], q[3], q[2], q[1], q[0]]) as (number | null)[];
  return { nr: s[0]!, west, tue: tue!, kie: kie!, an: an!, ab: ab!, bad: bad!, bie: bie!, eya: eya!, mue: mue!, horb: horb!, gleis: { rot: s[10]!, bie: s[11]!, eya: s[12]! } };
});

/** Baut die Zugfahrten für den Stellbereich Kilchberg, Rottenburg, Bieringen und Eyach. */
export function fahrplanRottenburg(): FahrplanEintrag[] {
  const W = lies(NACH_HORB, true), O = lies(NACH_TUEBINGEN, false), plan: FahrplanEintrag[] = [];
  // Züge, die in Rottenburg enden, fahren als nächster dort beginnender Zug zurück.
  const wird = new Map<Fahrt, Fahrt>(), frei = O.filter(o => o.horb === null);
  for (const w of W) if (w.ab === null) { const o = frei.find(x => x.ab! > w.an! && ![...wird.values()].includes(x))!; wird.set(w, o); w.gleis.rot = o.gleis.rot; }
  // Zwei Züge, die sich kreuzen, brauchen verschiedene Gleise. Nennen die Tafeln dasselbe, bekommt der Zug nach Horb Gleis 1, der andere Gleis 2.
  const kilchberg = new Set<Fahrt>();
  for (const w of W) for (const o of O) {
    if (w.ab !== null && o.an !== null && w.an! <= o.ab! && o.an <= w.ab && w.gleis.rot === o.gleis.rot) { w.gleis.rot = '1'; o.gleis.rot = '2'; }
    if (w.ab !== null && o.an !== null && w.bie! < o.bie! && w.horb! > o.horb! && w.gleis.eya === o.gleis.eya) { w.gleis.eya = '1'; o.gleis.eya = '2'; }
    if (w.an! > o.ab! && w.tue! < o.tue!) kilchberg.add(w);
  }
  for (const z of [...W, ...O]) {
    const ganz = z.horb !== null, rot = '20' + z.gleis.rot, halte: NonNullable<FahrplanEintrag['halte']> = [];
    const kie = () => { if (z.kie !== null) halte.push({ gleis: '191', halt: 'Kiebingen', abfahrt: z.kie }); }, bad = () => { if (z.bad !== null) halte.push({ gleis: '291', halt: 'Bad Niedernau', abfahrt: z.bad }); };
    const bie = { gleis: '40' + z.gleis.bie, abfahrt: z.bie! }, eya = { gleis: '50' + z.gleis.eya, abfahrt: z.eya! };
    if (z.west) { kie(); halte.push({ gleis: rot, ankunft: z.an!, abfahrt: z.ab ?? z.an! }); if (ganz) { bad(); halte.push(bie, eya); } }
    else { if (ganz) { halte.push(eya, bie); bad(); } halte.push({ gleis: rot, ...(z.an === null ? {} : { ankunft: z.an }), abfahrt: z.ab! }); kie(); }
    const folge = wird.get(z)?.nr;
    plan.push({
      nr: z.nr, gattung: 'RB', linie: 'RB 74', start: z.west ? 'Tübingen Hbf' : ganz ? 'Horb' : 'Rottenburg (Neckar)', ziel: z.west ? ganz ? 'Horb' : 'Rottenburg (Neckar)' : 'Tübingen Hbf',
      von: z.west ? '1TT' : ganz ? '5TH' : rot, nach: z.west ? ganz ? '5TH' : rot : '1TT', gleis: halte[0]!.gleis,
      startzeit: z.west ? z.tue! : ganz ? z.horb! : z.ab!, zielzeit: z.west ? ganz ? z.horb! : z.an! : z.tue!,
      einbruch: z.west ? z.tue! + 90 : ganz ? z.mue! : z.ab!, abfahrt: halte[0]!.abfahrt, laenge: 55, achsen: 16, vmax: 120, halte,
      durchfahrten: [{ gleis: kilchberg.has(z) ? '101' : '102', zeit: z.west ? (z.kie ?? z.an! - 180) - 120 : (z.kie ?? z.ab! + 180) + 120 }], ...(folge ? { wird: folge } : {}),
    });
  }
  return plan.sort((a, b) => a.einbruch - b.einbruch);
}
