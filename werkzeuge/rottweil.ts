// Erzeugt das Stellwerk Rottweil. Bisher ist der ferngesteuerte Bahnhof Horb enthalten.
import { writeFileSync } from 'node:fs';
import type { FahrplanEintrag, Lupenbild, Stellwerkspaket } from '../kern/typen.ts';
import { fahrplanHorb } from './fahrplan-horb.ts';
import { ausschnitt, horbBild } from './horb-bild.ts';
import * as horb from './horb.ts';

/** Alle Betriebstage des Fahrplanjahrs. Gleiche Züge und gleiche Tage stehen nur einmal darin. */
function fahrplanjahr() {
  const zuege: FahrplanEintrag[] = [], plaene: number[][] = [], kalender: Record<string, number> = {}, zugNr = new Map<string, number>(), planNr = new Map<string, number>();
  for (let t = Date.UTC(2026, 11, 13); t <= Date.UTC(2027, 11, 11); t += 86_400_000) {
    const d = new Date(t), plan = fahrplanHorb(d).map(x => { const k = JSON.stringify(x); if (!zugNr.has(k)) { zugNr.set(k, zuege.length); zuege.push(x); } return zugNr.get(k)!; }), k = plan.join();
    if (!planNr.has(k)) { planNr.set(k, plaene.length); plaene.push(plan); } kalender[d.toISOString().slice(0, 10)] = planNr.get(k)!;
  }
  return { zuege, plaene, kalender };
}

const l1 = ausschnitt('L_1', 'Ostkopf', 0, 560, 430), l2 = ausschnitt('L_2', 'Westkopf', 500, 1120, 680);
const bereich: Lupenbild = { ...horbBild, name: 'B_1', hoehe: Math.round(1120 * 278 / 500) };
const paket: Stellwerkspaket = {
  format: 1, id: 'rottweil', name: 'Rottweil', version: '1.0.0', bauart: 'l90', bezirk: '', beginn: 3.5 * 3600, dwegAufloesezeit: 40, bahnhoefe: [{ id: '18', name: 'Horb' }],
  // Kürzel nach Ril 100. Lage der Punkte gerundet, das Kürzel der Abstellanlage ist erfunden.
  betriebsstellen: [
    { id: 'TET', name: 'Eutingen im Gäu', km: 8, strecke: '18TET', strecken: ['18TET', '18TETG'], ort: [8.7497, 48.4795] }, { id: 'TEY', name: 'Eyach', km: 7.9, strecke: '18TEY', ort: [8.7825, 48.4464] }, { id: 'TMUE', name: 'Mühlen (b Horb)', km: 3.3, halt: 'Mühlen', ort: [8.7269, 48.4499] },
    { id: 'THB', name: 'Horb', km: 0, bahnhof: '18', ort: [8.6925, 48.444] }, { id: 'ABST', name: 'Abstellanlage Horb', km: 1, strecke: '18ABST', ort: [8.68, 48.436] }, { id: 'TSUL', name: 'Sulz (Neckar)', km: 13, strecke: '18TSUL', strecken: ['18TSUL', '18TSULG'], ort: [8.6313, 48.3626] },
  ],
  verlaeufe: [{ name: 'Eutingen – Horb – Sulz', strecke: 'Gäubahn', stellen: [{ id: 'TET', km: 0 }, { id: 'THB', km: 9 }, { id: 'TSUL', km: 22 }] }, { name: 'Eyach – Horb', strecke: '4600', stellen: [{ id: 'TEY', km: 72.4 }, { id: 'TMUE', km: 77 }, { id: 'THB', km: 80.3 }] }],
  abschnitte: horb.abschnitte, weichen: horb.weichen, signale: horb.signale, halttafeln: horb.halttafeln, strecken: horb.strecken, fahrstrassen: horb.fahrstrassen,
  fahrplan: fahrplanHorb(new Date('2027-01-14T00:00Z')), fahrplanjahr: fahrplanjahr(), echtzeit: true, ansichten: { lupe: l1, lupen: [l1, l2], bereichsuebersicht: bereich },
  quelle: 'Gleise, Weichen, Signale: © OpenStreetMap-Mitwirkende, ODbL 1.0, Stand 31.12.2026. Fahrplan: Kursbuch 2027, Tabellen 740 und 774, Abfahrtstafel Horb',
  annahmen: ['Rottweil selbst und weitere ferngesteuerte Bahnhöfe fehlen noch', 'Bauart L90 für die Anzeige, der Hersteller in Horb ist nicht bekannt', ...horb.annahmen, 'Kilometer und Lage der Betriebsstellen in LeiDis'],
};
writeFileSync(new URL('../stellwerke/rottweil.json', import.meta.url), JSON.stringify(paket) + '\n');
