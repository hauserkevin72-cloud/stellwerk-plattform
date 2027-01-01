import type { Anbietefeld } from '../kern/zugnummern.ts';
import type { Ansicht, BahnuebergangDaten, BahnuebergangZustand, Punkt, Richtung, SignalZustand, WeichenZustand, SchluesselDaten, SchluesselZustand } from '../kern/typen.ts';
import type { EreignisAnzeige } from '../kern/ereignisse.ts';

export interface Lage {
  zeit: number; tempo: number; pause: boolean; zaehlwerk: number;
  abschnitte: Record<string, { belegt: boolean; weg: 'zug' | 'rangier' | null; verschluss: { art: 'zug' | 'rangier' | null; flanke: boolean }; befahrsperre: boolean; merk: string[] }>; lkGesperrt: boolean; lkBahnhof: string[];
  weichen: Record<string, WeichenZustand>; signale: Record<string, SignalZustand>; strecken: Record<string, { erlaubnis: string; vorgeblockt: boolean }>;
  fahrstrassen: { id: string; phase: string; start: string; ziel: string; strecke: string | null; art: string; dwegSeit: number | null; signalVerbraucht: boolean }[];
  /** Zugnummern an den Grenzen, je Strecke. */ anbieten?: Record<string, Anbietefeld[]>;
  zuege: { nr: string; zn?: string; ort: string; halt: boolean; angeboten: boolean; richtung?: Richtung }[];
  meldungen: { nr: number; zeit: number; art: string; text: string; quittiert: boolean }[];
  bue: Record<string, BahnuebergangZustand>; schluessel?: Record<string, SchluesselZustand>;
  ereignisse?: { an: boolean; liste: EreignisAnzeige[] };
  platz: { eingabe: string; kf: number; antwort: { ok: boolean; text: string } | null };
}
export interface Aufbau { signale: { id: string; art: string; richtung: Richtung; sb?: string }[]; strecken: { id: string; seite: Richtung; abschnitt: string; gegen?: string; abstell?: boolean }[]; halttafeln: { id: string }[]; bahnuebergaenge?: BahnuebergangDaten[]; schluessel?: SchluesselDaten[]; fahrstrassen?: { id: string; fahrweg: string[]; durchrutschweg: string[] }[] }
export type Treffer = { art: 'signal' | 'weiche' | 'ziel' | 'abschnitt' | 'bue' | 'bahnhof' | 'schluessel' | 'erlaubnis' | 'anbieten'; id: string; unten: boolean };

/** Zeichnet ein Gleisbild allein aus den Daten der Ansicht. */
export class Gleisbild {
  readonly canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!; private m = 1; private dx = 0; private dy = 0; private a: Ansicht; private auf: Aufbau; private f: Record<string, string>; private lupe: boolean;
  constructor(a: Ansicht, auf: Aufbau, farben: Record<string, string>, lupe: boolean) { this.a = a; this.auf = auf; this.f = farben; this.lupe = lupe; }

