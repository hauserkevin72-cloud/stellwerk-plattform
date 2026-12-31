// Prüft das gestartete Programm: Konto anlegen, Code eingeben, Fahrstraße stellen, Signal abwarten.
import { WebSocket } from 'ws';
const w = new WebSocket(`ws://127.0.0.1:${process.env.STELLWERK_PORT}/spiel`), pw = 'Rauchtest-Weiche-19';
const ende = (t: string, c: number) => { console.log(t); process.exit(c); }, sende = (typ: string, wert?: unknown, nr?: number) => w.send(JSON.stringify({ typ, wert, nr }));
setTimeout(() => ende('Zeit abgelaufen', 1), 30000); w.on('error', e => ende(e.message, 1));
w.on('open', () => sende('registrieren', { name: 'Pruefer', mail: 'pruefer@beispiel.test', passwort: pw, wiederholung: pw, zustimmung: true }, 1));
w.on('message', m => {
  const l = JSON.parse(String(m)); if (l.typ === 'antwort' && !l.ok) ende(l.text, 1);
  if (l.nr === 1) sende('bestaetigen', { vorgang: l.vorgang, code: /\n(\d{6})\n/.exec(l.testmail.text)![1] }, 2);
  if (l.nr === 2) { console.log('Konto bestätigt'); sende('spiel', 'rottenburg'); sende('eingabe', '2A.2N1'); sende('verarbeiten'); }
  if (l.typ === 'lage' && l.signale['2A'].begriff === 'Ks2') ende('Fahrstraße 2A.2N1 festgelegt, Signal 2A zeigt Ks 2', 0);
});
