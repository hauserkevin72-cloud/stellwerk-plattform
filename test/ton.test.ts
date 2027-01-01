import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anruecker } from '../oberflaeche/meldung.ts';
import { KLAENGE, RATE, SCHLEIFEN } from '../oberflaeche/klaenge.ts';

test('Alle Klänge sind sauber und Schleifen ohne Knacken', () => {
  for (const [k, f] of Object.entries(KLAENGE)) {
    const x = f(), spitze = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert.ok(x.every(Number.isFinite), k); assert.ok(spitze > 0.3 && spitze < 0.9, `${k}: Pegel ${spitze}`);
    let sprung = 0; for (let i = 1; i < x.length; i++) sprung = Math.max(sprung, Math.abs(x[i]! - x[i - 1]!));
    if ((SCHLEIFEN as string[]).includes(k)) assert.ok(Math.abs(x[0]! - x.at(-1)!) <= sprung, `${k}: Naht`); else assert.ok(Math.abs(x[0]!) < 0.05 && Math.abs(x.at(-1)!) < 0.05, `${k}: Anfang oder Ende knackt`);
  }
  assert.ok(RATE >= 22050);
});

test('Anrückmelder nur für Züge, die auf das Einfahrsignal zufahren', () => {
  const signale = [{ id: 'A', art: 'einfahr', richtung: 'west', abschnitt: 'S' }, { id: 'N1', art: 'ausfahr', richtung: 'west', abschnitt: 'G' }], z = (nr: string, ort: string, richtung: 'ost' | 'west', angeboten = false) => ({ nr, ort, richtung, angeboten, halt: false });
  assert.deepEqual(anruecker(signale, [z('1', 'S', 'west'), z('2', 'S', 'ost'), z('3', 'G', 'west'), z('4', 'S', 'west', true)]), [{ zug: '1', signal: 'A', nr: 0 }]);
});
