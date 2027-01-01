import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kern } from '../kern/kern.ts';
import { Funk } from '../kern/funk.ts';
import { beginne, schalteEreignisse } from '../kern/ereignisse.ts';
import { findeZug, hoere, sprechform } from '../kern/sprache.ts';
import type { Entwurf } from '../kern/befehle.ts';
import type { FahrplanEintrag, Stellwerkspaket } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const G = (nr: string, x: Partial<FahrplanEintrag> = {}): FahrplanEintrag => ({ nr, gattung: 'RB', von: '1TT', nach: '5TH', gleis: '201', einbruch: 99999, abfahrt: 99999, laenge: 55, achsen: 16, vmax: 120, halte: [{ gleis: '201', abfahrt: 99999 }], ...x });
function neu(fahrplan: FahrplanEintrag[] = []) {
  const p: Stellwerkspaket = lies('../stellwerke/rottenburg.json'); p.fahrplan = fahrplan; p.beginn = 21600; const k = new Kern(p, lies('../profile/l90.json')), f = new Funk(k); k.z.offen = fahrplan.filter(x => x.einbruch < 99999).map(x => x.nr);
  const laufe = (s: number) => { for (let i = 0; i < s * 10; i++) { k.takt(); f.takt(); } };
  const bis = (wann: () => unknown, max = 900) => { for (let i = 0; i < max * 10; i++) { if (wann()) return; k.takt(); f.takt(); } assert.fail('nicht erreicht: ' + JSON.stringify({ z: k.z.zuege, f: k.z.funk, m: k.z.meldungen.slice(-3) })); };
  const ok = (b: string, kf = false) => { const a = k.bediene(b, kf); assert.ok(a.ok, `${b}: ${a.text}`); }, letztes = () => f.z.gespraech!.worte.filter(w => w.wer === 'partner').at(-1)!.text;
  return { k, f, laufe, bis, ok, letztes, ruf: (nr: string, art = 'zug') => { f.waehle(art, nr); laufe(7); assert.equal(f.z.gespraech?.phase, 'spricht'); } };
}
const steht = (k: Kern, abschnitt: string, x: { nr?: string; laenge?: number; richtung?: 'ost' | 'west'; haltIn?: string } = {}) => k.setzeZug({ nr: x.nr ?? '61002', art: 'zug', richtung: x.richtung ?? 'ost', laenge: x.laenge ?? 200, achsen: 40, vmax: 90, abschnitt, plan: x.nr ?? '61002', mitte: true, ...(x.haltIn ? { haltIn: x.haltIn } : {}) });

test('Ziffern werden einzeln gesprochen und einzeln gesprochene Ziffern verstanden', () => {
  assert.equal(sprechform('Zug 12235 steht in Gleis 2.'), 'Zug eins zwo zwo drei fünf steht in Gleis zwo.');
  assert.equal(sprechform('Kennung TRT-001-5 am Esig 2A, km 59,6'), 'Kennung Tango Romeo Tango, null null eins, fünf am Einfahrsignal zwo Alpha, Kilometer fünf neun Komma sechs');
  assert.deepEqual(hoere('Zug zwo zwo acht null eins').zahlen, ['22801']); assert.deepEqual(hoere('Zug zweiundzwanzigtausendachthunderteins').zahlen, ['22801']);
  assert.deepEqual(hoere('Zug zu 358 Kirchberg voraussichtlich ab 5.8.').zahlen, ['2358', '58']); assert.deepEqual(hoere('von Gleis 3 zu Gleis 2').gleise.map(g => g.nr), ['3', '2']);
  assert.deepEqual(hoere('Sie rangieren von Gleis III nach Gleis zu').gleise, [{ nr: '3', rolle: 'von' }, { nr: '2', rolle: 'nach' }]);
  assert.deepEqual(hoere('nach Gleis zwo statt Gleis eins').gleise, [{ nr: '2', rolle: 'nach' }, { nr: '1', rolle: 'statt' }]); assert.equal(hoere('noch zehn Minuten').minuten, 10);
  assert.equal(findeZug(['2280'], ['22801', '19005']), '22801'); assert.equal(findeZug(['2280'], ['22801', '22802']), null);
});

