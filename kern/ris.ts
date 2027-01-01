// Reisendeninformation nach dem Vorbild des RIS-Eingabetools: Fahrten suchen, Abweichungen erfassen.
// Ausfälle und Haltausfälle ändern den Lauf der Züge, alles andere ist Information für die Reisenden.
import type { Kern } from './kern.ts';
import type { Antwort, FahrplanEintrag, RisFahrt, RisHalt, RisMeldung, RisNachricht, RisStoerung } from './typen.ts';

/** Schlüssel und Texte der Reisendeninformation, soweit sie für Regionalzüge passen. Quelle: Travel::Status::DE::IRIS. */
export const GRUENDE: Record<number, string> = {
  2: 'Polizeieinsatz', 3: 'Feuerwehreinsatz auf der Strecke', 5: 'Ärztliche Versorgung eines Fahrgastes', 7: 'Unbefugte Personen auf der Strecke', 8: 'Notarzteinsatz auf der Strecke', 9: 'Streikauswirkungen', 10: 'Tiere auf der Strecke', 11: 'Unwetter',
  14: 'Defekt am Bahnhof', 15: 'Beeinträchtigung durch Vandalismus', 17: 'Beschädigung einer Brücke', 18: 'Umgestürzter Baum auf der Strecke', 19: 'Unfall an einem Bahnübergang', 21: 'Warten auf Anschlussreisende', 22: 'Witterungsbedingte Beeinträchtigungen',
  28: 'Gegenstände auf der Strecke', 30: 'Personalausfall im Stellwerk', 31: 'Bauarbeiten', 32: 'Längere Haltezeit am Bahnhof', 34: 'Defekt an einem Signal', 35: 'Streckensperrung', 36: 'Technische Störung am Zug', 37: 'Kurzfristiger Fahrzeugausfall', 38: 'Defekt an der Strecke',
  40: 'Defektes Stellwerk', 41: 'Defekt an einem Bahnübergang', 42: 'Außerplanmäßige Geschwindigkeitsbeschränkung', 43: 'Verspätung eines vorausfahrenden Zuges', 44: 'Warten auf einen entgegenkommenden Zug', 45: 'Vorfahrt eines anderen Zuges', 47: 'Verspätete Bereitstellung', 48: 'Verspätung aus vorheriger Fahrt',
  49: 'Kurzfristiger Personalausfall', 51: 'Verspätetes Personal aus vorheriger Fahrt', 55: 'Technischer Defekt an einem anderen Zug', 57: 'Zusätzlicher Halt', 59: 'Schnee und Eis', 61: 'Defekte Tür', 63: 'Technische Untersuchung am Zug', 64: 'Defekt an einer Weiche', 65: 'Erdrutsch', 66: 'Hochwasser', 68: 'Hohes Fahrgastaufkommen', 99: 'Verzögerungen im Betriebsablauf',
};
export const QUALITAET: Record<number, string> = {
  70: 'WLAN nicht verfügbar', 77: '1. Klasse fehlt', 78: 'Ersatzverkehr mit Bus ist eingerichtet', 79: 'Mehrzweckabteil fehlt', 80: 'Abweichende Wagenreihung', 82: 'Mehrere Wagen fehlen', 83: 'Heute ohne fahrzeuggebundene Einstiegshilfe', 85: 'Ein Wagen fehlt',
  91: 'Fahrradmitnahme nicht möglich', 92: 'Fahrradmitnahme kann nicht garantiert werden', 93: 'Behindertengerechte Einrichtung fehlt', 95: 'Universaltoilette fehlt', 96: 'Zustieg kann nicht garantiert werden', 97: 'Hohe Auslastung', 98: 'Sonstige Qualitätsmängel',
};

/** Empfänger der Mitarbeiterkommunikation. */
export const EMPFAENGER: Record<string, string> = { tf: 'Triebfahrzeugführer', kin: 'Kundenbetreuer im Zug', tp: 'Transportleitung' };
/** Längster interner Meldungstext, wie im Handbuch zu IRIS-NE. */
export const INTERN_MAX = 196;

