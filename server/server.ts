// Spielserver mit Anmeldung. Hört nur auf diesen Rechner.
import { createServer } from 'node:http';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { randomBytes } from 'node:crypto';
import { Konten, type KontoId } from './konten.ts';
import { versand } from './post.ts';
import { Base44, type Base44Zugang } from './base44.ts';
import { Fern } from './fern.ts';
import { KATALOG, VERSION } from './katalog.ts';
import { ENTWURF, Werkstatt, darfErstellen } from './werkstatt.ts';
import { KONTOFRAGEN, LokaleQuelle, nein, txt, type Antwort, type Ich, type Quelle, type W } from './quelle.ts';
import { oeffneBrowser } from './browser.ts';
import { Spiel } from './spiel.ts';
import { Sprachpaket } from './sprachpaket.ts';

const wurzel = fileURLToPath(new URL('..', import.meta.url)), port = Number(process.env.PORT ?? 8080);
const ordner = process.env.SPIELSTAND ?? resolve(wurzel, 'spielstand'); mkdirSync(ordner, { recursive: true });
/** Prüfsumme der Adresse des Hauptadministrators. Die Adresse selbst steht nicht im Programm. */
const HAUPTADMIN = process.env.HAUPTADMIN_SHA256 ?? '4115a679497415f6adac8d3a9984236f4bba311cfe1f7d95ba2638b958d8671b';
const start = Date.now();
/** Mit `dienst.json` neben dem Programm liegen die Konten zentral, bei Base44 oder beim eigenen Kontodienst, sonst im Testbetrieb auf diesem Rechner. */
const dienstDatei = resolve(wurzel, 'dienst.json'), dienst = (process.env.DIENST ? JSON.parse(process.env.DIENST) : existsSync(dienstDatei) ? JSON.parse(readFileSync(dienstDatei, 'utf8')) : null) as { adresse: string } | { base44: Base44Zugang } | null;
function lokal(): Quelle { const post = versand(), datei = resolve(ordner, 'konten.sqlite'), k = new Konten(datei, { test: !post, hauptadmin: HAUPTADMIN }); try { chmodSync(datei, 0o600); } catch { /* Windows schützt über den Benutzerordner */ } setInterval(() => k.aufraeumen(), 600_000); return new LokaleQuelle(k, post); }
const quelle: Quelle = !dienst ? lokal() : 'base44' in dienst ? new Base44(dienst.base44, ordner) : new Fern(dienst.adresse, ordner); if (quelle instanceof Fern) { await quelle.holeStand(); setInterval(() => void quelle.holeStand(), 600_000); }

