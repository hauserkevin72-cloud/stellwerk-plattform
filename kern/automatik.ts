import type { Kern } from './kern.ts';

/** Fahrstraßen vom Signal `start` bis zum Gleis oder zur Strecke `ziel`: der kürzeste Weg über Zwischensignale. */
function weg(k: Kern, start: string, ziel: string): string[] | null {
  const ab = (q: string) => k.paket.signale.find(s => s.id === q)?.abschnitt, rand: { s: string; w: string[] }[] = [{ s: start, w: [] }], da = new Set([start]);
  for (let x = rand.shift(); x; x = rand.shift()) for (const f of k.paket.fahrstrassen) {
    if (f.art !== 'zug' || f.start !== x.s) continue; const w = [...x.w, f.id]; if (f.ziel === ziel || ab(f.ziel) === ziel) return w;
    // Nur über Vorfeldgleise weiter, nicht durch ein anderes Bahnhofsgleis.
    if (!f.strecke && !da.has(f.ziel) && k.paket.abschnitte.find(a => a.id === ab(f.ziel))?.vorfeld) { da.add(f.ziel); rand.push({ s: f.ziel, w }); }
  }
  return null;
}

/** Einfacher Fahrdienstleiter: stellt bis zur Uhrzeit `bis` jede Fahrstraße nach Fahrplan. Führt den Betrieb, solange kein Spieler da ist. */
export function fahreBis(k: Kern, bis: number) {
  const plan = new Map(k.paket.fahrplan.map(p => [p.nr, p])), strecken = k.paket.strecken, abschnitt = new Map(k.paket.abschnitte.map(a => [a.id, a])), wege = new Map<string, string[] | null>();
  const stelle = (start: string, ziel: string) => {
    const s = `${start}>${ziel}`; if (!wege.has(s)) wege.set(s, weg(k, start, ziel));
    // Eine Fahrstraße nach der anderen: Die nächste kommt erst dran, wenn die vorige steht.
    for (const f of wege.get(s) ?? []) if (!k.z.fahrstrassen.some(q => q.id === f) && !k.bediene(f).ok) return;
  };
  while (k.zeit < bis) {
    k.laufe(Math.min(1, bis - k.zeit));
    for (const p of plan.values()) if (k.kommt(p.nr) && p.einbruch - k.zeit < 60 && k.z.strecken[p.von]?.erlaubnis === 'eigen' && !strecken.find(s => s.id === p.von)!.abstell) k.bediene('EA,' + p.von);
    for (const p of plan.values()) if (k.kommt(p.nr) && p.einbruch - k.zeit < 110 && !k.z.zn?.ein[p.nr] && strecken.some(s => s.id === p.von && !s.abstell)) k.bediene('ANN,' + p.von);
    for (const x of k.z.zuege.toSorted((a, b) => Number(b.steht) - Number(a.steht))) { // erst ausfahren lassen, dann einfahren
      const p = plan.get(x.plan!); if (!p) continue;
      const ort = x.spur.at(-1)!, a = abschnitt.get(ort), signal = k.paket.signale.find(q => q.abschnitt === ort && q.richtung === x.richtung && q.art !== 'sperr'); if (!a || !signal) continue;
      const s = strecken.find(q => q.abschnitt === ort && q.seite !== x.richtung); // Ende der Strecke in Fahrtrichtung
      if (s && a.laenge - x.pos < 2000) { const g = [...p.halte ?? [], ...p.durchfahrten ?? []].find(h => { const b = abschnitt.get(h.gleis); return b?.art === 'gleis' && b.bahnhof === s.bahnhof; })?.gleis; if (g) stelle(signal.id, g); }
      const aus = strecken.find(q => q.id === p.nach && !q.gegen && !q.abstell); // Dem Nachbarn anbieten, sobald der Zug im letzten Bahnhof ist.
      if (aus && !k.z.zn?.aus[x.nr] && a.bahnhof === aus.bahnhof) k.bediene(`ANB,${ort},${aus.id}`);
      if (a.art === 'gleis' && a.vorfeld) { const g = p.halte?.slice(x.haltNr ?? 0).find(h => abschnitt.get(h.gleis)?.art === 'gleis')?.gleis ?? p.nach; stelle(signal.id, g); }
      else if (a.art === 'gleis' && p.nach !== ort) { const h = p.halte?.find(q => q.gleis === ort); if (!h || k.zeit >= h.abfahrt - 60) stelle(signal.id, strecken.some(q => q.id === p.nach && q.bahnhof === a.bahnhof) ? p.nach : strecken.find(q => q.bahnhof === a.bahnhof && q.seite === x.richtung)!.id); }
    }
  }
}
