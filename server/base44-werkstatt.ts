// Stellwerke von Erstellern über Base44: einreichen, prüfen, veröffentlichen. Veröffentlichen darf nach den Regeln in base44/entities nur ein Administrator.
// Eingereicht wird immer der Bauplan. Das spielbare Paket errechnet das Programm des Administrators selbst, fremde Pakete nimmt es nie an.
import { gunzipSync, gzipSync } from 'node:zlib';
import { liesPlan, type Bauplan } from '../kern/bauplan.ts';
import { ZUSATZ_ID, setzeZusatz } from './katalog.ts';
import { nein, type Antwort } from './quelle.ts';
import { paketAus } from './werkstatt.ts';
import type { Satz, Verkauf, Zugriff } from './base44-verkauf.ts';

interface Einreichungssatz extends Satz { stellwerk: string; name: string; daten: string; zustand?: 'veroeffentlicht' | 'abgelehnt' | null; grund?: string }
interface Katalogsatz extends Satz { stellwerk: string; name: string; art: string; text: string; autor: string; autor_id: string; aktiv: boolean }
interface Dateisatz extends Satz { stellwerk: string; daten: string }
interface Spielersatz extends Satz { name: string; rolle?: string }
const FEHLT = 'In Base44 fehlen noch die Tabellen für den Creator.', GROESSE = 400_000;
const zeit = (s: string) => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z') || 0, kurz = (s: unknown, n: number) => typeof s === 'string' ? s.slice(0, n) : '';
const packe = (s: string) => gzipSync(s).toString('base64');
/** Begrenzt beim Auspacken, damit eine kleine Datei nicht den Speicher füllt. */
const entpacke = (daten: unknown): Bauplan | null => { if (typeof daten !== 'string' || daten.length > GROESSE) return null; try { return liesPlan(JSON.parse(gunzipSync(Buffer.from(daten, 'base64'), { maxOutputLength: 2_000_000 }).toString('utf8'))); } catch { return null; } };

export class Veroeffentlichung {
  private z: Zugriff; private verkauf: Verkauf;
  constructor(z: Zugriff, verkauf: Verkauf) { this.z = z; this.verkauf = verkauf; }
  /** Solange die Tabellen in Base44 noch fehlen, läuft alles andere weiter. */
  private async weich<T>(was: string, token: string, filter?: object, sort?: string, limit?: number): Promise<T[] | null> { try { return await this.z.liste<T>(was, token, filter, sort, limit); } catch (e) { if ((e as { status?: number }).status === 404) return null; throw e; } }
  /** Liest, welche Stellwerke veröffentlicht sind. */
  async katalog(t: string) { const l = await this.weich<Katalogsatz>('Katalog', t); if (l) setzeZusatz(l.filter(s => typeof s.stellwerk === 'string').map(s => ({ id: s.stellwerk, name: kurz(s.name, 50), art: kurz(s.art, 80), text: kurz(s.text, 400), geladen: true, ...(s.aktiv === false ? { zurueck: true } : {}) }))); }

  async reicheEin(t: string, nutzer: string, roh: unknown): Promise<Antwort> {
    const plan = liesPlan(roh); if (!plan) return nein('Der Entwurf enthält ungültige Angaben.'); const p = paketAus(plan); if ('fehler' in p) return nein(`Noch nicht fertig: ${p.fehler}`); if (!plan.zuege.length) return nein('Ohne Fahrplan lässt sich das Stellwerk nicht spielen.');
    const alte = await this.weich<Einreichungssatz>('Einreichung', t, { created_by_id: nutzer }); if (!alte) return nein(FEHLT); const offen = alte.filter(x => !x.zustand); if (offen.filter(x => x.stellwerk !== plan.id).length >= 5) return nein('Es warten schon fünf Stellwerke auf die Prüfung.');
    const daten = packe(JSON.stringify(plan)); if (daten.length > GROESSE) return nein('Der Entwurf ist zu groß.');
    await this.z.satz('POST', 'Einreichung', t, '', { stellwerk: plan.id, name: plan.name, daten }); for (const x of offen) if (x.stellwerk === plan.id) await this.z.satz('DELETE', 'Einreichung', t, x.id);
    return { ok: true, text: 'Eingereicht. Der Administrator prüft das Stellwerk und entscheidet über die Veröffentlichung.' };
  }
  async meine(t: string, nutzer: string) { return (await this.weich<Einreichungssatz>('Einreichung', t, { created_by_id: nutzer }, '-created_date', 50))?.map(x => ({ id: x.id, stellwerk: x.stellwerk, name: kurz(x.name, 50), zustand: x.zustand ?? 'offen', grund: kurz(x.grund, 300), seit: zeit(x.created_date) })) ?? null; }

  // Ab hier nur für Administratoren.
  async uebersicht(t: string, ich: string): Promise<Antwort> {
    const [l, spieler, kat] = await Promise.all([this.weich<Einreichungssatz>('Einreichung', t, undefined, '-created_date', 200), this.z.liste<Spielersatz>('Spieler', t), this.weich<Katalogsatz>('Katalog', t)]); if (!l || !kat) return nein(FEHLT);
    // Einreichen kann technisch jedes Konto. Gezeigt wird nur, was von Erstellern kommt.
    const wer = new Map(spieler.map(s => [s.created_by_id, s])), gilt = (x: Einreichungssatz) => x.created_by_id === ich || wer.get(x.created_by_id)?.rolle === 'entwickler';
    return { ok: true, text: '', einreichungen: l.filter(x => !x.zustand && gilt(x)).map(x => ({ id: x.id, stellwerk: x.stellwerk, name: kurz(x.name, 50), autor: wer.get(x.created_by_id)?.name ?? '', seit: zeit(x.created_date), neu: !kat.some(s => s.stellwerk === x.stellwerk) })), veroeffentlicht: kat.map(s => ({ stellwerk: s.stellwerk, name: kurz(s.name, 50), autor: kurz(s.autor, 20), aktiv: s.aktiv !== false })) };
  }
  private async satz(t: string, id: string) { return (await this.z.liste<Einreichungssatz>('Einreichung', t, undefined, '-created_date', 1000)).find(x => x.id === id && !x.zustand); }
  async plan(t: string, id: string): Promise<Antwort> { const x = await this.satz(t, id), p = x && entpacke(x.daten); return p && p.id === x.stellwerk ? { ok: true, text: '', plan: p } : nein('Diese Einreichung ist beschädigt oder schon erledigt.'); }

