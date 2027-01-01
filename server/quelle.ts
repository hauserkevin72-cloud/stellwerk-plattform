// Woher die Konten kommen: aus der Datenbank hier (Testbetrieb und Kontodienst) oder über das Netz vom Kontodienst (`fern.ts`).
import type { Angebot, Ergebnis, Konten, Konto, KontoId, Mail, Rolle } from './konten.ts';
import type { Anbieterdienst } from './anbieter.ts';
import { alleStellwerke, type Katalogeintrag } from './katalog.ts';

export type W = Record<string, unknown>;
export type Antwort = W & { ok: boolean; text: string; sitzung?: string; konto?: Konto; abgemeldet?: boolean; geloescht?: boolean };
export interface Nutzung { stellwerk: string; sekunden: number; zuege: number; zuletzt: number }
export interface Ich { konto: Konto; nutzung: Nutzung[]; stellwerke: (Katalogeintrag & { frei: boolean; cent: number; meins: boolean })[]; offline?: boolean; verkauf?: Verkaufsstand }
/** Bestellung oder eingegebener Schlüssel eines Spielers. */
export interface Anfrage { id: string; art: 'kauf' | 'schluessel'; stellwerk: string; nummer: string; cent: number; zustand: 'offen' | 'erledigt' | 'abgelehnt'; grund: string; seit: number }
export interface Verkaufsstand { offen: boolean; anfragen: Anfrage[] }
export interface Stand { art: 'test' | 'mail' | 'zentral' | 'base44'; anbieter: string[] }
export interface Quelle {
  stand: Stand;
  frage(typ: string, w: W, sitzung: string, ip: string): Promise<Antwort>;
  /** Aktueller Stand zur Sitzung, `null` wenn sie nicht mehr gilt, `undefined` wenn nichts Neues bekannt ist. */
  pruefe(sitzung: string): Promise<Ich | null | undefined>;
  zaehle(k: Konto, sitzung: string, stellwerk: string, sekunden: number, zuege: number): void;
  /** Anmeldung im Browser über Google und andere. `zustand` und `port` führen auf diesen Rechner zurück. */
  anbieterBeginn?(anbieter: string, zustand: string, port: number): Promise<Antwort & { url?: string; geheim?: string }>;
  anbieterAbschluss?(rueck: URLSearchParams, geheim: string, w: W, sitzung: string): Promise<Antwort>;
  /** Inhalt eines Stellwerks, das nicht im Programm liegt, oder `null` ohne Berechtigung. */
  datei?(sitzung: string, k: Konto, stellwerk: string): Promise<string | null>;
  ende(): Promise<void>;
}
export const KONTOFRAGEN = new Set(['registrieren', 'bestaetigen', 'erneut', 'anmelden', 'vergessen', 'neuesPasswort', 'sitzung', 'benutzername', 'anbieterTrennen', 'ich', 'abmelden', 'ueberallAbmelden', 'passwortAendern', 'kontoLoeschen', 'meineDaten', 'nutzer', 'rolle', 'sperren', 'angebot', 'freischalten', 'kaufen', 'einloesen', 'verkauf', 'kasse', 'bestellung', 'schluesselErzeugen', 'schluesselLoeschen', 'hochladen', 'schutz', 'einreichen', 'meineEinreichungen', 'einreichungen', 'einreichungPlan', 'veroeffentlichen', 'ablehnen', 'zuruecknehmen']);
export const txt = (w: W, k: string) => typeof w[k] === 'string' ? (w[k] as string).slice(0, 300) : '';
export const nein = (text: string, feld?: string) => ({ ok: false, text, ...(feld ? { feld } : {}) });
export const kennt = (stellwerk: string) => alleStellwerke().some(s => s.id === stellwerk);
export const katalog = (rolle: Rolle, angebot: (id: string) => Angebot, besitz: string[]) => alleStellwerke().filter(s => !s.zurueck || rolle === 'administrator' || besitz.includes(s.id)).map(s => { const { frei, cent } = angebot(s.id); return { ...s, frei: frei && !s.zurueck, cent, meins: (frei && !s.zurueck) || rolle === 'administrator' || besitz.includes(s.id) }; });
export const angabenAus = (w: W) => ({ name: txt(w, 'name'), mail: txt(w, 'mail'), passwort: txt(w, 'passwort'), wiederholung: txt(w, 'wiederholung'), zustimmung: w.zustimmung === true });

/** Konten in der Datenbank auf diesem Rechner. */
export class LokaleQuelle implements Quelle {
  konten: Konten; post: ((m: Mail) => Promise<void>) | null; stand: Stand; anbieter: Anbieterdienst | null;
  constructor(konten: Konten, post: ((m: Mail) => Promise<void>) | null, anbieter: Anbieterdienst | null = null) { this.konten = konten; this.post = post; this.anbieter = anbieter; this.stand = { art: post ? 'mail' : 'test', anbieter: anbieter?.namen() ?? [] }; }
  private ich(k: Konto): Ich { return { konto: k, nutzung: this.konten.nutzung(k.id), stellwerke: katalog(k.rolle, id => this.konten.angebot(id), this.konten.besitz(k.id)) }; }
  async pruefe(sitzung: string) { const k = this.konten.konto(sitzung); return k ? this.ich(k) : null; }
  zaehle(k: Konto, _: string, stellwerk: string, sekunden: number, zuege: number) { this.konten.zaehle(k.id, stellwerk, sekunden, zuege); }
  async ende() { /* Die Datenbank schreibt sofort. */ }

