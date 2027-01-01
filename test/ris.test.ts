import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kern } from '../kern/kern.ts';
import { risBild, risEingabe } from '../kern/ris.ts';
import { uebernimm } from '../kern/echtzeit.ts';
import { fahreBis } from '../kern/automatik.ts';
import { zuglage } from '../kern/zuglage.ts';

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
/** Betriebsbeginn um 4:50 Uhr, kurz vor dem ersten Zug. */
const neu = () => { const k = new Kern(json('../stellwerke/rottenburg.json'), json('../profile/l90.json')); k.z.takt = (17400 - k.paket.beginn) * 10; return k; };
const plan = (k: Kern, nr: string) => k.paket.fahrplan.find(p => p.nr === nr)!;
const ok = (k: Kern, w: Record<string, unknown>) => { const a = risEingabe(k, w); assert.ok(a.ok, a.text); return a; }, nein = (k: Kern, w: Record<string, unknown>, m: RegExp) => { const a = risEingabe(k, w); assert.equal(a.ok, false); assert.match(a.text, m); };
const fahrt = (k: Kern, nr: string) => risBild(k).fahrten.find(f => f.nr === nr)!;
/** Stellt jede Fahrstraße rechtzeitig, damit Züge durchfahren. */
function fahre(k: Kern, sekunden: number) {
  const strecken = k.paket.strecken, stelle = (f: string) => { if (k.z.fahrstrassen.some(q => q.id === f)) return; const a = k.bediene(f); if (/Erlaubnis fehlt/.test(a.text)) { const g = strecken.find(s => s.id === f.split('.')[1]!)?.gegen; if (g) k.bediene('EA,' + g); else { const z = k.z.zuege.find(x => plan(k, x.plan!).nach === f.split('.')[1]); if (z && !k.z.zn?.aus[z.nr]) k.bediene(`ANB,${z.spur.at(-1)},${f.split('.')[1]}`); } } };
  for (let i = 0; i < sekunden; i++) {
    k.laufe(1); if (i % 60 === 0) for (const s of strecken) if (!s.gegen) k.bediene('ANN,' + s.id);
    for (const x of k.z.zuege) {
      const p = plan(k, x.plan!), ort = x.spur.at(-1)!, west = x.richtung === 'west', s = strecken.find(q => q.abschnitt === ort && q.seite === (west ? 'ost' : 'west'));
      const gleis = (b: string) => (p.halte!.find(h => h.gleis[0] === b && !h.halt) ?? p.durchfahrten?.find(h => h.gleis[0] === b))?.gleis.at(-1) ?? '1';
      if (s) stelle(west ? `${s.bahnhof}A.${s.bahnhof}N${gleis(s.bahnhof!)}` : `${s.bahnhof}F.${s.bahnhof}P${gleis(s.bahnhof!)}`);
      if (/^.0.$/.test(ort)) stelle(`${ort[0]}${west ? 'N' : 'P'}${ort.at(-1)}.${strecken.find(q => q.bahnhof === ort[0] && q.seite === (west ? 'west' : 'ost'))!.id}`);
    }
  }
}

