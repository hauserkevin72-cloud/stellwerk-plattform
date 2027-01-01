import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anruecker } from '../oberflaeche/meldung.ts';

test('Anrückmelder nur für Züge, die auf das Einfahrsignal zufahren', () => {
  const signale = [{ id: 'A', art: 'einfahr', richtung: 'west', abschnitt: 'S' }, { id: 'N1', art: 'ausfahr', richtung: 'west', abschnitt: 'G' }], z = (nr: string, ort: string, richtung: 'ost' | 'west', angeboten = false) => ({ nr, ort, richtung, angeboten, halt: false });
  assert.deepEqual(anruecker(signale, [z('1', 'S', 'west'), z('2', 'S', 'ost'), z('3', 'G', 'west'), z('4', 'S', 'west', true)]), [{ zug: '1', signal: 'A', nr: 0 }]);
});
