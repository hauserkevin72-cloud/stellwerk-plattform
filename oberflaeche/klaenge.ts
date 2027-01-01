// Alle Geräusche werden hier berechnet. Es gibt keine Aufnahmen und damit keine fremden Rechte.
export const RATE = 32000;
type Ton = Float32Array;
const leer = (s: number): Ton => new Float32Array(Math.round(s * RATE));
/** Fester Zufall: jedes Programm erzeugt dieselben Klänge. */
function zufall(n: number) { return () => { n = n + 0x6d2b79f5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function rauschen(s: number, keim: number): Ton { const z = zufall(keim), x = leer(s); for (let i = 0; i < x.length; i++) x[i] = z() * 2 - 1; return x; }
type Art = 'tief' | 'hoch' | 'band';
/** Filter zweiter Ordnung. `rund` rechnet zwei Durchläufe, damit Anfang und Ende einer Schleife zusammenpassen. */
function filter(x: Ton, art: Art, f: number, q = 0.7, rund = false): Ton {
  const w = 2 * Math.PI * f / RATE, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a;
  const [b0, b1, b2] = (art === 'tief' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : art === 'hoch' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [a, 0, -a]).map(v => v / n) as [number, number, number], a1 = -2 * c / n, a2 = (1 - a) / n;
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let d = rund ? 0 : 1; d < 2; d++) for (let i = 0; i < x.length; i++) { const v = x[i]!, r = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = r; y[i] = r; }
  return y;
}
const misch = (ziel: Ton, x: Ton, g = 1, ab = 0) => { const o = Math.round(ab * RATE); for (let i = 0; i < x.length && i + o < ziel.length; i++) ziel[i + o]! += x[i]! * g; return ziel; };
function pegel(x: Ton, spitze: number) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < x.length; i++) x[i]! *= spitze / m; return x; }
const huelle = (x: Ton, f: (t: number) => number) => { for (let i = 0; i < x.length; i++) x[i]! *= f(i / RATE); return x; };
/** Blendet kurz ein und aus, damit es nicht knackt. */
const weich = (x: Ton, ein = 0.004, aus = 0.01) => { const d = x.length / RATE; return huelle(x, t => Math.min(1, t / ein, (d - t) / aus)); };
/** Angeschlagenes Metall: Teiltöne mit eigener Ausklingzeit. */
function schlag(s: number, teile: [f: number, g: number, aus: number][]) { const x = leer(s); for (const [f, g, aus] of teile) for (let i = 0; i < x.length; i++) { const t = i / RATE; x[i]! += g * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / aus); } return x; }
function piep(f: number, s: number, ober = 0.25) { const x = leer(s); for (let i = 0; i < x.length; i++) { const p = 2 * Math.PI * f * i / RATE; x[i] = Math.sin(p) + ober * Math.sin(3 * p) + ober / 3 * Math.sin(5 * p); } return weich(x, 0.003, 0.008); }
const folge = (s: number, toene: [ab: number, f: number, dauer: number][], ober?: number) => { const x = leer(s); for (const [ab, f, d] of toene) misch(x, piep(f, d, ober), 1, ab); return x; };
/** Rosa gefärbtes Rauschen als Schleife, aus breiten Bändern zusammengesetzt. */
function band(s: number, keim: number, teile: [f: number, q: number, g: number][]) { const r = rauschen(s, keim), x = leer(s); for (const [f, q, g] of teile) misch(x, filter(r, 'band', f, q, true), g); return x; }

