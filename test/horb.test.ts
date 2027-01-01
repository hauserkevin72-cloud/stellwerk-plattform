import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fahreBis } from '../kern/automatik.ts';
import { tagesplan, uebernimm } from '../kern/echtzeit.ts';
import { Funk } from '../kern/funk.ts';
import { Kern } from '../kern/kern.ts';
import { leidisBild } from '../kern/leidis.ts';
import { risBild } from '../kern/ris.ts';
import type { Lupenbild, Stellwerkspaket } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const paket = () => lies('../stellwerke/rottweil.json') as Stellwerkspaket, profil = lies('../profile/l90.json');
const leer = () => new Kern({ ...paket(), fahrplan: [] }, profil), ok = (k: Kern, s: string, kf = false) => { const a = k.bediene(s, kf); assert.ok(a.ok, `${s}: ${a.text}`); }, ab = (k: Kern, s: string, grund: RegExp) => { const a = k.bediene(s); assert.ok(!a.ok, s); assert.match(a.text, grund); };
const um = (h: number, m: number) => uebernimm(paket(), profil, '2027-01-14', h * 3600 + m * 60);

test('Horb: Jede Fahrstraße lässt sich einstellen, das Startsignal kommt in Fahrt', () => {
  const p = { ...paket(), fahrplan: [] };
  for (const f of p.fahrstrassen) { const k = new Kern(p, profil); if (f.strecke) k.z.strecken[f.strecke]!.erlaubnis = 'eigen'; ok(k, f.id.toUpperCase()); k.laufe(9); assert.match(k.z.signale[f.start]!.begriff, f.art === 'zug' ? /^Ks/ : /^Sh1/, f.id); }
});

test('Horb: Jedes Fahrplanjahr-Datum hat einen gültigen Plan, kein Gleis ist doppelt belegt', () => {
  const p = paket(), j = p.fahrplanjahr!; assert.equal(Object.keys(j.kalender).length, 364);
  for (const [i, plan] of j.plaene.entries()) {
    const zuege = plan.map(n => j.zuege[n]!), nach = new Map(zuege.map(z => [z.nr, z])), tag = Object.keys(j.kalender).find(d => j.kalender[d] === i)!; assert.equal(nach.size, zuege.length, `${tag} doppelte Zugnummer`);
    const horb = (z: (typeof zuege)[number]) => z.halte!.find(h => !('halt' in h))!, belegt: { g: string; an: number; ab: number; nr: string }[] = [];
    for (const z of zuege) { if (zuege.some(q => q.wird === z.nr)) continue; let e = z; while (e.wird) e = nach.get(e.wird)!; const h = horb(z); belegt.push({ g: h.gleis, an: h.ankunft ?? h.abfahrt, ab: horb(e).abfahrt, nr: z.nr }); }
    for (const a of belegt) for (const b of belegt) if (a !== b && a.g === b.g && a.an <= b.an) assert.ok(b.an >= a.ab, `${tag}: ${a.nr} und ${b.nr} in ${a.g}`);
  }
});

test('Horb: Zweigleisig nach Eutingen und Sulz, eingleisig nach Mühlen, Abstellanlage ohne Erlaubnis', () => {
  const k = leer(); ok(k, '18P3.18TET'); ab(k, '18P5.18TEY', /Erlaubnis fehlt/); ab(k, '18P1.18TETG', /Erlaubnis fehlt|verschlossen/); ok(k, '18ZR5.18ABST'); ab(k, 'EA,18ABST', /ohne Erlaubnis/);
  const g = leer(); ok(g, '18A.18ZR2'); ok(g, '18ZU43.18P3'); ok(g, '18B.18ZR6'); // drei Einfahrten zugleich
  const s = leer(); ok(s, '18A.18ZR5'); ab(s, '18ZU43.18P5', /verschlossen|Flanken/); ab(s, '18P3.18TET', /verschlossen/);
});

test('Horb: Ein durchfahrender Zug sieht am Zwischensignal den nächsten Abschnitt', () => {
  const k = leer(); ok(k, '18F.18ZU43'); k.laufe(9); assert.equal(k.z.signale['18F']!.begriff, 'Ks2'); ok(k, '18ZU43.18P3'); k.laufe(9); assert.equal(k.z.signale['18F']!.begriff, 'Ks1');
});

