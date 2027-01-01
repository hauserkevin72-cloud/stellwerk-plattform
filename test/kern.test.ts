import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kern } from '../kern/kern.ts';
import { Bedienplatz } from '../kern/bedienplatz.ts';
import { pruefePaket } from '../kern/pruefung.ts';
import type { Stellwerkspaket, Bauartprofil } from '../kern/typen.ts';

const lies = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const paket = (leer = true): Stellwerkspaket => { const p = lies('../stellwerke/lindental.json'); if (leer) p.fahrplan = []; return p; };
const profil: Bauartprofil = lies('../profile/siemens.json');
const neu = (leer = true) => new Kern(paket(leer), profil);
const ok = (k: Kern, b: string, kf = false) => { const a = k.bediene(b, kf); assert.ok(a.ok, `${b}: ${a.text}`); };
const ab = (k: Kern, b: string, grund: RegExp, kf = false) => { const a = k.bediene(b, kf); assert.equal(a.ok, false, `${b} hätte abgelehnt werden müssen`); assert.match(a.text, grund); };
const besetze = (k: Kern, id: string) => { k.z.abschnitte[id]!.zaehler = 8; k.z.abschnitte[id]!.letzteZaehlung = 'ein'; };
const zug = (k: Kern, richtung: 'ost' | 'west' = 'ost', haltIn?: string) => k.setzeZug({ nr: '1', art: 'zug', richtung, laenge: 120, achsen: 32, vmax: 120, abschnitt: richtung === 'ost' ? 'AF1' : 'NH1', ...(haltIn ? { haltIn } : {}) });
const bis = (k: Kern, wann: () => boolean, max = 900) => { for (let i = 0; i < max * 10; i++) { if (wann()) return; k.takt(); } assert.fail('Zustand nicht erreicht: ' + JSON.stringify({ zuege: k.z.zuege, f: k.z.fahrstrassen, m: k.z.meldungen.slice(-4) })); };

test('Paket ist fehlerfrei projektiert, Fehler werden erkannt', () => {
  assert.deepEqual(pruefePaket(paket()), []);
  const p = paket(); p.fahrstrassen.find(f => f.id === 'A.N3')!.lagen.W2 = 'plus';
  assert.match(pruefePaket(p).join(), /A\.N3.*nicht verbunden/);
  const q = paket(); q.fahrstrassen.find(f => f.id === 'N3.NH')!.lagen.W3 = 'plus';
  assert.match(pruefePaket(q).join(), /W3 liegt falsch/);
  assert.throws(() => new Kern(p, profil), /fehlerhaft/);
});

test('Zugfahrstraße: Weichenlauf, Verschluss, Festlegung, dann Fahrt', () => {
  const k = neu(); ok(k, 'A.N1'); k.laufe(1);
  assert.equal(k.z.fahrstrassen[0]!.phase, 'lauf'); assert.equal(k.z.signale.A!.begriff, 'Halt'); assert.equal(k.z.weichen.W1!.lage, null);
  k.laufe(5.2); assert.equal(k.z.fahrstrassen[0]!.phase, 'verschlossen'); assert.equal(k.z.signale.A!.begriff, 'Halt');
  k.laufe(2); assert.equal(k.z.fahrstrassen[0]!.phase, 'festgelegt'); assert.equal(k.z.signale.A!.begriff, 'Ks2'); assert.equal(k.z.signale.A!.vmax, 60);
  ok(k, 'N1.NH'); k.laufe(2); assert.equal(k.z.signale.A!.begriff, 'Ks1');
});

test('Alle projektierten Fahrstraßen lassen sich einzeln einstellen und zurücknehmen', () => {
  for (const f of paket().fahrstrassen) {
    const k = neu(); k.z.strecken.AF!.erlaubnis = 'eigen'; ok(k, f.id); k.laufe(9);
    assert.notEqual(k.z.signale[f.start]!.begriff, 'Halt', f.id); if (f.art === 'zug') { ok(k, 'HAGT,' + f.start); ok(k, 'FHA,' + f.ziel, true); } else ok(k, 'FA,' + f.start); assert.equal(k.z.fahrstrassen.length, 0); assert.equal(k.z.signale[f.start]!.begriff, 'Halt');
  }
});

