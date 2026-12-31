import type { Ansicht, Punkt, Richtung, SignalZustand, WeichenZustand } from '../kern/typen.ts';

export interface Lage {
  zeit: number; tempo: number; pause: boolean; zaehlwerk: number;
  abschnitte: Record<string, { belegt: boolean; weg: 'zug' | 'rangier' | null }>;
  weichen: Record<string, WeichenZustand>; signale: Record<string, SignalZustand>; strecken: Record<string, { erlaubnis: string; vorgeblockt: boolean }>;
  fahrstrassen: { id: string; phase: string; start: string; ziel: string; art: string }[];
  zuege: { nr: string; ort: string }[];
  meldungen: { nr: number; zeit: number; art: string; text: string; quittiert: boolean }[];
  platz: { eingabe: string; kf: number; antwort: { ok: boolean; text: string } | null };
}
export interface Aufbau { signale: { id: string; art: string; richtung: Richtung }[]; strecken: { id: string; seite: Richtung }[]; halttafeln: { id: string }[] }
export type Treffer = { art: 'signal' | 'weiche' | 'ziel' | 'abschnitt'; id: string; unten: boolean };

/** Zeichnet ein Gleisbild allein aus den Daten der Ansicht. */
export class Gleisbild {
  readonly canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!; private m = 1; private dx = 0; private dy = 0; private a: Ansicht; private auf: Aufbau; private f: Record<string, string>; private lupe: boolean;
  constructor(a: Ansicht, auf: Aufbau, farben: Record<string, string>, lupe: boolean) { this.a = a; this.auf = auf; this.f = farben; this.lupe = lupe; }

