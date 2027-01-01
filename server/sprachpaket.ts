// Lädt das Sprachpaket einmalig und führt den Sprachdienst. Ohne Paket bleibt der Funk mit Textbausteinen bedienbar.
import { createHash } from 'node:crypto';
import { execFile, fork, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Auftrag } from './sprachdienst.ts';

const QUELLE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/';
/** Datei, Größe in Byte, Prüfsumme. Lizenzen stehen in der README. */
const TEILE: [string, number, string][] = [
  ['tts-models/vits-piper-de_DE-karlsson-low-int8', 21126670, '04f57738da5d7929d46fb445c09697f8e3e2a4d6562708c6a2ac5fbec63bbfdb'],
  ['tts-models/vits-piper-de_DE-kerstin-low-int8', 21174728, 'bcd8039667940cf2efc939b844f4b33d0823096572fcc1a8caaa2faa77f3379c'],
  ['tts-models/vits-piper-de_DE-thorsten-medium-int8', 20949833, '07e240b7b9c1fc9211d5a69512f8cbe11b3286c2ed79c15c076ac6ed427fdf13'],
  ['tts-models/vits-piper-de_DE-ramona-low-int8', 21199380, 'e532ddcbb09c16a65f56441bbbbf301083d2ea5b18ce937775303942f2b7a8f4'],
  ['tts-models/vits-piper-de_DE-eva_k-x_low-int8', 13321491, '0501123c7e184571a40690e79943f4111a57b988632f7f60a9d2344fd061e2a2'],
  ['asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8', 488140948, '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d'],
];
const GESAMT = TEILE.reduce((s, t) => s + t[1], 0);
type Ergebnis = { id: number; pcm?: Int16Array; rate?: number; text?: string; fehler?: string };

export class Sprachpaket {
  zustand: 'fehlt' | 'laedt' | 'startet' | 'bereit' | 'fehler' = 'fehlt'; anteil = 0; grund = '';
  private ort: string; private dienst: ChildProcess | null = null; private offen = new Map<number, (e: Ergebnis) => void>(); private nr = 0; private abstuerze = 0;
  constructor(ort: string) { this.ort = ort; if (existsSync(resolve(ort, 'fertig'))) void this.starte(); }
  get lage() { return { zustand: this.zustand, anteil: Math.round(this.anteil * 100), grund: this.grund, mb: Math.round(GESAMT / 1e6) }; }

  async lade() {
    if (this.zustand !== 'fehlt' && this.zustand !== 'fehler') return; this.zustand = 'laedt'; this.anteil = 0; this.grund = ''; let fertig = 0; const arbeit = resolve(this.ort, 'laedt');
    try {
      rmSync(arbeit, { recursive: true, force: true }); mkdirSync(arbeit, { recursive: true });
      for (const [name, groesse, summe] of TEILE) {
        const kurz = name.split('/')[1]!, ziel = resolve(this.ort, kurz), datei = resolve(arbeit, kurz + '.tar.bz2');
        if (!existsSync(ziel)) {
          const a = await fetch(`${QUELLE}${name}.tar.bz2`, { signal: AbortSignal.timeout(3600_000) }); if (!a.ok || !a.body) throw new Error(`Download nicht möglich (${a.status})`);
          const pruef = createHash('sha256'), selbst = this; let n = 0;
          await pipeline(Readable.fromWeb(a.body as never), new Transform({ transform(x: Buffer, _, w) { pruef.update(x); n += x.length; selbst.anteil = (fertig + n) / GESAMT; w(n > groesse ? new Error('Datei ist größer als erwartet') : null, x); } }), createWriteStream(datei));
          if (pruef.digest('hex') !== summe) throw new Error('Prüfsumme stimmt nicht');
          // Windows bringt ein eigenes tar mit, das auch bz2 entpackt.
          await promisify(execFile)(process.platform === 'win32' ? resolve(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe') : 'tar', ['-xjf', datei, '-C', arbeit], { windowsHide: true }); rmSync(datei); renameSync(resolve(arbeit, kurz), ziel);
        }
        fertig += groesse; this.anteil = fertig / GESAMT;
      }
      rmSync(arbeit, { recursive: true, force: true }); writeFileSync(resolve(this.ort, 'fertig'), '1'); await this.starte();
    } catch (e) { console.error('Sprachpaket:', (e as Error).message); this.zustand = 'fehler'; this.grund = (e as Error).message; }
  }
  private async starte() {
    this.zustand = 'startet'; const hier = fileURLToPath(import.meta.url), d = fork(resolve(hier, '..', hier.endsWith('.ts') ? 'sprachdienst.ts' : 'sprachdienst.mjs'), [this.ort], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'], execArgv: ['--no-warnings'], windowsHide: true } as never); this.dienst = d; let letzte = '';
    d.stderr?.on('data', x => { letzte = String(x).trim().split('\n').at(-1) ?? ''; }); d.on('message', m => { const e = m as Ergebnis, f = this.offen.get(e.id); this.offen.delete(e.id); f?.(e); });
    const weg = () => { if (this.dienst !== d) return; this.dienst = null; for (const f of this.offen.values()) f({ id: 0, fehler: 'Sprachdienst beendet' }); this.offen.clear(); if (++this.abstuerze < 3) void this.starte(); else { this.zustand = 'fehler'; this.grund = 'Sprachdienst startet nicht'; console.error('Sprachdienst:', letzte); } };
    d.on('exit', weg); d.on('error', weg); const e = await this.frage({ art: 'bereit' }); if (!e.fehler && this.dienst === d) this.zustand = 'bereit';
  }
  private frage(a: Auftrag extends infer T ? T extends { id: number } ? Omit<T, 'id'> : never : never) {
    return new Promise<Ergebnis>(gut => { if (!this.dienst?.connected) { gut({ id: 0, fehler: 'Sprachdienst läuft nicht' }); return; } const id = ++this.nr; this.offen.set(id, gut); this.dienst.send({ ...a, id }); });
  }
  async sprich(text: string, stimme: number, tempo: number) { const e = await this.frage({ art: 'sprich', text, stimme, tempo }); return e.pcm ? { pcm: Buffer.from(e.pcm.buffer, e.pcm.byteOffset, e.pcm.byteLength).toString('base64'), rate: e.rate! } : null; }
  async hoere(pcm: Int16Array) { const e = await this.frage({ art: 'hoere', pcm }); return e.fehler ? null : e.text ?? ''; }
  ende() { const d = this.dienst; this.dienst = null; d?.disconnect(); }
}