/** Sechszylinder-Diesel bei fester Drehzahl: einzelne Zündungen regen Auspuff, Motorblock und Ventile an. */
function diesel(drehzahl: number, last: number, keim: number): Ton {
  const umlaeufe = 40, s = umlaeufe * 60 / drehzahl, z = zufall(keim), tief = leer(s), hart = leer(s), n = tief.length, r = rauschen(s, keim + 1);
  const zylinder = Array.from({ length: 6 }, () => 0.75 + 0.5 * z()), zuendungen = umlaeufe * 3;
  for (let k = 0; k < zuendungen; k++) {
    const ab = Math.floor((k + 0.06 * (z() - 0.5)) * n / zuendungen) + n, g = zylinder[k % 6]! * (0.9 + 0.2 * z()), lang = Math.floor(RATE * 0.012);
    for (let i = 0; i < lang; i++) { const t = i / lang, j = (ab + i) % n; tief[j]! += g * Math.sin(Math.PI * t) * (1 - t); hart[j]! += g * r[j]! * Math.exp(-t * 7); }
  }
  const x = leer(s);
  misch(x, filter(filter(tief, 'hoch', 28, 0.7, true), 'tief', 240 + 160 * last, 0.8, true), 1);
  for (const [f, q, g] of [[95, 3, 0.9], [170, 3, 0.5], [310, 3, 0.35]] as const) misch(x, filter(tief, 'band', f, q, true), g);
  for (const [f, q, g] of [[780, 1.6, 0.5], [1650, 1.8, 0.4], [3100, 2, 0.16]] as const) misch(x, filter(hart, 'band', f, q, true), g);
  misch(x, band(s, keim + 2, [[420, 0.8, 0.1], [1100, 0.8, 0.07]]), 0.5 + last);
  return pegel(x, 0.8);
}

