import type { Antwort, Bauartprofil, FahrstrassenDaten, FahrstrassenZustand, Lage, Meldung, Richtung, SignalDaten, SignalZustand, Stellwerkspaket, StreckenDaten, WeichenDaten, Zustand, ZugZustand, AbschnittDaten } from './typen.ts';
import { pruefePaket } from './pruefung.ts';

export const TAKTE_JE_SEKUNDE = 10;
const DT = 1 / TAKTE_JE_SEKUNDE, ANFAHREN = 0.6, BREMSEN = 0.7;
const kmh = (v: number) => v / 3.6;
const ja = (text: string): Antwort => ({ ok: true, text });
const nein = (text: string): Antwort => ({ ok: false, text });

/** Stellwerkskern: kennt weder Bildschirm noch Spieler. Gleicher Zustand und gleiche Befehle ergeben immer dasselbe Ergebnis. */
export class Kern {
  readonly paket: Stellwerkspaket; readonly profil: Bauartprofil; z: Zustand;
  private abschnitte: Map<string, AbschnittDaten>; private weichen: Map<string, WeichenDaten>; private signale: Map<string, SignalDaten>;
  private strecken: Map<string, StreckenDaten>; private fstr: Map<string, FahrstrassenDaten>;

  constructor(paket: Stellwerkspaket, profil: Bauartprofil, zustand?: Zustand) {
    const fehler = pruefePaket(paket);
    if (fehler.length) throw new Error(`Stellwerkspaket ${paket.id} ist fehlerhaft:\n${fehler.join('\n')}`);
    if (paket.bauart !== profil.id) throw new Error(`Paket ${paket.id} braucht das Bauartprofil ${paket.bauart}`);
    if (zustand && (zustand.paket !== paket.id || zustand.version !== paket.version)) throw new Error('Spielstand gehört zu einem anderen Stellwerk oder einer anderen Version');
    this.paket = paket; this.profil = profil;
    this.abschnitte = new Map(paket.abschnitte.map(x => [x.id, x])); this.weichen = new Map(paket.weichen.map(x => [x.id, x]));
    this.signale = new Map(paket.signale.map(x => [x.id, x])); this.strecken = new Map(paket.strecken.map(x => [x.id, x]));
    this.fstr = new Map(paket.fahrstrassen.map(x => [x.id, x]));
    this.z = zustand ?? {
      paket: paket.id, version: paket.version, takt: 0,
      abschnitte: Object.fromEntries([...paket.abschnitte, ...paket.weichen].map(x => [x.id, { zaehler: 0, letzteZaehlung: null, zaehlfehler: 0 }])),
      weichen: Object.fromEntries(paket.weichen.map(x => [x.id, { lage: 'plus', soll: 'plus', rest: 0, gesperrt: false, befahrsperre: false, aufgefahren: false, gestoert: false }])),
      signale: Object.fromEntries(paket.signale.map(x => [x.id, { begriff: 'Halt', vmax: 0, gesperrt: false, sb: false }])),
      strecken: Object.fromEntries(paket.strecken.map(x => [x.id, { erlaubnis: x.erlaubnisZuBeginn, vorgeblockt: false }])),
      fahrstrassen: [], zuege: [], offen: paket.fahrplan.map(x => x.nr), meldungen: [], meldungsNr: 0, zaehlwerk: 0,
    };
  }

  get zeit() { return this.paket.beginn + this.z.takt * DT; }
  belegt(id: string) { return this.z.abschnitte[id]!.zaehler !== 0; }
  daten(id: string) { return this.fstr.get(id)!; }
  meldung(art: Meldung['art'], text: string) {
    this.z.meldungen.push({ nr: ++this.z.meldungsNr, zeit: this.zeit, art, text, quittiert: art !== 'stoerung' });
    if (this.z.meldungen.length > 300) this.z.meldungen.shift();
  }
  quittieren() { for (const m of this.z.meldungen) m.quittiert = true; }

