// Entscheidet aus der Lage, was zu hören ist. Die Klänge selbst stehen in klaenge.ts.
import { KLAENGE, RATE, SCHLEIFEN, type Klang } from './klaenge.ts';
import type { Aufbau, Lage } from './gleisbild.ts';

export interface TonAufbau extends Omit<Aufbau, 'signale'> { stellwerk: string; signale: { id: string; art: string; richtung: string; abschnitt: string }[]; bahnhoefe: { id: string; name: string }[]; weichenorte: Record<string, string>; bueorte: Record<string, string> }
export interface TonWerte { an: boolean; gesamt: number; melde: number; raum: number; draussen: number; ort: string }
const GRUND: TonWerte = { an: true, gesamt: 0.7, melde: 0.7, raum: 0.4, draussen: 0.7, ort: '' };
type Gruppe = 'melde' | 'raum' | 'draussen';

/** Lautstärke je nach Entfernung in Metern, am Bahnsteig 1. */
export const naehe = (m: number) => 1 / (1 + (m / 45) ** 1.35);
/** Drehzahl eines Dieseltriebwagens mit zwei Fahrstufen. */
export function drehzahl(v: number, beschleunigt: boolean) { if (!beschleunigt) return v > 25 ? 1000 : 700; return v < 45 ? 1450 + v * 9 : v < 85 ? 1250 + (v - 45) * 15 : 1350 + Math.min(40, v - 85) * 12; }
const STUFEN = [['motorLeer', 700], ['motorMitte', 1250], ['motorHoch', 1850]] as const;
/** Ein Anrückmelder je Einfahrsignal: der Zug steht im Abschnitt davor und fährt darauf zu. */
export const anruecker = (a: Pick<TonAufbau, 'signale'>, l: Pick<Lage, 'zuege'>) => a.signale.filter(s => s.art === 'einfahr').flatMap((s, i) => l.zuege.filter(z => !z.angeboten && z.ort === s.abschnitt && z.richtung === s.richtung).map(z => ({ zug: z.nr, signal: s.id, nr: i })));

