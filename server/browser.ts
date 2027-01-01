// Öffnet eine Adresse im Browser des Spielers. Ohne Zwischenschritt über eine Befehlszeile, damit nichts aus der Adresse ausgeführt wird.
import { spawn } from 'node:child_process';
export function oeffneBrowser(url: string) {
  if (process.env.OHNE_BROWSER) return; const [b, ...a] = process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url] : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  const k = spawn(b!, a, { stdio: 'ignore', detached: true }); k.on('error', e => console.error('Browser nicht geöffnet:', e.message)); k.unref();
}
