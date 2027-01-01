/** Sprechweise und Verstehen: Ziffern einzeln, „zwo“ statt „zwei“. Kennt das Stellwerk nicht. */
const ZIFFERN = ['null', 'eins', 'zwo', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
/** Macht aus einem angezeigten Text den gesprochenen: 22801 wird zu „zwo zwo acht null eins“, 2P3 zu „zwo P drei“. */
export const sprechform = (t: string) => t.replace(/(\d\d):(\d\d)/g, '$1 Uhr $2').replace(/\bN(?=\d)/g, 'Nordpol ').replace(/\bP(?=\d)/g, 'Paula ').replace(/(\d)N(?=\d)/g, '$1 Nordpol ').replace(/(\d)P(?=\d)/g, '$1 Paula ').replace(/(\d)A\b/g, '$1 Anton').replace(/(\d)F\b/g, '$1 Friedrich').replace(/\d/g, d => ` ${ZIFFERN[Number(d)]} `).replace(/ +/g, ' ').replace(/ ([.,?!:])/g, '$1').trim();

const EINER: Record<string, number> = { null: 0, ein: 1, eins: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, sechzehn: 16, siebzehn: 17 };
const ZEHNER: Record<string, number> = { zwanzig: 20, dreissig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
function zahlwort(w: string): number | null {
  if (w === '') return null; if (w in EINER) return EINER[w]!; if (w in ZEHNER) return ZEHNER[w]!;
  for (const [t, f] of [['tausend', 1000], ['hundert', 100]] as const) { const i = w.indexOf(t); if (i >= 0) { const a = i ? zahlwort(w.slice(0, i)) : 1, r = w.slice(i + t.length).replace(/^und/, ''), b = r ? zahlwort(r) : 0; return a === null || b === null ? null : a * f + b; } }
  const z = /^(.+)zehn$/.exec(w); if (z && z[1]! in EINER) return EINER[z[1]!]! + 10;
  const u = /^(.+?)und(.+)$/.exec(w); return u && u[1]! in EINER && u[2]! in ZEHNER ? EINER[u[1]!]! + ZEHNER[u[2]!]! : null;
}
const ROEMISCH: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' };
/** Hörfehler der Spracherkennung für „zwo“ direkt nach „Gleis“. */
const ZWO = new Set(['zu', 'zo', 'zwoh', 'zow', 'zwow', 'zot', 'zog', 'wo', 'wow', 'bow', 'so', 'zug', 'two']);

export interface Gehoert { text: string; worte: string[]; zahlen: string[]; gleise: { nr: string; rolle: 'von' | 'nach' | 'statt' | '' }[]; minuten: number | null }
/** Zerlegt Gesprochenes oder Getipptes. Einzeln gesprochene Ziffern werden zu einer Zahl verbunden. */
export function hoere(roh: string): Gehoert {
  const worte: string[] = [];
  for (const w0 of roh.toLowerCase().replaceAll('ß', 'ss').replace(/gleis(?=[a-zäöü0-9]{2,})(?!e\b|es\b|en\b|wechsel|änderung)/g, 'gleis ').replace(/([a-zäöü])(?=\d)/g, '$1 ').replace(/[^a-zäöü0-9]+/g, ' ').trim().split(' ')) {
    const vor = worte.at(-1), nachGleis = vor === 'gleis', n = w0 === 'ein' && !nachGleis ? null : zahlwort(w0);
    if (w0) worte.push(nachGleis && w0 in ROEMISCH ? ROEMISCH[w0]! : nachGleis && ZWO.has(w0) ? '2' : nachGleis && w0 === 'ins' ? '1' : n === null ? w0 : String(n));
  }
  const gleise: Gehoert['gleise'] = [], zahlen: string[] = [], ziffer = (w?: string) => !!w && /^\d+$/.test(w);
  for (let i = 0; i < worte.length; i++) {
    if (!ziffer(worte[i])) continue;
    const vor = worte[i - 1] ?? '', davor = worte[i - 2] ?? '';
    const kurz = /^(nach|von|statt|stadt|auf|in)$/.test(vor) && worte[i]!.length === 1 && !ziffer(worte[i + 1]) && !/^(minuten?|uhr)$/.test(worte[i + 1] ?? '') && gleise.length > 0;
    if (vor === 'gleis' || kurz) {
      let nr = worte[i]!; while (ziffer(worte[i + 1]) && nr.length < 3) nr += worte[++i]!;
      const r = vor === 'gleis' ? davor : vor;
      gleise.push({ nr, rolle: /^(statt|stadt|anstatt|nicht)$/.test(r) ? 'statt' : /^(von|aus)$/.test(r) ? 'von' : /^(nach|in|auf|ins|über)$/.test(r) ? 'nach' : '' }); continue;
    }
    let z = worte[i]!; while (ziffer(worte[i + 1])) z += worte[++i]!; zahlen.push(z);
  }
  const text = worte.join(' '), m = /(\d+) minuten?/.exec(text);
  return { text, worte, zahlen, gleise, minuten: m ? Number(m[1]) : /viertelstunde/.test(text) ? 15 : /eine minute/.test(text) ? 1 : null };
}
/** Zahl der Buchstaben, die sich unterscheiden. */
export function abstand(a: string, b: string): number {
  let z = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(z[j]! + 1, n[j - 1]! + 1, z[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); z = n; }
  return z[b.length]!;
}
/** Sucht die gemeinte Zugnummer. Ein einzelner Hörfehler ist erlaubt, wenn nur ein Zug passt. */
export function findeZug(zahlen: string[], bekannt: string[]): string | null {
  for (const z of zahlen) if (bekannt.includes(z)) return z;
  for (const z of zahlen) if (z.length >= 4) { const nah = bekannt.filter(b => abstand(z, b) === 1); if (nah.length === 1) return nah[0]!; }
  return null;
}
