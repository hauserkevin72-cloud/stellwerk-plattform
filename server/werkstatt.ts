// Entwürfe der Ersteller auf diesem Rechner, je Konto ein Ordner. Zum Probespielen wird der Entwurf in ein Stellwerkspaket umgerechnet.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { PLAN_ID, liesPlan, type Bauplan } from '../kern/bauplan.ts';
import { baue } from '../kern/werkstatt.ts';
import { nein, type Antwort, type W } from './quelle.ts';
import type { Rolle } from './konten.ts';

export const darfErstellen = (r: Rolle | undefined) => r === 'administrator' || r === 'entwickler';
export const ENTWURF = 'entwurf-';
const HOECHSTENS = 100, FALSCH = 'Dieser Entwurf ist beschädigt oder stammt aus einer anderen Version.';
/** Fertiges Paket zu einem Plan, oder der erste Fehler. */
export function paketAus(plan: Bauplan): { paket: string } | { fehler: string } { const e = baue(plan); return e.paket ? { paket: JSON.stringify(e.paket) } : { fehler: e.befunde.find(b => b.art === 'fehler')?.text ?? FALSCH }; }

export class Werkstatt {
  private ordner: string; constructor(eigenerOrdner: string) { this.ordner = resolve(eigenerOrdner, 'werkstatt'); }
  private datei(id: string) { return resolve(this.ordner, id + '.json'); }
  lies(id: string): Bauplan | null { if (!PLAN_ID.test(id) || !existsSync(this.datei(id))) return null; try { return liesPlan(JSON.parse(readFileSync(this.datei(id), 'utf8'))); } catch { return null; } }
  private alle() { return existsSync(this.ordner) ? readdirSync(this.ordner).filter(f => f.endsWith('.json') && PLAN_ID.test(f.slice(0, -5))).map(f => f.slice(0, -5)) : []; }
  schreibe(plan: Bauplan) { mkdirSync(this.ordner, { recursive: true }); const f = this.datei(plan.id); writeFileSync(f + '.neu', JSON.stringify(plan)); renameSync(f + '.neu', f); }
  /** Paket zum Probespielen. Es trägt eine eigene Kennung, damit es nie mit dem veröffentlichten Stellwerk verwechselt wird. */
  probe(id: string): { paket: string } | { fehler: string } { const p = this.lies(id); return p ? paketAus({ ...p, id: ENTWURF + p.id }) : { fehler: FALSCH }; }

  frage(w: W): Antwort {
    const id = typeof w.id === 'string' ? w.id : '';
    switch (w.tu) {
      case 'liste': return { ok: true, text: '', entwuerfe: this.alle().map(x => ({ p: this.lies(x), zeit: statSync(this.datei(x)).mtimeMs })).filter(x => x.p).map(({ p, zeit }) => ({ id: p!.id, name: p!.name, text: p!.text, zeit, zuege: p!.zuege.length })).sort((a, b) => b.zeit - a.zeit) };
      case 'neu': return { ok: true, text: '', id: 'w' + randomBytes(8).toString('hex') };
      case 'lade': { const p = this.lies(id); return p ? { ok: true, text: '', plan: p } : nein(FALSCH); }
      case 'speichere': { const p = liesPlan(w.plan); if (!p) return nein('Der Entwurf ließ sich nicht speichern, weil er ungültige Angaben enthält.'); if (!existsSync(this.datei(p.id)) && this.alle().length >= HOECHSTENS) return nein(`Mehr als ${HOECHSTENS} Entwürfe gehen nicht.`); this.schreibe(p); return { ok: true, text: 'Gespeichert' }; }
      case 'loesche': if (!PLAN_ID.test(id)) return nein(FALSCH); rmSync(this.datei(id), { force: true }); return { ok: true, text: 'Entwurf gelöscht.' };
      default: return nein('Das geht hier nicht.');
    }
  }
}
