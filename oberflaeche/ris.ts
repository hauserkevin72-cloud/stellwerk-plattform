// RIS-Eingabe: Suche, Suchergebnisse und Arbeitsbereich wie auf dem Bildschirmfoto im veröffentlichten
// Überblick zum RIS-Eingabetool (DB InfraGO, Dezember 2023). Regeln für IST-Meldung, Prognose, Gleis und interne Texte
// nach dem Benutzerhandbuch der Webschnittstelle IRIS-NE. Selbst gezeichnet, ohne Logo und Hintergrundbild.
import { EMPFAENGER, GRUENDE, INTERN_MAX, QUALITAET, type RisBild, type RisFahrtbild, type RisIst, type RisZeile } from '../kern/ris.ts';
import type { Frage } from './konto.ts';

type Kind = Node | string;
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: Kind[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
const uhr = (s: number) => [s / 3600 % 24, s / 60 % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
const liste = (l: Record<number, string>) => Object.entries(l).sort((a, b) => a[1].localeCompare(b[1], 'de')).map(([k, t]) => el('option', { value: k, textContent: t }));
const ZEICHEN = { auf: 'M5 15 12 8l7 7', ab: 'M5 9l7 7 7-7', links: 'M15 4 7 12l8 8', lupe: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15 15l6 6', neu: 'M19 9A8 8 0 0 0 5 8M5 15a8 8 0 0 0 14 1M19 4v5h-5M5 20v-5h5', weg: 'M5 5l14 14M19 5 5 19', sort: 'M8 9l4-5 4 5M8 15l4 5 4-5', stoerung: 'M8 3l8 7M16 3l-8 7M3 14h18M3 19h18M7 12v9M12 12v9M17 12v9', heim: 'M3 12 12 4l9 8M6 10v10h12V10', hilfe: 'M4 3h16v18H4zM9 9a3 3 0 1 1 3 3v2M12 17v1' };
const zeichen = (n: keyof typeof ZEICHEN) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ZEICHEN[n]); s.append(p); return s; };
/** Ab dieser Verspätung ist die Prognose rot und ein Grund erwünscht. */
const SPAET_AB = 5;
const mitVorzeichen = (n: number) => n < 0 ? `−${-n}` : `+${n}`, KURZ = { Ankunft: 'an', Abfahrt: 'ab', Durchfahrt: 'durch' } as const;
const istText = (i: RisIst) => `${i.ort} ${KURZ[i.art]} ${uhr(i.zeit)} (${mitVorzeichen(i.spaet)})`;
/** Balken im Fahrtverlauf: letzte Meldung mit Abweichung und Betriebsstelle, auch wenn der Zug dort nur durchfährt. */
const uicText = (i: RisIst | undefined) => i ? `Letzte UIC-Meldung: ${uhr(i.zeit)} (Abw. ${mitVorzeichen(i.spaet)}), Btrst.: ${i.code ? `${i.code} (${i.ort})` : i.ort}` : 'Letzte UIC-Meldung: keine';
const mitCode = (h: { name: string; code: string }) => h.code ? `${h.name} (${h.code})` : h.name;
type Suche = { art: 'ort'; ort: string; ab: number | null; vor: number; nach: number } | { art: 'nummer'; nr: string } | { art: 'linie'; linie: string };

export function ris(frage: Frage, name: string): { feld: HTMLElement; zeige: (b: RisBild) => void; uhr: (zeit: number) => void } {
  let bild: RisBild | null = null, zeit = 0, zug = '', form = '', gemerkt = -1, suche: Suche | null = null, sortiert: 'fahrt' | 'an' | 'ab' | '' = '', klein = false, stand = 0; const offen = new Set<string>();
  const knopf = (t: string, f: () => void, k = '') => el('button', { type: 'button', textContent: t, className: k, onclick: f }), icon = (n: keyof typeof ZEICHEN, t: string, f: () => void, k = '') => el('button', { type: 'button', className: 'icon ' + k, title: t, ariaLabel: t, onclick: f }, zeichen(n));
  const feld = (t: string, e: HTMLElement) => el('label', { className: 'r-feld' }, el('span', { textContent: t }), e), datum = () => bild?.tag ? bild.tag.split('-').reverse().join('.') : new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const spalte = (t: string, k: string, zu: boolean, ...kinder: Kind[]) => { const e = el('section', { className: 'r-spalte ' + k }, el('h2', {}, el('span', { textContent: t }), ...(zu ? [icon('links', `${t} ein- oder ausklappen`, () => e.classList.toggle('zu'))] : [])), ...kinder); return e; };

  // (1) Suche
  const ort = el('input', { placeholder: 'Haltestelle eingeben', spellcheck: false, autocomplete: 'off' }), orte = el('datalist', { id: 'r-orte' }); ort.setAttribute('list', 'r-orte');
  const code = el('input', { placeholder: 'RL100 eingeben', spellcheck: false, autocomplete: 'off', maxLength: 6 }), aktuell = el('input', { type: 'checkbox', checked: true }), tag = el('input', { disabled: true, ariaLabel: 'Datum' }), start = el('input', { type: 'time', disabled: true, ariaLabel: 'Startzeit' });
  const fenster = (v: string, n: number[]) => el('select', { ariaLabel: v === '-' ? 'Minuten davor' : 'Minuten danach' }, ...n.map(x => el('option', { value: String(x), textContent: `${v} ${x} Minuten` }))), vor = fenster('-', [0, 30, 60, 120]), nach = fenster('+', [60, 120, 240, 1440]);
  const nummer = el('input', { placeholder: 'Fahrtnummer eingeben', inputMode: 'numeric', spellcheck: false, autocomplete: 'off', maxLength: 6 }), linie = el('select'), fehler = el('p', { className: 'rot', role: 'status' });
  const mitLupe = (t: string, e: HTMLElement) => el('div', {}, el('label', {}, el('span', { textContent: t + ':' })), el('div', { className: 'mitlupe' }, e, el('button', { type: 'submit', className: 'lupe', title: 'Suchen', ariaLabel: 'Suchen' }, zeichen('lupe'))));
  for (const [e, t] of [[ort, 'Haltestelle'], [code, 'RL100'], [nummer, 'Fahrtnummer'], [linie, 'Linie']] as const) e.ariaLabel = t;
  aktuell.onchange = () => { start.disabled = aktuell.checked; }; code.oninput = () => { ort.value = ''; }; ort.oninput = () => { code.value = ''; };
  const klappen: HTMLElement[] = [], klapp = (t: string, auf: boolean, f: () => void, ...kinder: Kind[]) => { const d = el('div', { className: 'r-klapp' + (auf ? ' auf' : '') }, el('button', { type: 'button', onclick: () => { const an = !d.classList.contains('auf'); klappen.forEach(x => x.classList.remove('auf')); d.classList.toggle('auf', an); } }, t, zeichen('auf')), el('form', { onsubmit: (e: Event) => { e.preventDefault(); fehler.textContent = ''; f(); } }, ...kinder)); klappen.push(d); return d; };
  const sucheOrt = () => {
    const o = ort.value.trim().toLowerCase(), c = code.value.trim().toUpperCase(), h = bild?.haltestellen.find(x => c ? x.code === c : x.name.toLowerCase() === o) ?? (c || !o ? undefined : bild?.haltestellen.find(x => x.name.toLowerCase().startsWith(o)));
    if (!h) { fehler.textContent = c ? 'Dieses Kürzel gibt es hier nicht.' : 'Diese Haltestelle gibt es hier nicht.'; return; }
    ort.value = h.name; code.value = ''; const [std, min] = start.value.split(':').map(Number); suche = { art: 'ort', ort: h.name, ab: aktuell.checked || !start.value ? null : std! * 3600 + min! * 60, vor: Number(vor.value), nach: Number(nach.value) }; neueSuche();
  };
  const sucheFeld = spalte('Suche', 'r-suche', true,
    klapp('Haltestelle suchen', true, sucheOrt, mitLupe('Haltestelle', ort), orte, mitLupe('RL100', code), el('div', {}, el('div', { className: 'r-zeile' }, el('span', { textContent: 'Startzeit:' }), el('label', { className: 'haken' }, aktuell, 'Aktuell')), el('div', { className: 'r-doppelt' }, tag, start)), el('div', {}, el('div', { className: 'r-zeile' }, el('span', { textContent: 'Zeitfenster:' })), el('div', { className: 'r-doppelt' }, vor, nach))),
    klapp('Fahrtnummer suchen', false, () => { const nr = nummer.value.trim(); if (!nr) { fehler.textContent = 'Bitte gib eine Fahrtnummer ein.'; return; } suche = { art: 'nummer', nr }; neueSuche(); }, mitLupe('Fahrtnummer', nummer)),
    klapp('Linie suchen', false, () => { suche = { art: 'linie', linie: linie.value }; neueSuche(); }, mitLupe('Linie', linie)), fehler);

  // (2) Suchergebnisse
  const tafel = el('div', { className: 'r-tafel' }), treffer = el('tbody');
  const kopf = (t: string, s: 'fahrt' | 'an' | 'ab') => el('th', {}, el('button', { type: 'button', title: `Nach ${t} sortieren`, onclick: () => { sortiert = sortiert === s ? '' : s; zeigeTreffer(); } }, t, zeichen('sort')));
  const trefferFeld = spalte('Suchergebnisse', 'r-treffer', true, el('div', { className: 'r-liste' }, tafel, el('table', {}, el('thead', {}, el('tr', {}, kopf('Fahrt', 'fahrt'), kopf('Ankunft', 'an'), kopf('Abfahrt', 'ab'))), treffer)));
  const text = (f: RisFahrtbild) => [f.ausfall ? 'Fahrt fällt aus' : '', f.grund ? GRUENDE[f.grund]! : f.spaet >= SPAET_AB && f.stand !== 'x' ? 'Grund fehlt' : '', ...f.qualitaet.map(n => QUALITAET[n]!)].filter(Boolean);
  /** Zeitfeld des Vorbilds: oben Plan und Abweichung, darunter die Prognose oder ein Strich, solange es keine gibt. */
  function zeitfeld(h: RisZeile | undefined, wann: 'an' | 'ab'): HTMLElement[] {
    const soll = h?.[wann]; if (!h || soll === undefined) return []; if (h.ausfall) return [el('span', { className: 'r-zeit r-weg' }, el('b', { textContent: uhr(soll) })), el('span', { className: 'r-prog spaet fest', textContent: 'fällt aus' })];
    const ist = wann === 'an' ? h.istAn : h.istAb, n = wann === 'an' ? h.spaetAn : h.spaetAb, unbekannt = ist === undefined && !h.von;
    return [el('span', { className: 'r-zeit' }, el('b', { textContent: uhr(soll) }), n ? ` (${mitVorzeichen(n)})` : ''), el('span', { className: 'r-prog' + (n >= SPAET_AB ? ' spaet' : '') + (ist !== undefined ? ' fest' : ''), title: ist !== undefined ? 'IST-Meldung' : unbekannt ? 'Noch keine Prognose' : h.von === 'hand' ? 'Prognose von Hand' : 'Automatische Prognose', textContent: unbekannt ? '-' : uhr(ist ?? soll + n * 60) })];
  }
  function treffe(): { f: RisFahrtbild; an?: RisZeile; ab?: RisZeile }[] {
    if (!bild || !suche) return []; const s = suche, jetzt = s.art === 'ort' ? s.ab ?? zeit : 0;
    const l = bild.fahrten.flatMap(f => {
      if (s.art !== 'ort') return (s.art === 'nummer' ? f.nr.startsWith(s.nr) : f.linie === s.linie) ? [{ f, an: f.halte.at(-1)!, ab: f.halte[0]! }] : [];
      const h = f.halte.find(x => !x.fest && x.name === s.ort); if (!h) return []; const t = h.ab ?? h.an!, mit = t + (h.ab !== undefined ? h.spaetAb : h.spaetAn) * 60; return Math.max(t, h.vorbei ? t : mit) >= jetzt - s.vor * 60 - 59 && t <= jetzt + s.nach * 60 ? [{ f, an: h, ab: h }] : [];
    });
    const wert = (x: typeof l[number], w: 'an' | 'ab') => x[w].an !== undefined && w === 'an' ? x[w].an! : x[w].ab ?? x[w].an!;
    return l.sort((a, b) => sortiert === 'fahrt' ? Number(a.f.nr) - Number(b.f.nr) : wert(a, sortiert || 'ab') - wert(b, sortiert || 'ab'));
  }
  function zeigeTreffer() {
    const l = treffe(), s = suche; const h = s?.art === 'ort' ? bild!.haltestellen.find(x => x.name === s.ort)! : null;
    tafel.textContent = !s ? 'Bitte starte links eine Suche.' : s.art === 'ort' ? `${s.ab === null ? 'Aktuelle ' : ''}Haltestellentafel ${mitCode(h!)} vom ${datum()} ${uhr(s.ab ?? zeit)} (-${s.vor} / +${s.nach} Min.)` : s.art === 'linie' ? `Linienübersicht ${s.linie} vom ${datum()}` : `Auswahlliste Fahrtnummer ${s.nr} vom ${datum()}`;
    const fokus = (document.activeElement as HTMLElement | null)?.dataset.zug;
    treffer.replaceChildren(...(l.length || !s ? [] : [el('tr', {}, el('td', { colSpan: 3, textContent: 'Keine Fahrten gefunden.' }))]), ...l.map(({ f, an, ab }) => {
      const b = el('button', { type: 'button', className: 'fahrt', textContent: `${f.linie} (${f.nr})`, onclick: () => waehle(f.nr) }), letzte = f.ist[0]; b.dataset.zug = f.nr; const t = text(f), auf = offen.has(f.nr);
      const mehr = icon('ab', 'Weg und Meldungen zeigen', () => { if (auf) offen.delete(f.nr); else offen.add(f.nr); zeigeTreffer(); }, `mehr ${t.length ? 'rot' : f.spaet >= SPAET_AB ? 'schwarz' : ''}${auf ? ' offen' : ''}`); mehr.dataset.zug = f.nr + 'm';
      return el('tr', { className: f.nr === zug ? 'gewaehlt' : '' }, el('td', {}, b, mehr, ...(letzte && !f.ausfall ? [el('span', { className: 'r-status' + (letzte.spaet >= SPAET_AB ? ' rot' : ''), title: 'Letzte IST-Meldung', textContent: istText(letzte) })] : []), ...(auf ? [el('div', { className: 'einzel' }, `${f.start} – ${f.ziel}`, ...t.map(x => el('div', { className: 'rot', textContent: x })))] : [])), el('td', {}, ...zeitfeld(an, 'an')), el('td', {}, ...zeitfeld(ab, 'ab')));
    }));
    if (fokus) treffer.querySelector<HTMLElement>(`[data-zug="${fokus}"]`)?.focus({ preventScroll: true }); return l;
  }
  function neueSuche() { offen.clear(); const l = zeigeTreffer() ?? []; if (l.length === 1 && suche?.art === 'nummer') waehle(l[0]!.f.nr); }

  // (3) Arbeitsbereich
  const kopfzeile = el('div', { className: 'r-kopf' }), inhalt = el('div', { className: 'r-inhalt' }), leer = el('p', { className: 'leer', textContent: 'Fahrten werden geladen.' }), formular = el('div', { className: 'r-form' }), antwort = el('div', { className: 'r-antwort', role: 'status' });
  const arbeit = spalte('Arbeitsbereich', 'r-arbeit', false, leer, kopfzeile, inhalt), fahrt = () => bild?.fahrten.find(f => f.nr === zug);
  function waehle(nr: string) { if (nr !== zug) { zug = nr; gemerkt = -1; melde(true, ''); schliesse(); } klein = false; stand = zeit; zeigeTreffer(); zeichne(); }
  const VORFAELLE = ['Prognose', 'Haltausfall', 'Fahrtausfall', 'Gleiswechsel', 'Grund', 'Qualitätsmangel', 'Mitarbeiterkommunikation'] as const;
  function zeichne() {
    const f = fahrt(); leer.hidden = !!f; kopfzeile.hidden = !f; inhalt.hidden = !f || klein; kopfzeile.style.display = f ? '' : 'none'; if (!f) { leer.textContent = 'Wähle in den Suchergebnissen eine Fahrt aus.'; return; }
    const jetzt = f.ist[0], verlauf = f.halte.filter(h => !h.durch), bis = verlauf.findLastIndex(h => h.vorbei || h.istAn !== undefined || h.istAb !== undefined) + 1, aktuelles = (h: RisZeile) => [h.ausfall ? 'Halt fällt aus' : '', h.grund ? GRUENDE[h.grund]! : ''].filter(Boolean).join(', '), ausfaelle = verlauf.filter(h => h.ausfall).map(h => h.name);
    const info = f.stand === 'x' && !jetzt && !f.ausfall ? 'Info: Beendet vor deinem Dienst, keine Meldungen.' : f.ausfall ? 'Info: Fahrt fällt aus!' : ausfaelle.length ? `Info: Halt fällt aus in ${ausfaelle.join(', ')}!` : f.spaet >= SPAET_AB && !f.grund && f.stand !== 'x' ? `Info: +${f.spaet} Minuten, Grund fehlt!` : '';
    kopfzeile.replaceChildren(el('span', { textContent: `${f.linie} (${f.nr}) (von ${f.start} nach ${f.ziel}) ${datum()}` }), icon('neu', 'Aktualisieren', () => { stand = zeit; zeichne(); }, 'neu'), icon('weg', 'Fahrt schließen', () => { zug = ''; schliesse(); zeigeTreffer(); zeichne(); }, 'weg'), icon(klein ? 'ab' : 'auf', klein ? 'Ausklappen' : 'Einklappen', () => { klein = !klein; zeichne(); }));
    inhalt.replaceChildren(
      el('div', { className: 'r-knoepfe' }, ...VORFAELLE.map(v => knopf(v === 'Fahrtausfall' && f.ausfall ? 'Fahrtausfall zurücknehmen' : v, () => oeffne(v), form === v ? 'an' : '')), el('span', { className: 'r-stand', textContent: `Stand: ${datum()} ${uhr(stand)} Uhr` })), formular, antwort, ...(info ? [el('div', { className: 'r-info', textContent: info })] : []),
      el('div', { className: 'r-tabellen' }, el('table', { className: 'r-verlauf' }, el('thead', {}, el('tr', {}, ...['Halt (RL100 Code)', 'Ankunft', 'Abfahrt', 'Gleis', 'Aktuelles'].map(t => el('th', { textContent: t })))), el('tbody', {}, ...mitBalken(verlauf.map((h, n) => el('tr', { className: (!h.fest && h.nr === gemerkt ? 'gewaehlt' : '') + (n % 2 ? ' grau' : ''), onclick: () => { if (h.fest || h.vorbei || form) return; gemerkt = gemerkt === h.nr ? -1 : h.nr; zeichne(); } },
        el('td', { className: h.ausfall ? 'r-weg' : '', textContent: mitCode(h) }), el('td', {}, ...zeitfeld(h, 'an')), el('td', {}, ...zeitfeld(h, 'ab')), el('td', {}, ...(h.gleisNeu ? [el('b', { className: 'rot', textContent: h.gleisNeu.at(-1) }), ` (${h.gleis.at(-1)})`] : [h.gleis.at(-1) ?? ''])), el('td', { textContent: aktuelles(h) }))), bis, uicText(jetzt)))),
      el('div', {}, tafelListe('TP-Meldungen', f.meldungen.map(m => [`${datum()} ${uhr(m.zeit)} - ${m.text}`])), tafelListe('Mitarbeiterkommunikation (intern)', f.nachrichten.map(m => [`${datum()} ${uhr(m.zeit)} - ${m.text}`, ...m.an.map((e, i) => el('small', { className: m.gelesen[i] === null ? '' : 'gruen', textContent: `${EMPFAENGER[e]}: ${m.gelesen[i] === null ? 'zugestellt' : `gelesen ${uhr(m.gelesen[i]!)}`}` }))])),
        tafelListe('IST-Meldungen', f.ist.map(i => [`${uhr(i.zeit)} - ${i.art} ${i.ort} (${mitVorzeichen(i.spaet)})`])))));
  }

  const jetztUhr = el('span'), mitBalken = (zeilen: HTMLElement[], n: number, t: string) => { jetztUhr.textContent = `Aktuelle Uhrzeit: ${uhr(zeit)}`; return [...zeilen.slice(0, n), el('tr', { className: 'r-balken' }, el('td', { colSpan: 5 }, el('div', {}, jetztUhr, el('span', { textContent: t })))), ...zeilen.slice(n)]; };
  const tafelListe = (t: string, zeilen: Kind[][]) => el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: t }))), el('tbody', {}, ...(zeilen.length ? zeilen : [['Keine Meldungen']]).map(z => el('tr', {}, el('td', {}, ...z)))));

  // Eingaben
  const melde = (ok: boolean, t: string) => { antwort.textContent = t; antwort.classList.toggle('nein', !ok); };
  async function schicke(w: object) { const r = await frage('ris', { zug, ...w }); melde(r.ok, r.text); if (r.ok) { schliesse(); zeichne(); } }
  function schliesse() { form = ''; formular.replaceChildren(); }
  function oeffne(v: typeof VORFAELLE[number]) {
    const f = fahrt()!, zu = () => { schliesse(); zeichne(); }; melde(true, ''); if (form === v) { zu(); return; } form = v;
    const rest = f.halte.filter(h => !h.fest && !h.vorbei), ende = (gut: (() => void) | null, ...mehr: HTMLElement[]) => el('div', { className: 'knoepfe' }, ...(gut ? [knopf('Übernehmen', gut, 'haupt')] : []), ...mehr, knopf('Abbrechen', zu)), setze = (...k: Kind[]) => formular.replaceChildren(el('h3', { textContent: v }), ...k);
    const waehler = (l: RisZeile[]) => { const s = el('select', {}, ...l.map(h => el('option', { value: String(h.nr), textContent: mitCode(h) }))); if (l.some(h => h.nr === gemerkt)) s.value = String(gemerkt); return s; }, halt = (s: HTMLSelectElement) => f.halte.find(h => h.nr === Number(s.value))!;
    // Jede Eingabe kann als interner Meldungstext an die Mitarbeiter gehen.
    const informieren = el('input', { type: 'checkbox', checked: v !== 'Qualitätsmangel' }), zusatz = el('input', { maxLength: INTERN_MAX, placeholder: 'Ergänzung, nicht für Reisende sichtbar' }), intern = () => ({ melden: informieren.checked, intern: zusatz.value }), internFeld = [el('label', { className: 'haken' }, informieren, 'Mitarbeiter informieren'), feld(`Interner Meldungstext, höchstens ${INTERN_MAX} Zeichen`, zusatz)];
    if (!rest.length && v !== 'Mitarbeiterkommunikation' && v !== 'Qualitätsmangel') setze(el('p', { textContent: 'Diese Fahrt hat alle Halte schon hinter sich.' }), ende(null));
    else if (v === 'Prognose') {
      const s = waehler(rest), wert = () => { const h = halt(s); return String(Math.max(0, h.an !== undefined ? h.spaetAn : h.spaetAb)); }, m = el('input', { type: 'number', min: '0', max: '300' }); s.onchange = () => { m.value = wert(); }; m.value = wert();
      setze(feld('Ab Halt, gilt auch für alle folgenden', s), feld('Verspätung in Minuten', m), el('p', { textContent: 'Die nächste IST-Meldung des Zuges ersetzt deine Prognose.' }), ...internFeld, ende(() => void schicke({ art: 'prognose', halte: [Number(s.value)], minuten: m.value === '' ? -1 : Number(m.value), ...intern() }), knopf('Automatisch', () => void schicke({ art: 'prognose', halte: rest.map(h => h.nr), minuten: null }))));
    } else if (v === 'Haltausfall') {
      const k = rest.map(h => ({ h, c: el('input', { type: 'checkbox', checked: h.ausfall || (h.nr === gemerkt && !rest.some(x => x.ausfall)) }) }));
      const tu = async () => { const neu = k.filter(x => x.c.checked && !x.h.ausfall).map(x => x.h.nr), alt = k.filter(x => !x.c.checked && x.h.ausfall).map(x => x.h.nr); if (alt.length) { const r = await frage('ris', { zug, art: 'haltausfall', halte: alt, an: false, ...intern() }); if (!r.ok || !neu.length) { melde(r.ok, r.text); if (r.ok) zu(); return; } } if (neu.length) await schicke({ art: 'haltausfall', halte: neu, an: true, ...intern() }); else melde(false, 'Du hast nichts geändert.'); };
      setze(el('p', { textContent: 'An den angehakten Halten fährt der Zug ohne Halt durch.' }), el('div', { className: 'auswahl' }, ...k.map(x => el('label', { className: 'haken' }, x.c, mitCode(x.h)))), ...internFeld, ende(() => void tu()));
    } else if (v === 'Fahrtausfall') setze(el('p', { textContent: f.ausfall ? 'Die Fahrt findet wieder statt.' : 'Die ganze Fahrt fällt aus. Der Zug kommt dann nicht in deinen Stellbereich. Folgefahrten mit demselben Zug fallen ebenfalls aus.' }), ...internFeld, ende(() => void schicke({ art: 'ausfall', an: !f.ausfall, ...intern() })));
    else if (v === 'Gleiswechsel') {
      const l = rest.filter(h => h.gleise.length); if (!l.length) setze(el('p', { textContent: 'An den übrigen Halten gibt es nur ein Gleis.' }), ende(null));
      else { const s = waehler(l), g = el('select'), fuelle = () => { const h = halt(s); g.replaceChildren(...h.gleise.map(x => el('option', { value: x, textContent: `Gleis ${x.at(-1)}${x === h.gleis ? ' (Plan)' : ''}` }))); g.value = h.gleisNeu ?? h.gleise.find(x => x !== h.gleis) ?? h.gleis; }; s.onchange = fuelle; fuelle(); setze(feld('Halt', s), feld('Neues Gleis', g), el('p', { textContent: 'Stellst du die Fahrstraße in ein anderes Gleis, erscheint der Gleiswechsel von selbst.' }), ...internFeld, ende(() => void schicke({ art: 'gleis', halte: [Number(s.value)], gleis: g.value, ...intern() }))); }
    } else if (v === 'Grund') {
      const g = el('select', {}, el('option', { value: '', textContent: 'Kein Grund' }), ...liste(GRUENDE)); g.value = String((rest.find(h => h.nr === gemerkt) ?? rest[0])!.grund ?? ''); const k = rest.map(h => ({ h, c: el('input', { type: 'checkbox', checked: gemerkt < 0 || h.nr >= gemerkt }) }));
      setze(feld('Grund für Verspätung oder Ausfall (sehen die Reisenden)', g), el('div', {}, 'Gültig für', el('div', { className: 'auswahl' }, ...k.map(x => el('label', { className: 'haken' }, x.c, mitCode(x.h))))), ...internFeld, ende(() => void schicke({ art: 'grund', halte: k.filter(x => x.c.checked).map(x => x.h.nr), grund: g.value ? Number(g.value) : null, ...intern() })));
    }
    else if (v === 'Qualitätsmangel') { const k = Object.entries(QUALITAET).map(([n, t]) => ({ n: Number(n), t, c: el('input', { type: 'checkbox', checked: f.qualitaet.includes(Number(n)) }) })); setze(el('div', { className: 'auswahl' }, ...k.map(x => el('label', { className: 'haken' }, x.c, x.t))), ...internFeld, ende(() => void schicke({ art: 'qualitaet', schluessel: k.filter(x => x.c.checked).map(x => x.n), ...intern() }))); }
    else {
      const t = el('textarea', { maxLength: INTERN_MAX, rows: 3 }), k = Object.entries(EMPFAENGER).map(([e, n]) => ({ e, n, c: el('input', { type: 'checkbox', checked: true }) })), h = rest.find(x => x.nr === gemerkt) ?? rest[0], wo = h ? h.name : f.ziel;
      const vorlagen: [string, string][] = [['Eigener Text', ''], ['Verspätungsprognose', `Prognose ab ${wo}: +${f.spaet} Minuten.`], ['Gleiswechsel', `Einfahrt in ${wo} heute auf Gleis ${h?.gleisNeu?.at(-1) ?? h?.gleise.find(x => x !== h.gleis)?.at(-1) ?? h?.gleis.at(-1) ?? ''}. Bitte Reisende informieren.`], ['Kreuzung abwarten', `In ${wo} Kreuzung mit Gegenzug abwarten.`], ['Längerer Aufenthalt', `Längerer Aufenthalt in ${wo}. Bitte Reisende informieren.`], ['Halt am Signal', `Halt vor ${wo} zu erwarten. Bitte Reisende informieren.`], ['Haltausfall', `Halt in ${wo} entfällt. Bitte Reisende informieren.`]];
      const s = el('select', { onchange: () => { t.value = vorlagen[Number(s.value)]![1]; } }, ...vorlagen.filter(x => x[0] !== 'Gleiswechsel' || h?.gleise.length).map(x => el('option', { value: String(vorlagen.indexOf(x)), textContent: x[0] })));
      setze(el('p', { textContent: 'Interne Nachricht zu diesem Zug. Reisende sehen sie nicht, sie lässt sich nach dem Senden nicht mehr ändern.' }), el('div', { className: 'knoepfe' }, 'An:', ...k.map(x => el('label', { className: 'haken' }, x.c, x.n))), feld('Vorlage', s), feld(`Text, höchstens ${INTERN_MAX} Zeichen`, t), ende(() => void schicke({ art: 'mitarbeiter', an: k.filter(x => x.c.checked).map(x => x.e), text: t.value })));
    }
    zeichne(); formular.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
  }

  // (4) Zentrale Elemente
  const dialog = el('dialog', { className: 'r-dialog' }), zahl = el('b', { hidden: true }), uhrzeit = el('span', { className: 'r-uhr' });
  const titel = (t: string) => el('h2', {}, t, icon('weg', 'Schließen', () => dialog.close()));
  function stoerungen(fehlertext = '') {
    const g = el('select', {}, ...liste(GRUENDE)), t = el('textarea', { maxLength: 160, rows: 2 }); g.value = '35';
    const tu = async (w: object) => { const r = await frage('ris', w); setTimeout(() => { if (dialog.open) stoerungen(r.ok ? '' : r.text); }, 150); };
    dialog.replaceChildren(titel('Störung'), el('p', { textContent: 'Eine offene Störung begründet alle Verspätungen und Ausfälle, für die kein eigener Grund eingetragen ist. Sind mehrere offen, gilt die neueste.' }),
      ...(bild?.stoerungen ?? []).map(s => el('div', { className: 'r-stoerung' }, el('span', {}, el('b', { textContent: GRUENDE[s.grund]! }), ` seit ${uhr(s.seit)}${s.text ? ` · ${s.text}` : ''}`), knopf('Beenden', () => void tu({ art: 'stoerungEnde', nr: s.nr })))),
      feld('Grund', g), feld('Hinweis', t), ...(fehlertext ? [el('p', { className: 'rot', textContent: fehlertext })] : []), el('div', { className: 'knoepfe' }, knopf('Störung erfassen', () => void tu({ art: 'stoerung', grund: Number(g.value), text: t.value }), 'haupt')));
    if (!dialog.open) dialog.showModal();
  }
  function hilfe() {
    dialog.replaceChildren(titel('Hilfe'), el('ul', {}, ...['Suche links nach Haltestelle, Fahrtnummer oder Linie. Ein Klick auf die Fahrt öffnet sie im Arbeitsbereich.', 'Der Pfeil unter der Fahrt zeigt Weg und Meldungen. Rot heißt, dass etwas eingetragen ist oder ein Grund fehlt.', 'Der graue Balken im Fahrtverlauf wandert mit dem Zug. Er zeigt die Uhrzeit und die letzte Meldung mit Abweichung in Minuten (Abw.) und Betriebsstelle (Btrst.), auch wenn der Zug dort nur durchgefahren ist.', 'Aufrechte Zeiten sind IST-Meldungen: Der Zug war wirklich dort. Kursive Zeiten sind Prognosen, ein Strich heißt noch keine Prognose.', 'Das Programm rechnet aus jeder IST-Meldung eine neue Prognose bis zum Ziel. Du kannst sie ab einem Halt überschreiben, bis die nächste IST-Meldung kommt. Für Halte mit IST-Meldung ist keine Eingabe mehr möglich.', 'Nachrichten an Mitarbeiter sind intern. Lokführer und Kundenbetreuer lesen sie ab zehn Minuten vor der Abfahrt.', 'Fahrtausfall und Haltausfall ändern, wie der Zug wirklich fährt. Ein Gleiswechsel ist nur eine Information, die Fahrstraße stellst du selbst. Das neue Gleis steht rot vor dem geplanten.'].map(t => el('li', { textContent: t }))),
      el('p', { textContent: 'Nachbildung für die Simulation, ohne Verbindung zur Deutschen Bahn und ihren Systemen.' }));
    if (!dialog.open) dialog.showModal();
  }
  const heim = () => { zug = ''; schliesse(); nummer.value = code.value = ''; aktuell.checked = start.disabled = true; vor.value = '0'; nach.value = '60'; ort.value = bild?.haltestellen.find(h => name.startsWith(h.name))?.name ?? bild?.haltestellen[0]?.name ?? ''; sucheOrt(); zeichne(); };
  const oben = (n: keyof typeof ZEICHEN, t: string, f: () => void, ...k: Kind[]) => el('button', { type: 'button', onclick: f }, zeichen(n), t, ...k);
  return {
    feld: el('div', { className: 'ris' }, el('header', {}, el('span', { className: 'r-marke', textContent: 'SB', title: 'Stellbezirk' }), el('strong', { textContent: 'RIS-Eingabetool' }), uhrzeit, oben('stoerung', 'Störung', () => stoerungen(), zahl), el('span', { className: 'luecke' }), oben('heim', 'Home', heim), oben('hilfe', 'Hilfe', hilfe)), el('div', { className: 'r-spalten' }, sucheFeld, trefferFeld, arbeit), dialog),
    zeige: b => {
      const erst = !bild; bild = b; stand = zeit; zahl.textContent = String(b.stoerungen.length); zahl.hidden = !b.stoerungen.length; tag.value = datum();
      if (erst) { orte.append(...b.haltestellen.map(h => el('option', { value: h.name }))); linie.append(...[...new Set(b.fahrten.map(f => f.linie))].map(l => el('option', { textContent: l }))); heim(); return; }
      zeigeTreffer(); zeichne();
    },
    uhr: z => {
      if (Math.floor(z) === zeit) return; const minute = Math.floor(z / 60) !== Math.floor(zeit / 60), erst = !zeit; zeit = Math.floor(z); uhrzeit.textContent = `${uhr(z)}:${String(zeit % 60).padStart(2, '0')}`; if (aktuell.checked) start.value = uhr(z); jetztUhr.textContent = `Aktuelle Uhrzeit: ${uhr(z)}`;
      if (minute && bild) { if (erst) stand = zeit; zeigeTreffer(); if (erst) zeichne(); }
    },
  };
}
