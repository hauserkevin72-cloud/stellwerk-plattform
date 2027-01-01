// Zuglaufdaten für LeiDis, das Leitsystem zur Netzdisposition: Soll, Ist und Prognose je Betriebsstelle, Verspätungsursachen, Störfälle.
// Aufbau nach dem Bedienerhandbuch LeiDis-NK Basisversion (DB Netz, 20.11.2023) und der Produktbeschreibung der Premiumversion (DB InfraGO, 01.01.2026).
import { zeigeEreignisse } from './ereignisse.ts';
import type { Kern } from './kern.ts';
import type { Antwort, BetriebsstelleDaten, FahrplanEintrag, Stellwerkspaket, StreckenverlaufDaten } from './typen.ts';

/** Verspätungsbegründende Umstände (VU) nach der Kodierliste Ril 420.9001A01, gültig ab 13.12.2026, vollständig und nach ihren Spalten geordnet. */
export const URSACHENGRUPPEN: [string, Record<number, string>][] = [
  ['Betriebsplanung, Betriebsführung', { 10: 'Fahrplanerstellung', 12: 'Fehldisposition', 13: 'Vorbereitung', 18: 'Betriebliches Personal DB InfraGO AG', 19: 'Sonstiges Betrieb DB InfraGO AG' }],
  ['Infrastruktur, Technik', { 20: 'Stromversorgungsanlagen (Fahrstrom)', 21: 'Telekommunikationsanlagen', 22: 'Bauwerke', 23: 'Fahrbahn', 24: 'Bahnübergangssicherungsanlagen', 25: 'Anlagen Leit- und Sicherungstechnik', 26: 'Weichen', 28: 'Technisches Personal DB InfraGO AG', 29: 'Sonstiges Technik DB InfraGO AG' }],
  ['Bauliche Gründe', { 30: 'Mängellangsamfahrstelle', 31: 'Bauarbeiten/Arbeiten', 32: 'Unregelmäßigkeiten bei Bauarbeiten/Arbeiten' }],
  ['Andere Infrastruktur (EIU)', { 40: 'Nächster EIU', 41: 'Vorheriger EIU', 46: 'Anlagen DB Energie', 47: 'Anlagen Personenbahnhöfe DB InfraGO AG', 48: 'Personal Personenbahnhöfe DB InfraGO AG und DB Energie', 49: 'Sonstiges Personenbahnhöfe DB InfraGO AG und DB Energie' }],
  ['EVU: Verkehrliche Durchführung', { 50: 'Haltezeitüberschreitung', 51: 'Antrag EVU', 52: 'Ladearbeiten', 53: 'Unregelmäßigkeiten an der Ladung', 54: 'Verkehrliche Zugvorbereitung', 57: 'Keine Meldung durch EVU', 58: 'Verkehrliches Personal EVU', 59: 'Sonstige verkehrliche Gründe EVU' }],
  ['EVU: Fahrzeuge', { 60: 'Umlauf-, Einsatzplanung', 61: 'Zugbildung durch EVU', 62: 'Reisezugwagen', 63: 'Güterwagen', 64: 'Triebfahrzeuge', 68: 'Technisches Personal EVU', 69: 'Sonstiges Fahrzeuge/Personal EVU' }],
  ['EVU auf Nachbarnetz', { 70: 'Nächstes EVU', 71: 'Vorheriges EVU' }],
  ['Externe Einflüsse', { 80: 'Externe Einflüsse nächstes EIU', 81: 'Streik', 82: 'Witterung', 83: 'Schmierfilm', 84: 'Behörden', 85: 'Fremdeinwirkung' }],
  ['Sekundäre Gründe', { 90: 'Gefährliche Ereignisse', 91: 'Zugfolge - wegen Vorrang anderer Züge', 92: 'Zugfolge - betroffener Zug war verspätet', 93: 'Umlauf', 94: 'Anschluss', 95: 'Flügeln', 96: 'Weitere Untersuchungen erforderlich' }],
];
export const URSACHEN: Record<number, string> = Object.assign({}, ...URSACHENGRUPPEN.map(g => g[1]));
/** Bei diesen Kodierungen ist die Nummer des verursachenden Zuges anzugeben (Ril 420.9001A02). */
export const MIT_ZUG = [91, 92, 93, 94];
/** So steht eine Kodierung überall: „92 - Zugfolge - betroffener Zug war verspätet, Zug 32518“. */
export const ursachentext = (v: { code?: number; durch?: string }) => (v.code ? `${v.code} - ${URSACHEN[v.code]}${v.durch ? `, Zug ${v.durch}` : ''}` : 'unbegründet');
/** Ab so vielen Sekunden braucht eine Zusatzverspätung eine Kodierung (Ril 420.9001). */
export const KODIERGRENZE = 90;
export const BEMERKUNG_MAX = 200;
/** Kürzester Aufenthalt und kürzeste Wende in Sekunden, so fahren die Züge in der Simulation. */
const HALTEZEIT = 30, WENDE = 120;
/** So lange nach der Ankunft kann der nächste Zug in den eingleisigen Abschnitt fahren: Fahrstraße auflösen, neue einstellen. */
const KREUZUNG = 20;

