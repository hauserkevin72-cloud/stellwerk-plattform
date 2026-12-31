# Stellwerk-Plattform

Simulation eines elektronischen Stellwerks (Bauart Siemens). Trainings- und Unterhaltungssoftware, nicht zum Steuern echter Anlagen.
Keine Verbindung zur Deutschen Bahn oder zu Siemens.

| Ordner | Inhalt |
| --- | --- |
| `kern/` | Stellwerkslogik ohne Bildschirm und ohne Wissen über Spieler |
| `profile/` | Bauartprofil: Befehle, KF-Pflicht, Farben |
| `stellwerke/` | Stellwerke als Datenpakete, ohne Programmcode |
| `werkzeuge/` | Erzeugt den erfundenen Testbahnhof Lindental |
| `server/` | Führt den Kern aus, prüft jeden Befehl, speichert den Spielstand |
| `oberflaeche/` | Gleisbild und Bedienfenster |
| `huelle/` | Programm für Windows, Mac und Linux (Tauri) |
| `test/` | Automatische Regeltests |

```
npm install
npm test        # Regeltests
npm start       # danach http://127.0.0.1:8080 öffnen
```

Noch nicht vorhanden: Anmeldung, Mehrspieler, Editor, Shop, Töne, Bahnübergänge, Ersatz- und Vorsichtsignal.

Das Windows-Programm baut und prüft `.github/workflows/windows.yml`. Der Lasttest des Gleisbilds startet mit `?fenster=messung`.
