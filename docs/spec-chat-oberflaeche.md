# Chat-Oberfläche — Spezifikation

**Modul M321 · Klasse IT3b · Stand 11.12.2026**

---

## 0. Zweck und Abgrenzung

Die Hauptfunktion der Chat-Oberfläche ist, dass Benutzer Nachrichten an andere Personen senden und deren Nachrichten empfangen können.

Nicht zum Umfang dieser Aufgabe gehören Keycloak, ein Login, das Erstellen von Räumen und das Einladen von Mitgliedern. Diese Funktionen sind im Projekt nicht vorhanden und werden im Rahmen dieser Aufgabe auch nicht umgesetzt. Auch der JavaFX-Client gehört nicht zum Umfang dieser Aufgabe.

Am Backend bleibt alles andere unverändert. Ergänzt wird nur ein neuer Endpunkt für den Nachrichtenverlauf. Dieser liefert die letzten 50 Nachrichten eines Raums. Das ist notwendig, weil S2 verlangt, dass beim Betreten eines Raums bereits vorhandene Nachrichten angezeigt werden. Aktuell liest der chat-service die Datenbank nur beim Nachholen von Nachrichten über die `Last-Event-ID`.

---

## 1. Technologie

Ich habe Vanilla JavaScript gewählt, obwohl ursprünglich React geplant war, weil ich die Umsetzung möglichst einfach halten und den Code im Code-Review selbst gut erklären können möchte. Da die Oberfläche und das Projekt relativ klein sind, würde ein Framework wahrscheinlich mehr zusätzlichen Aufwand verursachen, als es Arbeit einspart. Dafür verzichte ich auf Reacts automatisches Neuzeichnen und den Schutz vor unsicherem HTML durch die Framework-Mechanismen, weshalb ich fremde Texte selbst sicher mit `textContent` einfügen muss, was ich mit Tests überprüfe und den zusätzlichen Aufwand für das manuelle Aktualisieren der zwei Bildschirme in Kauf nehme.

Der `gateway` liefert die Seite selbst aus. Dafür braucht es keinen zusätzlichen `web-ui`-Container, weil nginx genau für das Ausliefern statischer Dateien gedacht ist und ein weiterer Container einen unnötigen Umweg darstellen würde. Der Code bleibt trotzdem getrennt: `web-ui` enthält die HTML-, CSS- und JavaScript-Dateien sowie die Tests, während `gateway` das Dockerfile und die nginx-Konfiguration enthält.

Die JavaScript-Dateien sind ES-Module und laufen direkt im Browser. Dafür braucht es keinen Bundler und keinen npm-Build-Schritt. npm wird nur im Test-Container benötigt, um die automatisierten Tests auszuführen. Die Lehrperson startet das Projekt mit `docker compose up -d --build`. Dabei wird das Gateway-Image gebaut und die Dateien werden durch das Dockerfile in den Container kopiert. Der Browser lädt die Oberfläche anschliessend über `http://localhost:8080`. Java muss auf dem Rechner der Lehrperson nicht installiert sein, da der chat-service bereits im Docker-Container läuft.

---

## 2. Vertrag

### 2.1 Wie der Browser den chat-service erreicht

**Weg einer Anfrage:**

1. Der Browser sendet eine Anfrage an `localhost:8080`.

2. Docker leitet den Port über `ports: "8080:80"` an den Gateway-Container weiter.

3. nginx findet die passende `location /api/`.

4. nginx leitet die Anfrage über das Docker-Netzwerk `chat-net` an `chat-service:8080` weiter.

5. Docker löst den Namen `chat-service` über seinen internen DNS auf.

Dabei wird der Präfix `/api` durch die nginx-Konfiguration entfernt: Aus `/api/messages` wird intern `/messages` und aus `/api/stream` wird `/stream`.

**Warum ist kein CORS notwendig?**

Der Browser prüft den Ursprung anhand von Schema, Host und Port. Sowohl die Webseite als auch die API werden über `http://localhost:8080` aufgerufen. Sie haben somit denselben Ursprung und benötigen keine zusätzliche CORS-Konfiguration.

**Einstellungen für SSE am Proxy:**

- `proxy_buffering off`: nginx darf die Stream-Antwort nicht zwischenspeichern. Ohne diese Einstellung könnten Nachrichten gepuffert werden und verspätet im Browser erscheinen. Dadurch könnte das Ziel von unter zwei Sekunden aus S3 nicht erreicht werden.