/** Fahrstatus der Zuglaufmeldung: 3 Ankunft, 4 Abfahrt, 5 Durchfahrt. */
export type Fs = 3 | 4 | 5;
/** Zeiten in Sekunden ab Mitternacht. `ist` gibt es erst nach der Meldung, bis dahin gilt `prog`. `bis`: so lange muss ein durchfahrender Zug voraussichtlich warten. */
export interface LeidisMeldung { bst: string; fs: Fs; soll: number; ist?: number; prog?: number; bis?: number; sgl: string; igl?: string }
/** Zusatzverspätung, gemessen bei der Meldung `bst`/`fs`. Ohne `code` ist sie unbegründet. `vorher`: Verspätung davor in Sekunden. `durch`: verursachender Zug. */
export interface LeidisVerspaetung { bst: string; fs: Fs; zeit: number; sek: number; vorher: number; code?: number; durch?: string }
export interface LeidisZug {
  nr: string; gattung: string; linie: string; start: string; ziel: string; rechts: boolean; laenge: number; achsen: number; vmax: number; wird?: string; aus?: string;
  /** `f` fährt, `x` hat den Stellbereich verlassen, `a` fällt nach der Eingabe im RIS aus. `delta` in Minuten aus der letzten Meldung. */
  stand: '' | 'f' | 'x' | 'a'; delta?: number; meldungen: LeidisMeldung[]; verspaetungen: LeidisVerspaetung[]; bemerkungen: { zeit: number; text: string }[];
}
export interface LeidisSperre { art: 'strecke' | 'gleis' | 'weiche' | 'signal'; element: string; von: string; bis: string; gleis?: string }
export interface LeidisBild { tag: string; nummer: string; stellen: (BetriebsstelleDaten & { gleise: string[] })[]; zuege: LeidisZug[]; stoerfaelle: { nr: number; stoerung: boolean; titel: string; text: string }[]; sperren: LeidisSperre[]; verlaeufe?: StreckenverlaufDaten[] }