test('Lokführer ruft spätestens fünf Minuten nach dem Halt an und wartet nach der Auskunft', () => {
  const { k, f, bis, laufe, letztes } = neu(); k.setzeZug({ nr: '22801', art: 'zug', richtung: 'west', laenge: 55, achsen: 16, vmax: 120, abschnitt: '191' });
  bis(() => k.z.zuege[0]!.v === 0 && k.z.takt > 50); laufe(60); assert.equal(f.z.anrufe.length, 0); bis(() => f.z.anrufe.length, 241);
  f.annehmen(); f.sage('Fahrdienstleiter Rottenburg'); assert.match(letztes(), /Zug 22801.*vor dem Halt zeigenden Signal 2A/);
  f.sage('Sie warten auf die Kreuzung mit Zug eins neun null null fünf, noch zehn Minuten'); assert.match(letztes(), /^Ich wiederhole: .*warte die Kreuzung.*10 Minuten/); f.sage('Richtig'); bis(() => !f.aktiv, 20);
  laufe(600); assert.equal(f.z.anrufe.length, 0); bis(() => f.z.anrufe.length, 300);
});

test('Nicht angenommener Anruf kommt wieder', () => {
  const { k, f, bis } = neu(); steht(k, '191', { richtung: 'west' }); bis(() => f.z.anrufe.length, 320); bis(() => !f.z.anrufe.length, 62); assert.equal(f.z.verlauf.at(-1)!.art, 'verpasst'); bis(() => f.z.anrufe.length, 62);
});

test('Gleiswechsel gilt erst nach Wiederholung und Bestätigung', () => {
  const { k, f, ruf, letztes } = neu([G('22801')]); steht(k, '191', { nr: '22801', richtung: 'west', laenge: 55, haltIn: '201' });
  ruf('22801'); f.sage('Sie fahren heute nach Gleis zwo statt Gleis eins'); assert.match(letztes(), /wiederhole: Zug 22801 fährt in Rottenburg nach Gleis 2 statt Gleis 1/); assert.equal(k.z.zuege[0]!.haltIn, '201');
  f.sage('Nein, falsch'); f.auflegen(); assert.equal(k.z.zuege[0]!.haltIn, '201');
  ruf('22801'); f.sage('Gleis 7'); assert.match(letztes(), /gibt es in Rottenburg nicht/); f.sage('Gleis 2'); f.sage('Ja, richtig'); assert.equal(k.z.zuege[0]!.haltIn, '202');
});

test('Zug meldet sich, wenn er ohne Mitteilung in ein anderes Gleis kommt', () => {
  const lauf = (sagen: boolean) => { const { k, f, ruf, bis, ok, laufe } = neu([G('22801')]); steht(k, '191', { nr: '22801', richtung: 'west', laenge: 55, haltIn: '201' }); if (sagen) { ruf('22801'); f.sage('nach Gleis 2'); f.sage('richtig'); } ok('2A.2N2'); bis(() => k.z.zuege[0]!.steht, 200); laufe(3); return f.z.anrufe.map(a => a.anliegen.typ); };
  assert.deepEqual(lauf(false), ['gleis']); assert.deepEqual(lauf(true), []);
});

