import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Konten, streu, CODE_GUELTIG, CODE_ABSTAND, type Ergebnis } from '../server/konten.ts';

const CHEF = 'chef@beispiel.test', PW = 'Weiche-19-Eyach';
const neu = (o: { test?: boolean; datei?: string } = {}) => { const u = { t: 1e12 }; return { u, k: new Konten(o.datei ?? ':memory:', { test: o.test ?? false, hauptadmin: streu(CHEF), jetzt: () => u.t }) }; };
const angaben = (name: string, mail: string, x: object = {}) => ({ name, mail, passwort: PW, wiederholung: PW, zustimmung: true, ...x });
const code = (r: Ergebnis) => /\n(\d{6})\n/.exec(r.mail!.text)![1]!;
const falsch = (c: string) => String((Number(c) + 1) % 1e6).padStart(6, '0');
const anlegen = async (k: Konten, name: string, mail: string) => { const r = await k.registriere(angaben(name, mail), name); assert.ok(r.ok, r.text); const b = k.bestaetige(r.vorgang!, code(r), true); assert.ok(b.ok, b.text); return b; };

test('Registrierung: erst der Code legt das Konto an', async () => {
  const { k } = neu(), r = await k.registriere(angaben('Anna', ' Anna@Beispiel.test '), 'a');
  assert.equal(r.mail!.an, 'anna@beispiel.test'); assert.match(r.mail!.betreff, /^\d{6} /);
  assert.equal((await k.anmelde('anna@beispiel.test', PW, false, 'a')).ok, false);
  const b = k.bestaetige(r.vorgang!, code(r), false); assert.ok(b.ok); assert.equal(b.konto!.rolle, 'benutzer'); assert.equal(k.konto(b.sitzung!)!.name, 'Anna');
  assert.equal(k.bestaetige(r.vorgang!, code(r), false).ok, false, 'Code gilt nur einmal');
  assert.ok((await k.anmelde('ANNA@beispiel.test', PW, false, 'a')).ok);
});
test('Registrierung: falsche Angaben nennen das Feld', async () => {
  const { k } = neu(), feld = async (x: object) => (await k.registriere(angaben('Anna', 'anna@beispiel.test', x), 'a')).feld;
  assert.equal(await feld({ name: 'x' }), 'name'); assert.equal(await feld({ mail: 'anna' }), 'mail'); assert.equal(await feld({ mail: 'a@b.de\nBcc: x@y.de' }), 'mail');
  assert.equal(await feld({ passwort: 'kurz' }), 'passwort'); assert.equal(await feld({ passwort: 'passwort123', wiederholung: 'passwort123' }), 'passwort'); assert.equal(await feld({ wiederholung: 'anders' }), 'wiederholung'); assert.equal(await feld({ zustimmung: false }), 'zustimmung');
  await anlegen(k, 'Anna', 'anna@beispiel.test'); assert.equal((await k.registriere(angaben('ANNA', 'b@beispiel.test'), 'a')).feld, 'name');
});
test('Code: fünf Versuche, 15 Minuten, neuer Code ersetzt den alten', async () => {
  const { k, u } = neu(), r = await k.registriere(angaben('Anna', 'anna@beispiel.test'), 'a'), c = code(r);
  for (let i = 0; i < 5; i++) assert.equal(k.bestaetige(r.vorgang!, falsch(c), false).ok, false);
  assert.match(k.bestaetige(r.vorgang!, c, false).text, /Zu viele/);
  assert.match(k.erneut(r.vorgang!).text, /Sekunden/); u.t += CODE_ABSTAND; const e = k.erneut(r.vorgang!); assert.ok(e.ok);
  if (code(e) !== c) assert.equal(k.bestaetige(r.vorgang!, c, false).ok, false);
  u.t += CODE_GUELTIG; assert.match(k.bestaetige(r.vorgang!, code(e), false).text, /abgelaufen/);
  for (let i = 0; i < 3; i++) await k.registriere(angaben('Anna', 'anna@beispiel.test'), 'a');
  assert.match((await k.registriere(angaben('Anna', 'anna@beispiel.test'), 'a')).text, /zu viele Codes/);
});
test('Vorhandene Adresse wird nicht verraten und das Konto bleibt unberührt', async () => {
  const { k } = neu(); await anlegen(k, 'Anna', 'anna@beispiel.test');
  const r = await k.registriere(angaben('Boese', 'anna@beispiel.test', { passwort: 'Ganz-anders-77', wiederholung: 'Ganz-anders-77' }), 'x');
  assert.ok(r.ok && r.vorgang); assert.match(r.mail!.betreff, /schon ein Konto/); assert.equal(k.bestaetige(r.vorgang!, '000000', false).ok, false); assert.ok((await k.anmelde('anna@beispiel.test', PW, false, 'a')).ok);
  const v = k.vergessen('niemand@beispiel.test', 'a'); assert.ok(v.ok && v.vorgang && !v.mail);
});
test('Anmeldung sperrt nach acht Fehlversuchen für 15 Minuten', async () => {
  const { k, u } = neu(); await anlegen(k, 'Anna', 'anna@beispiel.test');
  for (let i = 0; i < 8; i++) assert.match((await k.anmelde('anna@beispiel.test', 'falsch', false, 'a')).text, /stimmt nicht/);
  assert.match((await k.anmelde('anna@beispiel.test', PW, false, 'a')).text, /Zu viele/); assert.ok((await k.anmelde('anna@beispiel.test', PW, false, 'b')).ok);
  u.t += 16 * 60_000; assert.ok((await k.anmelde('anna@beispiel.test', PW, false, 'a')).ok);
});
test('Neues Passwort beendet alle Sitzungen', async () => {
  const { k } = neu(), a = await anlegen(k, 'Anna', 'anna@beispiel.test'), v = k.vergessen('anna@beispiel.test', 'a'), n = 'Fahrdienst-Neu-5';
  assert.equal(k.bestaetige(v.vorgang!, code(v), false).ok, false, 'Code zum Zurücksetzen meldet nicht an');
  assert.ok((await k.neuesPasswort(v.vorgang!, code(v), n, n)).ok); assert.equal(k.konto(a.sitzung!), null);
  assert.equal((await k.anmelde('anna@beispiel.test', PW, false, 'a')).ok, false); const b = await k.anmelde('anna@beispiel.test', n, false, 'a'); assert.ok(b.ok);
  assert.equal((await k.aenderePasswort(b.konto!.id, 'falsch', PW, PW)).feld, 'alt'); assert.ok((await k.aenderePasswort(b.konto!.id, n, PW, PW)).ok); assert.equal(k.konto(b.sitzung!), null);
});
test('Hauptadministrator nur mit bestätigter Adresse, Rechte sind geschützt', async () => {
  const { k } = neu(), chef = (await anlegen(k, 'Chef', CHEF)).konto!, anna = (await anlegen(k, 'Anna', 'anna@beispiel.test')).konto!, mod = (await anlegen(k, 'Mod', 'mod@beispiel.test')).konto!, admin = (await anlegen(k, 'Zweiter', 'z@beispiel.test')).konto!;
  assert.ok(chef.haupt && chef.rolle === 'administrator');
  assert.equal(k.setzeRolle(anna, mod.id, 'moderator').ok, false); assert.equal(k.setzeRolle(anna, anna.id, 'administrator').ok, false); assert.equal(k.liste(anna), null);
  assert.ok(k.setzeRolle(chef, mod.id, 'moderator').ok); assert.ok(k.setzeRolle(chef, admin.id, 'administrator').ok);
  const m = k.liste(chef)!.find(x => x.id === mod.id)!, z = k.liste(chef)!.find(x => x.id === admin.id)!;
  assert.equal(k.setzeRolle(z, chef.id, 'benutzer').ok, false); assert.equal(k.sperre(z, chef.id, true).ok, false); assert.equal(k.setzeRolle(z, anna.id, 'administrator').ok, false);
  assert.equal(k.sperre(m, admin.id, true).ok, false); assert.equal(k.setzeRolle(m, anna.id, 'moderator').ok, false); assert.ok(k.liste(m)!.every(x => x.mail === ''));
  const s = (await k.anmelde('anna@beispiel.test', PW, true, 'a')).sitzung!; assert.ok(k.sperre(m, anna.id, true).ok); assert.equal(k.konto(s), null); assert.match((await k.anmelde('anna@beispiel.test', PW, true, 'a')).text, /gesperrt/);
  assert.ok(k.sperre(m, anna.id, false).ok); assert.ok((await k.anmelde('anna@beispiel.test', PW, true, 'a')).ok);
  assert.equal((await k.loesche(chef.id, PW)).ok, false); assert.ok((await k.loesche(anna.id, PW)).ok); assert.equal(k.liste(chef)!.length, 3);
});
test('Im Testbetrieb bestätigte Adressen müssen mit echtem Mailversand neu bestätigt werden', async t => {
  const { mkdtempSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const d = mkdtempSync(join(tmpdir(), 'konten-')), datei = join(d, 'k.sqlite'); t.after(() => rmSync(d, { recursive: true, force: true }));
  const a = neu({ test: true, datei }).k, s = await anlegen(a, 'Chef', CHEF); assert.ok(s.konto!.haupt); a.db.close();
  const b = neu({ datei }).k; assert.equal(b.konto(s.sitzung!), null); const r = await b.anmelde(CHEF, PW, false, 'a'); assert.ok(r.ok && !r.sitzung && r.mail);
  const c = b.bestaetige(r.vorgang!, code(r), false); assert.ok(c.ok && c.konto!.haupt); b.db.close();
});
test('Freischaltung: nur Administratoren, gilt je Konto', async () => {
  const { k } = neu(), chef = (await anlegen(k, 'Chef', CHEF)).konto!, anna = (await anlegen(k, 'Anna', 'anna@beispiel.test')).konto!;
  assert.ok(k.angebot('lindental').frei); assert.equal(k.setzeAngebot(anna, 'lindental', false, 499).ok, false); assert.equal(k.setzeAngebot(chef, 'lindental', false, NaN).ok, false); assert.ok(k.setzeAngebot(chef, 'lindental', false, 499).ok); assert.deepEqual(k.angebot('lindental'), { stellwerk: 'lindental', frei: false, cent: 499 });
  assert.equal(k.schalteFrei(anna, anna.id, 'lindental', true).ok, false); assert.ok(k.schalteFrei(chef, anna.id, 'lindental', true).ok); assert.deepEqual(k.besitz(anna.id), ['lindental']); assert.deepEqual(k.besitz(chef.id), []); assert.ok(k.schalteFrei(chef, anna.id, 'lindental', false).ok); assert.deepEqual(k.besitz(anna.id), []);
});
test('Anbieter: neues Konto, keine Übernahme über gleiche Adresse, Verbinden und Trennen', async () => {
  const { k } = neu(), anna = (await anlegen(k, 'Anna', 'anna@beispiel.test')).konto!, x = (kennung: string, mail: string, sicher = false) => ({ anbieter: 'Discord', kennung, mail, sicher, name: 'Anna!' });
  assert.match(k.anmeldeMit(x('1', 'Anna@beispiel.test'), false).text, /schon ein Konto/); assert.ok(k.verbinde(anna.id, x('1', '')).ok); assert.equal(k.anmeldeMit(x('1', ''), false).konto!.id, anna.id); assert.ok(k.trenne(anna.id, 'Discord').ok);
  const r = k.anmeldeMit(x('2', ''), false); assert.ok(r.neu && !r.sitzung); assert.equal(r.name, '', 'Name schon vergeben'); assert.equal(k.neuMit(r.vorgang!, 'Otto', false, false).feld, 'zustimmung'); const o = k.neuMit(r.vorgang!, 'Otto', true, false); assert.ok(o.sitzung); assert.equal(o.konto!.mail, ''); assert.equal(k.trenne(o.konto!.id, 'Discord').ok, false); assert.equal(k.verbinde(anna.id, x('2', '')).ok, false);
  const c = k.anmeldeMit(x('3', CHEF), false); assert.equal(k.neuMit(c.vorgang!, 'Falsch', true, false).konto!.haupt, false, 'Hauptadministrator nur mit gesicherter Adresse'); assert.equal((await k.loesche(o.konto!.id, 'falsch')).ok, false); assert.ok((await k.loesche(o.konto!.id, 'otto')).ok);
});
