// Zentrale Konten bei Base44. Das Programm spricht die Schnittstelle direkt an, mit dem Zugang des angemeldeten Spielers.
// Im Programm liegt kein Geheimnis: Was jemand lesen und ändern darf, entscheiden allein die Regeln in base44/entities.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { mailForm, pruefeAngaben, pruefeName, pruefePasswort, pruefePreis, streu, type Konto, type Rolle } from './konten.ts';
import { Veroeffentlichung } from './base44-werkstatt.ts';
import { ZUSATZ_ID } from './katalog.ts';
import { Verkauf, type Satz } from './base44-verkauf.ts';
import { schutz } from './base44-schutz.ts';
import { angabenAus, katalog, kennt, nein, txt, type Antwort, type Ich, type Nutzung, type Quelle, type Stand, type W } from './quelle.ts';

export interface Base44Zugang { app: string; /** Adresse der App, zum Beispiel https://stellbezirk.base44.app */ adresse: string; anbieter: string[]; schnittstelle?: string }
interface Nutzer extends Satz { email: string; role: string; disabled?: boolean | null }
interface Spieler extends Satz { name: string; rolle?: Rolle; gesperrt?: boolean; loeschen?: boolean }
interface Besitz extends Satz { nutzer_id: string; stellwerk: string }
interface Angebotssatz extends Satz { stellwerk: string; frei: boolean; cent: number }
interface Nutzungssatz extends Satz { stellwerk: string; sekunden: number; zuege: number; updated_date: string }
class Fehler extends Error { status: number; constructor(status: number, text: string) { super(text); this.status = status; } }

const MIN = 60_000, TAG = 1440 * MIN;
/** So lange darf man nach der letzten Anmeldung ohne Internet weiterspielen. */
export const OHNE_NETZ = 14 * TAG;
const NETZ = 'Der Anmeldeserver ist gerade nicht erreichbar. Bitte prüfe deine Internetverbindung.';
const WEGE: Record<string, string> = { Google: '/apps/auth/login', Microsoft: '/apps/auth/microsoft/login', Facebook: '/apps/auth/facebook/login', Apple: '/apps/auth/apple/login' };
const zeit = (s: string | undefined) => Date.parse(s && !/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s + 'Z' : s ?? '') || 0;
const sicher = (u: string) => { const x = new URL(u); if (x.protocol !== 'https:' && x.hostname !== '127.0.0.1') throw new Error('Der Anmeldeserver braucht https'); return u.replace(/\/$/, ''); };

