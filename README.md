# Stellwerk-Plattform

Simulation eines elektronischen Stellwerks (Bauarten L90 und Siemens). Trainings- und Unterhaltungssoftware, nicht zum Steuern echter Anlagen.
Keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.

| Ordner | Inhalt |
| --- | --- |
| `kern/` | Stellwerkslogik ohne Bildschirm und ohne Wissen über Spieler |
| `profile/` | Bauartprofil: Befehle, KF-Pflicht, Farben |
| `stellwerke/` | Stellwerke als Datenpakete, ohne Programmcode |
| `werkzeuge/` | Erzeugt Rottenburg (Neckar) und den erfundenen Testbahnhof Lindental |
| `server/` | Konten und Rollen, führt den Kern aus, prüft jeden Befehl, speichert den Spielstand |
| `oberflaeche/` | Gleisbild und Bedienfenster |
| `huelle/` | Programm für Windows, Mac und Linux (Tauri) |
| `test/` | Automatische Regeltests |

```
npm install
npm test        # Regeltests
npm start       # danach http://127.0.0.1:8080 öffnen
```

## Zufällige Ereignisse

In der oberen Leiste schaltbar, zu Beginn aus (`kern/ereignisse.ts`). Der Modus bringt Störungen an Weichen, Signalen, Achszählern und Bahnübergängen sowie Bauarbeiten, für die eine Weiche, ein Signal, ein Gleis oder eine Strecke gesperrt werden muss. Häufigkeit und Dauer sind angenommene Werte.

## Anmeldung

Registrierung mit 6-stelligem Code, Rollen und ein eigener Spielstand je Konto. Die Konten liegen in `konten.sqlite` im Spielstandordner.

Ohne Mailversand läuft der Server im Testbetrieb: Der Code wird angezeigt statt verschickt. Mit `SMTP_URL` und `SMTP_ABSENDER` verschickt er echte Mails, und im Testbetrieb bestätigte Adressen müssen neu bestätigt werden. Diese Zugangsdaten gehören nur auf den Server, nie in das Programm oder in dieses Repository. `HAUPTADMIN_SHA256` ist die Prüfsumme der Adresse des Hauptadministrators.

Der Server hört nur auf den eigenen Rechner. Für den Betrieb im Internet fehlen noch verschlüsselte Verbindung und Hosting.

Noch nicht vorhanden: Mehrspieler, Editor, Shop und Originaltöne.

## Geräusche

`oberflaeche/klaenge.ts` berechnet die Töne des Bedienplatzes. Echte Aufnahmen in `oberflaeche/toene/` haben Vorrang. `oberflaeche/ton.ts` entscheidet aus der Lage, wann ein Ton kommt. Für den Funk: `klingeln(an)` und `daempfe(an)` aus `ton.ts`.

Gleisdaten von Rottenburg (`stellwerke/rottenburg.json`): © OpenStreetMap-Mitwirkende, [ODbL 1.0](https://www.openstreetmap.org/copyright). Annahmen stehen dort im Feld `annahmen`.

Fahrplan von Rottenburg (`werkzeuge/fahrplan-rottenburg.ts`): Kursbuch der Deutschen Bahn 2027, Tabelle 774, 13.12.2026 bis 11.12.2027, ohne kurzfristige Bauarbeiten. Rottenburg läuft in Echtzeit: Uhrzeit und Datum wie in Deutschland, ohne Zeitraffer und Pause. War niemand am Platz, hat die Automatik den Dienst geführt. Die Weiterverarbeitung braucht laut Kursbuch eine Genehmigung. Vor einer Veröffentlichung klären oder auf offene Daten umstellen.

Das Windows-Programm baut und prüft `.github/workflows/windows.yml`. Der Lasttest des Gleisbilds startet mit `?fenster=messung`.