test('Rangieren: Auftrag, Wiederholung, Sh 1, Zustimmung an der Halttafel, Fertigmeldung', () => {
  const { k, f, ruf, bis, ok, laufe, letztes } = neu([G('61002', { gattung: 'G', laenge: 380, halte: [{ gleis: '203', abfahrt: 99999 }] })]); steht(k, '203', { laenge: 380, haltIn: '203' }); laufe(5); const x = k.z.zuege[0]!;
  ok('2P3-G221X'); laufe(20); assert.equal(k.z.signale['2P3']!.begriff, 'Sh1'); assert.equal(x.v, 0); assert.equal(x.spur.at(-1), '203');
  ruf('61002'); f.sage('Sie rangieren von Gleis drei über die Rangierhalttafel nach Gleis zwo'); assert.match(letztes(), /wiederhole: Rangierfahrt von Gleis 3 .* nach Gleis 2/); laufe(3); assert.equal(x.art, 'zug');
  f.sage('Ja, das ist richtig'); bis(() => f.z.rang['61002']?.phase === 'kehrt', 300); assert.deepEqual(x.spur, ['221']); bis(() => f.z.anrufe.length, 20); laufe(20); assert.equal(x.v, 0);
  ok('WU,2W2'); laufe(8); assert.equal(k.z.weichen['2W2']!.lage, 'plus');
  f.annehmen(); f.sage('Fahrdienstleiter Rottenburg'); assert.match(letztes(), /Triebfahrzeugführer .*Ziel Gleis 2, ich bitte um Zustimmung/); f.sage('Fahrweg ist eingestellt, Zustimmung zur Fahrt'); assert.match(letztes(), /wiederhole/); assert.equal(f.z.rang['61002']?.phase, 'kehrt'); f.sage('Richtig');
  bis(() => f.z.rang['61002']?.phase === 'fertig', 400); assert.deepEqual(x.spur, ['202']); bis(() => f.z.anrufe.length, 20); f.annehmen(); f.sage('Fahrdienstleiter'); assert.match(letztes(), /grenzzeichenfrei in Gleis 2/); f.sage('Verstanden'); assert.equal(x.art, 'zug'); assert.equal(x.haltIn, '202'); assert.equal(x.richtung, 'ost'); assert.ok(!k.z.weichen['2W2']!.aufgefahren);
  assert.equal(Object.values(k.z.abschnitte).filter(a => a.zaehler).length, 1); laufe(40); assert.ok(x.steht);
});

test('Notruf hält alle Fahrten an, bis der Auftrag aufgehoben ist', () => {
  const { k, f, laufe } = neu(); k.setzeZug({ nr: '1', art: 'zug', richtung: 'west', laenge: 55, achsen: 16, vmax: 100, abschnitt: '191' }); laufe(30); assert.ok(k.z.zuege[0]!.v > 10);
  f.waehleNummer('299'); f.sage('Betriebsgefahr, alle Fahrten sofort anhalten!'); laufe(25); assert.equal(k.z.zuege[0]!.v, 0); assert.equal(f.aktiv, false); laufe(60); assert.equal(k.z.zuege[0]!.v, 0);
  f.waehleNummer('200'); f.sage('Nothaltauftrag ist aufgehoben, Fahrt fortsetzen'); laufe(10); assert.ok(k.z.zuege[0]!.v > 2);
});

const vordruck = (x: Partial<Entwurf>): Entwurf => ({ zug: '5', standort: 'Esig 2A, Bf Rottenburg', ort: 'Rottenburg', name: '', kreuze: [], felder: {}, ...x });
const eins = vordruck({ kreuze: ['1/1.10'], felder: { '1/1.11': 'Esig 2A, Bf Rottenburg' } });
/** Führt das ganze Verfahren Befehlsübermittlung durch. */
function befehl(u: ReturnType<typeof neu>, e: Entwurf) { const { f, laufe, letztes } = u; f.setzeEntwurf(e); f.sage('Verfahren Befehlsübermittlung vorbereiten'); f.sage('Richtig'); laufe(1); assert.match(letztes(), /Bereit für Verfahren Befehlsübermittlung/); f.sage('Befehl diktieren'); assert.match(letztes(), /Eindeutige Kennung/); f.sage('Richtig'); f.sage('12 Uhr 31. Verfahren Befehlsübermittlung beendet'); f.sage('Richtig'); laufe(6); }

