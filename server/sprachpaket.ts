// Lädt das Sprachpaket einmalig und führt den Sprachdienst. Ohne Paket bleibt der Funk mit Textbausteinen bedienbar.
import { createHash } from 'node:crypto';
import { execFile, fork, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Auftrag } from './sprachdienst.ts';

const QUELLE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/';
/** Datei, Größe in Byte, Prüfsumme. Lizenzen stehen in der README. */
const TEILE: [string, number, string][] = [
  ['tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11', 128774318, '82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427'],
  ['asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8', 488140948, '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d'],
];
const kurzname = (t: string) => t.split('/')[1]!;
type Ergebnis = { id: number; pcm?: Int16Array; rate?: number; text?: string; fehler?: string };

export class Sprachpaket {
  zustand: 'fehlt' | 'laedt' | 'startet' | 'bereit' | 'fehler' = 'fehlt'; anteil = 0; grund = '';
  private ort: string; private dienst: ChildProcess | null = null; private offen = new Map<number, (e: Ergebnis) => void>(); private nr = 0; private abstuerze = 0;
  constructor(ort: string) { this.ort = ort; if (existsSync(resolve(ort, 'fertig')) && !this.fehlend.length) void this.starte(); }
  /** Teile, die noch zu laden sind. Ein Paket mit älteren Stimmen wird nur ergänzt. */
  private get fehlend() { return TEILE.filter(([n]) => !existsSync(resolve(this.ort, kurzname(n)))); }
  get lage() { return { zustand: this.zustand, anteil: Math.round(this.anteil * 100), grund: this.grund, mb: Math.round((this.zustand === 'bereit' || this.zustand === 'startet' ? 0 : this.fehlend.reduce((s, t) => s + t[1], 0)) / 1e6) }; }

  async lade() {
    if (this.zustand !== 'fehlt' && this.zustand !== 'fehler') return; this.zustand = 'laedt'; this.anteil = 0; this.grund = ''; let fertig = 0; const arbeit = resolve(this.ort, 'laedt'), teile = this.fehlend, gesamt = teile.reduce((s, t) => s + t[1], 0);
    try {
      rmSync(arbeit, { recursive: true, force: true }); mkdirSync(arbeit, { recursive: true });
      for (const [name, groesse, summe] of teile) {
        const kurz = kurzname(name), ziel = resolve(this.ort, kurz), datei = resolve(arbeit, kurz + '.tar.bz2');
        const a = await fetch(`${QUELLE}${name}.tar.bz2`, { signal: AbortSignal.timeout(3600_000) }); if (!a.ok || !a.body) throw new Error(`Download nicht möglich (${a.status})`);
        const pruef = createHash('sha256'), selbst = this; let n = 0;
        await pipeline(Readable.fromWeb(a.body as never), new Transform({ transform(x: Buffer, _, w) { pruef.update(x); n += x.length; selbst.anteil = (fertig + n) / gesamt; w(n > groesse ? new Error('Datei ist größer als erwartet') : null, x); } }), createWriteStream(datei));
        if (pruef.digest('hex') !== summe) throw new Error('Prüfsumme stimmt nicht');
        // Windows bringt ein eigenes tar mit, das auch bz2 entpackt.
        await promisify(execFile)(process.platform === 'win32' ? resolve(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe') : 'tar', ['-xjf', datei, '-C', arbeit], { windowsHide: true }); rmSync(datei); renameSync(resolve(arbeit, kurz), ziel);
        fertig += groesse; this.anteil = fertig / gesamt;
      }
      rmSync(arbeit, { recursive: true, force: true }); writeFileSync(resolve(this.ort, 'fertig'), '2');
      // Stimmen früherer Versionen werden nicht mehr gebraucht.
      for (const d of readdirSync(this.ort)) if (d.startsWith('vits-piper-')) rmSync(resolve(this.ort, d), { recursive: true, force: true }); await this.starte();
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
