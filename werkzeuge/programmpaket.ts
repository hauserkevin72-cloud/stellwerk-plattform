// Stellt den Ordner zusammen, der ohne Installation startet.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KATALOG, VERSION } from '../server/katalog.ts';
const w = fileURLToPath(new URL('..', import.meta.url)), ziel = resolve(w, 'paket/Stellwerk'), exe = process.platform === 'win32' ? '.exe' : '';
rmSync(ziel, { recursive: true, force: true }); mkdirSync(resolve(ziel, 'server'), { recursive: true });
execFileSync(process.execPath, [resolve(w, 'node_modules/rolldown/bin/cli.mjs'), 'server/server.ts', '-p', 'node', '-f', 'esm', '-o', resolve(ziel, 'server/server.mjs')], { cwd: w, stdio: 'inherit' });
execFileSync(process.execPath, [resolve(w, 'node_modules/rolldown/bin/cli.mjs'), 'server/sprachdienst.ts', '-p', 'node', '-f', 'esm', '-o', resolve(ziel, 'server/sprachdienst.mjs')], { cwd: w, stdio: 'inherit' });
// Die Sprachbibliothek bleibt ein eigenes Paket neben dem Programm.
for (const m of readdirSync(resolve(w, 'node_modules')).filter(x => x.startsWith('sherpa-onnx-'))) cpSync(resolve(w, 'node_modules', m), resolve(ziel, 'server/node_modules', m), { recursive: true });
cpSync(resolve(w, `huelle/target/release/stellwerk${exe}`), resolve(ziel, `stellwerk${exe}`));
cpSync(process.execPath, resolve(ziel, `node${exe}`));
for (const o of ['stellwerke', 'profile']) cpSync(resolve(w, o), resolve(ziel, o), { recursive: true });
// Was Geld kostet, liegt nicht im Programm, sondern kommt nach der Prüfung des Kontos vom Dienst.
for (const s of KATALOG) if (s.geladen) rmSync(resolve(ziel, 'stellwerke', s.id + '.json'), { force: true });
// Zugang zu den zentralen Konten. Enthält kein Geheimnis. Ohne diese Datei läuft das Programm im Testbetrieb.
const zentral = existsSync(resolve(w, 'dienst.json')); if (zentral) cpSync(resolve(w, 'dienst.json'), resolve(ziel, 'dienst.json'));
const lizenz = [resolve(dirname(process.execPath), 'LICENSE'), resolve(dirname(process.execPath), '../LICENSE')].find(existsSync);
if (lizenz) cpSync(lizenz, resolve(ziel, 'LIZENZ-Node.txt'));
writeFileSync(resolve(ziel, 'LIESMICH.txt'), [`Stellbezirk ${VERSION}, Rottenburg (Neckar), Übungsstellwerk Testhausen und Testbahnhof Lindental`, '', `Start: Ordner vollständig entpacken und stellwerk${exe} öffnen.`, zentral ? 'Beim ersten Start ein Konto erstellen. Es gilt auf jedem Rechner.' : 'Beim ersten Start ein Konto erstellen. Testbetrieb: Das Konto gilt nur auf diesem Rechner, der 6-stellige Code wird angezeigt und noch nicht verschickt.', 'Zugfahrstraße: Startsignal anklicken, Zielsignal anklicken, Verarbeiten.', 'Rangierfahrstraße: unteres Lichtfeld des Startsignals anklicken, Ziel anklicken, Verarbeiten.', 'Funk: Knopf „Funk“ öffnet das Funkgerät. Zum Sprechen dort einmalig das kostenlose Sprachpaket laden (rund 590 MB) und das Mikrofon freigeben.', 'Weitere Befehle: rechte Maustaste auf Weiche, Signal, Gleis oder Strecke.', '', 'Gleisdaten Rottenburg: © OpenStreetMap-Mitwirkende, ODbL 1.0 (stellwerke/rottenburg.json), https://www.openstreetmap.org/copyright', 'Sprache: sherpa-onnx (Apache 2.0) mit eSpeak NG (GPL 3.0, https://github.com/espeak-ng/espeak-ng), NVIDIA Parakeet TDT 0.6b v3 (CC BY 4.0), Stimmen von Supertonic 3 (Modell unter BigScience OpenRAIL-M, mit Nutzungsregeln). Die Stimmen sind künstlich erzeugt.', 'Annahmen: siehe Feld "annahmen" in stellwerke/rottenburg.json.', '', 'Trainings- und Unterhaltungssoftware. Keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.', ''].join('\r\n'));
