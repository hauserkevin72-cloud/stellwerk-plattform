import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Base44, OHNE_NETZ } from '../server/base44.ts';
import { base44Nachbau, zugang } from './base44-nachbau.ts';

const PW = 'Weiche-19-Eyach', CHEF = 'chef@beispiel.test';
async function bau(t: TestContext) {
  const b = await base44Nachbau(), d = mkdtempSync(join(tmpdir(), 'b44-')), u = { t: Date.now() }; t.after(() => { b.zu(); rmSync(d, { recursive: true, force: true }); });
  const neu = () => new Base44({ app: 'app1', adresse: b.adresse, schnittstelle: b.adresse, anbieter: ['Google', 'Unbekannt'] }, d, () => u.t), k = neu();
  const rein = async (name: string, bleiben = true) => { const mail = `${name.toLowerCase()}@beispiel.test`, r = await k.frage('registrieren', { name, mail, passwort: PW, wiederholung: PW, zustimmung: true }, ''); assert.ok(r.ok, r.text); const a = await k.frage('bestaetigen', { vorgang: r.vorgang, code: '123 456', bleiben }, ''); assert.ok(a.sitzung, a.text); return a as Required<typeof a> & { stellwerke: { id: string; meins: boolean }[]; nutzung: { sekunden: number; zuege: number }[] }; };
  const chef = async () => { b.anlegen(CHEF, 'admin'); b.pw.set(CHEF, PW); const r = await k.frage('anmelden', { mail: CHEF, passwort: PW }, ''); assert.ok(r.neu); const a = await k.frage('benutzername', { vorgang: r.vorgang, name: 'Kevin', zustimmung: true }, ''); assert.equal(a.konto?.rolle, 'administrator'); return a.sitzung!; };
  return { b, d, u, k, neu, rein, chef };
}
const meins = (r: any, id: string) => r.stellwerke.find((s: any) => s.id === id).meins;

