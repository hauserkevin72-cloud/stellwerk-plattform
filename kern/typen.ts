import type { Ausgabe, Entwurf } from './befehle.ts';
export type Richtung = 'ost' | 'west';
export type Lage = 'plus' | 'minus';
export type Punkt = [number, number];

export interface AbschnittDaten { id: string; art: 'gleis' | 'strecke'; laenge: number; west: string | null; ost: string | null; bahnsteig?: boolean; bahnhof?: string; haltepunkt?: HaltepunktDaten; /** Gleis vor oder hinter den Bahnhofsgleisen, kein Ziel für Halte und Gleiswechsel. */ vorfeld?: boolean }
/** Haltepunkt auf freier Strecke. `meter` zählt vom westlichen Ende des Abschnitts. */
export interface HaltepunktDaten { name: string; meter: number }
/** Eine Weiche ist zugleich ihr eigener Freimeldeabschnitt. `spitze` nennt die Seite der Weichenspitze. */
export interface WeichenDaten { id: string; laenge: number; spitze: Richtung; spitzeNach: string; plus: string; minus: string; laufzeit: number; bahnhof?: string }
export interface SignalDaten { id: string; art: 'einfahr' | 'zwischen' | 'ausfahr' | 'sperr'; abschnitt: string; richtung: Richtung; sb?: string }
/** Zielpunkt einer Rangierfahrt ohne Signal, z. B. Rangierhalttafel. */
export interface HalttafelDaten { id: string; abschnitt: string; richtung: Richtung }
/** `gegen` nennt das andere Ende einer Strecke, deren beide Bahnhöfe zu diesem Stellwerk gehören. */
export interface StreckenDaten { id: string; abschnitt: string; nachbar: string; seite: Richtung; vmax: number; erlaubnisZuBeginn: 'eigen' | 'nachbar'; gegen?: string; bahnhof?: string;
  /** Unterscheidet die beiden Gleise einer zweigleisigen Strecke zum selben Nachbarn. */ zusatz?: string;
  /** Abstellanlage: Fahrten ohne Erlaubnis und ohne Zugmeldung. */ abstell?: boolean }
export interface FahrstrassenDaten {
  id: string; art: 'zug' | 'rangier'; start: string; ziel: string; vmax: number;
  fahrweg: string[]; durchrutschweg: string[]; lagen: Record<string, Lage>;
  flankenschutz: string[]; zwischensignale: string[]; strecke?: string;
  /** Schutzweichen: Lage, in der sie eine Fahrt aus der Flanke ablenken. Sie gelten, solange der Abschnitt `fuer` verschlossen ist. */
  schutzweichen?: Record<string, { lage: Lage; fuer: string }>;
}
/** Bahnübergang in Signalabhängigkeit (HP): das deckende Signal kommt erst bei geschlossenem Übergang in Fahrt. */
export interface BahnuebergangDaten { id: string; name: string; abschnitt: string; schliesszeit: number; oeffnungszeit: number; hoechstzeit: number }
/**
 * `von` und `nach` nennen eine Strecke oder, wenn der Zug im Stellbereich beginnt oder endet, ein Gleis.
 * Ein endender Zug fährt als Zug `wird` zurück. Bei einem Haltepunkt ist `gleis` der Streckenabschnitt und `halt` sein Name.
 * `start`, `ziel`, `startzeit` und `zielzeit` gelten für den ganzen Zuglauf auf der Linie, alle Zeiten in Sekunden ab Mitternacht.
 */
export interface FahrplanEintrag {
  nr: string; gattung: string; von: string; nach: string; gleis: string; einbruch: number; abfahrt: number; laenge: number; achsen: number; vmax: number;
  halte?: { gleis: string; abfahrt: number; ankunft?: number; halt?: string }[]; durchfahrten?: { gleis: string; zeit: number }[];
  linie?: string; start?: string; ziel?: string; startzeit?: number; zielzeit?: number; wird?: string;
  /** `startzeit` und `zielzeit` gelten am Nachbarbahnhof, nicht am Anfang und Ende des Zuglaufs. */ nachbarzeiten?: boolean;
}
/**
 * Betriebsstelle für LeiDis. `bahnhof` nennt den Bahnhof, `halt` den Haltepunkt, `strecke` das Streckenkennzeichen zum Nachbarn, an dem der Stellbereich endet.
 * Alle Stellen stehen in der Reihenfolge des Gleisbilds von links nach rechts.
 */