test('Vorbeifahrt am Halt zeigenden Signal nur mit vollständig übermitteltem Befehl 1', () => {
  const u = neu(), { k, f, ruf, bis, laufe, letztes } = u; steht(k, '191', { nr: '5', richtung: 'west' }); laufe(1); bis(() => k.z.zuege[0]!.v === 0, 200); ruf('5'); assert.equal(letztes(), 'Hier ist Zug 5, Esig 2A, Bf Rottenburg.'); const x = k.z.zuege[0]!;
  f.sage('Sie dürfen am Halt zeigenden Signal vorbeifahren'); assert.match(letztes(), /brauche ich Befehl 1/); f.setzeEntwurf(eins); f.sage('Verfahren Befehlsübermittlung vorbereiten'); assert.equal(letztes(), 'Ich wiederhole: Verfahren Befehlsübermittlung vorbereiten.');
  f.sage('Richtig'); laufe(1); f.sage('Befehl diktieren'); const w = f.z.gespraech!.worte.filter(q => q.wer === 'partner').slice(-3).map(q => q.text); assert.match(w[0]!, /^Ich wiederhole: Befehle 1 bis 9\. Zugnummer 5/); assert.match(w[1]!, /Befehl 1 ankreuzen\. Auftrag 1\.10 ankreuzen: darf vorbeifahren am Signal Esig 2A, Bf Rottenburg/); assert.match(w[2]!, /TRT-001-5/);
  f.sage('Richtig'); assert.equal(x.vorbei, undefined); f.sage('1.1.2027, 12 Uhr 31. Verfahren Befehlsübermittlung beendet'); assert.equal(x.vorbei, undefined); f.sage('Richtig'); assert.equal(x.vorbei, '2A');
  bis(() => x.spur.includes('221'), 90); assert.equal(x.vorbei, undefined); assert.ok(x.vzul <= 40); assert.equal(f.z.befehle![0]!.kennung, 'TRT-001-5');
});

test('Tf stoppt ein falsches Diktat, gesprochenes Diktat braucht alle Aufträge', () => {
  const u = neu(), { k, f, ruf, laufe, letztes } = u; steht(k, '191', { nr: '5', richtung: 'west' }); laufe(1); ruf('5'); f.sage('Verfahren Befehlsübermittlung vorbereiten'); f.sage('Richtig'); laufe(1);
  const d = (e: Entwurf) => { f.setzeEntwurf(e); f.sage('Befehl diktieren'); return letztes(); };
  assert.match(d(vordruck({ kreuze: ['1/1.10'] })), /Stopp.*1\.11 fehlt/); assert.match(d({ ...eins, zug: '7' }), /Hier ist Zug 5/); assert.match(d({ ...eins, felder: { '1/1.11': 'Esig 4A' } }), /Stopp. Ich halte vor Signal 2A/); assert.match(d(vordruck({ kreuze: ['7/7.10'] })), /signalgeführt/);
  f.setzeEntwurf(eins); f.sage('Befehl eins ankreuzen, eindeutige Kennung TRT 001 5'); assert.match(letztes(), /Bitte wiederholen/); f.sage('Befehl eins ankreuzen, Auftrag eins Punkt eins null ankreuzen'); f.sage('Eindeutige Kennung Tango Romeo Tango null null eins fünf'); assert.match(letztes(), /Eindeutige Kennung TRT-001-5/);
  f.sage('Falsch'); assert.match(letztes(), /neu diktieren/); f.sage('Verfahren Befehlsübermittlung abbrechen'); assert.equal(f.z.gespraech!.befehl, undefined); f.auflegen(); assert.equal(f.z.befehle, undefined);
});

