# Chat-Oberfläche — Umsetzungsplan

**Ziel:** Zwei Browserfenster unter `http://localhost:8080` chatten miteinander. Ein `gateway`
(nginx) ist der einzige offene Port, liefert die Seite aus `web-ui/` aus und leitet `/api/…` an den
`chat-service` weiter. Die Seite zeigt den Verlauf eines Raums, sendet, zeigt live, was die anderen
schreiben, und verbindet sich nach einem Abbruch selbst neu, ohne etwas zu verpassen oder doppelt
zu zeigen.

**Spec:** [`spec-chat-oberflaeche.md`](spec-chat-oberflaeche.md). Die Abnahmekriterien A1–A15
stehen dort.

**Tech-Stack:** Vanilla JavaScript mit ES-Modulen (ohne Bundler, ohne Build), HTML, CSS, nginx
1.27 als `gateway`. Tests der Oberfläche mit `node --test` (Node 22) und `jsdom`, ausgeführt in
einem Docker-Container. Backend wie bisher: Java 21, Spring Boot 3.5, JUnit 5, Testcontainers.

## Spielregeln für diesen Plan

- Die KI schreibt den Code, ich gebe pro Schritt den Auftrag, lese das Ergebnis, lasse den Test
  laufen und prüfe im Browser, bevor ich committe.
- Nach jedem Schritt stellt mir die KI vor dem Commit 2–3 Fragen zum neuen Code
  (`.claude/rules/grill-regeln.md`). Meine Antworten fliessen in das Feld „Geprüft und
  korrigiert“.
- Dieser Plan ist committet und gepusht, bevor Schritt 1 beginnt. Danach bleibt der Text stehen.
  Muss ich umplanen, kommt die Änderung als eigener Eintrag mit Änderungsgrund im Abschnitt
  „Änderungen am Plan“ dazu, in einem eigenen Commit.
- Einzige Ausnahme: Das Feld „Geprüft und korrigiert“ fülle ich nach jedem Schritt aus.
- Ein Schritt, ein Thema, ein Commit. Message deutsch, Commits der KI tragen ihre
  `Co-Authored-By`-Zeile.
- Regeln aus `CLAUDE.md`, sinngemäss auch für JavaScript: Code englisch, Kommentare deutsch,
  Kommentar über jedem Modul und jeder Funktion, sprechende Namen, keine verschachtelten Aufrufe,
  kurze Funktionen.
- Fremder Text (Nachricht **und** Absendername) kommt nur über `textContent` oder
  `createTextNode` in die Seite. `innerHTML` mit Daten vom Server gibt es nirgends.

## Entscheide, auf denen der Plan aufbaut

Diese Punkte sind in der Spezifikation begründet. Ändert sich dort einer, ändert sich der Plan.

| Thema | Entscheid |
|---|---|
| Technologie | Vanilla JavaScript, ES-Module direkt im Browser, kein Build-Schritt |
| Auslieferung | Der `gateway` (nginx) liefert die Dateien selbst aus, kein eigener `web-ui`-Container |
| Port | Nur der `gateway` veröffentlicht einen Port: `8080:80` |
| Pfade | `/` statische Dateien, `/api/…` an `chat-service:8080`, das Präfix `/api` wird entfernt |
| Proxy für den Stream | `proxy_buffering off`, `proxy_http_version 1.1`, `Connection ""`, `proxy_read_timeout` deutlich über dem Herzschlag von 15 s |
| Namensauflösung | `resolver 127.0.0.11 valid=10s` und der Dienstname in einer Variablen: nginx startet auch ohne `chat-service` und findet ihn nach einem Neustart wieder |
| Backend | Einzige Änderung: `GET /messages?roomId=…` liefert die neuesten 50 Nachrichten, älteste zuerst. Sonst bleibt alles unverändert |
| Stream im Browser | `fetch` mit eigenem Parser statt `EventSource`, damit die Seite den Statuscode sieht und `Last-Event-ID` selbst setzt |
| Eigene Nachricht | erscheint nur über den Stream, nicht nach dem `202` |
| Gegen Doppelte | ein `Set` der angezeigten IDs, dazu der Cursor `Last-Event-ID` bei jeder Neuverbindung |
| Neuverbindung | nach 1, 2, 4, 8 s, danach alle 10 s, ohne Ende. `409` und `400`: Verlauf neu laden, ohne ID verbinden. `502`, `503`, Netzfehler: später nochmals |
| Räume | feste Liste mit drei Räumen («Raum 1» bis «Raum 3») und festen UUIDs in einer JavaScript-Datei |
| Absender | Name eingetippt (nach `trim()` nicht leer, höchstens 50 Zeichen), `senderId` mit `crypto.randomUUID()` pro Tab in `sessionStorage` |
| Tests der Oberfläche | `node --test` mit `jsdom` als einziger npm-Abhängigkeit, im Container: `docker compose --profile test run --rm web-ui-test` |
| Extras | keine |

## Reihenfolge auf einen Blick

