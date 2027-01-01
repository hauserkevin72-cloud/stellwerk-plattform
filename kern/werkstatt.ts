// Macht aus dem Bauplan eines Erstellers ein Stellwerkspaket: Weichen, Abschnitte, Signale, Fahrstraßen mit Durchrutschweg und Flankenschutz, Gleisbild und Fahrplan.
import { TAGESBEGINN, kuerzelFuer, ort, punkt, signalOrt, type Bauplan, type Kante, type Ort } from './bauplan.ts';
import { pruefePaket } from './pruefung.ts';
import type { AbschnittDaten, Ansicht, FahrplanEintrag, FahrstrassenDaten, Lage, Lupenbild, Punkt, Richtung, SignalDaten, Stellwerkspaket, WeichenDaten } from './typen.ts';

/** `ort` nennt den Rasterpunkt, `zug` die Zeile im Fahrplan, `hilfe` was das Programm selbst beheben kann. */
export interface Befund { art: 'fehler' | 'hinweis'; text: string; ort?: string; zug?: number; hilfe?: 'signale' }
export interface Fahrweg { id: string; art: 'zug' | 'rangier'; start: string; ziel: string; vmax: number; aus: boolean; wege: number; weg: number; dweg: string[]; kannDweg: boolean; ueber: string[]; kanten: Kante[] }
export interface Ergebnis {
  paket: Stellwerkspaket | null; befunde: Befund[]; fahrwege: Fahrweg[];
  /** Was der Editor anzeigt: Namen und errechnete Werte je Ort. */
  weichen: Record<Ort, { id: string; name: string }>; abschnitte: { id: string; name: string; art: 'gleis' | 'strecke'; kanten: Kante[]; laenge: number; vmax: number; bahnsteig: boolean; bahnhofsgleis: boolean; anker: Kante }[]; signale: Record<string, { id: string; art: 'haupt' | 'sperr' }>;
}

interface Knoten { x: number; y: number; l: Kante[]; r: Kante[] }
interface Stueck { kanten: Kante[]; von: Ort; bis: Ort; seite: Richtung | null; id: string; frei: boolean }
const ende = (k: Kante): Ort => { const [x, y, d] = punkt(k); return ort(x + 1, y + d); }, anfang = (k: Kante): Ort => { const [x, y] = punkt(k); return ort(x, y); };
const gegen = (r: Richtung): Richtung => r === 'ost' ? 'west' : 'ost';
const DWEG_AUFLOESUNG = 40;

function netz(p: Bauplan) {
  const k = new Map<Ort, Knoten>(), hole = (o: Ort) => { let n = k.get(o); if (!n) { const [x, y] = punkt(o); n = { x, y, l: [], r: [] }; k.set(o, n); } return n; };
  for (const e of p.kanten) { hole(anfang(e)).r.push(e); hole(ende(e)).l.push(e); } return k;
}
const istWeiche = (n: Knoten | undefined) => !!n && n.l.length + n.r.length === 3 && !!n.l.length && !!n.r.length;
const durch = (n: Knoten | undefined) => n?.l.length === 1 && n.r.length === 1;

/** Setzt Einfahrsignale an jede Strecke und Ausfahrsignale an beide Enden der Bahnhofsgleise. Vorhandene Signale bleiben. */
export function schlageSignaleVor(p: Bauplan): number {
  const k = netz(p); let neu = 0;
  const setze = (o: Ort, r: Richtung) => { const n = k.get(o)!, s = signalOrt(n.x, n.y, r); if (!durch(n) || p.signale[s]) return; p.signale[s] = { art: 'haupt', name: '' }; neu++; };
  const waagerecht = (e: Kante | undefined) => !!e && punkt(e)[2] === 0;
  for (const [o, n] of k) for (const e of n.r) {
    if (durch(n)) continue; const weg = [e]; let z = k.get(ende(e))!; while (durch(z)) { weg.push(z.r[0]!); z = k.get(ende(z.r[0]!))!; }
    const bis = ende(weg.at(-1)!), l = weg.length, wl = istWeiche(n), wr = istWeiche(z), sl = !!p.strecken[o], sr = !!p.strecken[bis], orte = weg.slice(1).map(anfang), hat = (r: Richtung) => orte.some(q => p.signale[`${q},${r}`]?.art === 'haupt');
    if (sl && sr) { if (l >= 8) { if (!hat('ost')) { setze(orte[3]!, 'ost'); setze(orte.at(-5)!, 'ost'); } if (!hat('west')) { setze(orte.at(-4)!, 'west'); setze(orte[4]!, 'west'); } } continue; }
    if (sl || sr) { if (l < 2) continue; if (sl && !hat('ost')) setze(orte[Math.max(0, wr ? l - 4 : Math.min(3, l - 2))]!, 'ost'); if (sr && !hat('west')) setze(orte[wl ? Math.min(l - 2, 2) : Math.max(0, l - 5)]!, 'west');
      // Ohne Weiche bis zum Prellbock: Das Bahnhofsgleis braucht noch ein Ausfahrsignal.
      if (!wl && !wr && l >= 7) { if (sl && !hat('west')) setze(orte[l - 6]!, 'west'); if (sr && !hat('ost')) setze(orte[4]!, 'ost'); } continue; }
    if (l < 5 || !(wl || wr)) continue;
    // Das Signal steht am Ende des geraden Gleises, vor dem ersten schrägen Stück zur Weiche.
    if (wr && !hat('ost')) { let i = l - 1; while (i > 1 && !waagerecht(weg[i])) i--; setze(anfang(weg[Math.min(i + 1, l - 1)]!), 'ost'); }
    if (wl && !hat('west')) { let i = 0; while (i < l - 2 && !waagerecht(weg[i])) i++; setze(anfang(weg[Math.max(i, 1)]!), 'west'); }
  }
  return neu;
}