test('Horb: Züge aus Stuttgart enden, warten und fahren aus der Abstellanlage wieder ab', () => {
  const k = um(9, 25); fahreBis(k, 9 * 3600 + 45 * 60); assert.ok(k.z.laeufe!['17625']!.fertig); assert.ok(k.z.laeufe!['95625']!.fertig, 'Leerfahrt in die Abstellanlage'); assert.ok(k.z.meldungen.some(m => /95625 ist in der Abstellanlage/.test(m.text)));
  assert.ok(k.z.meldungen.some(m => /17625 fährt als Zug 95625 weiter/.test(m.text)), 'kein Führerstandswechsel nötig');
});

test('Horb: Funk kennt jeden Nachbarn einmal und beide Gleise nach Eutingen', () => {
  const k = um(8, 20), f = new Funk(k), stellen = f.lage().stellen.filter(s => s.art === 'stelle').map(s => s.name); assert.deepEqual(stellen, ['Fdl Eutingen im Gäu', 'Fdl Eyach', 'Fdl Sulz (Neckar)']);
  f.waehle('stelle', '18TET'); for (let i = 0; i < 70; i++) { k.takt(); f.takt(); } f.sage('Wann kommt Zug 17623?'); assert.match(f.z.gespraech!.worte.at(-1)!.text, /Zug 17623 fährt bei mir voraussichtlich/);
  f.sage('Bitte Zug 17623 zurückhalten.'); assert.deepEqual(k.z.zurueck, ['17623']);
});

test('Horb: RIS zeigt keine Leerfahrten, LeiDis bleibt nach Plan ohne Verspätung und kennt beide Strecken', () => {
  const k = um(9, 0), r = risBild(k); assert.ok(!r.fahrten.some(f => f.nr.startsWith('95') || f.nr.startsWith('94'))); const ic = r.fahrten.find(f => f.nr === '183')!; assert.equal(ic.ziel, 'Zürich HB'); assert.deepEqual(ic.halte.map(h => h.name), ['Eutingen im Gäu', 'Horb', 'Sulz (Neckar)']);
  const b = leidisBild(k); assert.equal(b.verlaeufe!.length, 2); for (const v of b.verlaeufe!) for (const s of v.stellen) assert.ok(b.stellen.some(q => q.id === s.id), s.id);
  const plan = leidisBild(new Kern({ ...paket(), fahrplan: tagesplan(paket(), '2027-01-14') }, profil)); for (const z of plan.zuege) for (const m of z.meldungen) assert.ok((m.prog ?? m.soll) - m.soll < 60, `${z.nr} ${m.bst}`);
});

test('Horb: Alle Signale, Weichen und Gleise stehen im Bild, jedes Element gibt es im Stellwerk', () => {
  const p = paket(), a = p.ansichten as { lupen: Lupenbild[]; bereichsuebersicht: Lupenbild }, ids = new Set([...p.abschnitte, ...p.weichen].map(x => x.id));
  for (const s of p.signale) { assert.ok(a.bereichsuebersicht.signale[s.id], s.id); assert.ok(a.lupen.some(l => l.signale[s.id]), `${s.id} in keiner Lupe`); } for (const id of ids) assert.ok(a.bereichsuebersicht.gleise[id] || a.bereichsuebersicht.weichen[id], id);
  for (const l of [...a.lupen, a.bereichsuebersicht]) for (const id of [...Object.keys(l.gleise), ...Object.keys(l.weichen)]) assert.ok(ids.has(id), id);
});

test('Horb: Schutzweichen laufen mit in die abweisende Lage und sind bis zur Auflösung verschlossen', () => {
  const k = leer(); ok(k, '18A.18ZR2'); k.laufe(10); assert.equal(k.z.weichen['18W2']!.lage, 'plus'); ab(k, 'WU,18W2', /verschlossen/); ab(k, '18AA.18ZR2', /verschlossen|Flankenschutz/); ok(k, '18P3.18TET');
  const s = leer(); ok(s, '18AA.18ZR2'); ab(s, '18P3.18TET', /verschlossen|Flankenschutz/);
});
