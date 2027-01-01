// Befehlsvordruck zum Ausfüllen und Diktieren. Felder, Nummern und Gründe wie im Vordruck 408.0411V01, selbst gezeichnet.
import { BEFEHLE, GRUENDE, leererEntwurf, mangel, type Ausgabe, type Entwurf, type Teil } from '../kern/befehle.ts';

export interface BefehlLage { ort: string; kennung: string; entwurf: Entwurf; mangel: string | null; phase: string; mit: string; saetze: string[]; liste: Ausgabe[]; bue: string[]; orte: string[]; zuege: { nr: string; standort: string; signal: string; steht: boolean }[] }
interface FunkTeil { befehl: BefehlLage; gespraech: { nr: number; name: string; phase: string; worte: { nr: number; wer: string; name: string; text: string }[] } | null }
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...k: Node[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...k); return e; };
const SCHRITT: Record<string, string> = { angekuendigt: 'Tf hat das Verfahren wiederholt. Mit „Richtig“ bestätigen.', wartet: 'Der Zug muss halten, bevor diktiert werden darf.', bereit: 'Tf ist bereit. Der Befehl kann diktiert werden.', diktat: 'Tf wiederholt den Befehl. Wiederholung prüfen und mit „Richtig“ bestätigen.', schluss: 'Datum, Uhrzeit und das Ende des Verfahrens nennen.', beendet: 'Mit „Richtig“ ist der Befehl übermittelt und gültig.' };

