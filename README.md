# Stellwerk-Plattform

Simulation eines elektronischen Stellwerks (Bauarten L90 und Siemens). Trainings- und Unterhaltungssoftware, nicht zum Steuern echter Anlagen.
Keine Verbindung zur Deutschen Bahn oder zu Stellwerksherstellern.

| Ordner | Inhalt |
| --- | --- |
| `kern/` | Stellwerkslogik ohne Bildschirm und ohne Wissen über Spieler |
| `profile/` | Bauartprofil: Befehle, KF-Pflicht, Farben |
| `stellwerke/` | Stellwerke als Datenpakete, ohne Programmcode |
| `werkzeuge/` | Erzeugt Rottenburg (Neckar), den erfundenen Testbahnhof Lindental und das erfundene Übungsstellwerk Testhausen |
| `server/` | Konten und Rollen, führt den Kern aus, prüft jeden Befehl, speichert den Spielstand |
| `oberflaeche/` | Gleisbild und Bedienfenster |
| `base44/` | Datentabellen und Regeln der Konten bei Base44 |
| `betrieb/` | Eigenen Kontodienst auf einem Server einrichten |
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

Ohne Konto gibt es kein Spiel. Rollen, Freischaltungen und Preise vergibt der Administrator im Hauptmenü unter „Verwaltung“. Es gibt zwei Betriebsarten:

- **Testbetrieb:** Die Konten liegen in `konten.sqlite` auf diesem Rechner, der 6-stellige Code wird angezeigt statt verschickt.
- **Zentral:** Ein Konto gilt auf jedem Rechner, Codes kommen per Mail, dazu gibt es die Anmeldung über Google und andere im Browser. Wer angemeldet bleibt, kann 14 Tage ohne Internet spielen. Spielstände bleiben auf dem Rechner.

Zentral läuft das Programm, wenn `dienst.json` im Hauptordner liegt. Zurzeit zeigt sie auf die App bei Base44. Mit der Umgebungsvariable `DIENST=null` startet trotzdem der Testbetrieb. Die Datei enthält kein Geheimnis und wählt einen von zwei Wegen:

| Weg | `dienst.json` | Einrichtung |
| --- | --- | --- |
| Base44, kostenlos zum Start (`server/base44.ts`) | `{ "base44": { "app": "KENNUNG", "adresse": "https://NAME.base44.app", "anbieter": ["Google"] } }` | [base44/EINRICHTEN.md](base44/EINRICHTEN.md) |
| Eigener Server (`server/kontodienst.ts`, im Programm `server/fern.ts`) | `{ "adresse": "https://konto.DOMAIN" }` | [betrieb/LIESMICH.md](betrieb/LIESMICH.md) |

Bei Base44 entscheiden allein die Regeln in `base44/entities`, was jemand lesen und ändern darf. Dort lässt sich nicht prüfen, ob ein Benutzername schon vergeben ist, Moderatoren haben noch keine eigenen Rechte, und weitere Administratoren ernennt man in Base44. Zugangsdaten gehören nur auf den Server, nie in das Programm oder in dieses Repository.

### Kaufen und Schlüssel (nur mit Base44)

- **Kaufen:** „Kaufen“ legt eine Bestellung mit Nummer an und öffnet PayPal im Browser. Der Administrator schaltet nach dem Zahlungseingang frei. Der Verkauf ist zu, bis er in der Verwaltung mit der Händler-ID geöffnet wird.
- **Schlüssel:** Die Verwaltung erzeugt sie, jeder gilt einmal und bindet das Stellwerk an das Konto. Geprüft werden sie vom Programm des Administrators (`server/base44-verkauf.ts`), weil die kostenlose Version von Base44 keinen eigenen Code ausführt. Kein Spieler darf sich selbst freischalten.
- **Dateien:** Ein Stellwerk mit `geladen: true` in `server/katalog.ts` kommt nicht ins Programmpaket. Die Verwaltung lädt seine Datei hoch, jedes berechtigte Konto bekommt eine eigene Kopie. Auf dem Rechner liegt sie nur verschlüsselt.
- **Schutz prüfen:** `server/base44-schutz.ts` versucht mit einem normalen Konto alles, was nur der Administrator darf.

