// Woher die Konten kommen: von diesem Rechner (Testbetrieb) oder zentral von Base44.
import type { Angebot, Ergebnis, Konten, Konto, KontoId, Mail, Rolle } from './konten.ts';
import { KATALOG, type Katalogeintrag } from './katalog.ts';

export type W = Record<string, unknown>;
export type Antwort = W & { ok: boolean; text: string; sitzung?: string; konto?: Konto; abgemeldet?: boolean; geloescht?: boolean };
export interface Nutzung { stellwerk: string; sekunden: number; zuege: number; zuletzt: number }
export interface Ich { konto: Konto; nutzung: Nutzung[]; stellwerke: (Katalogeintrag & { frei: boolean; cent: number; meins: boolean })[]; offline?: boolean }
export interface Stand { art: 'test' | 'mail' | 'base44'; anbieter: string[] }
export interface Quelle {
  stand: Stand;
  frage(typ: string, w: W, sitzung: string, ip: string): Promise<Antwort>;
  /** Aktueller Stand zur Sitzung, `null` wenn sie nicht mehr gilt, `undefined` wenn nichts Neues bekannt ist. */
  pruefe(sitzung: string): Promise<Ich | null | undefined>;
  zaehle(k: Konto, sitzung: string, stellwerk: string, sekunden: number, zuege: number): void;
  /** Adresse zur Anmeldung im Browser. `rueck` liegt auf diesem Rechner. */
  anbieterAdresse?(name: string, rueck: string): string | null;
  mitToken?(token: string, bleiben?: boolean): Promise<Antwort>;
  ende(): Promise<void>;
}
export const KONTOFRAGEN = new Set(['registrieren', 'bestaetigen', 'erneut', 'anmelden', 'vergessen', 'neuesPasswort', 'sitzung', 'benutzername', 'ich', 'abmelden', 'ueberallAbmelden', 'passwortAendern', 'kontoLoeschen', 'meineDaten', 'nutzer', 'rolle', 'sperren', 'angebot', 'freischalten']);
export const txt = (w: W, k: string) => typeof w[k] === 'string' ? (w[k] as string).slice(0, 300) : '';
export const nein = (text: string, feld?: string) => ({ ok: false, text, ...(feld ? { feld } : {}) });
export const kennt = (stellwerk: string) => KATALOG.some(s => s.id === stellwerk);
export const katalog = (rolle: Rolle, angebot: (id: string) => Angebot, besitz: string[]) => KATALOG.map(s => { const { frei, cent } = angebot(s.id); return { ...s, frei, cent, meins: frei || rolle === 'administrator' || besitz.includes(s.id) }; });
export const angabenAus = (w: W) => ({ name: txt(w, 'name'), mail: txt(w, 'mail'), passwort: txt(w, 'passwort'), wiederholung: txt(w, 'wiederholung'), zustimmung: w.zustimmung === true });

/** Konten in der Datenbank auf diesem Rechner. */
export class LokaleQuelle implements Quelle {
  konten: Konten; post: ((m: Mail) => Promise<void>) | null; stand: Stand;
  constructor(konten: Konten, post: ((m: Mail) => Promise<void>) | null) { this.konten = konten; this.post = post; this.stand = { art: post ? 'mail' : 'test', anbieter: [] }; }
  private ich(k: Konto): Ich { return { konto: k, nutzung: this.konten.nutzung(k.id), stellwerke: katalog(k.rolle, id => this.konten.angebot(id), this.konten.besitz(k.id)) }; }
  async pruefe(sitzung: string) { const k = this.konten.konto(sitzung); return k ? this.ich(k) : null; }
  zaehle(k: Konto, _: string, stellwerk: string, sekunden: number, zuege: number) { this.konten.zaehle(k.id, stellwerk, sekunden, zuege); }
  async ende() { /* Die Datenbank schreibt sofort. */ }