  // ---------- Verschluss ----------
  private haelt(f: FahrstrassenZustand, id: string): 'fahrweg' | 'dweg' | null {
    const d = this.daten(f.id), i = d.fahrweg.indexOf(id);
    if (i >= 0 && !f.aufgeloest[i]) return 'fahrweg';
    return f.dweg && d.durchrutschweg.includes(id) ? 'dweg' : null;
  }
  verschlossen(id: string) { return this.z.fahrstrassen.some(f => this.haelt(f, id)); }
  /** Farbe des Fahrwegs im Gleisbild. */
  beansprucht(id: string): 'zug' | 'rangier' | null {
    const f = this.z.fahrstrassen.find(x => this.haelt(x, id) === 'fahrweg'); return f ? this.daten(f.id).art : null;
  }

  // ---------- Bedienung ----------
  kfPflichtig(text: string): boolean { return this.profil.befehle[text.trim().toUpperCase().split(',')[0]!]?.kf ?? false; }

  /** Nimmt einen Bedienbefehl an. KF-Pflicht prüft der Bedienplatz, `kf` bestätigt die abgeschlossene Freigabe. */
  bediene(eingabe: string, kf = false): Antwort {
    const text = eingabe.trim().toUpperCase();
    const a = this.fuehreAus(text, kf);
    this.meldung(a.ok ? 'bedienung' : 'abgelehnt', a.text ? `${text}: ${a.text}` : text);
    return a;
  }

  private fuehreAus(text: string, kf: boolean): Antwort {
    if (!text) return nein('Eingabe ist leer');
    if (!text.includes(',')) {
      for (const [trenner, art] of [[this.profil.trennerZug, 'zug'], [this.profil.trennerRangier, 'rangier']] as const) {
        const t = text.split(trenner);
        if (t.length === 2) {
          const d = this.paket.fahrstrassen.find(x => x.art === art && x.start === t[0] && x.ziel === t[1]);
          return d ? this.stelleFahrstrasse(d) : nein('Fahrstraße ist nicht projektiert');
        }
      }
      return nein('Befehl ist unbekannt');
    }
    const [k, id, ...mehr] = text.split(',') as [string, string, ...string[]];
    if (this.profil.nichtVerfuegbar[k]) return nein('noch nicht verfügbar');
    const b = this.profil.befehle[k];
    if (!b || mehr.length) return nein('Befehl ist unbekannt');
    const vorhanden = b.element === 'weiche' ? this.weichen.has(id) : b.element === 'signal' ? this.signale.has(id) : b.element === 'strecke' ? this.strecken.has(id) : id in this.z.abschnitte;
    if (!vorhanden) return nein('Element ist unbekannt');
    if (b.kf && !kf) return nein('Kommandofreigabe fehlt');
    if (b.kf) this.z.zaehlwerk++;
    return b.element === 'weiche' ? this.weichenbefehl(k, id) : b.element === 'signal' ? this.signalbefehl(k, id) : k === 'EA' ? this.erlaubnisabgabe(id) : this.achszaehlgrundstellung(id);
  }

  private weichenbefehl(k: string, id: string): Antwort {
    const w = this.z.weichen[id]!, andere: Lage = w.soll === 'plus' ? 'minus' : 'plus';
    switch (k) {
      case 'WUS': if (w.gesperrt) return nein('ist bereits gesperrt'); w.gesperrt = true; return ja('');
      case 'WUE': if (!w.gesperrt) return nein('ist nicht gesperrt'); w.gesperrt = false; return ja('');
      case 'FSP': if (this.verschlossen(id)) return nein('Weiche ist verschlossen'); w.befahrsperre = true; return ja('');
      case 'FESP': if (!w.befahrsperre) return nein('ist nicht gesperrt'); w.befahrsperre = false; return ja('');
    }
    if (this.verschlossen(id)) return nein('Weiche ist verschlossen');
    if (w.gesperrt) return nein('Weiche ist gegen Umstellen gesperrt');
    if (k !== 'AWU' && w.aufgefahren) return nein('Weiche ist aufgefahren');
    if (k === 'AWU' && !w.aufgefahren) return nein('Weiche ist nicht aufgefahren');
    if (k !== 'WHU' && this.belegt(id)) return nein('Weiche ist besetzt');
    if (w.rest > 0) return nein('Weiche läuft bereits');
    w.aufgefahren = false; this.stelleWeiche(id, andere); return ja('');
  }
  private stelleWeiche(id: string, lage: Lage) { const w = this.z.weichen[id]!; w.soll = lage; w.lage = null; w.rest = this.weichen.get(id)!.laufzeit; }

