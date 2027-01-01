// Grafische Anwendungen von LeiDis: Zeit-Weg-Linien, Knotengrafik, Bahnhofsgrafik, Streckenspiegel, Netzübersicht.
// Aufbau nach den Abbildungen im Bedienerhandbuch LeiDis-NK Basisversion (20.11.2023), Farben der Züge nach dem Foto eines LeiDis-N-Arbeitsplatzes
// (München – Rosenheim): Reisezüge rosarot, Güterzüge blau, der gemeldete Teil des Zuglaufs jeweils fast weiß. Selbst gezeichnet.
import type { Ansicht, Lupenbild, Punkt, Richtung } from '../../kern/typen.ts';
import { deltaMin } from '../../kern/leidis.ts';
import type { LeidisBild, LeidisMeldung, LeidisZug } from '../../kern/leidis.ts';
import type { Lage } from '../gleisbild.ts';

export const FARBE = { reise: '#ff4d80', reiseIst: '#ffdfe9', gueter: '#4a94ff', gueterIst: '#d3e6ff', sonstige: '#54c788', sonstigeIst: '#d5f5e3', delta: '#12a594', spaet: '#0a5ae6', schwelle: '#f08000', jetzt: '#00e600', jetztLinie: '#009d00', raster: '#b4b4b4', gitter: '#808080', schwach: '#4a4a4a', titel: '#ffff00', kopf: '#00c000', gleis: '#969696', fahrstrasse: '#00c000', sperre: '#ff3030', marke: '#ffffff' };
/** Einstellungen eines Fensters. Alles ist einfache Daten, damit ein Fenster mit ihnen neu geöffnet werden kann. Zeiten in Minuten. */
export interface Einstellung {
  rueck: number; vor: number; schwelle: number; min: number | null; max: number | null; schrift: number; hinterlegt: boolean; bild: number; stellen: string[];
  reise: boolean; gueter: boolean; sonstige: boolean; durch: boolean; sperren: boolean; strich: boolean; soll: boolean; suche: string; versatz: number; zoom: number; x: number; y: number; ebenen: string[]; gleise: boolean;
}
export interface Daten { b: LeidisBild; l: Lage; e: Einstellung; name: string; ansicht: Ansicht | Lupenbild; signale: { id: string; richtung: Richtung }[] }
export type Treffer = { x: number; y: number; b: number; h: number; zug: string };

export const uhr = (s: number, sek = false) => [s / 3600 % 24, s / 60 % 60, ...(sek ? [s % 60] : [])].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
export const zeitVon = (m: LeidisMeldung) => m.ist ?? m.prog;
export const zugart = (z: LeidisZug) => /^(G|K[A-Z]|X|DG|EZ|TEC)/.test(z.gattung) ? 'gueter' : /^(RB|RE|IRE|MEX|S|IC|ICE|EC|IR|D|N)/.test(z.gattung) ? 'reise' : 'sonstige';
/** Ohne Haken bei den Zugarten werden alle Züge gezeigt. */
export const gewaehlt = (z: LeidisZug, e: Einstellung) => (!e.reise && !e.gueter && !e.sonstige) || e[zugart(z)];
const deltaText = (z: LeidisZug, d = z.delta) => (d === undefined ? '' : String(d) + (z.verspaetungen.some(v => !v.code) ? '*' : ''));
const deltaFarbe = (d: number | undefined, e: Einstellung) => (d === undefined || d <= 0 ? FARBE.delta : d > e.schwelle ? FARBE.schwelle : FARBE.spaet);

