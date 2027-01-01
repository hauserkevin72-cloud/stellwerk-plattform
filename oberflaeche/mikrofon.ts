// Mikrofon während eines Gesprächs: erkennt Sprechpausen und gibt jeden Satz als 16-kHz-Ton weiter.
const STUECK = 512 / 16000;
/** Findet Anfang und Ende eines Satzes am Pegel. Ohne Browser prüfbar. */
export class Satzfinder {
  private vorlauf: Float32Array[] = []; private satz: Float32Array[] = []; private laut = 0; private still = 0; private grund = 0.004; spricht = false; pegel = 0;
  /** Gibt den fertigen Satz zurück, sonst null. `taste`: gedrückt (true), losgelassen (false), Freisprechen (null). */
  nimm(x: Float32Array, taste: boolean | null = null): Int16Array | null {
    let s = 0; for (const w of x) s += w * w; this.pegel = Math.sqrt(s / x.length); const laut = taste ?? this.pegel > Math.max(0.008, this.grund * 3.2);
    if (!this.spricht) { this.grund = this.pegel < this.grund ? this.grund * 0.9 + this.pegel * 0.1 : Math.min(0.03, this.grund * 1.01 + 1e-6); this.vorlauf.push(x); if (this.vorlauf.length > 12) this.vorlauf.shift(); this.laut = laut ? this.laut + 1 : 0; if (this.laut >= (taste === null ? 3 : 1)) { this.spricht = true; this.satz = this.vorlauf; this.vorlauf = []; this.still = 0; } return null; }
    this.satz.push(x); this.still = laut ? 0 : this.still + 1;
    if (this.still * STUECK < (taste === null ? 0.9 : 0.15) && this.satz.length * STUECK < 28) return null;
    const teile = this.satz; this.leere(); if (teile.length * STUECK < 0.6) return null; const aus = new Int16Array(teile.length * 512); teile.forEach((t, i) => { for (let j = 0; j < 512; j++) aus[i * 512 + j] = Math.max(-1, Math.min(1, t[j]!)) * 32767; }); return aus;
  }
  leere() { this.satz = []; this.vorlauf = []; this.laut = this.still = 0; this.spricht = false; }
}
export class Mikrofon {
  readonly finder = new Satzfinder(); stumm = false; taste: boolean | null = null; private ctx: AudioContext | null = null; private strom: MediaStream | null = null; private lauf = 0;
  get an() { return !!this.strom; }
  /** Gibt bei einem Fehler den Grund zurück. */
  async start(satz: (x: Int16Array) => void): Promise<string> {
    if (this.strom) return ''; const lauf = ++this.lauf; if (!navigator.mediaDevices) return 'Dieses Fenster darf kein Mikrofon benutzen.';
    try {
      const strom = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); if (lauf !== this.lauf) { strom.getTracks().forEach(t => t.stop()); return ''; }
      this.strom = strom; const ctx = this.ctx = new AudioContext({ sampleRate: 16000 }); await ctx.audioWorklet.addModule('./aufnahme.js'); if (this.ctx !== ctx) return '';
      const k = new AudioWorkletNode(ctx, 'aufnahme'), ruhe = ctx.createGain(); ruhe.gain.value = 0; ctx.createMediaStreamSource(strom).connect(k).connect(ruhe).connect(ctx.destination); this.finder.leere();
      k.port.onmessage = e => { if (this.stumm) { this.finder.leere(); return; } const s = this.finder.nimm(e.data as Float32Array, this.taste); if (s) satz(s); }; return '';
    } catch (e) { this.stopp(); const n = (e as Error).name; return n === 'NotAllowedError' ? 'Das Mikrofon ist nicht freigegeben.' : n === 'NotFoundError' ? 'Es ist kein Mikrofon angeschlossen.' : 'Das Mikrofon lässt sich nicht öffnen.'; }
  }
  stopp() { this.lauf++; this.strom?.getTracks().forEach(t => t.stop()); this.strom = null; void this.ctx?.close(); this.ctx = null; this.finder.leere(); }
}
