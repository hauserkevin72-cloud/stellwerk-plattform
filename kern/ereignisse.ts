// Zufällige Störungen und Bauarbeiten. Abschaltbar; der Zufall steckt im Zustand, damit ein Spielstand immer gleich weiterläuft.
import type { Antwort, Ereignis } from './typen.ts';
import { TAKTE_JE_SEKUNDE, type Kern } from './kern.ts';

const ERSTES = [60, 180], ABSTAND = [360, 900], ANFAHRT = [120, 300], ENTSTOERUNG = [180, 480], ARBEIT = [300, 720], ARBEIT_STRECKE = [600, 1200], WARTET_HOECHSTENS = 1800, GLEICHZEITIG = 2;
type Kandidat = Pick<Ereignis, 'art' | 'ort' | 'element'>;

export function schalteEreignisse(k: Kern, an: boolean, saat = 1) {
  const da = k.z.ereignisse; if (!!da?.an === an) return;
  if (an) { k.z.ereignisse = { an, saat: saat >>> 0, naechstes: 0, nr: da?.nr ?? 0, liste: [] }; k.z.ereignisse.naechstes = k.z.takt + dauer(k, ERSTES); return; }
  // Ausschalten räumt auf. Sperren hebt der Spieler selbst auf, er hat sie auch eingegeben.
  for (const e of da!.liste) behebe(k, e);
  da!.an = false; da!.liste = [];
}

/** Der Fahrdienstleiter meldet die Störung der Instandhaltung. */
export function rufeEntstoerer(k: Kern, nr: number): Antwort {
  const e = k.z.ereignisse?.liste.find(x => x.nr === nr);
  if (!e || e.phase !== 'offen' || e.art === 'achszaehler') return { ok: false, text: 'Dafür wird kein Entstörer gebraucht' };
  e.phase = 'anfahrt'; e.bis = k.z.takt + dauer(k, ANFAHRT); k.meldung('betrieb', `${ortsname(k, e)}: Entstörer verständigt`); return { ok: true, text: '' };
}

export function taktEreignisse(k: Kern) {
  const s = k.z.ereignisse; if (!s?.an) return;
  for (const e of [...s.liste]) fuehreFort(k, e);
  if (k.z.takt < s.naechstes) return;
  const neu = s.liste.length < GLEICHZEITIG ? waehle(k) : null;
  if (!neu) { s.naechstes = k.z.takt + 30 * TAKTE_JE_SEKUNDE; return; }
  s.naechstes = k.z.takt + dauer(k, ABSTAND); beginne(k, neu);
}

export function beginne(k: Kern, x: Kandidat) {
  const e: Ereignis = { ...x, nr: ++k.z.ereignisse!.nr, phase: x.art === 'bauarbeiten' ? 'sperren' : 'offen', bis: 0, rest: dauer(k, x.art !== 'bauarbeiten' ? ENTSTOERUNG : x.ort === 'strecke' ? ARBEIT_STRECKE : ARBEIT), gefahr: false }, n = ortsname(k, e);
  if (e.phase === 'sperren') e.bis = k.z.takt + WARTET_HOECHSTENS * TAKTE_JE_SEKUNDE;
  k.z.ereignisse!.liste.push(e);
  switch (e.art) {
    case 'weiche': { const w = k.z.weichen[e.element]!; w.gestoert = true; w.lage = null; k.meldung('stoerung', `${n} gestört: keine Endlage`); break; }
    case 'signal': k.z.signale[e.element]!.gestoert = true; k.meldung('stoerung', `${n} gestört: Hauptsignal dunkel`); break;
    case 'bue': k.z.bue[e.element]!.gestoert = true; k.meldung('stoerung', `${n} gestört: keine Sicherungsmeldung`); break;
    // Zwei Achsen zu viel gezählt: der Abschnitt bleibt rot, bis er grundgestellt wird.
    case 'achszaehler': { const a = k.z.abschnitte[e.element]!; a.zaehler = 2; a.letzteZaehlung = 'aus'; k.meldung('stoerung', `${n}: Achszähler gestört, Besetztanzeige ohne Zug`); break; }
    default: k.meldung('betrieb', `Bauarbeiten: ${n} bitte sperren, etwa ${minuten(e.rest)} Minuten`);
  }
}