/** Zeichenfläche in Bildpunkten des Fensters, mit Zugnummernfeldern und deren Treffern. */
export class Flaeche {
  readonly canvas = document.createElement('canvas'); readonly c = this.canvas.getContext('2d')!; b = 0; h = 0; treffer: Treffer[] = []; g = 11;
  beginne(d: Daten, titel: string) {
    const r = devicePixelRatio || 1; this.b = this.canvas.clientWidth; this.h = this.canvas.clientHeight; this.g = d.e.schrift; this.treffer = []; if (!this.b || !this.h) return false;
    if (this.canvas.width !== Math.round(this.b * r) || this.canvas.height !== Math.round(this.h * r)) { this.canvas.width = Math.round(this.b * r); this.canvas.height = Math.round(this.h * r); }
    this.c.setTransform(r, 0, 0, r, 0, 0); this.c.fillStyle = '#000'; this.c.fillRect(0, 0, this.b, this.h);
    this.text(d.name, 4, this.g, FARBE.kopf, 'left'); this.text(titel, this.b / 2, this.g, FARBE.titel, 'center', true); this.text(`${d.b.tag ? d.b.tag.split('-').reverse().join('.') + ' ' : ''}${uhr(d.l.zeit)}`, this.b - 4, this.g, FARBE.kopf, 'right'); return true;
  }
  schrift(fett = false, g = this.g) { this.c.font = `${fett ? 'bold ' : ''}${g}px "Liberation Sans", Arial, sans-serif`; }
  text(t: string, x: number, y: number, farbe: string, lage: CanvasTextAlign = 'left', fett = false, g = this.g) { this.schrift(fett, g); this.c.fillStyle = farbe; this.c.textAlign = lage; this.c.textBaseline = 'middle'; this.c.fillText(t, x, y); }
  linie(p: Punkt[], farbe: string, breite = 1, muster: number[] = []) { const c = this.c; if (p.length < 2) return; c.strokeStyle = farbe; c.lineWidth = breite; c.lineJoin = 'round'; c.setLineDash(muster); c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); c.setLineDash([]); }
  kasten(x: number, y: number, b: number, h: number, farbe: string) { this.c.fillStyle = farbe; this.c.fillRect(x, y, b, h); }
  private feldbreite(z: LeidisZug, delta?: number) { this.schrift(); const t = deltaText(z, delta); return [this.c.measureText(z.nr).width + 8, t ? this.c.measureText(t).width + 6 : 0] as const; }
  /** Zugnummer mit Delta-t. `lage` sagt, welche Kante bei `x` liegt. Gibt das belegte Feld zurück. */
  zugfeld(z: LeidisZug, x: number, y: number, lage: 'links' | 'rechts' | 'mitte', e: Einstellung, ist = false, delta = z.delta) {
    const [n, d] = this.feldbreite(z, delta), h = this.g + 3, b = n + d, x0 = Math.round(Math.max(0, Math.min(this.b - b, lage === 'links' ? x : lage === 'rechts' ? x - b : x - b / 2))), y0 = Math.round(y - h / 2), f = this.farbe(z, ist), da = e.suche !== '' && z.nr.includes(e.suche);
    this.kasten(x0, y0, n, h, e.hinterlegt ? f : '#000'); this.text(z.nr, x0 + n / 2, y0 + h / 2 + 0.5, e.hinterlegt ? '#000' : f, 'center'); if (d) this.deltafeld(z, x0 + n + d / 2, y, e, delta);
    if (da) { this.c.strokeStyle = FARBE.marke; this.c.lineWidth = 2; this.c.strokeRect(x0 - 1, y0 - 1, b + 2, h + 2); }
    const t = { x: x0, y: y0, b, h, zug: z.nr }; this.treffer.push(t); return t;
  }
  deltafeld(z: LeidisZug, x: number, y: number, e: Einstellung, delta = z.delta) { const t = deltaText(z, delta); if (!t) return; this.schrift(); const b = this.c.measureText(t).width + 6, h = this.g + 3; this.kasten(Math.round(x - b / 2), Math.round(y - h / 2), b, h, deltaFarbe(delta, e)); this.text(t, x, y + 0.5, '#fff', 'center', true); }
  /** Mit `ist` die helle Farbe für den schon gemeldeten Teil des Zuglaufs. */
  farbe(z: LeidisZug, ist = false) { return FARBE[`${zugart(z)}${ist ? 'Ist' : ''}`]; }
  /** Verspätete Züge bekommen auf Wunsch einen dickeren Strich. */
  strich(z: LeidisZug, e: Einstellung) { return (e.strich && (z.delta ?? 0) > e.schwelle ? 4 : (z.delta ?? 0) > 0 && e.strich ? 3 : 2) + (e.suche && z.nr.includes(e.suche) ? 2 : 0); }
}

/** Bildausschnitte der Zeit-Weg-Linien: die ganze Strecke, dann die Abschnitte zwischen größeren Bahnhöfen. */
export function zwlBilder(b: LeidisBild) {
  // Bei mehr als zwei Richtungen nennt das Stellwerk jeden Streckenverlauf selbst, mit eigenen Kilometern.
  if (b.verlaeufe) return b.verlaeufe.map(v => ({ name: v.name, strecke: v.strecke, stellen: v.stellen.map(q => ({ ...b.stellen.find(x => x.id === q.id)!, km: q.km })) }));
  const s = b.stellen, n = s.length, k = s.findIndex(x => x.gleise.length > 2), g = (von: number, bis: number) => ({ name: `${s[von]!.name} – ${s[bis]!.name}`, strecke: b.nummer, stellen: s.slice(von, bis + 1) });
  return k > 1 && k < n - 2 ? [g(0, n - 1), g(0, k), g(k, n - 1)] : [g(0, n - 1)];
}

