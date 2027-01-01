import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Kern } from '../kern/kern.ts';
import { fahreBis } from '../kern/automatik.ts';
import { betriebstag, tagesplan, uebernimm } from '../kern/echtzeit.ts';
import { Spiel } from '../server/spiel.ts';
import type { Stellwerkspaket } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

test('Echtzeit: jeder Betriebstag des Fahrplanjahrs läuft ohne Störung durch', () => {
  const p = lies('../stellwerke/rottenburg.json') as Stellwerkspaket, { kalender, plaene } = p.fahrplanjahr!, profil = lies('../profile/l90.json');
  assert.equal(Object.keys(kalender).length, 364);
  for (const i of plaene.keys()) {
    const tag = Object.keys(kalender).find(d => kalender[d] === i)!, k = new Kern({ ...p, fahrplan: tagesplan(p, tag) }, profil); fahreBis(k, 25.5 * 3600);
    assert.deepEqual([tag, k.z.zuege.map(z => z.nr), k.z.offen], [tag, [], []]); assert.deepEqual(k.z.meldungen.filter(m => m.art === 'stoerung'), []);
    for (const x of k.paket.fahrplan) x.halte!.forEach((h, n) => { const ab = k.z.laeufe![x.nr]!.halte[n]!.ab; if (ab !== undefined) assert.ok(ab - h.abfahrt < 180, `${tag} Zug ${x.nr} ab ${h.gleis}: ${ab - h.abfahrt} s`); });
  }
});

test('Echtzeit: deutsche Uhrzeit, Betriebstag und Feiertage', () => {
  const p = lies('../stellwerke/rottenburg.json') as Stellwerkspaket, nr = (tag: string) => tagesplan(p, tag).map(x => x.nr);
  assert.deepEqual(betriebstag(p, new Date('2027-01-01T08:25:00Z')), { tag: '2027-01-01', zeit: (9 * 60 + 25) * 60 });
  assert.deepEqual(betriebstag(p, new Date('2027-07-01T22:10:00Z')), { tag: '2027-07-01', zeit: (24 * 60 + 10) * 60 });
  assert.ok(nr('2027-01-14').includes('3853') && !nr('2027-01-14').includes('32549')); // Donnerstag
  assert.ok(nr('2027-01-01').includes('32549') && nr('2027-01-01').includes('3865') && !nr('2027-01-01').includes('3853')); // Neujahr
  assert.ok(nr('2027-01-15').includes('32592') && !nr('2027-01-15').includes('32590')); // Nacht auf Samstag
  const zug = (tag: string, n: string) => tagesplan(p, tag).find(x => x.nr === n)!, uhr = (h: number, m: number) => (h * 60 + m) * 60;
  assert.deepEqual([zug('2027-01-29', '3853').startzeit, zug('2027-02-01', '3853').startzeit], [uhr(6, 50), uhr(6, 52)]); // Zeitenwechsel Ende Januar
  assert.deepEqual(zug('2027-01-15', '3859').herkunft, { ort: 'Stuttgart Hbf', zeit: uhr(12, 7) }); assert.equal(zug('2027-01-14', '3859').herkunft, undefined); // nur freitags ab Stuttgart
  assert.equal(zug('2027-01-14', '3861').herkunft?.ort, 'Stuttgart Hbf'); assert.deepEqual(zug('2027-01-14', '3852').endziel, { ort: 'Stuttgart Hbf', zeit: uhr(7, 53) });
  assert.equal(zug('2027-01-14', '32515').endziel?.ort, 'Pforzheim Hbf'); assert.equal(zug('2027-01-16', '32515').endziel, undefined);
  assert.deepEqual(nr('2028-01-13'), nr('2027-12-09')); // nach Ende des Fahrplanjahrs gilt derselbe Wochentag
});

test('Echtzeit: bei der Übernahme stehen die Züge dort, wo sie laut Fahrplan sind', () => {
  const p = lies('../stellwerke/rottenburg.json') as Stellwerkspaket, k = uebernimm(p, lies('../profile/l90.json'), '2027-01-14', (9 * 60 + 25) * 60);
  assert.ok(Math.abs(k.zeit - (9 * 60 + 25) * 60) < 1); assert.deepEqual(k.z.zuege.map(z => z.nr).sort(), ['32514', '32515']); assert.ok(k.z.laeufe!['32500']!.fertig && !k.z.offen.includes('32500') && k.z.offen.includes('32516'));
  const nachts = uebernimm(p, k.profil, '2027-01-14', 3.6 * 3600); assert.equal(nachts.z.zuege.length, 0); assert.equal(nachts.z.offen.length, nachts.paket.fahrplan.length);
});

test('Echtzeit: das Spiel folgt der Uhr, holt kurze Lücken nach und übernimmt nach langen Pausen neu', t => {
  const ordner = mkdtempSync(join(tmpdir(), 'stw-')); t.after(() => rmSync(ordner, { recursive: true, force: true }));
  let jetzt = new Date('2027-01-14T08:25:00Z'); const wurzel = fileURLToPath(new URL('..', import.meta.url)), s = new Spiel(wurzel, ordner, 'rottenburg', () => jetzt), uhr = () => Math.round(s.kern.zeit);
  assert.equal(uhr(), (9 * 60 + 25) * 60); s.handle('tempo', 8); s.handle('pause', true); jetzt = new Date(+jetzt + 30_000); const erster = s.kern; s.laufe(1); assert.equal(uhr(), (9 * 60 + 25.5) * 60); assert.equal(s.kern, erster);
  s.speichere(); assert.equal(Math.round(new Spiel(wurzel, ordner, 'rottenburg', () => jetzt).kern.zeit), uhr());
  s.handle('ereignisse', true); const nr = s.kern.z.funk!.nr = 40;
  jetzt = new Date(+jetzt + 3600_000); s.laufe(1); assert.notEqual(s.kern, erster); assert.equal(s.funk.z, s.kern.z.funk); assert.ok(s.funk.z.nr >= nr); assert.ok(s.kern.z.ereignisse?.an); assert.equal(uhr(), (10 * 60 + 25.5) * 60); assert.equal(s.neuerTag, false);
  jetzt = new Date('2027-01-16T08:25:00Z'); s.laufe(1); assert.ok(s.neuerTag); assert.ok(s.paket.fahrplan.some(x => x.nr === '32549'));
});
