import type { Kern } from './kern.ts';
import type { AbschnittDaten, FahrplanEintrag, FunkPartner, FunkWort, FunkZustand, HalttafelDaten, Anliegen, Rangierauftrag, Richtung, StreckenDaten, ZugZustand } from './typen.ts';
import { rufeEntstoerer, zeigeEreignisse } from './ereignisse.ts';
import { zuglage } from './zuglage.ts';
import { findeZug, hoere, sprechform, type Gehoert } from './sprache.ts';

const SEK = 10, NAMEN = ['Weber', 'Maier', 'Schäfer', 'Braun', 'Kaya', 'Hofmann', 'Lang', 'Vogt', 'Keller', 'Roth', 'Yilmaz', 'Beck', 'Haug', 'Winter', 'Sommer', 'Novak', 'Kurz', 'Bauer', 'Arnold', 'Frank', 'Seitz', 'Petrovic', 'Lutz'];
const streu = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ h >>> 13) >>> 0; };
const JA = /\b(ja|jawohl|richtig|korrekt|genau|stimmt|einverstanden|okay|ok|in ordnung|so machen wir)\b/, NEIN = /\b(nein|falsch|nicht richtig|stimmt nicht|negativ|nee)\b/;
/** Rangieren, mit üblichen Hörfehlern der Spracherkennung. */
const RANGIER = /\b(ran[a-zäöü]{0,2}(g|ch|k|sch|v)[a-zäöü]*|umsetzen|setzen sie um)\b/;
const NOTHALT = /sofort an ?halten|betrie?b?s?gefahr|sofort steh|nothalt|halten sie (sofort|an)\b/;
const nothalt = (t: string) => NOTHALT.test(t) && !/aufgehoben|fortsetz|weiter ?fahr/.test(t);
/** Zeigt den verstandenen Satz so, wie er gemeint ist: „Gleis zu“ war „Gleis zwo“. */
const schreibweise = (t: string) => (t[0]!.toUpperCase() + t.slice(1)).replace(/\b(Gleis) (zu|zo|zwoh|zow|zwow|wo|wow|zog|zot)\b/gi, '$1 zwo');
const GRUSS = /\b(hallo|guten (tag|morgen|abend)|servus|moin|grüss gott|fahrdienstleiter|hier ist|hier spricht)\b/;
const ENDE = /\b(ende|tschüss|tschau|wiederhören|gute fahrt|gute weiterfahrt|danke)\b/;

export const leererFunk = (): FunkZustand => ({ nr: 0, anrufe: [], gespraech: null, verlauf: [], rang: {}, steht: {}, naechster: {}, gemeldet: [], nummern: {} });

/**
 * Zugfunk und Telefon des Fahrdienstleiters. Lokführer und Nachbarn antworten nach dem wirklichen Zustand im Stellwerk.
 * Grundlage: Ril 408 und 481 (Aufträge wiederholen, Meldung spätestens 5 Minuten nach dem Halt, Wortlaut des Nothaltauftrags).
 */
