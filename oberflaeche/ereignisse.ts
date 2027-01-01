import type { Lage } from './gleisbild.ts';

type Sende = (typ: string, wert?: unknown) => void;
type Zeigen = ((l: Lage) => void)[];
const knopf = (text: string, titel: string, tu: () => void) => { const b = document.createElement('button'); b.textContent = text; b.title = titel; b.onclick = tu; return b; };

/** Schalter für zufällige Störungen und Bauarbeiten. */
export function ereignisschalter(sende: Sende, zeigen: Zeigen) {
  let an = false; const b = knopf('Ereignisse: aus', 'Zufällige Störungen und Bauarbeiten ein- oder ausschalten', () => sende('ereignisse', !an)); b.className = 'schalter';
  zeigen.push(l => { an = !!l.ereignisse?.an; b.textContent = `Ereignisse: ${an ? 'an' : 'aus'}`; b.setAttribute('aria-pressed', String(an)); });
  return b;
}
/** Laufende Ereignisse mit dem nächsten Schritt. Der Befehl kommt nur in die Bedienzeile, ausführen muss ihn der Spieler. */
export function ereignisleiste(sende: Sende, zeigen: Zeigen) {
  const d = document.createElement('div'); d.className = 'ereignisse'; let stand = '[]';
  zeigen.push(l => {
    const liste = l.ereignisse?.liste ?? [], s = JSON.stringify(liste); if (s === stand) return; stand = s;
    d.replaceChildren(...liste.map(e => {
      const z = document.createElement('div'), t = document.createElement('b'), x = document.createElement('span'); z.className = 'ereignis' + (e.stoerung ? ' fehler' : ''); t.textContent = e.titel; x.textContent = e.text; z.append(t, x);
      if (e.rufen) z.append(knopf('Entstörer rufen', 'Störung der Instandhaltung melden', () => sende('entstoerer', e.nr)));
      if (e.befehl) { const b = e.befehl; z.append(knopf(b, 'In die Bedienzeile übernehmen, dann verarbeiten', () => sende('eingabe', b))); }
      return z;
    }));
  });
  return d;
}
