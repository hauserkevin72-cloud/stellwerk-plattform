// Verkauf über Base44: Bestellungen, Schlüssel und Stellwerksdateien. Freischalten darf nach den Regeln in base44/entities nur ein Administrator.
// Spieler legen deshalb eine Anfrage an. Das Programm des Administrators prüft sie, sobald es läuft und angemeldet ist.
import { createCipheriv, createDecipheriv, createHash, randomInt } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { kennt, nein, type Anfrage, type Antwort, type Verkaufsstand } from './quelle.ts';

export interface Satz { id: string; created_date: string; created_by_id: string }
export interface Zugriff {
  liste<T>(was: string, token: string, filter?: object, sort?: string, limit?: number): Promise<T[]>;
  satz(art: 'POST' | 'PUT' | 'DELETE', was: string, token: string, id: string, inhalt?: object): Promise<Satz>;
}
interface Anfragesatz extends Satz { art: 'kauf' | 'schluessel'; stellwerk?: string; code?: string; nummer?: string; cent?: number; zustand?: 'erledigt' | 'abgelehnt' | null; grund?: string }
interface Schluesselsatz extends Satz { code: string; stellwerk: string; notiz?: string; nutzer_id?: string }
interface Kassensatz extends Satz { paypal: string; offen: boolean }
interface Dateisatz extends Satz { stellwerk: string; nutzer_id: string; daten: string }
interface Besitzsatz extends Satz { nutzer_id: string; stellwerk: string; beleg?: string }

const ZEICHEN = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', VORLAGE = 'vorlage', FEHLT = 'In Base44 fehlen noch die Tabellen für den Verkauf.';
const zufall = (n: number) => Array.from({ length: n }, () => ZEICHEN[randomInt(32)]).join('');
/** Verzeiht Kleinschreibung, Leerzeichen und verwechselte Zeichen. Leer, wenn es kein Schlüssel sein kann. */
export const schluesselForm = (s: string) => { const x = s.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); return x.length === 20 && [...x].every(c => ZEICHEN.includes(c)) ? x.match(/.{5}/g)!.join('-') : ''; };
export const haendler = (s: string) => /^[A-Z0-9]{13}$/.test(s);
export const paypalAdresse = (an: string, a: { nummer: string; name: string; cent: number }) => `https://www.paypal.com/cgi-bin/webscr?${new URLSearchParams({ cmd: '_xclick', business: an, item_name: `Stellbezirk: ${a.name}`, amount: (a.cent / 100).toFixed(2), currency_code: 'EUR', invoice: a.nummer, no_shipping: '1', charset: 'utf-8' })}`;
const fehlt = (e: unknown) => (e as { status?: number }).status === 404;

export class Verkauf {
  private z: Zugriff; private ordner: string; private arbeit: Promise<void> | null = null;
  constructor(z: Zugriff, ordner: string) { this.z = z; this.ordner = ordner; }
  /** Solange die Tabellen in Base44 noch fehlen, läuft alles andere weiter. */
  private async weich<T>(was: string, token: string, filter?: object, sort?: string, limit?: number): Promise<T[] | null> { try { return await this.z.liste<T>(was, token, filter, sort, limit); } catch (e) { if (fehlt(e)) return null; throw e; } }

