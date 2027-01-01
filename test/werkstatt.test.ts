import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { liesPlan, neuerPlan, zeichneVorlage, type Bauplan, type Vorlage } from '../kern/bauplan.ts';
import { baue, beispielfahrplan, schlageSignaleVor } from '../kern/werkstatt.ts';
import { benenne, gleisweg, loescheZug, radiere, rueckfahrt, verschiebe, wiederhole } from '../kern/zeichnen.ts';
import { lenke, probefahrt } from '../kern/lenker.ts';
import { Kern } from '../kern/kern.ts';
import { flanke } from '../kern/flankenschutz.ts';
import { leidisBild } from '../kern/leidis.ts';
import { risBild } from '../kern/ris.ts';
import { Werkstatt } from '../server/werkstatt.ts';
import { Base44 } from '../server/base44.ts';
import { base44Nachbau } from './base44-nachbau.ts';

const profil = (b: string) => JSON.parse(readFileSync(`profile/${b}.json`, 'utf8')), ID = 'wabcdef0123456789';
function bahnhof(v: Partial<Vorlage> = {}, bauart: 'l90' | 'siemens' = 'l90', id = ID): Bauplan { const p = neuerPlan(id, 'Waldheim'); p.bauart = bauart; zeichneVorlage(p, { links: 'Altfeld', rechts: 'Neustadt', gleise: 3, zweigleisig: false, ...v }); schlageSignaleVor(p); beispielfahrplan(p, baue(p)); return p; }
const fertig = (p: Bauplan) => { const e = baue(p); assert.ok(e.paket, e.befunde.map(b => b.text).join(' | ')); return e as typeof e & { paket: NonNullable<typeof e.paket> }; }, fehler = (p: Bauplan) => baue(p).befunde.filter(b => b.art === 'fehler').map(b => b.text);
const fahre = (p: Bauplan) => { const g = probefahrt(fertig(p).paket, profil(p.bauart), 1e9); let r = g.next(); while (!r.done) r = g.next(); return r.value; };

