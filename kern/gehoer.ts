import type { Richtung, Stellwerkspaket, ZugZustand } from './typen.ts';

/** Weiter entfernte Züge sind im Bahnhof nicht zu hören. */
export const HOERWEITE = 2500;
/** Halbe Bahnsteiglänge: so weit gilt ein Zug als am Bahnsteig. */
const BAHNSTEIG = 120;
interface Stueck { laenge: number; west: string[]; ost: string[]; bahnhof: string; mitte: boolean }

/** Entfernung jedes Zuges zu den Bahnhöfen entlang der Gleise. Nur für die Geräusche, ohne Einfluss auf das Stellwerk. */
export class Gehoer {
  private stuecke = new Map<string, Stueck>(); private enden = new Map<string, Map<string, { west: number; ost: number }>>();
  readonly bahnhoefe: string[];
  constructor(p: Stellwerkspaket) {
    for (const a of p.abschnitte) this.stuecke.set(a.id, { laenge: a.laenge, west: a.west ? [a.west] : [], ost: a.ost ? [a.ost] : [], bahnhof: a.bahnhof ?? '', mitte: !!a.bahnsteig });
    for (const w of p.weichen) this.stuecke.set(w.id, { laenge: w.laenge, west: w.spitze === 'west' ? [w.spitzeNach] : [w.plus, w.minus], ost: w.spitze === 'ost' ? [w.spitzeNach] : [w.plus, w.minus], bahnhof: w.bahnhof ?? '', mitte: false });
    this.bahnhoefe = p.bahnhoefe?.map(b => b.id) ?? ['']; for (const b of this.bahnhoefe) this.enden.set(b, this.vermesse(b));
  }
  /** Kürzester Weg von der Bahnsteigmitte zu beiden Enden jedes Abschnitts. */
  private vermesse(bahnhof: string) {
    const d = new Map([...this.stuecke].map(([id, s]) => { const x = s.mitte && s.bahnhof === bahnhof ? s.laenge / 2 : Infinity; return [id, { west: x, ost: x }]; }));
    for (let neu = true; neu;) {
      neu = false; const setze = (id: string, e: Richtung, x: number) => { const k = d.get(id); if (k && x < k[e] - 1e-6) { k[e] = x; neu = true; } };
      for (const [id, s] of this.stuecke) { const k = d.get(id)!; setze(id, 'ost', k.west + s.laenge); setze(id, 'west', k.ost + s.laenge); for (const n of s.west) setze(n, 'ost', k.west); for (const n of s.ost) setze(n, 'west', k.ost); }
    }
    return d;
  }
  /** Meter vom nächsten Teil des Zuges bis zum Bahnsteig, je Bahnhof in Hörweite. */
  entfernung(z: ZugZustand): Record<string, number> {
    const r: Record<string, number> = {};
    for (const b of this.bahnhoefe) {
      let d = Infinity, i = z.spur.length - 1, pos = z.pos;
      for (let m = 0; m <= z.laenge; m += 10) {
        while (pos < 0 && i > 0) pos += this.stuecke.get(z.spur[--i]!)!.laenge;
        const id = z.spur[i]!, s = this.stuecke.get(id)!, k = this.enden.get(b)!.get(id)!, x = z.richtung === 'ost' ? pos : s.laenge - pos;
        d = Math.min(d, k.west + x, k.ost + s.laenge - x, s.mitte && s.bahnhof === b ? Math.abs(x - s.laenge / 2) : Infinity); pos -= 10;
      }
      if (d < HOERWEITE) r[b] = Math.round(Math.max(0, d - BAHNSTEIG));
    }
    return r;
  }
}
