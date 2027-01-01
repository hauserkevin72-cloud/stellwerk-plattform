// Konten vom zentralen Kontodienst. Läuft im Programm des Spielers, prüft selbst nichts und enthält kein Geheimnis.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { streu, type Konto } from './konten.ts';
import { nein, type Antwort, type Ich, type Quelle, type Stand, type W } from './quelle.ts';

const MIN = 60_000, TAG = 1440 * MIN, NETZ = 'Der Anmeldeserver ist gerade nicht erreichbar. Bitte prüfe deine Internetverbindung.';
/** So lange darf man nach der letzten Anmeldung ohne Internet weiterspielen. */
export const OHNE_NETZ = 14 * TAG;
type Merk = Record<string, { ich: Ich; bis: number; bleiben: boolean }>;

export class Fern implements Quelle {
  stand: Stand = { art: 'zentral', anbieter: [] }; private adresse: string; private merkDatei: string; private offenDatei: string; private jetzt: () => number;
  private merk: Merk; private offen: Record<string, Record<string, { sekunden: number; zuege: number }>>; private geprueft = new Map<string, number>(); private sitzungen = new Map<string, string>(); private gebucht = 0; private laeuft: Promise<void> | null = null;
  constructor(adresse: string, ordner: string, jetzt = Date.now) {
    const u = new URL(adresse); if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1') throw new Error('Der Anmeldeserver braucht https'); this.adresse = adresse.replace(/\/$/, ''); this.jetzt = jetzt;
    const lies = (f: string) => { try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}; } catch { return {}; } };
    this.merkDatei = resolve(ordner, 'anmeldung.json'); this.offenDatei = resolve(ordner, 'nutzung-offen.json'); this.offen = lies(this.offenDatei);
    this.merk = Object.fromEntries(Object.entries(lies(this.merkDatei) as Merk).filter(([, m]) => m.bleiben));
  }
  /** Fragt, welche Wege zur Anmeldung es gibt. Ohne Antwort bleiben E-Mail und Passwort. */
  async holeStand() { try { const s = await (await fetch(this.adresse + '/api/stand', { signal: AbortSignal.timeout(5000) })).json() as Stand; this.stand = { art: 'zentral', anbieter: s.anbieter.filter(a => typeof a === 'string') }; } catch { /* später noch einmal */ } }

  private async ruf(typ: string, wert: W, sitzung: string): Promise<Antwort & { netz?: boolean }> {
    try {
      const r = await fetch(this.adresse + '/api/frage', { method: 'POST', headers: { 'content-type': 'application/json', ...(sitzung ? { authorization: `Bearer ${sitzung}` } : {}) }, body: JSON.stringify({ typ, wert }), signal: AbortSignal.timeout(20_000) });
      if (r.status === 429) return { ...nein('Zu viele Anfragen. Bitte warte einen Moment.'), netz: true }; if (!r.ok) throw new Error(String(r.status)); return await r.json() as Antwort;
    } catch { return { ...nein(NETZ), netz: true }; }
  }
  private schreibe() { writeFileSync(this.merkDatei, JSON.stringify(this.merk), { mode: 0o600 }); }
  private vergiss(sitzung: string) { delete this.merk[streu(sitzung)]; this.geprueft.delete(sitzung); this.schreibe(); }
  private merke(a: Antwort, sitzung: string, bleiben?: boolean): Ich {
    const ich = { konto: a.konto, nutzung: a.nutzung, stellwerke: a.stellwerke } as Ich, t = this.jetzt(), s = streu(sitzung); for (const [x, m] of Object.entries(this.merk)) if (m.bis < t) delete this.merk[x];
    this.merk[s] = { ich, bis: t + OHNE_NETZ, bleiben: bleiben ?? this.merk[s]?.bleiben ?? false }; this.geprueft.set(sitzung, t); this.sitzungen.set(String(ich.konto.id), sitzung); this.schreibe(); return ich;
  }

  async frage(typ: string, w: W, sitzung: string): Promise<Antwort> {
    const s = typeof w.sitzung === 'string' ? w.sitzung : '', bekannt = this.merk[streu(s)]; if (typ === 'sitzung' && !bekannt) return nein(''); // unbekannt oder ohne „Angemeldet bleiben“
    const { netz, ...a } = await this.ruf(typ, w, sitzung);
    if (typ === 'sitzung') { if (a.ok) { this.merke(a, s); return a; } if (!netz) { this.vergiss(s); return nein(''); } return bekannt!.bis > this.jetzt() ? { ok: true, text: '', sitzung: s, ...bekannt!.ich, offline: true } : a; }
    if (typ === 'abmelden') { this.vergiss(sitzung); return { ok: true, text: '', abgemeldet: true }; }
    if (a.ok && a.sitzung && a.konto) this.merke(a, a.sitzung, w.bleiben === true); else if (a.ok && a.konto && sitzung) this.merke(a, sitzung);
    if (a.abgemeldet && sitzung) this.vergiss(sitzung); return a;
  }
  async pruefe(sitzung: string): Promise<Ich | null | undefined> {
    const t = this.jetzt(); if (t - (this.geprueft.get(sitzung) ?? 0) < 5 * MIN) return undefined; this.geprueft.set(sitzung, t);
    const a = await this.ruf('ich', {}, sitzung); if (a.ok) return this.merke(a, sitzung); if (a.abgemeldet) { this.vergiss(sitzung); return null; }
    const m = this.merk[streu(sitzung)]; return m && m.bis < t ? null : undefined;
  }

  async anbieterBeginn(anbieter: string, zustand: string, port: number): Promise<Antwort & { url?: string; geheim?: string }> {
    const geheim = randomBytes(32).toString('base64url'), a = await this.ruf('anbieterBeginn', { anbieter, zustand, port, pruef: createHash('sha256').update(geheim).digest('base64url') }, ''), url = typeof a.url === 'string' ? a.url : '';
    return !a.ok ? a : url.startsWith('https://') || url.startsWith('http://127.0.0.1:') ? { ...a, url, geheim } : nein('Das hat nicht geklappt.');
  }

  anbieterAbschluss(rueck: URLSearchParams, geheim: string, w: W, sitzung: string): Promise<Antwort> { const code = rueck.get('code'); return code ? this.frage('anbieterAbschluss', { ...w, code, geheim }, w.verbinden ? sitzung : '') : Promise.resolve(nein('Die Anmeldung wurde abgebrochen.')); }

  zaehle(k: Konto, sitzung: string, stellwerk: string, sekunden: number, zuege: number) {
    this.sitzungen.set(String(k.id), sitzung); const o = (this.offen[String(k.id)] ??= {}), n = (o[stellwerk] ??= { sekunden: 0, zuege: 0 }); n.sekunden += sekunden; n.zuege += zuege;
    writeFileSync(this.offenDatei, JSON.stringify(this.offen)); if (this.jetzt() - this.gebucht > MIN) { this.gebucht = this.jetzt(); void this.buche(); }
  }
  /** Meldet gesammelte Spielzeit. Ohne Netz bleibt sie liegen und geht beim nächsten Mal mit. */
  private buche(): Promise<void> {
    return this.laeuft ??= (async () => {
      for (const [id, o] of Object.entries(this.offen)) for (const [stellwerk, n] of Object.entries(o)) {
        const sitzung = this.sitzungen.get(id), sekunden = Math.round(n.sekunden), zuege = n.zuege; if (!sitzung) continue;
        if (!(await this.ruf('zaehle', { stellwerk, sekunden, zuege }, sitzung)).ok) continue;
        n.sekunden -= sekunden; n.zuege -= zuege; if (!n.zuege && n.sekunden < 1) delete o[stellwerk]; writeFileSync(this.offenDatei, JSON.stringify(this.offen));
      }
    })().finally(() => { this.laeuft = null; });
  }
  async ende() { await Promise.race([this.buche(), new Promise(g => setTimeout(g, 3000))]); }
}