export function zeichneZwl(f: Flaeche, d: Daten) {
  const { b, l, e } = d, bilder = zwlBilder(b), bild = bilder[e.bild % bilder.length]!, name = `01A0${e.bild % bilder.length + 1} / ${bild.name}`; if (!f.beginne(d, name)) return;
  const st = bild.stellen, h = f.g + 3, links = 92, rechts = f.b - 92, oben = 3 * h + 24, unten = f.h - 2.6 * h - 6, km0 = st[0]!.km, km1 = st.at(-1)!.km, jetzt = l.zeit;
  const t0 = jetzt - (e.rueck - e.versatz) * 60, t1 = jetzt + (e.vor + e.versatz) * 60, X = (km: number) => links + 8 + (km - km0) / (km1 - km0) * (rechts - links - 16), Y = (t: number) => oben + (t - t0) / (t1 - t0) * (unten - oben), c = f.c, ort = new Map(st.map(s => [s.id, X(s.km)]));
  // Pfeile: in den oberen Reihen stehen die Züge nach links, in den unteren die nach rechts.
  for (const [i, r] of [-1, 1].entries()) for (const x0 of [12, f.b - 46]) for (const y of [h * 2 + 4 + i * (h + 3), unten + h * 1.2 + i * (h - 2)]) { const a = r < 0 ? x0 : x0 + 34; f.linie([[x0, y], [x0 + 34, y]], FARBE.raster); f.linie([[a - r * 9, y - 3], [a, y], [a - r * 9, y + 3], [a - r * 9, y - 3]], FARBE.raster); }
  // Raster
  const schritt = [1, 2, 5, 10, 20, 30, 60].find(s => (unten - oben) / ((t1 - t0) / 60 / s) > 52) ?? 60;
  for (let t = Math.ceil(t0 / 60) * 60; t <= t1; t += 60) {
    const y = Y(t), m = t / 60; if (m % schritt === 0) { f.linie([[links, y], [rechts, y]], FARBE.raster); for (const seite of ['left', 'right'] as const) f.text(uhr(t), seite === 'left' ? 4 : f.b - 4, y, m % 60 === 0 ? FARBE.jetzt : '#b4b4b4', seite, m % 60 === 0); }
    else if ((unten - oben) / ((t1 - t0) / 60) > 2.5) { const w = m % 5 === 0 ? 14 : 8; f.linie([[links, y], [links + w, y]], FARBE.raster); f.linie([[rechts, y], [rechts - w, y]], FARBE.raster); }
  }
  f.linie([[links, unten], [links, oben], [rechts, oben], [rechts, unten], [links, unten]], FARBE.raster, 2);
  // Streckenband mit Kilometerstrichen, darunter die Betriebsstellen.
  const band = unten + h * 0.8; for (const y of [band, band + 3]) f.linie([[X(km0), y], [X(km1), y]], FARBE.raster); for (let km = Math.ceil(km0); km <= km1; km++) f.linie([[X(km), band - 3], [X(km), band]], FARBE.raster);
  for (const s of st) { const x = ort.get(s.id)!, bf = s.bahnhof !== undefined || s.strecke !== undefined; f.linie([[x, oben], [x, unten]], FARBE.raster, bf ? 2 : 1, bf ? [] : [2, 5]); f.linie([[x, band - 6], [x, band + 3]], FARBE.raster); f.text(s.id, x, band + h * 0.9, '#d0d0d0', 'center'); }
  c.save(); c.beginPath(); c.rect(links, oben, rechts - links, unten - oben); c.clip();
  // Streckenband: Sperrungen ab jetzt, denn ihr Ende ist offen.
  if (e.sperren) for (const s of b.sperren) { const a = ort.get(s.von), z = ort.get(s.bis); if (a === undefined || z === undefined) continue; const x0 = s.von === s.bis ? a - 4 : a, x1 = s.von === s.bis ? a + 4 : z, y0 = Math.max(oben, Y(jetzt)); c.fillStyle = 'rgba(255,48,48,.16)'; c.fillRect(x0, y0, x1 - x0, unten - y0); for (let y = y0 - (x1 - x0); y < unten; y += 14) f.linie([[x0, y + (x1 - x0) * 0.5], [x1, y]], 'rgba(255,48,48,.35)'); f.text(`gesperrt ${s.element}`, (x0 + x1) / 2, y0 + h, FARBE.sperre, 'center'); }
  const felder: { z: LeidisZug; x: number; y: number; lage: 'links' | 'rechts' | 'mitte'; oben: boolean; ist: boolean; delta: number | undefined }[] = [], enden: { z: LeidisZug; x: number; y: number; delta: number }[] = [];
  for (const z of b.zuege) {
    if (!gewaehlt(z, e)) continue; const punkte = z.meldungen.filter(m => ort.has(m.bst)).map(m => ({ x: ort.get(m.bst)!, t: zeitVon(m), soll: m.soll, ist: m.ist !== undefined })).flatMap((p, i, a) => { const q = z.meldungen.filter(m => ort.has(m.bst))[i]!; return q.bis ? [p, { ...p, t: q.bis }] : [a[i]!]; }), da = punkte.filter(p => p.t !== undefined) as { x: number; t: number; ist: boolean; soll: number }[];
    if (e.soll && punkte.some(p => p.soll >= t0 && p.soll <= t1)) f.linie(punkte.map(p => [p.x, Y(p.soll)]), FARBE.gitter, 1, [4, 4]);
    if (da.length < 2 || da[0]!.t > t1 || da.at(-1)!.t < t0) continue;
    const weg = da.map(p => [p.x, Y(p.t)] as Punkt), farbe = f.farbe(z), strich = f.strich(z, e), n = da.findLastIndex(p => p.ist);
    f.linie(weg.slice(Math.max(0, n)), farbe, strich); f.linie(weg.slice(0, n + 1), f.farbe(z, true), strich);
    for (const i of [0, da.length - 1]) { c.fillStyle = f.farbe(z, da[i]!.ist); c.beginPath(); c.arc(weg[i]![0], weg[i]![1], 3, 0, 7); c.fill(); }
    // Wende am selben Bahnsteig: senkrecht bis zur Abfahrt des Folgezugs.
    const folge = z.wird ? b.zuege.find(q => q.nr === z.wird) : undefined, ab = folge && zeitVon(folge.meldungen[0]!); if (folge && ab !== undefined && gewaehlt(folge, e)) f.linie([weg.at(-1)!, [weg.at(-1)![0], Y(ab)]], farbe, 1, [2, 3]);
    // Delta-t steht an der letzten Meldung und überall, wo sich die Verspätung ändert, etwa nach dem Warten auf eine Kreuzung. Am Rand steht der Wert, mit dem der Zug das Bild verlässt.
    const delta = da.map(p => deltaMin(p.t - p.soll)), erster = Math.max(0, da.findIndex(p => p.t >= t0)), kennt = n >= 0 || delta.some(x => x !== 0), raus = da.findIndex(p => p.t > t1); let zuletzt = kennt ? delta[Math.max(0, erster - 1)] : undefined;
    if (kennt) da.forEach((p, i) => { if (i < erster || p.t > t1 || (i < da.length - 1 && da[i + 1]!.x === p.x && !(i === n && z.stand === 'f'))) return; if (delta[i] !== zuletzt || (i === n && z.stand === 'f') || i === da.length - 1) enden.push({ z, x: weg[i]![0], y: weg[i]![1], delta: delta[i]! }); zuletzt = delta[i]; });
    if (kennt && raus > 0) { const p = da[raus - 1]!, q = da[raus]!; enden.push({ z, x: p.x + (q.x - p.x) * (t1 - p.t) / (q.t - p.t || 1), y: unten - h * 1.4, delta: delta[raus]! }); }
    if (da[0]!.t >= t0) { const [x, y] = weg[0]!; felder.push({ z, x: x < links + 12 ? links - 2 : x > rechts - 12 ? rechts + 2 : x + (z.rechts ? -6 : 6), y: x < links + 12 || x > rechts - 12 ? y : y - h * 0.8, lage: x < links + 12 || (x <= rechts - 12 && z.rechts) ? 'rechts' : 'links', oben: false, ist: da[0]!.ist, delta: kennt ? delta[0] : undefined }); }
    else { const i = da.findIndex(p => p.t >= t0), p = da[i - 1]!, q = da[i]!; felder.push({ z, x: p.x + (q.x - p.x) * (t0 - p.t) / (q.t - p.t || 1), y: h * 2 + 4 + (z.rechts ? h + 3 : 0), lage: 'mitte', oben: true, ist: q.ist, delta: kennt ? delta[i - 1] : undefined }); }
  }
  c.restore();
  if (jetzt >= t0 && jetzt <= t1) { f.linie([[links - 14, Y(jetzt)], [rechts + 14, Y(jetzt)]], FARBE.jetztLinie, 2); }
  const unter: Punkt[] = []; for (const x of enden) if (x.y >= oben && x.y <= unten) { let y = x.y + h * 0.7; while (unter.some(q => Math.abs(q[0] - x.x) < 30 && Math.abs(q[1] - y) < h)) y += h; unter.push([x.x, y]); f.deltafeld(x.z, x.x, y, e, x.delta); }
  const belegt: Treffer[] = []; for (const x of felder) { let y = x.y, px = x.x; f.schrift(); const br = f.c.measureText(x.z.nr).width + 26; if (x.oben) { for (const q of belegt) if (Math.abs(q.y + q.h / 2 - y) < h && px - br / 2 < q.x + q.b + 2 && px + br / 2 > q.x) px = q.x + q.b + 4 + br / 2; } belegt.push(f.zugfeld(x.z, px, y, x.lage, e, x.ist, x.delta)); if (x.oben) f.linie([[x.x, y + h / 2], [x.x, oben]], FARBE.schwach); }
}

