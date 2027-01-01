import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tagesplan, uebernimm } from '../kern/echtzeit.ts';
import { Kern } from '../kern/kern.ts';
import { URSACHEN, betriebsstellen, leidisBild, leidisEingabe } from '../kern/leidis.ts';
import { risEingabe } from '../kern/ris.ts';
import type { Stellwerkspaket } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const um = (h: number, m: number) => uebernimm(lies('../stellwerke/rottenburg.json') as Stellwerkspaket, lies('../profile/l90.json'), '2027-01-01', h * 3600 + m * 60);
const zug = (k: Kern, nr: string) => leidisBild(k).zuege.find(z => z.nr === nr)!, am = (k: Kern, nr: string, bst: string, fs: number) => zug(k, nr).meldungen.find(m => m.bst === bst && m.fs === fs)!;

test('LeiDis: Die Prognose eines stehenden Zuges wandert mit der aktuellen Verspätung, auch beim Folgezug', () => {
  const k = um(11, 29), wende = k.paket.fahrplan.find(x => x.nr === '32591')!; k.laufe(900); let vor = am(k, '32519', 'THB', 3).prog!; // 32519 steht vor Bieringen, niemand stellt die Einfahrt
  for (let i = 0; i < 3; i++) { k.laufe(300); const z = am(k, '32519', 'THB', 3); assert.ok(z.prog! >= vor + 290, `Linie rückt nach: ${vor} ${z.prog}`); vor = z.prog!; }
  const offen = zug(k, '32519').meldungen.filter(m => m.ist === undefined), d = offen[0]!.prog! - offen[0]!.soll; assert.ok(d > 900, `${d}`);
  for (const m of offen) assert.equal(m.prog! - m.soll, d, m.bst);
  k.laufe(wende.einbruch + 2400 - k.zeit); const an = zug(k, wende.nr).meldungen.at(-1)!, folge = zug(k, wende.wird!).meldungen[0]!; assert.ok(folge.ist === undefined && folge.prog! >= (an.ist ?? an.prog!) + 120, 'Folgezug wartet auf das Fahrzeug');
});

test('LeiDis: Nach Plan entsteht keine Verspätung, auf eingleisiger Strecke wartet der Gegenzug die Kreuzung ab', () => {
  const p = lies('../stellwerke/rottenburg.json') as Stellwerkspaket, profil = lies('../profile/l90.json');
  for (const i of p.fahrplanjahr!.plaene.keys()) { const tag = Object.keys(p.fahrplanjahr!.kalender).find(d => p.fahrplanjahr!.kalender[d] === i)!; for (const z of leidisBild(new Kern({ ...p, fahrplan: tagesplan(p, tag) }, profil)).zuege) for (const m of z.meldungen) assert.ok(m.prog === m.soll && m.bis === undefined, `${tag} ${z.nr} ${m.bst}`); }
  const k = um(11, 29); k.laufe(1260); // 32518 steht vor Kilchberg, 32591 kommt ihm aus Tübingen entgegen
  const spaet = am(k, '32518', 'TKC', 5), gegen = am(k, '32591', 'TKC', 5); assert.ok(spaet.prog! - spaet.soll > 900); assert.equal(gegen.bis, spaet.prog! + 20); assert.equal(am(k, '32591', 'TRT', 3).prog! - am(k, '32591', 'TRT', 3).soll, gegen.bis! - gegen.soll);
});