  private signalbefehl(k: string, id: string): Antwort {
    const s = this.z.signale[id]!, d = this.signale.get(id)!, f = this.z.fahrstrassen.find(x => this.daten(x.id).start === id);
    switch (k) {
      case 'HAGT': this.halt(id); if (f) f.signalVerbraucht = true; s.sb = false; return ja('');
      case 'SS': if (s.gesperrt) return nein('ist bereits gesperrt'); this.halt(id); if (f) f.signalVerbraucht = true; s.sb = false; s.gesperrt = true; return ja('');
      case 'SE': if (!s.gesperrt) return nein('ist nicht gesperrt'); s.gesperrt = false; return ja('');
      case 'SBE':
        if (!d.sb) return nein('Selbststellbetrieb ist nicht projektiert');
        if (!f || f.id !== d.sb || f.phase !== 'festgelegt') return nein('Fahrstraße für Selbststellbetrieb ist nicht eingestellt');
        if (s.sb) return nein('ist bereits eingeschaltet'); s.sb = true; return ja('');
      case 'SBA': if (!s.sb) return nein('ist nicht eingeschaltet'); s.sb = false; return ja('');
      case 'FA':
        if (!f) return nein('keine Fahrstraße eingestellt');
        if (f.befahren.some(Boolean)) return nein('Fahrstraße ist befahren');
        if (f.phase === 'festgelegt' && s.begriff !== 'Halt' && this.belegt(d.abschnitt)) return nein('Zug im Annäherungsbereich');
        this.loese(f); return ja('');
      default: // FHA
        if (!f) return nein('keine Fahrstraße eingestellt');
        if (s.begriff !== 'Halt') return nein('Signal zeigt Fahrt');
        this.loese(f); return ja('');
    }
  }
  private loese(f: FahrstrassenZustand) {
    const d = this.daten(f.id); this.halt(d.start); this.z.signale[d.start]!.sb = false;
    for (const q of d.zwischensignale) this.halt(q);
    this.z.fahrstrassen = this.z.fahrstrassen.filter(x => x !== f);
  }
  private halt(id: string) { const s = this.z.signale[id]!; s.begriff = 'Halt'; s.vmax = 0; }

  private erlaubnisabgabe(id: string): Antwort {
    const s = this.z.strecken[id]!, d = this.strecken.get(id)!;
    if (s.erlaubnis !== 'eigen') return nein('Erlaubnis ist nicht vorhanden');
    if (this.belegt(d.abschnitt) || s.vorgeblockt) return nein('Strecke ist nicht frei');
    if (this.z.fahrstrassen.some(f => this.daten(f.id).strecke === id)) return nein('Ausfahrt ist eingestellt');
    s.erlaubnis = 'nachbar'; return ja('');
  }
  private achszaehlgrundstellung(id: string): Antwort {
    const a = this.z.abschnitte[id]!;
    if (a.zaehler === 0) return nein('Abschnitt ist frei');
    if (a.letzteZaehlung === 'ein') return nein('letzte Zählung war eine Einzählung');
    a.zaehler = 0; a.letzteZaehlung = null; return ja('');
  }

