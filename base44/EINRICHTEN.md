# Zentrale Konten bei Base44 einrichten

1. Bei Base44 ein Konto anlegen und eine neue App erstellen. Wer die App anlegt, ist im Spiel der Administrator.
2. Den folgenden Text vollständig in den Chat von Base44 kopieren und abschicken.
3. Die App veröffentlichen und auf „öffentlich“ stellen, mit Anmeldung über E-Mail und Google.
4. Kennung und Adresse der App in `dienst.json` eintragen (siehe README). Die Kennung steht in der Adresszeile des Editors nach `/apps/`.

## Text für Base44

Create an app named "Stellbezirk". It is the account backend for a desktop program that uses the Base44 API directly. Create exactly the four entities below, including every `rls` rule at entity level and at field level, without changes. Do not add sample data, other entities or backend functions. Do not change the built-in User entity. The app is public, anyone can register with email and password (email verification on) or with Google. The only page is a simple German start page that says: "Stellbezirk – Simulation elektronischer Stellwerke. Dein Konto verwaltest du im Programm."

```json
{
  "name": "Angebot",
  "type": "object",
  "properties": {
    "stellwerk": { "type": "string" },
    "frei": { "type": "boolean", "description": "Kostenlos für alle" },
    "cent": { "type": "number", "description": "Preis in Cent" }
  },
  "required": ["stellwerk", "frei", "cent"],
  "rls": { "create": { "user_condition": { "role": "admin" } }, "read": true, "update": { "user_condition": { "role": "admin" } }, "delete": { "user_condition": { "role": "admin" } } }
}
```

```json
{
  "name": "Besitz",
  "type": "object",
  "properties": {
    "nutzer_id": { "type": "string", "description": "id des Nutzers, dem das Stellwerk gehört" },
    "stellwerk": { "type": "string" },
    "herkunft": { "type": "string", "enum": ["freigeschaltet", "kauf"] },
    "beleg": { "type": "string", "description": "Nummer der Zahlung" }
  },
  "required": ["nutzer_id", "stellwerk", "herkunft"],
  "rls": {
    "create": { "user_condition": { "role": "admin" } },
    "read": { "$or": [{ "data.nutzer_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] },
    "update": { "user_condition": { "role": "admin" } },
    "delete": { "user_condition": { "role": "admin" } }
  }
}
```

```json
{
  "name": "Nutzung",
  "type": "object",
  "properties": {
    "stellwerk": { "type": "string" },
    "sekunden": { "type": "number" },
    "zuege": { "type": "number" }
  },
  "required": ["stellwerk", "sekunden", "zuege"],
  "rls": {
    "create": true,
    "read": { "$or": [{ "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] },
    "update": { "created_by_id": "{{user.id}}" },
    "delete": { "$or": [{ "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] }
  }
}
```

```json
{
  "name": "Spieler",
  "type": "object",
  "properties": {
    "name": { "type": "string", "description": "Benutzername" },
    "zugestimmt": { "type": "string", "description": "Zeitpunkt der Zustimmung zu den Nutzungsbedingungen" },
    "loeschen": { "type": "boolean", "description": "Der Spieler möchte sein Konto löschen lassen" },
    "rolle": { "type": "string", "enum": ["benutzer", "moderator", "entwickler"], "rls": { "write": { "user_condition": { "role": "admin" } } } },
    "gesperrt": { "type": "boolean", "rls": { "write": { "user_condition": { "role": "admin" } } } }
  },
  "required": ["name"],
  "rls": {
    "create": true,
    "read": { "$or": [{ "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] },
    "update": { "$or": [{ "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] },
    "delete": { "user_condition": { "role": "admin" } }
  }
}
```

## Zweiter Text: Tabellen für Kaufen und Schlüssel

Diesen Text ebenso in den Chat von Base44 kopieren.

Add exactly the four entities below to the app, including every `rls` rule at entity level and at field level, without changes. Do not change the existing entities, the User entity, the page or any setting. Do not add sample data, other entities, pages or backend functions.

```json
{
  "name": "Anfrage",
  "type": "object",
  "properties": {
    "art": { "type": "string", "enum": ["kauf", "schluessel"] },
    "stellwerk": { "type": "string" },
    "code": { "type": "string", "description": "Eingegebener Schlüssel" },
    "nummer": { "type": "string", "description": "Bestellnummer, steht auch in der PayPal-Zahlung" },
    "cent": { "type": "number", "description": "Preis bei der Bestellung in Cent" },
    "zustand": { "type": "string", "enum": ["erledigt", "abgelehnt"], "rls": { "write": { "user_condition": { "role": "admin" } } } },
    "grund": { "type": "string", "rls": { "write": { "user_condition": { "role": "admin" } } } }
  },
  "required": ["art"],
  "rls": {
    "create": true,
    "read": { "$or": [{ "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] },
    "update": { "user_condition": { "role": "admin" } },
    "delete": { "user_condition": { "role": "admin" } }
  }
}
```

