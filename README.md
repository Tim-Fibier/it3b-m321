# M321 — Chat-App (Klasse IT3b)

Lernprojekt zum Modul **M321 Verteilte Systeme / Microservices**. Wir bauen gemeinsam eine
Chat-Anwendung aus mehreren Services, die über eine Message Queue miteinander reden und mit
docker-compose gestartet werden.

## Für Lernende: so startest du

1. Dieses Repository **forken** (Button «Fork» oben rechts).
2. Deinen Fork klonen:
   ```bash
   git clone https://github.com/<dein-benutzername>/it3b-m321.git
   cd it3b-m321
   ```
3. Voraussetzungen installieren: **Java 21**, **Maven**, **Docker Desktop**, **Git**.
4. Lokale Umgebungsdatei anlegen und die Werte anpassen:
   ```bash
   cp .env.example .env
   ```
5. Die Planung lesen (siehe unten) — erst verstehen, dann programmieren.

Alle Aufgaben werden in **deinem Fork** gelöst. Das Original-Repository bleibt die Referenz.

## Chat im Browser starten

Dafür genügt **Docker**. Java, Maven, Node und npm braucht es nicht; alles wird in Containern
gebaut.

```bash
cp .env.example .env             # einmalig: lokale Zugangsdaten
docker compose up -d --build     # startet alle Dienste, auch den gateway
```

Danach im Browser (aktueller Chrome) **http://localhost:8080** öffnen, einen Namen eingeben, einen
der drei Räume wählen und «Betreten». Für einen zweiten Teilnehmer ein zweites Fenster oder einen
zweiten Tab öffnen: Jeder Tab ist ein eigener Absender.

Tests der Oberfläche, ebenfalls in einem Container (Node und jsdom gibt es nur dort):

```bash
docker compose --profile test run --rm web-ui-test
```

Was die Oberfläche tut und warum, steht in der
[Spezifikation](docs/spec-chat-oberflaeche.md); wie sie gebaut wurde, im
[Umsetzungsplan](docs/plan-chat-oberflaeche.md).

## Bauen, testen, starten

```bash
mvn clean test                   # alle Java-Tests, RabbitMQ und PostgreSQL kommen per Testcontainers
cp .env.example .env             # einmalig: lokale Zugangsdaten
docker compose up -d --build     # RabbitMQ, chat-service, PostgreSQL, batch-writer und gateway im Netz chat-net
docker compose --profile test run --rm web-ui-test   # Tests der Chat-Oberfläche
bash scripts/scenarios.sh        # prüft die Szenarien S2 bis S8 aus Bewertung 1 am laufenden Stack
bash scripts/scenarios-live.sh   # prüft die Szenarien S2 bis S8 der Live-Zustellung (Bewertung 2)
```

Nur der `gateway` veröffentlicht einen Port auf den Host: **8080**. Er liefert die Oberfläche aus
und leitet alles unter `/api/` an den `chat-service` weiter. Alle anderen Dienste sind nur im
internen Netz `chat-net` erreichbar.

Mehrere `batch-writer` nebeneinander: `docker compose up -d --scale batch-writer=2`. Sie teilen
sich die Queue `chat.persist` (Competing Consumers).

Mehrere `chat-service` nebeneinander: `docker compose up -d --scale chat-service=2`. Hier ist es
umgekehrt: Jede Instanz legt ihre eigene Live-Queue `chat.live.<HOSTNAME>` am Fanout-Exchange
`chat.delivery` an und bekommt so jede Nachricht (Publish/Subscribe). Zurück auf eine Instanz geht
es mit `--scale chat-service=1`; die Queue der beendeten Instanz verschwindet dabei von selbst.

Live mitlesen über den gateway (`<RAUM>` eine UUID, die drei Räume der Oberfläche stehen in
[`web-ui/js/rooms.js`](web-ui/js/rooms.js)):

```bash
curl -sN "http://localhost:8080/api/stream?roomId=<RAUM>"
```

Oder von innen aus dem Netz `chat-net`, an einer bestimmten Instanz vorbei am gateway (`<IP>` aus
`docker inspect`):

```bash
docker run --rm --network chat-net curlimages/curl -sN "http://<IP>:8080/stream?roomId=<RAUM>"
```

## Was gebaut wird