test('Feindliche Fahrstraßen: kein Paar mit gleichem Abschnitt oder gegenseitigem Flankenschutz', () => {
  const p = paket(); let gemeinsam = 0;
  for (const a of p.fahrstrassen) for (const b of p.fahrstrassen) {
    if (a === b) continue; const k = neu(); k.z.strecken.AF!.erlaubnis = 'eigen'; ok(k, a.id); k.laufe(9);
    const r = k.bediene(b.id); k.laufe(9); if (!r.ok) continue; gemeinsam++;
    const weiterfahrt = a.ziel === b.start || b.ziel === a.start;
    const geteilt = [...a.fahrweg, ...a.durchrutschweg].filter(x => [...b.fahrweg, ...b.durchrutschweg].includes(x));
    if (geteilt.length) { assert.ok(weiterfahrt, `${a.id} und ${b.id} teilen ${geteilt}`); assert.ok(!a.fahrweg.some(x => b.fahrweg.includes(x))); }
    for (const [w, l] of Object.entries(a.lagen)) if (b.lagen[w]) assert.equal(b.lagen[w], l);
    assert.ok(!a.flankenschutz.includes(b.start) && !b.flankenschutz.includes(a.start), `${a.id} / ${b.id} Flanke`);
  }
  assert.ok(gemeinsam > 0);
});

test('Verschlossene, besetzte und gesperrte Weichen lassen sich nicht umstellen', () => {
  const k = neu(); ok(k, 'A.N2'); ab(k, 'WU,W1', /verschlossen/); ab(k, 'WHU,W1', /verschlossen/, true); ab(k, 'WU,W3', /verschlossen/);
  const m = neu(); besetze(m, 'W1'); ab(m, 'WU,W1', /besetzt/); ok(m, 'WHU,W1', true); m.laufe(7); assert.equal(m.z.weichen.W1!.lage, 'minus');
  const n = neu(); ok(n, 'WUS,W1'); ab(n, 'WU,W1', /gesperrt/); ab(n, 'A.N1', /W1.*gesperrt/); ok(n, 'A.N2');
  const o = neu(); ok(o, 'FSP,W1'); ab(o, 'A.N2', /Befahren gesperrt/);
});

test('Besetzte Abschnitte im Fahrweg und Durchrutschweg verhindern Zugfahrstraßen', () => {
  for (const id of ['GA', 'W1', 'G2', 'W3', 'W4']) { const k = neu(); besetze(k, id); ab(k, 'A.N2', /besetzt/); }
  const k = neu(); besetze(k, 'G2'); ok(k, 'LA-N2');
});

test('Belegung und Verlust der Endlage lassen das Signal auf Halt fallen, ohne selbst wiederzukommen', () => {
  const k = neu(); ok(k, 'A.N2'); k.laufe(3); assert.equal(k.z.signale.A!.begriff, 'Ks2');
  besetze(k, 'W3'); k.takt(); assert.equal(k.z.signale.A!.begriff, 'Halt');
  k.z.abschnitte.W3!.zaehler = 0; k.laufe(2); assert.equal(k.z.signale.A!.begriff, 'Halt');
  ok(k, 'A.N2'); k.takt(); assert.equal(k.z.signale.A!.begriff, 'Ks2');
  k.z.weichen.W1!.lage = null; k.takt(); assert.equal(k.z.signale.A!.begriff, 'Halt');
});

test('Gestörte Weiche: Signal bleibt Halt und Störung wird gemeldet', () => {
  const k = neu(); k.z.weichen.W1!.gestoert = true; ok(k, 'A.N1'); k.laufe(30);
  assert.equal(k.z.signale.A!.begriff, 'Halt'); assert.equal(k.z.fahrstrassen[0]!.phase, 'lauf');
  assert.ok(k.z.meldungen.some(m => m.art === 'stoerung' && !m.quittiert && /W1/.test(m.text)));
});

