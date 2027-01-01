// Fahrdienstleiter für selbst erstellte Stellwerke. Findet die Fahrstraßen allein aus dem Gleisplan und hängt an keiner Namensregel.
import { Kern, TAKTE_JE_SEKUNDE } from './kern.ts';
import type { Bauartprofil, FahrplanEintrag, FahrstrassenDaten, Stellwerkspaket, ZugZustand } from './typen.ts';

/** Kürzeste Folge von Zugfahrstraßen ab Signal `start` bis zum Gleis oder zur Strecke `ziel`, davon die erste. */
function naechste(p: Stellwerkspaket, start: string, ziel: string): FahrstrassenDaten | null {
  const offen: { s: string; erste: FahrstrassenDaten | null }[] = [{ s: start, erste: null }], da = new Set([start]);
  for (const q of offen) for (const f of p.fahrstrassen) { if (f.art !== 'zug' || f.start !== q.s) continue; const erste = q.erste ?? f; if (f.strecke === ziel || f.fahrweg.at(-1) === ziel) return erste; if (!f.strecke && !da.has(f.ziel)) { da.add(f.ziel); offen.push({ s: f.ziel, erste }); } }
  return null;
}
/** Nächster Punkt nach Fahrplan: das Gleis, solange der Zug dort noch nicht war, sonst das Ziel. */
function soll(k: Kern, x: ZugZustand, p: FahrplanEintrag): { ziel: string; ab: number } | null {
  const ort = x.spur.at(-1)!; if (x.haltIn) { if (ort !== x.haltIn) return { ziel: x.haltIn, ab: 0 }; if (!x.steht) return null; }
  const d = p.durchfahrten?.[0]; if (d && ort !== d.gleis && !k.z.laeufe?.[p.nr]?.durch?.length) return { ziel: d.gleis, ab: 0 };
  return p.nach === ort || !k.paket.strecken.some(s => s.id === p.nach) ? null : { ziel: p.nach, ab: x.steht ? (p.halte?.[x.haltNr ?? 0]?.abfahrt ?? p.abfahrt) - 40 : 0 };
}
/** Ein Schritt je Sekunde. `abgelehnt` merkt sich, warum eine Fahrstraße nicht geht. */
function schritt(k: Kern, plan: Map<string, FahrplanEintrag>, abgelehnt?: Map<string, string>) {
  for (const p of plan.values()) if (k.kommt(p.nr) && p.einbruch - k.zeit < 60 && k.z.strecken[p.von]?.erlaubnis === 'eigen') k.bediene('EA,' + p.von);
  for (const p of plan.values()) if (k.kommt(p.nr) && p.einbruch - k.zeit < 110 && k.z.strecken[p.von] && !k.z.zn?.ein[p.nr]) k.bediene('ANN,' + p.von);
  for (const x of k.z.zuege.toSorted((a, b) => Number(b.steht) - Number(a.steht))) { // erst ausfahren lassen, dann einfahren
    const p = plan.get(x.plan!), ort = x.spur.at(-1)!, s = p && k.paket.signale.find(q => q.abschnitt === ort && q.richtung === x.richtung && q.art !== 'sperr'); if (!p || !s) continue;
    if (s.art === 'einfahr' && k.paket.abschnitte.find(a => a.id === ort)!.laenge - x.pos > 2000) continue;
    // Dem Nachbarn anbieten, kurz bevor es losgeht: Erst dann gibt er die Erlaubnis.
    if (k.paket.strecken.some(q => q.id === p.nach && !q.gegen) && s.art !== 'einfahr' && !k.z.zn?.aus[x.nr] && k.zeit >= (p.halte?.[x.haltNr ?? 0]?.abfahrt ?? 0) - 90) k.bediene(`ANB,${ort},${p.nach}`);
    const z = soll(k, x, p); if (!z || k.zeit < z.ab || k.z.fahrstrassen.some(f => k.daten(f.id).start === s.id)) continue;
    const f = naechste(k.paket, s.id, z.ziel); if (!f) { abgelehnt?.set(x.nr, `keine Fahrstraße von Signal ${s.id}`); continue; }
    const a = k.bediene(f.id); if (a.ok) abgelehnt?.delete(x.nr); else abgelehnt?.set(x.nr, `${f.id}: ${a.text}`);
  }
}
export function lenke(k: Kern, bis: number) { const plan = new Map(k.paket.fahrplan.map(p => [p.nr, p])); while (k.zeit < bis) { k.laufe(Math.min(1, bis - k.zeit)); schritt(k, plan); } }