export interface BetriebsstelleDaten { id: string; name: string; km: number; bahnhof?: string; halt?: string; strecke?: string; ort?: Punkt;
  /** Alle Streckenkennzeichen zu diesem Nachbarn, wenn es mehrere Gleise gibt. */ strecken?: string[] }
/** Streckenverlauf für LeiDis. Bei mehr als zwei Richtungen gibt es für jede Strecke einen. Stellen stehen von links nach rechts. */
export interface StreckenverlaufDaten { name: string; strecke: string; stellen: { id: string; km: number }[] }
/** Wahrer Lauf eines Zuges. `halte` folgt der Reihenfolge im Fahrplan. */
export interface Zuglauf { halte: { an?: number; ab?: number; gleis?: string }[]; durch?: { gleis: string; zeit: number }[]; fertig?: boolean }
/** Schlüsselsperre: ihr Schlüssel gibt ortsgestellte Weichen im Gleis `abschnitt` frei. */
export interface SchluesselDaten { id: string; name: string; abschnitt: string; weichen: string[]; nach: string }
/** `fest`: eingeschlossen und gesperrt, `frei`: darf entnommen werden. `bis` ist der Takt des nächsten Wechsels. */
export interface SchluesselZustand { phase: 'fest' | 'frei' | 'entnommen'; bis: number }
export interface Ansicht {
  breite: number; hoehe: number;
  gleise: Record<string, Punkt[]>;
  weichen: Record<string, { spitze: Punkt; plus: Punkt; minus: Punkt }>;
  signale: Record<string, Punkt>;
  ziele: Record<string, Punkt>;
  zugnummern: Record<string, Punkt>;
  texte: { text: string; ort: Punkt }[];
}
/** Lupenbild der Bauart L90. Einheiten entsprechen Bildpunkten einer 500 breiten Lupe. */
export interface Lupenbild {
  zeichen: 'l90'; breite: number; hoehe: number; /** Was das Bild zeigt, wenn mehrere Lupen denselben Bahnhof zeigen. */ teil?: string;
  /** Himmelsrichtung, die im Bild rechts liegt. Ohne Angabe Osten. */
  rechts?: Richtung;
  titel: { bahnhof: string; text: string; ort: Punkt }[]; name: string; texte: { text: string; ort: Punkt; rechtsbuendig?: boolean }[]; bahnsteige: { ort: Punkt; breite: number }[];
  /** `melder`: Ort des Verschlussmelders, `nummer`: Ort der Gleisnummer im Gleis. */
  gleise: Record<string, { id?: string; weg: Punkt[]; nummer?: Punkt; melder?: number; bezeichnung?: string }>;
  /** Weg von der Spitze bis zum Knoten, danach beide Schenkel. */
  weichen: Record<string, { spitze: Punkt; knoten: Punkt; plus: Punkt[]; minus: Punkt[]; name: Punkt; bezeichnung: string }>;
  grenzen: { ort: Punkt; steil?: boolean }[];
  signale: Record<string, { ort: Punkt; form: 'rund' | 'lang' | 'sperr'; name: string; fuem?: Punkt; zfm?: Punkt }>;
  vorsignale: { ort: Punkt; richtung: Richtung; signal: string }[];
  ziele: Record<string, { ort: Punkt; art: 'zug' | 'rangier'; richtung: Richtung; name: string; zfm?: Punkt; erlaubnis?: Punkt }>;
  bahnuebergaenge: Record<string, { ort: Punkt; oben: number; unten: number }>;
  /** Übergänge ohne Überwachung im Stellwerk, nur zur Orientierung. */
  fremde: { ort: Punkt; name: string }[];
  /** Ortsgestellte Gleise und Weichen: nicht überwacht, nur gezeichnet. */
  oertlich?: { gleise: Punkt[][]; prellboecke: Punkt[]; weichen: { ort: Punkt; name: string }[] };
  schluessel?: Record<string, { ort: Punkt; name: string }>;
}
export interface Stellwerkspaket {
  format: 1; id: string; name: string; version: string; bauart: string; bezirk: string; beginn: number;
  abschnitte: AbschnittDaten[]; weichen: WeichenDaten[]; signale: SignalDaten[]; halttafeln: HalttafelDaten[];
  strecken: StreckenDaten[]; fahrstrassen: FahrstrassenDaten[]; dwegAufloesezeit: number;
  fahrplan: FahrplanEintrag[]; ansichten: { lupe: Ansicht; bereichsuebersicht: Ansicht } | { lupe: Lupenbild; lupen: Lupenbild[]; bereichsuebersicht: Lupenbild };
  /** Nummer der Strecke für die Titelzeile der Zeit-Weg-Linien. */
  streckennummer?: string;
  /** Uhrzeit, Datum und Züge folgen der echten Zeit in Deutschland. `fahrplan` ist dann ein gewöhnlicher Werktag, `fahrplanjahr` nennt die Züge je Datum. */
  echtzeit?: boolean; fahrplanjahr?: { zuege: FahrplanEintrag[]; plaene: number[][]; kalender: Record<string, number> };
  bahnhoefe?: { id: string; name: string }[];
  betriebsstellen?: BetriebsstelleDaten[]; verlaeufe?: StreckenverlaufDaten[];
  schluessel?: SchluesselDaten[]; bahnuebergaenge?: BahnuebergangDaten[]; quelle?: string; annahmen?: string[];
}
export interface Bauartprofil {
  id: string; name: string; trennerZug: string; trennerRangier: string;
  befehle: Record<string, { text: string; element: string; kf: boolean; beleg: string; gruppe?: string }>;
  merkhinweise: Record<string, string>;
  nichtVerfuegbar: Record<string, string>;
  farben: Record<string, string>;
}

