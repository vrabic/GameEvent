# GameEvent auf einer Synology betreiben

Diese Anleitung steht für sich allein. Du kannst sie selbst durchgehen oder dich
von Claude führen lassen (siehe [Hinweise für Claude](#hinweise-für-claude)).

Am Ende läuft das Portal als Container auf der Synology und ist unter deiner
eigenen Adresse mit HTTPS erreichbar. In der Anleitung heißt sie immer
`games.example.com`: **Ersetze das überall durch deine echte Adresse.**

## Was du brauchst

- Eine Synology mit Intel- oder AMD-Prozessor (x86-64), DSM 7.2 oder neuer und
  einem Benutzer mit Administratorrechten
- Eine Subdomain, die auf deinen Internetanschluss zeigt
- Im Router: Port 80 und 443 (TCP) werden an die Synology weitergeleitet
- Einen Rechner, der die DSM-Oberfläche öffnen kann

Port 8480 wird im Router **nicht** freigegeben. Er ist nur für dein Heimnetz.

## 1. Container starten

1. Öffne in DSM das **Paket-Zentrum** und installiere **Container Manager**,
   falls er noch fehlt.
2. Lege in der **File Station** im Ordner `docker` einen Unterordner `gameevent` an.
3. Öffne **Container Manager > Projekt > Erstellen**.
   - Projektname: `gameevent`
   - Pfad: `/docker/gameevent`
   - Quelle: **docker-compose.yml erstellen**
4. Füge den Inhalt von [docker-compose.yml](../docker-compose.yml) ein und
   ersetze bei `PUBLIC_URL` die Adresse durch deine eigene, mit `https://` davor.
5. Überspringe die Seite mit dem Webportal (Web Station) und schließe den
   Assistenten ab. Die Synology lädt das fertige Image und startet es.

**Prüfen:** Öffne im Heimnetz `http://<IP-der-Synology>:8480`. Die Startseite
erscheint.

## 2. Adresse mit dem Container verbinden

1. Öffne **Systemsteuerung > Anmeldeportal > Erweitert > Reverse Proxy > Erstellen**.
2. Trage unter **Allgemein** ein:

   | Feld | Quelle | Ziel |
   | --- | --- | --- |
   | Protokoll | HTTPS | HTTP |
   | Hostname | `games.example.com` | `localhost` |
   | Port | 443 | 8480 |

3. Wechsle zu **Benutzerdefinierter Kopf** und wähle **Erstellen > WebSocket**.
   Es erscheinen zwei Einträge, `Upgrade` und `Connection`. Ohne sie öffnet sich
   zwar die Startseite, aber kein Raum.
4. Speichere die Regel.

## 3. Zertifikat für HTTPS

1. Öffne **Systemsteuerung > Sicherheit > Zertifikat**. Gibt es dort schon ein
   Zertifikat, das für deine Adresse gilt, geh direkt zu Punkt 3.
2. Wähle **Hinzufügen > Neues Zertifikat hinzufügen > Zertifikat von Let's Encrypt
   abrufen**. Trage als Domainname deine Adresse und dazu deine E-Mail-Adresse ein.
   Setze es nicht als Standard, wenn auf der Synology schon andere Seiten laufen.
   Dafür muss Port 80 aus dem Internet erreichbar sein.
3. Öffne im selben Fenster **Einstellungen** und ordne der Zeile mit deiner
   Adresse das passende Zertifikat zu.

**Prüfen:** Öffne `https://games.example.com` am Handy mit **ausgeschaltetem WLAN**.
Lege einen Raum an. Erscheint die Lobby mit einem Raumcode, funktioniert alles.

## 4. Link für die Quizfragen

Öffne **Container Manager > Container**, dann den Container des Projekts `gameevent`
und dort den Reiter **Protokoll**. Unter **Projekt** gibt es diesen Reiter nicht. Ganz
am Anfang steht ein Link mit `/questions.html#` und einem Schlüssel. Wer ihn hat, kann
Fragen eintragen. Schick ihn also nur an die Leute, die mitspielen.

Steht im Protokoll `Open Trivia Database cannot be reached`, kommt die Synology
nicht zu opentdb.com. Das Quiz nimmt dann eigene und eingebaute Fragen, und von den
eingebauten gibt es nur 36. Was dann hilft, steht unter
[Das Quiz lädt keine neuen Fragen](#das-quiz-lädt-keine-neuen-fragen).

## Automatisch aktualisieren

Jede Änderung auf `main` ergibt ein neues Image. Eine Aufgabe in DSM holt es jede
Nacht ab. Sie startet den Container nur neu, wenn es wirklich eine neue Version gibt.
Ein Neustart beendet alle Räume und löscht ihre Ranglisten, darum läuft sie um 4 Uhr nachts.
In Klammern stehen die Namen bei einem englischen DSM.

1. Öffne **Systemsteuerung > Aufgabenplaner** (Control Panel > Task Scheduler). Lass vorhandene Aufgaben, wie sie sind.
2. Wähle **Erstellen > Geplante Aufgabe > Benutzerdefiniertes Skript**
   (Create > Scheduled Task > User-defined script).
3. **Allgemein** (General): Name `gameevent-update`, Benutzer `root`. Docker braucht
   diese Rechte.
4. **Zeitplan** (Schedule): täglich, 04:00 Uhr, keine Wiederholung am selben Tag.
5. **Aufgabeneinstellungen** (Task Settings): Füge dieses Skript ein. Liegt der Ordner nicht auf
   `volume1`, passe die Zeile mit `cd` an. Den genauen Pfad zeigt die File Station
   in den Eigenschaften des Ordners `gameevent`.

   ```sh
   set -e
   export PATH="$PATH:/usr/local/bin"
   cd /volume1/docker/gameevent
   docker compose pull --quiet
   docker compose up -d
   docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/vrabic/GameEvent"
   ```

   Die letzte Zeile räumt nur alte Images dieses Portals weg, keine anderen.
6. Speichere die Aufgabe, markiere sie und wähle einmal **Ausführen** (Run). Unter
   **Aktion > Ergebnis anzeigen** (Action > View Result) muss der Status normal (0)
   sein. Danach öffnet sich
   das Portal wie vorher.

**Sofort aktualisieren:** Markiere die Aufgabe und wähle **Ausführen**. Tu das nicht,
während gespielt wird.

**Pause vor einem Spieleabend:** Nimm den Haken bei der Aufgabe weg, wenn bis dahin
nichts Neues mehr dazukommen soll.

### Wenn der Testlauf einen Fehler zeigt

`docker compose ls` zeigt als `root` für jedes laufende Projekt den Namen und unter
`CONFIG FILES` den Pfad. Damit lassen sich die ersten beiden Fälle klären.

| Meldung im Ergebnis | Lösung |
| --- | --- |
| `No such file or directory` oder `no configuration file provided` | Der Pfad stimmt nicht. Den Ordner aus `CONFIG FILES` in die Zeile mit `cd` eintragen. |
| `port is already allocated` | Das Projekt heißt anders als sein Ordner, und es ist ein zweites entstanden. Das laufende Portal ist davon nicht betroffen. Im Skript in beiden Zeilen den echten Namen ergänzen: `docker compose -p <projektname> ...`. Danach nur den neuen, nicht gestarteten Container löschen (Status `Created` in `docker ps -a`). |
| `docker: command not found` | Den Pfad mit `which docker` suchen und in der Zeile `export PATH` ergänzen. |
| `'compose' is not a docker command` | In beiden Zeilen `docker-compose` statt `docker compose` schreiben. |
| `permission denied` beim Docker-Socket | Die Aufgabe läuft nicht als `root`. |

Kommt kein Fehler, aber auch keine neue Version, prüfe in der Compose-Datei die Zeile
`image:`. Dort muss `ghcr.io/vrabic/gameevent:latest` stehen.

### Watchtower

Watchtower ist hier nicht nötig. Das ursprüngliche Projekt wird seit Dezember 2025
nicht mehr gepflegt. Läuft es bei dir schon für alle Container, aktualisiert es auch
dieses Portal, möglicherweise mitten im Spiel. Ergänze dann in der Compose-Datei unter
`gameevent`:

```yaml
    labels:
      com.centurylinklabs.watchtower.enable: "false"
```

### Von Hand

1. **Container Manager > Projekt > gameevent > Aktion > Stoppen**
2. **Aktion > Erstellen**: Die Synology lädt das neue Image und startet es.

Bleibt es beim alten Stand, aktualisiere das Image unter **Image** (dort steht
„Update verfügbar“).

Die Quizfragen und der Schlüssel liegen im Volume `data` und überstehen das.
Lösche dieses Volume nicht, und lass **Bereinigen** aus, solange du die Fragen
brauchst: Ob es Volumes mitlöscht, ist nicht geprüft.

## Wenn etwas nicht geht

| Was du siehst | Woran es meist liegt |
| --- | --- |
| Der Container startet nicht, Port belegt | In der Compose-Datei `8480` links vom Doppelpunkt ändern, und im Reverse Proxy ebenso |
| Das Image lässt sich nicht laden (`denied`) | Das Paket auf GitHub ist nicht öffentlich |
| Die Startseite geht, der Raum verbindet nicht | Der WebSocket-Kopf aus Schritt 2 fehlt |
| Die Anmeldeseite von DSM erscheint | Der Hostname in der Reverse-Proxy-Regel stimmt nicht genau |
| Warnung zum Zertifikat | Die Zuordnung aus Schritt 3, Punkt 3 fehlt |
| Let's Encrypt schlägt fehl | Port 80 kommt nicht an, oder die Subdomain zeigt woandershin |
| Im Heimnetz geht die Adresse nicht, am Handy ohne WLAN schon | Der Router leitet Anfragen von innen nicht zurück |
| `502` oder die Synology-Seite „nicht gefunden“ | Der Container läuft nicht, oder der Zielport stimmt nicht |

## Das Quiz lädt keine neuen Fragen

Beim Start holt der Server Fragen von opentdb.com, je Schwierigkeit höchstens 50.
So findest du heraus, warum das nicht klappt:

1. Suche im Protokoll des Containers nach `Open Trivia Database cannot be reached`. In
   der Klammer dahinter steht der Grund, zum Beispiel `EAI_AGAIN, getaddrinfo`. Derselbe
   Grund steht nur einmal da, auch wenn der Server es alle zwei Minuten neu versucht.
   Klappt es später doch, steht dort `Open Trivia Database is available again`. Kopiere
   nur diese Zeilen, denn weiter oben steht der geheime Link für die Quizfragen.
2. Teste als `root` im Projektordner die Verbindung aus dem Container:

   ```sh
   docker compose exec -T gameevent node -e "fetch('https://opentdb.com/api.php?amount=1&type=multiple').then(async (r) => console.log(r.status, await r.text()), (e) => console.log(e.cause ?? e))"
   ```

| Ergebnis | Bedeutung |
| --- | --- |
| `200` und `"response_code":0` | Die Verbindung geht. Starte den Container neu, wenn niemand spielt, und schau eine Minute später wieder ins Protokoll. |
| `429` oder `"response_code":5` | Zu viele Anfragen. Der Dienst erlaubt eine alle fünf Sekunden. Warte kurz und teste erneut. |
| `ENOTFOUND` oder `EAI_AGAIN` | Der Container kann keine Namen auflösen. Der Server fragt in dem Fall zusätzlich die öffentlichen Nameserver 1.1.1.1 und 9.9.9.9. Dieser Testbefehl tut das nicht, darum zählt, was im Protokoll steht. Steht der Fehler auch dort, sind beide Wege blockiert. Prüfe dann den DNS-Server der Synology unter **Systemsteuerung > Netzwerk** (Control Panel > Network). |
| `EHOSTUNREACH`, `ENETUNREACH`, `ETIMEDOUT`, `ECONNREFUSED` oder `UND_ERR_CONNECT_TIMEOUT` | Etwas blockiert die Verbindung nach außen, etwa die Firewall der Synology, der Router oder ein Werbeblocker im Netz. |
| Ein Zertifikatsfehler | Die Uhrzeit der Synology stimmt nicht, oder etwas im Netz öffnet die HTTPS-Verbindung. |

### Die Firewall der Synology lässt den Container nicht hinaus

Das Portal ist erreichbar, aber aus dem Container endet jede Verbindung in einer
Zeitüberschreitung (`EAI_AGAIN`, `ETIMEOUT`, `ETIMEDOUT`), während die Synology selbst
online ist. Dann verwirft oft eine Regel „alles verbieten“ auch den Verkehr der Container.
Dieser Befehl zeigt als `root` das Netz des Portals, zum Beispiel `172.20.0.0/16`:

```sh
docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' gameevent_default
```

Lege unter **Control Panel > Security > Firewall > Edit Rules** bei **All interfaces** eine
Regel an und ziehe sie über die Regel, die alles verbietet:

- Ports: Custom, Destination port, Protocol All, `53,443`
- Source IP: Specific IP, Subnet, mit dem Netz des Portals
- Action: Allow

Als Quelle steht dort nur das interne Netz des Portals. Aus dem Internet wird dadurch
nichts zusätzlich erreichbar. Vorhandene Regeln bleiben, wie sie sind.

Docker kann dem Netz einen anderen Bereich geben, wenn das Projekt gestoppt und neu erstellt
wird. Dann passt die Regel nicht mehr. Die nächtliche Aktualisierung ändert ihn nicht. Um ihn
festzulegen, ergänze ganz unten in der Compose-Datei, ohne Einrückung, dein eigenes Netz:

```yaml
networks:
  default:
    ipam:
      config:
        - subnet: 172.20.0.0/16
```

Die Änderung startet das Portal einmal neu.

Steht `TRIVIA: off` in der Compose-Datei, ist das Laden absichtlich abgeschaltet.

## Hinweise für Claude

Du hilfst jemandem, dieses Portal auf einer Synology in Betrieb zu nehmen.

- Antworte auf Deutsch. Geh Schritt für Schritt vor, immer nur ein Schritt oder
  eine Frage auf einmal, und warte auf die Rückmeldung.
- Frag zuerst nach der Adresse, unter der das Portal laufen soll. Frag dann, ob die
  Punkte unter „Was du brauchst“ erfüllt sind.
- Gib die Compose-Datei mit der echten Adresse zum Einfügen aus. Trag diese Adresse,
  IP-Adressen oder den Schlüssel der Quizfragen **nicht** im Repository ein: Es ist
  öffentlich.
- Frag nie nach Passwörtern. Die Person klickt in DSM selbst, außer sie bittet dich
  ausdrücklich, es zu übernehmen, und du hast Zugriff darauf.
- Ändere nichts an bestehenden Reverse-Proxy-Regeln, Zertifikaten oder Containern.
- Ändere oder lösche keine vorhandenen Aufgaben im Aufgabenplaner. Prüfe aber, ob eine
  davon schon alle Container aktualisiert.
- Das Repository muss nicht geändert werden, das Image ist fertig gebaut.
- Die Namen der Schaltflächen können je nach DSM-Version leicht abweichen.

### Das Portal läuft schon: automatische Updates einrichten

1. Lass dir Name und Ordner des Projekts zeigen. Frag, ob der Ordner im Skript stimmt,
   bevor die Aufgabe angelegt wird.
2. Führe durch [Automatisch aktualisieren](#automatisch-aktualisieren): eine neue,
   zusätzliche Aufgabe, `root`, täglich 04:00 Uhr. Frag nach der Sprache von DSM und
   nenne die Menüs in dieser Sprache.
3. Frag vor dem ersten **Run**, ob gerade jemand spielt. Ein Neustart beendet alle Räume.
4. Lass dir danach das Ergebnis der Aufgabe zeigen. Bei einem Fehler hilft
   [Wenn der Testlauf einen Fehler zeigt](#wenn-der-testlauf-einen-fehler-zeigt).
5. Fertig ist es, wenn der Status normal (0) ist, das Projekt im Container Manager läuft
   und sich im Browser ein Raum öffnen lässt.
6. Kläre zum Schluss, ob das Quiz seine Fragen von außen lädt:
   [Das Quiz lädt keine neuen Fragen](#das-quiz-lädt-keine-neuen-fragen).

Lösche nie das Volume `data`. Schalte keine Firewall ganz aus, sondern erlaube nur, was
fehlt, und erst nach einem Ja der Person.

### Prüfen

Das geht mit:

```sh
curl https://games.example.com/healthz                       # antwortet mit ok
npm ci && npm run load-test -- wss://games.example.com/ws 20   # 20 Verbindungen, 20 Sekunden
```

Der zweite Befehl braucht Node 22 und dieses Repository. Er zeigt, ob WebSockets
durch den Reverse Proxy kommen und wie gleichmäßig die Bilder ankommen. Der Abstand
(`gap between ticks`) sollte im Median bei etwa 66 ms liegen.
