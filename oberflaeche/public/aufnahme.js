// Reicht das Mikrofon in Stücken von 32 ms weiter.
registerProcessor('aufnahme', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(512); this.n = 0; }
  process(ein) { const x = ein[0][0]; if (x) for (const w of x) { this.b[this.n++] = w; if (this.n === 512) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; }
});