| # | Schritt | Commit | Warum an dieser Stelle |
|---|---|---|---|
| 1 | gateway mit Platzhalterseite | `feat: gateway mit nginx als einzigen offenen Port` | ohne gateway lässt sich nichts im Browser prüfen, und S1 hängt daran |
| 2 | Weiterleitung an den chat-service | `feat: gateway leitet /api an den chat-service weiter` | der Stream durch den Proxy ist das grösste Risiko (Puffer, Namensauflösung), darum früh und noch ohne Oberfläche mit `curl` prüfbar |
| 3 | Verlauf im Backend | `feat: GET /messages liefert die neuesten 50 Nachrichten eines Raums` | die einzige Backend-Änderung, unabhängig von der Oberfläche testbar |
| 4 | Nachricht sicher darstellen | `feat: Nachricht sicher als Text darstellen` | der Baustein, den jede spätere Anzeige braucht; bringt den Testlauf in Docker und den Pflichttest für S6 |
| 5 | Eintrittsbildschirm | `feat: Eintrittsbildschirm mit Name und Raumwahl` | der erste Bildschirm, den ein Benutzer sieht |
| 6 | Verlauf anzeigen | `feat: Verlauf eines Raums beim Betreten anzeigen` | S2, verbindet Schritt 3 mit Schritt 4 |
| 7 | Senden | `feat: Nachrichten senden mit Fehlermeldung` | S6 (leer) und S7; die Nachricht erscheint vorerst erst nach dem Neuladen über den Verlauf |
| 8 | SSE-Parser | `feat: Server-Sent Events aus einem fetch-Stream lesen` | reine Logik ohne Netz, darum einzeln testbar, bevor der Stream daran hängt |
| 9 | Live-Stream | `feat: neue Nachrichten live anzeigen` | S3, setzt 6, 7 und 8 voraus |
| 10 | Raumwechsel | `feat: Raum wechseln ohne Neuladen` | S4, erst wenn ein Stream offen ist, gibt es etwas zu schliessen |
| 11 | Neuverbindung | `feat: Neuverbindung mit Statusanzeige und Last-Event-ID` | S5, der heikelste Schritt, setzt einen funktionierenden Live-Weg voraus; bringt den Pflichttest gegen Doppelte |
| 12 | Layout | `style: Chat-Layout mit Umbruch langer Wörter` | S6 (2000 Zeichen); erst jetzt, weil alle Elemente der Seite stehen |
| 13 | Kommentar-Check | `test: Kommentar über jeder Funktion der Oberfläche prüfen` | S8, prüft den fertigen Code |
| 14 | README und Compose | `docs: Chat-Oberfläche im README beschreiben` | zuletzt, weil es den geprüften Stand beschreibt |
| 15 | Abnahme | `docs: Abnahme der Szenarien im Plan festhalten` | S1–S8 von Hand auf einem frischen Klon, so wie die Lehrperson prüft |

---

## Schritt 1: gateway mit Platzhalterseite (S1)

**Ziel:** Ein neuer Dienst `gateway` (nginx) veröffentlicht als einziger Dienst einen Port, `8080`,
und liefert unter `http://localhost:8080` eine Platzhalterseite aus `web-ui/index.html` aus.

**Warum an dieser Stelle:** Jeder spätere Schritt wird im Browser über `localhost:8080` geprüft.

**Auftrag an die KI:**
> Lege `gateway/Dockerfile` und `gateway/nginx.conf` an. Das Image basiert auf `nginx:1.27-alpine`,
> der Build-Kontext ist die Wurzel des Repos, kopiert werden nur `gateway/nginx.conf` und die Dateien
> der Seite aus `web-ui/` (vorerst nur eine schlichte `web-ui/index.html` mit einer Überschrift).
> nginx hört im Container auf Port 80. Ergänze `docker-compose.yml` um den Dienst `gateway` mit
> `ports: "8080:80"` im Netz `chat-net`, ohne `depends_on` auf den `chat-service`. Kein anderer
> Dienst bekommt einen Port. Passe in `scripts/scenarios-live.sh` die Prüfung von S2 an: Bisher
> verlangt sie 0 veröffentlichte Ports, neu genau einen, nämlich `8080` am `gateway`. Kommentiere
> Dockerfile und nginx-Konfiguration auf Deutsch.

**Test:** `docker compose up -d --build`; `curl -s -o /dev/null -w '%{http_code}' localhost:8080`
liefert `200`; `docker compose ps` zeigt nur beim `gateway` einen Port (`0.0.0.0:8080->80/tcp`).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `8080:80` bedeutet Host-Port 8080,
Container-Port 80. Den Port 80 legt `listen 80;` in `gateway/nginx.conf` fest; ich hatte zuerst die
Standardkonfiguration von nginx als Grund genannt. Kein `depends_on`, damit die Seite auch ohne
chat-service erscheint und in S7 eine Fehlermeldung zeigen kann. Die `COPY`-Pfade gelten ab dem
Build-Kontext `.`. Ergebnis: alle 5 Dienste laufen, `localhost:8080` liefert 200, eine unbekannte
Seite 404, nur der gateway veröffentlicht einen Port. Die angepasste Prüfung von S2 im Skript findet
genau diesen Port. Am Code nichts geändert.

---

## Schritt 2: Weiterleitung an den chat-service (S3, S5, S7)

**Ziel:** `/api/messages` und `/api/stream` kommen über den `gateway` beim `chat-service` an. Der
Stream kommt ohne Verzögerung durch, und nginx findet den `chat-service` auch nach einem Neustart.

**Warum an dieser Stelle:** Ein Stream, der im Proxy hängen bleibt, fiele sonst erst ganz am Schluss
auf. Hier ist er noch mit `curl` prüfbar, ohne dass Code der Oberfläche mitspielt.

**Auftrag an die KI:**
> Ergänze `gateway/nginx.conf` um `location /api/`. Das Präfix `/api` wird entfernt, der Rest des
> Pfads und die Query bleiben. Verwende `resolver 127.0.0.11 valid=10s` und den Ziel-Host in einer
> Variablen, damit nginx auch ohne laufenden `chat-service` startet und ihn nach einem Neustart neu
> auflöst. Beachte, dass `proxy_pass` mit einer Variablen das Präfix nicht selbst ersetzt. Für den
> Stream: `proxy_buffering off`, `proxy_cache off`, `proxy_http_version 1.1`,
> `proxy_set_header Connection ""` und `proxy_read_timeout 1h`. Der Header `Last-Event-ID` muss
> unverändert beim `chat-service` ankommen. Erkläre jede Einstellung in einem deutschen Kommentar,
> mit dem, was ohne sie passieren würde.

**Test:**
1. `curl -N "localhost:8080/api/stream?roomId=<uuid>"` zeigt sofort `:verbunden`.
2. Ein `POST localhost:8080/api/messages` in denselben Raum erscheint im ersten Terminal in unter
   2 s als `id:`/`data:`.
3. Mit `-H "Last-Event-ID: <id>"` holt der Stream nach, was nach dieser ID kam (der Header kommt durch).
4. `docker compose stop chat-service`: der POST liefert `502`. `docker compose start chat-service`:
   der POST liefert nach dem Start wieder `202`, ohne den `gateway` neu zu starten.
