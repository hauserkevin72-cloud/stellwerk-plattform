import type { Antwort, Bauartprofil, FahrplanEintrag, FahrstrassenDaten, FahrstrassenZustand, Lage, Meldung, Richtung, SignalDaten, SignalZustand, Stellwerkspaket, StreckenDaten, WeichenDaten, Zustand, ZugZustand, AbschnittDaten } from './typen.ts';
import { pruefePaket } from './pruefung.ts';
import { taktEreignisse } from './ereignisse.ts';
import { eingefahren, taktZugnummern, zugnummernbefehl } from './zugnummern.ts';
import { flanke, type Flanke } from './flankenschutz.ts';

export const TAKTE_JE_SEKUNDE = 10;
/** Sekunden für Führerstandswechsel und neue Zugnummer. */
const WENDEZEIT = 90;
/** Sekunden bis der freigegebene Schlüssel entnommen wird, und Dauer der Arbeit mit ihm. Zeiten nach dem Handbuch von estw-simulator.de. */
const SCHLUESSEL_ENTNAHME = 20, SCHLUESSEL_DAUER = 180;
const DT = 1 / TAKTE_JE_SEKUNDE, ANFAHREN = 0.6, BREMSEN = 0.7;
const kmh = (v: number) => v / 3.6;
const ja = (text: string): Antwort => ({ ok: true, text });
const nein = (text: string): Antwort => ({ ok: false, text });

/** Stellwerkskern: kennt weder Bildschirm noch Spieler. Gleicher Zustand und gleiche Befehle ergeben immer dasselbe Ergebnis. */
export class Kern {
  readonly paket: Stellwerkspaket; readonly profil: Bauartprofil; z: Zustand;
  private abschnitte: Map<string, AbschnittDaten>; private weichen: Map<string, WeichenDaten>; private signale: Map<string, SignalDaten>;
  private strecken: Map<string, StreckenDaten>; private fstr: Map<string, FahrstrassenDaten>;
  /** Flankenschutz aus dem Gleisplan: für den Fahrweg und, solange er besteht, für den Durchrutschweg. */
  private flanken: Map<string, { weg: Flanke; dweg: Flanke }>;

  constructor(paket: Stellwerkspaket, profil: Bauartprofil, zustand?: Zustand) {
    const fehler = pruefePaket(paket);
    if (fehler.length) throw new Error(`Stellwerkspaket ${paket.id} ist fehlerhaft:\n${fehler.join('\n')}`);
    if (paket.bauart !== profil.id) throw new Error(`Paket ${paket.id} braucht das Bauartprofil ${paket.bauart}`);
    if (zustand && (zustand.paket !== paket.id || zustand.version !== paket.version)) throw new Error('Spielstand gehört zu einem anderen Stellwerk oder einer anderen Version');
    this.paket = paket; this.profil = profil;
    this.abschnitte = new Map(paket.abschnitte.map(x => [x.id, x])); this.weichen = new Map(paket.weichen.map(x => [x.id, x]));
    this.signale = new Map(paket.signale.map(x => [x.id, x])); this.strecken = new Map(paket.strecken.map(x => [x.id, x]));
    this.fstr = new Map(paket.fahrstrassen.map(x => [x.id, x]));
    this.flanken = new Map(paket.fahrstrassen.filter(x => x.art === 'zug').map(x => { const weg = flanke(paket, x, x.fahrweg); weg.signale = [...new Set([...x.flankenschutz, ...weg.signale])]; return [x.id, { weg, dweg: flanke(paket, x, x.durchrutschweg) }]; }));
    this.z = zustand ?? {
      paket: paket.id, version: paket.version, takt: 0,
      abschnitte: Object.fromEntries([...paket.abschnitte, ...paket.weichen].map(x => [x.id, { zaehler: 0, letzteZaehlung: null, zaehlfehler: 0 }])),
      weichen: Object.fromEntries(paket.weichen.map(x => [x.id, { lage: 'plus', soll: 'plus', rest: 0, gesperrt: false, befahrsperre: false, aufgefahren: false, gestoert: false }])),
      signale: Object.fromEntries(paket.signale.map(x => [x.id, { begriff: 'Halt', vmax: 0, gesperrt: false, sb: false, zsBis: 0 }])),
      strecken: Object.fromEntries(paket.strecken.map(x => [x.id, { erlaubnis: x.erlaubnisZuBeginn, vorgeblockt: false }])),
      fahrstrassen: [], zuege: [], offen: paket.fahrplan.map(x => x.nr), meldungen: [], meldungsNr: 0, zaehlwerk: 0, lkGesperrt: false, merkhinweise: {}, bue: {},
    };
    this.z.bue ??= {}; for (const x of this.uebergaenge) this.z.bue[x.id] ??= { zu: false, rest: 0, hand: false, dauer: false, frei: false, autoAus: false, seit: 0, zeit: false };
  }

  get uebergaenge() { return this.paket.bahnuebergaenge ?? []; }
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
  /** Lage, in der die Fahrstraße die Weiche als Schutzweiche festhält. */
  private schutzlage(f: FahrstrassenZustand, id: string): Lage | null { const s = this.daten(f.id).schutzweichen?.[id]; return s && this.haelt(f, s.fuer) ? s.lage : null; }
  verschlossen(id: string) { return this.z.fahrstrassen.some(f => this.haelt(f, id) || this.schutzlage(f, id)); }
  /** Farbe des Fahrwegs im Gleisbild. */
  beansprucht(id: string): 'zug' | 'rangier' | null {
    // Das Band läuft vom Ziel zum Start ein.
    const f = this.z.fahrstrassen.find(x => this.haelt(x, id) === 'fahrweg'); if (!f) return null; const d = this.daten(f.id);
    return f.phase === 'lauf' && (d.fahrweg.length - 1 - d.fahrweg.indexOf(id)) * 4 > this.z.takt - f.seit ? null : d.art;
  }
  /** Verschlussmelder und Weichenfarbe, auch im Durchrutschweg. `flanke`: Flankenschutz ist überwacht. */
  verschluss(id: string): { art: 'zug' | 'rangier' | null; flanke: boolean } {
    const f = this.z.fahrstrassen.find(x => x.phase !== 'lauf' && this.haelt(x, id)); return { art: f ? this.daten(f.id).art : null, flanke: !!f && f.phase === 'festgelegt' && this.daten(f.id).art === 'zug' };
  }