export class Funk {
  private k: Kern;
  constructor(kern: Kern) { this.k = kern; kern.z.funk ??= leererFunk(); }
  get z(): FunkZustand { return this.k.z.funk!; }
  get ort() { return this.k.paket.name.replace(/ \(.*/, ''); }
  get aktiv() { return !!this.z.gespraech; }

  // ---------- Auskunft über das Stellwerk ----------
  private zug(nr: string) { return this.k.z.zuege.find(x => x.nr === nr); }
  private plan(nr: string) { return this.k.paket.fahrplan.find(x => x.nr === (this.zug(nr)?.plan ?? nr)); }
  private gleis(id?: string | null): AbschnittDaten | undefined { const a = this.k.paket.abschnitte.find(x => x.id === id); return a && a.art === 'gleis' && this.k.paket.signale.some(s => s.abschnitt === a.id && s.art === 'ausfahr') ? a : undefined; }
  private nummer(id: string) { return id.replace(/^\D+/, '').replace(/^\d0(?=\d)/, ''); }
  private bahnhof(id?: string) { return this.k.paket.bahnhoefe?.find(b => b.id === id)?.name ?? this.ort; }
  private gleisIn(nr: string, bahnhof?: string) { return this.k.paket.abschnitte.find(a => this.gleis(a.id) && a.bahnhof === bahnhof && (this.nummer(a.id) === nr || a.id === nr)); }
  private halte(p: FahrplanEintrag) { return p.halte ?? [{ gleis: p.gleis, abfahrt: p.abfahrt }]; }
  /** Züge, die im Stellbereich fahren oder in den nächsten zehn Minuten kommen. */
  private erreichbar() { return [...this.k.z.zuege.map(x => x.nr), ...this.k.paket.fahrplan.filter(p => this.k.z.offen.includes(p.nr) && this.k.paket.strecken.some(s => s.id === p.von) && p.einbruch - this.k.zeit < 600).map(p => p.nr)]; }
  private signal(x: ZugZustand) { return this.k.paket.signale.find(s => s.abschnitt === x.spur.at(-1) && s.richtung === x.richtung); }
  private signalName(id: string) { return this.k.paket.bezirk + id; }
  private uhr(s: number) { const m = Math.max(0, Math.ceil(s / 60)); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  private ortVon(nr: string): string {
    const x = this.zug(nr); if (!x) { const p = this.plan(nr), s = this.k.paket.strecken.find(q => q.id === p?.von); return `vor ${s?.nachbar ?? 'dem Stellbereich'}`; }
    const id = x.spur.at(-1)!, g = this.gleis(id); if (g) return `${this.bahnhof(g.bahnhof)}, Gleis ${this.nummer(id)}`;
    const hp = this.k.paket.abschnitte.find(a => a.id === id)?.haltepunkt; if (x.steht && hp) return `Haltepunkt ${hp.name}`;
    const s = this.k.paket.strecken.filter(q => q.abschnitt === id); if (s.length) return s[0]!.bahnhof ? `zwischen ${this.bahnhof(s[0]!.bahnhof)} und ${s[0]!.nachbar}` : `zwischen ${s[0]!.nachbar} und ${this.ort}`;
    return `${this.bahnhof((this.k.paket.abschnitte.find(a => a.id === id) ?? this.k.paket.weichen.find(w => w.id === id))?.bahnhof)}, Weichenbereich`;
  }
  private vorHalt(x: ZugZustand) { const s = this.signal(x); if (x.v > 0 || x.steht || x.wartet || !s) return null; const b = this.k.z.signale[s.id]!.begriff; return b === 'Halt' || (x.art === 'zug' && b === 'Sh1') || (x.art === 'rangier' && b !== 'Sh1') ? s.id : null; }

  // ---------- Partner und Stimmen ----------
  private stimme(schluessel: string, nr: number) { const h = streu(schluessel); return { nr: nr % 5, tempo: 0.94 + h % 17 / 100, hoehe: 0.92 + (h >>> 8) % 17 / 100 }; }
  private partnerZug(nr: string): FunkPartner { const tf = this.zug(nr)?.tf ?? nr; return { art: 'zug', id: nr, name: `Zug ${nr}`, ruf: nr, person: NAMEN[streu(tf) % NAMEN.length]!, stimme: this.stimme(tf, Number(tf.replace(/\D/g, '').slice(-4) || 0)) }; }
  private partnerStelle(s: StreckenDaten): FunkPartner { return { art: 'stelle', id: s.id, name: `Fdl ${s.nachbar}`, ruf: '7' + String(streu(s.nachbar) % 9000 + 1000), person: NAMEN[streu(s.nachbar) % NAMEN.length]!, stimme: this.stimme(s.nachbar, streu(s.nachbar)) }; }
  private nachbarn() { return this.k.paket.strecken.filter(s => !s.gegen); }
  private partner(art: string, id: string): FunkPartner | null {
    if (art === 'zug') return this.erreichbar().includes(id) ? this.partnerZug(id) : null;
    if (art === 'stelle') { const s = this.nachbarn().find(x => x.id === id); return s ? this.partnerStelle(s) : null; }
    if (art === 'extern' && id === 'instandhaltung') return { art: 'extern', id, name: 'Instandhaltung', ruf: '71200', person: 'Engel', stimme: this.stimme('instandhaltung', 2) };
    if (art === 'gruppe') return { art: 'gruppe', id: 'alle', name: 'Alle Tf im Bereich', ruf: '200', person: '', stimme: this.stimme('g', 0) };
    return art === 'notruf' ? { art: 'notruf', id: 'notruf', name: 'Notruf Zugfunk', ruf: '299', person: '', stimme: this.stimme('g', 0) } : null;
  }

  // ---------- Rufe ----------
  /** Lässt eine Stelle beim Fahrdienstleiter anrufen, z. B. Bauleitung oder Instandhaltung. */
  melde(o: { id: string; name: string; text: string; dringend?: boolean }) { this.rufe({ art: 'extern', id: o.id, name: o.name, ruf: '7' + String(streu(o.id) % 9000 + 1000), person: NAMEN[streu(o.id) % NAMEN.length]!, stimme: this.stimme(o.id, streu(o.id)) }, { typ: 'meldung', text: o.text }, o.dringend); }
  private rufe(partner: FunkPartner, anliegen: Anliegen, dringend = false) {
    if (this.z.anrufe.some(a => a.partner.id === partner.id) || this.z.gespraech?.partner.id === partner.id) return;
    this.z.anrufe.push({ nr: ++this.z.nr, partner, anliegen, seit: this.k.z.takt, dringend });
  }
  private verlauf(partner: FunkPartner, art: 'an' | 'ab' | 'verpasst') { this.z.verlauf.push({ zeit: this.k.zeit, name: partner.name, art, ruf: partner.ruf, partner: { art: partner.art, id: partner.id } }); if (this.z.verlauf.length > 40) this.z.verlauf.shift(); }
  waehle(art: string, id: string) {
    if (this.z.gespraech) return; const da = this.z.anrufe.find(a => a.partner.art === art && a.partner.id === id); if (da) { this.annehmen(da.nr); return; }
    const p = this.partner(art, id); if (!p) return; this.verlauf(p, 'ab');
    this.z.gespraech = { nr: ++this.z.nr, partner: p, richtung: 'ab', phase: art === 'notruf' || art === 'gruppe' ? 'spricht' : 'ruft', seit: this.k.z.takt, zuletzt: this.k.z.takt, worte: [], anliegen: null, frage: null, schluss: 0, erinnert: false };
  }
  /** Wählt eine gewählte Nummer oder Zugnummer vom Tastenfeld. */
  waehleNummer(n: string) {
    const z = n.replace(/\D/g, ''); if (!z) return false; if (z === '299') { this.waehle('notruf', 'notruf'); return true; } if (z === '200') { this.waehle('gruppe', 'alle'); return true; }
    const nr = this.erreichbar().find(x => x === z || `2${x}01` === z); if (nr) { this.waehle('zug', nr); return true; }
    if (z === '71200') { this.waehle('extern', 'instandhaltung'); return true; }
    const s = this.nachbarn().find(x => this.partnerStelle(x).ruf === z); if (s) this.waehle('stelle', s.id); return !!s;
  }
  annehmen(nr?: number) {
    if (this.z.gespraech) return; const a = this.z.anrufe.find(x => x.nr === nr) ?? this.z.anrufe[0]; if (!a) return;
    this.z.anrufe = this.z.anrufe.filter(x => x !== a); this.verlauf(a.partner, 'an');
    this.z.gespraech = { nr: a.nr, partner: a.partner, richtung: 'an', phase: 'spricht', seit: this.k.z.takt, zuletzt: this.k.z.takt, worte: [], anliegen: a.anliegen, frage: null, schluss: 0, erinnert: false };
  }
  auflegen() {
    const g = this.z.gespraech; if (!g) return;
    // Ein wiederholter Auftrag gilt, wenn der Fahrdienstleiter nicht widersprochen hat.
    if (g.frage) this.gilt(); this.z.gespraech = null;
    if (g.partner.art === 'zug' && g.anliegen?.typ === 'halt') this.z.naechster[g.partner.id] ??= this.k.z.takt + 300 * SEK;
  }

  // ---------- Reden ----------
  private sagt(text: string, von = this.z.gespraech!.partner, schluss = false) {
    const g = this.z.gespraech!, dauer = Math.round((1.5 + sprechform(text).length * 0.075) * SEK), ab = Math.max(this.k.z.takt, g.zuletzt);
    g.worte.push({ nr: ++this.z.nr, wer: 'partner', name: von.name, text, sprich: sprechform(text), stimme: von.stimme } satisfies FunkWort); g.zuletzt = ab + dauer; g.erinnert = false; if (schluss) g.schluss = g.zuletzt + 2 * SEK;
  }
  private ende(text: string) { this.sagt(text, undefined, true); }
  private meldeSich() {
    const { partner: p } = this.z.gespraech!, h = Math.floor(this.k.zeit / 3600) % 24, gruss = h < 10 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
    return p.art === 'zug' ? `${this.z.rang[p.id] ? 'Rangierfahrt' : 'Zug'} ${p.id}, Triebfahrzeugführer ${p.person}. ${gruss}.` : p.art === 'stelle' ? `Fahrdienstleiter ${p.name.slice(4)}, ${p.person}. ${gruss}.` : `${p.name}, ${p.person}. ${gruss}.`;
  }
  /** Was der Fahrdienstleiter gesagt oder getippt hat. */
  sage(roh: string) {
    const g = this.z.gespraech, t = roh.trim().slice(0, 300); if (!g || g.phase !== 'spricht' || !t) return;
    g.worte.push({ nr: ++this.z.nr, wer: 'fdl', name: 'Fdl', text: schreibweise(t) }); g.schluss = 0; g.zuletzt = this.k.z.takt; if (g.worte.length > 60) g.worte.shift();
    const h = hoere(t); if (!h.text) return;
    if (g.partner.art === 'notruf' || g.partner.art === 'gruppe') { this.anAlle(h); return; }
    if (/wiederhol|nochmal|noch (ein)?mal|wie bitte|nicht verstanden/.test(h.text) && !g.frage) { const l = g.worte.filter(w => w.wer === 'partner').at(-1); if (l) this.sagt(l.text); else this.sagt(this.meldeSich()); return; }
    // Der Anrufer trägt sein Anliegen vor, sobald sich der Fahrdienstleiter gemeldet hat.
    if (g.richtung === 'an' && g.anliegen && !g.worte.some(w => w.wer === 'partner')) { this.trageVor(); return; }
    if (g.frage && NEIN.test(h.text)) { g.frage = null; if (!h.gleise.length && !RANGIER.test(h.text)) { this.sagt('Verstanden, der Auftrag gilt nicht. Bitte nennen Sie ihn noch einmal.'); return; } }
    else if (g.frage && (JA.test(h.text) || (ENDE.test(h.text) && !h.gleise.length))) { const f = g.frage; this.gilt(); this.ende(f.typ === 'rangieren' ? `Verstanden. ${this.startHinweis(f.auftrag)} Ende.` : 'Verstanden. Ende.'); return; }
    if (g.partner.art === 'zug') this.anZug(h); else if (g.partner.art === 'stelle') this.anStelle(h);
    else if (!g.anliegen) this.anInstandhaltung(h);
    else if (JA.test(h.text) || ENDE.test(h.text) || /verstanden|gut|alles klar|mache ich|notiert/.test(h.text)) this.ende('Danke, auf Wiederhören.'); else this.sagt('Haben Sie die Meldung verstanden?');
  }

  private trageVor() {
    const g = this.z.gespraech!, a = g.anliegen!, nr = g.partner.id, ich = `${this.z.rang[nr] ? 'Rangierfahrt' : 'Zug'} ${nr}, Triebfahrzeugführer ${g.partner.person}`, x = this.zug(nr), r = this.z.rang[nr];
    if (a.typ === 'meldung') { this.sagt(`Hier ${g.partner.name}, ${g.partner.person}. ${a.text}`); return; }
    if (a.typ === 'erlaubnis') { this.sagt(`Hier Fahrdienstleiter ${g.partner.name.slice(4)}. Ich bitte um die Erlaubnis für Zug ${a.zug}.`); return; }
    if (!x) { this.ende('Hat sich erledigt. Ende.'); return; }
    if (a.typ === 'halt') {
      const s = this.vorHalt(x); if (!s) { this.ende(`Hier ${ich}. Das Signal ist inzwischen in Fahrtstellung, hat sich erledigt. Ende.`); return; }
      const m = Math.max(1, Math.round((this.k.z.takt - (this.z.steht[nr] ?? this.k.z.takt)) / SEK / 60)); this.sagt(`Hier ${ich}. Ich stehe seit ${m === 1 ? 'einer Minute' : `${m} Minuten`} vor dem Halt zeigenden Signal ${this.signalName(s)}. Was ist der Grund?`);
    } else if (a.typ === 'gleis') this.sagt(`Hier ${ich}. Ich stehe in ${this.bahnhof(this.gleis(a.ist)?.bahnhof)} in Gleis ${this.nummer(a.ist)}, geplant war Gleis ${this.nummer(a.soll)}. Ist das richtig?`);
    else if (a.typ === 'tafel' && r) this.sagt(`Hier Rangierfahrt ${nr}. Ich stehe an der Rangierhalttafel, die Weichen sind geräumt. Ich bitte um Zustimmung zur Fahrt nach Gleis ${this.nummer(r.ziel)}.`);
    else if (a.typ === 'weiche') this.sagt(`Hier Rangierfahrt ${nr}. Ich komme nicht weiter, der Fahrweg vor mir ist nicht richtig eingestellt.`);
    else if (a.typ === 'fertig' && r) { const ist = x.spur.at(-1)!; this.sagt(ist === r.ziel ? `Hier Rangierfahrt ${nr}. Ich stehe grenzzeichenfrei in Gleis ${this.nummer(ist)}. Rangieren beendet.` : `Hier Rangierfahrt ${nr}. Ich stehe in Gleis ${this.nummer(ist)}, nicht in Gleis ${this.nummer(r.ziel)}. Rangieren beendet.`); }
    else this.ende('Hat sich erledigt. Ende.');
  }

  private anZug(h: Gehoert) {
    const g = this.z.gespraech!, nr = g.partner.id, x = this.zug(nr), r = this.z.rang[nr], t = h.text, a = g.anliegen;
    const anrede = /^(?:\w+ ){0,2}zug (\d+)/.exec(t)?.[1]; if (anrede && anrede !== nr && this.erreichbar().includes(anrede)) { this.sagt(`Hier ist Zug ${nr}, nicht Zug ${anrede}.`); return; }
    if (nothalt(t)) { if (x) x.wartet = 'nothalt'; this.sagt(`Zug ${nr} hält sofort an.`); return; }
    if (x?.wartet === 'nothalt' && /weiter ?fahr|fortsetz|fahren sie|aufgehoben|freigegeben/.test(t)) { delete x.wartet; if (r?.phase === 'kehrt') x.wartet = 'zustimmung'; this.ende(`Ich wiederhole: Zug ${nr} darf die Fahrt fortsetzen. Ende.`); return; }
    if (r && (RANGIER.test(t) || h.gleise.length || /zustimm|stimmung|fahrweg|fahren sie|dürfen|kommen sie|abbrechen|beendet|verstanden/.test(t))) { this.anRangierfahrt(h, x!, r); return; }
    if (RANGIER.test(t)) { this.rangierauftrag(h, x); return; }
    if (/vorbei|ersatzsignal|befehl/.test(t)) {
      const s = x && this.vorHalt(x); if (!s) { this.sagt('Ich stehe nicht vor einem Halt zeigenden Signal.'); return; }
      g.frage = { typ: 'vorbeifahrt', signal: s }; this.sagt(`Ich wiederhole den Befehl: Zug ${nr} darf am Halt zeigenden Signal ${this.signalName(s)} vorbeifahren, im anschließenden Weichenbereich höchstens 40 Kilometer pro Stunde. Ist das richtig?`); return;
    }
    if (h.gleise.length) { this.gleiswechsel(h, x); return; }
    if (/gleis ?wechsel|gleisänderung|anderes gleis/.test(t)) { this.sagt('In welches Gleis soll ich fahren?'); return; }
    if (a?.typ === 'gleis' && JA.test(t)) { this.ende('Verstanden, danke. Ende.'); return; }
    const s = x && this.vorHalt(x), grund = /kreuz|überhol|gegenzug|warten|geduld|dauert|verzöger|störung|gestört|gesperrt|sperrung|besetzt|belegt|block|bahnübergang|bauarbeit|moment|gleich|minuten|folge/.test(t);
    if (grund && !/\b(wie|wo|wann)\b/.test(t)) {
      this.z.naechster[nr] = this.k.z.takt + ((h.minuten ?? 7) + 3) * 60 * SEK;
      const anderer = findeZug(h.zahlen, this.k.paket.fahrplan.map(p => p.nr).filter(q => q !== nr));
      const was = /kreuz|gegenzug/.test(t) ? `Ich warte die Kreuzung${anderer ? ` mit Zug ${anderer}` : ''} ab` : /überhol/.test(t) ? `Ich warte die Überholung${anderer ? ` durch Zug ${anderer}` : ''} ab` : /bahnübergang/.test(t) ? 'Störung am Bahnübergang, ich warte' : /störung|gestört/.test(t) ? 'Es liegt eine Störung vor, ich warte' : /bauarbeit|gesperrt|sperrung/.test(t) ? 'Das Gleis ist gesperrt, ich warte' : /besetzt|belegt|block|folge/.test(t) ? 'Der Abschnitt ist noch besetzt, ich warte' : 'Ich warte auf die Fahrtstellung';
      this.ende(`Verstanden. ${was}${h.minuten ? `, voraussichtlich ${h.minuten === 1 ? 'eine Minute' : `${h.minuten} Minuten`}` : ''}. Ende.`); return;
    }
    if (/verspät|pünktlich/.test(t)) { const p = this.plan(nr), v = Math.round((p ? zuglage(this.k, p)[1] : 0) / 60); this.sagt(v > 0 ? `Zug ${nr} hat ${v === 1 ? 'eine Minute' : `${v} Minuten`} Verspätung.` : `Zug ${nr} ist pünktlich.`); return; }
    if (/abfahrbereit|fahrbereit|bereit/.test(t)) { this.sagt(x?.steht ? `Zug ${nr} hat noch Fahrgastwechsel oder wartet die Abfahrzeit ab.` : x && x.v > 0 ? 'Ich bin bereits in Fahrt.' : `Ja, Zug ${nr} ist fahrbereit.`); return; }
    if (/\bwo\b|standort|wie weit|position/.test(t)) { this.sagt(`Zug ${nr} ${x && x.v > 0 ? 'fährt' : 'steht'}: ${this.ortVon(nr)}.`); return; }
    if (/signal|stellung|fahrt\b|fahren|losfahren|abfahr|weiter/.test(t)) {
      if (s) { this.sagt(`Signal ${this.signalName(s)} zeigt noch Halt. Ich fahre, sobald es in Fahrtstellung kommt.`); return; }
      this.ende(x && x.v === 0 && x.steht ? 'Verstanden. Ich fahre nach Plan ab. Ende.' : 'Verstanden. Ich setze die Fahrt fort. Ende.'); return;
    }
    if (ENDE.test(t) || /verstanden|alles klar|erledigt/.test(t)) { this.ende('Verstanden. Ende.'); return; }
    if (GRUSS.test(t) || /^(\w+ )?zug \d+$/.test(t)) { this.sagt(g.worte.filter(w => w.wer === 'partner').length > 1 ? 'Ich höre.' : `Hier Zug ${nr}, ich höre.`); return; }
    this.sagt('Das habe ich nicht verstanden. Bitte wiederholen Sie.');
  }

  private gleiswechsel(h: Gehoert, x?: ZugZustand) {
    const g = this.z.gespraech!, nr = g.partner.id, p = this.plan(nr), neu = h.gleise.find(q => q.rolle === 'nach') ?? h.gleise.find(q => q.rolle === '') ?? h.gleise[0]!;
    if (g.anliegen?.typ === 'gleis' && this.nummer(g.anliegen.ist) === neu.nr) { this.ende(`Verstanden, es bleibt bei Gleis ${neu.nr}. Ende.`); return; }
    // „Hier Fahrdienstleiter Rottenburg“ nennt den Sprecher, nicht das Ziel. Ein Ort nach „in“ geht vor.
    const heisst = (b: { name: string }, w: string) => w === b.name.toLowerCase() || (b.name === 'Rottenburg' && /^rot+h?en?b[uo]rg/.test(w)) || (b.name === 'Eyach' && /^e[iy]ach?$/.test(w)) || (w.length > 6 && w.slice(0, 5) === b.name.toLowerCase().slice(0, 5));
    const orte = h.worte.flatMap((w, i) => { const b = this.k.paket.bahnhoefe?.find(q => heisst(q, w)), v = h.worte[i - 1] ?? ''; return b && !/^(hier|fahrdienst\w*|fdl|leiter|stellwerk)$/.test(v) ? [{ b, in: v === 'in' }] : []; }), bf = (orte.find(o => o.in) ?? orte[0])?.b;
    const halte = p ? this.halte(p) : [], ab = x ? x.haltNr ?? 0 : 0;
    let i = halte.findIndex((q, j) => j >= ab && !!this.gleis(q.gleis) && (!bf || this.gleis(q.gleis)?.bahnhof === bf.id)); const bahnhof = bf?.id ?? (i >= 0 ? this.gleis(halte[i]!.gleis)?.bahnhof : undefined), ziel = this.gleisIn(neu.nr, bahnhof);
    if (!ziel) { this.sagt(`Gleis ${neu.nr} gibt es in ${this.bahnhof(bahnhof)} nicht. Bitte prüfen Sie das.`); return; }
    if (x?.spur.includes(ziel.id)) { this.sagt(`Ich stehe bereits in ${this.bahnhof(bahnhof)} in Gleis ${neu.nr}.`); return; }
    if (x && i === ab && this.gleis(x.spur.at(-1))?.bahnhof === bahnhof) { this.sagt(`Ich stehe schon in Gleis ${this.nummer(x.spur.at(-1)!)}. Dann müssten wir rangieren.`); return; }
    g.frage = { typ: 'gleis', halt: i, gleis: ziel.id };
    const ohne = i >= 0 && !ziel.bahnsteig && p?.gattung !== 'G' ? ' Achtung, dort ist kein Bahnsteig.' : '';
    this.sagt(`Ich wiederhole: Zug ${nr} fährt in ${this.bahnhof(bahnhof)} nach Gleis ${neu.nr}${i >= 0 && halte[i]!.gleis !== ziel.id ? ` statt Gleis ${this.nummer(halte[i]!.gleis)}` : ''}${i < 0 ? ', ohne Halt' : ''}.${ohne} Ist das richtig?`);
  }

  // ---------- Rangieren ----------
  private wegVon(gleis: string) {
    const f = this.k.paket.fahrstrassen.filter(q => q.art === 'rangier' && this.k.paket.signale.some(s => s.id === q.start && s.abschnitt === gleis)).sort((a, b) => Number(this.k.z.signale[b.start]!.begriff === 'Sh1') - Number(this.k.z.signale[a.start]!.begriff === 'Sh1'));
    for (const q of f) { const tafel = this.k.paket.halttafeln.find(h => h.id === q.ziel); if (tafel) return { start: q.start, tafel }; } return null;
  }
  private rangierauftrag(h: Gehoert, x?: ZugZustand) {
    const g = this.z.gespraech!, nr = g.partner.id, hier = this.gleis(x?.spur.at(-1)); const neu = h.gleise.find(q => q.rolle === 'nach' && !/tafel/.test(q.nr)) ?? h.gleise.findLast(q => q.rolle !== 'von' && q.rolle !== 'statt');
    if (!x || !hier || x.v > 0 || x.spur.length > 1) { this.sagt(`Zug ${nr} steht noch nicht grenzzeichenfrei in einem Gleis. So kann ich nicht rangieren.`); return; }
    const von = h.gleise.find(q => q.rolle === 'von'); if (von && von.nr !== this.nummer(hier.id) && von.nr !== hier.id) { this.sagt(`Ich stehe in Gleis ${this.nummer(hier.id)}, nicht in Gleis ${von.nr}. Bitte nennen Sie den Auftrag noch einmal.`); return; }
    if (!neu) { this.sagt('Zum Rangieren verstanden. Von welchem Gleis nach welchem Gleis soll ich fahren?'); return; }
    const ziel = this.gleisIn(neu.nr, hier.bahnhof), weg = this.wegVon(hier.id);
    if (!ziel || ziel === hier) { this.sagt(ziel ? `In Gleis ${neu.nr} stehe ich schon.` : `Gleis ${neu.nr} gibt es hier nicht. Bitte prüfen Sie das.`); return; }
    if (!weg) { this.sagt('Von hier gibt es keine Rangierfahrstraße. Das geht nicht.'); return; }
    if (Math.min(ziel.laenge, this.k.paket.abschnitte.find(a => a.id === weg.tafel.abschnitt)!.laenge) - 12 < x.laenge) { this.sagt(`Mein Zug ist mit ${x.laenge} Metern dafür zu lang.`); return; }
    g.frage = { typ: 'rangieren', auftrag: { von: hier.id, ziel: ziel.id, start: weg.start, tafel: weg.tafel.id, phase: 'hin', richtung: x.richtung, vmax: x.vmax } };
    this.sagt(`Ich wiederhole: Ich rangiere von Gleis ${this.nummer(hier.id)} bis zur Rangierhalttafel und danach nach Gleis ${neu.nr}. Ist das richtig?`);
  }
  private startHinweis(r: Rangierauftrag) { return this.k.z.signale[r.start]!.begriff === 'Sh1' ? 'Ich fahre.' : `Ich warte auf Signal ${this.signalName(r.start)}.`; }
  private anRangierfahrt(h: Gehoert, x: ZugZustand, r: Rangierauftrag) {
    const t = h.text, nr = x.nr, neu = h.gleise.find(q => q.rolle === 'nach') ?? h.gleise.findLast(q => q.rolle !== 'von' && q.rolle !== 'statt');
    if (r.phase === 'fertig') { this.ende('Danke. Ende.'); this.rangierEnde(x, r); return; }
    if (r.phase !== 'kehrt') { if (/abbrechen/.test(t) && r.phase === 'hin' && x.spur.length === 1 && x.spur[0] === r.von && x.v === 0) { this.rangierEnde(x, r); this.ende('Verstanden, Rangieren ist abgebrochen. Ende.'); return; } this.sagt(r.phase === 'hin' && x.v === 0 ? this.startHinweis(r) : 'Ich bin noch in Fahrt und melde mich.'); return; }
    if (neu) { const z = this.gleisIn(neu.nr, this.gleis(r.von)?.bahnhof); if (!z) { this.sagt(`Gleis ${neu.nr} gibt es hier nicht. Bitte prüfen Sie das.`); return; } r.ziel = z.id; }
    if (/warten|moment|noch nicht|gleich/.test(t)) { this.z.naechster[nr] = this.k.z.takt + ((h.minuten ?? 3) + 2) * 60 * SEK; this.ende('Verstanden, ich warte auf Ihre Zustimmung. Ende.'); return; }
    if (neu || JA.test(t) || /zustimm|stimmung|fahrweg|fahren|dürfen|kommen/.test(t)) {
      if (x.wartet === 'nothalt') { this.sagt('Der Nothaltauftrag ist noch nicht aufgehoben.'); return; }
      this.kehre(x); delete x.wartet; r.phase = 'rueck'; delete this.z.steht[nr]; this.ende(`Ich wiederhole: Zustimmung zur Fahrt nach Gleis ${this.nummer(r.ziel)}. Ich fahre. Ende.`); return;
    }
    this.sagt(`Ich warte auf die Zustimmung zur Fahrt nach Gleis ${this.nummer(r.ziel)}.`);
  }
  /** Der Zug wechselt den Führerstand: Spitze und Schluss tauschen. */
  private kehre(x: ZugZustand) {
    const l = (id: string) => (this.k.paket.abschnitte.find(a => a.id === id) ?? this.k.paket.weichen.find(w => w.id === id))!.laenge;
    const schluss = x.spur.slice(0, -1).reduce((s, id) => s + l(id), 0) + x.pos - x.laenge; x.spur.reverse(); x.pos = l(x.spur.at(-1)!) - Math.max(0, schluss); x.richtung = x.richtung === 'ost' ? 'west' : 'ost';
  }
  private rangierEnde(x: ZugZustand, r: Rangierauftrag) {
    if (x.richtung !== r.richtung) this.kehre(x); x.art = 'zug'; x.vmax = r.vmax; x.vzul = 40; delete x.wartet; const g = x.spur.at(-1)!; delete this.z.rang[x.nr]; delete this.z.steht[x.nr];
    const p = this.plan(x.nr), i = x.haltNr ?? 0; if (p && this.halte(p)[i] && this.gleis(this.halte(p)[i]!.gleis)?.bahnhof === this.gleis(g)?.bahnhof) { ((this.k.z.umleitung ??= {})[x.nr] ??= {})[i] = g; x.haltIn = g; }
    this.k.meldung('betrieb', `Rangierfahrt ${x.nr} beendet, steht in ${g}`);
  }

  /** Der wiederholte Auftrag wird ausgeführt. */
  private gilt() {
    const g = this.z.gespraech!, f = g.frage!, nr = g.partner.id, x = this.zug(nr); g.frage = null;
    if (f.typ === 'gleis') { if (f.halt >= 0) { ((this.k.z.umleitung ??= {})[nr] ??= {})[f.halt] = f.gleis; if (x && (x.haltNr ?? 0) === f.halt && x.haltIn) x.haltIn = f.gleis; } this.k.meldung('betrieb', `Zug ${nr} ist über die Fahrt nach ${f.gleis} verständigt`); return; }
    if (!x) return;
    if (f.typ === 'vorbeifahrt') { x.vorbei = f.signal; this.k.meldung('betrieb', `Zug ${nr} hat Befehl zur Vorbeifahrt an ${this.signalName(f.signal)}`); return; }
    const r = f.auftrag; if (x.v > 0 || x.spur.length > 1 || x.spur[0] !== r.von) return;
    this.z.rang[nr] = r; x.art = 'rangier'; x.vmax = x.vzul = 25; x.haltIn = null; x.steht = false; const ost: Richtung = this.tafel(r).richtung; if (x.richtung !== ost) this.kehre(x); delete this.z.steht[nr];
  }
  private tafel(r: Rangierauftrag): HalttafelDaten { return this.k.paket.halttafeln.find(h => h.id === r.tafel)!; }

  // ---------- Nachbarstellwerke ----------
  private anStelle(h: Gehoert) {
    const g = this.z.gespraech!, s = this.k.paket.strecken.find(q => q.id === g.partner.id)!, t = h.text, a = g.anliegen, zs = this.k.z.strecken[s.id]!, name = s.nachbar;
    const kommend = this.k.paket.fahrplan.filter(p => p.von === s.id && this.k.z.offen.includes(p.nr)), alle = this.k.paket.fahrplan.filter(p => p.von === s.id || p.nach === s.id).map(p => p.nr), nr = findeZug(h.zahlen, alle) ?? (a?.typ === 'erlaubnis' ? a.zug : null);
    if (nothalt(t)) { (this.k.z.zurueck ??= []).push(...kommend.map(p => p.nr).filter(q => !this.k.z.zurueck!.includes(q))); this.ende(`Verstanden, ich lasse keinen Zug mehr nach ${this.ort} ab. Ende.`); return; }
    if (/zurück ?halten|halten sie|nicht ablassen|nicht schicken|behalten/.test(t) || (a?.typ === 'erlaubnis' && NEIN.test(t))) {
      const z = nr ?? kommend[0]?.nr; if (!z || !kommend.some(p => p.nr === z)) { this.sagt('Welchen Zug soll ich zurückhalten?'); return; }
      if (!this.k.z.zurueck?.includes(z)) (this.k.z.zurueck ??= []).push(z); this.ende(`Ich wiederhole: Zug ${z} wird in ${name} zurückgehalten. Ende.`); return;
    }
    const gehalten = this.k.z.zurueck ?? [];
    if (/kann kommen|darf kommen|ablassen|schicken|aufgehoben|wieder fahren/.test(t) && (nr || gehalten.length)) { const z = nr ?? gehalten[0]!; this.k.z.zurueck = nr ? gehalten.filter(q => q !== nr) : []; this.ende(`Ich wiederhole: Zug ${z} kann kommen. Ende.`); return; }
    if (a?.typ === 'erlaubnis' && !/\bwann|\bwo\b/.test(t) && (JA.test(t) || /erlaubnis|bekommen|kommt/.test(t))) { this.ende(zs.erlaubnis === 'nachbar' ? 'Danke, die Erlaubnis ist da. Ende.' : 'Danke, ich warte auf die Erlaubnisabgabe. Ende.'); return; }
    if (/erlaubnis|angenommen|annehmen|nehmen sie/.test(t)) {
      const z = nr ? `Zug ${nr}` : 'Ihr Zug'; if (zs.erlaubnis === 'eigen') { this.sagt(`${z} ja. Die Erlaubnis liegt schon bei Ihnen.`); return; }
      const bald = kommend.find(p => p.einbruch - this.k.zeit < 300); if (this.k.belegt(s.abschnitt) || bald) { this.sagt(`Nein, warten. ${bald ? `Erst kommt noch Zug ${bald.nr}.` : 'Die Strecke ist noch besetzt.'}`); return; }
      zs.erlaubnis = 'eigen'; this.k.meldung('betrieb', `Erlaubnis von ${name} erhalten`); this.sagt(`${z} ja. Die Erlaubnis haben Sie.`); return;
    }
    if (/verspät|wann|wo bleibt|wo ist|kommt|nächste/.test(t)) {
      const p = kommend.find(q => q.nr === nr) ?? (nr ? null : kommend[0]); if (!p) { this.sagt(nr ? `Zug ${nr} ist bei mir nicht mehr offen.` : 'Im Moment habe ich keinen Zug für Sie.'); return; }
      this.sagt(gehalten.includes(p.nr) ? `Zug ${p.nr} halte ich auf Ihren Wunsch zurück.` : p.einbruch <= this.k.zeit ? `Zug ${p.nr} steht bereit, mir fehlt die Erlaubnis.` : `Zug ${p.nr} fährt bei mir voraussichtlich um ${this.uhr(p.einbruch)} ab.`); return;
    }
    if (ENDE.test(t) || /verstanden|alles klar/.test(t)) { this.ende('Alles klar, auf Wiederhören.'); return; }
    this.sagt(GRUSS.test(t) ? 'Was gibt es?' : 'Das habe ich nicht verstanden. Bitte wiederholen Sie.');
  }

  // ---------- Störungen und Bauarbeiten ----------
  private stoerungen() { const l = zeigeEreignisse(this.k).liste; return l.filter(e => e.rufen).map(e => ({ nr: e.nr, ort: e.titel.replace(/^[^:]+: /, '') })); }
  private anInstandhaltung(h: Gehoert) {
    const l = this.stoerungen(), e = l.length > 1 ? l.find(q => { const o = hoere(q.ort); return o.worte.some(w => w.length > 4 && h.worte.includes(w)) && (!h.zahlen.length || o.zahlen.some(z => h.zahlen.includes(z))); }) : l[0];
    if (ENDE.test(h.text) && !/stör|gestört/.test(h.text)) { this.ende('Alles klar, auf Wiederhören.'); return; }
    if (!l.length) { this.sagt('Mir liegt keine offene Störung vor, für die ein Entstörer gebraucht wird.'); return; }
    if (!e) { this.sagt(`Welche Störung meinen Sie: ${l.map(q => q.ort).join(' oder ')}?`); return; }
    if (!/stör|gestört|entstörer|weiche|signal|übergang|schick|brauch/.test(h.text)) { this.sagt('Was für eine Störung haben Sie?'); return; }
    rufeEntstoerer(this.k, e.nr); this.ende(`Ich wiederhole: Störung an ${e.ort}. Ein Entstörer macht sich auf den Weg. Ende.`);
  }
  /** Bautrupp und Entstörer melden sich selbst, wenn sie eine Sperrung brauchen oder fertig sind. */
  private beobachteArbeiten() {
    const s = this.k.z.ereignisse; if (!s?.an) return; const anzeige = zeigeEreignisse(this.k).liste;
    for (const e of s.liste) {
      const a = anzeige.find(q => q.nr === e.nr)!, ort = a.titel.replace(/^[^:]+: /, ''), bau = e.art === 'bauarbeiten', min = Math.max(1, Math.round(e.rest / SEK / 60));
      const text = e.phase === 'sperren' && a.befehl ? `${bau ? 'Wir wollen mit den Arbeiten beginnen' : 'Ich bin vor Ort'}. Bitte sperren Sie ${ort}, voraussichtlich ${min === 1 ? 'eine Minute' : `${min} Minuten`}.` : e.phase === 'fertig' && a.befehl ? `Die Arbeiten sind beendet: ${ort}. Die Sperrung kann aufgehoben werden.` : '';
      if (text && this.einmal(`a${e.nr}-${e.phase}`)) { this.z.anrufe = this.z.anrufe.filter(q => q.partner.id !== `arbeit${e.nr}`); this.melde({ id: `arbeit${e.nr}`, name: bau ? 'Bauleitung' : 'Entstörer', text }); }
    }
    this.z.anrufe = this.z.anrufe.filter(a => !a.partner.id.startsWith('arbeit') || s.liste.some(e => `arbeit${e.nr}` === a.partner.id));
  }

  // ---------- Gruppenruf und Notruf ----------
  private anAlle(h: Gehoert) {
    const zuege = this.k.z.zuege, g = this.z.gespraech!;
    if (nothalt(h.text)) { for (const x of zuege) x.wartet = 'nothalt'; this.k.meldung('betrieb', 'Nothaltauftrag an alle Fahrten gegeben'); g.schluss = this.k.z.takt + 3 * SEK; return; }
    if (/weiter ?fahr|fortsetz|aufgehoben|wieder fahren/.test(h.text)) { for (const x of zuege) if (x.wartet === 'nothalt') { delete x.wartet; if (this.z.rang[x.nr]?.phase === 'kehrt') x.wartet = 'zustimmung'; } }
    else if (g.partner.art === 'notruf') return;
    if (!zuege.length) { g.schluss = this.k.z.takt + 3 * SEK; return; }
    for (const x of zuege.slice(0, 4)) this.sagt(`Zug ${x.nr}, verstanden.`, this.partnerZug(x.nr)); g.schluss = g.zuletzt + 5 * SEK;
  }

  // ---------- Zeitlauf ----------
  takt() {
    const z = this.z, jetzt = this.k.z.takt, g = z.gespraech;
    if (g) {
      if (g.phase === 'ruft' && jetzt - g.seit >= (2 + streu(g.partner.id) % 4) * SEK) { g.phase = 'spricht'; this.sagt(this.meldeSich()); }
      else if (g.schluss && jetzt >= g.schluss) this.auflegen();
      else if (g.phase === 'spricht' && g.richtung === 'an' && !g.worte.length && jetzt - g.seit >= 6 * SEK) this.trageVor();
      else if (g.frage && !g.erinnert && jetzt - g.zuletzt > 15 * SEK) { this.sagt('Habe ich das richtig wiederholt?'); g.erinnert = true; }
    }
    if (jetzt % SEK) return; if (z.gespraech?.phase === 'spricht' && z.verlauf.length) z.verlauf.at(-1)!.dauer = Math.round((jetzt - z.gespraech.seit) / SEK);
    for (const a of [...z.anrufe]) if (jetzt - a.seit > 60 * SEK && !g) { z.anrufe = z.anrufe.filter(x => x !== a); this.verlauf(a.partner, 'verpasst'); z.naechster[a.partner.id] = jetzt + 60 * SEK; if (a.anliegen.typ === 'meldung') this.k.meldung('betrieb', `${a.partner.name}: ${a.anliegen.text}`); }
    this.beobachteArbeiten();
    for (const x of this.k.z.zuege) { const alt = z.nummern[x.tf ?? x.nr]; z.nummern[x.tf ?? x.nr] = x.nr; if (alt && alt !== x.nr) this.umbenannt(alt, x.nr); }
    for (const x of this.k.z.zuege) this.beobachte(x, jetzt);
    for (const s of this.nachbarn()) if (this.k.z.strecken[s.id]!.erlaubnis === 'eigen') for (const p of this.k.paket.fahrplan) if (p.von === s.id && this.k.z.offen.includes(p.nr) && !this.k.z.zurueck?.includes(p.nr) && p.einbruch - this.k.zeit <= 60 && this.einmal(`e${p.nr}`)) this.rufe(this.partnerStelle(s), { typ: 'erlaubnis', zug: p.nr });
    const da = new Set(this.k.z.zuege.map(x => x.nr)); z.anrufe = z.anrufe.filter(a => a.partner.art !== 'zug' || da.has(a.partner.id));
    const tf = new Set(this.k.z.zuege.map(x => x.tf ?? x.nr)); for (const k of Object.keys(z.nummern)) if (!tf.has(k)) delete z.nummern[k];
    for (const m of [z.steht, z.naechster, z.rang]) for (const nr of Object.keys(m)) if (!da.has(nr) && /^\d/.test(nr) && !this.nachbarn().some(s => s.id === nr)) delete m[nr];
  }
  /** Nach dem Wenden hat der Zug eine neue Nummer. Laufende Gespräche und Rufe bleiben bei ihm. */
  private umbenannt(alt: string, neu: string) { for (const q of [this.z.gespraech, ...this.z.anrufe]) if (q?.partner.art === 'zug' && q.partner.id === alt) q.partner = this.partnerZug(neu); for (const m of [this.z.steht, this.z.naechster]) if (m[alt] !== undefined) { m[neu] = m[alt]!; delete m[alt]; } }
  private einmal(was: string) { if (this.z.gemeldet.includes(was)) return false; this.z.gemeldet.push(was); if (this.z.gemeldet.length > 200) this.z.gemeldet.shift(); return true; }
  private darf(nr: string, jetzt: number) { return jetzt >= (this.z.naechster[nr] ?? 0) && this.z.gespraech?.partner.id !== nr; }
  private beobachte(x: ZugZustand, jetzt: number) {
    const z = this.z, nr = x.nr, r = z.rang[nr], p = this.plan(nr), ich = this.partnerZug(nr), letzte = x.spur.at(-1)!;
    if (x.steht && p) { const i = x.haltNr ?? 0, h = this.halte(p)[i]; if (h) { const soll = this.k.z.umleitung?.[nr]?.[i] ?? h.gleis; if (soll !== letzte && this.gleis(letzte) && this.gleis(soll) && this.einmal(`g${nr}-${i}`)) this.rufe(ich, { typ: 'gleis', ist: letzte, soll }); } }
    if (x.v > 0) { delete z.steht[nr]; if (!r) delete z.naechster[nr]; return; }
    z.steht[nr] ??= jetzt;
    if (r && x.v === 0) {
      const tafel = this.tafel(r);
      if (r.phase === 'hin' && letzte === tafel.abschnitt && x.spur.length === 1) { r.phase = 'kehrt'; x.wartet ??= 'zustimmung'; }
      else if (r.phase === 'rueck' && x.spur.length === 1 && this.gleis(letzte)) { r.phase = 'fertig'; x.wartet ??= 'fertig'; z.naechster[nr] = 0; r.seit = jetzt; }
      if (r.phase === 'kehrt' && this.darf(nr, jetzt) && jetzt - z.steht[nr]! > 5 * SEK) { this.rufe(ich, { typ: 'tafel' }); return; }
      if (r.phase === 'fertig') { if (this.einmal(`r${nr}-${r.seit}`)) this.rufe(ich, { typ: 'fertig' }); else if (jetzt - r.seit! > 120 * SEK && z.gespraech?.partner.id !== nr) { z.anrufe = z.anrufe.filter(a => a.partner.id !== nr); this.rangierEnde(x, r); } return; }
      if (r.phase === 'rueck' && !x.wartet && jetzt - z.steht[nr]! > 45 * SEK && this.darf(nr, jetzt)) { this.rufe(ich, { typ: 'weiche' }); return; }
    }
    // Spätestens fünf Minuten nach dem Halt fragt der Triebfahrzeugführer nach.
    if (this.vorHalt(x)) { if (jetzt - z.steht[nr]! >= (120 + streu(nr) % 180) * SEK && this.darf(nr, jetzt)) this.rufe(ich, { typ: 'halt' }); } else if (!x.steht && !x.wartet) z.anrufe = z.anrufe.filter(a => a.partner.id !== nr || a.anliegen.typ !== 'halt');
  }

  // ---------- Anzeige ----------
  /** Fertige Sätze für den Fall ohne Mikrofon, passend zum Gespräch. */
  vorschlaege(): string[] {
    const g = this.z.gespraech; if (!g || g.phase !== 'spricht') return []; const a = g.anliegen, nr = g.partner.id, x = this.zug(nr), hier = `Hier Fahrdienstleiter ${this.ort}.`;
    if (g.partner.art === 'notruf') return ['Betriebsgefahr, alle Fahrten sofort anhalten!']; if (g.partner.art === 'gruppe') return ['Nothaltauftrag ist aufgehoben, Fahrt fortsetzen.', 'Betriebsgefahr, alle Fahrten sofort anhalten!'];
    if (g.frage) return ['Ja, das ist richtig.', 'Nein, das ist falsch.'];
    if (g.richtung === 'an' && !g.worte.length) return [`Fahrdienstleiter ${this.ort}.`];
    if (g.partner.art === 'extern') return g.anliegen ? ['Verstanden, danke.'] : [...this.stoerungen().map(s => `Störung an ${s.ort}, bitte einen Entstörer schicken.`), 'Danke, Ende.'];
    if (g.partner.art === 'stelle') { const s = this.nachbarn().find(q => q.id === nr)!, kommt = this.k.paket.fahrplan.find(p => p.von === nr && this.k.z.offen.includes(p.nr)), geht = this.k.z.zuege.find(q => this.plan(q.nr)?.nach === s.id); return [...(a?.typ === 'erlaubnis' ? ['Ja, Sie bekommen die Erlaubnis.'] : []), ...(geht ? [`Wird Zug ${geht.nr} angenommen?`] : []), ...(kommt ? [`Wann kommt Zug ${kommt.nr}?`, this.k.z.zurueck?.includes(kommt.nr) ? `Zug ${kommt.nr} kann kommen.` : `Bitte Zug ${kommt.nr} zurückhalten.`] : []), 'Danke, Ende.']; }
    const r = this.z.rang[nr]; if (x?.wartet === 'nothalt') return ['Sie dürfen die Fahrt fortsetzen.'];
    if (r) return r.phase === 'kehrt' ? [`Fahrweg nach Gleis ${this.nummer(r.ziel)} ist eingestellt, Zustimmung zur Fahrt.`, 'Bitte noch warten.'] : ['Verstanden, Ende.'];
    const l: string[] = [], steht = this.gleis(x?.spur.at(-1)), p = this.plan(nr);
    if (a?.typ === 'gleis') l.push('Ja, das ist richtig.');
    if (x && this.vorHalt(x)) l.push('Sie warten auf eine Kreuzung, noch 5 Minuten.', 'Der Abschnitt ist noch besetzt, es geht gleich weiter.', `Sie dürfen am Halt zeigenden Signal ${this.signalName(this.vorHalt(x)!)} vorbeifahren.`);
    if (x && steht && x.v === 0 && this.wegVon(steht.id)) for (const q of this.k.paket.abschnitte) if (this.gleis(q.id) && q.bahnhof === steht.bahnhof && q !== steht) l.push(`Sie rangieren von Gleis ${this.nummer(steht.id)} über die Rangierhalttafel nach Gleis ${this.nummer(q.id)}.`);
    const i = x?.haltNr ?? 0, n = p && this.halte(p).slice(i).find(q => this.gleis(q.gleis) && (!steht || this.gleis(q.gleis)?.bahnhof !== steht.bahnhof)); if (n) { const b = this.gleis(n.gleis)?.bahnhof; for (const q of this.k.paket.abschnitte) if (this.gleis(q.id) && q.bahnhof === b && q.id !== n.gleis && (q.bahnsteig || p!.gattung === 'G')) l.push(`${hier} Sie fahren in ${this.bahnhof(b)} nach Gleis ${this.nummer(q.id)} statt Gleis ${this.nummer(n.gleis)}.`); }
    l.push('Wo befinden Sie sich?', 'Haben Sie Verspätung?', 'Danke, Ende.'); return l;
  }
  lage() {
    const { anrufe, gespraech: g, verlauf } = this.z;
    return { ort: this.ort, anrufe: anrufe.map(a => ({ nr: a.nr, name: a.partner.name, ruf: a.partner.ruf, art: a.partner.art, prio: a.partner.art === 'extern' ? 4 : 3, zeit: this.k.zeit - (this.k.z.takt - a.seit) / SEK, wartet: Math.floor((this.k.z.takt - a.seit) / SEK), dringend: a.dringend })), gespraech: g && { nr: g.nr, name: g.partner.name, ruf: g.partner.ruf, art: g.partner.art, richtung: g.richtung, phase: g.phase, dauer: Math.floor((this.k.z.takt - g.seit) / SEK), worte: g.worte }, vorschlaege: this.vorschlaege(), verlauf: verlauf.slice(-15),
      zuege: this.erreichbar().map(nr => { const x = this.zug(nr); return { nr, gattung: this.plan(nr)?.gattung ?? '', ort: this.ortVon(nr), zustand: this.z.rang[nr] ? 'rangiert' : x?.wartet === 'nothalt' ? 'Nothalt' : x && this.vorHalt(x) ? 'vor Halt' : x && x.v > 0 ? 'fährt' : x ? 'steht' : 'kommt' }; }),
      stellen: [...this.nachbarn().map(s => ({ art: 'stelle', id: s.id, name: `Fdl ${s.nachbar}`, text: 'Nachbarstellwerk', ruf: this.partnerStelle(s).ruf })), { art: 'extern', id: 'instandhaltung', name: 'Instandhaltung', text: 'Entstörer rufen', ruf: '71200' }] };
  }
  /** Gesprochener Text eines Satzes für die Sprachausgabe. */
  wort(nr: number) { const w = this.z.gespraech?.worte.find(x => x.nr === nr); return w?.stimme ? w : null; }
}