5. `docker compose restart gateway` bei gestopptem `chat-service`: nginx startet trotzdem.

**Geprüft und korrigiert:** Fragen zum Code beantwortet: Der `rewrite` macht aus
`/api/stream?roomId=…` den Pfad `/stream?roomId=…`, weil `proxy_pass` mit einer Variablen das
Präfix nicht selbst entfernt. Der `resolver` mit der Variablen lässt nginx auch ohne chat-service
starten und findet ihn nach einem Neubau unter der neuen IP. Zu `proxy_buffering off` hatte ich die
Lehrbuchantwort „sonst verzögert“ gegeben. Die Gegenprobe zeigte aber: Auch mit Puffer und auch mit
HTTP/1.0 kam ein Ereignis nach 0,1 s an. Die Kommentare in `nginx.conf` nennen darum das
Messergebnis und den eigentlichen Grund: Ohne Puffer reicht nginx jedes Stück sofort weiter, und
hängen bliebe der Stream erst, wenn ein weiteres Modul wie gzip sammelt. Abbrechen würde nginx einen
Stream ohne Daten nach 60 s (`proxy_read_timeout`); dagegen hilft der `:ping` alle 15 s. Ergebnis:
Ein Ereignis kommt über den gateway nach 0,1 s an, `Last-Event-ID` kommt durch (2 von 2
nachgeholt). Bei gestopptem chat-service liefert der POST 502, nach dem Start wieder 202 ohne
Neustart des gateway. nginx startet auch ohne chat-service.

---

## Schritt 3: Verlauf im Backend (S2)

**Ziel:** `GET /messages?roomId=…` im `chat-service` liefert die neuesten 50 Nachrichten des Raums
als JSON-Liste, älteste zuerst. Ohne Datenbank antwortet er mit `503`.

**Warum an dieser Stelle:** Die einzige Änderung am Backend, prüfbar mit den Werkzeugen aus
Bewertung 2, bevor die Oberfläche sie braucht.

**Auftrag an die KI:**
> Ergänze im `chat-service` den Endpunkt `GET /messages?roomId=<uuid>`. Das
> `MessageHistoryRepository` bekommt eine Abfrage, die die neuesten 50 Nachrichten des Raums nach
> `sent_at DESC, id DESC` holt (passt zum Index `idx_message_room_sent_at`); die Liste wird danach
> umgedreht, sodass die älteste zuerst kommt. Die Antwort sind die Felder aus `ChatMessage`. Fehlt
> `roomId` oder ist es keine UUID: `400`. Ist die Datenbank nicht erreichbar: `503` wie beim
> Nachholen in `StreamService`. Die 50 ist eine Konstante, kein Parameter. `POST /messages` und
> `/stream` bleiben unverändert. Tests gegen echte Datenbank mit Testcontainers, Regeln aus
> `CLAUDE.md` (keine Streams, keine verschachtelten Aufrufe).

**Test:** `MessageHistoryRepositoryIntegrationTest` erweitert: 55 Nachrichten in Raum A, 3 in Raum B
→ genau die neuesten 50 aus A, älteste zuerst, keine aus B; zwei Nachrichten mit gleichem `sent_at`
kommen in der Reihenfolge der `id`. Ein Controller-Test: `200` mit Liste, `400` ohne `roomId`, `503`
ohne Datenbank. Alle bisherigen Tests des `chat-service` bleiben grün.

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `DESC` mit `LIMIT 50` holt die neuesten
50, aufsteigend wären es die ältesten 50; das Umdrehen in Java ergibt die Reihenfolge älteste
zuerst. Ohne Datenbank wird die `DataAccessException` in `history` zu 503, damit die Oberfläche es
später nochmals versucht; die 400 kommt von Spring selbst, weil `roomId` Pflicht ist und eine UUID
sein muss. Gegenprobe: aufsteigend sortiert scheitern 2 Tests („expected A5 but was A49“).
Ergebnis: 55 Tests des chat-service grün (8 neu). Über den gateway liefert `GET /api/messages` 200
mit dem Verlauf älteste zuerst, ohne `roomId` 400, bei gestopptem `postgres` 503. Am Code nichts
geändert.

---

## Schritt 4: Nachricht sicher darstellen (S6, Testlauf)

**Ziel:** Eine Funktion baut aus einer Nachricht ein DOM-Element mit Absender, Uhrzeit (HH:MM in
Ortszeit) und Text, eigene und fremde mit unterschiedlicher Klasse. Fremder Text wird nie zu HTML.
Die Tests der Oberfläche laufen mit einem Befehl in Docker.

**Warum an dieser Stelle:** Jede spätere Anzeige (Verlauf, live, nach der Neuverbindung) benutzt
diese Funktion. Der Testlauf entsteht mit dem ersten Test, der etwas prüft.

**Auftrag an die KI:**
> Lege `web-ui/js/render.js` an mit einer Funktion, die aus einer Nachricht (`id`, `senderId`,
> `senderName`, `content`, `sentAt`) und der eigenen `senderId` ein Element baut: Absender, Uhrzeit
> als HH:MM in Ortszeit, Text. Eigene Nachrichten bekommen eine andere CSS-Klasse als fremde.
> `senderName` und `content` kommen nur über `textContent` ins Element, nie über `innerHTML`.
> Richte den Testlauf ein: `web-ui/package.json` mit `jsdom` als einziger Dev-Abhängigkeit und dem
> Skript `test` = `node --test`, `web-ui/package-lock.json`, `web-ui/Dockerfile.test` auf
> `node:22-alpine` mit `npm ci`, ein Dienst `web-ui-test` im Profil `test` in `docker-compose.yml`.
> Ergänze `.gitignore` um `node_modules/` und lege eine `.dockerignore` an, die `node_modules` aus
> den Images heraushält. Kommentar über jeder Funktion, auch in den Tests.

