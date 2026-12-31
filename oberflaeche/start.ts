import { Gleisbild, type Aufbau, type Lage, type Treffer } from './gleisbild.ts';
import { messung } from './messung.ts';
import type { Ansicht, Bauartprofil } from '../kern/typen.ts';

type Paket = Aufbau & { name: string; ansichten: { lupe: Ansicht; bereichsuebersicht: Ansicht } };
const app = document.getElementById('app')!, frage = new URLSearchParams(location.search), fenster = frage.get('fenster') ?? 'gesamt', port = Number(frage.get('port')) || 8080;
const server = location.protocol === 'http:' && location.port ? `ws://${location.host}/spiel` : `ws://127.0.0.1:${port}/spiel`;
let ws: WebSocket, lage: Lage | null = null;
const sende = (typ: string, wert?: unknown) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ typ, wert })); };
const el = <K extends keyof HTMLElementTagNameMap>(t: K, o: object = {}, ...kinder: Node[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); Object.assign(e, o); e.append(...kinder); return e; };
const uhr = (s: number) => [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
const zeigen: ((l: Lage) => void)[] = [];

function menue(t: Treffer, x: number, y: number, profil: Bauartprofil) {
  document.querySelector('.menue')?.remove();
  const element = t.art === 'ziel' ? 'strecke' : t.art, m = el('div', { className: 'menue' });
  for (const [k, b] of Object.entries(profil.befehle)) if (b.element === element || (t.art === 'weiche' && b.element === 'abschnitt')) m.append(el('button', { textContent: `${k}  ${b.text}`, onclick: () => { sende('eingabe', `${k},${t.id}`); m.remove(); } }));
  if (!m.childElementCount) return;
  document.body.append(m); m.style.left = Math.min(x, innerWidth - m.offsetWidth) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight) + 'px';
}
addEventListener('pointerdown', e => { if (!(e.target as Element).closest('.menue')) document.querySelector('.menue')?.remove(); });

function bild(a: Ansicht, p: Paket, profil: Bauartprofil, lupe: boolean) {
  const g = new Gleisbild(a, p, profil.farben, lupe), d = el('div', { className: 'bild' }, g.canvas);
  const t = (e: MouseEvent) => { const r = g.canvas.getBoundingClientRect(); return g.treffer(e.clientX - r.left, e.clientY - r.top); };
  g.canvas.onclick = e => {
    const x = t(e); if (!x || (x.art !== 'signal' && x.art !== 'ziel')) return;
    // Der Startpunkt gilt nur, solange er noch in der Eingabezeile steht, auch wenn ein anderes Fenster ihn gesetzt hat.
    const zeile = lage?.platz.eingabe ?? '', offen = p.signale.some(s => zeile === s.id || zeile === s.id + profil.trennerRangier);
    if (offen) { const rangier = zeile.endsWith(profil.trennerRangier); sende('eingabe', rangier ? zeile + x.id : zeile + profil.trennerZug + x.id); }
    else if (x.art === 'signal') { sende('eingabe', x.unten ? x.id + profil.trennerRangier : x.id); }
  };
  g.canvas.oncontextmenu = e => { e.preventDefault(); const x = t(e); if (x) menue(x, e.clientX, e.clientY, profil); };
  // Nur bei neuer Lage, Blinkwechsel oder neuer Fenstergröße zeichnen: das hält auch große Gleisbilder leicht.
  let zuletzt = '', gezeichnet: Lage | null = null;
  const schleife = () => {
    const s = `${Math.floor(performance.now() / 500)}/${g.canvas.clientWidth}x${g.canvas.clientHeight}@${devicePixelRatio}`;
    if (lage && (lage !== gezeichnet || s !== zuletzt)) { g.zeichne(lage); gezeichnet = lage; zuletzt = s; }
    requestAnimationFrame(schleife);
  }; requestAnimationFrame(schleife);
  return d;
}

