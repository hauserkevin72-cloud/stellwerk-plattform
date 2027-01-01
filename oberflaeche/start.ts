import { Gleisbild, type Aufbau, type Lage, type Treffer } from './gleisbild.ts';
import { GleisbildL90 } from './gleisbild-l90.ts';
import { ereignisleiste, ereignisschalter } from './ereignisse.ts';
import { messung } from './messung.ts';
import { dialog, hauptmenue, zugang, type Antwort, type Frage, type Ich } from './konto.ts';
import { ENTWURF } from './creator.ts';
import type { Stand } from '../server/quelle.ts';
import { tonKnopf, tonLage, tonStart, type TonAufbau } from './ton.ts';
import { befehlsfenster } from './befehl.ts';
import { funkgeraet, type FunkLage } from './funk.ts';
import { fahrplan, type FahrplanLage, type FahrplanPaket } from './fahrplan.ts';
import { leidis, type Leidis, type LeidisAufbau } from './leidis/leidis.ts';
import type { LeidisBild } from '../kern/leidis.ts';
import { ris } from './ris.ts';
import type { RisBild } from '../kern/ris.ts';
import type { Ansicht, Bauartprofil, Lupenbild } from '../kern/typen.ts';

type Paket = Aufbau & { name: string; bezirk: string; stellwerk: string; echtzeit: boolean; tag: string; quelle: string; bahnhoefe: { id: string; name: string }[]; ansichten: { lupen?: Lupenbild[]; lupe: Ansicht | Lupenbild; bereichsuebersicht: Ansicht | Lupenbild } };
type Auswahl = { id: string; name: string }[];
const app = document.getElementById('app')!, adresse = new URLSearchParams(location.search), fenster = adresse.get('fenster') ?? 'gesamt', port = Number(adresse.get('port')) || 8080;
const server = location.protocol === 'http:' && location.port ? `ws://${location.host}/spiel` : `ws://127.0.0.1:${port}/spiel`;
let ws: WebSocket, lage: Lage | null = null;
const sende = (typ: string, wert?: unknown) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ typ, wert })); };
const funk = funkgeraet((t, w) => sende(t, w), x => { if (ws.readyState === WebSocket.OPEN) ws.send(x as unknown as ArrayBuffer); });
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: Node[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
const uhr = (s: number) => [s / 3600 % 24, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
const zeigen: ((l: Lage) => void)[] = [];

function menue(t: Treffer, x: number, y: number, profil: Bauartprofil, p: Paket) {
  document.querySelector('.menue')?.remove();
  const m = el('div', { className: 'menue' }), id = p.bezirk + t.id, gruppen = new Map<string, HTMLElement>();
  m.append(el('div', { className: 'kopf', textContent: id }));
  const eintrag = (text: string, befehl: string, gruppe?: string) => {
    let ort: HTMLElement = m;
    if (gruppe) {
      ort = gruppen.get(gruppe) ?? el('div', { className: 'unter' });
      if (!gruppen.has(gruppe)) { gruppen.set(gruppe, ort); const g = el('button', { className: 'gruppe', textContent: gruppe }), h = el('div', { className: 'gruppenfeld' }, g, ort); g.onclick = () => { const auf = h.classList.contains('auf'); m.querySelectorAll('.auf').forEach(x => x.classList.remove('auf')); h.classList.toggle('auf', !auf); }; m.append(h); }
    }
    ort.append(el('button', { textContent: text, onclick: () => { sende('eingabe', befehl); m.remove(); if (befehl.startsWith('ERS,')) document.querySelector<HTMLInputElement>('.z4 input, .eingabe')?.focus(); } }));
  };
  // Bei gewählter Fahrstraße bietet das Ziel die Sperrumgehung an.
  const zeile = lage?.platz.eingabe ?? ''; if (p.fahrstrassen?.some(f => f.id === zeile && zeile.endsWith(t.id))) eintrag('S,  Sperrumgehung', 'S,' + zeile);
  const passt = (e: string, k: string) => e === t.art || (t.art === 'erlaubnis' && e === 'strecke') || (t.art === 'ziel' && k === 'FA') || (t.art === 'signal' && e === 'ziel') || (t.art === 'bahnhof' && e === 'lk') || (t.art === 'weiche' && e === 'abschnitt');
  const reihe = ['', 'SB', 'Stellen', 'Merker', 'Andere'], liste = Object.entries(profil.befehle).filter(([k, b]) => passt(b.element, k)).sort((x, y) => reihe.indexOf(x[1].gruppe ?? '') - reihe.indexOf(y[1].gruppe ?? ''));
  // Anbietefeld: Siemens hat kein eigenes, dort gilt das Ziel zur Strecke.
  const zug = t.art === 'abschnitt' ? lage?.zuege.find(z => z.ort === t.id && !z.angeboten) : undefined, text = (k: string) => `${k}  ${profil.befehle[k]!.text}`;
  if (t.art === 'anbieten' || (t.art === 'ziel' && profil.id !== 'l90' && p.strecken.some(s => s.id === t.id && !s.gegen))) for (const k of ['ANN', 'LOE']) eintrag(text(k), `${k},${id}`);
  if (zug) { eintrag(text('ERS'), `ERS,${id},`); if (zug.zn !== '') { eintrag(text('ANB'), `ANB,${id},`); eintrag(text('LOE'), `LOE,${id}`); } }
  const eigen = p.strecken.some(s => s.id === t.id && s.gegen); // Zwischen eigenen Bahnhöfen wechselt die Erlaubnis selbsttätig.
  for (const [k, b] of liste) if (!(k === 'EA' && eigen) && (b.gruppe !== 'SB' || p.signale.find(s => s.id === t.id)?.sb)) eintrag(`${k}  ${b.text}`, `${k},${id}`, b.gruppe);
  if (t.art === 'weiche' || t.art === 'abschnitt') for (const [c, text] of Object.entries(profil.merkhinweise)) { const da = lage?.abschnitte[t.id]?.merk.includes(c); eintrag(`${da ? 'ML' : 'ME'},${c}  ${text}`, `${da ? 'ML' : 'ME'},${c},${id}`, 'Merker'); }
  if (m.childElementCount < 2) return;
  document.body.append(m); m.style.left = Math.min(x, innerWidth - m.offsetWidth) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight) + 'px';
}
addEventListener('pointerdown', e => { if (!(e.target as Element).closest('.menue')) document.querySelector('.menue')?.remove(); });

function bild(a: Ansicht | Lupenbild, p: Paket, profil: Bauartprofil, lupe: boolean, beiBahnhof?: (id: string) => void) {
  const g = 'zeichen' in a ? new GleisbildL90(a, p, profil, lupe) : new Gleisbild(a, p, profil.farben, lupe), d = el('div', { className: 'bild' }, g.canvas);
  const t = (e: MouseEvent) => { const r = g.canvas.getBoundingClientRect(); return g.treffer(e.clientX - r.left, e.clientY - r.top); };
  g.canvas.onclick = e => {
    const x = t(e); if (x?.art === 'bahnhof') { beiBahnhof?.(x.id); return; }
    // ANB wartet auf das Anbietefeld. Ein Klick auf den Erlaubnispfeil bereitet die Abgabe vor.
    const offenAnb = /^ANB,[^,]+,/.exec(lage?.platz.eingabe ?? ''); if (x && offenAnb && ['anbieten', 'ziel', 'erlaubnis'].includes(x.art)) { sende('eingabe', offenAnb[0] + p.bezirk + x.id); return; }
    if (x?.art === 'erlaubnis') { if (!p.strecken.some(s => s.id === x.id && s.gegen)) sende('eingabe', `EA,${p.bezirk}${x.id}`); return; }
    if (!x || (x.art !== 'signal' && x.art !== 'ziel')) return;
    // Der Startpunkt gilt nur, solange er noch in der Eingabezeile steht, auch wenn ein anderes Fenster ihn gesetzt hat.
    const zeile = lage?.platz.eingabe ?? '', offen = p.signale.some(s => zeile === p.bezirk + s.id || zeile === p.bezirk + s.id + profil.trennerRangier);
    if (offen) { const rangier = zeile.endsWith(profil.trennerRangier); sende('eingabe', (rangier ? zeile : zeile + profil.trennerZug) + p.bezirk + x.id); }
    else if (x.art === 'signal') { sende('eingabe', p.bezirk + x.id + (x.unten ? profil.trennerRangier : '')); }
  };
  g.canvas.oncontextmenu = e => { e.preventDefault(); const x = t(e); if (x) menue(x, e.clientX, e.clientY, profil, p); };
  // Nur bei neuer Lage, Blinkwechsel oder neuer Fenstergröße zeichnen: das hält auch große Gleisbilder leicht.
  let zuletzt = '', gezeichnet: Lage | null = null;
  const schleife = () => {
    const s = `${Math.floor(performance.now() / 500)}/${g.canvas.clientWidth}x${g.canvas.clientHeight}@${devicePixelRatio}`;
    if (lage && (lage !== gezeichnet || s !== zuletzt)) { g.zeichne(lage); gezeichnet = lage; zuletzt = s; }
    requestAnimationFrame(schleife);
  }; requestAnimationFrame(schleife);
  return d;
}

/** Bedienfeld des Arbeitsplatzes: Sicherheitsmelder, Sammelmelder und Tasten. */
function tasten() {
  const knopf = (t: string, typ: string) => el('button', { textContent: t, onclick: () => sende(typ) });
  const k1 = knopf('KF1', 'kf1'), k2 = knopf('KF2', 'kf2'), s = el('span', { className: 'sicher', textContent: 'S', title: 'Sicherheitsmelder' }), dreh = el('span', { className: 'dreh', title: 'Bild wird aktualisiert' });
  const melder = Object.fromEntries(['SB', 'WL', 'LK', 'SF'].map(n => [n, el('span', { className: 'melder', textContent: n })])) as Record<string, HTMLElement>;
  let letzte = 0, winkel = 0;
  zeigen.push(l => {
    letzte = performance.now(); winkel += 45; dreh.style.transform = `rotate(${winkel}deg)`;
    k1.dataset.stufe = String(l.platz.kf); const sb = Object.entries(l.signale).filter(([id]) => paket!.signale.some(q => q.id === id && q.sb));
    const m = (n: string, z: string) => { melder[n]!.dataset.z = z; };
    m('SB', !sb.length ? '' : sb.some(([, q]) => q.sb) ? 'gruen' : 'rot'); m('WL', l.lkGesperrt ? '' : 'gruen'); m('LK', l.lkGesperrt ? 'gelb' : '');
    const st = l.meldungen.filter(q => q.art === 'stoerung'); m('SF', st.some(q => !q.quittiert) ? 'gelb blinkt' : st.length ? 'gelb' : '');
  });
  // Ohne frisches Bild keine sichere Anzeige und keine Kommandofreigabe.
  setInterval(() => { const sicher = performance.now() - letzte < 1500 && ws.readyState === WebSocket.OPEN; s.classList.toggle('unsicher', !sicher); k1.disabled = !sicher || lage?.platz.kf !== 1; k2.disabled = !sicher || lage?.platz.kf !== 2; }, 150);
  return el('div', { className: 'leiste' }, s, dreh, knopf('Verarbeiten', 'verarbeiten'), k1, k2, knopf('Quittieren', 'quittieren'), knopf('Rücknehmen', 'ruecknehmen'), knopf('Abbrechen', 'abbrechen'), ...Object.values(melder));
}
/** Bedienbereich der Bauart L90: Tasten links, Melder und Zeilen in der Mitte, Bildwechsel rechts. */
function bedienbereich(p: Paket, wechsel: () => void, bildJetzt: () => Lupenbild) {
  const knopf = (t: string, typ: string, k: string) => el('button', { textContent: t, className: k, onclick: () => sende(typ) });
  const k1 = knopf('KF 1', 'kf1', 't12'), k2 = knopf('KF 2', 'kf2', 't21'), sicher = el('span', { className: 'a-melder', textContent: 'A', title: 'Sichere Anzeige: rot heißt keine Kommandofreigabe' }), scheibe = el('i');
  const zeile = el('input', { ariaLabel: 'Bedienzeile BN', spellcheck: false, autocomplete: 'off', maxLength: 40 }); zeile.oninput = () => sende('eingabe', zeile.value); zeile.onkeydown = e => { if (e.key === 'Enter') sende('verarbeiten'); };
  const namen: [string, string, string][] = [['TA', 'gruen', 'Tagschaltung der Signale'], ['EV', 'gruen', 'Energieversorgung'], ['SB', 'gruen', 'Selbststellbetrieb'], ['SS', 'rot', 'Signalstörung'], ['BÜ', 'rot', 'Bahnübergang gestört oder Zeitüberschreitung'], ['BS', 'rot', 'Achszähler gestört'], ['WS', 'rot', 'Weiche gestört oder aufgefahren'], ['WL', 'gelb', 'Weichenlaufkette aktiv'], ['SF', 'gelb', 'Signalfehler'], ['RF', 'gelb', 'Rechnerfehler'], ['LK', 'gelb', 'Weichenlaufkette gesperrt']];
  const melder = Object.fromEntries(namen.map(([n, f, t]) => [n, el('span', { className: 'm ' + f, textContent: n, title: t })])) as Record<string, HTMLElement>;
  const zw = el('span'), vq = el('span', { className: 'vq' }), st = el('span'), zeit = el('span', { className: 'zeit' }); let letzte = 0, winkel = 0;
  zeigen.push(l => {
    letzte = performance.now(); winkel += 45; scheibe.style.transform = `rotate(${winkel}deg)`; if (zeile.value.toUpperCase() !== l.platz.eingabe) zeile.value = l.platz.eingabe;
    zw.textContent = String(l.zaehlwerk).padStart(4, '0'); vq.textContent = l.platz.antwort?.text ?? ''; vq.classList.toggle('nein', l.platz.antwort?.ok === false); zeit.textContent = `${new Date().toLocaleDateString('de-DE', { weekday: 'short' }).slice(0, 2)} ${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}   ${uhr(l.zeit)}`;
    const lk = l.lkGesperrt || bildJetzt().titel.some(q => l.lkBahnhof.includes(q.bahnhof)), offen = l.meldungen.filter(q => q.art === 'stoerung' && !q.quittiert), auf = Object.values(l.weichen).some(w => w.aufgefahren || (w.lage === null && w.rest <= 0)), bue = Object.values(l.bue).some(u => u.zeit || u.gestoert), ss = Object.values(l.signale).some(q => q.gestoert) || offen.some(q => q.text.startsWith('Signal'));
    const an: Record<string, boolean> = { TA: true, EV: true, SB: Object.values(l.signale).some(q => q.sb), SS: ss, 'BÜ': bue, BS: !!l.ereignisse?.liste.some(q => q.befehl?.startsWith('AZG')), WS: auf, WL: !lk, SF: false, RF: false, LK: lk };
    for (const [n, e] of Object.entries(melder)) { e.classList.toggle('an', !!an[n]); e.classList.toggle('blinkt', !!an[n] && offen.length > 0 && ['SS', 'BÜ', 'BS', 'WS'].includes(n)); } st.textContent = offen.at(-1)?.text ?? '';
  });
  setInterval(() => { const gut = performance.now() - letzte < 1500 && ws.readyState === WebSocket.OPEN; sicher.classList.toggle('unsicher', !gut); k1.disabled = !gut || lage?.platz.kf !== 1; k2.disabled = !gut || lage?.platz.kf !== 2; }, 150);
  const zeileMit = (n: string, k: string, ...e: Node[]) => el('div', { className: 'z ' + k }, el('b', { textContent: n }), ...e);
  const d = el('div', { className: 'bedienbereich' }, knopf('Verarbeiten', 'verarbeiten', 't11'), k1, k2, knopf('Quittieren', 'quittieren', 't22'),
    el('div', { className: 'farbbalken', title: 'Farbprüfung' }, ...['GN', 'WS', 'RT', 'GE', 'BL'].map(x => el('span', { className: x, textContent: x }))), sicher, el('div', { className: 'scheibe', title: 'Bild wird aktualisiert' }, scheibe), el('div', { className: 'marke', textContent: 'Stellbezirk' }),
    zeileMit('BSA:', 'z1', ...Object.values(melder)), zeileMit('ZN:', 'z2 punkte'), zeileMit('ZW:', 'z3', zw), zeileMit('BN:', 'z4 punkte', zeile), zeileMit('VQ:', 'z5', vq), zeileMit('ST:', 'z6', st),
    knopf('Rücknehmen', 'ruecknehmen', 'r2'), knopf('Abbrechen', 'abbrechen', 'r3'), zeit, el('div', { className: 'quelle', textContent: p.quelle }));
  d.append(el('button', { className: 'r1', onclick: wechsel }), el('div', { className: 'bildname', title: 'Mit Pfeil hoch und runter wechseln' }));
  return d;
}
/** Kommunikationsanzeige: oben Meldungen und Eingaben, unten die EIN-Zeile. */
function kommunikation() {
  const zeile = el('input', { className: 'eingabe', ariaLabel: 'Eingabezeile', spellcheck: false, autocomplete: 'off', maxLength: 40 }), antwort = el('div', { className: 'antwort' });
  zeile.oninput = () => sende('eingabe', zeile.value); zeile.onkeydown = e => { if (e.key === 'Enter') sende('verarbeiten'); };
  zeigen.push(l => {
    if (zeile.value.toUpperCase() !== l.platz.eingabe) zeile.value = l.platz.eingabe;
    antwort.textContent = l.platz.antwort?.text ?? ''; antwort.className = 'antwort' + (l.platz.antwort && !l.platz.antwort.ok ? ' nein' : '');
  });
  return el('div', { className: 'ka' }, meldungen(), antwort, el('label', { className: 'ein' }, el('span', { textContent: 'EIN' }), zeile));
}

/** Nur für die Simulation, gehört nicht zum nachgebildeten Arbeitsplatz. */
function simulation(name: string, auswahl: Auswahl, stellwerk: string) {
  const u = el('span', { className: 'uhr' }), z = el('span', { className: 'zw' });
  const tempo = el('select', { ariaLabel: 'Tempo', onchange: () => sende('tempo', Number(tempo.value)) }, ...[1, 2, 4, 8].map(n => el('option', { value: String(n), textContent: `${n}×` })));
  const pause = el('button', { onclick: () => sende('pause', !lage?.pause) });
  zeigen.push(l => { u.textContent = uhr(l.zeit); z.textContent = `Zählwerk ${String(l.zaehlwerk).padStart(4, '0')}`; pause.textContent = l.pause ? 'Weiter' : 'Pause'; if (document.activeElement !== tempo) tempo.value = String(l.tempo); });
  const wahl = el('select', { ariaLabel: 'Stellwerk', onchange: () => sende('stellwerk', wahl.value) }, ...auswahl.map(x => el('option', { value: x.id, textContent: x.name }))); wahl.value = stellwerk;
  const neu = el('span', { className: 'neu' }); zeigen.push(l => { const x = l.meldungen.findLast(q => q.art === 'betrieb'); neu.textContent = x ? `${uhr(x.zeit)}  ${x.text}` : ''; });
  const zurueck = el('button', { textContent: 'Hauptmenü', title: 'Speichert und beendet die Simulation in diesem Fenster', onclick: () => { sessionStorage.removeItem('imSpiel'); neuLaden(); } });
  const d = el('div', { className: 'simulation' }, zurueck, wahl, ...(paket!.echtzeit ? [el('span', { className: 'echtzeit', textContent: 'Echtzeit', title: 'Uhrzeit und Datum laufen wie in Wirklichkeit' })] : [tempo, pause]), tonKnopf(), funkKnopf(name), ereignisschalter(sende, zeigen));
  const zwei = (paket!.ansichten.lupen?.length ?? 1) > 1;
  // Welche Bahnhöfe eine Lupe zeigt, steht gleich am Knopf.
  const orte = (i: number) => paket!.ansichten.lupen?.[i]?.titel.map(x => paket!.bahnhoefe.find(b => b.id === x.bahnhof)?.name.replace(/ \(.*/, '')).join(', '), lupe = (i: number) => `Lupe ${i + 1}: ${orte(i)}`;
  if (zwei) d.append(el('button', { className: 'verteilen', textContent: 'Auf Monitore verteilen', title: 'Öffnet die Stellwerksbilder als eigene Fenster und legt sie auf deine Monitore', onclick: () => void verteile(name) }));
  for (const [t, f] of [...(zwei ? [[lupe(0), 'lupe'], [lupe(1), 'lupe2']] as const : [['Lupe', 'lupe']] as const), ['Bereichsübersicht', 'bereichsuebersicht'], ['Kommunikationsanzeige', 'kommunikation']] as const) d.append(el('button', { textContent: t, title: `${t} als eigenes Fenster`, onclick: () => void oeffne(f, `${t} ${name}`) }));
  d.append(el('button', { textContent: 'LeiDis', title: 'Leitsystem mit Zeit-Weg-Linien, Streckenspiegel, Knotengrafik und Fahrplan', onclick: () => void oeffneLeidis() }));
  d.append(el('button', { textContent: 'Fahrplan', title: 'Fahrplan als eigenes Fenster', onclick: () => void oeffne('fahrplan', `Fahrplan ${name}`) }));
  d.append(el('button', { textContent: 'Befehle', title: 'Befehlsvordruck ausfüllen und dem Triebfahrzeugführer diktieren', onclick: () => void oeffne('befehl', `Befehle ${name}`) }));
  d.append(el('button', { textContent: 'RIS', title: 'Reisendeninformation: Züge verwalten', onclick: () => void oeffne('ris', `RIS-Eingabe ${name}`) }));
  if (bauart!.id === 'l90') d.append(neu); else d.append(z, u); return d;
}
/** Blinkt bei einem ankommenden Anruf und öffnet das Funkgerät als eigenes Fenster. */
function funkKnopf(name: string) {
  const k = el('button', { className: 'funkknopf', textContent: 'Funk', title: 'Funkgerät als eigenes Fenster', onclick: () => void oeffne('funk', `Funkgerät ${name}`) });
  zeigen.push(l => { const f = (l as Lage & { funk: FunkLage }).funk, a = f.anrufe[0]; k.textContent = a && !f.gespraech ? `Funk: ${a.name} ruft` : f.gespraech ? `Funk: ${f.gespraech.name}` : 'Funk'; k.classList.toggle('ruft', !!a && !f.gespraech); }); return k;
}
const zeigeFahrplan = zeigen as unknown as ((l: FahrplanLage) => void)[];
const offene = new Map<string, Window>();
/** Im Programm als eigenes Fenster, im Browser als Aufklappfenster. */
async function oeffne(f: string, titel: string, platz?: Platz) {
  const ziel = f === 'lupe2' ? 'lupe&bild=1' : f;
  const tauri = (window as unknown as { __TAURI__?: FensterApi }).__TAURI__, T = tauri?.webviewWindow.WebviewWindow;
  const offen = await T?.getByLabel(f); if (offen) { if (platz) await lege(offen, platz); await offen.setFocus(); return; }
  const [breit, hoch] = f === 'funk' ? [960, 720] : f === 'ris' || f === 'befehl' ? [1400, 820] : [1200, 600];
  if (T) { const w = new T(f, { url: `index.html?fenster=${ziel}&port=${port}`, title: titel, width: breit, height: hoch }); if (platz) void w.once('tauri://created', () => void lege(w, platz)); }
  else { const da = offene.get(f); if (da && !da.closed) da.focus(); else { const w = window.open(`?fenster=${ziel}`, f, `popup,width=${breit},height=${hoch}`); if (w) offene.set(f, w); } }
}
/** Lage in Bildpunkten des Bildschirms. */
type Platz = { x: number; y: number; breit: number; hoch: number };
type Fenster = { setFocus(): Promise<void>; unmaximize(): Promise<void>; setPosition(p: object): Promise<void>; setSize(g: object): Promise<void>; once(e: string, f: () => void): Promise<unknown> };
type Monitor = { position: { x: number; y: number }; size: { width: number; height: number }; workArea?: { position: { x: number; y: number }; size: { width: number; height: number } } };
type FensterApi = { webviewWindow: { WebviewWindow: { new (label: string, o: object): Fenster; getByLabel(label: string): Promise<Fenster | null> } }; window: { availableMonitors(): Promise<Monitor[]>; currentMonitor(): Promise<Monitor | null> }; dpi: { PhysicalPosition: new (x: number, y: number) => object; PhysicalSize: new (b: number, h: number) => object } };
const huelle = () => (window as unknown as { __TAURI__?: FensterApi }).__TAURI__;
/** Titelzeile und Rahmen zählen nicht zur Fenstergröße, deshalb bleibt unten und rechts etwas Luft. */
async function lege(w: Fenster, p: Platz) { const d = huelle()!.dpi, s = devicePixelRatio; await w.unmaximize(); await w.setPosition(new d.PhysicalPosition(p.x, p.y)); await w.setSize(new d.PhysicalSize(p.breit - Math.round(16 * s), p.hoch - Math.round(40 * s))); }
/** Das Hauptfenster behält seinen Monitor und zeigt Lupe 1. Die übrigen Bilder kommen auf die anderen Monitore. */
async function verteile(name: string) {
  const t = huelle(), alle = await t?.window.availableMonitors() ?? [], hier = await t?.window.currentMonitor(), andere = alle.filter(m => !hier || m.position.x !== hier.position.x || m.position.y !== hier.position.y).sort((a, b) => a.position.x - b.position.x);
  const namen: Record<string, string> = { lupe: 'Lupe 1', lupe2: 'Lupe 2', bereichsuebersicht: 'Bereichsübersicht' }, bilder = andere.length > 2 ? ['lupe', 'lupe2', 'bereichsuebersicht'] : ['lupe2', 'bereichsuebersicht'];
  const ziele = andere;
  for (const [i, f] of bilder.entries()) {
    const m = ziele[i % ziele.length]; if (!m) { await oeffne(f, `${namen[f]} ${name}`); continue; }
    // Teilen sich mehrere Bilder einen Monitor, liegen sie übereinander.
    const g = bilder.filter((_, k) => k % ziele.length === i % ziele.length), b = m.workArea ?? m, hoch = Math.floor(b.size.height / g.length);
    await oeffne(f, `${namen[f]} ${name}`, { x: b.position.x, y: b.position.y + g.indexOf(f) * hoch, breit: b.size.width, hoch });
  }
}
const MERKBAR: Record<string, string> = { lupe: 'Lupe 1', lupe2: 'Lupe 2', bereichsuebersicht: 'Bereichsübersicht', kommunikation: 'Kommunikationsanzeige', funk: 'Funkgerät', befehl: 'Befehle', fahrplan: 'Fahrplan', ris: 'RIS-Eingabe', leidis: 'LeiDis' };
/** Öffnet beim Start die Fenster vom letzten Mal. Ihren Platz merkt sich die Hülle. */
async function merkeFenster(name: string) {
  const W = huelle()?.webviewWindow.WebviewWindow; if (!W) return;
  for (const f of (localStorage.getItem('fenster') ?? '').split(',')) if (Object.hasOwn(MERKBAR, f)) await (f === 'leidis' ? oeffneLeidis() : oeffne(f, `${MERKBAR[f]} ${name}`));
  setInterval(async () => { const da: string[] = []; for (const f of Object.keys(MERKBAR)) if (await W.getByLabel(f)) da.push(f); localStorage.setItem('fenster', da.join()); }, 3000);
}
/** LeiDis als ganzes Programm oder eine einzelne Anwendung daraus. Dieselbe Anwendung darf in mehreren Fenstern offen sein. */
async function oeffneLeidis(art = '', titel = '', e = '') {
  const W = huelle()?.webviewWindow.WebviewWindow, frage = `?fenster=leidis${art ? `&app=${art}&e=${encodeURIComponent(e)}` : ''}`, grund = art ? `leidis-${art}` : 'leidis'; let name = grund;
  if (!W) { window.open(frage, art ? `${grund}-${Date.now()}` : grund, 'popup,width=1300,height=820'); return; }
  const da = await W.getByLabel(grund); if (da && !art) { await da.setFocus(); return; }
  for (let n = 2; await W.getByLabel(name); n++) name = `${grund}-${n}`;
  new W(name, { url: `index.html${frage}&port=${port}`, title: titel ? `LeiDis – ${titel}` : 'LeiDis', width: 1300, height: 820 });
}
let leitsystem: Leidis | null = null;
function meldungen() {
  const d = el('div', { className: 'meldungen' }); let stand = '';
  zeigen.push(l => {
    const s = l.meldungen.map(m => m.nr + String(m.quittiert)).join(); if (s === stand) return; stand = s;
    d.replaceChildren(...l.meldungen.toReversed().map(m => el('div', { className: m.art + (m.quittiert ? '' : ' offen'), textContent: `${uhr(m.zeit)}  ${m.text}` })));
  });
  return d;
}

let naechste = 0; const wartend = new Map<number, (r: Antwort) => void>();
const frage: Frage = (typ, wert = {}) => new Promise(gut => {
  if (ws.readyState !== WebSocket.OPEN) { gut({ ok: false, text: 'Keine Verbindung zum Server. Bitte versuche es gleich noch einmal.' }); return; }
  const nr = ++naechste; wartend.set(nr, gut); ws.send(JSON.stringify({ typ, wert, nr }));
});
const neuLaden = () => { ws.onclose = ws.onmessage = null; ws.close(); location.reload(); };
const hinweis = () => { const h = sessionStorage.getItem('hinweis') ?? ''; sessionStorage.removeItem('hinweis'); return h; };
function starteSpiel(id?: string) { sessionStorage.setItem('imSpiel', id ?? '1'); app.replaceChildren(); sende('spiel', id); }
/** Nach jedem Verbindungsaufbau: gemerkte Sitzung vorlegen, sonst Anmeldung zeigen. */
let stand: Stand = { art: 'test', anbieter: [] }, vomAnbieter: ((r: Antwort) => void) | null = null;
async function begruesse() {
  const s = localStorage.getItem('sitzung'), r = s ? await frage('sitzung', { sitzung: s }) : null;
  if (s && !r!.ok && ws.readyState !== WebSocket.OPEN) return;
  document.querySelector('.getrennt')?.remove();
  if (r?.ok) { angemeldet(r); return; } // Nur wenn die Anmeldung wirklich nicht mehr gilt (Antwort ohne Text), wird sie vergessen. Nach einer Störung folgt ein neuer Versuch.
  // Nur das Hauptfenster darf sie vergessen, sonst reißt ein Nebenfenster alle anderen mit.
  if (s && !r?.text) { if (fenster === 'gesamt') localStorage.removeItem('sitzung'); } else if (s) setTimeout(() => { if (localStorage.getItem('sitzung') === s && ![...app.querySelectorAll('input')].some(i => i.type !== 'checkbox' && i.value)) neuLaden(); }, 15_000); if (gebaut) { neuLaden(); return; }
  if (fenster !== 'gesamt') { app.replaceChildren(el('div', { className: 'sperrhinweis', textContent: 'Bitte melde dich im Hauptfenster an.' })); return; }
  sessionStorage.removeItem('imSpiel'); if (!app.querySelector('.zugang')) vomAnbieter = zugang(app, frage, stand, hinweis() || r?.text || '', a => { localStorage.setItem('sitzung', a.sitzung!); angemeldet(a); });
}
function angemeldet(r: Antwort) {
  if (gebaut || fenster !== 'gesamt' || sessionStorage.getItem('imSpiel')) { const s = sessionStorage.getItem('imSpiel'); sende('spiel', s?.startsWith(ENTWURF) && fenster === 'gesamt' ? s : undefined); }
  else if (!app.querySelector('.menueseite')) vomAnbieter = hauptmenue(app, frage, stand, r as unknown as Ich, starteSpiel, t => sessionStorage.setItem('hinweis', t));
}
// Zusatzfenster folgen der Anmeldung im Hauptfenster.
addEventListener('storage', e => { if (e.key === 'sitzung' && e.newValue && !gebaut && fenster !== 'gesamt') neuLaden(); });

let zeigeRis: ((b: RisBild) => void) | null = null;
let gebaut = false, paket: Paket | null = null, bauart: Bauartprofil | null = null;
function verbinde() {
  ws = new WebSocket(server);
  ws.onmessage = e => {
    const m = JSON.parse(e.data as string);
    if (m.typ === 'hallo') { stand = m.stand as Stand; void begruesse(); }
    else if (m.typ === 'anbieter') vomAnbieter?.(m as Antwort);
    else if (m.typ === 'gesperrt') { if (!gebaut) sessionStorage.removeItem('imSpiel'); dialog('Nicht freigeschaltet', el('p', { textContent: m.text as string })).addEventListener('close', neuLaden); }
    else if (m.typ === 'antwort') { wartend.get(m.nr)?.(m as Antwort); wartend.delete(m.nr); }
    else if (m.typ === 'ton') funk.ton(m); else if (m.typ === 'nichtGehoert') funk.nichtGehoert();
    else if (m.typ === 'abgemeldet') { localStorage.removeItem('sitzung'); sessionStorage.removeItem('imSpiel'); setTimeout(neuLaden, 0); }
    else if (m.typ === 'aufbau') {
      if (fenster === 'ris') sende('ris');
      document.querySelector('.getrennt')?.remove(); if (gebaut) { if ((m.paket as Paket).stellwerk !== paket!.stellwerk || (m.paket as Paket).tag !== paket!.tag) neuLaden(); return; } gebaut = true;
      const p = m.paket as Paket, profil = m.profil as Bauartprofil; paket = p; bauart = profil; if (fenster !== 'messung' && fenster !== 'ris' && fenster !== 'leidis' && fenster !== 'befehl') tonStart(m.paket as TonAufbau); document.title = `${fenster[0]!.toUpperCase()}${fenster.slice(1)} – ${p.name}`; app.replaceChildren(); app.className = 'fenster-' + fenster;
      if (fenster === 'leidis') { const art = adresse.get('app'); leitsystem = leidis(p as unknown as LeidisAufbau, frage, (a, t, x) => void oeffneLeidis(a, t, x), art ? { art, e: adresse.get('e') ?? '' } : undefined); document.title = `LeiDis – ${p.name}`; app.append(leitsystem.feld); zeigen.push(l => leitsystem!.lage(l)); sende('leidis'); return; }
      if (fenster === 'ris') { document.title = `RIS-Eingabe – ${p.name}`; const r = ris(frage, p.name); zeigeRis = r.zeige; zeigen.push(l => r.uhr(l.zeit)); app.append(r.feld); return; }
      if (fenster === 'befehl') { const b = befehlsfenster((t, w) => sende(t, w)); document.title = `Befehle – ${p.name}`; zeigen.push(x => b.zeige((x as unknown as { funk: Parameters<typeof b.zeige>[0] }).funk, x.zeit, String((p as { tag?: string }).tag ?? ''))); app.append(b.feld); return; }
      if (fenster === 'fahrplan') { app.append(fahrplan(p as unknown as FahrplanPaket, zeigeFahrplan)); return; }
      if (fenster === 'gesamt') app.append(simulation(p.name, m.auswahl as Auswahl, p.stellwerk), ereignisleiste(sende, zeigen)); if (fenster === 'gesamt') void merkeFenster(p.name);
      if (profil.id === 'l90' && fenster !== 'kommunikation' && fenster !== 'funk' && fenster !== 'messung') {
        document.body.classList.add('l90'); const lupen = p.ansichten.lupen ?? [p.ansichten.lupe as Lupenbild], alle = [...lupen, p.ansichten.bereichsuebersicht as Lupenbild], letztes = alle.length - 1;
        let akt = fenster === 'bereichsuebersicht' ? letztes : Math.min(Number(adresse.get('bild')) || 0, letztes - 1), vorher = Math.min(akt, letztes - 1);
        const zeige = (i: number) => { akt = i; if (i < letztes) vorher = i; bilder.forEach((d, k) => { d.hidden = k !== i; }); bb.querySelector('.r1')!.textContent = i < letztes ? 'Lupe verlassen' : 'Lupe'; bb.querySelector('.bildname')!.textContent = alle[i]!.name; };
        const bilder = alle.map((a, i) => bild(a, p, profil, i < letztes, bahnhof => { if (i === letztes) zeige(lupen.findIndex(l => l.titel.some(x => x.bahnhof === bahnhof))); }));
        const bb = bedienbereich(p, () => zeige(akt < letztes ? letztes : vorher), () => alle[akt]!); zeige(akt);
        addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); zeige((akt + (e.key === 'ArrowDown' ? 1 : letztes)) % alle.length); } });
        app.append(el('div', { className: 'schirm' }, ...bilder, bb)); return;
      }
      if (fenster === 'lupe' || fenster === 'gesamt') app.append(bild(p.ansichten.lupe, p, profil, true), tasten());
      if (fenster === 'bereichsuebersicht') app.append(bild(p.ansichten.bereichsuebersicht, p, profil, false), tasten());
      if (fenster === 'funk') app.append(funk.d);
      if (fenster === 'kommunikation' || fenster === 'gesamt') app.append(kommunikation());
    } else if (m.typ === 'leidis') leitsystem?.zeige(m as LeidisBild);
    else if (m.typ === 'ris') zeigeRis?.(m as RisBild);
    else if (m.typ === 'lage' && gebaut) {
      if (fenster === 'messung' && !lage) messung(app, paket!.ansichten.lupe as Ansicht, paket!, bauart!, m as Lage);
      lage = m as Lage; for (const f of zeigen) f(lage); if (fenster !== 'messung') { funk.zeige((m as { funk: FunkLage }).funk); funk.zeit(lage.zeit); } tonLage(lage); }
  };
  ws.onclose = () => { wartend.forEach(g => g({ ok: false, text: 'Die Verbindung wurde unterbrochen. Bitte versuche es noch einmal.' })); wartend.clear(); if (!document.querySelector('.getrennt')) document.body.append(el('div', { className: 'getrennt', textContent: 'Verbindung zum Server unterbrochen, neuer Versuch läuft' })); setTimeout(verbinde, 1500); };
}
verbinde();