class Schleife {
  private q: AudioBufferSourceNode; readonly g: GainNode;
  constructor(w: Klangwerk, k: Klang, ziel: AudioNode, t: number) { this.q = w.a.createBufferSource(); this.g = w.a.createGain(); this.q.buffer = w.puffer(k); this.q.loop = true; this.g.gain.setValueAtTime(0, t); this.q.connect(this.g).connect(ziel); this.q.start(t, (t * 0.37) % this.q.buffer.duration); }
  laut(x: number, t: number, traege = 0.12) { this.g.gain.setTargetAtTime(x, t, traege); }
  tempo(x: number, t: number, traege = 0.25) { this.q.playbackRate.setTargetAtTime(x, t, traege); }
  ende(t: number, traege = 0.05) { this.laut(0, t, traege); this.q.stop(t + traege * 8); this.q.onended = () => this.g.disconnect(); }
}
/** Motor, Rollen und Bremse eines Zuges. */
class Zugstimme {
  private motor: Schleife[]; private rollen: Schleife; private bremse: Schleife; private aus: GainNode; private fern: BiquadFilterNode; private v = -1; private d = 0; private zeit = 0; private tuer = false; private w: Klangwerk;
  constructor(w: Klangwerk, lang: boolean, t: number) {
    this.w = w; this.aus = w.a.createGain(); this.aus.gain.setValueAtTime(0, t); this.fern = w.a.createBiquadFilter(); this.fern.type = 'lowpass'; this.fern.frequency.setValueAtTime(600, t); this.fern.connect(this.aus).connect(w.gruppe.draussen);
    this.motor = STUFEN.map(([k]) => new Schleife(w, k, this.fern, t)); this.rollen = new Schleife(w, 'rollen', this.fern, t); this.bremse = new Schleife(w, 'bremse', this.fern, t);
    // Lange Züge haben weitere Motoren, leicht versetzt.
    if (lang) { const v = w.a.createDelay(0.1); v.delayTime.setValueAtTime(0.037, t); for (const m of this.motor) m.g.connect(v); v.connect(this.fern); }
  }
  setze(z: Lage['zuege'][number], d: number, l: Lage, t: number) {
    const v = z.v ?? 0, dt = l.zeit - this.zeit, a = this.v < 0 || dt <= 0 ? 0 : (v - this.v) / dt, zieht = a > 0.4, bremst = a < -0.4, last = zieht ? 1 : v > 25 && !bremst ? 0.3 : 0;
    const n = drehzahl(v, zieht), naht = this.v < 0 || d === this.d || v < 5 ? 0 : Math.sign(this.d - d), doppler = 1 + naht * v / 3.6 / 340;
    STUFEN.forEach(([, grund], i) => {
      const u = STUFEN[i - 1]?.[1], o = STUFEN[i + 1]?.[1], g = n <= grund ? u ? Math.max(0, (n - u) / (grund - u)) : 1 : o ? Math.max(0, (o - n) / (o - grund)) : 1;
      this.motor[i]!.laut(Math.sqrt(g) * (0.3 + 0.55 * last), t, 0.3); this.motor[i]!.tempo(Math.min(1.6, Math.max(0.6, n / grund)) * doppler, t, 0.35);
    });
    this.rollen.laut(0.95 * (Math.min(v, 140) / 100) ** 1.4, t, 0.3); this.rollen.tempo((0.65 + v / 250) * doppler, t, 0.3);
    this.bremse.laut(bremst && v < 35 ? 0.3 * Math.min(1, v / 6) : 0, t, 0.2); this.aus.gain.setTargetAtTime(naehe(d), t, 0.3); this.fern.frequency.setTargetAtTime(500 + 7000 / (1 + d / 120), t, 0.3);
    if (this.v >= 0 && d < 400) {
      if (z.tuer && !this.tuer) this.w.einmal('tuerAuf', this.fern, t, 0.7); if (!z.tuer && this.tuer) this.w.einmal('tuerZu', this.fern, t, 0.7);
      if (this.v < 0.5 && v >= 0.5) this.w.einmal('loesen', this.fern, t, 0.6);
    }
    if (dt > 0 || this.v < 0) { this.v = v; this.zeit = l.zeit; this.d = d; } this.tuer = !!z.tuer;
  }
  ende(t: number) { this.aus.gain.setTargetAtTime(0, t, 0.2); for (const s of [...this.motor, this.rollen, this.bremse]) s.ende(t, 0.3); }
}

