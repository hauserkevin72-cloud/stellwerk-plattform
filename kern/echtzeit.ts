// Koppelt ein Stellwerk an die echte Uhrzeit in Deutschland.
import { fahreBis } from './automatik.ts';
import { lenke } from './lenker.ts';
import { Kern, TAKTE_JE_SEKUNDE } from './kern.ts';
import type { Bauartprofil, FahrplanEintrag, RisZustand, Stellwerkspaket } from './typen.ts';

const UHR = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const verschiebe = (tag: string, n: number) => new Date(Date.parse(tag + 'T00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

/** Datum und Sekunden seit Mitternacht. Vor Beginn des Betriebstags zählt die Nacht noch zum Vortag, 0:10 ist dann 24:10. */
export function betriebstag(p: Stellwerkspaket, jetzt: Date): { tag: string; zeit: number } {
  const t = Object.fromEntries(UHR.formatToParts(jetzt).map(x => [x.type, x.value])), tag = `${t.year}-${t.month}-${t.day}`, zeit = Number(t.hour) * 3600 + Number(t.minute) * 60 + Number(t.second) + jetzt.getMilliseconds() / 1000;
  return zeit < p.beginn ? { tag: verschiebe(tag, -1), zeit: zeit + 86400 } : { tag, zeit };
}
/** Züge eines Datums. Außerhalb des Fahrplanjahrs gilt der nächstgelegene gleiche Wochentag. */
export function tagesplan(p: Stellwerkspaket, tag: string): FahrplanEintrag[] {
  const j = p.fahrplanjahr; if (!j) return p.fahrplan; const tage = Object.keys(j.kalender), vor = tag > tage.at(-1)!; let d = tag;
  while (j.kalender[d] === undefined) d = verschiebe(d, vor ? -7 : 7);
  return j.plaene[j.kalender[d]!]!.map(i => j.zuege[i]!);
}
/** Länger als jede Fahrt durch den Stellbereich samt Wende. */
const VORLAUF = 2 * 3600;
/** Baut den Betrieb zur Uhrzeit `zeit` auf: Die Automatik hat bis dahin gefahren, der Spieler löst sie ab. `ris` sind Eingaben desselben Tages. */
export function uebernimm(p: Stellwerkspaket, profil: Bauartprofil, tag: string, zeit: number, ris?: RisZustand): Kern {
  const k = new Kern({ ...p, fahrplan: tagesplan(p, tag) }, profil), von = Math.max(p.beginn, zeit - VORLAUF), vorbei = new Set<string>();
  for (const x of k.paket.fahrplan) if (x.einbruch < von) vorbei.add(x.nr);
  for (const nr of vorbei) { const w = k.paket.fahrplan.find(x => x.nr === nr)!.wird; if (w) vorbei.add(w); }
  if (ris) k.z.ris = ris; k.z.tag = tag; k.z.takt = Math.round((von - p.beginn) * TAKTE_JE_SEKUNDE); k.z.offen = k.z.offen.filter(nr => !vorbei.has(nr)); k.z.laeufe = Object.fromEntries([...vorbei].map(nr => [nr, { halte: [], fertig: true }]));
  (p.werkstatt ? lenke : fahreBis)(k, zeit); k.z.meldungen = k.z.meldungen.filter(m => m.art === 'betrieb'); k.meldung('betrieb', 'Dienst übernommen'); return k;
}
