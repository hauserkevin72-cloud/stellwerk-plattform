import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Spiel } from '../server/spiel.ts';
import { Kern } from '../kern/kern.ts';
import { beginne, rufeEntstoerer, schalteEreignisse, zeigeEreignisse } from '../kern/ereignisse.ts';
import type { Ereignis } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const neu = () => { const p = lies('../stellwerke/rottenburg.json'); p.fahrplan = []; return new Kern(p, lies('../profile/l90.json')); };
/** Modus an, aber ohne eigene Auswahl: der Test bestimmt das Ereignis. */
const mit = (x: Pick<Ereignis, 'art' | 'ort' | 'element'>, k = neu()) => { schalteEreignisse(k, true, 1); k.z.ereignisse!.naechstes = Infinity; beginne(k, x); return { k, e: k.z.ereignisse!.liste[0]! }; };
const ok = (k: Kern, b: string, kf = false) => { const a = k.bediene(b, kf); assert.ok(a.ok, `${b}: ${a.text}`); };
const ab = (k: Kern, b: string, grund: RegExp, kf = false) => { const a = k.bediene(b, kf); assert.equal(a.ok, false, b); assert.match(a.text, grund); };
const bis = (k: Kern, wann: () => boolean, s = 1800) => { for (let i = 0; i < s * 10; i++) { if (wann()) return; k.takt(); } assert.fail('Zustand nicht erreicht: ' + JSON.stringify(k.z.ereignisse)); };
const befehl = (k: Kern) => zeigeEreignisse(k).liste[0]?.befehl ?? null;
const meldet = (k: Kern, r: RegExp) => k.z.meldungen.some(m => r.test(m.text));

test('Ausgeschaltet geschieht nichts, eingeschaltet kommen Ereignisse, gleiche Saat ergibt dasselbe', () => {
  const k = neu(); k.laufe(7200); assert.equal(k.z.ereignisse, undefined); assert.equal(k.z.meldungen.length, 0);
  const lauf = (teilen: boolean) => { let m = neu(); schalteEreignisse(m, true, 7); m.laufe(900); if (teilen) m = new Kern(m.paket, m.profil, JSON.parse(JSON.stringify(m.z))); m.laufe(1800); return m.z; };
  const a = lauf(false); assert.ok(a.ereignisse!.nr >= 1); assert.deepEqual(JSON.parse(JSON.stringify(lauf(true))), JSON.parse(JSON.stringify(a)));
});

test('Streckensperrung: Ausfahrten beider Seiten gesperrt, Arbeiten beginnen nach Sperrung und enden vor dem Aufheben', () => {
  const { k, e } = mit({ art: 'bauarbeiten', ort: 'strecke', element: '291' }); k.laufe(60); assert.equal(e.phase, 'sperren'); assert.equal(befehl(k), 'ME,X,291');
  ok(k, '2N1.2TBIE'); k.laufe(1); ok(k, 'ME,X,291'); k.laufe(60); assert.equal(e.phase, 'sperren', 'eingestellte Ausfahrt verhindert den Beginn');
  ok(k, 'HAGT,2N1'); ok(k, 'FHA,2TBIE', true); k.laufe(1); assert.equal(e.phase, 'arbeit'); assert.equal(befehl(k), null);
  ab(k, '2N1.2TBIE', /Strecke ist gegen Befahren gesperrt/); k.z.strecken['4TRT']!.erlaubnis = 'eigen'; k.z.strecken['2TBIE']!.erlaubnis = 'nachbar'; ab(k, '4P1.4TRT', /gesperrt/);
  bis(k, () => e.phase === 'fertig'); assert.equal(befehl(k), 'ML,X,291'); ok(k, 'ML,X,291', true); k.laufe(1); assert.deepEqual(k.z.ereignisse!.liste, []); ok(k, '4P1.4TRT');
});

test('Gesperrte Strecke hält auch den Nachbarn zurück', () => {
  const k = neu(); k.paket.fahrplan = [{ nr: '7', gattung: 'RB', von: '1TT', nach: '5TH', gleis: '101', einbruch: k.zeit + 5, abfahrt: k.zeit, laenge: 55, achsen: 16, vmax: 100 }]; k.z.offen = ['7'];
  ok(k, 'ME,X,181'); k.laufe(60); assert.equal(k.z.zuege.length, 0); ok(k, 'ML,X,181', true); k.laufe(1); assert.equal(k.z.zuege.length, 1);
});