- `proxy_http_version 1.1`: Stellt sicher, dass nginx HTTP/1.1 für die Verbindung zum chat-service verwendet.

- `proxy_set_header Connection ""`: Verhindert, dass ein unpassender Connection-Header die dauerhaft offene Verbindung beeinträchtigt.

- `proxy_read_timeout`: Legt fest, wie lange nginx ohne eingehende Daten wartet. Der chat-service sendet alle 15 Sekunden einen `:ping`. Trotzdem wird ein höherer Timeout-Wert eingestellt.

**Neustart und mehrere Instanzen:**

Wenn nginx den Namen `chat-service` direkt im `proxy_pass` verwendet, wird dieser standardmässig nur beim Start aufgelöst. Ist der chat-service zu diesem Zeitpunkt nicht erreichbar oder bekommt er nach einem Neustart eine neue IP-Adresse, kann das zu Problemen führen.

Deshalb wird `resolver 127.0.0.11 valid=10s` verwendet und der Dienstname in einer Variablen aufgelöst. Dadurch kann nginx die IP-Adresse regelmässig neu ermitteln.

Ist der chat-service gestoppt, antwortet nginx mit `502 Bad Gateway`.

Bei zwei laufenden Instanzen kann Docker beide IP-Adressen zurückgeben. Die Anfragen werden dadurch auf die verfügbaren Instanzen verteilt.

### 2.2 Übersicht
Aufruf	Pfad am Gateway	Weitergeleitet an	Neu oder bestehend
Seite laden	`GET /`	nginx liefert die Dateien selbst aus	Neu (Gateway)
Verlauf laden	`GET /api/messages?roomId=…`	`GET /messages`	Neu
Nachricht senden	`POST /api/messages`	`POST /messages`	Bestehend
Live-Stream	`GET /api/stream?roomId=…`	`GET /stream`	Bestehend


### 2.3 Jeder Aufruf einzeln

#### `GET /`

- **Zweck:** Lädt die Chat-Oberfläche beim Aufrufen der Webseite.

- **Anfrage:** Keine zusätzlichen Parameter oder einen Body.

- **Antwort:** `200 OK`, HTML-Datei mit der Chat-Oberfläche.

- **Fehler:** Bei Problemen mit dem Gateway kann die Seite nicht geladen werden.

#### `POST /api/messages`

- **Zweck:** Sendet eine Nachricht an einen Raum.

- **Wann:** Beim Klick auf «Senden» oder beim Drücken der Enter-Taste.

- **Anfrage:** JSON-Body mit folgenden Feldern:

```json

{

  "roomId": "UUID",

  "senderId": "UUID",

  "senderName": "Tim",

  "content": "Hallo zusammen!"

}

```

Die Felder werden durch `SendMessageRequest.java` validiert. `roomId` darf nicht null sein, die übrigen Felder dürfen nicht leer sein.

- **Normalfall:** `202 Accepted`.

```json

{

  "id": "UUID",

  "sentAt": "2026-12-11T14:03:12.345Z"

}

```

- **Mögliche Fehler:**

  - `400 Bad Request`: Ein Pflichtfeld ist ungültig oder leer. Die Nachricht wird nicht gesendet und der Benutzer kann den Inhalt korrigieren.

  - `503 Service Unavailable`: RabbitMQ ist nicht erreichbar. Die Nachricht wird nicht erfolgreich angenommen. Das Eingabefeld bleibt erhalten.

  - `502 Bad Gateway`: Der chat-service ist nicht erreichbar. Die Oberfläche zeigt eine Fehlermeldung und behält den Nachrichtentext.

**Wichtig:** Nach einem erfolgreichen `202` wird die eigene Nachricht nicht direkt in die Nachrichtenliste eingefügt. Die Oberfläche wartet auf die Nachricht über den SSE-Stream. Dadurch gibt es nur einen Weg, über den eine Nachricht angezeigt wird.

#### `GET /api/messages?roomId=…`

- **Zweck:** Lädt den bisherigen Nachrichtenverlauf eines Raums.

- **Wann:** Beim erstmaligen Betreten eines Raums und bei jedem Raumwechsel.

- **Anfrage:** Die UUID des Raums als Query-Parameter.

Beispiel:

```http

GET /api/messages?roomId=123e4567-e89b-12d3-a456-426614174000

```

- **Normalfall:** `200 OK`, `Content-Type: application/json`.

Beispiel:

```json

[

  {

    "id": "UUID-1",

    "roomId": "UUID-RAUM",

    "senderId": "UUID-SENDER",

    "senderName": "Tim",

    "content": "Hallo!",

    "sentAt": "2026-12-11T13:00:00Z"

  }

]

```

Die Antwort enthält höchstens 50 Nachrichten. Die älteste Nachricht steht zuerst.

Technisch werden zuerst die neuesten 50 Nachrichten absteigend aus der Datenbank geladen und danach umgedreht. So werden tatsächlich die letzten 50 und nicht die ersten 50 Nachrichten angezeigt.

- **Mögliche Fehler:**

  - `400 Bad Request`: Die Raum-ID fehlt oder ist keine gültige UUID. Die Anfrage wird nicht erneut ausgeführt.

  - `503 Service Unavailable`: Die Datenbank ist nicht erreichbar. Die Oberfläche zeigt «Verlauf gerade nicht verfügbar» und versucht trotzdem, den Live-Stream zu öffnen.

  - `502 Bad Gateway`: Der chat-service ist nicht erreichbar. Die Oberfläche zeigt eine Fehlermeldung und versucht später erneut, die Verbindung herzustellen.

Die Anzahl von 50 Nachrichten ist fest eingestellt und wird nicht als zusätzlicher Parameter übergeben.

#### `GET /api/stream?roomId=…`

- **Zweck:** Empfängt neue Nachrichten eines Raums in Echtzeit.

- **Wann:** Beim Betreten eines Raums und nach jeder notwendigen Neuverbindung.

- **Anfrage:** Die Raum-ID wird als Query-Parameter übergeben. Zusätzlich kann der Header `Last-Event-ID` mitgesendet werden.

Beispiel:

```http

GET /api/stream?roomId=UUID-RAUM

Last-Event-ID: UUID-LETZTE-NACHRICHT

```

Die Seite verwendet `fetch`, um den SSE-Stream zu lesen und die zuletzt bekannte Nachrichten-ID selbst zu verwalten.

- **Normalfall:** `200 OK`, `Content-Type: text/event-stream`.

- **Mögliche Fehler:**

  - `400 Bad Request`: Die `Last-Event-ID` ist keine gültige UUID. Die Seite behandelt dies vorsichtshalber wie einen ungültigen Wiederaufnahmeversuch.

  - `409 Conflict`: Die ID ist im angegebenen Raum unbekannt. Die Seite lädt zuerst den Verlauf erneut über `GET /api/messages?roomId=…` und öffnet danach den Stream ohne die bisherige `Last-Event-ID`.

  - `503 Service Unavailable`: Die Datenbank ist beim Nachholen nicht erreichbar. Die Seite wartet und versucht die Verbindung erneut.

  - `502 Bad Gateway`: Der chat-service ist nicht erreichbar. Die Seite wartet und versucht die Verbindung erneut.

Das Verhalten bei diesen Statuscodes wird in S5 genauer beschrieben.

### 2.4 Format eines Stream-Ereignisses

Ein SSE-Ereignis sieht auf der Leitung beispielsweise so aus:

```text

:verbunden

id: 3f1c...

data: {"id":"3f1c...","roomId":"...","senderId":"...","senderName":"Tim","content":"Hallo","sentAt":"..."}

:ping

```

**Bedeutung der Zeilen:**

- `:verbunden`: Kommentar, wird von der Oberfläche ignoriert.

- `id:`: Enthält die Nachrichten-ID. Die Seite speichert sie als letzte bekannte ID für eine spätere Neuverbindung.

- `data:`: Enthält die eigentliche Nachricht als JSON. Die Seite liest und verarbeitet diese Zeile.

- `:ping`: Kommentar, der anzeigt, dass die Verbindung noch lebt. Wird ignoriert.

- Eine Leerzeile beendet ein Ereignis.

- Andere Zeilen wie `event:` oder `retry:` werden nicht benötigt und ignoriert.

Die Oberfläche verarbeitet somit nur `id:` und `data:`.

---

## 3. Bildschirme und Verhalten

### 3.1 Bildschirm 1: Eintritt

```text

+--------------------------------------+

|             CHAT                     |
|                                      |
|  Dein Name:                          |
|  +--------------------------------+  |
|  | Tim                            |  |
|  +--------------------------------+  |
|                                      |
|  Raum auswählen:                     |
|                                      |
|  ( ) Raum 1                          |
|  ( ) Raum 2                          |
|  ( ) Raum 3                          |
|                                      |
|       +--------------------+         |
|       |      Betreten      |         |
|       +--------------------+         |
|                                      |

+--------------------------------------+

```