  // ---------- Bedienung ----------
  kfPflichtig(text: string): boolean { return this.profil.befehle[text.trim().toUpperCase().split(',')[0]!]?.kf ?? false; }

  /** Nimmt einen Bedienbefehl an. KF-Pflicht prüft der Bedienplatz, `kf` bestätigt die abgeschlossene Freigabe. */
  bediene(eingabe: string, kf = false): Antwort {
    const text = eingabe.trim().toUpperCase();
    // Elemente tragen die Bezirksnummer (22N1). Der Kern arbeitet ohne sie.
    const a = this.fuehreAus(text.replaceAll(new RegExp(`(^|[.,-])${this.paket.bezirk}(?=[A-Z])`, 'g'), '$1'), kf);
    this.meldung(a.ok ? 'bedienung' : 'abgelehnt', a.text ? `${text}: ${a.text}` : text);
    return a;
  }

  private fuehreAus(text: string, kf: boolean, umgehung = false): Antwort {
    if (!text) return nein('Eingabe ist leer');
    if (text.startsWith('S,')) {
      if (umgehung || text.slice(2).includes(',')) return nein('Befehl ist unbekannt');
      if (!kf) return nein('Kommandofreigabe fehlt');
      const a = this.fuehreAus(text.slice(2), kf, true); if (a.ok) this.z.zaehlwerk++; return a;
    }
    if (!text.includes(',')) {
      for (const [trenner, art] of [[this.profil.trennerZug, 'zug'], [this.profil.trennerRangier, 'rangier']] as const) {
        const t = text.split(trenner);
        if (t.length === 2) {
          // Streckenziele dürfen auch ohne Bahnhofsnummer eingegeben werden: 2N1.TBIE
          const d = this.paket.fahrstrassen.find(x => x.art === art && x.start === t[0] && (x.ziel === t[1] || (!!x.strecke && x.ziel === /^\d*/.exec(t[0]!)![0] + t[1])));
          return d ? this.stelleFahrstrasse(d, umgehung) : nein('Fahrstraße ist nicht projektiert');
        }
      }
      return nein('Befehl ist unbekannt');
    }
    const [k, id, ...mehr] = text.split(',') as [string, string, ...string[]];
    if (Object.hasOwn(this.profil.nichtVerfuegbar, k)) return nein('noch nicht verfügbar');
    const b = Object.hasOwn(this.profil.befehle, k) ? this.profil.befehle[k] : undefined;
    if (b?.element === 'zugnummer') return id ? zugnummernbefehl(this, k, id, mehr) : nein('Element ist unbekannt');
    if (b?.element === 'merkhinweis') return this.merkhinweis(k, id, mehr, kf);
    if (!b || mehr.length) return nein('Befehl ist unbekannt');
    const vorhanden = b.element === 'weiche' ? this.weichen.has(id) : b.element === 'signal' ? this.signale.has(id) : b.element === 'strecke' ? this.strecken.has(id) : b.element === 'lk' ? id === 'LK' || !!this.paket.bahnhoefe?.some(x => x.id === id) : b.element === 'bue' ? Object.hasOwn(this.z.bue, id) : b.element === 'schluessel' ? !!this.paket.schluessel?.some(x => x.id === id) : b.element === 'ziel' ? this.paket.fahrstrassen.some(x => x.ziel === id) : Object.hasOwn(this.z.abschnitte, id);
    if (!vorhanden && !(k === 'FA' && this.paket.fahrstrassen.some(x => x.ziel === id))) return nein('Element ist unbekannt');
    if (b.kf && !kf) return nein('Kommandofreigabe fehlt');
    const a = b.element === 'weiche' ? this.weichenbefehl(k, id) : b.element === 'signal' ? this.signalbefehl(k, id) : b.element === 'lk' ? this.laufkette(k, id) : b.element === 'bue' ? this.uebergangsbefehl(k, id) : b.element === 'schluessel' ? this.schluesselbefehl(k, id) : b.element === 'ziel' ? this.zielbefehl(k, id)
      : k === 'EA' ? this.erlaubnisabgabe(id) : k === 'FHAE' ? this.einzelaufloesung(id) : this.achszaehlgrundstellung(id);
    if (b.kf && a.ok) this.z.zaehlwerk++;
    return a;
  }

  private merkhinweis(k: string, code: string, mehr: string[], kf: boolean): Antwort {
    const id = mehr[0]; if (mehr.length !== 1 || !id) return nein('Befehl ist unbekannt');
    if (!Object.hasOwn(this.profil.merkhinweise, code)) return nein('Merkhinweis ist unbekannt');
    if (!Object.hasOwn(this.z.abschnitte, id)) return nein('Element ist unbekannt');
    if (k === 'ML' && !kf) return nein('Kommandofreigabe fehlt');
    const da = this.z.merkhinweise[id] ?? [];
    if (k === 'ME') { if (da.includes(code)) return nein('ist bereits eingegeben'); this.z.merkhinweise[id] = [...da, code]; return ja(''); }
    if (!da.includes(code)) return nein('ist nicht eingegeben');
    this.z.merkhinweise[id] = da.filter(x => x !== code); if (!this.z.merkhinweise[id]!.length) delete this.z.merkhinweise[id];
    this.z.zaehlwerk++; return ja('');
  }
  /** Befahrbarkeitssperre: FSP an der Weiche oder Merkhinweis „Gesperrt“ (X). */
  befahrGesperrt(id: string) { return !!this.z.weichen[id]?.befahrsperre || !!this.z.merkhinweise[id]?.includes('X'); }