test('Block: ohne Erlaubnis keine Ausfahrt, Erlaubnisabgabe nur bei freier Strecke', () => {
  const k = neu(); ab(k, 'P2.AF', /Erlaubnis fehlt/); ab(k, 'EA,AF', /nicht vorhanden/);
  ok(k, 'N2.NH'); ab(k, 'EA,NH', /Ausfahrt/); k.laufe(3); ok(k, 'HAGT,N2'); ok(k, 'FHA,NH', true); besetze(k, 'NH1'); ab(k, 'EA,NH', /nicht frei/); ab(k, 'N2.NH', /Block/);
  k.z.abschnitte.NH1!.zaehler = 0; ok(k, 'EA,NH'); ab(k, 'N2.NH', /Erlaubnis fehlt/);
});

test('Zug hält vor Halt, fährt ein, löst abschnittsweise auf und fährt aus', () => {
  const k = neu(); zug(k, 'ost', 'G2'); k.laufe(200);
  assert.deepEqual(k.z.zuege[0]!.spur, ['AF1']); assert.equal(k.z.zuege[0]!.v, 0);
  ok(k, 'A.N2'); bis(k, () => k.belegt('GA')); k.takt(); assert.equal(k.z.signale.A!.begriff, 'Halt');
  ab(k, 'FA,A', /FHA/);
  bis(k, () => k.belegt('G2') && !k.belegt('GA')); k.takt(); assert.equal(k.verschlossen('GA'), false); assert.equal(k.verschlossen('G2'), true);
  bis(k, () => !k.belegt('W2')); k.takt(); assert.equal(k.verschlossen('W3'), true, 'Durchrutschweg bleibt zunächst');
  k.laufe(41); assert.equal(k.verschlossen('W3'), false); assert.equal(k.z.fahrstrassen.length, 0);
  ok(k, 'N2.NH'); bis(k, () => k.belegt('NH1')); assert.equal(k.z.signale.N2!.begriff, 'Halt'); k.takt(); assert.equal(k.z.strecken.NH!.vorgeblockt, true);
  bis(k, () => k.z.zuege.length === 0); k.takt();
  assert.equal(k.z.strecken.NH!.vorgeblockt, false); assert.equal(k.z.fahrstrassen.length, 0);
  for (const [id, a] of Object.entries(k.z.abschnitte)) assert.equal(a.zaehler, 0, id);
  assert.ok(!k.z.meldungen.some(m => m.art === 'stoerung'));
});

test('Durchfahrt mit übernommenem Durchrutschweg ohne Halt', () => {
  const k = neu(); zug(k); ok(k, 'A.N2'); ok(k, 'N2.NH'); k.laufe(3); assert.equal(k.z.signale.A!.begriff, 'Ks1');
  bis(k, () => k.z.zuege.length === 0); k.takt(); assert.equal(k.z.fahrstrassen.length, 0); assert.ok(!k.z.meldungen.some(m => m.art === 'stoerung'));
});

test('Selbststellbetrieb stellt die Fahrstraße, sobald sich ein Zug nähert', () => {
  const k = neu(); ab(k, 'SBE,N1', /nicht projektiert/); ok(k, 'SBE,A'); ok(k, 'SBE,N2'); k.laufe(5); assert.equal(k.z.fahrstrassen.length, 0);
  for (let i = 0; i < 2; i++) {
    zug(k); k.laufe(5); assert.equal(k.z.signale.A!.begriff, 'Ks2');
    bis(k, () => k.z.zuege.length === 0); k.laufe(1); assert.equal(k.z.fahrstrassen.length, 0); assert.equal(k.z.signale.A!.begriff, 'Halt');
  }
  ok(k, 'SBA,A'); zug(k); k.laufe(5); assert.equal(k.z.fahrstrassen.length, 0); ok(k, 'SBE,A'); ok(k, 'HAGT,A'); assert.equal(k.z.signale.A!.sb, false);
});