export interface Probe { fertig: boolean; anteil: number; zuege: number; durch: number; probleme: { nr: string; text: string }[] }
const STECKT = 1200, SPAET = 180;
/** Fährt den ganzen Fahrplan eines Tages durch und meldet, welche Züge hängen bleiben oder zu spät kommen. Jeder Aufruf rechnet höchstens `ms` Millisekunden. */
export function* probefahrt(paket: Stellwerkspaket, profil: Bauartprofil, ms = 40): Generator<Probe, Probe> {
  const erster = Math.min(...paket.fahrplan.map(p => p.einbruch)), letzter = Math.max(0, ...paket.fahrplan.map(p => p.abfahrt)), k = new Kern({ ...paket, echtzeit: false, beginn: Math.max(0, Math.min(paket.beginn, erster - 120)) }, profil), plan = new Map(paket.fahrplan.map(p => [p.nr, p]));
  const abgelehnt = new Map<string, string>(), r: Probe = { fertig: false, anteil: 0, zuege: paket.fahrplan.length, durch: 0, probleme: [] }, stand = new Map<string, { ort: string; seit: number }>(), von = k.zeit; let t = Date.now();
  while (k.z.offen.length || k.z.zuege.length) {
    // Leerlauf überspringen: Ohne Züge und Fahrstraßen passiert bis zum nächsten Zug nichts.
    if (!k.z.zuege.length && !k.z.fahrstrassen.length && k.z.offen.length) { const n = Math.min(...paket.fahrplan.filter(p => k.kommt(p.nr)).map(p => p.einbruch)); if (n - k.zeit > 400) k.z.takt += Math.floor(n - k.zeit - 360) * TAKTE_JE_SEKUNDE; }
    k.laufe(1); schritt(k, plan, abgelehnt); k.z.meldungen.length = 0;
    for (const x of k.z.zuege) {
      const o = x.spur.join() + x.haltNr + x.plan, s = stand.get(x.tf!); if (!s || s.ort !== o) { stand.set(x.tf!, { ort: o, seit: k.zeit }); continue; } const p = plan.get(x.plan!), faellig = Math.max(s.seit, p?.abfahrt ?? 0);
      if (k.zeit - faellig > STECKT) { r.probleme.unshift({ nr: x.nr, text: `bleibt um ${uhrzeit(faellig)} stehen. Grund: ${abgelehnt.get(x.nr) ?? 'Das Signal vor ihm zeigt Halt'}` }); r.durch = fertige(k); return r; }
    }
    if (k.zeit > letzter + 3 * STECKT) { const offen = k.z.offen[0]; r.probleme.unshift({ nr: offen ?? '', text: 'kommt nicht in den Bahnhof, weil die Strecke nicht frei wird' }); r.durch = fertige(k); return r; }
    if (Date.now() - t > ms) { r.anteil = Math.min(0.99, (k.zeit - von) / Math.max(1, letzter - von)); r.durch = fertige(k); yield r; t = Date.now(); }
  }
  for (const p of paket.fahrplan) { const l = k.z.laeufe?.[p.nr], ist = l?.halte[0]?.ab ?? l?.halte[0]?.an ?? l?.durch?.[0]?.zeit, s = ist === undefined ? 0 : ist - p.abfahrt; if (s > SPAET) r.probleme.push({ nr: p.nr, text: `ist ${Math.round(s / 60)} Minuten zu spät` }); }
  r.fertig = true; r.anteil = 1; r.durch = fertige(k); return r;
}
const fertige = (k: Kern) => Object.values(k.z.laeufe ?? {}).filter(l => l.fertig).length, uhrzeit = (s: number) => `${Math.floor(s / 3600) % 24}:${String(Math.floor(s / 60) % 60).padStart(2, '0')} Uhr`;