/** Arbeitet auch ohne Lautsprecher mit einem OfflineAudioContext, so entstehen Hörproben. */
export class Klangwerk {
  readonly a: BaseAudioContext; readonly gruppe: Record<Gruppe, GainNode>; private haupt: GainNode; private daempfer: GainNode; private auf: TonAufbau; private werte: TonWerte;
  private speicher = new Map<Klang, AudioBuffer>(); private zuege = new Map<string, Zugstimme>(); private laeufe = new Map<string, Schleife>(); private gemeldet = new Set<string>(); private nr = -1; private vor: Lage | null = null; private oeffnet = new Map<string, number>(); private ruhe: GainNode; private raum: Schleife[] = [];
  constructor(a: BaseAudioContext, auf: TonAufbau, werte: TonWerte) {
    this.a = a; this.auf = auf; this.werte = werte; const g = () => a.createGain(); this.haupt = g(); this.daempfer = g(); this.ruhe = g();
    const grenze = a.createDynamicsCompressor(); grenze.threshold.value = -10; grenze.ratio.value = 6; this.haupt.connect(this.daempfer).connect(grenze).connect(a.destination);
    this.gruppe = { melde: g(), raum: g(), draussen: g() }; this.gruppe.melde.connect(this.haupt); this.gruppe.raum.connect(this.haupt); this.gruppe.draussen.connect(this.ruhe);
    // Nachhall des Bahnhofs für alles, was draußen passiert.
    const hall = a.createConvolver(), anteil = g(), n = Math.round(1.1 * a.sampleRate), b = a.createBuffer(2, n, a.sampleRate); anteil.gain.value = 0.22;
    for (let k = 0; k < 2; k++) { const x = b.getChannelData(k); let s = 7 + k, tief = 0; for (let i = 0; i < n; i++) { s = Math.imul(s, 1103515245) + 12345 | 0; tief += 0.35 * (s / 2147483648 - tief); x[i] = tief * Math.exp(-i / n * 6); } }
    hall.buffer = b; this.ruhe.connect(this.haupt); this.ruhe.connect(hall).connect(anteil).connect(this.haupt); this.stelle(werte, 0);
  }
  puffer(k: Klang) { let b = this.speicher.get(k); if (!b) { const x = KLAENGE[k](); b = this.a.createBuffer(1, x.length, RATE); b.getChannelData(0).set(x); this.speicher.set(k, b); } return b; }
  stelle(w: TonWerte, t: number) { if (w.ort !== this.werte.ort) this.leeren(t); this.werte = w; const s = (g: GainNode, x: number) => g.gain.setTargetAtTime(x * x, t, 0.05); s(this.haupt, w.an ? w.gesamt * 1.2 : 0); for (const k of ['melde', 'raum', 'draussen'] as const) s(this.gruppe[k], w[k] * (k === 'draussen' ? 1.3 : 1)); }
  daempfe(an: boolean, t: number) { this.daempfer.gain.setTargetAtTime(an ? 0.08 : 1, t, 0.08); }
  einmal(k: Klang, ziel: AudioNode, t: number, g = 1, tempo = 1, dauer?: number) { const q = this.a.createBufferSource(), v = this.a.createGain(); q.buffer = this.puffer(k); q.playbackRate.value = tempo; v.gain.value = g; q.connect(v).connect(ziel); if (SCHLEIFEN.includes(k)) q.loop = true; q.start(t); if (dauer) { v.gain.setTargetAtTime(0, t + dauer, 0.03); q.stop(t + dauer + 0.3); } q.onended = () => v.disconnect(); }
  /** Dauerton, solange `an` gilt. */
  dauer(name: string, k: Klang, an: boolean, gruppe: Gruppe, t: number, g = 1) { const s = this.laeufe.get(name); if (an && !s) { const n = new Schleife(this, k, this.gruppe[gruppe], t); n.laut(g, t, 0.01); this.laeufe.set(name, n); } else if (!an && s) { s.ende(t, 0.02); this.laeufe.delete(name); } }
  /** Nach einem Wechsel des Hörorts neu beginnen, ohne alte Ereignisse nachzuholen. */
  private leeren(t: number) { for (const z of this.zuege.values()) z.ende(t); this.zuege.clear(); for (const k of [...this.laeufe.keys()]) if (k.includes(':')) this.dauer(k, 'rollen', false, 'draussen', t); this.oeffnet.clear(); this.vor = null; }