  async stand(token: string, nutzer: string): Promise<Verkaufsstand | undefined> {
    const [kasse, anfragen] = await Promise.all([this.weich<Kassensatz>('Kasse', token), this.weich<Anfragesatz>('Anfrage', token, { created_by_id: nutzer }, '-created_date', 20)]); if (!kasse || !anfragen) return undefined;
    return { offen: !!kasse[0]?.offen && haendler(kasse[0].paypal), anfragen: anfragen.map(this.zeile) };
  }
  private zeile = (a: Anfragesatz): Anfrage => ({ id: a.id, art: a.art, stellwerk: a.stellwerk ?? '', nummer: a.nummer ?? '', cent: a.cent ?? 0, zustand: a.zustand ?? 'offen', grund: a.grund ?? '', seit: Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(a.created_date) ? a.created_date : a.created_date + 'Z') || 0 });

  async kaufe(token: string, nutzer: string, s: { id: string; name: string; cent: number; frei: boolean; meins: boolean } | undefined, zustimmung: boolean): Promise<Antwort> {
    if (!s || s.frei || !s.cent) return nein('Dieses Stellwerk ist nicht zu kaufen.'); if (s.meins) return nein('Dieses Stellwerk gehört dir schon.');
    const kasse = (await this.weich<Kassensatz>('Kasse', token))?.[0]; if (!kasse?.offen || !haendler(kasse.paypal)) return nein('Der Verkauf ist noch nicht geöffnet.');
    let a = (await this.z.liste<Anfragesatz>('Anfrage', token, { created_by_id: nutzer, art: 'kauf', stellwerk: s.id }, '-created_date', 20)).find(x => !x.zustand);
    if (!a) { if (!zustimmung) return nein('Bitte bestätige den Hinweis zum Widerruf.'); const neu = { art: 'kauf' as const, stellwerk: s.id, nummer: `SB-${zufall(8)}`, cent: s.cent }; a = { ...await this.z.satz('POST', 'Anfrage', token, '', neu), ...neu }; }
    return { ok: true, text: `Bestellung ${a.nummer} angelegt. Bezahle jetzt im Browser bei PayPal.`, url: paypalAdresse(kasse.paypal, { nummer: a.nummer!, name: s.name, cent: a.cent! }) };
  }
  async loeseEin(token: string, nutzer: string, eingabe: string): Promise<Antwort> {
    const code = schluesselForm(eingabe); if (!code) return nein('Dieser Schlüssel ist unvollständig oder falsch geschrieben.', 'code');
    try {
      const alte = await this.z.liste<Anfragesatz>('Anfrage', token, { created_by_id: nutzer, art: 'schluessel' }, '-created_date', 20); if (alte.filter(a => !a.zustand).length >= 5) return nein('Es warten schon fünf Schlüssel auf die Prüfung.');
      if (!alte.some(a => a.code === code && !a.zustand)) await this.z.satz('POST', 'Anfrage', token, '', { art: 'schluessel', code });
    } catch (e) { if (fehlt(e)) return nein('Schlüssel lassen sich noch nicht einlösen.'); throw e; }
    return { ok: true, text: 'Dein Schlüssel ist angekommen und wird geprüft. Das Stellwerk erscheint danach von selbst.' };
  }

  // Ab hier nur für Administratoren.
  async gib(t: string, nutzer: string, stellwerk: string, herkunft: 'freigeschaltet' | 'kauf', beleg = '') {
    const [da, dateien] = await Promise.all([this.z.liste<Besitzsatz>('Besitz', t, { nutzer_id: nutzer, stellwerk }), this.weich<Dateisatz>('Stellwerksdatei', t, { stellwerk, nutzer_id: VORLAGE })]);
    if (dateien?.[0] && !(await this.z.liste<Dateisatz>('Stellwerksdatei', t, { stellwerk, nutzer_id: nutzer }, 'created_date', 1)).length) await this.z.satz('POST', 'Stellwerksdatei', t, '', { stellwerk, nutzer_id: nutzer, daten: dateien[0].daten });
    if (!da.length) await this.z.satz('POST', 'Besitz', t, '', { nutzer_id: nutzer, stellwerk, herkunft, ...(beleg ? { beleg } : {}) });
  }
  async nimm(t: string, nutzer: string, stellwerk: string) { for (const was of ['Besitz', 'Stellwerksdatei']) for (const x of await this.weich<Satz>(was, t, { nutzer_id: nutzer, stellwerk }) ?? []) await this.z.satz('DELETE', was, t, x.id); }
  /** Prüft eingegebene Schlüssel. Ein Schlüssel wird zuerst vergeben und dann freigeschaltet, damit er auch nach einem Abbruch nur einmal gilt. */
  arbeite(t: string): Promise<void> {
    return this.arbeit ??= (async () => {
      const offen = (await this.weich<Anfragesatz>('Anfrage', t, { art: 'schluessel' }, '-created_date', 500))?.filter(a => !a.zustand).sort((a, b) => a.created_date < b.created_date ? -1 : 1) ?? [];
      for (const a of offen) {
        const s = typeof a.code === 'string' && schluesselForm(a.code) === a.code ? (await this.z.liste<Schluesselsatz>('Schluessel', t, { code: a.code }, 'created_date', 1))[0] : undefined, ende = (zustand: 'erledigt' | 'abgelehnt', grund = '') => this.z.satz('PUT', 'Anfrage', t, a.id, { zustand, grund, ...(s && zustand === 'erledigt' ? { stellwerk: s.stellwerk } : {}) });
        if (!s) { await ende('abgelehnt', 'Diesen Schlüssel gibt es nicht.'); continue; } if (s.nutzer_id && s.nutzer_id !== a.created_by_id) { await ende('abgelehnt', 'Dieser Schlüssel wurde schon benutzt.'); continue; }
        const da = (await this.z.liste<Besitzsatz>('Besitz', t, { nutzer_id: a.created_by_id, stellwerk: s.stellwerk }))[0]; if (da && da.beleg !== s.code) { await ende('abgelehnt', 'Dieses Stellwerk gehört dir schon. Der Schlüssel ist noch gültig.'); continue; }
        if (!da && s.nutzer_id && await this.warSchon(t, a, s.code)) { await ende('abgelehnt', 'Dieser Schlüssel wurde schon benutzt.'); continue; }
        if (!s.nutzer_id) await this.z.satz('PUT', 'Schluessel', t, s.id, { nutzer_id: a.created_by_id }); await this.gib(t, a.created_by_id, s.stellwerk, 'kauf', s.code); await ende('erledigt');
      }
    })().finally(() => { this.arbeit = null; });
  }
  /** Ein entzogenes Stellwerk kommt mit demselben Schlüssel nicht zurück. */
  private async warSchon(t: string, a: Anfragesatz, code: string) { return (await this.z.liste<Anfragesatz>('Anfrage', t, { created_by_id: a.created_by_id, code })).some(x => x.zustand === 'erledigt'); }

  async uebersicht(t: string): Promise<Antwort> {
    await this.arbeite(t); const [kasse, anfragen, schluessel, dateien] = await Promise.all([this.weich<Kassensatz>('Kasse', t), this.weich<Anfragesatz>('Anfrage', t, { art: 'kauf' }, '-created_date', 200), this.weich<Schluesselsatz>('Schluessel', t, undefined, '-created_date', 500), this.weich<Dateisatz>('Stellwerksdatei', t, { nutzer_id: VORLAGE })]);
    if (!kasse || !anfragen || !schluessel || !dateien) return nein(FEHLT);
    return { ok: true, text: '', verkauf: { paypal: kasse[0]?.paypal ?? '', offen: kasse[0]?.offen ?? false, bestellungen: anfragen.map(a => ({ ...this.zeile(a), nutzer: a.created_by_id })), schluessel: schluessel.map(s => ({ id: s.id, code: s.code, stellwerk: s.stellwerk, notiz: s.notiz ?? '', nutzer: s.nutzer_id ?? '' })), dateien: dateien.map(d => d.stellwerk) } };
  }
  async setzeKasse(t: string, paypal: string, offen: boolean): Promise<Antwort> {
    const an = paypal.trim().toUpperCase(); if (an ? !haendler(an) : offen) return nein('Die Händler-ID besteht aus 13 Buchstaben und Ziffern. Du findest sie bei PayPal in den Kontoeinstellungen.');
    const da = (await this.z.liste<Kassensatz>('Kasse', t))[0]; await this.z.satz(da ? 'PUT' : 'POST', 'Kasse', t, da?.id ?? '', { paypal: an, offen }); return { ok: true, text: offen ? 'Der Verkauf ist jetzt geöffnet.' : 'Gespeichert. Der Verkauf ist geschlossen.' };
  }
  async erledige(t: string, id: string, bezahlt: boolean): Promise<Antwort> {
    const a = (await this.z.liste<Anfragesatz>('Anfrage', t, { art: 'kauf' }, '-created_date', 1000)).find(x => x.id === id); if (!a || a.zustand || !kennt(a.stellwerk ?? '')) return nein('Diese Bestellung ist schon erledigt.');
    if (bezahlt) await this.gib(t, a.created_by_id, a.stellwerk!, 'kauf', a.nummer); await this.z.satz('PUT', 'Anfrage', t, a.id, { zustand: bezahlt ? 'erledigt' : 'abgelehnt' }); return { ok: true, text: bezahlt ? `Bestellung ${a.nummer} ist bezahlt, das Stellwerk ist freigeschaltet.` : `Bestellung ${a.nummer} ist abgelehnt.` };
  }
  async erzeuge(t: string, stellwerk: string, anzahl: number, notiz: string): Promise<Antwort> {
    if (!Number.isInteger(anzahl) || anzahl < 1 || anzahl > 50) return nein('Wähle zwischen 1 und 50 Schlüssel.'); const codes: string[] = [];
    for (let i = 0; i < anzahl; i++) { const code = schluesselForm(zufall(20)); await this.z.satz('POST', 'Schluessel', t, '', { code, stellwerk, ...(notiz ? { notiz } : {}) }); codes.push(code); }
    return { ok: true, text: anzahl === 1 ? 'Schlüssel erzeugt.' : `${anzahl} Schlüssel erzeugt.`, codes };
  }
  async loescheSchluessel(t: string, id: string): Promise<Antwort> { const s = (await this.z.liste<Schluesselsatz>('Schluessel', t, undefined, '-created_date', 1000)).find(x => x.id === id); if (!s || s.nutzer_id) return nein('Ein eingelöster Schlüssel bleibt als Nachweis stehen.'); await this.z.satz('DELETE', 'Schluessel', t, id); return { ok: true, text: 'Schlüssel gelöscht.' }; }
  /** Legt die Datei eines Stellwerks ab, das nicht im Programm liegt. Berechtigte bekommen die neue Fassung. */
  async ladeHoch(t: string, stellwerk: string, inhalt: string): Promise<Antwort> {
    let p; try { p = JSON.parse(inhalt); } catch { /* unten gemeldet */ } if (p?.id !== stellwerk || !Array.isArray(p.signale) || !Array.isArray(p.abschnitte)) return nein('Das ist keine Datei für dieses Stellwerk.');
    const daten = gzipSync(JSON.stringify(p)).toString('base64'), da = await this.z.liste<Dateisatz>('Stellwerksdatei', t, { stellwerk }); for (const d of da) await this.z.satz('PUT', 'Stellwerksdatei', t, d.id, { daten });
    if (!da.some(d => d.nutzer_id === VORLAGE)) await this.z.satz('POST', 'Stellwerksdatei', t, '', { stellwerk, nutzer_id: VORLAGE, daten });
    for (const b of await this.z.liste<Besitzsatz>('Besitz', t, { stellwerk })) if (!da.some(d => d.nutzer_id === b.nutzer_id)) await this.z.satz('POST', 'Stellwerksdatei', t, '', { stellwerk, nutzer_id: b.nutzer_id, daten });
    return { ok: true, text: 'Stellwerksdatei gespeichert.' };
  }

  /** Datei eines Stellwerks, das nicht im Programm liegt. Auf dem Rechner liegt sie nur verschlüsselt mit dem Zugang dieser Anmeldung, allein ist sie nutzlos. */
  async datei(token: string, nutzer: string, admin: boolean, stellwerk: string): Promise<string | null> {
    const ablage = resolve(this.ordner, `${stellwerk.replace(/[^\w-]/g, '_')}.stw`), schluessel = createHash('sha256').update(`stw ${stellwerk} ${nutzer} ${token}`).digest();
    try {
      const d = (await this.weich<Dateisatz>('Stellwerksdatei', token, { stellwerk, nutzer_id: admin ? VORLAGE : nutzer }, 'created_date', 1))?.[0] ?? (await this.weich<Dateisatz>('Freidatei', token, { stellwerk }, 'created_date', 1))?.[0]; if (!d) return null; const klar = gunzipSync(Buffer.from(d.daten, 'base64')), iv = Buffer.from(Array.from({ length: 12 }, () => randomInt(256))), c = createCipheriv('aes-256-gcm', schluessel, iv), rumpf = Buffer.concat([c.update(klar), c.final()]);
      writeFileSync(ablage, Buffer.concat([iv, c.getAuthTag(), rumpf]), { mode: 0o600 }); return klar.toString('utf8');
    } catch (e) {
      if ((e as { status?: number }).status !== 0 || !existsSync(ablage)) return null;
      try { const b = readFileSync(ablage), x = createDecipheriv('aes-256-gcm', schluessel, b.subarray(0, 12)); x.setAuthTag(b.subarray(12, 28)); return Buffer.concat([x.update(b.subarray(28)), x.final()]).toString('utf8'); } catch { return null; }
    }
  }
}