const nein = (text: string): Antwort => ({ ok: false, text }), gut = (text: string): Antwort => ({ ok: true, text });
const halteVon = (p: FahrplanEintrag) => p.halte ?? [{ gleis: p.gleis, abfahrt: p.abfahrt }];
const ort = (k: Kern, g: string) => { const a = k.paket.abschnitte.find(x => x.id === g); return k.paket.bahnhoefe?.find(b => b.id === a?.bahnhof)?.name ?? k.paket.name; };
const nameVon = (k: Kern, h: { gleis: string; halt?: string }) => h.halt ?? ort(k, h.gleis);
const istGleis = (k: Kern, id: string) => k.paket.abschnitte.some(a => a.id === id && a.art === 'gleis');
const bahnsteige = (k: Kern, g: string) => { const b = k.paket.abschnitte.find(a => a.id === g); return b?.art === 'gleis' ? k.paket.abschnitte.filter(a => a.bahnsteig && a.bahnhof === b.bahnhof).map(a => a.id) : []; };
/** Halte ab diesem Index sind noch offen. Für einen Halt mit IST-Meldung und alle davor ist keine Eingabe mehr möglich. */
function offenAb(k: Kern, p: FahrplanEintrag) { if (k.z.laeufe?.[p.nr]?.fertig) return Infinity; const z = k.z.zuege.find(x => x.plan === p.nr); const n = z?.haltNr ?? 0; return z && k.z.laeufe?.[p.nr]?.halte[n]?.an !== undefined && !(n === 0 && istGleis(k, p.von)) ? n + 1 : n; }
/** Der Zug und alle Fahrten, die danach aus ihm entstehen. */
function umlauf(k: Kern, p: FahrplanEintrag) { const l = [p]; for (let q = p; q.wird;) { const n = k.paket.fahrplan.find(x => x.nr === q.wird); if (!n || l.includes(n)) break; l.push(n); q = n; } return l; }