/** Zeitleiste der Knoten- und Bahnhofsgrafik mit Minutenstrichen. */
function leiste(f: Flaeche, x0: number, x1: number, oben: number, unten: number, t0: number, t1: number, jetzt: number) {
  const Y = (t: number) => oben + (t - t0) / (t1 - t0) * (unten - oben), je = (unten - oben) / ((t1 - t0) / 60), schritt = [5, 10, 20, 30, 60].find(s => s * je > 30) ?? 60, mitte = (x0 + x1) / 2;
  f.linie([[x0, unten], [x0, oben], [x1, oben], [x1, unten]], FARBE.gitter, 2);
  for (let t = Math.ceil(t0 / 60) * 60; t <= t1; t += 60) { const m = t / 60, y = Y(t); if (m % schritt === 0) { f.linie([[x0, y], [x1, y]], FARBE.schwach); f.kasten(mitte - f.g * 1.6, y - f.g / 2, f.g * 3.2, f.g, '#000'); f.text(uhr(t), mitte, y, m % 60 === 0 ? FARBE.jetzt : '#9a9a9a', 'center', m % 60 === 0); } else if (je > 2.5 || m % 5 === 0) { const w = m % 5 === 0 ? 14 : 8; f.linie([[x0, y], [x0 + w, y]], FARBE.gitter); f.linie([[x1 - w, y], [x1, y]], FARBE.gitter); } }
  if (jetzt >= t0 && jetzt <= t1) f.linie([[x0 - 10, Y(jetzt)], [x1 + 10, Y(jetzt)]], FARBE.jetztLinie, 2);
  return Y;
}
/** Übergänge an einem Knoten. Belegt ist hier nur die Wende: Der Folgezug braucht das Fahrzeug des ankommenden. */
export function uebergaenge(b: LeidisBild, bst?: string) {
  return b.zuege.filter(z => z.wird && (!bst || z.meldungen.at(-1)!.bst === bst)).map(an => {
    const ab = b.zuege.find(q => q.nr === an.wird)!, a = an.meldungen.at(-1)!, w = ab.meldungen[0]!, ta = zeitVon(a), tw = zeitVon(w), spaet = tw === undefined ? 0 : tw - w.soll;
    return { an, ab, bst: a.bst, ta, tw, a, w, puffer: ta === undefined || tw === undefined ? undefined : tw - ta, spaet, vorbei: w.ist !== undefined, art: spaet >= 60 ? 'verletzt' as const : ta !== undefined && w.soll - ta < 180 ? 'gefaehrdet' as const : 'sicher' as const };
  });
}