Grenzen: Zurzeit liegen beide Stellwerke im Programm. Wer ein Stellwerk kosten lassen will, setzt `geladen`. Wer berechtigt ist und sich auskennt, kann den Inhalt aus dem laufenden Programm kopieren. Mehrere Leute mit einem gemeinsamen Konto werden nicht erkannt. Kaufen ist noch nicht mit dem echten PayPal geprüft. Mit der echten App bei Base44 sind Erreichbarkeit, abgelehnte Anmeldung und der Schreibschutz ohne Konto geprüft, Registrierung, Codes, Google und Verwaltung bisher nur gegen Nachbauten.

## Stellwerks-Creator

Administratoren und Ersteller (Rolle `entwickler`) finden im Hauptmenü die Seite „Stellwerks-Creator“. Dort zeichnen sie Gleise, tragen den Fahrplan ein und spielen den Entwurf zur Probe.

- **Bauplan** (`kern/bauplan.ts`): was der Ersteller zeichnet und einträgt. Fremde Pläne liest nur `liesPlan`, es lehnt alles Unbekannte ab.
- **Umrechnung** (`kern/werkstatt.ts`): macht daraus Weichen, Abschnitte, Signale, Fahrstraßen mit Durchrutschweg, Flankenschutz und Schutzweichen, das Gleisbild beider Bauarten und den Fahrplan. Fehler nennt sie mit Ort oder Zug.
- **Probefahrt** (`kern/lenker.ts`): bedient das Stellwerk einen ganzen Tag lang selbst und meldet Züge, die hängen bleiben oder zu spät kommen.
- **Editor** (`oberflaeche/werkstatt.ts`), Seite im Hauptmenü (`oberflaeche/creator.ts`), Entwürfe je Konto auf dem Rechner (`server/werkstatt.ts`).
- **Veröffentlichen** (`server/base44-werkstatt.ts`, nur mit Base44): Ersteller reichen den Bauplan ein. Der Administrator testet ihn, legt den Preis fest und veröffentlicht ihn. Das spielbare Paket errechnet immer das Programm des Administrators. Danach gelten Shop, Kauf und Schlüssel wie bei jedem Stellwerk.

Grenzen: ein Bahnhof je Stellwerk, keine Gleiskreuzungen, keine Haltepunkte auf der Strecke, der Fahrplan gilt an allen Tagen gleich.

## Funk und Telefon

Der Knopf „Funk“ öffnet das Funkgerät als eigenes Fenster, das sich auf jeden Monitor legen lässt. Alle Nebenfenster merken sich im Programm ihren Platz. Der Aufbau folgt dem Foto eines ortsfesten GSM-R-Fernsprechers (vermutlich Dicora-S), unleserliche Beschriftungen sind Annahmen. Lokführer, Nachbarstellwerke, Instandhaltung und Bauleitung antworten nach dem wirklichen Zustand im Stellwerk. Aufträge werden wiederholt und gelten erst nach der Bestätigung. Ohne Mikrofon gehen angeklickte oder getippte Sätze. Das Gespräch wird nicht mitgeschrieben, wie am echten Gerät: Wer etwas überhört, sagt „Bitte wiederholen“.