  lage(l: Lage, t: number) {
    const { auf, gruppe } = this, ort = this.werte.ort, neu = this.nr < 0, vor = this.vor; this.vor = l;
    if (!this.raum.length) { this.raum = [new Schleife(this, 'luefter', gruppe.raum, t), new Schleife(this, 'umgebung', gruppe.draussen, t)]; this.raum[0]!.laut(0.35, t, 0.5); this.raum[1]!.laut(0.1, t, 0.5); }
    this.ruhe.gain.setTargetAtTime(l.pause ? 0 : 1, t, 0.1);
    // Bedienraum
    this.dauer('summer', 'summer', !l.pause && l.meldungen.some(m => m.art === 'stoerung' && !m.quittiert), 'melde', t, 0.7);
    for (const m of l.meldungen) if (!neu && m.nr > this.nr) { if (m.art === 'abgelehnt') this.einmal('abgelehnt', gruppe.melde, t, 0.5); else if (m.art === 'betrieb' && m.text.includes('bittet um die Erlaubnis')) this.einmal('hinweis', gruppe.melde, t, 0.8); }
    this.nr = Math.max(0, l.meldungen.at(-1)?.nr ?? 0);
    const da = anruecker(auf, l); for (const x of da) { const k = x.zug + '/' + x.signal; if (!this.gemeldet.has(k) && !neu) this.einmal('anrueck', gruppe.melde, t, 0.8, [1, 1.26, 0.84, 1.12, 0.75, 1.5, 0.94, 1.34][x.nr % 8]); }
    this.gemeldet = new Set(da.map(x => x.zug + '/' + x.signal));
    // Draußen am gewählten Bahnhof
    for (const z of l.zuege) {
      const d = z.meter?.[ort]; let s = this.zuege.get(z.nr); if (d === undefined) continue;
      if (!s) { s = new Zugstimme(this, (z.laenge ?? 0) > 60, t); this.zuege.set(z.nr, s); } s.setze(z, d, l, t);
    }
    for (const [nr, s] of this.zuege) if (l.zuege.find(z => z.nr === nr)?.meter?.[ort] === undefined) { s.ende(t); this.zuege.delete(nr); }
    for (const [id, w] of Object.entries(l.weichen)) {
      if ((auf.weichenorte[id] ?? '') !== ort) continue; const laeuft = w.rest > 0, lief = this.laeufe.has('w:' + id);
      if (vor && laeuft && !lief) this.einmal('weicheAn', gruppe.draussen, t, 0.5); if (lief && !laeuft) this.einmal('weicheEnde', gruppe.draussen, t, 0.6);
      this.dauer('w:' + id, 'weicheLauf', laeuft, 'draussen', t, 0.28);
    }
    for (const b of auf.bahnuebergaenge ?? []) {
      if ((auf.bueorte[b.id] ?? '') !== ort) continue; const u = l.bue[b.id]!, schliesst = !u.zu && u.rest > 0;
      if (vor?.bue[b.id]?.zu && !u.zu && !schliesst) this.oeffnet.set(b.id, l.zeit + b.oeffnungszeit); if (schliesst || l.zeit >= (this.oeffnet.get(b.id) ?? 0)) this.oeffnet.delete(b.id);
      this.dauer('g:' + b.id, 'glocke', schliesst, 'draussen', t, 0.3); this.dauer('s:' + b.id, 'schranke', (schliesst && u.rest < 12) || this.oeffnet.has(b.id), 'draussen', t, 0.16);
    }
  }
}

// ---------- Anschluss an das Programm ----------
const KEY = 'ton', kanal = new BroadcastChannel('stellbezirk-ton');
let werte: TonWerte = { ...GRUND, ...lies() }, werk: Klangwerk | null = null, ctx: AudioContext | null = null, auf: TonAufbau | null = null, klingelt = false, gedaempft = false;
function lies(): Partial<TonWerte> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<TonWerte>; } catch { return {}; } }
const passenderOrt = () => { const b = auf!.bahnhoefe; if (!b.some(x => x.id === werte.ort)) werte = { ...werte, ort: b.find(x => x.name === 'Rottenburg')?.id ?? b[0]?.id ?? '' }; };
function uebernimm() { werte = { ...GRUND, ...lies() }; if (auf) passenderOrt(); if (werk) werk.stelle(werte, ctx!.currentTime); }
function setze(w: Partial<TonWerte>) { werte = { ...werte, ...w }; localStorage.setItem(KEY, JSON.stringify(werte)); uebernimm(); }
addEventListener('storage', e => { if (e.key === KEY) uebernimm(); });
kanal.onmessage = e => { gedaempft = e.data === true; werk?.daempfe(gedaempft, ctx!.currentTime); };