Auf diesem Bildschirm gibt der Benutzer seinen Namen ein und wählt einen der drei vorhandenen Räume aus.

Über den Knopf «Betreten» gelangt er in den Chat.

**Validierung:**

- Der Name darf nach `trim()` nicht leer sein.

- Der Name darf höchstens 50 Zeichen lang sein.

- Es muss ein Raum ausgewählt sein.

Wenn eine dieser Bedingungen nicht erfüllt ist, wird der Benutzer nicht weitergeleitet und erhält eine entsprechende Fehlermeldung.

Die Grenze von 50 Zeichen wird bewusst gesetzt, weil `sender_name` in der Datenbank als `VARCHAR(255)` gespeichert wird. So wird verhindert, dass überlange Namen später beim Schreiben in die Datenbank Probleme verursachen.

### 3.2 Bildschirm 2: Chat

```text

+----------------------------------------------+

| CHAT      Raum 1     [Raum wechseln]         |
| Tim                  ● Verbunden             |

+----------------------------------------------+

|                                              |
|  Anna                              09:10     |
|  +---------------------------+               |
|  | Hallo zusammen!           |               |
|  +---------------------------+               |
|                                              |
|                     Tim            09:11     |
|               +----------------------+       |
|               | Hallo Anna!          |       |
|               +----------------------+       |
|                                              |
|  Anna                              09:12     |
|  +---------------------------+               |
|  | Wie geht es euch?         |               |
|  +---------------------------+               |
|                                              |

+----------------------------------------------+

|  Nachricht eingeben...       [Senden]        |

+----------------------------------------------+

```

**Aufbau:**

- Oben stehen der aktuelle Raum, der eigene Name, die Raumwahl und der Verbindungsstatus.

- In der Mitte befindet sich der Nachrichtenverlauf.

- Unten befindet sich das Eingabefeld mit dem Senden-Knopf.

Die älteste Nachricht steht oben. Neue Nachrichten werden unten angefügt und die Liste scrollt automatisch nach unten.

**Eigene und fremde Nachrichten:**

Die Oberfläche vergleicht die `senderId` einer Nachricht mit der eigenen `senderId`.

- Eigene Nachrichten werden rechts und mit einer anderen Farbe angezeigt.

- Fremde Nachrichten werden links angezeigt.

Eine einzelne Nachricht enthält:

- Absendername

- Uhrzeit

- Nachrichtentext

Der Zeitstempel `sentAt` wird in UTC gespeichert und für die Anzeige in die lokale Uhrzeit umgewandelt. Angezeigt wird die Uhrzeit im Format HH:MM, beispielsweise mit `toLocaleTimeString()`.

### 3.3 Räume und Absender

**Räume:**

Die Räume kommen aus einer festen Liste in einer JavaScript-Datei. Jeder Raum besitzt einen Namen und eine feste UUID.

Das Erstellen neuer Räume gehört nicht zum Umfang dieser Aufgabe.

**senderId:**

Die `senderId` identifiziert einen Benutzer beziehungsweise ein Browser-Tab innerhalb des Chats.

Sie wird mit `crypto.randomUUID()` erzeugt und in `sessionStorage` gespeichert.

- Sie bleibt beim Neuladen derselben Registerkarte erhalten.

- Ein neuer Tab erhält eine neue ID.

- Beim Schliessen der Registerkarte wird die Session beendet.

`crypto.randomUUID()` funktioniert auf sicheren Ursprüngen. `localhost` zählt ebenfalls dazu.

**Zwei Fenster mit demselben Namen:**

Wenn zwei Fenster denselben Namen verwenden, besitzen sie trotzdem unterschiedliche `senderId`-Werte.

Dadurch erkennt jedes Fenster seine eigenen Nachrichten korrekt. Für andere Benutzer können beide Absender allerdings denselben Namen anzeigen.

### 3.4 Die acht Szenarien

#### S1 — Frischer Klon, Start, `http://localhost:8080`

Beim frischen Klon wird das Projekt mit folgendem Befehl gestartet:

```bash

docker compose up -d --build

```

Der Gateway-Container liefert die Oberfläche aus und leitet API-Anfragen an den chat-service weiter.

**Port-Konfiguration:**

