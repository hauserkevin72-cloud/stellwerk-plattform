// Bediengerät für Zugfunk und Telefon. Aufbau nach einem Foto eines ortsfesten GSM-R-Fernsprechers (GeFo) mit Berührbildschirm:
// Statuszeile, seitliche Reiter, helle Rufliste, Tastenreihe, unten Notruf und Hörertasten. Selbst gezeichnet, ohne Herstellerzeichen; unleserliche Beschriftungen sind Annahmen.
import { Funkton } from './funkton.ts';
import { Mikrofon } from './mikrofon.ts';
import { klingeln } from './ton.ts';
import type { FunkWort } from '../kern/typen.ts';

export interface FunkLage {
  ort: string; anrufe: { nr: number; name: string; ruf: string; art: string; prio: number; zeit: number; wartet: number; dringend: boolean }[]; vorschlaege: string[];
  gespraech: { nr: number; name: string; ruf: string; art: string; richtung: string; phase: string; dauer: number; worte: FunkWort[] } | null;
  verlauf: { zeit: number; name: string; art: 'an' | 'ab' | 'verpasst'; dauer?: number; ruf?: string; partner: { art: string; id: string } }[];
  zuege: { nr: string; gattung: string; ort: string; zustand: string }[]; stellen: { art: string; id: string; name: string; text: string; ruf: string }[];
  sprache: { zustand: 'fehlt' | 'laedt' | 'startet' | 'bereit' | 'fehler'; anteil: number; grund: string; mb: number };
}
type Sende = (typ: string, wert?: unknown) => void;
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...k: Node[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...k); return e; };
const uhr = (s: number) => [s / 3600 % 24, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':'), dauer = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

type Ansicht = 'schlange' | 'journal' | 'zug' | 'rangier' | 'fdl' | 'dienste' | 'buch' | 'nummer' | 'sprache' | 'gespraech';
interface Wahl { art: string; id: string; name: string; ruf: string }
interface Zeile { key: string; kl?: string; zeichen: string; name: string; unter?: string; prio: string; mitte: string; rechts: string; wahl?: Wahl; anruf?: number }
const prio = (art: string) => art === 'notruf' ? '0' : art === 'extern' ? '4' : '3';

