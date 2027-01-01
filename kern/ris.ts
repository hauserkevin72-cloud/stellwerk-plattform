// Reisendeninformation nach dem Vorbild des RIS-Eingabetools: Fahrten suchen, Abweichungen erfassen.
// Ausfälle und Haltausfälle ändern den Lauf der Züge, alles andere ist Information für die Reisenden.
import type { Kern } from './kern.ts';
import type { Antwort, FahrplanEintrag, RisFahrt, RisHalt, RisMeldung, RisStoerung } from './typen.ts';
import { zuglage } from './zuglage.ts';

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

const nein = (text: string): Antwort => ({ ok: false, text }), gut = (text: string): Antwort => ({ ok: true, text });
const halteVon = (p: FahrplanEintrag) => p.halte ?? [{ gleis: p.gleis, abfahrt: p.abfahrt }];
const ort = (k: Kern, g: string) => { const a = k.paket.abschnitte.find(x => x.id === g); return k.paket.bahnhoefe?.find(b => b.id === a?.bahnhof)?.name ?? k.paket.name; };
const nameVon = (k: Kern, h: { gleis: string; halt?: string }) => h.halt ?? ort(k, h.gleis);
const istGleis = (k: Kern, id: string) => k.paket.abschnitte.some(a => a.id === id && a.art === 'gleis');
const bahnsteige = (k: Kern, g: string) => { const b = k.paket.abschnitte.find(a => a.id === g); return b?.art === 'gleis' ? k.paket.abschnitte.filter(a => a.bahnsteig && a.bahnhof === b.bahnhof).map(a => a.id) : []; };
/** Halte ab diesem Index hat der Zug noch vor sich oder er steht gerade dort. */
function offenAb(k: Kern, p: FahrplanEintrag) { if (k.z.laeufe?.[p.nr]?.fertig) return Infinity; const z = k.z.zuege.find(x => x.plan === p.nr); return z ? (z.haltNr ?? 0) : 0; }
/** Der Zug und alle Fahrten, die danach aus ihm entstehen. */
function umlauf(k: Kern, p: FahrplanEintrag) { const l = [p]; for (let q = p; q.wird;) { const n = k.paket.fahrplan.find(x => x.nr === q.wird); if (!n || l.includes(n)) break; l.push(n); q = n; } return l; }

