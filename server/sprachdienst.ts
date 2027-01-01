// Eigener Prozess für Spracherkennung und Stimmen. Läuft ohne Internet auf diesem Rechner, das Spiel stockt dabei nicht.
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

interface Ton { samples: Float32Array; sampleRate: number }
interface Sherpa {
  OfflineTts: new (o: object) => { generate(o: { text: string; sid: number; speed: number; enableExternalBuffer: boolean }): Ton };
  OfflineRecognizer: new (o: object) => { createStream(): { acceptWaveform(o: Ton): void }; decode(s: unknown): void; getResult(s: unknown): { text: string } };
}
export type Auftrag = { id: number; art: 'sprich'; text: string; stimme: number; tempo: number } | { id: number; art: 'hoere'; pcm: Int16Array } | { id: number; art: 'bereit' };
const sherpa = createRequire(import.meta.url)('sherpa-onnx-node') as Sherpa, ort = process.argv[2]!;
const ordner = readdirSync(ort), stimmen = ['karlsson', 'kerstin', 'thorsten', 'ramona', 'eva_k'].map(n => resolve(ort, ordner.find(o => o.includes(`-${n}-`))!)), ohr = resolve(ort, ordner.find(o => o.includes('parakeet'))!);
const geladen = new Map<number, InstanceType<Sherpa['OfflineTts']>>();
function stimme(n: number) {
  let t = geladen.get(n); if (!t) { const d = stimmen[n]!, f = readdirSync(d).find(x => x.endsWith('.onnx'))!; t = new sherpa.OfflineTts({ model: { vits: { model: resolve(d, f), tokens: resolve(d, 'tokens.txt'), dataDir: resolve(d, 'espeak-ng-data') }, numThreads: 2, provider: 'cpu' }, maxNumSentences: 1 }); geladen.set(n, t); }
  return t;
}
const erkenner = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: resolve(ohr, 'encoder.int8.onnx'), decoder: resolve(ohr, 'decoder.int8.onnx'), joiner: resolve(ohr, 'joiner.int8.onnx') }, tokens: resolve(ohr, 'tokens.txt'), numThreads: 3, modelType: 'nemo_transducer' } });
process.on('message', (a: Auftrag) => {
  try {
    if (a.art === 'bereit') process.send!({ id: a.id });
    else if (a.art === 'sprich') { const t = stimme(a.stimme % stimmen.length).generate({ text: a.text, sid: 0, speed: a.tempo, enableExternalBuffer: false }); process.send!({ id: a.id, pcm: Int16Array.from(t.samples, x => Math.max(-1, Math.min(1, x)) * 32767), rate: t.sampleRate }); }
    else { const s = erkenner.createStream(); s.acceptWaveform({ samples: Float32Array.from(a.pcm, x => x / 32768), sampleRate: 16000 }); erkenner.decode(s); process.send!({ id: a.id, text: erkenner.getResult(s).text.trim() }); }
  } catch (e) { process.send!({ id: a.id, fehler: (e as Error).message }); }
});
process.on('disconnect', () => process.exit(0));