export function zeichneKng(f: Flaeche, d: Daten) {
  const { b, l, e } = d, st = e.stellen.map(id => b.stellen.find(s => s.id === id)).filter(s => !!s).slice(0, 6); if (!f.beginne(d, st.length === 1 ? st[0]!.name : '')) return;
  const h = f.g + 3, breite = f.b / Math.max(1, st.length), oben = h * 3 + 8, unten = f.h - h * 1.6, t0 = l.zeit - (e.rueck - e.versatz) * 60, t1 = l.zeit + (e.vor + e.versatz) * 60; if (!st.length) f.text('Keine Betriebsstelle ausgewählt', f.b / 2, f.h / 2, '#9a9a9a', 'center');
  st.forEach((s, i) => {
    const m = breite * (i + 0.5), x0 = m - 24, x1 = m + 24, lang = Math.min(140, breite / 2 - 26), Y = leiste(f, x0, x1, oben, unten, t0, t1, l.zeit);
    if (st.length > 1) f.text(s.name, m, h * 1.6 + 4, FARBE.titel, 'center', true); f.text('Ankunft', x0 - 4, oben - h * 0.7, '#9a9a9a', 'right'); f.text('Abfahrt', x1 + 4, oben - h * 0.7, '#9a9a9a');
    for (const u of uebergaenge(b, s.id)) if (u.ta !== undefined && u.tw !== undefined && u.tw > t0 && u.ta < t1) f.linie([[x0, Y(Math.max(t0, u.ta))], [x1, Y(Math.min(t1, u.tw))]], u.vorbei || u.art === 'sicher' ? '#006400' : u.art === 'gefaehrdet' ? '#40ff40' : '#ffff00', u.vorbei || u.art === 'sicher' ? 1 : 3);
    for (const seite of ['an', 'ab'] as const) {
      const zuege = b.zuege.filter(z => gewaehlt(z, e)).flatMap(z => z.meldungen.filter(q => q.bst === s.id && (q.fs === (seite === 'an' ? 3 : 4) || (q.fs === 5 && e.durch))).map(q => ({ z, t: zeitVon(q), soll: q.soll }))).filter(q => q.t !== undefined && q.t >= t0 && q.t <= t1).sort((p, q) => p.t! - q.t!); let vor = -99, stufe = 0;
      for (const { z, t, soll } of zuege) { const y = Y(t!); stufe = y - vor < h ? stufe + 1 : 0; vor = y; const x = seite === 'an' ? x0 - lang + stufe * 56 : x1 + lang - stufe * 56; f.linie([[x, y + h / 2 - 1], [x, y], [seite === 'an' ? x0 : x1, y]].slice(1) as Punkt[], f.farbe(z), f.strich(z, e)); f.zugfeld(z, x, y - h / 2 - 2, seite === 'an' ? 'links' : 'rechts', e, false, z.delta === undefined && t! - soll < 30 ? undefined : deltaMin(t! - soll)); }
    }
    f.text('Mindestwende 2 min', m, unten + h * 0.9, '#9a9a9a', 'center');
  });
}