/** Stellt alle Klänge her. Schleifen laufen nahtlos, die übrigen spielen einmal. */
export const KLAENGE = {
  // Bedienraum
  summer: () => pegel(folge(1, [[0, 980, 0.18], [0.25, 780, 0.18], [0.5, 980, 0.18], [0.75, 780, 0.18]], 0.4), 0.5),
  anrueck: () => pegel(folge(0.55, [[0, 1000, 0.11], [0.2, 1000, 0.11], [0.4, 1000, 0.11]], 0.12), 0.5),
  hinweis: () => pegel(misch(schlag(1.1, [[660, 1, 0.3], [1320, 0.3, 0.16], [1985, 0.1, 0.08]]), schlag(0.9, [[880, 1, 0.32], [1760, 0.3, 0.16], [2640, 0.1, 0.08]]), 1, 0.16), 0.5),
  abgelehnt: () => pegel(folge(0.34, [[0, 330, 0.12], [0.17, 330, 0.15]], 0.5), 0.5),
  telefon: () => { const x = leer(3.2); for (let i = 0; i < 20; i++) misch(x, piep(i % 2 ? 1180 : 940, 0.05, 0.2), 1, i * 0.055); return pegel(filter(x, 'tief', 5000), 0.5); },
  luefter: () => { const s = 8, x = band(s, 11, [[110, 0.7, 1], [260, 0.7, 0.9], [620, 0.7, 0.55], [1700, 0.6, 0.25]]); for (let i = 0; i < x.length; i++) { const t = i / RATE, p = 2 * Math.PI * t; x[i]! += 0.03 * Math.sin(p * 100) + 0.018 * Math.sin(p * 233) + 0.012 * Math.sin(p * 236.5); } return pegel(x, 0.5); },
  // Draußen
  umgebung: () => { const s = 12, x = band(s, 21, [[90, 0.6, 1], [240, 0.6, 0.6], [700, 0.6, 0.2]]); return pegel(huelle(x, t => 0.7 + 0.2 * Math.sin(2 * Math.PI * t / s) + 0.1 * Math.sin(6 * Math.PI * t / s + 1)), 0.5); },
  motorLeer: () => diesel(700, 0, 31), motorMitte: () => diesel(1250, 0.6, 31), motorHoch: () => diesel(1850, 1, 31),
  rollen: () => { const s = 6, x = band(s, 41, [[130, 0.8, 1], [420, 0.9, 0.9], [850, 1.1, 1], [1500, 1.2, 0.6], [3200, 1, 0.18]]); return pegel(huelle(x, t => 1 + 0.12 * Math.sin(2 * Math.PI * 8 * t) + 0.08 * Math.sin(2 * Math.PI * 9.5 * t)), 0.7); },
  bremse: () => { const s = 4, x = band(s, 51, [[900, 1, 0.5], [2300, 2, 0.5], [4200, 2, 0.25]]); for (let i = 0; i < x.length; i++) { const t = i / RATE, w = 2 * Math.PI * t, a = 0.5 + 0.5 * Math.sin(w * 0.75), b = 0.5 + 0.5 * Math.sin(w * 1.25 + 2); x[i]! += 0.05 * a * Math.sin(w * 2150 + 3 * Math.sin(w * 5)) + 0.035 * b * Math.sin(w * 3420 + 2 * Math.sin(w * 7)); } return pegel(x, 0.5); },
  loesen: () => pegel(huelle(filter(rauschen(1.4, 61), 'band', 3200, 0.6), t => Math.min(1, t / 0.02) * Math.exp(-t / 0.35)), 0.5),
  tuerAuf: () => { const x = leer(2.4); misch(x, schlag(0.15, [[210, 1, 0.03], [540, 0.5, 0.02]]), 0.8); misch(x, huelle(filter(rauschen(1.5, 71), 'band', 1100, 0.7), t => Math.sin(Math.PI * Math.min(1, t / 1.5))), 0.5, 0.15); misch(x, schlag(0.3, [[120, 1, 0.06], [330, 0.5, 0.03]]), 1, 1.7); return pegel(x, 0.6); },
  tuerZu: () => { const x = leer(4.6); for (let i = 0; i < 8; i++) misch(x, piep(1900, 0.12, 0.05), 0.35, i * 0.25); misch(x, huelle(filter(rauschen(1.8, 72), 'band', 1000, 0.7), t => Math.sin(Math.PI * Math.min(1, t / 1.8))), 0.5, 2); misch(x, schlag(0.4, [[95, 1.3, 0.08], [260, 0.7, 0.04], [710, 0.3, 0.02]]), 1, 3.8); return pegel(x, 0.6); },
  weicheAn: () => { const x = schlag(0.5, [[180, 1, 0.05], [620, 0.6, 0.03], [1480, 0.35, 0.02]]); misch(x, filter(rauschen(0.08, 81), 'band', 1900, 0.8), 0.5); misch(x, schlag(0.3, [[240, 0.6, 0.04], [930, 0.4, 0.02]]), 1, 0.14); return pegel(weich(x, 0.001, 0.05), 0.7); },
  weicheLauf: () => { const s = 2, x = band(s, 82, [[520, 1.2, 0.7], [1300, 1.4, 0.5], [2600, 1.5, 0.3]]); for (let i = 0; i < x.length; i++) { const t = i / RATE, w = 2 * Math.PI * t; x[i] = x[i]! * (0.6 + 0.4 * Math.abs(Math.sin(w * 11.5))) + 0.05 * Math.sin(w * 100) + 0.06 * Math.sin(w * 287) + 0.05 * Math.sin(w * 574 + 0.6 * Math.sin(w * 23)) + 0.025 * Math.sin(w * 1148); } return pegel(x, 0.5); },
  weicheEnde: () => { const x = schlag(0.8, [[85, 1, 0.09], [215, 0.9, 0.07], [560, 0.6, 0.05], [1240, 0.35, 0.05], [2310, 0.15, 0.03]]); misch(x, filter(rauschen(0.12, 83), 'band', 1500, 0.7), 0.6); misch(x, schlag(0.4, [[320, 0.6, 0.03], [980, 0.4, 0.03]]), 1, 0.19); return pegel(weich(x, 0.001, 0.05), 0.8); },
  glocke: () => { const a = [[830, 1, 0.32], [1655, 0.55, 0.22], [2240, 0.45, 0.16], [3390, 0.25, 0.08], [4470, 0.12, 0.04]] as [number, number, number][], x = leer(1.2), n = x.length; for (const ab of [0, 0.6]) { const y = schlag(1.2, a); for (let i = 0; i < n; i++) x[(i + Math.round(ab * RATE)) % n]! += y[i]!; } return pegel(x, 0.6); },
  schranke: () => { const s = 2, x = band(s, 91, [[300, 1.5, 0.5], [900, 1.5, 0.3]]); for (let i = 0; i < x.length; i++) { const w = 2 * Math.PI * i / RATE; x[i]! += 0.09 * Math.sin(w * 148) + 0.06 * Math.sin(w * 296 + 0.5 * Math.sin(w * 12)) + 0.03 * Math.sin(w * 745); } return pegel(x, 0.5); },
} satisfies Record<string, () => Ton>;
export type Klang = keyof typeof KLAENGE;
export const SCHLEIFEN: Klang[] = ['summer', 'luefter', 'umgebung', 'motorLeer', 'motorMitte', 'motorHoch', 'rollen', 'bremse', 'weicheLauf', 'glocke', 'schranke', 'telefon'];