**Test:** `web-ui/test/render.test.js`: `<img src=x onerror=alert(1)>` als `content` und als
`senderName` → das Element enthält kein `<img>`, `textContent` zeigt den Text unverändert; eigene
und fremde Nachricht haben verschiedene Klassen; `sentAt` wird als HH:MM angezeigt.
Befehl: `docker compose --profile test run --rm web-ui-test`, grün.

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `textContent` setzt reinen Text,
`innerHTML` liest ihn als HTML. Das gilt auch für `senderName`, weil jeder Benutzer seinen Namen
selbst wählt. Das Profil `test` hält `web-ui-test` aus `docker compose up` heraus; sonst stünde
nach S1 ein beendeter Container in `docker compose ps`. Erst die Paketdateien und `npm ci`, dann
der Code: So bleibt die Schicht mit den Paketen im Cache, solange die Lock-Datei gleich bleibt.
`npm ci` installiert genau die Versionen aus `package-lock.json`. Gegenprobe: Mit `innerHTML`
statt `textContent` scheitert der Test für den Text. Ergebnis: 4 von 4 Tests grün im Container,
ohne Node oder npm auf dem Rechner; `web-ui/node_modules` entsteht lokal nicht. Am Code nichts
geändert.

---

## Schritt 5: Eintrittsbildschirm (S2)

**Ziel:** Unter `localhost:8080` erscheint Bildschirm 1 aus der Spezifikation: Name, drei Räume,
«Betreten». Ungültige Eingaben werden mit einer Meldung abgewiesen.

**Warum an dieser Stelle:** Der erste Bildschirm, den ein Benutzer sieht; ab hier ersetzt die echte
Seite den Platzhalter.

**Auftrag an die KI:**
> Ersetze den Platzhalter in `web-ui/index.html` durch die zwei Bildschirme aus der Spezifikation
> (der zweite vorerst leer) und lege `web-ui/style.css` an. `web-ui/js/rooms.js` enthält die feste
> Liste «Raum 1» bis «Raum 3» mit festen UUIDs. `web-ui/js/identity.js` liefert die `senderId`:
> aus `sessionStorage`, sonst neu mit `crypto.randomUUID()` erzeugt und gespeichert. Eine Funktion
> prüft den Namen: nach `trim()` nicht leer, höchstens 50 Zeichen; dazu muss ein Raum gewählt sein.
> Bei einem Fehler bleibt Bildschirm 1 stehen und zeigt eine verständliche Meldung.
> `web-ui/js/main.js` verbindet die Teile. Passe `gateway/Dockerfile` an, damit `style.css` und
> `js/` ausgeliefert werden, aber keine Tests und kein `package.json`.

**Test:** Unit-Tests: Namensprüfung (leer, nur Leerzeichen, 50 und 51 Zeichen); `senderId` bleibt
bei vorhandenem Eintrag gleich und wird sonst neu erzeugt. Im Browser: leerer Name und Name mit 51
Zeichen werden abgewiesen, gültiger Name mit Raum führt zu Bildschirm 2.

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `sessionStorage` gilt pro Tab, darum
haben zwei Fenster mit gleichem Namen verschiedene `senderId`s; mit `localStorage` wären in beiden
Fenstern alle Nachrichten «eigene». `storage` ist ein Parameter, damit der Test einen eigenen
Speicher übergeben kann. Die Raum-UUIDs sind fest, damit alle Fenster im selben Raum landen und der
Verlauf nach dem Neuladen gefunden wird. `[hidden]` mit `!important` verhindert, dass eine eigene
`display`-Regel das Verstecken aufhebt. Korrigiert: Der Kommentar dazu sprach von einem
`display: flex` «weiter unten», das es noch nicht gibt; er nennt jetzt den allgemeinen Grund.
Gegenprobe: `>=` statt `>` bei der Länge lässt 2 Tests scheitern. Ergebnis: 13 von 13 Tests grün.
Im Browser werden leerer Name, Name nur aus Leerzeichen, 51 Zeichen und fehlender Raum mit Meldung
abgewiesen; «  Tim  » mit Raum 2 führt zu Bildschirm 2 mit «Raum 2» und «Tim». Die `senderId`
bleibt nach dem Neuladen gleich. `package.json` und Tests liefert der gateway nicht aus (404).

---

## Schritt 6: Verlauf anzeigen (S2)

**Ziel:** Nach «Betreten» zeigt Bildschirm 2 den Raum, den eigenen Namen und den Verlauf, älteste
oben. Bei `503` steht «Verlauf gerade nicht verfügbar».

**Warum an dieser Stelle:** Setzt Schritt 3 (Endpunkt) und Schritt 4 (Darstellung) zusammen.

**Auftrag an die KI:**
> Lege `web-ui/js/api.js` an mit einer Funktion, die `GET /api/messages?roomId=…` aufruft und die
> Liste zurückgibt oder einen Fehler mit dem Statuscode meldet. Zeige nach «Betreten» den Verlauf
> mit der Funktion aus `render.js` an, älteste oben, und scrolle ans Ende. Merke dir die angezeigten
> IDs in einem `Set` und die neueste ID als Cursor für den Stream (wird erst in Schritt 9 benutzt).
> Bei `503` erscheint «Verlauf gerade nicht verfügbar», bei `502` oder einem Netzfehler eine
> verständliche Meldung.

