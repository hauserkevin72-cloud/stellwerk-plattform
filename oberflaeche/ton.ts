// Entscheidet aus der Lage, welcher Ton am Bedienplatz kommt. Echte Aufnahmen aus dem Ordner toene haben Vorrang vor den berechneten Klängen aus klaenge.ts.
import { KLAENGE, RATE, SCHLEIFEN, type Klang } from './klaenge.ts';
import { anruecker, type TonSignal } from './meldung.ts';
import type { Lage } from './gleisbild.ts';

const NAMEN: Record<Klang, string> = { anrueck: 'Anrückmelder', erlaubnis: 'Erlaubnisanfrage', abgelehnt: 'Eingabe abgelehnt', stoerung: 'Störung', telefon: 'Telefon' };
const dateien = (import.meta as unknown as { glob: (m: string, o: object) => Record<string, string> }).glob('./toene/*.{wav,mp3,ogg}', { eager: true, query: '?url', import: 'default' });
const datei = (k: Klang) => Object.entries(dateien).find(([p]) => p.split('/').at(-1)!.startsWith(k + '.'))?.[1];

export interface TonAufbau { signale: TonSignal[] }
export interface TonWerte { an: boolean; gesamt: number }

export class Klangwerk {
  private a: BaseAudioContext; private haupt: GainNode; private daempfer: GainNode; private auf: TonAufbau;
  private speicher = new Map<Klang, AudioBuffer>(); private laeufe = new Map<Klang, (t: number) => void>(); private gemeldet = new Set<string>(); private nr = -1;
  constructor(a: BaseAudioContext, auf: TonAufbau, werte: TonWerte) { this.a = a; this.auf = auf; this.haupt = a.createGain(); this.daempfer = a.createGain(); this.haupt.connect(this.daempfer).connect(a.destination); this.haupt.gain.value = 0; this.stelle(werte, 0); for (const k of Object.keys(NAMEN) as Klang[]) void this.lade(k); }
  private async lade(k: Klang) { const x = KLAENGE[k](), b = this.a.createBuffer(1, x.length, RATE); b.getChannelData(0).set(x); this.speicher.set(k, b); const d = datei(k); if (d) try { this.speicher.set(k, await this.a.decodeAudioData(await (await fetch(d)).arrayBuffer())); } catch (e) { console.error('Ton nicht geladen:', k, e); } }
  stelle(w: TonWerte, t: number) { this.haupt.gain.setTargetAtTime(w.an ? w.gesamt ** 2 : 0, t, 0.03); }
  daempfe(an: boolean, t: number) { this.daempfer.gain.setTargetAtTime(an ? 0.08 : 1, t, 0.08); }
  /** Spielt einen Ton und liefert, womit er endet. */
  spiele(k: Klang, t: number, dauer?: number, hoehe = 1) {
    const b = this.speicher.get(k); if (!b) return () => {}; const q = this.a.createBufferSource(), v = this.a.createGain(); q.buffer = b; if (!datei(k)) q.playbackRate.value = hoehe; q.loop = SCHLEIFEN.includes(k); q.connect(v).connect(this.haupt); q.start(t); q.onended = () => v.disconnect();
    const ende = (x: number) => { v.gain.setTargetAtTime(0, x, 0.01); q.stop(x + 0.1); }; if (dauer) ende(t + dauer); return ende;
  }
  /** Dauerton, solange `an` gilt. */
  dauer(k: Klang, an: boolean, t: number, hoehe = 1) { const ende = this.laeufe.get(k); if (an && !ende && this.speicher.has(k)) this.laeufe.set(k, this.spiele(k, t, undefined, hoehe)); else if (!an && ende) { ende(t); this.laeufe.delete(k); } }

  lage(l: Lage, t: number) {
    const neu = this.nr < 0;
    this.dauer('stoerung', !l.pause && l.meldungen.some(m => m.art === 'stoerung' && !m.quittiert), t);
    for (const m of l.meldungen) if (!neu && m.nr > this.nr) { if (m.art === 'abgelehnt') this.spiele('abgelehnt', t); else if (m.art === 'betrieb' && /bittet um die Erlaubnis|^Zug \S+ von .* angeboten$/.test(m.text)) this.spiele('erlaubnis', t); }
    this.nr = Math.max(0, l.meldungen.at(-1)?.nr ?? 0);
    const da = anruecker(this.auf.signale, l.zuege).map(x => ({ ...x, k: x.zug + '/' + x.signal }));
    // Jede Einfahrt hat ihre eigene Tonhöhe.
    for (const x of da) if (!neu && !this.gemeldet.has(x.k)) this.spiele('anrueck', t, undefined, [1, 1.26, 0.84, 1.12, 0.75, 1.5, 0.94, 1.34][x.nr % 8]);
    this.gemeldet = new Set(da.map(x => x.k));
  }
}