test('Hilfsauflösung: FHA am Ziel, bei besetzter Annäherung erst FHAE', () => {
  const k = neu(); ok(k, 'A.N2'); k.laufe(3); ab(k, 'FHA,N2', /zeigt nicht Halt/, true); ab(k, 'FHA,A', /unbekannt|keine/, true); ab(k, 'FHAE,GA', /zeigt nicht Halt/, true);
  besetze(k, 'AF1'); ok(k, 'HAGT,A'); ab(k, 'FHA,N2', /zuerst FHAE/, true); ab(k, 'FHAE,GA', /Kommandofreigabe/); ok(k, 'FHAE,GA', true); assert.equal(k.verschlossen('GA'), false); assert.equal(k.verschlossen('W1'), true);
  ab(k, 'A.N2', /teilweise/); ab(k, 'EE1,A', /nicht festgelegt/, true); ok(k, 'FHA,N2', true); assert.equal(k.z.fahrstrassen.length, 0); assert.equal(k.z.signale.LA!.begriff, 'Halt');
  const m = neu(); ok(m, 'A.N2'); m.laufe(3); ok(m, 'HAGT,A'); ok(m, 'DHA,N2', true); assert.equal(m.verschlossen('W3'), false); ab(m, 'A.N2', /teilweise/);
});

test('Ersatzsignal: Bedingungen, 60 Sekunden, Zug fährt mit höchstens 40 km/h vorbei', () => {
  const k = neu(); ab(k, 'EE2,A', /nicht besetzt/, true); zug(k); k.laufe(200); ab(k, 'EE1,A', /nicht festgelegt/, true); ab(k, 'EE2,A', /laufkette/, true); ok(k, 'WLS,LK'); ab(k, 'EE2,A', /Kommandofreigabe/); ok(k, 'EE2,A', true);
  assert.equal(k.z.signale.A!.begriff, 'Zs1'); let v = 0; bis(k, () => { v = Math.max(v, k.z.zuege[0]!.v); return k.belegt('W1'); }); assert.ok(v <= 40 / 3.6 + 0.1, String(v)); assert.equal(k.z.signale.A!.begriff, 'Halt');
  const m = neu(); besetze(m, 'AF1'); ok(m, 'A.N2'); m.laufe(3); ok(m, 'HAGT,A'); ok(m, 'VE1,A', true); assert.equal(m.z.signale.A!.begriff, 'Zs7'); m.laufe(59); assert.equal(m.z.signale.A!.begriff, 'Zs7'); m.laufe(2); assert.equal(m.z.signale.A!.begriff, 'Halt');
});

test('Gesperrte Weichenlaufkette stellt keine Weiche, Einzelstellung bleibt möglich', () => {
  const k = neu(); ok(k, 'WLS,LK'); ab(k, 'A.N1', /laufkette/); ok(k, 'A.N2'); k.laufe(3); ok(k, 'HAGT,A'); ok(k, 'FHA,N2', true); ok(k, 'WU,W1'); ab(k, 'WLE,LK', /Kommandofreigabe/); ok(k, 'WLE,LK', true); k.laufe(7); ok(k, 'A.N1');
});

test('Merkhinweis X sperrt das Befahren, Sperrumgehung gilt für eine Fahrstraße und wird gezählt', () => {
  const k = neu(); ok(k, 'ME,X,G2'); ab(k, 'A.N2', /G2.*Befahren/); ab(k, 'S,A.N2', /Kommandofreigabe/); ok(k, 'S,A.N2', true); assert.equal(k.z.zaehlwerk, 1);
  k.laufe(3); ok(k, 'HAGT,A'); ok(k, 'FHA,N2', true); ab(k, 'A.N2', /Befahren/); ab(k, 'ML,X,G2', /Kommandofreigabe/); ok(k, 'ML,X,G2', true); ok(k, 'A.N2');
  const m = neu(); besetze(m, 'G2'); ab(m, 'S,A.N2', /besetzt/, true); ab(m, 'S,S,A.N2', /unbekannt/, true); ab(m, 'ME,QQ,G2', /Merkhinweis/); ok(m, 'ME,KL,G2'); ab(m, 'ME,KL,G2', /bereits/);
});

test('Bezirksnummer 22 gehört zu den Bezeichnungen', () => {
  const k = neu(); ok(k, '22A.22N1'); k.laufe(9); ab(k, 'WU,22W1', /verschlossen/); ab(k, 'WU,23W1', /unbekannt/); ok(k, '22N1.22NH'); ok(k, 'ME,AP,22G3'); assert.equal(k.z.merkhinweise.G3![0], 'AP');
});

