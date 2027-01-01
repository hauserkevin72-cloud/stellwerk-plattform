// Spielserver mit Anmeldung. Hört nur auf diesen Rechner, bis Hosting und verschlüsselte Verbindung entschieden sind.
import { createServer } from 'node:http';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { Konten, type Ergebnis, type Konto, type Rolle } from './konten.ts';
import { versand } from './post.ts';
import { Spiel, STELLWERKE } from './spiel.ts';
import { Sprachpaket } from './sprachpaket.ts';

const wurzel = fileURLToPath(new URL('..', import.meta.url)), port = Number(process.env.PORT ?? 8080);
const ordner = process.env.SPIELSTAND ?? resolve(wurzel, 'spielstand'); mkdirSync(ordner, { recursive: true });
/** Prüfsumme der Adresse des Hauptadministrators. Die Adresse selbst steht nicht im Programm. */
const HAUPTADMIN = process.env.HAUPTADMIN_SHA256 ?? '4115a679497415f6adac8d3a9984236f4bba311cfe1f7d95ba2638b958d8671b';
const post = versand(), test = !post, start = Date.now(), kontenDatei = resolve(ordner, 'konten.sqlite');
const konten = new Konten(kontenDatei, { test, hauptadmin: HAUPTADMIN }); try { chmodSync(kontenDatei, 0o600); } catch { /* Windows schützt über den Benutzerordner */ }

