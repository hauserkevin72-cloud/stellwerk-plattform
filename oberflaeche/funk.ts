// Bediengerät für Zugfunk und Telefon, angelehnt an GSM-R-Geräte in Stellwerken. Eigene Gestaltung, kein Herstellerlogo.
import { Funkton } from './funkton.ts';
import { Mikrofon } from './mikrofon.ts';
import { klingeln } from './ton.ts';
import type { FunkWort } from '../kern/typen.ts';

export interface FunkLage {
  ort: string; anrufe: { nr: number; name: string; ruf: string; dringend: boolean }[]; vorschlaege: string[];
  gespraech: { nr: number; name: string; ruf: string; art: string; richtung: string; phase: string; dauer: number; worte: FunkWort[] } | null;
  verlauf: { zeit: number; name: string; art: 'an' | 'ab' | 'verpasst'; partner: { art: string; id: string } }[];
  zuege: { nr: string; gattung: string; ort: string; zustand: string }[]; stellen: { art: string; id: string; name: string; text: string; ruf: string }[];
  sprache: { zustand: 'fehlt' | 'laedt' | 'startet' | 'bereit' | 'fehler'; anteil: number; grund: string; mb: number };
}
type Sende = (typ: string, wert?: unknown) => void;
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...k: Node[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...k); return e; };
const uhr = (s: number) => [s / 3600 % 24, s / 60 % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':'), dauer = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function funkgeraet(sende: Sende, sendeTon: (x: Int16Array) => void) {
  let l: FunkLage | null = null, hier = false, reiter = 'zuege', nummer = '', hinweis = '', mikAn = localStorage.getItem('funkMikrofon') !== 'aus', taste = localStorage.getItem('funkTaste') === '1', gehalten = false, wartet = 0, oeffnet = false;
  const mik = new Mikrofon(), ton = new Funkton(nr => sende('ton', nr), () => l?.sprache.zustand !== 'bereit');
  const nimm = (typ: string, wert?: unknown) => { hier = true; hinweis = ''; sende(typ, wert); };
  const satz = (x: Int16Array) => { wartet = performance.now(); hinweis = ''; sendeTon(x); };

  const kopf = el('span', { className: 'f-ort' }), zeit = el('span'), sprache = el('div', { className: 'f-sprache' }), rufe = el('div', { className: 'f-rufe', ariaLive: 'polite' }), inhalt = el('div', { className: 'f-inhalt' });
  const wer = el('b'), stand = el('span'), worte = el('div', { className: 'f-worte', ariaLive: 'polite' }), texte = el('div', { className: 'f-texte' }), meldung = el('div', { className: 'f-hinweis', ariaLive: 'polite' }), pegel = el('i'), balken = el('div', { className: 'f-pegel', title: 'Mikrofonpegel' }, pegel);
  const zeile = el('input', { placeholder: 'Oder hier tippen und Eingabetaste drücken', ariaLabel: 'Nachricht tippen', maxLength: 200, autocomplete: 'off', onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter' && zeile.value.trim()) { nimm('sage', zeile.value); zeile.value = ''; } } });
  const mikKnopf = el('button', { onclick: () => { mikAn = !mikAn; hier = true; localStorage.setItem('funkMikrofon', mikAn ? 'an' : 'aus'); hinweis = ''; if (l) zeige(l); } });
  const artKnopf = el('button', { onclick: () => { taste = !taste; localStorage.setItem('funkTaste', taste ? '1' : '0'); if (l) zeige(l); } });
  const sprich = el('button', { className: 'f-taste', textContent: 'Halten zum Sprechen (F8)', onpointerdown: (e: PointerEvent) => { sprich.setPointerCapture(e.pointerId); gehalten = true; }, onpointerup: () => { gehalten = false; }, onpointercancel: () => { gehalten = false; } });
  addEventListener('keydown', e => { if (e.key === 'F8') { e.preventDefault(); gehalten = true; } }); addEventListener('keyup', e => { if (e.key === 'F8') gehalten = false; }); addEventListener('blur', () => { gehalten = false; });
  const auf = el('button', { className: 'f-auflegen', textContent: 'Auflegen', onclick: () => sende('auflegen') });
  const gespraech = el('section', { className: 'f-gespraech' }, el('div', { className: 'f-wer' }, wer, stand), worte, texte, meldung, el('div', { className: 'f-mik' }, mikKnopf, artKnopf, balken), sprich, zeile, auf);

  const reiterKnoepfe = ([['zuege', 'Züge'], ['stellen', 'Stellen'], ['nummer', 'Nummer'], ['liste', 'Anrufliste']] as const).map(([k, t]) => el('button', { textContent: t, onclick: () => { reiter = k; stempel = ''; if (l) zeige(l); } }));
  const waehler = el('section', { className: 'f-waehler' }, el('div', { className: 'f-reiter' }, ...reiterKnoepfe), inhalt);
  const unten = el('div', { className: 'f-unten' }, el('button', { textContent: 'Alle Tf im Bereich', title: 'Gruppenruf', onclick: () => nimm('waehle', { art: 'gruppe', id: 'alle' }) }), el('button', { className: 'f-notruf', textContent: 'NOTRUF', title: 'Notruf Strecke: verbindet sofort mit allen Zügen', onclick: () => nimm('waehle', { art: 'notruf', id: 'notruf' }) }));
  const d = el('aside', { className: 'funk', ariaLabel: 'Zugfunk und Telefon' }, el('header', {}, el('b', { textContent: 'GSM-R' }), el('span', { className: 'f-feld', title: 'Funkverbindung' }, el('i'), el('i'), el('i'), el('i')), kopf, zeit), rufe, sprache, gespraech, waehler, unten);

  let stempel = '', rufStempel = '', wortStempel = '', textStempel = '', sprachStempel = '';
  function waehlerInhalt(x: FunkLage) {
    const s = reiter + nummer + JSON.stringify(reiter === 'zuege' ? x.zuege : reiter === 'liste' ? x.verlauf : ''); if (s === stempel) return; stempel = s; reiterKnoepfe.forEach((k, i) => k.setAttribute('aria-pressed', String(['zuege', 'stellen', 'nummer', 'liste'][i] === reiter)));
    const ziel = (name: string, unter: string, rechts: string, art: string, id: string, kl = '') => el('button', { className: 'f-ziel ' + kl, title: `${name} anrufen`, onclick: () => nimm('waehle', { art, id }) }, el('b', { textContent: name }), el('span', { textContent: unter }), el('em', { textContent: rechts }));
    const leer = (t: string) => el('p', { textContent: t });
    if (reiter === 'zuege') inhalt.replaceChildren(...(x.zuege.length ? x.zuege.map(z => ziel(`${z.gattung} ${z.nr}`.trim(), z.ort, z.zustand, 'zug', z.nr, /Halt/.test(z.zustand) ? 'rot' : '')) : [leer('Im Moment ist kein Zug im Bereich.')]));
    else if (reiter === 'stellen') inhalt.replaceChildren(...x.stellen.map(z => ziel(z.name, z.text, z.ruf, z.art, z.id)));
    else if (reiter === 'liste') inhalt.replaceChildren(...(x.verlauf.length ? x.verlauf.toReversed().map(v => ['zug', 'stelle', 'gruppe'].includes(v.partner.art) || v.partner.id === 'instandhaltung' ? ziel(v.name, uhr(v.zeit), v.art === 'an' ? 'angenommen' : v.art === 'ab' ? 'gewählt' : 'verpasst', v.partner.art, v.partner.id, v.art === 'verpasst' ? 'rot' : '') : el('div', { className: 'f-ziel' }, el('b', { textContent: v.name }), el('span', { textContent: uhr(v.zeit) }), el('em', { textContent: v.art === 'verpasst' ? 'verpasst' : 'Gespräch' }))) : [leer('Noch keine Anrufe.')]));
    else inhalt.replaceChildren(el('output', { className: nummer ? '' : 'leer', textContent: nummer || 'Zugnummer oder Rufnummer' }), el('div', { className: 'f-tasten' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Löschen', '0', 'Rufen'].map(t => el('button', { textContent: t, className: t === 'Rufen' ? 'f-gruen' : '', onclick: () => { if (t === 'Löschen') nummer = nummer.slice(0, -1); else if (t === 'Rufen') { nimm('nummer', nummer); nummer = ''; } else nummer = (nummer + t).slice(0, 12); waehlerInhalt(l!); } }))));
  }
  function spracheZeigen(s: FunkLage['sprache']) {
    const st = JSON.stringify(s); if (st === sprachStempel) return; sprachStempel = st; sprache.hidden = s.zustand === 'bereit';
    const text = s.zustand === 'laedt' ? `Sprachpaket wird geladen: ${s.anteil} %` : s.zustand === 'startet' ? 'Spracherkennung startet' : s.zustand === 'fehler' ? `Das Sprachpaket konnte nicht geladen werden. ${s.grund}` : `Zum Sprechen über das Mikrofon und für die Stimmen wird einmalig ein kostenloses Sprachpaket geladen (${s.mb} MB). Danach läuft alles auf diesem Rechner.`;
    sprache.replaceChildren(el('span', { textContent: text }), ...(s.zustand === 'laedt' ? [el('progress', { max: 100, value: s.anteil })] : s.zustand === 'startet' ? [] : [el('button', { textContent: s.zustand === 'fehler' ? 'Noch einmal versuchen' : 'Sprachpaket laden', onclick: () => sende('sprachpaketLaden') })]));
  }
  async function mikrofon(g: FunkLage['gespraech'], bereit: boolean) {
    const soll = hier && mikAn && bereit && !!g; if (!soll) { mik.stopp(); return; } if (mik.an || oeffnet || hinweis) return;
    oeffnet = true; const grund = await mik.start(satz); oeffnet = false; if (grund) { hinweis = `${grund} Du kannst die Sätze anklicken oder tippen.`; }
  }
  function zeige(x: FunkLage) {
    l = x; const g = x.gespraech, bereit = x.sprache.zustand === 'bereit'; if (!g) { hier = hier && x.anrufe.length > 0; wartet = 0; hinweis = ''; }
    kopf.textContent = `Fdl ${x.ort}`; klingeln(x.anrufe.length > 0 && !g); ton.lage(g); void mikrofon(g, bereit); spracheZeigen(x.sprache);
    const rs = JSON.stringify([x.anrufe, !!g]); if (rs !== rufStempel) { rufStempel = rs; rufe.replaceChildren(...x.anrufe.map(a => el('button', { className: a.dringend ? 'dringend' : '', disabled: !!g, onclick: () => nimm('annehmen', a.nr) }, el('b', { textContent: a.name }), el('span', { textContent: a.ruf }), el('em', { textContent: g ? 'wartet' : 'Annehmen' })))); }
    gespraech.hidden = !g; waehler.hidden = !!g; for (const k of unten.children) (k as HTMLButtonElement).disabled = !!g;
    if (!g) { wortStempel = textStempel = ''; waehlerInhalt(x); return; }
    wer.textContent = g.name; stand.textContent = g.phase === 'ruft' ? 'wird gerufen' : `verbunden ${dauer(g.dauer)}`;
    const ws = g.worte.map(w => w.nr).join(); if (ws !== wortStempel) { wortStempel = ws; wartet = 0; worte.replaceChildren(...g.worte.map(w => el('p', { className: w.wer }, el('b', { textContent: w.wer === 'fdl' ? 'Du' : w.name }), el('span', { textContent: w.text })))); worte.scrollTop = worte.scrollHeight; }
    const ts = x.vorschlaege.join('|'); if (ts !== textStempel) { textStempel = ts; texte.replaceChildren(...x.vorschlaege.map(t => el('button', { textContent: t, onclick: () => nimm('sage', t) }))); }
    zeile.disabled = g.phase === 'ruft'; mikKnopf.textContent = mikAn ? 'Mikrofon an' : 'Mikrofon aus'; mikKnopf.hidden = artKnopf.hidden = balken.hidden = !bereit; mikKnopf.setAttribute('aria-pressed', String(mikAn)); artKnopf.textContent = taste ? 'Sprechtaste' : 'Freisprechen'; sprich.hidden = !taste || !mikAn || !bereit;
  }
  setInterval(() => {
    const g = l?.gespraech; if (!g) return; mik.stumm = ton.spricht || g.phase === 'ruft'; mik.taste = taste ? gehalten : null; pegel.style.width = mik.an && !mik.stumm ? `${Math.min(100, mik.finder.pegel * 700)}%` : '0'; sprich.classList.toggle('an', gehalten);
    meldung.textContent = hinweis || (g.phase === 'ruft' ? '' : ton.spricht ? 'Der Partner spricht' : wartet && performance.now() - wartet < 15000 ? 'Wird verstanden' : mik.an ? mik.finder.spricht ? 'Du sprichst' : taste ? 'Sprechtaste halten und sprechen' : 'Bitte sprechen' : '');
  }, 80);
  return { d, zeige, zeit: (t: number) => { zeit.textContent = uhr(t); }, ton: (m: { nr: number; pcm?: string; rate?: number }) => ton.ton(m), nichtGehoert: () => { wartet = 0; hinweis = ''; meldung.textContent = 'Nicht verstanden'; } };
}
