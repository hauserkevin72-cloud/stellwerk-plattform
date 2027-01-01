// Sucht zu jeder Weiche im Fahrweg und im Durchrutschweg das Signal, das eine Fahrt aus der Flanke anhält.
import type { FahrstrassenDaten, Richtung, Stellwerkspaket } from './typen.ts';

/** `raum`: Abschnitte zwischen Weiche und Schutzsignal, sie müssen frei sein. `offen`: Flanken, für die kein Schutz zu finden ist. */
export interface Flanke { signale: string[]; raum: string[]; offen: string[] }

const gegen = (r: Richtung): Richtung => r === 'ost' ? 'west' : 'ost';

export function flanke(p: Stellwerkspaket, d: FahrstrassenDaten, weg: string[]): Flanke {
  const weichen = new Map(p.weichen.map(w => [w.id, w])), abschnitte = new Map(p.abschnitte.map(a => [a.id, a])), eigen = new Set([...d.fahrweg, ...d.durchrutschweg]);
  const signale = new Set<string>(), raum = new Set<string>(), offen = new Set<string>();
  /** Geht von der Weiche weg. `auf` ist die Richtung, in der eine Flankenfahrt käme. */
  const suche = (ort: string, von: string, auf: Richtung, tiefe: number) => {
    if (eigen.has(ort)) return; // Durch die Fahrstraße selbst verschlossen.
    const s = p.signale.find(x => x.abschnitt === ort && x.richtung === auf); if (s) { signale.add(s.id); return; }
    const w = weichen.get(ort), a = abschnitte.get(ort);
    if (w && w.spitzeNach !== von && d.schutzweichen?.[ort]) return; // Die Weiche weist selbst ab.
    if (tiefe > 30 || (!w && !a)) { offen.add(ort); return; }
    raum.add(ort);
    if (w) for (const n of w.spitzeNach === von ? [w.plus, w.minus] : [w.spitzeNach]) suche(n, ort, auf, tiefe + 1);
    // Am Gleisabschluss kann niemand hereinfahren. Dort abgestellte Fahrzeuge meldet die Gleisfreimeldung.
    else { const n = a![gegen(auf)]; if (n) suche(n, ort, auf, tiefe + 1); else if (a!.art === 'strecke') offen.add(ort); }
  };
  for (const id of weg) { const w = weichen.get(id), lage = d.lagen[id]; if (w && lage) suche(lage === 'plus' ? w.minus : w.plus, id, w.spitze, 0); }
  return { signale: [...signale], raum: [...raum], offen: [...offen] };
}