test('Sperrung zu früh aufgehoben oder Zug in der Arbeitsstelle: Störungsmeldung, Restzeit bleibt', () => {
  const { k, e } = mit({ art: 'bauarbeiten', ort: 'gleis', element: '203' }); const ganz = e.rest; ok(k, 'ME,X,203'); k.laufe(60); ok(k, 'ML,X,203', true); k.laufe(1);
  assert.equal(e.phase, 'sperren'); assert.ok(e.rest < ganz); assert.ok(meldet(k, /während der Arbeiten aufgehoben/));
  ok(k, 'ME,X,203'); k.laufe(1); k.setzeZug({ nr: '9', art: 'zug', richtung: 'ost', laenge: 55, achsen: 16, vmax: 90, abschnitt: '203', mitte: true }); k.laufe(5); assert.equal(k.z.meldungen.filter(m => /Zug 9 fährt in die Arbeitsstelle/.test(m.text)).length, 1);
});

test('Bauarbeiten an Signal und Weiche, ohne Sperrung zieht der Bautrupp ab', () => {
  const s = mit({ art: 'bauarbeiten', ort: 'signal', element: '2A' }); ok(s.k, befehl(s.k)!); s.k.laufe(1); assert.equal(s.e.phase, 'arbeit'); ab(s.k, '2A.2N1', /gesperrt/); bis(s.k, () => s.e.phase === 'fertig'); ok(s.k, befehl(s.k)!, true);
  const w = mit({ art: 'bauarbeiten', ort: 'weiche', element: '2W4' }); ok(w.k, befehl(w.k)!); w.k.laufe(1); ab(w.k, '2F.2P1', /gesperrt/); bis(w.k, () => w.e.phase === 'fertig'); ok(w.k, befehl(w.k)!, true); w.k.laufe(1); ok(w.k, '2F.2P1');
  const o = mit({ art: 'bauarbeiten', ort: 'gleis', element: '203' }); o.k.laufe(1801); assert.equal(o.k.z.ereignisse!.liste.length, 0); assert.ok(meldet(o.k, /abgesagt/));
});

test('Weichenstörung: Entstörer rufen, sperren, reparieren, umstellen', () => {
  const { k, e } = mit({ art: 'weiche', ort: 'weiche', element: '2W1' }); k.laufe(600); assert.equal(e.phase, 'offen', 'ohne Meldung kommt niemand');
  ok(k, 'WU,2W1'); k.laufe(7); assert.equal(k.z.weichen['2W1']!.lage, null);
  assert.ok(rufeEntstoerer(k, e.nr).ok); assert.equal(rufeEntstoerer(k, e.nr).ok, false); bis(k, () => e.phase === 'sperren'); ok(k, befehl(k)!); bis(k, () => e.phase === 'fertig'); ok(k, befehl(k)!, true); ok(k, 'WU,2W1'); k.laufe(7); assert.ok(k.z.weichen['2W1']!.lage); assert.equal(k.z.ereignisse!.liste.length, 0);
});

test('Signalstörung: Fahrstraße festgelegt, Signal bleibt Halt, Ersatzsignal geht', () => {
  const { k } = mit({ art: 'signal', ort: 'signal', element: '2N1' }); ok(k, '2N1.2TBIE'); k.laufe(60); assert.equal(k.z.fahrstrassen[0]!.phase, 'festgelegt'); assert.equal(k.z.signale['2N1']!.begriff, 'Halt');
  ok(k, 'EE1,2N1', true); k.takt(); assert.equal(k.z.signale['2N1']!.begriff, 'Zs1');
  schalteEreignisse(k, false); k.laufe(61); assert.equal(k.z.signale['2N1']!.begriff, 'Ks1');
});