/** Wie die Knotengrafik, aber mit einer Spalte je Bahnsteiggleis. */
export function zeichneBfg(f: Flaeche, d: Daten) {
  const { b, l, e } = d, s = b.stellen.find(x => x.id === e.stellen[0] && x.gleise.length) ?? b.stellen.find(x => x.gleise.length > 2) ?? b.stellen.find(x => x.gleise.length)!; if (!f.beginne(d, `${s.id} ${s.name}`)) return;
  const h = f.g + 3, x0 = 30, x1 = 78, oben = h * 3 + 8, unten = f.h - 10, t0 = l.zeit - (e.rueck - e.versatz) * 60, t1 = l.zeit + (e.vor + e.versatz) * 60, Y = leiste(f, x0, x1, oben, unten, t0, t1, l.zeit), c = f.c, br = (f.b - x1 - 30) / s.gleise.length, X = (g: string) => x1 + 20 + Math.max(0, s.gleise.indexOf(g)) * br;
  for (const g of s.gleise) { f.text(`Gleis ${g}`, X(g) + br / 2 - 5, h * 2, '#e8e8e8', 'center', true); c.strokeStyle = FARBE.schwach; c.lineWidth = 1; c.strokeRect(X(g), oben, br - 10, unten - oben); for (const q of b.sperren) if (q.von === s.id && q.gleis === g) { const y = Math.max(oben, Y(l.zeit)); c.fillStyle = 'rgba(255,48,48,.25)'; c.fillRect(X(g), y, br - 10, unten - y); f.text('Gleis gesperrt', X(g) + br / 2 - 5, y + h, FARBE.sperre, 'center'); } }
  c.save(); c.beginPath(); c.rect(0, oben, f.b, unten - oben); c.clip();
  for (const z of b.zuege) {
    if (!gewaehlt(z, e)) continue; const m = z.meldungen.filter(q => q.bst === s.id); if (!m.length || (m[0]!.fs === 5 && !e.durch)) continue;
    const vor = z.aus ? b.zuege.find(q => q.nr === z.aus) : undefined, folge = z.wird ? b.zuege.find(q => q.nr === z.wird) : undefined, an = zeitVon(m[0]!), ab = folge ? zeitVon(folge.meldungen[0]!) : zeitVon(m.at(-1)!); if (an === undefined || ab === undefined || ab < t0 || an > t1) continue;
    // Ein endender Zug belegt das Gleis bis zur Abfahrt des Folgezugs. Der Folgezug bekommt nur sein Nummernfeld an der Abfahrt.
    const g = m[0]!.igl ?? m[0]!.sgl, x = X(g) + 8, y0 = Y(an), y1 = Math.max(Y(ab), y0 + 3), wechsel = m[0]!.igl !== undefined && m[0]!.igl !== m[0]!.sgl;
    if (!vor) { c.globalAlpha = m[0]!.ist === undefined ? 0.45 : 0.9; f.kasten(x, y0, 10, y1 - y0, wechsel ? FARBE.schwelle : f.farbe(z)); c.globalAlpha = 1; }
    f.zugfeld(z, x + 16, vor ? Math.max(y1 - h / 2, y0) : Math.max(oben + h / 2, y0 + h / 2), 'links', e); if (wechsel) f.text(`statt ${m[0]!.sgl}`, x + 90, y0 + h / 2, FARBE.schwelle);
  }
  c.restore();
}

