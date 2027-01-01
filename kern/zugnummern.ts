// Zugnummern: Annehmen und Anbieten an den Grenzen des Stellbereichs, Ersetzen und Löschen im Gleis.
import type { Antwort, FahrplanEintrag, StreckenDaten, ZugZustand } from './typen.ts';
import { TAKTE_JE_SEKUNDE, type Kern } from './kern.ts';

/** So viele Sekunden vor der Ankunft bietet der Nachbar den Zug an. So lange braucht er selbst, um einen Zug anzunehmen. */
const ANGEBOT_VORHER = 120, ANTWORT_NACH = 8;
const ja: Antwort = { ok: true, text: '' }, nein = (text: string): Antwort => ({ ok: false, text });
/** `ein`: Zug kommt vom Nachbarn, `aus`: eigener Zug ist dem Nachbarn angeboten. */
export interface Anbietefeld { zn: string; art: 'ein' | 'aus'; angenommen: boolean }

const stand = (k: Kern) => k.z.zn ??= { ein: {}, aus: {}, fehler: 0 };
/** Angezeigte Zugnummer. Sie weicht ab, solange eine Fehlernummer oder eine falsche Eingabe im Feld steht. */
export const anzeige = (z: ZugZustand) => z.zn ?? z.nr;
/** Strecke zu einem Nachbarstellwerk. Aus der Abstellanlage wird kein Zug angeboten. */
const anNachbar = (s: StreckenDaten) => !s.gegen && !s.abstell;
const grenze = (k: Kern, id: string) => k.paket.strecken.find(s => s.id === id && anNachbar(s));
const ankommend = (k: Kern, s: StreckenDaten): FahrplanEintrag | undefined => k.paket.fahrplan.filter(p => p.von === s.id && k.kommt(p.nr) && p.einbruch - k.zeit < ANGEBOT_VORHER && k.z.zn?.ein[p.nr] !== 'geloescht').sort((a, b) => a.einbruch - b.einbruch)[0];

export function anbietefelder(k: Kern): Record<string, Anbietefeld[]> {
  return Object.fromEntries(k.paket.strecken.filter(anNachbar).map(s => {
    const p = ankommend(k, s), aus = Object.entries(k.z.zn?.aus ?? {}).filter(([, a]) => a.strecke === s.id).map(([nr, a]): Anbietefeld => ({ zn: nr, art: 'aus', angenommen: a.angenommen }));
    return [s.id, [...aus, ...(p ? [{ zn: p.nr, art: 'ein' as const, angenommen: k.z.zn?.ein[p.nr] === 'angenommen' }] : [])]];
  }));
}

export function zugnummernbefehl(k: Kern, befehl: string, id: string, mehr: string[]): Antwort {
  const s = grenze(k, id), z = stand(k), zug = k.z.zuege.find(x => x.spur.at(-1) === id);
  if (befehl === 'ANN' || (befehl === 'LOE' && s)) {
    if (!s) return nein('Anbietefeld ist unbekannt'); if (mehr.length) return nein('Befehl ist unbekannt');
    const p = ankommend(k, s), eigener = Object.keys(z.aus).find(nr => z.aus[nr]!.strecke === id);
    if (befehl === 'LOE') { if (eigener) { delete z.aus[eigener]; return ja; } if (!p) return nein('kein Zug im Anbietefeld'); z.ein[p.nr] = 'geloescht'; return ja; }
    if (!p) return nein('kein Zug angeboten'); if (z.ein[p.nr]) return nein(`Zug ${p.nr} ist bereits angenommen`); z.ein[p.nr] = 'angenommen'; return ja;
  }
  if (!Object.hasOwn(k.z.abschnitte, id)) return nein('Element ist unbekannt');
  if (befehl === 'LOE') { if (mehr.length) return nein('Befehl ist unbekannt'); if (!zug || anzeige(zug) === '') return nein(`In ${id} steht keine Zugnummer`); zug.zn = ''; return ja; }
  if (!zug) return nein(`In ${id} ist kein Zug`);
  const wert = mehr[0] ?? ''; if (mehr.length > 1) return nein('Befehl ist unbekannt');
  if (befehl === 'ERS') {
    if (!/^\d{1,6}$/.test(wert)) return nein('Zugnummer eingeben, höchstens 6 Ziffern');
    if (k.z.zuege.some(x => x !== zug && anzeige(x) === wert)) return nein(`Zugnummer ${wert} ist bereits vergeben`);
    if (wert === zug.nr) delete zug.zn; else zug.zn = wert; return ja;
  }
  const nach = grenze(k, wert); if (!nach) return nein('Anbietefeld ist unbekannt'); // ANB
  const zn = anzeige(zug); if (!zn) return nein('Zug hat keine Zugnummer, zuerst ERS'); if (z.aus[zn]) return nein(`Zug ${zn} ist bereits angeboten`);
  if (zn !== zug.nr) return nein(`Zugnummer ${zn} ist in ${nach.nachbar} nicht bekannt, zuerst ERS`);
  const plan = k.paket.fahrplan.find(p => p.nr === zug.plan); if (plan && plan.nach !== wert) return nein(`Zug ${zn} fährt nicht nach ${nach.nachbar}`);
  z.aus[zn] = { strecke: wert, angenommen: false, seit: k.z.takt }; return ja;
}