  async frage(typ: string, w: W, sitzung: string, ip: string): Promise<Antwort> {
    const k = sitzung ? this.konten.konto(sitzung) : null, { mail, konto, ...a } = await this.offene(typ, w, ip) ?? (k ? await this.eigene(typ, k, w, sitzung) : nein('Bitte melde dich an.')) as Ergebnis; let r: Antwort = a;
    if (mail && this.post) {
      // Beim Zurücksetzen nicht warten: die Antwortzeit verriete sonst, ob es das Konto gibt.
      const weg = this.post(mail); if (typ === 'vergessen') weg.catch(e => console.error('Mail nicht gesendet:', (e as Error).message));
      else try { await weg; } catch (e) { console.error('Mail nicht gesendet:', (e as Error).message); r = nein('Die E-Mail konnte nicht verschickt werden. Bitte versuche es später noch einmal.'); }
    } else if (mail) r.testmail = mail;
    return konto && r.ok ? { ...r, ...this.ich(konto) } : r;
  }
  private async offene(typ: string, w: W, ip: string): Promise<Ergebnis | null> {
    const { konten } = this, bleiben = w.bleiben === true;
    switch (typ) {
      case 'registrieren': return konten.registriere(angabenAus(w), ip);
      case 'bestaetigen': return konten.bestaetige(txt(w, 'vorgang'), txt(w, 'code'), bleiben);
      case 'erneut': return konten.erneut(txt(w, 'vorgang'));
      case 'anmelden': return konten.anmelde(txt(w, 'mail'), txt(w, 'passwort'), bleiben, ip);
      case 'vergessen': return konten.vergessen(txt(w, 'mail'), ip);
      case 'neuesPasswort': return konten.neuesPasswort(txt(w, 'vorgang'), txt(w, 'code'), txt(w, 'passwort'), txt(w, 'wiederholung'));
      case 'sitzung': { const s = txt(w, 'sitzung'), k = konten.konto(s); return k ? { ok: true, text: '', sitzung: s, konto: k } : nein(''); }
      default: return null;
    }
  }
  private async eigene(typ: string, k: Konto, w: W, sitzung: string): Promise<Antwort | Ergebnis> {
    const { konten } = this, id = w.id as KontoId, stellwerk = txt(w, 'stellwerk');
    if (['angebot', 'freischalten'].includes(typ) && !kennt(stellwerk)) return nein('Dieses Stellwerk gibt es nicht.');
    if (['rolle', 'sperren', 'freischalten'].includes(typ) && typeof id !== 'number') return nein('Das Konto gibt es nicht mehr.');
    switch (typ) {
      case 'ich': return { ok: true, text: '', konto: k };
      case 'abmelden': konten.abmelde(sitzung); return { ok: true, text: '' };
      case 'ueberallAbmelden': konten.beendeAlle(k.id); return { ok: true, text: '' };
      case 'passwortAendern': return konten.aenderePasswort(k.id, txt(w, 'alt'), txt(w, 'passwort'), txt(w, 'wiederholung'));
      case 'kontoLoeschen': { const r = await konten.loesche(k.id, txt(w, 'alt')); return { ...r, geloescht: r.ok }; }
      case 'meineDaten': return { ok: true, text: '', daten: this.ich(k) };
      case 'nutzer': { const l = konten.liste(k, txt(w, 'suche')); return l ? { ok: true, text: '', anzahl: konten.anzahl(), nutzer: l.map(n => ({ ...n, besitz: konten.besitz(n.id) })) } : nein('Dafür fehlt dir die Berechtigung.'); }
      case 'rolle': return konten.setzeRolle(k, id, txt(w, 'rolle') as Rolle);
      case 'sperren': return konten.sperre(k, id, w.zu === true);
      case 'angebot': return konten.setzeAngebot(k, stellwerk, w.frei === true, Number(w.cent));
      case 'freischalten': return konten.schalteFrei(k, id, stellwerk, w.an === true);
      default: return nein('Das geht hier nicht.');
    }
  }
}
