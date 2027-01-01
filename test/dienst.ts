// Startet den echten Kontodienst mit einem nachgestellten Postfach. Google wird durch einen Zwischenschritt beim Abruf des Tokens ersetzt.
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createHttp } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { streu } from '../server/konten.ts';
type M = Record<string, any>;
export const PW = 'Weiche-19-Eyach';
export async function dienst(t: TestContext, mehr: Record<string, string> = {}) {
  const ordner = mkdtempSync(join(tmpdir(), 'dienst-')); let briefe = '', ausweis: M = {};
  const smtp = createServer(c => { let inhalt = false; c.on('error', () => {}); c.write('220 x\r\n'); c.on('data', d => { const x = d.toString(); if (inhalt) { briefe += x; if (briefe.endsWith('\r\n.\r\n')) { inhalt = false; c.write('250 ok\r\n'); } return; } if (/^DATA/i.test(x)) { inhalt = true; c.write('354 los\r\n'); } else if (/^QUIT/i.test(x)) c.end('221 ende\r\n'); else c.write('250 ok\r\n'); }); });
  const google = createHttp((_, a) => { a.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(ausweis)).toString('base64url')}.x` })); });
  for (const s of [smtp, google]) await new Promise<void>(g => s.listen(0, '127.0.0.1', g)); const portVon = (s: { address(): unknown }) => (s.address() as AddressInfo).port;
  const frei = createServer(); await new Promise<void>(g => frei.listen(0, '127.0.0.1', g)); const port = portVon(frei); await new Promise(g => frei.close(g)); const adresse = `http://127.0.0.1:${port}`, vorlauf = join(ordner, 'vorlauf.mjs');
  writeFileSync(vorlauf, `const f = globalThis.fetch; globalThis.fetch = (u, o) => f(String(u) === 'https://oauth2.googleapis.com/token' ? 'http://127.0.0.1:${portVon(google)}/' : u, o);`);
  const los = async () => { const p = spawn(process.execPath, ['--no-warnings', '--import', `file://${vorlauf}`, 'server/kontodienst.ts'], { env: { ...process.env, PORT: String(port), ADRESSE: adresse, DATEN: join(ordner, 'daten'), BETREIBER: 'Test <b>GmbH</b>\\nTestweg 1', HAUPTADMIN_SHA256: streu('chef@beispiel.test'), SMTP_URL: `smtp://127.0.0.1:${portVon(smtp)}`, SMTP_ABSENDER: 'code@beispiel.test', GOOGLE_ID: 'gid', GOOGLE_GEHEIM: 'geheim', DISCORD_ID: '', MICROSOFT_ID: '', ...mehr }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(g => p.stdout.once('data', g)); return p; };
  let p = await los(); const halt = () => new Promise(g => { if (p.exitCode !== null || p.signalCode) return g(0); p.once('exit', g); p.kill(); }); t.after(async () => { await halt(); smtp.close(); google.close(); rmSync(ordner, { recursive: true, force: true }); });
  const frage = async (typ: string, wert: object = {}, sitzung = ''): Promise<M> => (await fetch(adresse + '/api/frage', { method: 'POST', headers: sitzung ? { authorization: 'Bearer ' + sitzung } : {}, body: JSON.stringify({ typ, wert }) })).json() as Promise<M>;
  const code = () => [...briefe.matchAll(/\r\n(\d{6})\r\n/g)].at(-1)![1]!;
  return { adresse, ordner, frage, code, halt, weiter: async () => { p = await los(); },
    konto: async (name: string, mail: string) => { const r = await frage('registrieren', { name, mail, passwort: PW, wiederholung: PW, zustimmung: true }); assert.ok(r.ok, r.text); assert.equal(r.testmail, undefined); const b = await frage('bestaetigen', { vorgang: r.vorgang, code: code(), bleiben: true }); assert.ok(b.sitzung, b.text); return b.sitzung as string; },
    /** Was sonst der Browser tut: beim Anbieter zustimmen und zum Kontodienst zurückkehren. */
    imBrowser: async (url: string, person: M) => { const q = new URL(url).searchParams; ausweis = { iss: 'https://accounts.google.com', aud: 'gid', exp: Date.now() / 1000 + 60, nonce: q.get('nonce'), ...person }; const a = await fetch(`${q.get('redirect_uri')}?code=c&state=${q.get('state')}`, { redirect: 'manual' }); return a.headers.get('location') ?? ''; } };
}
