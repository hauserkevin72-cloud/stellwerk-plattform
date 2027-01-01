// Stellwerks-Creator: Der Ersteller zeichnet Gleise, alles Weitere errechnet das Programm sofort und zeigt, was noch fehlt.
import { MAX, kuerzelFuer, neuerPlan, punkt, zeichneVorlage, GATTUNGEN, type Bauplan, type PlanZug } from '../kern/bauplan.ts';
import { baue, beispielfahrplan, schlageSignaleVor, uhr, type Befund, type Ergebnis } from '../kern/werkstatt.ts';
import { benenne, freieNummer, gleisweg, loescheZug, nummeriere, radiere, rueckfahrt, tageslauf, verschiebe, wiederhole, type Benannt } from '../kern/zeichnen.ts';
import { probefahrt, type Probe } from '../kern/lenker.ts';
import type { Bauartprofil } from '../kern/typen.ts';
import l90 from '../profile/l90.json' with { type: 'json' };
import siemens from '../profile/siemens.json' with { type: 'json' };
import { dialog } from './konto.ts';

type Auswahl = { art: 'weiche'; ort: string } | { art: 'strecke'; ort: string } | { art: 'signal'; s: string } | { art: 'gleis'; kante: string } | { art: 'bue'; kante: string } | { art: 'zug'; i: number } | null;
type Werkzeug = 'waehlen' | 'gleis' | 'radieren' | 'strecke' | 'haupt-ost' | 'haupt-west' | 'sperr-ost' | 'sperr-west' | 'bue';
export interface Dienste { speichere(p: Bauplan): Promise<{ ok: boolean; text: string }>; spiele(id: string): void; zurueck(): void }
const PROFIL = { l90, siemens } as unknown as Record<string, Bauartprofil>, B = 34, H = 46, RAND = 46, SVG = 'http://www.w3.org/2000/svg';
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
const s = (t: string, a: Record<string, string | number>, text = '') => { const e = document.createElementNS(SVG, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text) e.textContent = text; return e; };
const absatz = (textContent: string, className = '') => el('p', { textContent, className }), zeit = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, 
  /** Liest 5:07, 05.07 oder 507. */ minuten = (t: string) => { const m = /^(\d{1,2})[:.,]?(\d{2})$/.exec(t.trim()), n = m ? Number(m[1]) * 60 + Number(m[2]) : -1; return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? n : null; };
const richtung = (k: string) => k.endsWith('ost') ? 'ost' : 'west';

const WERKZEUGE: [Werkzeug, string, string, string][] = [
  ['waehlen', 'Auswählen', 'M5 3l12 9-6 1-3 6z', 'Klicke etwas an, um es rechts zu ändern.'],
  ['gleis', 'Gleis zeichnen', 'M2 17h7l6-10h7', 'Ziehe mit gedrückter Maustaste von Punkt zu Punkt. Wer an einem Gleis beginnt oder endet, legt dort eine Weiche.'],
  ['radieren', 'Radieren', 'M4 14l8-9 7 6-6 8H8z', 'Ziehe über Gleise und Signale, um sie zu entfernen.'],
  ['strecke', 'Strecke anschließen', 'M2 12h15M12 6l6 6-6 6', 'Klicke auf ein offenes Gleisende. Dort geht es zum Nachbarbahnhof.'],
  ['haupt-ost', 'Hauptsignal nach rechts', 'M3 18h18M8 14V7M8 7l8 3.5L8 14', 'Klicke auf ein gerades Gleis. Das Signal gilt für Züge nach rechts.'],
  ['haupt-west', 'Hauptsignal nach links', 'M3 6h18M16 17v-7M16 10l-8 3.5 8 3.5', 'Klicke auf ein gerades Gleis. Das Signal gilt für Züge nach links.'],
  ['sperr-ost', 'Sperrsignal nach rechts', 'M3 18h18M6 8h9v6H6zM15 11h4', 'Sperrsignale gelten nur für Rangierfahrten, hier nach rechts.'],
  ['sperr-west', 'Sperrsignal nach links', 'M3 6h18M9 10h9v6H9zM9 13H5', 'Sperrsignale gelten nur für Rangierfahrten, hier nach links.'],
  ['bue', 'Bahnübergang', 'M3 12h18M9 4v16M15 4v16', 'Klicke auf ein Gleis zwischen Einfahrsignal und Bahnhof.'],
];