  // ---------- Fahrstraßen ----------
  private blockGrund(d: FahrstrassenDaten): string | null {
    if (!d.strecke) return null;
    const s = this.z.strecken[d.strecke]!;
    if (s.erlaubnis !== 'eigen') return 'Erlaubnis fehlt';
    return s.vorgeblockt || this.belegt(this.strecken.get(d.strecke)!.abschnitt) ? 'Block ist nicht frei' : null;
  }
  private fahrtGrund(f: FahrstrassenZustand, d: FahrstrassenDaten): string | null {
    if (this.z.signale[d.start]!.gesperrt) return 'Startsignal ist gesperrt';
    for (const [id, l] of Object.entries(d.lagen)) if (this.haelt(f, id) && (this.z.weichen[id]!.lage !== l || this.z.weichen[id]!.aufgefahren)) return `Weiche ${id} ist nicht in Endlage`;
    if (d.art === 'zug') for (const id of [...d.fahrweg, ...d.durchrutschweg]) if (this.belegt(id)) return `Abschnitt ${id} ist besetzt`;
    for (const q of d.flankenschutz) if (this.z.signale[q]!.begriff !== 'Halt') return `Flankenschutz durch ${q} fehlt`;
    return this.blockGrund(d);
  }

  private stelleFahrstrasse(d: FahrstrassenDaten): Antwort {
    const s = this.z.signale[d.start]!;
    const da = this.z.fahrstrassen.find(f => this.daten(f.id).start === d.start);
    if (da) {
      if (da.id !== d.id) return nein('vom Startsignal ist bereits eine Fahrstraße eingestellt');
      if (da.phase !== 'festgelegt' || s.begriff !== 'Halt') return nein('Fahrstraße ist bereits eingestellt');
      if (da.befahren.some(Boolean)) return nein('Fahrstraße ist befahren');
      const g = this.fahrtGrund(da, d); if (g) return nein(g);
      da.signalVerbraucht = false; return ja('');
    }
    if (s.gesperrt) return nein('Startsignal ist gesperrt');
    const wege = [...d.fahrweg, ...d.durchrutschweg];
    for (const id of wege) for (const f of this.z.fahrstrassen) {
      const h = this.haelt(f, id); if (!h) continue;
      // Die Weiterfahrt darf den Durchrutschweg der Einfahrt übernehmen, die an ihrem Startsignal endet.
      if (h === 'dweg' && this.daten(f.id).ziel === d.start && d.fahrweg.includes(id) && (d.lagen[id] === this.daten(f.id).lagen[id])) continue;
      return nein(`Abschnitt ${id} ist durch ${f.id} verschlossen`);
    }
    if (d.art === 'zug') for (const id of wege) if (this.belegt(id)) return nein(`Abschnitt ${id} ist besetzt`);
    for (const f of this.z.fahrstrassen) {
      if (this.daten(f.id).flankenschutz.includes(d.start)) return nein(`Startsignal gibt Flankenschutz für ${f.id}`);
    }
    for (const q of d.flankenschutz) if (this.z.signale[q]!.begriff !== 'Halt' || this.z.fahrstrassen.some(f => this.daten(f.id).start === q)) return nein(`Flankenschutz durch ${q} fehlt`);
    const stellen: [string, Lage][] = [];
    for (const id of wege) {
      const w = this.z.weichen[id]; if (!w) continue; const soll = d.lagen[id]!;
      if (w.befahrsperre) return nein(`Weiche ${id} ist gegen Befahren gesperrt`);
      if (w.aufgefahren) return nein(`Weiche ${id} ist aufgefahren`);
      if (w.soll === soll && (w.lage === soll || w.rest > 0)) continue;
      if (w.gesperrt) return nein(`Weiche ${id} ist gegen Umstellen gesperrt`);
      if (this.belegt(id)) return nein(`Weiche ${id} ist besetzt`);
      if (w.rest > 0) return nein(`Weiche ${id} läuft`);
      stellen.push([id, soll]);
    }
    const g = this.blockGrund(d); if (g) return nein(g);
    for (const [id, l] of stellen) this.stelleWeiche(id, l);
    this.z.fahrstrassen.push({ id: d.id, phase: 'lauf', seit: this.z.takt, befahren: d.fahrweg.map(() => false), aufgeloest: d.fahrweg.map(() => false), dweg: d.durchrutschweg.length > 0, dwegSeit: null, streckeBefahren: false, signalVerbraucht: false });
    return ja('');
  }