export function befehlsfenster(sende: (typ: string, wert?: unknown) => void) {
  let e = leererEntwurf(), l: BefehlLage | null = null, seite = 0, geladen = false, gespraech: FunkTeil['gespraech'] = null, letzter = 6, selbst = '', phase = '';
  const kreuze = new Map<string, HTMLInputElement>(), felder = new Map<string, HTMLInputElement>(), haupt = new Map<number, HTMLInputElement>();
  const schicke = () => { sende('entwurf', e); pruefe(); };
  const kreuz = (k: string, an: boolean) => { e.kreuze = e.kreuze.filter(q => q !== k); if (an) e.kreuze.push(k); };
  const setze = (k: string, v: string) => { if (v.trim()) e.felder[k] = v; else delete e.felder[k]; };

  // Vordruck
  const kopf: [keyof Entwurf & ('zug' | 'standort' | 'ort' | 'name'), HTMLInputElement][] = [], kopffeld = (k: 'zug' | 'standort' | 'ort' | 'name', b: string, t: string, liste = '') => { const i = el('input', { maxLength: 60, autocomplete: 'off', oninput: () => { e[k] = i.value; schicke(); } }); if (liste) i.setAttribute('list', liste); kopf.push([k, i]); return el('label', { className: 'b-feld' }, i, el('small', {}, el('i', { textContent: b }), new Text(t))); };
  function teile(b: number, ts: Teil[]): Node[] {
    return ts.flatMap((q): Node[] => {
      if (typeof q === 'string') return [el('span', { textContent: q })]; if (Array.isArray(q)) return teile(b, q);
      if ('k' in q) { const k = `${b}/${q.k}`, i = el('input', { type: 'checkbox', onchange: () => { kreuz(k, i.checked); schicke(); } }); kreuze.set(k, i); return [el('label', { className: 'b-wahl' }, i, el('small', { textContent: q.k }), new Text(q.t))]; }
      const k = `${b}/${q.f}`, i = el('input', { maxLength: 160, autocomplete: 'off', oninput: () => { setze(k, i.value); schicke(); } }); i.style.width = `${q.b}ch`; if (/Zugmeldestelle|Bf|Abzw/.test(q.l)) i.setAttribute('list', /Signal/.test(q.l) ? 'b-signale' : 'b-orte'); if (q.l === 'km' && b === 8) i.setAttribute('list', 'b-bue'); felder.set(k, i);
      return [el('label', { className: 'b-feld' }, i, el('small', {}, el('i', { textContent: q.f }), new Text(q.l)))];
    });
  }
  const tafel = (von: number, bis: number) => el('div', { className: 'b-tafel' }, ...BEFEHLE.filter(b => b.nr >= von && b.nr <= bis).map(b => {
    const h = el('input', { type: 'checkbox', ariaLabel: `Befehl ${b.nr}`, onchange: () => { if (h.checked) kreuz(`${b.nr}/${b.auftraege[0]!.nr}`, true); else for (const k of [...e.kreuze]) if (k.startsWith(`${b.nr}/`)) kreuz(k, false); fuelle(); schicke(); } }); haupt.set(b.nr, h);
    return el('section', { onfocusin: () => { if (b.nr === 5 || b.nr === 6) letzter = b.nr; } }, el('h3', {}, el('b', { textContent: String(b.nr) }), h, el('span', { textContent: b.titel })), ...b.auftraege.map(a => { const k = `${b.nr}/${a.nr}`, i = el('input', { type: 'checkbox', ariaLabel: `Auftrag ${a.nr}`, onchange: () => { kreuz(k, i.checked); fuelle(); schicke(); } }); kreuze.set(k, i); return el('div', { className: 'b-auftrag' }, el('label', {}, i, el('small', { textContent: a.nr })), el('div', {}, ...teile(b.nr, a.teile))); }));
  }));
  const gruende = el('table', {}, el('caption', { textContent: 'Gründe (Klick trägt den Grund in Befehl 5 oder 6 ein)' }), el('tbody', {}, ...GRUENDE.map(([n, t, v]) => el('tr', {}, el('td', { textContent: String(n) }), el('td', {}, el('button', { textContent: t, onclick: () => grund(n, v) })), el('td', { textContent: v || ')*' })))), el('tfoot', {}, el('tr', {}, el('td', { colSpan: 3, textContent: 'FaS = Auftrag zum Fahren auf Sicht, )* = unterschiedliche Vorgaben, sonst km/h' }))));
  const seiten = [el('div', { className: 'b-seite' }, tafel(1, 6), el('div', {}, tafel(7, 9), gruende)), el('div', { className: 'b-seite' }, tafel(21, 29), tafel(30, 95))];
  const datum = el('output'), zeit = el('output'), kennung = el('output'), anzahl = el('output'), fest = (o: Node, b: string, t: string) => el('div', { className: 'b-feld' }, o, el('small', {}, el('i', { textContent: b }), new Text(t)));
  const listen = ['orte', 'signale', 'bue'].map(n => el('datalist', { id: 'b-' + n })), reiter = ['Befehle 1 - 9', 'Befehle 21 - 95'].map((t, i) => el('button', { textContent: t, onclick: () => { seite = i; blatt(); } }));
  const papier = el('div', { className: 'b-papier' }, el('div', { className: 'b-kopf' }, kopffeld('zug', 'A', 'Zugnummer'), kopffeld('standort', 'C', 'Standort des Zuges'), fest(anzahl, 'E', 'Anzahl der Vordrucke'), kopffeld('ort', 'D', 'Standort des Anweisenden', 'b-orte')), ...seiten, el('div', { className: 'b-fuss' }, fest(datum, 'B', 'Datum'), fest(zeit, 'Y', 'Uhrzeit'), kopffeld('name', 'W', 'Name Anweisender'), fest(kennung, 'Z', 'Eindeutige Kennung')), ...listen);

  // Leiste: Zug wählen, Vorlagen, Verfahren
  const zug = el('select', { ariaLabel: 'Zug', onchange: () => { nimm(zug.value); } }), vorlage = (t: string, titel: string, f: (z?: BefehlLage['zuege'][number]) => void) => el('button', { textContent: t, title: titel, onclick: () => { const z = l?.zuege.find(q => q.nr === e.zug); f(z); fuelle(); schicke(); } });
  const auf = (b: number, a: string, f: Record<string, string> = {}) => { seite = b > 9 ? 1 : 0; blatt(); kreuz(`${b}/${a}`, true); for (const [k, v] of Object.entries(f)) if (v) e.felder[`${b}/${k}`] = v; };
  const ort = () => l?.zuege.find(q => q.nr === e.zug)?.signal.split(', ')[1] ?? `Bf ${l?.ort ?? ''}`;
  const leiste = el('div', { className: 'b-leiste' }, el('label', {}, new Text('Zug '), zug), vorlage('Vorbeifahrt am Signal', 'Befehl 1 für das Signal, vor dem der Zug hält', z => auf(1, '1.10', { '1.11': z?.signal ?? '' })), vorlage('Fahren auf Sicht', 'Befehl 6', () => { letzter = 6; auf(6, '6.40', { 'x.43': ort() }); }), vorlage('Geschwindigkeit', 'Befehl 5', () => { letzter = 5; auf(5, 'x.41', { 'x.43': ort() }); }), vorlage('BÜ sichern', 'Befehl 8', () => auf(8, '8.50', { 'x.43': ort(), '8.51': l?.bue[0] ?? '' })), el('button', { textContent: 'Leeren', onclick: () => { e = { ...leererEntwurf(), ort: e.ort, name: e.name }; fuelle(); schicke(); } }));
  const stand = el('p', { ariaLive: 'polite' }), knoepfe = el('div', { className: 'b-knoepfe' }), worte = el('div', { className: 'b-worte' }), liste = el('ul'), fehler = el('p', { className: 'b-mangel', ariaLive: 'polite' });
  const feld = el('div', { className: 'befehl' }, leiste, el('div', { className: 'b-haupt' }, el('div', { className: 'b-blatt' }, el('nav', {}, ...reiter), papier), el('aside', {}, el('h2', { textContent: 'Übermitteln' }), fehler, stand, knoepfe, worte, el('h2', { textContent: 'Ausgegebene Befehle' }), liste)));

  function nimm(nr: string) { const z = l?.zuege.find(q => q.nr === nr); e.zug = nr; e.standort = selbst = z?.standort ?? ''; if (!e.ort) e.ort = l?.ort ?? ''; fuelle(); schicke(); }
  function grund(n: number, v: string) {
    const sicht = v.includes('FaS'), b = sicht ? 6 : letzter, tempo = /^\d+/.exec(v)?.[0] ?? ''; auf(b, b === 6 ? '6.40' : 'x.41', { 'x.43': e.felder[`${b}/x.43`] ?? ort() }); auf(b, 'x.95');
    if (tempo) { auf(b, 'x.41'); const alt = Number(e.felder[`${b}/x.42`]); e.felder[`${b}/x.42`] = String(alt ? Math.min(alt, Number(tempo)) : tempo); }
    const f = e.felder[`${b}/x.96`] ?? '', text = `Grund Nr. ${n}`; if (!f.split(', ').includes(text)) e.felder[`${b}/x.96`] = f ? `${f}, ${text}` : text; letzter = b; fuelle(); schicke();
  }
  function blatt() { seiten.forEach((s, i) => { s.hidden = i !== seite; reiter[i]!.setAttribute('aria-pressed', String(i === seite)); }); }
  function fuelle() {
    for (const [k, i] of kopf) if (document.activeElement !== i) i.value = e[k]; for (const [k, i] of kreuze) i.checked = e.kreuze.includes(k); for (const [k, i] of felder) if (document.activeElement !== i) i.value = e.felder[k] ?? '';
    for (const [n, i] of haupt) i.checked = e.kreuze.some(k => k.startsWith(`${n}/`)); pruefe();
  }
  function pruefe() { const m = e.kreuze.length || e.zug ? mangel(e) : 'Zug wählen und Befehl ankreuzen'; fehler.textContent = m ?? 'Vordruck ist vollständig.'; fehler.classList.toggle('gut', !m); const z = [1, 11].map(v => e.kreuze.some(k => { const n = Number(k.split('/')[0]); return v === 1 ? n < 10 : n > 10; })).filter(Boolean).length; anzahl.textContent = z > 1 ? `${seite + 1} von 2` : '1 von 1'; for (const [n, i] of haupt) i.checked = e.kreuze.some(k => k.startsWith(`${n}/`)); }
  let sZug = '', sKnopf = '', sWorte = '', sListe = '', sOrte = '';
  function zeige(f: FunkTeil, jetzt: number, tag: string) {
    l = f.befehl; gespraech = f.gespraech; const b = l;
    if (!geladen || (e.kreuze.length && !b.entwurf.kreuze.length && sListe !== '' && sListe !== b.liste.map(q => q.kennung + (q.widerrufen ?? '')).join())) { geladen = true; e = structuredClone(b.entwurf); if (!e.ort) e.ort = b.ort; fuelle(); }
    const zs = b.zuege.map(z => z.nr).join(); if (zs + e.zug !== sZug) { sZug = zs + e.zug; zug.replaceChildren(el('option', { value: '', textContent: 'wählen' }), ...b.zuege.map(z => el('option', { value: z.nr, textContent: `Zug ${z.nr}` }))); zug.value = b.zuege.some(z => z.nr === e.zug) ? e.zug : ''; }
    const os = b.orte.join() + b.zuege.map(z => z.signal).join(); if (os !== sOrte) { sOrte = os; listen[0]!.replaceChildren(...b.orte.map(o => el('option', { value: o }))); listen[1]!.replaceChildren(...b.zuege.filter(z => z.signal).map(z => el('option', { value: z.signal }))); listen[2]!.replaceChildren(...b.bue.map(o => el('option', { value: o }))); }
    kennung.textContent = b.kennung; zeit.textContent = `${String(Math.floor(jetzt / 3600) % 24).padStart(2, '0')}:${String(Math.floor(jetzt / 60) % 60).padStart(2, '0')}`; datum.textContent = tag.split('-').reverse().join('.');
    // Der Tf meldet beim Halt seinen Standort neu. Was von Hand eingetragen ist, bleibt.
    if (b.phase !== phase) { phase = b.phase; const z = b.zuege.find(q => q.nr === e.zug); if (phase === 'bereit' && z && b.mit === e.zug && (!e.standort || e.standort === selbst)) { e.standort = selbst = z.standort; fuelle(); schicke(); } }
    const g = gespraech, mit = g && b.mit && b.mit === e.zug; stand.textContent = b.phase ? SCHRITT[b.phase]! : mit ? g.phase === 'ruft' ? 'Zug wird gerufen.' : 'Verbunden. Das Verfahren kann beginnen.' : g ? `Gespräch mit ${g.name} läuft noch.` : 'Zum Übermitteln den Zug rufen.';
    const k: [string, () => void, boolean][] = b.phase ? b.saetze.map(s => [s, () => sende('sage', s), true]) : mit ? [[`Zug ${e.zug}, hier ist Fahrdienstleiter ${b.ort}. Verfahren Befehlsübermittlung vorbereiten.`, () => sende('sage', `Zug ${e.zug}, hier ist Fahrdienstleiter ${b.ort}. Verfahren Befehlsübermittlung vorbereiten.`), g.phase === 'spricht']] : [[e.zug ? `Zug ${e.zug} rufen` : 'Zug rufen', () => sende('waehle', { art: 'zug', id: e.zug }), !g && b.zuege.some(z => z.nr === e.zug)]];
    const ks = k.map(x => x[0] + x[2]).join('|'); if (ks !== sKnopf) { sKnopf = ks; knoepfe.replaceChildren(...k.map(([t, fn, an]) => el('button', { textContent: t, disabled: !an, onclick: fn }))); }
    const w = g?.worte ?? [], ws = `${g?.nr}:${w.map(q => q.nr + q.text.length).join()}`; if (ws !== sWorte) { sWorte = ws; worte.replaceChildren(...w.map(q => el('p', { className: q.wer }, el('b', { textContent: q.wer === 'fdl' ? 'Fdl' : 'Tf' }), new Text(q.text)))); worte.scrollTop = worte.scrollHeight; }
    const ls = b.liste.map(q => q.kennung + (q.widerrufen ?? '')).join(); if (ls !== sListe || !liste.children.length) { sListe = ls; liste.replaceChildren(...(b.liste.length ? b.liste.toReversed().map(a => el('li', { className: a.widerrufen ? 'weg' : '' }, el('b', { textContent: a.kennung }), el('span', { textContent: `${String(Math.floor(a.zeit / 3600) % 24).padStart(2, '0')}:${String(Math.floor(a.zeit / 60) % 60).padStart(2, '0')} Uhr, Befehl ${[...new Set(a.kreuze.map(q => q.split('/')[0]))].join(', ')}${a.widerrufen ? `, widerrufen (${a.widerrufen})` : ''}` }), ...(a.widerrufen ? [] : [el('button', { textContent: 'Widerrufen', title: 'Bereitet Befehl 4 vor', onclick: () => { e = { ...leererEntwurf(), ort: e.ort, name: e.name }; nimm(a.zug); auf(4, '4.10', { '4.11': a.kennung }); fuelle(); schicke(); } })]))) : [el('li', { textContent: 'Noch keine.' })])); }
  }
  blatt(); fuelle(); return { feld, zeige };
}