/** Ein Zug ist vom Nachbarn hereingefahren. Ohne angenommene Zugnummer bekommt er eine Fehlernummer. */
export function eingefahren(k: Kern, nr: string) {
  const z = stand(k), zug = k.z.zuege.find(x => x.nr === nr)!, angenommen = z.ein[nr] === 'angenommen'; delete z.ein[nr]; if (angenommen) return;
  zug.zn = 'F' + String(z.fehler = z.fehler % 999 + 1).padStart(3, '0'); k.meldung('betrieb', `Zugnummer nicht angenommen: Fehlernummer ${zug.zn} in ${zug.spur[0]}`);
}

/** Was der Annahme durch den Nachbarn entgegensteht: besetzte Strecke oder ein Zug, der vorher kommt. */
function frei(k: Kern, s: StreckenDaten) {
  const e = k.z.strecken[s.id]!; if (e.erlaubnis === 'eigen') return true;
  return !k.belegt(s.abschnitt) && !k.paket.fahrplan.some(p => p.von === s.id && k.kommt(p.nr) && !k.z.zurueck?.includes(p.nr) && p.einbruch - k.zeit < 300);
}

export function taktZugnummern(k: Kern) {
  if (k.z.takt % TAKTE_JE_SEKUNDE) return;
  for (const s of k.paket.strecken) if (anNachbar(s)) for (const p of k.paket.fahrplan) if (p.von === s.id && Math.round(p.einbruch - k.zeit) === ANGEBOT_VORHER - 1 && k.kommt(p.nr)) k.meldung('betrieb', `Zug ${p.nr} von ${s.nachbar} angeboten`);
  const aus = k.z.zn?.aus; if (!aus) return;
  for (const [nr, a] of Object.entries(aus)) {
    const s = grenze(k, a.strecke); if (!s || !k.z.zuege.some(x => x.nr === nr)) { delete aus[nr]; continue; }
    // Hat der Fahrdienstleiter die Erlaubnis nach der Annahme wieder abgegeben, kommt sie zurück, sobald die Strecke frei ist.
    if ((a.angenommen && k.z.strecken[s.id]!.erlaubnis === 'eigen') || k.z.takt - a.seit < ANTWORT_NACH * TAKTE_JE_SEKUNDE || !frei(k, s)) continue;
    if (!a.angenommen) { a.angenommen = true; k.meldung('betrieb', `${s.nachbar} nimmt Zug ${nr} an`); }
    const e = k.z.strecken[s.id]!; if (e.erlaubnis !== 'eigen') { e.erlaubnis = 'eigen'; k.meldung('betrieb', `Erlaubnis von ${s.nachbar} erhalten`); }
  }
}