export interface AbschnittZustand { zaehler: number; letzteZaehlung: 'ein' | 'aus' | null; zaehlfehler: number }
export interface WeichenZustand { lage: Lage | null; soll: Lage; rest: number; gesperrt: boolean; befahrsperre: boolean; aufgefahren: boolean; gestoert: boolean }
export type Begriff = 'Halt' | 'Ks1' | 'Ks2' | 'Sh1' | 'Zs1' | 'Zs7';
export interface SignalZustand { begriff: Begriff; vmax: number; gesperrt: boolean; sb: boolean; zsBis: number; gestoert?: boolean }
export interface FahrstrassenZustand {
  id: string; phase: 'lauf' | 'verschlossen' | 'festgelegt'; seit: number;
  befahren: boolean[]; aufgeloest: boolean[]; dweg: boolean; dwegSeit: number | null; streckeBefahren: boolean; signalVerbraucht: boolean;
}
export interface StreckenZustand { erlaubnis: 'eigen' | 'nachbar'; vorgeblockt: boolean }
export interface ZugZustand {
  nr: string; art: 'zug' | 'rangier'; richtung: Richtung; laenge: number; achsen: number; vmax: number; vzul: number; v: number;
  spur: string[]; pos: number; haltIn: string | null; haltBis: number; steht: boolean; plan: string | null; haltNr?: number;
  /** Hält unabhängig vom Signal: Nothaltauftrag oder fehlende Zustimmung beim Rangieren. */
  wartet?: 'nothalt' | 'zustimmung' | 'fertig' | 'befehl';
  /** Kennung des Lokführers. Bleibt beim Wenden gleich, damit auch die Stimme bleibt. */
  tf?: string;
  /** Angezeigte Zugnummer, wenn sie nicht die richtige ist. Leer heißt gelöscht. */
  zn?: string;
  /** Halt zeigendes Signal, an dem der Zug auf Befehl vorbeifahren darf. */
  vorbei?: string;
  /** Weitere Signale aus demselben Befehl 1, in der Reihenfolge der Fahrt. */
  vorbeiWeiter?: string[];
  /** Geschwindigkeit in bestimmten Abschnitten, aus Befehl 5 oder 6. */
  langsam?: { v: number; orte: string[]; kennung: string }[];
  /** Abschnitte mit Bahnübergang, vor denen der Zug nach Befehl 8 hält und selbst sichert. */
  bueHalt?: string[]; bueRest?: number;
}
export interface BahnuebergangZustand { zu: boolean; rest: number; hand: boolean; dauer: boolean; frei: boolean; autoAus: boolean; seit: number; zeit: boolean; gestoert?: boolean }
export interface Meldung { nr: number; zeit: number; art: 'bedienung' | 'abgelehnt' | 'stoerung' | 'betrieb'; text: string; quittiert: boolean }
/** Zufällige Störung oder Bauarbeit. `bis` und `rest` zählen in Takten. */
export interface Ereignis { nr: number; art: 'weiche' | 'signal' | 'bue' | 'achszaehler' | 'bauarbeiten'; ort: 'weiche' | 'signal' | 'bue' | 'gleis' | 'strecke'; element: string; phase: 'offen' | 'anfahrt' | 'sperren' | 'arbeit' | 'fertig'; bis: number; rest: number; gefahr: boolean }
export interface EreignisZustand { an: boolean; saat: number; naechstes: number; nr: number; liste: Ereignis[] }
/** Reiner Datenzustand: kann jederzeit als JSON gespeichert und wieder geladen werden. */
export interface Zustand {
  paket: string; version: string; takt: number;
  abschnitte: Record<string, AbschnittZustand>; weichen: Record<string, WeichenZustand>; signale: Record<string, SignalZustand>;
  strecken: Record<string, StreckenZustand>; fahrstrassen: FahrstrassenZustand[]; zuege: ZugZustand[]; offen: string[];
  meldungen: Meldung[]; meldungsNr: number; zaehlwerk: number;
  lkGesperrt: boolean; lkBahnhof?: string[]; merkhinweise: Record<string, string[]>; bue: Record<string, BahnuebergangZustand>; laeufe?: Record<string, Zuglauf>; tag?: string; ris?: RisZustand;
  /** Wahre Übergabezeiten an den Grenzen des Stellbereichs. */
  uebergabe?: Record<string, { ein?: number; aus?: number }>;
  schluessel?: Record<string, SchluesselZustand>;
  /** Zugnummern an den Grenzen: `ein` vom Nachbarn angeboten, `aus` dem Nachbarn angeboten, `fehler` ist die letzte Fehlernummer. */
  zn?: { ein: Record<string, 'angenommen' | 'geloescht'>; aus: Record<string, { strecke: string; angenommen: boolean; seit: number }>; fehler: number };
  leidis?: LeidisZustand;
  /** Mitgeteilte Gleiswechsel: Zugnummer, Nummer des Halts, neues Gleis. */
  umleitung?: Record<string, Record<number, string>>;
  /** Züge, die der Nachbar auf Wunsch zurückhält. */
  zurueck?: string[]; funk?: FunkZustand; ereignisse?: EreignisZustand;
}
export interface FunkPartner { art: 'zug' | 'stelle' | 'extern' | 'gruppe' | 'notruf'; id: string; name: string; ruf: string; person: string; stimme: Stimme }
export interface Stimme { nr: number; tempo: number; hoehe: number }
export interface FunkWort { nr: number; wer: 'fdl' | 'partner'; name: string; text: string; sprich?: string; stimme?: Stimme }
export type Anliegen = { typ: 'halt' | 'tafel' | 'weiche' | 'fertig' } | { typ: 'gleis'; ist: string; soll: string } | { typ: 'erlaubnis' | 'jetzt'; zug: string } | { typ: 'meldung'; text: string };
export interface Rangierauftrag { von: string; ziel: string; start: string; tafel: string; phase: 'hin' | 'kehrt' | 'rueck' | 'fertig'; richtung: Richtung; vmax: number; seit?: number }
export interface Gespraech {
  nr: number; partner: FunkPartner; richtung: 'an' | 'ab'; phase: 'ruft' | 'spricht'; seit: number; zuletzt: number; worte: FunkWort[]; anliegen: Anliegen | null;
  /** Wiederholter Auftrag, den der Fahrdienstleiter noch bestätigen soll. */
  frage: { typ: 'gleis'; halt: number; gleis: string } | { typ: 'rangieren'; auftrag: Rangierauftrag } | { typ: 'hinweis' } | { typ: 'zustimmung' } | { typ: 'zugmeldung'; zug: string; minute: number | null } | null;
  /** Ankommende Zugmeldung: Der Nachbar hat angeboten oder abgemeldet und wartet auf die Antwort. */
  meldung?: { zug: string; minute: number; stufe: 'angeboten' | 'abgemeldet' };
  /** Zug, um den es in den letzten Zugmeldungen ging. */
  zuletztZug?: string;
  /** Stand beim Verfahren Befehlsübermittlung. */
  befehl?: { phase: 'angekuendigt' | 'wartet' | 'bereit' | 'diktat' | 'schluss' | 'beendet'; gehoert: string; entwurf?: Entwurf };
  schluss: number; erinnert: boolean;
}
export interface FunkZustand {
  nr: number; anrufe: { nr: number; partner: FunkPartner; anliegen: Anliegen; seit: number; dringend: boolean }[]; gespraech: Gespraech | null;
  verlauf: { zeit: number; name: string; art: 'an' | 'ab' | 'verpasst'; ruf?: string; dauer?: number; partner: { art: string; id: string } }[];
  rang: Record<string, Rangierauftrag>; steht: Record<string, number>; naechster: Record<string, number>; gemeldet: string[]; nummern: Record<string, string>;
  /** Abgehende Züge: angeboten und abgelehnt, angenommen oder mit Minute abgemeldet. */
  zugmeldungen?: Record<string, { stand: 'wartet' | 'gerufen' | 'angenommen' | 'abgemeldet'; minute?: number; nach?: string; offen?: boolean }>;
  entwurf?: Entwurf; befehle?: Ausgabe[]; befehlNr?: number;
}
/** Eingaben in LeiDis. `ursachen` ist nach Zug, Betriebsstelle und Fahrstatus geordnet: 32514/TRT/4. `durch` nennt dazu den verursachenden Zug. */
export interface LeidisZustand { ursachen: Record<string, number>; durch?: Record<string, string>; bemerkungen: { zug: string; zeit: number; text: string }[] }
/** Eingaben der Reisendeninformation. `halte` ist nach der Nummer des Halts im Fahrplan geordnet, `seit` ist die Uhrzeit der Prognose, `grund` und `qualitaet` sind Schlüssel aus kern/ris.ts. */
export interface RisHalt { ausfall?: boolean; prognose?: number; seit?: number; gleis?: string; grund?: number }
export interface RisFahrt { ausfall?: boolean; qualitaet?: number[]; halte?: Record<number, RisHalt> }
export interface RisStoerung { nr: number; seit: number; grund: number; text: string }
/** Zeile der TP-Meldungen: was wann zu einem Zug eingegeben wurde. */
export interface RisMeldung { zug: string; zeit: number; text: string }
/** Interne Nachricht an Mitarbeiter, so wie sie eingegeben wurde. */
export interface RisNachricht { nr: number; zug: string; zeit: number; an: string[]; text: string }
export interface RisZustand { fahrten: Record<string, RisFahrt>; stoerungen: RisStoerung[]; nr: number; protokoll?: RisMeldung[]; nachrichten?: RisNachricht[] }
export interface Antwort { ok: boolean; text: string }