function fuehreFort(k: Kern, e: Ereignis) {
  const n = ortsname(k, e), t = k.z.takt;
  switch (e.phase) {
    case 'offen': if (e.art === 'achszaehler' && !k.belegt(e.element)) { k.meldung('betrieb', `${n}: Achszähler wieder in Ordnung`); beende(k, e); } return;
    case 'anfahrt':
      if (t < e.bis) return;
      if (e.ort === 'bue') { e.phase = 'arbeit'; e.bis = t + e.rest; k.meldung('betrieb', `${n}: Entstörer arbeitet`); }
      else { e.phase = 'sperren'; k.meldung('betrieb', `${n}: Entstörer ist vor Ort und bittet um Sperrung`); } return;
    case 'sperren':
      if (gesperrt(k, e) && frei(k, e)) { e.phase = 'arbeit'; e.bis = t + e.rest; e.gefahr = false; k.meldung('betrieb', `${n}: Sperrung bestätigt, Arbeiten beginnen`); }
      else if (e.art === 'bauarbeiten' && t >= e.bis && !gesperrt(k, e)) { k.meldung('betrieb', `${n}: Bauarbeiten abgesagt, keine Sperrung erhalten`); beende(k, e); } return;
    case 'arbeit':
      if (e.ort !== 'bue' && !gesperrt(k, e)) { e.rest = Math.max(1, e.bis - t); e.phase = 'sperren'; e.bis = t + WARTET_HOECHSTENS * TAKTE_JE_SEKUNDE; k.meldung('stoerung', `${n}: Sperrung während der Arbeiten aufgehoben, Arbeiten unterbrochen`); return; }
      if (!e.gefahr && e.ort !== 'bue') { const z = k.z.zuege.find(x => x.spur.includes(e.element)); if (z) { e.gefahr = true; k.meldung('stoerung', `${n}: Zug ${z.nr} fährt in die Arbeitsstelle`); } }
      if (t < e.bis) return;
      behebe(k, e);
      if (e.ort === 'bue') { k.meldung('betrieb', `${n}: Störung behoben`); beende(k, e); }
      else { e.phase = 'fertig'; k.meldung('betrieb', `${n}: Arbeiten beendet, Sperrung kann aufgehoben werden`); } return;
    case 'fertig': if (!gesperrt(k, e)) { k.meldung('betrieb', `${n}: wieder frei`); beende(k, e); }
  }
}
function beende(k: Kern, e: Ereignis) { k.z.ereignisse!.liste = k.z.ereignisse!.liste.filter(x => x !== e); }

/** Nimmt die Störung weg. Nach einer Reparatur muss die Weiche noch umgestellt werden, damit sie ihre Endlage meldet. */
function behebe(k: Kern, e: Ereignis) {
  if (e.art === 'weiche') k.z.weichen[e.element]!.gestoert = false;
  if (e.art === 'signal') delete k.z.signale[e.element]!.gestoert;
  if (e.art === 'bue') delete k.z.bue[e.element]!.gestoert;
  if (e.art === 'achszaehler') { const a = k.z.abschnitte[e.element]!; if (a.zaehler >= 2) a.zaehler -= 2; }
}