/** Nimmt eine Eingabe entgegen. Alles kommt ungeprüft vom Spieler. */
export function risEingabe(k: Kern, w: Record<string, unknown>): Antwort {
  const r = k.z.ris ??= { fahrten: {}, stoerungen: [], nr: 0 }, art = w.art;
  const text = typeof w.text === 'string' ? w.text.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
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
  const fertig = (was: string) => { merke(p.nr, f); notiere(p.nr, was); k.meldung('bedienung', `RIS: Zug ${p.nr}, ${was}`); return gut(`Zug ${p.nr}: ${was}`); };
  const schluessel = (x: unknown, liste: Record<number, string>) => Array.isArray(x) ? [...new Set(x.map(Number))].filter(n => Object.hasOwn(liste, n)).slice(0, 8) : [];
  if (art === 'qualitaet') { const q = schluessel(w.schluessel, QUALITAET); f.qualitaet = q.length ? q : undefined; return fertig(q.length ? `Qualitätsabweichung: ${q.map(n => QUALITAET[n]).join(', ')}` : 'keine Qualitätsabweichung mehr'); }
  if (art === 'freitext') { f.freitext = text || undefined; return fertig(text ? `Freitext „${text}“` : 'Freitext gelöscht'); }
  if (art === 'grund') { const g = Number(w.grund); if (w.grund !== null && !Object.hasOwn(GRUENDE, g)) return nein('Bitte wähle einen Grund aus.'); f.grund = w.grund === null ? undefined : g; return fertig(f.grund ? `Grund: ${GRUENDE[g]}` : 'Grund gelöscht'); }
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
  if (art === 'prognose') {
    const min = w.minuten; if (min !== null && (!Number.isInteger(min) || (min as number) < 0 || (min as number) > 300)) return nein('Die Verspätung muss zwischen 0 und 300 Minuten liegen.');
    for (const n of nrn) setze(n, { prognose: min === null ? undefined : min as number }); return fertig(min === null ? `Prognose wieder automatisch ab ${namen}` : `Prognose +${min} ab ${namen}`);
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

export interface RisZeile { name: string; code: string; an?: number; ab?: number; istAn?: number; istAb?: number; spaet: number; von: 'ist' | 'auto' | 'hand'; gleis: string; gleisNeu?: string; gleise: string[]; ausfall: boolean; vorbei: boolean; fest: boolean; nr: number }
export interface RisFahrtbild { nr: string; linie: string; start: string; ziel: string; stand: '' | 'f' | 'x'; ausfall: boolean; spaet: number; grund?: number; stoerung?: number; qualitaet: number[]; freitext: string; halte: RisZeile[]; meldungen: RisMeldung[] }
export interface RisBild { fahrten: RisFahrtbild[]; stoerungen: RisStoerung[]; haltestellen: { name: string; code: string }[]; tag: string }

/** Betriebsstellenkürzel (RL100), soweit das Stellwerk sie kennt: Die Streckenkennzeichen bestehen aus Bahnhofsnummer und Kürzel des Nachbarn. */
const kuerzel = (k: Kern, name: string) => { const s = k.paket.strecken.find(x => x.nachbar === name)?.id ?? ''; return /^\d[A-Z]{2,5}$/.test(s) ? s.slice(1) : ''; };
/** Alles, was das RIS-Fenster zeigt. Verspätungen sind auf volle Minuten abgerundet. */
export function risBild(k: Kern): RisBild {
  const r = k.z.ris, strecke = (id: string) => k.paket.strecken.find(s => s.id === id), min = (s: number) => Math.max(0, Math.floor(s / 60)), allgemein = r?.stoerungen.at(-1), jetzt = k.zeit;
  const haltestellen = new Set<string>();
  const fahrten = k.paket.fahrplan.map((p): RisFahrtbild => {
    const f = r?.fahrten[p.nr] ?? {}, l = k.z.laeufe?.[p.nr], [lage, sek] = zuglage(k, p), stand = lage === 'a' ? '' : lage, ab = offenAb(k, p), auto = min(sek), plan = halteVon(p);
    let hand: number | null = null;
    const halte = plan.map((h, n): RisZeile => {
      const i = l?.halte[n], e = f.halte?.[n]; if (e?.prognose !== undefined) hand = e.prognose;
      const ziel = n === plan.length - 1 && istGleis(k, p.nach), an = h.ankunft ?? (ziel ? h.abfahrt : undefined);
      const ist = i?.ab !== undefined && !ziel ? min(i.ab - h.abfahrt) : ziel && i?.an !== undefined ? min(i.an - h.abfahrt) : undefined, name = nameVon(k, h), war = i?.gleis && i.gleis !== h.gleis && bahnsteige(k, h.gleis).includes(i.gleis) ? i.gleis : undefined, neu = war ?? (i?.gleis ? undefined : e?.gleis);
      haltestellen.add(name);
      return { nr: n, name, code: h.halt ? '' : kuerzel(k, name), ...(an !== undefined ? { an } : {}), ...(ziel ? {} : { ab: h.abfahrt }), ...(i?.an !== undefined ? { istAn: i.an } : {}), ...(i?.ab !== undefined ? { istAb: i.ab } : {}), spaet: ist ?? hand ?? auto, von: ist !== undefined ? 'ist' : hand !== null ? 'hand' : 'auto', gleis: h.halt ? '' : h.gleis, ...(neu ? { gleisNeu: neu } : {}), gleise: h.halt ? [] : bahnsteige(k, h.gleis), ausfall: !!f.ausfall || !!e?.ausfall, vorbei: n < ab, fest: false };
    });
    const naechster = halte.find(h => !h.vorbei && !h.ausfall), spaet = f.ausfall ? 0 : naechster?.von !== 'ist' && naechster ? naechster.spaet : halte.findLast(h => h.von === 'ist')?.spaet ?? auto;
    const rand = (name: string, nachbar: string, zeit: number, vorn: boolean): RisZeile => ({ nr: -1, name, code: kuerzel(k, nachbar), ...(vorn ? { ab: zeit } : { an: zeit }), spaet: vorn ? 0 : halte.findLast(h => !h.ausfall)?.spaet ?? spaet, von: vorn ? 'auto' : halte.at(-1)?.von === 'hand' ? 'hand' : 'auto', gleis: '', gleise: [], ausfall: !!f.ausfall, vorbei: vorn ? stand !== '' : stand === 'x', fest: true });
    if (strecke(p.von)) halte.unshift(rand(p.start ?? strecke(p.von)!.nachbar, strecke(p.von)!.nachbar, p.startzeit ?? p.einbruch, true));
    if (strecke(p.nach) && p.zielzeit !== undefined) halte.push(rand(p.ziel ?? strecke(p.nach)!.nachbar, strecke(p.nach)!.nachbar, p.zielzeit, false));
    // Eine offene Störung begründet jede Verspätung, für die es keinen eigenen Grund gibt.
    const erbt = !f.grund && allgemein && stand !== 'x' && (spaet > 0 || f.ausfall) ? allgemein.grund : undefined;
    return { nr: p.nr, linie: p.linie ?? p.gattung, start: p.start ?? strecke(p.von)?.nachbar ?? ort(k, p.von), ziel: p.ziel ?? strecke(p.nach)?.nachbar ?? ort(k, p.nach), stand: f.ausfall && p.einbruch + 3600 < jetzt ? 'x' : stand, ausfall: !!f.ausfall, spaet, ...(f.grund ? { grund: f.grund } : {}), ...(erbt ? { stoerung: erbt } : {}), qualitaet: f.qualitaet ?? [], freitext: f.freitext ?? '', halte, meldungen: (r?.protokoll ?? []).filter(m => m.zug === p.nr).reverse() };
  });
  return { fahrten, stoerungen: r?.stoerungen ?? [], haltestellen: [...haltestellen].map(name => ({ name, code: kuerzel(k, name) })), tag: k.z.tag ?? '' };
}