  private farbe(id: string, l: Lage) { const x = l.abschnitte[id]!; return x.belegt ? this.f.besetzt! : x.weg ? this.f[x.weg]! : this.f.frei!; }
  private linie(p: Punkt[], farbe: string, breite: number) { const c = this.c; c.strokeStyle = farbe; c.lineWidth = breite; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
  private text(t: string, [x, y]: Punkt, farbe: string, g: number, lage: CanvasTextAlign = 'center') { const c = this.c; c.fillStyle = farbe; c.font = `${g}px "Liberation Sans", Arial, sans-serif`; c.textAlign = lage; c.textBaseline = 'middle'; c.fillText(t, x, y); }

  zeichne(l: Lage) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, r = devicePixelRatio || 1;
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * r) || this.canvas.height !== Math.round(h * r)) { this.canvas.width = Math.round(w * r); this.canvas.height = Math.round(h * r); }
    this.m = Math.min(w / this.a.breite, h / this.a.hoehe); this.dx = (w - this.a.breite * this.m) / 2; this.dy = (h - this.a.hoehe * this.m) / 2;
    const c = this.c, blink = Math.floor(performance.now() / 500) % 2 === 0, k = this.lupe ? 1 : 0.62;
    c.setTransform(r, 0, 0, r, 0, 0); c.fillStyle = this.f.grund!; c.fillRect(0, 0, w, h); c.setTransform(r * this.m, 0, 0, r * this.m, r * this.dx, r * this.dy);
    for (const [id, p] of Object.entries(this.a.gleise)) this.linie(p, this.farbe(id, l), 7 * k);
    for (const [id, p] of Object.entries(this.a.weichen)) {
      const z = l.weichen[id]!, farbe = this.farbe(id, l), kn: Punkt = [p.spitze[0] + (p.plus[0] - p.spitze[0]) * 0.3, p.spitze[1] + (p.plus[1] - p.spitze[1]) * 0.3];
      const stumpf = (q: Punkt): Punkt[] => [[kn[0] + (q[0] - kn[0]) * 0.35, kn[1] + (q[1] - kn[1]) * 0.35], q];
      this.linie([p.spitze, kn], farbe, 7 * k);
      const zeige = z.lage ?? (blink ? z.soll : null);
      for (const s of ['plus', 'minus'] as const) this.linie(s === zeige ? [kn, p[s]] : stumpf(p[s]), s === z.lage ? farbe : l.abschnitte[id]!.belegt ? farbe : this.f.frei!, 7 * k);
      if (this.lupe) this.text(id, [p.spitze[0] + (p.plus[0] > p.spitze[0] ? 8 : -8), p.spitze[1] + 20], z.aufgefahren ? this.f.halt! : z.gesperrt || z.befahrsperre ? this.f.gesperrt! : this.f.text!, 15);
    }
    for (const s of this.auf.signale) {
      const p = this.a.signale[s.id]; if (!p) continue;
      const z = l.signale[s.id]!, ost = s.richtung === 'ost', v = ost ? 1 : -1, y = p[1] + 24 * k * v, x = p[0], fs = l.fahrstrassen.find(q => q.start === s.id), ziel = l.fahrstrassen.some(q => q.ziel === s.id && q.phase === 'festgelegt');
      const fahrt = z.begriff.startsWith('Ks'), haupt = s.art !== 'sperr';
      this.linie([[x - 12 * k * v, y], [x, y]], this.f.text!, 2 * k); this.linie([[x - 12 * k * v, y - 6 * k], [x - 12 * k * v, y + 6 * k]], this.f.text!, 2 * k);
      if (haupt) { c.fillStyle = fahrt ? this.f.fahrt! : this.f.halt!; c.beginPath(); c.moveTo(x, y - 7 * k); c.lineTo(x + 14 * k * v, y); c.lineTo(x, y + 7 * k); c.fill(); }
      if (this.lupe) { c.fillStyle = z.begriff === 'Sh1' ? this.f.sh1! : this.f.halt!; const bx = haupt ? x - 9 * v : x; c.fillRect(Math.min(bx, bx + 7 * v), y + (haupt ? 9 * v - 3 : -4), 7, 7); }
      if (this.lupe) this.text(s.id + (z.sb ? ' SB' : ''), [x, y + 24 * v], z.gesperrt ? this.f.gesperrt! : z.sb ? this.f.fahrt! : this.f.text!, 15);
      if (fs && fs.phase !== 'lauf' && (fs.phase === 'festgelegt' || blink)) { c.fillStyle = fs.art === 'zug' ? this.f.zug! : this.f.rangier!; c.fillRect(x + (ost ? 20 : -29) * k, y - 5 * k, 10 * k, 10 * k); }
      if (ziel) { c.fillStyle = this.f.zug!; c.beginPath(); c.arc(x - 24 * k * v, y, 5 * k, 0, 7); c.fill(); }
    }
    for (const [id, p] of Object.entries(this.a.ziele)) {
      const st = this.auf.strecken.find(s => s.id === id);
      if (!st) { if (this.lupe) this.text(id, [p[0], p[1] + 20], this.f.text!, 13); continue; }
      const z = l.strecken[id]!, aus = z.erlaubnis === 'eigen' ? st.seite : st.seite === 'ost' ? 'west' : 'ost', v = aus === 'ost' ? 1 : -1, y = p[1] - 24 * k;
      const farbe = z.vorgeblockt || l.abschnitte[Object.keys(this.a.gleise).find(g => g === id + '1') ?? '']?.belegt ? this.f.besetzt! : l.fahrstrassen.some(q => q.ziel === id && q.phase === 'festgelegt') ? this.f.zug! : this.f.frei!;
      this.linie([[p[0] - 14 * k * v, y], [p[0] + 8 * k * v, y]], farbe, 3 * k); c.fillStyle = farbe; c.beginPath(); c.moveTo(p[0] + 6 * k * v, y - 7 * k); c.lineTo(p[0] + 18 * k * v, y); c.lineTo(p[0] + 6 * k * v, y + 7 * k); c.fill();
      this.text(id, [p[0], y - 18 * k], this.f.text!, 15 * (this.lupe ? 1 : 0.8));
    }
    for (const z of l.zuege) { const p = this.a.zugnummern[z.ort]; if (p) { const g = this.lupe ? 17 : 11; c.fillStyle = this.f.grund!; c.font = `${g}px Arial`; const b = c.measureText(z.nr).width + 8; c.fillRect(p[0] - b / 2, p[1] - g * 0.7, b, g * 1.4); this.text(z.nr, p, this.f.zugnummer!, g); } }
    for (const t of this.a.texte) this.text(t.text, t.ort, this.f.text!, this.lupe ? 20 : 13, 'left');
  }

  /** Findet das Element unter dem Mauszeiger. */
  treffer(px: number, py: number): Treffer | null {
    const x = (px - this.dx) / this.m, y = (py - this.dy) / this.m, k = this.lupe ? 1 : 0.62; let best: Treffer | null = null, d = 26 * k;
    const pruefe = (qx: number, qy: number, t: Treffer) => { const e = Math.hypot(qx - x, qy - y); if (e < d) { d = e; best = t; } };
    for (const s of this.auf.signale) { const p = this.a.signale[s.id]; if (!p) continue; const v = s.richtung === 'ost' ? 1 : -1, sy = p[1] + 24 * k * v; pruefe(p[0], sy, { art: 'signal', id: s.id, unten: s.art === 'sperr' || (this.lupe && (y - sy) * v > 5) }); }
    for (const [id, p] of Object.entries(this.a.ziele)) pruefe(p[0], p[1] + (this.auf.strecken.some(s => s.id === id) ? -24 * k : 20), { art: 'ziel', id, unten: false });
    for (const [id, p] of Object.entries(this.a.weichen)) pruefe(p.spitze[0] + (p.plus[0] - p.spitze[0]) * 0.3, p.spitze[1], { art: 'weiche', id, unten: false });
    if (!best) for (const [id, p] of Object.entries(this.a.gleise)) if (x >= p[0]![0] && x <= p.at(-1)![0] && Math.abs(y - p[0]![1]) < 12 * k) best = { art: 'abschnitt', id, unten: false };
    return best;
  }
}