/** Nimmt eine Eingabe entgegen. Alles kommt ungeprüft vom Spieler. */
export function risEingabe(k: Kern, w: Record<string, unknown>): Antwort {
  const r = k.z.ris ??= { fahrten: {}, stoerungen: [], nr: 0 }, art = w.art;
  const text = typeof w.text === 'string' ? w.text.replace(/\s+/g, ' ').trim().slice(0, INTERN_MAX) : '';
  if (art === 'stoerung') {
    const grund = Number(w.grund); if (!Object.hasOwn(GRUENDE, grund)) return nein('Bitte wähle einen Grund aus.');
    if (r.stoerungen.length >= 20) return nein('Es sind schon 20 Störungen offen. Beende zuerst eine davon.');
    r.stoerungen.push({ nr: ++r.nr, seit: k.zeit, grund, text }); k.meldung('bedienung', `RIS: Störung erfasst, ${GRUENDE[grund]}`); return gut('Störung erfasst.');
  }
  if (art === 'stoerungEnde') { const s = r.stoerungen.find(x => x.nr === w.nr); if (!s) return nein('Diese Störung ist schon beendet.'); r.stoerungen = r.stoerungen.filter(x => x !== s); k.meldung('bedienung', `RIS: Störung beendet, ${GRUENDE[s.grund]}`); return gut('Störung beendet.'); }

  const p = k.paket.fahrplan.find(x => x.nr === w.zug); if (!p) return nein('Diese Fahrt gibt es nicht.');
  const f = r.fahrten[p.nr] ?? {}, halte = halteVon(p), ab = offenAb(k, p);
  const merke = (q: string, x: RisFahrt) => { for (const s of Object.keys(x) as (keyof RisFahrt)[]) if (x[s] === undefined) delete x[s]; if (x.halte && !Object.keys(x.halte).length) delete x.halte; if (Object.keys(x).length) r.fahrten[q] = x; else delete r.fahrten[q]; };
  const notiere = (q: string, was: string) => { r.protokoll = [...r.protokoll ?? [], { zug: q, zeit: k.zeit, text: was }].slice(-400); };
  const sende = (an: string[], t: string) => {
    const nr = ++r.nr, dienst = (p.startzeit ?? p.einbruch) - 600;
    // Das Zugpersonal liest ab zehn Minuten vor der Abfahrt, die Transportleitung sofort.
    const gelesen = an.map((e, i) => (e === 'tp' ? k.zeit : Math.max(k.zeit, dienst)) + 20 + (nr * 37 + i * 23) % 60);
    r.nachrichten = [...r.nachrichten ?? [], { nr, zug: p.nr, zeit: k.zeit, an, text: t, gelesen }].slice(-200);
  };
  const fertig = (was: string) => {
    merke(p.nr, f); notiere(p.nr, was); const intern = typeof w.intern === 'string' ? w.intern.replace(/\s+/g, ' ').trim().slice(0, INTERN_MAX) : '';
    if (w.melden === true || intern) sende(Object.keys(EMPFAENGER), intern ? `${was}. ${intern}` : was); k.meldung('bedienung', `RIS: Zug ${p.nr}, ${was}`); return gut(`Zug ${p.nr}: ${was}`); };
  const schluessel = (x: unknown, liste: Record<number, string>) => Array.isArray(x) ? [...new Set(x.map(Number))].filter(n => Object.hasOwn(liste, n)).slice(0, 8) : [];
  if (art === 'qualitaet') { const q = schluessel(w.schluessel, QUALITAET); f.qualitaet = q.length ? q : undefined; return fertig(q.length ? `Qualitätsabweichung: ${q.map(n => QUALITAET[n]).join(', ')}` : 'keine Qualitätsabweichung mehr'); }
  if (art === 'mitarbeiter') {
    const an = Array.isArray(w.an) ? Object.keys(EMPFAENGER).filter(e => (w.an as unknown[]).includes(e)) : [];
    if (!an.length) return nein('Bitte wähle mindestens einen Empfänger aus.'); if (!text) return nein('Bitte gib einen Text ein.');
    sende(an, text); k.meldung('bedienung', `RIS: Zug ${p.nr}, Nachricht an ${an.map(e => EMPFAENGER[e]).join(', ')}`); return gut(`Zug ${p.nr}: Nachricht gesendet`);
  }
  if (ab === Infinity) return nein(`Zug ${p.nr} ist schon durchgefahren.`);
  if (art === 'ausfall') {
    const an = w.an === true, kette = umlauf(k, p);
    if (an && !k.z.offen.includes(p.nr)) return nein(`Zug ${p.nr} ist schon unterwegs. Es können nur noch einzelne Halte ausfallen.`);
    const vor = k.paket.fahrplan.find(x => x.wird === p.nr); if (vor && (an || r.fahrten[vor.nr]?.ausfall)) return nein(`Zug ${p.nr} entsteht aus Zug ${vor.nr}. ${an ? 'Lass' : 'Nimm'} Zug ${vor.nr} ${an ? 'ausfallen, dann fällt auch dieser aus' : 'zurück, dann fährt auch dieser wieder'}.`);
    for (const x of kette) { const y = x === p ? f : r.fahrten[x.nr] ?? {}; y.ausfall = an || undefined; merke(x.nr, y); if (x !== p) notiere(x.nr, an ? `Fahrt fällt aus, weil Zug ${p.nr} ausfällt` : 'Fahrt findet statt'); }
    // Die Bitte des Nachbarn käme sonst nur genau eine Minute vor der Ankunft.
    const s = k.paket.strecken.find(x => x.id === p.von); if (!an && s && p.einbruch - k.zeit < 60 && k.z.strecken[s.id]!.erlaubnis === 'eigen') k.meldung('betrieb', `${s.nachbar} bittet um die Erlaubnis für Zug ${p.nr}`);
    return fertig((an ? 'Fahrt fällt aus' : 'Fahrt findet statt') + (kette.length > 1 ? `, ebenso ${kette.slice(1).map(x => x.nr).join(', ')}` : ''));
  }
  // Ab hier gilt die Eingabe für ausgewählte Halte.
  const nrn = Array.isArray(w.halte) ? [...new Set(w.halte)].filter((n): n is number => Number.isInteger(n) && n >= 0 && n < halte.length) : [];
  if (!nrn.length) return nein('Bitte wähle mindestens einen Halt aus.');
  if (nrn.some(n => n < ab)) return nein(`Zug ${p.nr} hat ${nameVon(k, halte[nrn.find(n => n < ab)!]!)} schon hinter sich.`);
  const namen = nrn.map(n => nameVon(k, halte[n]!)).join(', '), setze = (n: number, neu: Partial<RisHalt>) => { const h = { ...f.halte?.[n], ...neu }; for (const s of Object.keys(h) as (keyof RisHalt)[]) if (h[s] === undefined) delete h[s]; f.halte = { ...f.halte }; if (Object.keys(h).length) f.halte[n] = h; else delete f.halte[n]; };
  if (art === 'grund') {
    const g = Number(w.grund); if (w.grund !== null && !Object.hasOwn(GRUENDE, g)) return nein('Bitte wähle einen Grund aus.');
    for (const n of nrn) setze(n, { grund: w.grund === null ? undefined : g }); return fertig(w.grund === null ? `Grund gelöscht für ${namen}` : `${GRUENDE[g]} (${namen})`);
  }
  if (art === 'prognose') {
    const min = w.minuten; if (min !== null && (!Number.isInteger(min) || (min as number) < 0 || (min as number) > 300)) return nein('Die Verspätung muss zwischen 0 und 300 Minuten liegen.');
    for (const n of nrn) setze(n, { prognose: min === null ? undefined : min as number, seit: min === null ? undefined : k.zeit }); return fertig(min === null ? `Prognose wieder automatisch ab ${namen}` : `Prognose +${min} ab ${namen}`);
  }
  if (art === 'haltausfall') {
    const an = w.an === true;
    if (an && nrn.some(n => (n === 0 && istGleis(k, p.von)) || (n === halte.length - 1 && istGleis(k, p.nach)))) return nein('Am Start- und Zielbahnhof einer Fahrt kann nur die ganze Fahrt ausfallen.');
    if (an && nrn.some(n => k.z.laeufe?.[p.nr]?.halte[n]?.an !== undefined)) return nein(`Zug ${p.nr} steht schon in ${namen}.`);
    for (const n of nrn) setze(n, { ausfall: an || undefined }); return fertig(an ? `Halt fällt aus: ${namen}` : `Halt findet statt: ${namen}`);
  }
  if (art === 'gleis') {
    if (nrn.length !== 1) return nein('Bitte wähle für den Gleiswechsel genau einen Halt aus.');
    const n = nrn[0]!, g = String(w.gleis), plan = halte[n]!.gleis; if (!bahnsteige(k, plan).includes(g)) return nein('Dieses Gleis gibt es an diesem Halt nicht.');
    setze(n, { gleis: g === plan ? undefined : g }); return fertig(g === plan ? `${namen} wieder Gleis ${g.at(-1)}` : `${namen} heute Gleis ${g.at(-1)} statt ${plan.at(-1)}`);
  }
  return nein('Unbekannte Eingabe.');
}