  private signalbild(d: FahrstrassenDaten): SignalZustand['begriff'] {
    if (d.art === 'rangier') return 'Sh1';
    return d.strecke || (this.z.signale[d.ziel]?.begriff ?? 'Halt').startsWith('Ks') ? 'Ks1' : 'Ks2';
  }

  private taktFahrstrassen() {
    for (const f of [...this.z.fahrstrassen]) {
      const d = this.daten(f.id), s = this.z.signale[d.start]!;
      if (f.phase === 'lauf') {
        if (Object.entries(d.lagen).every(([id, l]) => this.z.weichen[id]!.lage === l)) { f.phase = 'verschlossen'; f.seit = this.z.takt; }
        continue;
      }
      if (f.phase === 'verschlossen') {
        if (this.z.takt - f.seit >= TAKTE_JE_SEKUNDE && !this.fahrtGrund(f, d)) { f.phase = 'festgelegt'; f.seit = this.z.takt; } else continue;
      }
      // Befahren und abschnittsweise auflösen
      d.fahrweg.forEach((id, i) => {
        if (!f.befahren[i] && this.belegt(id) && (i === 0 || f.befahren[i - 1])) f.befahren[i] = true;
      });
      const letzter = d.fahrweg.length - 1;
      if (d.strecke && f.befahren[letzter] && this.belegt(this.strecken.get(d.strecke)!.abschnitt)) f.streckeBefahren = true;
      if (f.befahren[0]) f.signalVerbraucht = true;
      const zielErreicht = f.befahren[letzter] && d.fahrweg.slice(0, -1).every(id => !this.belegt(id));
      if (f.dweg && zielErreicht && f.dwegSeit === null) f.dwegSeit = this.z.takt;
      if (s.sb) {
        const durch = d.strecke ? f.streckeBefahren : f.befahren[letzter];
        if (durch && d.fahrweg.every(id => !this.belegt(id))) {
          f.befahren.fill(false); f.streckeBefahren = false; f.dwegSeit = null; f.signalVerbraucht = false;
        }
      } else {
        for (let i = 0; i <= letzter; i++) {
          if (f.aufgeloest[i]) continue;
          const frei = !this.belegt(d.fahrweg[i]!);
          const weiter = i < letzter ? frei && f.befahren[i + 1] : d.strecke ? frei && f.streckeBefahren : true;
          if (f.befahren[i] && weiter) f.aufgeloest[i] = true; else break;
        }
        if (f.dwegSeit !== null && (this.z.takt - f.dwegSeit >= this.paket.dwegAufloesezeit * TAKTE_JE_SEKUNDE || !this.belegt(d.fahrweg[letzter]!))) f.dweg = false;
        if (f.aufgeloest[letzter] && !f.dweg) { this.loese(f); continue; }
      }
      // Signal dauernd überwachen
      const grund = f.signalVerbraucht ? 'verbraucht' : this.fahrtGrund(f, d);
      const vorher = s.begriff;
      if (grund) {
        this.halt(d.start);
        if (vorher !== 'Halt' && !f.signalVerbraucht) { f.signalVerbraucht = true; this.meldung('stoerung', `Signal ${d.start} auf Halt gefallen: ${grund}`); }
      } else { s.begriff = this.signalbild(d); s.vmax = d.vmax; }
      if (!f.aufgeloest[0]) for (const q of d.zwischensignale) { const x = this.z.signale[q]!; if (grund && grund !== 'verbraucht') this.halt(q); else if (f.befahren[1]) this.halt(q); else if (s.begriff !== 'Halt' || f.befahren[0]) x.begriff = 'Sh1'; else this.halt(q); }
      else for (const q of d.zwischensignale) if (!this.z.fahrstrassen.some(x => x !== f && this.daten(x.id).start === q)) this.halt(q);
    }
  }

  private taktWeichen() {
    for (const [id, w] of Object.entries(this.z.weichen)) {
      if (w.rest <= 0) continue;
      w.rest = Math.max(0, w.rest - DT); if (w.rest > 1e-9) continue;
      w.rest = 0;
      if (w.gestoert) this.meldung('stoerung', `Weiche ${id} erreicht die Endlage nicht`); else w.lage = w.soll;
    }
  }

