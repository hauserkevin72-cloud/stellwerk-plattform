// Anmeldung, Hauptmenü und Verwaltung. Alle Rechte prüft der Server, hier wird nur angezeigt.
import type { Konto, Rolle } from '../server/konten.ts';

export type Antwort = { ok: boolean; text: string; feld?: string; vorgang?: string; sitzung?: string; testmail?: { an: string; betreff: string; text: string } } & Partial<Ich>;
export interface Ich { konto: Konto; nutzung: { stellwerk: string; sekunden: number; zuege: number; zuletzt: number }[]; stellwerke: { id: string; name: string; art: string; text: string }[]; server: { seit: number; version: string; spieler: number } }
export type Frage = (typ: string, wert?: object) => Promise<Antwort & { nutzer?: Konto[] }>;

const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
const p = (textContent: string, className = '') => el('p', { textContent, className });
const ROLLE: Record<Rolle, string> = { administrator: 'Administrator', entwickler: 'Stellwerksentwickler', moderator: 'Moderator', benutzer: 'Benutzer' };
const rolle = (k: Konto) => k.haupt ? 'Hauptadministrator' : ROLLE[k.rolle];
const tag = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const dauer = (s: number) => s < 60 ? 'unter 1 min' : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60 % 60)} min`;

const BEDINGUNGEN = ['Entwurf, noch nicht rechtlich geprüft.', 'Stellbezirk ist Trainings- und Unterhaltungssoftware. Sie ist nicht zum Steuern echter Bahnanlagen bestimmt und ersetzt keine Ausbildung. Es besteht keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.', 'Dein Konto ist persönlich. Gib dein Passwort und deine Codes nicht weiter. Wer andere belästigt oder Technik und Spiel mutwillig stört, kann gesperrt werden.', 'Gespeichert werden Benutzername, E-Mail-Adresse, ein verschlüsselter Prüfwert deines Passworts, Spielstände, Spielzeit und gefahrene Züge. Dein Konto und diese Daten kannst du in den Einstellungen löschen.'];
function dialog(titel: string, ...inhalt: Node[]) { const d = el('dialog', { className: 'blatt' }, el('h2', { textContent: titel }), ...inhalt), zu = el('button', { className: 'haupt', textContent: 'Schließen', onclick: () => d.close() }); d.append(zu); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); return d; }

interface Feld { name: string; text: string; art?: string; auto?: string; hinweis?: string; modus?: string; laenge?: number }
/** Formular mit Fehlermeldung am betroffenen Feld. */
function formular(felder: Feld[], knopf: string, tu: (w: Record<string, string>) => Promise<Antwort | null>, dazu: Node[] = []) {
  const eingaben = new Map<string, HTMLInputElement>(), meldung = el('p', { className: 'meldung', role: 'alert' }), senden = el('button', { type: 'submit', className: 'haupt', textContent: knopf });
  const f = el('form', { noValidate: true });
  for (const x of felder) {
    const i = el('input', { name: x.name, type: x.art ?? 'text', spellcheck: false, required: true, maxLength: x.laenge ?? 254 }); i.autocomplete = (x.auto ?? 'off') as AutoFill; if (x.modus) i.inputMode = x.modus; eingaben.set(x.name, i);
    const l = el('label', {}, el('span', { textContent: x.text }), i); if (x.hinweis) l.append(el('small', { textContent: x.hinweis }));
    if (x.art === 'password') { const s = el('button', { type: 'button', className: 'zeigen', textContent: 'Anzeigen', onclick: () => { const auf = i.type === 'password'; i.type = auf ? 'text' : 'password'; s.textContent = auf ? 'Verbergen' : 'Anzeigen'; } }); l.append(s); }
    f.append(l);
  }
  f.append(...dazu, meldung, senden);
  f.onsubmit = async e => {
    e.preventDefault(); if (senden.disabled) return; eingaben.forEach(i => i.removeAttribute('aria-invalid')); meldung.textContent = '';
    const leer = [...eingaben.values()].find(i => !i.value.trim()); if (leer) { leer.setAttribute('aria-invalid', 'true'); leer.focus(); meldung.textContent = 'Bitte fülle alle Felder aus.'; meldung.className = 'meldung'; return; }
    senden.disabled = true; const r = await tu(Object.fromEntries([...eingaben].map(([k, i]) => [k, i.value]))); senden.disabled = false;
    if (r) { meldung.textContent = r.text; meldung.className = 'meldung' + (r.ok ? ' gut' : ''); const i = r.feld && eingaben.get(r.feld); if (i) { i.setAttribute('aria-invalid', 'true'); i.focus(); } }
  };
  return { f, eingaben, meldung };
}

/** Eigene schematische Zeichnung der ersten Strecke, kein fremdes Bildmaterial. */
function strecke() {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 640 150'); s.setAttribute('aria-hidden', 'true');
  const t = (n: string, a: Record<string, string | number>, text = '') => { const e = document.createElementNS(ns, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); e.textContent = text; s.append(e); };
  t('path', { d: 'M0 60H640', class: 'gleis' }); t('path', { d: 'M190 60H342', class: 'weg' });
  [['Kilchberg', 95], ['Rottenburg', 265], ['Bieringen', 420], ['Eyach', 570]].forEach(([n, x], i) => {
    const m = Number(x); t('path', { d: `M${m - 48} 60l12 28h72l12 -28`, class: 'gleis' }); if (i === 1) t('path', { d: `M${m - 36} 88l12 28h48l12 -28`, class: 'gleis' });
    t('path', { d: `M${m - 56} 60l-9 -6v12zM${m + 56} 60l9 -6v12z`, class: i === 1 ? 'fahrt' : 'halt' }); t('text', { x: m, y: 34 }, String(n));
  });
  return s as unknown as HTMLElement;
}

/** Anmeldung, Registrierung, Code und neues Passwort. */
export function zugang(ort: HTMLElement, frage: Frage, test: boolean, hinweis: string, fertig: (r: Antwort) => void) {
  const karte = el('section', { className: 'karte' }); let bleiben = false;
  ort.replaceChildren(el('main', { className: 'k zugang' }, el('div', { className: 'vorn' }, el('h1', { textContent: 'Stellbezirk' }), p('Simulation elektronischer Stellwerke'), strecke(), p('Trainings- und Unterhaltungssoftware. Keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.', 'klein')), karte));
  const link = (textContent: string, onclick: () => void) => el('button', { type: 'button', className: 'link', textContent, onclick });
  const haken = (text: string, an: (b: boolean) => void, ...mehr: Node[]) => { const i = el('input', { type: 'checkbox', onchange: () => an(i.checked) }); return el('div', { className: 'haken' }, el('label', {}, i, el('span', { textContent: text })), ...mehr); };
  const zeige = (titel: string, ...x: (Node | string)[]) => { karte.replaceChildren(el('h2', { textContent: titel }), ...x); karte.querySelector('input')?.focus(); };
  const post = (r: Antwort) => r.testmail ? [el('aside', { className: 'testmail' }, el('strong', { textContent: 'Testbetrieb: Diese E-Mail wurde nicht verschickt' }), p(`An: ${r.testmail.an}\nBetreff: ${r.testmail.betreff}`), p(r.testmail.text))] : [];

  function anmelden(text = '', gut = true) {
    bleiben = false; const { f, meldung } = formular([{ name: 'mail', text: 'E-Mail-Adresse', art: 'email', auto: 'username' }, { name: 'passwort', text: 'Passwort', art: 'password', auto: 'current-password', laenge: 128 }], 'Anmelden', async w => {
      const r = await frage('anmelden', { ...w, bleiben }); if (r.sitzung) { fertig(r); return null; } if (r.ok && r.vorgang) { code(r, w.mail!); return null; } return r;
    }, [haken('Angemeldet bleiben', b => { bleiben = b; })]);
    meldung.textContent = text; meldung.className = 'meldung' + (gut ? ' gut' : '');
    zeige('Anmelden', f, el('div', { className: 'links' }, link('Konto erstellen', registrieren), link('Passwort vergessen', vergessen)), ...(test ? [p('Testbetrieb: Konten gelten nur auf diesem Rechner, E-Mails werden noch nicht verschickt.', 'klein')] : []));
  }
  function registrieren() {
    let zu = false; const { f } = formular([{ name: 'name', text: 'Benutzername', auto: 'nickname', laenge: 20 }, { name: 'mail', text: 'E-Mail-Adresse', art: 'email', auto: 'username' }, { name: 'passwort', text: 'Passwort', art: 'password', auto: 'new-password', hinweis: 'Mindestens 10 Zeichen', laenge: 128 }, { name: 'wiederholung', text: 'Passwort wiederholen', art: 'password', auto: 'new-password', laenge: 128 }], 'Konto erstellen', async w => {
      const r = await frage('registrieren', { ...w, zustimmung: zu }); if (!r.ok) return r; code(r, w.mail!); return null;
    }, [haken('Ich stimme den Nutzungsbedingungen zu.', b => { zu = b; }, link('Lesen', () => void dialog('Nutzungsbedingungen', ...BEDINGUNGEN.map(x => p(x)))))]);
    zeige('Konto erstellen', f, el('div', { className: 'links' }, link('Ich habe schon ein Konto', () => anmelden())));
  }
  const codeFeld: Feld = { name: 'code', text: '6-stelliger Code', auto: 'one-time-code', modus: 'numeric', laenge: 7 };
  function nochmal(vorgang: string, ort: HTMLElement, meldung: HTMLElement) {
    const b = link('Neuen Code senden', async () => { b.disabled = true; const r = await frage('erneut', { vorgang }); b.disabled = false; meldung.textContent = r.text; meldung.className = 'meldung' + (r.ok ? ' gut' : ''); if (r.testmail) { ort.replaceChildren(...post(r)); } }); return b;
  }
  function code(r: Antwort, mail: string) {
    const brief = el('div', {}, ...post(r)), { f, eingaben, meldung } = formular([codeFeld], 'Bestätigen', async w => { const a = await frage('bestaetigen', { vorgang: r.vorgang, code: w.code, bleiben }); if (a.sitzung) { fertig(a); return null; } return a; });
    const i = eingaben.get('code')!; i.className = 'code'; i.oninput = () => { i.value = i.value.replace(/\D/g, '').slice(0, 6); if (i.value.length === 6) f.requestSubmit(); };
    zeige('E-Mail bestätigen', p(`Wir haben einen Code an ${mail.trim()} geschickt. Er gilt 15 Minuten.`.replace('Wir haben einen Code an', test ? 'Der Code für' : 'Wir haben einen Code an').replace('geschickt.', test ? 'steht unten.' : 'geschickt.')), brief, f, el('div', { className: 'links' }, nochmal(r.vorgang!, brief, meldung), link('Zurück', () => anmelden())));
  }
  function vergessen() {
    const { f } = formular([{ name: 'mail', text: 'E-Mail-Adresse', art: 'email', auto: 'username' }], 'Code anfordern', async w => { const r = await frage('vergessen', w); if (!r.ok) return r; neu(r); return null; });
    zeige('Passwort vergessen', p('Du bekommst einen Code, mit dem du ein neues Passwort festlegst.'), f, el('div', { className: 'links' }, link('Zurück', () => anmelden())));
  }
  function neu(r: Antwort) {
    const brief = el('div', {}, ...post(r)), { f, eingaben, meldung } = formular([codeFeld, { name: 'passwort', text: 'Neues Passwort', art: 'password', auto: 'new-password', hinweis: 'Mindestens 10 Zeichen', laenge: 128 }, { name: 'wiederholung', text: 'Neues Passwort wiederholen', art: 'password', auto: 'new-password', laenge: 128 }], 'Passwort speichern', async w => { const a = await frage('neuesPasswort', { ...w, vorgang: r.vorgang }); if (a.ok) { anmelden(a.text); return null; } return a; });
    eingaben.get('code')!.className = 'code';
    zeige('Neues Passwort', p('Wenn es zu dieser Adresse ein Konto gibt, ist ein Code unterwegs. Er gilt 15 Minuten.'), brief, f, el('div', { className: 'links' }, nochmal(r.vorgang!, brief, meldung), link('Zurück', () => anmelden())));
  }
  anmelden(hinweis);
}

const SEITEN = ['Dashboard', 'Simulation starten', 'Multiplayer', 'Stellwerksauswahl', 'Stellwerks-Shop', 'Meine Stellwerke', 'Profil', 'Einstellungen', 'Nachrichten', 'Hilfe und Dokumentation'] as const;
/** Hauptmenü nach der Anmeldung. */
export function hauptmenue(ort: HTMLElement, frage: Frage, anfang: Ich, starte: (id?: string) => void, merkeHinweis: (t: string) => void) {
  let ich = anfang; const inhalt = el('main', { className: 'inhalt' }), nav = el('nav', { ariaLabel: 'Hauptmenü' }), verwalter = ich.konto.rolle === 'administrator' || ich.konto.rolle === 'moderator';
  const seiten: string[] = [...SEITEN, ...(verwalter ? ['Verwaltung'] : [])];
  const uhr = el('time', { className: 'mzeit' }), stelle = () => { uhr.textContent = new Date().toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }; stelle(); const takt = setInterval(() => uhr.isConnected ? stelle() : clearInterval(takt), 5000);
  ort.replaceChildren(el('div', { className: 'k menueseite' }, el('header', {}, el('strong', { textContent: 'Stellbezirk' }), uhr, el('span', { textContent: `${ich.konto.name}, ${rolle(ich.konto)}` }), el('button', { textContent: 'Abmelden', onclick: () => void frage('abmelden') })), nav, inhalt));
  const block = (titel: string, ...x: (Node | string)[]) => el('section', { className: 'block' }, el('h2', { textContent: titel }), ...x);
  const werte = (...z: [string, string][]) => el('dl', {}, ...z.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
  const name = (id: string) => ich.stellwerke.find(s => s.id === id)?.name ?? id;
  const summe = () => ({ zeit: ich.nutzung.reduce((s, n) => s + n.sekunden, 0), zuege: ich.nutzung.reduce((s, n) => s + n.zuege, 0) });
  const reihe = (id: string, titel: string, unter: string, text: string) => el('li', {}, el('div', {}, el('b', { textContent: titel }), el('span', { textContent: unter }), ...(text ? [p(text)] : [])), el('button', { textContent: 'Starten', ariaLabel: `${titel} starten`, onclick: () => starte(id) }));
  const alle = () => el('ul', { className: 'liste' }, ...ich.stellwerke.map(s => reihe(s.id, s.name, s.art, s.text)));
  const gespielt = (max: number) => ich.nutzung.length ? el('ul', { className: 'liste' }, ...ich.nutzung.slice(0, max).map(n => reihe(n.stellwerk, name(n.stellwerk), `zuletzt am ${tag(n.zuletzt)}, ${dauer(n.sekunden)}, ${n.zuege} Züge`, ''))) : p('Noch nichts gespielt.');
  const spaeter = (t: string) => [p(t)];

  const bau: Record<string, () => (Node | string)[] | Promise<(Node | string)[]>> = {
    'Dashboard': () => {
      const s = summe(), letztes = ich.nutzung[0]?.stellwerk ?? 'rottenburg';
      return [el('div', { className: 'start' }, el('div', {}, el('span', { textContent: ich.nutzung.length ? 'Weiter mit' : 'Beginnen mit' }), el('b', { textContent: name(letztes) })), el('button', { className: 'haupt gross', textContent: 'Simulation starten', onclick: () => starte(letztes) })),
        el('div', { className: 'raster' }, block('Zuletzt gespielt', gespielt(3)), block('Verfügbare Stellwerke', alle()), block('Statistik', werte(['Spielzeit', dauer(s.zeit)], ['Zugfahrten', String(s.zuege)], ['Bediente Stellwerke', String(ich.nutzung.length)])), block('Serverstatus', werte(['Zustand', 'In Betrieb'], ['Läuft seit', new Date(ich.server.seit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })], ['Laufende Simulationen', String(ich.server.spieler)], ['Version', ich.server.version])))];
    },
    'Multiplayer': () => spaeter('Mit anderen zu spielen ist noch nicht möglich. Laufende Sitzungen gibt es daher nicht.'),
    'Stellwerksauswahl': () => [alle()],
    'Stellwerks-Shop': () => spaeter('Der Shop ist noch nicht geöffnet. Alle vorhandenen Stellwerke stehen dir ohne Kauf zur Verfügung.'),
    'Meine Stellwerke': () => [gespielt(99)],
    'Profil': () => { const s = summe(), k = ich.konto; return [el('div', { className: 'person' }, el('span', { className: 'kuerzel', textContent: k.name.slice(0, 2).toUpperCase() }), el('div', {}, el('b', { textContent: k.name }), el('span', { textContent: rolle(k) }))), werte(['E-Mail-Adresse', k.mail], ['Registriert am', tag(k.seit)], ['Spielzeit', dauer(s.zeit)], ['Zugfahrten', String(s.zuege)], ['Bediente Stellwerke', ich.nutzung.map(n => name(n.stellwerk)).join(', ') || 'noch keine'])]; },
    'Einstellungen': () => {
      const ab = async (typ: string, w?: object) => { const r = await frage(typ, w); if (r.ok) merkeHinweis(r.text); return r; };
      const pw = formular([{ name: 'alt', text: 'Aktuelles Passwort', art: 'password', auto: 'current-password', laenge: 128 }, { name: 'passwort', text: 'Neues Passwort', art: 'password', auto: 'new-password', hinweis: 'Mindestens 10 Zeichen. Danach meldest du dich neu an.', laenge: 128 }, { name: 'wiederholung', text: 'Neues Passwort wiederholen', art: 'password', auto: 'new-password', laenge: 128 }], 'Passwort ändern', w => ab('passwortAendern', w)).f;
      const weg = formular([{ name: 'alt', text: 'Aktuelles Passwort', art: 'password', auto: 'current-password', laenge: 128 }], 'Konto endgültig löschen', w => ab('kontoLoeschen', w)).f;
      return [el('div', { className: 'raster' }, block('Passwort ändern', pw), el('div', {}, block('Geräte', p('Beendet die Anmeldung auf allen Geräten und in allen Fenstern.'), el('button', { textContent: 'Überall abmelden', onclick: () => void ab('ueberallAbmelden') })), ...(ich.konto.haupt ? [] : [block('Konto löschen', p('Löscht dein Konto, deine Statistik und alle Spielstände. Das lässt sich nicht rückgängig machen.'), el('div', { className: 'gefahr' }, weg))])))];
    },
    'Nachrichten': () => spaeter('Nachrichten zwischen Spielern gibt es noch nicht.'),
    'Hilfe und Dokumentation': () => [block('Bedienung', werte(['Zugfahrstraße', 'Startsignal anklicken, Zielsignal anklicken, Verarbeiten'], ['Rangierfahrstraße', 'Unteres Lichtfeld des Startsignals anklicken, Ziel anklicken, Verarbeiten'], ['Zug annehmen', 'Die Zugnummer blinkt im Anbietefeld unter der Strecke. Rechte Maustaste darauf, ANN, Verarbeiten'], ['Zug anbieten', 'Rechte Maustaste auf die Zugnummer, ANB, dann das Anbietefeld anklicken, Verarbeiten'], ['Zugnummer ersetzen', 'Rechte Maustaste auf die Zugnummer, ERS, richtige Nummer eintippen, Verarbeiten'], ['Zugnummer löschen', 'Rechte Maustaste auf Zugnummer oder Anbietefeld, LOE, Verarbeiten'], ['Erlaubnis abgeben', 'Gelben Pfeil im Streckengleis anklicken, Verarbeiten'], ['Weitere Befehle', 'Rechte Maustaste auf Weiche, Signal, Gleis, Strecke oder Titelfeld'], ['Bild wechseln', 'Pfeil hoch und runter, oder in der Bereichsübersicht ein Titelfeld anklicken'], ['Mehrere Monitore', 'Lupen, Bereichsübersicht und Kommunikationsanzeige oben als eigene Fenster öffnen'])), block('Daten', p('Gleise, Signale und Kilometer von Rottenburg: © OpenStreetMap-Mitwirkende, ODbL 1.0. Ein Teil der Angaben ist angenommen und in der Stellwerksdatei gekennzeichnet.')), block('Nutzungsbedingungen', ...BEDINGUNGEN.map(x => p(x)))],
    'Verwaltung': async () => {
      const r = await frage('nutzer'); if (!r.nutzer) return [p(r.text)]; const admin = ich.konto.rolle === 'administrator', meldung = el('p', { className: 'meldung', role: 'alert' });
      const tu = async (typ: string, w: object) => { const a = await frage(typ, w); await oeffne('Verwaltung'); const m = inhalt.querySelector('.meldung'); if (m) { m.textContent = a.text; m.className = 'meldung' + (a.ok ? ' gut' : ''); } };
      const zeilen = r.nutzer.map(n => {
        const fest = n.haupt || n.id === ich.konto.id || (n.rolle === 'administrator' && !ich.konto.haupt), wahl = el('select', { ariaLabel: `Rolle von ${n.name}`, onchange: () => void tu('rolle', { id: n.id, rolle: wahl.value }) }, ...(Object.keys(ROLLE) as Rolle[]).filter(x => x !== 'administrator' || ich.konto.haupt).map(x => el('option', { value: x, textContent: ROLLE[x] }))); wahl.value = n.rolle;
        const sperrbar = !fest && (admin || n.rolle === 'benutzer');
        return el('tr', {}, el('td', { textContent: n.name }), ...(admin ? [el('td', { textContent: n.mail })] : []), el('td', {}, fest || !admin ? rolle(n) : wahl), el('td', { textContent: tag(n.seit) }), el('td', { textContent: n.gesperrt ? 'Gesperrt' : 'Aktiv', className: n.gesperrt ? 'zu' : '' }), el('td', {}, ...(sperrbar ? [el('button', { textContent: n.gesperrt ? 'Entsperren' : 'Sperren', ariaLabel: `${n.name} ${n.gesperrt ? 'entsperren' : 'sperren'}`, onclick: () => void tu('sperren', { id: n.id, zu: !n.gesperrt }) })] : [])));
      });
      return [meldung, el('div', { className: 'rollen' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Benutzername', ...(admin ? ['E-Mail-Adresse'] : []), 'Rolle', 'Registriert', 'Zustand', ''].map(x => el('th', { textContent: x })))), el('tbody', {}, ...zeilen)))];
    },
  };
  let offen = '';
  async function oeffne(s: string) {
    if (s === 'Simulation starten') { starte(ich.nutzung[0]?.stellwerk); return; } offen = s;
    nav.querySelectorAll('button').forEach(b => b.textContent === s ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (['Dashboard', 'Profil', 'Meine Stellwerke'].includes(s)) { const r = await frage('ich'); if (r.konto) ich = r as unknown as Ich; }
    const x = await bau[s]!(); if (offen === s) inhalt.replaceChildren(el('h1', { textContent: s }), ...x);
  }
  nav.append(...seiten.map(s => el('button', { textContent: s, onclick: () => void oeffne(s) }))); void oeffne('Dashboard');
}