**Test:** Unit-Test mit einem Ersatz für `fetch`: `200` liefert die Liste, `503` und `502` werden
als Fehler mit Statuscode gemeldet. Im Browser: Raum mit 55 Nachrichten (vorher per `curl` über den
`gateway` gesendet) zeigt genau die neuesten 50, älteste oben, mit Absender und Uhrzeit (A3).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `fetch` wirft bei 503 nicht, weil eine
Antwort kam; die Prüfung `response.ok` steht in `fetchHistory`, nicht wie zuerst gesagt in
`callServer`, das nur einen Netzfehler zu Status 0 macht. Beim Cursor hatte ich die Richtung
verwechselt: Eine doppelte Nachricht ist eine ältere und würde den Cursor zurücksetzen, nicht
vorzeitig weiter; das `Set` fängt die wiederholten Nachrichten ab, aber der Cursor zeigte nicht mehr
auf die neueste. `resolver_timeout` greift nur, wenn Docker den Namen nicht beantwortet.
Korrigiert: Bei gestopptem chat-service kam die 502 erst nach 4 s, weil Docker den unbekannten
Namen beim DNS des Rechners nachfragt; mit `resolver_timeout 1s` in `nginx.conf` kommt sie nach
1,0 s. Abweichung vom Plan: `Set` und Cursor liegen schon jetzt in `chat.js`, damit sie ohne DOM
testbar sind. Gegenprobe: ohne die Prüfung `response.ok` scheitern die Tests für 503 und 502.
Ergebnis: 21 von 21 Tests grün. Im Browser zeigt Raum 3 mit 55 Nachrichten genau die neuesten 50
(«Nachricht 6» bis «Nachricht 55») mit Absender und Uhrzeit, ans Ende gescrollt (A3). Bei
gestopptem `postgres` steht «Verlauf gerade nicht verfügbar.», bei gestopptem `chat-service`
«Chat-Server nicht erreichbar. …».

---

## Schritt 7: Senden (S6, S7)

**Ziel:** Senden mit Knopf und Enter. Leerer Text lässt sich nicht senden. Bei einem Fehler
erscheint die Meldung aus der Spezifikation, und der Text bleibt im Feld.

**Warum an dieser Stelle:** Der zweite Aufruf der Seite. Die eigene Nachricht erscheint bewusst
noch nicht sofort (erst ab Schritt 9 über den Stream); bis dahin zeigt sie ein Neuladen über den
Verlauf.

**Auftrag an die KI:**
> Ergänze `api.js` um eine Funktion für `POST /api/messages` mit `roomId`, `senderId`,
> `senderName`, `content`. Knopf und Enter rufen dieselbe Sende-Funktion auf. Der Knopf ist
> gesperrt, solange der Text nach `trim()` leer ist, und die Sende-Funktion prüft das nochmals. Das
> Feld wird nur nach `202` geleert. Bei `502`, `503` oder einem Netzfehler erscheint wörtlich:
> «Nachricht konnte nicht gesendet werden. Der Chat-Server ist momentan nicht erreichbar. Bitte
> versuche es später erneut.» Der Text bleibt stehen, es gibt kein automatisches erneutes Senden.
> Die eigene Nachricht wird nach dem `202` nicht in die Liste eingefügt.

**Test:** Unit-Tests mit Ersatz für `fetch` und `jsdom`: `202` leert das Feld; `502` lässt den Text
stehen und zeigt die Meldung; nur Leerzeichen → Knopf gesperrt, Enter sendet nichts. Im Browser:
`docker compose stop chat-service`, senden → Meldung, Text bleibt; `docker compose start
chat-service`, erneut «Senden» → nach Neuladen im Verlauf (A11, A12).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: Die zweite Prüfung auf leeren Text in
`submitMessage` fängt jeden Weg ab, der die Knopfsperre umgeht, etwa Enter oder ein direkter
Aufruf. Das Feld wird erst nach dem `await` geleert, darum bleibt der Text bei S7 stehen. Die
eigene Nachricht kommt nur über den Stream in die Liste; ergänzt: Doppelt würde sie dank `Set` und
`id` aus der 202 nicht erscheinen, der eigentliche Grund ist die Reihenfolge des Servers und ein
Cursor, der nicht vor fremden Nachrichten springt. Abweichung vom Plan: Das Eingabefeld liegt in
einer eigenen Datei `composer.js`, damit es mit jsdom testbar ist; gesendet wird der Text nach
`trim()`. Gegenprobe: ohne die zweite Prüfung scheitert «Enter mit nur Leerzeichen sendet nichts».
Ergebnis: 27 von 27 Tests grün. Im Browser bleibt der Knopf bei nur Leerzeichen gesperrt, und Enter
sendet nichts; eine Nachricht mit Enter leert das Feld und ist gespeichert. Bei gestopptem
`chat-service` erscheint die Meldung aus S7, und der Text bleibt stehen; nach dem Start sendet ein
erneuter Klick, und beide Nachrichten stehen nach dem Neuladen im Verlauf (A11, A12).

---

## Schritt 8: SSE-Parser

**Ziel:** Eine Funktion zerlegt Text, wie er aus `fetch` stückweise ankommt, in Ereignisse mit `id`
und `data`. Kommentare (`:verbunden`, `:ping`) und andere Felder werden übersprungen.

**Warum an dieser Stelle:** Reine Logik ohne Netz. Sie muss Stücke richtig zusammensetzen, die
mitten in einer Zeile enden; das lässt sich hier einzeln testen.

**Auftrag an die KI:**
> Lege `web-ui/js/sse-parser.js` an. Der Parser bekommt Textstücke in beliebiger Grösse, hält einen
> Rest zurück, der noch nicht mit einer Leerzeile abgeschlossen ist, und liefert pro fertigem
> Ereignis `id` und `data`. Zeilen mit `:` am Anfang und Felder ausser `id` und `data` werden
> übersprungen. Ein Ereignis ohne `data` wird nicht gemeldet. Keine Bibliothek, keine regulären
> Ausdrücke, die man nicht in einem Satz erklären kann.

**Test:** `web-ui/test/sse-parser.test.js`: ein ganzes Ereignis; zwei Ereignisse in einem Stück;
ein Ereignis, das mitten in der `data:`-Zeile geteilt ankommt; `:verbunden` und `:ping` ergeben
kein Ereignis; `retry:` wird ignoriert.

