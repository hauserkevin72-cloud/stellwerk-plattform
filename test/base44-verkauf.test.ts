import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Base44 } from '../server/base44.ts';
import { haendler, schluesselForm } from '../server/base44-verkauf.ts';
import { base44Nachbau } from './base44-nachbau.ts';

const PW = 'Weiche-19-Eyach', CHEF = 'chef@beispiel.test', ID = 'ABCDE12345XYZ';
async function bau(t: TestContext) {
  const b = await base44Nachbau(), d = mkdtempSync(join(tmpdir(), 'b44v-')), u = { t: Date.now() }; t.after(() => { b.zu(); rmSync(d, { recursive: true, force: true }); });
  const k = new Base44({ app: 'app1', adresse: b.adresse, schnittstelle: b.adresse, anbieter: [] }, d, () => u.t), f = (typ: string, w: object, s: string) => k.frage(typ, w as any, s) as Promise<any>;
  const rein = async (name: string) => { const mail = `${name.toLowerCase()}@beispiel.test`, r = await f('registrieren', { name, mail, passwort: PW, wiederholung: PW, zustimmung: true }, ''); return f('bestaetigen', { vorgang: r.vorgang, code: '123456', bleiben: true }, ''); };
  b.anlegen(CHEF, 'admin'); b.pw.set(CHEF, PW); const r = await f('anmelden', { mail: CHEF, passwort: PW }, ''), c = (await f('benutzername', { vorgang: r.vorgang, name: 'Kevin', zustimmung: true }, '')).sitzung as string;
  const meins = async (s: string, id = 'lindental') => (await f('ich', {}, s)).stellwerke.find((x: any) => x.id === id).meins as boolean;
  assert.ok((await f('angebot', { stellwerk: 'lindental', frei: false, cent: 499 }, c)).ok); return { b, d, u, k, f, rein, c, meins };
}