test('Befehle 3, 4, 5 und 8 wirken auf den Zug', () => {
  const u = neu(), { k, f, ruf, laufe, ok } = u; steht(k, '191', { nr: '5', richtung: 'west', laenge: 55 }); laufe(1); const x = k.z.zuege[0]!;
  ruf('5'); befehl(u, vordruck({ kreuze: ['3/3.10'] })); assert.equal(x.wartet, 'befehl'); ok('2A.2N2'); laufe(40); assert.equal(x.v, 0);
  ruf('5'); befehl(u, vordruck({ kreuze: ['4/4.10'], felder: { '4/4.11': 'TRT-001-5' } })); assert.equal(x.wartet, undefined); assert.equal(f.z.befehle![0]!.widerrufen, 'TRT-002-5');
  const v = neu(); steht(v.k, '291', { nr: '5', laenge: 55 }); v.laufe(1); const y = v.k.z.zuege[0]!; v.ruf('5');
  befehl(v, vordruck({ kreuze: ['5/x.41', '8/8.50'], felder: { '5/x.42': '20', '5/x.43': 'Bf Rottenburg', '8/x.43': 'Bf Rottenburg', '8/8.51': '59,6' } })); assert.equal(y.langsam![0]!.v, 20); assert.deepEqual(y.bueHalt, ['211']); assert.ok(y.langsam![0]!.orte.includes('202'));
  v.ok('2F.2P2'); let schnell = 0; v.bis(() => { if (y.spur.includes('202')) schnell = Math.max(schnell, y.v * 3.6); return y.spur.length === 1 && y.spur[0] === '202' && y.v === 0; }, 500); assert.ok(schnell > 10 && schnell <= 20.5, String(schnell)); assert.deepEqual(y.bueHalt, []);
});

test('Zugmeldung nach Ril 408.0221: anbieten, abmelden, wiederholen, richtig, zurücknehmen', () => {
  const { k, f, ruf, letztes, laufe, bis } = neu([G('2358', { von: '5TH', nach: '1TT', gleis: '102', halte: [] }), G('22801', { einbruch: 21700 })]); steht(k, '102', { nr: '2358', laenge: 55 }); k.z.strecken['1TT']!.erlaubnis = 'nachbar'; k.z.signale['1P2']!.gesperrt = true;
  ruf('1TT', 'stelle'); assert.equal(letztes(), 'Hier ist Fahrdienstleiter Tübingen.'); f.sage('Zug zwo drei fünf acht Kilchberg voraussichtlich ab fünf acht'); assert.match(letztes(), /erst anbieten/);
  f.sage('Zugmeldung, wird Zug zwo drei fünf acht angenommen?'); assert.match(letztes(), /^Nein warten\. Erst kommt Zug 22801/); f.auflegen(); k.z.offen = []; bis(() => f.z.anrufe.length, 10); f.annehmen(); f.sage('Hier ist Fahrdienstleiter Rottenburg'); assert.match(letztes(), /Zugmeldung\. Jetzt Zug 2358 ja\.$/);
  k.z.strecken['1TT']!.erlaubnis = 'nachbar'; f.sage('Zug zwo drei fünf acht Kilchberg voraussichtlich ab fünf sieben'); assert.equal(letztes(), 'Ich wiederhole: Zug 2358 Kilchberg voraussichtlich ab 57.'); f.sage('Falsch, ich wiederhole: Zug 2358 Kilchberg voraussichtlich ab 58'); assert.match(letztes(), /ab 58\.$/); assert.equal(f.z.zugmeldungen!['2358']!.stand, 'angenommen');
  f.sage('Ja, richtig'); assert.deepEqual(f.z.zugmeldungen!['2358'], { stand: 'abgemeldet', minute: 58 }); assert.equal(k.z.strecken['1TT']!.erlaubnis, 'eigen');
  f.sage('Berichtigte Zugmeldung, Abmeldung für Zug 2358 wird zurückgenommen'); f.sage('Richtig'); assert.equal(f.z.zugmeldungen!['2358'], undefined); laufe(5);
});