  /** Laufkette des Bahnhofs, zu dem die Weiche gehört, oder des ganzen Stellwerks. */
  laufketteGesperrt(bahnhof?: string) { return this.z.lkGesperrt || (!!bahnhof && !!this.z.lkBahnhof?.includes(bahnhof)); }
  private laufkette(k: string, id: string): Antwort {
    if (id !== 'LK') {
      const da = this.z.lkBahnhof ?? [], zu = da.includes(id); if (zu === (k === 'WLS')) return nein(zu ? 'ist bereits gesperrt' : 'ist nicht gesperrt');
      this.z.lkBahnhof = zu ? da.filter(x => x !== id) : [...da, id]; return ja('');
    }
    const sperren = k === 'WLS'; if (this.z.lkGesperrt === sperren) return nein(sperren ? 'ist bereits gesperrt' : 'ist nicht gesperrt');
    this.z.lkGesperrt = sperren; return ja('');
  }

  /** Ein Schlüssel ist freigegeben oder entnommen: über sein Gleis darf keine Fahrstraße laufen. */
  private schluesselGrund(d: FahrstrassenDaten): string | null {
    for (const x of this.paket.schluessel ?? []) {
      const p = this.z.schluessel?.[x.id]?.phase ?? 'fest'; if (p === 'fest' || !this.ueber(d, x.abschnitt)) continue;
      return `Schlüssel ${x.name} ist ${p === 'frei' ? 'freigegeben' : 'entnommen'}`;
    }
    return null;
  }
  private ueber(d: FahrstrassenDaten, abschnitt: string) { return d.fahrweg.includes(abschnitt) || d.durchrutschweg.includes(abschnitt) || this.signale.get(d.start)?.abschnitt === abschnitt; }
  private schluesselbefehl(k: string, id: string): Antwort {
    const d = this.paket.schluessel!.find(x => x.id === id)!, s = (this.z.schluessel ??= {})[id] ??= { phase: 'fest', bis: 0 };
    if (k === 'SLS') {
      if (s.phase === 'entnommen') return nein('Schlüssel ist entnommen');
      if (s.phase === 'fest') return nein('ist bereits gesperrt'); s.phase = 'fest'; return ja('');
    }
    if (s.phase !== 'fest') return nein(s.phase === 'frei' ? 'ist bereits freigegeben' : 'Schlüssel ist entnommen');
    const f = this.z.fahrstrassen.find(x => this.ueber(this.daten(x.id), d.abschnitt)); if (f) return nein(`Schlüssel ist durch ${f.id} verschlossen`);
    if (this.z.zuege.some(z => !z.steht && z.v > 0 && z.spur.includes(d.abschnitt))) return nein(`In Gleis ${d.abschnitt} fährt ein Zug`);
    s.phase = 'frei'; s.bis = this.z.takt + SCHLUESSEL_ENTNAHME * TAKTE_JE_SEKUNDE; return ja('');
  }
  private taktSchluessel() {
    for (const d of this.paket.schluessel ?? []) {
      const s = this.z.schluessel?.[d.id]; if (!s || s.phase === 'fest' || this.z.takt < s.bis) continue;
      if (s.phase === 'frei') { s.phase = 'entnommen'; s.bis = this.z.takt + SCHLUESSEL_DAUER * TAKTE_JE_SEKUNDE; this.meldung('betrieb', `Schlüssel ${d.name} entnommen`); }
      else { s.phase = 'fest'; this.meldung('betrieb', `Schlüssel ${d.name} wieder eingeschlossen, Weichen ${d.weichen.join(' und ')} in Grundstellung`); }
    }
  }