export class Base44 implements Quelle {
  /** Wartezeit vor der zweiten Nachfrage. */ pause = 1500; stand: Stand; private verkauf: Verkauf; private werke: Veroeffentlichung; private z: Base44Zugang; private api: string; private merkDatei: string; private offenDatei: string; private jetzt: () => number;
  private vorgaenge = new Map<string, { mail: string; name: string; token?: string; bis: number }>(); private geprueft = new Map<string, number>(); private token = new Map<string, string>();
  private merk: Record<string, { ich: Ich; bis: number; bleiben: boolean }>; private offen: Record<string, Record<string, { sekunden: number; zuege: number }>>; private gebucht = 0; private laeuft: Promise<void> | null = null;
  constructor(z: Base44Zugang, ordner: string, jetzt = Date.now) {
    if (!/^[\w-]+$/.test(z.app)) throw new Error('Kennung der Base44-App fehlt'); this.z = { ...z, adresse: sicher(z.adresse) }; this.api = sicher(z.schnittstelle ?? 'https://base44.app'); this.jetzt = jetzt;
    this.stand = { art: 'base44', anbieter: z.anbieter.filter(a => WEGE[a]) }; this.merkDatei = resolve(ordner, 'anmeldung.json'); this.offenDatei = resolve(ordner, 'nutzung-offen.json');
    this.verkauf = new Verkauf(this, ordner); this.werke = new Veroeffentlichung(this, this.verkauf); const lies = (f: string) => { try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}; } catch { return {}; } }; this.merk = Object.fromEntries(Object.entries(lies(this.merkDatei) as Base44['merk']).filter(([, m]) => m.bleiben)); this.offen = lies(this.offenDatei);
  }

  private async ruf<T>(art: string, pfad: string, token = '', inhalt?: object): Promise<T> {
    let r: Response; try { r = await fetch(`${this.api}/api${pfad}`, { method: art, headers: { accept: 'application/json', 'content-type': 'application/json', 'x-app-id': this.z.app, ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(inhalt ? { body: JSON.stringify(inhalt) } : {}), signal: AbortSignal.timeout(15_000) }); } catch { throw new Fehler(0, NETZ); }
    const d = await r.json().catch(() => null); if (!r.ok) throw new Fehler(r.status, String(d?.message ?? d?.detail ?? d?.error ?? r.status)); return d as T;
  }
  liste<T>(was: string, token: string, filter?: object, sort = 'created_date', limit = 1000) { return this.ruf<T[]>('GET', `/apps/${this.z.app}/entities/${was}?${new URLSearchParams({ ...(filter ? { q: JSON.stringify(filter) } : {}), sort, limit: String(limit) })}`, token); }
  satz(art: 'POST' | 'PUT' | 'DELETE', was: string, token: string, id: string, inhalt?: object) { return this.ruf<Satz>(art, `/apps/${this.z.app}/entities/${was}${id ? '/' + encodeURIComponent(id) : ''}`, token, inhalt); }
  private anmeldung<T>(was: string, inhalt: object, token = '') { return this.ruf<T>('POST', `/apps/${this.z.app}/auth/${was}`, token, inhalt); }

  private konto(u: Nutzer, s: Spieler | undefined): Konto { const admin = u.role === 'admin'; return { id: u.id, name: s?.name ?? '', mail: u.email, rolle: admin ? 'administrator' : s?.rolle && s.rolle !== 'administrator' ? s.rolle : 'benutzer', haupt: false, gesperrt: !admin && (!!s?.gesperrt || !!u.disabled), seit: zeit(u.created_date), passwort: true, anbieter: [] }; }
  /** Erst daneben schreiben: Ein Abbruch mitten im Schreiben darf niemanden abmelden. */
  private schreibe() { writeFileSync(this.merkDatei + '.neu', JSON.stringify(this.merk), { mode: 0o600 }); renameSync(this.merkDatei + '.neu', this.merkDatei); }
  /** Erst wenn Base44 den Zugang zweimal abweist, ist er abgelaufen. Eine einzelne Störung meldet niemanden ab. */
  private async abgelaufen(token: string) { for (let i = 0; i < 2; i++) { if (i) await new Promise(g => setTimeout(g, this.pause)); try { await this.ruf('GET', `/apps/${this.z.app}/entities/User/me`, token); return false; } catch (e) { if ((e as Fehler).status !== 401) return false; } } return true; }
  private vergiss(sitzung: string) { delete this.merk[streu(sitzung)]; this.geprueft.delete(sitzung); this.schreibe(); }

  private async hole(token: string, bleiben?: boolean): Promise<Ich | 'neu' | 'gesperrt'> {
    const u = await this.ruf<Nutzer>('GET', `/apps/${this.z.app}/entities/User/me`, token);
    const [spieler, angebote, besitz, genutzt, verkauf] = await Promise.all([this.liste<Spieler>('Spieler', token, { created_by_id: u.id }, 'created_date', 1), this.liste<Angebotssatz>('Angebot', token), this.liste<Besitz>('Besitz', token, { nutzer_id: u.id }), this.liste<Nutzungssatz>('Nutzung', token, { created_by_id: u.id }), this.verkauf.stand(token, u.id), this.werke.katalog(token)]);
    const k = this.konto(u, spieler[0]); if (k.gesperrt) return 'gesperrt'; if (!spieler[0]) return 'neu';
    const nutzung = new Map<string, Nutzung>(); for (const n of genutzt) { const d = nutzung.get(n.stellwerk); nutzung.set(n.stellwerk, { stellwerk: n.stellwerk, sekunden: n.sekunden + (d?.sekunden ?? 0), zuege: n.zuege + (d?.zuege ?? 0), zuletzt: Math.max(zeit(n.updated_date), d?.zuletzt ?? 0) }); }
    const ich: Ich = { konto: k, nutzung: [...nutzung.values()].sort((a, b) => b.zuletzt - a.zuletzt), stellwerke: katalog(k.rolle, id => { const a = angebote.find(x => x.stellwerk === id); return { stellwerk: id, frei: a?.frei ?? true, cent: a?.cent ?? 0 }; }, besitz.map(b => b.stellwerk)), ...(verkauf ? { verkauf } : {}) };
    const t = this.jetzt(); for (const [x, m] of Object.entries(this.merk)) if (m.bis < t) delete this.merk[x]; this.merk[streu(token)] = { ich, bis: t + OHNE_NETZ, bleiben: bleiben ?? this.merk[streu(token)]?.bleiben ?? false }; this.geprueft.set(token, t); this.token.set(String(k.id), token); this.schreibe(); return ich;
  }
  private neuerVorgang(mail: string, name: string, token?: string) { const v = randomBytes(24).toString('base64url'), t = this.jetzt(); for (const [x, y] of this.vorgaenge) if (y.bis < t) this.vorgaenge.delete(x); this.vorgaenge.set(v, { mail, name, token, bis: t + 30 * MIN }); return v; }
  /** Nach jeder erfolgreichen Anmeldung. Fehlt der Benutzername noch, wird er erfragt. */
  async mitToken(token: string, bleiben?: boolean, name = ''): Promise<Antwort> {
    let ich = await this.hole(token, bleiben); if (ich === 'neu' && name) { await this.satz('POST', 'Spieler', token, '', { name, zugestimmt: new Date(this.jetzt()).toISOString() }); ich = await this.hole(token, bleiben); }
    if (ich === 'gesperrt') return nein('Dieses Konto ist gesperrt.'); if (ich === 'neu') return { ok: true, text: '', neu: true, vorgang: this.neuerVorgang('', '', token) };
    return { ok: true, text: '', sitzung: token, ...ich };
  }
  async anbieterBeginn(anbieter: string, zustand: string, port: number): Promise<Antwort & { url?: string; geheim?: string }> {
    if (!this.stand.anbieter.includes(anbieter)) return nein('Dieser Weg ist nicht eingerichtet.');
    return { ok: true, text: '', geheim: zustand, url: `${this.z.adresse}/api${WEGE[anbieter]}?${new URLSearchParams({ app_id: this.z.app, from_url: `http://127.0.0.1:${port}/angemeldet?zustand=${zustand}` })}` };
  }
  async anbieterAbschluss(rueck: URLSearchParams, _: string, w: W): Promise<Antwort> { const token = rueck.get('access_token'); if (!token) return nein('Die Anmeldung wurde abgebrochen.'); try { return await this.mitToken(token, w.bleiben === true); } catch (e) { return nein((e as Fehler).status ? 'Das hat nicht geklappt. Bitte versuche es noch einmal.' : NETZ); } }

  async pruefe(sitzung: string): Promise<Ich | null | undefined> {
    const t = this.jetzt(); const i = this.merk[streu(sitzung)]?.ich, oft = i?.konto.rolle === 'administrator' || i?.verkauf?.anfragen.some(a => a.zustand === 'offen');
    if (t - (this.geprueft.get(sitzung) ?? 0) < (oft ? 1 : 5) * MIN) return undefined; if (i?.konto.rolle === 'administrator') void this.verkauf.arbeite(sitzung).catch(e => console.error('Schlüssel nicht geprüft:', (e as Error).message)); this.geprueft.set(sitzung, t);
    try { const n = await this.hole(sitzung); if (typeof n === 'object') return n; if (n === 'neu') return undefined; this.vergiss(sitzung); return null; } catch (e) { if ((e as Fehler).status === 401 && await this.abgelaufen(sitzung)) { this.vergiss(sitzung); return null; } const m = this.merk[streu(sitzung)]; return m && m.bis < t ? null : undefined; }
  }

  zaehle(k: Konto, sitzung: string, stellwerk: string, sekunden: number, zuege: number) {
    this.token.set(String(k.id), sitzung); const o = (this.offen[String(k.id)] ??= {}), n = (o[stellwerk] ??= { sekunden: 0, zuege: 0 }); n.sekunden += sekunden; n.zuege += zuege;
    writeFileSync(this.offenDatei, JSON.stringify(this.offen)); if (this.jetzt() - this.gebucht > 5 * MIN) { this.gebucht = this.jetzt(); void this.buche(); }
  }
  /** Meldet gesammelte Spielzeit. Ohne Netz bleibt sie liegen und geht beim nächsten Mal mit. */
  private buche(): Promise<void> {
    return this.laeuft ??= (async () => {
      for (const [id, o] of Object.entries(this.offen)) for (const [stellwerk, n] of Object.entries(o)) {
        const token = this.token.get(id), sekunden = Math.round(n.sekunden), zuege = n.zuege; if (!token || (!sekunden && !zuege)) continue;
        try {
          const da = (await this.liste<Nutzungssatz>('Nutzung', token, { created_by_id: id, stellwerk }, 'created_date', 1))[0];
          if (da) await this.satz('PUT', 'Nutzung', token, da.id, { sekunden: da.sekunden + sekunden, zuege: da.zuege + zuege }); else await this.satz('POST', 'Nutzung', token, '', { stellwerk, sekunden, zuege });
          n.sekunden -= sekunden; n.zuege -= zuege; if (!n.zuege && n.sekunden < 1) delete o[stellwerk]; writeFileSync(this.offenDatei, JSON.stringify(this.offen));
        } catch { /* später noch einmal */ }
      }
    })().finally(() => { this.laeuft = null; });
  }
  datei(sitzung: string, k: Konto, stellwerk: string) { return this.verkauf.datei(sitzung, String(k.id), k.rolle === 'administrator', stellwerk); }
  async ende() { await Promise.race([this.buche(), new Promise(g => setTimeout(g, 3000))]); }

  async frage(typ: string, w: W, sitzung: string): Promise<Antwort> {
    try { return await this.offene(typ, w) ?? (sitzung ? await this.eigene(typ, w, sitzung) : nein('Bitte melde dich an.')); } catch (e) {
      const f = e as Fehler; if (f.status === 0) return nein(NETZ); if (f.status === 429) return nein('Zu viele Anfragen. Bitte warte einen Moment.');
      if (f.status === 401 && sitzung && await this.abgelaufen(sitzung)) { this.vergiss(sitzung); return { ...nein('Bitte melde dich neu an.'), abgemeldet: true }; } if (f.status === 403 || f.status === 404) return nein('Dafür fehlt dir die Berechtigung.');
      console.error('Base44:', typ, f.status, f.message); return nein('Das hat nicht geklappt. Bitte versuche es noch einmal.');
    }
  }
  private async offene(typ: string, w: W): Promise<Antwort | null> {
    const bleiben = w.bleiben === true, mail = mailForm(txt(w, 'mail')), passwort = txt(w, 'passwort'), id = txt(w, 'vorgang'), v = this.vorgaenge.get(id), abgelaufen = nein('Der Vorgang ist abgelaufen. Bitte beginne von vorn.');
    const gilt = v && v.bis > this.jetzt() ? v : undefined, code = async (m: string, name: string, text = ''): Promise<Antwort> => ({ ok: true, text, vorgang: this.neuerVorgang(m, name) });
    switch (typ) {
      case 'registrieren': { const a = angabenAus(w), schlecht = pruefeAngaben(a); if (schlecht) return { ...schlecht }; try { await this.anmeldung('register', { email: mail, password: passwort }); } catch (e) { const f = e as Fehler; if (f.status < 400 || f.status >= 500 || f.status === 429) throw e; return nein('Die Registrierung wurde abgelehnt. Vielleicht gibt es mit dieser Adresse schon ein Konto.', 'mail'); } return code(mail, a.name.trim().normalize('NFKC')); }
      case 'bestaetigen': {
        if (!gilt?.mail) return abgelaufen; let t: string; try { t = (await this.anmeldung<{ access_token: string }>('verify-otp', { email: gilt.mail, otp_code: txt(w, 'code').replace(/\s/g, '') })).access_token; } catch (e) { if (![400, 401, 403, 404, 422].includes((e as Fehler).status)) throw e; return nein('Der Code stimmt nicht oder ist abgelaufen. Nach fünf Versuchen brauchst du einen neuen Code.', 'code'); }
        this.vorgaenge.delete(id); return t ? this.mitToken(t, bleiben, gilt.name) : nein('Deine Adresse ist bestätigt. Bitte melde dich jetzt an.');
      }
      case 'erneut': if (!gilt?.mail) return abgelaufen; await this.anmeldung('resend-otp', { email: gilt.mail }); return { ok: true, text: 'Ein neuer Code ist unterwegs.' };
      case 'anmelden': try { return await this.mitToken((await this.anmeldung<{ access_token: string }>('login', { email: mail, password: passwort })).access_token, bleiben); } catch (e) {
        const s = (e as Fehler).status; if (s === 403) { await this.anmeldung('resend-otp', { email: mail }); return code(mail, '', 'Bitte bestätige zuerst deine E-Mail-Adresse.'); } if ([400, 401, 404, 422].includes(s)) return nein('E-Mail-Adresse oder Passwort stimmt nicht.'); throw e;
      }
      case 'vergessen': if (!mail.includes('@')) return nein('Bitte gib deine E-Mail-Adresse ein.', 'mail'); try { await this.anmeldung('reset-password-request', { email: mail }); } catch (e) { if (![400, 404].includes((e as Fehler).status)) throw e; } return { ok: true, text: 'Wenn es zu dieser Adresse ein Konto gibt, ist eine E-Mail mit einem Link unterwegs. Damit legst du ein neues Passwort fest.', perLink: true };
      case 'benutzername': { if (!gilt?.token) return abgelaufen; const name = txt(w, 'name').trim().normalize('NFKC'), n = pruefeName(name, w.zustimmung === true); if (n) return { ...n }; const r = await this.mitToken(gilt.token, bleiben, name); if (r.ok) this.vorgaenge.delete(id); return r; }
      case 'sitzung': {
        const s = typeof w.sitzung === 'string' ? w.sitzung : '', m = this.merk[streu(s)]; if (!s || !m) return nein(''); // unbekannt oder ohne „Angemeldet bleiben“
        // Weitere Fenster derselben Anmeldung fragen nicht jedes Mal bei Base44 nach.
        if (this.jetzt() - (this.geprueft.get(s) ?? 0) < MIN) return { ok: true, text: '', sitzung: s, ...m.ich };
        try { const r = await this.mitToken(s); return r.sitzung ? r : nein(r.text || 'Bitte melde dich an.'); } catch (e) { if ((e as Fehler).status === 401 && await this.abgelaufen(s)) { this.vergiss(s); return nein(''); } const m = this.merk[streu(s)]; return m && m.bis > this.jetzt() ? { ok: true, text: '', sitzung: s, ...m.ich, offline: true } : nein(NETZ); }
      }
      default: return null;
    }
  }
  private async eigene(typ: string, w: W, t: string): Promise<Antwort> {
    const u = typ === 'abmelden' ? null : await this.ruf<Nutzer>('GET', `/apps/${this.z.app}/entities/User/me`, t), stellwerk = txt(w, 'stellwerk'), id = txt(w, 'id');
    // Base44 weist Unberechtigte selbst ab. Diese Prüfung sorgt nur für eine verständliche Antwort.
    if (['nutzer', 'rolle', 'sperren', 'angebot', 'freischalten', 'verkauf', 'kasse', 'bestellung', 'schluesselErzeugen', 'schluesselLoeschen', 'hochladen', 'schutz', 'einreichungen', 'einreichungPlan', 'veroeffentlichen', 'ablehnen', 'zuruecknehmen'].includes(typ) && u!.role !== 'admin') return nein('Dafür fehlt dir die Berechtigung.');
    if (['angebot', 'freischalten', 'schluesselErzeugen', 'hochladen'].includes(typ) && !kennt(stellwerk)) return nein('Dieses Stellwerk gibt es nicht.');
    const spielerVon = async (x: string) => (await this.liste<Spieler>('Spieler', t, { created_by_id: x }, 'created_date', 1))[0];
    const aendere = async (was: object, text: (n: string) => string) => { const s = await spielerVon(id); if (!s) return nein('Diese Person hat noch keinen Benutzernamen gewählt.'); await this.satz('PUT', 'Spieler', t, s.id, was); return { ok: true, text: text(s.name) }; };
    const setzePreis = async (stellwerk: string, frei: boolean, cent: number) => { const da = (await this.liste<Angebotssatz>('Angebot', t, { stellwerk }))[0]; return this.satz(da ? 'PUT' : 'POST', 'Angebot', t, da?.id ?? '', { stellwerk, frei, cent }); };
    switch (typ) {
      case 'ich': { const i = await this.hole(t); return typeof i === 'object' ? { ok: true, text: '', ...i } : { ...nein('Bitte melde dich neu an.'), abgemeldet: true }; }
      case 'abmelden': this.vergiss(t); return { ok: true, text: '', abgemeldet: true };
      case 'passwortAendern': {
        const pw = txt(w, 'passwort'), n = pruefePasswort(pw, '', u!.email); if (n) return { ...n }; if (pw !== txt(w, 'wiederholung')) return nein('Die beiden Passwörter stimmen nicht überein.', 'wiederholung');
        try { await this.anmeldung('change-password', { user_id: u!.id, current_password: txt(w, 'alt'), new_password: pw }, t); } catch (e) { if (![400, 401, 403, 422].includes((e as Fehler).status)) throw e; return nein('Das aktuelle Passwort stimmt nicht.', 'alt'); } return { ok: true, text: 'Dein neues Passwort gilt ab jetzt.' };
      }
      case 'kontoLoeschen': {
        if (u!.role === 'admin') return nein('Das Konto eines Administrators kann hier nicht gelöscht werden.'); const s = await spielerVon(u!.id); if (!s || txt(w, 'alt').trim().toLowerCase() !== s.name.toLowerCase()) return nein('Bitte gib zur Bestätigung deinen Benutzernamen ein.', 'alt');
        // Das Konto selbst kann bei Base44 nur ein Administrator entfernen. Er sieht den Wunsch in der Verwaltung.
        for (const n of await this.liste<Satz>('Nutzung', t, { created_by_id: u!.id })) await this.satz('DELETE', 'Nutzung', t, n.id); await this.satz('PUT', 'Spieler', t, s.id, { loeschen: true }); delete this.offen[u!.id]; writeFileSync(this.offenDatei, JSON.stringify(this.offen)); this.vergiss(t);
        return { ok: true, text: 'Spielstände und Statistik sind gelöscht. Dein Konto wird von der Verwaltung endgültig entfernt.', geloescht: true, abgemeldet: true };
      }
      case 'meineDaten': { const e = { created_by_id: u!.id }; return { ok: true, text: '', daten: { konto: u, spieler: await this.liste('Spieler', t, e), stellwerke: await this.liste('Besitz', t, { nutzer_id: u!.id }), nutzung: await this.liste('Nutzung', t, e) } }; }
      case 'nutzer': {
        const [alle, spieler, besitz] = await Promise.all([this.liste<Nutzer>('User', t, undefined, '-created_date'), this.liste<Spieler>('Spieler', t), this.liste<Besitz>('Besitz', t)]), zu = new Map<string, Spieler>(); for (const s of spieler) if (!zu.has(s.created_by_id)) zu.set(s.created_by_id, s);
        const suche = txt(w, 'suche').trim().toLowerCase(), l = alle.map(x => ({ ...this.konto(x, zu.get(x.id)), loeschen: !!zu.get(x.id)?.loeschen, besitz: besitz.filter(b => b.nutzer_id === x.id).map(b => b.stellwerk) })).filter(k => !suche || k.name.toLowerCase().includes(suche) || k.mail.toLowerCase().includes(suche));
        return { ok: true, text: '', anzahl: alle.length, nutzer: l.slice(0, 200) };
      }
      case 'rolle': { const rolle = txt(w, 'rolle'); if (rolle === 'administrator') return nein('Weitere Administratoren ernennst du in Base44 unter „Users“.'); return ['benutzer', 'moderator', 'entwickler'].includes(rolle) ? aendere({ rolle }, n => `Rolle von ${n} geändert.`) : nein('Diese Rolle gibt es nicht.'); }
      case 'sperren': return id === u!.id ? nein('Das eigene Konto lässt sich hier nicht ändern.') : aendere({ gesperrt: w.zu === true }, n => `${n} wurde ${w.zu === true ? 'gesperrt' : 'entsperrt'}.`);
      case 'angebot': { const cent = Number(w.cent), n = pruefePreis(cent); if (n) return { ...n }; await setzePreis(stellwerk, w.frei === true, cent); if (ZUSATZ_ID.test(stellwerk)) await this.werke.passeAn(t, stellwerk, w.frei === true); return { ok: true, text: 'Gespeichert.' }; }
      case 'einreichen': { const s = await spielerVon(u!.id); return u!.role === 'admin' || s?.rolle === 'entwickler' ? this.werke.reicheEin(t, u!.id, w.plan) : nein('Einreichen können nur Ersteller.'); }
      case 'meineEinreichungen': { const l = await this.werke.meine(t, u!.id); return l ? { ok: true, text: '', meine: l } : nein('In Base44 fehlen noch die Tabellen für den Creator.'); }
      case 'einreichungen': return this.werke.uebersicht(t, u!.id);
      case 'einreichungPlan': return this.werke.plan(t, id);
      case 'veroeffentlichen': { const frei = w.frei === true, cent = frei ? 0 : Number(w.cent), n = pruefePreis(cent); return n ? { ...n } : this.werke.veroeffentliche(t, u!.id, id, w.plan, frei, cent, x => setzePreis(x, frei, cent)); }
      case 'ablehnen': return this.werke.lehneAb(t, id, txt(w, 'grund').trim());
      case 'zuruecknehmen': return this.werke.nimmZurueck(t, stellwerk, w.aktiv === true);
      case 'freischalten': {
        if (w.an === true) await this.verkauf.gib(t, id, stellwerk, 'freigeschaltet'); else await this.verkauf.nimm(t, id, stellwerk);
        return { ok: true, text: `Stellwerk ${w.an === true ? 'freigeschaltet' : 'entzogen'}.` };
      }
      case 'kaufen': { const i = await this.hole(t); return typeof i === 'object' ? this.verkauf.kaufe(t, u!.id, i.stellwerke.find(s => s.id === stellwerk), w.zustimmung === true) : nein('Bitte melde dich neu an.'); }
      case 'einloesen': return this.verkauf.loeseEin(t, u!.id, txt(w, 'code'));
      case 'verkauf': return this.verkauf.uebersicht(t);
      case 'kasse': return this.verkauf.setzeKasse(t, txt(w, 'paypal'), w.offen === true);
      case 'bestellung': return this.verkauf.erledige(t, id, w.bezahlt === true);
      case 'schluesselErzeugen': return this.verkauf.erzeuge(t, stellwerk, Number(w.anzahl), txt(w, 'notiz').trim());
      case 'schluesselLoeschen': return this.verkauf.loescheSchluessel(t, id);
      case 'hochladen': return this.verkauf.ladeHoch(t, stellwerk, typeof w.inhalt === 'string' ? w.inhalt : '');
      case 'schutz': {
        let p: string; try { p = (await this.anmeldung<{ access_token: string }>('login', { email: mailForm(txt(w, 'mail')), password: txt(w, 'passwort') })).access_token; } catch (e) { if (![400, 401, 403, 404, 422].includes((e as Fehler).status)) throw e; return nein('Die Anmeldung mit dem zweiten Konto hat nicht geklappt.', 'passwort'); }
        return schutz(this, (art, was, token, inhalt) => this.ruf(art, `/apps/${this.z.app}/entities/${was}`, token, inhalt), t, p, u!.id);
      }
      default: return nein('Das geht hier nicht.');
    }
  }
}
