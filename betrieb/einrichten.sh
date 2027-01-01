#!/bin/sh
# Fragt alles ab, was der Kontodienst braucht, und schreibt es nach betrieb/.env. Die Angaben bleiben auf diesem Server.
set -eu
cd "$(dirname "$0")"
if [ -e .env ]; then echo "betrieb/.env gibt es schon. Zum Neuanlegen zuerst löschen."; exit 1; fi
frage() { printf '%s: ' "$1" >&2; read -r x; printf '%s' "$x"; }
domain=$(frage 'Adresse des Dienstes, zum Beispiel konto.stellbezirk.de')
name=$(frage 'Dein Name für das Impressum'); strasse=$(frage 'Straße und Hausnummer'); ort=$(frage 'Postleitzahl und Ort'); kontakt=$(frage 'E-Mail-Adresse für das Impressum')
admin=$(frage 'Deine E-Mail-Adresse als Administrator im Spiel')
host=$(frage 'Postausgangsserver (SMTP), zum Beispiel smtp.ionos.de'); nutzer=$(frage 'Benutzername des Postfachs'); absender=$(frage 'Absenderadresse der Codes')
printf 'Passwort des Postfachs (wird nicht angezeigt): ' >&2; [ -t 0 ] && stty -echo; read -r passwort; [ -t 0 ] && stty echo; echo >&2
url() { printf '%s' "$1" | python3 -c 'import sys, urllib.parse as u; print(u.quote(sys.stdin.read(), safe=""), end="")'; }
klein() { printf '%s' "$1" | python3 -c 'import sys, unicodedata as n; print(n.normalize("NFKC", sys.stdin.read().strip()).lower(), end="")'; }
umask 077
{
  printf '%s\n' "ADRESSE=https://$domain"
  printf '%s\n' "BETREIBER=$name\\n$strasse\\n$ort\\nE-Mail: $kontakt"
  printf '%s\n' "HAUPTADMIN_SHA256=$(klein "$admin" | sha256sum | cut -d' ' -f1)"
  printf '%s\n' "SMTP_URL=smtp://$(url "$nutzer"):$(url "$passwort")@$host:587"
  printf '%s\n' "SMTP_ABSENDER=Stellbezirk <$absender>"
} > .env
echo "Fertig. Jetzt starten mit: docker compose up -d --build"