Nur der Gateway darf einen veröffentlichten Port besitzen:

```yaml

gateway:

  ports:

    - "8080:80"

```

Alle anderen Dienste, insbesondere `chat-service`, erhalten keinen `ports:`-Eintrag.

**Warum funktioniert es?**

Der Browser kommuniziert ausschliesslich mit dem Gateway. Dieser erreicht den chat-service über das interne Docker-Netzwerk `chat-net`.

**Prüfung:**

```bash

docker compose ps

```

Dort darf nur beim Gateway ein veröffentlichter Port angezeigt werden.

#### S2 — Name eingeben, Raum wählen

Der Benutzer gibt seinen Namen ein, wählt einen Raum und klickt auf «Betreten».

Die Oberfläche wechselt zum Chat-Bildschirm und lädt zuerst den Nachrichtenverlauf über:

```http

GET /api/messages?roomId=UUID

```

**Verlauf:**

- Es werden höchstens 50 Nachrichten geladen.

- Die Nachrichten werden chronologisch sortiert.

- Die älteste Nachricht steht oben.

- Die neuesten Nachrichten stehen unten.

Die Datenbankabfrage holt zuerst die neuesten 50 Nachrichten absteigend und dreht die Reihenfolge anschliessend um.

Für die Prüfung werden in einem Raum mindestens 55 Nachrichten vorbereitet. Beim Betreten müssen genau die neuesten 50 erscheinen, mit der ältesten dieser 50 oben und der neuesten unten. Absender und Uhrzeit müssen ebenfalls sichtbar sein.

Danach wird der Live-Stream geöffnet. Die zuletzt bekannte Nachrichten-ID wird mitgegeben, damit das Backend allfällige Nachrichten nachholen kann. Ist der Raum leer und gibt es noch keine Nachrichten-ID, wird der Stream ohne `Last-Event-ID`-Header geöffnet.

**Warum funktioniert es?**

Der neue Verlauf-Endpunkt stellt sicher, dass auch Nachrichten angezeigt werden, die bereits vor dem Betreten des Raums gesendet wurden.

#### S3 — Zwei Fenster, derselbe Raum, je drei Nachrichten

Beide Fenster betreten denselben Raum.

Wenn ein Benutzer eine Nachricht sendet, läuft folgender Weg:

1. Der Browser sendet einen POST-Aufruf an den chat-service.

2. Der chat-service veröffentlicht die Nachricht über RabbitMQ.

3. Die Nachricht wird an den Fanout-Exchange `chat.delivery` gesendet.

4. RabbitMQ verteilt sie an die gebundenen Live-Queues.

5. Der jeweilige chat-service empfängt die Nachricht.

6. Die Nachricht wird über SSE an die verbundenen Browser übertragen.

7. nginx leitet die Nachricht ohne Buffering weiter.

**Warum funktioniert es unter zwei Sekunden?**

Die Live-Zustellung wartet nicht auf das Schreiben in die Datenbank. Zusätzlich verhindert `proxy_buffering off`, dass nginx die Nachrichten zwischenspeichert.

**Wie erscheinen Nachrichten genau einmal?**

Es gibt zwei Sicherungen:

- Nach einem erfolgreichen POST wird die eigene Nachricht nicht direkt angezeigt. Sie erscheint ausschliesslich über den Stream.

- Ein JavaScript-`Set` speichert bereits angezeigte Nachrichten-IDs. Kommt dieselbe Nachricht nochmals an, wird sie nicht erneut dargestellt.

Dadurch erscheinen Nachrichten auch im eigenen Fenster nur einmal. Die eigenen Nachrichten stehen rechts und sind farblich von fremden Nachrichten unterscheidbar; fremde Nachrichten stehen links. Neue Nachrichten müssen ohne Neuladen des Browsers erscheinen.

#### S4 — Raumwechsel ohne Neuladen

Wenn der Benutzer den Raum wechselt, wird der bisherige Stream beendet.

**Ablauf:**

1. `AbortController.abort()` beendet den bisherigen `fetch`-Aufruf.

2. Die Leseschleife des alten Streams wird beendet.

3. Die Nachrichtenliste wird geleert.

4. Der Verlauf des neuen Raums wird geladen.

5. Ein neuer SSE-Stream für den neuen Raum wird geöffnet.

Zusätzlich prüft die Oberfläche bei jeder eingehenden Nachricht, ob `message.roomId` dem aktuell ausgewählten Raum entspricht.

