// Anmeldung über Google, Discord und Microsoft (OAuth 2.0 mit PKCE). Läuft nur auf dem Kontodienst, dort liegen die Schlüssel.
// Ablauf: Das Programm öffnet den Browser, der Anbieter schickt ihn hierher zurück, und von hier geht ein Einmalcode an
// 127.0.0.1 auf dem Rechner des Spielers. Erst Einmalcode und das Geheimnis des Programms zusammen ergeben eine Anmeldung.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Ausweis } from './konten.ts';

interface Token { id_token?: string; access_token?: string }
type Angaben = Record<string, unknown>;
export interface Anbieter { name: string; id: string; geheim: string; anmeldung: string; token: string; umfang: string; zusatz?: Record<string, string>; ausweis: (t: Token, nonce: string) => Promise<Ausweis> }
interface Lauf { anbieter: string; pruef: string; zustand: string; port: number; geheim: string; nonce: string; bis: number }
const zufall = () => randomBytes(32).toString('base64url'), s256 = (s: string) => createHash('sha256').update(s).digest('base64url');
const GUELTIG = 10 * 60_000, EINLOESEN = 2 * 60_000, wort = (x: unknown) => typeof x === 'string' ? x : '', ja = (x: unknown) => x === true || x === 'true';

/** Das Token kommt auf direktem, verschlüsseltem Weg vom Anbieter. Dann genügt nach OpenID Connect Core 3.1.3.7 die Prüfung der Angaben. */
function lies(t: Token, id: string, nonce: string, aussteller: (c: Angaben) => boolean): Angaben {
  const c = JSON.parse(Buffer.from((t.id_token ?? '').split('.')[1] ?? '', 'base64url').toString() || '{}') as Angaben;
  if (c.aud !== id || c.nonce !== nonce || !aussteller(c) || !(Number(c.exp) * 1000 > Date.now()) || !wort(c.sub)) throw new Error('Ausweis ungültig'); return c;
}
/** Ein Anbieter erscheint nur, wenn seine Schlüssel gesetzt sind, zum Beispiel GOOGLE_ID und GOOGLE_GEHEIM. */
export function anbieterAus(env: Record<string, string | undefined>): Anbieter[] {
  const l: Anbieter[] = [], paar = (n: string) => { const id = env[n + '_ID'], geheim = env[n + '_GEHEIM']; return id && geheim ? { id, geheim } : null; }, g = paar('GOOGLE'), d = paar('DISCORD'), m = paar('MICROSOFT');
  if (g) l.push({ name: 'Google', ...g, anmeldung: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', umfang: 'openid email profile', zusatz: { prompt: 'select_account' }, ausweis: async (t, n) => {
    const c = lies(t, g.id, n, x => x.iss === 'https://accounts.google.com' || x.iss === 'accounts.google.com'), echt = ja(c.email_verified), mail = echt ? wort(c.email) : '';
    // Nur bei Gmail und Google Workspace verwaltet Google das Postfach selbst.
    return { anbieter: 'Google', kennung: wort(c.sub), mail, sicher: echt && (/@gmail\.com$/i.test(mail) || !!wort(c.hd)), name: wort(c.given_name) || wort(c.name) };
  } });
  if (d) l.push({ name: 'Discord', ...d, anmeldung: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token', umfang: 'identify email', ausweis: async t => {
    const a = await fetch('https://discord.com/api/users/@me', { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(10_000) }); if (!a.ok) throw new Error('Discord ' + a.status);
    const u = await a.json() as Angaben; if (!wort(u.id)) throw new Error('Ausweis ungültig'); return { anbieter: 'Discord', kennung: wort(u.id), mail: ja(u.verified) ? wort(u.email) : '', sicher: false, name: wort(u.global_name) || wort(u.username) };
  } });
  // Microsoft garantiert nicht, dass die genannte Adresse der Person gehört. Sie wird deshalb nicht übernommen.
  if (m) l.push({ name: 'Microsoft', ...m, anmeldung: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', umfang: 'openid profile', zusatz: { prompt: 'select_account' }, ausweis: async (t, n) => {
    const c = lies(t, m.id, n, x => !!wort(x.tid) && x.iss === `https://login.microsoftonline.com/${wort(x.tid)}/v2.0`); return { anbieter: 'Microsoft', kennung: wort(c.sub), mail: '', sicher: false, name: wort(c.name) };
  } });
  return l;
}

