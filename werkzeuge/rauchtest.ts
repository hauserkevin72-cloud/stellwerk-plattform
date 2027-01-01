// Prüft das gestartete Programm im Testbetrieb: Konto anlegen, Code eingeben, Fahrstraße stellen, Signal abwarten.
// Mit „zentral“: Der echte Anmeldeserver muss ein unbekanntes Konto ablehnen.
import { WebSocket } from 'ws';
const zentral = process.argv[2] === 'zentral';
const w = new WebSocket(`ws://127.0.0.1:${process.env.STELLWERK_PORT}/spiel`), pw = 'Rauchtest-Weiche-19';
const ende = (t: string, c: number) => { console.log(t); process.exit(c); }, sende = (typ: string, wert?: unknown, nr?: number) => w.send(JSON.stringify({ typ, wert, nr }));
setTimeout(() => ende('Zeit abgelaufen', 1), 30000); w.on('error', e => ende(e.message, 1));
w.on('open', () => zentral ? sende('anmelden', { mail: 'niemand@example.invalid', passwort: pw }, 1) : sende('registrieren', { name: 'Pruefer', mail: 'pruefer@beispiel.test', passwort: pw, wiederholung: pw, zustimmung: true }, 1));
w.on('message', m => {
  const l = JSON.parse(String(m));
  if (zentral) { if (l.typ === 'hallo') console.log(`Betriebsart: ${l.stand.art}`); if (l.nr === 1) ende(l.text, !l.ok && l.text === 'E-Mail-Adresse oder Passwort stimmt nicht.' ? 0 : 1); return; }
  if (l.typ === 'antwort' && !l.ok) ende(l.text, 1);
  if (l.nr === 1) sende('bestaetigen', { vorgang: l.vorgang, code: /\n(\d{6})\n/.exec(l.testmail.text)![1] }, 2);
  if (l.nr === 2) { console.log('Konto bestätigt'); sende('spiel', 'lindental'); sende('eingabe', 'A.N1'); sende('verarbeiten'); }
  if (l.typ === 'lage' && l.signale.A?.begriff === 'Ks2') ende('Fahrstraße A.N1 festgelegt, Signal A zeigt Ks 2', 0);
});