**Geprüft und korrigiert:** Fragen zum Code beantwortet: Ein Stück kann mitten in einer Zeile
enden; `buffer` hält die angefangene Zeile bis zum nächsten `\n` zurück, das halb gelesene Ereignis
steckt in `id` und `dataLines` bis zur Leerzeile. `readField` entfernt genau ein Leerzeichen nach
dem Doppelpunkt, darum ergeben `id:a` (Spring) und `id: a` dasselbe; `trim()` würde auch
Leerzeichen entfernen, die zum Inhalt gehören. Eine Leerzeile beendet ein Ereignis. Ergänzt:
`:ping` überspringt schon `processLine`; die Prüfung in `finishEvent` braucht es für die Leerzeile
danach, sonst käme alle 15 s ein leeres Ereignis, an dem `JSON.parse` scheitern würde. Gegenprobe:
Verarbeitet der Parser jedes Stück sofort, scheitern die zwei Tests mit geteilten Stücken.
Ergebnis: 37 von 37 Tests grün. Ein echter Mitschnitt des Streams über den gateway (`id:` ohne
Leerzeichen, `:ping`) ergibt ganz und in 7-Zeichen-Stücken dasselbe Ereignis. Am Code nichts
geändert.

---

## Schritt 9: Live-Stream (S3)

**Ziel:** Nach dem Verlauf öffnet die Seite den Stream des Raums mit dem Cursor als
`Last-Event-ID` (ohne Header, wenn der Raum leer ist). Neue Nachrichten erscheinen ohne Neuladen,
jede genau einmal, eigene rechts, fremde links.

**Warum an dieser Stelle:** Setzt Verlauf (6), Senden (7) und Parser (8) voraus. Ab hier erscheint
auch die eigene Nachricht.

**Auftrag an die KI:**
> Lege `web-ui/js/stream.js` an: Es öffnet `GET /api/stream?roomId=…` mit `fetch`, setzt den
> Header `Last-Event-ID`, wenn es einen Cursor gibt, liest den Körper mit `getReader()` und gibt
> jedes Ereignis aus dem Parser weiter. `web-ui/js/chat.js` hält den Zustand des Raums: `Set` der
> angezeigten IDs und Cursor. Eine ankommende Nachricht mit bekannter ID wird nicht nochmals
> gezeichnet; der Cursor wird nach jedem Ereignis nachgeführt. Noch keine Neuverbindung, noch kein
> Raumwechsel.

**Test:** `web-ui/test/chat.test.js`: dieselbe Nachricht zweimal übergeben → ein Element; der
Cursor ist danach die ID der letzten Nachricht. Im Browser: zwei Tabs mit zwei Namen im selben
Raum, je drei Nachrichten → jede erscheint im anderen Tab in unter 2 s, genau einmal, eigene rechts
(A4, A5).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `await loadHistory` vor `connectStream`,
damit der Cursor die neueste Nachricht des Verlaufs ist; ohne `await` wäre er immer leer, und
Nachrichten zwischen Verlauf und Stream fehlten. Ohne Cursor fehlt der Header ganz, weil ein leerer
Wert keine UUID ist und 400 ergäbe. `TextDecoder` mit `stream: true` hält ein Zeichen zurück,
dessen Bytes auf zwei Stücke verteilt sind (`C3 BC` für «ü»). Korrigiert: Ein neuer Test brach den
Test-Stream mit `controller.error()` ab, was auch die wartenden Stücke verwarf; er liefert jetzt
pro Lesen ein Stück. Abweichung vom Plan: «ein Element» prüft der Test ohne DOM über
`acceptStreamEvent`, das bei einer bekannten ID `null` liefert. Gegenprobe: ohne die Prüfung
`isNew` scheitern 2 Tests. Ergebnis: 47 von 47 Tests grün. Im Browser senden Anna und Ben in Raum 2
abwechselnd je 3 Nachrichten; jede erscheint im anderen Tab nach 9 bis 27 ms, in beiden Tabs genau
einmal, eigene rechts (A4, A5). Nach dem Neuladen hat Ben jede Nachricht einmal, und eine weitere
kommt live.

---

## Schritt 10: Raumwechsel (S4)

**Ziel:** Auf Bildschirm 2 lässt sich der Raum wechseln, ohne die Seite neu zu laden. Danach
erscheint nur noch, was in den neuen Raum gehört.

**Warum an dieser Stelle:** Erst mit einem offenen Stream gibt es etwas, das beim Wechsel sauber
geschlossen werden muss.

**Auftrag an die KI:**
> Ergänze eine Raumwahl auf Bildschirm 2. Beim Wechsel: den alten Stream mit seinem
> `AbortController` abbrechen, die Leseschleife beenden, Liste, `Set` und Cursor leeren, Verlauf
> des neuen Raums laden, neuen Stream öffnen. Zusätzlich verwirft `chat.js` jede Nachricht, deren
> `roomId` nicht der aktuelle Raum ist.

**Test:** Unit-Test: nach dem Wechsel ist der alte `AbortController` abgebrochen; eine Nachricht
mit fremder `roomId` erzeugt kein Element. Im Browser: Tab 1 wechselt von Raum 2 nach Raum 1, Tab 2
bleibt in Raum 2 und sendet → nichts davon in Tab 1; Tab 1 zeigt den Verlauf von Raum 1 und ist dort
live (A6).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `abort()` bricht den `fetch` des alten
Raums ab; `reader.read()` wirft dann, und `connectStream` bleibt still, weil `isLeft` den gesetzten
`signal.aborted` erkennt. Die Prüfung auf `roomId` fängt ab, was ein alter Stream noch liefert; das
geht nur, weil `handleStreamEvent` mit `session.roomState` vergleicht, mit dem Zustand des alten
Raums ginge die Nachricht durch. Nach `fetchHistory` wird `isLeft` geprüft, damit eine verspätete
Antwort von A nicht an die Liste von B angehängt wird; ich hatte zuerst «überschreiben» gesagt.
Gegenproben: ohne die `roomId`-Prüfung und ohne `abort()` scheitert je ein Test. Ergebnis: 50 von
50 Tests grün. Im Browser wechselt Anna ohne Neuladen von Raum 2 nach Raum 1; der alte Stream endet
mit `ERR_ABORTED`, Bens Nachricht in Raum 2 erscheint bei ihr nicht, eine Nachricht in Raum 1 kommt
live, die Konsole bleibt beim Wechsel still (A6).

---

## Schritt 11: Neuverbindung (S5)

