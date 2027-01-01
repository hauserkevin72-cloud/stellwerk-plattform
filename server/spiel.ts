// Eine laufende Simulation. Jedes Konto hat seine eigene mit eigenen Spielständen.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Kern, TAKTE_JE_SEKUNDE } from '../kern/kern.ts';
import { zuglage } from '../kern/zuglage.ts';
import { rufeEntstoerer, schalteEreignisse, zeigeEreignisse } from '../kern/ereignisse.ts';
import { Bedienplatz } from '../kern/bedienplatz.ts';
import { Funk } from '../kern/funk.ts';
import { Gehoer } from '../kern/gehoer.ts';
import type { Bauartprofil, FahrplanEintrag, Stellwerkspaket, StreckenDaten, ZugZustand } from '../kern/typen.ts';

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
export const STELLWERKE = [{ id: 'rottenburg', name: 'Rottenburg (Neckar)', art: 'Bauart L90', text: 'Vier Bahnhöfe zwischen Tübingen und Horb: Kilchberg, Rottenburg, Bieringen und Eyach' }, { id: 'lindental', name: 'Lindental (Testbahnhof)', art: 'Bauart Siemens', text: 'Erfundener kleiner Bahnhof zum Üben' }];

export class Spiel {
  wurzel: string; ordner: string; datei = ''; tempo = 1; pause = false; gefahren = 0; sekunden = 0; private rest = 0;
  paket!: Stellwerkspaket; profil!: Bauartprofil; kern!: Kern; platz!: Bedienplatz; gehoer!: Gehoer; funk!: Funk;
  constructor(wurzel: string, ordner: string, id: string) { this.wurzel = wurzel; this.ordner = ordner; mkdirSync(ordner, { recursive: true }); this.oeffne(id); }
  oeffne(id: string) {
    this.paket = json(resolve(this.wurzel, `stellwerke/${id}.json`)); this.profil = json(resolve(this.wurzel, `profile/${this.paket.bauart}.json`)); this.datei = resolve(this.ordner, id + '.json');
    this.kern = this.lade(); this.funk = new Funk(this.kern); this.funk.z.gespraech = null; this.gehoer = new Gehoer(this.paket); this.platz = new Bedienplatz(this.kern); this.tempo = 1; this.pause = false; this.rest = 0;
  }
  private lade(): Kern {
    if (!existsSync(this.datei)) return new Kern(this.paket, this.profil);
    // Ein Spielstand einer älteren Stellwerksversion wird aufgehoben, aber nicht geladen.
    try { return new Kern(this.paket, this.profil, json(this.datei)); } catch (e) { console.error('Spielstand nicht geladen:', (e as Error).message); renameSync(this.datei, `${this.datei}.alt-${Date.now()}`); return new Kern(this.paket, this.profil); }
  }
  speichere() { writeFileSync(this.datei + '.neu', JSON.stringify(this.kern.z)); renameSync(this.datei + '.neu', this.datei); }
  laufe(sekunden: number) {
    if (this.pause) return; this.sekunden += sekunden; this.rest += sekunden * (this.funk.aktiv ? 1 : this.tempo) * TAKTE_JE_SEKUNDE; // Gespräche laufen in Echtzeit
    while (this.rest >= 1) { const vorher = this.kern.z.zuege; this.kern.takt(); this.funk.takt(); this.rest--; if (this.kern.z.zuege !== vorher) this.gefahren += vorher.filter(z => !this.kern.z.zuege.includes(z)).length; }
  }
  handle(typ: string, w: unknown) {
    const { platz, kern } = this;
    switch (typ) {
      case 'eingabe': if (typeof w === 'string') platz.setze(w); break;
      case 'verarbeiten': platz.verarbeiten(); this.speichere(); break; case 'kf1': platz.kf1(); break; case 'kf2': platz.kf2(); this.speichere(); break;
      case 'ruecknehmen': platz.ruecknehmen(); break; case 'abbrechen': platz.abbrechen(); break; case 'quittieren': kern.quittieren(); break;
      case 'tempo': if (w === 1 || w === 2 || w === 4 || w === 8) this.tempo = w; break; case 'pause': this.pause = w === true; break;
      case 'waehle': { const z = (w ?? {}) as { art?: unknown; id?: unknown }; this.funk.waehle(String(z.art), String(z.id)); break; } case 'nummer': if (typeof w === 'string') this.funk.waehleNummer(w); break;
      case 'annehmen': this.funk.annehmen(typeof w === 'number' ? w : undefined); break; case 'auflegen': this.funk.auflegen(); break; case 'sage': if (typeof w === 'string') this.funk.sage(w); break;
      case 'ereignisse': if (typeof w === 'boolean') { schalteEreignisse(kern, w, Math.floor(Math.random() * 2 ** 32)); this.speichere(); } break;
      case 'entstoerer': if (typeof w === 'number') { rufeEntstoerer(kern, w); this.speichere(); } break;
    }
  }
  /** Türen schließen kurz vor der Abfahrt. Nur für die Geräusche. */
  private tuerOffen(z: ZugZustand) {
    if (!z.steht) return false; const p = this.paket.fahrplan.find(x => x.nr === z.plan);
    return this.kern.zeit < Math.max(z.haltBis, p?.halte?.[z.haltNr ?? 0]?.abfahrt ?? p?.abfahrt ?? 0) - 6;
  }
  lage(sprache: object = {}) {
    const { kern, paket, platz } = this;
    return JSON.stringify({
      typ: 'lage', zeit: kern.zeit, tempo: this.tempo, pause: this.pause,
      abschnitte: Object.fromEntries(Object.keys(kern.z.abschnitte).map(id => [id, { belegt: kern.belegt(id), weg: kern.beansprucht(id), verschluss: kern.verschluss(id), befahrsperre: kern.befahrGesperrt(id), merk: kern.z.merkhinweise[id] ?? [] }])),
      weichen: kern.z.weichen, signale: kern.z.signale, strecken: kern.z.strecken,
      fahrstrassen: kern.z.fahrstrassen.map(f => ({ ...f, start: kern.daten(f.id).start, ziel: kern.daten(f.id).ziel, strecke: kern.daten(f.id).strecke ?? null, art: kern.daten(f.id).art })),
      lkGesperrt: kern.z.lkGesperrt, lkBahnhof: kern.z.lkBahnhof ?? [], bue: kern.z.bue, ereignisse: zeigeEreignisse(kern),
      zuege: [
        ...kern.z.zuege.map(z => ({ nr: z.nr, ort: z.spur.at(-1), halt: z.steht, angeboten: false, richtung: z.richtung, v: Math.round(z.v * 36) / 10, laenge: z.laenge, tuer: this.tuerOffen(z), meter: this.gehoer.entfernung(z) })),
        ...paket.fahrplan.filter((x: FahrplanEintrag) => kern.z.offen.includes(x.nr) && paket.strecken.some(t => t.id === x.von) && x.einbruch - kern.zeit < 120).map((x: FahrplanEintrag) => ({ nr: x.nr, ort: paket.strecken.find((t: StreckenDaten) => t.id === x.von)!.abschnitt, halt: false, angeboten: true })),
      ],
      meldungen: kern.z.meldungen.slice(-60), zaehlwerk: kern.z.zaehlwerk,
      zuglagen: Object.fromEntries(paket.fahrplan.map(p => [p.nr, zuglage(kern, p)] as const).filter(([, l]) => l[0] || l[1] > 0)),
      funk: { ...this.funk.lage(), sprache }, platz: { eingabe: platz.eingabe, kf: platz.kf, antwort: platz.antwort },
    });
  }
  aufbau() {
    const p = this.paket;
    return JSON.stringify({ typ: 'aufbau', paket: { name: p.name, bezirk: p.bezirk, ansichten: p.ansichten, signale: p.signale, strecken: p.strecken, halttafeln: p.halttafeln, fahrplan: p.fahrplan, gleisorte: Object.fromEntries(p.abschnitte.filter(a => a.bahnhof).map(a => [a.id, p.bahnhoefe?.find(b => b.id === a.bahnhof)?.name ?? p.name])), bahnuebergaenge: p.bahnuebergaenge ?? [], bahnhoefe: p.bahnhoefe ?? [], quelle: p.quelle ?? '', fahrstrassen: p.fahrstrassen.map(f => ({ id: f.id, fahrweg: f.fahrweg, durchrutschweg: f.durchrutschweg })), stellwerk: p.id, weichenorte: Object.fromEntries(p.weichen.map(w => [w.id, w.bahnhof ?? ''])), bueorte: Object.fromEntries((p.bahnuebergaenge ?? []).map(b => [b.id, p.abschnitte.find(a => a.id === b.abschnitt)?.bahnhof ?? ''])) }, profil: this.profil, auswahl: STELLWERKE });
  }
}
