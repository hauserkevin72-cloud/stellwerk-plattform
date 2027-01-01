// Eine laufende Simulation. Jedes Konto hat seine eigene mit eigenen Spielständen.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Kern, TAKTE_JE_SEKUNDE } from '../kern/kern.ts';
import { betriebstag, tagesplan, uebernimm } from '../kern/echtzeit.ts';
import { leidisBild, leidisEingabe } from '../kern/leidis.ts';
import { anbietefelder, anzeige } from '../kern/zugnummern.ts';
import { risBild, risEingabe } from '../kern/ris.ts';
import { zuglage } from '../kern/zuglage.ts';
import { rufeEntstoerer, schalteEreignisse, zeigeEreignisse } from '../kern/ereignisse.ts';
import { Bedienplatz } from '../kern/bedienplatz.ts';
import { Funk, leererFunk } from '../kern/funk.ts';
import type { Bauartprofil, FahrplanEintrag, Stellwerkspaket, StreckenDaten, Zustand } from '../kern/typen.ts';

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
export const STELLWERKE = [{ id: 'rottenburg', name: 'Rottenburg (Neckar)', art: 'Bauart L90', text: 'Vier Bahnhöfe zwischen Tübingen und Horb: Kilchberg, Rottenburg, Bieringen und Eyach' }, { id: 'rottweil', name: 'Rottweil', art: 'Bauart L90', text: 'Im Aufbau. Spielbar ist der ferngesteuerte Bahnhof Horb mit Gäubahn und RB 74' }, { id: 'lindental', name: 'Lindental (Testbahnhof)', art: 'Bauart Siemens', text: 'Erfundener kleiner Bahnhof zum Üben' }, { id: 'uebung', name: 'Testhausen (Übungsstellwerk)', art: 'Bauart L90', text: 'Erfundener Bahnhof mit vier Gleisen, Bahnübergang, Gleisanschluss und eigenem Fahrplan' }];

/** Bis zu so vielen Sekunden Rückstand holt das Spiel nach. Danach hat die Automatik den Dienst geführt. */
const NACHHOLEN = 120;

