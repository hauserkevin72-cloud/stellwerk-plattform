// Erfundener Fahrplan des Übungsstellwerks. Er wiederholt sich jede Woche.
import type { FahrplanEintrag } from '../kern/typen.ts';

type Tag = 'werktag' | 'samstag' | 'sonntag';
const T = (h: number, m: number) => (h * 60 + m) * 60;
/** Fahrzeiten von Bahnhof zu Bahnhof in Sekunden und Abstand zwischen der Abfahrt beim Nachbarn und der Grenze des Stellbereichs. */
const FAHRZEIT = { altfeld: 300, neuhausen: 330 }, ZULAUF = 60;
const ART = { RB: { linie: 'RB 17', laenge: 55, achsen: 16, vmax: 120 }, RE: { linie: 'RE 7', laenge: 135, achsen: 20, vmax: 140 }, G: { linie: '', laenge: 520, achsen: 104, vmax: 90 }, UE: { linie: '', laenge: 180, achsen: 40, vmax: 80 } };

/** `west`: von Altfeld nach Neuhausen. Ohne `nach` endet der Zug hier, ohne `von` beginnt er hier. */
interface Fahrt { nr: string; art: keyof typeof ART; west: boolean; gleis: number; an: number; ab: number; von?: false; nach?: false; wird?: string }
function eintrag(f: Fahrt): FahrplanEintrag {
  const { linie, laenge, achsen, vmax } = ART[f.art], gleis = `10${f.gleis}`, g = f.art === 'G' || f.art === 'UE', langsam = !g ? 0 : f.art === 'G' && f.west ? 180 : f.west ? 120 : 60, hier = 'Stellhausen';
  const her = (f.west ? FAHRZEIT.altfeld : FAHRZEIT.neuhausen) + langsam, hin = (f.west ? FAHRZEIT.neuhausen : FAHRZEIT.altfeld) + langsam, hp = f.art === 'RB';
  const start = f.an - her, halte: NonNullable<FahrplanEintrag['halte']> = [];
  if (hp && !f.west && f.von !== false) halte.push({ gleis: '191', halt: 'Mühlgrund', abfahrt: f.an - 150 });
  halte.push({ gleis, ...(f.von === false ? {} : { ankunft: f.an }), abfahrt: f.ab });
  if (hp && f.west && f.nach !== false) halte.push({ gleis: '191', halt: 'Mühlgrund', abfahrt: f.ab + 180 });
  return {
    nr: f.nr, gattung: g ? 'G' : f.art, ...(linie ? { linie } : {}), start: f.von === false ? hier : f.west ? 'Altfeld' : 'Neuhausen', ziel: f.nach === false ? hier : f.west ? 'Neuhausen' : 'Altfeld',
    von: f.von === false ? gleis : f.west ? '1XAF' : '1XNH', nach: f.nach === false ? gleis : f.west ? '1XNH' : '1XAF', gleis: halte[0]!.gleis,
    startzeit: f.von === false ? f.ab : start, zielzeit: f.nach === false ? f.an : f.ab + hin, einbruch: f.von === false ? f.ab : start + ZULAUF, abfahrt: halte[0]!.abfahrt, laenge, achsen, vmax, halte, ...(f.wird ? { wird: f.wird } : {}),
  };
}

export function fahrplanUebung(tag: Tag): FahrplanEintrag[] {
  const f: Fahrt[] = [], w = tag === 'werktag', so = tag === 'sonntag';
  // Stündlich kreuzen zwei Regionalbahnen, alle zwei Stunden zwei Regionalexpresse.
  for (let h = so ? 6 : 5; h <= 23; h++) f.push({ nr: `${17100 + 2 * h}`, art: 'RB', west: true, gleis: 1, an: T(h, 28), ab: T(h, 32) }, { nr: `${17101 + 2 * h}`, art: 'RB', west: false, gleis: 2, an: T(h, 30), ab: T(h, 33) });
  for (let h = so ? 8 : 6; h <= 22; h += 2) f.push({ nr: `${4700 + h}`, art: 'RE', west: true, gleis: 2, an: T(h, 58), ab: T(h + 1, 2) }, { nr: `${4701 + h}`, art: 'RE', west: false, gleis: 1, an: T(h + 1, 0), ab: T(h + 1, 3) });
  // Verstärker zur Schul- und Pendlerzeit enden hier und fahren von Gleis 3 zurück.
  if (w) for (const h of [6, 7, 12, 13, 15, 16, 17]) f.push({ nr: `${17200 + 2 * h}`, art: 'RB', west: true, gleis: 3, an: T(h, 44), ab: T(h, 44), nach: false, wird: `${17201 + 2 * h}` }, { nr: `${17201 + 2 * h}`, art: 'RB', west: false, gleis: 3, an: T(h + 1, 11), ab: T(h + 1, 11), von: false });
  // Güterzüge: Der eine lässt sich von der Regionalbahn überholen, der andere wartet die Gegenrichtung ab.
  if (!so) for (const h of w ? [5, 9, 11, 19, 21] : [9, 11]) f.push({ nr: `${48001 + 2 * h}`, art: 'G', west: false, gleis: 4, an: T(h, 20), ab: T(h, 38) });
  if (w) for (const h of [8, 14, 20]) f.push({ nr: `${48100 + 2 * h}`, art: 'G', west: true, gleis: 4, an: T(h, 20), ab: T(h, 38) });
  // Übergabe zum Sägewerk: Während sie in Gleis 4 steht, kann der Schlüssel S1 ausgegeben werden.
  if (w) f.push({ nr: '61300', art: 'UE', west: true, gleis: 4, an: T(10, 12), ab: T(10, 12), nach: false, wird: '61301' }, { nr: '61301', art: 'UE', west: false, gleis: 4, an: T(10, 45), ab: T(10, 45), von: false });
  return f.map(eintrag).sort((a, b) => a.einbruch - b.einbruch);
}
/** Eine Woche genügt: Für andere Tage nimmt das Spiel denselben Wochentag. */
export function wocheUebung() {
  const zuege: FahrplanEintrag[] = [], plaene = (['werktag', 'samstag', 'sonntag'] as const).map(t => fahrplanUebung(t).map(z => { const k = JSON.stringify(z), i = zuege.findIndex(q => JSON.stringify(q) === k); return i >= 0 ? i : zuege.push(z) - 1; }));
  return { zuege, plaene, kalender: Object.fromEntries([0, 0, 0, 0, 0, 1, 2].map((p, i) => [`2027-01-${String(4 + i).padStart(2, '0')}`, p])) };
}
