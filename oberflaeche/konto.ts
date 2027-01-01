// Anmeldung, Hauptmenü und Verwaltung. Alle Rechte prüft der Server, hier wird nur angezeigt.
import type { Konto, Rolle } from '../server/konten.ts';
import type { Anfrage, Ich as Spielerstand, Stand } from '../server/quelle.ts';
import { ZURUECK, creatorSeite } from './creator.ts';
import { BEDINGUNGEN, datenschutz } from './recht.ts';

export type Antwort = { ok: boolean; text: string; feld?: string; vorgang?: string; sitzung?: string; neu?: boolean; url?: string; name?: string; perLink?: boolean; daten?: object; testmail?: { an: string; betreff: string; text: string } } & Partial<Ich>;
export interface Ich extends Spielerstand { server: { seit: number; version: string; spieler: number } }
export type Nutzerzeile = Konto & { besitz: string[]; loeschen?: boolean };
interface Verkaufsbild { paypal: string; offen: boolean; bestellungen: (Anfrage & { nutzer: string })[]; schluessel: { id: string; code: string; stellwerk: string; notiz: string; nutzer: string }[]; dateien: string[] }
export type Frage = (typ: string, wert?: object) => Promise<Antwort & { nutzer?: Nutzerzeile[]; anzahl?: number; verkauf?: Verkaufsbild | Spielerstand['verkauf']; codes?: string[]; pruefung?: { text: string; ok: boolean }[]; sicher?: boolean }>;

