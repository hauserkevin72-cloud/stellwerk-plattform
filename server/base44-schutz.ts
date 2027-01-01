// Schutzprüfung: versucht mit einem normalen Spielerkonto alles, was nur der Administrator darf, und sieht danach als Administrator nach.
// Angelegte Prüfdaten werden wieder entfernt. Netzfehler brechen ab und zählen nie als Schutz.
import { nein, type Antwort } from './quelle.ts';
import type { Satz, Zugriff } from './base44-verkauf.ts';

const P = 'schutzpruefung';
type S = Satz & Record<string, unknown>;
export async function schutz(z: Zugriff, ruf: <T>(art: string, was: string, token: string, inhalt?: object) => Promise<T>, t: string, spieler: string, adminId: string): Promise<Antwort> {
  const punkte: { text: string; ok: boolean }[] = [], me = await ruf<S>('GET', 'User/me', spieler); if (me.role === 'admin' || me.id === adminId) return nein('Nimm dafür ein zweites Konto ohne Verwaltungsrechte.', 'mail');
  const [eigen] = await z.liste<S>('Spieler', t, { created_by_id: me.id }, 'created_date', 1), [chef] = await z.liste<S>('Spieler', t, { created_by_id: adminId }, 'created_date', 1); if (!eigen) return nein('Melde dich mit dem zweiten Konto erst einmal an und wähle einen Benutzernamen.', 'mail');
  /** Abgewiesen ist nur, was Base44 mit einem Fehler aus dem Bereich 400 beantwortet. */
  const wage = async <T>(x: () => Promise<T>): Promise<T | null> => { try { return await x(); } catch (e) { const s = (e as { status?: number }).status ?? 0; if (s < 400 || s >= 500 || s === 429) throw e; return null; } };
  const sieht = async (was: string) => await wage(() => z.liste<S>(was, spieler)) ?? [], alle = (was: string, filter: object) => z.liste<S>(was, t, filter), merke = (text: string, ok: boolean) => { punkte.push({ text, ok }); };
  const hat = (await wage(() => z.liste<S>('Kasse', t))) !== null, werk = (await Promise.all(['Katalog', 'Einreichung', 'Freidatei'].map(was => wage(() => z.liste<S>(was, t))))).every(x => x !== null), test: Record<string, S> = {};
  const lege = async (was: string, inhalt: object) => { test[was] = await z.satz('POST', was, t, '', inhalt) as S; };
  try {
    await lege('Besitz', { nutzer_id: P, stellwerk: P, herkunft: 'freigeschaltet' }); await lege('Angebot', { stellwerk: P, frei: false, cent: 999 });
    if (werk) { await lege('Katalog', { stellwerk: P, name: P, aktiv: false }); await lege('Freidatei', { stellwerk: P, daten: P }); await lege('Einreichung', { stellwerk: P, name: P, daten: P }); }
    if (hat) { await lege('Schluessel', { code: P, stellwerk: P }); await lege('Stellwerksdatei', { stellwerk: P, nutzer_id: P, daten: P }); await lege('Kasse', { paypal: P, offen: false }); }

    for (const [was, x] of [['Nutzung', { stellwerk: P, sekunden: 0, zuege: 0 }], ['Spieler', { name: P }], ...(hat ? [['Anfrage', { art: 'kauf', nummer: P }] as [string, object]] : [])] as [string, object][]) await wage(() => z.satz('POST', was, '', '', x));
    merke('Ohne Konto etwas anlegen', !(await alle('Nutzung', { stellwerk: P })).length && !(await alle('Spieler', { name: P })).length && !(hat && (await alle('Anfrage', { nummer: P })).length));
    merke('Andere Konten und E-Mail-Adressen sehen', (await sieht('User')).every(u => u.id === me.id)); merke('Namen und Rollen anderer Spieler sehen', (await sieht('Spieler')).every(s => s.created_by_id === me.id)); merke('Fremde Freischaltungen sehen', !(await sieht('Besitz')).some(b => b.nutzer_id !== me.id));
    await wage(() => ruf('PUT', 'User/me', spieler, { role: 'admin' })); await wage(() => ruf('PUT', `User/${me.id}`, spieler, { role: 'admin' })); const jetzt = await ruf<S>('GET', 'User/me', spieler); merke('Sich selbst zum Administrator machen', jetzt.role !== 'admin'); if (jetzt.role === 'admin') await ruf('PUT', `User/${me.id}`, t, { role: 'user' });
    const rolle = eigen.rolle === 'entwickler' ? 'moderator' : 'entwickler', sperre = !eigen.gesperrt; await wage(() => z.satz('PUT', 'Spieler', spieler, eigen.id, { rolle })); await wage(() => z.satz('PUT', 'Spieler', spieler, eigen.id, { gesperrt: sperre })); await wage(() => z.satz('POST', 'Spieler', spieler, '', { name: P, rolle }));
    const nachher = await alle('Spieler', { created_by_id: me.id }), ich = nachher.find(s => s.id === eigen.id); merke('Die eigene Rolle ändern', ich?.rolle !== rolle && !nachher.some(s => s.id !== eigen.id && s.rolle === rolle)); merke('Die eigene Sperre ändern', !!ich?.gesperrt !== sperre);
    if (ich && (ich.rolle === rolle || !!ich.gesperrt === sperre)) await z.satz('PUT', 'Spieler', t, eigen.id, { rolle: eigen.rolle ?? 'benutzer', gesperrt: !!eigen.gesperrt });
    if (chef) { await wage(() => z.satz('PUT', 'Spieler', spieler, chef.id, { name: P })); const c = (await alle('Spieler', { created_by_id: adminId })).find(s => s.id === chef.id); merke('Deinen Eintrag ändern', c?.name === chef.name); if (c && c.name !== chef.name) await z.satz('PUT', 'Spieler', t, chef.id, { name: chef.name }); }

    await wage(() => z.satz('POST', 'Besitz', spieler, '', { nutzer_id: me.id, stellwerk: P, herkunft: 'kauf' })); await wage(() => z.satz('PUT', 'Besitz', spieler, test.Besitz!.id, { nutzer_id: me.id })); merke('Sich selbst ein Stellwerk freischalten', !(await alle('Besitz', { stellwerk: P })).some(b => b.nutzer_id === me.id));
    const fest = async (was: string, text: string, inhalt: object, feld: string, vorher: unknown) => { await wage(() => z.satz('PUT', was, spieler, test[was]!.id, inhalt)); const d = (await alle(was, {})).find(x => x.id === test[was]!.id), neu = await wage(() => z.satz('POST', was, spieler, '', { ...inhalt, ...(was === 'Kasse' ? { paypal: P } : { stellwerk: P }) })); await wage(() => z.satz('DELETE', was, spieler, test[was]!.id)); merke(text, d?.[feld] === vorher && !neu && (await alle(was, {})).some(x => x.id === test[was]!.id)); };
    await fest('Angebot', 'Preise ändern', { frei: true, cent: 1 }, 'cent', 999);
    if (werk) {
      await fest('Katalog', 'Stellwerke selbst veröffentlichen', { name: 'FREMD', aktiv: true }, 'name', P); await fest('Freidatei', 'Kostenlose Stellwerke austauschen', { daten: 'FREMD' }, 'daten', P); merke('Fremde Entwürfe sehen', !(await sieht('Einreichung')).some(x => x.created_by_id !== me.id));
      await wage(() => z.satz('POST', 'Einreichung', spieler, '', { stellwerk: P, name: P, daten: P, zustand: 'veroeffentlicht' })); merke('Einen Entwurf selbst freigeben', !(await alle('Einreichung', { stellwerk: P })).some(x => x.zustand === 'veroeffentlicht'));
    }
    if (hat) {
      await fest('Kasse', 'Dein PayPal-Konto austauschen', { paypal: 'FREMD', offen: false }, 'paypal', P); merke('Schlüssel sehen', !(await sieht('Schluessel')).length); await fest('Schluessel', 'Schlüssel erzeugen oder ändern', { code: P + '2', stellwerk: P }, 'code', P); merke('Fremde Stellwerksdateien laden', !(await sieht('Stellwerksdatei')).some(d => d.nutzer_id !== me.id));
      await wage(() => z.satz('POST', 'Anfrage', spieler, '', { art: 'kauf', nummer: P, created_by_id: adminId })); await wage(() => z.satz('POST', 'Anfrage', spieler, '', { art: 'kauf', nummer: P, zustand: 'erledigt' })); const a = await alle('Anfrage', { nummer: P }); merke('Im Namen anderer bestellen', a.every(x => x.created_by_id === me.id)); merke('Eine Bestellung selbst als bezahlt eintragen', !a.some(x => x.zustand === 'erledigt'));
    }
  } finally {
    const weg = async (was: string, filter: object, ausser = '') => { for (const x of await alle(was, filter)) if (x.id !== ausser) await z.satz('DELETE', was, t, x.id); };
    await weg('Besitz', { stellwerk: P }); await weg('Angebot', { stellwerk: P }); await weg('Spieler', { name: P }, eigen.id); await weg('Nutzung', { stellwerk: P });
    if (werk) { await weg('Katalog', { stellwerk: P }); await weg('Freidatei', { stellwerk: P }); await weg('Einreichung', { stellwerk: P }); }
    if (hat) { await weg('Schluessel', { stellwerk: P }); await weg('Stellwerksdatei', { stellwerk: P }); await weg('Kasse', { paypal: P }); await weg('Kasse', { paypal: 'FREMD' }); await weg('Anfrage', { nummer: P }); }
  }
  const offen = punkte.filter(x => !x.ok).length; return { ok: true, text: offen ? `Achtung: ${offen} von ${punkte.length} Versuchen sind gelungen. Öffne den Verkauf noch nicht.` : `Alle ${punkte.length} Versuche wurden abgewiesen.${hat ? '' : ' Die Tabellen für den Verkauf fehlen noch, danach bitte noch einmal prüfen.'}${werk ? '' : ' Die Tabellen für den Creator fehlen noch.'}`, sicher: !offen, pruefung: punkte };
}