**Ziel:** Bricht der Stream ab, zeigt die Seite «Verbindung weg», verbindet sich nach 1, 2, 4, 8 s
und danach alle 10 s neu, holt mit `Last-Event-ID` nach, was fehlt, zeigt nichts doppelt und
wechselt zurück auf «Verbunden».

**Warum an dieser Stelle:** Der heikelste Schritt. Er setzt einen funktionierenden Live-Weg und den
Raumwechsel voraus, damit eine Neuverbindung nie im falschen Raum landet.

**Auftrag an die KI:**
> Ergänze in `stream.js` und `chat.js` die Neuverbindung: Ende der Leseschleife (`done`), ein Fehler
> beim Lesen oder ein Status ausser `200` setzen den Status auf «Verbindung weg» und planen einen
> neuen Versuch nach 1, 2, 4, 8 s, danach alle 10 s, ohne Ende. Bei `200` wird der Status
> «Verbunden» und die Wartezeit wieder 1 s. Jeder Versuch schickt den aktuellen Cursor als
> `Last-Event-ID`. Bei `409` oder `400`: Verlauf neu laden, ohne `Last-Event-ID` verbinden. Bei
> `502`, `503` oder einem Netzfehler: später nochmals. Ein Raumwechsel bricht einen geplanten
> Versuch ab. Das Warten soll im Test ersetzbar sein, damit der Test nicht wirklich Sekunden
> wartet.

**Test:** `web-ui/test/chat.test.js` (Pflichttest S5): Verlauf mit Nachrichten 1–3, Abbruch,
Neuverbindung liefert 3 und 4 nochmals → jede genau einmal; der Versuch schickt die ID von 3 als
`Last-Event-ID`; `409` lädt den Verlauf neu und verbindet ohne ID; die Wartezeiten sind 1, 2, 4, 8,
10, 10 s. Im Browser: `docker compose restart chat-service`, sobald Senden wieder geht, zwei
Nachrichten aus dem anderen Tab → «Verbindung weg», danach «Verbunden» in höchstens 10 s, beide
Nachrichten genau einmal (A7, A8).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: Eine Nachricht kann beim Nachholen aus der
Datenbank und gleichzeitig live kommen; `acceptStreamEvent` filtert sie über `rememberMessage` und
das `Set`. Bei 409 kennt der Server den Cursor nicht, warten hilft nicht, und mit Cursor käme wieder
409; darum Verlauf neu laden und sofort ohne ID. Bei 502 bleibt der Cursor gültig, also warten und
mit ID nochmals. Verbunden gilt erst nach `onOpen`, das `openStream` nach der Prüfung auf 200
aufruft. Ergänzt: Der gateway antwortet auch bei gestopptem chat-service, mit 502; würde jede
Antwort `failedAttempts` zurücksetzen, bliebe die Wartezeit bei 1 s. Zusätzlich zum Plan: Ein 400
ohne Cursor wird normal abgewartet statt neu geladen, sonst gäbe es eine Schleife ohne Pause.
Gegenprobe: Verbindet jeder Versuch ohne Cursor, scheitern 4 Tests, darunter der Pflichttest S5.
Ergebnis: 61 von 61 Tests grün. Bei `docker compose restart chat-service` zeigt Anna nach 3,5 s
«Verbindung weg», versucht es nach 1, 2 und 4 s und ist bei 11,8 s wieder verbunden, rund 2 s
nachdem Ben wieder senden konnte. Bens zwei Nachrichten stehen genau einmal da (A7, A8).

---

## Schritt 12: Layout (S6)

**Ziel:** Bildschirm 2 wie in der Skizze: Kopf mit Raum, Name und Status, Verlauf in der Mitte,
Eingabe unten. Ein Wort mit 2000 Zeichen bricht in der Blase um.

**Warum an dieser Stelle:** Erst jetzt stehen alle Elemente der Seite; vorher wäre Layout-Arbeit an
Platzhaltern.

**Auftrag an die KI:**
> Gestalte `style.css` nach den Skizzen der Spezifikation: eigene Nachrichten rechts und farbig,
> fremde links, Statuspunkt farbig je nach Zustand. Lange Wörter brechen mit
> `overflow-wrap: anywhere` um, im Flex-Layout zusätzlich mit `min-width: 0`. Kein
> CSS-Framework, keine Schrift aus dem Netz.

**Test:** Im Browser: 2000 Zeichen ohne Leerzeichen → Umbruch in der Blase, keine waagrechte
Bildlaufleiste der Seite (A10); `<img src=x onerror=alert(1)>` als Nachricht und als Name → als
Text, kein Alarm (A9). Die Tests aus Schritt 4 bis 11 bleiben grün.

**Geprüft und korrigiert:** Fragen zum Code beantwortet: `overflow-wrap: anywhere` bricht auch ein
Wort aus 2000 Zeichen um und zählt diese Stellen in der kleinsten Breite mit; darum braucht das
Flex-Element kein `min-width: 0`. Ergänzt: `break-word` zählt sie nicht mit, dort ist
`min-width: 0` nötig. `no-cache` heisst speichern, aber vor jeder Verwendung nachfragen;
unverändert kommt `304` ohne Inhalt. Zu `/api/` hatte ich nur gesagt, der Header würde dort das
Caching beeinflussen; der eigentliche Grund: Spring schickt kein `Last-Modified`, der Browser
speichert die Antworten darum gar nicht, der Header wäre dort wirkungslos. Korrigiert: Nach einem
Neubau lief die Seite mit der alten `style.css`, weil nginx ohne `Cache-Control` auslieferte; neu
`no-cache` in `location /`. Meine Kommentare zu `min-width: 0` behaupteten, ohne diese Regel bleibe
die Blase so breit wie das Wort; gemessen stimmt das nur mit `break-word`. Die Kommentare nennen
jetzt das Messergebnis, die Regel bleibt als zweite Sicherung. Gegenprobe: ohne `anywhere` ist der
Text 14 688 px breit, und Seite, Liste und Kopfzeile scrollen seitwärts. Ergebnis: 2000 Zeichen und
ein Name aus 50 Zeichen brechen um, nichts scrollt seitwärts (A10);
`<img src=x onerror=alert(1)>` als Name und als Nachricht erscheint in beiden Tabs als Text, ohne
`<img>`-Element und ohne Alarm (A9). Die 61 Tests bleiben grün.