/** Rechnet den Bauplan um. Fehlende Namen vergibt das Programm und trägt sie in den Plan ein, damit sie bei späteren Änderungen gleich bleiben. */
export function baue(p: Bauplan): Ergebnis {
  const befunde: Befund[] = [], fehler = (text: string, o?: string, mehr: Partial<Befund> = {}) => { befunde.push({ art: 'fehler', text, ...(o ? { ort: o } : {}), ...mehr }); }, hinweis = (text: string, o?: string, mehr: Partial<Befund> = {}) => { befunde.push({ art: 'hinweis', text, ...(o ? { ort: o } : {}), ...mehr }); };
  const e: Ergebnis = { paket: null, befunde, fahrwege: [], weichen: {}, abschnitte: [], signale: {} }; p.kanten = [...new Set(p.kanten)]; const k = netz(p);
  if (!p.kanten.length) { fehler('Zeichne zuerst ein Gleis oder beginne mit dem Assistenten.'); return e; }

  // ---------- Form des Gleisplans ----------
  for (const [o, n] of k) {
    if (n.l.length > 1 && n.r.length > 1) fehler('Hier kreuzen sich Gleise. Kreuzungen gibt es noch nicht, setze zwei Weichen nebeneinander.', o);
    else if (n.l.length + n.r.length > 3) fehler('Hier treffen sich zu viele Gleise. Eine Weiche hat genau drei.', o);
    else if ((n.l.length === 2 && !n.r.length) || (n.r.length === 2 && !n.l.length)) fehler('Hier laufen zwei Gleise zusammen, aber keines geht weiter.', o);
  }
  const da = new Set(p.kanten); for (const q of p.kanten) { const [x, y, d] = punkt(q); if (d === 1 && da.has(`${x},${y + 1},-1`)) fehler('Hier kreuzen sich zwei schräge Gleise. Verschiebe eines davon.', ort(x, y)); }
  if (befunde.length) return e;
  for (const s of Object.keys(p.signale)) { const o = s.slice(0, s.lastIndexOf(',')); if (!k.has(o)) delete p.signale[s]; else if (!durch(k.get(o))) fehler(istWeiche(k.get(o)) ? 'Ein Signal kann nicht auf einer Weiche stehen. Rücke es ein Feld weiter.' : 'Ein Signal kann nicht am Gleisende stehen.', o); }
  for (const o of Object.keys(p.strecken)) if (!k.has(o) || k.get(o)!.l.length + k.get(o)!.r.length !== 1) delete p.strecken[o];
  for (const o of Object.keys(p.weichen)) if (!istWeiche(k.get(o))) delete p.weichen[o];
  for (const was of ['gleise', 'uebergaenge'] as const) for (const q of Object.keys(p[was])) if (!da.has(q)) delete p[was][q];

  const hatSignal = (o: Ort, r?: Richtung) => r ? !!p.signale[`${o},${r}`] : !!p.signale[`${o},ost`] || !!p.signale[`${o},west`];
  const grenze = (o: Ort) => !durch(k.get(o)) || hatSignal(o), stuecke: Stueck[] = [], zu = new Map<Kante, Stueck>();
  for (const [o, n] of k) if (grenze(o)) for (const q of n.r) { const kanten = [q]; while (!grenze(ende(kanten.at(-1)!))) kanten.push(k.get(ende(kanten.at(-1)!))!.r[0]!); const s: Stueck = { kanten, von: o, bis: ende(kanten.at(-1)!), seite: null, id: '', frei: false }; stuecke.push(s); for (const x of kanten) zu.set(x, s); }
  stuecke.sort((a, b) => punkt(a.von)[0] - punkt(b.von)[0] || punkt(a.von)[1] - punkt(b.von)[1]);
  for (const s of stuecke) { const l = !!p.strecken[s.von], r = !!p.strecken[s.bis]; if (l && r) fehler('Zwischen den beiden Strecken fehlen Signale. „Signale vorschlagen“ setzt sie für dich.', s.von, { hilfe: 'signale' }); s.seite = l ? 'west' : r ? 'ost' : null; }
  const wl = (s: Stueck) => istWeiche(k.get(s.von)), wr = (s: Stueck) => istWeiche(k.get(s.bis)), anStrecke = (s: Stueck) => [...k.get(s.von)!.l, ...k.get(s.bis)!.r].some(q => !!zu.get(q)?.seite), direkt = new Set<string>();
  for (const s of stuecke) {
    // Kurze Stücke an einer Weiche bekommen keinen eigenen Abschnitt, sie gehören zur Weiche.
    const eigen = s.seite || !(wl(s) || wr(s)) || s.kanten.length > 2 || s.kanten.some(q => p.gleise[q]?.bahnsteig || p.uebergaenge[q]) || !k.get(s.von)!.l.length || !k.get(s.bis)!.r.length || hatSignal(s.bis, 'ost') || hatSignal(s.von, 'west') || (!(wl(s) && wr(s)) && anStrecke(s)), paar = s.von + s.bis;
    s.frei = !eigen && !(wl(s) && wr(s) && direkt.has(paar)); if (s.frei && wl(s) && wr(s)) direkt.add(paar);
  }

  // ---------- Namen ----------
  if (!p.zuege.length && !Object.keys(p.fahrstrassen).length) for (const x of [...Object.values(p.gleise), ...Object.values(p.weichen), ...Object.values(p.signale)]) if (x.auto) x.name = '';
  const vergeben = new Set<string>(), nimm = (id: string, o: string, was: string) => { if (vergeben.has(id)) fehler(`${was} gibt es schon. Wähle eine andere Bezeichnung.`, o); vergeben.add(id); return id; };
  const frei = (belegt: Set<string>, von: number) => { let n = von; while (belegt.has(String(n))) n++; belegt.add(String(n)); return String(n); };
  const weichenOrte = [...k].filter(([, n]) => istWeiche(n)).sort(([, a], [, b]) => a.x - b.x || a.y - b.y).map(([o]) => o), wNamen = new Set(weichenOrte.map(o => p.weichen[o]?.name).filter(x => !!x) as string[]);
  for (const o of weichenOrte) { const w = (p.weichen[o] ??= { name: '' }); if (!w.name) { w.name = frei(wNamen, 1); w.auto = true; } e.weichen[o] = { id: nimm('W' + w.name, o, `Weiche ${w.name}`), name: w.name }; }
  const abschnitte = stuecke.filter(s => !s.frei), bahnhofsgleis = (s: Stueck) => !s.seite && (p.signale[`${s.bis},ost`]?.art === 'haupt' || p.signale[`${s.von},west`]?.art === 'haupt' || s.kanten.some(q => p.gleise[q]?.bahnsteig)), anker = (s: Stueck) => { const alle = s.kanten.filter(q => p.gleise[q]); for (const q of alle.slice(1)) delete p.gleise[q]; return alle[0] ?? s.kanten[Math.floor(s.kanten.length / 2)]!; };
  const gNamen = new Set(abschnitte.flatMap(s => s.kanten.map(q => p.gleise[q]?.name ?? '')).filter(Boolean)), nachZeile = abschnitte.filter(s => !s.seite).sort((a, b) => punkt(anker(a))[1] - punkt(anker(b))[1] || punkt(a.von)[0] - punkt(b.von)[0]);
  for (const bf of [true, false]) for (const s of nachZeile) if (bahnhofsgleis(s) === bf) { const a = anker(s), g = (p.gleise[a] ??= { name: '' }); if (!g.name) { g.name = frei(gNamen, bf ? 1 : 11); g.auto = true; } if (Number(g.name) > 99) fehler('Es gibt zu viele Gleisabschnitte. Mehr als 99 gehen nicht.', s.von); s.id = nimm('G' + g.name, s.von, `Gleis ${g.name}`); }
  const kz = Object.values(p.strecken).map(s => s.kuerzel).filter(Boolean); for (const s of abschnitte) if (s.seite) { const o = s.seite === 'west' ? s.von : s.bis, d = p.strecken[o]!; if (!d.nachbar.trim()) fehler('Gib dem Nachbarbahnhof einen Namen.', o); if (!d.kuerzel) { d.kuerzel = kuerzelFuer(d.nachbar, kz); kz.push(d.kuerzel); } nimm(d.kuerzel, o, `Das Kürzel ${d.kuerzel}`); s.id = nimm(`S${d.kuerzel}`, o, `Die Strecke ${d.kuerzel}`); }

  const abschnittAm = (o: Ort, r: Richtung) => zu.get(r === 'ost' ? k.get(o)!.l[0]! : k.get(o)!.r[0]!)!;
  const sOrte = Object.keys(p.signale).map(s => { const o = s.slice(0, s.lastIndexOf(',')), r = s.slice(s.lastIndexOf(',') + 1) as Richtung; return { s, o, r, d: p.signale[s]!, am: abschnittAm(o, r), x: punkt(o)[0], y: punkt(o)[1] }; }).sort((a, b) => a.x - b.x || a.y - b.y), sNamen = new Set(sOrte.map(q => q.d.name).filter(Boolean));
  const buchstabe = (l: string) => { for (const c of l) if (!sNamen.has(c)) { sNamen.add(c); return c; } for (let i = 1; ; i++) if (!sNamen.has(l[0]! + i)) { sNamen.add(l[0]! + i); return l[0]! + i; } };
  for (const q of sOrte) {
    if (!q.d.name) { if (q.d.art === 'sperr') { q.d.name = 'L' + frei(new Set([...sNamen].filter(n => /^L\d+$/.test(n)).map(n => n.slice(1))), 1); } else if (q.am.seite) q.d.name = buchstabe(q.r === 'ost' ? 'ABCDE' : 'FGHJK'); else { const g = (q.r === 'ost' ? 'N' : 'P') + q.am.id.slice(1); q.d.name = sNamen.has(g) ? buchstabe(q.r === 'ost' ? 'R' : 'S') : g; } sNamen.add(q.d.name); q.d.auto = true; }
    e.signale[q.s] = { id: nimm(q.d.name, q.o, `Signal ${q.d.name}`), art: q.d.art };
  }
  if (befunde.some(b => b.art === 'fehler')) return e;

  // ---------- Verbindungen ----------
  const wId = (o: Ort) => e.weichen[o]!.id;
  /** Nächstes Element hinter dem Gleisstück `q`, vom Punkt `o` aus gesehen. */
  const element = (o: Ort, q: Kante | undefined): string | null => { for (let n = 0; q && n < 9; n++) { const s = zu.get(q)!; if (!s.frei) return s.id; const weit = s.von === o ? s.bis : s.von; if (istWeiche(k.get(weit))) return wId(weit); const w = k.get(weit)!; q = s.von === o ? w.r[0] : w.l[0]; o = weit; } return null; };
  const BF = '1', uebergang = new Map<string, Kante>();
  const ab: AbschnittDaten[] = abschnitte.map(s => {
    const nach = (o: Ort, aussen: Kante | undefined) => istWeiche(k.get(o)) ? wId(o) : element(o, aussen), g = p.gleise[anker(s)], west = nach(s.von, k.get(s.von)!.l[0]), ost = nach(s.bis, k.get(s.bis)!.r[0]);
    if (s.seite) return { id: s.id, art: 'strecke', laenge: p.strecken[s.seite === 'west' ? s.von : s.bis]!.laenge, west, ost };
    return { id: s.id, art: 'gleis', laenge: g?.laenge ?? (bahnhofsgleis(s) ? 400 : Math.max(100, s.kanten.length * 50)), west, ost, bahnhof: BF, ...(g?.bahnsteig ? { bahnsteig: true } : {}) };
  });
  const wd: WeichenDaten[] = weichenOrte.map(o => {
    const n = k.get(o)!, west = n.l.length === 1, sp = west ? n.l[0]! : n.r[0]!, arme = west ? n.r : n.l, d = punkt(sp)[2], gerade = arme.find(q => punkt(q)[2] === d) ?? arme.find(q => punkt(q)[2] === 0) ?? arme[0]!, schraeg = arme.find(q => q !== gerade)!;
    return { id: wId(o), laenge: 75, spitze: west ? 'west' : 'ost', spitzeNach: element(o, sp)!, plus: element(o, gerade)!, minus: element(o, schraeg)!, laufzeit: 6, bahnhof: BF };
  });
  const A = new Map(ab.map(x => [x.id, x])), W = new Map(wd.map(x => [x.id, x])), signale: SignalDaten[] = sOrte.map(q => ({ id: q.d.name, art: q.d.art === 'sperr' ? 'sperr' : q.am.seite ? 'einfahr' : 'ausfahr', abschnitt: q.am.id, richtung: q.r }));
  for (const q of sOrte) if (q.am.seite === q.r) fehler('Dieses Signal zeigt vom Bahnhof weg auf die freie Strecke. Setze es näher an den Bahnhof oder entferne es.', q.o);
  const strecken: Stellwerkspaket['strecken'] = [], streckeVon = new Map<string, string>();
  for (const s of abschnitte) if (s.seite) { const o = s.seite === 'west' ? s.von : s.bis, d = p.strecken[o]!; strecken.push({ id: d.kuerzel, abschnitt: s.id, nachbar: d.nachbar.trim(), seite: s.seite, vmax: d.vmax, erlaubnisZuBeginn: d.erlaubnis, bahnhof: BF }); streckeVon.set(s.id, d.kuerzel); if (!signale.some(x => x.art === 'einfahr' && x.abschnitt === s.id)) hinweis(`Von ${d.nachbar} her fehlt ein Einfahrsignal. Von dort kann kein Zug kommen.`, o, { hilfe: 'signale' }); }
  if (!strecken.length) fehler('Es fehlt eine Strecke. Wähle „Strecke anschließen“ und klicke ein offenes Gleisende an.');
  for (const [q, u] of Object.entries(p.uebergaenge)) { const s = zu.get(q)!; if (s.seite) { fehler('Ein Bahnübergang muss zwischen Einfahrsignal und Bahnhof liegen, nicht auf der freien Strecke.', anfang(q)); continue; } if (uebergang.has(s.id)) { fehler('In einem Gleisabschnitt geht nur ein Bahnübergang.', anfang(q)); continue; } if (p.bauart !== 'l90') hinweis('Bahnübergänge zeigt nur die Bauart L90 an.', anfang(q)); uebergang.set(s.id, q); void u; }
  const signalAn = (id: string, r: Richtung, art?: 'haupt') => signale.find(x => x.abschnitt === id && x.richtung === r && (!art || x.art !== 'sperr'));
  // Zielpunkte ohne Signal: vor dem Prellbock und für Rangierfahrten vor der freien Strecke.
  const halttafeln: Stellwerkspaket['halttafeln'] = [], prellbock = new Map<string, Richtung>();
  for (const x of ab) if (x.art === 'gleis') for (const r of ['west', 'ost'] as const) {
    if (x[r] === null) { halttafeln.push({ id: nimm(`H${x.id.slice(1)}${prellbock.has(x.id) ? 'A' : ''}`, '', 'Zielpunkt'), abschnitt: x.id, richtung: r }); prellbock.set(x.id, r); }
    else if (streckeVon.has(x[r]!) && !signalAn(x.id, r)) { const es = signalAn(x[r]!, gegen(r), 'haupt'); let n = 'R' + (es?.id ?? streckeVon.get(x[r]!)!); while (vergeben.has(n)) n += 'A'; halttafeln.push({ id: nimm(n, '', 'Zielpunkt'), abschnitt: x.id, richtung: r }); }
  }

  // ---------- Fahrstraßen ----------
  const vWeiche = (id: string) => p.weichen[weichenOrte.find(o => wId(o) === id)!]?.vmax ?? 60, vGleis = (id: string) => { const s = abschnitte.find(x => x.id === id)!; return p.gleise[anker(s)]?.vmax ?? 100; };
  const weiter = (id: string, r: Richtung): { nach: string; lage?: Lage }[] => { const g = A.get(id); if (g) return g[r] === null ? [] : [{ nach: g[r]! }]; const w = W.get(id)!; return w.spitze === r ? [{ nach: w.spitzeNach }] : [{ nach: w.plus, lage: 'plus' }, { nach: w.minus, lage: 'minus' }]; };
  /** Lage einer Weiche, die aus Richtung `von` stumpf befahren wird. */
  const stumpf = (id: string, r: Richtung, von: string): Lage | null => { const w = W.get(id); return w && w.spitze === r ? (w.plus === von ? 'plus' : 'minus') : null; };
  interface Weg { fahrweg: string[]; lagen: Record<string, Lage>; ziel: string; strecke?: string; zwischen: string[] }
  function suche(start: SignalDaten, rangier: boolean): Weg[] {
    const r = start.richtung, l: Weg[] = [];
    const geh = (von: string, id: string, w: Omit<Weg, 'ziel'>) => {
      if (l.length > 400) return; if (streckeVon.has(id)) { const st = streckeVon.get(id)!; if (rangier) { const t = halttafeln.find(h => h.abschnitt === von && h.richtung === r); if (t) l.push({ ...w, ziel: t.id }); } else if (w.fahrweg.length) l.push({ ...w, ziel: st, strecke: st }); return; }
      const lage = stumpf(id, r, von), n = { fahrweg: [...w.fahrweg, id], lagen: { ...w.lagen, ...(lage ? { [id]: lage } : {}) }, zwischen: w.zwischen }, s = A.has(id) ? signalAn(id, r) : undefined;
      if (s && (rangier || s.art !== 'sperr')) { l.push({ ...n, ziel: s.id }); return; } if (s) n.zwischen = [...n.zwischen, s.id];
      const auf = weiter(id, r); if (!auf.length) { const t = halttafeln.find(h => h.abschnitt === id && h.richtung === r); if (t) l.push({ ...n, ziel: t.id }); return; }
      for (const a of auf) geh(id, a.nach, a.lage ? { ...n, lagen: { ...n.lagen, [id]: a.lage } } : n);
    };
    for (const a of weiter(start.abschnitt, r)) geh(start.abschnitt, a.nach, { fahrweg: [], lagen: {}, zwischen: [] }); return l;
  }
  /** Hinter dem Ziel: die Weichen bis zum nächsten Gleisabschnitt, sonst das erste Gleis. Die Strecke gehört nie dazu. */
  function durchrutsch(ziel: SignalDaten): { weg: string[]; lagen: Record<string, Lage> } {
    const weg: string[] = [], lagen: Record<string, Lage> = {}; let von = ziel.abschnitt, a = weiter(von, ziel.richtung)[0];
    while (a && !streckeVon.has(a.nach) && weg.length < 8) { const id = a.nach; if (A.has(id) && weg.some(x => W.has(x))) break; const s = stumpf(id, ziel.richtung, von); if (s) lagen[id] = s; weg.push(id); if (A.has(id) && signalAn(id, ziel.richtung)) break; const auf = weiter(id, ziel.richtung); a = auf[0]; if (a?.lage) lagen[id] = a.lage; von = id; }
    return { weg, lagen };
  }
  /** Was von der Seite in den Fahrweg fahren könnte: Signale, die Halt zeigen müssen, und Weichen, die weg weisen müssen. */
  function flanke(w: Weg, r: Richtung, dweg: Record<string, Lage>) {
    const sig = new Set<string>(), schutz: Record<string, Lage> = {}, geh = (von: string, id: string, hin: Richtung, tiefe: number) => {
      if (tiefe > 20 || w.fahrweg.includes(id)) return; const we = W.get(id);
      if (we) { if (we.spitze === hin) { if (!dweg[id]) schutz[id] = we.plus === von ? 'minus' : 'plus'; return; } for (const a of weiter(id, hin)) geh(id, a.nach, hin, tiefe + 1); return; }
      const s = signalAn(id, gegen(hin)); if (s) { sig.add(s.id); return; } if (streckeVon.has(id)) return; for (const a of weiter(id, hin)) geh(id, a.nach, hin, tiefe + 1);
    };
    for (const id of w.fahrweg) { const we = W.get(id); if (we) geh(id, w.lagen[id] === 'plus' ? we.minus : we.plus, we.spitze === r ? gegen(r) : r, 0); } return { sig: [...sig], schutz };
  }
  /** Gleisstücke eines Wegs, samt den kurzen Stücken an den Weichen in der gewählten Lage. */
  const kantenVon = (w: Weg) => w.fahrweg.flatMap(id => { if (A.has(id)) return abschnitte.find(s => s.id === id)!.kanten; const o = weichenOrte.find(x => wId(x) === id)!, n = k.get(o)!, d = W.get(id)!, arme = d.spitze === 'west' ? n.r : n.l, sp = d.spitze === 'west' ? n.l[0]! : n.r[0]!; return [sp, ...arme.filter(q => element(o, q) === d[w.lagen[id]!])].flatMap(q => { const s = zu.get(q)!; return s.frei ? s.kanten : []; }); });
  const fs: FahrstrassenDaten[] = [], bekannt = new Set<string>();
  for (const s of signale) for (const rangier of [false, true]) {
    if (rangier ? s.art === 'einfahr' : s.art === 'sperr') continue; const gruppen = new Map<string, Weg[]>(); for (const w of suche(s, rangier)) gruppen.set(w.ziel, [...gruppen.get(w.ziel) ?? [], w]);
    for (const [ziel, wege] of gruppen) {
      const krumm = (w: Weg) => w.fahrweg.filter(x => w.lagen[x] === 'minus').length; wege.sort((a, b) => krumm(a) - krumm(b) || a.fahrweg.length - b.fahrweg.length);
      const id = s.id + (rangier ? '-' : '.') + ziel, o = p.fahrstrassen[id] ?? {}, nr = Math.min(o.weg ?? 0, wege.length - 1), w = wege[nr]!, zs = signale.find(x => x.id === ziel), d = !rangier && zs ? durchrutsch(zs) : { weg: [], lagen: {} }, mit = o.ohneDweg ? { weg: [], lagen: {} } : d, fl = rangier ? { sig: [], schutz: {} } : flanke(w, s.richtung, mit.lagen);
      const v = o.vmax ?? (rangier ? 25 : Math.min(...w.fahrweg.map(x => W.has(x) ? (w.lagen[x] === 'minus' ? vWeiche(x) : 200) : vGleis(x)), ...(w.strecke ? [p.strecken[Object.keys(p.strecken).find(q => p.strecken[q]!.kuerzel === w.strecke)!]!.vmax] : []))); bekannt.add(id);
      // Ein Weg zurück in den Flankenschutz der eigenen Zugfahrt ergäbe eine Fahrstraße, die sich selbst sperrt.
      const sig = fl.sig.filter(x => x !== s.id && x !== ziel);
      e.fahrwege.push({ id, art: rangier ? 'rangier' : 'zug', start: s.id, ziel, vmax: v, aus: !!o.aus, wege: wege.length, weg: nr, dweg: mit.weg, kannDweg: d.weg.length > 0, ueber: w.fahrweg.filter(x => W.has(x)).map(x => `${x.slice(1)}${w.lagen[x] === 'plus' ? '+' : '−'}`), kanten: kantenVon(w) });
      if (!o.aus) fs.push({ id, art: rangier ? 'rangier' : 'zug', start: s.id, ziel, vmax: v, fahrweg: w.fahrweg, durchrutschweg: mit.weg, lagen: { ...w.lagen, ...mit.lagen }, flankenschutz: sig, zwischensignale: rangier ? [] : w.zwischen, ...(w.strecke ? { strecke: w.strecke } : {}), ...(Object.keys(fl.schutz).length ? { schutzweichen: fl.schutz } : {}) });
    }
  }
  for (const id of Object.keys(p.fahrstrassen)) if (!bekannt.has(id)) delete p.fahrstrassen[id];
  for (const s of signale) { const eigene = fs.filter(f => f.start === s.id); if (!eigene.length) hinweis(`Von Signal ${s.id} geht keine Fahrstraße aus.`, sOrte.find(q => q.d.name === s.id)!.o); const gerade = eigene.filter(f => f.art === 'zug' && f.fahrweg.every(x => f.lagen[x] !== 'minus')); if (gerade.length === 1) s.sb = gerade[0]!.id; }

  e.abschnitte = abschnitte.map(s => { const x = A.get(s.id)!, d = s.seite ? p.strecken[s.seite === 'west' ? s.von : s.bis]! : undefined; return { id: s.id, name: d ? d.nachbar : s.id.slice(1), art: x.art, kanten: s.kanten, laenge: x.laenge, vmax: d?.vmax ?? vGleis(s.id), bahnsteig: !!x.bahnsteig, bahnhofsgleis: bahnhofsgleis(s), anker: anker(s) }; });
  const fahrplan = bauFahrplan(p, { ab, strecken, signale, fs, gleise: new Set(abschnitte.filter(bahnhofsgleis).map(s => s.id)) }, befunde);
  if (befunde.some(b => b.art === 'fehler')) return e;

  const erster = Math.min(...fahrplan.map(x => x.einbruch)), paket: Stellwerkspaket = {
    format: 1, id: p.id, name: p.name.trim(), version: '1', bauart: p.bauart, bezirk: p.bezirk, beginn: p.echtzeit ? TAGESBEGINN * 60 : Math.max(0, Math.floor((Number.isFinite(erster) ? erster - 300 : 6 * 3600) / 300) * 300), werkstatt: true, ...(p.echtzeit ? { echtzeit: true } : {}), dwegAufloesezeit: DWEG_AUFLOESUNG,
    bahnhoefe: [{ id: BF, name: p.name.trim() }], abschnitte: ab, weichen: wd, signale, halttafeln, strecken, fahrstrassen: fs, fahrplan, betriebsstellen: stellen(p, strecken, ab),
    bahnuebergaenge: [...uebergang].map(([id, q]) => ({ id: 'BU' + p.uebergaenge[q]!.name.replace(',', 'K'), name: p.uebergaenge[q]!.name, abschnitt: id, schliesszeit: 35, oeffnungszeit: 10, hoechstzeit: 420 })),
    ansichten: bilder(p, { k, zu, stuecke, abschnitte, sOrte, weichenOrte, wd, halttafeln, strecken, signale, fs, uebergang, wId, prellbock }), annahmen: ['Von einem Ersteller selbst entworfen'],
  };
  // Gleicher Plan, gleiche Fassung: Ein Spielstand passt nur zu genau dem Plan, mit dem er begonnen wurde.
  let h = 2166136261; for (const c of JSON.stringify(paket)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; paket.version = h.toString(36);
  for (const t of pruefePaket(paket)) fehler(t); if (!befunde.some(b => b.art === 'fehler')) e.paket = paket; return e;
}

function stellen(p: Bauplan, strecken: Stellwerkspaket['strecken'], ab: AbschnittDaten[]): NonNullable<Stellwerkspaket['betriebsstellen']> {
  const km = (s: Stellwerkspaket['strecken'][number]) => ab.find(a => a.id === s.abschnitt)!.laenge / 1000, west = strecken.filter(s => s.seite === 'west'), ost = strecken.filter(s => s.seite === 'ost'), mitte = Math.max(0, ...west.map(km)) + 0.5;
  return [...west.map(s => ({ id: s.id, name: s.nachbar, km: Math.round((mitte - 0.5 - km(s)) * 10) / 10, strecke: s.id })), { id: kuerzelFuer(p.name, strecken.map(s => s.id)), name: p.name, km: mitte, bahnhof: '1' }, ...ost.map(s => ({ id: s.id, name: s.nachbar, km: Math.round((mitte + 0.5 + km(s)) * 10) / 10, strecke: s.id }))];
}

// ---------- Fahrplan ----------
interface Netzteile { ab: AbschnittDaten[]; strecken: Stellwerkspaket['strecken']; signale: SignalDaten[]; fs: FahrstrassenDaten[]; gleise: Set<string> }
/** Kommt ein Zug über Zugfahrstraßen vom Abschnitt `von` zum Gleis oder zur Strecke `ziel`? */
export function erreichbar(t: Pick<Netzteile, 'signale' | 'fs'>, von: string, r: Richtung, ziel: string): boolean {
  const offen = [von], da = new Set(offen); while (offen.length) { const a = offen.pop()!, s = t.signale.find(x => x.abschnitt === a && x.richtung === r && x.art !== 'sperr'); if (!s) continue; for (const f of t.fs) if (f.art === 'zug' && f.start === s.id) { const n = f.strecke ?? f.fahrweg.at(-1)!; if (n === ziel) return true; if (!f.strecke && !da.has(n)) { da.add(n); offen.push(n); } } } return false;
}
export const uhr = (min: number) => `${Math.floor(min / 60) % 24}:${String(min % 60).padStart(2, '0')}`;
function bauFahrplan(p: Bauplan, t: Netzteile, befunde: Befund[]): FahrplanEintrag[] {
  const l: FahrplanEintrag[] = [], belegung: { g: string; von: number; bis: number; nr: string; i: number; wird?: string }[] = [], nummern = new Set<string>(), spaet = (m: number) => m < TAGESBEGINN ? m + 1440 : m;
  if (!p.zuege.length) befunde.push({ art: 'hinweis', text: 'Der Fahrplan ist noch leer. „Beispielfahrplan“ legt passende Züge an.' });
  for (const [i, z] of p.zuege.entries()) {
    const sage = (text: string, art: Befund['art'] = 'fehler') => { befunde.push({ art, text: `Zug ${z.nr || i + 1}: ${text}`, zug: i }); };
    const von = t.strecken.find(s => s.id === z.von), nach = t.strecken.find(s => s.id === z.nach), gleis = 'G' + z.gleis, g = t.ab.find(a => a.id === gleis), an = spaet(z.an) * 60, abf = (z.halt ? spaet(z.ab) : spaet(z.an)) * 60;
    if (!z.nr) { sage('Die Zugnummer fehlt.'); continue; } if (nummern.has(z.nr)) { sage('Diese Zugnummer gibt es schon.'); continue; } nummern.add(z.nr);
    if (z.von && !von) { sage(`Die Strecke ${z.von} gibt es nicht mehr.`); continue; } if (z.nach && !nach) { sage(`Die Strecke ${z.nach} gibt es nicht mehr.`); continue; }
    if (!g || !t.gleise.has(gleis)) { sage(z.gleis ? `Gleis ${z.gleis} gibt es nicht oder es hat keine Signale.` : 'Wähle ein Gleis.'); continue; } if (!von && !nach) { sage('Wähle, woher der Zug kommt oder wohin er fährt.'); continue; }
    if (von && nach && von.seite === nach.seite) { sage('Der Zug müsste im Bahnhof wenden. Trage dafür zwei Züge ein: Der erste endet hier, der zweite beginnt hier.'); continue; }
    if (von && nach && z.halt && abf < an) { sage('Die Abfahrt liegt vor der Ankunft.'); continue; }
    if (z.laenge > g.laenge - 25) { sage(`Der Zug ist mit ${z.laenge} m zu lang für Gleis ${z.gleis} (${g.laenge} m).`); continue; }
    const r: Richtung = von ? gegen(von.seite) : nach!.seite;
    if (von && !erreichbar(t, von.abschnitt, r, gleis)) { sage(`Von ${von.nachbar} führt keine Fahrstraße nach Gleis ${z.gleis}.`); continue; }
    if (nach && !erreichbar(t, gleis, r, nach.id)) { sage(`Aus Gleis ${z.gleis} führt keine Fahrstraße nach ${nach.nachbar}.`); continue; }
    const folge = nach ? undefined : p.zuege.find(q => q.nr === z.wird && !q.von); if (!nach && (!folge || folge.gleis !== z.gleis)) { sage(`Er endet hier. Wähle einen Zug, der in Gleis ${z.gleis} beginnt und als der er zurückfährt.`); continue; }
    if (!von && p.zuege.filter(q => !q.nach && q.wird === z.nr).length !== 1) { sage('Er beginnt hier. Genau ein endender Zug muss zu ihm werden.'); continue; }
    if (folge && spaet(folge.ab) * 60 < an + 180) { sage(`Zum Wenden braucht er mindestens 3 Minuten, Zug ${folge.nr} fährt aber schon um ${uhr(folge.ab)}.`); continue; }
    if (z.halt && !g.bahnsteig && !['G', 'Lz', 'Dst'].includes(z.gattung)) sage(`Gleis ${z.gleis} hat keinen Bahnsteig.`, 'hinweis');
    const fahrzeit = von ? Math.round((t.ab.find(a => a.id === von.abschnitt)!.laenge + 700) / (Math.min(z.vmax, von.vmax) / 3.6 * 0.9) + (z.halt ? 50 : 20)) : 0;
    l.push({ nr: z.nr, gattung: z.gattung, von: von?.id ?? gleis, nach: nach?.id ?? gleis, gleis, einbruch: von ? an - fahrzeit : spaet(z.ab) * 60, abfahrt: nach ? abf : an, laenge: z.laenge, achsen: Math.max(4, Math.round(z.laenge / 7) * 2), vmax: z.vmax,
      halte: von && nach && !z.halt ? [] : [{ gleis, abfahrt: nach ? abf : an, ...(von ? { ankunft: an } : {}) }], ...(von && nach && !z.halt ? { durchfahrten: [{ gleis, zeit: an }] } : {}), ...(folge ? { wird: folge.nr } : {}) });
    belegung.push({ g: gleis, von: von ? an - 60 : 0, bis: folge ? spaet(folge.ab) * 60 : abf, nr: z.nr, i });
  }
  // Ein endender Zug belegt das Gleis bis zur Abfahrt seines Folgezugs, der beginnende Zug zählt dann nicht noch einmal.
  const echte = belegung.filter(b => b.von > 0).sort((a, b) => a.von - b.von);
  for (const [n, a] of echte.entries()) { const b = echte.slice(n + 1).find(x => x.g === a.g && x.von < a.bis + 60); if (b) befunde.push({ art: 'fehler', text: `Zug ${b.nr}: Gleis ${b.g.slice(1)} ist dann noch durch Zug ${a.nr} besetzt.`, zug: b.i }); }
  return l.sort((a, b) => a.einbruch - b.einbruch);
}

/** Stündlicher Verkehr in beide Richtungen, passend zum Gleisplan. */
export function beispielfahrplan(p: Bauplan, e: Ergebnis) {
  p.zuege = []; const ab = e.abschnitte, signale: SignalDaten[] = [], fs = e.fahrwege.filter(f => f.art === 'zug' && !f.aus);
  const strecken = Object.entries(p.strecken).map(([o, s]) => ({ ...s, seite: (punkt(o)[0] < p.spalten / 2 ? 'west' : 'ost') as Richtung }));
  void signale; const gleise = ab.filter(a => a.bahnhofsgleis && a.laenge >= 150).sort((a, b) => Number(b.bahnsteig) - Number(a.bahnsteig)), sAn = (kante: string[], r: Richtung) => Object.entries(e.signale).find(([q, s]) => s.art === 'haupt' && q.endsWith(r) && (r === 'ost' ? kante.at(-1) && ende(kante.at(-1)!) : anfang(kante[0]!)) === q.slice(0, q.lastIndexOf(',')))?.[1].id;
  /** Wege von der Strecke `s` in ein Gleis und weiter, jeweils über höchstens vier Signale. */
  const ziele = (start: string | undefined, r: Richtung) => { const l = new Map<string, number>(), geh = (q: string | undefined, n: number, t: number) => { if (!q || t > 4) return; for (const f of fs) if (f.start === q) { const kosten = n + f.ueber.filter(u => u.endsWith('−')).length, am = Object.entries(e.signale).find(([, s]) => s.id === f.ziel), g = ab.find(a => (am && (r === 'ost' ? ende(a.kanten.at(-1)!) : anfang(a.kanten[0]!)) === am[0].slice(0, am[0].lastIndexOf(','))) || f.ziel === 'H' + a.name); const id = g?.id ?? f.ziel; if ((l.get(id) ?? 99) > kosten) { l.set(id, kosten); if (am) geh(f.ziel, kosten, t + 1); } } }; geh(start, 0, 0); return l; };
  const einfahrt = (s: (typeof strecken)[number]) => { const a = ab.find(x => x.id === 'S' + s.kuerzel); return a && ziele(sAn(a.kanten, gegen(s.seite)), gegen(s.seite)); };
  const linien: { von: string; nach: string; gleis: string; r: Richtung }[] = [], benutzt = new Set<string>();
  for (const r of ['ost', 'west'] as const) for (const v of strecken.filter(s => s.seite === gegen(r)).sort((a, b) => Number(a.erlaubnis === 'eigen') - Number(b.erlaubnis === 'eigen')).slice(0, 1)) {
    const hin = einfahrt(v); if (!hin) continue; const moeglich = gleise.filter(g => hin.has(g.id)).flatMap(g => { const raus = ziele(sAn(g.kanten, r), r), n = strecken.filter(s => s.seite === r && raus.has(s.kuerzel)).sort((a, b) => Number(b.erlaubnis === 'eigen') - Number(a.erlaubnis === 'eigen'))[0]; return n || !strecken.some(s => s.seite === r) ? [{ g, nach: n?.kuerzel ?? '', kosten: hin.get(g.id)! + (benutzt.has(g.id) ? 10 : 0) + (g.bahnsteig ? 0 : 5) }] : []; }).sort((a, b) => a.kosten - b.kosten)[0];
    if (moeglich) { linien.push({ von: v.kuerzel, nach: moeglich.nach, gleis: moeglich.g.name, r }); benutzt.add(moeglich.g.id); }
  }
  const zug = (nr: number, von: string, nach: string, gleis: string, an: number, abf: number): Bauplan['zuege'][number] => ({ nr: String(nr), gattung: 'RB', von, nach, gleis, an, ab: abf, halt: true, laenge: 105, vmax: 120 });
  const zugleich = benutzt.size > 1;
  for (let h = 5; h < 23; h++) for (const l of linien) {
    const ost = l.r === 'ost', nr = (ost ? 10001 : 10002) + (h - 5) * 2, an = h * 60 + (ost ? 0 : zugleich ? 4 : 30);
    if (l.nach) p.zuege.push(zug(nr, l.von, l.nach, l.gleis, an, an + (zugleich ? (ost ? 7 : 5) : 2)));
    else p.zuege.push({ ...zug(nr, l.von, '', l.gleis, an, an), wird: String(nr + 1) }, zug(nr + 1, '', l.von, l.gleis, an + 15, an + 15));
  }
}

// ---------- Gleisbilder ----------
interface Bildteile { k: Map<Ort, Knoten>; zu: Map<Kante, Stueck>; stuecke: Stueck[]; abschnitte: Stueck[]; sOrte: { o: Ort; r: Richtung; d: { name: string; art: string }; am: Stueck }[]; weichenOrte: Ort[]; wd: WeichenDaten[]; halttafeln: Stellwerkspaket['halttafeln']; strecken: Stellwerkspaket['strecken']; signale: SignalDaten[]; fs: FahrstrassenDaten[]; uebergang: Map<string, Kante>; wId: (o: Ort) => string; prellbock: Map<string, Richtung> }
function bilder(p: Bauplan, t: Bildteile): Stellwerkspaket['ansichten'] {
  const { k, zu } = t, orte = (s: Stueck) => [s.von, ...s.kanten.map(ende)].map(o => punkt(o).slice(0, 2) as Punkt);
  /** Linie eines Gleisstücks von `a` bis `b`, gezählt in Rasterschritten von links. */
  const linie = (s: Stueck, a: number, b: number): Punkt[] => { const o = orte(s), bei = (q: number): Punkt => { const i = Math.min(Math.floor(q), o.length - 2), f = q - i; return [o[i]![0] + (o[i + 1]![0] - o[i]![0]) * f, o[i]![1] + (o[i + 1]![1] - o[i]![1]) * f]; }; return [bei(a), ...o.filter((_, i) => i > a + 1e-9 && i < b - 1e-9), bei(b)]; };
  const schraeg = (q: Kante) => punkt(q)[2] !== 0;
  /** So weit reicht die Weiche am linken oder rechten Ende in das Stück hinein. */
  const reicht = (s: Stueck, links: boolean) => { const n = s.kanten.length, wl = istWeiche(k.get(s.von)), wr = istWeiche(k.get(s.bis)); if (s.frei) return wl && wr ? n / 2 : n; const l = links ? s.kanten : [...s.kanten].reverse(); let i = 0; while (i < n && schraeg(l[i]!)) i++; return i === n ? (wl && wr ? n / 4 : n / 2) : i || 0.5; };
  const randL = (s: Stueck) => istWeiche(k.get(s.von)) ? reicht(s, true) : 0, randR = (s: Stueck) => s.kanten.length - (istWeiche(k.get(s.bis)) ? reicht(s, false) : 0);
  const arm = (o: Ort, q: Kante): Punkt[] => { const s = zu.get(q)!, n = s.kanten.length; return s.von === o ? linie(s, 0, reicht(s, true)) : linie(s, n - reicht(s, false), n).reverse(); };
  const arme = (o: Ort) => { const n = k.get(o)!, w = t.wd.find(x => x.id === t.wId(o))!, west = w.spitze === 'west', sp = west ? n.l[0]! : n.r[0]!, zwei = west ? n.r : n.l, d = punkt(sp)[2], plus = zwei.find(q => punkt(q)[2] === d) ?? zwei.find(q => punkt(q)[2] === 0) ?? zwei[0]!; return { w, sp, plus, minus: zwei.find(q => q !== plus)! }; };
  const gleis = (s: Stueck) => linie(s, randL(s), randR(s)), xs = [...k.values()].map(n => n.x), ys = [...k.values()].map(n => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  /** Mitte des längsten geraden Teils: Dort stehen Gleis- und Zugnummer. */
  const mitte = (w: Punkt[]): Punkt => { let best: [Punkt, Punkt] = [w[0]!, w.at(-1)!], l = -1, a = 0; for (let i = 1; i <= w.length; i++) if (i === w.length || w[i]![1] !== w[a]![1]) { if (w[i - 1]![0] - w[a]![0] > l) { l = w[i - 1]![0] - w[a]![0]; best = [w[a]!, w[i - 1]!]; } a = i; } return [(best[0][0] + best[1][0]) / 2, l > 0 ? best[0][1] : (w[0]![1] + w.at(-1)![1]) / 2]; };
  const strecke = (id: string) => t.strecken.find(s => s.abschnitt === id);

  if (p.bauart === 'l90') {
    const male = (klein: boolean): Lupenbild => {
      const cx = klein ? 15 : 24, cy = klein ? 27 : 36, ox0 = 16, oy0 = klein ? 46 : 62, breite = Math.max(500, (x1 - x0) * cx + 2 * ox0), hoehe = Math.max(278, (y1 - y0) * cy + oy0 + 44), ox = (breite - (x1 - x0) * cx) / 2, oy = oy0 + Math.max(0, (hoehe - (y1 - y0) * cy - oy0 - 44) / 2);
      const P = ([x, y]: Punkt): Punkt => [Math.round((ox + (x - x0) * cx) * 100) / 100, Math.round((oy + (y - y0) * cy) * 100) / 100], alle = (w: Punkt[]) => w.map(P), weit = (q: Punkt, d: number): Punkt => [q[0] + d, q[1]], vz = (r: Richtung) => r === 'ost' ? 1 : -1;
      const b: Lupenbild = { zeichen: 'l90', name: klein ? 'B_1' : 'L_1', breite, hoehe, titel: [{ bahnhof: '1', text: p.name, ort: [breite / 2, oy - (klein ? 30 : 46)] }], texte: [], bahnsteige: [], gleise: {}, weichen: {}, grenzen: [], signale: {}, vorsignale: [], ziele: {}, bahnuebergaenge: {}, fremde: [], oertlich: { gleise: [], prellboecke: [], weichen: [] } };
      for (const s of t.abschnitte) {
        const w = alle(gleis(s)), m = P(mitte(gleis(s))), lang = w.at(-1)![0] - w[0]![0], st = strecke(s.id);
        b.gleise[s.id] = { weg: w, ...(lang > 20 || klein ? { nummer: m } : {}), bezeichnung: st ? st.id : s.id.slice(1), ...(!klein && !st && lang > 30 && w[0]![1] === w[1]![1] ? { melder: w[0]![0] } : {}) };
        if (p.gleise[s.kanten.find(q => p.gleise[q]) ?? '']?.bahnsteig) b.bahnsteige.push(klein ? { ort: [m[0] - 7, m[1] - 6], breite: 14 } : { ort: [m[0] - 16, m[1] - 9], breite: 32 });
        for (const q of [w[0]!, w.at(-1)!]) if (!b.grenzen.some(g => g.ort[0] === q[0] && g.ort[1] === q[1])) b.grenzen.push({ ort: q, ...(q === w[0] && w[0]![1] !== w[1]![1] ? { steil: true } : {}) });
        const pr = t.prellbock.get(s.id); if (pr) b.oertlich!.prellboecke.push(pr === 'ost' ? w.at(-1)! : w[0]!);
      }
      for (const o of t.weichenOrte) {
        const a = arme(o), n = P(punkt(o).slice(0, 2) as Punkt), v = a.w.spitze === 'west' ? 1 : -1, minus = alle(arm(o, a.minus)).slice(1), plus = alle(arm(o, a.plus)).slice(1), q = minus[0]![1] - n[1] || n[1] - plus[0]![1] || 1;
        b.weichen[a.w.id] = { spitze: alle(arm(o, a.sp)).at(-1)!, knoten: n, plus, minus, name: [n[0] - 2 * v, n[1] + (q > 0 ? -8 : 8.5)], bezeichnung: a.w.id.slice(1) };
        for (const g of [minus, plus]) { const e = g.at(-1)!, vor = g.at(-2) ?? n; if (!b.grenzen.some(x => x.ort[0] === e[0] && x.ort[1] === e[1])) b.grenzen.push({ ort: e, ...(vor[1] !== e[1] ? { steil: true } : {}) }); }
      }
      for (const s of t.sOrte) { const q = P(punkt(s.o).slice(0, 2) as Punkt), v = vz(s.r), rangier = t.fs.some(f => f.start === s.d.name && f.art === 'rangier'); b.signale[s.d.name] = { ort: q, form: s.d.art === 'sperr' ? 'sperr' : rangier ? 'lang' : 'rund', name: s.d.name, ...(s.d.art === 'sperr' ? {} : s.am.seite ? { fuem: weit(q, 10 * v) } : { fuem: weit(q, 5 * v), zfm: weit(q, -12 * v) }) }; }
      for (const st of t.strecken) {
        const w = b.gleise[st.abschnitt]!.weg, v = vz(st.seite), q = v > 0 ? w[0]! : w.at(-1)!, aussen = v > 0 ? w.at(-1)! : w[0]!, lang = Math.abs(aussen[0] - q[0]), es = t.signale.find(s => s.abschnitt === st.abschnitt && s.art === 'einfahr');
        b.ziele[st.id] = { ort: q, art: 'zug', richtung: st.seite, name: st.id, zfm: weit(q, 6 * v), erlaubnis: weit(q, (klein ? 18 : 17) * v) }; b.gleise[st.abschnitt]!.nummer = weit(q, Math.min(klein ? 34 : 42, lang * 0.7) * v);
        if (!klein && es && lang > 80) b.vorsignale.push({ ort: weit(q, Math.min(78, lang - 4) * v), richtung: es.richtung, signal: es.id });
        b.texte.push({ text: 'n. ' + st.nachbar, ort: [v > 0 ? aussen[0] : aussen[0], aussen[1] + (klein ? 10 : 22)], ...(v > 0 ? { rechtsbuendig: true } : {}) });
      }
      for (const h of t.halttafeln) { const w = b.gleise[h.abschnitt]!.weg, v = vz(h.richtung), q = v > 0 ? w.at(-1)! : w[0]!, kopf = t.prellbock.get(h.abschnitt) === h.richtung; if (kopf || !klein) b.ziele[h.id] = { ort: kopf ? q : weit(q, -43 * v), art: kopf ? 'zug' : 'rangier', richtung: h.richtung, name: h.id, ...(kopf ? { zfm: weit(q, -14 * v) } : {}) }; }
      for (const [, q] of t.uebergang) { const [x, y, d] = punkt(q), m = P([x + 0.5, y + d / 2]); b.bahnuebergaenge['BU' + p.uebergaenge[q]!.name.replace(',', 'K')] = { ort: m, oben: m[1] - 14, unten: m[1] + 14 }; }
      return b;
    };
    const lupe = male(false); return { lupe, lupen: [lupe], bereichsuebersicht: male(true) };
  }

  const male = (f: number): Ansicht => {
    const cx = 52 * f, cy = 110 * f, ox = 40 * f, oy = 190 * f, P = ([x, y]: Punkt): Punkt => [Math.round(ox + (x - x0) * cx), Math.round(oy + (y - y0) * cy)], lupe = f === 1, kn = (q: Punkt, d: number): Punkt => [q[0] + d * f, q[1]];
    const a: Ansicht = { breite: Math.max(800 * f, (x1 - x0) * cx + 2 * ox), hoehe: (y1 - y0) * cy + oy + 90 * f, gleise: {}, weichen: {}, signale: {}, ziele: {}, zugnummern: {}, texte: [{ text: p.name, ort: [Math.round(ox + (x1 - x0) * cx / 2 - 40 * f), 40 * f] }] };
    for (const s of t.abschnitte) { const w = gleis(s), l = w.map(P), am = (r: Richtung) => t.signale.some(q => q.abschnitt === s.id && q.richtung === r); a.gleise[s.id] = l; const m = P(mitte(w)); a.zugnummern[s.id] = strecke(s.id) ? [Math.round(l[0]![0] + (l.at(-1)![0] - l[0]![0]) * (strecke(s.id)!.seite === 'west' ? 0.22 : 0.78)), m[1]] : m; void am; }
    for (const o of t.weichenOrte) { const r = arme(o), e = (q: Kante) => P(arm(o, q).at(-1)!); a.weichen[r.w.id] = { spitze: e(r.sp), plus: e(r.plus), minus: e(r.minus) }; }
    for (const s of t.sOrte) if (lupe || s.d.art !== 'sperr') a.signale[s.d.name] = kn(P(punkt(s.o).slice(0, 2) as Punkt), s.r === 'ost' ? -8 : 8);
    for (const st of t.strecken) { const l = a.gleise[st.abschnitt]!, links = st.seite === 'west'; a.ziele[st.id] = [Math.round(l[0]![0] + (l.at(-1)![0] - l[0]![0]) * 0.5), l[0]![1]]; a.texte.push({ text: st.nachbar, ort: [links ? l[0]![0] : Math.max(l[0]![0], l.at(-1)![0] - st.nachbar.length * 11 * (lupe ? 1 : 0.65)), l[0]![1] - 82 * f] }); }
    for (const h of t.halttafeln) if (lupe) { const l = a.gleise[h.abschnitt]!, q = t.prellbock.get(h.abschnitt) === h.richtung ? (h.richtung === 'ost' ? kn(l.at(-1)!, -20) : kn(l[0]!, 20)) : [Math.round((l[0]![0] + l.at(-1)![0]) / 2), l[0]![1]] as Punkt; a.ziele[h.id] = q; }
    return a;
  };
  return { lupe: male(1), bereichsuebersicht: male(0.5) };
}
