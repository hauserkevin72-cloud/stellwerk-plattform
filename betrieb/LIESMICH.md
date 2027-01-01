# Kontodienst auf einem Server betreiben

Nötig sind ein kleiner Linux-Server (1 GB Arbeitsspeicher reicht), eine Domain und ein Postfach mit SMTP-Zugang.

1. Beim Domainanbieter einen A-Eintrag anlegen, zum Beispiel `konto.stellbezirk.de`, der auf die IP-Adresse des Servers zeigt.
2. Auf dem Server Docker installieren und dieses Repository holen.
3. `./betrieb/einrichten.sh` starten und die Fragen beantworten. Passwörter stehen danach nur in `betrieb/.env` auf dem Server.
4. `cd betrieb && docker compose up -d --build`. Das Zertifikat für https holt Caddy selbst.
5. `https://konto.stellbezirk.de/api/stand` im Browser öffnen. Kommt eine Antwort, läuft der Dienst.
6. Im Hauptordner `dienst.json` mit `{ "adresse": "https://konto.stellbezirk.de" }` anlegen und das Programm neu bauen.

Manche Anbieter sperren für neue Server den Mailversand. Gebraucht wird Port 587.

**Google, Discord, Microsoft:** Ein Weg erscheint im Programm, sobald seine Schlüssel in `.env` stehen: `GOOGLE_ID` und `GOOGLE_GEHEIM`, ebenso `DISCORD_…` und `MICROSOFT_…`. Als Rücksprungadresse beim Anbieter eintragen: `https://konto.stellbezirk.de/rueckkehr/google` (`…/discord`, `…/microsoft`).

**Sicherung:** Der Dienst legt täglich eine Kopie in `daten/sicherungen` ab und behält 14. Sie liegen auf demselben Server, also regelmäßig eine Kopie woanders hin holen: `docker compose cp konten:/dienst/daten/sicherungen .`

**Neuer Stand:** `git pull && docker compose up -d --build`. Konten bleiben erhalten.
