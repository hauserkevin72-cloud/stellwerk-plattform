// Konten, Codes, Sitzungen und Rollen. Kennt weder Netz noch Mailversand: fertige Mails gibt es an den Aufrufer zurück.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

export type Rolle = 'administrator' | 'entwickler' | 'moderator' | 'benutzer';
export const ROLLEN: Rolle[] = ['administrator', 'entwickler', 'moderator', 'benutzer'];
export interface Mail { an: string; betreff: string; text: string }
/** Eigene Konten haben eine Nummer, Konten bei Base44 eine Kennung. */
export type KontoId = number | string;
export interface Angebot { stellwerk: string; frei: boolean; cent: number }
export interface Konto { id: KontoId; name: string; mail: string; rolle: Rolle; haupt: boolean; gesperrt: boolean; seit: number; passwort: boolean; anbieter: string[] }
/** Was ein fremder Anbieter über die Person sagt. `sicher`: Der Anbieter verwaltet das Postfach selbst, die Adresse gehört also wirklich ihr. */
export interface Ausweis { anbieter: string; kennung: string; mail: string; sicher: boolean; name: string }
export interface Ergebnis { ok: boolean; text: string; vorgang?: string; sitzung?: string; feld?: string; mail?: Mail; konto?: Konto; neu?: boolean; name?: string }
interface Zeile { id: number; name: string; mail: string; hash: string; rolle: Rolle; gesperrt: number; seit: number; bestaetigt: 'mail' | 'anbieter' | 'test' }
interface Vorgang { art: 'neu' | 'passwort' | 'bestaetigen' | 'anbieter'; mail: string; name: string; hash: string; code: string | null; ablauf: number; versuche: number; gesendet: number }

const NAME = /^[\p{L}\d][\p{L}\d _.-]{1,18}[\p{L}\d]$/u;
const MIN = 60_000, STUNDE = 60 * MIN, TAG = 24 * STUNDE;
export const CODE_GUELTIG = 15 * MIN, CODE_VERSUCHE = 5, CODE_ABSTAND = MIN, CODES_JE_STUNDE = 5;
export const streu = (s: string) => createHash('sha256').update(s).digest('hex');
export const mailForm = (m: string) => m.trim().normalize('NFKC').toLowerCase();
const nein = (text: string, feld?: string): Ergebnis => ({ ok: false, text, ...(feld ? { feld } : {}) });