const sprache = new Sprachpaket(process.env.SPRACHPAKET ?? resolve(ordner, 'sprachpaket'));
const dist = resolve(wurzel, 'dist'), arten: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const erlaubt = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const http = createServer((q, a) => {
  if (!erlaubt.has(q.headers.host ?? '')) { a.writeHead(403).end(); return; }
  let pfad: string; try { pfad = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname); } catch { a.writeHead(400).end(); return; }
  const f = resolve(dist, '.' + (pfad === '/' ? '/index.html' : pfad));
  if (!f.startsWith(dist + sep) || !existsSync(f) || !arten[extname(f)]) { a.writeHead(404).end(); return; }
  a.writeHead(200, { 'content-type': arten[extname(f)]!, 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:${port} ws://localhost:${port}; frame-ancestors 'none'` }).end(readFileSync(f));
});
// Fremde Webseiten dürfen den lokalen Server nicht bedienen.
const herkunft = (o: string | undefined) => !o || o === 'tauri://localhost' || o === 'http://tauri.localhost' || [...erlaubt].some(e => o === 'http://' + e);
const wss = new WebSocketServer({ server: http, path: '/spiel', maxPayload: 1_000_000, verifyClient: (i: { origin?: string; req: { headers: { host?: string } } }) => herkunft(i.origin) && erlaubt.has(i.req.headers.host ?? '') });

interface Platz { ws: WebSocket; ip: string; sitzung: string; konto: Konto | null; spiel: Spiel | null; wartend: number; kette: Promise<void>; ris: string | null; leidis?: string }
const plaetze = new Set<Platz>(), spiele = new Map<number, Spiel>();
const sende = (p: Platz, x: object | string) => { if (p.ws.readyState === WebSocket.OPEN) p.ws.send(typeof x === 'string' ? x : JSON.stringify(x)); };
const eigenerOrdner = (id: number) => resolve(ordner, 'konten', String(id));
const zuletzt = (id: number) => { const s = konten.nutzung(id)[0]?.stellwerk ?? process.env.STELLWERK; return STELLWERKE.some(x => x.id === s) ? s! : 'rottenburg'; };

/** Das RIS-Bild geht nur an Fenster, die es angefordert haben, und nur nach einer Änderung. */
function sendeRis(s: Spiel) { const offen = [...plaetze].filter(p => p.spiel === s && p.ris !== null); if (!offen.length) return; const l = s.risLage(); for (const p of offen) if (p.ris !== l && p.ws.bufferedAmount < 1e6) { p.ris = l; sende(p, l); } }
function buche(id: number, s: Spiel) { if (s.sekunden >= 1 || s.gefahren) { konten.zaehle(id, s.paket.id, s.sekunden, s.gefahren); s.sekunden = s.gefahren = 0; } }
function sichere(id: number, s: Spiel) { s.speichere(); buche(id, s); }
function betrete(p: Platz, wunsch: unknown) {
  const id = p.konto!.id; let s = spiele.get(id);
  if (!s) {
    const eigen = eigenerOrdner(id); mkdirSync(eigen, { recursive: true });
    // Spielstände aus der Zeit vor der Anmeldung gehen an das erste Konto auf diesem Rechner.
    for (const { id: x } of STELLWERKE) { const alt = resolve(ordner, x + '.json'), neu = resolve(eigen, x + '.json'); if (existsSync(alt) && !existsSync(neu)) renameSync(alt, neu); }
    s = new Spiel(wurzel, eigen, zuletzt(id)); spiele.set(id, s);
  }
  p.spiel = s; if (typeof wunsch === 'string') wechsle(id, s, wunsch); konten.zaehle(id, s.paket.id, 0, 0); sende(p, s.aufbau()); sende(p, s.lage(sprache.lage));
}
function wechsle(id: number, s: Spiel, wunsch: string) {
  if (wunsch === s.paket.id || !STELLWERKE.some(x => x.id === wunsch)) return;
  sichere(id, s); s.oeffne(wunsch); konten.zaehle(id, wunsch, 0, 0); for (const q of plaetze) if (q.spiel === s) sende(q, s.aufbau());
}
/** Ohne Fenster ruht die Simulation, der Stand ist gespeichert. */
function verlasse(p: Platz) { const s = p.spiel, id = p.konto?.id; p.spiel = null; if (s && id !== undefined && spiele.get(id) === s && ![...plaetze].some(q => q.spiel === s)) { sichere(id, s); spiele.delete(id); } }
/** Trennt alle Fenster, deren Sitzung nicht mehr gilt. */
function pruefeSitzungen() { for (const p of plaetze) if (p.konto) { const k = konten.konto(p.sitzung); if (k) p.konto = k; else { verlasse(p); p.konto = null; p.sitzung = ''; sende(p, { typ: 'abgemeldet' }); } } }

/** Die Zuglaufdaten für LeiDis gehen nur an Fenster, die sie angefordert haben, und nur nach einer Änderung. */
function sendeLeidis(s: Spiel) { const an = [...plaetze].filter(p => p.spiel === s && p.leidis !== undefined); if (!an.length) return; const l = s.leidisLage(); for (const p of an) if (p.leidis !== l && p.ws.bufferedAmount < 1e6) { p.leidis = l; sende(p, l); } }
const verteile = (s: Spiel) => { const l = s.lage(sprache.lage); for (const x of plaetze) if (x.spiel === s) sende(x, l); };
type W = Record<string, unknown>;
const txt = (w: W, k: string) => typeof w[k] === 'string' ? (w[k] as string).slice(0, 300) : '';
const ich = (k: Konto) => ({ konto: k, nutzung: konten.nutzung(k.id), stellwerke: STELLWERKE, server: { seit: start, version: '0.3.0', spieler: spiele.size } });
const willkommen = (p: Platz, r: Ergebnis) => { if (r.ok && r.sitzung) { p.sitzung = r.sitzung; p.konto = r.konto!; } return r; };
/** Ohne Anmeldung erreichbar. */
const offen: Record<string, (p: Platz, w: W) => Ergebnis | Promise<Ergebnis>> = {
  registrieren: (p, w) => konten.registriere({ name: txt(w, 'name'), mail: txt(w, 'mail'), passwort: txt(w, 'passwort'), wiederholung: txt(w, 'wiederholung'), zustimmung: w.zustimmung === true }, p.ip),
  bestaetigen: (p, w) => willkommen(p, konten.bestaetige(txt(w, 'vorgang'), txt(w, 'code'), w.bleiben === true)),
  erneut: (_, w) => konten.erneut(txt(w, 'vorgang')),
  anmelden: async (p, w) => willkommen(p, await konten.anmelde(txt(w, 'mail'), txt(w, 'passwort'), w.bleiben === true, p.ip)),
  vergessen: (p, w) => konten.vergessen(txt(w, 'mail'), p.ip),
  neuesPasswort: async (_, w) => { const r = await konten.neuesPasswort(txt(w, 'vorgang'), txt(w, 'code'), txt(w, 'passwort'), txt(w, 'wiederholung')); return r; },
  sitzung: (p, w) => { const s = txt(w, 'sitzung'), k = konten.konto(s); if (!k) return { ok: false, text: '' }; p.sitzung = s; p.konto = k; return { ok: true, text: '' }; },
};
/** Nur mit gültiger Sitzung. Rechte prüft `Konten`, nicht die Oberfläche. */
const eigene: Record<string, (p: Platz, k: Konto, w: W) => object | Promise<object>> = {
  ich: (_, k) => ({ ok: true, text: '', ...ich(k) }),
  abmelden: p => { konten.abmelde(p.sitzung); return { ok: true, text: '' }; },
  ueberallAbmelden: (_, k) => { konten.beendeAlle(k.id); return { ok: true, text: '' }; },
  passwortAendern: (_, k, w) => konten.aenderePasswort(k.id, txt(w, 'alt'), txt(w, 'passwort'), txt(w, 'wiederholung')),
  kontoLoeschen: async (_, k, w) => { const r = await konten.loesche(k.id, txt(w, 'alt')); if (r.ok) { spiele.delete(k.id); for (const q of plaetze) if (q.konto?.id === k.id) q.spiel = null; rmSync(eigenerOrdner(k.id), { recursive: true, force: true }); } return r; },
  nutzer: (_, k) => { const l = konten.liste(k); return l ? { ok: true, text: '', nutzer: l } : { ok: false, text: 'Dafür fehlt dir die Berechtigung.' }; },
  rolle: (_, k, w) => konten.setzeRolle(k, Number(w.id), txt(w, 'rolle') as Rolle),
  sperren: (_, k, w) => konten.sperre(k, Number(w.id), w.zu === true),
};

async function kontoAnfrage(p: Platz, typ: string, w: W, nr: unknown) {
  let r: W;
  try {
    if (Object.hasOwn(offen, typ)) {
      const { mail, konto: _k, ...rest } = await offen[typ]!(p, w); r = rest;
      if (mail && post) {
        // Beim Zurücksetzen nicht warten: die Antwortzeit verriete sonst, ob es das Konto gibt.
        const weg = post(mail); if (typ === 'vergessen') weg.catch(e => console.error('Mail nicht gesendet:', (e as Error).message));
        else try { await weg; } catch (e) { console.error('Mail nicht gesendet:', (e as Error).message); r = { ok: false, text: 'Die E-Mail konnte nicht verschickt werden. Bitte versuche es später noch einmal.' }; }
      } else if (mail) r.testmail = mail;
      if (r.ok && p.konto && ['bestaetigen', 'anmelden', 'sitzung'].includes(typ)) Object.assign(r, ich(p.konto));
    } else { const k = p.konto && konten.konto(p.sitzung); r = k ? { ...await eigene[typ]!(p, k, w) } : { ok: false, text: 'Bitte melde dich an.' }; }
  } catch (e) { console.error(typ, (e as Error).message); r = { ok: false, text: 'Das hat nicht geklappt. Bitte versuche es noch einmal.' }; }
  sende(p, { typ: 'antwort', nr, ...r }); pruefeSitzungen();
}

wss.on('connection', (ws, q) => {
  const p: Platz = { ws, ip: q.socket.remoteAddress ?? '', sitzung: '', konto: null, spiel: null, wartend: 0, kette: Promise.resolve(), ris: null }; plaetze.add(p);
  ws.on('error', () => ws.terminate()); ws.on('close', () => { plaetze.delete(p); verlasse(p); });
  sende(p, { typ: 'hallo', test });
  ws.on('message', (roh, binaer) => {
    // Binär kommt nur Gesprochenes: 16 kHz, 16 Bit, ein Kanal, höchstens 30 Sekunden. Es wird nicht gespeichert.
    if (binaer) { const d = roh as Buffer, s = p.spiel; if (s?.funk.aktiv && p.wartend < 3 && d.length > 3200) { p.wartend++; const g = s.funk.z.gespraech!.nr, pcm = new Int16Array(d.buffer.slice(d.byteOffset, d.byteOffset + (d.length & ~1))); void sprache.hoere(pcm).then(t => { p.wartend--; if (t && s.funk.z.gespraech?.nr === g) { s.funk.sage(t); verteile(s); } else sende(p, { typ: 'nichtGehoert' }); }); } return; }
    if ((roh as Buffer).length > 4096) return;
    let m: unknown; try { m = JSON.parse(roh.toString()); } catch { return; } if (!m || typeof m !== 'object') return;
    const { typ, wert, nr } = m as { typ?: unknown; wert?: unknown; nr?: unknown }; if (typeof typ !== 'string') return;
    if (Object.hasOwn(offen, typ) || Object.hasOwn(eigene, typ)) {
      if (p.wartend > 10) return; p.wartend++; const w = wert && typeof wert === 'object' ? wert as W : {};
      p.kette = p.kette.then(() => kontoAnfrage(p, typ, w, typeof nr === 'number' ? nr : 0)).finally(() => { p.wartend--; }); return;
    }
    if (!p.konto) return;
    if (typ === 'spiel') { if (p.spiel) verlasse(p); betrete(p, wert); return; }
    if (typ === 'verlassen') { verlasse(p); return; }
    const s = p.spiel; if (!s) return;
    if (typ === 'leidis') { if (wert && typeof wert === 'object') sende(p, { typ: 'antwort', nr, ...s.leidis(wert as W) }); else p.leidis = ''; sendeLeidis(s); return; }
    if (typ === 'sprachpaketLaden') { void sprache.lade(); return; }
    if (typ === 'ton') { const w = typeof wert === 'number' ? s.funk.wort(wert) : null; if (w) void sprache.sprich(w.sprich!, w.stimme!.nr, w.stimme!.tempo / w.stimme!.hoehe).then(t => sende(p, { typ: 'ton', nr: wert, ...t })); return; }
    if (typ === 'ris') { if (wert && typeof wert === 'object') sende(p, { typ: 'antwort', nr, ...s.ris(wert as W) }); else p.ris ??= ''; sendeRis(s); return; }
    if (typ === 'stellwerk') { if (typeof wert === 'string') wechsle(p.konto.id, s, wert); } else s.handle(typ, wert);
    verteile(s);
  });
});

let vorher = performance.now();
setInterval(() => { const t = performance.now(), d = Math.min(1, (t - vorher) / 1000); vorher = t; for (const s of spiele.values()) s.laufe(d); }, 50);
setInterval(() => { for (const s of spiele.values()) { if (s.neuerTag) { s.neuerTag = false; for (const p of plaetze) if (p.spiel === s) sende(p, s.aufbau()); } const l = s.lage(sprache.lage); for (const p of plaetze) if (p.spiel === s && p.ws.bufferedAmount < 1e6) sende(p, l); } }, 250);
setInterval(() => { for (const s of spiele.values()) sendeLeidis(s); }, 1000);
const alles = () => { for (const [id, s] of spiele) sichere(id, s); };
setInterval(() => { for (const s of spiele.values()) sendeRis(s); }, 1000);
setInterval(() => { alles(); pruefeSitzungen(); }, 5000); setInterval(() => konten.aufraeumen(), 600_000);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { alles(); sprache.ende(); process.exit(0); });
// Vom Programm gestartet: mit dem Programm enden.
if (process.argv.includes('--mit-programm')) process.stdin.on('end', () => { alles(); sprache.ende(); process.exit(0); }).resume();
http.listen(port, '127.0.0.1', () => console.log(`Stellbezirk: http://127.0.0.1:${port}${test ? ' (Testbetrieb, keine Mails)' : ''}`));
