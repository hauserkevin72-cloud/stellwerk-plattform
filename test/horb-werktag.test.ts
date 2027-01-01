import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fahreBis } from '../kern/automatik.ts';
import { tagesplan } from '../kern/echtzeit.ts';
import { Kern } from '../kern/kern.ts';
import type { Stellwerkspaket } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')), profil = lies('../profile/l90.json');
// Ein Tag dauert lange. Werktag und Wochenende stehen in zwei Dateien, damit sie gleichzeitig laufen.
const TAG = '2027-01-14';

test(`Horb: Ein ganzer Tag läuft ohne Stau und pünktlich (${TAG})`, () => {
  const p = lies('../stellwerke/rottweil.json') as Stellwerkspaket, plan = tagesplan(p, TAG), k = new Kern({ ...p, fahrplan: plan }, profil); let stoerung = ''; const melde = k.meldung.bind(k); k.meldung = (art, text) => { if (art === 'stoerung') stoerung ||= text; melde(art, text); };
  fahreBis(k, 27.7 * 3600); assert.equal(stoerung, ''); assert.deepEqual(k.z.offen, []); assert.deepEqual(k.z.zuege.map(z => z.nr), []);
  for (const x of plan) x.halte!.forEach((h, i) => { const q = k.z.laeufe![x.nr]!.halte[i]!; if (q.ab !== undefined) assert.ok(q.ab - h.abfahrt < 90, `${x.nr} fährt ${Math.round(q.ab - h.abfahrt)} s zu spät ab`); assert.ok(!q.gleis || q.gleis === h.gleis, x.nr); });
});