test('RIS: Haltausfall lässt den Zug durchfahren, die übrigen Halte bleiben', () => {
  const k = neu(), p = plan(k, '32500'), i = (n: string) => p.halte!.findIndex(h => (h.halt ?? h.gleis) === n), bad = i('Bad Niedernau'), bier = i('402');
  ok(k, { art: 'haltausfall', zug: p.nr, halte: [bad, bier], an: true }); assert.deepEqual(fahrt(k, p.nr).halte.filter(h => h.ausfall).map(h => h.name), ['Bieringen', 'Bad Niedernau']);
  fahre(k, 2100); const l = k.z.laeufe![p.nr]!; assert.ok(l.fertig, 'Zug ist durch');
  assert.deepEqual(p.halte!.map((_, n) => l.halte[n]?.an !== undefined), p.halte!.map((_, n) => n !== bad && n !== bier)); assert.ok(Math.abs(zuglage(k, p)[1]) < 180);
  nein(k, { art: 'haltausfall', zug: p.nr, halte: [0], an: true }, /durchgefahren/);
});
test('RIS: Ohne Eingabe hält derselbe Zug überall, ein Haltausfall lässt sich unterwegs zurücknehmen', () => {
  const k = neu(), p = plan(k, '32500'), bad = p.halte!.findIndex(h => h.halt === 'Bad Niedernau');
  ok(k, { art: 'haltausfall', zug: p.nr, halte: [bad], an: true }); fahre(k, 900); assert.ok(k.z.zuege.some(z => z.plan === p.nr)); nein(k, { art: 'ausfall', zug: p.nr, an: true }, /schon unterwegs/); nein(k, { art: 'prognose', zug: p.nr, halte: [0], minuten: 5 }, /hinter sich/);
  ok(k, { art: 'haltausfall', zug: p.nr, halte: [bad], an: false }); assert.equal(k.z.ris!.fahrten[p.nr], undefined); fahre(k, 1200); assert.ok(p.halte!.every((_, n) => k.z.laeufe![p.nr]!.halte[n]?.an !== undefined));
});
test('RIS: Ein ausgefallener Zug kommt nicht, sein Folgezug fällt mit aus, beides ist umkehrbar', () => {
  const k = neu(); nein(k, { art: 'ausfall', zug: '32550', an: true }, /entsteht aus Zug 32551/); ok(k, { art: 'ausfall', zug: '32551', an: true });
  assert.ok(k.z.ris!.fahrten['32550']!.ausfall); assert.equal(zuglage(k, plan(k, '32551'))[0], 'a'); fahre(k, 2400); assert.ok(k.z.offen.includes('32551') && !k.z.laeufe?.['32551']); assert.ok(k.z.laeufe?.['32500'], 'andere Züge fahren weiter');
  ok(k, { art: 'ausfall', zug: '32551', an: false }); assert.deepEqual(k.z.ris!.fahrten, {}); assert.ok(k.z.meldungen.some(m => /bittet um die Erlaubnis für Zug 32551/.test(m.text))); assert.ok(k.bediene('EA,1TT').ok); k.laufe(60); assert.ok(!k.z.offen.includes('32551'));
});
test('RIS: Prognose wirkt auf folgende Halte, Störung begründet, Zustand übersteht das Speichern', () => {
  let k = neu(); const nr = '3851', n = plan(k, nr).halte!.findIndex(h => h.gleis === '201');
  ok(k, { art: 'prognose', zug: nr, halte: [n], minuten: 12 }); const h = fahrt(k, nr).halte; assert.equal(h.find(x => x.nr === n - 1)!.spaetAb, 0); assert.ok(h.filter(x => x.nr >= n || x.name === 'Horb').every(x => x.von === 'hand')); assert.deepEqual(h.filter(x => x.nr >= n).map(x => [x.spaetAn, x.spaetAb]), [[12, 8], [8, 8], [8, 8], [8, 8], [8, 8]], 'Aufenthalt von vier Minuten baut Verspätung ab');
  ok(k, { art: 'gleis', zug: nr, halte: [n], gleis: '202' }); assert.equal(fahrt(k, nr).halte.find(x => x.nr === n)!.gleisNeu, '202'); nein(k, { art: 'gleis', zug: nr, halte: [n], gleis: '101' }, /gibt es an diesem Halt nicht/);
  ok(k, { art: 'prognose', zug: nr, halte: [0], minuten: 4 }); ok(k, { art: 'stoerung', grund: 34, text: 'Signal 2A' }); assert.equal(fahrt(k, nr).grund, 34); ok(k, { art: 'grund', zug: nr, halte: [1, 2], grund: 31 }); assert.deepEqual(fahrt(k, nr).halte.filter(x => x.nr >= 0).map(x => x.grund), [34, 31, 31, 34, 34, 34]);
  ok(k, { art: 'qualitaet', zug: nr, schluessel: [85, 85, 1234] }); assert.deepEqual(fahrt(k, nr).qualitaet, [85]);
  const vorher = JSON.stringify(risBild(k)); k = new Kern(k.paket, k.profil, JSON.parse(JSON.stringify(k.z))); assert.equal(JSON.stringify(risBild(k)), vorher); ok(k, { art: 'stoerungEnde', nr: 1 }); assert.equal(risBild(k).stoerungen.length, 0);
});
test('RIS: Unsinnige Eingaben werden abgelehnt und ändern nichts', () => {
  const k = neu(); for (const w of [{}, { art: 'x', zug: '3851' }, { art: 'ausfall', zug: '__proto__', an: true }, { art: 'prognose', zug: '3851', halte: [0], minuten: 1.5 }, { art: 'prognose', zug: '3851', halte: [99], minuten: 5 }, { art: 'grund', zug: '3851', halte: [0], grund: 'constructor' }, { art: 'mitarbeiter', zug: '3851', an: ['toString'], text: 'x' }, { art: 'mitarbeiter', zug: '3851', an: ['tf'], text: ' ' }, { art: 'stoerung', grund: 1 }, { art: 'haltausfall', zug: '32551', halte: [0], an: true }]) assert.equal(risEingabe(k, w).ok, false, JSON.stringify(w)); assert.deepEqual(k.z.ris!.fahrten, {});
});
test('RIS: Eingaben gelten nach einer Pause am selben Tag weiter, auch für die Automatik', () => {
  const p = json('../stellwerke/rottenburg.json'), profil = json('../profile/l90.json'), k = uebernimm(p, profil, '2027-01-14', 9 * 3600), halt = plan(k, '32516').halte!.findIndex(h => h.gleis === '402');
  ok(k, { art: 'ausfall', zug: '32515', an: true }); ok(k, { art: 'haltausfall', zug: '32516', halte: [halt], an: true });
  const spaeter = uebernimm(p, profil, '2027-01-14', 11 * 3600, k.z.ris); assert.equal(spaeter.z.laeufe!['32515'], undefined); assert.ok(spaeter.z.laeufe!['32516']!.fertig); assert.equal(spaeter.z.laeufe!['32516']!.halte[halt]?.an, undefined); assert.deepEqual(spaeter.z.meldungen.filter(m => m.art === 'stoerung'), []);
});
test('RIS: IST-Meldungen an jeder Betriebsstelle, auch bei Durchfahrt, und danach gilt wieder die automatische Prognose', () => {
  const k = neu(), nr = '32500'; assert.deepEqual([fahrt(k, nr).ist, fahrt(k, nr).halte.every(h => h.von === '')], [[], true]);
  fahreBis(k, 17700); assert.deepEqual(fahrt(k, nr).ist, [{ zeit: 17640, ort: 'Horb', code: 'TH', art: 'Abfahrt', spaet: 0 }]); assert.equal(fahrt(k, nr).halte[2]!.von, 'auto');
  ok(k, { art: 'prognose', zug: nr, halte: [2], minuten: 20 }); const bier = () => fahrt(k, nr).halte.find(h => h.name === 'Bieringen')!; assert.deepEqual([bier().von, bier().spaetAb], ['hand', 20]);
  fahreBis(k, 18400); assert.equal(fahrt(k, nr).ist[0]!.ort, 'Eyach'); assert.deepEqual([bier().von, bier().spaetAb], ['auto', 0]); nein(k, { art: 'gleis', zug: nr, halte: [0], gleis: '502' }, /hinter sich/);
  fahreBis(k, 20400); const f = fahrt(k, nr); assert.equal(f.stand, 'x'); assert.deepEqual(f.ist.map(i => `${i.ort} ${i.art}`).reverse().filter(x => !/Ankunft/.test(x)), ['Horb Abfahrt', 'Mühlen Abfahrt', 'Eyach Abfahrt', 'Bieringen Abfahrt', 'Bad Niedernau Abfahrt', 'Rottenburg Abfahrt', 'Kiebingen Abfahrt', 'Kilchberg Durchfahrt']); assert.equal(f.ist[0]!.ort, 'Tübingen Hbf'); assert.equal(f.ist.find(i => i.art === 'Durchfahrt')!.code, 'TKC');
});
test('RIS: Gestellte Fahrstraße meldet den Gleiswechsel, Mitarbeiterkommunikation zeigt nur den eingegebenen Text', () => {
  const k = neu(), nr = '32500'; k.laufe(490); assert.ok(k.z.zuege.some(z => z.plan === nr)); const eyach = () => fahrt(k, nr).halte.find(h => h.name === 'Eyach')!.gleisNeu;
  assert.equal(eyach(), undefined); assert.ok(k.bediene('5F.5P2').ok); assert.equal(eyach(), '502');
  ok(k, { art: 'mitarbeiter', zug: nr, an: ['tf', 'tp'], text: 'Kreuzung in Eyach' }); ok(k, { art: 'gleis', zug: nr, halte: [4], gleis: '201', intern: 'Bitte ansagen' }); const n = () => fahrt(k, nr).nachrichten;
  assert.deepEqual(n().map(m => m.text), ['Bitte ansagen', 'Kreuzung in Eyach']);
});
