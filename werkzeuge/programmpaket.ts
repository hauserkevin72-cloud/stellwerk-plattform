// Stellt den Ordner zusammen, der ohne Installation startet.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const w = fileURLToPath(new URL('..', import.meta.url)), ziel = resolve(w, 'paket/Stellwerk'), exe = process.platform === 'win32' ? '.exe' : '';
rmSync(ziel, { recursive: true, force: true }); mkdirSync(resolve(ziel, 'server'), { recursive: true });
execFileSync(process.execPath, [resolve(w, 'node_modules/rolldown/bin/cli.mjs'), 'server/server.ts', '-p', 'node', '-f', 'esm', '-o', resolve(ziel, 'server/server.mjs')], { cwd: w, stdio: 'inherit' });
cpSync(resolve(w, `huelle/target/release/stellwerk${exe}`), resolve(ziel, `stellwerk${exe}`));
cpSync(process.execPath, resolve(ziel, `node${exe}`));
for (const o of ['stellwerke', 'profile']) cpSync(resolve(w, o), resolve(ziel, o), { recursive: true });
const lizenz = [resolve(dirname(process.execPath), 'LICENSE'), resolve(dirname(process.execPath), '../LICENSE')].find(existsSync);
if (lizenz) cpSync(lizenz, resolve(ziel, 'LIZENZ-Node.txt'));
writeFileSync(resolve(ziel, 'LIESMICH.txt'), ['Stellwerk 0.1.0, Testbahnhof Lindental', '', `Start: Ordner vollständig entpacken und stellwerk${exe} öffnen.`, 'Zugfahrstraße: Startsignal anklicken, Zielsignal anklicken, Verarbeiten.', 'Rangierfahrstraße: unteres Lichtfeld des Startsignals anklicken, Ziel anklicken, Verarbeiten.', 'Weitere Befehle: rechte Maustaste auf Weiche, Signal, Gleis oder Strecke.', '', 'Trainings- und Unterhaltungssoftware. Keine Verbindung zur Deutschen Bahn oder zu Siemens.', ''].join('\r\n'));