const sprache = new Sprachpaket(process.env.SPRACHPAKET ?? resolve(ordner, 'sprachpaket'));
const dist = resolve(wurzel, 'dist'), arten: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const erlaubt = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const http = createServer((q, a) => {
  if (!erlaubt.has(q.headers.host ?? '')) { a.writeHead(403).end(); return; }
  if (q.url?.startsWith('/angemeldet')) { rueckkehr(new URL(q.url, 'http://x').searchParams); a.writeHead(303, { location: '/fertig.html', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' }).end(); return; }
  let pfad: string; try { pfad = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname); } catch { a.writeHead(400).end(); return; }
  const f = resolve(dist, '.' + (pfad === '/' ? '/index.html' : pfad));
  if (!f.startsWith(dist + sep) || !existsSync(f) || !arten[extname(f)]) { a.writeHead(404).end(); return; }
  a.writeHead(200, { 'content-type': arten[extname(f)]!, 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:${port} ws://localhost:${port}; frame-ancestors 'none'` }).end(readFileSync(f));
});
// Fremde Webseiten dürfen den lokalen Server nicht bedienen.
const herkunft = (o: string | undefined) => !o || o === 'tauri://localhost' || o === 'http://tauri.localhost' || [...erlaubt].some(e => o === 'http://' + e);
const wss = new WebSocketServer({ server: http, path: '/spiel', maxPayload: 1_000_000, verifyClient: (i: { origin?: string; req: { headers: { host?: string } } }) => herkunft(i.origin) && erlaubt.has(i.req.headers.host ?? '') });

interface Platz { ws: WebSocket; ip: string; sitzung: string; ich: Ich | null; spiel: Spiel | null; wartend: number; kette: Promise<void>; ris: string | null; leidis?: string }
const plaetze = new Set<Platz>(), spiele = new Map<KontoId, Spiel>();
const sende = (p: Platz, x: object | string) => { if (p.ws.readyState === WebSocket.OPEN) p.ws.send(typeof x === 'string' ? x : JSON.stringify(x)); };
const eigenerOrdner = (id: KontoId) => resolve(ordner, dienst ? 'spieler' : 'konten', String(id).replace(/[^\w-]/g, '_'));
const istEntwurf = (id: string) => id.startsWith(ENTWURF);
/** Eigene Entwürfe darf jeder Ersteller probespielen. Fremde liegen nicht in seinem Ordner. */
const darf = (i: Ich, stellwerk: string) => istEntwurf(stellwerk) ? darfErstellen(i.konto.rolle) : i.stellwerke.some(s => s.id === stellwerk && s.meins);
/** Liegt nicht im Programm und muss vor dem Öffnen geholt oder errechnet werden. */
const holen = (i: Ich, stellwerk: string) => istEntwurf(stellwerk) || !!i.stellwerke.find(s => s.id === stellwerk)?.geladen;
/** Probespielen zählt nicht zur Spielzeit. */
const zaehle = (p: Platz, stellwerk: string, sekunden: number, zuege: number) => { if (!istEntwurf(stellwerk)) quelle.zaehle(p.ich!.konto, p.sitzung, stellwerk, sekunden, zuege); };
const aufbau = (p: Platz, s: Spiel) => s.aufbau([...p.ich!.stellwerke.filter(x => x.meins), ...(istEntwurf(s.paket.id) ? [{ id: s.paket.id, name: `Entwurf ${s.paket.name}` }] : [])].map(x => ({ id: x.id, name: x.name })));
const zuletzt = (i: Ich) => [i.nutzung[0]?.stellwerk, process.env.STELLWERK, 'rottenburg', ...KATALOG.map(s => s.id)].find(s => s && darf(i, s));
const GESPERRT = { typ: 'gesperrt', text: 'Dieses Stellwerk ist für dein Konto noch nicht freigeschaltet.' };

/** Holt ein Stellwerk, das nicht im Programm liegt, für dieses Konto. Ohne Berechtigung gibt es der Dienst nicht heraus. */
const geladen = new Map<string, string>();
async function bereit(p: Platz, id: string | undefined): Promise<boolean> {
  if (p.ich && id && istEntwurf(id) && darf(p.ich, id)) { const e = new Werkstatt(eigenerOrdner(p.ich.konto.id)).probe(id.slice(ENTWURF.length)); if ('paket' in e) { geladen.set(id, e.paket); return true; } sende(p, { typ: 'gesperrt', text: `Der Entwurf lässt sich noch nicht spielen. ${e.fehler}` }); return false; }
  if (!p.ich || !id || !darf(p.ich, id) || existsSync(resolve(wurzel, `stellwerke/${id}.json`))) return true;
  const d = await quelle.datei?.(p.sitzung, p.ich.konto, id).catch(() => null); if (d) { geladen.set(id, d); return true; }
  sende(p, { typ: 'gesperrt', text: 'Das Stellwerk konnte nicht geladen werden. Bitte prüfe deine Internetverbindung und versuche es noch einmal.' }); return false;
}

/** Das RIS-Bild geht nur an Fenster, die es angefordert haben, und nur nach einer Änderung. */
function sendeRis(s: Spiel) { const offen = [...plaetze].filter(p => p.spiel === s && p.ris !== null); if (!offen.length) return; const l = s.risLage(); for (const p of offen) if (p.ris !== l && p.ws.bufferedAmount < 1e6) { p.ris = l; sende(p, l); } }
function buche(p: Platz, s: Spiel) { if (p.ich && (s.sekunden >= 1 || s.gefahren)) { zaehle(p, s.paket.id, s.sekunden, s.gefahren); s.sekunden = s.gefahren = 0; } }
function sichere(p: Platz, s: Spiel) { s.speichere(); buche(p, s); }
function betrete(p: Platz, wunsch: unknown) {
  const i = p.ich!, id = i.konto.id, ziel = typeof wunsch === 'string' ? wunsch : undefined, erstes = ziel ?? zuletzt(i); let s = spiele.get(id);
  if (ziel !== undefined ? !darf(i, ziel) : !s && !erstes) { sende(p, GESPERRT); return; }
  if (!s) {
    const eigen = eigenerOrdner(id); mkdirSync(eigen, { recursive: true });
    // Spielstände aus der Zeit vor der Anmeldung gehen an das erste Konto auf diesem Rechner.
    for (const { id: x } of KATALOG) { const alt = resolve(ordner, x + '.json'), neu = resolve(eigen, x + '.json'); if (existsSync(alt) && !existsSync(neu)) renameSync(alt, neu); }
    s = new Spiel(wurzel, eigen, erstes!, undefined, geladen); spiele.set(id, s);
  }
  p.spiel = s; if (ziel) wechsle(p, s, ziel); zaehle(p, s.paket.id, 0, 0); sende(p, aufbau(p, s)); sende(p, s.lage(sprache.lage));
}
function wechsle(p: Platz, s: Spiel, wunsch: string) {
  // Ein geänderter Entwurf wird neu geöffnet, auch wenn er noch in einem anderen Fenster läuft.
  if (wunsch === s.paket.id && !(istEntwurf(wunsch) && JSON.parse(geladen.get(wunsch)!).version !== s.paket.version)) return; if (!darf(p.ich!, wunsch)) { sende(p, GESPERRT); return; }
  sichere(p, s); s.oeffne(wunsch); zaehle(p, wunsch, 0, 0); for (const q of plaetze) if (q.spiel === s) sende(q, aufbau(q, s));
}
/** Ohne Fenster ruht die Simulation, der Stand ist gespeichert. */
function verlasse(p: Platz) { const s = p.spiel, id = p.ich?.konto.id; p.spiel = null; if (s && id !== undefined && spiele.get(id) === s && ![...plaetze].some(q => q.spiel === s)) { sichere(p, s); spiele.delete(id); } }
function wirfRaus(p: Platz) { verlasse(p); p.ich = null; p.sitzung = ''; sende(p, { typ: 'abgemeldet' }); }
/** Trennt alle Fenster, deren Sitzung nicht mehr gilt, und übernimmt neue Rechte. */
async function pruefeSitzungen() {
  for (const sitzung of new Set([...plaetze].filter(p => p.ich).map(p => p.sitzung))) { const i = await quelle.pruefe(sitzung); if (i === undefined) continue; for (const p of plaetze) if (p.ich && p.sitzung === sitzung) { if (i) p.ich = i; else wirfRaus(p); } }
}

/** Die Zuglaufdaten für LeiDis gehen nur an Fenster, die sie angefordert haben, und nur nach einer Änderung. */
function sendeLeidis(s: Spiel) { const an = [...plaetze].filter(p => p.spiel === s && p.leidis !== undefined); if (!an.length) return; const l = s.leidisLage(); for (const p of an) if (p.leidis !== l && p.ws.bufferedAmount < 1e6) { p.leidis = l; sende(p, l); } }
const verteile = (s: Spiel) => { const l = s.lage(sprache.lage); for (const x of plaetze) if (x.spiel === s) sende(x, l); };
const amServer = (i: Ich) => ({ ...i, server: { seit: start, version: VERSION, spieler: spiele.size } });
function willkommen(p: Platz, r: Antwort): W { if (!r.ok || !r.sitzung || !r.konto) return r; p.sitzung = r.sitzung; p.ich = { konto: r.konto, nutzung: r.nutzung, stellwerke: r.stellwerke, verkauf: r.verkauf } as Ich; return { ...r, ...amServer(p.ich) }; }

/** Anmeldung über einen Anbieter: Der Browser kommt auf diesen Rechner zurück. Nur wer hier begonnen hat, kennt Zustand und Geheimnis. */
const unterwegs = new Map<string, { p: Platz; geheim: string; w: W; bis: number }>();
async function anbieterBeginn(p: Platz, w: W): Promise<W> {
  if (!quelle.anbieterBeginn) return nein('Dieser Weg ist nicht eingerichtet.'); const zustand = randomBytes(32).toString('base64url'), { geheim, ...a } = await quelle.anbieterBeginn(txt(w, 'anbieter'), zustand, port); if (!a.ok || !a.url || !geheim) return a;
  for (const [z, u] of unterwegs) if (u.p === p || u.bis < Date.now()) unterwegs.delete(z); unterwegs.set(zustand, { p, geheim, w: { bleiben: w.bleiben === true, verbinden: w.verbinden === true }, bis: Date.now() + 600_000 }); oeffneBrowser(a.url); return a;
}
function rueckkehr(x: URLSearchParams) {
  const zustand = x.get('zustand') ?? '', u = unterwegs.get(zustand); if (!quelle.anbieterAbschluss || !u || u.bis < Date.now()) return; unterwegs.delete(zustand); const { p } = u;
  void quelle.anbieterAbschluss(x, u.geheim, u.w, p.sitzung).then(r => sende(p, { typ: 'anbieter', ...willkommen(p, r) }));
}

async function kontoAnfrage(p: Platz, typ: string, w: W, nr: unknown) {
  let r: W; const id = p.ich?.konto.id;
  try {
    if (typ === 'anbieterBeginn') r = await anbieterBeginn(p, w);
    else {
      const a = await quelle.frage(typ, w, p.sitzung, p.ip); r = willkommen(p, a); if (typ === 'kaufen' && a.ok && typeof a.url === 'string') oeffneBrowser(a.url);
      if (typ === 'ich' && a.ok && a.konto) { p.ich = { konto: a.konto, nutzung: a.nutzung, stellwerke: a.stellwerke, verkauf: a.verkauf } as Ich; r = { ...a, ...amServer(p.ich) }; }
      // Nach dem Löschen darf der laufende Spielstand nicht noch einmal geschrieben werden.
      if (a.geloescht && id !== undefined) { spiele.delete(id); for (const q of plaetze) if (q.ich?.konto.id === id) q.spiel = null; rmSync(eigenerOrdner(id), { recursive: true, force: true }); }
      if (a.abgemeldet && id !== undefined) { const sitzung = p.sitzung; sende(p, { typ: 'antwort', nr, ...r }); for (const q of plaetze) if (q.ich?.konto.id === id && (typ !== 'abmelden' || q.sitzung === sitzung)) wirfRaus(q); return; }
    }
  } catch (e) { console.error(typ, (e as Error).message); r = nein('Das hat nicht geklappt. Bitte versuche es noch einmal.'); }
  sende(p, { typ: 'antwort', nr, ...r }); await pruefeSitzungen();
}

wss.on('connection', (ws, q) => {
  const p: Platz = { ws, ip: q.socket.remoteAddress ?? '', sitzung: '', ich: null, spiel: null, wartend: 0, kette: Promise.resolve(), ris: null }; plaetze.add(p);
  ws.on('error', () => ws.terminate()); ws.on('close', () => { plaetze.delete(p); verlasse(p); });
  sende(p, { typ: 'hallo', stand: quelle.stand });
  ws.on('message', (roh, binaer) => {
    // Binär kommt nur Gesprochenes: 16 kHz, 16 Bit, ein Kanal, höchstens 30 Sekunden. Es wird nicht gespeichert.
    if (binaer) { const d = roh as Buffer, s = p.spiel; if (s?.funk.aktiv && p.wartend < 3 && d.length > 3200) { p.wartend++; const g = s.funk.z.gespraech!.nr, pcm = new Int16Array(d.buffer.slice(d.byteOffset, d.byteOffset + (d.length & ~1))); void sprache.hoere(pcm).then(t => { p.wartend--; if (t && s.funk.z.gespraech?.nr === g) { s.funk.sage(t); verteile(s); } else sende(p, { typ: 'nichtGehoert' }); }); } return; }
    if ((roh as Buffer).length > (darfErstellen(p.ich?.konto.rolle) ? 1_000_000 : 16_384)) return;
    let m: unknown; try { m = JSON.parse(roh.toString()); } catch { return; } if (!m || typeof m !== 'object') return;
    const { typ, wert, nr } = m as { typ?: unknown; wert?: unknown; nr?: unknown }; if (typeof typ !== 'string') return;
    if (KONTOFRAGEN.has(typ) || typ === 'anbieterBeginn') {
      if (p.wartend > 10) return; p.wartend++; const w = wert && typeof wert === 'object' ? wert as W : {};
      p.kette = p.kette.then(() => kontoAnfrage(p, typ, w, typeof nr === 'number' ? nr : 0)).finally(() => { p.wartend--; }); return;
    }
    if (!p.ich) return;
    if (typ === 'spiel') { if (p.spiel) verlasse(p); const ziel = typeof wert === 'string' ? wert : spiele.has(p.ich.konto.id) ? undefined : zuletzt(p.ich); if (!ziel || !holen(p.ich, ziel)) { betrete(p, wert); return; } p.kette = p.kette.then(async () => { if (await bereit(p, ziel) && p.ich && !p.spiel) betrete(p, ziel); }); return; }
    if (typ === 'werkstatt') { let r: W = nein('Dafür fehlt dir die Berechtigung.'); if (darfErstellen(p.ich.konto.rolle) && wert && typeof wert === 'object') try { r = new Werkstatt(eigenerOrdner(p.ich.konto.id)).frage(wert as W); } catch (e) { console.error('Werkstatt:', (e as Error).message); r = nein('Der Entwurf ließ sich nicht speichern oder lesen.'); } sende(p, { typ: 'antwort', nr, ...r }); return; }
    if (typ === 'verlassen') { verlasse(p); return; }
    const s = p.spiel; if (!s) return;
    if (typ === 'leidis') { if (wert && typeof wert === 'object') sende(p, { typ: 'antwort', nr, ...s.leidis(wert as W) }); else p.leidis = ''; sendeLeidis(s); return; }
    if (typ === 'sprachpaketLaden') { void sprache.lade(); return; }
    if (typ === 'ton') { const w = typeof wert === 'number' ? s.funk.wort(wert) : null; if (w) void sprache.sprich(w.sprich!, w.stimme!.nr, w.stimme!.tempo / w.stimme!.hoehe).then(t => sende(p, { typ: 'ton', nr: wert, ...t })); return; }
    if (typ === 'ris') { if (wert && typeof wert === 'object') sende(p, { typ: 'antwort', nr, ...s.ris(wert as W) }); else p.ris ??= ''; sendeRis(s); return; }
    if (typ === 'stellwerk') { if (typeof wert === 'string' && holen(p.ich, wert)) { p.kette = p.kette.then(async () => { if (await bereit(p, wert) && p.ich && p.spiel === s) wechsle(p, s, wert); }); return; } if (typeof wert === 'string') wechsle(p, s, wert); } else s.handle(typ, wert);
    verteile(s);
  });
});

let vorher = performance.now();
setInterval(() => { const t = performance.now(), d = Math.min(1, (t - vorher) / 1000); vorher = t; for (const s of spiele.values()) s.laufe(d); }, 50);
setInterval(() => { for (const s of spiele.values()) { if (s.neuerTag) { s.neuerTag = false; for (const p of plaetze) if (p.spiel === s) sende(p, aufbau(p, s)); } const l = s.lage(sprache.lage); for (const p of plaetze) if (p.spiel === s && p.ws.bufferedAmount < 1e6) sende(p, l); } }, 250);
setInterval(() => { for (const s of spiele.values()) sendeLeidis(s); }, 1000);
const alles = () => { for (const s of spiele.values()) { const p = [...plaetze].find(q => q.spiel === s); if (p) sichere(p, s); else s.speichere(); } };
const schluss = async () => { alles(); sprache.ende(); await quelle.ende(); process.exit(0); };
setInterval(() => { for (const s of spiele.values()) sendeRis(s); }, 1000);
setInterval(() => { alles(); void pruefeSitzungen(); }, 5000);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => void schluss());
// Vom Programm gestartet: mit dem Programm enden.
if (process.argv.includes('--mit-programm')) process.stdin.on('end', () => void schluss()).resume();
http.listen(port, '127.0.0.1', () => console.log(`Stellbezirk: http://127.0.0.1:${port}${quelle.stand.art === 'test' ? ' (Testbetrieb, keine Mails)' : ''}`));
