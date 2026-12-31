// Lokaler Spielserver. Ohne Anmeldung, daher nur auf diesem Rechner erreichbar.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { Kern, TAKTE_JE_SEKUNDE } from '../kern/kern.ts';
import { Bedienplatz } from '../kern/bedienplatz.ts';
import type { Bauartprofil, FahrplanEintrag, Stellwerkspaket, StreckenDaten } from '../kern/typen.ts';

const wurzel = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
const ordner = process.env.SPIELSTAND ?? resolve(wurzel, 'spielstand');
let datei = '';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const auswahl: { id: string; name: string }[] = [{ id: 'rottenburg', name: 'Rottenburg (Neckar)' }, { id: 'lindental', name: 'Lindental (Testbahnhof)' }];
let paket: Stellwerkspaket, profil: Bauartprofil, kern: Kern, platz: Bedienplatz;
mkdirSync(ordner, { recursive: true });
const lade = (): Kern => {
  if (!existsSync(datei)) return new Kern(paket, profil);
  // Ein Spielstand einer älteren Stellwerksversion wird aufgehoben, aber nicht geladen.
  try { return new Kern(paket, profil, json(datei)); } catch (e) { console.error('Spielstand nicht geladen:', (e as Error).message); renameSync(datei, `${datei}.alt-${Date.now()}`); return new Kern(paket, profil); }
};
let tempo = 1, pause = false;
const oeffne = (id: string) => { paket = json(resolve(wurzel, `stellwerke/${id}.json`)); profil = json(resolve(wurzel, `profile/${paket.bauart}.json`)); datei = resolve(ordner, id + '.json'); kern = lade(); platz = new Bedienplatz(kern); tempo = 1; pause = false; };
oeffne(auswahl.some(x => x.id === process.env.STELLWERK) ? process.env.STELLWERK! : 'rottenburg');

const speichere = () => { writeFileSync(datei + '.neu', JSON.stringify(kern.z)); renameSync(datei + '.neu', datei); };

const dist = resolve(wurzel, 'dist');
const arten: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const erlaubt = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const http = createServer((q, a) => {
  if (!erlaubt.has(q.headers.host ?? '')) { a.writeHead(403).end(); return; }
  let pfad: string; try { pfad = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname); } catch { a.writeHead(400).end(); return; }
  const f = resolve(dist, '.' + (pfad === '/' ? '/index.html' : pfad));
  if (!f.startsWith(dist + sep) || !existsSync(f) || !arten[extname(f)]) { a.writeHead(404).end(); return; }
  a.writeHead(200, { 'content-type': arten[extname(f)]!, 'x-content-type-options': 'nosniff' }).end(readFileSync(f));
});
// Fremde Webseiten dürfen den lokalen Server nicht bedienen.
const herkunft = (o: string | undefined) => !o || o === 'tauri://localhost' || o === 'http://tauri.localhost' || [...erlaubt].some(e => o === 'http://' + e);
const wss = new WebSocketServer({ server: http, path: '/spiel', maxPayload: 4096, verifyClient: (i: { origin?: string; req: { headers: { host?: string } } }) => herkunft(i.origin) && erlaubt.has(i.req.headers.host ?? '') });