export class Anbieterdienst {
  private liste: Anbieter[]; private adresse: string; private laeufe = new Map<string, Lauf>(); private codes = new Map<string, { ausweis: Ausweis; pruef: string; bis: number }>(); private jetzt: () => number;
  constructor(liste: Anbieter[], adresse: string, jetzt = Date.now) { this.liste = liste; this.adresse = adresse; this.jetzt = jetzt; }
  namen() { return this.liste.map(a => a.name); }
  private ziel(a: Anbieter) { return `${this.adresse}/rueckkehr/${a.name.toLowerCase()}`; }
  private raeume() { const t = this.jetzt(); for (const m of [this.laeufe, this.codes] as Map<string, { bis: number }>[]) for (const [k, v] of m) if (v.bis < t || m.size > 10_000) m.delete(k); }

  beginne(name: string, pruef: string, zustand: string, port: number): { ok: boolean; text: string; url?: string } {
    const a = this.liste.find(x => x.name === name); if (!a) return { ok: false, text: 'Dieser Weg ist nicht eingerichtet.' };
    if (!/^[\w-]{43}$/.test(pruef) || !/^[\w-]{43}$/.test(zustand) || !Number.isInteger(port) || port < 1024 || port > 65535) return { ok: false, text: 'Ungültige Angaben.' };
    this.raeume(); const state = zufall(), geheim = zufall(), nonce = zufall(); this.laeufe.set(state, { anbieter: name, pruef, zustand, port, geheim, nonce, bis: this.jetzt() + GUELTIG });
    return { ok: true, text: '', url: `${a.anmeldung}?${new URLSearchParams({ client_id: a.id, redirect_uri: this.ziel(a), response_type: 'code', scope: a.umfang, state, nonce, code_challenge: s256(geheim), code_challenge_method: 'S256', ...a.zusatz })}` };
  }
  /** Rückkehr vom Anbieter. Liefert die Adresse auf dem Rechner des Spielers oder nichts, wenn der Vorgang unbekannt ist. */
  async rueckkehr(name: string, w: URLSearchParams): Promise<string | null> {
    const state = w.get('state') ?? '', l = this.laeufe.get(state), a = this.liste.find(x => x.name.toLowerCase() === name); if (!l || !a || l.anbieter !== a.name || l.bis < this.jetzt()) return null; this.laeufe.delete(state);
    const heim = (x: Record<string, string>) => `http://127.0.0.1:${l.port}/angemeldet?${new URLSearchParams({ zustand: l.zustand, ...x })}`, code = w.get('code'); if (!code) return heim({ fehler: 'abgebrochen' });
    try {
      const r = await fetch(a.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.ziel(a), client_id: a.id, client_secret: a.geheim, code_verifier: l.geheim }), signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(`${a.name} antwortet mit ${r.status}`); const ausweis = await a.ausweis(await r.json() as Token, l.nonce), einmal = zufall();
      this.codes.set(einmal, { ausweis, pruef: l.pruef, bis: this.jetzt() + EINLOESEN }); return heim({ code: einmal });
    } catch (e) { console.error('Anmeldung über', a.name, 'gescheitert:', (e as Error).message); return heim({ fehler: 'gescheitert' }); }
  }
  loeseEin(code: string, geheim: string): Ausweis | null {
    const c = this.codes.get(code); if (!c) return null; this.codes.delete(code); const p = Buffer.from(s256(geheim)), q = Buffer.from(c.pruef);
    return c.bis >= this.jetzt() && p.length === q.length && timingSafeEqual(p, q) ? c.ausweis : null;
  }
}
