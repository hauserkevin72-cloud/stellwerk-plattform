// Bauplan eines selbst erstellten Stellwerks: das, was der Ersteller zeichnet und einträgt. `werkstatt.ts` macht daraus ein Stellwerkspaket.
// Das Gleisbild liegt auf einem Raster. Gleise laufen von Rasterpunkt zu Rasterpunkt, immer eine Spalte weiter, gerade oder schräg.
import type { Richtung } from './typen.ts';

/** Rasterpunkt „x,y“. */
export type Ort = string;
/** Gleisstück „x,y,d“ vom Punkt x,y nach x+1,y+d. */
export type Kante = string;
/** `auto` heißt: Den Namen hat das Programm vergeben. Solange nichts darauf verweist, darf es ihn neu vergeben. */
export interface PlanSignal { art: 'haupt' | 'sperr'; name: string; auto?: true }
export interface PlanStrecke { nachbar: string; kuerzel: string; laenge: number; vmax: number; erlaubnis: 'eigen' | 'nachbar' }
export interface PlanGleis { name: string; laenge?: number; vmax?: number; bahnsteig?: boolean; auto?: true }
export interface PlanWeiche { name: string; vmax?: number; auto?: true }
/** `weg` wählt bei mehreren Wegen zum selben Ziel einen anderen als den ersten. */
export interface PlanFahrstrasse { aus?: boolean; vmax?: number; ohneDweg?: boolean; weg?: number }
/** `von` und `nach` nennen das Kürzel einer Strecke, leer heißt: beginnt oder endet hier. Zeiten in Minuten ab Mitternacht. */
export interface PlanZug { nr: string; gattung: string; von: string; nach: string; gleis: string; an: number; ab: number; halt: boolean; laenge: number; vmax: number; wird?: string }
export interface Bauplan {
  format: 1; id: string; name: string; text: string; bauart: 'l90' | 'siemens'; bezirk: string; echtzeit: boolean; spalten: number; zeilen: number;
  kanten: Kante[]; signale: Record<string, PlanSignal>; strecken: Record<Ort, PlanStrecke>; weichen: Record<Ort, PlanWeiche>; gleise: Record<Kante, PlanGleis>; uebergaenge: Record<Kante, { name: string }>;
  fahrstrassen: Record<string, PlanFahrstrasse>; zuege: PlanZug[];
}

export const MAX = { spalten: 60, zeilen: 16, zuege: 600, kanten: 900 };
/** Züge vor 3:30 Uhr gehören noch zum Vortag. */
export const TAGESBEGINN = 210;
export const ort = (x: number, y: number): Ort => `${x},${y}`;
export const punkt = (o: string) => o.split(',').map(Number) as [number, number, number];
export const signalOrt = (x: number, y: number, r: Richtung) => `${x},${y},${r}`;
export const GATTUNGEN = ['RB', 'RE', 'S', 'IC', 'ICE', 'IRE', 'G', 'Lz', 'Dst'];
export const NAME = { gleis: /^[1-9]\d?$/, weiche: /^\d{1,3}$/, signal: /^[A-Z]{1,2}\d{0,3}$/, kuerzel: /^[A-Z]{2,5}\d?$/, zug: /^\d{1,6}$/, bue: /^\d{1,3}(,\d{1,3})?$/ };
export const neuerPlan = (id: string, name: string): Bauplan => ({ format: 1, id, name, text: '', bauart: 'l90', bezirk: '', echtzeit: false, spalten: 30, zeilen: 7, kanten: [], signale: {}, strecken: {}, weichen: {}, gleise: {}, uebergaenge: {}, fahrstrassen: {}, zuege: [] });
export const PLAN_ID = /^w[a-z0-9]{10,24}$/;

