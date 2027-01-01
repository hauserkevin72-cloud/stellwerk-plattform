import type { Kern } from './kern.ts';
import type { FahrplanEintrag } from './typen.ts';

/** Stand eines Zuges für den Fahrplan: `f` fährt im Stellbereich, `x` ist durch, `a` fällt aus. Dazu die Verspätung in Sekunden. */
export type Zuglage = ['f' | 'x' | 'a' | '', number];
export function zuglage(k: Kern, p: FahrplanEintrag): Zuglage {
  const l = k.z.laeufe?.[p.nr], da = k.z.zuege.some(z => z.plan === p.nr), halte = p.halte ?? [{ gleis: p.gleis, abfahrt: p.abfahrt }]; let spaet = 0, naechster = 0;
  l?.halte.forEach((h, i) => { const q = halte[i]; if (!q) return; if (h.ab !== undefined) { spaet = h.ab - q.abfahrt; naechster = i + 1; } else if (h.an !== undefined && q.ankunft !== undefined) spaet = h.an - q.ankunft; });
  const aus = k.z.ris?.fahrten[p.nr]; if (aus?.ausfall) return ['a', 0]; while (aus?.halte?.[naechster]?.ausfall) naechster++;
  if (l?.fertig) return ['x', Math.round(spaet)];
  // Ein Zug, der noch nicht weiter ist, obwohl seine Zeit vorbei ist, sammelt laufend Verspätung.
  const q = halte[naechster], amZiel = q && l?.halte[naechster]?.an !== undefined && naechster === halte.length - 1 && !k.paket.strecken.some(s => s.id === p.nach);
  if (q && !amZiel) spaet = Math.max(spaet, k.zeit - q.abfahrt);
  return [da ? 'f' : '', Math.round(Math.max(da ? spaet : 0, !da && k.z.offen.includes(p.nr) ? k.zeit - p.einbruch : 0, spaet > 0 ? spaet : 0))];
}
