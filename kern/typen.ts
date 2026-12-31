export type Richtung = 'ost' | 'west';
export type Lage = 'plus' | 'minus';
export type Punkt = [number, number];

export interface AbschnittDaten { id: string; art: 'gleis' | 'strecke'; laenge: number; west: string | null; ost: string | null; bahnsteig?: boolean }
/** Eine Weiche ist zugleich ihr eigener Freimeldeabschnitt. `spitze` nennt die Seite der Weichenspitze. */
export interface WeichenDaten { id: string; laenge: number; spitze: Richtung; spitzeNach: string; plus: string; minus: string; laufzeit: number }
export interface SignalDaten { id: string; art: 'einfahr' | 'ausfahr' | 'sperr'; abschnitt: string; richtung: Richtung; sb?: string }
/** Zielpunkt einer Rangierfahrt ohne Signal, z. B. Rangierhalttafel. */
export interface HalttafelDaten { id: string; abschnitt: string; richtung: Richtung }
export interface StreckenDaten { id: string; abschnitt: string; nachbar: string; seite: Richtung; vmax: number; erlaubnisZuBeginn: 'eigen' | 'nachbar' }
export interface FahrstrassenDaten {
  id: string; art: 'zug' | 'rangier'; start: string; ziel: string; vmax: number;
  fahrweg: string[]; durchrutschweg: string[]; lagen: Record<string, Lage>;
  flankenschutz: string[]; zwischensignale: string[]; strecke?: string;
}
export interface FahrplanEintrag { nr: string; gattung: string; von: string; nach: string; gleis: string; einbruch: number; abfahrt: number; laenge: number; achsen: number; vmax: number }
export interface Ansicht {
  breite: number; hoehe: number;
  gleise: Record<string, Punkt[]>;
  weichen: Record<string, { spitze: Punkt; plus: Punkt; minus: Punkt }>;
  signale: Record<string, Punkt>;
  ziele: Record<string, Punkt>;
  zugnummern: Record<string, Punkt>;
  texte: { text: string; ort: Punkt }[];
}
export interface Stellwerkspaket {
  format: 1; id: string; name: string; version: string; bauart: string; bezirk: string; beginn: number;
  abschnitte: AbschnittDaten[]; weichen: WeichenDaten[]; signale: SignalDaten[]; halttafeln: HalttafelDaten[];
  strecken: StreckenDaten[]; fahrstrassen: FahrstrassenDaten[]; dwegAufloesezeit: number;
  fahrplan: FahrplanEintrag[]; ansichten: { lupe: Ansicht; bereichsuebersicht: Ansicht };
}
export interface Bauartprofil {
  id: string; name: string; trennerZug: string; trennerRangier: string;
  befehle: Record<string, { text: string; element: string; kf: boolean; beleg: string }>;
  merkhinweise: Record<string, string>;
  nichtVerfuegbar: Record<string, string>;
  farben: Record<string, string>;
}

export interface AbschnittZustand { zaehler: number; letzteZaehlung: 'ein' | 'aus' | null; zaehlfehler: number }
export interface WeichenZustand { lage: Lage | null; soll: Lage; rest: number; gesperrt: boolean; befahrsperre: boolean; aufgefahren: boolean; gestoert: boolean }
export type Begriff = 'Halt' | 'Ks1' | 'Ks2' | 'Sh1' | 'Zs1' | 'Zs7';
export interface SignalZustand { begriff: Begriff; vmax: number; gesperrt: boolean; sb: boolean; zsBis: number }
export interface FahrstrassenZustand {
  id: string; phase: 'lauf' | 'verschlossen' | 'festgelegt'; seit: number;
  befahren: boolean[]; aufgeloest: boolean[]; dweg: boolean; dwegSeit: number | null; streckeBefahren: boolean; signalVerbraucht: boolean;
}
export interface StreckenZustand { erlaubnis: 'eigen' | 'nachbar'; vorgeblockt: boolean }
export interface ZugZustand {
  nr: string; art: 'zug' | 'rangier'; richtung: Richtung; laenge: number; achsen: number; vmax: number; vzul: number; v: number;
  spur: string[]; pos: number; haltIn: string | null; haltBis: number; steht: boolean; plan: string | null;
}
export interface Meldung { nr: number; zeit: number; art: 'bedienung' | 'abgelehnt' | 'stoerung' | 'betrieb'; text: string; quittiert: boolean }
/** Reiner Datenzustand: kann jederzeit als JSON gespeichert und wieder geladen werden. */
export interface Zustand {
  paket: string; version: string; takt: number;
  abschnitte: Record<string, AbschnittZustand>; weichen: Record<string, WeichenZustand>; signale: Record<string, SignalZustand>;
  strecken: Record<string, StreckenZustand>; fahrstrassen: FahrstrassenZustand[]; zuege: ZugZustand[]; offen: string[];
  meldungen: Meldung[]; meldungsNr: number; zaehlwerk: number;
  lkGesperrt: boolean; merkhinweise: Record<string, string[]>;
}
export interface Antwort { ok: boolean; text: string }