  private uebergangsbefehl(k: string, id: string): Antwort {
    const u = this.z.bue[id]!;
    switch (k) {
      case 'UE': if (u.hand) return nein('ist bereits eingeschaltet'); u.hand = true; return ja('');
      case 'UHA': { if (!u.hand) return nein('ist nicht von Hand eingeschaltet'); const g = this.uebergangGebraucht(id, false); if (g) return nein(g); u.hand = false; return ja(''); }
      case 'UDE': if (u.dauer) return nein('ist bereits eingeschaltet'); u.dauer = true; return ja('');
      case 'UDA': if (!u.dauer) return nein('ist nicht eingeschaltet'); u.dauer = false; return ja('');
      case 'UAS': if (u.autoAus) return nein('ist bereits ausgeschaltet'); u.autoAus = true; return ja('');
      case 'UAE': if (!u.autoAus) return nein('ist nicht ausgeschaltet'); u.autoAus = false; return ja('');
      default: if (u.zu) return nein('Bahnübergang ist überwacht'); if (u.frei) return nein('ist bereits freigemeldet'); if (!this.fuerUebergang(id)) return nein('keine Fahrstraße eingestellt'); u.frei = true; return ja(''); // UHF
    }
  }
  private fuerUebergang(id: string) { const a = this.uebergaenge.find(x => x.id === id)!.abschnitt; return this.z.fahrstrassen.find(f => f.phase !== 'lauf' && this.haelt(f, a) === 'fahrweg'); }
  /** Grund, aus dem der Übergang geschlossen sein muss. Bei Einfahrten erst, wenn sich ein Zug nähert. */
  private uebergangGebraucht(id: string, automatik: boolean): string | null {
    const d = this.uebergaenge.find(x => x.id === id)!, u = this.z.bue[id]!, f = this.fuerUebergang(id);
    if (u.zu && this.belegt(d.abschnitt)) return 'Bahnübergang ist besetzt';
    if (!f || (automatik && u.autoAus && !u.zu && u.rest <= 0)) return null;
    const s = this.signale.get(this.daten(f.id).start)!;
    return s.art !== 'einfahr' || this.belegt(s.abschnitt) || this.z.signale[s.id]!.begriff !== 'Halt' ? 'Fahrstraße ist eingestellt' : null;
  }
  private taktUebergaenge() {
    for (const d of this.uebergaenge) {
      const u = this.z.bue[d.id]!, soll = u.dauer || u.hand || !!this.uebergangGebraucht(d.id, true);
      if (u.frei && !this.fuerUebergang(d.id)) u.frei = false;
      if (!soll) { if (u.zu || u.rest) { u.zu = false; u.rest = 0; u.zeit = false; } continue; }
      if (!u.zu) {
        if (u.rest <= 0) { u.rest = d.schliesszeit; u.seit = this.z.takt; }
        u.rest -= DT; if (u.rest <= 1e-9) { if (u.gestoert) u.rest = DT; else { u.rest = 0; u.zu = true; } }
      } else {
        // Die Handeinschaltung gilt für eine Zugfahrt.
        if (this.belegt(d.abschnitt)) u.rest = -1; else if (u.rest === -1) { u.rest = 0; u.hand = false; }
        if (!u.zeit && !u.dauer && (this.z.takt - u.seit) * DT > d.hoechstzeit) { u.zeit = true; this.meldung('stoerung', `Bahnübergang ${d.name}: Zeitüberschreitung`); }
      }
    }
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
    const s = this.z.signale[id]!, d = this.signale.get(id)!, f = this.z.fahrstrassen.find(x => this.daten(x.id).start === id) ?? (k === 'FA' ? this.z.fahrstrassen.find(x => this.daten(x.id).ziel === id && this.daten(x.id).art === 'rangier') : undefined);
    switch (k) {
      case 'HAGT': this.halt(id); if (f) f.signalVerbraucht = true; s.sb = false; return ja('');
      case 'SS': if (s.gesperrt) return nein('ist bereits gesperrt'); this.halt(id); if (f) f.signalVerbraucht = true; s.sb = false; s.gesperrt = true; return ja('');
      case 'SE': if (!s.gesperrt) return nein('ist nicht gesperrt'); s.gesperrt = false; return ja('');
      case 'SBE':
        if (!d.sb) return nein('Selbststellbetrieb ist nicht projektiert');
        if (s.gesperrt) return nein('Signal ist gesperrt');
        if (s.sb) return nein('ist bereits eingeschaltet'); s.sb = true; return ja('');
      case 'SBA': if (!s.sb) return nein('ist nicht eingeschaltet'); s.sb = false; return ja('');
      case 'FA':
        if (!f) return nein('keine Fahrstraße eingestellt');
        if (this.daten(f.id).art === 'zug') return nein('Zugfahrstraße nur mit FHA am Ziel auflösen');
        if (f.befahren.some(Boolean)) return nein('Fahrstraße ist befahren');
        this.loese(f); return ja('');
      default: { // EE1, EE2, VE1, VE2
        if (d.art === 'sperr') return nein('Signal hat kein Zusatzsignal');
        if (s.begriff !== 'Halt') return nein('Signal zeigt nicht Halt');
        if (d.art === 'einfahr' && !this.belegt(d.abschnitt)) return nein('Abschnitt vor dem Signal ist nicht besetzt');
        const fest = f?.phase === 'festgelegt' && !f.aufgeloest.some(Boolean) && this.daten(f.id).art === 'zug';
        if (k.endsWith('1') && !fest) return nein('Fahrstraße ist nicht festgelegt');
        if (k.endsWith('2') && fest) return nein('Fahrstraße ist festgelegt');
        if (k.endsWith('2') && !this.laufketteGesperrt(this.abschnitte.get(d.abschnitt)?.bahnhof ?? this.nachbarBahnhof(d))) return nein('Weichenlaufkette ist nicht gesperrt');
        s.begriff = k.startsWith('E') ? 'Zs1' : 'Zs7'; s.vmax = 40; s.zsBis = this.z.takt + 60 * TAKTE_JE_SEKUNDE; return ja('');
      }
    }
  }
  private nachbarBahnhof(d: SignalDaten) { const n = this.abschnitte.get(d.abschnitt)![d.richtung]; return n ? this.abschnitte.get(n)?.bahnhof : undefined; }
  /** Hilfsauflösung am Ziel der Zugfahrstraße. */
  private zielbefehl(k: string, id: string): Antwort {
    const f = this.z.fahrstrassen.find(x => this.daten(x.id).ziel === id && this.daten(x.id).art === 'zug'); if (!f) return nein('keine Zugfahrstraße zu diesem Ziel eingestellt');
    const d = this.daten(f.id), s = this.signale.get(d.start)!;
    if (this.z.signale[d.start]!.begriff !== 'Halt') return nein(`Signal ${d.start} zeigt nicht Halt`);
    if (k === 'DHA') { if (!f.dweg) return nein('kein Durchrutschweg eingestellt'); f.dweg = false; f.signalVerbraucht = true; return ja(''); }
    if (s.art === 'einfahr' && this.belegt(s.abschnitt) && !f.aufgeloest[0]) return nein(`Abschnitt vor ${d.start} ist besetzt, zuerst FHAE`);
    this.loese(f); return ja('');
  }
  private einzelaufloesung(id: string): Antwort {
    const f = this.z.fahrstrassen.find(x => this.haelt(x, id) === 'fahrweg'); if (!f) return nein('Abschnitt ist nicht verschlossen');
    const d = this.daten(f.id);
    if (this.z.signale[d.start]!.begriff !== 'Halt') return nein(`Signal ${d.start} zeigt nicht Halt`);
    if (this.belegt(id)) return nein('Abschnitt ist besetzt');
    f.aufgeloest[d.fahrweg.indexOf(id)] = true; f.signalVerbraucht = true;
    if (f.aufgeloest.every(Boolean) && !f.dweg) this.loese(f);
    return ja('');
  }
  private loese(f: FahrstrassenZustand) {
    const d = this.daten(f.id); this.halt(d.start);
    for (const q of d.zwischensignale) this.halt(q);
    this.z.fahrstrassen = this.z.fahrstrassen.filter(x => x !== f);
  }
  private halt(id: string) { const s = this.z.signale[id]!; s.begriff = 'Halt'; s.vmax = 0; }