test('Base44: Registrierung mit Code, Anmeldung auf einem zweiten Rechner', async t => {
  const { k, b, rein } = await bau(t); assert.equal((await k.frage('registrieren', { name: 'x' }, '')).feld, 'name');
  const a = await rein('Anna'); assert.equal(a.konto.name, 'Anna'); assert.equal(a.konto.rolle, 'benutzer'); assert.ok(b.daten.Spieler![0]!.zugestimmt);
  const d2 = mkdtempSync(join(tmpdir(), 'b44-')); t.after(() => rmSync(d2, { recursive: true, force: true })); const zweiter = new Base44({ app: 'app1', adresse: b.adresse, schnittstelle: b.adresse, anbieter: [] }, d2);
  assert.match((await zweiter.frage('anmelden', { mail: 'anna@beispiel.test', passwort: 'falsch' }, '')).text, /stimmt nicht/); assert.equal((await zweiter.frage('anmelden', { mail: 'Anna@beispiel.test', passwort: PW }, '')).konto?.name, 'Anna');
});
test('Base44: falscher Code, unbestätigte Adresse, fehlender Benutzername', async t => {
  const { k } = await bau(t), r = await k.frage('registrieren', { name: 'Anna', mail: 'anna@beispiel.test', passwort: PW, wiederholung: PW, zustimmung: true }, '');
  assert.equal((await k.frage('bestaetigen', { vorgang: r.vorgang, code: '000000' }, '')).feld, 'code');
  const l = await k.frage('anmelden', { mail: 'anna@beispiel.test', passwort: PW }, ''); assert.ok(l.ok && l.vorgang && !l.sitzung);
  const n = await k.frage('bestaetigen', { vorgang: l.vorgang, code: '654321' }, ''); assert.ok(n.neu && !n.sitzung); assert.equal((await k.frage('benutzername', { vorgang: n.vorgang, name: 'Anna', zustimmung: false }, '')).feld, 'zustimmung');
  assert.ok((await k.frage('benutzername', { vorgang: n.vorgang, name: 'Anna', zustimmung: true }, '')).sitzung);
});
test('Base44: Verwaltung sieht Registrierungen, verteilt Rollen und schaltet Stellwerke frei', async t => {
  const { k, rein, chef } = await bau(t), c = await chef(), a = await rein('Anna'), b = await rein('Bernd'), id = a.konto.id;
  const l = await k.frage('nutzer', {}, c) as any; assert.equal(l.anzahl, 3); assert.deepEqual(l.nutzer.map((n: any) => n.name), ['Bernd', 'Anna', 'Kevin']); assert.equal((await k.frage('nutzer', { suche: 'ann' }, c) as any).nutzer.length, 1);
  assert.ok((await k.frage('rolle', { id, rolle: 'moderator' }, c)).ok); assert.equal((await k.frage('ich', {}, a.sitzung)).konto?.rolle, 'moderator');
  assert.ok((await k.frage('angebot', { stellwerk: 'lindental', frei: false, cent: 499 }, c)).ok); assert.equal(meins(await k.frage('ich', {}, a.sitzung), 'lindental'), false);
  assert.ok((await k.frage('freischalten', { id, stellwerk: 'lindental', an: true }, c)).ok); assert.equal(meins(await k.frage('ich', {}, a.sitzung), 'lindental'), true); assert.equal(meins(await k.frage('ich', {}, b.sitzung), 'lindental'), false);
  assert.ok((await k.frage('freischalten', { id, stellwerk: 'lindental', an: false }, c)).ok); assert.equal(meins(await k.frage('ich', {}, a.sitzung), 'lindental'), false);
  assert.ok((await k.frage('sperren', { id, zu: true }, c)).ok); assert.match((await k.frage('anmelden', { mail: 'anna@beispiel.test', passwort: PW }, '')).text, /gesperrt/);
});
test('Base44: Regeln schützen auch ohne das Programm', async t => {
  const { b, rein, k } = await bau(t), a = await rein('Anna'), e = await rein('Bernd'), ruf = (art: string, was: string, inhalt?: object) => fetch(`${b.adresse}/api/apps/app1/entities/${was}`, { method: art, headers: { authorization: 'Bearer ' + a.sitzung }, ...(inhalt ? { body: JSON.stringify(inhalt) } : {}) });
  const ich = b.daten.Spieler!.find(s => s.name === 'Anna')!, andere = b.daten.Spieler!.find(s => s.name === 'Bernd')!;
  assert.equal((await ruf('PUT', `Spieler/${ich.id}`, { rolle: 'moderator' })).status, 403); assert.equal((await ruf('PUT', `Spieler/${andere.id}`, { name: 'X' })).status, 404); assert.equal((await ruf('POST', 'Spieler', { name: 'Anna2', gesperrt: false })).status, 403); assert.equal((await ruf('DELETE', `Spieler/${ich.id}`)).status, 404);
  assert.equal((await ruf('POST', 'Besitz', { nutzer_id: a.konto.id, stellwerk: 'lindental', herkunft: 'kauf' })).status, 403); assert.equal((await ruf('POST', 'Angebot', { stellwerk: 'lindental', frei: true, cent: 0 })).status, 403);
  assert.equal((await (await ruf('GET', 'Spieler')).json() as object[]).length, 1); for (const f of ['nutzer', 'rolle', 'sperren', 'angebot', 'freischalten']) assert.equal((await k.frage(f, { id: e.konto.id }, a.sitzung)).ok, false);
});
test('Base44: 14 Tage ohne Internet spielen, Spielzeit wird nachgereicht', async t => {
  const { b, k, u, neu, rein } = await bau(t), a = await rein('Anna'), kurz = await rein('Bernd', false); b.schalte(false);
  assert.match((await k.frage('anmelden', { mail: 'anna@beispiel.test', passwort: PW }, '')).text, /nicht erreichbar/);
  const n = neu(), r = await n.frage('sitzung', { sitzung: a.sitzung }, ''); assert.ok(r.ok && r.offline); assert.equal((await n.frage('sitzung', { sitzung: kurz.sitzung }, '')).ok, false, 'ohne „Angemeldet bleiben“'); n.zaehle(a.konto, a.sitzung, 'rottenburg', 90, 2); await n.ende(); assert.equal(b.daten.Nutzung!.length, 0);
  b.schalte(true); await n.ende(); n.zaehle(a.konto, a.sitzung, 'rottenburg', 30, 1); await n.ende(); const i = await n.frage('ich', {}, a.sitzung) as any; assert.deepEqual([i.nutzung[0].sekunden, i.nutzung[0].zuege], [120, 3]);
  b.schalte(false); u.t += OHNE_NETZ + 1; assert.equal((await n.frage('sitzung', { sitzung: a.sitzung }, '')).ok, false); assert.equal(await n.pruefe(a.sitzung), null);
});
test('Base44: Passwort ändern, Auskunft und Löschwunsch', async t => {
  const { b, k, rein, chef } = await bau(t), c = await chef(), a = await rein('Anna'), n = 'Fahrdienst-Neu-5'; k.zaehle(a.konto, a.sitzung, 'rottenburg', 60, 1); await k.ende();
  assert.equal((await k.frage('passwortAendern', { alt: 'falsch', passwort: n, wiederholung: n }, a.sitzung)).feld, 'alt'); assert.ok((await k.frage('passwortAendern', { alt: PW, passwort: n, wiederholung: n }, a.sitzung)).ok);
  assert.equal(((await k.frage('meineDaten', {}, a.sitzung)).daten as any).nutzung.length, 1); assert.equal((await k.frage('kontoLoeschen', { alt: 'Falsch' }, a.sitzung)).feld, 'alt');
  const r = await k.frage('kontoLoeschen', { alt: 'anna' }, a.sitzung); assert.ok(r.geloescht && r.abgemeldet); assert.equal(b.daten.Nutzung!.length, 0); assert.equal((await k.frage('nutzer', { suche: 'anna' }, c) as any).nutzer[0].loeschen, true);
});
test('Base44: Anmeldung über Google führt über diesen Rechner zurück', async t => {
  const { k, b } = await bau(t); assert.deepEqual(k.stand.anbieter, ['Google']); const u = new URL((await k.anbieterBeginn('Google', 'z', 5000)).url!); assert.equal(u.searchParams.get('app_id'), 'app1'); assert.equal(u.searchParams.get('from_url'), 'http://127.0.0.1:5000/angemeldet?zustand=z'); assert.equal((await k.anbieterBeginn('Apple', 'x', 5000)).ok, false);
  const x = b.anlegen('g@beispiel.test'), r = await k.mitToken(zugang(x.id), true); assert.ok(r.neu); assert.ok((await k.frage('benutzername', { vorgang: r.vorgang, name: 'Gerd', zustimmung: true, bleiben: true }, '')).sitzung);
});
test('Base44: Eine Störung meldet niemanden ab, ein abgelaufener Zugang schon', async t => {
  const { b, k, u, neu, rein } = await bau(t), a = await rein('Anna'); k.pause = 5; const spaeter = () => { u.t += 301_000; };
  spaeter(); b.stoere(1); assert.notEqual(await k.pruefe(a.sitzung), null); b.stoere(1); assert.ok(!(await k.frage('ich', {}, a.sitzung)).abgemeldet);
  const n = neu(); n.pause = 5; b.stoere(1); assert.equal((await n.frage('sitzung', { sitzung: a.sitzung }, '')).sitzung, a.sitzung, 'nach einem Neustart'); b.schalte(false); assert.ok((await neu().frage('sitzung', { sitzung: a.sitzung }, '')).ok); b.schalte(true);
  b.daten.Spieler!.length = 0; spaeter(); assert.equal(await k.pruefe(a.sitzung), undefined); b.beende(a.sitzung); spaeter(); assert.equal(await k.pruefe(a.sitzung), null); assert.equal((await k.frage('sitzung', { sitzung: a.sitzung }, '')).text, '', 'ohne Text vergisst das Fenster die Anmeldung');
});