test('Fahrstraßenband läuft vom Ziel zum Start ein', () => {
  const k = neu(); ok(k, 'A.N1'); assert.equal(k.beansprucht('G1'), 'zug'); assert.equal(k.beansprucht('GA'), null); k.laufe(3); assert.equal(k.beansprucht('GA'), 'zug');
});

test('Zählfehler: Abschnitt bleibt rot, Grundstellung nur mit KF und nach Auszählung', () => {
  const k = neu(); k.z.abschnitte.GA!.zaehlfehler = 2; zug(k, 'ost', 'G2'); ok(k, 'A.N2');
  bis(k, () => k.belegt('GA')); ab(k, 'AZG,GA', /Einzählung/, true);
  bis(k, () => !k.belegt('W1') && k.belegt('G2')); k.laufe(5); assert.equal(k.belegt('GA'), true);
  assert.ok(!k.z.meldungen.some(m => m.art === 'stoerung'), 'Störung wird nicht direkt gemeldet');
  ab(k, 'AZG,GA', /Kommandofreigabe/); ok(k, 'AZG,GA', true); assert.equal(k.belegt('GA'), false);
});

test('Rangierfahrt fährt mit Sh 1 bis zur Halttafel, Zugsignal bleibt für sie tabu', () => {
  const k = neu(); k.setzeZug({ nr: 'R1', art: 'rangier', richtung: 'ost', laenge: 60, achsen: 8, vmax: 25, abschnitt: 'G3', mitte: true });
  k.laufe(5); assert.deepEqual(k.z.zuege[0]!.spur, ['G3']); ok(k, 'N3-RF'); k.laufe(3); assert.equal(k.z.signale.N3!.begriff, 'Halt'); k.laufe(6); 
  bis(k, () => k.z.zuege[0]!.spur.at(-1) === 'GF' && k.z.zuege[0]!.v === 0); assert.equal(k.belegt('NH1'), false); k.laufe(1); assert.equal(k.verschlossen('W3'), false);
});

test('Auffahren: Weiche verliert die Endlage, nur AWU stellt sie wieder', () => {
  const k = neu(); k.setzeZug({ nr: 'R1', art: 'rangier', richtung: 'ost', laenge: 60, achsen: 8, vmax: 25, abschnitt: 'G3', mitte: true });
  k.z.signale.N3!.begriff = 'Sh1'; bis(k, () => k.z.weichen.W3!.aufgefahren); assert.equal(k.z.weichen.W3!.lage, null);
  bis(k, () => !k.belegt('W3')); ab(k, 'WU,W3', /aufgefahren/); ab(k, 'N2.NH', /aufgefahren|besetzt/); ok(k, 'AWU,W3', true); k.laufe(7); assert.ok(k.z.weichen.W3!.lage);
});

test('KF: Freigabe nur in der Reihenfolge Verarbeiten, KF 1, KF 2', () => {
  const k = neu(), b = new Bedienplatz(k); ok(k, 'SS,A'); ab(k, 'SE,A', /Kommandofreigabe/); ab(k, 'A.N2', /gesperrt/);
  b.setze('se,a'); assert.equal(b.kf2().ok, false); assert.equal(b.kf1().ok, false); b.verarbeiten(); assert.equal(k.z.signale.A!.gesperrt, true);
  assert.equal(b.kf2().ok, false); assert.equal(b.kf1().ok, true); b.setze('se,f'); assert.equal(b.kf2().ok, false, 'Änderung verwirft die Freigabe');
  b.setze('SE,A'); b.verarbeiten(); b.kf1(); assert.equal(b.kf2().ok, true); assert.equal(k.z.signale.A!.gesperrt, false); assert.equal(k.z.zaehlwerk, 1);
});

test('Rücknehmen löscht einen Schritt, Abbrechen alles', () => {
  const b = new Bedienplatz(neu()); b.setze('A'); b.setze('A.N1'); b.ruecknehmen(); assert.equal(b.eingabe, 'A'); b.setze('A.N2'); b.abbrechen(); assert.equal(b.eingabe, '');
});

