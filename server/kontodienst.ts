// Zentraler Kontodienst. Läuft dauerhaft auf einem Server hinter einem Webserver mit https (siehe betrieb/).
import { createServer, type IncomingMessage } from 'node:http';
import { chmodSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { Anbieterdienst, anbieterAus } from './anbieter.ts';
import { VERSION } from './katalog.ts';
import { Konten } from './konten.ts';
import { versand } from './post.ts';
import { LokaleQuelle, type W } from './quelle.ts';
import { BEDINGUNGEN, datenschutz } from '../oberflaeche/recht.ts';

const e = process.env, muss = (n: string) => { const x = e[n]; if (!x) { console.error(`${n} fehlt, siehe betrieb/LIESMICH.md`); process.exit(1); } return x; };
const adresse = muss('ADRESSE').replace(/\/$/, ''), betreiber = muss('BETREIBER'), hauptadmin = muss('HAUPTADMIN_SHA256'); muss('SMTP_URL'); muss('SMTP_ABSENDER'); // Ohne Mailversand startet der Dienst nicht, damit nie ein Code im Netz angezeigt wird.
const ordner = resolve(e.DATEN ?? 'daten'), sicherungen = resolve(ordner, 'sicherungen'), datei = resolve(ordner, 'konten.sqlite'), port = Number(e.PORT ?? 8081); mkdirSync(sicherungen, { recursive: true, mode: 0o700 });
const konten = new Konten(datei, { test: false, hauptadmin }), anbieter = new Anbieterdienst(anbieterAus(e), adresse), quelle = new LokaleQuelle(konten, versand(), anbieter); chmodSync(datei, 0o600);

/** Jeden Tag eine Sicherung, 14 bleiben liegen. */
function sichere() { const d = new Date().toISOString().slice(0, 10), alle = readdirSync(sicherungen).filter(f => /^\d{4}-\d\d-\d\d\.sqlite$/.test(f)).sort(); if (alle.includes(d + '.sqlite')) return; konten.db.prepare('vacuum into ?').run(resolve(sicherungen, d + '.sqlite')); for (const f of alle.slice(0, -13)) rmSync(resolve(sicherungen, f)); }
sichere(); setInterval(() => { try { sichere(); konten.aufraeumen(); } catch (x) { console.error('Sicherung:', (x as Error).message); } }, 600_000);

// Hinter dem eigenen Webserver steht die echte Adresse des Spielers als letzter Eintrag in X-Forwarded-For.
const ipVon = (q: IncomingMessage) => (e.HINTER_PROXY === '1' ? String(q.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim() : '') || q.socket.remoteAddress || '';
let zaehler = new Map<string, number>(); setInterval(() => { zaehler = new Map(); }, 60_000);
const zuviel = (ip: string) => { const n = (zaehler.get(ip) ?? 0) + 1; zaehler.set(ip, n); return n > 240; };

const html = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const seite = (titel: string, absaetze: string[]) => `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${titel} – Stellbezirk</title><style>body{background:#12181e;color:#dde4ea;font:17px/1.6 "Segoe UI",system-ui,sans-serif;max-width:65ch;margin:0 auto;padding:40px 24px}a{color:#9cc8f0;margin-right:20px}p{white-space:pre-line}nav{margin-top:40px}</style><h1>${titel}</h1>${absaetze.map(a => `<p>${html(a)}</p>`).join('')}<nav><a href="/">Start</a><a href="/nutzungsbedingungen">Nutzungsbedingungen</a><a href="/datenschutz">Datenschutz</a><a href="/impressum">Impressum</a></nav></html>`;
const impressum = betreiber.replace(/\\n/g, '\n'), seiten: Record<string, string> = { '/': seite('Stellbezirk', ['Simulation elektronischer Stellwerke. Dein Konto verwaltest du im Programm.']), '/nutzungsbedingungen': seite('Nutzungsbedingungen', BEDINGUNGEN), '/datenschutz': seite('Datenschutz', [...datenschutz('zentral'), 'Verantwortlich:\n' + impressum]), '/impressum': seite('Impressum', [impressum]) };
const SCHUTZ = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" };

async function inhalt(q: IncomingMessage): Promise<W | null> { const t: Buffer[] = []; let n = 0; for await (const d of q) { n += (d as Buffer).length; if (n > 8192) return null; t.push(d as Buffer); } try { const x: unknown = JSON.parse(Buffer.concat(t).toString()); return x && typeof x === 'object' ? x as W : null; } catch { return null; } }
const http = createServer(async (q, a) => {
  const sende = (n: number, x: object) => { a.writeHead(n, { ...SCHUTZ, 'content-type': 'application/json' }).end(JSON.stringify(x)); };
  try {
    const u = new URL(q.url ?? '/', 'http://x'), ip = ipVon(q); if (zuviel(ip)) { sende(429, {}); return; }
    if (q.method === 'POST' && u.pathname === '/api/frage') {
      const w = await inhalt(q); if (!w || typeof w.typ !== 'string') { sende(400, {}); return; }
      const sitzung = /^Bearer ([\w-]{20,100})$/.exec(q.headers.authorization ?? '')?.[1] ?? ''; sende(200, await quelle.frage(w.typ, w.wert && typeof w.wert === 'object' ? w.wert as W : {}, sitzung, ip)); return;
    }
    if (q.method !== 'GET') { sende(405, {}); return; }
    if (u.pathname === '/api/stand') { sende(200, { version: VERSION, anbieter: anbieter.namen() }); return; }
    const r = /^\/rueckkehr\/([a-z]+)$/.exec(u.pathname); if (r) { const heim = await anbieter.rueckkehr(r[1]!, u.searchParams); if (heim) a.writeHead(303, { ...SCHUTZ, location: heim }).end(); else a.writeHead(400, { ...SCHUTZ, 'content-type': 'text/html; charset=utf-8' }).end(seite('Abgelaufen', ['Bitte beginne die Anmeldung im Programm noch einmal.'])); return; }
    const s = seiten[u.pathname]; if (s) a.writeHead(200, { ...SCHUTZ, 'content-type': 'text/html; charset=utf-8' }).end(s); else sende(404, {});
  } catch (x) { console.error(q.url?.split('?')[0], (x as Error).message); if (!a.headersSent) sende(500, {}); else a.end(); }
});
http.requestTimeout = 15_000; http.headersTimeout = 10_000;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { http.close(); konten.db.close(); process.exit(0); });
http.listen(port, e.LAUSCHE ?? '127.0.0.1', () => console.log(`Kontodienst: Port ${port}, ${adresse}, Anbieter: ${anbieter.namen().join(', ') || 'keine'}`));
