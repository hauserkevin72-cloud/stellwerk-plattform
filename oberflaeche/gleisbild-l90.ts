import type { Bauartprofil, Lupenbild, Punkt, Richtung } from '../kern/typen.ts';
import type { Aufbau, Lage, Treffer } from './gleisbild.ts';

const DUENN = 1.35, DICK = 2.7;
const teil = (a: Punkt, b: Punkt, d: number): Punkt => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]; };

/** Gleisbild der Bauart L90, vollständig selbst gezeichnet. Einheiten: Bildpunkte einer 500 breiten Lupe. */
export class GleisbildL90 {
  readonly canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!; private m = 1; private dx = 0; private dy = 0;
  private a: Lupenbild; private auf: Aufbau; private f: Record<string, string>; private lupe: boolean; private trenner: string[];
  constructor(a: Lupenbild, auf: Aufbau, profil: Bauartprofil, lupe: boolean) { this.a = a; this.auf = auf; this.f = profil.farben; this.lupe = lupe; this.trenner = [profil.trennerZug, profil.trennerRangier]; }
  /** Blickrichtung im Bild: 1 nach rechts, -1 nach links. */
  private v(r: Richtung) { return r === (this.a.rechts ?? 'ost') ? 1 : -1; }

  private linie(p: Punkt[], farbe: string, breite: number, strich: number[] = []) { const c = this.c; c.strokeStyle = farbe; c.lineWidth = breite; c.setLineDash(strich); c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); c.setLineDash([]); }
  private flaeche(p: Punkt[], farbe: string) { const c = this.c; c.fillStyle = farbe; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.fill(); }
  private feld(x: number, y: number, b: number, h: number, farbe: string) { this.c.fillStyle = farbe; this.c.fillRect(x, y, b, h); }
  private kreis([x, y]: Punkt, r: number, farbe: string) { this.c.fillStyle = farbe; this.c.beginPath(); this.c.arc(x, y, r, 0, 7); this.c.fill(); }
  private schrift(g: number, fett = false) { this.c.font = `${fett ? 'bold ' : ''}${g}px "Liberation Sans", Arial, sans-serif`; }
  private text(t: string, [x, y]: Punkt, farbe: string, g = 7.6, lage: CanvasTextAlign = 'center', fett = false) { const c = this.c; this.schrift(g, fett); c.fillStyle = farbe; c.textAlign = lage; c.textBaseline = 'middle'; c.fillText(t, x, y + g * 0.06); }
  private breite(t: string, g: number, fett = false) { this.schrift(g, fett); return this.c.measureText(t).width; }

  /** Eine Ausfahrt leuchtet die Strecke mit aus, damit sie in der nächsten Bildzeile und in der anderen Lupe weiterläuft. */
  private ausfahrt(id: string, l: Lage) { return l.fahrstrassen.some(f => f.strecke && f.phase !== 'lauf' && this.auf.strecken.find(s => s.id === f.strecke)!.abschnitt === id); }
  private farbe(id: string, l: Lage) { const x = l.abschnitte[id]!; if (!x.belegt && !x.weg && this.ausfahrt(id, l)) return this.f.zug!; return x.belegt ? this.f.besetzt! : x.weg ? this.f[x.weg]! : l.weichen[id] && x.verschluss.art ? this.f[x.verschluss.art]! : this.f.frei!; }
  private stark(id: string, l: Lage) { const x = l.abschnitte[id]!; return x.belegt || x.weg || this.ausfahrt(id, l) || (l.weichen[id] && x.verschluss.art) ? DICK : DUENN; }

  zeichne(l: Lage) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, r = devicePixelRatio || 1; if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * r) || this.canvas.height !== Math.round(h * r)) { this.canvas.width = Math.round(w * r); this.canvas.height = Math.round(h * r); }
    this.m = Math.min(w / this.a.breite, h / this.a.hoehe); this.dx = (w - this.a.breite * this.m) / 2; this.dy = (h - this.a.hoehe * this.m) / 2;
    const c = this.c, f = this.f, a = this.a, blink = Math.floor(performance.now() / 500) % 2 === 0;
    c.setTransform(r, 0, 0, r, 0, 0); this.feld(0, 0, w, h, f.grund!); c.setTransform(r * this.m, 0, 0, r * this.m, r * this.dx, r * this.dy);

    this.rahme(l);
    for (const [k, g] of Object.entries(a.gleise)) {
      const id = g.id ?? k, x = l.abschnitte[id]!, farbe = this.farbe(id, l), d = this.stark(id, l);
      if (x.befahrsperre) for (const v of [-1.4, 1.4]) this.linie(g.weg.map(([px, py]) => [px, py + v] as Punkt), farbe, 0.9); else this.linie(g.weg, farbe, d);
      // Verschlussmelder: kurzer Strich neben dem Achszähler, in Grundstellung weiß.
      if (this.lupe && g.melder !== undefined) { const y = g.weg[0]![1], s = g.melder, v = s - g.weg[0]![0] < g.weg.at(-1)![0] - s ? 1 : -1; this.feld(Math.min(s, s + 9 * v), y - 2, 9, 4, f.grund!); this.linie([[s, y], [s + 7 * v, y]], x.belegt ? f.besetzt! : x.verschluss.art ? f[x.verschluss.art]! : f.weiss!, d); }
    }
    for (const [id, p] of Object.entries(a.weichen)) {
      const z = l.weichen[id]!, x = l.abschnitte[id]!, farbe = this.farbe(id, l), d = this.stark(id, l), lang = Math.hypot(p.knoten[0] - p.spitze[0], p.knoten[1] - p.spitze[1]);
      const verschl = x.verschluss.art ? f[x.verschluss.art]! : f.weiss!;
      if (this.lupe) { this.linie([p.spitze, teil(p.spitze, p.knoten, lang - 9)], farbe, d); this.linie([teil(p.spitze, p.knoten, lang - 7.5), teil(p.spitze, p.knoten, lang - 1.8)], x.belegt ? f.besetzt! : verschl, d); }
      else this.linie([p.spitze, p.knoten], farbe, d);
      for (const s of ['plus', 'minus'] as const) {
        const weg = p[s], ab = [teil(p.knoten, weg[0]!, 6), ...weg] as Punkt[], liegt = z.lage === s;
        if (z.aufgefahren) { if (blink) this.linie(ab, f.besetzt!, DICK); }
        else if (liegt) x.befahrsperre ? this.linie([p.knoten, ...weg], farbe, DICK, [2, 1.2]) : this.linie([p.knoten, ...weg], farbe, d);
        else if (z.lage === null && z.soll === s) { if (blink) this.linie(ab, farbe, d); }
        else this.linie(ab, this.lupe ? f.weiss! : f.frei!, DUENN);
      }
      if (this.lupe) this.bezeichnung(p.bezeichnung, p.name, x.verschluss.flanke ? f.zug! : f.frei!, z.gesperrt);
      if (this.lupe && x.merk.length) this.text(x.merk.join(' '), [p.name[0], p.name[1] - 8], f.halt!);
    }
    // Trennstellen der Freimeldeabschnitte
    if (this.lupe) for (const g of a.grenzen) this.linie(g.steil ? [g.ort, [g.ort[0] + 4.5, g.ort[1]]] : [[g.ort[0], g.ort[1] + 0.6], [g.ort[0], g.ort[1] - 4]], this.grenzfarbe(g.ort, l), DUENN);
    if (this.lupe) for (const g of Object.values(a.gleise)) if (g.melder !== undefined) this.linie([[g.melder, g.weg[0]![1] + 0.6], [g.melder, g.weg[0]![1] - 4]], f.weiss!, DUENN);

    for (const b of a.bahnsteige) { const [x, y] = b.ort; this.linie([[x, y - 2.5], [x, y], [x + b.breite, y], [x + b.breite, y - 2.5]], f.weiss!, 0.9); for (let i = 1; i < 4; i++) this.linie([[x + b.breite * i / 4, y - 2], [x + b.breite * i / 4, y]], f.weiss!, 0.9); }
    for (const [id, b] of Object.entries(a.bahnuebergaenge)) this.uebergang(id, b, l, blink);

    for (const [id, z] of Object.entries(a.ziele)) this.ziel(id, z, l, blink);
    for (const s of this.auf.signale) if (a.signale[s.id]) this.signal(s.id, s.richtung, l, blink);
    if (this.lupe) for (const v of a.vorsignale) {
      const s = this.v(v.richtung), x = v.ort[0], y = v.ort[1] + (s > 0 ? 10 : -12), farbe = l.signale[v.signal]!.begriff.startsWith('Ks') ? f.fahrt! : f.warnung!;
      this.fuss(x - 10 * s, y, farbe); this.linie([[x - 10 * s, y], [x - 4 * s, y]], farbe, 1.5); this.feld(Math.min(x - 5 * s, x), y - 3, 5, 6, farbe);
    }

    if (a.oertlich) {
      for (const p of a.oertlich.gleise) this.linie(p, f.weiss!, 0.9);
      for (const [x, y] of a.oertlich.prellboecke) this.linie([[x, y - 2.6], [x, y + 2.6]], f.weiss!, 1.3);
      if (this.lupe) for (const w of a.oertlich.weichen) this.text(w.name, w.ort, f.weiss!, 5.6);
    }
    // Schlüsselsperre: weiß eingeschlossen, rot blinkend freigegeben, rot entnommen.
    for (const [id, s] of Object.entries(a.schluessel ?? {})) {
      const z = l.schluessel?.[id]?.phase ?? 'fest', [x, y] = s.ort, farbe = z === 'fest' ? f.weiss! : f.besetzt!, ab = this.auf.schluessel?.find(q => q.id === id)?.abschnitt;
      if (z !== 'frei' || blink) { c.strokeStyle = farbe; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y - 2.8, 1.9, 0, 7); c.stroke(); this.linie([[x, y - 0.9], [x, y + 4.6]], farbe, 1.5); this.linie([[x, y + 3.8], [x + 2.4, y + 3.8]], farbe, 1.3); this.linie([[x, y + 1.6], [x + 2, y + 1.6]], farbe, 1.3); }
      this.text(s.name, [x - 4.5, y], ab && l.abschnitte[ab]!.verschluss.art ? f.zug! : f.frei!, 7, 'right');
    }
    // Gleisnummern stehen im Gleis, eine Zugnummer verdrängt sie.
    for (const [k, g] of Object.entries(a.gleise)) {
      const id = g.id ?? k; if (!g.nummer) continue;
      const z = l.zuege.find(q => q.ort === id && !q.angeboten && q.zn !== ''), t = z ? z.zn ?? z.nr : g.bezeichnung ?? id, b = this.breite(t, 7.8) + 3;
      this.feld(g.nummer[0] - b / 2, g.nummer[1] - 4, b, 8, f.grund!); this.text(t, g.nummer, z ? (z.halt ? f.besetzt! : f.frei!) : f.weiss!, 7.8);
      const m = l.abschnitte[id]!.merk; if (m.length) this.text(m.join(' '), [g.nummer[0] + b / 2 + 14, g.nummer[1] - 7], f.halt!, 7.6, 'center', true);
    }
    // Anbietefeld unter der Strecke zum Nachbarn: blinkt, solange der Zug angeboten ist, steht nach der Annahme.
    for (const [id, [x, y]] of this.felder()) {
      if (this.lupe) this.text(id, [x, y + 16], f.weiss!, 7, 'center', true);
      (l.anbieten?.[id] ?? []).forEach((n, i) => { if (n.angenommen || blink) this.text(n.zn, [x, y + (this.lupe ? 25 : 11) + i * 9], f.frei!, 7.8, 'center', true); });
    }
    for (const t of a.texte) this.text(t.text, t.ort, f.weiss!, 5.6, t.rechtsbuendig ? 'right' : 'left');
    for (const b of a.fremde) { const [x, y] = b.ort; this.feld(x - 2.6, y - 5, 5.2, 10, f.grund!); this.c.strokeStyle = f.weiss!; this.c.lineWidth = 0.8; this.c.strokeRect(x - 2.2, y - 5, 4.4, 10); if (this.lupe) this.text(b.name, [x, y + (this.v('ost') < 0 && x > a.breite / 2 ? 8.5 : -8.5)], f.weiss!, 5); }
    for (const t of a.titel) { const g = this.lupe ? 10 : 7, tb = this.breite(t.text, g, this.lupe) + g * 1.4; this.c.strokeStyle = f.weiss!; this.c.lineWidth = 0.9; this.c.strokeRect(t.ort[0] - tb / 2, t.ort[1] - g * 0.75, tb, g * 1.5); this.text(t.text, t.ort, f.weiss!, g, 'center', this.lupe); }
  }

  /** Strecken zu Nachbarstellwerken mit dem Ort ihrer Gleisnummer. */
  private felder(): [string, Punkt][] { return this.auf.strecken.filter(s => !s.gegen && !s.abstell).flatMap(s => { const g = Object.values(this.a.gleise).find(q => q.id === s.abschnitt && q.nummer) ?? this.a.gleise[s.abschnitt]; return g?.nummer ? [[s.id, g.nummer] as [string, Punkt]] : []; }); }

  /** Trennstellen tragen die Farbe der Fahrstraße, wenn beide Seiten beansprucht sind. */
  private grenzfarbe(o: Punkt, l: Lage) {
    const an = (p: Punkt[]) => p.some(q => q[0] === o[0] && q[1] === o[1]), ids = [...Object.entries(this.a.gleise).filter(([, g]) => an(g.weg)).map(([k, g]) => [g.id ?? k, g] as const), ...Object.entries(this.a.weichen).filter(([id, w]) => an([w.spitze]) || (l.weichen[id]!.lage && an(w[l.weichen[id]!.lage!])))].map(([id]) => this.farbe(id, l));
    return ids.length > 1 && ids.every(x => x === ids[0]) ? ids[0]! : this.f.frei!;
  }

  private bezeichnung(t: string, p: Punkt, farbe: string, gesperrt: boolean, lage: CanvasTextAlign = 'center') {
    if (gesperrt) { const b = this.breite(t, 7.8) + 2.4, x = lage === 'center' ? p[0] - b / 2 : lage === 'left' ? p[0] - 1.2 : p[0] - b + 1.2; this.feld(x, p[1] - 4.4, b, 8.8, this.f.besetzt!); }
    this.text(t, p, gesperrt ? this.f.weiss! : farbe, 7.8, lage);
  }
  private fuss(x: number, y: number, farbe: string) { this.linie([[x, y - 3.4], [x, y + 3.4]], farbe, 1.3); }

  private melder(p: Punkt | undefined, art: 'fuem' | 'zfm', an: boolean) { if (!p) return; this.feld(p[0] - 3.6, p[1] - 2, 7.2, 4, this.f.grund!); const farbe = an ? this.f.zug! : this.f.aus!; if (art === 'fuem') this.feld(p[0] - 2.3, p[1] - 2.3, 4.6, 4.6, farbe); else this.kreis(p, 2.3, farbe); }

  private signal(id: string, richtung: Richtung, l: Lage, blink: boolean) {
    const f = this.f, s = this.a.signale[id]!, z = l.signale[id]!, v = this.v(richtung), x = s.ort[0], sh = z.begriff === 'Sh1';
    const farbe = z.gestoert && z.begriff === 'Halt' && !blink ? f.grund! : z.begriff === 'Ks1' ? f.fahrt! : z.begriff === 'Ks2' ? f.warnung! : f.halt!;
    const start = l.fahrstrassen.find(q => q.start === id && q.art === 'zug' && q.phase !== 'lauf' && !q.signalVerbraucht), ziel = l.fahrstrassen.find(q => q.ziel === id && q.art === 'zug' && q.phase === 'festgelegt');
    if (!this.lupe) {
      const y = s.ort[1], q = x + (this.auf.signale.find(q => q.id === id)?.art === 'einfahr' ? 4 * v : -4 * v), farb = z.begriff.startsWith('Ks') ? f.fahrt! : f.halt!;
      this.feld(q - 4.5, y - 4, 9, 8, f.grund!); const d: Punkt[] = [[q + 3.4 * v, y], [q - 2.6 * v, y - 3.6], [q - 2.6 * v, y + 3.6]];
      if (z.sb) this.linie([...d, d[0]!], farb, 0.8); else this.flaeche(d, farb); if (sh) this.feld(Math.min(q - 4 * v, q - 2 * v), y - 3.6, 2, 7.2, f.weiss!); return;
    }
    this.melder(s.fuem, 'fuem', !!start && (start.phase === 'festgelegt' || blink)); this.melder(s.zfm, 'zfm', !!ziel && (ziel.dwegSeit === null || blink));
    const y = s.ort[1] + (v > 0 ? 9.5 : -11.5), c = this.c, k = (d: number) => x - d * v;
    this.fuss(k(17), y, farbe); this.linie([[k(17), y], [k(5), y]], farbe, 2);
    if (s.form === 'sperr') { this.feld(k(11) - (v > 0 ? 0 : 5), y - 2.9, 5, 5.8, sh ? f.weiss! : farbe); this.feld(Math.min(k(6), k(0)), y - 3, 6, 6, f.grund!); }
    else {
      const lang = s.form === 'lang' ? 11 : 6.4; c.fillStyle = farbe; c.beginPath(); c.arc(k(3.2), y, 3.2, 0, 7); c.fill();
      if (s.form === 'lang') { this.feld(Math.min(k(3.2), k(lang)), y - 3.2, lang - 3.2, 6.4, farbe); }
      const mitte: Punkt = [k(s.form === 'lang' ? 8 : 6.6), y];
      if (sh) this.feld(Math.min(k(5.6), k(lang)), y - 3.2, lang - 5.6, 6.4, f.weiss!);
      if (z.begriff === 'Zs1') this.kreis(mitte, 2.9, f.weiss!);
      if (z.begriff === 'Zs7') this.flaeche([[mitte[0] - 3 * v, mitte[1]], [mitte[0] + 3 * v, mitte[1] - 3.2], [mitte[0] + 3 * v, mitte[1] + 3.2]], f.warnung!);
    }
    this.bezeichnung(s.name, [k(19.4), y], z.sb ? f.fahrt! : f.halt!, z.gesperrt, v > 0 ? 'right' : 'left');
  }

  private ziel(id: string, z: Lupenbild['ziele'][string], l: Lage, blink: boolean) {
    const f = this.f, v = this.v(z.richtung), x = z.ort[0], y = z.ort[1] + (v > 0 ? 10 : -12), st = this.auf.strecken.find(s => s.id === id);
    if (st && z.erlaubnis) {
      // Erlaubnismelder: Pfeil im Streckengleis, rot sobald der Block nicht in Grundstellung ist.
      const q = l.strecken[id]!, g = st.gegen, aus = q.erlaubnis === 'eigen' ? v : -v, [ex, ey] = z.erlaubnis, rot = q.vorgeblockt || l.abschnitte[st.abschnitt]!.belegt || l.fahrstrassen.some(k => k.strecke === id || (!!g && k.strecke === g));
      this.feld(ex - 5, ey - 3, 10, 6, f.grund!); this.flaeche([[ex + 3.4 * aus, ey], [ex - 2.8 * aus, ey - 3.2], [ex - 2.8 * aus, ey + 3.2]], rot ? f.besetzt! : f.frei!);
    }
    const fs = l.fahrstrassen.find(q => q.ziel === id && q.art === 'zug' && q.phase === 'festgelegt'); if (this.lupe) this.melder(z.zfm, 'zfm', !!fs && (fs.dwegSeit === null || blink));
    if (!this.lupe) { const p = x + 5 * v; if (z.art === 'zug') { this.feld(p - 4, z.ort[1] - 4, 8, 8, f.grund!); this.flaeche([[p + 3.4 * v, z.ort[1]], [p - 2.6 * v, z.ort[1] - 3.6], [p - 2.6 * v, z.ort[1] + 3.6]], f.ziel!); } return; }
    if (z.art === 'zug') {
      const b = this.breite(z.name, 7) + 2.6, bx = v > 0 ? x - 4 - b : x + 4, fest = !!fs; this.feld(bx, y - 4, b, 8, fest ? f.zug! : f.weiss!); this.text(z.name, [bx + b / 2, y], f.grund!, 7);
      const tx = v > 0 ? x - 3.4 : x + 3.4; this.flaeche([[tx + 5.4 * v, y], [tx, y - 3.2], [tx, y + 3.2]], f.ziel!);
    } else {
      this.c.fillStyle = f.ziel!; this.c.beginPath(); this.c.arc(x + 16 * v, y, 3.1, v > 0 ? -Math.PI / 2 : Math.PI / 2, v > 0 ? Math.PI / 2 : Math.PI * 1.5); this.c.fill(); this.feld(Math.min(x + 14 * v, x + 16 * v), y - 3.1, 2, 6.2, f.ziel!);
      this.text(z.name, [x + 12.6 * v, y], f.weiss!, 7.8, v > 0 ? 'right' : 'left');
    }
  }

  private uebergang(id: string, b: Lupenbild['bahnuebergaenge'][string], l: Lage, blink: boolean) {
    const f = this.f, u = l.bue[id]!, d = this.auf.bahnuebergaenge!.find(x => x.id === id)!, [x, y] = b.ort, farbe = this.lupe ? f.frei! : f.weiss!;
    const weg = this.farbe(d.abschnitt, l), stark = this.stark(d.abschnitt, l), laeuft = !u.zu && u.rest > 0, rand = u.dauer && u.zu ? f.besetzt! : farbe, offen = (u.zu && !u.dauer) || laeuft || u.frei;
    this.feld(x - 4, b.oben, 8, b.unten - b.oben, f.grund!); this.c.strokeStyle = rand; this.c.lineWidth = 1.2; this.c.strokeRect(x - 3.4, b.oben, 6.8, b.unten - b.oben); this.linie([[x, b.oben + 1], [x, b.unten - 1]], rand, 0.7, [2, 1.6]);
    // Offen liegt der Übergang über dem Gleis, geschlossen und überwacht läuft das Gleis durch.
    if (offen) { this.feld(x - 5, y - 3, 10, 6, f.grund!); if (u.zu) this.linie([[x - 5, y], [x + 5, y]], weg, stark); else { this.linie([[x - 5, y], [x - 3.6, y]], weg, stark); this.linie([[x + 3.6, y], [x + 5, y]], weg, stark); if (u.frei || blink) this.linie([[x - 2.2, y], [x + 2.2, y]], u.frei ? weg : f.weiss!, u.frei ? DICK : DUENN); } }
    this.text(d.name, [x, b.oben - 5], ((u.zu && !u.dauer) || laeuft) && this.lupe ? f.besetzt! : farbe, 7);
    if (this.lupe && u.autoAus) this.text('A', [x, b.oben + 5], f.besetzt!, 6.6, 'center', true);
    if (this.lupe && u.zeit) this.text('Z', [x, b.unten + 6], f.besetzt!, 8, 'center', true);
  }

  /** Vor dem Verarbeiten werden Start, Ziel und Fahrweg gerahmt. */
  private rahme(l: Lage) {
    const e = l.platz.eingabe.replace(/^S,/, ''), t = this.trenner.find(q => e.includes(q)), [start, ziel] = t ? e.split(t) : [e, ''];
    const fs = this.auf.fahrstrassen?.find(q => q.id === e), gruen = t === this.trenner[1] ? this.f.rangier! : this.f.zug!;
    if (fs) for (const id of [...fs.fahrweg]) {
      const g = Object.entries(this.a.gleise).find(([k, q]) => (q.id ?? k) === id)?.[1], w = this.a.weichen[id];
      const wege: Punkt[][] = g ? [g.weg] : w ? [[w.spitze, w.knoten, ...w[this.schenkel(id, fs.fahrweg)]]] : [];
      for (const p of wege) { this.linie(p, gruen, 7); this.linie(p, this.f.grund!, 5.6); }
    }
    for (const id of [start, ziel]) { const s = id ? this.a.signale[id] : undefined, z = id ? this.a.ziele[id] : undefined, o = s?.ort ?? z?.ort; if (!o) continue; const r = s ? this.auf.signale.find(q => q.id === id)!.richtung : z!.richtung, v = this.v(r), y = o[1] + (v > 0 ? 9.5 : -11.5); this.c.strokeStyle = gruen; this.c.lineWidth = 0.8; this.c.strokeRect(s ? Math.min(o[0] + 1.5 * v, o[0] - 18.6 * v) : z!.art === 'zug' ? o[0] - 7 : Math.min(o[0] + 10 * v, o[0] + 21 * v), y - 5.5, s ? 20.1 : z!.art === 'zug' ? 14 : 11, 11); }
  }
  private schenkel(id: string, weg: string[]): 'plus' | 'minus' {
    const w = this.a.weichen[id]!, ende = (p: Punkt) => weg.some(q => q !== id && (this.a.gleise[q]?.weg.some(k => k[0] === p[0] && k[1] === p[1]) || (this.a.weichen[q] && this.a.weichen[q]!.spitze[0] === p[0] && this.a.weichen[q]!.spitze[1] === p[1])));
    return ende(w.minus.at(-1)!) ? 'minus' : 'plus';
  }

  treffer(px: number, py: number): Treffer | null {
    const x = (px - this.dx) / this.m, y = (py - this.dy) / this.m; let best: Treffer | null = null, d = 11;
    const pruefe = (qx: number, qy: number, t: Treffer) => { const e = Math.hypot((qx - x) * 0.8, qy - y); if (e < d) { d = e; best = t; } };
    for (const s of this.auf.signale) { const g = this.a.signale[s.id]; if (!g) continue; const v = this.v(s.richtung), sy = this.lupe ? g.ort[1] + (v > 0 ? 9.5 : -11.5) : g.ort[1]; for (const q of this.lupe ? [4, 12, 20] : [2]) pruefe(g.ort[0] - q * v, sy, { art: 'signal', id: s.id, unten: g.form === 'sperr' || (g.form === 'lang' && y > sy + 0.6) }); }
    for (const [id, z] of Object.entries(this.a.ziele)) if (z.erlaubnis) for (const q of [-4, 0, 4]) pruefe(z.erlaubnis[0] + q, z.erlaubnis[1], { art: 'erlaubnis', id, unten: false });
    for (const [k, g] of Object.entries(this.a.gleise)) if (g.nummer) for (const q of [-8, 0, 8]) pruefe(g.nummer[0] + q, g.nummer[1], { art: 'abschnitt', id: g.id ?? k, unten: false });
    for (const [id, p] of this.felder()) for (const q of this.lupe ? [16, 25] : [11]) for (const e of [-8, 0, 8]) pruefe(p[0] + e, p[1] + q, { art: 'anbieten', id, unten: false });
    for (const [id, z] of Object.entries(this.a.ziele)) { const v = this.v(z.richtung), zy = this.lupe ? z.ort[1] + (v > 0 ? 10 : -12) : z.ort[1]; for (const q of z.art === 'zug' ? (this.lupe ? [-14, -5, 2] : [5]) : [0, 14]) pruefe(z.ort[0] + q * v, zy, { art: 'ziel', id, unten: false }); }
    for (const [id, w] of Object.entries(this.a.weichen)) { pruefe(w.knoten[0], w.knoten[1], { art: 'weiche', id, unten: false }); pruefe(w.name[0], w.name[1], { art: 'weiche', id, unten: false }); }
    for (const [id, b] of Object.entries(this.a.bahnuebergaenge)) for (const q of [b.oben - 5, b.oben + 4, b.unten - 4]) pruefe(b.ort[0], q, { art: 'bue', id, unten: false });
    for (const [id, s] of Object.entries(this.a.schluessel ?? {})) for (const q of [-8, 0]) pruefe(s.ort[0] + q, s.ort[1], { art: 'schluessel', id, unten: false });
    for (const q of this.a.titel) if (Math.abs(x - q.ort[0]) < (this.lupe ? 60 : 38) && Math.abs(y - q.ort[1]) < 8) return { art: 'bahnhof', id: q.bahnhof, unten: false };
    if (!best) for (const [k, g] of Object.entries(this.a.gleise)) if (x >= g.weg[0]![0] && x <= g.weg.at(-1)![0] && Math.abs(y - g.weg[0]![1]) < 6) best = { art: 'abschnitt', id: g.id ?? k, unten: false };
    return best;
  }
}