  private erlaubnisabgabe(id: string): Antwort {
    const s = this.z.strecken[id]!, d = this.strecken.get(id)!;
    if (d.abstell) return nein('In die Abstellanlage wird ohne Erlaubnis gefahren');
    if (d.gegen) return nein('Erlaubnis wechselt zwischen eigenen Bahnhöfen selbsttätig');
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
    const s = this.z.strecken[d.strecke]!, sd = this.strecken.get(d.strecke)!; if (sd.abstell) return this.belegt(sd.abschnitt) ? 'Abstellanlage ist nicht aufnahmebereit' : null;
    if (s.erlaubnis !== 'eigen') {
      // Zwischen eigenen Bahnhöfen holt sich die Ausfahrt die Erlaubnis selbst, sobald vom anderen Ende nichts entgegensteht.
      const gegen = this.strecken.get(d.strecke)!.gegen; if (!gegen) return 'Erlaubnis fehlt';
      if (this.z.fahrstrassen.some(f => this.daten(f.id).strecke === gegen)) return 'Gegenausfahrt ist eingestellt';
      if (this.z.strecken[gegen]!.vorgeblockt) return 'Block ist nicht frei';
    }
    return s.vorgeblockt || this.belegt(this.strecken.get(d.strecke)!.abschnitt) ? 'Block ist nicht frei' : null;
  }
  private flankeVon(d: FahrstrassenDaten, dweg: boolean): Pick<Flanke, 'signale' | 'raum'> {
    const f = this.flanken.get(d.id); if (!f) return { signale: d.flankenschutz, raum: [] };
    return dweg ? { signale: [...f.weg.signale, ...f.dweg.signale], raum: [...f.weg.raum, ...f.dweg.raum] } : f.weg;
  }
  private fahrtGrund(f: FahrstrassenZustand, d: FahrstrassenDaten): string | null {
    if (this.z.signale[d.start]!.gesperrt) return 'Startsignal ist gesperrt';
    for (const [id, l] of Object.entries(d.lagen)) if (this.haelt(f, id) && (this.z.weichen[id]!.lage !== l || this.z.weichen[id]!.aufgefahren)) return `Weiche ${id} ist nicht in Endlage`;
    for (const id of Object.keys(d.schutzweichen ?? {})) { const l = this.schutzlage(f, id), w = this.z.weichen[id]!; if (l && (w.lage !== l || w.aufgefahren)) return `Schutzweiche ${id} ist nicht in Endlage`; }
    if (d.art === 'zug') for (const id of [...d.fahrweg, ...d.durchrutschweg]) if (this.belegt(id)) return `Abschnitt ${id} ist besetzt`;
    const schutz = this.flankeVon(d, f.dweg);
    for (const q of schutz.signale) if (this.z.signale[q]!.begriff !== 'Halt') return `Flankenschutz durch ${q} fehlt`;
    for (const q of schutz.raum) if (this.belegt(q)) return `Flankenschutzraum ${q} ist besetzt`;
    for (const u of this.uebergaenge) if (this.haelt(f, u.abschnitt) === 'fahrweg' && !this.z.bue[u.id]!.zu && !this.z.bue[u.id]!.frei) return `Bahnübergang ${u.name} ist nicht geschlossen`;
    return this.blockGrund(d);
  }