test('Jede Ablehnung hinterlässt eine Meldung, fehlende Befehle sind gekennzeichnet', () => {
  const k = neu(); for (const x of ['', 'XY', 'A.F', 'WU,W9', 'WU', 'QQ,A', 'WU,W1,W2', '__PROTO__,A', 'CONSTRUCTOR,A']) { const n = k.z.meldungen.length; assert.equal(k.bediene(x, true).ok, false, x); assert.equal(k.z.meldungen.length, n + 1); }
  ab(k, 'LE1,A', /noch nicht verfügbar/);
});

test('Fahrplanbetrieb: alle Züge fahren nur über Bedienbefehle durch, gespeichert und fortgesetzt', () => {
  let k = neu(false); const p = paket(false); let geladen = false;
  for (let i = 0; i < 90 * 600 && (k.z.zuege.length || k.z.offen.length); i++) {
    k.takt();
    if (i % 50 === 0) {
      const offen = p.fahrplan.find(x => k.z.offen.includes(x.nr));
      if (offen && k.z.strecken[offen.von]!.erlaubnis === 'eigen' && offen.einbruch - k.zeit < 120 && !k.z.zuege.some(z => p.fahrplan.find(q => q.nr === z.plan)!.nach === offen.von)) k.bediene('EA,' + offen.von);
      for (const z of k.z.zuege) { const q = p.fahrplan.find(x => x.nr === z.plan)!, g = q.gleis.slice(1), ost = q.von === 'AF';
        if (z.spur.length === 1 && z.spur[0] === (ost ? 'AF1' : 'NH1') && !k.z.fahrstrassen.length) k.bediene(ost ? `A.N${g}` : `F.P${g}`);
        if (z.steht && k.zeit >= q.abfahrt - 20 && !k.z.fahrstrassen.some(f => f.id.startsWith(ost ? 'N' : 'P'))) k.bediene(ost ? `N${g}.NH` : `P${g}.AF`); }
      if (!geladen && k.z.zuege[0]?.spur.includes('W1')) { k = new Kern(paket(false), profil, JSON.parse(JSON.stringify(k.z))); geladen = true; }
    }
    const spuren = k.z.zuege.flatMap(z => z.spur); assert.equal(new Set(spuren).size, spuren.length, 'zwei Züge im selben Abschnitt');
    assert.equal(new Set(k.z.zuege.map(z => z.nr)).size, k.z.zuege.length);
  }
  assert.ok(geladen); assert.deepEqual([k.z.offen, k.z.zuege], [[], []], JSON.stringify(k.z.meldungen.slice(-6))); assert.ok(!k.z.meldungen.some(m => m.art === 'stoerung'));
});

// ---------- Rottenburg (Neckar) und ferngesteuerte Bahnhöfe ----------
const rottenburg = (leer = true) => { const p = lies('../stellwerke/rottenburg.json') as Stellwerkspaket; if (leer) p.fahrplan = []; return new Kern(p, lies('../profile/l90.json')); };

test('Rottenburg: jede Fahrstraße aller vier Bahnhöfe läuft ein, kommt in Fahrt und lässt sich auflösen', () => {
  for (const f of rottenburg().paket.fahrstrassen) {
    const k = rottenburg(); if (f.strecke) k.z.strecken[f.strecke]!.erlaubnis = 'eigen';
    ok(k, f.id); k.laufe(20); const vor = k.paket.signale.find(s => s.id === f.start)!, ein = vor.art === 'einfahr'; if (ein) besetze(k, vor.abschnitt); k.laufe(50); assert.notEqual(k.z.signale[f.start]!.begriff, 'Halt', f.id);
    if (f.art === 'zug') { ok(k, 'HAGT,' + f.start); if (ein) { ab(k, 'FHA,' + f.ziel, /zuerst FHAE/, true); ok(k, 'FHAE,' + f.fahrweg[0], true); } ok(k, 'FHA,' + f.ziel, true); } else ok(k, 'FA,' + f.ziel);
    assert.equal(k.z.fahrstrassen.length, 0); assert.equal(k.z.signale[f.start]!.begriff, 'Halt');
  }
});