  // ---------- Block und Nachbarn ----------
  private taktStrecken() {
    for (const [id, d] of this.strecken) {
      const s = this.z.strecken[id]!, frei = !this.belegt(d.abschnitt);
      if (s.erlaubnis === 'eigen') {
        const ausfahrend = this.z.zuege.some(x => x.spur.includes(d.abschnitt) && x.richtung === d.seite);
        if (ausfahrend) s.vorgeblockt = true; else if (s.vorgeblockt && frei) s.vorgeblockt = false;
      } else if (frei) {
        // Der Nachbar gibt die Erlaubnis zurück, wenn er in den nächsten fünf Minuten keinen Zug hat.
        const eigener = this.paket.fahrplan.some(x => x.von === id && this.z.offen.includes(x.nr) && x.einbruch - this.zeit < 300);
        const gebraucht = this.paket.fahrplan.some(x => x.nach === id && this.z.zuege.some(q => q.plan === x.nr));
        if (!eigener && gebraucht) { s.erlaubnis = 'eigen'; this.meldung('betrieb', `Erlaubnis von ${d.nachbar} erhalten`); }
        const p = this.paket.fahrplan.find(x => x.von === id && this.z.offen.includes(x.nr) && x.einbruch <= this.zeit);
        if (p && s.erlaubnis === 'nachbar') {
          this.z.offen = this.z.offen.filter(x => x !== p.nr);
          this.setzeZug({ nr: p.nr, art: 'zug', richtung: d.seite === 'west' ? 'ost' : 'west', laenge: p.laenge, achsen: p.achsen, vmax: p.vmax, abschnitt: d.abschnitt, haltIn: p.gleis, plan: p.nr });
          this.meldung('betrieb', `Zugmeldung: Zug ${p.nr} ${d.nachbar} ab`);
        }
      }
    }
  }

  // ---------- Züge ----------
  setzeZug(o: { nr: string; art: 'zug' | 'rangier'; richtung: Richtung; laenge: number; achsen: number; vmax: number; abschnitt: string; haltIn?: string; plan?: string; mitte?: boolean }) {
    if (this.z.zuege.some(x => x.nr === o.nr)) throw new Error(`Zugnummer ${o.nr} ist bereits vergeben`);
    const l = this.laenge(o.abschnitt);
    const x: ZugZustand = { nr: o.nr, art: o.art, richtung: o.richtung, laenge: o.laenge, achsen: o.achsen, vmax: o.vmax, vzul: o.vmax, v: 0, spur: [o.abschnitt], pos: o.mitte ? l - 15 : 1, haltIn: o.haltIn ?? null, haltBis: 0, steht: false, plan: o.plan ?? null };
    this.z.zuege.push(x); this.zaehle(o.abschnitt, o.achsen, 'ein');
  }
  private laenge(id: string) { return (this.abschnitte.get(id) ?? this.weichen.get(id))!.laenge; }
  private zaehle(id: string, achsen: number, art: 'ein' | 'aus') {
    const a = this.z.abschnitte[id]!; let n = achsen;
    if (art === 'aus' && a.zaehlfehler) { n -= a.zaehlfehler; a.zaehlfehler = 0; }
    a.zaehler += art === 'ein' ? n : -n; a.letzteZaehlung = art;
  }
  private weiter(id: string, r: Richtung): string | null {
    const g = this.abschnitte.get(id); if (g) return g[r];
    const w = this.weichen.get(id)!; if (w.spitze === r) return w.spitzeNach;
    const l = this.z.weichen[id]!.lage; return l ? w[l] : null;
  }
  private signalAn(id: string, r: Richtung) { return this.paket.signale.find(s => s.abschnitt === id && s.richtung === r); }

