# Stellwerk-Plattform

Simulation eines elektronischen Stellwerks (Bauarten L90 und Siemens). Trainings- und Unterhaltungssoftware, nicht zum Steuern echter Anlagen.
Keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.

| Ordner | Inhalt |
| --- | --- |
| `kern/` | Stellwerkslogik ohne Bildschirm und ohne Wissen über Spieler |
| `profile/` | Bauartprofil: Befehle, KF-Pflicht, Farben |
| `stellwerke/` | Stellwerke als Datenpakete, ohne Programmcode |
| `werkzeuge/` | Erzeugt Rottenburg (Neckar) und den erfundenen Testbahnhof Lindental |
| `server/` | Führt den Kern aus, prüft jeden Befehl, speichert den Spielstand |
| `oberflaeche/` | Gleisbild und Bedienfenster |
| `huelle/` | Programm für Windows, Mac und Linux (Tauri) |
| `test/` | Automatische Regeltests |

```
npm install
npm test        # Regeltests
npm start       # danach http://127.0.0.1:8080 öffnen
```

Noch nicht vorhanden: Anmeldung, Mehrspieler, Editor, Shop und Originaltöne.

Gleisdaten von Rottenburg (`stellwerke/rottenburg.json`): © OpenStreetMap-Mitwirkende, [ODbL 1.0](https://www.openstreetmap.org/copyright). Annahmen stehen dort im Feld `annahmen`.

Das Windows-Programm baut und prüft `.github/workflows/windows.yml`. Der Lasttest des Gleisbilds startet mit `?fenster=messung`.
