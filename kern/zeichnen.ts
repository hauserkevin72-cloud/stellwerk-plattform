// Änderungen am Bauplan, die der Editor anbietet: zeichnen, umbenennen, verschieben, Züge vervielfältigen.
import { MAX, NAME, TAGESBEGINN, punkt, type Bauplan, type Kante, type Ort } from './bauplan.ts';

/** Gleisweg von `a` nach `b`. Beginnt er an einem Gleis, zweigt er sofort schräg ab, sonst läuft er erst gerade. */
export function gleisweg(a: [number, number], b: [number, number], abzweig: boolean): Kante[] {
  const s = b[0] < a[0] ? -1 : 1, dx = Math.abs(b[0] - a[0]), q = Math.sign(b[1] - a[1]), dy = Math.min(Math.abs(b[1] - a[1]), dx), l: Kante[] = []; let [x, y] = a;
  for (let i = 0; i < dx; i++) { const d = (abzweig ? i < dy : i >= dx - dy) ? q : 0; l.push(s > 0 ? `${x},${y},${d}` : `${x - 1},${y + d},${d ? -d : 0}`); x += s; y += d; } return l;
}
/** Entfernt ein Gleisstück mit allem, was darauf liegt, auch Signale, die danach am Gleisende stünden. */
export function radiere(p: Bauplan, k: Kante) { p.kanten = p.kanten.filter(x => x !== k); delete p.gleise[k]; delete p.uebergaenge[k]; const [x, y, d] = punkt(k), ende = (a: number, b: number) => { if (!p.kanten.some(q => { const [c, e] = punkt(q); return c === a && e === b; }) || !p.kanten.some(q => { const [c, e, f] = punkt(q); return c + 1 === a && e + f === b; })) for (const r of ['ost', 'west']) delete p.signale[`${a},${b},${r}`]; }; ende(x, y); ende(x + 1, y + d); }

export type Benannt = { art: 'gleis'; kante: Kante } | { art: 'signal'; s: string } | { art: 'weiche' | 'strecke'; ort: Ort };
/** Gibt einem Gleis, einem Signal, einer Weiche oder einem Streckenkürzel einen neuen Namen und zieht Fahrplan und Fahrstraßen mit. Liefert den Grund, wenn es nicht geht. */
export function benenne(p: Bauplan, was: Benannt, neu: string): string | null {
  const ziel = was.art === 'gleis' ? p.gleise[was.kante] : was.art === 'signal' ? p.signale[was.s] : was.art === 'weiche' ? p.weichen[was.ort] : p.strecken[was.ort]; if (!ziel) return 'Das gibt es nicht mehr.';
  const alt = 'kuerzel' in ziel ? ziel.kuerzel : ziel.name; if (alt === neu) return null;
  if (!NAME[was.art === 'strecke' ? 'kuerzel' : was.art].test(neu)) return { gleis: 'Ein Gleis heißt 1 bis 99.', signal: 'Ein Signal heißt zum Beispiel A, N1 oder P12.', weiche: 'Eine Weiche hat eine Nummer, zum Beispiel 3.', strecke: 'Ein Kürzel hat zwei bis fünf große Buchstaben, zum Beispiel ALT.' }[was.art];
  const belegt = was.art === 'gleis' ? Object.values(p.gleise).map(g => g.name) : was.art === 'weiche' ? Object.values(p.weichen).map(w => w.name) : [...Object.values(p.signale).map(s => s.name), ...Object.values(p.strecken).map(s => s.kuerzel)];
  if (belegt.includes(neu)) return `${neu} ist schon vergeben.`; if ('kuerzel' in ziel) ziel.kuerzel = neu; else { ziel.name = neu; delete ziel.auto; }
  for (const z of p.zuege) { if (was.art === 'gleis' && z.gleis === alt) z.gleis = neu; if (was.art === 'strecke') { if (z.von === alt) z.von = neu; if (z.nach === alt) z.nach = neu; } }
  // Endpunkte ohne Signal tragen den Namen des Gleises (H3) oder des Einfahrsignals (RA).
  const um = (t: string) => was.art === 'gleis' ? t.replace(new RegExp(`^H${alt}(A?)$`), `H${neu}$1`) : was.art === 'weiche' ? t : t === alt ? neu : t.replace(new RegExp(`^R${alt}(A*)$`), `R${neu}$1`);
  p.fahrstrassen = Object.fromEntries(Object.entries(p.fahrstrassen).map(([k, v]) => { const t = k.includes('.') ? '.' : '-'; return [k.split(t).map(um).join(t), v]; })); return null;
}