```json
{
  "name": "Schluessel",
  "type": "object",
  "properties": {
    "code": { "type": "string" },
    "stellwerk": { "type": "string" },
    "notiz": { "type": "string" },
    "nutzer_id": { "type": "string", "description": "id des Nutzers, der den Schlüssel eingelöst hat" }
  },
  "required": ["code", "stellwerk"],
  "rls": {
    "create": { "user_condition": { "role": "admin" } },
    "read": { "user_condition": { "role": "admin" } },
    "update": { "user_condition": { "role": "admin" } },
    "delete": { "user_condition": { "role": "admin" } }
  }
}
```

```json
{
  "name": "Kasse",
  "type": "object",
  "properties": {
    "paypal": { "type": "string", "description": "Händler-ID bei PayPal, kein Geheimnis" },
    "offen": { "type": "boolean", "description": "Verkauf geöffnet" }
  },
  "required": ["paypal", "offen"],
  "rls": { "create": { "user_condition": { "role": "admin" } }, "read": true, "update": { "user_condition": { "role": "admin" } }, "delete": { "user_condition": { "role": "admin" } } }
}
```

```json
{
  "name": "Stellwerksdatei",
  "type": "object",
  "properties": {
    "stellwerk": { "type": "string" },
    "nutzer_id": { "type": "string", "description": "id des Nutzers, dem diese Kopie gehört, oder vorlage" },
    "daten": { "type": "string" }
  },
  "required": ["stellwerk", "nutzer_id", "daten"],
  "rls": {
    "create": { "user_condition": { "role": "admin" } },
    "read": { "$or": [{ "data.nutzer_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] },
    "update": { "user_condition": { "role": "admin" } },
    "delete": { "user_condition": { "role": "admin" } }
  }
}
```

## Dritter Text: Tabellen für den Stellwerks-Creator

Diesen Text ebenso in den Chat von Base44 kopieren. Der zweite Text muss vorher eingefügt sein.

Add exactly the three entities below to the app, including every `rls` rule at entity level and at field level, without changes. Do not change the existing entities, the User entity, the page or any setting. Do not add sample data, other entities, pages or backend functions.

```json
{
  "name": "Einreichung",
  "type": "object",
  "properties": {
    "stellwerk": { "type": "string" },
    "name": { "type": "string" },
    "daten": { "type": "string", "description": "Bauplan, gepackt" },
    "zustand": { "type": "string", "enum": ["veroeffentlicht", "abgelehnt"], "rls": { "write": { "user_condition": { "role": "admin" } } } },
    "grund": { "type": "string", "rls": { "write": { "user_condition": { "role": "admin" } } } }
  },
  "required": ["stellwerk", "name", "daten"],
  "rls": {
    "create": true,
    "read": { "$or": [{ "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] },
    "update": { "user_condition": { "role": "admin" } },
    "delete": { "$or": [{ "created_by_id": "{{user.id}}" }, { "user_condition": { "role": "admin" } }] }
  }
}
```

```json
{
  "name": "Katalog",
  "type": "object",
  "properties": {
    "stellwerk": { "type": "string" },
    "name": { "type": "string" },
    "art": { "type": "string" },
    "text": { "type": "string" },
    "autor": { "type": "string", "description": "Benutzername des Erstellers" },
    "autor_id": { "type": "string" },
    "aktiv": { "type": "boolean", "description": "Im Angebot" }
  },
  "required": ["stellwerk", "name", "aktiv"],
  "rls": { "create": { "user_condition": { "role": "admin" } }, "read": true, "update": { "user_condition": { "role": "admin" } }, "delete": { "user_condition": { "role": "admin" } } }
}
```

```json
{
  "name": "Freidatei",
  "type": "object",
  "properties": {
    "stellwerk": { "type": "string" },
    "daten": { "type": "string", "description": "Kostenloses Stellwerk, gepackt" }
  },
  "required": ["stellwerk", "daten"],
  "rls": { "create": { "user_condition": { "role": "admin" } }, "read": true, "update": { "user_condition": { "role": "admin" } }, "delete": { "user_condition": { "role": "admin" } } }
}
```

## Danach

Im Hauptmenü unter „Verwaltung“ mit einem zweiten, normalen Konto „Schutz prüfen“ ausführen. Erst wenn alle Versuche abgewiesen werden, den Verkauf öffnen.
