// Eigener Prozess für Spracherkennung und Stimmen. Läuft ohne Internet auf diesem Rechner, das Spiel stockt dabei nicht.
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

interface Ton { samples: Float32Array; sampleRate: number }
interface Sherpa {
  OfflineTts: new (o: object) => { generate(o: { text: string; sid: number; speed: number; enableExternalBuffer: boolean; generationConfig: object }): Ton };
  OfflineRecognizer: new (o: object) => { createStream(): { acceptWaveform(o: Ton): void }; decode(s: unknown): void; getResult(s: unknown): { text: string } };
}
export type Auftrag = { id: number; art: 'sprich'; text: string; stimme: number; tempo: number } | { id: number; art: 'hoere'; pcm: Int16Array } | { id: number; art: 'bereit' };
const sherpa = createRequire(import.meta.url)('sherpa-onnx-node') as Sherpa, ort = process.argv[2]!;
const ordner = readdirSync(ort), teil = (n: string) => resolve(ort, ordner.find(o => o.includes(n))!), mund = teil('supertonic-3'), ohr = teil('parakeet');
/** Zehn Stimmen in einem Modell: 0 bis 4 Frauen, 5 bis 9 Männer. Mehr Schritte klingen feiner, rechnen aber länger. */
const SCHRITTE = 10, sprecher = new sherpa.OfflineTts({ model: { supertonic: { durationPredictor: resolve(mund, 'duration_predictor.int8.onnx'), textEncoder: resolve(mund, 'text_encoder.int8.onnx'), vectorEstimator: resolve(mund, 'vector_estimator.int8.onnx'), vocoder: resolve(mund, 'vocoder.int8.onnx'), ttsJson: resolve(mund, 'tts.json'), unicodeIndexer: resolve(mund, 'unicode_indexer.bin'), voiceStyle: resolve(mund, 'voice.bin') }, numThreads: 2, provider: 'cpu' }, maxNumSentences: 1 });
const erkenner = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: resolve(ohr, 'encoder.int8.onnx'), decoder: resolve(ohr, 'decoder.int8.onnx'), joiner: resolve(ohr, 'joiner.int8.onnx') }, tokens: resolve(ohr, 'tokens.txt'), numThreads: 3, modelType: 'nemo_transducer' } });
process.on('message', (a: Auftrag) => {
  try {
    if (a.art === 'bereit') process.send!({ id: a.id });
    else if (a.art === 'sprich') { const sid = a.stimme % 10, t = sprecher.generate({ text: a.text, sid, speed: a.tempo, enableExternalBuffer: false, generationConfig: { sid, speed: a.tempo, numSteps: SCHRITTE, silenceScale: 0.2, extra: { lang: 'de' } } }); process.send!({ id: a.id, pcm: Int16Array.from(t.samples, x => Math.max(-1, Math.min(1, x)) * 32767), rate: t.sampleRate }); }
    else { const s = erkenner.createStream(); s.acceptWaveform({ samples: Float32Array.from(a.pcm, x => x / 32768), sampleRate: 16000 }); erkenner.decode(s); process.send!({ id: a.id, text: erkenner.getResult(s).text.trim() }); }
  } catch (e) { process.send!({ id: a.id, fehler: (e as Error).message }); }
});
process.on('disconnect', () => process.exit(0));
