// Fahrplan für den Spieler: je Zug eine Zeile, die Orte in der Reihenfolge des Gleisbilds.
import type { FahrplanEintrag, StreckenDaten } from '../kern/typen.ts';
import type { Zuglage } from '../kern/zuglage.ts';

export interface FahrplanPaket { name: string; tag?: string; fahrplan: FahrplanEintrag[]; strecken: StreckenDaten[]; gleisorte: Record<string, string> }
export interface FahrplanLage { zeit: number; zuglagen: Record<string, Zuglage> }
type Halt = { ort: string; gleis: string; an?: number; ab: number; durch: boolean };
const uhr = (s: number) => `${Math.floor(s / 3600) % 24}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };

export function fahrplan(p: FahrplanPaket, zeigen: ((l: FahrplanLage) => void)[]): HTMLElement {
  const strecke = (id: string) => p.strecken.find(s => s.id === id), am = (id: string) => strecke(id)?.nachbar.replace(/ (im|\().*/, '') ?? '', west = (x: FahrplanEintrag) => (strecke(x.nach)?.seite ?? (strecke(x.von)?.seite === 'ost' ? 'west' : 'ost')) === 'west';
  const halte = (x: FahrplanEintrag): Halt[] => [
    ...(x.halte ?? [{ gleis: x.gleis, abfahrt: x.abfahrt }]).map((h): Halt => ({ ort: 'halt' in h && h.halt ? h.halt : p.gleisorte[h.gleis] ?? p.name, gleis: 'halt' in h && h.halt ? '' : h.gleis.at(-1)!, ...('ankunft' in h && h.ankunft !== undefined ? { an: h.ankunft } : {}), ab: h.abfahrt, durch: false })),
    ...(x.durchfahrten ?? []).map((d): Halt => ({ ort: p.gleisorte[d.gleis] ?? '', gleis: d.gleis.at(-1)!, ab: d.zeit, durch: true })),
  ].sort((a, b) => a.ab - b.ab);
  // Spalten nach dem Zug mit den meisten Orten, in Fahrtrichtung Westen gelesen.
  const laengster = p.fahrplan.map(x => ({ x, h: halte(x) })).sort((a, b) => b.h.length - a.h.length)[0], orte = laengster ? laengster.h.map(h => h.ort) : []; if (laengster && !west(laengster.x)) orte.reverse();
  const ende = (seite: 'ost' | 'west') => p.fahrplan.map(x => (seite === 'west') === west(x) ? strecke(x.nach) && x.ziel : strecke(x.von) && x.start).find(Boolean) || p.strecken.findLast(s => s.seite === seite && !s.gegen)?.nachbar || '';
  const nachbarn = (seite: 'ost' | 'west') => p.fahrplan.some(x => x.nachbarzeiten) ? [...new Set(p.strecken.filter(s => s.seite === seite && !s.gegen && !s.abstell).map(s => am(s.id)))].join(' / ') : ende(seite), links = nachbarn('ost'), rechts = nachbarn('west'), zeilen = new Map<string, HTMLTableRowElement>(), koerper = el('tbody');
  for (const x of p.fahrplan) {
    const w = west(x), h = halte(x), ganzVon = !!strecke(x.von), ganzNach = !!strecke(x.nach), ein = ganzVon && !strecke(x.von)!.abstell ? `${x.nachbarzeiten ? am(x.von) + ' ' : ''}${uhr(x.startzeit ?? x.einbruch)}` : '', aus = ganzNach && x.zielzeit !== undefined ? `${x.nachbarzeiten ? am(x.nach) + ' ' : ''}${uhr(x.zielzeit)}` : '';
    const zelle = (ort: string) => { const q = h.find(y => y.ort === ort); if (!q) return el('td'); const ab = x.wird && q === h.at(-1) ? '' : uhr(q.ab); return el('td', { className: q.durch ? 'durch' : '', title: q.durch ? 'Durchfahrt, Zeit geschätzt' : '' }, q.durch ? `(${ab})` : [q.an === undefined ? '' : uhr(q.an), ab].filter(Boolean).join(' – '), ...(q.gleis ? [el('small', { textContent: `Gl. ${q.gleis}` })] : [])); };
    const z = el('tr', {}, el('td', { className: 'nr', textContent: x.nr }), el('td', { textContent: x.linie ?? x.gattung }), el('td', { className: 'weg', textContent: `${x.start ?? strecke(x.von)?.nachbar ?? ''} → ${x.ziel ?? strecke(x.nach)?.nachbar ?? ''}` }),
      el('td', { textContent: w ? ein : aus }), ...orte.map(zelle), el('td', { textContent: w ? aus : ein }), el('td', { className: 'folge', textContent: x.wird ? `wird ${x.wird}` : '' }), el('td', { className: 'lage' }));
    zeilen.set(x.nr, z); koerper.append(z);
  }
  const alle = el('input', { type: 'checkbox' }), suche = el('input', { placeholder: 'Zug suchen', ariaLabel: 'Zug suchen', spellcheck: false });
  const d = el('div', { className: 'fahrplan' }, el('div', { className: 'fp-kopf' }, el('b', { textContent: 'Fahrplan' + (p.tag ? ' ' + new Date(p.tag + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }) : '') }), suche, el('label', {}, alle, 'Auch gefahrene Züge')),
    el('div', { className: 'fp-tafel' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Zug', 'Linie', 'Weg', links, ...orte, rechts, 'Danach', 'Lage'].map(t => el('th', { textContent: t })))), koerper)));
  zeigen.push(l => {
    if (d.hidden) return; const s = suche.value.trim();
    for (const x of p.fahrplan) {
      const z = zeilen.get(x.nr)!, [stand, sek] = l.zuglagen[x.nr] ?? ['', 0], min = Math.floor(sek / 60), text = stand === 'a' ? 'fällt aus' : stand === 'x' ? 'durch' : min > 0 ? `+${min} min` : stand === 'f' ? 'pünktlich' : x.einbruch - l.zeit < 600 ? 'kommt' : '';
      z.hidden = (stand === 'x' && !alle.checked) || (s !== '' && !x.nr.includes(s)); const k = [stand === 'f' ? 'da' : stand === 'x' ? 'weg' : '', min > 2 && stand !== 'x' ? 'spaet' : ''].filter(Boolean).join(' '); if (z.className !== k) z.className = k;
      const f = z.lastElementChild!; if (f.textContent !== text) f.textContent = text;
    }
  });
  return d;
}