function bedienung(name: string) {
  const zeile = el('input', { className: 'eingabe', ariaLabel: 'Eingabezeile', spellcheck: false, autocomplete: 'off', maxLength: 40 });
  zeile.oninput = () => sende('eingabe', zeile.value);
  const knopf = (t: string, typ: string) => el('button', { textContent: t, onclick: () => sende(typ) });
  const k1 = knopf('KF 1', 'kf1'), k2 = knopf('KF 2', 'kf2'), antwort = el('div', { className: 'antwort' }), u = el('span', { className: 'uhr' }), z = el('span');
  const tempo = el('select', { ariaLabel: 'Tempo', onchange: () => sende('tempo', Number(tempo.value)) }, ...[1, 2, 4, 8].map(n => el('option', { value: String(n), textContent: `${n}×` })));
  const pause = el('button', { onclick: () => sende('pause', !lage?.pause) });
  const verarbeiten = () => sende('verarbeiten');
  zeile.onkeydown = e => { if (e.key === 'Enter') verarbeiten(); };
  zeigen.push(l => {
    if (zeile.value.toUpperCase() !== l.platz.eingabe) zeile.value = l.platz.eingabe;
    k1.disabled = l.platz.kf !== 1; k2.disabled = l.platz.kf !== 2; antwort.textContent = l.platz.antwort?.text ?? ''; antwort.className = 'antwort' + (l.platz.antwort && !l.platz.antwort.ok ? ' nein' : '');
    u.textContent = uhr(l.zeit); z.textContent = `Zählwerk ${String(l.zaehlwerk).padStart(4, '0')}`; pause.textContent = l.pause ? 'Weiter' : 'Pause'; if (document.activeElement !== tempo) tempo.value = String(l.tempo);
  });
  const d = el('div', { className: 'leiste' }, antwort, zeile, knopf('Verarbeiten', 'verarbeiten'), k1, k2, knopf('Rücknehmen', 'ruecknehmen'), knopf('Abbrechen', 'abbrechen'), knopf('Quittieren', 'quittieren'), z, tempo, pause);
  for (const [t, f] of [['Lupe', 'lupe'], ['Bereichsübersicht', 'bereichsuebersicht'], ['Meldungen', 'meldungen']] as const) d.append(el('button', { textContent: `Fenster ${t}`, onclick: () => void oeffne(f, `${t} ${name}`) }));
  d.append(u); return d;
}
/** Im Programm als eigenes Fenster, im Browser als Aufklappfenster. */
async function oeffne(f: string, titel: string) {
  const tauri = (window as unknown as { __TAURI__?: { webviewWindow: { WebviewWindow: new (label: string, o: object) => unknown } } }).__TAURI__;
  if (tauri) new tauri.webviewWindow.WebviewWindow(f, { url: `index.html?fenster=${f}&port=${port}`, title: titel, width: 1200, height: 600 });
  else window.open(`?fenster=${f}`, f, 'popup,width=1200,height=600');
}
function meldungen() {
  const d = el('div', { className: 'meldungen' }); let stand = '';
  zeigen.push(l => {
    const s = l.meldungen.map(m => m.nr + String(m.quittiert)).join(); if (s === stand) return; stand = s;
    d.replaceChildren(...l.meldungen.toReversed().map(m => el('div', { className: m.art + (m.quittiert ? '' : ' offen'), textContent: `${uhr(m.zeit)}  ${m.text}` })));
  });
  return d;
}

let gebaut = false, paket: Paket | null = null, bauart: Bauartprofil | null = null;
function verbinde() {
  ws = new WebSocket(server);
  ws.onmessage = e => {
    const m = JSON.parse(e.data as string);
    if (m.typ === 'aufbau') {
      document.querySelector('.getrennt')?.remove(); if (gebaut) return; gebaut = true;
      const p = m.paket as Paket, profil = m.profil as Bauartprofil; paket = p; bauart = profil; document.title = `${fenster[0]!.toUpperCase()}${fenster.slice(1)} – ${p.name}`; app.className = 'fenster-' + fenster;
      if (fenster === 'lupe' || fenster === 'gesamt') app.append(bild(p.ansichten.lupe, p, profil, true));
      if (fenster === 'bereichsuebersicht') app.append(bild(p.ansichten.bereichsuebersicht, p, profil, false));
      if (fenster === 'meldungen' || fenster === 'gesamt') app.append(meldungen());
      if (fenster === 'gesamt' || fenster === 'bedienung') app.append(bedienung(p.name));
    } else {
      if (fenster === 'messung' && !lage) messung(app, paket!.ansichten.lupe, paket!, bauart!, m as Lage);
      lage = m as Lage; for (const f of zeigen) f(lage); }
  };
  ws.onclose = () => { if (!document.querySelector('.getrennt')) document.body.append(el('div', { className: 'getrennt', textContent: 'Verbindung zum Stellwerk unterbrochen, neuer Versuch läuft' })); setTimeout(verbinde, 1500); };
}
verbinde();
