/**
 * Befehlsvordruck für den Fahrdienstleiter. Nummern, Aufträge und Gründe entsprechen dem Vordruck 408.0411V01 (gültig seit 14.12.2025),
 * der Ablauf beim Diktieren Ril 408.0411A02 (gültig ab 13.12.2026). Aufbau und Darstellung sind selbst erstellt.
 */
export interface Feld { f: string; l: string; b: number }
export interface Wahl { k: string; t: string }
/** Eine innere Liste ist eine Angabe, die leer bleiben darf und dann auch nicht diktiert wird. */
export type Teil = string | Feld | Wahl | Teil[];
export interface Auftrag { nr: string; teile: Teil[] }
export interface BefehlDaten { nr: number; titel: string; auftraege: Auftrag[] }
/** Felder und Kreuze sind nach Befehl und Nummer benannt: „5/x.42“ ist die Geschwindigkeit in Befehl 5. */
export interface Entwurf { zug: string; standort: string; ort: string; name: string; kreuze: string[]; felder: Record<string, string> }
export interface Ausgabe extends Entwurf { kennung: string; datum: string; zeit: number; widerrufen?: string }

const F = (f: string, l: string, b = 14): Feld => ({ f, l, b }), K = (k: string, t: string): Wahl => ({ k, t }), A = (nr: string, ...teile: Teil[]): Auftrag => ({ nr, teile });
const FREI = A('x.95', 'Zusätzliche Anweisungen:', F('x.96', 'Freitext', 44)), SICHT = A('x.25', 'ist vom Fahren auf Sicht befreit'), ZM = 'Zugmeldestelle', KS = 'km / Signal';
const ORT: Teil[] = ['zwischen/in', F('x.43', ZM, 18), ['und', F('x.44', ZM, 18)], ['von', F('x.47', KS), 'bis', F('x.48', KS)]];
export const BEFEHLE: BefehlDaten[] = [
  { nr: 1, titel: 'Vorbeifahrt am EOA / Vorbeifahrt am Signal', auftraege: [A('1.10', 'darf vorbeifahren am EOA/Signal', F('1.11', 'km / Signal, Zugmeldestelle', 26), ['und', F('1.12', 'km / Signal, Zugmeldestelle', 26)], ['und', F('1.13', 'km / Signal, Zugmeldestelle', 26)]), SICHT, FREI] },
  { nr: 2, titel: 'Weiterfahren nach TR / Weiterfahren nach Vorbeifahrt', auftraege: [A('2.10', 'darf in SR weiterfahren, wenn keine ETCS-Fahrterlaubnis empfangen wurde'), SICHT, FREI] },
  { nr: 3, titel: 'Verbleiben im Stillstand', auftraege: [A('3.10', 'Verbleiben im Stillstand'), A('3.15', '„Fahrt beenden“ durchführen'), A('3.20', 'Vorhandene ETCS-Fahrterlaubnis löschen')] },
  { nr: 4, titel: 'Widerruf eines Befehls', auftraege: [A('4.10', 'Befehl', F('4.11', 'eindeutige Kennung', 20), 'wird widerrufen')] },
  { nr: 5, titel: 'Fahren mit Geschwindigkeitsbeschränkung', auftraege: [A('x.41', 'Geschwindigkeitsbeschränkung', F('x.42', 'km/h', 5), ...ORT), FREI] },
  { nr: 6, titel: 'Fahren auf Sicht', auftraege: [A('6.40', 'Fahren auf Sicht', ...ORT), A('x.41', 'Geschwindigkeitsbeschränkung', F('x.42', 'km/h', 5)), A('x.90', 'Strecke aus folgendem Grund prüfen:', F('x.91', 'Freitext', 20), 'Ergebnis melden an', F('x.92', 'Freitext', 18)), FREI] },
  { nr: 7, titel: 'Starten in SR', auftraege: [A('7.10', 'darf in SR starten'), A('7.20', 'darf vorbeifahren am EOA', F('7.21', 'Signal, Zugmeldestelle', 26)), SICHT] },
  { nr: 8, titel: 'BÜ sichern', auftraege: [A('8.50', 'muss halten vor BÜ zwischen/in', F('x.43', ZM, 18), ['und', F('x.44', ZM, 18)], 'in', F('8.51', 'km', 7), ...['8.52', '8.53', '8.54', '8.55', '8.56'].map(f => ['und', F(f, 'km', 7)]), 'und darf weiterfahren, wenn BÜ gesichert ist')] },
  { nr: 9, titel: 'Fahren mit eingeschränkter Fahrstromversorgung', auftraege: [A('9.40', 'Eingeschränkte Fahrstromversorgung', ...ORT, 'Einschränkung der Fahrstromversorgung signalisiert:', K('9.67', 'ja'), K('9.68', 'nein')), A('9.70', 'Fahren mit gesenktem Stromabnehmer'), A('9.75', 'Fahren mit ausgeschaltetem Hauptschalter')] },
  { nr: 21, titel: 'Einfahrt / Weiterfahrt', auftraege: [A('21.10', 'darf in/auf der', F('21.11', ZM, 20), K('21.12', 'einfahren'), K('21.13', 'weiterfahren'))] },
  { nr: 22, titel: 'Ausfahrt aus dem Bf/Bft', auftraege: [A('22.10', 'darf aus dem', F('22.11', 'Bf / Bft', 24), 'ausfahren')] },
  { nr: 23, titel: 'Fahren auf dem Gegengleis', auftraege: [A('23.10', 'fährt auf dem Gegengleis von', F('23.11', ZM, 18), 'bis', F('23.12', ZM, 18))] },
  { nr: 24, titel: 'Zurückkehrende Fahrten', auftraege: [A('24.10', K('24.11', 'fährt'), K('24.12', 'schiebt nach'), 'von', F('24.13', ZM, 18), 'in Richtung', F('24.14', ZM, 18), 'bis', F('24.15', KS), 'und kehrt zurück'), A('24.20', 'Hinfahrt auf Regelgleis, Rückfahrt auf Gegengleis'), A('24.30', 'Hinfahrt auf Gegengleis, Rückfahrt auf Regelgleis')] },
  { nr: 25, titel: 'Weiterfahren sowie Ein- und Ausfahren vom Gegengleis', auftraege: [A('25.10', 'darf vom Gegengleis ab km', F('25.11', 'km', 7), 'auf der', F('25.12', 'Abzw / Üst', 20), 'weiterfahren'), A('25.20', 'darf vom Gegengleis ab km', F('25.21', 'km', 7), 'auf der', F('25.22', 'Abzw / Üst', 20), 'weiterfahren'), A('25.30', 'darf vom Gegengleis ab km', F('25.31', 'km', 7), 'in den', F('25.32', 'Bf / Bft', 20), 'einfahren', [K('25.34', 'und ausfahren')])] },
  { nr: 26, titel: 'Halten auf dem Gegengleis', auftraege: [A('26.10', 'muss auf dem Gegengleis halten', K('26.11', 'vor Signal Ne 1'), K('26.12', 'in Höhe des'), [F('26.13', 'Signal', 12)], ['in km', F('26.14', 'km', 7)], 'des/der', F('26.15', ZM, 20))] },
  { nr: 27, titel: 'LZB abschalten', auftraege: [A('27.10', 'muss die LZB von', F('27.11', ZM, 18), 'bis', F('27.12', ZM, 18), 'abschalten')] },
  { nr: 28, titel: 'Wechsel ETCS-Level / Wechsel ETCS-Betriebsart', auftraege: [A('28.10', 'muss ETCS-Level', F('28.11', 'ETCS-Level', 8), 'wählen'), A('28.20', 'muss ETCS-Betriebsart', F('28.21', 'ETCS-Betriebsart', 8), 'wählen')] },
  { nr: 29, titel: 'Weiterfahrt signalgeführt / Weiterfahrt mit höchstens 40 km/h', auftraege: [A('29.10', 'darf signalgeführt weiterfahren'), A('29.20', 'muss 2000 m mit höchstens 40 km/h fahren'), A('29.30', 'muss bis zum Erkennen der Stellung des nächsten Hauptsignals mit höchstens 40 km/h fahren')] },
  { nr: 30, titel: 'Aus der LZB entlassen', auftraege: [A('30.10', 'darf sich aus der LZB entlassen')] },
  { nr: 31, titel: 'Rangieren über Ra 10 oder Einfahrweiche', auftraege: [A('31.10', 'darf im', F('31.11', 'Bf / Bft', 20), 'auf Einfahrgleis aus Richtung', F('31.13', ZM, 18), 'über', K('31.14', 'Signal Ra 10'), K('31.15', 'Einfahrweiche'), [F('31.16', 'Nr. Einfahrweiche', 8)], 'hinaus bis', F('31.17', 'Uhrzeit', 7), 'rangieren')] },
  { nr: 32, titel: 'Anhalten', auftraege: [A('32.10', 'muss anhalten vor', F('32.11', 'Stelle, vor der anzuhalten ist', 36))] },
  { nr: 33, titel: 'gestörte LZB-Bk/ETCS-Bk', auftraege: [A('33.10', 'muss bis zur gestörten', F('33.11', 'LZB-Bk / ETCS-Bk', 16), 'mit höchstens der im Fahrplan angegebenen Geschwindigkeit fahren und dort auch bei LZB-Fahrt/ETCS-Fahrterlaubnis anhalten')] },
  { nr: 34, titel: 'VMZ einstellen', auftraege: [A('34.10', 'muss VMZ', F('34.11', 'km/h', 6), 'von', F('34.12', ZM, 18), 'bis', F('34.13', ZM, 18), 'einstellen')] },
  { nr: 95, titel: 'Zusätzliche Anweisungen', auftraege: [A('95.10', 'muss bis zur Langsamfahrstelle höchstens mit der nach Fahrplan zulässigen Geschwindigkeit fahren und niedrigere Geschwindigkeiten gemäß Führerraumanzeige und Langsamfahrsignalen beachten'), A('95.20', 'muss bei Annäherung an den BÜ/RÜ Signal Zp 1 geben und BÜ/RÜ schnellstens räumen, wenn erstes Fahrzeug Straßenmitte/RÜ-Mitte erreicht hat'), A('95.30', 'muss Personen an und im Gleis durch Signal Zp 1 warnen und anhalten, wenn Personen das Gleis nicht verlassen'), A('95.40', 'muss bei Annäherung an den Bahnsteig Signal Zp 1 geben'), A('95.50', 'PZB in/am', F('95.51', 'km / Signal, Zugmeldestelle', 26), K('95.53', 'ständig wirksam'), K('95.54', 'unwirksam')), A('95.95', 'muss folgende Anweisungen beachten:', F('95.96', 'Freitext', 60))] },
];
/** Gründe mit der vorgegebenen Geschwindigkeit. „FaS“ ist der Auftrag zum Fahren auf Sicht, leer heißt: von Fall zu Fall verschieden. */
export const GRUENDE: [number, string, string][] = [[10, 'Gleis kann besetzt sein', 'FaS'], [11, 'Personen im Gleis / Kinder am Gleis', 'FaS'], [12, 'Fahrzeuge im Gleis', 'FaS'], [13, 'Mehrere Sperrfahrten unterwegs', 'FaS'], [14, 'Einfahrt in ein Stumpfgleis', '30'], [15, 'Einfahrt in ein teilweise besetztes Gleis, nur teilweise befahrbares Gleis oder besonders kurzes Stumpfgleis', '20'], [16, 'Kein Durchrutschweg', '30'], [17, 'Auf der Strecke ruht die Arbeit', '50'], [18, 'Reisezug muss ausnahmsweise über Güterzuggleise fahren', '40'], [19, 'Bahnübergang nicht ausreichend gesichert', '20'], [20, 'Spurrillen nicht von Eis und Schnee befreit', '30'], [21, 'Reisendenübergang nicht gesichert', '5'], [22, 'Bauarbeiten', ''], [23, 'Unbefahrbare Stelle im gesperrten Gleis', 'FaS'], [24, 'Zustand nach Bauarbeiten', ''], [25, 'Arbeitsstelle nicht benachrichtigt', 'FaS'], [26, 'Niedrigere Geschwindigkeit gegenüber La', ''], [27, 'Beschäftigte im gesperrten Gleis', '20 FaS'], [28, 'Verdacht auf Mängel am Oberbau', '25 FaS'], [29, 'Mängel am Oberbau', ''], [30, 'Verdacht auf Oberleitungsschäden (auch im benachbarten Gleis)', 'FaS'], [31, 'Verdacht auf Unwetterschäden (Erdrutsch, Sturmschäden etc.)', 'FaS'], [32, 'Verdacht auf Eiszapfen im Tunnel', 'FaS'], [33, 'PZB-Streckeneinrichtung gestört (gilt nicht bei Anzeigeführung)', '50'], [34, 'Weichen außer Abhängigkeit von Signalen', '50'], [35, 'Weiche mit HV 73 ohne Sperrvorrichtung gesichert', '5'], [36, 'Heißläuferortungsanlage / Festbremsortungsanlage gestört', '200'], [37, 'Warnung von Reisenden auf Bahnsteigen nicht möglich', ''], [38, 'Reisende nicht über Bahnsteigänderung informiert', 'FaS'], [39, 'Engstelle für Lü-Sendungen', '10'], [40, 'Eingeschränkte Tragfähigkeit der Bahnanlagen bei Schwerwagen', ''], [41, 'Spitzensignal unvollständig', '40'], [42, 'Windwarnung', '80'], [43, 'Schwungfahrabschnitt', '140']];