export function pruefePasswort(pw: string, name: string, mail: string): Ergebnis | null {
  if (pw.length < 10) return nein('Das Passwort braucht mindestens 10 Zeichen.', 'passwort');
  if (pw.length > 128) return nein('Das Passwort darf höchstens 128 Zeichen haben.', 'passwort');
  const k = pw.toLowerCase(), ort = mail.split('@')[0]!;
  if (new Set(k).size < 5 || k === mail || (name && k.includes(name.toLowerCase())) || (ort.length > 3 && k.includes(ort)) || /^(passwor[dt]|1234567|qwert[yz])/.test(k)) return nein('Dieses Passwort ist zu leicht zu erraten.', 'passwort');
  return null;
}
/** Prüft die Angaben zur Registrierung. Gilt für lokale und zentrale Konten gleich. */
export function pruefeAngaben(e: Angaben): Ergebnis | null {
  const name = e.name.trim().normalize('NFKC'), mail = mailForm(e.mail), n = pruefeName(name, e.zustimmung); if (n?.feld === 'name') return n;
  if (mail.length > 254 || !/^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\.]+(\.[^\s@<>,;:"()[\]\\.]+)+$/.test(mail)) return nein('Bitte gib eine gültige E-Mail-Adresse ein.', 'mail');
  const schlecht = pruefePasswort(e.passwort, name, mail); if (schlecht) return schlecht;
  return e.passwort !== e.wiederholung ? nein('Die beiden Passwörter stimmen nicht überein.', 'wiederholung') : n;
}
export function pruefeName(name: string, zustimmung: boolean): Ergebnis | null {
  if (!NAME.test(name)) return nein('Der Benutzername braucht 3 bis 20 Zeichen: Buchstaben, Ziffern, Leerzeichen, Punkt oder Bindestrich.', 'name');
  return zustimmung ? null : nein('Bitte stimme den Nutzungsbedingungen zu.', 'zustimmung');
}
export interface Angaben { name: string; mail: string; passwort: string; wiederholung: string; zustimmung: boolean }

export const pruefePreis = (cent: number) => Number.isInteger(cent) && cent >= 0 && cent <= 100_000 ? null : nein('Der Preis muss zwischen 0 und 1000 Euro liegen.');
const N = 2 ** 15, R = 8, P = 3;
const ableiten = (pw: string, salz: Buffer) => new Promise<Buffer>((gut, schlecht) => scrypt(pw.normalize('NFKC'), salz, 32, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? schlecht(e) : gut(k)));
const verschluesseln = async (pw: string) => { const salz = randomBytes(16); return `${salz.toString('hex')}:${(await ableiten(pw, salz)).toString('hex')}`; };
const stimmt = async (pw: string, hash: string) => { const [s, k] = hash.split(':'); return timingSafeEqual(await ableiten(pw, Buffer.from(s!, 'hex')), Buffer.from(k!, 'hex')); };
// Unbekannte Adressen rechnen genauso lange wie bekannte.
const OHNE = '@ohne-adresse.invalid';
const LEER = `${'00'.repeat(16)}:${'00'.repeat(32)}`;

export class Konten {
  db: DatabaseSync; test: boolean; hauptadmin: string; jetzt: () => number;
  /** `test`: Es ist kein Mailversand eingerichtet. Damit bestätigte Adressen gelten nur, solange das so ist. */
  constructor(datei: string, o: { test: boolean; hauptadmin: string; jetzt?: () => number }) {
    this.test = o.test; this.hauptadmin = o.hauptadmin; this.jetzt = o.jetzt ?? Date.now; this.db = new DatabaseSync(datei);
    this.db.exec(`
      create table if not exists konto (id integer primary key autoincrement, name text not null, name_klein text not null unique, mail text not null unique, hash text not null, rolle text not null default 'benutzer', gesperrt integer not null default 0, seit integer not null, bestaetigt text not null);
      create table if not exists vorgang (id text primary key, art text not null, mail text not null, name text not null, hash text not null, code text, ablauf integer not null, versuche integer not null default 0, gesendet integer not null);
      create table if not exists sitzung (id text primary key, konto integer not null references konto(id) on delete cascade, ablauf integer not null, bleiben integer not null);
      create table if not exists ereignis (schluessel text not null, zeit integer not null);
      create index if not exists ereignis_s on ereignis (schluessel, zeit);
      create table if not exists nutzung (konto integer not null references konto(id) on delete cascade, stellwerk text not null, sekunden integer not null default 0, zuege integer not null default 0, zuletzt integer not null, primary key (konto, stellwerk));
      create table if not exists protokoll (zeit integer not null, wer integer not null, was text not null, ziel integer not null);
      create table if not exists besitz (konto integer not null references konto(id) on delete cascade, stellwerk text not null, seit integer not null, herkunft text not null, primary key (konto, stellwerk));
      create table if not exists angebot (stellwerk text primary key, frei integer not null, cent integer not null);
      create table if not exists verknuepfung (anbieter text not null, kennung text not null, konto integer not null references konto(id) on delete cascade, primary key (anbieter, kennung));`);
    this.db.exec('delete from sitzung where bleiben = 0'); this.aufraeumen();
  }
  aufraeumen() { const t = this.jetzt(); this.db.prepare('delete from sitzung where ablauf < ?').run(t); this.db.prepare('delete from vorgang where ablauf < ?').run(t); this.db.prepare('delete from ereignis where zeit < ?').run(t - TAG); }

  private zuviel(schluessel: string, max: number, zeitraum: number) { return (this.db.prepare('select count(*) n from ereignis where schluessel = ? and zeit > ?').get(streu(schluessel), this.jetzt() - zeitraum) as { n: number }).n >= max; }
  private merke(schluessel: string) { this.db.prepare('insert into ereignis values (?, ?)').run(streu(schluessel), this.jetzt()); }
  private zeileMail(mail: string) { return mail.endsWith(OHNE) ? undefined : this.db.prepare('select * from konto where mail = ?').get(mail) as unknown as Zeile | undefined; }
  private zeile(id: KontoId) { return this.db.prepare('select * from konto where id = ?').get(id) as unknown as Zeile | undefined; }
  private frei(name: string) { return !this.db.prepare('select 1 from konto where name_klein = ?').get(name.toLowerCase()); }
  /** Hauptadministrator ist, wer die festgelegte Adresse bestätigt hat. Es steht in keinem änderbaren Feld. */
  private haupt(z: Zeile) { return streu(z.mail) === this.hauptadmin && (z.bestaetigt === 'mail' || this.test); }
  private offen(z: Zeile): Konto { const haupt = this.haupt(z); return { id: z.id, name: z.name, mail: z.mail.endsWith(OHNE) ? '' : z.mail, rolle: haupt ? 'administrator' : z.rolle, haupt, gesperrt: !haupt && !!z.gesperrt, seit: z.seit, passwort: !!z.hash, anbieter: this.anbieterVon(z.id) }; }
  private anbieterVon(id: KontoId) { return (this.db.prepare('select anbieter from verknuepfung where konto = ? order by anbieter').all(id) as { anbieter: string }[]).map(x => x.anbieter); }
  private verknuepft(a: Ausweis) { return (this.db.prepare('select konto from verknuepfung where anbieter = ? and kennung = ?').get(a.anbieter, a.kennung) as { konto: number } | undefined)?.konto; }

  private codeMail(v: { art: Vorgang['art']; mail: string }, code: string): Mail {
    const zweck = v.art === 'passwort' ? 'Mit diesem Code legst du ein neues Passwort fest' : 'Mit diesem Code bestätigst du deine E-Mail-Adresse';
    return { an: v.mail, betreff: `${code} ist dein Code für Stellbezirk`, text: `${zweck}:\n\n${code}\n\nDer Code gilt 15 Minuten. Gib ihn niemandem weiter.\nWenn du das nicht angefordert hast, brauchst du nichts zu tun.\n\nStellbezirk` };
  }
  private beginne(art: Vorgang['art'], mail: string, name: string, hash: string, echt: boolean): Ergebnis {
    const vorgang = randomBytes(32).toString('base64url'), code = String(randomInt(1_000_000)).padStart(6, '0'), t = this.jetzt();
    this.merke('code:' + mail);
    this.db.prepare('insert into vorgang values (?, ?, ?, ?, ?, ?, ?, 0, ?)').run(streu(vorgang), art, mail, name, hash, echt ? streu(vorgang + code) : null, t + CODE_GUELTIG, t);
    return { ok: true, text: '', vorgang, ...(echt ? { mail: this.codeMail({ art, mail }, code) } : {}) };
  }
  private zuVieleCodes(mail: string) { return this.zuviel('code:' + mail, CODES_JE_STUNDE, STUNDE) ? nein('Für diese Adresse wurden zu viele Codes angefordert. Bitte versuche es in einer Stunde wieder.') : null; }

  async registriere(e: Angaben, ip: string): Promise<Ergebnis> {
    const name = e.name.trim().normalize('NFKC'), mail = mailForm(e.mail), schlecht = pruefeAngaben(e); if (schlecht) return schlecht;
    if (!this.frei(name)) return nein('Dieser Benutzername ist schon vergeben.', 'name');
    if (this.zuviel('neu:' + ip, 20, STUNDE)) return nein('Zu viele Registrierungen. Bitte versuche es später wieder.');
    const viele = this.zuVieleCodes(mail); if (viele) return viele;
    this.merke('neu:' + ip); const hash = await verschluesseln(e.passwort), da = this.zeileMail(mail);
    // Ob es die Adresse schon gibt, erfährt nur, wer das Postfach lesen kann.
    const r = this.beginne('neu', mail, name, hash, !da);
    return da ? { ...r, mail: { an: mail, betreff: 'Du hast schon ein Konto bei Stellbezirk', text: 'Mit dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich damit an oder wähle „Passwort vergessen“.\n\nWenn du das nicht warst, brauchst du nichts zu tun.\n\nStellbezirk' } } : r;
  }

  erneut(vorgang: string): Ergebnis {
    const id = streu(vorgang), v = this.db.prepare('select * from vorgang where id = ? and ablauf > ?').get(id, this.jetzt()) as unknown as Vorgang | undefined;
    if (!v) return nein('Der Vorgang ist abgelaufen. Bitte beginne von vorn.');
    const warte = Math.ceil((v.gesendet + CODE_ABSTAND - this.jetzt()) / 1000); if (warte > 0) return nein(`Ein neuer Code ist in ${warte} Sekunden möglich.`);
    const viele = this.zuVieleCodes(v.mail); if (viele) return viele;
    const code = String(randomInt(1_000_000)).padStart(6, '0'), t = this.jetzt(); this.merke('code:' + v.mail);
    this.db.prepare('update vorgang set code = ?, versuche = 0, gesendet = ?, ablauf = ? where id = ?').run(v.code ? streu(vorgang + code) : null, t, t + CODE_GUELTIG, id);
    return { ok: true, text: 'Ein neuer Code ist unterwegs. Der alte gilt nicht mehr.', ...(v.code ? { mail: this.codeMail(v, code) } : {}) };
  }

  private loese(vorgang: string, code: string, arten: Vorgang['art'][]): Vorgang | Ergebnis {
    const id = streu(vorgang), v = this.db.prepare('select * from vorgang where id = ? and ablauf > ?').get(id, this.jetzt()) as unknown as Vorgang | undefined;
    if (!v || !arten.includes(v.art)) return nein('Der Code ist abgelaufen. Bitte beginne von vorn.');
    if (v.versuche >= CODE_VERSUCHE) return nein('Zu viele falsche Versuche. Bitte fordere einen neuen Code an.', 'code');
    this.db.prepare('update vorgang set versuche = versuche + 1 where id = ?').run(id);
    if (!v.code || !timingSafeEqual(Buffer.from(streu(vorgang + code.replace(/\s/g, ''))), Buffer.from(v.code))) { const n = CODE_VERSUCHE - 1 - v.versuche; return nein(n ? `Der Code stimmt nicht. Noch ${n} ${n === 1 ? 'Versuch' : 'Versuche'}.` : 'Zu viele falsche Versuche. Bitte fordere einen neuen Code an.', 'code'); }
    this.db.prepare('delete from vorgang where id = ?').run(id); return v;
  }

  bestaetige(vorgang: string, code: string, bleiben: boolean): Ergebnis {
    const v = this.loese(vorgang, code, ['neu', 'bestaetigen']); if ('ok' in v) return v;
    const art = this.test ? 'test' : 'mail'; let z = this.zeileMail(v.mail);
    if (v.art === 'neu') {
      if (z) return nein('Mit dieser Adresse gibt es schon ein Konto. Bitte melde dich an.');
      if (!this.frei(v.name)) return nein('Der Benutzername wurde inzwischen vergeben. Bitte registriere dich mit einem anderen Namen.');
      this.db.prepare('insert into konto (name, name_klein, mail, hash, seit, bestaetigt) values (?, ?, ?, ?, ?, ?)').run(v.name, v.name.toLowerCase(), v.mail, v.hash, this.jetzt(), art);
    } else this.db.prepare('update konto set bestaetigt = ? where mail = ?').run(art, v.mail);
    z = this.zeileMail(v.mail); if (!z) return nein('Das Konto gibt es nicht mehr.');
    return this.melde(z, bleiben);
  }

  private melde(z: Zeile, bleiben: boolean): Ergebnis {
    const konto = this.offen(z); if (konto.gesperrt) return nein('Dieses Konto ist gesperrt.');
    const sitzung = randomBytes(32).toString('base64url'); this.db.prepare('insert into sitzung values (?, ?, ?, ?)').run(streu(sitzung), z.id, this.jetzt() + (bleiben ? 30 * TAG : TAG / 2), bleiben ? 1 : 0);
    return { ok: true, text: '', sitzung, konto };
  }

  async anmelde(mailRoh: string, passwort: string, bleiben: boolean, ip: string): Promise<Ergebnis> {
    const mail = mailForm(mailRoh), s = [`login:${mail}|${ip}`, `login:${ip}`, `login:${mail}`];
    if (this.zuviel(s[0]!, 8, 15 * MIN) || this.zuviel(s[1]!, 40, 15 * MIN) || this.zuviel(s[2]!, 100, STUNDE)) return nein('Zu viele Versuche. Bitte warte 15 Minuten.');
    // Vor dem Rechnen zählen, damit gleichzeitige Versuche die Grenze nicht umgehen.
    s.forEach(x => this.merke(x));
    const z = this.zeileMail(mail), gut = await stimmt(passwort.slice(0, 128), z?.hash || LEER);
    if (!z || !gut) return nein('E-Mail-Adresse oder Passwort stimmt nicht.');
    this.db.prepare('delete from ereignis where schluessel = ?').run(streu(s[0]!));
    if (z.bestaetigt === 'test' && !this.test) { const viele = this.zuVieleCodes(mail); return viele ?? { ...this.beginne('bestaetigen', mail, z.name, '', true), text: 'Bitte bestätige zuerst deine E-Mail-Adresse.' }; }
    return this.melde(this.zeile(z.id)!, bleiben);
  }

  /** Anmeldung über einen Anbieter. Eine gleiche Adresse verbindet Konten nie von selbst, sonst könnte ein fremdes Anbieterkonto ein Konto übernehmen. */
  anmeldeMit(a: Ausweis, bleiben: boolean): Ergebnis {
    const da = this.verknuepft(a); if (da !== undefined) return this.melde(this.zeile(da)!, bleiben);
    const mail = mailForm(a.mail); if (mail && this.zeileMail(mail)) return nein(`Zu deiner Adresse gibt es schon ein Konto. Melde dich damit an und verbinde ${a.anbieter} in den Einstellungen.`);
    const vorgang = randomBytes(32).toString('base64url'), t = this.jetzt(), wunsch = a.name.normalize('NFKC').replace(/[^\p{L}\d _.-]/gu, '').slice(0, 20).replace(/^[ _.-]+|[ _.-]+$/g, '');
    this.db.prepare('insert into vorgang values (?, ?, ?, ?, ?, null, ?, 0, ?)').run(streu(vorgang), 'anbieter', mail, '', JSON.stringify(a), t + CODE_GUELTIG, t);
    return { ok: true, text: '', neu: true, vorgang, name: NAME.test(wunsch) && this.frei(wunsch) ? wunsch : '' };
  }
  /** Neues Konto nach der ersten Anmeldung über einen Anbieter: Name und Zustimmung fehlen dann noch. */
  neuMit(vorgang: string, nameRoh: string, zustimmung: boolean, bleiben: boolean): Ergebnis {
    const id = streu(vorgang), v = this.db.prepare("select * from vorgang where id = ? and art = 'anbieter' and ablauf > ?").get(id, this.jetzt()) as unknown as Vorgang | undefined, name = nameRoh.trim().normalize('NFKC');
    if (!v) return nein('Der Vorgang ist abgelaufen. Bitte beginne von vorn.'); const schlecht = pruefeName(name, zustimmung); if (schlecht) return schlecht; if (!this.frei(name)) return nein('Dieser Benutzername ist schon vergeben.', 'name');
    const a = JSON.parse(v.hash) as Ausweis; if (this.verknuepft(a) !== undefined || (v.mail && this.zeileMail(v.mail))) return nein('Dazu gibt es inzwischen ein Konto. Bitte melde dich neu an.');
    this.db.prepare('delete from vorgang where id = ?').run(id);
    const neu = Number(this.db.prepare('insert into konto (name, name_klein, mail, hash, seit, bestaetigt) values (?, ?, ?, ?, ?, ?)').run(name, name.toLowerCase(), v.mail || streu(a.anbieter + a.kennung).slice(0, 32) + OHNE, '', this.jetzt(), a.sicher ? 'mail' : 'anbieter').lastInsertRowid);
    this.db.prepare('insert into verknuepfung values (?, ?, ?)').run(a.anbieter, a.kennung, neu); return this.melde(this.zeile(neu)!, bleiben);
  }
  verbinde(id: KontoId, a: Ausweis): Ergebnis {
    const da = this.verknuepft(a); if (da !== undefined) return da === id ? { ok: true, text: `${a.anbieter} ist verbunden.` } : nein(`Dieses ${a.anbieter}-Konto gehört schon zu einem anderen Spieler.`);
    if (this.anbieterVon(id).includes(a.anbieter)) return nein(`Mit deinem Konto ist schon ein anderes ${a.anbieter}-Konto verbunden.`);
    this.db.prepare('insert into verknuepfung values (?, ?, ?)').run(a.anbieter, a.kennung, id); return { ok: true, text: `${a.anbieter} ist verbunden.` };
  }
  trenne(id: KontoId, anbieter: string): Ergebnis {
    const l = this.anbieterVon(id); if (!l.includes(anbieter)) return nein('Dieser Weg ist nicht verbunden.'); if (!this.zeile(id)!.hash && l.length < 2) return nein('Das ist deine einzige Anmeldung. Lege zuerst über „Passwort vergessen“ ein Passwort fest.');
    this.db.prepare('delete from verknuepfung where konto = ? and anbieter = ?').run(id, anbieter); return { ok: true, text: `${anbieter} ist getrennt.` };
  }

  vergessen(mailRoh: string, ip: string): Ergebnis {
    const mail = mailForm(mailRoh); if (!mail.includes('@')) return nein('Bitte gib deine E-Mail-Adresse ein.', 'mail');
    if (this.zuviel('vergessen:' + ip, 20, STUNDE)) return nein('Zu viele Anfragen. Bitte versuche es später wieder.');
    const viele = this.zuVieleCodes(mail); if (viele) return viele; this.merke('vergessen:' + ip);
    return this.beginne('passwort', mail, '', '', !!this.zeileMail(mail));
  }
  async neuesPasswort(vorgang: string, code: string, passwort: string, wiederholung: string): Promise<Ergebnis> {
    const v0 = this.db.prepare('select mail from vorgang where id = ?').get(streu(vorgang)) as { mail: string } | undefined;
    const schlecht = pruefePasswort(passwort, '', v0?.mail ?? ''); if (schlecht) return schlecht;
    if (passwort !== wiederholung) return nein('Die beiden Passwörter stimmen nicht überein.', 'wiederholung');
    const v = this.loese(vorgang, code, ['passwort']); if ('ok' in v) return v;
    const z = this.zeileMail(v.mail); if (!z) return nein('Das Konto gibt es nicht mehr.');
    this.db.prepare('update konto set hash = ?, bestaetigt = ? where id = ?').run(await verschluesseln(passwort), this.test ? z.bestaetigt : 'mail', z.id); this.beendeAlle(z.id);
    return { ok: true, text: 'Dein neues Passwort gilt ab jetzt. Bitte melde dich an.' };
  }

  konto(sitzung: string): Konto | null {
    const s = this.db.prepare('select konto from sitzung where id = ? and ablauf > ?').get(streu(sitzung), this.jetzt()) as { konto: number } | undefined, z = s && this.zeile(s.konto);
    if (!z || (z.bestaetigt === 'test' && !this.test)) return null; const k = this.offen(z); return k.gesperrt ? null : k;
  }
  abmelde(sitzung: string) { this.db.prepare('delete from sitzung where id = ?').run(streu(sitzung)); }
  beendeAlle(konto: KontoId) { this.db.prepare('delete from sitzung where konto = ?').run(konto); }

  private async eigenes(id: KontoId, passwort: string): Promise<Ergebnis | null> {
    const s = 'eigen:' + id; if (this.zuviel(s, 8, 15 * MIN)) return nein('Zu viele Versuche. Bitte warte 15 Minuten.'); this.merke(s);
    return await stimmt(passwort.slice(0, 128), this.zeile(id)?.hash || LEER) ? null : nein('Das aktuelle Passwort stimmt nicht.', 'alt');
  }
  async aenderePasswort(id: KontoId, alt: string, passwort: string, wiederholung: string): Promise<Ergebnis> {
    const z = this.zeile(id); if (!z) return nein('Das Konto gibt es nicht mehr.');
    const schlecht = pruefePasswort(passwort, z.name, z.mail); if (schlecht) return schlecht;
    if (passwort !== wiederholung) return nein('Die beiden Passwörter stimmen nicht überein.', 'wiederholung');
    const falsch = await this.eigenes(id, alt); if (falsch) return falsch;
    this.db.prepare('update konto set hash = ? where id = ?').run(await verschluesseln(passwort), id); this.beendeAlle(id);
    return { ok: true, text: 'Passwort geändert. Alle Geräte wurden abgemeldet.' };
  }
  async loesche(id: KontoId, passwort: string): Promise<Ergebnis> {
    const z = this.zeile(id); if (!z) return nein('Das Konto gibt es nicht mehr.');
    if (this.haupt(z)) return nein('Das Konto des Hauptadministrators kann hier nicht gelöscht werden.');
    const falsch = z.hash ? await this.eigenes(id, passwort) : passwort.trim().toLowerCase() === z.name.toLowerCase() ? null : nein('Bitte gib zur Bestätigung deinen Benutzernamen ein.', 'alt'); if (falsch) return falsch;
    this.db.prepare('delete from protokoll where wer = ? or ziel = ?').run(id, id); this.db.prepare('delete from konto where id = ?').run(id); return { ok: true, text: 'Dein Konto und deine Spielstände wurden gelöscht.' };
  }

  anzahl() { return (this.db.prepare('select count(*) n from konto').get() as { n: number }).n; }
  /** Neueste Registrierungen zuerst, höchstens 200. */
  liste(wer: Konto, suche = ''): Konto[] | null { return wer.rolle === 'administrator' || wer.rolle === 'moderator' ? (this.db.prepare(`select * from konto where instr(name_klein, ?1)${wer.rolle === 'administrator' ? ' or instr(mail, ?1)' : ''} order by seit desc, id desc limit 200`).all(suche.trim().toLowerCase()) as unknown as Zeile[]).map(z => { const k = this.offen(z); return wer.rolle === 'administrator' ? k : { ...k, mail: '' }; }) : null; }
  private darf(wer: Konto, z: Zeile | undefined): Ergebnis | null {
    if (!z) return nein('Das Konto gibt es nicht mehr.'); if (z.id === wer.id) return nein('Das eigene Konto lässt sich hier nicht ändern.');
    const k = this.offen(z); if (k.haupt) return nein('Der Hauptadministrator kann nicht geändert werden.');
    if (k.rolle === 'administrator' && !wer.haupt) return nein('Administratoren ändert nur der Hauptadministrator.'); return null;
  }
  setzeRolle(wer: Konto, ziel: KontoId, rolle: Rolle): Ergebnis {
    if (wer.rolle !== 'administrator') return nein('Dafür fehlt dir die Berechtigung.'); if (!ROLLEN.includes(rolle)) return nein('Diese Rolle gibt es nicht.');
    if (rolle === 'administrator' && !wer.haupt) return nein('Administratoren ernennt nur der Hauptadministrator.');
    const z = this.zeile(ziel), n = this.darf(wer, z); if (n) return n;
    this.db.prepare('update konto set rolle = ? where id = ?').run(rolle, ziel); this.db.prepare('insert into protokoll values (?, ?, ?, ?)').run(this.jetzt(), wer.id, 'Rolle ' + rolle, ziel); return { ok: true, text: `Rolle von ${z!.name} geändert.` };
  }
  sperre(wer: Konto, ziel: KontoId, zu: boolean): Ergebnis {
    const z = this.zeile(ziel); if (wer.rolle !== 'administrator' && !(wer.rolle === 'moderator' && (!z || this.offen(z).rolle === 'benutzer'))) return nein('Dafür fehlt dir die Berechtigung.');
    const n = this.darf(wer, z); if (n) return n;
    this.db.prepare('update konto set gesperrt = ? where id = ?').run(zu ? 1 : 0, ziel); if (zu) this.beendeAlle(ziel);
    this.db.prepare('insert into protokoll values (?, ?, ?, ?)').run(this.jetzt(), wer.id, zu ? 'gesperrt' : 'entsperrt', ziel); return { ok: true, text: `${z!.name} wurde ${zu ? 'gesperrt' : 'entsperrt'}.` };
  }

  zaehle(konto: KontoId, stellwerk: string, sekunden: number, zuege: number) { if (this.zeile(konto)) this.db.prepare('insert into nutzung values (?, ?, ?, ?, ?) on conflict (konto, stellwerk) do update set sekunden = sekunden + excluded.sekunden, zuege = zuege + excluded.zuege, zuletzt = excluded.zuletzt').run(konto, stellwerk, Math.round(sekunden), zuege, this.jetzt()); }
  nutzung(konto: KontoId) { return this.db.prepare('select stellwerk, sekunden, zuege, zuletzt from nutzung where konto = ? order by zuletzt desc').all(konto) as { stellwerk: string; sekunden: number; zuege: number; zuletzt: number }[]; }

  /** Was nicht ausdrücklich gesperrt ist, ist kostenlos. */
  angebot(stellwerk: string): Angebot { const a = this.db.prepare('select frei, cent from angebot where stellwerk = ?').get(stellwerk) as { frei: number; cent: number } | undefined; return { stellwerk, frei: !a || !!a.frei, cent: a?.cent ?? 0 }; }
  setzeAngebot(wer: Konto, stellwerk: string, frei: boolean, cent: number): Ergebnis {
    if (wer.rolle !== 'administrator') return nein('Dafür fehlt dir die Berechtigung.'); const n = pruefePreis(cent); if (n) return n;
    this.db.prepare('insert into angebot values (?, ?, ?) on conflict (stellwerk) do update set frei = excluded.frei, cent = excluded.cent').run(stellwerk, frei ? 1 : 0, cent); return { ok: true, text: 'Gespeichert.' };
  }
  besitz(konto: KontoId) { return (this.db.prepare('select stellwerk from besitz where konto = ? order by seit').all(konto) as { stellwerk: string }[]).map(b => b.stellwerk); }
  schalteFrei(wer: Konto, ziel: KontoId, stellwerk: string, an: boolean): Ergebnis {
    if (wer.rolle !== 'administrator') return nein('Dafür fehlt dir die Berechtigung.'); const z = this.zeile(ziel); if (!z) return nein('Das Konto gibt es nicht mehr.');
    if (an) this.db.prepare("insert into besitz values (?, ?, ?, 'freigeschaltet') on conflict do nothing").run(ziel, stellwerk, this.jetzt()); else this.db.prepare('delete from besitz where konto = ? and stellwerk = ?').run(ziel, stellwerk);
    this.db.prepare('insert into protokoll values (?, ?, ?, ?)').run(this.jetzt(), wer.id, `${stellwerk} ${an ? 'freigeschaltet' : 'entzogen'}`, ziel); return { ok: true, text: `${z.name}: Stellwerk ${an ? 'freigeschaltet' : 'entzogen'}.` };
  }
}