| Baustein | Technologie | Aufgabe | Stand |
|---|---|---|---|
| chat-service | Spring Boot 3, Java 21 | Nimmt Nachrichten per `POST /messages` an, legt sie auf Queue und Fanout-Exchange. `GET /messages?roomId=…` liefert den Verlauf eines Raums: die neuesten 50, älteste zuerst | vorhanden |
| Live-Zustellung | im chat-service: SSE, RabbitMQ | `GET /stream?roomId=…` liefert die Nachrichten eines Raums als Server-Sent Events. Jede Instanz hat eine eigene, begrenzte Live-Queue (950 + 50 Prefetch, TTL 30 s). Mit `Last-Event-ID` holt ein Client verpasste Nachrichten aus der Tabelle `message` nach | vorhanden |
| rabbitmq | RabbitMQ 3.13 | Message Queue zwischen den Services | vorhanden |
| batch-writer | Spring Boot 3, Java 21 | Einziger Schreiber in die Datenbank: holt `chat.persist` in Paketen (500 Stück oder 200 ms), ein `INSERT` pro Paket, ACK nach dem COMMIT | vorhanden |
| postgres | PostgreSQL 16 | Speichert den Chat-Verlauf in der Tabelle `message`, Schema per Flyway aus dem batch-writer | vorhanden |
| keycloak | Keycloak | Login (OIDC) | folgt |
| gateway | nginx 1.27 | Einziger nach aussen offener Port (8080). Liefert die Web-UI aus und leitet `/api/` ohne Puffer an den chat-service weiter | vorhanden |
| Web-UI | Vanilla JavaScript (ES-Module, ohne Build-Schritt), statt des geplanten React | Browser-Client: Name und Raum wählen, Verlauf, Senden, Live-Stream mit Neuverbindung, Raumwechsel. Begründung der Wahl in der [Spezifikation](docs/spec-chat-oberflaeche.md) | vorhanden |

Alles unterhalb des Gateways läuft in einem internen Docker-Netzwerk und ist von aussen nicht
erreichbar.

## Dokumente

- [`PLANUNG.md`](PLANUNG.md) — Auftrag, Stack, Architektur, Nachrichtenfluss, Queues, Datenmodell,
  Umsetzungsreihenfolge. Das ist die Grundlage für alles Weitere.
- [`docs/design/2026-08-28-chat-app-planung.html`](docs/design/2026-08-28-chat-app-planung.html)
  — grafische Fassung der Planung, lokal im Browser öffnen.
- [`docs/plan-chat-service.md`](docs/plan-chat-service.md) — Schritt-für-Schritt-Plan, nach dem
  der `chat-service` gebaut wurde. Jeder Schritt mit Test.
- [`docs/spec-batch-writer.md`](docs/spec-batch-writer.md) — Spezifikation des `batch-writer`:
  Vertrag der Queue, Verhalten in jedem Fehlerfall, Datenmodell, Abnahmekriterien.
- [`docs/plan-batch-writer.md`](docs/plan-batch-writer.md) — Umsetzungsplan des `batch-writer`,
  elf Aufgaben, jede mit Test und eigenem Commit.
- [`docs/spec-live-zustellung.md`](docs/spec-live-zustellung.md) — Spezifikation der
  Live-Zustellung: Vertrag am Exchange und am Stream, Queues und ihre Grenzen, Verhalten in jedem
  Szenario, Abnahmekriterien.
- [`docs/plan-live-zustellung.md`](docs/plan-live-zustellung.md) — Umsetzungsplan der
  Live-Zustellung, zwölf Schritte, jeder mit Test und eigenem Commit, dazu der Vorversuch.
- [`docs/spec-chat-oberflaeche.md`](docs/spec-chat-oberflaeche.md) — Spezifikation der
  Chat-Oberfläche und des gateway: Technologie, Schnittstellen, Bildschirme, Verhalten in jedem
  Szenario, Abnahmekriterien.
- [`docs/plan-chat-oberflaeche.md`](docs/plan-chat-oberflaeche.md) — Umsetzungsplan der
  Chat-Oberfläche, fünfzehn Schritte, jeder mit Test, Prüfnotiz und eigenem Commit.
- [`CLAUDE.md`](CLAUDE.md) — Codestil-Regeln für dieses Projekt. Gelten auch für dich.
- [`docs/flipchart-chat-app.png`](docs/flipchart-chat-app.png) — das Flipchart aus der Lektion,
  von dem die Planung ausgeht.

## Codestil, kurz

Der Massstab ist: **kann eine lernende Person jede Zeile vorlesen und sagen, was sie tut?**

- Eine Anweisung pro Zeile, Zwischenresultate in benannte Variablen.
- `for`-Schleife statt Stream, `if` statt verschachteltem Ternary.
- Sprechende Namen in ganzen Wörtern.
- Über jeder Methode ein bis zwei Sätze: was sie tut und warum es sie gibt.
- Kommentare auf Deutsch, als Erklärung an eine Mitlernende.

Die vollständigen Regeln stehen in [`CLAUDE.md`](CLAUDE.md).
