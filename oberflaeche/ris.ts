// RIS-Eingabe: links suchen, in der Mitte die Treffer, rechts die Fahrt mit ihrem Verlauf und den Eingaben.
// Aufteilung nach der veröffentlichten Kurzbeschreibung des RIS-Eingabetools, selbst gestaltet, ohne fremdes Logo.
import { GRUENDE, QUALITAET, type RisBild, type RisFahrtbild, type RisZeile } from '../kern/ris.ts';
import type { Frage } from './konto.ts';

type Kind = Node | string;
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: Kind[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
const uhr = (s: number) => [s / 3600 % 24, s / 60 % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
const gl = (g: string) => g.at(-1) ?? '', plus = (n: number) => n > 0 ? `+${n}` : '+0';
const liste = (l: Record<number, string>) => Object.entries(l).sort((a, b) => a[1].localeCompare(b[1], 'de')).map(([k, t]) => el('option', { value: k, textContent: t }));
/** Ab dieser Verspätung erinnert die Trefferliste an einen fehlenden Grund. */
const GRUND_AB = 6;

export function ris(frage: Frage, name: string): { feld: HTMLElement; zeige: (b: RisBild) => void; uhr: (zeit: number) => void } {
  let bild: RisBild | null = null, zeit = 0, zug = '', form = ''; const halte = new Set<number>();
  const feld = (t: string, e: HTMLElement) => el('label', {}, el('span', { textContent: t }), e), knopf = (t: string, f: () => void, k = '') => el('button', { type: 'button', textContent: t, className: k, onclick: f });

  // Suche
  const ort = el('select', {}, el('option', { value: '', textContent: 'Alle' })), nummer = el('input', { inputMode: 'numeric', maxLength: 6, spellcheck: false, autocomplete: 'off' }), linie = el('select', {}, el('option', { value: '', textContent: 'Alle' }));
  const ab = el('input', { type: 'time' }), nur = el('input', { type: 'checkbox' }), alte = el('input', { type: 'checkbox' });
  const leeren = knopf('Zurücksetzen', () => { ort.value = linie.value = nummer.value = ab.value = ''; nur.checked = alte.checked = false; treffer(); });
  const suche = el('form', { className: 'r-suche', onsubmit: (e: Event) => { e.preventDefault(); const t = treffer(); if (t.length === 1) waehle(t[0]!.nr); } }, el('h2', { textContent: 'Fahrt suchen' }), feld('Haltestelle', ort), feld('Fahrtnummer', nummer), feld('Linie', linie), feld('Ab Uhrzeit', ab),
    el('label', { className: 'haken' }, nur, 'Nur mit Abweichung'), el('label', { className: 'haken' }, alte, 'Auch beendete Fahrten'), el('div', { className: 'knoepfe' }, el('button', { type: 'submit', className: 'haupt', textContent: 'Suchen' }), leeren));
  suche.oninput = () => treffer();

  const trefferKopf = el('h2'), trefferListe = el('tbody'), fahrtFeld = el('section', { className: 'r-fahrt' }), formular = el('div', { className: 'r-form' }), antwort = el('div', { className: 'r-antwort', role: 'status' }), uhrzeit = el('span', { className: 'r-uhr' }), stoerZahl = el('b');
  const dialog = el('dialog', { className: 'r-dialog' });
  const kopf = el('header', {}, el('strong', { textContent: 'RIS-Eingabe' }), el('span', { textContent: name }), uhrzeit, el('button', { onclick: () => stoerungen() }, 'Störung ', stoerZahl), knopf('Hilfe', hilfe));

  const fahrt = () => bild?.fahrten.find(f => f.nr === zug);
  const abweichung = (f: RisFahrtbild) => f.ausfall || f.spaet > 0 || !!f.grund || !!f.stoerung || f.qualitaet.length > 0 || !!f.freitext || f.halte.some(h => h.ausfall || h.gleisNeu);
  const abfahrt = (f: RisFahrtbild, o: string) => { const h = o ? f.halte.find(x => x.name === o) : f.halte[0]; return h ? h.ab ?? h.an ?? 0 : undefined; };
  function treffer(): RisFahrtbild[] {
    if (!bild) return []; const o = ort.value, von = ab.value ? Number(ab.value.slice(0, 2)) * 3600 + Number(ab.value.slice(3)) * 60 : 0;
    const l = bild.fahrten.filter(f => (alte.checked || f.stand !== 'x' || f.nr === nummer.value.trim()) && (!linie.value || f.linie === linie.value) && f.nr.startsWith(nummer.value.trim()) && abfahrt(f, o) !== undefined && abfahrt(f, o)! >= von && (!nur.checked || abweichung(f))).sort((a, b) => abfahrt(a, o)! - abfahrt(b, o)!);
    trefferKopf.textContent = l.length === 1 ? '1 Fahrt' : `${l.length} Fahrten`;
    const fokus = (document.activeElement as HTMLElement | null)?.dataset.zug;
    trefferListe.replaceChildren(...l.map(f => {
      const b = el('button', { type: 'button', textContent: f.nr, onclick: () => waehle(f.nr) }); b.dataset.zug = f.nr; const fehlt = f.spaet >= GRUND_AB && !f.grund && !f.stoerung && !f.ausfall && f.stand !== 'x';
      const lage = f.ausfall ? el('span', { className: 'rot', textContent: 'Ausfall' }) : f.spaet || f.stand ? el('span', { className: f.spaet >= GRUND_AB ? 'rot' : 'gruen', textContent: plus(f.spaet) }) : '';
      const hinweis = f.stand === 'x' && !f.ausfall ? 'beendet' : fehlt ? 'Grund fehlt' : f.halte.some(h => h.ausfall) && !f.ausfall ? 'Haltausfall' : f.halte.some(h => h.gleisNeu) ? 'Gleiswechsel' : f.stand === 'f' ? 'unterwegs' : '';
      return el('tr', { className: f.nr === zug ? 'gewaehlt' : f.stand === 'x' ? 'alt' : '', onclick: () => waehle(f.nr) }, el('td', {}, b), el('td', { textContent: uhr(abfahrt(f, o)!) }), el('td', { className: 'weg', textContent: `${f.start} – ${f.ziel}` }), el('td', {}, lage), el('td', { className: fehlt ? 'rot' : '', textContent: hinweis }));
    }));
    if (fokus) trefferListe.querySelector<HTMLElement>(`[data-zug="${fokus}"]`)?.focus({ preventScroll: true }); return l;
  }
  function waehle(nr: string) { if (nr !== zug) { zug = nr; halte.clear(); schliesse(); } treffer(); zeichne(); }

  // Fahrt
  const VORFAELLE = ['Prognose', 'Ausfall', 'Haltausfall', 'Gleiswechsel', 'Grund', 'Qualitätsmangel', 'Freitext'] as const;
  function zeit2(soll: number | undefined, ist: number | undefined, h: RisZeile) {
    if (soll === undefined) return [el('td'), el('td')]; const spaet = ist !== undefined ? Math.max(0, Math.floor((ist - soll) / 60)) : h.spaet, k = h.ausfall ? 'weg' : ist !== undefined ? 'ist' : h.von === 'hand' ? 'hand' : '';
    return [el('td', { className: h.ausfall ? 'weg' : '', textContent: uhr(soll) }), el('td', { className: `prog ${k} ${!h.ausfall && spaet >= GRUND_AB ? 'rot' : 'gruen'}`, title: ist !== undefined ? 'Gemeldete Zeit' : h.von === 'hand' ? 'Von Hand eingegebene Prognose' : 'Automatische Prognose', textContent: h.ausfall || (h.fest && h.ab !== undefined) ? '' : uhr(Math.max(soll, ist ?? soll + h.spaet * 60)) })];
  }
  function zeichne() {
    const f = fahrt(); if (!f) { fahrtFeld.replaceChildren(el('p', { className: 'leer', textContent: 'Wähle in der Liste eine Fahrt aus.' })); return; }
    const fokus = (document.activeElement as HTMLElement | null)?.dataset.halt, waehlbar = f.halte.filter(h => !h.fest && !h.vorbei); for (const n of halte) if (!waehlbar.some(h => h.nr === n)) halte.delete(n);
    const haken = (h: RisZeile) => { const c = el('input', { type: 'checkbox', checked: halte.has(h.nr), ariaLabel: `${h.name} auswählen`, onchange: () => { if (c.checked) halte.add(h.nr); else halte.delete(h.nr); zeichne(); } }); c.dataset.halt = String(h.nr); return c; };
    const alle = el('input', { type: 'checkbox', checked: waehlbar.length > 0 && halte.size === waehlbar.length, disabled: !waehlbar.length, ariaLabel: 'Alle Halte auswählen', onchange: () => { if (alle.checked) waehlbar.forEach(h => halte.add(h.nr)); else halte.clear(); zeichne(); } }); alle.dataset.halt = 'alle';
    const info = (t: string, w: string, k = '') => w ? [el('dt', { textContent: t }), el('dd', { className: k, textContent: w })] : [];
    fahrtFeld.replaceChildren(
      el('div', { className: 'r-titel' }, el('h1', { textContent: `${f.linie} (${f.nr})` }), el('span', { textContent: `${f.start} – ${f.ziel}` }), el('b', { className: f.ausfall || f.spaet >= GRUND_AB ? 'rot' : 'gruen', textContent: f.ausfall ? 'Fahrt fällt aus' : f.stand === 'x' ? `Beendet, ${plus(f.spaet)}` : f.stand === 'f' ? `Unterwegs, ${plus(f.spaet)}` : f.spaet ? `Erwartet, ${plus(f.spaet)}` : 'Noch nicht unterwegs' })),
      el('div', { className: 'vorfaelle' }, ...VORFAELLE.map(v => knopf(v === 'Ausfall' && f.ausfall ? 'Ausfall zurücknehmen' : v, () => oeffne(v), form === v ? 'an' : ''))), formular, antwort,
      el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, alle), ...['Haltestelle', 'Ankunft', 'Prognose', 'Abfahrt', 'Prognose', 'Gleis', 'Status'].map(t => el('th', { textContent: t })))), el('tbody', {}, ...f.halte.map(h => el('tr', { className: [h.vorbei ? 'alt' : '', halte.has(h.nr) ? 'gewaehlt' : ''].join(' ') }, el('td', {}, ...(h.fest || h.vorbei ? [] : [haken(h)])), el('td', { className: 'halt' + (h.ausfall ? ' weg' : ''), textContent: h.name }), ...zeit2(h.an, h.istAn, h), ...zeit2(h.ab, h.istAb, h),
        el('td', {}, ...(h.gleisNeu ? [el('s', { textContent: gl(h.gleis) }), ' ', el('b', { className: 'rot', textContent: gl(h.gleisNeu) })] : [gl(h.gleis)])), el('td', { className: h.ausfall ? 'rot' : '', textContent: h.ausfall ? 'Halt fällt aus' : h.vorbei ? 'abgefahren' : h.istAn !== undefined ? 'am Bahnsteig' : h.fest ? 'außerhalb des Stellbereichs' : '' }))))),
      el('dl', {}, ...info('Grund', f.grund ? GRUENDE[f.grund]! : ''), ...info('Grund aus Störung', f.stoerung ? GRUENDE[f.stoerung]! : ''), ...info('Qualitätsabweichung', f.qualitaet.map(n => QUALITAET[n]).join(', ')), ...info('Freitext', f.freitext)));
    if (fokus) fahrtFeld.querySelector<HTMLElement>(`[data-halt="${fokus}"]`)?.focus({ preventScroll: true });
  }

  // Eingaben
  const melde = (ok: boolean, text: string) => { antwort.textContent = text; antwort.classList.toggle('nein', !ok); };
  async function schicke(w: object) { const r = await frage('ris', { zug, ...w }); melde(r.ok, r.text); if (r.ok) { schliesse(); zeichne(); } }
  function schliesse() { form = ''; formular.replaceChildren(); }
  /** Ohne Auswahl gilt die Eingabe für den nächsten Halt. Eine Prognose wirkt bis zum Ende weiter. */
  const gewaehlt = () => halte.size ? [...halte].sort((a, b) => a - b) : fahrt()!.halte.filter(h => !h.fest && !h.vorbei).slice(0, 1).map(h => h.nr);
  function oeffne(v: typeof VORFAELLE[number]) {
    const f = fahrt()!; melde(true, ''); if (form === v) { schliesse(); zeichne(); return; } form = v;
    const zeilen = gewaehlt().map(n => f.halte.find(h => h.nr === n)!), fuer = el('p', { textContent: zeilen.length ? `Für ${zeilen.map(h => h.name).join(', ')}` : 'Alle Halte sind schon erledigt.' }), nrn = zeilen.map(h => h.nr);
    const ende = (gut: () => void, ...mehr: HTMLElement[]) => el('div', { className: 'knoepfe' }, knopf('Übernehmen', gut, 'haupt'), ...mehr, knopf('Abbrechen', () => { schliesse(); zeichne(); }));
    const setze = (...k: Kind[]) => formular.replaceChildren(el('h2', { textContent: v }), ...k);
    if (v === 'Prognose') { const m = el('input', { type: 'number', min: '0', max: '300', value: String(zeilen[0]?.spaet ?? 0) }); setze(el('p', { textContent: zeilen[0] ? `Gilt ab ${zeilen[0].name} für alle folgenden Halte.` : 'Alle Halte sind schon erledigt.' }), feld('Verspätung in Minuten', m), ende(() => void schicke({ art: 'prognose', halte: nrn.slice(0, 1), minuten: m.value === '' ? -1 : Number(m.value) }), knopf('Automatisch', () => void schicke({ art: 'prognose', halte: f.halte.filter(h => !h.fest && !h.vorbei).map(h => h.nr), minuten: null })))); m.select(); }
    else if (v === 'Ausfall') setze(el('p', { textContent: f.ausfall ? 'Die Fahrt findet wieder statt.' : 'Die ganze Fahrt fällt aus. Der Zug kommt dann nicht in deinen Stellbereich. Folgefahrten mit demselben Zug fallen ebenfalls aus.' }), ende(() => void schicke({ art: 'ausfall', an: !f.ausfall })));
    else if (v === 'Haltausfall') { const zurueck = zeilen.length > 0 && zeilen.every(h => h.ausfall); setze(fuer, el('p', { textContent: zurueck ? 'Der Zug hält dort wieder.' : 'Der Zug fährt dort ohne Halt durch.' }), ende(() => void schicke({ art: 'haltausfall', halte: nrn, an: !zurueck }))); }
    else if (v === 'Gleiswechsel') { const h = zeilen.find(x => x.gleise.length), g = el('select', {}, ...(h?.gleise ?? []).map(x => el('option', { value: x, textContent: `Gleis ${gl(x)}${x === h!.gleis ? ' (Plan)' : ''}` }))); if (h) { g.value = h.gleisNeu ?? h.gleise.find(x => x !== h.gleis) ?? h.gleis; setze(el('p', { textContent: `Für ${h.name}. Die Fahrstraße stellst du weiterhin selbst im Stellwerk.` }), feld('Neues Gleis', g), ende(() => void schicke({ art: 'gleis', halte: [h.nr], gleis: g.value }))); } else setze(el('p', { textContent: 'An diesem Halt gibt es nur ein Gleis. Wähle einen Bahnhof aus.' }), el('div', { className: 'knoepfe' }, knopf('Abbrechen', () => { schliesse(); zeichne(); }))); }
    else if (v === 'Grund') { const g = el('select', {}, ...liste(GRUENDE)); g.value = String(f.grund ?? f.stoerung ?? 99); setze(feld('Grund für Verspätung oder Ausfall', g), ende(() => void schicke({ art: 'grund', grund: Number(g.value) }), ...(f.grund ? [knopf('Grund löschen', () => void schicke({ art: 'grund', grund: null }))] : []))); }
    else if (v === 'Qualitätsmangel') { const k = Object.entries(QUALITAET).map(([n, t]) => { const c = el('input', { type: 'checkbox', checked: f.qualitaet.includes(Number(n)) }); return { n: Number(n), c, e: el('label', { className: 'haken' }, c, t) }; }); setze(el('div', { className: 'auswahl' }, ...k.map(x => x.e)), ende(() => void schicke({ art: 'qualitaet', schluessel: k.filter(x => x.c.checked).map(x => x.n) }))); }
    else { const t = el('textarea', { maxLength: 160, rows: 2, value: f.freitext }); setze(feld('Hinweis für Reisende, höchstens 160 Zeichen', t), ende(() => void schicke({ art: 'freitext', text: t.value }))); }
    zeichne(); formular.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
  }

  const titel = (t: string) => el('div', { className: 'r-dialogkopf' }, el('h2', { textContent: t }), knopf('Schließen', () => dialog.close()));
  function stoerungen(fehler = '') {
    const g = el('select', {}, ...liste(GRUENDE)), t = el('textarea', { maxLength: 160, rows: 2 }), offen = bild?.stoerungen ?? []; g.value = '35';
    const tu = async (w: object) => { const r = await frage('ris', w); setTimeout(() => stoerungen(r.ok ? '' : r.text), 150); };
    dialog.replaceChildren(titel('Störung'), el('p', { textContent: 'Eine offene Störung begründet alle Verspätungen und Ausfälle, für die kein eigener Grund eingetragen ist. Sind mehrere offen, gilt die neueste.' }),
      ...offen.map(s => el('div', { className: 'r-stoerung' }, el('span', {}, el('b', { textContent: GRUENDE[s.grund]! }), ` seit ${uhr(s.seit)}${s.text ? ` · ${s.text}` : ''}`), knopf('Beenden', () => void tu({ art: 'stoerungEnde', nr: s.nr })))),
      feld('Grund', g), feld('Hinweis', t), el('div', { className: 'r-antwort nein', textContent: fehler }), el('div', { className: 'knoepfe' }, knopf('Störung erfassen', () => void tu({ art: 'stoerung', grund: Number(g.value), text: t.value }), 'haupt')));
    if (!dialog.open) dialog.showModal();
  }
  function hilfe() {
    dialog.replaceChildren(titel('Hilfe'), el('ul', {}, ...['Suche links nach Haltestelle, Fahrtnummer oder Linie und wähle in der Liste eine Fahrt aus.', 'Setze Haken an den Halten, für die eine Eingabe gelten soll. Ohne Haken gilt sie für den nächsten Halt.', 'Die Prognose rechnet das Programm selbst. Eine Prognose von Hand ist unterstrichen und gilt ab dem gewählten Halt.', 'Ausfall und Haltausfall ändern, wie der Zug wirklich fährt. Ein Gleiswechsel informiert nur die Reisenden, die Fahrstraße stellst du selbst.', `Ab ${GRUND_AB} Minuten Verspätung erinnert die Liste daran, einen Grund einzutragen.`].map(t => el('li', { textContent: t }))),
      el('p', { className: 'klein', textContent: 'Nachbildung für die Simulation, ohne Verbindung zur Deutschen Bahn und ihren Systemen.' }));
    if (!dialog.open) dialog.showModal();
  }

  fahrtFeld.append(el('p', { className: 'leer', textContent: 'Fahrten werden geladen.' }));
  return {
    feld: el('div', { className: 'ris' }, kopf, suche, el('section', { className: 'r-treffer' }, trefferKopf, el('div', { className: 'r-rollen' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Fahrt', 'Zeit', 'Von – Nach', 'Abw.', 'Hinweis'].map(t => el('th', { textContent: t })))), trefferListe))), fahrtFeld, dialog),
    zeige: b => {
      const erst = !bild; bild = b; stoerZahl.textContent = b.stoerungen.length ? `(${b.stoerungen.length})` : ''; stoerZahl.parentElement!.classList.toggle('offen', b.stoerungen.length > 0);
      if (erst) { ort.append(...b.haltestellen.map(h => el('option', { textContent: h }))); linie.append(...[...new Set(b.fahrten.map(f => f.linie))].map(l => el('option', { textContent: l }))); }
      treffer(); zeichne();
    },
    uhr: z => { if (Math.floor(z) !== zeit) { zeit = Math.floor(z); uhrzeit.textContent = `${uhr(z)}:${String(zeit % 60).padStart(2, '0')}`; } },
  };
}