test('Gestörter Bahnübergang: nur Hilfsfreimeldung bringt das Signal in Fahrt', () => {
  const { k, e } = mit({ art: 'bue', ort: 'bue', element: 'BU59.6' }); ok(k, '2N1.2TBIE'); k.laufe(120); assert.equal(k.z.bue['BU59.6']!.zu, false); assert.equal(k.z.signale['2N1']!.begriff, 'Halt');
  ok(k, 'UHF,BU59.6', true); k.laufe(2); assert.equal(k.z.signale['2N1']!.begriff, 'Ks1'); rufeEntstoerer(k, e.nr); bis(k, () => !k.z.ereignisse!.liste.length); k.laufe(1); assert.equal(k.z.bue['BU59.6']!.zu, true);
});

test('Achszählstörung: besetzt ohne Zug, Grundstellung behebt sie; Ausschalten räumt auf', () => {
  const { k, e } = mit({ art: 'achszaehler', ort: 'gleis', element: '201' }); ab(k, '2A.2N1', /besetzt/); assert.equal(rufeEntstoerer(k, e.nr).ok, false); assert.equal(befehl(k), 'AZG,201'); ok(k, 'AZG,201', true); k.laufe(1); assert.equal(k.z.ereignisse!.liste.length, 0); ok(k, '2A.2N1');
  const m = mit({ art: 'achszaehler', ort: 'gleis', element: '201' }).k; schalteEreignisse(m, false); assert.equal(m.belegt('201'), false); assert.deepEqual(zeigeEreignisse(m), { an: false, liste: [] });
});

test('Dauerlauf: viele Zufallsereignisse in beiden Stellwerken lassen sich mit den angezeigten Befehlen abarbeiten', () => {
  const arten = new Set<string>();
  for (const [s, b] of [['rottenburg', 'l90'], ['lindental', 'siemens']]) for (let saat = 1; saat <= 4; saat++) {
    const p = lies(`../stellwerke/${s}.json`); p.fahrplan = []; const k = new Kern(p, lies(`../profile/${b}.json`)); schalteEreignisse(k, true, saat);
    for (let i = 0; i < 6 * 3600; i++) {
      k.laufe(1); if (i % 20) continue;
      for (const e of k.z.ereignisse!.liste) arten.add(e.art + e.ort);
      for (const e of zeigeEreignisse(k).liste) { if (e.rufen) rufeEntstoerer(k, e.nr); if (e.befehl) { const a = k.bediene(e.befehl, true); assert.ok(a.ok, `${s}: ${e.befehl} ${a.text}`); } }
      for (const w of k.paket.weichen) if (k.z.weichen[w.id]!.lage === null && !k.z.weichen[w.id]!.gestoert && k.z.weichen[w.id]!.rest <= 0) ok(k, 'WU,' + w.id);
    }
    assert.ok(k.z.ereignisse!.nr > 15, String(k.z.ereignisse!.nr)); assert.ok(!meldet(k, /abgesagt|unterbrochen|Arbeitsstelle/));
  }
  assert.equal(arten.size, 8, [...arten].join());
});

test('Echtzeit: Der Schalter bleibt nach Pause und Tageswechsel an, laufende Ereignisse enden', t => {
  const ordner = mkdtempSync(join(tmpdir(), 'stw-')), wurzel = fileURLToPath(new URL('..', import.meta.url)); t.after(() => rmSync(ordner, { recursive: true, force: true }));
  let uhr = Date.parse('2027-01-04T10:00:00+01:00'); const neuesSpiel = () => new Spiel(wurzel, ordner, 'rottenburg', () => new Date(uhr)), s = neuesSpiel();
  assert.equal(zeigeEreignisse(s.kern).an, false); s.handle('ereignisse', true); beginne(s.kern, { art: 'bauarbeiten', ort: 'gleis', element: '203' }); s.speichere();
  uhr += 30_000; s.laufe(30); assert.equal(s.kern.z.ereignisse!.liste.length, 1); s.speichere();
  assert.equal(neuesSpiel().kern.z.ereignisse!.liste.length, 1, 'kurz zu: geht weiter');
  uhr += 3_600_000; assert.deepEqual(zeigeEreignisse(neuesSpiel().kern), { an: true, liste: [] }, 'lange zu: neuer Dienst');
  uhr += 24 * 3_600_000; s.laufe(1); assert.deepEqual(zeigeEreignisse(s.kern), { an: true, liste: [] });
  s.handle('ereignisse', false); uhr += 3_600_000; s.laufe(1); assert.equal(zeigeEreignisse(s.kern).an, false);
});