// ---------- Anschluss an das Programm ----------
const KEY = 'ton', kanal = new BroadcastChannel('stellbezirk-ton');
const lies = (): TonWerte => { let w: Partial<TonWerte> = {}; try { w = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<TonWerte>; } catch { /* Grundwerte */ } return { an: w.an ?? true, gesamt: w.gesamt ?? 0.7 }; };
let werte = lies(), werk: Klangwerk | null = null, ctx: AudioContext | null = null, klingelt = false, eilig = false, gedaempft = false;
const uebernimm = () => { werte = lies(); werk?.stelle(werte, ctx!.currentTime); };
function setze(w: Partial<TonWerte>) { localStorage.setItem(KEY, JSON.stringify({ ...werte, ...w })); uebernimm(); }
addEventListener('storage', e => { if (e.key === KEY) uebernimm(); });
kanal.onmessage = e => { gedaempft = e.data === true; werk?.daempfe(gedaempft, ctx!.currentTime); };

/** Beginnt nach dem ersten Klick oder Tastendruck. Von mehreren Fenstern spielt immer nur eines. */
export function tonStart(auf: TonAufbau) {
  const c = ctx = new AudioContext(); let gefragt = false;
  const spiele = () => { werk = new Klangwerk(c, auf, werte); werk.daempfe(gedaempft, c.currentTime); };
  const bereit = () => { if (c.state !== 'running' || gefragt) return; gefragt = true; if (navigator.locks) void navigator.locks.request('stellbezirk-ton', () => { spiele(); return new Promise<void>(() => {}); }); else spiele(); };
  c.onstatechange = bereit; bereit(); for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (c.state !== 'running') void c.resume(); }, true);
}
export function tonLage(l: Lage) { if (!werk || ctx!.state !== 'running') return; werk.lage(l, ctx!.currentTime); werk.dauer('telefon', klingelt, ctx!.currentTime, eilig ? 1.35 : 1); }
/** Klingelton für ankommende Anrufe, bei dringenden schneller und höher. In jedem Fenster aus der Lage aufrufen, hörbar ist er nur einmal. */
export function klingeln(an: boolean, dringend = false) { if (an !== klingelt) eilig = dringend; klingelt = an; }
/** Eingestellte Lautstärke von 0 bis 1, auch für die Töne des Funkgeräts. */
export const lautstaerke = () => werte.an ? werte.gesamt ** 2 : 0;
/** Alle Töne leise stellen, solange gesprochen wird. Wirkt in allen Fenstern. */
export function daempfe(an: boolean) { if (an === gedaempft) return; gedaempft = an; kanal.postMessage(an); werk?.daempfe(an, ctx!.currentTime); }


/** Knopf mit Ausklappfeld für Lautstärke und Proben. */
export function tonKnopf() {
  const e = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...k: Node[]) => { const x = document.createElement(t); Object.assign(x, o); x.append(...k); return x; }, name = () => werte.an ? 'Ton an' : 'Ton aus';
  const an = e('input', { type: 'checkbox', checked: werte.an, onchange: () => { setze({ an: an.checked }); knopf.textContent = name(); } }), laut = e('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(werte.gesamt), oninput: () => setze({ gesamt: Number(laut.value) }) });
  const feld = e('div', { className: 'tonfeld', hidden: true }, e('label', {}, e('span', { textContent: 'Ton eingeschaltet' }), an), e('label', {}, e('span', { textContent: 'Lautstärke' }), laut), e('div', { className: 'proben' }, ...(Object.entries(NAMEN) as [Klang, string][]).map(([k, t]) => e('button', { textContent: t, title: 'Probe anhören', onclick: () => werk?.spiele(k, ctx!.currentTime, SCHLEIFEN.includes(k) ? 3 : undefined) }))));
  const knopf = e('button', { textContent: name(), onclick: () => { feld.hidden = !feld.hidden; } }); addEventListener('pointerdown', x => { if (!(x.target as Element).closest('.tonhalter')) feld.hidden = true; });
  return e('div', { className: 'tonhalter' }, knopf, feld);
}