const HOERER = 'M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.500c.6 0 1 .4 1 1 0 1.200.2 2.400.6 3.600.1.3 0 .7-.2 1z';
/** Selbst gezeichnete Zeichen der unteren Tastenreihe. */
function zeichen(d: string, drehung = 0, strich = false) {
  const n = 'http://www.w3.org/2000/svg', v = document.createElementNS(n, 'svg'), w = document.createElementNS(n, 'path'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('aria-hidden', 'true'); w.setAttribute('d', d);
  if (drehung) w.setAttribute('transform', `rotate(${drehung} 12 12)`); if (strich) { w.setAttribute('fill', 'none'); w.setAttribute('stroke', 'currentColor'); w.setAttribute('stroke-width', '2'); w.setAttribute('stroke-linecap', 'round'); w.setAttribute('stroke-linejoin', 'round'); } else w.setAttribute('fill', 'currentColor'); v.append(w); return v as unknown as Node;
}

export function funkgeraet(sende: Sende, sendeTon: (x: Int16Array) => void) {
  let l: FunkLage | null = null, hier = false, ansicht: Ansicht = 'zug', vorher: Ansicht = 'zug', wahl: Wahl | null = null, anruf = 0, nummer = '', fehler = '', gewaehlt = 0, hinweis = '', mikAn = localStorage.getItem('funkMikrofon') !== 'aus', taste = localStorage.getItem('funkTaste') === '1', gehalten = false, wartet = 0, oeffnet = false, gesprochen = 0, geklingelt = 0, geklickt = -1e6;
  const mik = new Mikrofon(), ton = new Funkton(nr => sende('ton', nr), () => l?.sprache.zustand !== 'bereit');
  const nimm = (typ: string, wert?: unknown) => { hier = true; geklickt = performance.now(); hinweis = fehler = ''; sende(typ, wert); };
  const satz = (x: Int16Array) => { wartet = performance.now(); hinweis = ''; sendeTon(x); };
  const neu = () => { if (l) zeige(l); }, geh = (a: Ansicht) => { ansicht = a; wahl = null; fehler = ''; neu(); };

  // Statuszeile
  const kopf = el('span', { className: 'f-ort' }), zustand = el('button', { className: 'f-zustand', title: 'Zum Gespräch', onclick: () => geh(l?.gespraech ? 'gespraech' : l?.anrufe.length ? 'schlange' : ansicht) }), zahl = el('span', { className: 'f-zahl' }), zeit = el('span', { className: 'f-zeit' });
  const status = el('header', {}, kopf, zustand, zahl, zeit);

  const schild = el('span');

  // Rufliste mit Bildlauf
  const spalten = el('div', { className: 'f-spalten' }), liste = el('div', { className: 'f-liste', onscroll: () => lauf() }), marke = el('i'), lauf = () => { const a = liste.clientHeight / Math.max(1, liste.scrollHeight); marke.style.height = `${Math.min(1, a) * 100}%`; marke.style.top = `${liste.scrollTop / Math.max(1, liste.scrollHeight) * 100}%`; };
  const roll = (n: number) => el('button', { textContent: n < 0 ? '▲' : '▼', ariaLabel: n < 0 ? 'Liste nach oben' : 'Liste nach unten', onclick: () => liste.scrollBy({ top: n * liste.clientHeight * 0.8 }) });
  const tafel = el('section', { className: 'f-tafel' }, spalten, liste, el('div', { className: 'f-lauf' }, el('div', {}, marke), roll(-1), roll(1)));

  // Zifferntasten
  const anzeige = el('output'), ziffern = el('section', { className: 'f-ziffern' }, anzeige, el('div', { className: 'f-tasten' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Löschen', '0', 'Leeren'].map(t => el('button', { textContent: t, onclick: () => { nummer = t === 'Löschen' ? nummer.slice(0, -1) : t === 'Leeren' ? '' : (nummer + t).slice(0, 12); fehler = ''; neu(); } }))));

  // Gespräch: nur Sprechtexte und Eingabe. Wie am echten Gerät wird nichts mitgeschrieben.
  const wer = el('b'), ruf = el('span'), stand = el('span', { className: 'f-dauer' }), ohne = el('div', { className: 'f-ohne' }, el('span', { textContent: 'Das Sprachpaket fehlt. Die Gegenstelle ist nur zu hören, wenn das Betriebssystem eine deutsche Stimme hat.' }), el('button', { textContent: 'Sprachpaket', onclick: () => geh('sprache') })), texte = el('div', { className: 'f-texte' }), pegel = el('i');
  const zeile = el('input', { placeholder: 'Texteingabe', ariaLabel: 'Nachricht tippen', maxLength: 200, autocomplete: 'off', onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter' && zeile.value.trim()) { nimm('sage', zeile.value); zeile.value = ''; } } });
  const sprich = el('button', { className: 'f-taste', textContent: 'Sprechtaste (F8)', onpointerdown: (e: PointerEvent) => { sprich.setPointerCapture(e.pointerId); gehalten = true; }, onpointerup: () => { gehalten = false; }, onpointercancel: () => { gehalten = false; } });
  addEventListener('keydown', e => { if (e.key === 'F8') { e.preventDefault(); gehalten = true; } }); addEventListener('keyup', e => { if (e.key === 'F8') gehalten = false; }); addEventListener('blur', () => { gehalten = false; });
  const gespraech = el('section', { className: 'f-gespraech' }, el('div', { className: 'f-wer' }, el('span', { textContent: 'Verbindung' }), wer, ruf, stand), ohne, el('div', { className: 'f-titel', textContent: 'Sprechtexte' }), texte, el('div', { className: 'f-eingabe' }, sprich, zeile));

  // Mikrofon und Stimmen
  const sprache = el('div'), artKnopf = el('button', { onclick: () => { taste = !taste; localStorage.setItem('funkTaste', taste ? '1' : '0'); neu(); } });
  const einstellung = el('section', { className: 'f-einstellung' }, el('b', { textContent: 'Mikrofon und Stimmen' }), sprache, el('p', { textContent: 'Beim Freisprechen hört das Gerät von selbst zu. Mit Sprechtaste hältst du beim Reden die Taste oder F8.' }), artKnopf);

  const reiter = (a: Ansicht, t: string) => { const k = el('button', { textContent: t, onclick: () => geh(a) }); k.dataset.a = a; return k; };
  const seite = el('nav', { className: 'f-seite', ariaLabel: 'Anrufe' }, reiter('schlange', 'Warteschlange'), reiter('journal', 'Anrufliste'));
  const sammel = el('button', { textContent: 'Sammelruf', title: 'Alle Triebfahrzeugführer im Bereich', onclick: () => nimm('waehle', { art: 'gruppe', id: 'alle' }) });
  const reihe = el('nav', { className: 'f-reihe', ariaLabel: 'Verzeichnisse' }, reiter('zug', 'Zugfunk'), reiter('rangier', 'Rangierfunk'), reiter('fdl', 'Fdl'), reiter('dienste', 'Fachdienste'), sammel, reiter('buch', 'Telefonbuch'), reiter('sprache', 'Sprache'));

  // Untere Tastenreihe
  const knopf = (kl: string, titel: string, z: Node, onclick: () => void) => el('button', { className: kl, title: titel, ariaLabel: titel, onclick }, z);
  const notruf = el('button', { className: 'f-notruf', textContent: 'Notruf', title: 'Notruf im Zugfunk: verbindet sofort mit allen Zügen', onclick: () => nimm('waehle', { art: 'notruf', id: 'notruf' }) });
  const mikKnopf = knopf('f-mik', 'Mikrofon', zeichen('M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6', 0, true), () => { mikAn = !mikAn; hier = true; localStorage.setItem('funkMikrofon', mikAn ? 'an' : 'aus'); hinweis = ''; neu(); });
  const tastatur = knopf('f-tastatur', 'Rufnummer wählen', zeichen('M5 4h3v3H5zM10.500 4h3v3h-3zM16 4h3v3h-3zM5 10.500h3v3H5zM10.500 10.500h3v3h-3zM16 10.500h3v3h-3zM5 17h3v3H5zM10.500 17h3v3h-3zM16 17h3v3h-3z'), () => geh('nummer')); tastatur.dataset.a = 'nummer';
  const hoerer = knopf('f-hoerer', 'Annehmen oder anrufen', zeichen(HOERER), () => rufen());
  const nochmal = knopf('f-nochmal', 'Wahlwiederholung', zeichen('M19 12a7 7 0 1 1-2.100-5M19 3v4.500h-4.500', 0, true), () => { const v = l?.verlauf.findLast(x => x.art === 'ab' && x.partner.art !== 'notruf'); if (v) nimm('waehle', { art: v.partner.art, id: v.partner.id }); });
  const auf = knopf('f-auflegen', 'Auflegen', zeichen(HOERER, 135), () => sende('auflegen'));
  const feldName = el('b'), feldText = el('span', { ariaLive: 'polite' }), feld = el('div', { className: 'f-feld' }, feldName, feldText, el('div', { className: 'f-pegel', title: 'Mikrofonpegel' }, pegel));
  const d = el('aside', { className: 'funk', ariaLabel: 'Zugfunk und Telefon' }, el('div', { className: 'f-geraet' }, el('div', { className: 'f-schild' }, el('span', { textContent: 'GSM-R' }), schild), el('div', { className: 'f-schirm' }, status, el('div', { className: 'f-mitte' }, seite, tafel, ziffern, gespraech, einstellung), reihe, el('div', { className: 'f-unten' }, notruf, mikKnopf, tastatur, hoerer, nochmal, auf, feld))));

  /** Hörertaste: nimmt an, wenn es ruft, sonst wählt sie den markierten Teilnehmer oder die eingetippte Nummer. */
  function rufen(w = wahl) {
    if (!l || l.gespraech) return; if (l.anrufe.length) { nimm('annehmen', anruf || l.anrufe[0]!.nr); return; }
    if (ansicht === 'nummer' && nummer) { nimm('nummer', nummer); gewaehlt = performance.now(); } else if (w) nimm('waehle', { art: w.art, id: w.id });
  }
  const zugZeile = (z: FunkLage['zuege'][number]): Zeile => ({ key: z.nr, kl: /Halt|halt/.test(z.zustand) ? 'rot' : '', zeichen: z.gattung || 'Zug', name: `Zug ${z.nr} Tf`, unter: z.ort, prio: '3', mitte: z.nr, rechts: z.zustand, wahl: { art: 'zug', id: z.nr, name: `Zug ${z.nr} Tf`, ruf: z.nr } });
  const stelleZeile = (z: FunkLage['stellen'][number]): Zeile => ({ key: z.id, zeichen: z.art === 'stelle' ? 'Fdl' : 'Tel', name: z.name, unter: z.text, prio: prio(z.art), mitte: z.ruf, rechts: 'frei', wahl: { art: z.art, id: z.id, name: z.name, ruf: z.ruf } });
  function zeilen(x: FunkLage): [string[], Zeile[], string] {
    const buch = ['Art', 'Teilnehmer', 'Standort', 'Prio', 'Rufnummer', 'Status'];
    switch (ansicht) {
      case 'schlange': return [['Art', 'Teilnehmer', 'Rufnummer', 'Prio', 'Zeit', 'Wartet'], x.anrufe.map(a => ({ key: String(a.nr), kl: a.dringend ? 'ruft rot' : 'ruft', zeichen: 'Ruf', name: a.art === 'zug' ? `${a.name} Tf` : a.name, unter: a.ruf, prio: String(a.prio), mitte: uhr(a.zeit), rechts: dauer(a.wartet), anruf: a.nr })), 'Es wartet kein Anruf.'];
      case 'journal': return [['Art', 'Teilnehmer', 'Rufnummer', 'Prio', 'Zeit', 'Dauer'], x.verlauf.toReversed().map((v, i) => ({ key: `${v.zeit}/${i}`, kl: v.art === 'verpasst' ? 'rot' : '', zeichen: v.art === 'an' ? 'ein' : v.art === 'ab' ? 'aus' : 'verp.', name: v.partner.art === 'zug' ? `${v.name} Tf` : v.name, unter: v.ruf ?? '', prio: prio(v.partner.art), mitte: uhr(v.zeit), rechts: v.art === 'verpasst' ? 'verpasst' : dauer(v.dauer ?? 0), ...(['zug', 'stelle', 'gruppe'].includes(v.partner.art) || v.partner.id === 'instandhaltung' ? { wahl: { ...v.partner, name: v.name, ruf: v.ruf ?? '' } } : {}) })), 'Noch keine Anrufe.'];
      case 'rangier': return [buch, x.zuege.filter(z => /rangiert|steht/.test(z.zustand)).map(zugZeile), 'Im Moment rangiert oder steht kein Zug im Bahnhof.'];
      case 'fdl': return [buch, x.stellen.filter(z => z.art === 'stelle').map(stelleZeile), ''];
      case 'dienste': return [buch, x.stellen.filter(z => z.art !== 'stelle').map(stelleZeile), ''];
      case 'buch': return [buch, [...x.stellen.map(stelleZeile), { key: 'alle', zeichen: 'Alle', name: 'Alle Tf im Bereich', unter: 'Sammelruf', prio: '3', mitte: '200', rechts: '', wahl: { art: 'gruppe', id: 'alle', name: 'Alle Tf im Bereich', ruf: '200' } }, ...x.zuege.map(zugZeile)], ''];
      default: return [buch, x.zuege.map(zugZeile), 'Im Moment ist kein Zug im Bereich.'];
    }
  }
  let stempel = '', wortStempel = '', textStempel = '', sprachStempel = '';
  function fuelle(x: FunkLage) {
    const [k, zs, leer] = zeilen(x), s = ansicht + (wahl?.id ?? '') + anruf + JSON.stringify(zs); if (s === stempel) return; const gleich = stempel.startsWith(ansicht), oben = liste.scrollTop, fokus = (document.activeElement as HTMLElement | null)?.dataset?.key; stempel = s;
    spalten.replaceChildren(...k.map(t => el('span', { textContent: t })));
    liste.replaceChildren(...(zs.length ? zs.map(z => {
      const da = z.anruf ? z.anruf === anruf : !!wahl && z.wahl?.id === wahl.id && ansicht !== 'journal', b = el('button', { className: 'f-zeile ' + (z.kl ?? ''), disabled: !z.wahl && !z.anruf, title: z.anruf ? 'Anruf annehmen' : 'Markieren, dann Hörertaste drücken. Doppelklick ruft sofort an.', onclick: () => { if (z.anruf) { anruf = z.anruf; rufen(); } else { wahl = z.wahl!; fehler = ''; neu(); } }, ondblclick: () => rufen(z.wahl) },
        el('i', { textContent: z.zeichen }), el('b', { textContent: z.name }), el('span', { textContent: z.unter ?? '' }), el('span', { textContent: z.prio }), el('span', { textContent: z.mitte }), el('span', { textContent: z.rechts })); b.dataset.key = z.key; b.setAttribute('aria-pressed', String(da)); return b;
    }) : [el('p', { textContent: leer })])); liste.scrollTop = gleich ? oben : 0; if (fokus) [...liste.children].find(e => (e as HTMLElement).dataset.key === fokus && !(e as HTMLButtonElement).disabled && (e as HTMLElement).focus()); lauf();
  }
  function spracheZeigen(s: FunkLage['sprache']) {
    const st = JSON.stringify(s); if (st === sprachStempel) return; sprachStempel = st; 
    const text = s.zustand === 'bereit' ? 'Spracherkennung und Stimmen sind bereit. Die Stimmen sind vom Computer erzeugt.' : s.zustand === 'laedt' ? `Sprachpaket wird geladen: ${s.anteil} %` : s.zustand === 'startet' ? 'Spracherkennung startet' : s.zustand === 'fehler' ? `Das Sprachpaket konnte nicht geladen werden. ${s.grund}` : `Zum Sprechen über das Mikrofon und für die Stimmen wird einmalig ein kostenloses Sprachpaket geladen (${s.mb} MB). Danach läuft alles auf diesem Rechner.`;
    sprache.replaceChildren(el('span', { textContent: text }), ...(s.zustand === 'laedt' ? [el('progress', { max: 100, value: s.anteil })] : s.zustand === 'startet' || s.zustand === 'bereit' ? [] : [el('button', { textContent: s.zustand === 'fehler' ? 'Noch einmal versuchen' : 'Sprachpaket laden', onclick: () => sende('sprachpaketLaden') })]));
  }
  async function mikrofon(g: FunkLage['gespraech'], bereit: boolean) {
    const soll = hier && mikAn && bereit && !!g; if (!soll) { mik.stopp(); return; } if (mik.an || oeffnet || hinweis) return;
    oeffnet = true; const grund = await mik.start(satz); oeffnet = false; if (grund) { hinweis = grund; }
  }
  function zeige(x: FunkLage) {
    l = x; const g = x.gespraech, bereit = x.sprache.zustand === 'bereit', ruft = x.anrufe.length > 0 && !g; if (!g) { hier = hier && (ruft || performance.now() - geklickt < 3000); wartet = 0; hinweis = ''; }
    // Ein neues Gespräch oder ein Anruf kommt von selbst nach vorn, danach geht es zurück zur vorigen Ansicht.
    if (g && g.nr !== gesprochen) { gesprochen = g.nr; if (ansicht !== 'gespraech' && ansicht !== 'schlange') vorher = ansicht; ansicht = 'gespraech'; nummer = ''; gewaehlt = 0; } else if (!g && ansicht === 'gespraech') ansicht = vorher;
    const erster = ruft ? x.anrufe[0]!.nr : 0; if (erster && erster !== geklingelt) { geklingelt = erster; if (ansicht !== 'schlange') vorher = ansicht; ansicht = 'schlange'; } else if (!x.anrufe.length && ansicht === 'schlange' && geklingelt) { geklingelt = 0; ansicht = vorher; }
    if (!x.anrufe.some(a => a.nr === anruf)) anruf = 0; if (wahl?.art === 'zug' && !x.zuege.some(z => z.nr === wahl!.id)) wahl = null;
    kopf.textContent = schild.textContent = `Fdl ${x.ort}`; klingeln(ruft, x.anrufe[0]?.dringend); ton.lage(g); void mikrofon(g, bereit); spracheZeigen(x.sprache);
    zustand.textContent = g ? `${g.phase === 'ruft' ? 'Ruft' : 'Gespräch'}: ${g.name}` : ruft ? `Anruf: ${x.anrufe[0]!.name}` : 'Bereit'; zustand.className = `f-zustand ${g ? 'aktiv' : ruft ? 'ruft' : ''}`; zahl.textContent = `Wartend: ${x.anrufe.length}`; zahl.classList.toggle('voll', x.anrufe.length > 0);
    for (const k of d.querySelectorAll<HTMLElement>('[data-a]')) k.setAttribute('aria-pressed', String(k.dataset.a === ansicht));
    gespraech.hidden = ansicht !== 'gespraech'; ziffern.hidden = ansicht !== 'nummer'; einstellung.hidden = ansicht !== 'sprache'; tafel.hidden = !gespraech.hidden || !ziffern.hidden || !einstellung.hidden; if (!tafel.hidden) fuelle(x);
    anzeige.textContent = nummer || 'Zugnummer oder Rufnummer'; anzeige.className = nummer ? '' : 'leer'; artKnopf.textContent = taste ? 'Sprechtaste ist eingestellt' : 'Freisprechen ist eingestellt'; artKnopf.title = 'Umschalten';
    const ab = x.verlauf.some(v => v.art === 'ab' && v.partner.art !== 'notruf'); hoerer.disabled = !!g || !(ruft || (ansicht === 'nummer' ? nummer : wahl)); hoerer.classList.toggle('ruft', ruft); auf.disabled = !g; nochmal.disabled = !!g || !ab; notruf.disabled = sammel.disabled = !!g; mikKnopf.setAttribute('aria-pressed', String(mikAn && bereit)); mikKnopf.disabled = !bereit;
    if (!g) { wortStempel = textStempel = ''; const a = x.anrufe.find(q => q.nr === anruf) ?? x.anrufe[0]; feldName.textContent = a ? a.name : ansicht === 'nummer' ? nummer : wahl?.name ?? ''; feldText.textContent = fehler || (a ? 'Ankommender Ruf' : ansicht === 'nummer' ? '' : wahl ? wahl.ruf : bereit ? 'Teilnehmer wählen' : x.sprache.zustand === 'laedt' ? `Sprachpaket wird geladen: ${x.sprache.anteil} %` : x.sprache.zustand === 'startet' ? 'Spracherkennung startet' : 'Sprachpaket fehlt (Taste Sprache)'); return; }
    wer.textContent = g.art === 'zug' ? `${g.name} Tf` : g.name; ruf.textContent = g.ruf; stand.textContent = g.phase === 'ruft' ? 'wird gerufen' : dauer(g.dauer); feldName.textContent = g.name;
    const ws = g.worte.map(w => w.nr).join(); if (ws !== wortStempel) { wortStempel = ws; wartet = 0; }
    ohne.hidden = bereit; const saetze = ['zug', 'stelle', 'extern'].includes(g.art) && g.worte.some(w => w.wer === 'partner') ? [...x.vorschlaege, 'Bitte wiederholen.'] : x.vorschlaege, ts = saetze.join('|'); if (ts !== textStempel) { textStempel = ts; texte.replaceChildren(...saetze.map(t => el('button', { textContent: t, onclick: () => nimm('sage', t) }))); }
    zeile.disabled = g.phase === 'ruft'; sprich.hidden = !taste || !mikAn || !bereit;
  }
  setInterval(() => {
    const g = l?.gespraech; if (!g) { pegel.style.width = '0'; if (gewaehlt && performance.now() - gewaehlt > 1500) { gewaehlt = 0; fehler = 'Rufnummer nicht erreichbar'; ton.hinweis(); neu(); } return; }
    mik.stumm = ton.spricht || g.phase === 'ruft'; mik.taste = taste ? gehalten : null; pegel.style.width = mik.an && !mik.stumm ? `${Math.min(100, mik.finder.pegel * 700)}%` : '0'; sprich.classList.toggle('an', gehalten);
    const t = hinweis || (g.phase === 'ruft' ? 'wird gerufen' : ton.spricht ? 'Gegenstelle spricht' : wartet && performance.now() - wartet < 15000 ? 'Sprache wird ausgewertet' : mik.an ? mik.finder.spricht ? 'Sprache erkannt' : taste ? 'Sprechtaste drücken' : 'Mikrofon offen' : 'verbunden'); if (feldText.textContent !== t) feldText.textContent = t;
  }, 80);
  return { d, zeige, zeit: (t: number) => { zeit.textContent = uhr(t); }, ton: (m: { nr: number; pcm?: string; rate?: number }) => ton.ton(m), nichtGehoert: () => { wartet = 0; hinweis = ''; feldText.textContent = 'Nicht verstanden'; } };
}