Falls nicht, wird die Nachricht ignoriert.

Zur Prüfung bleibt ein zweites Fenster im alten Raum. Nach dem Raumwechsel sendet dieses Fenster dort eine Nachricht. Im Fenster mit dem neuen Raum darf diese Nachricht nicht erscheinen; stattdessen müssen dort der neue Raumverlauf und dessen Live-Nachrichten sichtbar sein.

**Warum funktioniert es?**

Durch das Abbrechen des alten Streams und die zusätzliche Raum-ID-Prüfung können keine Nachrichten aus dem vorherigen Raum in der neuen Nachrichtenliste erscheinen.

Die Seite muss dafür nicht neu geladen werden.

#### S5 — `docker compose restart chat-service` während des Gesprächs

Wenn der chat-service neu gestartet wird, bricht die Verbindung zum SSE-Stream ab.

**Woran erkennt die Seite den Verbindungsverlust?**

Die Oberfläche erkennt den Verbindungsverlust auf drei Arten:

- Die Leseschleife wird mit `done` beendet.

- Die Verbindung wirft einen Fehler.

- Die HTTP-Antwort hat nicht den Status `200`.

Der Verbindungsstatus wird daraufhin auf «Verbindung weg» geändert.

**Automatische Neuverbindung:**

Die Seite versucht, die Verbindung mit zunehmenden Wartezeiten erneut aufzubauen:

- Nach 1 Sekunde

- Nach 2 Sekunden

- Nach 4 Sekunden

- Nach 8 Sekunden

- Danach alle 10 Sekunden

Die Versuche werden so lange wiederholt, bis die Verbindung wieder funktioniert. Sobald der Stream wieder erfolgreich mit `200 OK` verbunden ist, wechselt die Anzeige zurück auf «Verbunden».

**Nachholen verpasster Nachrichten:**

Bei einer Neuverbindung sendet die Seite die zuletzt bekannte Nachrichten-ID im Header `Last-Event-ID` mit.

Diese ID wird sowohl aus dem geladenen Verlauf als auch aus dem Stream aktualisiert.

Der chat-service kann dadurch verpasste Nachrichten aus der Datenbank nachholen.

**Doppelte Nachrichten verhindern:**

Ein `Set` mit bereits angezeigten Nachrichten-IDs verhindert, dass Nachrichten erneut dargestellt werden, wenn sie sowohl beim Nachholen als auch über den Live-Stream ankommen.

**Verhalten bei den HTTP-Statuscodes:**
Statuscode	Verhalten
`200`	Stream ist verbunden, neue Nachrichten werden verarbeitet.
`400`	Sicherheitshalber wie `409` behandeln und ohne ID neu verbinden.
`409`	Verlauf neu laden und den Stream ohne bisherige ID öffnen.
`503`	Verbindung später erneut versuchen.
`502`	Verbindung später erneut versuchen.
Netzwerkfehler	Verbindung später erneut versuchen.


Während des Neustarts können keine neuen Nachrichten erfolgreich gesendet werden. Die Oberfläche zeigt deshalb auch beim Senden eine entsprechende Fehlermeldung.

#### S6 — `<img src=x onerror=alert(1)>`, 2000 Zeichen ohne Leerzeichen, leere Nachricht

**Schutz vor XSS:**

Sowohl fremde Nachrichtentexte als auch der fremde `senderName` werden über `textContent` oder `createTextNode` in die Oberfläche eingefügt. Auch ein Benutzername wie `<img src=x onerror=alert(1)>` darf nicht als HTML interpretiert oder ausgeführt werden, sondern muss als normaler Text erscheinen.

Dadurch interpretiert der Browser den Text nicht als HTML, sondern zeigt ihn als normalen Text an.

Würde stattdessen `innerHTML` verwendet, könnte der HTML-Code ausgeführt werden. Das wäre besonders gefährlich, weil der Angriff im Browser des anderen Chat-Teilnehmers stattfinden könnte.

Deshalb wird für fremde Nachrichtentexte und Absendernamen konsequent die sichere Text-Einfügung verwendet.

**Lange Wörter:**

Für lange Wörter wird CSS verwendet:

```css

overflow-wrap: anywhere;

```

Damit werden auch Wörter ohne Leerzeichen umgebrochen.

In einem Flex-Layout wird zusätzlich `min-width: 0` verwendet, damit die Nachricht nicht über den verfügbaren Platz hinauswächst.

**Leere Nachrichten:**

