import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Kern } from '../kern/kern.ts';
import { flanke } from '../kern/flankenschutz.ts';
import { anbietefelder, anzeige } from '../kern/zugnummern.ts';
import type { Stellwerkspaket } from '../kern/typen.ts';

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
/** Ein Zug von Tübingen nach Horb, er kommt in drei Minuten. */
const neu = () => { const p = json('../stellwerke/rottenburg.json') as Stellwerkspaket; p.fahrplan = [{ nr: '22801', gattung: 'RB', von: '1TT', nach: '5TH', gleis: '102', einbruch: p.beginn + 180, abfahrt: p.beginn, laenge: 55, achsen: 16, vmax: 90 }]; return new Kern(p, json('../profile/l90.json')); };
const ok = (k: Kern, t: string) => { const a = k.bediene(t, true); assert.ok(a.ok, `${t}: ${a.text}`); }, ab = (k: Kern, t: string, m: RegExp) => { const a = k.bediene(t, true); assert.equal(a.ok, false, t); assert.match(a.text, m); };

test('ANN: angebotener Zug behält nach der Annahme seine Nummer', () => {
  const k = neu(); ab(k, 'ANN,1TT', /kein Zug angeboten/); ab(k, 'ANN,1TRT', /Anbietefeld/); k.laufe(70);
  assert.deepEqual(anbietefelder(k)['1TT'], [{ zn: '22801', art: 'ein', angenommen: false }]); assert.ok(k.z.meldungen.some(m => m.text === 'Zug 22801 von Tübingen angeboten'));
  ok(k, 'ANN,1TT'); ab(k, 'ANN,1TT', /bereits angenommen/); assert.ok(anbietefelder(k)['1TT']![0]!.angenommen);
  k.laufe(115); assert.equal(anzeige(k.z.zuege[0]!), '22801'); assert.deepEqual(anbietefelder(k)['1TT'], []);
});

test('Ohne ANN oder nach LOE kommt eine Fehlernummer, ERS setzt die richtige ein', () => {
  for (const geloescht of [false, true]) {
    const k = neu(); k.laufe(70); if (geloescht) { ok(k, 'ANN,1TT'); ok(k, 'LOE,1TT'); ab(k, 'LOE,1TT', /kein Zug/); } k.laufe(115);
    const z = k.z.zuege[0]!; assert.equal(anzeige(z), 'F001'); assert.equal(z.nr, '22801'); ab(k, 'ANB,181,5TH', /nicht bekannt, zuerst ERS/); ab(k, 'ERS,181,', /Zugnummer eingeben/); ab(k, 'ERS,102,22801', /kein Zug/);
    ok(k, 'ERS,181,4711'); assert.equal(anzeige(z), '4711'); ok(k, 'ERS,181,22801'); assert.equal(anzeige(z), '22801'); assert.equal(z.zn, undefined);
    ok(k, 'LOE,181'); assert.equal(anzeige(z), ''); ab(k, 'LOE,181', /keine Zugnummer/); ab(k, 'ANB,181,5TH', /zuerst ERS/); ok(k, 'ERS,181,22801');
  }
});

test('ANB: Nachbar nimmt an und gibt die Erlaubnis, LOE nimmt das Angebot zurück', () => {
  const k = neu(); k.paket.fahrplan[0]!.einbruch = k.zeit + 9999; k.setzeZug({ nr: '22801', art: 'zug', richtung: 'west', laenge: 55, achsen: 16, vmax: 90, abschnitt: '502', haltIn: '502', plan: '22801', mitte: true }); k.z.offen = [];
  const s = k.z.strecken['5TH']!; k.laufe(60); assert.equal(s.erlaubnis, 'nachbar', 'ohne Angebot keine Erlaubnis'); ab(k, '5N2.5TH', /Erlaubnis fehlt/); ab(k, 'ANB,502,1TT', /fährt nicht nach/); ab(k, 'ANB,502', /Anbietefeld/);
  ok(k, 'ANB,502,5TH'); ab(k, 'ANB,502,5TH', /bereits angeboten/); ok(k, 'LOE,5TH'); k.laufe(20); assert.equal(s.erlaubnis, 'nachbar');
  ok(k, 'ANB,502,5TH'); assert.equal(anbietefelder(k)['5TH']![0]!.angenommen, false); k.laufe(10); assert.ok(anbietefelder(k)['5TH']![0]!.angenommen); assert.equal(s.erlaubnis, 'eigen'); ok(k, '5N2.5TH');
});

test('Flankenschutz: jede Zugstraße jedes Stellwerks hat an jeder Weiche ein Schutzsignal', () => {
  for (const f of readdirSync(new URL('../stellwerke/', import.meta.url))) { const p = json('../stellwerke/' + f) as Stellwerkspaket;
    for (const d of p.fahrstrassen) if (d.art === 'zug') { const w = flanke(p, d, d.fahrweg); assert.deepEqual([...w.offen, ...flanke(p, d, d.durchrutschweg).offen], [], `${f} ${d.id}`); assert.ok(w.signale.every(s => d.flankenschutz.includes(s)), `${f} ${d.id}`); } }
});

test('Flankenschutz gilt auch im Durchrutschweg und für den Raum bis zum Schutzsignal', () => {
  const k = neu(); k.z.signale['2P2']!.begriff = 'Zs1'; k.z.signale['2P2']!.zsBis = 1e9; ab(k, '2F.2P1', /Flankenschutz durch 2P2/); k.z.signale['2P2']!.begriff = 'Halt';
  ok(k, '2A.2N1'); k.laufe(5); assert.equal(k.z.signale['2A']!.begriff, 'Ks2'); k.z.signale['2N3']!.begriff = 'Zs1'; k.z.signale['2N3']!.zsBis = 1e9; k.laufe(1); assert.equal(k.z.signale['2A']!.begriff, 'Halt');
  const q = neu(); ok(q, '2A.2N1'); q.laufe(5); q.z.abschnitte['2W2']!.zaehler = 2; q.laufe(1); assert.equal(q.z.signale['2A']!.begriff, 'Halt'); assert.ok(q.z.meldungen.some(m => /Flankenschutzraum 2W2 ist besetzt/.test(m.text)));
});
