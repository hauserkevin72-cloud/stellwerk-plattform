// Entscheidet aus der Lage, welcher Ton am Bedienplatz kommt. Die Klänge selbst stehen in klaenge.ts.
import { KLAENGE, RATE, SCHLEIFEN, type Klang } from './klaenge.ts';
import { anruecker, type TonSignal } from './meldung.ts';
import type { Lage } from './gleisbild.ts';

export interface TonAufbau { signale: TonSignal[] }
export interface TonWerte { an: boolean; gesamt: number }

/** Arbeitet auch ohne Lautsprecher mit einem OfflineAudioContext, so entstehen Hörproben. */
export class Klangwerk {
  private a: BaseAudioContext; private haupt: GainNode; private daempfer: GainNode; private auf: TonAufbau;
  private speicher = new Map<Klang, AudioBuffer>(); private laeufe = new Map<Klang, (t: number) => void>(); private gemeldet = new Set<string>(); private nr = -1;
  constructor(a: BaseAudioContext, auf: TonAufbau, werte: TonWerte) { this.a = a; this.auf = auf; this.haupt = a.createGain(); this.daempfer = a.createGain(); this.haupt.connect(this.daempfer).connect(a.destination); this.haupt.gain.value = 0; this.stelle(werte, 0); }
  private puffer(k: Klang) { let b = this.speicher.get(k); if (!b) { const x = KLAENGE[k](); b = this.a.createBuffer(1, x.length, RATE); b.getChannelData(0).set(x); this.speicher.set(k, b); } return b; }
  stelle(w: TonWerte, t: number) { this.haupt.gain.setTargetAtTime(w.an ? w.gesamt ** 2 : 0, t, 0.03); }
  daempfe(an: boolean, t: number) { this.daempfer.gain.setTargetAtTime(an ? 0.08 : 1, t, 0.08); }
  /** Spielt einen Ton und liefert, womit er endet. */
  spiele(k: Klang, t: number, g = 1, hoehe = 1, dauer?: number) {
    const q = this.a.createBufferSource(), v = this.a.createGain(); q.buffer = this.puffer(k); q.loop = SCHLEIFEN.includes(k); q.playbackRate.value = hoehe; v.gain.value = g; q.connect(v).connect(this.haupt); q.start(t); q.onended = () => v.disconnect();
    const ende = (x: number) => { v.gain.setTargetAtTime(0, x, 0.01); q.stop(x + 0.1); }; if (dauer) ende(t + dauer); return ende;
  }
  /** Dauerton, solange `an` gilt. */
  dauer(k: Klang, an: boolean, t: number, g = 1) { const ende = this.laeufe.get(k); if (an && !ende) this.laeufe.set(k, this.spiele(k, t, g)); else if (!an && ende) { ende(t); this.laeufe.delete(k); } }

  lage(l: Lage, t: number) {
    const neu = this.nr < 0;
    this.dauer('summer', !l.pause && l.meldungen.some(m => m.art === 'stoerung' && !m.quittiert), t, 0.8);
    for (const m of l.meldungen) if (!neu && m.nr > this.nr) { if (m.art === 'abgelehnt') this.spiele('abgelehnt', t, 0.6); else if (m.art === 'betrieb' && m.text.includes('bittet um die Erlaubnis')) this.spiele('hinweis', t); }
    this.nr = Math.max(0, l.meldungen.at(-1)?.nr ?? 0);
    // Jede Einfahrt hat ihre eigene Tonhöhe.
    const da = anruecker(this.auf.signale, l.zuege).map(x => ({ ...x, k: x.zug + '/' + x.signal }));
    for (const x of da) if (!neu && !this.gemeldet.has(x.k)) this.spiele('anrueck', t, 1, [1, 1.26, 0.84, 1.12, 0.75, 1.5, 0.94, 1.34][x.nr % 8]);
    this.gemeldet = new Set(da.map(x => x.k));
  }
}

// ---------- Anschluss an das Programm ----------
const KEY = 'ton', kanal = new BroadcastChannel('stellbezirk-ton');
const lies = (): TonWerte => { let w: Partial<TonWerte> = {}; try { w = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<TonWerte>; } catch { /* Grundwerte */ } return { an: w.an ?? true, gesamt: w.gesamt ?? 0.7 }; };
let werte = lies(), werk: Klangwerk | null = null, ctx: AudioContext | null = null, klingelt = false, gedaempft = false;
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
export function tonLage(l: Lage) { if (!werk || ctx!.state !== 'running') return; werk.lage(l, ctx!.currentTime); werk.dauer('telefon', klingelt, ctx!.currentTime); }
/** Klingelton für ankommende Anrufe. In jedem Fenster aus der Lage aufrufen, hörbar ist er nur einmal. */
export function klingeln(an: boolean) { klingelt = an; }
/** Alle Töne leise stellen, solange gesprochen wird. Wirkt in allen Fenstern. */
export function daempfe(an: boolean) { if (an === gedaempft) return; gedaempft = an; kanal.postMessage(an); werk?.daempfe(an, ctx!.currentTime); }

const PROBEN: [string, Klang, number?][] = [['Anrückmelder', 'anrueck'], ['Nachbar bittet um Erlaubnis', 'hinweis'], ['Störung', 'summer', 2], ['Eingabe abgelehnt', 'abgelehnt'], ['Telefon', 'telefon', 3]];
/** Knopf mit Ausklappfeld für Lautstärke und Proben. */
export function tonKnopf() {
  const e = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...k: Node[]) => { const x = document.createElement(t); Object.assign(x, o); x.append(...k); return x; }, name = () => werte.an ? 'Ton an' : 'Ton aus';
  const an = e('input', { type: 'checkbox', checked: werte.an, onchange: () => { setze({ an: an.checked }); knopf.textContent = name(); } }), laut = e('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(werte.gesamt), oninput: () => setze({ gesamt: Number(laut.value) }) });
  const feld = e('div', { className: 'tonfeld', hidden: true }, e('label', {}, e('span', { textContent: 'Ton eingeschaltet' }), an), e('label', {}, e('span', { textContent: 'Lautstärke' }), laut), e('div', { className: 'proben' }, ...PROBEN.map(([t, k, d]) => e('button', { textContent: t, title: 'Probe anhören', onclick: () => werk?.spiele(k, ctx!.currentTime, 0.8, 1, d) }))));
  const knopf = e('button', { textContent: name(), onclick: () => { feld.hidden = !feld.hidden; } }); addEventListener('pointerdown', x => { if (!(x.target as Element).closest('.tonhalter')) feld.hidden = true; });
  return e('div', { className: 'tonhalter' }, knopf, feld);
}