Leere Nachrichten werden an zwei Stellen verhindert:

1. Die Oberfläche prüft den Inhalt mit `trim()`. Wenn kein Text vorhanden ist, wird der Senden-Knopf deaktiviert. Zusätzlich prüft die gemeinsame Sende-Funktion den Inhalt erneut. Dadurch wird eine leere Nachricht auch dann blockiert, wenn der Benutzer Enter drückt statt auf den Knopf zu klicken.

2. Der Server validiert das Feld `content` mit `@NotBlank` und antwortet bei ungültigem Inhalt mit `400 Bad Request`.

Dadurch ist die Validierung sowohl im Browser als auch im Backend vorhanden.

#### S7 — `docker compose stop chat-service`, dann senden

Wenn der chat-service gestoppt wird und der Benutzer eine Nachricht sendet, kann nginx die Anfrage nicht weiterleiten.

Der Gateway antwortet mit `502 Bad Gateway`.

**Meldung für den Benutzer:**

«Nachricht konnte nicht gesendet werden. Der Chat-Server ist momentan nicht erreichbar. Bitte versuche es später erneut.»

Die Meldung erscheint bei einem `502`, `503` oder einem Netzwerkfehler.

**Verhalten des Eingabefeldes:**

Das Eingabefeld wird nur nach einer erfolgreichen Antwort mit `202 Accepted` geleert.

Bei einem Fehler bleibt der Text erhalten, damit der Benutzer ihn nach dem Neustart des Servers erneut senden kann. Es erfolgt kein automatischer erneuter POST-Aufruf. Der Benutzer muss nach Wiederherstellung des Dienstes selbst erneut auf «Senden» klicken.

#### S8 — Quelltext und README

**Regeln aus `CLAUDE.md`:**

- Der Programmcode wird auf Englisch geschrieben.

- Kommentare werden auf Deutsch geschrieben.

- Über jeder Funktion und jedem Modul steht ein Kommentar.

- Es werden sprechende Variablennamen verwendet.

- Verschachtelte Funktionsaufrufe werden möglichst vermieden.

- Funktionen bleiben kurz und erfüllen möglichst nur eine Aufgabe.

**README:**

Die README wird um folgende Informationen ergänzt:

- Anleitung zum Starten mit `docker compose up -d --build`.

- Anleitung zum Ausführen der Tests.

- Aktualisierung der Tabelle «Stand».

- Gateway wird als vorhanden markiert.

- Web-UI wird als vorhanden markiert.

- Die Technologie der Web-UI wird als Vanilla JavaScript statt React dokumentiert.

**Dateien, die nicht ins Repository gehören:**

- `.env` ist bereits in der `.gitignore` enthalten.

- `node_modules/` wird neu in die `.gitignore` aufgenommen.

- Die `.dockerignore` verhindert zusätzlich, dass `node_modules/` in das Docker-Image kopiert wird.

---

## 4. Extras

### 4.1 Keine Extras

Es werden bewusst keine zusätzlichen Funktionen wie Smileys, blinkender Tab oder Benachrichtigungston eingebaut.

Der Schwerpunkt liegt auf einer funktionierenden, sicheren und möglichst einfachen Chat-Oberfläche.

Dadurch bleibt der Umfang überschaubar und die Zeit kann für die Umsetzung und das Testen der acht Pflichtszenarien verwendet werden.

### 4.2 Bewusst nicht gebaut

**Anstupsen und «schreibt gerade»:**

Diese Funktionen benötigen zusätzliche Ereignistypen im Backend. Der bestehende Nachrichtenvertrag müsste dafür erweitert werden.

**Eigene Schrift und Formatierung:**

Dafür wären zusätzliche Felder und Änderungen bis in die Datenbank notwendig. Ausserdem müsste die sichere Darstellung erneut überprüft werden.

**Online-Status:**

Dafür müsste das System wissen, welche Benutzer sich aktuell in einem Raum befinden. Das geht über den aktuellen Funktionsumfang hinaus und würde zusätzliche Backend-Logik benötigen.

---

## 5. Abnahmekriterien