test('Wer den Zug annimmt, gibt die Erlaubnis: Tübingen und Horb', () => {
  for (const [nach, von] of [['1TT', '5TH'], ['5TH', '1TT']] as const) {
    const { k, f, ruf, letztes, laufe } = neu([G('2358', { von, nach, gleis: '102', halte: [] })]); steht(k, '102', { nr: '2358', laenge: 55 }); const s = k.z.strecken[nach]!;
    ruf(nach, 'stelle'); s.erlaubnis = 'nachbar'; f.sage('Zugmeldung, wird Zug zwo drei fünf acht angenommen?'); assert.equal(letztes(), 'Zug 2358 ja.'); assert.equal(s.erlaubnis, 'eigen');
    f.sage(f.lage().vorschlaege[0]!); f.sage('Ja, richtig'); laufe(2); assert.equal(f.z.zugmeldungen!['2358']!.stand, 'abgemeldet'); assert.equal(s.erlaubnis, 'eigen');
  }
});

test('Häufige Hörfehler der Erkennung: ja, Ende, angeklebter Ort, zwo am Ende der Zugnummer', () => {
  assert.equal(hoere('Yeah.').text, 'ja'); assert.equal(hoere('And uh').text, 'ende'); assert.deepEqual(hoere('Zug 32503Each voraussichtlich ab 2.5.').zahlen, ['32503', '25']); for (const t of ['Zug 385 zu Jahr', 'Zug 385 Zoja.', 'Zug 3852a']) assert.deepEqual(hoere(t).zahlen, ['3852']); assert.match(hoere('Zug 3852a').text, / ja$/);
});

test('Nach der Antwort ruft ein wartender Zug erst nach einer Pause wieder an', () => {
  const { k, f, bis, laufe } = neu([G('22801', { einbruch: 21610 })]); k.z.strecken['1TT']!.erlaubnis = 'nachbar';
  for (let i = 0; i < 3; i++) { bis(() => f.z.anrufe.some(a => a.anliegen.typ === 'halt'), 700); f.annehmen(f.z.anrufe.find(a => a.anliegen.typ === 'halt')!.nr); f.sage('Hier ist Fahrdienstleiter Rottenburg'); f.sage('Ende'); f.auflegen(); laufe(280); assert.ok(!f.z.anrufe.some(a => a.anliegen.typ === 'halt'), `Anruf ${i + 1}`); }
});

test('Der ausfahrende Zug steht seiner Annahme nicht im Weg', () => {
  const { k, f, ruf, letztes } = neu([G('2358', { von: '5TH', nach: '1TT', gleis: '102', halte: [] })]); steht(k, '102', { nr: '2358', laenge: 55 }); const ab = k.paket.strecken.find(s => s.id === '1TT')!.abschnitt;
  ruf('1TT', 'stelle'); k.z.zuege[0]!.spur = [ab]; k.z.abschnitte[ab]!.zaehler = 8; f.sage('Wird Zug 2358 angenommen?'); assert.equal(letztes(), 'Zug 2358 ja.');
  f.z.zugmeldungen = {}; k.z.zuege[0]!.nr = '9'; f.sage('Wird Zug 2358 angenommen?'); assert.match(letztes(), /noch besetzt/);
});

test('Nachbar bietet an: annehmen, Abmeldung wiederholen, ablehnen, jetzt ja', () => {
  const { k, f, letztes, bis, ruf } = neu([G('22801', { einbruch: 21720 })]); k.z.strecken['1TT']!.erlaubnis = 'eigen'; bis(() => f.z.anrufe.length, 30); f.annehmen(); f.sage('Hier ist Fahrdienstleiter Rottenburg'); assert.match(letztes(), /Zugmeldung\. Wird Zug 22801 angenommen\?$/);
  f.sage('Nein, warten'); assert.match(letztes(), /wiederhole: Nein warten/); f.auflegen(); assert.deepEqual(k.z.zurueck, ['22801']); ruf('1TT', 'stelle'); f.sage('Zugmeldung, jetzt Zug 22801 ja'); assert.equal(letztes(), 'Zug 22801 Tübingen voraussichtlich ab 02.');
  f.sage('Ich wiederhole: Zug 22801 Tübingen voraussichtlich ab 03'); assert.match(letztes(), /^Falsch, ich wiederhole/); f.sage('Ich wiederhole: Zug zwo zwo acht null eins Tübingen voraussichtlich ab null zwo'); assert.match(letztes(), /^Richtig\. Mir fehlt noch die Erlaubnis/); assert.deepEqual(k.z.zurueck, []);
});