export class Spiel {
  wurzel: string; ordner: string; datei = ''; tempo = 1; pause = false; gefahren = 0; sekunden = 0; private rest = 0;
  paket!: Stellwerkspaket; profil!: Bauartprofil; kern!: Kern; platz!: Bedienplatz; funk!: Funk;
  /** Nach einem Datumswechsel brauchen die Fenster den neuen Fahrplan. */
  neuerTag = false; private jetzt: () => Date;
  constructor(wurzel: string, ordner: string, id: string, jetzt = () => new Date()) { this.jetzt = jetzt; this.wurzel = wurzel; this.ordner = ordner; mkdirSync(ordner, { recursive: true }); this.oeffne(id); }
  oeffne(id: string) {
    this.paket = json(resolve(this.wurzel, `stellwerke/${id}.json`)); this.profil = json(resolve(this.wurzel, `profile/${this.paket.bauart}.json`)); this.datei = resolve(this.ordner, id + '.json');
    this.setze(this.paket.echtzeit ? this.ladeEchtzeit() : this.lade()); this.tempo = 1; this.pause = false; this.rest = 0;
  }
  private setze(k: Kern) { this.kern = k; this.paket = k.paket; this.platz = new Bedienplatz(k); this.funk = new Funk(k); this.funk.z.gespraech = null; }
  private ladeEchtzeit(): Kern {
    const { tag, zeit } = betriebstag(this.paket, this.jetzt()); let alt = null; try { if (existsSync(this.datei)) alt = json(this.datei); } catch (e) { console.error('Spielstand nicht geladen:', (e as Error).message); }
    if (alt?.version === this.paket.version && alt.tag === tag) { const k = new Kern({ ...this.paket, fahrplan: tagesplan(this.paket, tag) }, this.profil, alt); if (Math.abs(zeit - k.zeit) <= NACHHOLEN) return k; }
    return this.dienstbeginn(tag, zeit, alt);
  }
  /** Neuer Dienst: Der Schalter für Ereignisse und die Rufliste bleiben, Gespräche und laufende Ereignisse enden. Eingaben im RIS gelten am selben Tag weiter. Solange die Automatik fährt, entstehen keine. */
  private dienstbeginn(tag: string, zeit: number, alt: Zustand | null): Kern {
    const k = uebernimm(this.paket, this.profil, tag, zeit, alt?.version === this.paket.version && alt.tag === tag ? alt.ris : undefined); if (alt?.leidis && alt.version === this.paket.version && alt.tag === tag) k.z.leidis = alt.leidis; if (alt?.ereignisse?.an) schalteEreignisse(k, true, Math.floor(Math.random() * 2 ** 32));
    if (alt?.funk) k.z.funk = { ...leererFunk(), nr: alt.funk.nr, verlauf: alt.funk.verlauf, ...(alt.tag === tag ? { befehlNr: alt.funk.befehlNr ?? 0, befehle: alt.funk.befehle ?? [] } : {}) }; return k;
  }
  /** Führt die Spieluhr der echten Uhr nach. */
  private folgeUhr() {
    const { tag, zeit } = betriebstag(this.paket, this.jetzt()), rest = zeit - this.kern.zeit;
    if (tag !== this.kern.z.tag || Math.abs(rest) > NACHHOLEN) { this.neuerTag ||= tag !== this.kern.z.tag; const zw = this.kern.z.zaehlwerk; this.setze(this.dienstbeginn(tag, zeit, this.kern.z)); this.kern.z.zaehlwerk = zw; return 0; }
    return Math.max(0, Math.round(rest * TAKTE_JE_SEKUNDE));
  }
  private lade(): Kern {
    if (!existsSync(this.datei)) return new Kern(this.paket, this.profil);
    // Ein Spielstand einer älteren Stellwerksversion wird aufgehoben, aber nicht geladen.
    try { return new Kern(this.paket, this.profil, json(this.datei)); } catch (e) { console.error('Spielstand nicht geladen:', (e as Error).message); renameSync(this.datei, `${this.datei}.alt-${Date.now()}`); return new Kern(this.paket, this.profil); }
  }
  speichere() { writeFileSync(this.datei + '.neu', JSON.stringify(this.kern.z)); renameSync(this.datei + '.neu', this.datei); }
  laufe(sekunden: number) {
    if (this.paket.echtzeit) { this.sekunden += sekunden; this.rest = this.folgeUhr(); } else { if (this.pause) return; this.sekunden += sekunden; this.rest += sekunden * (this.funk.aktiv ? 1 : this.tempo) * TAKTE_JE_SEKUNDE; }
    while (this.rest >= 1) { const vorher = this.kern.z.zuege; this.kern.takt(); this.funk.takt(); this.rest--; if (this.kern.z.zuege !== vorher) this.gefahren += vorher.filter(z => !this.kern.z.zuege.includes(z)).length; }
  }
  handle(typ: string, w: unknown) {
    const { platz, kern } = this; if (this.paket.echtzeit && (typ === 'tempo' || typ === 'pause')) return;
    switch (typ) {
      case 'eingabe': if (typeof w === 'string') platz.setze(w); break;
      case 'verarbeiten': platz.verarbeiten(); this.speichere(); break; case 'kf1': platz.kf1(); break; case 'kf2': platz.kf2(); this.speichere(); break;
      case 'ruecknehmen': platz.ruecknehmen(); break; case 'abbrechen': platz.abbrechen(); break; case 'quittieren': kern.quittieren(); break;
      case 'tempo': if (w === 1 || w === 2 || w === 4 || w === 8) this.tempo = w; break; case 'pause': this.pause = w === true; break;
      case 'waehle': { const z = (w ?? {}) as { art?: unknown; id?: unknown }; this.funk.waehle(String(z.art), String(z.id)); break; } case 'nummer': if (typeof w === 'string') this.funk.waehleNummer(w); break;
      case 'annehmen': this.funk.annehmen(typeof w === 'number' ? w : undefined); break; case 'auflegen': this.funk.auflegen(); break; case 'entwurf': this.funk.setzeEntwurf(w); break; case 'sage': if (typeof w === 'string') this.funk.sage(w); break;
      case 'ereignisse': if (typeof w === 'boolean') { schalteEreignisse(kern, w, Math.floor(Math.random() * 2 ** 32)); this.speichere(); } break;
      case 'entstoerer': if (typeof w === 'number') { rufeEntstoerer(kern, w); this.speichere(); } break;
    }
  }
  leidis(w: Record<string, unknown>) { const a = leidisEingabe(this.kern, w); if (a.ok) this.speichere(); return a; }
  leidisLage() { return JSON.stringify({ typ: 'leidis', ...leidisBild(this.kern) }); }
  ris(w: Record<string, unknown>) { const a = risEingabe(this.kern, w); if (a.ok) this.speichere(); return a; }
  risLage() { return JSON.stringify({ typ: 'ris', ...risBild(this.kern) }); }
  lage(sprache: object = {}) {
    const { kern, paket, platz } = this;
    return JSON.stringify({
      typ: 'lage', zeit: kern.zeit, tempo: this.tempo, pause: this.pause,
      abschnitte: Object.fromEntries(Object.keys(kern.z.abschnitte).map(id => [id, { belegt: kern.belegt(id), weg: kern.beansprucht(id), verschluss: kern.verschluss(id), befahrsperre: kern.befahrGesperrt(id), merk: kern.z.merkhinweise[id] ?? [] }])),
      weichen: kern.z.weichen, signale: kern.z.signale, strecken: kern.z.strecken,
      fahrstrassen: kern.z.fahrstrassen.map(f => ({ ...f, start: kern.daten(f.id).start, ziel: kern.daten(f.id).ziel, strecke: kern.daten(f.id).strecke ?? null, art: kern.daten(f.id).art })),
      lkGesperrt: kern.z.lkGesperrt, lkBahnhof: kern.z.lkBahnhof ?? [], bue: kern.z.bue, schluessel: kern.z.schluessel ?? {}, anbieten: anbietefelder(kern), ereignisse: zeigeEreignisse(kern),
      zuege: [
        ...kern.z.zuege.map(z => ({ nr: z.nr, zn: anzeige(z), ort: z.spur.at(-1), halt: z.steht, angeboten: false, richtung: z.richtung })),
        ...paket.fahrplan.filter((x: FahrplanEintrag) => kern.kommt(x.nr) && paket.strecken.some(t => t.id === x.von) && x.einbruch - kern.zeit < 120).map((x: FahrplanEintrag) => ({ nr: x.nr, ort: paket.strecken.find((t: StreckenDaten) => t.id === x.von)!.abschnitt, halt: false, angeboten: true })),
      ],
      meldungen: kern.z.meldungen.slice(-60), zaehlwerk: kern.z.zaehlwerk,
      zuglagen: Object.fromEntries(paket.fahrplan.map(p => [p.nr, zuglage(kern, p)] as const).filter(([, l]) => l[0] || l[1] > 0)),
      funk: { ...this.funk.lage(), sprache }, platz: { eingabe: platz.eingabe, kf: platz.kf, antwort: platz.antwort },
    });
  }
  aufbau() {
    const p = this.paket;
    return JSON.stringify({ typ: 'aufbau', paket: { name: p.name, bezirk: p.bezirk, ansichten: p.ansichten, signale: p.signale, strecken: p.strecken, halttafeln: p.halttafeln, fahrplan: p.fahrplan, echtzeit: p.echtzeit ?? false, tag: this.kern.z.tag ?? '', gleisorte: Object.fromEntries(p.abschnitte.filter(a => a.bahnhof).map(a => [a.id, p.bahnhoefe?.find(b => b.id === a.bahnhof)?.name ?? p.name])), bahnuebergaenge: p.bahnuebergaenge ?? [], bahnhoefe: p.bahnhoefe ?? [], quelle: p.quelle ?? '', fahrstrassen: p.fahrstrassen.map(f => ({ id: f.id, fahrweg: f.fahrweg, durchrutschweg: f.durchrutschweg })), stellwerk: p.id }, profil: this.profil, auswahl: STELLWERKE });
  }
}