export function werkstatt(plan: Bauplan, dienste: Dienste): HTMLElement {
  let p = plan, e: Ergebnis = baue(p), werkzeug: Werkzeug = p.kanten.length ? 'waehlen' : 'gleis', wahl: Auswahl = null, reiter = 'Prüfung', zoom = 1, betont: string[] = [], filter = '', rangier = false;
  let probe: Probe | null = null, laufend = 0, ungespeichert = 0, sichern: ReturnType<typeof setTimeout> | undefined; const zurueck: string[] = [], vor: string[] = [];

  // ---------- Ändern, Rückgängig, Speichern ----------
  const stand = el('span', { className: 'w-stand', role: 'status' });
  async function speichere(): Promise<boolean> { clearTimeout(sichern); sichern = undefined; const n = ungespeichert; if (!n) return true; stand.textContent = 'Wird gespeichert'; const r = await dienste.speichere(p); if (r.ok) { if (ungespeichert === n) ungespeichert = 0; stand.textContent = ungespeichert ? 'Wird gespeichert' : 'Gespeichert'; } else { stand.textContent = 'Nicht gespeichert'; melde(r.text); } return r.ok; }
  function geaendert() { ungespeichert++; stand.textContent = 'Nicht gespeichert'; clearTimeout(sichern); sichern = setTimeout(() => void speichere(), 900); laufend++; probe = null; e = baue(p); pruefeWahl(); zeige(); }
  /** Jede Änderung läuft hierdurch. Gibt `tu` einen Text zurück, geht sie nicht, und der Text wird gezeigt. */
  function aendere(tu: () => string | null | void): boolean { const alt = JSON.stringify(p), grund = tu(); if (grund) { p = JSON.parse(alt) as Bauplan; e = baue(p); melde(grund); return false; } if (JSON.stringify(p) === alt) return true; zurueck.push(alt); if (zurueck.length > 200) zurueck.shift(); vor.length = 0; melde(''); geaendert(); return true; }
  const springe = (von: string[], nach: string[]) => { const x = von.pop(); if (!x) return; nach.push(JSON.stringify(p)); p = JSON.parse(x) as Bauplan; geaendert(); };
  function pruefeWahl() { const w = wahl; if (w && !(w.art === 'zug' ? p.zuege[w.i] : w.art === 'signal' ? p.signale[w.s] : w.art === 'bue' ? p.uebergaenge[w.kante] : w.art === 'gleis' ? p.kanten.includes(w.kante) : w.art === 'weiche' ? p.weichen[w.ort] : p.strecken[w.ort])) wahl = null; }
  const meldung = el('p', { className: 'w-meldung', role: 'alert' }), melde = (t: string) => { meldung.textContent = t; };
  const waehle = (w: Auswahl) => { wahl = w; betont = []; zeigeSeite(); zeichne(); if (reiter === 'Fahrplan') zeigeUnten(); };

  // ---------- Zeichenfläche ----------
  const flaeche = s('svg', { tabindex: 0, role: 'application', 'aria-label': 'Gleisplan' }) as SVGSVGElement, halter = el('div', { className: 'w-flaeche' }, flaeche as unknown as Node), X = (x: number) => RAND + x * B, Y = (y: number) => RAND + y * H;
  let strich: { a: [number, number]; b: [number, number]; abzweig: boolean } | null = null, radiert: string | null = null, zuletzt: [number, number] = [0, 0];
  const abschnittVon = (k: string) => e.abschnitte.find(a => a.kanten.includes(k));
  function zeichne() {
    const breite = p.spalten * B + 2 * RAND, hoehe = p.zeilen * H + 2 * RAND; flaeche.setAttribute('viewBox', `0 0 ${breite} ${hoehe}`); flaeche.setAttribute('width', String(breite * zoom)); flaeche.setAttribute('height', String(hoehe * zoom)); flaeche.dataset.werkzeug = werkzeug;
    const l: Node[] = [], t = (x: number, y: number, text: string, klasse: string) => l.push(s('text', { x, y, class: klasse }, text)), linie = (k: string, klasse: string) => { const [x, y, d] = punkt(k); l.push(s('line', { x1: X(x), y1: Y(y), x2: X(x + 1), y2: Y(y + d), class: klasse })); };
    let punkte = ''; for (let y = 0; y <= p.zeilen; y++) for (let x = 0; x <= p.spalten; x++) punkte += `M${X(x)} ${Y(y)}h0`; l.push(s('path', { d: punkte, class: 'w-raster' }));
    const w = wahl, an = new Set(w?.art === 'gleis' ? abschnittVon(w.kante)?.kanten ?? [w.kante] : []), weg = new Set(betont);
    for (const a of e.abschnitte) if (a.bahnsteig) { const [x, y, d] = punkt(a.anker); l.push(s('rect', { x: X(x) - 20, y: Y(y + d / 2) + 9, width: B + 40, height: 7, class: 'w-steig' })); }
    for (const k of p.kanten) linie(k, `w-gleis${abschnittVon(k)?.art === 'strecke' ? ' frei' : ''}${an.has(k) ? ' an' : ''}${weg.has(k) ? ' weg' : ''}`);
    for (const a of e.abschnitte) if (a.art === 'gleis') { const [x, y, d] = punkt(a.anker), cx = X(x + 0.5), cy = Y(y + d / 2); l.push(s('rect', { x: cx - 11, y: cy - 9, width: 22, height: 18, class: 'w-platte' })); t(cx, cy + 5, a.name, `w-nr${a.bahnhofsgleis ? '' : ' klein'}`); }
    for (const [o, d] of Object.entries(e.weichen)) { const [x, y] = punkt(o); l.push(s('circle', { cx: X(x), cy: Y(y), r: w?.art === 'weiche' && w.ort === o ? 7 : 4.5, class: 'w-weiche' + (w?.art === 'weiche' && w.ort === o ? ' an' : '') })); t(X(x), Y(y) - 9, d.name, 'w-wname'); }
    for (const [o, d] of Object.entries(p.strecken)) { const [x, y] = punkt(o), links = p.kanten.some(k => k.startsWith(o + ',')), v = links ? -1 : 1; l.push(s('path', { d: `M${X(x) + 4 * v} ${Y(y) - 7}l${12 * v} 7l${-12 * v} 7z`, class: 'w-strecke' + (w?.art === 'strecke' && w.ort === o ? ' an' : '') })); t(X(x) + (links ? -12 : 12), Y(y) - 15, d.nachbar || 'Nachbar?', 'w-nachbar ' + (links ? 'links' : 'rechts')); }
    for (const [k, d] of Object.entries(p.uebergaenge)) { const [x, y, n] = punkt(k), cx = X(x + 0.5), cy = Y(y + n / 2), a = w?.art === 'bue' && w.kante === k ? ' an' : ''; l.push(s('path', { d: `M${cx - 5} ${cy - 17}v34M${cx + 5} ${cy - 17}v34`, class: 'w-bue' + a })); t(cx, cy + 29, 'BÜ ' + d.name, 'w-wname'); }
    for (const [k, d] of Object.entries(p.signale)) { const [x, y] = punkt(k), v = richtung(k) === 'ost' ? 1 : -1, sx = X(x), sy = Y(y) + 13 * v, a = w?.art === 'signal' && w.s === k ? ' an' : ''; l.push(s('path', { d: d.art === 'haupt' ? `M${sx} ${sy - 6}l${11 * v} 6l${-11 * v} 6z` : `M${sx} ${sy - 5}h${9 * v}v10h${-9 * v}z`, class: `w-signal ${d.art}${a}` })); t(sx - 4 * v, sy + 5, d.name || '?', 'w-sname ' + (v > 0 ? 'links' : 'rechts')); }
    for (const b of e.befunde) if (b.ort) { const [x, y] = punkt(b.ort); l.push(s('circle', { cx: X(x), cy: Y(y), r: 15, class: 'w-befund ' + b.art })); }
    if (strich) for (const k of gleisweg(strich.a, strich.b, strich.abzweig)) linie(k, 'w-neu');
    flaeche.replaceChildren(...l);
  }
  const lage = (ev: PointerEvent): [number, number] => { const r = flaeche.getBoundingClientRect(); return [((ev.clientX - r.left) / zoom - RAND) / B, ((ev.clientY - r.top) / zoom - RAND) / H]; };
  const raster = ([x, y]: [number, number]): [number, number] => [Math.max(0, Math.min(p.spalten, Math.round(x))), Math.max(0, Math.min(p.zeilen, Math.round(y)))];
  const naechsteKante = ([x, y]: [number, number], grenze = 0.4) => { let best = '', d = grenze; for (const k of p.kanten) { const [kx, ky, kd] = punkt(k); if (x < kx - 0.05 || x > kx + 1.05) continue; const a = Math.abs(y - (ky + kd * (x - kx))); if (a < d) { d = a; best = k; } } return best; };
  const signalBei = ([x, y]: [number, number]) => Object.keys(p.signale).find(k => { const [sx, sy] = punkt(k), v = richtung(k) === 'ost' ? 1 : -1; return Math.abs((x - sx) * B) < 14 && Math.abs((y - sy) * H - 13 * v) < 11; });
  const grad = (o: string) => { const [x, y] = punkt(o); return p.kanten.filter(k => { const [a, b, d] = punkt(k); return (a === x && b === y) || (a + 1 === x && b + d === y); }).length; };
  function loesche(w: Auswahl) { if (!w || w.art === 'weiche') return; aendere(() => { if (w.art === 'signal') delete p.signale[w.s]; else if (w.art === 'strecke') delete p.strecken[w.ort]; else if (w.art === 'bue') delete p.uebergaenge[w.kante]; else if (w.art === 'zug') loescheZug(p, w.i); else for (const k of abschnittVon(w.kante)?.kanten ?? [w.kante]) radiere(p, k); }); }
  const wische = (q: [number, number]) => { const sig = signalBei(q); if (sig) delete p.signale[sig]; else { const k = naechsteKante(q, 0.3); if (!k) return; radiere(p, k); } e = baue(p); zeichne(); };
  flaeche.addEventListener('pointerdown', ev => {
    if (ev.button) return; flaeche.focus({ preventScroll: true }); const q = lage(ev), [x, y] = raster(q), o = `${x},${y}`; melde('');
    if (werkzeug === 'gleis') { flaeche.setPointerCapture(ev.pointerId); strich = { a: [x, y], b: [x, y], abzweig: grad(o) > 0 }; return; }
    if (werkzeug === 'radieren') { flaeche.setPointerCapture(ev.pointerId); radiert = JSON.stringify(p); zuletzt = q; wische(q); return; }
    if (werkzeug === 'waehlen') {
      const sig = signalBei(q); if (sig) { waehle({ art: 'signal', s: sig }); return; } if (p.strecken[o] && Math.hypot(q[0] - x, q[1] - y) < 0.6) { waehle({ art: 'strecke', ort: o }); return; } if (e.weichen[o] && Math.hypot((q[0] - x) * B, (q[1] - y) * H) < 14) { waehle({ art: 'weiche', ort: o }); return; }
      const k = naechsteKante(q); if (!k) { waehle(null); return; } const a = abschnittVon(k); if (p.uebergaenge[k]) { waehle({ art: 'bue', kante: k }); return; } const st = a?.art === 'strecke' && Object.keys(p.strecken).find(z => a.kanten.some(f => f.startsWith(z + ',') || (punkt(f)[0] + 1 === punkt(z)[0] && punkt(f)[1] + punkt(f)[2] === punkt(z)[1]))); waehle(st ? { art: 'strecke', ort: st } : { art: 'gleis', kante: k }); return;
    }
    if (werkzeug === 'bue') { const k = naechsteKante(q, 0.6); if (!k) { melde('Klicke auf ein Gleis.'); return; } if (aendere(() => { if (p.uebergaenge[k]) return; const da = new Set(Object.values(p.uebergaenge).map(u => u.name)); let n = 1; while (da.has(String(n))) n++; p.uebergaenge[k] = { name: String(n) }; })) waehle({ art: 'bue', kante: k }); return; }
    const n = grad(o); if (werkzeug === 'strecke') { if (n !== 1) { melde('Klicke auf ein Gleisende, an dem es noch nicht weitergeht.'); return; } if (aendere(() => { p.strecken[o] ??= { nachbar: 'Nachbar', kuerzel: kuerzelFuer('Nachbar', Object.values(p.strecken).map(z => z.kuerzel)), laenge: 3000, vmax: 120, erlaubnis: 'nachbar' }; })) waehle({ art: 'strecke', ort: o }); return; }
    if (n !== 2 || e.weichen[o]) { melde(n ? 'Ein Signal braucht ein durchgehendes Gleis. Rücke es ein Feld von der Weiche oder vom Gleisende weg.' : 'Klicke auf ein Gleis.'); return; }
    const [art, r] = werkzeug.split('-') as ['haupt' | 'sperr', string], k = `${o},${r}`; if (aendere(() => { const da = p.signale[k]; if (da?.art !== art) p.signale[k] = { art, name: '' }; })) waehle({ art: 'signal', s: k });
  });
  flaeche.addEventListener('pointermove', ev => { if (strich) { strich.b = raster(lage(ev)); zeichne(); } else if (radiert !== null) { const q = lage(ev), n = Math.ceil(Math.max(Math.abs(q[0] - zuletzt[0]), Math.abs(q[1] - zuletzt[1])) * 4) || 1, [a, b] = zuletzt; for (let i = 1; i <= n; i++) wische([a + (q[0] - a) * i / n, b + (q[1] - b) * i / n]); zuletzt = q; } });
  const fertig = () => {
    if (strich) { const x = strich; strich = null; aendere(() => { const neu = gleisweg(x.a, x.b, x.abzweig).filter(k => !p.kanten.includes(k)); if (p.kanten.length + neu.length > MAX.kanten) return 'Mehr Gleise gehen nicht.'; p.kanten.push(...neu); }); zeichne(); }
    else if (radiert !== null) { const alt = radiert; radiert = null; if (JSON.stringify(p) !== alt) { zurueck.push(alt); vor.length = 0; geaendert(); } }
  };
  flaeche.addEventListener('pointerup', fertig); flaeche.addEventListener('pointercancel', fertig);

  // ---------- Felder rechts ----------
  let feldNr = 0;
  const feld = (text: string, i: HTMLInputElement | HTMLSelectElement, hinweis = '') => { i.id = `w-f${++feldNr}`; return el('div', { className: 'w-feld' }, el('label', { htmlFor: i.id, textContent: text }), i, ...(hinweis ? [el('small', { textContent: hinweis })] : [])); };
  const textfeld = (wert: string, max: number, an: (t: string) => string | null | void, dazu: object = {}) => { const i: HTMLInputElement = el('input', { type: 'text', value: wert, maxLength: max, spellcheck: false, ...dazu, onchange: () => { if (!aendere(() => an(i.value.trim()))) i.value = wert; } }); return i; };
  const zahlfeld = (wert: number | undefined, von: number, bis: number, an: (n: number) => void, platzhalter = '') => { const i: HTMLInputElement = el('input', { type: 'text', inputMode: 'numeric', value: wert === undefined ? '' : String(wert), placeholder: platzhalter, onchange: () => { const n = Number(i.value.trim()); if (!aendere(() => { if (!Number.isInteger(n) || n < von || n > bis) return `Wähle eine ganze Zahl von ${von} bis ${bis}.`; an(n); })) i.value = wert === undefined ? '' : String(wert); } }); return i; };
  const auswahl = (wert: string, l: [string, string][], an: (t: string) => string | null | void) => { const i: HTMLSelectElement = el('select', { onchange: () => { if (!aendere(() => an(i.value))) i.value = wert; } }, ...l.map(([value, textContent]) => el('option', { value, textContent }))); i.value = wert; return i; };
  const haken = (text: string, checked: boolean, an: (b: boolean) => void) => { const i: HTMLInputElement = el('input', { type: 'checkbox', checked, onchange: () => { aendere(() => an(i.checked)); } }); return el('label', { className: 'w-haken' }, i, el('span', { textContent: text })); };
  const knopf = (textContent: string, onclick: () => void, className = '', dazu: object = {}) => el('button', { type: 'button', textContent, onclick, className, ...dazu });
  const name = (w: Benannt, neu: string) => benenne(p, w, neu.toUpperCase()), seite = el('aside', { className: 'w-seite', ariaLabel: 'Eigenschaften' });
  const signaleHilfe = () => { let n = 0; aendere(() => { n = schlageSignaleVor(p); }); melde(n ? '' : 'Es fehlen keine Signale, oder das Gleis ist zu kurz dafür.'); }, beispiel = () => { const tu = () => { aendere(() => { beispielfahrplan(p, e); if (!p.zuege.length) return 'Dafür braucht es Strecken, Signale und ein Bahnhofsgleis.'; }); reiter = 'Fahrplan'; zeigeUnten(); }; if (!p.zuege.length) { tu(); return; } frage('Fahrplan ersetzen?', `Der Beispielfahrplan ersetzt deine ${p.zuege.length} Züge. Mit „Rückgängig“ holst du sie zurück.`, 'Ersetzen', tu); };
  function frage(titel: string, text: string, ja: string, tu: () => void) { const d = dialog(titel, absatz(text), knopf(ja, () => { d.close(); tu(); }, 'haupt')); d.lastElementChild!.textContent = 'Abbrechen'; d.lastElementChild!.className = ''; }

  /** Ohne Auswahl zeigt die Seite, was als Nächstes zu tun ist. */
  function wegweiser(): Node[] {
    const fehler = e.befunde.filter(b => b.art === 'fehler'), signalFehlt = e.befunde.some(b => b.hilfe === 'signale') || (p.kanten.length > 0 && !Object.keys(p.signale).length), strecken = Object.keys(p.strecken).length > 0;
    const schritte: [string, string, boolean, Node[]][] = [
      ['Gleise zeichnen', 'Der Assistent zeichnet dir einen ganzen Bahnhof. Du kannst ihn danach ändern.', p.kanten.length > 0, [knopf('Assistent öffnen', assistent)]],
      ['Strecken anschließen', 'Sage dem Programm, an welchem Gleisende es zu welchem Nachbarn geht.', strecken, [knopf('Strecke anschließen', () => nimm('strecke'))]],
      ['Signale setzen', 'Das Programm stellt Einfahr- und Ausfahrsignale an die üblichen Stellen.', strecken && !signalFehlt, [knopf('Signale vorschlagen', signaleHilfe)]],
      ['Fahrplan eintragen', 'Beginne mit einem Beispiel und passe es an oder lege eigene Züge an.', p.zuege.length > 0, [knopf('Beispielfahrplan', beispiel), knopf('Zug anlegen', neuerZug)]],
      ['Fehler beheben', fehler[0]?.text ?? '', p.zuege.length > 0 && !fehler.length, fehler.length ? [knopf('Fehler ansehen', () => { reiter = 'Prüfung'; zeigeUnten(); springeZu(fehler[0]!); })] : []],
      ['Probefahrt machen', 'Das Programm fährt deinen ganzen Fahrplan durch und meldet, wo es hakt.', !!probe?.fertig && !probe.probleme.length, [knopf('Probefahrt starten', fahreProbe)]],
    ], jetzt = schritte.findIndex(x => !x[2]);
    return [el('h2', { textContent: jetzt < 0 ? 'Bereit zum Spielen' : 'So geht es weiter' }), el('ol', { className: 'w-schritte' }, ...schritte.map(([titel, text, gut, was], i) => el('li', { className: gut ? 'gut' : i === jetzt ? 'jetzt' : '' }, el('b', { textContent: titel }), ...(i === jetzt ? [absatz(text), el('div', { className: 'w-reihe' }, ...was)] : []))))];
  }
  function eigenschaften(): Node[] {
    const w = wahl!; if (w.art === 'zug') return zugfelder(w.i);
    const weg = (text: string) => knopf(text, () => loesche(w), 'w-weg');
    if (w.art === 'signal') { const d = p.signale[w.s]!, r = richtung(w.s) === 'ost' ? 'rechts' : 'links', n = e.fahrwege.filter(f => f.start === d.name); return [el('h2', { textContent: `Signal ${d.name}` }), absatz(`Gilt für Fahrten nach ${r}.`), feld('Name', textfeld(d.name, 5, t => name({ art: 'signal', s: w.s }, t))), feld('Art', auswahl(d.art, [['haupt', 'Hauptsignal'], ['sperr', 'Sperrsignal, nur Rangieren']], t => { d.art = t as 'haupt'; })), absatz(n.length ? `${n.filter(f => f.art === 'zug').length} Zugfahrstraßen und ${n.filter(f => f.art === 'rangier').length} Rangierfahrstraßen beginnen hier.` : 'Hier beginnt noch keine Fahrstraße.', 'klein'), ...(n.length ? [knopf('Fahrstraßen ansehen', () => { filter = d.name; reiter = 'Fahrstraßen'; zeigeUnten(); })] : []), weg('Signal entfernen')]; }
    if (w.art === 'weiche') { const d = p.weichen[w.ort]!; return [el('h2', { textContent: `Weiche ${d.name}` }), feld('Nummer', textfeld(d.name, 3, t => name({ art: 'weiche', ort: w.ort }, t))), feld('Geschwindigkeit im Abzweig (km/h)', zahlfeld(d.vmax ?? 60, 20, 200, n => { d.vmax = n; })), absatz('Eine Weiche verschwindet, wenn du eines ihrer Gleise entfernst.', 'klein')]; }
    if (w.art === 'strecke') { const d = p.strecken[w.ort]!; return [el('h2', { textContent: `Strecke nach ${d.nachbar || '?'}` }), feld('Nachbarbahnhof', textfeld(d.nachbar, 40, t => { if (!t) return 'Der Nachbar braucht einen Namen.'; const neu = d.kuerzel === '' || /^NAC\d?$/.test(d.kuerzel); d.nachbar = t; if (neu) return benenne(p, { art: 'strecke', ort: w.ort }, kuerzelFuer(t, Object.values(p.strecken).map(x => x.kuerzel))); })), feld('Kürzel', textfeld(d.kuerzel, 6, t => name({ art: 'strecke', ort: w.ort }, t)), 'So heißt die Strecke im Gleisbild und im Fahrplan.'), feld('Länge bis zum Nachbarn (m)', zahlfeld(d.laenge, 500, 30_000, n => { d.laenge = n; })), feld('Geschwindigkeit (km/h)', zahlfeld(d.vmax, 20, 250, n => { d.vmax = n; })), feld('Erlaubnis am Anfang', auswahl(d.erlaubnis, [['nachbar', 'Nachbar, Züge kommen herein'], ['eigen', 'Dieser Bahnhof, Züge fahren aus']], t => { d.erlaubnis = t as 'eigen'; })), weg('Strecke entfernen')]; }
    if (w.art === 'bue') { const d = p.uebergaenge[w.kante]!; return [el('h2', { textContent: `Bahnübergang ${d.name}` }), feld('Name (Kilometer)', textfeld(d.name, 7, t => { if (!/^\d{1,3}(,\d{1,3})?$/.test(t)) return 'Gib eine Kilometerangabe ein, zum Beispiel 12,4.'; if (t !== d.name && Object.values(p.uebergaenge).some(u => u.name === t)) return `${t} ist schon vergeben.`; d.name = t; })), absatz('Er schließt von selbst, sobald eine Fahrstraße darüber eingestellt wird.', 'klein'), weg('Bahnübergang entfernen')]; }
    const a = abschnittVon(w.kante); if (!a) return [el('h2', { textContent: 'Gleisstück' }), absatz('Dieses Stück gehört zur Weiche daneben. Seine Werte stellst du dort ein.'), weg('Gleis entfernen')];
    const d = (p.gleise[a.anker] ??= { name: a.name }); return [el('h2', { textContent: `Gleis ${a.name}` }), feld('Nummer', textfeld(a.name, 2, t => name({ art: 'gleis', kante: a.anker }, t))), feld('Länge (m)', zahlfeld(a.laenge, 30, 5000, n => { d.laenge = n; })), feld('Geschwindigkeit (km/h)', zahlfeld(a.vmax, 20, 250, n => { d.vmax = n; })), haken('Mit Bahnsteig', a.bahnsteig, b => { if (b) d.bahnsteig = true; else delete d.bahnsteig; }), absatz(a.bahnhofsgleis ? 'In diesem Gleis können Züge halten.' : 'Ohne Signal am Ende können Züge hier nicht planmäßig halten.', 'klein'), weg('Gleis entfernen')];
  }
  const streckenWahl = (leer: string): [string, string][] => [['', leer], ...Object.values(p.strecken).map(x => [x.kuerzel, `${x.nachbar} (${x.kuerzel})`] as [string, string])], gleise = () => e.abschnitte.filter(a => a.bahnhofsgleis).map(a => a.name).sort((a, b) => Number(a) - Number(b));
  const zeitfeld = (wert: number, an: (n: number) => void) => { const i: HTMLInputElement = el('input', { type: 'text', value: zeit(wert), maxLength: 5, onchange: () => { if (!aendere(() => { const m = minuten(i.value); if (m === null) return 'Gib eine Uhrzeit ein, zum Beispiel 14:05.'; an(m); })) i.value = zeit(wert); } }); return i; };
  function zugfelder(i: number): Node[] {
    const z = p.zuege[i]!, beginnt = !z.von, endet = !z.nach, befund = e.befunde.filter(b => b.zug === i), mit = (l: string[], x: string): [string, string][] => [...(x && l.includes(x) ? [] : [[x, x || 'Bitte wählen'] as [string, string]]), ...l.map(n => [n, n] as [string, string])];
    return [el('h2', { textContent: `Zug ${z.gattung} ${z.nr}` }), ...befund.map(b => absatz(b.text, 'w-' + b.art)),
      el('div', { className: 'w-paar' }, feld('Gattung', auswahl(z.gattung, GATTUNGEN.map(g => [g, g]), t => { z.gattung = t; })), feld('Nummer', textfeld(z.nr, 6, t => nummeriere(p, i, t)))),
      feld('Kommt von', auswahl(z.von, streckenWahl('Beginnt hier'), t => { z.von = t; if (!t) { z.an = z.ab; z.halt = true; } })),
      el('div', { className: 'w-paar' }, ...(beginnt ? [] : [feld(z.halt || endet ? 'Ankunft' : 'Durchfahrt', zeitfeld(z.an, n => { const halt = z.ab - z.an; z.an = n; z.ab = endet ? n : (n + Math.max(0, halt)) % 1440; }))]), feld('Gleis', auswahl(z.gleis, mit(gleise(), z.gleis), t => { z.gleis = t; }))),
      ...(beginnt || endet ? [] : [haken('Hält im Bahnhof', z.halt, b => { z.halt = b; if (!b) z.ab = z.an; else if (z.ab === z.an) z.ab = (z.an + 2) % 1440; })]),
      ...(endet || (!z.halt && !beginnt) ? [] : [feld('Abfahrt', zeitfeld(z.ab, n => { z.ab = n; if (beginnt) z.an = n; }))]),
      feld('Fährt nach', auswahl(z.nach, streckenWahl('Endet hier'), t => { z.nach = t; if (t) delete z.wird; else { z.halt = true; z.ab = z.an; } })),
      ...(endet ? [feld('Fährt weiter als', auswahl(z.wird ?? '', mit(p.zuege.filter(q => !q.von && q !== z).map(q => q.nr), z.wird ?? ''), t => { if (t) z.wird = t; else delete z.wird; })), ...(z.wird || beginnt ? [] : [knopf('Rückfahrt anlegen', () => { aendere(() => { rueckfahrt(p, i); }); })])] : []),
      el('div', { className: 'w-paar' }, feld('Länge (m)', zahlfeld(z.laenge, 15, 800, n => { z.laenge = n; })), feld('Höchstens (km/h)', zahlfeld(z.vmax, 20, 300, n => { z.vmax = n; }))),
      el('div', { className: 'w-reihe' }, knopf('Zug wiederholen', () => wiederholen(i)), knopf('Zug löschen', () => loesche({ art: 'zug', i }), 'w-weg'))];
  }
  function zeigeSeite() { seite.replaceChildren(...(wahl ? [...eigenschaften(), knopf('Zurück zur Übersicht', () => waehle(null), 'link')] : wegweiser())); }

  // ---------- Fahrplan ----------
  function neuerZug() {
    const g = e.abschnitte.find(a => a.bahnhofsgleis && a.bahnsteig) ?? e.abschnitte.find(a => a.bahnhofsgleis), st = Object.entries(p.strecken), links = st.find(([o]) => p.kanten.some(k => k.startsWith(o + ','))), rechts = st.find(x => x !== links && !p.kanten.some(k => k.startsWith(x[0] + ','))); if (!g || !st.length) { melde('Dafür braucht es erst eine Strecke und ein Bahnhofsgleis mit Signalen.'); return; }
    const letzter = p.zuege[tageslauf(p).at(-1) ?? -1], an = letzter ? (letzter.an + 30) % 1440 : 360, v = links ?? st[0]!, neu: PlanZug = { nr: freieNummer(p, letzter ? Number(letzter.nr) + 2 : 10001), gattung: 'RB', von: v[1].kuerzel, nach: rechts?.[1].kuerzel ?? '', gleis: g.name, an, ab: rechts ? an + 2 : an, halt: true, laenge: 105, vmax: 120 };
    if (aendere(() => { if (p.zuege.length >= MAX.zuege) return `Mehr als ${MAX.zuege} Züge gehen nicht.`; p.zuege.push(neu); if (!neu.nach) rueckfahrt(p, p.zuege.length - 1); })) { reiter = 'Fahrplan'; waehle({ art: 'zug', i: p.zuege.indexOf(neu) }); zeigeUnten(); }
  }
  function wiederholen(i: number) {
    const takt = el('input', { type: 'text', inputMode: 'numeric', value: '60' }), bis = el('input', { type: 'text', value: '22:59', maxLength: 5 }), hinweis = el('p', { className: 'meldung', role: 'alert' });
    const d = dialog(`Zug ${p.zuege[i]!.nr} wiederholen`, absatz('Die neuen Züge bekommen fortlaufende Nummern. Endet der Zug hier, wird seine Rückfahrt mit wiederholt.'), feld('Alle wie viele Minuten', takt), feld('Letzter Zug bis', bis), hinweis, knopf('Züge anlegen', () => { const n = Number(takt.value), ende = minuten(bis.value); if (!Number.isInteger(n) || n < 5 || n > 720 || ende === null) { hinweis.textContent = 'Wähle einen Abstand von 5 bis 720 Minuten und eine Uhrzeit.'; return; } let neu = 0; aendere(() => { neu = wiederhole(p, i, n, ende); }); if (!neu) { hinweis.textContent = 'Bis dahin passt kein weiterer Zug.'; return; } d.close(); reiter = 'Fahrplan'; zeigeUnten(); }, 'haupt')); d.classList.add('w-dialog'); d.lastElementChild!.textContent = 'Abbrechen'; d.lastElementChild!.className = '';
  }
  function fahrplan(): Node[] {
    const schlecht = new Map(e.befunde.filter(b => b.zug !== undefined).map(b => [b.zug!, b])), nachbar = (k: string, leer: string) => Object.values(p.strecken).find(x => x.kuerzel === k)?.nachbar ?? (k || leer);
    return [el('div', { className: 'w-reihe' }, knopf('Zug anlegen', neuerZug), knopf('Beispielfahrplan', beispiel), el('span', { className: 'klein', textContent: `${p.zuege.length} ${p.zuege.length === 1 ? 'Zug' : 'Züge'}. Klicke einen Zug an, um ihn zu ändern.` })),
      ...(p.zuege.length ? [el('table', {}, el('thead', {}, el('tr', {}, ...['Zug', 'Von', 'Ankunft', 'Gleis', 'Abfahrt', 'Nach', 'Länge', ''].map(textContent => el('th', { textContent })))), el('tbody', {}, ...tageslauf(p).map(i => {
        const z = p.zuege[i]!, b = schlecht.get(i), tr = el('tr', { className: `${wahl?.art === 'zug' && wahl.i === i ? 'an' : ''} ${b ? 'w-' + b.art : ''}`, tabIndex: 0, onclick: () => waehle({ art: 'zug', i }), onkeydown: (ev: KeyboardEvent) => { if (ev.key === 'Enter') waehle({ art: 'zug', i }); } });
        tr.append(...[`${z.gattung} ${z.nr}`, nachbar(z.von, 'beginnt hier'), z.von ? uhr(z.an) : '', z.gleis, !z.nach ? '' : z.halt || !z.von ? uhr(z.ab) : 'fährt durch', z.nach ? nachbar(z.nach, '') : `endet${z.wird ? `, weiter als ${z.wird}` : ''}`, `${z.laenge} m`, b ? b.text.replace(/^Zug \d+: /, '') : ''].map(textContent => el('td', { textContent }))); return tr;
      })))] : [])];
  }
  // ---------- Fahrstraßen ----------
  function fahrstrassen(): Node[] {
    const starts = [...new Set(e.fahrwege.map(f => f.start))]; if (!starts.includes(filter)) filter = ''; const l = e.fahrwege.filter(f => (!filter || f.start === filter) && f.art === (rangier ? 'rangier' : 'zug')); if (!e.fahrwege.length) return [absatz('Sobald Gleise, Strecken und Signale stehen, findet das Programm hier alle Fahrstraßen von selbst.')];
    const von = el('select', { ariaLabel: 'Startsignal', onchange: () => { filter = von.value; zeigeUnten(); } }, el('option', { value: '', textContent: 'Alle Signale' }), ...starts.map(x => el('option', { value: x, textContent: `Signal ${x}` }))); von.value = filter;
    const art = el('select', { ariaLabel: 'Art der Fahrstraße', onchange: () => { rangier = art.value === 'r'; zeigeUnten(); } }, el('option', { value: 'z', textContent: 'Zugfahrstraßen' }), el('option', { value: 'r', textContent: 'Rangierfahrstraßen' })); art.value = rangier ? 'r' : 'z';
    const setze = (id: string, tu: (o: Bauplan['fahrstrassen'][string]) => void) => { const o = (p.fahrstrassen[id] ??= {}); tu(o); if (!Object.keys(o).length) delete p.fahrstrassen[id]; }, ort = (x: string) => Object.values(p.strecken).find(q => q.kuerzel === x)?.nachbar ?? (/^H\d+A?$/.test(x) ? `Gleis ${x.replace(/\D/g, '')}, Ende` : /^R/.test(x) ? 'vor der Strecke' : x);
    return [el('div', { className: 'w-reihe' }, art, von, el('span', { className: 'klein', textContent: `${l.length} Fahrstraßen. Zeige auf eine Zeile, um den Weg im Gleisplan zu sehen.` })),
      el('table', {}, el('thead', {}, el('tr', {}, ...['Erlaubt', 'Von', 'Nach', 'Weichen', 'km/h', ...(rangier ? [] : ['Durchrutschweg']), 'Weg'].map(textContent => el('th', { textContent })))), el('tbody', {}, ...l.map(f => {
        const o = p.fahrstrassen[f.id], kasten = (checked: boolean, ariaLabel: string, tu: (b: boolean) => void) => { const i: HTMLInputElement = el('input', { type: 'checkbox', checked, ariaLabel, onchange: () => { aendere(() => tu(i.checked)); } }); return i; }, v = zahlfeld(o?.vmax, 10, 250, n => setze(f.id, x => { x.vmax = n; }), String(f.vmax)); v.ariaLabel = `Geschwindigkeit ${f.id}`; const pruefen = v.onchange!; v.onchange = ev => { if (!v.value.trim()) aendere(() => setze(f.id, x => { delete x.vmax; })); else pruefen.call(v, ev); };
        const tr = el('tr', { className: f.aus ? 'aus' : '', onmouseenter: () => { betont = f.kanten; zeichne(); }, onmouseleave: () => { betont = []; zeichne(); } }); tr.append(...[kasten(!f.aus, `Fahrstraße ${f.id} erlaubt`, b => setze(f.id, x => { if (b) delete x.aus; else x.aus = true; })), f.start, ort(f.ziel), f.ueber.join('  ') || 'keine', v, ...(rangier ? [] : [f.kannDweg ? kasten(!o?.ohneDweg, `Durchrutschweg ${f.id}`, b => setze(f.id, x => { if (b) delete x.ohneDweg; else x.ohneDweg = true; })) : 'keiner']), f.wege > 1 ? auswahl(String(f.weg), Array.from({ length: Math.min(f.wege, 20) }, (_, i) => [String(i), i ? `Umweg ${i}` : 'Regelweg'] as [string, string]), t => setze(f.id, x => { if (Number(t)) x.weg = Number(t); else delete x.weg; })) : 'nur einer'].map(x => el('td', {}, x))); return tr;
      })))];
  }
  // ---------- Prüfung und Probefahrt ----------
  function springeZu(b: Befund) { if (b.zug !== undefined) { reiter = 'Fahrplan'; waehle({ art: 'zug', i: b.zug }); return; } if (b.ort) { const [x, y] = punkt(b.ort); halter.scrollTo({ left: X(x) * zoom - halter.clientWidth / 2, top: Y(y) * zoom - halter.clientHeight / 2, behavior: 'smooth' }); if (p.signale[b.ort + ',ost'] || p.signale[b.ort + ',west']) waehle({ art: 'signal', s: p.signale[b.ort + ',ost'] ? b.ort + ',ost' : b.ort + ',west' }); else if (p.strecken[b.ort]) waehle({ art: 'strecke', ort: b.ort }); else if (e.weichen[b.ort]) waehle({ art: 'weiche', ort: b.ort }); } }
  function fahreProbe() {
    reiter = 'Prüfung'; if (!e.paket || !p.zuege.length) { melde(p.zuege.length ? 'Behebe zuerst die Fehler.' : 'Trage zuerst einen Fahrplan ein.'); zeigeUnten(); return; } const lauf = ++laufend, g = probefahrt(JSON.parse(JSON.stringify(e.paket)), PROFIL[p.bauart]!);
    const weiter = () => { if (lauf !== laufend || !wurzel.isConnected) return; const r = g.next(); probe = { ...r.value }; if (r.done) { zeigeUnten(); if (!wahl) zeigeSeite(); return; } const b = unten.querySelector('progress'); if (b) b.value = probe.anteil; else if (reiter === 'Prüfung') zeigeUnten(); setTimeout(weiter); }; weiter();
  }
  function pruefung(): Node[] {
    const fehler = e.befunde.filter(b => b.art === 'fehler'), rest = e.befunde.filter(b => b.art === 'hinweis'), zeile = (b: Befund) => el('li', { className: 'w-' + b.art }, el('button', { type: 'button', className: 'link', textContent: b.text, disabled: !b.ort && b.zug === undefined, onclick: () => springeZu(b) }), ...(b.hilfe === 'signale' ? [knopf('Signale vorschlagen', signaleHilfe)] : [])), laeuft = probe && !probe.fertig && !probe.probleme.length;
    return [...(fehler.length ? [el('h3', { textContent: fehler.length === 1 ? 'Ein Fehler' : `${fehler.length} Fehler` }), el('ul', { className: 'w-befunde' }, ...fehler.map(zeile))] : [absatz('Keine Fehler gefunden.', 'gut')]), ...(rest.length ? [el('h3', { textContent: 'Hinweise' }), el('ul', { className: 'w-befunde' }, ...rest.map(zeile))] : []),
      el('h3', { textContent: 'Probefahrt' }), ...(laeuft ? [el('progress', { max: 1, value: probe!.anteil, ariaLabel: 'Fortschritt der Probefahrt' })] : probe ? (probe.probleme.length ? [absatz(probe.fertig ? `Alle Züge kommen durch, ${probe.probleme.length} sind aber zu spät.` : `Die Probefahrt ist stecken geblieben. ${probe.durch} von ${probe.zuege} Zügen kamen durch.`, 'w-fehler'), el('ul', { className: 'w-befunde' }, ...probe.probleme.slice(0, 30).map(x => { const i = p.zuege.findIndex(z => z.nr === x.nr); return el('li', {}, el('button', { type: 'button', className: 'link', textContent: `Zug ${x.nr} ${x.text}`, disabled: i < 0, onclick: () => { reiter = 'Fahrplan'; waehle({ art: 'zug', i }); } })); }))] : [absatz(`Alle ${probe.zuege} Züge sind pünktlich durchgefahren.`, 'gut')]) : [absatz('Das Programm bedient dein Stellwerk einen ganzen Tag lang selbst und meldet, welcher Zug hängen bleibt oder zu spät kommt.')]), ...(laeuft ? [] : [knopf(probe ? 'Noch einmal fahren' : 'Probefahrt starten', fahreProbe)])];
  }
  function allgemein(): Node[] {
    const platz = (text: string, dx: number, dy: number, hinten = false) => knopf(text, () => { aendere(() => { if (hinten) { if (p.spalten + dx > MAX.spalten || p.zeilen + dy > MAX.zeilen) return 'Größer geht es nicht.'; p.spalten += dx; p.zeilen += dy; } else if (!verschiebe(p, dx, dy)) return 'Größer geht es nicht.'; }); });
    return [el('div', { className: 'w-allgemein' }, feld('Name des Stellwerks', textfeld(p.name, 50, t => { if (!t) return 'Das Stellwerk braucht einen Namen.'; p.name = t; })), feld('Beschreibung für den Shop', textfeld(p.text, 400, t => { p.text = t; })), feld('Aussehen', auswahl(p.bauart, [['l90', 'Bauart L90'], ['siemens', 'Bauart Siemens']], t => { p.bauart = t as 'l90'; })), feld('Bereichskennzahl', textfeld(p.bezirk, 2, t => { if (!/^\d{0,2}$/.test(t)) return 'Die Kennzahl hat höchstens zwei Ziffern.'; p.bezirk = t; }), 'Steht beim Bedienen vor jedem Namen. Darf leer bleiben.'),
      feld('Uhrzeit beim Spielen', auswahl(p.echtzeit ? 'e' : 's', [['s', 'Simulationszeit mit Pause und Zeitraffer'], ['e', 'Echte Uhrzeit']], t => { p.echtzeit = t === 'e'; }))), el('h3', { textContent: 'Mehr Platz zum Zeichnen' }), el('div', { className: 'w-reihe' }, platz('Links', 4, 0), platz('Rechts', 4, 0, true), platz('Oben', 0, 1), platz('Unten', 0, 1, true))];
  }

  // ---------- Assistent ----------
  function assistent() {
    const links = el('input', { type: 'text', maxLength: 40, value: 'Altfeld' }), rechts = el('input', { type: 'text', maxLength: 40, value: 'Neustadt' }), anzahl = el('select', {}, ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => el('option', { value: String(n), textContent: String(n) }))), zwei = el('input', { type: 'checkbox' }), plan2 = el('input', { type: 'checkbox', checked: true }), bau = () => { aendere(() => { zeichneVorlage(p, { links: links.value, rechts: rechts.value, gleise: Number(anzahl.value), zweigleisig: zwei.checked }); schlageSignaleVor(p); e = baue(p); if (plan2.checked) beispielfahrplan(p, e); }); wahl = null; nimm('waehlen'); passe(); }; anzahl.value = '3';
    const d = dialog('Bahnhof zeichnen lassen', absatz(p.kanten.length ? 'Der neue Bahnhof ersetzt deine Zeichnung. Mit „Rückgängig“ holst du sie zurück.' : 'Beantworte vier Fragen, dann steht ein spielbarer Bahnhof. Du kannst danach alles ändern.'), feld('Nachbarbahnhof links', links), feld('Nachbarbahnhof rechts', rechts, 'Leer lassen für einen Kopfbahnhof.'), feld('Gleise im Bahnhof', anzahl), el('label', { className: 'w-haken' }, zwei, el('span', { textContent: 'Strecke hat zwei Gleise' })), el('label', { className: 'w-haken' }, plan2, el('span', { textContent: 'Beispielfahrplan gleich mit anlegen' })), knopf('Bahnhof zeichnen', () => { d.close(); bau(); }, 'haupt')); d.classList.add('w-dialog'); d.lastElementChild!.textContent = 'Abbrechen'; d.lastElementChild!.className = '';
  }

  // ---------- Aufbau ----------
  const unten = el('div', { className: 'w-inhalt' }), reihe = el('div', { className: 'w-reiter', role: 'tablist' }), REITER: Record<string, () => Node[]> = { 'Prüfung': pruefung, 'Fahrstraßen': fahrstrassen, 'Fahrplan': fahrplan, 'Allgemein': allgemein };
  function zeigeUnten() { const oben = unten.scrollTop, fehler = e.befunde.filter(b => b.art === 'fehler').length; reihe.replaceChildren(...Object.keys(REITER).map(r => { const b = knopf(r + (r === 'Prüfung' && fehler ? ` (${fehler})` : ''), () => { reiter = r; betont = []; unten.scrollTop = 0; zeigeUnten(); zeichne(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(r === reiter)); return b; })); unten.replaceChildren(...REITER[reiter]!()); unten.scrollTop = oben; }
  const tipp = el('p', { className: 'w-tipp' }), leiste = el('div', { className: 'w-werkzeuge', role: 'toolbar', ariaLabel: 'Werkzeuge' });
  function nimm(w: Werkzeug) { werkzeug = w; tipp.textContent = WERKZEUGE.find(x => x[0] === w)![3]; leiste.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(WERKZEUGE[i]![0] === w))); zeichne(); }
  leiste.append(...WERKZEUGE.map(([w, t, d]) => { const i = s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); i.append(s('path', { d })); return el('button', { type: 'button', title: t, ariaLabel: t, onclick: () => nimm(w) }, i); }));
  const titel = el('strong'), rueck = knopf('Rückgängig', () => springe(zurueck, vor)), wieder = knopf('Wiederherstellen', () => springe(vor, zurueck)), spiel = knopf('Probespielen', () => void (async () => { if (await speichere()) dienste.spiele(p.id); })(), 'haupt');
  const passe = () => { const b = halter.clientWidth - 8, h = halter.clientHeight - 8; if (b > 0) zoom = Math.max(0.5, Math.min(1.5, b / (p.spalten * B + 2 * RAND), Math.max(0.8, h / (p.zeilen * H + 2 * RAND)))); zeichne(); }, zoome = (f: number) => { zoom = Math.max(0.4, Math.min(2.5, zoom * f)); zeichne(); };
  const wurzel = el('div', { className: 'k werkstatt' },
    el('header', {}, knopf('Zurück', () => void (async () => { if (await speichere()) { removeEventListener('keydown', taste); dienste.zurueck(); } })()), titel, stand, rueck, wieder, knopf('Assistent', assistent), knopf('Signale vorschlagen', signaleHilfe), spiel),
    leiste, el('div', { className: 'w-mitte' }, el('div', { className: 'w-kopf' }, tipp, meldung, el('div', { className: 'w-zoom' }, knopf('−', () => zoome(0.8), '', { ariaLabel: 'Verkleinern' }), knopf('+', () => zoome(1.25), '', { ariaLabel: 'Vergrößern' }), knopf('Einpassen', passe))), halter), seite, el('section', { className: 'w-unten' }, reihe, unten));
  function zeige() { titel.textContent = p.name; rueck.disabled = !zurueck.length; wieder.disabled = !vor.length; spiel.disabled = !e.paket || !p.zuege.length; spiel.title = spiel.disabled ? 'Geht, sobald keine Fehler mehr da sind und ein Fahrplan eingetragen ist.' : ''; zeichne(); zeigeSeite(); zeigeUnten(); }
  function taste(ev: KeyboardEvent) {
    if (!wurzel.isConnected) { removeEventListener('keydown', taste); return; } if (document.querySelector('dialog[open]') || (ev.target as Element).matches('input:not([type=checkbox]), textarea, select')) return; const strg = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
    if (strg && k === 'z' && !ev.shiftKey) { ev.preventDefault(); springe(zurueck, vor); } else if (strg && (k === 'y' || (k === 'z' && ev.shiftKey))) { ev.preventDefault(); springe(vor, zurueck); } else if (k === 'delete' || k === 'backspace') { if (wahl && wahl.art !== 'weiche') { ev.preventDefault(); loesche(wahl); } } else if (k === 'escape') { strich = null; nimm('waehlen'); waehle(null); }
  }
  addEventListener('keydown', taste); stand.textContent = 'Gespeichert'; zeige(); nimm(werkzeug); requestAnimationFrame(() => { passe(); if (!p.kanten.length) assistent(); }); return wurzel;
}
export { neuerPlan };