const lage = () => {
  const alle = [...Object.keys(kern.z.abschnitte)];
  return JSON.stringify({
    typ: 'lage', zeit: kern.zeit, tempo, pause,
    abschnitte: Object.fromEntries(alle.map(id => [id, { belegt: kern.belegt(id), weg: kern.beansprucht(id), verschluss: kern.verschluss(id), befahrsperre: kern.befahrGesperrt(id), merk: kern.z.merkhinweise[id] ?? [] }])),
    weichen: kern.z.weichen, signale: kern.z.signale, strecken: kern.z.strecken,
    fahrstrassen: kern.z.fahrstrassen.map(f => ({ ...f, start: kern.daten(f.id).start, ziel: kern.daten(f.id).ziel, strecke: kern.daten(f.id).strecke ?? null, art: kern.daten(f.id).art })),
    lkGesperrt: kern.z.lkGesperrt, lkBahnhof: kern.z.lkBahnhof ?? [], bue: kern.z.bue,
    zuege: [
      ...kern.z.zuege.map(z => ({ nr: z.nr, ort: z.spur.at(-1), halt: z.steht, angeboten: false })),
      ...paket.fahrplan.filter((x: FahrplanEintrag) => kern.z.offen.includes(x.nr) && x.einbruch - kern.zeit < 120).map((x: FahrplanEintrag) => ({ nr: x.nr, ort: paket.strecken.find((t: StreckenDaten) => t.id === x.von)!.abschnitt, halt: false, angeboten: true })),
    ],
    meldungen: kern.z.meldungen.slice(-60), zaehlwerk: kern.z.zaehlwerk,
    platz: { eingabe: platz.eingabe, kf: platz.kf, antwort: platz.antwort },
  });
};
const sendeAllen = () => { const l = lage(); for (const c of wss.clients) if (c.readyState === WebSocket.OPEN && c.bufferedAmount < 1e6) c.send(l); };

const handlungen: Record<string, (wert: unknown) => void> = {
  eingabe: w => { if (typeof w === 'string') platz.setze(w); },
  verarbeiten: () => platz.verarbeiten(), kf1: () => platz.kf1(), kf2: () => platz.kf2(),
  ruecknehmen: () => platz.ruecknehmen(), abbrechen: () => platz.abbrechen(), quittieren: () => kern.quittieren(),
  tempo: w => { if (w === 1 || w === 2 || w === 4 || w === 8) tempo = w; }, pause: w => { pause = w === true; },
  stellwerk: w => { if (typeof w !== 'string' || w === paket.id || !auswahl.some(x => x.id === w)) return; speichere(); oeffne(w); for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.send(aufbau()); },
};
const aufbau = () => JSON.stringify({ typ: 'aufbau', paket: { name: paket.name, bezirk: paket.bezirk, ansichten: paket.ansichten, signale: paket.signale, strecken: paket.strecken, halttafeln: paket.halttafeln, fahrplan: paket.fahrplan, bahnuebergaenge: paket.bahnuebergaenge ?? [], bahnhoefe: paket.bahnhoefe ?? [], quelle: paket.quelle ?? '', fahrstrassen: paket.fahrstrassen.map(f => ({ id: f.id, fahrweg: f.fahrweg, durchrutschweg: f.durchrutschweg })), stellwerk: paket.id }, profil, auswahl });
wss.on('connection', c => {
  c.on('error', () => c.terminate());
  c.send(aufbau());
  c.send(lage());
  c.on('message', roh => {
    let m: unknown; try { m = JSON.parse(roh.toString()); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const { typ, wert } = m as { typ?: unknown; wert?: unknown };
    if (typeof typ !== 'string' || !Object.hasOwn(handlungen, typ)) return;
    handlungen[typ]!(wert); if (typ === 'kf2' || typ === 'verarbeiten') speichere(); sendeAllen();
  });
});

let zuletzt = performance.now(), rest = 0;
setInterval(() => {
  const jetzt = performance.now(); rest += pause ? 0 : Math.min(1, (jetzt - zuletzt) / 1000) * tempo * TAKTE_JE_SEKUNDE; zuletzt = jetzt;
  while (rest >= 1) { kern.takt(); rest--; }
}, 50);
setInterval(sendeAllen, 250);
setInterval(speichere, 5000);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { speichere(); process.exit(0); });
// Vom Programm gestartet: mit dem Programm enden.
if (process.argv.includes('--mit-programm')) process.stdin.on('end', () => { speichere(); process.exit(0); }).resume();
http.listen(port, '127.0.0.1', () => console.log(`Stellwerk ${paket.name}: http://127.0.0.1:${port}`));
