import type { Stellwerkspaket, Richtung } from './typen.ts';

/** Projektierungsprüfung: meldet jeden Fehler eines Stellwerkspakets, bevor es geladen werden darf. */
export function pruefePaket(p: Stellwerkspaket): string[] {
  const f: string[] = [];
  const a = new Map(p.abschnitte.map(x => [x.id, x])), w = new Map(p.weichen.map(x => [x.id, x]));
  const s = new Map(p.signale.map(x => [x.id, x])), h = new Map(p.halttafeln.map(x => [x.id, x])), st = new Map(p.strecken.map(x => [x.id, x]));
  const alle = [...p.abschnitte, ...p.weichen, ...p.signale, ...p.halttafeln, ...p.strecken].map(x => x.id);
  for (const id of new Set(alle.filter((x, i) => alle.indexOf(x) !== i))) f.push(`Bezeichnung ${id} ist doppelt vergeben`);
  const nachbarn = (id: string): string[] => {
    const g = a.get(id); if (g) return [g.west, g.ost].filter(x => x !== null);
    const x = w.get(id); return x ? [x.spitzeNach, x.plus, x.minus] : [];
  };
  for (const id of [...a.keys(), ...w.keys()]) for (const n of nachbarn(id)) {
    if (!a.has(n) && !w.has(n)) f.push(`${id} ist mit dem unbekannten Element ${n} verbunden`);
    else if (!nachbarn(n).includes(id)) f.push(`${id} und ${n} sind nur einseitig verbunden`);
  }
  for (const x of p.signale) if (!a.has(x.abschnitt)) f.push(`Signal ${x.id} steht an keinem bekannten Abschnitt`);
  for (const x of p.strecken) if (x.gegen) { const g = st.get(x.gegen); if (!g || g.gegen !== x.id || g.abschnitt !== x.abschnitt || g.erlaubnisZuBeginn === x.erlaubnisZuBeginn) f.push(`Strecke ${x.id}: Gegenseite ${x.gegen} passt nicht`); }
  for (const x of p.fahrplan) for (const h of x.halte ?? []) if (!a.has(h.gleis)) f.push(`Zug ${x.nr}: Halt ${h.gleis} fehlt`);
  for (const x of p.strecken) if (!a.has(x.abschnitt)) f.push(`Strecke ${x.id} hat keinen Blockabschnitt`);
  for (const x of p.bahnuebergaenge ?? []) if (!a.has(x.abschnitt)) f.push(`Bahnübergang ${x.id} liegt an keinem bekannten Abschnitt`);
  const schritt = (von: string, r: Richtung, lagen: Record<string, string>): string | null => {
    const g = a.get(von); if (g) return g[r];
    const x = w.get(von)!; if (x.spitze === r) return x.spitzeNach;
    const l = lagen[von]; return l === 'plus' ? x.plus : l === 'minus' ? x.minus : null;
  };
  const ids = new Set<string>();
  for (const x of p.fahrstrassen) {
    if (ids.has(x.id)) f.push(`Fahrstraße ${x.id} ist doppelt`); ids.add(x.id);
    const start = s.get(x.start); if (!start) { f.push(`Fahrstraße ${x.id}: Startsignal fehlt`); continue; }
    const ziel = s.get(x.ziel) ?? h.get(x.ziel);
    if (!ziel && !st.has(x.ziel)) f.push(`Fahrstraße ${x.id}: Ziel ${x.ziel} fehlt`);
    if (st.has(x.ziel) && x.strecke !== x.ziel) f.push(`Fahrstraße ${x.id}: Blockabhängigkeit fehlt`);
    if (ziel && x.fahrweg.at(-1) !== ziel.abschnitt) f.push(`Fahrstraße ${x.id} endet nicht am Ziel`);
    let ort = start.abschnitt;
    for (const n of [...x.fahrweg, ...x.durchrutschweg]) {
      if (!a.has(n) && !w.has(n)) { f.push(`Fahrstraße ${x.id}: Abschnitt ${n} fehlt`); break; }
      if (w.has(n) && !x.lagen[n]) f.push(`Fahrstraße ${x.id}: Lage der Weiche ${n} fehlt`);
      if (schritt(ort, start.richtung, x.lagen) !== n) { f.push(`Fahrstraße ${x.id}: Weg von ${ort} nach ${n} ist nicht verbunden`); break; }
      // Stumpf befahrene Weiche: der Weg muss aus dem Schenkel kommen, zu dem die Lage passt.
      const we = w.get(n); if (we && we.spitze === start.richtung && we[x.lagen[n]!] !== ort) f.push(`Fahrstraße ${x.id}: Weiche ${n} liegt falsch`);
      ort = n;
    }
    for (const [q, t] of Object.entries(x.schutzweichen ?? {})) if (!w.has(q) || ![...x.fahrweg, ...x.durchrutschweg].includes(t.fuer)) f.push(`Fahrstraße ${x.id}: Schutzweiche ${q} ist falsch`);
    for (const q of [...x.flankenschutz, ...x.zwischensignale]) if (!s.has(q)) f.push(`Fahrstraße ${x.id}: Signal ${q} fehlt`);
  }
  for (const x of p.schluessel ?? []) if (a.get(x.abschnitt)?.art !== 'gleis') f.push(`Schlüssel ${x.id}: Gleis ${x.abschnitt} fehlt`);
  for (const x of p.signale) if (x.sb && !ids.has(x.sb)) f.push(`Signal ${x.id}: Fahrstraße für Selbststellbetrieb fehlt`);
  for (const x of p.fahrplan) {
    for (const q of [x.von, x.nach]) if (!st.has(q) && a.get(q)?.art !== 'gleis') f.push(`Zug ${x.nr}: Strecke ${q} fehlt`);
    for (const q of x.halte ?? []) if (a.get(q.gleis)?.art === 'strecke' && !a.get(q.gleis)!.haltepunkt) f.push(`Zug ${x.nr}: In ${q.gleis} gibt es keinen Haltepunkt`);
    if (x.wird && !p.fahrplan.some(q => q.nr === x.wird && a.has(q.von))) f.push(`Zug ${x.nr}: Folgezug ${x.wird} fehlt`);
    if (a.has(x.von) && !p.fahrplan.some(q => q.wird === x.nr)) f.push(`Zug ${x.nr} beginnt hier, aber kein Zug wird zu ihm`);
  }
  return f;
}
