// Alle Geräusche werden hier berechnet. Es gibt keine Aufnahmen und damit keine fremden Rechte.
export const RATE = 32000;
type Ton = Float32Array;
const leer = (s: number): Ton => new Float32Array(Math.round(s * RATE));
const misch = (ziel: Ton, x: Ton, g = 1, ab = 0) => { const o = Math.round(ab * RATE); for (let i = 0; i < x.length && i + o < ziel.length; i++) ziel[i + o]! += x[i]! * g; return ziel; };
function pegel(x: Ton, spitze: number) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < x.length; i++) x[i]! *= spitze / m; return x; }
const huelle = (x: Ton, f: (t: number) => number) => { for (let i = 0; i < x.length; i++) x[i]! *= f(i / RATE); return x; };
/** Blendet kurz ein und aus, damit es nicht knackt. */
const weich = (x: Ton, ein = 0.004, aus = 0.01) => { const d = x.length / RATE; return huelle(x, t => Math.min(1, t / ein, (d - t) / aus)); };
/** Angeschlagenes Metall: Teiltöne mit eigener Ausklingzeit. */
function schlag(s: number, teile: [f: number, g: number, aus: number][]) { const x = leer(s); for (const [f, g, aus] of teile) for (let i = 0; i < x.length; i++) { const t = i / RATE; x[i]! += g * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / aus); } return x; }
function piep(f: number, s: number, ober = 0.25) { const x = leer(s); for (let i = 0; i < x.length; i++) { const p = 2 * Math.PI * f * i / RATE; x[i] = Math.sin(p) + ober * Math.sin(3 * p) + ober / 3 * Math.sin(5 * p); } return weich(x, 0.003, 0.008); }
const folge = (s: number, toene: [ab: number, f: number, dauer: number][], ober?: number) => { const x = leer(s); for (const [ab, f, d] of toene) misch(x, piep(f, d, ober), 1, ab); return x; };
/** Stellt alle Klänge her. Schleifen laufen nahtlos, die übrigen spielen einmal. */
export const KLAENGE = {
  stoerung: () => pegel(folge(1, [[0, 980, 0.18], [0.25, 780, 0.18], [0.5, 980, 0.18], [0.75, 780, 0.18]], 0.4), 0.5),
  anrueck: () => pegel(folge(0.55, [[0, 1000, 0.11], [0.2, 1000, 0.11], [0.4, 1000, 0.11]], 0.12), 0.5),
  erlaubnis: () => pegel(misch(schlag(1.1, [[660, 1, 0.3], [1320, 0.3, 0.16], [1985, 0.1, 0.08]]), schlag(0.9, [[880, 1, 0.32], [1760, 0.3, 0.16], [2640, 0.1, 0.08]]), 1, 0.16), 0.5),
  abgelehnt: () => pegel(folge(0.34, [[0, 330, 0.12], [0.17, 330, 0.15]], 0.5), 0.5),
  telefon: () => { const x = leer(3.2); for (let i = 0; i < 20; i++) misch(x, piep(i % 2 ? 1180 : 940, 0.05, 0.2), 1, i * 0.055); return pegel(x, 0.5); },
} satisfies Record<string, () => Ton>;
export type Klang = keyof typeof KLAENGE;
export const SCHLEIFEN: Klang[] = ['stoerung', 'telefon'];