/** Gleise, Weichen und Signale aus der Bereichsübersicht, gezeichnet wie ein Streckenspiegel. */
export function zeichneSsp(f: Flaeche, d: Daten) {
  const { b, l, e, ansicht: a } = d; if (!f.beginne(d, `01A01 / ${b.verlaeufe ? b.verlaeufe[0]!.name : `${b.stellen[0]!.name} – ${b.stellen.at(-1)!.name}`}`)) return;
  const l90 = 'zeichen' in a, h = f.g + 3, oben = h * 2, m0 = Math.min((f.b - 20) / a.breite, (f.h - oben - 10) / a.hoehe), m = m0 * e.zoom, X = (p: Punkt): Punkt => [f.b / 2 + (p[0] - a.breite / 2) * m + e.x, oben + (f.h - oben) / 2 + (p[1] - a.hoehe / 2) * m + e.y], c = f.c;
  const weg = (id: string, p: Punkt[], an = true) => { const q = l.abschnitte[id]; f.linie(p.map(X), an && q?.weg ? FARBE.fahrstrasse : q?.befahrsperre ? FARBE.sperre : FARBE.gleis, an && q?.weg ? 2.5 : 1.4); };
  const gleise: [string, Punkt[], Punkt | undefined][] = l90 ? Object.entries((a as Lupenbild).gleise).map(([k, g]) => [g.id ?? k, g.weg, g.nummer]) : Object.entries((a as Ansicht).gleise).map(([k, g]) => [k, g, undefined]), mitte = new Map<string, Punkt>();
  for (const [id, p] of gleise) { weg(id, p); const q = [(p[0]![0] + p.at(-1)![0]) / 2, (p[0]![1] + p.at(-1)![1]) / 2] as Punkt; if (!mitte.has(id)) mitte.set(id, q); }
  for (const [id, w] of Object.entries(a.weichen)) { const lage = l.weichen[id]?.lage, kn = 'knoten' in w ? w.knoten as Punkt : w.spitze, arm = (s: 'plus' | 'minus') => [kn, ...(Array.isArray(w[s][0]) ? w[s] as Punkt[] : [w[s] as Punkt])]; weg(id, [w.spitze, kn]); for (const s of ['plus', 'minus'] as const) if (s !== lage) weg(id, arm(s), false); if (lage) weg(id, arm(lage)); if (!mitte.has(id)) mitte.set(id, kn); }
  if (e.gleise) for (const [id, p, n] of gleise) { const q = X(n ?? mitte.get(id)!), t = id; f.schrift(); const w = c.measureText(t).width + 4; if (Math.abs(X(p[0]!)[0] - X(p.at(-1)!)[0]) < w) continue; f.kasten(q[0] - w / 2, q[1] - f.g / 2, w, f.g, '#000'); f.text(t, q[0], q[1], '#d8d8d8', 'center'); }
  const ost = l90 && (a as Lupenbild).rechts === 'west' ? -1 : 1;
  for (const s of d.signale) { const o = a.signale[s.id], p = o && X('ort' in o ? o.ort : o); if (!p) continue; const r = (s.richtung === 'ost' ? 1 : -1) * ost, g = Math.max(4, 3 * m), frei = l.signale[s.id]!.begriff !== 'Halt'; c.fillStyle = frei ? FARBE.fahrstrasse : FARBE.gleis; c.beginPath(); c.moveTo(p[0] - r * g, p[1] + r * 1.5); c.lineTo(p[0] - r * g, p[1] + r * (1.5 + g)); c.lineTo(p[0] + r * g * 0.3, p[1] + r * 1.5); c.fill(); }
  if (l90) for (const t of (a as Lupenbild).titel) { const s = b.stellen.find(q => q.bahnhof === t.bahnhof), p = X([t.ort[0], t.ort[1] - 4]), txt = s ? `${s.name} (${s.id})` : t.text; f.text(txt, p[0], p[1], '#e8e8e8', 'center', true); f.schrift(true); const w = c.measureText(txt).width / 2 + 30; f.linie([[p[0] - w, p[1] + h * 0.7], [p[0] + w, p[1] + h * 0.7]], '#7a2bd0', 1.5); }
  else for (const t of a.texte) { const p = X(t.ort); f.text(t.text, p[0], p[1], '#e8e8e8', 'left', true); }
  if (l90) for (const [id, u] of Object.entries((a as Lupenbild).bahnuebergaenge)) { const p = X(u.ort), z = l.bue[id]; f.linie([X([u.ort[0], u.oben]), X([u.ort[0], u.unten])], z?.zu ? FARBE.fahrstrasse : '#f0a000', 1.5); f.text(`BÜ ${id.slice(2).replace('.', ',')}`, p[0], X([0, u.unten])[1] + f.g * 0.8, '#f0a000', 'center'); }
  const halt = new Map<string, number>(); for (const z of l.zuege) { if (z.angeboten) continue; const p = mitte.get(z.ort), zug = b.zuege.find(q => q.nr === z.nr); if (!p || !zug || !gewaehlt(zug, e)) continue; const n = halt.get(z.ort) ?? 0; halt.set(z.ort, n + 1); f.zugfeld(zug, X(p)[0], X(p)[1] - n * h, 'mitte', e); }
}