test('Nachbar: Erlaubnis, Zurückhalten, Auskunft, Anruf bei fehlender Erlaubnis', () => {
  const { k, f, ruf, letztes, laufe, bis } = neu([G('22801', { einbruch: 23000 })]); k.z.strecken['1TT']!.erlaubnis = 'nachbar';
  ruf('1TT', 'stelle'); f.sage('Wann kommt Zug zwo zwo acht null eins?'); assert.match(letztes(), /um 06:24/); f.sage('Wird Zug 19002 angenommen?'); assert.match(letztes(), /nicht in meinem Fahrplan/);
  f.sage('Bitte Zug 22801 zurückhalten'); f.auflegen(); k.z.strecken['1TT']!.erlaubnis = 'nachbar'; laufe(1500); assert.equal(k.z.zuege.length, 0); k.z.strecken['1TT']!.erlaubnis = 'eigen';
  ruf('1TT', 'stelle'); f.sage('Zug 22801 kann kommen'); assert.match(letztes(), /Zug 22801 Tübingen voraussichtlich ab/); f.auflegen(); bis(() => f.z.anrufe.length, 5); assert.equal(f.z.anrufe[0]!.anliegen.typ, 'erlaubnis'); k.z.strecken['1TT']!.erlaubnis = 'nachbar'; bis(() => k.z.zuege.length, 5);
});

test('Andere Stellen rufen an, Funkzustand übersteht das Speichern', () => {
  const { k, f, letztes } = neu(); f.melde({ id: 'bau', name: 'Bauleitung', text: 'Weiche 1 muss gesperrt werden.' }); const k2 = new Kern(k.paket, k.profil, JSON.parse(JSON.stringify(k.z))), f2 = new Funk(k2); assert.equal(f2.lage().anrufe.length, 1);
  f.annehmen(); f.sage('Fahrdienstleiter'); assert.match(letztes(), /Weiche 1 muss/); f.sage('Verstanden'); assert.ok(f.z.gespraech!.schluss);
});

test('Jeder Vorschlag wird verstanden', () => {
  for (const halt of ['191', '203']) { const { k, f, ruf, letztes } = neu([G('61002', { gattung: 'G' })]); steht(k, halt, { richtung: halt === '191' ? 'west' : 'ost', haltIn: '201' }); ruf('61002'); for (const v of f.vorschlaege()) { f.sage(v); assert.doesNotMatch(letztes(), /nicht verstanden/, v); if (f.z.gespraech!.frage) f.sage('Nein'); } }
});

test('Gleiswechsel gilt für den genannten Bahnhof, nicht für den Namen des Fahrdienstleiters', () => {
  const halte = [{ gleis: '201', abfahrt: 30000 }, { gleis: '501', abfahrt: 31000 }], { k, ruf, f, letztes } = neu([G('61002', { gattung: 'G', halte })]); steht(k, '191', { richtung: 'west', haltIn: '201' }); ruf('61002');
  for (const [satz, ort] of [['Hier Fahrdienstleiter Rottenburg. Sie fahren in Eyach nach Gleis 2.', 'Eyach'], ['Fdl Rottenburg, Sie fahren heute in Eyach nach Gleis zwo', 'Eyach'], ['Hier Fahrdienstleiter Rottenburg. Sie fahren in Rottenburg nach Gleis 2.', 'Rottenburg'], ['Hier Fahrdienstleiter Rottenburg. Sie fahren nach Gleis 2.', 'Rottenburg']] as const) { f.sage(satz); assert.match(letztes(), new RegExp(`in ${ort} nach Gleis 2`), satz); f.sage('Nein'); }
});