/** Liest einen Bauplan aus fremder Hand. Alles, was nicht genau passt, wird abgelehnt: Der Plan kann von einem anderen Ersteller kommen. */
export function liesPlan(roh: unknown): Bauplan | null {
  const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max && !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(x);
  const zahl = (x: unknown, von: number, bis: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= von && x <= bis, oder = (x: unknown, von: number, bis: number) => x === undefined || zahl(x, von, bis);
  if (!obj(roh) || roh.format !== 1 || !text(roh.id, 30) || !PLAN_ID.test(roh.id) || !text(roh.name, 50) || !roh.name.trim() || !text(roh.text, 400) || (roh.bauart !== 'l90' && roh.bauart !== 'siemens') || !text(roh.bezirk, 2) || !/^\d{0,2}$/.test(roh.bezirk) || !zahl(roh.spalten, 10, MAX.spalten) || !zahl(roh.zeilen, 2, MAX.zeilen)) return null;
  const { spalten, zeilen } = roh, innen = (x: number, y: number) => zahl(x, 0, spalten) && zahl(y, 0, zeilen);
  const istOrt = (k: string) => /^\d{1,2},\d{1,2}$/.test(k) && innen(punkt(k)[0], punkt(k)[1]), istKante = (k: unknown): k is string => { if (typeof k !== 'string' || !/^\d{1,2},\d{1,2},(-1|0|1)$/.test(k)) return false; const [x, y, d] = punkt(k); return innen(x, y) && innen(x + 1, y + d); };
  if (!Array.isArray(roh.kanten) || roh.kanten.length > MAX.kanten || !roh.kanten.every(istKante)) return null;
  /** Übernimmt nur bekannte Felder mit gültigem Inhalt. */
  const karte = <T>(x: unknown, schluessel: (k: string) => boolean, max: number, lies: (v: Record<string, unknown>) => T | null): Record<string, T> | null => { if (!obj(x)) return null; const e = Object.entries(x); if (e.length > max) return null; const r: Record<string, T> = {}; for (const [k, v] of e) { const t = schluessel(k) && obj(v) ? lies(v) : null; if (!t) return null; r[k] = t; } return r; };
  const auto = (v: Record<string, unknown>) => v.auto === true ? { auto: true as const } : {};
  const passt = (x: unknown, r: RegExp): x is string => typeof x === 'string' && (x === '' || r.test(x));
  const signale = karte<PlanSignal>(roh.signale, k => /^\d{1,2},\d{1,2},(ost|west)$/.test(k) && innen(punkt(k)[0], punkt(k)[1]), 300, v => (v.art === 'haupt' || v.art === 'sperr') && passt(v.name, NAME.signal) ? { art: v.art, name: v.name, ...auto(v) } : null);
  const strecken = karte<PlanStrecke>(roh.strecken, istOrt, 20, v => text(v.nachbar, 40) && passt(v.kuerzel, NAME.kuerzel) && zahl(v.laenge, 500, 30_000) && zahl(v.vmax, 20, 250) && (v.erlaubnis === 'eigen' || v.erlaubnis === 'nachbar') ? { nachbar: v.nachbar, kuerzel: v.kuerzel, laenge: v.laenge, vmax: v.vmax, erlaubnis: v.erlaubnis } : null);
  const weichen = karte<PlanWeiche>(roh.weichen, istOrt, 200, v => passt(v.name, NAME.weiche) && oder(v.vmax, 20, 200) ? { name: v.name, ...(v.vmax ? { vmax: v.vmax as number } : {}), ...auto(v) } : null);
  const gleise = karte<PlanGleis>(roh.gleise, istKante, 300, v => passt(v.name, NAME.gleis) && oder(v.laenge, 30, 5000) && oder(v.vmax, 20, 250) ? { name: v.name, ...(v.laenge ? { laenge: v.laenge as number } : {}), ...(v.vmax ? { vmax: v.vmax as number } : {}), ...(v.bahnsteig === true ? { bahnsteig: true } : {}), ...auto(v) } : null);
  const uebergaenge = karte<{ name: string }>(roh.uebergaenge, istKante, 20, v => typeof v.name === 'string' && NAME.bue.test(v.name) ? { name: v.name } : null);
  const fahrstrassen = karte<PlanFahrstrasse>(roh.fahrstrassen, k => /^[A-Z0-9]{1,8}[.-][A-Z0-9]{1,8}$/.test(k), 3000, v => oder(v.vmax, 10, 250) && oder(v.weg, 0, 20) ? { ...(v.aus === true ? { aus: true } : {}), ...(v.vmax ? { vmax: v.vmax as number } : {}), ...(v.ohneDweg === true ? { ohneDweg: true } : {}), ...(v.weg ? { weg: v.weg as number } : {}) } : null);
  if (!signale || !strecken || !weichen || !gleise || !uebergaenge || !fahrstrassen || !Array.isArray(roh.zuege) || roh.zuege.length > MAX.zuege) return null;
  const zuege: PlanZug[] = [];
  for (const v of roh.zuege as unknown[]) {
    if (!obj(v) || !passt(v.nr, NAME.zug) || !GATTUNGEN.includes(v.gattung as string) || !passt(v.von, NAME.kuerzel) || !passt(v.nach, NAME.kuerzel) || !passt(v.gleis, NAME.gleis) || !zahl(v.an, 0, 1439) || !zahl(v.ab, 0, 1439) || typeof v.halt !== 'boolean' || !zahl(v.laenge, 15, 800) || !zahl(v.vmax, 20, 300) || (v.wird !== undefined && !passt(v.wird, NAME.zug))) return null;
    zuege.push({ nr: v.nr, gattung: v.gattung as string, von: v.von, nach: v.nach, gleis: v.gleis, an: v.an, ab: v.ab, halt: v.halt, laenge: v.laenge, vmax: v.vmax, ...(v.wird ? { wird: v.wird as string } : {}) });
  }
  return { format: 1, id: roh.id, name: roh.name.trim(), text: roh.text, bauart: roh.bauart, bezirk: roh.bezirk, echtzeit: roh.echtzeit === true, spalten, zeilen, kanten: [...new Set(roh.kanten as string[])], signale, strecken, weichen, gleise, uebergaenge, fahrstrassen, zuege };
}

const UMLAUT: Record<string, string> = { Ä: 'AE', Ö: 'OE', Ü: 'UE', ß: 'SS' };
/** Freies Kürzel für einen Nachbarn, zum Beispiel ALT für Altfeld. */
export function kuerzelFuer(name: string, belegt: string[]): string {
  const b = name.toUpperCase().replace(/[ÄÖÜß]/g, c => UMLAUT[c]!).replace(/[^A-Z]/g, '').slice(0, 3).padEnd(2, 'X'); if (!belegt.includes(b)) return b;
  for (let i = 2; i < 10; i++) if (!belegt.includes(b + i)) return b + i; return b + '0';
}

export interface Vorlage { links: string; rechts: string; gleise: number; zweigleisig: boolean }
/** Zeichnet einen fertigen Bahnhof, den man nur noch anpassen muss. Ohne Nachbarn rechts enden die Gleise am Prellbock. */
export function zeichneVorlage(p: Bauplan, v: Vorlage) {
  const n = Math.max(1, Math.min(8, v.gleise)), haupt = v.zweigleisig ? 2 : 1, neben = Math.max(0, n - haupt), unten = Math.ceil(neben / 2), oben = neben - unten, kopf = !v.rechts.trim();
  const y0 = oben + 1, y1 = y0 + haupt - 1, kanten = new Set<Kante>(), gerade = (y: number, a: number, b: number) => { for (let x = a; x < b; x++) kanten.add(`${x},${y},0`); };
  // Platz im Weichenbereich: Überleitstellen nur bei zwei Streckengleisen, danach die Abzweige nach unten und oben.
  const ab = 7 + (v.zweigleisig ? 4 : 0), kopfende = ab + Math.max(unten, oben + 2, 1), mitte = kopfende + 8, breite = kopf ? mitte : mitte + (kopfende - 1);
  p.spalten = Math.max(20, breite); p.zeilen = y1 + unten + 1; p.kanten = []; p.signale = {}; p.strecken = {}; p.weichen = {}; p.gleise = {}; p.uebergaenge = {}; p.fahrstrassen = {}; p.zuege = [];
  const spiegel = (k: Kante): Kante => { const [x, y, d] = punkt(k); return `${breite - x - 1},${y + d},${-d}`; };
  for (let y = y0; y <= y1; y++) gerade(y, 0, breite);
  const links = new Set<Kante>(); if (v.zweigleisig) { links.add(`7,${y0},1`); links.add(`9,${y1},-1`); }
  for (let i = 0; i < unten; i++) links.add(`${ab + i},${y1 + i},1`);
  for (let i = 0; i < oben; i++) links.add(`${ab + 2 + i},${y0 - i},-1`);
  for (const k of links) { kanten.add(k); if (!kopf) kanten.add(spiegel(k)); }
  for (let i = 1; i <= unten; i++) gerade(y1 + i, ab + i, kopf ? breite : breite - ab - i);
  for (let i = 1; i <= oben; i++) gerade(y0 - i, ab + 2 + i, kopf ? breite : breite - ab - 2 - i);
  p.kanten = [...kanten]; const kz: string[] = [];
  const strecke = (x: number, y: number, nachbar: string, erlaubnis: 'eigen' | 'nachbar') => { const k = kuerzelFuer(nachbar, kz); kz.push(k); p.strecken[ort(x, y)] = { nachbar, kuerzel: k, laenge: 3000, vmax: 120, erlaubnis }; };
  // Auf zwei Gleisen wird rechts gefahren: nach rechts auf dem unteren, nach links auf dem oberen Gleis.
  const l = v.links.trim() || 'Nachbar'; strecke(0, y0, l, v.zweigleisig ? 'eigen' : 'nachbar'); if (v.zweigleisig) strecke(0, y1, l, 'nachbar');
  if (!kopf) { if (v.zweigleisig) strecke(breite, y0, v.rechts.trim(), 'nachbar'); strecke(breite, y1, v.rechts.trim(), 'eigen'); }
  for (let y = y0 - oben; y <= y1 + unten; y++) p.gleise[`${kopfende + 4},${y},0`] = { name: '', ...(y < y1 + unten || n < 3 ? { bahnsteig: true } : {}) };
}