export const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
export const p = (textContent: string, className = '') => el('p', { textContent, className });
const ROLLE: Record<Rolle, string> = { administrator: 'Administrator', entwickler: 'Ersteller', moderator: 'Moderator', benutzer: 'Benutzer' };
const rolle = (k: Konto) => k.haupt ? 'Hauptadministrator' : ROLLE[k.rolle];
export const tag = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const euro = (cent: number) => (cent / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const dauer = (s: number) => s < 60 ? 'unter 1 min' : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60 % 60)} min`;

export function dialog(titel: string, ...inhalt: Node[]) { const d = el('dialog', { className: 'blatt' }, el('h2', { textContent: titel }), ...inhalt), zu = el('button', { className: 'haupt', textContent: 'Schließen', onclick: () => d.close() }); d.append(zu); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); return d; }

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
export function zugang(ort: HTMLElement, frage: Frage, stand: Stand, hinweis: string, fertig: (r: Antwort) => void): (r: Antwort) => void {
  const test = stand.art === 'test';
  const karte = el('section', { className: 'karte' }); let bleiben = true;
  ort.replaceChildren(el('main', { className: 'k zugang' }, el('div', { className: 'vorn' }, el('h1', { textContent: 'Stellbezirk' }), p('Simulation elektronischer Stellwerke'), strecke(), p('Trainings- und Unterhaltungssoftware. Keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.', 'klein')), karte));
  const link = (textContent: string, onclick: () => void) => el('button', { type: 'button', className: 'link', textContent, onclick });
  const haken = (text: string, an: (b: boolean) => void, checked: boolean, ...mehr: Node[]) => { const i = el('input', { type: 'checkbox', checked, onchange: () => an(i.checked) }); return el('div', { className: 'haken' }, el('label', {}, i, el('span', { textContent: text })), ...mehr); };
  const zeige = (titel: string, ...x: (Node | string)[]) => { karte.replaceChildren(el('h2', { textContent: titel }), ...x); karte.querySelector('input')?.focus(); };
  const post = (r: Antwort) => r.testmail ? [el('aside', { className: 'testmail' }, el('strong', { textContent: 'Testbetrieb: Diese E-Mail wurde nicht verschickt' }), p(`An: ${r.testmail.an}\nBetreff: ${r.testmail.betreff}`), p(r.testmail.text))] : [];

  function anmelden(text = '', gut = true) {
    bleiben = true; const { f, meldung } = formular([{ name: 'mail', text: 'E-Mail-Adresse', art: 'email', auto: 'username' }, { name: 'passwort', text: 'Passwort', art: 'password', auto: 'current-password', laenge: 128 }], 'Anmelden', async w => {
      const r = await frage('anmelden', { ...w, bleiben }); if (r.sitzung) { fertig(r); return null; } if (r.neu) { benutzername(r); return null; } if (r.ok && r.vorgang) { code(r, w.mail!); return null; } return r;
    }, [haken('Angemeldet bleiben', b => { bleiben = b; }, true, el('small', { textContent: 'Nur auf fremden Rechnern abwählen' }))]);
    meldung.textContent = text; meldung.className = 'meldung' + (gut ? ' gut' : '');
    zeige('Anmelden', f, el('div', { className: 'links' }, link('Konto erstellen', registrieren), link('Passwort vergessen', vergessen)), ...anbieter(), ...(test ? [p('Testbetrieb: Konten gelten nur auf diesem Rechner, E-Mails werden noch nicht verschickt.', 'klein')] : []));
  }
  /** Anmeldung im Browser über Google und andere. Das Ergebnis kommt später über `vomAnbieter`. */
  function anbieter() {
    if (!stand.anbieter.length) return []; const meldung = el('p', { className: 'meldung gut', role: 'status' });
    return [el('div', { className: 'anbieter' }, el('p', { textContent: 'Oder ohne neues Passwort:' }), el('div', {}, ...stand.anbieter.map(a => el('button', { type: 'button', textContent: `Mit ${a} anmelden`, onclick: async () => {
      const r = await frage('anbieterBeginn', { anbieter: a, bleiben }); meldung.className = 'meldung' + (r.ok ? ' gut' : ''); meldung.textContent = r.ok ? 'Mach im Browser weiter. Dieses Fenster meldet sich danach von selbst an.' : r.text;
    } }))), meldung)];
  }
  function benutzername(r: Antwort) {
    let zu = false; const { f, eingaben } = formular([{ name: 'name', text: 'Benutzername', auto: 'nickname', laenge: 20 }], 'Weiter', async w => { const a = await frage('benutzername', { ...w, vorgang: r.vorgang, zustimmung: zu, bleiben }); if (a.sitzung) { fertig(a); return null; } return a; }, [zustimmung(b => { zu = b; })]);
    eingaben.get('name')!.value = r.name ?? '';
    zeige('Benutzernamen wählen', p('So sehen dich andere Spieler.'), f, el('div', { className: 'links' }, link('Zurück', () => anmelden())));
  }
  const zustimmung = (an: (b: boolean) => void) => haken('Ich bin mindestens 16 Jahre alt oder habe die Zustimmung meiner Eltern und stimme den Nutzungsbedingungen zu.', an, false, link('Nutzungsbedingungen', () => void dialog('Nutzungsbedingungen', ...BEDINGUNGEN.map(x => p(x)))), link('Datenschutz', () => void dialog('Datenschutz', ...datenschutz(stand.art).map(x => p(x)))));
  const weiter = (r: Antwort) => { if (r.sitzung) fertig(r); else if (r.neu) benutzername(r); else anmelden(r.text, r.ok); };
  function registrieren() {
    let zu = false; const { f } = formular([{ name: 'name', text: 'Benutzername', auto: 'nickname', laenge: 20 }, { name: 'mail', text: 'E-Mail-Adresse', art: 'email', auto: 'username' }, { name: 'passwort', text: 'Passwort', art: 'password', auto: 'new-password', hinweis: 'Mindestens 10 Zeichen', laenge: 128 }, { name: 'wiederholung', text: 'Passwort wiederholen', art: 'password', auto: 'new-password', laenge: 128 }], 'Konto erstellen', async w => {
      const r = await frage('registrieren', { ...w, zustimmung: zu }); if (!r.ok) return r; code(r, w.mail!); return null;
    }, [zustimmung(b => { zu = b; })]);
    zeige('Konto erstellen', f, el('div', { className: 'links' }, link('Ich habe schon ein Konto', () => anmelden())));
  }
  const codeFeld: Feld = { name: 'code', text: '6-stelliger Code', auto: 'one-time-code', modus: 'numeric', laenge: 7 };
  function nochmal(vorgang: string, ort: HTMLElement, meldung: HTMLElement) {
    const b = link('Neuen Code senden', async () => { b.disabled = true; const r = await frage('erneut', { vorgang }); b.disabled = false; meldung.textContent = r.text; meldung.className = 'meldung' + (r.ok ? ' gut' : ''); if (r.testmail) { ort.replaceChildren(...post(r)); } }); return b;
  }
  function code(r: Antwort, mail: string) {
    const brief = el('div', {}, ...post(r)), { f, eingaben, meldung } = formular([codeFeld], 'Bestätigen', async w => { const a = await frage('bestaetigen', { vorgang: r.vorgang, code: w.code, bleiben }); if (a.sitzung) { fertig(a); return null; } if (a.neu) { benutzername(a); return null; } return a; });
    const i = eingaben.get('code')!; i.className = 'code'; i.oninput = () => { i.value = i.value.replace(/\D/g, '').slice(0, 6); if (i.value.length === 6) f.requestSubmit(); };
    zeige('E-Mail bestätigen', p(`Wir haben einen Code an ${mail.trim()} geschickt. Er gilt 15 Minuten.`.replace('Wir haben einen Code an', test ? 'Der Code für' : 'Wir haben einen Code an').replace('geschickt.', test ? 'steht unten.' : 'geschickt.')), brief, f, el('div', { className: 'links' }, nochmal(r.vorgang!, brief, meldung), link('Zurück', () => anmelden())));
  }
  function vergessen() {
    const { f } = formular([{ name: 'mail', text: 'E-Mail-Adresse', art: 'email', auto: 'username' }], 'Code anfordern', async w => { const r = await frage('vergessen', w); if (!r.ok) return r; if (r.perLink) { anmelden(r.text); return null; } neu(r); return null; });
    zeige('Passwort vergessen', p(`Du bekommst ${stand.art === 'base44' ? 'einen Link' : 'einen Code'}, mit dem du ein neues Passwort festlegst.`), f, el('div', { className: 'links' }, link('Zurück', () => anmelden())));
  }
  function neu(r: Antwort) {
    const brief = el('div', {}, ...post(r)), { f, eingaben, meldung } = formular([codeFeld, { name: 'passwort', text: 'Neues Passwort', art: 'password', auto: 'new-password', hinweis: 'Mindestens 10 Zeichen', laenge: 128 }, { name: 'wiederholung', text: 'Neues Passwort wiederholen', art: 'password', auto: 'new-password', laenge: 128 }], 'Passwort speichern', async w => { const a = await frage('neuesPasswort', { ...w, vorgang: r.vorgang }); if (a.ok) { anmelden(a.text); return null; } return a; });
    eingaben.get('code')!.className = 'code';
    zeige('Neues Passwort', p('Wenn es zu dieser Adresse ein Konto gibt, ist ein Code unterwegs. Er gilt 15 Minuten.'), brief, f, el('div', { className: 'links' }, nochmal(r.vorgang!, brief, meldung), link('Zurück', () => anmelden())));
  }
  anmelden(hinweis); return weiter;
}

const SEITEN = ['Dashboard', 'Simulation starten', 'Multiplayer', 'Stellwerksauswahl', 'Stellwerks-Shop', 'Meine Stellwerke', 'Profil', 'Einstellungen', 'Nachrichten', 'Hilfe und Dokumentation'] as const;
/** Hauptmenü nach der Anmeldung. */
export function hauptmenue(ort: HTMLElement, frage: Frage, stand: Stand, anfang: Ich, starte: (id?: string) => void, merkeHinweis: (t: string) => void): (r: Antwort) => void {
  let ich = anfang; const inhalt = el('main', { className: 'inhalt' }), nav = el('nav', { ariaLabel: 'Hauptmenü' }), verwalter = ich.konto.rolle === 'administrator' || (ich.konto.rolle === 'moderator' && stand.art !== 'base44');
  const seiten: string[] = [...SEITEN, ...(ich.konto.rolle === 'administrator' || ich.konto.rolle === 'entwickler' ? ['Stellwerks-Creator'] : []), ...(verwalter ? ['Verwaltung'] : [])];
  const uhr = el('time', { className: 'mzeit' }), stelle = () => { uhr.textContent = new Date().toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }; stelle(); const takt = setInterval(() => uhr.isConnected ? stelle() : clearInterval(takt), 5000);
  ort.replaceChildren(el('div', { className: 'k menueseite' }, el('header', {}, el('strong', { textContent: 'Stellbezirk' }), uhr, el('span', { textContent: `${ich.konto.name}, ${rolle(ich.konto)}` }), el('button', { textContent: 'Abmelden', onclick: () => void frage('abmelden') })), nav, inhalt));
  const block = (titel: string, ...x: (Node | string)[]) => el('section', { className: 'block' }, el('h2', { textContent: titel }), ...x);
  const werte = (...z: [string, string][]) => el('dl', {}, ...z.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
  const name = (id: string) => ich.stellwerke.find(s => s.id === id)?.name ?? id;
  const summe = () => ({ zeit: ich.nutzung.reduce((s, n) => s + n.sekunden, 0), zuege: ich.nutzung.reduce((s, n) => s + n.zuege, 0) });
  const reihe = (id: string, titel: string, unter: string, text: string) => el('li', {}, el('div', {}, el('b', { textContent: titel }), el('span', { textContent: unter }), ...(text ? [p(text)] : [])), ...(meins(id) ? [el('button', { textContent: 'Starten', ariaLabel: `${titel} starten`, onclick: () => starte(id) })] : [el('span', { className: 'preis', textContent: preis(id) })]));
  const meins = (id: string) => ich.stellwerke.some(s => s.id === id && s.meins), preis = (id: string) => { const s = ich.stellwerke.find(x => x.id === id); return !s ? 'Nicht mehr verfügbar' : s.frei ? 'Kostenlos' : s.cent ? euro(s.cent) : 'Nicht freigeschaltet'; };
  const alle = () => el('ul', { className: 'liste' }, ...ich.stellwerke.map(s => reihe(s.id, s.name, s.art, s.text)));
  const gespielt = (max: number) => ich.nutzung.length ? el('ul', { className: 'liste' }, ...ich.nutzung.slice(0, max).map(n => reihe(n.stellwerk, name(n.stellwerk), `zuletzt am ${tag(n.zuletzt)}, ${dauer(n.sekunden)}, ${n.zuege} Züge`, ''))) : p('Noch nichts gespielt.');
  const spaeter = (t: string) => [p(t)];

  const bau: Record<string, () => (Node | string)[] | Promise<(Node | string)[]>> = {
    'Dashboard': () => {
      const s = summe(), letztes = ich.nutzung[0]?.stellwerk ?? 'rottenburg';
      return [el('div', { className: 'start' }, el('div', {}, el('span', { textContent: ich.nutzung.length ? 'Weiter mit' : 'Beginnen mit' }), el('b', { textContent: name(letztes) })), el('button', { className: 'haupt gross', textContent: 'Simulation starten', onclick: () => starte(letztes) })),
        el('div', { className: 'raster' }, block('Zuletzt gespielt', gespielt(3)), block('Verfügbare Stellwerke', alle()), block('Statistik', werte(['Spielzeit', dauer(s.zeit)], ['Zugfahrten', String(s.zuege)], ['Bediente Stellwerke', String(ich.nutzung.length)])), block('Serverstatus', werte(['Zustand', ich.offline ? 'Ohne Internet, Anmeldung gemerkt' : 'In Betrieb'], ['Läuft seit', new Date(ich.server.seit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })], ['Laufende Simulationen', String(ich.server.spieler)], ['Version', ich.server.version])))];
    },
    'Multiplayer': () => spaeter('Mit anderen zu spielen ist noch nicht möglich. Laufende Sitzungen gibt es daher nicht.'),
    'Stellwerksauswahl': () => [alle()],
    'Stellwerks-Shop': () => {
      const v = ich.verkauf, meldung = el('p', { className: 'meldung', role: 'alert' }), melde = (r: Antwort) => { const m = inhalt.querySelector('.meldung'); if (m) { m.textContent = r.text; m.className = 'meldung' + (r.ok ? ' gut' : ''); } };
      const bestelle = async (id: string, zustimmung: boolean) => { const r = await frage('kaufen', { stellwerk: id, zustimmung }); await oeffne('Stellwerks-Shop'); melde(r); };
      const kaufe = (s: Ich['stellwerke'][number]) => {
        const ja = el('input', { type: 'checkbox' }), hinweis = el('p', { className: 'meldung', role: 'alert' }), d = dialog(`${s.name} kaufen`, werte(['Stellwerk', s.name], ['Preis', `${euro(s.cent)} (Endpreis, einmalig)`], ['Bezahlung', 'PayPal, im Browser']), p('Nach dem Zahlungseingang wird das Stellwerk für dein Konto freigeschaltet. Das geschieht von Hand und kann etwas dauern.'),
          el('label', { className: 'besitz' }, ja, el('span', { textContent: 'Das Stellwerk soll sofort freigeschaltet werden. Ich weiß, dass damit mein Widerrufsrecht erlischt.' })), hinweis, el('button', { className: 'haupt', textContent: 'Zahlungspflichtig bestellen', onclick: () => { if (!ja.checked) { hinweis.textContent = 'Bitte bestätige den Hinweis zum Widerruf.'; return; } d.close(); void bestelle(s.id, true); } }));
        d.lastElementChild!.textContent = 'Abbrechen'; d.lastElementChild!.className = '';
      };
      const rechts = (s: Ich['stellwerke'][number]): Node[] => {
        const text = el('span', { className: 'preis', textContent: s.frei ? 'Kostenlos' : s.meins ? 'Gehört dir' : preis(s.id) }); if (s.frei || s.meins || !v?.offen || !s.cent) return [text];
        return [text, v.anfragen.some(a => a.art === 'kauf' && a.stellwerk === s.id && a.zustand === 'offen') ? el('button', { textContent: 'Bei PayPal bezahlen', onclick: () => void bestelle(s.id, false) }) : el('button', { textContent: 'Kaufen', ariaLabel: `${s.name} kaufen`, onclick: () => kaufe(s) })];
      };
      const ZUSTAND = { offen: 'Wird geprüft', erledigt: 'Freigeschaltet', abgelehnt: 'Abgelehnt' }, teile: Node[] = [meldung, el('ul', { className: 'liste' }, ...ich.stellwerke.map(s => el('li', {}, el('div', {}, el('b', { textContent: s.name }), el('span', { textContent: s.art }), p(s.text)), el('div', { className: 'kauf' }, ...rechts(s)))))];
      if (v) teile.push(block('Schlüssel einlösen', p('Ein Schlüssel gilt genau einmal. Das Stellwerk gehört danach fest zu deinem Konto.'), formular([{ name: 'code', text: 'Schlüssel', hinweis: '20 Zeichen, zum Beispiel aus einer E-Mail', laenge: 40 }], 'Einlösen', async w => { const r = await frage('einloesen', w); if (!r.ok) return r; await oeffne('Stellwerks-Shop'); melde(r); return null; }).f));
      if (v?.anfragen.length) teile.push(block('Deine Bestellungen und Schlüssel', el('ul', { className: 'liste' }, ...v.anfragen.map(a => el('li', {}, el('div', {}, el('b', { textContent: a.art === 'kauf' ? `Bestellung ${a.nummer}` : 'Schlüssel' }), el('span', { textContent: [a.stellwerk ? name(a.stellwerk) : '', a.art === 'kauf' ? euro(a.cent) : '', tag(a.seit)].filter(Boolean).join(', ') }), ...(a.grund ? [p(a.grund)] : [])), el('span', { className: 'preis', textContent: a.art === 'kauf' && a.zustand === 'offen' ? 'Wartet auf Zahlung' : ZUSTAND[a.zustand] }))))));
      return [...teile, p(`${v?.offen ? '' : 'Bezahlen ist noch nicht möglich. '}Was du freigeschaltet hast, bleibt mit deinem Konto verbunden und ist auf jedem Rechner da.`, 'klein')];
    },
    'Meine Stellwerke': () => [el('ul', { className: 'liste' }, ...ich.stellwerke.filter(s => s.meins).map(s => { const n = ich.nutzung.find(x => x.stellwerk === s.id); return reihe(s.id, s.name, `${s.frei ? 'Kostenlos' : 'Gehört dir'}${n ? `, ${dauer(n.sekunden)} gespielt, ${n.zuege} Züge` : ''}`, ''); }))],
    'Profil': () => { const s = summe(), k = ich.konto; return [el('div', { className: 'person' }, el('span', { className: 'kuerzel', textContent: k.name.slice(0, 2).toUpperCase() }), el('div', {}, el('b', { textContent: k.name }), el('span', { textContent: rolle(k) }))), werte(['E-Mail-Adresse', k.mail || 'keine'], ['Registriert am', tag(k.seit)], ['Spielzeit', dauer(s.zeit)], ['Zugfahrten', String(s.zuege)], ['Bediente Stellwerke', ich.nutzung.map(n => name(n.stellwerk)).join(', ') || 'noch keine'])]; },
    'Einstellungen': () => {
      const extern = stand.art === 'base44', ab = async (typ: string, w?: object) => { const r = await frage(typ, w); if (r.ok) merkeHinweis(r.text); return r; };
      const pw = formular([{ name: 'alt', text: 'Aktuelles Passwort', art: 'password', auto: 'current-password', laenge: 128 }, { name: 'passwort', text: 'Neues Passwort', art: 'password', auto: 'new-password', hinweis: extern ? 'Mindestens 10 Zeichen' : 'Mindestens 10 Zeichen. Danach meldest du dich neu an.', laenge: 128 }, { name: 'wiederholung', text: 'Neues Passwort wiederholen', art: 'password', auto: 'new-password', laenge: 128 }], 'Passwort ändern', w => ab('passwortAendern', w)).f;
      const k = ich.konto, weg = formular([!k.passwort || extern ? { name: 'alt', text: 'Dein Benutzername zur Bestätigung' } : { name: 'alt', text: 'Aktuelles Passwort', art: 'password', auto: 'current-password', laenge: 128 }], 'Konto endgültig löschen', w => ab('kontoLoeschen', w)).f;
      return [el('div', { className: 'raster' }, el('div', { className: 'stapel' }, k.passwort ? block('Passwort ändern', ...(extern && stand.anbieter.length ? [p(`Nur nötig, wenn du dich mit E-Mail und Passwort anmeldest, nicht über ${stand.anbieter.join(', ')}.`)] : []), pw) : block('Passwort', p('Du hast noch kein Passwort. Melde dich ab und wähle „Passwort vergessen“, um eines festzulegen.')), ...(stand.anbieter.length && !extern ? [block('Anmeldewege', el('p', { className: 'wege meldung', role: 'status' }), el('ul', { className: 'liste' }, ...stand.anbieter.map(a => { const da = k.anbieter.includes(a); return el('li', {}, el('div', {}, el('b', { textContent: a }), el('span', { textContent: da ? 'Verbunden' : 'Nicht verbunden' })), el('button', { textContent: da ? 'Trennen' : 'Verbinden', ariaLabel: `${a} ${da ? 'trennen' : 'verbinden'}`, onclick: async () => { const r = await frage(da ? 'anbieterTrennen' : 'anbieterBeginn', { anbieter: a, verbinden: true }); if (da) await oeffne('Einstellungen'); const m = inhalt.querySelector('.wege')!; m.textContent = r.ok && !da ? 'Mach im Browser weiter.' : r.text; m.className = 'wege meldung' + (r.ok ? ' gut' : ''); } })); })))] : [])), el('div', { className: 'stapel' }, block('Deine Daten', p('Zeigt alles, was zu deinem Konto gespeichert ist.'), el('button', { textContent: 'Daten anzeigen', onclick: async () => { const r = await frage('meineDaten'); dialog('Deine Daten', r.daten ? el('textarea', { readOnly: true, rows: 18, ariaLabel: 'Deine Daten', value: JSON.stringify(r.daten, null, 2) }) : p(r.text)); } })), ...(extern ? [] : [block('Geräte', p('Beendet die Anmeldung auf allen Geräten und in allen Fenstern.'), el('button', { textContent: 'Überall abmelden', onclick: () => void ab('ueberallAbmelden') }))]), ...(ich.konto.haupt ? [] : [block('Konto löschen', p('Löscht dein Konto, deine Statistik, deine Stellwerke und die Spielstände auf diesem Rechner. Das lässt sich nicht rückgängig machen.'), el('div', { className: 'gefahr' }, weg))])))];
    },
    'Nachrichten': () => spaeter('Nachrichten zwischen Spielern gibt es noch nicht.'),
    'Hilfe und Dokumentation': () => [block('Bedienung', werte(['Zugfahrstraße', 'Startsignal anklicken, Zielsignal anklicken, Verarbeiten'], ['Rangierfahrstraße', 'Unteres Lichtfeld des Startsignals anklicken, Ziel anklicken, Verarbeiten'], ['Zug annehmen', 'Die Zugnummer blinkt im Anbietefeld unter der Strecke. Rechte Maustaste darauf, ANN, Verarbeiten'], ['Zug anbieten', 'Rechte Maustaste auf die Zugnummer, ANB, dann das Anbietefeld anklicken, Verarbeiten'], ['Zugnummer ersetzen', 'Rechte Maustaste auf die Zugnummer, ERS, richtige Nummer eintippen, Verarbeiten'], ['Zugnummer löschen', 'Rechte Maustaste auf Zugnummer oder Anbietefeld, LOE, Verarbeiten'], ['Erlaubnis abgeben', 'Gelben Pfeil im Streckengleis anklicken, Verarbeiten'], ['Weitere Befehle', 'Rechte Maustaste auf Weiche, Signal, Gleis, Strecke oder Titelfeld'], ['Bild wechseln', 'Pfeil hoch und runter, oder in der Bereichsübersicht ein Titelfeld anklicken'], ['Mehrere Monitore', 'Lupen, Bereichsübersicht und Kommunikationsanzeige oben als eigene Fenster öffnen'])), block('Daten', p('Gleise, Signale und Kilometer von Rottenburg: © OpenStreetMap-Mitwirkende, ODbL 1.0. Ein Teil der Angaben ist angenommen und in der Stellwerksdatei gekennzeichnet.')), block('Nutzungsbedingungen', ...BEDINGUNGEN.map(x => p(x))), block('Datenschutz', ...datenschutz(stand.art).map(x => p(x)))],
    'Stellwerks-Creator': () => creatorSeite(ort, frage, ich, stand.art === 'base44', starte, async r => { await oeffne('Stellwerks-Creator'); if (r) { const m = inhalt.querySelector('.meldung'); if (m) { m.textContent = r.text; m.className = 'meldung' + (r.ok ? ' gut' : ''); } } }),
    'Verwaltung': async () => {
      const r = await frage('nutzer', { suche }); if (!r.nutzer) return [p(r.text)]; const admin = ich.konto.rolle === 'administrator', meldung = el('p', { className: 'meldung', role: 'alert' });
      const tu = async (typ: string, w: object) => { const a = await frage(typ, w); await oeffne('Verwaltung'); const m = inhalt.querySelector('.meldung'); if (m) { m.textContent = a.text; m.className = 'meldung' + (a.ok ? ' gut' : ''); } };
      const kostet = ich.stellwerke.filter(s => !s.frei), waehlbar = (Object.keys(ROLLE) as Rolle[]).filter(x => x !== 'administrator' || ich.konto.haupt);
      const zeilen = r.nutzer.map(n => {
        const wer = n.name || n.mail, fest = n.haupt || n.id === ich.konto.id || (n.rolle === 'administrator' && !ich.konto.haupt), wahl = el('select', { ariaLabel: `Rolle von ${wer}`, onchange: () => void tu('rolle', { id: n.id, rolle: wahl.value }) }, ...waehlbar.map(x => el('option', { value: x, textContent: ROLLE[x] }))); wahl.value = n.rolle;
        const sperrbar = !fest && (admin || n.rolle === 'benutzer');
        const besitz = kostet.map(s => { const da = n.besitz.includes(s.id); return el('label', { className: 'besitz' }, el('input', { type: 'checkbox', checked: da, onchange: () => void tu('freischalten', { id: n.id, stellwerk: s.id, an: !da }) }), el('span', { textContent: s.name.replace(/ \(.*/, '') })); });
        return el('tr', {}, el('td', { textContent: n.name || 'Noch ohne Namen' }), ...(admin ? [el('td', { textContent: n.mail })] : []), el('td', {}, fest || !admin ? rolle(n) : wahl), el('td', { textContent: new Date(n.seit).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) }), ...(admin && kostet.length ? [el('td', {}, ...(n.rolle === 'administrator' ? ['Alle'] : besitz))] : []), el('td', { textContent: n.loeschen ? 'Möchte gelöscht werden' : n.gesperrt ? 'Gesperrt' : 'Aktiv', className: n.gesperrt || n.loeschen ? 'zu' : '' }), el('td', {}, ...(sperrbar ? [el('button', { textContent: n.gesperrt ? 'Entsperren' : 'Sperren', ariaLabel: `${wer} ${n.gesperrt ? 'entsperren' : 'sperren'}`, onclick: () => void tu('sperren', { id: n.id, zu: !n.gesperrt }) })] : [])));
      });
      const feld = el('input', { type: 'search', value: suche, placeholder: admin ? 'Name oder E-Mail-Adresse' : 'Name', ariaLabel: 'Spieler suchen' }), sucher = el('form', { className: 'suche', onsubmit: (e: Event) => { e.preventDefault(); suche = feld.value.trim(); void oeffne('Verwaltung'); } }, feld, el('button', { textContent: 'Suchen' }));
      const heute = r.nutzer.filter(n => new Date(n.seit).toDateString() === new Date().toDateString()).length;
      const preise = ich.stellwerke.map(s => { const frei = el('input', { type: 'checkbox', checked: s.frei }), betrag = el('input', { type: 'text', inputMode: 'decimal', value: (s.cent / 100).toFixed(2).replace('.', ','), ariaLabel: `Preis von ${s.name} in Euro` }); return el('li', {}, el('div', {}, el('b', { textContent: s.name })), el('label', { className: 'besitz' }, frei, el('span', { textContent: 'Kostenlos' })), el('label', { className: 'betrag' }, betrag, el('span', { textContent: '€' })), el('button', { textContent: 'Speichern', ariaLabel: `${s.name} speichern`, onclick: () => void tu('angebot', { stellwerk: s.id, frei: frei.checked, cent: Math.round(Number(betrag.value.trim().replace(',', '.')) * 100) }) })); });
      const verkauf: Node[] = []; if (admin && stand.art === 'base44') {
        const vr = await frage('verkauf'), v = vr.verkauf as Verkaufsbild | undefined, wer = (id: string) => { const n = r.nutzer!.find(x => x.id === id); return n ? n.name || n.mail : 'Anderes Konto'; }, knopf = (textContent: string, onclick: () => void, ariaLabel = textContent) => el('button', { textContent, ariaLabel, onclick });
        if (v) {
          const offen = v.bestellungen.filter(b => b.zustand === 'offen'), soll = (b: Anfrage) => ich.stellwerke.find(s => s.id === b.stellwerk)?.cent ?? 0;
          verkauf.push(block('Bestellungen', p('Schalte erst frei, wenn der Betrag mit dieser Bestellnummer bei PayPal eingegangen ist.'), offen.length ? el('ul', { className: 'liste' }, ...offen.map(b => el('li', {}, el('div', {}, el('b', { textContent: `${b.nummer}, ${euro(b.cent)}` }), el('span', { textContent: `${wer(b.nutzer)}, ${name(b.stellwerk)}, ${tag(b.seit)}` }), ...(b.cent !== soll(b) ? [p(`Achtung: Dein Preis ist ${euro(soll(b))}.`, 'zu')] : [])), el('div', { className: 'kauf' }, knopf('Bezahlt, freischalten', () => void tu('bestellung', { id: b.id, bezahlt: true }), `${b.nummer} bezahlt, freischalten`), knopf('Ablehnen', () => void tu('bestellung', { id: b.id, bezahlt: false }), `${b.nummer} ablehnen`))))) : p('Keine offenen Bestellungen.')));
          const wahl = el('select', { ariaLabel: 'Stellwerk für den Schlüssel' }, ...ich.stellwerke.map(s => el('option', { value: s.id, textContent: s.name }))), anzahl = el('input', { type: 'text', inputMode: 'numeric', value: '1', ariaLabel: 'Anzahl Schlüssel' }), notiz = el('input', { type: 'text', placeholder: 'Notiz, zum Beispiel für wen', ariaLabel: 'Notiz', maxLength: 100 });
          verkauf.push(block('Schlüssel', p('Jeder Schlüssel gilt einmal und bindet das Stellwerk an das Konto, das ihn einlöst. Geprüft wird er, solange dein Programm läuft und du angemeldet bist.'), el('div', { className: 'zeile' }, wahl, el('label', { className: 'betrag' }, anzahl, el('span', { textContent: 'Stück' })), notiz, knopf('Erzeugen', () => void tu('schluesselErzeugen', { stellwerk: wahl.value, anzahl: Number(anzahl.value), notiz: notiz.value }))),
            ...(v.schluessel.length ? [el('ul', { className: 'liste schluessel' }, ...v.schluessel.map(s => el('li', {}, el('div', {}, el('b', { textContent: s.code }), el('span', { textContent: [name(s.stellwerk), s.notiz, s.nutzer ? `eingelöst von ${wer(s.nutzer)}` : 'noch frei'].filter(Boolean).join(', ') })), ...(s.nutzer ? [] : [knopf('Löschen', () => void tu('schluesselLoeschen', { id: s.id }), `Schlüssel ${s.code} löschen`)]))))] : [])));
          const an = el('input', { type: 'text', value: v.paypal, placeholder: '13 Zeichen', ariaLabel: 'Händler-ID bei PayPal', maxLength: 20 }), auf = el('input', { type: 'checkbox', checked: v.offen });
          verkauf.push(block('Verkauf über PayPal', p('Trage deine Händler-ID ein. Sie ist kein Geheimnis. Passwörter oder geheime Schlüssel von PayPal gehören nicht hierher.'), el('div', { className: 'zeile' }, an, el('label', { className: 'besitz' }, auf, el('span', { textContent: 'Verkauf geöffnet' })), knopf('Speichern', () => void tu('kasse', { paypal: an.value, offen: auf.checked }), 'Verkauf speichern'))));
          const extern = ich.stellwerke.filter(s => s.geladen); if (extern.length) verkauf.push(block('Stellwerksdateien', p('Diese Stellwerke liegen nicht im Programm. Nur berechtigte Konten können sie laden.'), el('ul', { className: 'liste' }, ...extern.map(s => { const datei = el('input', { type: 'file', accept: '.json', ariaLabel: `Datei für ${s.name}`, onchange: async () => { const f = datei.files?.[0]; if (f) void tu('hochladen', { stellwerk: s.id, inhalt: JSON.stringify(JSON.parse(await f.text().catch(() => 'null'))) }); } }); return el('li', {}, el('div', {}, el('b', { textContent: s.name }), el('span', { textContent: v.dateien.includes(s.id) ? 'Hochgeladen' : 'Noch nicht hochgeladen' })), datei); }))));
        } else verkauf.push(block('Verkauf', p(vr.text)));
        const ergebnis = el('div', { role: 'status' });
        verkauf.push(block('Schutz prüfen', p('Das Programm versucht mit einem normalen Spielerkonto alles, was nur du darfst. Lege dafür ein zweites Konto mit E-Mail und Passwort an. Das Passwort wird nicht gespeichert.'), formular([{ name: 'mail', text: 'E-Mail-Adresse des zweiten Kontos', art: 'email' }, { name: 'passwort', text: 'Passwort des zweiten Kontos', art: 'password', laenge: 128 }], 'Schutz prüfen', async w => { ergebnis.replaceChildren(); const a = await frage('schutz', w); if (!a.ok) return a; ergebnis.replaceChildren(p(a.text, 'meldung' + (a.sicher ? ' gut' : '')), el('ul', { className: 'liste' }, ...(a.pruefung ?? []).map(x => el('li', {}, el('span', { textContent: x.text }), el('b', { textContent: x.ok ? 'Abgewiesen' : 'Möglich!', className: x.ok ? 'gut' : 'zu' }))))); return null; }).f, ergebnis));
      }
      return [meldung, block('Registrierte Spieler', p(`${r.anzahl ?? r.nutzer.length} Konten, davon ${heute} heute neu. Die neuesten stehen oben.`), sucher, el('div', { className: 'rollen' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Benutzername', ...(admin ? ['E-Mail-Adresse'] : []), 'Rolle', 'Registriert', ...(admin && kostet.length ? ['Freigeschaltet'] : []), 'Zustand', ''].map(x => el('th', { textContent: x })))), el('tbody', {}, ...zeilen)))), ...(admin ? [block('Stellwerke und Preise', el('ul', { className: 'liste preise' }, ...preise))] : []), ...verkauf];
    },
  };
  let offen = '', suche = '';
  async function oeffne(s: string) {
    if (s === 'Simulation starten') { starte(ich.nutzung[0]?.stellwerk); return; } offen = s;
    nav.querySelectorAll('button').forEach(b => b.textContent === s ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (['Dashboard', 'Einstellungen', 'Profil', 'Meine Stellwerke', 'Stellwerksauswahl', 'Stellwerks-Shop', 'Stellwerks-Creator', 'Verwaltung'].includes(s)) { const r = await frage('ich'); if (r.konto) ich = r as unknown as Ich; }
    const x = await bau[s]!(); if (offen === s) inhalt.replaceChildren(el('h1', { textContent: s }), ...x);
  }
  nav.append(...seiten.map(s => el('button', { textContent: s, onclick: () => void oeffne(s) }))); void oeffne(sessionStorage.getItem(ZURUECK) && seiten.includes('Stellwerks-Creator') ? 'Stellwerks-Creator' : 'Dashboard');
  // Ein Anbieter wurde in den Einstellungen verbunden.
  return r => { void oeffne('Einstellungen').then(() => { const m = inhalt.querySelector('.wege'); if (m) { m.textContent = r.text; m.className = 'wege meldung' + (r.ok ? ' gut' : ''); } }); };
}
