// Stimmen im Funkklang, Freizeichen und Notrufton. Von mehreren Fenstern spricht nur eines.
import { daempfe, lautstaerke } from './ton.ts';
import type { FunkWort } from '../kern/typen.ts';

const b64 = (s: string) => { const r = atob(s), x = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) x[i] = r.charCodeAt(i); return new Int16Array(x.buffer); };
export class Funkton {
  private ctx: AudioContext | null = null; private ziel: AudioNode | null = null; private ich = false; private letztes = -1; private reihe: FunkWort[] = []; private laeuft: FunkWort | null = null; private quelle: AudioBufferSourceNode | null = null; private frei: OscillatorNode | null = null; private anruf = 0; private sperre = 0;
  private kanal = new BroadcastChannel('stellbezirk-funk'); private hole: (nr: number) => void; private systemstimme: () => boolean;
  /** Der Partner spricht gerade, das Mikrofon hört solange nicht zu. */
  spricht = false;
  constructor(hole: (nr: number) => void, systemstimme: () => boolean) {
    this.hole = hole; this.systemstimme = systemstimme; this.kanal.onmessage = e => { this.spricht = e.data === true; };
    if (navigator.locks) void navigator.locks.request('stellbezirk-funk', () => { this.ich = true; return new Promise<void>(() => {}); }); else this.ich = true;
    const wecke = () => { this.ctx ??= this.baue(); void this.ctx.resume(); }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, wecke, true);
  }
  private baue() {
    const c = new AudioContext(), hoch = c.createBiquadFilter(), tief = c.createBiquadFilter(), mitte = c.createBiquadFilter(), zerr = c.createWaveShaper(), aus = c.createGain(); hoch.type = 'highpass'; hoch.frequency.value = 320; tief.type = 'lowpass'; tief.frequency.value = 3300; mitte.type = 'peaking'; mitte.frequency.value = 1700; mitte.gain.value = 5;
    const k = new Float32Array(257); for (let i = 0; i < 257; i++) k[i] = Math.tanh((i / 128 - 1) * 2.2) / Math.tanh(2.2); zerr.curve = k; aus.gain.value = 0.8; hoch.connect(mitte).connect(zerr).connect(tief).connect(aus).connect(c.destination); this.ziel = hoch; return c;
  }
  private melde(an: boolean) { this.spricht = an; this.kanal.postMessage(an); }
  lage(g: { nr: number; phase: string; richtung: string; art: string; worte: FunkWort[] } | null) {
    daempfe(!!g); this.freizeichen(this.ich && g?.phase === 'ruft');
    const nr = g?.nr ?? 0; if (nr !== this.anruf) { const vorher = this.anruf; this.anruf = nr; this.stopp(); if (this.ich && g?.art === 'notruf') this.toene([[960, 0, 0.25], [770, 0.3, 0.25], [960, 0.6, 0.25], [770, 0.9, 0.25]]); if (this.ich && vorher && !g) this.toene([[425, 0, 0.24], [425, 0.48, 0.24], [425, 0.96, 0.24]]); }
    const neue = (g?.worte ?? []).filter(w => w.wer === 'partner'); if (this.letztes < 0) this.letztes = neue.at(-1)?.nr ?? 0;
    for (const w of neue) if (w.nr > this.letztes) { this.letztes = w.nr; if (this.ich) { this.reihe.push(w); this.weiter(); } }
  }
  private weiter() {
    if (this.laeuft) return; const w = this.reihe.shift(); if (!w) { if (this.spricht) this.melde(false); return; } this.laeuft = w; this.melde(true); clearTimeout(this.sperre);
    this.sperre = window.setTimeout(() => this.fertig(w), 30000); if (this.systemstimme()) this.vorlesen(w); else this.hole(w.nr);
  }
  private fertig(w: FunkWort) { if (this.laeuft !== w) return; clearTimeout(this.sperre); this.laeuft = null; this.quelle = null; this.weiter(); }
  /** Ohne Sprachpaket spricht die Stimme des Betriebssystems, falls es eine deutsche hat. */
  private vorlesen(w: FunkWort) {
    const st = globalThis.speechSynthesis?.getVoices().filter(v => v.lang.startsWith('de') && v.localService) ?? []; if (!st.length) { this.fertig(w); return; }
    const u = new SpeechSynthesisUtterance(w.sprich); u.lang = 'de-DE'; u.voice = st[w.stimme!.nr % st.length]!; u.rate = w.stimme!.tempo; u.pitch = Math.min(1.5, Math.max(0.6, 1 + (w.stimme!.hoehe - 1) * 4)); u.onend = u.onerror = () => this.fertig(w); speechSynthesis.speak(u);
  }
  ton(m: { nr: number; pcm?: string; rate?: number }) {
    const w = this.laeuft; if (!w || w.nr !== m.nr) return; if (!m.pcm || !this.ctx || this.ctx.state !== 'running') { this.fertig(w); return; }
    const c = this.ctx, x = b64(m.pcm), b = c.createBuffer(1, x.length, m.rate!), d = b.getChannelData(0); for (let i = 0; i < x.length; i++) d[i] = x[i]! / 32768;
    const q = this.quelle = c.createBufferSource(); q.buffer = b; q.playbackRate.value = w.stimme!.hoehe; q.connect(this.ziel!);
    q.onended = () => this.fertig(w); q.start(c.currentTime + 0.12);
  }
  private stopp() { this.reihe = []; this.laeuft = null; clearTimeout(this.sperre); const q = this.quelle; this.quelle = null; try { q?.stop(); } catch { /* lief nicht */ } if (this.ich) { globalThis.speechSynthesis?.cancel(); this.melde(false); } }
  /** Töne in Hertz, Beginn und Dauer in Sekunden, weich ein- und ausgeblendet. */
  private toene(l: [number, number, number][]) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const laut = 0.24 * lautstaerke(); if (!laut) return;
    for (const [f, ab, d] of l) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + 0.02 + ab; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(laut, t + 0.006); g.gain.setValueAtTime(laut, t + d - 0.01); g.gain.linearRampToValueAtTime(0, t + d); o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + 0.02); }
  }
  /** Hinweiston vor „nicht erreichbar“: drei ansteigende Töne wie im Telefonnetz. */
  hinweis() { this.toene([[950, 0, 0.33], [1400, 0.33, 0.33], [1800, 0.66, 0.33]]); }
  private freizeichen(an: boolean) {
    const c = this.ctx; if (!an) { this.frei?.stop(); this.frei = null; return; } if (this.frei || !c || c.state !== 'running') return;
    const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 425; g.gain.value = 0; for (let i = 0; i < 10; i++) { g.gain.setValueAtTime(0.2 * lautstaerke(), c.currentTime + i * 5); g.gain.setValueAtTime(0, c.currentTime + i * 5 + 1); } o.connect(g).connect(c.destination); o.start(); this.frei = o;
  }
}