/** Betriebsstellen nach ihrer Lage auf der Karte, Züge an ihrer letzten Meldung. Norden ist oben. */
export function zeichneGsu(f: Flaeche, d: Daten) {
  const { b, l, e } = d, an = (x: string) => e.ebenen.includes(x); if (!f.beginne(d, 'Netzübersicht')) return;
  const roh = b.stellen.map((s, i) => [...(s.ort ?? [i * 0.05, 0])] as Punkt), breit = Math.cos(48.5 * Math.PI / 180), xs = roh.map(p => p[0] * breit), ys = roh.map(p => -p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), h = f.g + 3, c = f.c;
  const m = Math.min((f.b - 160) / (x1 - x0), (f.h - 160) / (y1 - y0 || 0.001)) * e.zoom, ort = b.stellen.map((_, i): Punkt => [f.b / 2 + (xs[i]! - (x0 + x1) / 2) * m + e.x, f.h / 2 + (ys[i]! - (y0 + y1) / 2) * m + e.y]);
  if (an('strecke')) for (const v of b.verlaeufe ?? [{ stellen: b.stellen }]) f.linie(v.stellen.map(q => ort[b.stellen.findIndex(s => s.id === q.id)]!), FARBE.gitter, 1.2);
  if (an('strecke')) for (const s of b.sperren) if (s.von !== s.bis) f.linie(b.verlaeufe ? [s.von, s.bis].map(id => ort[b.stellen.findIndex(q => q.id === id)]!) : [ort[b.stellen.findIndex(q => q.id === s.von)]!, ...ort.slice(b.stellen.findIndex(q => q.id === s.von) + 1, b.stellen.findIndex(q => q.id === s.bis) + 1)], FARBE.sperre, 3);
  b.stellen.forEach((s, i) => { const [x, y] = ort[i]!; if (!an('stellen')) return; f.kasten(x - 4, y - 4, 8, 8, s.halt ? '#1560ff' : '#228b22'); const t = [an('id') ? s.id : '', an('namen') ? s.name : ''].filter(Boolean).join(' '); if (t) f.text(t, x, y + h, '#d8d8d8', 'center'); });
  const stapel = new Map<number, number>();
  for (const z of b.zuege) { const spaet = z.delta ?? 0, m2 = z.meldungen.findLast(q => q.ist !== undefined); if (!m2 || z.stand !== 'f' || !gewaehlt(z, e) || l.zeit - m2.ist! > e.rueck * 60 || (e.min !== null && spaet < e.min) || (e.max !== null && spaet > e.max)) continue; const i = b.stellen.findIndex(s => s.id === m2.bst), n = stapel.get(i) ?? 0; stapel.set(i, n + 1); f.zugfeld(z, ort[i]![0], ort[i]![1] - h * (n + 1), 'mitte', e); }
  c.globalAlpha = 1;
}
