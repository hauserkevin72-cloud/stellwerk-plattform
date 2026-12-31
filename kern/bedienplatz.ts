import type { Kern } from './kern.ts';
import type { Antwort } from './typen.ts';

/** Eingabezeile und Kommandofreigabe eines Arbeitsplatzes. Alle Fenster eines Nutzers teilen denselben Bedienplatz. */
export class Bedienplatz {
  eingabe = ''; kf: 0 | 1 | 2 = 0; antwort: Antwort | null = null;
  private schritte: string[] = []; private kern: Kern;
  constructor(kern: Kern) { this.kern = kern; }

  setze(text: string) { this.schritte.push(this.eingabe); this.eingabe = text.slice(0, 40).toUpperCase(); this.kf = 0; this.antwort = null; }
  ruecknehmen() { this.eingabe = this.schritte.pop() ?? ''; this.kf = 0; this.antwort = null; }
  abbrechen() { this.eingabe = ''; this.schritte = []; this.kf = 0; this.antwort = null; }
  verarbeiten(): Antwort {
    if (this.kern.kfPflichtig(this.eingabe)) { this.kf = 1; return this.antwort = { ok: true, text: 'Anzeige prüfen, dann KF 1' }; }
    return this.ausfuehren(false);
  }
  kf1(): Antwort { if (this.kf !== 1) return this.antwort = { ok: false, text: 'KF 1 nicht zulässig' }; this.kf = 2; return this.antwort = { ok: true, text: 'KF 2 erwartet' }; }
  kf2(): Antwort { if (this.kf !== 2) return this.antwort = { ok: false, text: 'KF 2 nicht zulässig' }; return this.ausfuehren(true); }
  private ausfuehren(kf: boolean): Antwort { const t = this.eingabe, a = this.kern.bediene(t, kf); this.abbrechen(); return this.antwort = { ok: a.ok, text: a.ok ? `${t} ausgeführt` : `${t}: ${a.text}` }; }
}
