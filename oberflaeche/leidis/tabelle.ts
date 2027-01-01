// Tabelle mit den Spalten-, Tabellen- und Zeilenfunktionen aus dem LeiDis-Handbuch, Kapitel 6.
type Wert = string | number | null;
export interface Spalte<T> { id: string; tip?: string; wert: (x: T) => Wert; text?: (x: T) => string; farbe?: (x: T) => string | undefined; aus?: boolean; breit?: boolean }
type Op = '=' | '<>' | '<' | '<=' | '>' | '>=' | 'NULL';
interface Bedingung { op: Op; wert: Wert }
interface Filter { oder: boolean; liste: Bedingung[] }
export interface Zeilenmenue<T> { text: string; tu: (x: T) => void }
const OPS: [Op, string][] = [['=', 'gleich'], ['<>', 'ungleich'], ['<', 'kleiner'], ['<=', 'kleiner/gleich'], ['>', 'größer'], ['>=', 'größer/gleich']];
export const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
const vergleiche = (a: Wert, b: Wert) => (a === b ? 0 : a === null || a === '' ? -1 : b === null || b === '' ? 1 : typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'de', { numeric: true }));
const trifft = (w: Wert, b: Bedingung) => { if (b.op === 'NULL') return w === null || w === ''; const v = vergleiche(w, b.wert); return { '=': v === 0, '<>': v !== 0, '<': v < 0, '<=': v <= 0, '>': v > 0, '>=': v >= 0 }[b.op]; };

/** Kontextmenü an der Maus. Untermenüs klappen beim Anklicken auf. */
export function klappe(x: number, y: number, punkte: (readonly [string, (() => void) | (readonly [string, () => void])[]] | null)[]) {
  document.querySelector('.ld-menue')?.remove(); const m = el('div', { className: 'ld-menue' }); m.setAttribute('role', 'menu');
  for (const p of punkte) { if (!p) { m.append(el('hr')); continue; } const [t, tu] = p; if (typeof tu === 'function') m.append(el('button', { textContent: t, onclick: () => { m.remove(); tu(); } })); else { const u = el('div', { className: 'ld-unter', hidden: true }, ...tu.map(([q, f]) => el('button', { textContent: q, onclick: () => { m.remove(); f(); } }))); m.append(el('button', { textContent: t + '  ▸', onclick: () => { u.hidden = !u.hidden; m.style.top = Math.max(0, Math.min(y, innerHeight - m.offsetHeight)) + 'px'; } }), u); } }
  document.body.append(m); m.style.left = Math.max(0, Math.min(x, innerWidth - m.offsetWidth)) + 'px'; m.style.top = Math.max(0, Math.min(y, innerHeight - m.offsetHeight)) + 'px';
}
addEventListener('pointerdown', e => { if (!(e.target as Element).closest?.('.ld-menue')) document.querySelector('.ld-menue')?.remove(); });
addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelector('.ld-menue')?.remove(); });

