import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Fern, OHNE_NETZ } from '../server/fern.ts';
import { dienst, PW } from './dienst.ts';
const rechner = (t: TestContext, adresse: string, u = { t: Date.now() }) => { const o = mkdtempSync(join(tmpdir(), 'fern-')); t.after(() => rmSync(o, { recursive: true, force: true })); return { o, neu: () => new Fern(adresse, o, () => u.t) }; };
const meins = (r: any) => r.stellwerke.find((s: any) => s.id === 'lindental').meins;

test('Kontodienst: ein Konto auf zwei Rechnern, Verwaltung, Rollen und Freischaltung', async t => {
  const d = await dienst(t), chef = await d.konto('Kevin', 'chef@beispiel.test'); await d.konto('Anna', 'anna@beispiel.test'); const zugang = { mail: 'anna@beispiel.test', passwort: PW, bleiben: true };
  const r1 = rechner(t, d.adresse).neu(), r2 = rechner(t, d.adresse).neu(), a = await r1.frage('anmelden', zugang, ''), b = await r2.frage('anmelden', zugang, ''); assert.equal(a.konto!.id, b.konto!.id);
  const l = await d.frage('nutzer', {}, chef); assert.deepEqual(l.nutzer.map((n: any) => n.name), ['Anna', 'Kevin']); assert.equal((await d.frage('nutzer', {}, a.sitzung!)).ok, false); const id = a.konto!.id;
  assert.ok((await d.frage('rolle', { id, rolle: 'moderator' }, chef)).ok); assert.equal((await r1.frage('ich', {}, a.sitzung!)).konto!.rolle, 'moderator');
  assert.ok((await d.frage('angebot', { stellwerk: 'lindental', frei: false, cent: 499 }, chef)).ok); assert.equal(meins(await r1.frage('ich', {}, a.sitzung!)), false); assert.equal((await d.frage('freischalten', { id, stellwerk: 'lindental', an: true }, a.sitzung!)).ok, false);
  assert.ok((await d.frage('freischalten', { id, stellwerk: 'lindental', an: true }, chef)).ok); for (const [r, s] of [[r1, a], [r2, b]] as const) assert.equal(meins(await r.frage('ich', {}, s.sitzung!)), true);
  await r1.frage('ueberallAbmelden', {}, a.sitzung!); assert.ok((await r2.frage('ich', {}, b.sitzung!)).abgemeldet);
  await d.halt(); await d.weiter(); assert.equal(meins(await r1.frage('anmelden', zugang, '')), true, 'bleibt nach einem Neustart'); assert.ok(readdirSync(join(d.ordner, 'daten/sicherungen')).length);
});
test('Kontodienst: neues Passwort mit Code, falsche Anfragen, Rechtstexte', async t => {
  const d = await dienst(t); await d.konto('Anna', 'anna@beispiel.test'); const v = await d.frage('vergessen', { mail: 'anna@beispiel.test' }); await new Promise(g => setTimeout(g, 300)); assert.ok((await d.frage('neuesPasswort', { vorgang: v.vorgang, code: d.code(), passwort: 'Fahrdienst-Neu-5', wiederholung: 'Fahrdienst-Neu-5' })).ok);
  assert.equal((await d.frage('anmelden', { mail: 'anna@beispiel.test', passwort: PW })).ok, false); assert.equal((await d.frage('gibtsNicht')).ok, false);
  const post = async (body: string) => (await fetch(d.adresse + '/api/frage', { method: 'POST', body })).status; assert.equal(await post('{'), 400); assert.equal(await post(JSON.stringify({ typ: 'x', wert: 'x'.repeat(9000) })), 400);
  const i = await (await fetch(d.adresse + '/impressum')).text(); assert.match(i, /Testweg 1/); assert.ok(!i.includes('<b>')); assert.equal((await fetch(d.adresse + '/rueckkehr/google?state=x&code=y')).status, 400); assert.equal((await fetch(d.adresse + '/daten/konten.sqlite')).status, 404);
});
test('Ohne Internet: 14 Tage weiterspielen, Spielzeit wird nachgereicht', async t => {
  const d = await dienst(t), u = { t: Date.now() }, r = rechner(t, d.adresse, u), k = r.neu(); await d.konto('Anna', 'anna@beispiel.test'); const w = { mail: 'anna@beispiel.test', passwort: PW }, a = await k.frage('anmelden', { ...w, bleiben: true }, ''), kurz = await k.frage('anmelden', w, ''); assert.ok(a.sitzung && kurz.sitzung); await d.halt();
  assert.match((await k.frage('anmelden', w, '')).text, /nicht erreichbar/); const n = r.neu(); assert.ok((await n.frage('sitzung', { sitzung: a.sitzung }, '')).offline); assert.equal((await n.frage('sitzung', { sitzung: kurz.sitzung }, '')).ok, false, 'ohne „Angemeldet bleiben“');
  n.zaehle(a.konto!, a.sitzung, 'rottenburg', 90, 2); await n.ende(); await d.weiter(); n.zaehle(a.konto!, a.sitzung, 'rottenburg', 30, 1); await n.ende(); const i = await n.frage('ich', {}, a.sitzung) as any; assert.deepEqual([i.nutzung[0].sekunden, i.nutzung[0].zuege], [120, 3]);
  await d.halt(); u.t += OHNE_NETZ + 1; assert.equal((await n.frage('sitzung', { sitzung: a.sitzung }, '')).ok, false); assert.equal(await n.pruefe(a.sitzung), null); assert.ok(existsSync(join(r.o, 'anmeldung.json')));
});
test('Google: Einmalcode gilt nur mit dem Geheimnis des Programms und nur einmal', async t => {
  const d = await dienst(t), k = rechner(t, d.adresse).neu(), z = 'z'.repeat(43), person = { sub: 'g1', email: 'chef@beispiel.test', email_verified: true }, los = async (x = person) => { const b = await k.anbieterBeginn('Google', z, 5000); const u = new URL(await d.imBrowser(b.url!, x)); assert.equal(u.searchParams.get('zustand'), z); return { code: u.searchParams.get('code'), geheim: b.geheim }; };
  const a = await los(); assert.equal((await d.frage('anbieterAbschluss', { ...a, geheim: 'falsch' })).ok, false); assert.equal((await d.frage('anbieterAbschluss', a)).ok, false, 'nach Fehlversuch verbraucht');
  const b = await d.frage('anbieterAbschluss', await los()); assert.ok(b.neu); const c = await d.frage('benutzername', { vorgang: b.vorgang, name: 'Trick', zustimmung: true }); assert.equal(c.konto.rolle, 'benutzer', 'fremde Adresse über Google macht niemanden zum Administrator');
  assert.equal((await los({ ...person, aud: 'andere' } as any)).code, null);
});
