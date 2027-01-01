import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kern } from '../kern/kern.ts';
import { fahreBis } from '../kern/automatik.ts';
import { tagesplan, uebernimm } from '../kern/echtzeit.ts';
import { leidisBild } from '../kern/leidis.ts';
import { risBild } from '../kern/ris.ts';
import { Funk } from '../kern/funk.ts';
import type { Stellwerkspaket } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')), profil = lies('../profile/l90.json');
const neu = (leer = true) => { const p = lies('../stellwerke/uebung.json') as Stellwerkspaket; if (leer) p.fahrplan = []; return new Kern(p, profil); };
const ok = (k: Kern, b: string, kf = false) => { const a = k.bediene(b, kf); assert.ok(a.ok, `${b}: ${a.text}`); };
const ab = (k: Kern, b: string, grund: RegExp, kf = false) => { const a = k.bediene(b, kf); assert.ok(!a.ok, b); assert.match(a.text, grund); };

test('Übungsstellwerk: jede Fahrstraße läuft ein, kommt in Fahrt und lässt sich auflösen', () => {
  const alle = neu().paket.fahrstrassen; assert.equal(alle.length, 20);
  for (const f of alle) {
    const k = neu(); if (f.strecke) k.z.strecken[f.strecke]!.erlaubnis = 'eigen';
    ok(k, f.id); k.laufe(20); const vor = k.paket.signale.find(s => s.id === f.start)!, ein = vor.art === 'einfahr'; if (ein) { k.z.abschnitte[vor.abschnitt]!.zaehler = 4; } k.laufe(50); assert.notEqual(k.z.signale[f.start]!.begriff, 'Halt', f.id);
    if (f.art === 'zug') { ok(k, 'HAGT,' + f.start); if (ein) ok(k, 'FHAE,' + f.fahrweg[0], true); ok(k, 'FHA,' + f.ziel, true); } else ok(k, 'FA,' + f.ziel);
    assert.equal(k.z.fahrstrassen.length, 0);
  }
});

test('Übungsstellwerk: feindliche Fahrstraßen schließen sich aus, der Schlüssel zum Sägewerk sperrt nur Gleis 4', () => {
  const k = neu(); ok(k, '1A.1N1'); ab(k, '1F.1P2', /verschlossen/); k.laufe(20); ok(k, 'HAGT,1A'); ok(k, 'FHA,1N1', true);
  ab(k, '1P2.1XAF', /Erlaubnis fehlt/); ok(k, 'SLE,1S1', true); ab(k, '1A.1N4', /S1/); ok(k, '1A.1N3');
});

test('Übungsstellwerk: der Fahrplan läuft an jedem Wochentag pünktlich durch, mit Kreuzungen und Wenden', () => {
  const p = lies('../stellwerke/uebung.json') as Stellwerkspaket, zahlen: number[] = [];
  for (const tag of ['2027-01-14', '2027-01-16', '2027-01-17']) {
    const k = new Kern({ ...p, fahrplan: tagesplan(p, tag) }, profil), plan = k.paket.fahrplan; zahlen.push(plan.length); assert.equal(new Set(plan.map(x => x.nr)).size, plan.length); fahreBis(k, 25.5 * 3600);
    assert.deepEqual([tag, k.z.zuege.map(z => z.nr), k.z.offen], [tag, [], []]); assert.deepEqual(k.z.meldungen.filter(m => m.art === 'stoerung'), []);
    for (const x of plan) { const l = k.z.laeufe![x.nr]!; assert.deepEqual(l.halte.map(h => h.gleis), x.halte!.map(h => h.gleis), x.nr); x.halte!.forEach((h, n) => {
      const q = l.halte[n]!; if (process.env.ZEITEN) console.log(tag, x.nr, h.halt ?? h.gleis, 'an', h.ankunft && Math.round(q.an! - h.ankunft), 'ab', q.ab && Math.round(q.ab - h.abfahrt));
      if (q.ab !== undefined) assert.ok(q.ab >= h.abfahrt && q.ab - h.abfahrt < 120, `${tag} Zug ${x.nr} ab ${h.gleis}: ${Math.round(q.ab - h.abfahrt)} s`); if (h.ankunft) assert.ok(Math.abs(q.an! - h.ankunft) < 150, `${tag} Zug ${x.nr} an ${h.gleis}: ${Math.round(q.an! - h.ankunft)} s`); }); }
  }
  assert.ok(zahlen[0]! > zahlen[1]! && zahlen[1]! > zahlen[2]!);
});

test('Übungsstellwerk: LeiDis und RIS zeigen die Züge', () => {
  const k = uebernimm(lies('../stellwerke/uebung.json'), profil, '2027-01-14', 9.5 * 3600), l = leidisBild(k); assert.equal(l.nummer, '9999'); assert.deepEqual(l.stellen.map(s => s.name), ['Altfeld', 'Stellhausen', 'Mühlgrund', 'Neuhausen']);
  assert.ok(k.z.zuege.length >= 2); assert.ok(l.zuege.every(z => z.meldungen.every((m, i, a) => !i || a[i - 1]!.soll <= m.soll))); assert.ok(risBild(k));
});

test('Übungsstellwerk: Lokführer melden sich vor dem Halt zeigenden Einfahrsignal', () => {
  const k = uebernimm(lies('../stellwerke/uebung.json'), profil, '2027-01-14', 9 * 3600 + 20 * 60), f = new Funk(k); let n = 0;
  while (!f.z.anrufe.some(a => a.anliegen.typ === 'halt') && n++ < 12000) { k.takt(); f.takt(); }
  f.annehmen(f.z.anrufe.find(a => a.anliegen.typ === 'halt')!.nr); f.sage('Hier ist Fahrdienstleiter Stellhausen'); assert.match(f.z.gespraech!.worte.at(-1)!.text, /vor dem Halt zeigenden Signal 1[AF]/);
});
