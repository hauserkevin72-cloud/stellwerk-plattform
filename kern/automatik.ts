import type { Kern } from './kern.ts';

/** Einfacher Fahrdienstleiter: stellt bis zur Uhrzeit `bis` jede Fahrstraße nach Fahrplan. Führt den Betrieb, solange kein Spieler da ist. */
export function fahreBis(k: Kern, bis: number) {
  const plan = new Map(k.paket.fahrplan.map(p => [p.nr, p])), strecken = k.paket.strecken;
  const stelle = (f: string) => { if (!k.z.fahrstrassen.some(q => q.id === f)) k.bediene(f); };
  while (k.zeit < bis) {
    k.laufe(Math.min(1, bis - k.zeit));
    for (const p of plan.values()) if (k.kommt(p.nr) && p.einbruch - k.zeit < 60 && k.z.strecken[p.von]?.erlaubnis === 'eigen') k.bediene('EA,' + p.von);
    for (const p of plan.values()) if (k.kommt(p.nr) && p.einbruch - k.zeit < 110 && k.z.strecken[p.von] && !k.z.zn?.ein[p.nr]) k.bediene('ANN,' + p.von);
    for (const x of k.z.zuege.toSorted((a, b) => Number(b.steht) - Number(a.steht))) { // erst ausfahren lassen, dann einfahren
      const p = plan.get(x.plan!); if (!p) continue;
      const west = x.richtung === 'west', ort = x.spur.at(-1)!, s = strecken.find(q => q.abschnitt === ort && q.seite === (west ? 'ost' : 'west')); // Ende der Strecke in Fahrtrichtung
      if (s && k.paket.abschnitte.find(a => a.id === ort)!.laenge - x.pos < 2000) { const g = [...p.halte ?? [], ...p.durchfahrten ?? []].find(h => h.gleis.startsWith(s.bahnhof + '0'))?.gleis.at(-1); if (g) stelle(west ? `${s.bahnhof}A.${s.bahnhof}N${g}` : `${s.bahnhof}F.${s.bahnhof}P${g}`); }
      const aus = strecken.find(q => q.id === p.nach && !q.gegen); // Dem Nachbarn anbieten, sobald der Zug im letzten Bahnhof ist.
      if (aus && !k.z.zn?.aus[x.nr] && k.paket.abschnitte.find(a => a.id === ort)?.bahnhof === aus.bahnhof) k.bediene(`ANB,${ort},${aus.id}`);
      if (/^.0.$/.test(ort) && p.nach !== ort) { const b = ort[0]!, h = p.halte?.find(q => q.gleis === ort); if (!h || k.zeit >= h.abfahrt - 60) stelle(`${b}${west ? 'N' : 'P'}${ort.at(-1)}.${strecken.find(q => q.bahnhof === b && q.seite === x.richtung)!.id}`); }
    }
  }
}