/** Beginnt nach dem ersten Klick oder Tastendruck. Von mehreren Fenstern spielt immer nur eines. */
export function tonStart(a: TonAufbau) {
  auf = a; passenderOrt(); ctx = new AudioContext(); let gefragt = false;
  const spiele = () => { if (werk) return; werk = new Klangwerk(ctx!, auf!, werte); werk.daempfe(gedaempft, ctx!.currentTime); };
  const bereit = () => { if (ctx!.state !== 'running' || gefragt) return; gefragt = true; if (navigator.locks) void navigator.locks.request('stellbezirk-ton', () => { spiele(); return new Promise<void>(() => {}); }); else spiele(); };
  const wecke = () => { if (ctx!.state !== 'running') void ctx!.resume().then(bereit); }; ctx.onstatechange = bereit; bereit(); for (const e of ['pointerdown', 'keydown']) addEventListener(e, wecke, true);
}
export function tonLage(l: Lage) { if (!werk || ctx!.state !== 'running') return; werk.lage(l, ctx!.currentTime); werk.dauer('telefon', 'telefon', klingelt, 'melde', ctx!.currentTime); }
/** Klingelton für ankommende Anrufe. In jedem Fenster aus der Lage aufrufen, hörbar ist er nur einmal. */
export function klingeln(an: boolean) { klingelt = an; }
/** Alle Geräusche leise stellen, solange gesprochen wird. Wirkt in allen Fenstern. */
export function daempfe(an: boolean) { if (an === gedaempft) return; gedaempft = an; kanal.postMessage(an); werk?.daempfe(an, ctx!.currentTime); }

const PROBEN: [string, Klang, Gruppe, number?][] = [['Anrückmelder', 'anrueck', 'melde'], ['Nachbar meldet sich', 'hinweis', 'melde'], ['Störung', 'summer', 'melde', 2], ['Eingabe abgelehnt', 'abgelehnt', 'melde'], ['Telefon', 'telefon', 'melde', 3], ['Weiche', 'weicheLauf', 'draussen', 3], ['Bahnübergang', 'glocke', 'draussen', 4], ['Türen', 'tuerZu', 'draussen']];
/** Knopf mit Ausklappfeld für Lautstärke, Hörort und Proben. */
export function tonKnopf() {
  const e = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...k: Node[]) => { const x = document.createElement(t); Object.assign(x, o); x.append(...k); return x; };
  const feld = e('div', { className: 'tonfeld', hidden: true }), knopf = e('button', { onclick: () => { feld.hidden = !feld.hidden; } }), zeige = () => { knopf.textContent = werte.an ? 'Ton an' : 'Ton aus'; };
  const regler = (text: string, k: 'gesamt' | Gruppe) => { const i = e('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(werte[k]), oninput: () => setze({ [k]: Number(i.value) }) }); return e('label', {}, e('span', { textContent: text }), i); };
  const an = e('input', { type: 'checkbox', checked: werte.an, onchange: () => { setze({ an: an.checked }); zeige(); } });
  feld.append(e('label', {}, e('span', { textContent: 'Ton eingeschaltet' }), an), regler('Gesamt', 'gesamt'), regler('Meldetöne', 'melde'), regler('Bedienraum', 'raum'), regler('Züge und Bahnhof', 'draussen'));
  if (auf!.bahnhoefe.length > 1) { const o = e('select', { onchange: () => setze({ ort: o.value }) }, ...auf!.bahnhoefe.map(b => e('option', { value: b.id, textContent: b.name }))); o.value = werte.ort; feld.append(e('label', {}, e('span', { textContent: 'Stellwerk steht in' }), o)); }
  feld.append(e('div', { className: 'proben' }, ...PROBEN.map(([t, k, g, d]) => e('button', { textContent: t, title: 'Probe anhören', onclick: () => werk?.einmal(k, werk.gruppe[g], ctx!.currentTime, g === 'draussen' ? 0.4 : 0.7, 1, d) }))));
  addEventListener('pointerdown', x => { if (!(x.target as Element).closest('.tonhalter')) feld.hidden = true; }); zeige();
  return e('div', { className: 'tonhalter' }, knopf, feld);
}
