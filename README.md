# Zuhause – eigene Smart-Home-App

Eine schlanke Smart-Home-Oberfläche für Zigbee-Geräte über [Zigbee2MQTT](https://www.zigbee2mqtt.io/):
Geräte, Räume, Szenen und Automationen (Wenn → Nur wenn → Dann), als installierbare Web-App (PWA)
fürs Handy. Läuft komplett lokal mit Docker, ohne Cloud und ohne Konto.

**[▶ Live-Demo ausprobieren](https://malte9799.github.io/homeassist/)** – mit erfundenen Geräten,
läuft komplett in deinem Browser (Änderungen bleiben nur bei dir).

<p align="center">
  <img src="docs/screenshots/01-zuhause.png" width="250" alt="Startseite mit Modus, Szenen und Favoriten">
  <img src="docs/screenshots/03-lampe.png" width="250" alt="Lampe mit Helligkeit, Lichtfarbe und Farbe">
  <img src="docs/screenshots/05-automationen.png" width="250" alt="Automationen mit laufendem Lichtwecker">
</p>

## Funktionen

- **Geräte**: alle gekoppelten Zigbee-Geräte, nach Raum oder Art. Bedienelemente entstehen automatisch
  aus dem, was das Gerät kann: Lampen (Helligkeit, Lichtfarbe), Steckdosen, Thermostate,
  Fenster-/Türkontakte, Bewegungsmelder, Rollläden, Sensoren. Neue Geräte direkt in der App koppeln.
- **Zuhause**: Modus (Zuhause / Nacht / Abwesend), Szenen, Favoriten und Räume auf einen Blick.
  Kachel antippen schaltet, lange drücken öffnet die Details.
- **Automationen** mit Vorlagen (Lichtwecker, Sonnenuntergang, Bewegung, Alles aus) oder eigenen:
  - *Auslöser*: Uhrzeit, Sonnenauf-/-untergang, Gerät ändert sich (optional „für X Minuten“), Modus
  - *Bedingungen*: Zeitfenster, Wochentage, Modus, hell/dunkel, Gerätezustand
  - *Aktionen*: Gerät oder Gruppe steuern („Alle Lampen im Schlafzimmer“), langsam dimmen,
    Szene, warten, Modus setzen
  - Laufende Abläufe zeigen ihren Fortschritt; wer ein Gerät von Hand bedient, stoppt sie.
- **Aktivität**: Protokoll, was wann geschaltet hat.

## Screenshots

<details>
<summary>Alle Screenshots anzeigen</summary>
<br>

*Mit erfundenen Demo-Geräten (`pnpm demo`).*

| Geräte nach Raum | Thermostat | Szenen |
|:---:|:---:|:---:|
| <img src="docs/screenshots/02-geraete.png" width="250" alt="Geräteliste nach Raum"> | <img src="docs/screenshots/04-heizung.png" width="250" alt="Thermostat mit Soll- und Ist-Temperatur"> | <img src="docs/screenshots/08-szenen.png" width="250" alt="Szenen"> |
| **Lichtwecker läuft** | **Fenster offen → Heizung aus** | |
| <img src="docs/screenshots/06-lichtwecker.png" width="250" alt="Lichtwecker mit Fortschritt im aktiven Schritt"> | <img src="docs/screenshots/07-fenster-heizung.png" width="250" alt="Automation: Heizung aus bei offenem Fenster"> | |

Am Computer mit Seitenleiste:

<img src="docs/screenshots/09-desktop.png" alt="Startseite am Computer">

Gerätedetails öffnen sich am Computer als Fenster in der Mitte:

<img src="docs/screenshots/10-desktop-lampe.png" alt="Lampe als Fenster am Computer">

</details>

## Aufbau

| Dienst        | Aufgabe                                    | Port |
|---------------|--------------------------------------------|------|
| `mosquitto`   | MQTT-Broker, nur intern                    | –    |
| `zigbee2mqtt` | spricht mit dem Zigbee-Stick               | 8080 |
| `app`         | Oberfläche, API und Automations-Engine     | 80   |

## Installation

### Was du brauchst

- Einen Linux-Rechner, der dauerhaft läuft (Raspberry Pi, Mini-PC, VM oder LXC-Container)
  mit [Docker und Docker Compose](https://docs.docker.com/engine/install/)
- Einen Zigbee-USB-Stick, z. B. Sonoff ZBDongle-P (getestet) oder ZBDongle-E

### 1. Projekt holen

```sh
git clone https://github.com/malte9799/homeassist.git
cd homeassist
```

### 2. Stick finden

Stick einstecken und den festen Pfad nachsehen:

```sh
ls /dev/serial/by-id/
```

Das ergibt etwas wie `usb-ITead_Sonoff_Zigbee_3.0_USB_Dongle_Plus_…-if00-port0`.

### 3. Einstellungen anlegen

```sh
cp .env.example .env
chmod 600 .env
```

In `.env` eintragen:

| Variable        | Bedeutung                                                              |
|-----------------|------------------------------------------------------------------------|
| `ZIGBEE_DEVICE` | voller Pfad des Sticks aus Schritt 2, beginnend mit `/dev/serial/by-id/` |
| `Z2M_PASSWORD`  | frei gewähltes Passwort für die Zigbee2MQTT-Oberfläche (Port 8080)     |
| `APP_PASSWORD`  | Passwort für die App; leer lassen = keine Anmeldung                    |
| `TRUST_PROXY`   | `0`; nur `1`, wenn die App hinter einem Reverse-Proxy läuft            |
| `TZ`            | Zeitzone für Uhrzeit-Auslöser, z. B. `Europe/Berlin`                   |

### 4. Zigbee2MQTT einrichten

```sh
cp zigbee2mqtt/configuration.example.yaml zigbee2mqtt/configuration.yaml
```

Die Vorlage passt für Sticks mit TI-Chip (ZBDongle-P, `adapter: zstack`). Für den
ZBDongle-E dort `adapter: ember` eintragen. Netzwerkschlüssel und PAN-ID erzeugt
Zigbee2MQTT beim ersten Start selbst (`GENERATE`).

> Läuft Docker in einem **Proxmox-LXC**, muss der Stick in den Container durchgereicht werden
> (z. B. `dev0: /dev/serial/by-id/…` in der Container-Konfiguration).

### 5. Starten

```sh
docker compose up -d --build
```

Danach ist die App unter `http://<IP-des-Rechners>` erreichbar,
Zigbee2MQTT unter `http://<IP-des-Rechners>:8080`.

### 6. Einrichten in der App

1. **Mehr → Einstellungen**: Ort suchen (für Sonnenauf- und -untergang).
2. **Mehr → Räume**: Räume anlegen.
3. **Geräte → +**: Kopplung starten und das Gerät in den Kopplungsmodus versetzen
   (meist: mehrmals ein- und ausschalten oder Knopf lange drücken).
4. Geräte umbenennen und Räumen zuordnen, dann Szenen und Automationen anlegen.

### Als App aufs Handy

Im Browser öffnen und „Zum Home-Bildschirm hinzufügen“ wählen (iOS: Teilen-Menü, Android: Browsermenü).
Offline-Funktionen und Standortabfrage gibt es nur über HTTPS; über HTTP im Heimnetz funktioniert
alles andere ganz normal.

## Sicherheit

Die App ist fürs **Heimnetz** gedacht. Nicht direkt ins Internet stellen; für unterwegs besser
ein VPN (z. B. WireGuard) ins Heimnetz nutzen. Wer die App trotzdem über einen Reverse-Proxy
mit HTTPS freigibt, sollte `APP_PASSWORD` setzen und `TRUST_PROXY=1` eintragen.

## Aktualisieren

```sh
git pull
docker compose up -d --build
```

Laufende Automationen (z. B. ein Lichtwecker mitten im Dimmen) brechen beim Neustart ab.

## Daten und Backup

- App-Daten (Räume, Szenen, Automationen, Protokoll): Docker-Volume `homeassist_app-data`
- Zigbee-Kopplungen und Netzwerkschlüssel: Ordner `zigbee2mqtt/`

Beides sichern. Ohne `zigbee2mqtt/` müssen alle Geräte neu gekoppelt werden.
Der Ordner enthält den Netzwerkschlüssel: nicht veröffentlichen (ist in `.gitignore`).

## Entwickeln (ohne Zigbee, mit erfundenen Geräten)

Benötigt Node.js 22 und [pnpm](https://pnpm.io/).

```sh
cd app
pnpm install
pnpm test
pnpm dev        # Demo-Server + Vite mit Hot Reload: http://localhost:5173
```

`pnpm build && pnpm demo` startet die gebaute App mit Demo-Geräten und Beispiel-Zuhause unter http://localhost:3000.

### Online-Demo (GitHub Pages)

Die Demo braucht keinen Server: Derselbe Kern wie auf dem Server (`app/server/core.js`) läuft
dann im Browser, mit den Demo-Geräten und dem Beispiel-Zuhause aus `app/server/demo-home.js`.
Daten liegen im `localStorage`, „Mehr → Demo zurücksetzen“ stellt den Anfang wieder her.

```sh
cd app
pnpm pages      # baut die Demo und legt sie in den Branch gh-pages
```

Der Branch `gh-pages` enthält nur die gebauten Dateien; `main` bleibt frei davon.
Die Demo aktualisiert sich nur, wenn `pnpm pages` läuft.

### Neue Gerätearten

Zigbee-Geräte werden generisch aus ihren „exposes“ aufgebaut (`app/server/exposes.js`).
Andere Quellen (WLAN-Geräte, Medien) kommen als weiterer Adapter mit derselben Schnittstelle
wie `app/server/z2m.js` dazu.

## Lizenz

© 2026 [malte9799](https://github.com/malte9799) – veröffentlicht unter
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.de) (Namensnennung – Nicht kommerziell).
Volltext in [`LICENSE`](LICENSE).

Du darfst das Projekt nutzen, teilen und verändern, solange du den Urheber nennst, auf die Lizenz
verweist und es **nicht kommerziell** verwendest.

## Danksagung

App-Symbol: „Potted Plant“ aus [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT-Lizenz);
dafür gilt weiter deren Lizenz.
