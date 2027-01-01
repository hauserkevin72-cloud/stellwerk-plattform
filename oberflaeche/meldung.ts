import type { Lage } from './gleisbild.ts';

export interface TonSignal { id: string; art: string; richtung: string; abschnitt: string }
/** Ein Anrückmelder je Einfahrsignal: der Zug ist im Abschnitt davor und fährt darauf zu. */
export const anruecker = (signale: TonSignal[], zuege: Lage['zuege']) => signale.filter(s => s.art === 'einfahr').flatMap((s, nr) => zuege.filter(z => !z.angeboten && z.ort === s.abschnitt && z.richtung === s.richtung).map(z => ({ zug: z.nr, signal: s.id, nr })));
