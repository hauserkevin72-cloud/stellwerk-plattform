import { Gleisbild, type Aufbau, type Lage } from './gleisbild.ts';
import type { Ansicht, Bauartprofil, Punkt } from '../kern/typen.ts';

/** Lasttest: zeichnet ein Gleisbild aus vielen Kopien des Testbahnhofs und misst die Zeit je Bild. */
export function messung(app: HTMLElement, a: Ansicht, auf: Aufbau, profil: Bauartprofil, l: Lage) {
  const spalten = 10, zeilen = 10, gross: Ansicht = { breite: a.breite * spalten, hoehe: a.hoehe * zeilen, gleise: {}, weichen: {}, signale: {}, ziele: {}, zugnummern: {}, texte: [] };
  const lage: Lage = { ...l, abschnitte: {}, weichen: {}, signale: {}, fahrstrassen: [], zuege: [] }, aufbau: Aufbau = { signale: [], strecken: [], halttafeln: [] };
  for (let i = 0; i < spalten * zeilen; i++) {
    const v = ([x, y]: Punkt): Punkt => [x + (i % spalten) * a.breite, y + Math.floor(i / spalten) * a.hoehe];
    for (const [k, p] of Object.entries(a.gleise)) gross.gleise[k + '_' + i] = p.map(v);
    for (const [k, w] of Object.entries(a.weichen)) { gross.weichen[k + '_' + i] = { spitze: v(w.spitze), plus: v(w.plus), minus: v(w.minus) }; lage.weichen[k + '_' + i] = l.weichen[k]!; }
    for (const [k, p] of Object.entries(a.signale)) { gross.signale[k + '_' + i] = v(p); lage.signale[k + '_' + i] = l.signale[k]!; }
    for (const [k, x] of Object.entries(l.abschnitte)) lage.abschnitte[k + '_' + i] = x;
    aufbau.signale.push(...auf.signale.map(s => ({ ...s, id: s.id + '_' + i })));
  }
  const g = new Gleisbild(gross, aufbau, profil.farben, true), d = document.createElement('div'), aus = document.createElement('div');
  d.className = 'bild'; d.append(g.canvas); aus.className = 'leiste'; app.append(d, aus);
  const n = Object.keys(gross.gleise).length + Object.keys(gross.weichen).length + aufbau.signale.length, zeiten: number[] = []; let vor = performance.now();
  const bild = () => {
    const t = performance.now(); g.zeichne(lage); g.canvas.getContext('2d')!.getImageData(0, 0, 1, 1); zeiten.push(performance.now() - t);
    if (zeiten.length === 200) { zeiten.sort((x, y) => x - y); aus.textContent = `${n} Elemente: Zeichnen im Mittel ${zeiten[100]!.toFixed(1)} ms, langsamste 5 % ab ${zeiten[190]!.toFixed(1)} ms, ${(200000 / (performance.now() - vor)).toFixed(0)} Bilder je Sekunde`; document.title = aus.textContent; zeiten.length = 0; vor = performance.now(); }
    requestAnimationFrame(bild);
  };
  requestAnimationFrame(bild);
}