  async frage(typ: string, w: W, sitzung: string, ip: string): Promise<Antwort> {
    const k = sitzung ? this.konten.konto(sitzung) : null, { mail, konto, ...a } = await this.offene(typ, w, k, ip) ?? (k ? await this.eigene(typ, k, w, sitzung) : { ...nein('Bitte melde dich an.'), abgemeldet: true }) as Ergebnis; let r: Antwort = a;
    if (mail && this.post) {
      // Beim Zurücksetzen nicht warten: die Antwortzeit verriete sonst, ob es das Konto gibt.
      const weg = this.post(mail); if (typ === 'vergessen') weg.catch(e => console.error('Mail nicht gesendet:', (e as Error).message));
      else try { await weg; } catch (e) { console.error('Mail nicht gesendet:', (e as Error).message); r = nein('Die E-Mail konnte nicht verschickt werden. Bitte versuche es später noch einmal.'); }
    } else if (mail) r.testmail = mail;
    return konto && r.ok ? { ...r, ...this.ich(konto) } : r;
  }
  private async offene(typ: string, w: W, k: Konto | null, ip: string): Promise<Ergebnis | null> {
    const { konten } = this, bleiben = w.bleiben === true;
    switch (typ) {
      case 'registrieren': return konten.registriere(angabenAus(w), ip);
      case 'bestaetigen': return konten.bestaetige(txt(w, 'vorgang'), txt(w, 'code'), bleiben);
      case 'erneut': return konten.erneut(txt(w, 'vorgang'));
      case 'anmelden': return konten.anmelde(txt(w, 'mail'), txt(w, 'passwort'), bleiben, ip);
      case 'vergessen': return konten.vergessen(txt(w, 'mail'), ip);
      case 'neuesPasswort': return konten.neuesPasswort(txt(w, 'vorgang'), txt(w, 'code'), txt(w, 'passwort'), txt(w, 'wiederholung'));
      case 'anbieterBeginn': return this.anbieter?.beginne(txt(w, 'anbieter'), txt(w, 'pruef'), txt(w, 'zustand'), Number(w.port)) ?? nein('Dieser Weg ist nicht eingerichtet.');
      case 'anbieterAbschluss': { const a = this.anbieter?.loeseEin(txt(w, 'code'), txt(w, 'geheim')); if (!a) return nein('Die Anmeldung ist abgelaufen. Bitte versuche es noch einmal.'); return w.verbinden !== true ? konten.anmeldeMit(a, bleiben) : k ? konten.verbinde(k.id, a) : nein('Bitte melde dich an.'); }
      case 'benutzername': return konten.neuMit(txt(w, 'vorgang'), txt(w, 'name'), w.zustimmung === true, bleiben);
      case 'sitzung': { const s = txt(w, 'sitzung'), x = konten.konto(s); return x ? { ok: true, text: '', sitzung: s, konto: x } : nein(''); }
      default: return null;
    }
  }
  private async eigene(typ: string, k: Konto, w: W, sitzung: string): Promise<Antwort | Ergebnis> {
    const { konten } = this, id = w.id as KontoId, stellwerk = txt(w, 'stellwerk');
    if (['angebot', 'freischalten'].includes(typ) && !kennt(stellwerk)) return nein('Dieses Stellwerk gibt es nicht.');
    if (['rolle', 'sperren', 'freischalten'].includes(typ) && typeof id !== 'number') return nein('Das Konto gibt es nicht mehr.');
    switch (typ) {
      case 'ich': return { ok: true, text: '', konto: k };
      case 'abmelden': konten.abmelde(sitzung); return { ok: true, text: '', abgemeldet: true };
      case 'ueberallAbmelden': konten.beendeAlle(k.id); return { ok: true, text: '', abgemeldet: true };
      case 'passwortAendern': { const r = await konten.aenderePasswort(k.id, txt(w, 'alt'), txt(w, 'passwort'), txt(w, 'wiederholung')); return { ...r, abgemeldet: r.ok }; }
      case 'kontoLoeschen': { const r = await konten.loesche(k.id, txt(w, 'alt')); return { ...r, geloescht: r.ok, abgemeldet: r.ok }; }
      case 'meineDaten': return { ok: true, text: '', daten: this.ich(k) };
      case 'nutzer': { const l = konten.liste(k, txt(w, 'suche')); return l ? { ok: true, text: '', anzahl: konten.anzahl(), nutzer: l.map(n => ({ ...n, besitz: konten.besitz(n.id) })) } : nein('Dafür fehlt dir die Berechtigung.'); }
      case 'rolle': return konten.setzeRolle(k, id, txt(w, 'rolle') as Rolle);
      case 'sperren': return konten.sperre(k, id, w.zu === true);
      case 'angebot': return konten.setzeAngebot(k, stellwerk, w.frei === true, Number(w.cent));
      case 'freischalten': return konten.schalteFrei(k, id, stellwerk, w.an === true);
      case 'anbieterTrennen': return konten.trenne(k.id, txt(w, 'anbieter'));
      case 'zaehle': { const s = Number(w.sekunden), z = Number(w.zuege); if (!kennt(stellwerk) || !(s >= 0 && s <= 30 * 86_400) || !(Number.isInteger(z) && z >= 0 && z <= 50_000)) return nein('Ungültige Angaben.'); konten.zaehle(k.id, stellwerk, s, z); return { ok: true, text: '' }; }
      default: return nein('Das geht hier nicht.');
    }
  }
}