/** IST-Meldung: Der Zug ist an einer Betriebsstelle wirklich angekommen, abgefahren oder durchgefahren. `spaet` in Minuten, negativ heißt zu früh. */
export interface RisIst { zeit: number; ort: string; code: string; art: 'Ankunft' | 'Abfahrt' | 'Durchfahrt'; spaet: number }
/** `spaetAn` und `spaetAb` in Minuten. `von` nennt die Herkunft: IST-Meldung, automatische Prognose, Prognose von Hand oder noch nichts. */
export interface RisZeile {
  nr: number; name: string; code: string; an?: number; ab?: number; istAn?: number; istAb?: number; spaetAn: number; spaetAb: number; von: 'ist' | 'auto' | 'hand' | '';
  gleis: string; gleisNeu?: string; gleise: string[]; grund?: number; ausfall: boolean; vorbei: boolean; fest: boolean; durch: boolean;
}
export interface RisFahrtbild { nr: string; linie: string; start: string; ziel: string; stand: '' | 'f' | 'x'; ausfall: boolean; spaet: number; grund?: number; qualitaet: number[]; halte: RisZeile[]; ist: RisIst[]; meldungen: RisMeldung[]; nachrichten: (Omit<RisNachricht, 'gelesen'> & { gelesen: (number | null)[] })[] }
export interface RisBild { fahrten: RisFahrtbild[]; stoerungen: RisStoerung[]; haltestellen: { name: string; code: string }[]; tag: string }

