import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { createHash } from 'node:crypto';
import { neuerPlan, zeichneVorlage } from '../kern/bauplan.ts';
import { baue, beispielfahrplan, schlageSignaleVor } from '../kern/werkstatt.ts';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { dienst } from './dienst.ts';
import { base44Nachbau, zugang } from './base44-nachbau.ts';

type M = Record<string, any>;
const PW = 'Weiche-19-Eyach', freierPort = () => new Promise<number>(g => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => g(p)); }); });
async function starte(t: TestContext, env: Record<string, string> = {}) {
  const port = await freierPort(), ordner = mkdtempSync(join(tmpdir(), 'stw-')), p = spawn(process.execPath, ['server/server.ts'], { env: { ...process.env, SMTP_URL: '', SMTP_ABSENDER: '', PORT: String(port), SPIELSTAND: ordner, DIENST: 'null', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(g => p.stdout.once('data', g));
  const offen: WebSocket[] = []; t.after(async () => { offen.forEach(w => w.terminate()); await new Promise(g => { p.once('exit', g); p.kill(); }); rmSync(ordner, { recursive: true, force: true }); });
  const verbinde = async () => {
    const w = new WebSocket(`ws://127.0.0.1:${port}/spiel`), post: M[] = []; offen.push(w); w.on('message', m => post.push(JSON.parse(String(m)))); await new Promise(g => w.once('open', g)); let nr = 0;
    const warte = async (f: (m: M) => boolean, ms = 5000): Promise<M> => { const bis = Date.now() + ms; for (;;) { const m = post.find(f); if (m) return m; if (Date.now() > bis) throw new Error('Keine Antwort'); await new Promise(g => setTimeout(g, 10)); } };
    return { w, post, warte, sende: (typ: string, wert?: unknown) => w.send(JSON.stringify({ typ, wert })), frage: (typ: string, wert: object = {}) => { const n = ++nr; w.send(JSON.stringify({ typ, wert, nr: n })); return warte(m => m.typ === 'antwort' && m.nr === n); } };
  };
  return { port, ordner, verbinde };
}
const daten = (name: string) => ({ name, mail: `${name.toLowerCase()}@beispiel.test`, passwort: PW, wiederholung: PW, zustimmung: true });

test('Ohne Anmeldung gibt es kein Spiel, jedes Konto hat sein eigenes', async t => {
  const s = await starte(t); writeFileSync(join(s.ordner, 'lindental.json'), '{}');
  const rein = async (name: string) => { const c = await s.verbinde(), r = await c.frage('registrieren', daten(name)); assert.ok(r.ok, r.text); const b = await c.frage('bestaetigen', { vorgang: r.vorgang, code: /\n(\d{6})\n/.exec(r.testmail.text)![1] }); assert.ok(b.sitzung); return { ...c, sitzung: b.sitzung as string }; };
  const fremd = await s.verbinde(); fremd.sende('spiel'); fremd.sende('eingabe', 'X'); assert.equal((await fremd.frage('nutzer')).ok, false); assert.equal((await fremd.frage('sitzung', { sitzung: 'x' })).ok, false); assert.ok(!fremd.post.some(m => m.typ === 'aufbau' || m.typ === 'lage'));
  const a = await rein('Anna'), b = await rein('Bernd'); a.sende('spiel'); b.sende('spiel', 'lindental'); await a.warte(m => m.typ === 'aufbau' && m.paket.stellwerk === 'rottenburg'); await b.warte(m => m.typ === 'aufbau' && m.paket.stellwerk === 'lindental');
  const zweites = await s.verbinde(); assert.ok((await zweites.frage('sitzung', { sitzung: a.sitzung })).ok); zweites.sende('spiel');
  a.sende('eingabe', '2A.2N1'); await zweites.warte(m => m.typ === 'lage' && m.platz.eingabe === '2A.2N1'); await new Promise(g => setTimeout(g, 300)); assert.ok(b.post.filter(m => m.typ === 'lage').every(m => m.platz.eingabe === ''));
  assert.equal((await a.frage('nutzer')).ok, false); assert.equal((await a.frage('rolle', { id: 1, rolle: 'administrator' })).ok, false);
  assert.ok(!existsSync(join(s.ordner, 'lindental.json')), 'alter Spielstand übernommen'); assert.equal(readdirSync(join(s.ordner, 'konten')).length, 2);
  await a.frage('abmelden'); await zweites.warte(m => m.typ === 'abgemeldet'); assert.equal((await a.frage('ich')).ok, false);
  assert.ok((await b.frage('kontoLoeschen', { alt: PW })).ok); await b.warte(m => m.typ === 'abgemeldet'); assert.equal(readdirSync(join(s.ordner, 'konten')).length, 1);
});

test('Mit Mailversand kommt der Code nur per Mail', async t => {
  let briefe = ''; const smtp = createServer(c => { let inhalt = false; c.on('error', () => {}); c.write('220 pruef\r\n'); c.on('data', d => { const x = d.toString(); if (inhalt) { briefe += x; if (briefe.endsWith('\r\n.\r\n')) { inhalt = false; c.write('250 ok\r\n'); } return; } if (/^DATA/i.test(x)) { inhalt = true; c.write('354 los\r\n'); } else if (/^QUIT/i.test(x)) c.end('221 ende\r\n'); else c.write('250 ok\r\n'); }); });
  await new Promise<void>(g => smtp.listen(0, '127.0.0.1', g)); t.after(() => { smtp.close(); });
  const s = await starte(t, { SMTP_URL: `smtp://127.0.0.1:${(smtp.address() as AddressInfo).port}`, SMTP_ABSENDER: 'Stellbezirk <code@beispiel.test>' }), c = await s.verbinde();
  assert.equal((await c.warte(m => m.typ === 'hallo')).stand.art, 'mail'); const r = await c.frage('registrieren', daten('Anna')); assert.ok(r.ok, r.text); assert.equal(r.testmail, undefined);
  assert.match(briefe, /To: anna@beispiel\.test/); assert.ok((await c.frage('bestaetigen', { vorgang: r.vorgang, code: /\r\n(\d{6})\r\n/.exec(briefe)![1] })).sitzung);
});

test('Zentrale Konten: gesperrtes Stellwerk bleibt zu, Google-Anmeldung kommt im richtigen Fenster an', async t => {
  const d = await dienst(t), s = await starte(t, { DIENST: JSON.stringify({ adresse: d.adresse }), OHNE_BROWSER: '1' }), c = await s.verbinde(), fremd = await s.verbinde(); assert.deepEqual((await c.warte(m => m.typ === 'hallo')).stand, { art: 'zentral', anbieter: ['Google'] });
  const g = await c.frage('anbieterBeginn', { anbieter: 'Google' }); assert.equal(g.geheim, undefined); await fetch(`http://127.0.0.1:${s.port}/angemeldet?zustand=falsch&code=x`, { redirect: 'manual' });
  const heim = await d.imBrowser(g.url, { sub: 'g1', email: 'gerd@gmail.com', email_verified: true, given_name: 'Gerd' }); assert.ok(heim.startsWith(`http://127.0.0.1:${s.port}/angemeldet?`)); const a = await fetch(heim, { redirect: 'manual' }); assert.equal(a.headers.get('location'), '/fertig.html');
  const neu = await c.warte(m => m.typ === 'anbieter'); assert.ok(neu.neu); assert.equal(neu.name, 'Gerd'); assert.ok(!fremd.post.some(m => m.typ === 'anbieter'));
  const r = await c.frage('benutzername', { vorgang: neu.vorgang, name: 'Gerd', zustimmung: true }); assert.ok(r.sitzung, r.text); assert.equal(r.server.version, '0.4.0');
  const chef = await d.konto('Chef', 'chef@beispiel.test'); assert.ok((await d.frage('angebot', { stellwerk: 'lindental', frei: false, cent: 499 }, chef)).ok);
  assert.equal((await c.frage('ich')).stellwerke[1].meins, false); c.sende('spiel', 'lindental'); await c.warte(m => m.typ === 'gesperrt'); assert.ok(!c.post.some(m => m.typ === 'aufbau'));
  c.sende('spiel'); await c.warte(m => m.typ === 'aufbau' && m.paket.stellwerk === 'rottenburg'); assert.equal(readdirSync(join(s.ordner, 'spieler')).length, 1); await c.frage('abmelden'); await c.warte(m => m.typ === 'abgemeldet');
});
test('Base44 im Programm: Google-Anmeldung, Name, Spiel', async t => {
  const b = await base44Nachbau(); t.after(b.zu); const s = await starte(t, { DIENST: JSON.stringify({ base44: { app: 'app1', adresse: b.adresse, schnittstelle: b.adresse, anbieter: ['Google'] } }), OHNE_BROWSER: '1' }), c = await s.verbinde();
  const g = await c.frage('anbieterBeginn', { anbieter: 'Google' }), rueck = new URL(new URL(g.url).searchParams.get('from_url')!); rueck.searchParams.set('access_token', zugang(b.anlegen('g@beispiel.test').id)); await fetch(rueck, { redirect: 'manual' });
  const neu = await c.warte(m => m.typ === 'anbieter'); assert.ok(neu.neu); const { sitzung } = await c.frage('benutzername', { vorgang: neu.vorgang, name: 'Gerd', zustimmung: true }); assert.ok(sitzung.length > 1000); c.sende('spiel'); await c.warte(m => m.typ === 'aufbau');
  // Weitere Fenster legen dieselbe Anmeldung vor, auch viele zugleich, und niemand wird abgemeldet.
  const mehr = await Promise.all(Array.from({ length: 9 }, async () => { const f = await s.verbinde(); assert.ok((await f.frage('sitzung', { sitzung })).ok); f.sende('spiel'); await f.warte(m => m.typ === 'aufbau'); return f; })); assert.ok(![c, ...mehr].some(f => f.post.some(m => m.typ === 'abgemeldet'))); await c.frage('abmelden'); await c.warte(m => m.typ === 'abgemeldet');
});
test('Creator: Nur Ersteller speichern Entwürfe, jeder spielt nur die eigenen, ohne Spielzeit zu zählen', async t => {
  const s = await starte(t, { HAUPTADMIN_SHA256: createHash('sha256').update('chef@beispiel.test').digest('hex') }), rein = async (name: string) => { const c = await s.verbinde(), r = await c.frage('registrieren', daten(name)), b = await c.frage('bestaetigen', { vorgang: r.vorgang, code: /\n(\d{6})\n/.exec(r.testmail.text)![1] }); assert.ok(b.sitzung); return { ...c, konto: b.konto }; };
  const chef = await rein('Chef'), anna = await rein('Anna'), bernd = await rein('Bernd'), plan = neuerPlan('wabcdef0123456789', 'Waldheim'); zeichneVorlage(plan, { links: 'Altfeld', rechts: 'Neustadt', gleise: 2, zweigleisig: false }); schlageSignaleVor(plan); beispielfahrplan(plan, baue(plan));
  assert.equal((await anna.frage('werkstatt', { tu: 'speichere', plan })).ok, false); anna.sende('spiel', 'entwurf-' + plan.id); assert.match((await anna.warte(m => m.typ === 'gesperrt')).text, /nicht freigeschaltet/); anna.post.length = 0;
  for (const c of [anna, bernd]) assert.ok((await chef.frage('rolle', { id: c.konto.id, rolle: 'entwickler' })).ok); await anna.frage('ich'); await bernd.frage('ich'); assert.ok((await anna.frage('werkstatt', { tu: 'speichere', plan })).ok);
  bernd.sende('spiel', 'entwurf-' + plan.id); assert.match((await bernd.warte(m => m.typ === 'gesperrt')).text, /Entwurf/);
  anna.sende('spiel', 'entwurf-' + plan.id); const a = await anna.warte(m => m.typ === 'aufbau'); assert.equal(a.paket.name, 'Waldheim'); assert.ok(a.auswahl.some((x: M) => x.name === 'Entwurf Waldheim')); await anna.warte(m => m.typ === 'lage');
  // Geändert und neu geöffnet: Es läuft die neue Fassung. Ein zweites Fenster bleibt beim Entwurf.
  anna.sende('verlassen'); anna.post.length = 0; assert.ok((await anna.frage('werkstatt', { tu: 'speichere', plan: { ...plan, name: 'Talheim' } })).ok); anna.sende('spiel', 'entwurf-' + plan.id); assert.equal((await anna.warte(m => m.typ === 'aufbau')).paket.name, 'Talheim'); assert.deepEqual((await anna.frage('ich')).nutzung, []);
  anna.sende('spiel', 'entwurf-../../x'); assert.match((await anna.warte(m => m.typ === 'gesperrt')).text, /Entwurf/);
});