/** Verschiebt die ganze Zeichnung und macht dabei am Rand Platz. */
export function verschiebe(p: Bauplan, dx: number, dy: number): boolean {
  if (p.spalten + dx > MAX.spalten || p.zeilen + dy > MAX.zeilen) return false; const um = (k: string) => { const t = k.split(','); return [Number(t[0]) + dx, Number(t[1]) + dy, ...t.slice(2)].join(','); }, karte = <T>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [um(k), v]));
  p.spalten += dx; p.zeilen += dy; p.kanten = p.kanten.map(um); p.signale = karte(p.signale); p.strecken = karte(p.strecken); p.weichen = karte(p.weichen); p.gleise = karte(p.gleise); p.uebergaenge = karte(p.uebergaenge); return true;
}

const spaet = (m: number) => m < TAGESBEGINN ? m + 1440 : m;
/** Reihenfolge im Tageslauf, der um 3:30 Uhr beginnt. */
export const tageslauf = (p: Bauplan) => p.zuege.map((_, i) => i).sort((a, b) => spaet(p.zuege[a]!.von ? p.zuege[a]!.an : p.zuege[a]!.ab) - spaet(p.zuege[b]!.von ? p.zuege[b]!.an : p.zuege[b]!.ab) || a - b);
export function freieNummer(p: Bauplan, ab: number): string { const da = new Set(p.zuege.map(z => z.nr)); let n = ab; while (da.has(String(n)) && n < 999_990) n += 2; return String(n); }
/** Wiederholt einen Zug alle `minuten` bis zur Uhrzeit `bis`, einen endenden Zug mit seiner Rückfahrt. Liefert, wie viele Züge dazugekommen sind. */
export function wiederhole(p: Bauplan, i: number, minuten: number, bis: number): number {
  const z = p.zuege[i]; if (!z || minuten < 5) return 0; const folge = !z.nach && z.wird ? p.zuege.find(q => q.nr === z.wird) : undefined, kette = folge ? [z, folge] : [z], ende = spaet(bis), vorher = p.zuege.length;
  for (let n = 1; spaet(z.von ? z.an : z.ab) + n * minuten <= ende && p.zuege.length + kette.length <= MAX.zuege; n++) {
    const neu = kette.map(q => ({ ...q, an: (q.an + n * minuten) % 1440, ab: (q.ab + n * minuten) % 1440 })); for (const q of neu) { q.nr = freieNummer(p, Number(q.nr || 1) + 2); p.zuege.push(q); } if (neu[1]) neu[0]!.wird = neu[1].nr;
  } return p.zuege.length - vorher;
}
/** Legt zu einem endenden Zug die Rückfahrt an. */
export function rueckfahrt(p: Bauplan, i: number): string | null { const z = p.zuege[i]; if (!z || !z.von || p.zuege.length >= MAX.zuege) return null; const ab = (z.an + 10) % 1440, nr = freieNummer(p, Number(z.nr || 1) + 1); p.zuege.push({ ...z, nr, von: '', nach: z.von, an: ab, ab, halt: true, wird: undefined }); delete p.zuege.at(-1)!.wird; z.nach = ''; z.halt = true; z.ab = z.an; z.wird = nr; return nr; }
/** Entfernt einen Zug. War er die Rückfahrt eines anderen, verliert der seinen Verweis. */
export function loescheZug(p: Bauplan, i: number) { const [z] = p.zuege.splice(i, 1); if (z) for (const q of p.zuege) if (q.wird === z.nr) delete q.wird; }
export function nummeriere(p: Bauplan, i: number, neu: string): string | null { const z = p.zuege[i]; if (!z || z.nr === neu) return null; if (!NAME.zug.test(neu)) return 'Eine Zugnummer besteht aus bis zu sechs Ziffern.'; if (p.zuege.some(q => q.nr === neu)) return `Zug ${neu} gibt es schon.`; for (const q of p.zuege) if (q.wird === z.nr) q.wird = neu; z.nr = neu; return null; }