/** Kürzester Aufenthalt und kürzeste Wende in Sekunden, mit denen die Prognose rechnet. So fahren die Züge auch in der Simulation. */
const HALTEZEIT = 30, WENDE = 120;
const minuten = (s: number) => Math.trunc(s / 60) || 0;
/** Betriebsstellenkürzel (RL100), soweit das Stellwerk sie kennt: Die Streckenkennzeichen bestehen aus Bahnhofsnummer und Kürzel des Nachbarn. */
const kuerzel = (k: Kern, name: string) => { const s = k.paket.strecken.find(x => x.nachbar === name)?.id ?? ''; return /^\d[A-Z]{2,5}$/.test(s) ? s.slice(1) : ''; };
/** Gleis, in das die eingestellte Fahrstraße den Zug im Bahnhof von `gleis` führt. */
function gestellt(k: Kern, nr: string, gleis: string): string | undefined {
  const z = k.z.zuege.find(x => x.plan === nr), b = k.paket.abschnitte.find(a => a.id === gleis)?.bahnhof; if (!z || !b) return undefined;
  for (const f of k.z.fahrstrassen) { const d = k.daten(f.id), vor = k.paket.signale.find(s => s.id === d.start)?.abschnitt; if (d.art !== 'zug' || !z.spur.some(s => s === vor || d.fahrweg.includes(s))) continue; const g = k.paket.abschnitte.find(a => a.bahnhof === b && a.bahnsteig && d.fahrweg.includes(a.id)); if (g) return g.id; }
  return undefined;
}

