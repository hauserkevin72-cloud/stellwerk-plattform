import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kern } from '../kern/kern.ts';
import { Funk } from '../kern/funk.ts';
import { beginne, schalteEreignisse } from '../kern/ereignisse.ts';
import { findeZug, hoere, sprechform } from '../kern/sprache.ts';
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
  assert.deepEqual(hoere('Zug zwo zwo acht null eins').zahlen, ['22801']); assert.deepEqual(hoere('Zug zweiundzwanzigtausendachthunderteins').zahlen, ['22801']);
  assert.deepEqual(hoere('Sie rangieren von Gleis III nach Gleis zu').gleise, [{ nr: '3', rolle: 'von' }, { nr: '2', rolle: 'nach' }]);
  assert.deepEqual(hoere('nach Gleis zwo statt Gleis eins').gleise, [{ nr: '2', rolle: 'nach' }, { nr: '1', rolle: 'statt' }]); assert.equal(hoere('noch zehn Minuten').minuten, 10);
  assert.equal(findeZug(['2280'], ['22801', '19005']), '22801'); assert.equal(findeZug(['2280'], ['22801', '22802']), null);
});

test('Lokführer ruft spätestens fünf Minuten nach dem Halt an und wartet nach der Auskunft', () => {
  const { k, f, bis, laufe, letztes } = neu(); k.setzeZug({ nr: '22801', art: 'zug', richtung: 'west', laenge: 55, achsen: 16, vmax: 120, abschnitt: '191' });
  bis(() => k.z.zuege[0]!.v === 0 && k.z.takt > 50); laufe(60); assert.equal(f.z.anrufe.length, 0); bis(() => f.z.anrufe.length, 241);
  f.annehmen(); f.sage('Fahrdienstleiter Rottenburg'); assert.match(letztes(), /Zug 22801.*vor dem Halt zeigenden Signal 2A/);
  f.sage('Sie warten auf die Kreuzung mit Zug eins neun null null fünf, noch zehn Minuten'); assert.match(letztes(), /warte die Kreuzung.*10 Minuten/); bis(() => !f.aktiv, 20);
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
  ruf('61002'); f.sage('Sie rangieren von Gleis drei über die Rangierhalttafel nach Gleis zwo'); assert.match(letztes(), /wiederhole: Ich rangiere von Gleis 3 .* nach Gleis 2/); laufe(3); assert.equal(x.art, 'zug');
  f.sage('Ja, das ist richtig'); bis(() => f.z.rang['61002']?.phase === 'kehrt', 300); assert.deepEqual(x.spur, ['221']); bis(() => f.z.anrufe.length, 20); laufe(20); assert.equal(x.v, 0);
  ok('WU,2W2'); laufe(8); assert.equal(k.z.weichen['2W2']!.lage, 'plus');
  f.annehmen(); f.sage('Fahrdienstleiter Rottenburg'); assert.match(letztes(), /Zustimmung zur Fahrt nach Gleis 2/); f.sage('Fahrweg ist eingestellt, Zustimmung zur Fahrt'); assert.match(letztes(), /wiederhole/);
  bis(() => f.z.rang['61002']?.phase === 'fertig', 400); assert.deepEqual(x.spur, ['202']); bis(() => f.z.anrufe.length, 20); f.annehmen(); f.sage('Fahrdienstleiter'); assert.match(letztes(), /grenzzeichenfrei in Gleis 2/); f.sage('Verstanden'); assert.equal(x.art, 'zug'); assert.equal(x.haltIn, '202'); assert.equal(x.richtung, 'ost'); assert.ok(!k.z.weichen['2W2']!.aufgefahren);
  assert.equal(Object.values(k.z.abschnitte).filter(a => a.zaehler).length, 1); laufe(40); assert.ok(x.steht);
});

test('Notruf hält alle Fahrten an, bis der Auftrag aufgehoben ist', () => {
  const { k, f, laufe } = neu(); k.setzeZug({ nr: '1', art: 'zug', richtung: 'west', laenge: 55, achsen: 16, vmax: 100, abschnitt: '191' }); laufe(30); assert.ok(k.z.zuege[0]!.v > 10);
  f.waehleNummer('299'); f.sage('Betriebsgefahr, alle Fahrten sofort anhalten!'); laufe(25); assert.equal(k.z.zuege[0]!.v, 0); assert.equal(f.aktiv, false); laufe(60); assert.equal(k.z.zuege[0]!.v, 0);
  f.waehleNummer('200'); f.sage('Nothaltauftrag ist aufgehoben, Fahrt fortsetzen'); laufe(10); assert.ok(k.z.zuege[0]!.v > 2);
});

test('Befehl zur Vorbeifahrt am Halt zeigenden Signal', () => {
  const { k, f, ruf, bis } = neu(); steht(k, '191', { nr: '5', richtung: 'west' }); ruf('5'); f.sage('Befehl: Sie dürfen am Halt zeigenden Signal vorbeifahren'); assert.equal(k.z.zuege[0]!.vorbei, undefined); f.sage('Ja, richtig'); bis(() => k.z.zuege[0]!.spur.includes('221'), 60); assert.equal(k.z.zuege[0]!.vorbei, undefined); assert.ok(k.z.zuege[0]!.vzul <= 40);
});

test('Nachbar: Erlaubnis, Zurückhalten, Auskunft, Anruf bei fehlender Erlaubnis', () => {
  const { k, f, ruf, letztes, laufe, bis } = neu([G('22801', { einbruch: 23000 })]); k.z.strecken['1TT']!.erlaubnis = 'nachbar';
  ruf('1TT', 'stelle'); f.sage('Wann kommt Zug zwo zwo acht null eins?'); assert.match(letztes(), /um 06:24/); f.sage('Wird Zug 19002 angenommen?'); assert.match(letztes(), /ja/); assert.equal(k.z.strecken['1TT']!.erlaubnis, 'eigen');
  f.sage('Bitte Zug 22801 zurückhalten'); f.auflegen(); k.z.strecken['1TT']!.erlaubnis = 'nachbar'; laufe(1500); assert.equal(k.z.zuege.length, 0); k.z.strecken['1TT']!.erlaubnis = 'eigen';
  ruf('1TT', 'stelle'); f.sage('Zug 22801 kann kommen'); f.auflegen(); bis(() => f.z.anrufe.length, 5); assert.equal(f.z.anrufe[0]!.anliegen.typ, 'erlaubnis'); k.z.strecken['1TT']!.erlaubnis = 'nachbar'; bis(() => k.z.zuege.length, 5);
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