test('Eigene Strecke: Erlaubnis liegt immer an genau einem Ende, keine Gegenausfahrt', () => {
  const k = rottenburg(), e = (id: string) => k.z.strecken[id]!.erlaubnis; assert.equal(e('1TRT'), 'eigen'); assert.equal(e('2TKC'), 'nachbar');
  ab(k, '2P1.2TKC', /Erlaubnis fehlt/); ok(k, '1N1.TRT'); ab(k, 'EA,1TRT', /Ausfahrt ist eingestellt/); k.laufe(9); assert.equal(k.z.signale['1N1']!.begriff, 'Ks1');
  k.setzeZug({ nr: '1', art: 'zug', richtung: 'west', laenge: 55, achsen: 16, vmax: 90, abschnitt: '101', mitte: true }); bis(k, () => k.belegt('191') && !k.belegt('111'));
  ab(k, 'EA,1TRT', /nicht frei/); ab(k, '1N2.1TRT', /Block/); ok(k, '2A.2N1'); bis(k, () => k.belegt('201') && !k.belegt('221')); ok(k, 'EA,1TRT'); assert.equal(e('2TKC'), 'eigen'); assert.equal(e('1TRT'), 'nachbar');
  ab(k, '1N2.1TRT', /Erlaubnis fehlt/);
});

test('Weichenlaufkette lässt sich je Bahnhof sperren', () => {
  const k = rottenburg(); ok(k, 'WLS,2'); ab(k, '2A.2N2', /Weichenlaufkette/); ok(k, '1A.1N2'); ab(k, 'WLE,2', /Kommandofreigabe/); ok(k, 'WLE,2', true); ok(k, '2A.2N2'); ab(k, 'WLS,9', /unbekannt/);
});

test('Umgeleiteter Zug hält auch am anderen Bahnsteiggleis und fährt den nächsten Halt an', () => {
  const k = rottenburg(); k.paket.fahrplan = [{ nr: '7', gattung: 'RB', von: '1TT', nach: '5TH', gleis: '101', einbruch: k.zeit + 5, abfahrt: k.zeit, laenge: 55, achsen: 16, vmax: 100, halte: [{ gleis: '101', abfahrt: 0 }, { gleis: '201', abfahrt: 0 }] }]; k.z.offen = ['7'];
  ok(k, '1A.1N2'); bis(k, () => k.z.zuege.some(z => z.steht)); assert.equal(k.z.zuege[0]!.spur.at(-1), '102'); ok(k, '1N2.1TRT'); ok(k, '2A.2N1'); bis(k, () => k.z.zuege.some(z => z.steht && z.spur.at(-1) === '201'));
});

test('Bahnübergang: Signal kommt erst bei geschlossenem Übergang in Fahrt, danach öffnet er', () => {
  const k = rottenburg(); ok(k, '2F.2P1'); k.laufe(30); assert.equal(k.z.signale['2F']!.begriff, 'Halt'); assert.equal(k.z.bue['BU59.6']!.zu, false);
  k.setzeZug({ nr: '1', art: 'zug', richtung: 'ost', laenge: 55, achsen: 16, vmax: 90, abschnitt: '291', haltIn: '201' });
  bis(k, () => k.z.signale['2F']!.begriff === 'Ks2', 60); assert.equal(k.z.bue['BU59.6']!.zu, true);
  bis(k, () => k.belegt('211')); assert.equal(k.z.bue['BU59.6']!.zu, true); assert.equal(k.bediene('UHA,BU59.6', true).ok, false);
  bis(k, () => k.belegt('201') && !k.belegt('211')); k.laufe(1); assert.equal(k.z.bue['BU59.6']!.zu, false);
});

test('Bahnübergang: Handeinschaltung, Dauereinschaltung, Automatik aus und Hilfsfreimeldung', () => {
  const k = rottenburg(), u = () => k.z.bue['BU59.6']!; ok(k, 'UE,BU59.6'); k.laufe(36); assert.ok(u().zu); ok(k, 'UHA,BU59.6', true); k.laufe(1); assert.ok(!u().zu);
  ok(k, 'UDE,BU59.6'); k.laufe(36); assert.ok(u().zu); ab(k, 'UDA,BU59.6', /Kommandofreigabe/); ok(k, 'UDA,BU59.6', true); k.laufe(1); assert.ok(!u().zu);
  ok(k, 'UAS,BU59.6'); ok(k, '2N1.2TBIE'); k.laufe(60); assert.equal(k.z.signale['2N1']!.begriff, 'Halt');
  ok(k, 'UHF,BU59.6', true); k.laufe(2); assert.equal(k.z.signale['2N1']!.begriff, 'Ks1');
});

