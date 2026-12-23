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

Öffne **Container Manager > Projekt > gameevent > Protokoll**. Beim Start steht dort
ein Link mit `/questions.html#` und einem Schlüssel. Wer ihn hat, kann Fragen
eintragen. Schick ihn also nur an die Leute, die mitspielen.

Steht im Protokoll `Open Trivia Database cannot be reached`, kommt die Synology
nicht zu opentdb.com. Das Quiz nimmt dann eigene und eingebaute Fragen.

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
   docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/vrabic/gameevent"
   ```

   Die letzte Zeile räumt nur alte Images dieses Portals weg, keine anderen.
6. Speichere die Aufgabe, markiere sie und wähle einmal **Ausführen** (Run). Unter
   **Aktion > Ergebnis anzeigen** (Action > View Result) muss der Status normal (0) sein. Danach öffnet sich
   das Portal wie vorher.

**Sofort aktualisieren:** Markiere die Aufgabe und wähle **Ausführen**. Tu das nicht,
während gespielt wird.

**Pause vor einem Spieleabend:** Nimm den Haken bei der Aufgabe weg, wenn bis dahin
nichts Neues mehr dazukommen soll.

Heißt das Projekt im Container Manager anders als sein Ordner, ergänze in beiden
Zeilen den Projektnamen: `docker compose -p <projektname> ...`. Sonst entsteht ein
zweites Projekt, und der Port ist belegt.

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
- Läuft das Portal schon und es geht nur um Updates, beginne bei
  [Automatisch aktualisieren](#automatisch-aktualisieren). Lass dir zuerst den Pfad des
  Projekts und seinen Namen im Container Manager sagen.
- Ändere oder lösche keine vorhandenen Aufgaben im Aufgabenplaner. Prüfe aber, ob eine
  davon schon alle Container aktualisiert.
- Das Repository muss nicht geändert werden, das Image ist fertig gebaut.
- Die Namen der Schaltflächen können je nach DSM-Version leicht abweichen.

Prüfen kannst du mit:

```sh
curl https://games.example.com/healthz                       # antwortet mit ok
npm ci && npm run load-test -- wss://games.example.com/ws 20   # 20 Verbindungen, 20 Sekunden
```

Der zweite Befehl braucht Node 22 und dieses Repository. Er zeigt, ob WebSockets
durch den Reverse Proxy kommen und wie gleichmäßig die Bilder ankommen. Der Abstand
(`gap between ticks`) sollte im Median bei etwa 66 ms liegen.