---

## Schritt 13: Kommentar-Check (S8)

**Ziel:** Ein Test prüft, dass über jeder Funktion in `web-ui/js/` und `web-ui/test/` ein Kommentar
steht und dass nirgends `innerHTML` vorkommt.

**Warum an dieser Stelle:** Prüft den fertigen Code; einzelne fehlende Kommentare werden hier
nachgetragen.

**Auftrag an die KI:**
> Lege `web-ui/test/code-rules.test.js` an: Er liest alle `.js`-Dateien unter `web-ui/js/` und
> `web-ui/test/` und meldet jede Funktion (Deklaration oder Pfeilfunktion, die einer Konstanten
> zugewiesen wird) ohne Kommentar direkt darüber sowie jedes Vorkommen von `innerHTML`. Trage
> fehlende Kommentare nach, ohne Logik zu ändern.

**Test:** `docker compose --profile test run --rm web-ui-test` grün; die Gegenprobe (ein Kommentar
entfernt) schlägt fehl (A15).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: Kommentarzeilen werden bei der Suche nach
`innerHTML` übersprungen, damit die Erklärung im Kopf von `render.js` nicht als Verstoss gilt. Der
dritte Test prüft, dass die Erkennung überhaupt etwas findet; sonst wäre der erste Test auch mit
kaputter Erkennung grün. Zu `HTML_SINKS` hatte ich zwei Sicherungen erklärt, die Wörter zerlegt und
die Datei ausgenommen; nachgemessen war die Ausnahme überflüssig und ihr Kommentar falsch.
Korrigiert: nur noch ein Mechanismus, die Wörter stehen lesbar in der Liste, und die Datei ist
ausgenommen; ohne Ausnahme meldet sich Zeile 31 selbst. Der erste Lauf fand 11 innere Funktionen
ohne Kommentar; nachgetragen wurden nur Kommentarzeilen (11 dazu, 0 geändert). Grenze:
Pfeilfunktionen, die einer Eigenschaft zugewiesen werden, erkennt der Test nicht. Gegenproben: ein
entfernter Kommentar über `formatTime` und `innerHTML` in `render.js` lassen je einen Test scheitern
(A15). Ergebnis: 64 von 64 Tests grün.

---

## Schritt 14: README und Compose (S8)

**Ziel:** Das README sagt, wie man startet und testet, und die Tabelle «Stand» stimmt.

**Warum an dieser Stelle:** Zuletzt, weil es den geprüften Stand beschreibt.

**Auftrag an die KI:**
> Ergänze das README: Start mit `docker compose up -d --build`, dann `http://localhost:8080`;
> Tests der Oberfläche mit `docker compose --profile test run --rm web-ui-test`; in der Tabelle
> «Stand» `gateway` (nginx) und `Web-UI` (Vanilla JavaScript statt React) als vorhanden, mit Link
> auf die Spezifikation. Passe den Kopfkommentar von `docker-compose.yml` an (Ausbaustufe 4). Neue
> Variablen in `.env.example` nur, wenn es welche gibt.

**Test:** README gelesen; `git ls-files | grep -E 'node_modules|^\.env$'` liefert nichts (A13, A14).

**Geprüft und korrigiert:** Fragen zum Code beantwortet: Der chat-service wird in der ersten Stufe
seines Dockerfiles mit Maven gebaut, `npm ci` und die UI-Tests laufen im Test-Container; die
Oberfläche braucht keinen Build, weil der Browser die ES-Module über `type="module"` selbst lädt und
nginx die Dateien nur ausliefert. `node_modules` steht in `.gitignore` und `.dockerignore` für
Rechner, auf denen jemand doch `npm install` ausführt; ergänzt: `.dockerignore` hält es auch aus dem
Build-Kontext, den Docker vor jedem Build ganz an den Daemon schickt. Ergebnis: Das README hat einen
Abschnitt zum Start mit nur Docker und zum Testbefehl; die Tabelle «Stand» führt gateway (nginx
1.27) und Web-UI (Vanilla JavaScript statt React, mit Link auf die Begründung in der
Spezifikation) als vorhanden. Der Kopf von `docker-compose.yml` sagt «Ausbaustufe 4»;
`docker compose config` ist gültig. Der `curl`-Befehl aus dem README liefert `:verbunden`.
`.env.example` bleibt unverändert, weil es keine neuen Variablen gibt. `git ls-files` findet weder
`.env` noch `node_modules` (A13, A14). Zusätzlich: Titel und Klon-Adresse im README zeigten aus der
Vorlage noch auf IT3c und `it3c-m321`, jetzt auf IT3b und `it3b-m321`. Am Code nichts geändert.

---

## Schritt 15: Abnahme (S1–S8)

**Ziel:** Alle acht Szenarien bestehen auf einem frischen Klon, so wie die Lehrperson prüft.

**Warum an dieser Stelle:** Erst wenn alles gebaut ist, ergibt ein Durchgang von vorne Sinn.

**Auftrag an die KI:**
> Klone den Fork frisch in einen Ordner ausserhalb des Repos, lege `.env` aus `.env.example` an,
> starte mit `docker compose up -d --build` und prüfe S1 bis S8 mit zwei und drei Tabs im Browser
> nach den Abnahmekriterien A1–A15 der Spezifikation. Führe die Tests der Oberfläche, die Tests des
> `chat-service` und `scripts/scenarios-live.sh` aus, damit die Szenarien aus Bewertung 2 weiter
> bestehen. Halte das Ergebnis pro Szenario im Plan fest.

**Test:** Alle Kriterien A1–A15 erfüllt; alle automatischen Tests grün; `scenarios-live.sh`
meldet S2 bis S8 bestanden.

**Geprüft und korrigiert:** _offen_

---

## Änderungen am Plan

_Noch keine. Jede Änderung kommt hier als eigener Eintrag: Datum, was sich ändert, Änderungsgrund._