test('Creator: jede Vorlage ergibt einen spielbaren Bahnhof, alle Züge kommen pünktlich durch', () => {
  for (const v of [{ gleise: 1 }, { gleise: 3 }, { gleise: 5, zweigleisig: true }, { gleise: 1, rechts: '' }, { gleise: 4, rechts: '', zweigleisig: true }]) for (const b of ['l90', 'siemens'] as const) { const p = bahnhof(v, b), r = fahre(p); assert.equal(r.zuege, 36); const q = fertig(p).paket; for (const f of q.fahrstrassen) if (f.art === 'zug') assert.deepEqual(flanke(q, f, [...f.fahrweg, ...f.durchrutschweg]).offen, [], f.id); assert.ok(r.fertig && !r.probleme.length, JSON.stringify([v, r])); assert.deepEqual(liesPlan(JSON.parse(JSON.stringify(p))), p, 'der Plan bleibt beim Speichern gleich'); }
});
test('Creator: gleicher Plan gleiche Fassung, Namen bleiben bei späteren Änderungen', () => {
  const p = bahnhof(), a = fertig(p).paket.version; assert.equal(fertig(p).paket.version, a); const namen = Object.values(p.signale).map(s => s.name); p.text = 'x'; p.kanten.push('0,0,0', '1,0,0'); fertig(p); assert.deepEqual(Object.values(p.signale).map(s => s.name), namen);
});
test('Creator: feindliche Fahrstraßen schließen sich aus, die Weiche ins Stumpfgleis schützt die Flanke', () => {
  const p = neuerPlan(ID, 'Handbau'); p.kanten = [...gleisweg([0, 3], [30, 3], false), ...gleisweg([8, 3], [20, 2], true), ...gleisweg([23, 3], [18, 2], true), ...gleisweg([12, 3], [20, 4], true)]; for (const [o, n, k] of [['0,3', 'Bergen', 'BER'], ['30,3', 'Seeheim', 'SEE']] as const) p.strecken[o] = { nachbar: n, kuerzel: k, laenge: 3000, vmax: 100, erlaubnis: 'eigen' };
  assert.equal(schlageSignaleVor(p), 7); const e = fertig(p), g = (x: string, y: string) => e.paket.fahrstrassen.find(f => f.start === x && f.ziel === y && f.art === 'zug')!; assert.deepEqual(Object.keys(e.weichen).length, 3);
  const k = new Kern(e.paket, profil('l90')); assert.ok(k.bediene(g('A', 'N1').id).ok); assert.equal(k.bediene(g('P2', 'BER').id).ok, false); k.laufe(10);
  // P3 steht im Stumpfgleis: Bei der Fahrt durch Gleis 2 muss die Weiche dorthin abweisen.
  const f = g('A', 'N2'); assert.equal(f.lagen.W2, 'plus'); assert.ok(f.flankenschutz.includes('P3') || f.flankenschutz.includes('P1'));
  const s = e.paket.fahrstrassen.find(x => x.schutzweichen), b = bahnhof({ gleise: 5, zweigleisig: true }), m = fertig(b).paket, sf = s ?? m.fahrstrassen.find(x => x.schutzweichen)!, kk = new Kern(s ? e.paket : m, profil('l90')); assert.ok(sf, 'es gibt Schutzweichen'); assert.ok(kk.bediene(sf.id).ok); kk.laufe(20); for (const [w, l] of Object.entries(sf.schutzweichen!)) { assert.equal(kk.z.weichen[w]!.lage, l); assert.equal(kk.bediene('WU,' + w).ok, false, 'Schutzweiche ist verschlossen'); }
});
test('Creator: Fehler im Gleisplan und im Fahrplan nennt das Programm mit Ort oder Zug', () => {
  const p = bahnhof(); let q = structuredClone(p); q.kanten.push('13,1,1', '13,2,-1'); assert.ok(fehler(q).length);
  q = structuredClone(p); q.signale['6,2,ost'] = { art: 'haupt', name: 'A' }; assert.ok(fehler(q).length); q = structuredClone(p); q.zuege[1]!.gleis = q.zuege[0]!.gleis; const b = baue(q).befunde.find(x => x.art === 'fehler')!; assert.match(b.text, /besetzt/); assert.ok(b.zug !== undefined);
  for (const [tu, was] of [[(z: Bauplan['zuege'][0]) => { z.laenge = 700; }, /zu lang/], [(z: Bauplan['zuege'][0]) => { z.ab = z.an - 1; }, /Abfahrt/], [(z: Bauplan['zuege'][0]) => { z.nr = '10002'; }, /gibt es schon/], [(z: Bauplan['zuege'][0]) => { z.nach = ''; }, /endet hier/]] as const) { q = structuredClone(p); tu(q.zuege[0]!); assert.match(fehler(q).join(), was); }
  assert.ok(fehler(neuerPlan(ID, 'Leer')).length);
});
test('Creator: fremde Pläne werden streng geprüft', () => {
  const gut = () => JSON.parse(JSON.stringify(bahnhof())); assert.ok(liesPlan(gut()));
  const boese: ((p: any) => void)[] = [p => { p.id = '../../server'; }, p => { p.id = 'rottenburg'; }, p => { p.name = ''; }, p => { p.name = 'x'.repeat(51); }, p => { p.name = 'a\u0000b'; }, p => { p.bauart = '../x'; }, p => { p.spalten = 1e9; }, p => { p.kanten.push('99,1,0'); }, p => { p.kanten = Array(901).fill('0,0,0'); }, p => { p.signale['1,1,nord'] = { art: 'haupt', name: 'X' }; }, p => { p.signale['1,1,ost'] = { art: 'haupt', name: '<b>' }; }, p => { p.zuege[0].nr = 'x'; }, p => { p.zuege[0].an = NaN; }, p => { p.zuege[0].laenge = -5; }, p => { p.zuege[0].gattung = '__proto__'; }, p => { p.fahrstrassen['../x'] = {}; }, p => { p.zuege = Array(601).fill(p.zuege[0]); }, p => { p.format = 2; }, p => { p.gleise = []; }];
  for (const [i, b] of boese.entries()) { const p = gut(); b(p); assert.equal(liesPlan(p), null, `Fall ${i}`); } for (const x of [null, 1, 'x', [], {}]) assert.equal(liesPlan(x), null);
  const p = gut(); p.fremd = 'x'; p.zuege[0].fremd = 'x'; const l = liesPlan(p) as any; assert.equal(l.fremd, undefined); assert.equal(l.zuege[0].fremd, undefined);
});
test('Creator: umbenennen, verschieben, Züge wiederholen und wenden lassen', () => {
  const p = bahnhof(); p.fahrstrassen['A.N1'] = { aus: true }; const g = Object.entries(p.gleise).find(([, x]) => x.name === '1')![0], s = Object.entries(p.signale).find(([, x]) => x.name === 'N1')![0], st = Object.entries(p.strecken).find(([, x]) => x.kuerzel === 'ALT')![0], mit1 = p.zuege.filter(z => z.gleis === '1').length;
  assert.match(benenne(p, { art: 'gleis', kante: g }, '2')!, /vergeben/); assert.ok(benenne(p, { art: 'gleis', kante: g }, 'x')); assert.equal(benenne(p, { art: 'gleis', kante: g }, '7'), null); assert.equal(p.zuege.filter(z => z.gleis === '7').length, mit1); assert.equal(benenne(p, { art: 'signal', s }, 'N7'), null); assert.ok(p.fahrstrassen['A.N7']?.aus); assert.equal(benenne(p, { art: 'strecke', ort: st }, 'AF'), null); assert.ok(p.zuege.every(z => z.von !== 'ALT' && z.nach !== 'ALT')); fertig(p); assert.ok(!fertig(p).paket.fahrstrassen.some(f => f.id === 'A.N7'));
  const v = fertig(p).paket.fahrstrassen.length; assert.ok(verschiebe(p, 2, 1)); assert.equal(fertig(p).paket.fahrstrassen.length, v); assert.equal(verschiebe(p, 60, 0), false);
  p.zuege = [p.zuege[0]!]; p.zuege[0]!.nr = '5'; rueckfahrt(p, 0); assert.equal(p.zuege[1]!.nr, p.zuege[0]!.wird); fertig(p); assert.equal(wiederhole(p, 0, 120, 13 * 60), 8); fertig(p); assert.equal(new Set(p.zuege.map(z => z.nr)).size, 10); assert.equal(fahre(p).probleme.length, 0); loescheZug(p, 1); assert.match(fehler(p).join(), /endet hier/);
  const k = bahnhof(); for (const q of [...k.kanten]) radiere(k, q); assert.equal(Object.keys(k.signale).length, 0);
});
test('Creator: RIS und LeiDis kommen mit den erstellten Stellwerken zurecht, auch bei Durchfahrten', () => {
  const p = bahnhof({ gleise: 4, zweigleisig: true }); p.zuege[0]!.halt = false; p.zuege[0]!.ab = p.zuege[0]!.an; const { paket } = fertig(p), k = new Kern(paket, profil('l90')), zeit = p.zuege[0]!.an * 60; lenke(k, zeit + 30); const ris = JSON.stringify(risBild(k)), lei = JSON.stringify(leidisBild(k)); assert.match(ris, /10001/); assert.match(lei, /10001/);
  lenke(k, zeit + 1200); assert.ok(k.z.laeufe!['10001']!.fertig); assert.equal(fahre(p).probleme.length, 0);
});
test('Creator: Entwürfe auf diesem Rechner', t => {
  const d = mkdtempSync(join(tmpdir(), 'wst-')); t.after(() => rmSync(d, { recursive: true, force: true })); const w = new Werkstatt(d), id = w.frage({ tu: 'neu' }).id as string, p = bahnhof({}, 'l90', id);
  assert.ok(w.frage({ tu: 'speichere', plan: p }).ok); assert.equal((w.frage({ tu: 'liste' }) as any).entwuerfe[0].zuege, 36); assert.deepEqual(w.frage({ tu: 'lade', id }).plan, p); const q = w.probe(id); assert.ok('paket' in q && JSON.parse(q.paket).id === 'entwurf-' + id);
  for (const id of ['../konten', '..', 'x', '']) { assert.equal(w.frage({ tu: 'lade', id }).ok, false); assert.equal(w.frage({ tu: 'loesche', id }).ok, false); } assert.equal(w.frage({ tu: 'speichere', plan: { ...p, id: '../x' } }).ok, false); assert.ok(w.frage({ tu: 'loesche', id }).ok); assert.ok('fehler' in w.probe(id));
});