// ---------- Auswahl ----------
function zufall(k: Kern) { const s = k.z.ereignisse!; s.saat = (s.saat + 0x6d2b79f5) >>> 0; let t = s.saat; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function dauer(k: Kern, [von, bis]: number[]) { return Math.round((von! + zufall(k) * (bis! - von!)) * TAKTE_JE_SEKUNDE); }
function gewichtet<T>(k: Kern, x: [T, number][]): T { let r = zufall(k) * x.reduce((a, [, g]) => a + g, 0); for (const [t, g] of x) if ((r -= g) < 0) return t; return x[0]![0]; }

/** Ereignisse beginnen nur an freien, unbenutzten Elementen: kein Signal fällt vor einem fahrenden Zug auf Halt. */
function waehle(k: Kern): Kandidat | null {
  const art = gewichtet<Ereignis['art']>(k, [['bauarbeiten', 45], ['weiche', 15], ['achszaehler', 15], ['signal', 15], ['bue', 10]]);
  const ort = art === 'bauarbeiten' ? gewichtet<Ereignis['ort']>(k, [['strecke', 35], ['gleis', 25], ['weiche', 25], ['signal', 15]]) : art === 'achszaehler' ? 'gleis' : art;
  const alle = ort === 'weiche' ? k.paket.weichen : ort === 'signal' ? k.paket.signale.filter(x => x.art !== 'sperr') : ort === 'bue' ? k.uebergaenge : k.paket.abschnitte.filter(x => x.art === ort);
  const moeglich = alle.map(x => ({ art, ort, element: x.id })).filter(x => !k.z.ereignisse!.liste.some(e => e.element === x.element) && geeignet(k, x));
  return moeglich[Math.floor(zufall(k) * moeglich.length)] ?? null;
}
function geeignet(k: Kern, x: Kandidat) {
  if (x.ort === 'bue') { const u = k.z.bue[x.element]!, a = k.uebergaenge.find(q => q.id === x.element)!.abschnitt; return !u.zu && u.rest <= 0 && !k.belegt(a) && !imWeg(k, a); }
  if (gesperrt(k, x) || !frei(k, x)) return false;
  const w = x.ort === 'weiche' ? k.z.weichen[x.element]! : null; return !w || (w.lage !== null && !w.aufgefahren && !w.gestoert);
}
function gesperrt(k: Kern, x: Kandidat) { return x.ort === 'signal' ? k.z.signale[x.element]!.gesperrt : k.befahrGesperrt(x.element); }
function frei(k: Kern, x: Kandidat) { return x.ort === 'signal' ? k.z.signale[x.element]!.begriff === 'Halt' && !k.z.fahrstrassen.some(f => k.daten(f.id).start === x.element) : !k.belegt(x.element) && !imWeg(k, x.element); }
/** Auch eine eingestellte Ausfahrt auf die Strecke zählt. */
function imWeg(k: Kern, id: string) { return k.verschlossen(id) || k.z.fahrstrassen.some(f => { const s = k.daten(f.id).strecke; return !!s && k.paket.strecken.some(x => x.id === s && x.abschnitt === id); }); }

// ---------- Anzeige ----------
const minuten = (takte: number) => Math.max(1, Math.round(takte / TAKTE_JE_SEKUNDE / 60));
function ortsname(k: Kern, e: Kandidat): string {
  const p = k.paket, name = p.bezirk + e.element, bahnhof = (id?: string) => p.bahnhoefe?.find(x => x.id === id)?.name;
  if (e.ort === 'weiche') return `Weiche ${name}`; if (e.ort === 'signal') return `Signal ${name}`; if (e.ort === 'bue') return `Bahnübergang ${k.uebergaenge.find(x => x.id === e.element)!.name}`;
  if (e.ort === 'strecke') { const s = p.strecken.find(x => x.abschnitt === e.element), b = bahnhof(s?.bahnhof); return s ? `Strecke ${b ? `${b} – ` : 'nach '}${s.nachbar}${s.zusatz ? `, ${s.zusatz}` : ''}` : `Strecke ${name}`; }
  const b = bahnhof(p.abschnitte.find(x => x.id === e.element)?.bahnhof); return `Gleis ${name}${b ? ` in ${b}` : ''}`;
}
export interface EreignisAnzeige { nr: number; stoerung: boolean; titel: string; text: string; befehl: string | null; rufen: boolean }
/** Was geschehen ist und was als Nächstes zu tun ist, mit dem passenden Bedienbefehl. */
export function zeigeEreignisse(k: Kern): { an: boolean; liste: EreignisAnzeige[] } {
  const s = k.z.ereignisse; if (!s?.an) return { an: false, liste: [] };
  return { an: true, liste: s.liste.map(e => {
    const id = k.paket.bezirk + e.element, noch = minuten(e.phase === 'sperren' ? e.rest : Math.max(0, e.bis - k.z.takt)), bau = e.art === 'bauarbeiten';
    const sperre = e.ort === 'signal' ? `SS,${id}` : e.ort === 'weiche' ? `FSP,${id}` : `ME,X,${id}`, auf = e.ort === 'signal' ? `SE,${id}` : k.z.weichen[e.element]?.befahrsperre ? `FESP,${id}` : `ML,X,${id}`;
    const umgehen = e.art === 'signal' ? ' Züge fahren bis dahin mit Ersatzsignal (EE1).' : e.art === 'bue' ? ' Bis dahin die Fahrstraße einstellen und den Übergang mit UHF freimelden.' : '';
    const text = e.phase === 'offen' ? (e.art === 'achszaehler' ? 'Besetzt ohne Zug. Erst prüfen, ob wirklich kein Fahrzeug im Abschnitt steht, dann grundstellen.' : `${{ weiche: 'Keine Endlage.', signal: 'Das Hauptsignal bleibt dunkel.', bue: 'Der Übergang meldet sich nicht als gesichert.' }[e.art as 'weiche' | 'signal' | 'bue']} Entstörer rufen.${umgehen}`)
      : e.phase === 'anfahrt' ? `Entstörer ist unterwegs, noch etwa ${noch} min.${umgehen}`
      : e.phase === 'sperren' ? (gesperrt(k, e) ? 'Gesperrt. Die Arbeiten beginnen, sobald alles frei und keine Fahrstraße mehr eingestellt ist.' : `${bau ? 'Bautrupp' : 'Entstörer'} wartet auf die Sperrung, Dauer etwa ${noch} min.`)
      : e.phase === 'arbeit' ? `Es wird gearbeitet, noch etwa ${noch} min.${e.ort === 'bue' ? umgehen : ' Sperrung nicht aufheben.'}`
      : `Arbeiten beendet. Sperrung aufheben${e.art === 'weiche' ? ' und die Weiche danach umstellen' : ''}.`;
    return { nr: e.nr, stoerung: !bau, titel: `${bau ? 'Bauarbeiten' : 'Störung'}: ${ortsname(k, e)}`, text, rufen: e.phase === 'offen' && e.art !== 'achszaehler', befehl: e.phase === 'offen' && e.art === 'achszaehler' ? `AZG,${id}` : e.phase === 'sperren' && !gesperrt(k, e) ? sperre : e.phase === 'fertig' ? auf : null };
  }) };
}