test('Anrufliste nennt Rufnummer und Dauer, Notruf heißt wie im Zugfunk', () => {
  const { k, f, laufe } = neu([G('61002', { gattung: 'G' })]); steht(k, '191'); f.waehleNummer('61002'); laufe(20); f.auflegen(); const v = f.lage().verlauf.at(-1)!; assert.equal(v.ruf, '61002'); assert.ok(v.dauer! >= 10);
  f.waehleNummer('299'); assert.equal(f.lage().gespraech!.name, 'Notruf Zugfunk');
});

test('Im RIS ausgefallener Zug ruft nicht und wird nicht angekündigt', () => {
  const { k, f, bis } = neu([G('22801', { einbruch: 21900 })]); assert.ok(f.lage().zuege.some(z => z.nr === '22801')); k.z.ris = { fahrten: { 22801: { ausfall: true } }, stoerungen: [], nr: 0 };
  assert.ok(!f.lage().zuege.length); assert.throws(() => bis(() => f.z.anrufe.length, 500));
});

test('Wendet der Zug, bleiben Lokführer, Stimme und Gespräch', () => {
  const a = G('22801', { nach: '201', wird: '22802', abfahrt: 0, halte: [{ gleis: '201', abfahrt: 0 }] }), b = G('22802', { von: '201', nach: '1TT' }), { k, f, ruf, bis, letztes } = neu([a, b]); steht(k, '201', { nr: '22801', richtung: 'west', laenge: 55, haltIn: '201' });
  ruf('22801'); const vorher = f.z.gespraech!.partner; bis(() => k.z.zuege[0]!.nr === '22802', 400); bis(() => f.z.gespraech!.partner.id === '22802', 2); assert.equal(f.z.gespraech!.partner.person, vorher.person); assert.deepEqual(f.z.gespraech!.partner.stimme, vorher.stimme);
  f.sage('Wo stehen Sie?'); assert.match(letztes(), /Zug 22802 steht: Rottenburg, Gleis 1/);
});

test('Ein ganzer Betriebstag mit echtem Fahrplan läuft ohne Fehler, ungestellte Signale führen zu Anrufen', () => {
  const p: Stellwerkspaket = lies('../stellwerke/rottenburg.json'), k = new Kern(p, lies('../profile/l90.json')), f = new Funk(k); let rufe = 0;
  for (let i = 0; i < 3 * 36000; i++) { k.takt(); f.takt(); if (f.z.anrufe.length) { rufe++; f.annehmen(); for (const v of [`Fahrdienstleiter`, ...f.vorschlaege().slice(0, 1), 'Ja, das ist richtig', 'Ende']) f.sage(v); f.auflegen(); } if (i % 6000 === 0) JSON.stringify(f.lage()); } assert.ok(rufe > 3);
});

test('Störung am Telefon melden, Entstörer und Bauleitung rufen selbst an', () => {
  const { k, f, ruf, laufe, bis, ok, letztes } = neu(); schalteEreignisse(k, true, 1); k.z.ereignisse!.naechstes = 1e9; beginne(k, { art: 'weiche', ort: 'weiche', element: '2W2' });
  ruf('instandhaltung', 'extern'); for (const v of f.vorschlaege().slice(0, 1)) f.sage(v); assert.match(letztes(), /Störung an Weiche 2W2.*Entstörer/); assert.equal(k.z.ereignisse!.liste[0]!.phase, 'anfahrt'); f.auflegen();
  bis(() => f.z.anrufe.length, 400); f.annehmen(); f.sage('Fahrdienstleiter'); assert.match(letztes(), /Bitte sperren Sie Weiche 2W2/); f.sage('Verstanden'); ok('FSP,2W2', true); laufe(20); bis(() => f.z.anrufe.length, 600); f.annehmen(); f.sage('Ja'); assert.match(letztes(), /Sperrung kann aufgehoben/);
});