- `kern/sprache.ts` versteht und bildet Sätze, `kern/funk.ts` führt Gespräche, `server/sprachdienst.ts` hört und spricht in einem eigenen Prozess.
- Spracherkennung und Stimmen brauchen einmalig ein Sprachpaket (rund 620 MB, mit dem früheren Paket nur 129 MB), das das Programm auf Knopfdruck lädt und prüft. Danach läuft alles ohne Internet, Gesprochenes verlässt den Rechner nicht und wird nicht gespeichert.
- Wortlaute nach den veröffentlichten Regeln der DB InfraGO, Stand 13.12.2026: [Kommunikation 408.0056](https://www.dbinfrago.com/resource/blob/13699604/81761629b68538dd6580a72333008147/Ril-408-0051-56-INB-2027-data.pdf), [Zugmeldungen 408.0221, Befehle 408.0411, Nothaltauftrag 408.0581](https://www.dbinfrago.com/resource/blob/13701012/4b291ee6caf8d8e55f9af5aa62f38e0b/Richtliniengruppe-408-01-06-ab-13-12-2026-data.pdf), [Rangieren 408.48](https://www.dbinfrago.com/resource/blob/13699598/259287d997bffa4da6258c028af91ae7/Ril-408-48-INB-2027-data.pdf). Für Gleiswechsel, Auskünfte und den Rangierauftrag gibt es dort keinen festen Wortlaut, diese Sätze sind selbst formuliert. Rufnummern der Nachbarn und Namen sind erfunden.
- Zugmeldungen gibt es nur mit Tübingen und Horb. Zwischen Bahnhöfen desselben Fahrdienstleiters sind sie nicht nötig (408.0221, 1 (7)).

Der Knopf „Befehle“ öffnet den Befehlsvordruck (`kern/befehle.ts`, `oberflaeche/befehl.ts`) mit den Feldern des [Vordrucks 408.0411V01](https://www.dbinfrago.com/resource/blob/13639966/f20351f727f6ac5d87e468b0500a1182/Befehlsheft-Vordruck-408-0411V01_408-2411V01-data.pdf), selbst gezeichnet. Diktiert wird über Funk, der Zug muss halten. Auf die Fahrt wirken die Befehle 1, 3, 4, 5, 6 und 8 (5 und 6 für die ganze genannte Strecke, Angaben zu km und Signal nur als Text). Die übrigen werden diktiert und wiederholt, ändern aber die Fahrt nicht. Befehle für LZB und ETCS lehnt der Tf ab. Das Regelwerk ist urheberrechtlich geschützt: vor einer Veröffentlichung klären.

Fremde Teile: sherpa-onnx (Apache 2.0, enthält eSpeak NG unter GPL 3.0), Spracherkennung NVIDIA Parakeet TDT 0.6b v3 (CC BY 4.0), zehn Stimmen von Supertonic 3 (Programm MIT, Modell BigScience OpenRAIL-M: gewerblich erlaubt, mit Nutzungsregeln, die an Nutzer weitergegeben werden müssen, unter anderem der Hinweis auf erzeugte Stimmen). Vor einem Verkauf müssen die Lizenzen von eSpeak NG und Supertonic geprüft werden.

## RIS-Eingabe

Der Knopf „RIS“ öffnet die Reisendeninformation als eigenes Fenster, nachgebaut nach dem Bildschirmfoto im [Überblick zum RIS-Eingabetool](https://www.dbinfrago.com/resource/blob/11199726/f2032d58092d39dceed13de3d63ef6fe/ueberblick_ris-eingabetool-data.pdf), ohne Logo und Hintergrundbild der Bahn: Fahrt suchen, Prognose, Ausfall, Haltausfall, Gleiswechsel, Grund, Qualitätsmangel, Mitarbeiterkommunikation und Störung. Der Status eines Zuges kommt aus seiner letzten IST-Meldung, im Fahrtverlauf als Balken mit Uhrzeit, Abweichung und Betriebsstelle, für die Halte danach gilt die Prognose (Regeln nach dem [Handbuch der IRIS-Webschnittstelle](https://www.deutschebahn.com/resource/blob/264410/89da627c6479767dad8d2653d08c1efa/benutzerhandbuch_webschnittstelle_iris-data.pdf)). Empfänger und Vorlagen der Mitarbeiterkommunikation sind selbst gestaltet. Regeln in `kern/ris.ts`. Schlüssel und Texte der Gründe stammen aus der freien Liste von [Travel::Status::DE::IRIS](https://github.com/derf/Travel-Status-DE-IRIS). Zusatzhalte, Sonderzüge, Anschlüsse und Zugvereinigungen fehlen noch.

## LeiDis

Der Knopf „LeiDis“ öffnet das Leitsystem zur Netzdisposition als eigenes Programmfenster (`kern/leidis.ts`, `oberflaeche/leidis/`): Streckenspiegel, Zeit-Weg-Linien, Knotengrafik, Netzübersicht, Datenerfassung, Knotentabelle, Soll-Ist-Abweichung, Bahnhofsgrafik, Anschlusskonflikte, Störfallübersicht und Fahrplan. Jede Anwendung lässt sich als eigenes Fenster ablösen.

Vorlagen: [Bedienerhandbuch LeiDis-NK Basisversion](https://www.dbinfrago.com/resource/blob/12609392/c8ac3a81c9f65e0eb6f26b01d011c1c2/2023_48_Bedienerhandbuch-LeiDis-NK-Basisversion_neu-data.pdf), [Produktbeschreibung Premiumversion](https://www.dbinfrago.com/resource/blob/12984424/2cddfd9ed06cb9d7224ea89534f69c51/Produktbeschreibung-LeiDis-NK-Premiumversion-data.pdf) und das Foto eines Arbeitsplatzes für die Linienfarben. Alles ist selbst gezeichnet, ohne Logos.

Verspätungen: Ab 90 s Zusatzverspätung ist eine Kodierung fällig. Die Liste ist vollständig nach [Ril 420.9001A01](https://www.dbinfrago.com/resource/blob/13699988/d024024355ab97246194fc04375bf9b7/INB-2027-Anlage-5-7-2-1-data.pdf), gültig ab 13.12.2026. Bei 91 bis 94 gehört die Nummer des verursachenden Zuges dazu.

Prognose: Die letzte Meldung wird mit planmäßigen Fahrzeiten, 30 s Mindestaufenthalt und 2 min Mindestwende fortgeschrieben. Überfällige Züge rücken mit der Uhr nach. Zwischen zwei Bahnhöfen liegt ein Gleis: Wer zuerst bereit ist, fährt zuerst, der andere wartet die Kreuzung ab.

Annahmen: Bedeutung der Linienfarben und des Fahrstatus (aus den Abbildungen abgeleitet), geschätzte Ankunfts- und Durchfahrzeiten, wo das Kursbuch keine nennt, gerundete Lage von Horb. Bahnhofsgrafik, Anschlusskonflikte und Störfallübersicht sind ohne Bildvorlage gestaltet. Anschlüsse sind bisher nur Wenden.

Noch nicht vorhanden: Mehrspieler und Originaltöne.

## Geräusche

`oberflaeche/klaenge.ts` berechnet die Töne des Bedienplatzes. Echte Aufnahmen in `oberflaeche/toene/` haben Vorrang. `oberflaeche/ton.ts` entscheidet aus der Lage, wann ein Ton kommt. Für den Funk: `klingeln(an)` und `daempfe(an)` aus `ton.ts`.

Gleisdaten von Rottenburg (`stellwerke/rottenburg.json`): © OpenStreetMap-Mitwirkende, [ODbL 1.0](https://www.openstreetmap.org/copyright). Annahmen stehen dort im Feld `annahmen`.

Fahrplan von Rottenburg (`werkzeuge/fahrplan-rottenburg.ts`): Kursbuch der Deutschen Bahn 2027, Tabelle 774, 13.12.2026 bis 11.12.2027, ohne kurzfristige Bauarbeiten. Rottenburg läuft in Echtzeit: Uhrzeit und Datum wie in Deutschland, ohne Zeitraffer und Pause. War niemand am Platz, hat die Automatik den Dienst geführt. Die Weiterverarbeitung braucht laut Kursbuch eine Genehmigung. Vor einer Veröffentlichung klären oder auf offene Daten umstellen.

Übungsstellwerk Testhausen (`werkzeuge/uebung.ts`, Fahrplan in `werkzeuge/fahrplan-uebung.ts`): Ort, Gleisplan und Fahrplan sind selbst erdacht. Ein Bahnhof mit vier Gleisen, Bahnübergang 25,1, Schlüssel S1 zum Sägewerk, Haltepunkt Mühlgrund. Es läuft in Echtzeit, der Fahrplan wiederholt sich jede Woche. Den Namen legt `NAME` fest, außerdem stehen er und die Beschreibung in `server/katalog.ts`, `werkzeuge/fahrplan-uebung.ts` und `werkzeuge/programmpaket.ts`.

Das Windows-Programm und die Installationsdatei (`huelle/installation.iss`) baut und prüft `.github/workflows/windows.yml`. Beide sind noch nicht signiert, Windows warnt deshalb beim ersten Start. Der Lasttest des Gleisbilds startet mit `?fenster=messung`.
