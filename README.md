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

## RIS-Eingabe

Der Knopf „RIS“ öffnet die Reisendeninformation als eigenes Fenster, nachgebaut nach dem Bildschirmfoto im [Überblick zum RIS-Eingabetool](https://www.dbinfrago.com/resource/blob/11199726/f2032d58092d39dceed13de3d63ef6fe/ueberblick_ris-eingabetool-data.pdf), ohne Logo und Hintergrundbild der Bahn: Fahrt suchen, Prognose, Ausfall, Haltausfall, Gleiswechsel, Grund, Qualitätsmangel, Mitarbeiterkommunikation und Störung. Der Status eines Zuges kommt aus seiner letzten IST-Meldung, für die Halte danach gilt die Prognose (Regeln nach dem [Handbuch der IRIS-Webschnittstelle](https://www.deutschebahn.com/resource/blob/264410/89da627c6479767dad8d2653d08c1efa/benutzerhandbuch_webschnittstelle_iris-data.pdf)). Empfänger, Vorlagen und Lesebestätigung der Mitarbeiterkommunikation sind selbst gestaltet. Regeln in `kern/ris.ts`. Schlüssel und Texte der Gründe stammen aus der freien Liste von [Travel::Status::DE::IRIS](https://github.com/derf/Travel-Status-DE-IRIS). Zusatzhalte, Sonderzüge, Anschlüsse und Zugvereinigungen fehlen noch.

## LeiDis

Der Knopf „LeiDis“ öffnet das Leitsystem zur Netzdisposition als eigenes Programmfenster (`kern/leidis.ts`, `oberflaeche/leidis/`): Streckenspiegel, Zeit-Weg-Linien, Knotengrafik, Netzübersicht, Datenerfassung, Knotentabelle, Soll-Ist-Abweichung, Bahnhofsgrafik, Anschlusskonflikte, Störfallübersicht und Fahrplan. Jede Anwendung lässt sich als eigenes Fenster ablösen.

Vorlagen: [Bedienerhandbuch LeiDis-NK Basisversion](https://www.dbinfrago.com/resource/blob/12609392/c8ac3a81c9f65e0eb6f26b01d011c1c2/2023_48_Bedienerhandbuch-LeiDis-NK-Basisversion_neu-data.pdf), [Produktbeschreibung Premiumversion](https://www.dbinfrago.com/resource/blob/12984424/2cddfd9ed06cb9d7224ea89534f69c51/Produktbeschreibung-LeiDis-NK-Premiumversion-data.pdf) und das Foto eines Arbeitsplatzes für die Linienfarben. Alles ist selbst gezeichnet, ohne Logos.

Prognose: Die letzte Meldung wird mit planmäßigen Fahrzeiten, 30 s Mindestaufenthalt und 2 min Mindestwende fortgeschrieben. Überfällige Züge rücken mit der Uhr nach. Zwischen zwei Bahnhöfen liegt ein Gleis: Wer zuerst bereit ist, fährt zuerst, der andere wartet die Kreuzung ab.

Annahmen: Bedeutung der Linienfarben und des Fahrstatus (aus den Abbildungen abgeleitet), geschätzte Ankunfts- und Durchfahrzeiten, wo das Kursbuch keine nennt, gerundete Lage von Horb, unvollständige Liste der Verspätungsursachen. Bahnhofsgrafik, Anschlusskonflikte und Störfallübersicht sind ohne Bildvorlage gestaltet. Anschlüsse sind bisher nur Wenden.

Noch nicht vorhanden: Mehrspieler, Editor, Shop und Originaltöne.

## Geräusche

`oberflaeche/klaenge.ts` berechnet die Töne des Bedienplatzes. Echte Aufnahmen in `oberflaeche/toene/` haben Vorrang. `oberflaeche/ton.ts` entscheidet aus der Lage, wann ein Ton kommt. Für den Funk: `klingeln(an)` und `daempfe(an)` aus `ton.ts`.

Gleisdaten von Rottenburg (`stellwerke/rottenburg.json`): © OpenStreetMap-Mitwirkende, [ODbL 1.0](https://www.openstreetmap.org/copyright). Annahmen stehen dort im Feld `annahmen`.

Fahrplan von Rottenburg (`werkzeuge/fahrplan-rottenburg.ts`): Kursbuch der Deutschen Bahn 2027, Tabelle 774, 13.12.2026 bis 11.12.2027, ohne kurzfristige Bauarbeiten. Rottenburg läuft in Echtzeit: Uhrzeit und Datum wie in Deutschland, ohne Zeitraffer und Pause. War niemand am Platz, hat die Automatik den Dienst geführt. Die Weiterverarbeitung braucht laut Kursbuch eine Genehmigung. Vor einer Veröffentlichung klären oder auf offene Daten umstellen.

Das Windows-Programm baut und prüft `.github/workflows/windows.yml`. Der Lasttest des Gleisbilds startet mit `?fenster=messung`.