export const leererEntwurf = (): Entwurf => ({ zug: '', standort: '', ort: '', name: '', kreuze: [], felder: {} });
/** Übernimmt nur, was der Vordruck kennt. */
export function pruefeEntwurf(w: unknown): Entwurf {
  const o = (w && typeof w === 'object' ? w : {}) as Partial<Entwurf>, t = (x: unknown, n = 60) => typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '', e = leererEntwurf(), kennt = new Set<string>(), felder = new Set<string>();
  for (const b of BEFEHLE) for (const a of b.auftraege) { kennt.add(`${b.nr}/${a.nr}`); (function geh(l: Teil[]) { for (const q of l) if (Array.isArray(q)) geh(q); else if (typeof q === 'object') if ('f' in q) felder.add(`${b.nr}/${q.f}`); else kennt.add(`${b.nr}/${q.k}`); })(a.teile); }
  e.zug = t(o.zug, 12); e.standort = t(o.standort); e.ort = t(o.ort); e.name = t(o.name, 40); e.kreuze = Array.isArray(o.kreuze) ? [...new Set(o.kreuze.filter(k => kennt.has(k)))] : [];
  for (const [k, v] of Object.entries(o.felder ?? {})) if (felder.has(k) && t(v).trim()) e.felder[k] = t(v, 160); return e;
}
const hat = (e: Entwurf, b: number, nr: string) => e.kreuze.includes(`${b}/${nr}`), gewaehlt = (e: Entwurf) => BEFEHLE.filter(b => b.auftraege.some(a => hat(e, b.nr, a.nr)));
export const feld = (e: Entwurf, b: number, f: string) => e.felder[`${b}/${f}`]?.trim() ?? '';
/** Nennt den ersten Fehler im Vordruck. Regeln: Ril 408.0411A01. */
export function mangel(e: Entwurf): string | null {
  if (!e.zug.trim()) return 'Zugnummer fehlt (Feld A)'; if (!e.standort.trim()) return 'Standort des Zuges fehlt (Feld C)'; if (!e.ort.trim()) return 'Standort des Anweisenden fehlt (Feld D)';
  const l = gewaehlt(e); if (!l.length) return 'Es ist kein Auftrag angekreuzt';
  for (const b of l) {
    for (const a of b.auftraege) if (hat(e, b.nr, a.nr)) {
      const leer = a.teile.find(q => typeof q === 'object' && !Array.isArray(q) && 'f' in q && !feld(e, b.nr, q.f)) as Feld | undefined; if (leer) return `Befehl ${b.nr}: Angabe ${leer.f} fehlt (${leer.l})`;
      const w = a.teile.filter(q => typeof q === 'object' && !Array.isArray(q) && 'k' in q) as Wahl[], n = w.filter(q => hat(e, b.nr, q.k)).length; if (w.length && n !== 1) return `Befehl ${b.nr}: bitte genau eine Möglichkeit ankreuzen (${w.map(q => q.t).join(' oder ')})`;
    }
    const haupt = b.auftraege[0]!; if (b.nr < 9 && b.nr !== 7 && !hat(e, b.nr, haupt.nr)) return `Befehl ${b.nr}: Auftrag ${haupt.nr} ist immer anzukreuzen`;
    for (const f of ['x.42', '34.11']) { const v = feld(e, b.nr, f); if (v && !/^\d{1,3}$/.test(v)) return `Befehl ${b.nr}: Geschwindigkeit bitte nur als Zahl`; }
  }
  if (e.kreuze.some(k => k.endsWith('/x.25')) && hat(e, 6, '6.40')) return 'Auftrag x.25 und Befehl 6 dürfen nicht kombiniert werden';
  return null;
}
function satz(e: Entwurf, b: number, l: Teil[]): string {
  return l.map(q => typeof q === 'string' ? q : Array.isArray(q) ? q.some(x => typeof x === 'object' && !Array.isArray(x) && ('f' in x ? feld(e, b, x.f) : hat(e, b, x.k))) ? satz(e, b, q) : '' : 'f' in q ? feld(e, b, q.f) + (q.l === 'km/h' ? ' km/h' : '') : hat(e, b, q.k) ? q.t : '').filter(Boolean).join(' ');
}
/** Das Diktat in der Reihenfolge der Ril: Kopfzeile, Befehle, eindeutige Kennung. Jeder Eintrag ist ein Abschnitt zum Vorlesen. */
export function diktat(e: Entwurf, kennung: string): string[] {
  const seiten = ([['Befehle 1 bis 9', gewaehlt(e).filter(b => b.nr < 10)], ['Befehle 21 bis 95', gewaehlt(e).filter(b => b.nr > 10)]] as const).filter(s => s[1].length);
  return [...seiten.flatMap(([t, l], i) => [`${t}. Zugnummer ${e.zug}. Standort des Zuges: ${e.standort}. Anzahl der Vordrucke: ${i + 1} von ${seiten.length}. Standort des Anweisenden: ${e.ort}.`,
    ...l.map(b => `Befehl ${b.nr} ankreuzen. ${b.auftraege.filter(a => hat(e, b.nr, a.nr)).map(a => `Auftrag ${a.nr.replace('x.', b.nr + '.')} ankreuzen: ${satz(e, b.nr, a.teile).replace('zwischen/in', feld(e, b.nr, 'x.44') ? 'zwischen' : 'in').replace('EOA/Signal', 'Signal')}.`).join(' ')}`)]), `Eindeutige Kennung ${kennung}.`];
}
/** Nummern der angekreuzten Aufträge ohne Punkt, zum Abgleich mit einem gesprochenen Diktat. */
export const ziffern = (e: Entwurf) => gewaehlt(e).flatMap(b => b.auftraege.filter(a => hat(e, b.nr, a.nr)).map(a => a.nr.replace('x.', b.nr + '.').replace('.', '')));
/** Befehle, die nur für anzeigegeführte Züge gelten. */
export const nurAnzeige = (e: Entwurf) => gewaehlt(e).find(b => [2, 7, 27, 28, 30, 33].includes(b.nr))?.nr ?? (e.kreuze.find(k => k.endsWith('/x.25')) ? 'x.25' : null);
