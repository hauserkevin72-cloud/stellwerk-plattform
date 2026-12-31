// Prüft das gestartete Programm: Anlage lesen, Fahrstraße stellen, Signal abwarten.
import { WebSocket } from 'ws';
const w = new WebSocket(`ws://127.0.0.1:${process.env.STELLWERK_PORT}/spiel`);
const ende = (t: string, c: number) => { console.log(t); process.exit(c); };
setTimeout(() => ende('Zeit abgelaufen', 1), 30000); w.on('error', e => ende(e.message, 1));
w.on('open', () => { w.send('{"typ":"eingabe","wert":"2A.2N1"}'); w.send('{"typ":"verarbeiten"}'); });
w.on('message', m => { const l = JSON.parse(String(m)); if (l.typ === 'lage' && l.signale["2A"].begriff === 'Ks2') ende('Fahrstraße 2A.2N1 festgelegt, Signal 2A zeigt Ks 2', 0); });