export class Tabelle<T> {
  readonly feld = el('div', { className: 'ld-tabelle' }); private kopf = el('tr'); private rumpf = el('tbody'); private zeilen: T[] = []; private sort: { id: string; ab: boolean } | null; private aus = new Set<string>(); private leer = false; private hell = new Set<string>(); private filter = new Map<string, Filter>(); private gewaehlt: string | null = null; private stand = '';
  private spalten: Spalte<T>[]; private o: { schluessel: (x: T) => string; klasse?: (x: T) => string; menue?: Zeilenmenue<T>[]; doppel?: (x: T) => void };
  constructor(spalten: Spalte<T>[], o: { schluessel: (x: T) => string; klasse?: (x: T) => string; menue?: Zeilenmenue<T>[]; doppel?: (x: T) => void; sort?: string }) {
    this.spalten = spalten; this.o = o; this.sort = o.sort ? { id: o.sort.replace('-', ''), ab: o.sort.startsWith('-') } : null; for (const s of spalten) if (s.aus) this.aus.add(s.id);
    this.feld.append(el('table', {}, el('thead', {}, this.kopf), this.rumpf));
  }
  zeige(zeilen: T[]) { this.zeilen = zeilen; this.male(); }
  private text(s: Spalte<T>, x: T) { return s.text ? s.text(x) : String(s.wert(x) ?? ''); }
  private sichtbar() { return this.spalten.filter(s => !this.aus.has(s.id) && !(this.leer && this.zeilen.every(x => this.text(s, x) === ''))); }
  private male(immer = false) {
    const sp = this.sichtbar(); let z = this.zeilen.filter(x => [...this.filter].every(([id, f]) => { const w = this.spalten.find(s => s.id === id)!.wert(x); return f.oder ? f.liste.some(b => trifft(w, b)) : f.liste.every(b => trifft(w, b)); }));
    if (this.sort) { const s = this.spalten.find(q => q.id === this.sort!.id)!, r = this.sort.ab ? -1 : 1; z = z.toSorted((a, b) => r * vergleiche(s.wert(a), s.wert(b))); }
    const inhalt = z.map(x => [this.o.schluessel(x), this.o.klasse?.(x) ?? '', ...sp.map(s => this.text(s, x) + (s.farbe?.(x) ?? ''))]), stand = JSON.stringify([sp.map(s => s.id), this.sort, [...this.hell], [...this.filter.keys()], this.gewaehlt, inhalt]);
    if (!immer && stand === this.stand) return; this.stand = stand;
    const ecke = el('th', { className: 'ld-zk', title: 'Rechtsklick: Tabellenfunktionen' }); ecke.oncontextmenu = e => { e.preventDefault(); this.tabellenmenue(e); };
    this.kopf.replaceChildren(ecke, ...sp.map(s => { const pfeil = this.sort?.id === s.id ? (this.sort.ab ? ' ↓' : ' ↑') : '', th = el('th', { title: s.tip ?? '', className: this.filter.has(s.id) ? 'ld-gefiltert' : '', textContent: s.id + pfeil }); th.onclick = () => { this.sort = { id: s.id, ab: this.sort?.id === s.id ? !this.sort.ab : false }; this.male(); }; th.oncontextmenu = e => { e.preventDefault(); this.spaltenmenue(e, s); }; return th; }));
    this.rumpf.replaceChildren(...z.map((x, i) => {
      const k = inhalt[i]![0]!, tr = el('tr', { className: inhalt[i]![1]! + (this.gewaehlt === k ? ' ld-wahl' : '') }), kopf = el('td', { className: 'ld-zk' }); kopf.oncontextmenu = e => { e.preventDefault(); this.tabellenmenue(e); };
      tr.append(kopf, ...sp.map(s => { const td = el('td', { textContent: this.text(s, x), className: (this.hell.has(s.id) ? 'ld-hell ' : '') + (s.breit ? 'ld-breit' : '') }), f = s.farbe?.(x); if (f) td.style.color = f; td.oncontextmenu = e => { e.preventDefault(); this.zeilenmenue(e, x, s); }; return td; }));
      tr.onclick = () => { this.gewaehlt = this.gewaehlt === k ? null : k; this.male(); }; if (this.o.doppel) tr.ondblclick = () => this.o.doppel!(x); return tr;
    }));
    if (!z.length) this.rumpf.append(el('tr', { className: 'ld-nichts' }, el('td', { colSpan: sp.length + 1, textContent: this.filter.size && this.zeilen.length ? 'Kein Eintrag entspricht dem Filter.' : 'Keine Einträge' })));
  }
  private spaltenmenue(e: MouseEvent, s: Spalte<T>) {
    const aus = this.spalten.filter(q => this.aus.has(q.id));
    klappe(e.clientX, e.clientY, [['Ausblenden', () => { this.aus.add(s.id); this.male(); }], ...(aus.length ? [['Einblenden…', aus.map(q => [q.id, () => { this.aus.delete(q.id); this.male(); }] as const)] as const] : []), ['Alle einblenden', () => { this.aus.clear(); this.leer = false; this.male(); }], ['Leerspalten ausblenden', () => { this.leer = true; this.male(); }], ['Ausgeblendete Leerspalten einblenden', () => { this.leer = false; this.male(); }], null,
      ['Filtern…', () => this.filterfenster(s)], ['Nicht filtern', () => { this.filter.delete(s.id); this.male(); }], ['Alle Spalten nicht filtern', () => { this.filter.clear(); this.male(); }], null, ['Farblich hervorheben', () => { this.hell.add(s.id); this.male(); }], ['Farblich nicht hervorheben', () => { this.hell.delete(s.id); this.male(); }]]);
  }
  private tabellenmenue(e: MouseEvent) { klappe(e.clientX, e.clientY, [['Alle einblenden', () => { this.aus.clear(); this.leer = false; this.male(); }], ['Leerspalten ausblenden', () => { this.leer = true; this.male(); }], ['Ausgeblendete Leerspalten einblenden', () => { this.leer = false; this.male(); }], ['Alle Spalten nicht filtern', () => { this.filter.clear(); this.male(); }]]); }
  private zeilenmenue(e: MouseEvent, x: T, s: Spalte<T>) {
    klappe(e.clientX, e.clientY, [...(this.o.menue ?? []).map(m => [m.text, () => m.tu(x)] as const), ['Filtern nach diesem Wert', OPS.map(([op, t]) => [t, () => { this.filter.set(s.id, { oder: false, liste: [{ op, wert: s.wert(x) }] }); this.male(); }] as const)], ['Nicht filtern', () => { this.filter.delete(s.id); this.male(); }]]);
  }
  /** Filterfenster: links die vorhandenen Werte, rechts die Bedingungen. */
  private filterfenster(s: Spalte<T>) {
    const d = el('dialog', { className: 'ld-filter' }), werte = new Map<string, Wert>(); for (const x of this.zeilen) { const w = s.wert(x); if (w !== null && w !== '') werte.set(this.text(s, x) || String(w), w); }
    const alt = this.filter.get(s.id), liste: Bedingung[] = [...alt?.liste ?? []], oder = el('input', { type: 'checkbox', checked: alt?.oder ?? true }), eingabe = el('input', { ariaLabel: 'Wert' }), links = el('select', { size: 12, ariaLabel: 'Vorhandene Werte' }, ...[...werte].sort((a, b) => vergleiche(a[1], b[1])).map(([t]) => el('option', { textContent: t }))), rechts = el('select', { size: 12, ariaLabel: 'Bedingungen' }); let op: Op = '=';
    const anzeige = (w: Wert) => [...werte].find(([, q]) => q === w)?.[0] ?? String(w ?? ''), male = () => rechts.replaceChildren(...liste.map(b => el('option', { textContent: `${b.op}  ${b.op === 'NULL' ? '' : anzeige(b.wert)}` }))); links.onchange = () => { eingabe.value = links.value; };
    const dazu = () => { const t = eingabe.value.trim(); if (!t && op !== 'NULL') return; const w = werte.get(t) ?? ([...werte.values()].every(q => typeof q === 'number') && t !== '' && !isNaN(Number(t)) ? Number(t) : t); liste.push({ op, wert: w }); male(); };
    const ops = el('div', { className: 'ld-ops' }, ...(['<', '<=', '>', '>=', '<>', '=', 'NULL'] as Op[]).map(o => { const b = el('button', { type: 'button', textContent: o, title: OPS.find(q => q[0] === o)?.[1] ?? 'leer' }); b.setAttribute('aria-pressed', String(o === op)); b.onclick = () => { op = o; for (const q of ops.children) q.setAttribute('aria-pressed', String(q === b)); if (o === 'NULL') dazu(); }; return b; }));
    const weg = el('button', { type: 'button', textContent: '<-', title: 'Bedingung entfernen', onclick: () => { if (rechts.selectedIndex >= 0) { liste.splice(rechts.selectedIndex, 1); male(); } } }), alleWeg = el('button', { type: 'button', textContent: '<<-', title: 'Alle entfernen', onclick: () => { liste.length = 0; male(); } });
    d.append(el('h2', { textContent: `Filtern: ${s.id}` }), el('div', { className: 'ld-filterwerte' }, links, el('div', {}, el('button', { type: 'button', textContent: '->', title: 'Übernehmen', onclick: dazu }), alleWeg, weg), rechts), el('label', {}, 'Wert: ', eingabe), el('label', {}, oder, ' OR-Verknüpfung'), ops,
      el('div', { className: 'ld-knoepfe' }, el('button', { type: 'button', className: 'ld-haupt', textContent: 'OK', onclick: () => { if (!liste.length && eingabe.value.trim()) dazu(); if (liste.length) this.filter.set(s.id, { oder: oder.checked, liste }); else this.filter.delete(s.id); d.close(); this.male(); } }), el('button', { type: 'button', textContent: 'Abbrechen', onclick: () => d.close() })));
    male(); d.onclose = () => d.remove(); document.body.append(d); d.showModal();
  }
}