test('LeiDis: Zusatzverspätung ab 90 Sekunden lässt sich begründen, falsche Eingaben werden abgewiesen', () => {
  const k = um(11, 29); k.laufe(600); assert.deepEqual(zug(k, '32519').verspaetungen, []);
  const l = k.z.laeufe!['32519']!, h = k.paket.fahrplan.find(x => x.nr === '32519')!.halte!, n = h.findIndex(x => x.gleis && x.abfahrt === 11 * 3600 + 32 * 60); l.halte[n] = { ...l.halte[n]!, ab: h[n]!.abfahrt + 400 };
  const v = zug(k, '32519').verspaetungen; assert.equal(v.length, 1); assert.deepEqual([v[0]!.bst, v[0]!.fs, v[0]!.code], ['TRT', 4, undefined]); const w = { art: 'ursache', zug: '32519', bst: 'TRT', fs: 4 };
  for (const code of ['x', 999, {}, undefined, 'toString']) assert.equal(leidisEingabe(k, { ...w, code }).ok, false); assert.equal(leidisEingabe(k, { ...w, bst: 'THB', code: 64 }).ok, false); assert.equal(leidisEingabe(k, { ...w, zug: '1', code: 64 }).ok, false); assert.equal(leidisEingabe(k, { zug: '32519' }).ok, false);
  assert.ok(leidisEingabe(k, { ...w, code: 64 }).ok); assert.equal(zug(k, '32519').verspaetungen[0]!.code, 64); assert.ok(leidisEingabe(k, { ...w, code: null }).ok); assert.equal(zug(k, '32519').verspaetungen[0]!.code, undefined);
  assert.equal(Object.keys(URSACHEN).length, 53); assert.equal(leidisEingabe(k, { ...w, code: 96 }).ok, false, '96 nicht als Erstkodierung'); assert.equal(leidisEingabe(k, { ...w, code: 27 }).ok, false, 'seit 13.12.2026 gestrichen');
  for (const durch of [undefined, '', '32519', 'abc']) assert.equal(leidisEingabe(k, { ...w, code: 92, durch }).ok, false); assert.match(leidisEingabe(k, { ...w, code: 92, durch: '32518' }).text, /92 - Zugfolge - betroffener Zug war verspätet, Zug 32518$/);
  assert.ok(leidisEingabe(k, { ...w, code: 64 }).ok); assert.equal(zug(k, '32519').verspaetungen[0]!.durch, undefined); assert.ok(leidisEingabe(k, { ...w, code: 96 }).ok);
  assert.equal(leidisEingabe(k, { art: 'bemerkung', zug: '32519', text: '  ' }).ok, false); assert.ok(leidisEingabe(k, { art: 'bemerkung', zug: '32519', text: ' Tür\n gestört ' + 'x'.repeat(400) }).ok); assert.match(zug(k, '32519').bemerkungen[0]!.text, /^Tür gestört x+$/); assert.equal(zug(k, '32519').bemerkungen[0]!.text.length, 200);
});

test('LeiDis: Sperren stehen mit ihren Betriebsstellen im Bild, der Testbahnhof braucht keine Zusatzdaten', () => {
  const k = um(11, 29); assert.deepEqual(leidisBild(k).sperren, []); k.bediene('ME,X,291'); k.laufe(1); const s = leidisBild(k).sperren; assert.deepEqual([s[0]!.art, s[0]!.von, s[0]!.bis], ['strecke', 'TRT', 'TBIE']);
  const p = lies('../stellwerke/lindental.json') as Stellwerkspaket; assert.equal(betriebsstellen(p).length, 3); const b = leidisBild(new Kern(p, lies('../profile/siemens.json'))); assert.ok(b.zuege.length > 0 && b.zuege.every(z => z.meldungen.length >= 2));
});

test('LeiDis: Ausfall und Haltausfall aus dem RIS gelten auch hier', () => {
  const k = um(11, 29); assert.ok(risEingabe(k, { art: 'ausfall', zug: '32591', an: true }).ok); for (const nr of ['32591', '32566']) { assert.equal(zug(k, nr).stand, 'a'); assert.ok(zug(k, nr).meldungen.every(m => m.prog === undefined)); }
  const h = k.paket.fahrplan.find(x => x.nr === '32521')!.halte!, n = h.findIndex(x => x.abfahrt === 12 * 3600 + 39 * 60); assert.ok(risEingabe(k, { art: 'haltausfall', zug: '32521', halte: [n], an: true }).ok);
  assert.deepEqual(zug(k, '32521').meldungen.filter(m => m.bst === 'TBIE').map(m => m.fs), [5]); assert.ok(am(k, '32521', 'THB', 3).prog);
});