Die folgenden Kriterien müssen bei der Abnahme erfüllt sein.
Nr.	Kriterium (messbar)	Handgriff zur Prüfung	Szenario
A1	Die Webseite ist unter `http://localhost:8080` erreichbar.	Projekt frisch starten und URL im Browser öffnen.	S1
A2	Nur der Gateway veröffentlicht einen Port.	`docker compose ps` kontrollieren.	S1
A3	Beim Betreten eines Raums werden genau die neuesten 50 Nachrichten angezeigt, sofern mindestens 50 vorhanden sind; sie stehen chronologisch von alt nach neu.	Einen Raum mit 55 Nachrichten betreten und Reihenfolge sowie sichtbare Absender und Uhrzeiten prüfen.	S2
A4	Zwei Fenster empfangen Nachrichten ohne Neuladen jeweils innerhalb von 2 Sekunden; eigene Nachrichten stehen rechts, fremde links.	In beiden Fenstern denselben Raum öffnen, Nachrichten senden und Position sowie Zustellzeit prüfen.	S3
A5	Eine eigene Nachricht erscheint genau einmal.	Eine Nachricht senden und die Anzahl ihrer Anzeigen kontrollieren.	S3
A6	Nach einem Raumwechsel erscheinen nur Verlauf und Live-Nachrichten des neu gewählten Raums.	In Fenster 1 den Raum wechseln; in Fenster 2 im alten Raum eine Nachricht senden und prüfen, dass sie in Fenster 1 nicht erscheint.	S4
A7	Während des Ausfalls zeigt die Oberfläche «Verbindung weg» und wechselt nach Wiedererreichbarkeit des chat-service spätestens innerhalb von 10 Sekunden auf «Verbunden».	`docker compose restart chat-service` ausführen und Statusanzeige beobachten.	S5
A8	Während der Stream-Unterbrechung verpasste Nachrichten werden nach der Neuverbindung jeweils genau einmal angezeigt.	Während ein Fenster getrennt ist, im zweiten Fenster zwei Nachrichten senden; nach der Neuverbindung prüfen, dass beide im ersten Fenster genau einmal erscheinen.	S5
A9	Fremde Nachrichtentexte und Absendernamen werden als normaler Text dargestellt und nicht als HTML ausgeführt.	Den Angriffstext einmal als Nachricht und einmal als Absendernamen verwenden; prüfen, dass kein Alarmfenster erscheint.	S6
A10	Ein Wort mit 2000 Zeichen wird innerhalb der Nachrichtenblase umgebrochen.	Ein entsprechend langes Wort senden.	S6
A11	Eine leere Nachricht kann weder über den Senden-Knopf noch mit Enter gesendet werden.	Nur Leerzeichen eingeben und zuerst den Knopf, danach Enter testen.	S6
A12	Bei gestopptem chat-service bleibt der Nachrichtentext erhalten und wird nach Wiederherstellung nicht automatisch gesendet.	Dienst stoppen, Nachricht senden, Dienst starten und prüfen, dass der Text erhalten bleibt und erst nach erneutem Klick auf «Senden» gesendet wird.	S7
A13	Die README enthält Start- und Testanleitung sowie den aktuellen Stand.	README öffnen und kontrollieren.	S8
A14	`.env` und `node_modules/` werden nicht ins Repository übernommen.	Git-Status und Ignore-Dateien kontrollieren.	S8
A15	Über jeder Funktion und jedem Modul befindet sich ein Kommentar gemäss `CLAUDE.md`.	JavaScript-Dateien prüfen und Kommentare oberhalb aller Funktionen und Module kontrollieren.	S8


### Automatische Tests
Test	Was er prüft	Befehl
`render.test.js`	Fremder Text wird sicher als Text dargestellt und nicht als HTML ausgeführt (S6).	`docker compose --profile test run --rm web-ui-test`
`chat.test.js`	Nachrichten werden nach einer Neuverbindung nicht doppelt angezeigt (S5).	`docker compose --profile test run --rm web-ui-test`


Die Tests werden über den Test-Container ausgeführt. Dadurch muss auf dem Rechner der Lehrperson weder Node.js noch npm installiert sein.

---

## 6. Offene Punkte

Die grundlegenden technischen Entscheidungen sind getroffen.

Folgende Punkte werden bei der Umsetzung noch konkret überprüft:

1. **Verhalten bei `503` beim Verlauf:** Die Oberfläche zeigt «Verlauf gerade nicht verfügbar» an und versucht trotzdem, den Live-Stream zu öffnen.

2. **Test-Container:** Der genaue Testbefehl und die Testdateien werden mit der Docker-Compose-Konfiguration abgeglichen.

Nach der Umsetzung werden alle acht Szenarien manuell überprüft und die automatischen Tests ausgeführt.