/** Betriebsstellen des Pakets. Ohne Angabe entstehen sie aus den Strecken und der Gleislänge. */
export function betriebsstellen(p: Stellwerkspaket): BetriebsstelleDaten[] {
  if (p.betriebsstellen) return p.betriebsstellen;
  const w = p.strecken.find(s => s.seite === 'west')!, o = p.strecken.find(s => s.seite === 'ost')!, l = (id: string) => p.abschnitte.find(a => a.id === id)!.laenge / 1000, mitte = l(w.abschnitt) + 0.5;
  return [{ id: w.id, name: w.nachbar, km: 0, strecke: w.id }, { id: p.name.slice(0, 2).toUpperCase(), name: p.name.replace(/ \(.*/, ''), km: mitte, bahnhof: '' }, { id: o.id, name: o.nachbar, km: mitte + 0.5 + l(o.abschnitt), strecke: o.id }];
}
const schluessel = (nr: string, m: { bst: string; fs: number }) => `${nr}/${m.bst}/${m.fs}`;
export const deltaMin = (sek: number) => Math.round(sek / 60) || 0;

/** Alles, was die LeiDis-Fenster zeigen. */
export function leidisBild(k: Kern): LeidisBild {
  const p = k.paket, stellen = betriebsstellen(p), jetzt = k.zeit, fertig = new Map<string, LeidisZug>(), vorgaenger = new Map(p.fahrplan.filter(x => x.wird).map(x => [x.wird!, x.nr]));
  const bahnhof = (g: string) => p.abschnitte.find(a => a.id === g)?.bahnhof ?? p.weichen.find(a => a.id === g)?.bahnhof ?? '', grenze = (id: string) => stellen.find(s => s.strecke === id || s.strecken?.includes(id)), stelle = (g: string, halt?: string) => (halt ? stellen.find(s => s.halt === halt) : stellen.find(s => s.bahnhof === bahnhof(g)))!.id;
  const nummer = (g: string) => p.abschnitte.find(a => a.id === g)?.vorfeld ? g : g.slice(-1), platz = (id: string) => stellen.findIndex(s => s.id === id);
  /** Sekunden zwischen Nachbarbahnhof und Grenze des Stellbereichs. */
  const zulauf = (strecke: string) => { const s = grenze(strecke), x = p.fahrplan.find(q => (q.von === strecke || !!s?.strecken?.includes(q.von)) && q.startzeit !== undefined); return x ? x.einbruch - x.startzeit! : 0; };

  const baue = (x: FahrplanEintrag): LeidisZug => {
    const l = k.z.laeufe?.[x.nr], u = k.z.uebergabe?.[x.nr], faehrt = k.z.zuege.some(z => z.plan === x.nr), von = grenze(x.von), nach = grenze(x.nach), m: LeidisMeldung[] = [];
    const melde = (bst: string, fs: Fs, soll: number, ist: number | undefined, g = '', ig?: string) => { m.push({ bst, fs, soll, ...(ist === undefined ? {} : { ist: Math.round(ist) }), sgl: g, ...(ig ? { igl: ig } : {}) }); };
    if (von) { const soll = x.startzeit ?? x.einbruch; melde(von.id, 4, soll, u?.ein === undefined ? undefined : u.ein - x.einbruch + soll); }
    const halte = x.halte ?? [{ gleis: x.gleis, abfahrt: x.abfahrt }];
    const ris = k.z.ris?.fahrten[x.nr];
    halte.forEach((h, n) => {
      const i = l?.halte[n], hp = 'halt' in h ? h.halt : undefined, bst = stelle(h.gleis, hp), g = hp ? '' : nummer(h.gleis), ig = hp || !i?.gleis ? undefined : nummer(i.gleis), an = 'ankunft' in h ? h.ankunft : undefined;
      // Fällt nur der Halt aus, fährt der Zug durch. An Haltepunkten gibt es dann keine Meldung.
      if (ris?.halte?.[n]?.ausfall) { const d = l?.durch?.find(q => bahnhof(q.gleis) === bahnhof(h.gleis)); if (!hp) melde(bst, 5, h.abfahrt, d?.zeit, g, d && nummer(d.gleis)); return; }
      if (n || von) melde(bst, 3, an ?? h.abfahrt - HALTEZEIT, i?.an, g, ig);
      if (n < halte.length - 1 || nach) melde(bst, 4, h.abfahrt, i?.ab, g, ig);
    });
    for (const d of x.durchfahrten ?? []) { const i = l?.durch?.find(q => bahnhof(q.gleis) === bahnhof(d.gleis)); melde(stelle(d.gleis), 5, d.zeit, i?.zeit, nummer(d.gleis), i && nummer(i.gleis)); }
    if (nach) { const aus = u?.aus === undefined ? undefined : u.aus + zulauf(x.nach), letzte = halte.at(-1)!.abfahrt, s = p.strecken.find(q => q.id === x.nach)!; melde(nach.id, 3, x.zielzeit ?? Math.round(letzte + p.abschnitte.find(a => a.id === s.abschnitt)!.laenge / (Math.min(x.vmax, s.vmax) / 3.6) + 60), aus !== undefined && aus <= jetzt ? aus : undefined); }
    const rechts = platz(m.at(-1)!.bst) > platz(m[0]!.bst); m.sort((a, b) => a.soll - b.soll || (platz(a.bst) - platz(b.bst)) * (rechts ? 1 : -1) || a.fs - b.fs);

    const letzte = m.findLastIndex(q => q.ist !== undefined), vor = vorgaenger.get(x.nr);
    // Zusatzverspätung: Anwachsen gegenüber der bisher erfassten Verspätung.
    const verspaetungen: LeidisVerspaetung[] = []; let bisher = 0;
    for (const q of m) { if (q.ist === undefined) continue; const d = q.ist - q.soll; if (d - bisher >= KODIERGRENZE) { const s = schluessel(x.nr, q), code = k.z.leidis?.ursachen[s], durch = k.z.leidis?.durch?.[s]; verspaetungen.push({ bst: q.bst, fs: q.fs, zeit: q.ist, sek: d - bisher, vorher: bisher, ...(code ? { code } : {}), ...(code && durch ? { durch } : {}) }); bisher = d; } else if (d < bisher) bisher = Math.max(0, d); }
    const name = (i: number) => stellen.find(s => s.id === m.at(i)!.bst)!.name;
    return { nr: x.nr, gattung: x.gattung, linie: x.linie ?? '', start: x.start ?? name(0), ziel: x.ziel ?? name(-1), rechts, laenge: x.laenge, achsen: x.achsen, vmax: x.vmax, ...(x.wird ? { wird: x.wird } : {}), ...(vor ? { aus: vor } : {}), stand: ris?.ausfall ? 'a' : l?.fertig ? 'x' : faehrt ? 'f' : '', ...(letzte >= 0 ? { delta: deltaMin(m[letzte]!.ist! - m[letzte]!.soll) } : {}), meldungen: m, verspaetungen, bemerkungen: (k.z.leidis?.bemerkungen ?? []).filter(b => b.zug === x.nr).map(({ zeit, text }) => ({ zeit, text })) };
  };
  for (const x of p.fahrplan) fertig.set(x.nr, baue(x));
  // Züge von vor dem Dienstbeginn haben keine Aufzeichnung und deshalb auch keine Prognose.
  prognose([...fertig.values()].filter(z => z.stand !== 'a' && (z.stand !== 'x' || k.z.uebergabe?.[z.nr]?.aus !== undefined)), new Set(stellen.filter(s => s.bahnhof !== undefined || s.strecke !== undefined).map(s => s.id)), new Map(stellen.filter(s => s.strecke !== undefined).map(s => [s.id, zulauf(s.strecke!)])), jetzt, new Set(stellen.filter(s => s.strecken).map(s => s.id)));

  const sperren: LeidisSperre[] = [], da = (art: LeidisSperre['art'], element: string, von: string, bis = von, gleis?: string) => sperren.push({ art, element: p.bezirk + element, von, bis, ...(gleis ? { gleis } : {}) });
  for (const a of p.abschnitte) if (k.befahrGesperrt(a.id)) {
    if (a.art === 'gleis') { da('gleis', a.id, stelle(a.id), undefined, nummer(a.id)); continue; }
    const enden = p.strecken.filter(s => s.abschnitt === a.id).flatMap(s => [stellen.find(q => q.bahnhof === (s.bahnhof ?? '')), grenze(s.id)]).filter(q => !!q).map(q => platz(q.id)); da('strecke', a.id, stellen[Math.min(...enden)]!.id, stellen[Math.max(...enden)]!.id);
  }
  for (const w of p.weichen) if (k.befahrGesperrt(w.id)) da('weiche', w.id, stelle(w.id));
  for (const s of p.signale) if (k.z.signale[s.id]!.gesperrt) { const a = p.abschnitte.find(q => q.id === s.abschnitt)!, b = a.art === 'gleis' ? a.id : a[s.richtung]; if (b) da('signal', s.id, stelle(b)); }
  const gleise = (b?: string) => b === undefined ? [] : p.abschnitte.filter(a => (a.bahnhof ?? '') === b && a.art === 'gleis' && !a.vorfeld && p.signale.some(s => s.art === 'ausfahr' && s.abschnitt === a.id)).map(a => nummer(a.id)).sort();
  return { tag: k.z.tag ?? '', nummer: p.streckennummer ?? '', stellen: stellen.map(s => ({ ...s, gleise: gleise(s.bahnhof) })), zuege: p.fahrplan.map(x => fertig.get(x.nr)!), stoerfaelle: zeigeEreignisse(k).liste.map(({ nr, stoerung, titel, text }) => ({ nr, stoerung, titel, text })), sperren, ...(p.verlaeufe ? { verlaeufe: p.verlaeufe } : {}) };
}

/** Schreibt die letzte Meldung jedes Zuges bis zum Ziel fort: planmäßige Fahrzeiten, kürzester Aufenthalt, kürzeste Wende.
 * Zwischen zwei Knoten liegt nur ein Gleis, zu `zweigleisig` angebundenen Nachbarn eines je Richtung. Wer zuerst bereit ist, fährt zuerst, die anderen warten die Kreuzung oder den Vorausfahrenden ab.
 * Was schon der Fahrplan enger legt, gilt als möglich: Durchfahrten sind geschätzt, und vor den Grenzen des Stellbereichs kann anderswo gekreuzt werden.
 * `zulauf`: Ein Zug meldet sich erst so viele Sekunden nach der Abfahrt im Nachbarbahnhof an der Grenze. */
function prognose(zuege: LeidisZug[], knoten: Set<string>, zulauf: Map<string, number>, jetzt: number, zweigleisig: Set<string>) {
  const belegung = new Map<string, { ein: number; aus: number; an: number }[]>(), bereit: { z: LeidisZug; i: number; t: number }[] = [], wartet = new Map<string, LeidisZug>(), da = new Set(zuege.map(z => z.nr));
  const abschnitt = (z: LeidisZug, i: number) => { const a = [z.meldungen[i]!.bst, z.meldungen.find((q, n) => n > i && knoten.has(q.bst))!.bst]; return (a.some(x => zweigleisig.has(x)) ? a : a.sort()).join(); };
  /** Fährt ab Meldung `i` weiter bis zur nächsten Einfahrt in einen Abschnitt. `t` ist die Zeit der Meldung davor, `belegt` der Abschnitt, in dem der Zug ist. */
  const weiter = (z: LeidisZug, i: number, t: number, belegt?: { a: string; ein: number }) => {
    const m = z.meldungen, letzte = m.findLastIndex(q => q.ist !== undefined);
    for (; i < m.length; i++) {
      const q = m[i]!, v = m[i - 1], k = knoten.has(q.bst); let prog = !v ? Math.max(q.soll, t) : q.fs === 4 ? Math.max(q.soll, t + Math.min(HALTEZEIT, q.soll - v.soll)) : t + q.soll - v.soll;
      // Überfällig: Der Zug kann frühestens jetzt melden. In Zehnerschritten, damit sich das Bild nicht jede Sekunde ändert.
      if (i === letzte + 1) prog = Math.max(prog, Math.floor(jetzt / 10) * 10 - (v ? 0 : zulauf.get(q.bst) ?? 0));
      q.prog = t = Math.round(prog); if (k && q.fs !== 4 && belegt) { const l = belegung.get(belegt.a) ?? []; l.push({ ein: belegt.ein, aus: q.soll, an: t }); belegung.set(belegt.a, l); belegt = undefined; }
      if (k && q.fs !== 3 && i < m.length - 1) { bereit.push({ z, i, t }); return; }
    }
    const folge = z.wird ? wartet.get(z.wird) : undefined; if (folge) { wartet.delete(folge.nr); weiter(folge, 0, t + WENDE); }
  };
  const beginnt: LeidisZug[] = [];
  for (const z of zuege) {
    const m = z.meldungen, n = m.findLastIndex(q => q.ist !== undefined); if (n < 0) { if (z.aus && da.has(z.aus)) wartet.set(z.nr, z); else beginnt.push(z); continue; }
    if (n === m.length - 1) { beginnt.push(z); continue; }
    let e = n; while (e >= 0 && !knoten.has(m[e]!.bst)) e--; weiter(z, n + 1, m[n]!.ist!, e >= 0 && m[e]!.fs !== 3 ? { a: abschnitt(z, e), ein: m[e]!.soll } : undefined);
  }
  for (const z of beginnt) if (z.meldungen.at(-1)!.ist !== undefined) weiter(z, z.meldungen.length, z.meldungen.at(-1)!.ist!); else weiter(z, 0, 0);
  while (bereit.length) {
    let b = 0; for (let n = 1; n < bereit.length; n++) if (bereit[n]!.t < bereit[b]!.t) b = n; const { z, i, t } = bereit.splice(b, 1)[0]!, q = z.meldungen[i]!, a = abschnitt(z, i), ab = Math.max(t, ...(belegung.get(a) ?? []).map(x => x.an + (x.ein < q.soll ? Math.min(KREUZUNG, q.soll - x.aus) : KREUZUNG)));
    if (ab > t) { if (q.fs === 5) q.bis = ab; else q.prog = ab; } weiter(z, i + 1, ab, { a, ein: q.soll });
  }
}

const nein = (text: string): Antwort => ({ ok: false, text }), gut = (text: string): Antwort => ({ ok: true, text });
/** Nimmt eine Eingabe entgegen. Alles kommt ungeprüft vom Spieler. */
export function leidisEingabe(k: Kern, w: Record<string, unknown>): Antwort {
  const zug = k.paket.fahrplan.find(x => x.nr === w.zug); if (!zug) return nein('Diesen Zug gibt es heute nicht.');
  const z = k.z.leidis ??= { ursachen: {}, bemerkungen: [] };
  if (w.art === 'ursache') {
    const v = leidisBild(k).zuege.find(x => x.nr === zug.nr)!.verspaetungen.find(x => x.bst === w.bst && x.fs === w.fs); if (!v) return nein('Diese Zusatzverspätung gibt es nicht.');
    const s = schluessel(zug.nr, v); if (w.code === null) { delete z.ursachen[s]; delete z.durch?.[s]; return gut('Kodierung gelöscht.'); }
    const code = Number(w.code), durch = typeof w.durch === 'string' ? w.durch.trim() : ''; if (!Object.hasOwn(URSACHEN, code)) return nein(`Die Kodierung ${typeof w.code === 'number' ? w.code + ' ' : ''}gibt es nicht.`);
    if (code === 96 && !v.code) return nein('96 geht nicht als erste Kodierung. Gib zuerst einen anderen Grund ein.');
    if (MIT_ZUG.includes(code) && (!/^\d{1,6}$/.test(durch) || durch === zug.nr)) return nein(`Bei ${code} gehört die Nummer des verursachenden Zuges dazu.`);
    z.ursachen[s] = code; z.durch ??= {}; if (MIT_ZUG.includes(code)) z.durch[s] = durch; else delete z.durch[s];
    const t = ursachentext({ code, durch: z.durch[s] }); k.meldung('bedienung', `LeiDis: Zug ${zug.nr}, +${deltaMin(v.sek)} in ${v.bst}, ${t}`); return gut(`Zug ${zug.nr}, ${v.bst}: ${t}`);
  }
  if (w.art === 'bemerkung') {
    const text = typeof w.text === 'string' ? w.text.replace(/\s+/g, ' ').trim().slice(0, BEMERKUNG_MAX) : ''; if (!text) return nein('Bitte gib einen Text ein.');
    z.bemerkungen = [...z.bemerkungen, { zug: zug.nr, zeit: Math.round(k.zeit), text }].slice(-200); return gut('Bemerkung gespeichert.');
  }
  return nein('Unbekannte Eingabe.');
}
