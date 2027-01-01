import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kern } from '../kern/kern.ts';
import { Gehoer } from '../kern/gehoer.ts';
import { KLAENGE, RATE, SCHLEIFEN } from '../oberflaeche/klaenge.ts';
import type { Bauartprofil, Stellwerkspaket } from '../kern/typen.ts';

const json = (p: string) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const paket = json('stellwerke/rottenburg.json') as Stellwerkspaket, profil = json('profile/l90.json') as Bauartprofil;

test('Alle Klänge sind sauber und Schleifen ohne Knacken', () => {
  for (const [k, f] of Object.entries(KLAENGE)) {
    const x = f(), spitze = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert.ok(x.every(Number.isFinite), k); assert.ok(spitze > 0.3 && spitze < 0.9, `${k}: Pegel ${spitze}`);
    let sprung = 0; for (let i = 1; i < x.length; i++) sprung = Math.max(sprung, Math.abs(x[i]! - x[i - 1]!));
    if ((SCHLEIFEN as string[]).includes(k)) assert.ok(Math.abs(x[0]! - x.at(-1)!) <= sprung, `${k}: Naht`); else assert.ok(Math.abs(x[0]!) < 0.05 && Math.abs(x.at(-1)!) < 0.05, `${k}: Anfang oder Ende knackt`);
  }
  assert.ok(RATE >= 22050);
});

test('Entfernung nimmt bis zum Bahnsteig ab und danach wieder zu', () => {
  const k = new Kern(paket, profil), g = new Gehoer(paket), z = { nr: 'T', art: 'zug' as const, laenge: 50, achsen: 8, vmax: 100, mitte: false };
  k.setzeZug({ ...z, richtung: 'west', abschnitt: '221' }); const x = k.z.zuege[0]!, weg = ['221', '2W1', '201', '2W4', '211'], l = (id: string) => [...paket.abschnitte, ...paket.weichen].find(a => a.id === id)!.laenge, werte: number[] = [];
  x.spur = [weg[0]!]; x.pos = 60; for (let i = 0; i < 1500; i += 10) { x.pos += 10; while (x.pos > l(x.spur.at(-1)!)) { x.pos -= l(x.spur.at(-1)!); x.spur.push(weg[x.spur.length]!); } werte.push(g.entfernung(x)['2']!); if (x.spur.length === weg.length && x.pos > 300) break; }
  const tief = werte.indexOf(Math.min(...werte)); assert.ok(Math.min(...werte) <= 5); assert.ok(werte[0]! > 400 && werte.at(-1)! > 300);
  for (let i = 1; i < werte.length; i++) assert.ok(i <= tief ? werte[i]! <= werte[i - 1]! : werte[i]! >= werte[i - 1]!, `Schritt ${i}: ${werte[i - 1]} dann ${werte[i]}`);
});