/** Spielt den echten Fahrplan mit einem einfachen Fahrdienstleiter, der jede Fahrstraße rechtzeitig stellt. */
function spiele(k: Kern, bis: number) {
  const plan = new Map(k.paket.fahrplan.map(p => [p.nr, p])), strecken = k.paket.strecken;
  const stelle = (f: string) => { if (k.z.fahrstrassen.some(q => q.id === f)) return; const a = k.bediene(f); if (/Erlaubnis fehlt/.test(a.text)) { const g = strecken.find(s => s.id === f.split('.')[1]!)?.gegen; if (g) k.bediene('EA,' + g); } };
  while (k.zeit < bis) {
    k.laufe(1);
    for (const p of plan.values()) if (k.z.offen.includes(p.nr) && p.einbruch - k.zeit < 60 && k.z.strecken[p.von]?.erlaubnis === 'eigen') k.bediene('EA,' + p.von);
    for (const x of k.z.zuege.toSorted((a, b) => Number(b.steht) - Number(a.steht))) { // erst ausfahren lassen, dann einfahren
      const p = plan.get(x.plan!)!, west = x.richtung === 'west', ort = x.spur.at(-1)!, s = strecken.find(q => q.abschnitt === ort && q.seite === (west ? 'ost' : 'west')); // Ende der Strecke in Fahrtrichtung
      if (s && k.paket.abschnitte.find(a => a.id === ort)!.laenge - x.pos < 2000) { const g = [...p.halte!, ...p.durchfahrten!].find(h => h.gleis.startsWith(s.bahnhof + '0'))!.gleis.at(-1); stelle(west ? `${s.bahnhof}A.${s.bahnhof}N${g}` : `${s.bahnhof}F.${s.bahnhof}P${g}`); }
      if (/^.0.$/.test(ort) && p.nach !== ort) { const b = ort[0]!, h = p.halte!.find(q => q.gleis === ort); if (!h || k.zeit >= h.abfahrt - 60) stelle(`${b}${west ? 'N' : 'P'}${ort.at(-1)}.${strecken.find(q => q.bahnhof === b && q.seite === x.richtung)!.id}`); }
    }
  }
}
test('Rottenburg: der echte Fahrplan läuft den ganzen Tag pünktlich durch, mit Wenden und Haltepunkten', () => {
  const k = rottenburg(false), plan = k.paket.fahrplan; spiele(k, 24.6 * 3600);
  assert.equal(plan.length, 79); assert.deepEqual(k.z.zuege, []); assert.deepEqual(k.z.offen, []);
  for (const p of plan) {
    const l = k.z.laeufe![p.nr]!; assert.ok(l.fertig, `Zug ${p.nr} ist nicht durchgefahren`); assert.deepEqual(l.halte.map(h => h.gleis), p.halte!.map(h => h.gleis), `Halte von ${p.nr}`);
    if (process.env.ZEITEN) console.log(p.nr, p.start, p.halte!.map((h, i) => `${h.halt ?? h.gleis} an ${h.ankunft ? Math.round(l.halte[i]!.an! - h.ankunft) : '(' + Math.round(l.halte[i]!.an! - h.abfahrt) + ')'} ab ${Math.round((l.halte[i]!.ab ?? NaN) - h.abfahrt)}`).join(', '));
    p.halte!.forEach((h, i) => { const ab = l.halte[i]!.ab; if (ab !== undefined) assert.ok(ab >= h.abfahrt && ab - h.abfahrt < 180, `Zug ${p.nr} ab ${h.gleis}: ${Math.round(ab - h.abfahrt)} s`); });
  }
  assert.deepEqual(k.z.meldungen.filter(m => m.art === 'stoerung').map(m => m.text), []);
});