  private taktZuege() {
    for (const x of [...this.z.zuege]) {
      // Zulässige Geschwindigkeit aus allen Bedingungen voraus
      let erlaubt = Math.min(x.vmax, x.vzul), weg = this.laenge(x.spur.at(-1)!) - x.pos, ort = x.spur.at(-1)!;
      const ziel = (d: number, v: number) => { erlaubt = Math.min(erlaubt, 3.6 * Math.sqrt(kmh(v) ** 2 + 2 * BREMSEN * Math.max(0, d))); };
      for (let n = 0; n < 12 && weg < 2500; n++) {
        if (x.haltIn === ort) { ziel(weg - 20, 0); break; }
        const s = this.signalAn(ort, x.richtung);
        if (s) {
          const q = this.z.signale[s.id]!;
          if (x.art === 'zug' ? (s.art !== 'sperr' && !q.begriff.startsWith('Ks')) : q.begriff !== 'Sh1') { ziel(weg - 10, 0); break; }
          if (x.art === 'zug' && s.art !== 'sperr') ziel(weg, q.vmax);
        }
        if (x.art === 'rangier' && this.paket.halttafeln.some(h => h.abschnitt === ort && h.richtung === x.richtung)) { ziel(weg - 10, 0); break; }
        const next = this.weiter(ort, x.richtung);
        if (!next) { if (this.weichen.has(ort)) ziel(weg - 5, 0); break; }
        ort = next; weg += this.laenge(next);
      }
      const v = kmh(erlaubt); x.v = x.v < v ? Math.min(v, x.v + ANFAHREN * DT) : Math.max(v, x.v - 1.5 * DT);
      if (x.v < 0.3 && v < 0.3) x.v = 0;
      // Fahrgastwechsel am Halteplatz
      if (x.haltIn === x.spur.at(-1) && x.v === 0) {
        if (!x.steht) { x.steht = true; x.haltBis = this.zeit + 30; this.meldung('betrieb', `Zug ${x.nr} in ${x.haltIn} angekommen`); }
        const p = this.paket.fahrplan.find(q => q.nr === x.plan);
        if (this.zeit >= Math.max(x.haltBis, p?.abfahrt ?? 0)) { x.haltIn = null; x.steht = false; }
        continue;
      }
      x.pos += x.v * DT;
      while (x.pos >= this.laenge(x.spur.at(-1)!)) {
        const von = x.spur.at(-1)!, nach = this.weiter(von, x.richtung), s = this.signalAn(von, x.richtung);
        if (!nach) {
          if (this.weichen.has(von)) { x.pos = this.laenge(von) - 0.1; x.v = 0; break; }
          break; // Zug verlässt den Stellbereich
        }
        if (s && s.art !== 'sperr' && x.art === 'zug') x.vzul = this.z.signale[s.id]!.vmax || 40;
        x.pos -= this.laenge(von); x.spur.push(nach); this.zaehle(nach, x.achsen, 'ein');
        const w = this.weichen.get(nach), wz = this.z.weichen[nach];
        if (w && wz && w.spitze === x.richtung && wz.lage !== null && w[wz.lage] !== von) {
          wz.aufgefahren = true; wz.lage = null; this.meldung('stoerung', `Weiche ${nach} aufgefahren`);
        }
      }
      // Zugschluss
      let rest = x.pos;
      for (let i = x.spur.length - 2; i >= 0; i--) {
        if (rest >= x.laenge) { for (const id of x.spur.splice(0, i + 1)) this.zaehle(id, x.achsen, 'aus'); break; }
        rest += this.laenge(x.spur[i]!);
      }
      const st = this.paket.strecken.find(q => q.abschnitt === x.spur[0]);
      if (st && x.spur.length === 1 && x.richtung === st.seite) {
        x.vzul = st.vmax;
        if (x.pos - x.laenge >= this.laenge(st.abschnitt)) {
          this.zaehle(st.abschnitt, x.achsen, 'aus'); this.z.zuege = this.z.zuege.filter(q => q !== x);
          this.meldung('betrieb', `Zugmeldung: Zug ${x.nr} in ${st.nachbar}`);
        }
      }
    }
  }

  takt() { this.z.takt++; this.taktWeichen(); this.taktStrecken(); this.taktZuege(); this.taktFahrstrassen(); }
  laufe(sekunden: number) { for (let i = 0; i < sekunden * TAKTE_JE_SEKUNDE; i++) this.takt(); }
}