  private farbe(id: string, l: Lage) { const x = l.abschnitte[id]!; return x.belegt ? this.f.besetzt! : x.weg ? this.f[x.weg]! : this.f.frei!; }
  /** In Grundstellung dünn, bei Beanspruchung oder Besetzung dick. */
  private dicke(id: string, l: Lage) { const x = l.abschnitte[id]!; return (x.belegt || x.weg || (x.verschluss.art && l.weichen[id]) ? 8 : 3) * (this.lupe ? 1 : 0.62); }
  /** Gesperrte Elemente: weiße Bezeichnung auf rotem Feld. */
  private name(t: string, p: Punkt, farbe: string, g: number, gesperrt: boolean) {
    if (gesperrt) { this.c.font = `${g}px "Liberation Sans", Arial, sans-serif`; const b = this.c.measureText(t).width + 8; this.c.fillStyle = this.f.sperrfeld!; this.c.fillRect(p[0] - b / 2, p[1] - g * 0.65, b, g * 1.3); }
    this.text(t, p, gesperrt ? this.f.gesperrt! : farbe, g);
  }
  private linie(p: Punkt[], farbe: string, breite: number) { const c = this.c; c.strokeStyle = farbe; c.lineWidth = breite; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
  private text(t: string, [x, y]: Punkt, farbe: string, g: number, lage: CanvasTextAlign = 'center') { const c = this.c; c.fillStyle = farbe; c.font = `${g}px "Liberation Sans", Arial, sans-serif`; c.textAlign = lage; c.textBaseline = 'middle'; c.fillText(t, x, y); }

  zeichne(l: Lage) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, r = devicePixelRatio || 1;
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * r) || this.canvas.height !== Math.round(h * r)) { this.canvas.width = Math.round(w * r); this.canvas.height = Math.round(h * r); }
    this.m = Math.min(w / this.a.breite, h / this.a.hoehe); this.dx = (w - this.a.breite * this.m) / 2; this.dy = (h - this.a.hoehe * this.m) / 2;
    const c = this.c, blink = Math.floor(performance.now() / 500) % 2 === 0, k = this.lupe ? 1 : 0.62;
    c.setTransform(r, 0, 0, r, 0, 0); c.fillStyle = this.f.grund!; c.fillRect(0, 0, w, h); c.setTransform(r * this.m, 0, 0, r * this.m, r * this.dx, r * this.dy);
    for (const [id, p] of Object.entries(this.a.gleise)) {
      const x = l.abschnitte[id]!, a = p[0]!, b = p.at(-1)!, farbe = this.farbe(id, l), mitte = (a[0] + b[0]) / 2;
      if (x.befahrsperre) for (const v of [-4 * k, 4 * k]) this.linie(p.map(([px, py]) => [px, py + v] as Punkt), farbe, 2.5 * k); else this.linie(p, farbe, this.dicke(id, l));
      // Verschlussmelder: kleiner Strich im Gleis, weiß in Grundstellung.
      if (this.lupe && !this.auf.strecken.some(s => s.abschnitt === id)) { const vx = a[0] + (b[0] - a[0]) * 0.25; this.linie([[vx - 7, a[1]], [vx + 7, a[1]]], this.f.grund!, 12); this.linie([[vx - 5, a[1]], [vx + 5, a[1]]], x.verschluss.art ? this.f[x.verschluss.art]! : this.f.verschlussmelder!, 4); }
      if (x.merk.length) this.text(x.merk.join(' '), [mitte, a[1] + 16 * k], this.f.gesperrt!, 14 * k);
    }
    for (const [id, p] of Object.entries(this.a.weichen)) {
      const z = l.weichen[id]!, x = l.abschnitte[id]!, dweg = !x.belegt && !x.weg && x.verschluss.art, farbe = dweg ? this.f[dweg]! : this.farbe(id, l), d = this.dicke(id, l);
      const kn: Punkt = [p.spitze[0] + (p.plus[0] - p.spitze[0]) * 0.3, p.spitze[1] + (p.plus[1] - p.spitze[1]) * 0.3];
      const stumpf = (q: Punkt): Punkt[] => [[kn[0] + (q[0] - kn[0]) * 0.35, kn[1] + (q[1] - kn[1]) * 0.35], q];
      this.linie([p.spitze, kn], farbe, d);
      const zeige = z.lage ?? (blink && !z.aufgefahren ? z.soll : null);
      // Stellungsmelder: aufgefahren blinken beide Schenkel rot.
      for (const s of ['plus', 'minus'] as const) { if (z.aufgefahren) { if (blink) this.linie(stumpf(p[s]), this.f.besetzt!, 8 * k); } else this.linie(s === zeige ? [kn, p[s]] : stumpf(p[s]), s === z.lage || x.belegt ? farbe : this.f.frei!, s === z.lage ? d : 3 * k); }
      if (this.lupe) this.name(id + (x.merk.length ? ' ' + x.merk.join(' ') : ''), [p.spitze[0] + (p.plus[0] > p.spitze[0] ? 8 : -8), p.spitze[1] + 20], x.verschluss.flanke ? this.f.zug! : this.f.text!, 15, z.gesperrt || x.befahrsperre);
    }
    for (const s of this.auf.signale) {
      const p = this.a.signale[s.id]; if (!p) continue;
      const z = l.signale[s.id]!, ost = s.richtung === 'ost', v = ost ? 1 : -1, y = p[1] + 24 * k * v, x = p[0], fs = l.fahrstrassen.find(q => q.start === s.id), zf = l.fahrstrassen.find(q => q.ziel === s.id && q.phase === 'festgelegt' && q.art === 'zug'), ziel = zf && (zf.dwegSeit === null || blink);
      const fahrt = z.begriff.startsWith('Ks'), zs = z.begriff.startsWith('Zs'), haupt = s.art !== 'sperr';
      this.linie([[x - 12 * k * v, y], [x, y]], this.f.text!, 2 * k); this.linie([[x - 12 * k * v, y - 6 * k], [x - 12 * k * v, y + 6 * k]], this.f.text!, 2 * k);
      if (haupt) { c.fillStyle = fahrt ? this.f.fahrt! : this.f.halt!; c.beginPath(); c.moveTo(x, y - 7 * k); c.lineTo(x + 14 * k * v, y); c.lineTo(x, y + 7 * k); c.fill(); }
      if (this.lupe) { c.fillStyle = z.begriff === 'Sh1' ? this.f.sh1! : this.f.halt!; const bx = haupt ? x - 9 * v : x; c.fillRect(Math.min(bx, bx + 7 * v), y + (haupt ? 9 * v - 3 : -4), 7, 7); }
      if (this.lupe) this.name(s.id + (zs ? (z.begriff === 'Zs1' ? ' Zs 1' : ' Zs 7') : ''), [x, y + 24 * v], z.sb ? this.f.fahrt! : this.f.text!, 15, z.gesperrt);
      if (fs && fs.art === 'zug' && fs.phase !== 'lauf' && (fs.phase === 'festgelegt' || blink)) { c.fillStyle = this.f.zug!; c.fillRect(x + (ost ? 20 : -29) * k, y - 5 * k, 10 * k, 10 * k); }
      if (ziel) { c.fillStyle = this.f.zug!; c.beginPath(); c.arc(x - 24 * k * v, y, 5 * k, 0, 7); c.fill(); }
    }
    for (const [id, p] of Object.entries(this.a.ziele)) {
      const st = this.auf.strecken.find(s => s.id === id);
      if (!st) { if (this.lupe) this.text(id, [p[0], p[1] + 20], this.f.text!, 13); continue; }
      const z = l.strecken[id]!, aus = z.erlaubnis === 'eigen' ? st.seite : st.seite === 'ost' ? 'west' : 'ost', v = aus === 'ost' ? 1 : -1, y = p[1] - 28 * k;
      // Relaisblock: Melder und Richtungsdreieck immer gelb, kleine Pfeile rot bei Zug im Abschnitt.
      const gelb = this.f.melderGelb!, imBlock = z.vorgeblockt || l.abschnitte[st.abschnitt]!.belegt, dreieck = (qx: number, qy: number, g: number, farbe: string) => { c.fillStyle = farbe; c.beginPath(); c.moveTo(qx - g * v, qy - g); c.lineTo(qx + g * v, qy); c.lineTo(qx - g * v, qy + g); c.fill(); };
      c.strokeStyle = gelb; c.lineWidth = 1.5 * k; c.strokeRect(p[0] - 16 * k, y - 9 * k, 32 * k, 18 * k); dreieck(p[0], y, 7 * k, gelb);
      for (const q of [-14, 14]) dreieck(p[0], y + q * k, 3.5 * k, imBlock ? this.f.besetzt! : gelb);
      const aus2 = l.fahrstrassen.find(q => q.strecke === id && q.phase === 'festgelegt');
      if (aus2 && l.signale[aus2.start]!.begriff.startsWith('Ks')) { c.fillStyle = this.f.wiederholungssperre!; c.fillRect(p[0] + 22 * k, y - 4 * k, 8 * k, 8 * k); }
      if (aus2) { c.fillStyle = this.f.zug!; c.beginPath(); c.arc(p[0] - 26 * k, y, 5 * k, 0, 7); c.fill(); }
      this.text(id, [p[0], y - 28 * k], this.f.text!, 15 * (this.lupe ? 1 : 0.8));
    }
    for (const q of l.zuege) { const p = this.a.zugnummern[q.ort], fest = q.angeboten && Object.values(l.anbieten ?? {}).flat().some(x => x.zn === q.nr && x.angenommen), z = { ...q, nr: q.zn ?? q.nr }; if (p && z.nr && !(z.angeboten && (l.abschnitte[z.ort]!.belegt || (!blink && !fest)))) { const g = this.lupe ? 17 : 11; c.fillStyle = this.f.grund!; c.font = `${g}px Arial`; const b = c.measureText(z.nr).width + 8; c.fillRect(p[0] - b / 2, p[1] - g * 0.7, b, g * 1.4); this.text(z.nr, p, z.halt ? this.f.zugnummerHalt! : this.f.zugnummer!, g); } }
    for (const t of this.a.texte) this.text(t.text, t.ort, this.f.text!, this.lupe ? 20 : 13, 'left');
  }

  /** Findet das Element unter dem Mauszeiger. */
  treffer(px: number, py: number): Treffer | null {
    const x = (px - this.dx) / this.m, y = (py - this.dy) / this.m, k = this.lupe ? 1 : 0.62; let best: Treffer | null = null, d = 26 * k;
    const pruefe = (qx: number, qy: number, t: Treffer) => { const e = Math.hypot(qx - x, qy - y); if (e < d) { d = e; best = t; } };
    for (const s of this.auf.signale) { const p = this.a.signale[s.id]; if (!p) continue; const v = s.richtung === 'ost' ? 1 : -1, sy = p[1] + 24 * k * v; pruefe(p[0], sy, { art: 'signal', id: s.id, unten: s.art === 'sperr' || (this.lupe && (y - sy) * v > 5) }); }
    for (const [id, p] of Object.entries(this.a.ziele)) { const st = this.auf.strecken.some(s => s.id === id); pruefe(p[0], p[1] + (st ? -56 * k : 20), { art: 'ziel', id, unten: false }); if (st) pruefe(p[0], p[1] - 28 * k, { art: 'erlaubnis', id, unten: false }); }
    for (const [id, p] of Object.entries(this.a.weichen)) pruefe(p.spitze[0] + (p.plus[0] - p.spitze[0]) * 0.3, p.spitze[1], { art: 'weiche', id, unten: false });
    if (!best) for (const [id, p] of Object.entries(this.a.gleise)) if (x >= p[0]![0] && x <= p.at(-1)![0] && Math.abs(y - p[0]![1]) < 12 * k) best = { art: 'abschnitt', id, unten: false };
    return best;
  }
}