test('Schlüssel: gilt einmal, bindet an das Konto, kommt nach Entzug nicht zurück', async t => {
  const { f, rein, c, meins, b } = await bau(t), a = await rein('Anna'), e = await rein('Bernd'), [code] = (await f('schluesselErzeugen', { stellwerk: 'lindental', anzahl: 1, notiz: 'Test' }, c)).codes;
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/); assert.equal((await f('einloesen', { code: 'kurz' }, a.sitzung)).feld, 'code');
  assert.ok((await f('einloesen', { code: code.toLowerCase().replaceAll('-', ' ') }, a.sitzung)).ok); assert.ok((await f('einloesen', { code }, e.sitzung)).ok); assert.equal(await meins(a.sitzung), false, 'erst nach der Prüfung');
  const v = (await f('verkauf', {}, c)).verkauf; assert.equal(v.schluessel[0].nutzer, a.konto.id); assert.equal(await meins(a.sitzung), true); assert.equal(await meins(e.sitzung), false); assert.match((await f('ich', {}, e.sitzung)).verkauf.anfragen[0].grund, /schon benutzt/);
  assert.equal((await f('schluesselLoeschen', { id: v.schluessel[0].id }, c)).ok, false); await f('freischalten', { id: a.konto.id, stellwerk: 'lindental', an: false }, c); await f('einloesen', { code }, a.sitzung); await f('verkauf', {}, c); assert.equal(await meins(a.sitzung), false);
  await f('einloesen', { code: '00000-00000-00000-00000' }, e.sitzung); await f('verkauf', {}, c); assert.match((await f('ich', {}, e.sitzung)).verkauf.anfragen.map((x: any) => x.grund).join(), /gibt es nicht/); assert.equal(b.daten.Besitz!.length, 0);
});
test('Schlüssel: wer das Stellwerk schon hat, verbraucht keinen, und die Prüfung läuft beim Administrator von selbst', async t => {
  const { f, rein, c, k, u, meins, b } = await bau(t), a = await rein('Anna'), e = await rein('Bernd'), [code] = (await f('schluesselErzeugen', { stellwerk: 'lindental', anzahl: 1 }, c)).codes;
  await f('freischalten', { id: a.konto.id, stellwerk: 'lindental', an: true }, c); await f('einloesen', { code }, a.sitzung); await f('verkauf', {}, c); assert.equal(b.daten.Schluessel![0]!.nutzer_id, undefined);
  await f('einloesen', { code }, e.sitzung); u.t += 61_000; await k.pruefe(c); for (let i = 0; i < 50 && !b.daten.Schluessel![0]!.nutzer_id; i++) await new Promise(g => setTimeout(g, 10)); await new Promise(g => setTimeout(g, 50)); assert.equal(await meins(e.sitzung), true);
  // Ein gefälschter Eintrag mit einer Suchbedingung statt eines Schlüssels trifft nichts.
  b.daten.Anfrage!.push({ id: 'x', art: 'schluessel', code: { $ne: null }, created_by_id: a.konto.id, created_date: '2027-01-02T00:00:00' }); await f('verkauf', {}, c); assert.equal(b.daten.Anfrage!.at(-1)!.zustand, 'abgelehnt');
});
test('Kaufen: erst offen, wenn der Administrator es sagt, freigeschaltet erst nach der Zahlung', async t => {
  const { f, rein, c, meins } = await bau(t), a = await rein('Anna'); assert.match((await f('kaufen', { stellwerk: 'lindental', zustimmung: true }, a.sitzung)).text, /noch nicht geöffnet/);
  assert.equal((await f('kasse', { paypal: 'kevin@beispiel.test', offen: true }, c)).ok, false); assert.equal((await f('kasse', { paypal: '', offen: true }, c)).ok, false); assert.ok((await f('kasse', { paypal: ID.toLowerCase(), offen: true }, c)).ok); assert.equal((await f('kasse', { paypal: ID, offen: true }, a.sitzung)).ok, false);
  assert.equal((await f('kaufen', { stellwerk: 'lindental' }, a.sitzung)).ok, false); assert.equal((await f('kaufen', { stellwerk: 'rottenburg', zustimmung: true }, a.sitzung)).ok, false);
  const r = await f('kaufen', { stellwerk: 'lindental', zustimmung: true }, a.sitzung), x = new URL(r.url); assert.equal(x.hostname, 'www.paypal.com'); assert.equal(x.searchParams.get('business'), ID); assert.equal(x.searchParams.get('amount'), '4.99'); assert.equal((await f('kaufen', { stellwerk: 'lindental' }, a.sitzung)).url, r.url, 'keine zweite Bestellung');
  const [o] = (await f('verkauf', {}, c)).verkauf.bestellungen; assert.equal(o.nummer, x.searchParams.get('invoice')); assert.equal(o.nutzer, a.konto.id); assert.equal((await f('bestellung', { id: o.id, bezahlt: true }, a.sitzung)).ok, false); assert.equal(await meins(a.sitzung), false);
  assert.ok((await f('bestellung', { id: o.id, bezahlt: true }, c)).ok); assert.equal(await meins(a.sitzung), true); assert.equal((await f('bestellung', { id: o.id, bezahlt: true }, c)).ok, false);
});
test('Stellwerksdatei: nur mit Berechtigung, auf dem Rechner verschlüsselt, ohne Netz nur mit derselben Anmeldung', async t => {
  const { f, rein, c, k, b, d } = await bau(t), a = await rein('Anna'), e = await rein('Bernd'), inhalt = readFileSync(new URL('../stellwerke/lindental.json', import.meta.url), 'utf8');
  assert.equal((await f('hochladen', { stellwerk: 'rottenburg', inhalt }, c)).ok, false); assert.equal((await f('hochladen', { stellwerk: 'lindental', inhalt }, a.sitzung)).ok, false); assert.ok((await f('hochladen', { stellwerk: 'lindental', inhalt }, c)).ok); await f('freischalten', { id: a.konto.id, stellwerk: 'lindental', an: true }, c);
  assert.equal(await k.datei(e.sitzung, e.konto, 'lindental'), null); assert.deepEqual(JSON.parse((await k.datei(a.sitzung, a.konto, 'lindental'))!), JSON.parse(inhalt)); const ablage = join(d, 'lindental.stw'); assert.ok(existsSync(ablage) && !readFileSync(ablage).includes('Lindental'));
  b.schalte(false); assert.ok(await k.datei(a.sitzung, a.konto, 'lindental')); assert.equal(await k.datei(e.sitzung, e.konto, 'lindental'), null); b.schalte(true); await f('freischalten', { id: a.konto.id, stellwerk: 'lindental', an: false }, c); assert.equal(await k.datei(a.sitzung, a.konto, 'lindental'), null);
});
test('Schutzprüfung: weist alles ab, findet eine Lücke und räumt auf', async t => {
  const { f, rein, c, b } = await bau(t); await rein('Anna'); const vorher = JSON.stringify(b.daten), w = { mail: 'anna@beispiel.test', passwort: PW };
  assert.equal((await f('schutz', w, (await rein('Bernd')).sitzung)).ok, false); b.daten.Spieler!.pop(); assert.equal((await f('schutz', { mail: CHEF, passwort: PW }, c)).feld, 'mail'); assert.equal((await f('schutz', { ...w, passwort: 'falsch' }, c)).feld, 'passwort');
  const r = await f('schutz', w, c); assert.deepEqual(r.pruefung.filter((x: any) => !x.ok), []); assert.ok(r.sicher && r.pruefung.length >= 15); assert.equal(JSON.stringify(b.daten), vorher);
  for (const [was, op, text] of [['Angebot', 'update', 'Preise ändern'], ['Besitz', 'create', 'Sich selbst ein Stellwerk freischalten'], ['Spieler', 'read', 'Namen und Rollen anderer Spieler sehen'], ['Schluessel', 'read', 'Schlüssel sehen'], ['Kasse', 'update', 'Dein PayPal-Konto austauschen']] as const) { const alt = b.schemata[was]!.rls[op]; b.schemata[was]!.rls[op] = true; const l = await f('schutz', w, c); b.schemata[was]!.rls[op] = alt; assert.equal(l.sicher, false); assert.deepEqual(l.pruefung.filter((x: any) => !x.ok).map((x: any) => x.text), [text]); assert.equal(JSON.stringify(b.daten), vorher, 'aufgeräumt'); }
});
test('Ohne die neuen Tabellen in Base44 läuft alles andere weiter', async t => {
  const { f, rein, c, b } = await bau(t); for (const n of ['Anfrage', 'Kasse', 'Schluessel', 'Stellwerksdatei']) delete b.schemata[n]; const a = await rein('Anna'); assert.equal((await f('ich', {}, a.sitzung)).verkauf, undefined);
  assert.match((await f('verkauf', {}, c)).text, /fehlen noch/); assert.ok((await f('freischalten', { id: a.konto.id, stellwerk: 'lindental', an: true }, c)).ok); assert.match((await f('einloesen', { code: '00000-00000-00000-00000' }, a.sitzung)).text, /noch nicht/); assert.ok((await f('schutz', { mail: 'anna@beispiel.test', passwort: PW }, c)).sicher);
});
test('Schreibweise von Schlüssel und Händler-ID', () => { assert.equal(schluesselForm(' oI23456789abcdefghjk '), '01234-56789-ABCDE-FGHJK'); assert.equal(schluesselForm('U'.repeat(20)), ''); assert.ok(haendler(ID)); assert.ok(!haendler('x')); });