const PW = 'Weiche-19-Eyach', CHEF = 'chef@beispiel.test';
test('Creator: einreichen, prüfen, veröffentlichen, kaufen und zurücknehmen über Base44', async t => {
  const b = await base44Nachbau(), d = mkdtempSync(join(tmpdir(), 'b44w-')), k = new Base44({ app: 'app1', adresse: b.adresse, schnittstelle: b.adresse, anbieter: [] }, d); t.after(() => { b.zu(); rmSync(d, { recursive: true, force: true }); });
  const rein = async (name: string) => { const mail = `${name.toLowerCase()}@beispiel.test`, r = await k.frage('registrieren', { name, mail, passwort: PW, wiederholung: PW, zustimmung: true }, ''), a = await k.frage('bestaetigen', { vorgang: r.vorgang, code: '123456', bleiben: true }, ''); assert.ok(a.sitzung, a.text); return a as Required<typeof a>; };
  b.anlegen(CHEF, 'admin'); b.pw.set(CHEF, PW); const c0 = await k.frage('anmelden', { mail: CHEF, passwort: PW }, ''), chef = (await k.frage('benutzername', { vorgang: c0.vorgang, name: 'Kevin', zustimmung: true }, '')).sitzung!;
  const anna = await rein('Anna'), bernd = await rein('Bernd'), ich = async (s: string) => await k.frage('ich', {}, s) as any, werk = async (s: string) => (await ich(s)).stellwerke.find((x: any) => x.id === ID), plan = bahnhof();
  assert.equal((await k.frage('einreichen', { plan }, anna.sitzung)).ok, false, 'nur Ersteller'); assert.ok((await k.frage('rolle', { id: anna.konto.id, rolle: 'entwickler' }, chef)).ok);
  assert.equal((await k.frage('einreichen', { plan: { ...plan, zuege: [] } }, anna.sitzung)).ok, false); assert.ok((await k.frage('einreichen', { plan }, anna.sitzung)).ok); assert.ok((await k.frage('einreichen', { plan: { ...plan, text: 'neu' } }, anna.sitzung)).ok); assert.equal(b.daten.Einreichung!.length, 1, 'die neue Fassung ersetzt die offene');
  for (const f of ['einreichungen', 'einreichungPlan', 'veroeffentlichen', 'ablehnen', 'zuruecknehmen']) assert.equal((await k.frage(f, { id: 'x', plan, frei: true, stellwerk: ID }, anna.sitzung)).ok, false, f);
  const e = (await k.frage('einreichungen', {}, chef) as any).einreichungen; assert.equal(e.length, 1); assert.equal(e[0].autor, 'Anna'); assert.equal((await k.frage('einreichungPlan', { id: e[0].id }, chef) as any).plan.text, 'neu'); assert.equal(await werk(bernd.sitzung), undefined);
  assert.equal((await k.frage('veroeffentlichen', { id: e[0].id, frei: false, cent: 0 }, chef)).ok, false); const v = await k.frage('veroeffentlichen', { id: e[0].id, frei: false, cent: 499 }, chef); assert.ok(v.ok, v.text); assert.equal((await k.frage('meineEinreichungen', {}, anna.sitzung) as any).meine[0].zustand, 'veroeffentlicht');
  let w = await werk(bernd.sitzung); assert.deepEqual([w.cent, w.meins, w.geladen], [499, false, true]); assert.match(w.art, /von Anna/); assert.equal(await k.datei(bernd.sitzung, bernd.konto, ID), null, 'nicht gekauft'); assert.ok(await k.datei(chef, { ...bernd.konto, rolle: 'administrator' }, ID));
  assert.ok((await k.frage('freischalten', { id: bernd.konto.id, stellwerk: ID, an: true }, chef)).ok); assert.equal(JSON.parse((await k.datei(bernd.sitzung, bernd.konto, ID))!).id, ID); assert.equal((await werk(bernd.sitzung)).meins, true);
  // Aus dem Angebot: Käufer behalten es, andere sehen es nicht mehr.
  assert.ok((await k.frage('zuruecknehmen', { stellwerk: ID, aktiv: false }, chef)).ok); assert.equal((await werk(bernd.sitzung)).meins, true); assert.equal(await werk(anna.sitzung), undefined); assert.ok((await k.frage('zuruecknehmen', { stellwerk: ID, aktiv: true }, chef)).ok);
  assert.ok((await k.frage('angebot', { stellwerk: ID, frei: true, cent: 0 }, chef)).ok); assert.ok(await k.datei(anna.sitzung, anna.konto, ID), 'kostenlos für alle'); assert.ok((await k.frage('angebot', { stellwerk: ID, frei: false, cent: 299 }, chef)).ok); assert.equal(await k.datei(anna.sitzung, anna.konto, ID), null);
  // Ein anderer Ersteller kann das Stellwerk nicht überschreiben.
  await k.frage('rolle', { id: bernd.konto.id, rolle: 'entwickler' }, chef); assert.ok((await k.frage('einreichen', { plan: { ...plan, name: 'Fremd' } }, bernd.sitzung)).ok); const f = (await k.frage('einreichungen', {}, chef) as any).einreichungen[0]; assert.equal((await k.frage('veroeffentlichen', { id: f.id, frei: true }, chef)).ok, false); assert.equal((await werk(chef)).name, 'Waldheim'); assert.equal((await werk(chef)).cent, 299); assert.ok((await k.frage('ablehnen', { id: f.id, grund: 'Kennung vergeben' }, chef)).ok);
  const p = await k.frage('schutz', { mail: 'bernd@beispiel.test', passwort: PW }, chef) as any; assert.ok(p.sicher, JSON.stringify(p.pruefung)); assert.ok(p.pruefung.some((x: any) => /veröffentlichen/.test(x.text))); assert.ok(!b.daten.Katalog!.some(x => x.stellwerk === 'schutzpruefung'));
});
test('Creator: LeiDis nennt auch zweistellige Gleise', () => { const p = bahnhof(), g = Object.entries(p.gleise).find(([, x]) => x.name === '1')![0]; assert.equal(benenne(p, { art: 'gleis', kante: g }, '21'), null); const k = new Kern(fertig(p).paket, profil('l90')); lenke(k, k.zeit + 60); assert.match(JSON.stringify(leidisBild(k)), /"21"/); });