  private stelleFahrstrasse(d: FahrstrassenDaten, umgehung = false): Antwort {
    const s = this.z.signale[d.start]!;
    const da = this.z.fahrstrassen.find(f => this.daten(f.id).start === d.start);
    if (da) {
      if (da.id !== d.id) return nein('vom Startsignal ist bereits eine Fahrstraße eingestellt');
      if (da.phase !== 'festgelegt' || s.begriff !== 'Halt') return nein('Fahrstraße ist bereits eingestellt');
      if (da.befahren.some(Boolean)) return nein('Fahrstraße ist befahren');
      if (da.aufgeloest.some(Boolean) || (d.durchrutschweg.length && !da.dweg)) return nein('Fahrstraße ist teilweise aufgelöst');
      const g = this.fahrtGrund(da, d); if (g) return nein(g); if (d.art === 'zug' && s.gestoert) return nein('Hauptsignal ist gestört');
      da.signalVerbraucht = false; return ja('');
    }
    if (s.gesperrt) return nein('Startsignal ist gesperrt');
    if (s.begriff !== 'Halt') return nein('Startsignal zeigt nicht Halt');
    const wege = [...d.fahrweg, ...d.durchrutschweg];
    if (!umgehung) for (const id of d.fahrweg) if (this.befahrGesperrt(id)) return nein(`Abschnitt ${id} ist gegen Befahren gesperrt`);
    if (!umgehung && d.strecke && this.befahrGesperrt(this.strecken.get(d.strecke)!.abschnitt)) return nein('Strecke ist gegen Befahren gesperrt');
    for (const id of wege) for (const f of this.z.fahrstrassen) {
      const h = this.haelt(f, id); if (!h) continue;
      // Die Weiterfahrt darf den Durchrutschweg der Einfahrt übernehmen, die an ihrem Startsignal endet.
      if (h === 'dweg' && this.daten(f.id).ziel === d.start && d.fahrweg.includes(id) && (d.lagen[id] === this.daten(f.id).lagen[id])) continue;
      return nein(`Abschnitt ${id} ist durch ${f.id} verschlossen`);
    }
    const schutz = Object.entries(d.schutzweichen ?? {}).map(([id, s]) => [id, s.lage] as const);
    for (const f of this.z.fahrstrassen) {
      for (const id of wege) { const l = this.schutzlage(f, id); if (l && l !== d.lagen[id]) return nein(`Weiche ${id} gibt Flankenschutz für ${f.id}`); }
      for (const [id, l] of schutz) { const h = this.haelt(f, id) ? this.daten(f.id).lagen[id] : this.schutzlage(f, id); if (h && h !== l) return nein(`Schutzweiche ${id} ist durch ${f.id} verschlossen`); }
    }
    if (d.art === 'zug') for (const id of wege) if (this.belegt(id)) return nein(`Abschnitt ${id} ist besetzt`);
    for (const f of this.z.fahrstrassen) {
      if (this.flankeVon(this.daten(f.id), f.dweg).signale.includes(d.start)) return nein(`Startsignal gibt Flankenschutz für ${f.id}`);
    }
    for (const q of this.flankeVon(d, true).signale) if (this.z.signale[q]!.begriff !== 'Halt' || this.z.fahrstrassen.some(f => this.daten(f.id).start === q)) return nein(`Flankenschutz durch ${q} fehlt`);
    const stellen: [string, Lage][] = [];
    for (const [id, soll] of [...wege.map(id => [id, d.lagen[id]!] as const), ...schutz]) {
      const w = this.z.weichen[id]; if (!w) continue;
      if (w.aufgefahren) return nein(`Weiche ${id} ist aufgefahren`);
      if (w.soll === soll && (w.lage === soll || w.rest > 0)) continue;
      if (this.laufketteGesperrt(this.weichen.get(id)!.bahnhof)) return nein('Weichenlaufkette ist gesperrt');
      if (w.gesperrt) return nein(`Weiche ${id} ist gegen Umstellen gesperrt`);
      if (this.belegt(id)) return nein(`Weiche ${id} ist besetzt`);
      if (w.rest > 0) return nein(`Weiche ${id} läuft`);
      stellen.push([id, soll]);
    }
    const g = this.schluesselGrund(d) ?? this.blockGrund(d); if (g) return nein(g);
    const gegen = d.strecke && this.strecken.get(d.strecke)!.gegen; if (gegen) { this.z.strecken[d.strecke!]!.erlaubnis = 'eigen'; this.z.strecken[gegen]!.erlaubnis = 'nachbar'; }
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
        if ([...Object.entries(d.lagen), ...Object.entries(d.schutzweichen ?? {}).map(([id, s]) => [id, s.lage] as const)].every(([id, l]) => this.z.weichen[id]!.lage === l)) { f.phase = 'verschlossen'; f.seit = this.z.takt; }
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
      for (let i = 0; i <= letzter; i++) {
        if (f.aufgeloest[i]) continue;
        const frei = !this.belegt(d.fahrweg[i]!);
        const weiter = i < letzter ? frei && f.befahren[i + 1] : d.strecke ? frei && f.streckeBefahren : true;
        if (f.befahren[i] && weiter) f.aufgeloest[i] = true; else break;
      }
      if (f.dwegSeit !== null && (this.z.takt - f.dwegSeit >= this.paket.dwegAufloesezeit * TAKTE_JE_SEKUNDE || !this.belegt(d.fahrweg[letzter]!))) f.dweg = false;
      if (f.aufgeloest[letzter] && !f.dweg) { this.loese(f); continue; }
      // Signal dauernd überwachen
      const grund = f.signalVerbraucht ? 'verbraucht' : this.fahrtGrund(f, d) ?? (d.art === 'zug' && s.gestoert ? 'Hauptsignal ist gestört' : null);
      const vorher = s.begriff;
      if (grund) {
        if (!vorher.startsWith('Zs')) this.halt(d.start);
        if (vorher !== 'Halt' && !vorher.startsWith('Zs') && !f.signalVerbraucht) { f.signalVerbraucht = true; this.meldung('stoerung', `Signal ${d.start} auf Halt gefallen: ${grund}`); }
      } else if (!vorher.startsWith('Zs')) { s.begriff = this.signalbild(d); s.vmax = d.vmax; }
      if (!f.aufgeloest[0]) for (const q of d.zwischensignale) { const x = this.z.signale[q]!; if (grund && grund !== 'verbraucht') this.halt(q); else if (f.befahren[1]) this.halt(q); else if (s.begriff !== 'Halt' || f.befahren[0]) x.begriff = 'Sh1'; else this.halt(q); }
      else for (const q of d.zwischensignale) if (!this.z.fahrstrassen.some(x => x !== f && this.daten(x.id).start === q)) this.halt(q);
    }
  }

  /** Zusatzsignale erlöschen nach 60 Sekunden. Selbststellbetrieb stellt die Fahrstraße, sobald sich ein Zug nähert. */
  private taktSignale() {
    for (const [id, d] of this.signale) {
      const s = this.z.signale[id]!;
      if (s.begriff.startsWith('Zs') && this.z.takt >= s.zsBis) this.halt(id);
      if (s.sb && d.sb && this.z.takt % TAKTE_JE_SEKUNDE === 0 && this.belegt(d.abschnitt) && !this.z.fahrstrassen.some(f => this.daten(f.id).start === id)) this.stelleFahrstrasse(this.daten(d.sb));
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
      if (d.abstell) {
        const p = frei && !this.z.fahrstrassen.some(f => this.daten(f.id).strecke === id) && !this.befahrGesperrt(d.abschnitt) && this.paket.fahrplan.find(x => x.von === id && this.kommt(x.nr) && x.einbruch <= this.zeit); if (p) this.lasseEin(p, d); continue;
      }
      if (s.erlaubnis === 'eigen') {
        if (!d.gegen && this.z.takt % TAKTE_JE_SEKUNDE === 0) for (const x of this.paket.fahrplan) if (x.von === id && this.kommt(x.nr) && Math.round(x.einbruch - this.zeit) === 60) this.meldung('betrieb', `${d.nachbar} bittet um die Erlaubnis für Zug ${x.nr}`);
        const ausfahrend = this.z.zuege.some(x => x.spur.includes(d.abschnitt) && x.richtung === d.seite);
        if (ausfahrend) s.vorgeblockt = true; else if (s.vorgeblockt && frei) s.vorgeblockt = false;
      } else if (frei && !d.gegen) {
        const p = this.paket.fahrplan.find(x => x.von === id && this.kommt(x.nr) && x.einbruch <= this.zeit && !this.z.zurueck?.includes(x.nr));
        if (p && s.erlaubnis === 'nachbar' && !this.befahrGesperrt(d.abschnitt)) {
          this.lasseEin(p, d);
        }
      }
    }
  }
  private lasseEin(p: FahrplanEintrag, d: StreckenDaten) {
    this.z.offen = this.z.offen.filter(x => x !== p.nr);
    this.setzeZug({ nr: p.nr, art: 'zug', richtung: d.seite === 'west' ? 'ost' : 'west', laenge: p.laenge, achsen: p.achsen, vmax: p.vmax, abschnitt: d.abschnitt, haltIn: this.haltGleis(p, 0) ?? p.gleis, plan: p.nr });
    (this.z.uebergabe ??= {})[p.nr] = { ein: this.zeit }; this.meldung('betrieb', d.abstell ? `Zug ${p.nr} kommt aus der ${d.nachbar}` : `Zugmeldung: Zug ${p.nr} ${d.nachbar} ab`); if (!d.abstell) eingefahren(this, p.nr);
  }

  // ---------- Züge ----------
  /** Gleis des n-ten Halts, nach einer Mitteilung an den Zug das neue. */
  private haltGleis(p: FahrplanEintrag | undefined, n: number) { return p ? this.z.umleitung?.[p.nr]?.[n] ?? p.halte?.[n]?.gleis ?? null : null; }
  /** Zug ist noch nicht da und fällt nach der Reisendeninformation nicht aus. */
  kommt(nr: string) { return this.z.offen.includes(nr) && !this.z.ris?.fahrten[nr]?.ausfall; }
  private haltFaelltAus(x: ZugZustand) { return !!x.plan && !!this.z.ris?.fahrten[x.plan]?.halte?.[x.haltNr ?? 0]?.ausfall; }
  /** Der Halt gilt für jedes Bahnsteiggleis des Bahnhofs, auch wenn der Zug umgeleitet wird. */
  private haeltHier(x: ZugZustand, ort: string) { return !this.haltFaelltAus(x) && this.haltOrt(x, ort); }
  private haltOrt(x: ZugZustand, ort: string) {
    if (!x.haltIn) return false; if (x.haltIn === ort) return true; const b = this.abschnitte.get(ort), h = this.abschnitte.get(x.haltIn);
    return !!b?.bahnhof && b.bahnhof === h?.bahnhof && !!b.bahnsteig;
  }
  /** Stelle des Haltepunkts auf der Strecke in Fahrtrichtung, im Bahnhofsgleis null. */
  private haltepunkt(x: ZugZustand, ort: string) { const a = this.abschnitte.get(ort), h = a?.haltepunkt; return !h ? null : (x.richtung === 'ost' ? h.meter : a.laenge - h.meter) + x.laenge / 2; }
  private amHalt(x: ZugZustand) { const ort = x.spur.at(-1)!; if (!this.haeltHier(x, ort)) return false; const h = this.haltepunkt(x, ort); return x.steht || h === null || h - x.pos < 30; }
  private ist(plan: string | null, nr: number, neu: { an?: number; ab?: number; gleis?: string }) { if (!plan) return; const l = (this.z.laeufe ??= {})[plan] ??= { halte: [] }; while (l.halte.length <= nr) l.halte.push({}); Object.assign(l.halte[nr]!, neu); }
  private fertig(plan: string | null) { if (plan) ((this.z.laeufe ??= {})[plan] ??= { halte: [] }).fertig = true; }
  private wende(x: ZugZustand, alt: string, neu: FahrplanEintrag) {
    this.fertig(alt); this.z.offen = this.z.offen.filter(q => q !== neu.nr); const kehrt = this.strecken.get(neu.nach)?.seite !== x.richtung;
    if (kehrt) { x.pos = this.laenge(x.spur[0]!) - x.pos + x.laenge; x.richtung = x.richtung === 'ost' ? 'west' : 'ost'; }
    x.nr = x.plan = neu.nr; x.haltNr = 0; x.haltIn = this.haltGleis(neu, 0) ?? neu.gleis; x.vzul = x.vmax; this.ist(neu.nr, 0, { an: this.zeit, gleis: x.spur[0]! }); this.meldung('betrieb', `Zug ${alt} ${kehrt ? 'wendet und fährt' : 'fährt'} als Zug ${neu.nr} weiter`);
  }
  setzeZug(o: { nr: string; art: 'zug' | 'rangier'; richtung: Richtung; laenge: number; achsen: number; vmax: number; abschnitt: string; haltIn?: string; plan?: string; mitte?: boolean }) {
    if (this.z.zuege.some(x => x.nr === o.nr)) throw new Error(`Zugnummer ${o.nr} ist bereits vergeben`);
    const l = this.laenge(o.abschnitt);
    const x: ZugZustand = { nr: o.nr, art: o.art, richtung: o.richtung, laenge: o.laenge, achsen: o.achsen, vmax: o.vmax, vzul: o.vmax, v: 0, spur: [o.abschnitt], pos: o.mitte ? l - 15 : 1, haltIn: o.haltIn ?? null, haltBis: 0, steht: false, plan: o.plan ?? null, tf: o.nr };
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
  private istBahnhofsgleis(id: string) { return !this.abschnitte.get(id)?.vorfeld && this.paket.signale.some(s => s.art === 'ausfahr' && s.abschnitt === id); }
  private signalAn(id: string, r: Richtung) { return this.paket.signale.find(s => s.abschnitt === id && s.richtung === r); }

  private taktZuege() {
    for (const x of [...this.z.zuege]) {
      // Zulässige Geschwindigkeit aus allen Bedingungen voraus
      let erlaubt = Math.min(x.vmax, x.vzul), weg = this.laenge(x.spur.at(-1)!) - x.pos, ort = x.spur.at(-1)!;
      const ziel = (d: number, v: number) => { erlaubt = Math.min(erlaubt, 3.6 * Math.sqrt(kmh(v) ** 2 + 2 * BREMSEN * Math.max(0, d))); };
      if (x.steht) ziel(0, 0); for (const l of x.langsam ?? []) if (x.spur.some(id => l.orte.includes(id))) erlaubt = Math.min(erlaubt, l.v);
      for (let n = 0; n < 12 && weg < 2500; n++) {
        if (this.haeltHier(x, ort)) { const h = this.haltepunkt(x, ort); ziel(h === null ? weg - 20 : weg - this.laenge(ort) + h, 0); if (h === null) break; }
        const s = this.signalAn(ort, x.richtung);
        if (s) {
          const q = this.z.signale[s.id]!;
          if (s.id !== x.vorbei && (x.art === 'zug' ? (s.art !== 'sperr' && !/^(Ks|Zs)/.test(q.begriff)) : q.begriff !== 'Sh1')) { ziel(weg - 10, 0); break; }
          if (x.art === 'zug' && s.art !== 'sperr') ziel(weg, s.id === x.vorbei ? 40 : q.vmax);
        }
        if (x.art === 'rangier' && this.paket.halttafeln.some(h => h.abschnitt === ort && h.richtung === x.richtung)) { ziel(weg - 10, 0); break; }
        const next = this.weiter(ort, x.richtung);
        if (!next) { if (this.weichen.has(ort)) ziel(weg - 5, 0); break; }
        if (x.bueHalt?.includes(next)) { ziel(weg - 10, 0); if (x.v === 0 && !x.wartet && !x.steht && weg < 40 && (x.bueRest = (x.bueRest ?? 15 * TAKTE_JE_SEKUNDE) - 1) <= 0) { x.bueHalt = x.bueHalt.filter(q => q !== next); delete x.bueRest; } break; }
        for (const l of x.langsam ?? []) if (l.orte.includes(next)) ziel(weg, l.v);
        ort = next; weg += this.laenge(next);
      }
      if (x.wartet) erlaubt = 0;
      const v = kmh(erlaubt); x.v = x.v < v ? Math.min(v, x.v + ANFAHREN * DT) : Math.max(v, x.v - 1.5 * DT);
      if (x.v < 0.3 && v < 0.3) x.v = 0;
      // Ein ausgefallener Halt ist erledigt, sobald der Zug an ihm vorbei ist.
      if (this.haltFaelltAus(x) && this.haltOrt(x, x.spur.at(-1)!) && x.pos >= (this.haltepunkt(x, x.spur.at(-1)!) ?? 0)) { x.haltNr = (x.haltNr ?? 0) + 1; x.haltIn = this.haltGleis(this.paket.fahrplan.find(q => q.nr === x.plan), x.haltNr); }
      // Fahrgastwechsel am Halteplatz
      if (x.v === 0 && !x.wartet && this.amHalt(x)) {
        const hier = x.spur.at(-1)!, h = this.haltepunkt(x, hier), p = this.paket.fahrplan.find(q => q.nr === x.plan), nr = x.haltNr ?? 0, letzter = !p?.halte?.[nr + 1];
        if (!x.steht) { x.steht = true; x.haltBis = this.zeit + 30; this.ist(x.plan, nr, { an: this.zeit, gleis: hier }); if (h === null) this.meldung('betrieb', `Zug ${x.nr} in ${hier} angekommen`); }
        // Endet der Zug hier, wechselt der Lokführer den Führerstand und fährt unter der neuen Nummer zurück.
        if (p && letzter && this.abschnitte.has(p.nach)) { const neu = this.paket.fahrplan.find(q => q.nr === p.wird); if (neu && this.zeit >= x.haltBis + WENDEZEIT && x.spur.length === 1) this.wende(x, p.nr, neu); continue; }
        if (this.zeit >= Math.max(x.haltBis, p?.halte?.[nr]?.abfahrt ?? p?.abfahrt ?? 0)) { this.ist(x.plan, nr, { ab: this.zeit }); x.haltNr = nr + 1; x.haltIn = this.haltGleis(p, x.haltNr); x.steht = false; }
        continue;
      }
      x.pos += x.v * DT;
      while (x.pos >= this.laenge(x.spur.at(-1)!)) {
        const von = x.spur.at(-1)!, nach = this.weiter(von, x.richtung), s = this.signalAn(von, x.richtung);
        if (!nach) {
          if (this.weichen.has(von)) { x.pos = this.laenge(von) - 0.1; x.v = 0; break; }
          break; // Zug verlässt den Stellbereich
        }
        if (s && s.art !== 'sperr' && x.art === 'zug') { const q = this.z.signale[s.id]!; x.vzul = q.vmax || 40; if (x.vorbei === s.id) { const n = x.vorbeiWeiter?.shift(); if (n) x.vorbei = n; else { delete x.vorbei; delete x.vorbeiWeiter; } } if (q.begriff.startsWith('Zs')) this.halt(s.id); }
        x.pos -= this.laenge(von); x.spur.push(nach); this.zaehle(nach, x.achsen, 'ein');
        if (x.plan && this.istBahnhofsgleis(nach) && this.signalAn(nach, x.richtung) && !this.haeltHier(x, nach)) { const l = (this.z.laeufe ??= {})[x.plan] ??= { halte: [] }; (l.durch ??= []).push({ gleis: nach, zeit: this.zeit }); }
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
      const st = this.paket.strecken.find(q => q.abschnitt === x.spur[0] && q.seite === x.richtung);
      if (st && x.spur.length === 1 && x.richtung === st.seite) {
        x.vzul = st.vmax;
        if (!st.gegen && x.pos - x.laenge >= this.laenge(st.abschnitt)) {
          this.zaehle(st.abschnitt, x.achsen, 'aus'); this.z.zuege = this.z.zuege.filter(q => q !== x); this.fertig(x.plan);
          if (x.plan) ((this.z.uebergabe ??= {})[x.plan] ??= {}).aus = this.zeit;
          this.meldung('betrieb', st.abstell ? `Zug ${x.nr} ist in der ${st.nachbar}` : `Zugmeldung: Zug ${x.nr} in ${st.nachbar}`);
        }
      }
    }
  }

  takt() { this.z.takt++; this.taktWeichen(); this.taktSignale(); taktZugnummern(this); this.taktStrecken(); this.taktZuege(); this.taktUebergaenge(); this.taktSchluessel(); this.taktFahrstrassen(); taktEreignisse(this); }
  laufe(sekunden: number) { for (let i = 0; i < sekunden * TAKTE_JE_SEKUNDE; i++) this.takt(); }
}