  /** Veröffentlicht eine Einreichung (`id`) oder einen eigenen Entwurf des Administrators (`roh`). */
  async veroeffentliche(t: string, ich: string, id: string, roh: unknown, frei: boolean, cent: number, setzePreis: (stellwerk: string) => Promise<unknown>): Promise<Antwort> {
    let x = id ? await this.satz(t, id) : undefined; const plan = id ? x && entpacke(x.daten) : liesPlan(roh); if (!plan || (x && plan.id !== x.stellwerk)) return nein('Dieses Stellwerk ist beschädigt oder schon erledigt.');
    if (!ZUSATZ_ID.test(plan.id)) return nein('Die Kennung ist ungültig.'); const p = paketAus(plan); if ('fehler' in p) return nein(`Noch nicht fertig: ${p.fehler}`); if (!plan.zuege.length) return nein('Ohne Fahrplan lässt sich das Stellwerk nicht spielen.'); if (!frei && cent < 1) return nein('Trage einen Preis ein oder wähle „Kostenlos“.');
    const kat = await this.weich<Katalogsatz>('Katalog', t), freie = await this.weich<Dateisatz>('Freidatei', t, { stellwerk: plan.id }); if (!kat || !freie) return nein(FEHLT); const da = kat.find(s => s.stellwerk === plan.id);
    // Hat der Administrator eine Einreichung selbst nachgebessert, bleibt sie das Werk des Erstellers.
    x ??= (await this.weich<Einreichungssatz>('Einreichung', t, { stellwerk: plan.id }, '-created_date', 50))?.find(y => !y.zustand && (!da || y.created_by_id === da.autor_id)); const autor = x?.created_by_id ?? da?.autor_id ?? ich;
    if (da && x && da.autor_id !== autor) return nein('Ein Stellwerk mit dieser Kennung gehört schon einem anderen Ersteller.');
    const [spieler] = await this.z.liste<Spielersatz>('Spieler', t, { created_by_id: autor }, 'created_date', 1), name = spieler?.name ?? '';
    // Erst Preis und Datei, dann der Eintrag: Bricht etwas ab, ist das Stellwerk noch nicht zu sehen.
    await setzePreis(plan.id); const r = await this.verkauf.ladeHoch(t, plan.id, p.paket); if (!r.ok) return r; await this.passeAn(t, plan.id, frei);
    await this.z.satz(da ? 'PUT' : 'POST', 'Katalog', t, da?.id ?? '', { stellwerk: plan.id, name: plan.name, art: `Bauart ${plan.bauart === 'l90' ? 'L90' : 'Siemens'}${name ? `, von ${name}` : ''}`, text: plan.text, autor: name, autor_id: autor, aktiv: true });
    if (x) await this.z.satz('PUT', 'Einreichung', t, x.id, { zustand: 'veroeffentlicht' }); await this.katalog(t); return { ok: true, text: `${plan.name} ist veröffentlicht.` };
  }
  /** Kostenlose Stellwerke darf jeder laden, bezahlte nur, wer eine eigene Kopie hat. Die Vorlage bleibt beim Administrator. */
  async passeAn(t: string, stellwerk: string, frei: boolean) {
    const da = await this.weich<Dateisatz>('Freidatei', t, { stellwerk }); if (!da) return; if (!frei) { for (const d of da) await this.z.satz('DELETE', 'Freidatei', t, d.id); return; }
    const [v] = await this.weich<Dateisatz>('Stellwerksdatei', t, { stellwerk, nutzer_id: 'vorlage' }, 'created_date', 1) ?? []; if (v) await this.z.satz(da[0] ? 'PUT' : 'POST', 'Freidatei', t, da[0]?.id ?? '', { stellwerk, daten: v.daten });
  }
  async lehneAb(t: string, id: string, grund: string): Promise<Antwort> { const x = await this.satz(t, id); if (!x) return nein('Diese Einreichung ist schon erledigt.'); await this.z.satz('PUT', 'Einreichung', t, x.id, { zustand: 'abgelehnt', grund }); return { ok: true, text: `${kurz(x.name, 50)} ist abgelehnt.` }; }
  async nimmZurueck(t: string, stellwerk: string, aktiv: boolean): Promise<Antwort> {
    const s = (await this.weich<Katalogsatz>('Katalog', t))?.find(x => x.stellwerk === stellwerk); if (!s) return nein('Dieses Stellwerk ist nicht veröffentlicht.'); await this.z.satz('PUT', 'Katalog', t, s.id, { aktiv }); await this.katalog(t);
    return { ok: true, text: aktiv ? `${kurz(s.name, 50)} ist wieder im Angebot.` : `${kurz(s.name, 50)} ist nicht mehr im Angebot. Wer es gekauft hat, behält es.` };
  }
}