/** Alles, was das RIS-Fenster zeigt. IST-Meldungen entstehen aus dem wahren Zuglauf, die Prognose wird daraus bis zum Ziel fortgeschrieben. */
export function risBild(k: Kern): RisBild {
  const r = k.z.ris, strecke = (id: string) => k.paket.strecken.find(s => s.id === id), allgemein = r?.stoerungen.at(-1)?.grund, jetzt = k.zeit, haltestellen = new Set<string>(), fertig = new Map<string, { bild: RisFahrtbild; ende: number }>();
  const bahnhof = (g: string) => k.paket.abschnitte.find(a => a.id === g)?.bahnhof;
  const rechne = (p: FahrplanEintrag): { bild: RisFahrtbild; ende: number } => {
    const da = fertig.get(p.nr); if (da) return da;
    const f = r?.fahrten[p.nr] ?? {}, l = k.z.laeufe?.[p.nr], faehrt = k.z.zuege.some(z => z.plan === p.nr), plan = halteVon(p), ab = offenAb(k, p), vonGleis = istGleis(k, p.von), nachGleis = istGleis(k, p.nach), sa = strecke(p.von), sz = strecke(p.nach), aus = !!f.ausfall;
    // Züge von vor dem Dienstbeginn haben keine Aufzeichnung und deshalb keine IST-Meldungen.
    const ohne = !!l?.fertig && !l.halte.length && !l.durch?.length, ist: (Omit<RisIst, 'spaet'> & { sek: number })[] = [];
    const melde = (art: RisIst['art'], name: string, zeit: number, soll: number) => { ist.push({ zeit, ort: name, code: kuerzel(k, name), art, sek: zeit - soll }); return zeit - soll; };
    const leer = { spaetAn: 0, spaetAb: 0, von: '' as RisZeile['von'], gleis: '', gleise: [], ausfall: aus, vorbei: false, fest: true, durch: false, nr: -1 };
    const zeilen: RisZeile[] = plan.map((h, n) => {
      const i = l?.halte[n], e = f.halte?.[n], ziel = nachGleis && n === plan.length - 1, name = nameVon(k, h), an = h.ankunft ?? (ziel ? h.abfahrt : undefined), istAn = n === 0 && vonGleis ? undefined : i?.an; haltestellen.add(name);
      if (istAn !== undefined) melde('Ankunft', name, istAn, an ?? Math.min(istAn, h.abfahrt - HALTEZEIT)); if (i?.ab !== undefined) melde('Abfahrt', name, i.ab, h.abfahrt);
      const echt = i?.gleis ?? gestellt(k, p.nr, h.gleis), steig = bahnsteige(k, h.gleis), neu = echt && steig.includes(echt) ? (echt !== h.gleis ? echt : undefined) : e?.gleis, grund = e?.grund;
      return { ...leer, nr: n, fest: false, name, code: h.halt ? '' : kuerzel(k, name), ...(an !== undefined ? { an } : {}), ...(ziel ? {} : { ab: h.abfahrt }), ...(istAn !== undefined ? { istAn } : {}), ...(i?.ab !== undefined ? { istAb: i.ab } : {}), gleis: h.halt ? '' : h.gleis, ...(neu ? { gleisNeu: neu } : {}), gleise: h.halt ? [] : steig, ...(grund ? { grund } : {}), ausfall: aus || !!e?.ausfall, vorbei: n < ab };
    });
    for (const d of l?.durch ?? []) {
      const q = p.durchfahrten?.find(x => bahnhof(x.gleis) === bahnhof(d.gleis)), h = plan.find(x => !x.halt && bahnhof(x.gleis) === bahnhof(d.gleis)), soll = q?.zeit ?? h?.ankunft ?? h?.abfahrt; if (soll !== undefined) melde('Durchfahrt', ort(k, d.gleis), d.zeit, soll);
    }
    for (const d of p.durchfahrten ?? []) { const i = l?.durch?.find(x => bahnhof(x.gleis) === bahnhof(d.gleis)), name = ort(k, d.gleis), echt = i?.gleis ?? gestellt(k, p.nr, d.gleis); zeilen.push({ ...leer, name, code: kuerzel(k, name), ab: d.zeit, ...(i ? { istAb: i.zeit } : {}), gleis: d.gleis, ...(echt && echt !== d.gleis ? { gleisNeu: echt } : {}), vorbei: !!i, durch: true }); }
    zeilen.sort((a, b) => (a.ab ?? a.an!) - (b.ab ?? b.an!));
    const startzeit = p.startzeit ?? p.einbruch;
    if (sa) { const weg = !aus && !ohne && jetzt >= startzeit, name = p.start ?? sa.nachbar; if (weg) melde('Abfahrt', name, startzeit, startzeit); zeilen.unshift({ ...leer, name, code: kuerzel(k, sa.nachbar), ab: startzeit, ...(weg ? { istAb: startzeit } : {}), vorbei: weg || ohne }); }
    if (sz && p.zielzeit !== undefined) zeilen.push({ ...leer, name: p.ziel ?? sz.nachbar, code: kuerzel(k, sz.nachbar), an: p.zielzeit, vorbei: ohne });

    // Prognose: Die letzte IST-Meldung oder eine neuere Eingabe von Hand wird mit den Haltezeiten bis zum Ziel fortgeschrieben.
    const letzte = Math.max(-1, ...ist.map(x => x.zeit)); let d = 0, von: RisZeile['von'] = ist.length ? 'auto' : '', erste = true;
    const vor = vonGleis && !l ? k.paket.fahrplan.find(x => x.wird === p.nr) : undefined; if (vor && !aus) { const v = rechne(vor); d = Math.max(0, v.ende + WENDE - zeilen[0]!.ab!); if (v.bild.ist.length || d > 0) von = 'auto'; }
    if (!l && !aus && sa && jetzt > p.einbruch) { d = jetzt - p.einbruch; von = 'auto'; }
    for (const z of zeilen) {
      if (ohne) continue; const e = z.nr >= 0 ? f.halte?.[z.nr] : undefined, puffer = z.an !== undefined && z.ab !== undefined ? Math.max(0, z.ab - z.an - HALTEZEIT) : 0;
      if (z.istAb !== undefined) { const m = z.istAb - z.ab!; z.spaetAn = minuten(z.istAn !== undefined && z.an !== undefined ? z.istAn - z.an : m); z.spaetAb = minuten(m); d = Math.max(0, m); z.von = 'ist'; continue; }
      if (z.istAn !== undefined) { d = z.an !== undefined ? z.istAn - z.an : Math.max(0, z.istAn - z.ab! + HALTEZEIT); z.von = 'ist'; }
      else if (e?.prognose !== undefined && e.seit! >= letzte && !z.vorbei) { d = e.prognose * 60; von = 'hand'; }
      else if (erste && von !== 'hand' && !aus && !z.ausfall && faehrt) d = Math.max(d, jetzt - (z.an ?? z.ab!));
      z.spaetAn = minuten(d); if (z.ab !== undefined) d = Math.max(0, d - puffer, z.istAn !== undefined ? jetzt - z.ab : 0); z.spaetAb = minuten(d); if (z.von !== 'ist') z.von = d > 0 && !von ? 'auto' : von; if (!z.vorbei && !z.ausfall) erste = false;
    }
    const ende = zeilen.at(-1)!, geplant = ende.an ?? ende.ab!; let schluss = geplant + d;
    if (sz && p.zielzeit !== undefined && l?.fertig && !ohne && jetzt >= schluss) { ende.istAn = schluss; ende.von = 'ist'; ende.vorbei = true; melde('Ankunft', ende.name, schluss, geplant); } else if (ende.istAn !== undefined) schluss = ende.istAn;
    ist.sort((a, b) => a.zeit - b.zeit);

    const naechste = zeilen.find(z => !z.vorbei && !z.ausfall && z.istAn === undefined), steht = zeilen.find(z => z.istAn !== undefined && z.istAb === undefined && z.ab !== undefined), spaet = aus || ohne ? 0 : steht ? Math.max(steht.spaetAn, steht.spaetAb) : naechste ? (naechste.an !== undefined ? naechste.spaetAn : naechste.spaetAb) : minuten(ist.at(-1)?.sek ?? 0);
    // Eine offene Störung begründet jede Verspätung, für die es keinen eigenen Grund gibt.
    for (const z of zeilen) { if (z.fest) { const i = zeilen.indexOf(z), g = zeilen.slice(0, i).findLast(x => x.nr >= 0)?.grund; if (g) z.grund = g; } if (!z.grund && allgemein && !z.vorbei && (z.ausfall || z.spaetAn > 0 || z.spaetAb > 0)) z.grund = allgemein; }
    const grund = (zeilen.find(z => !z.vorbei && z.grund) ?? zeilen.findLast(z => z.grund))?.grund, stand = ohne || (l?.fertig && (!sz || ende.istAn !== undefined)) || (aus && p.einbruch + 3600 < jetzt) ? 'x' : ist.length ? 'f' : '';
    const e = { ende: schluss, bild: { nr: p.nr, linie: p.linie ?? p.gattung, start: p.start ?? sa?.nachbar ?? ort(k, p.von), ziel: p.ziel ?? sz?.nachbar ?? ort(k, p.nach), stand, ausfall: aus, spaet, ...(grund ? { grund } : {}), qualitaet: f.qualitaet ?? [], halte: zeilen, ist: ist.map(({ sek, ...x }) => ({ ...x, zeit: Math.floor(x.zeit), spaet: minuten(sek) })).reverse(),
      meldungen: (r?.protokoll ?? []).filter(m => m.zug === p.nr).reverse(), nachrichten: (r?.nachrichten ?? []).filter(m => m.zug === p.nr).map(m => ({ ...m, gelesen: m.gelesen.map(x => x <= jetzt ? x : null) })).reverse() } satisfies RisFahrtbild };
    fertig.set(p.nr, e); return e;
  };
  return { fahrten: k.paket.fahrplan.map(p => rechne(p).bild), stoerungen: r?.stoerungen ?? [], haltestellen: [...haltestellen].map(name => ({ name, code: kuerzel(k, name) })), tag: k.z.tag ?? '' };
}
