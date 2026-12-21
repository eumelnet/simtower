# SimTower · Browser Edition

Einzelspieler-Adaption für die Windows-3.x-CD. Der Browser verwendet eine deutsche Canvas-Oberfläche und einen in JavaScript übersetzten TypeScript-Simulationskern. Die Grafik- und Soundressourcen stammen aus der eigenen Installation. Die Windows-EXE wird nicht ausgeführt.

## Schnellstart

Bei vorhandenem `dist/` und `data/simtower.json` genügt `python3 start.py`. [http://127.0.0.1:8086/](http://127.0.0.1:8086/) öffnen. Alternativ `PORT=8087 python3 start.py` verwenden. Für einen Einstieg mit Mietern **Beispielturm** wählen.

## Neu aufsetzen

Voraussetzungen unter Ubuntu 24.04: Node.js 22+, Git, Python 3, libmspack und Pillow. Beim ersten Build werden die benötigten TypeScript-Dateien und die Lizenz von GitHub geladen. Spätere Builds verwenden den lokalen Cache in `vendor/`.

```bash
sudo apt install libmspack0t64 python3-pil git
python3 import_game.py /mnt/d/GAMES/SIMTOWER
npm ci
npm run build
npm test
python3 start.py
```

Der Import liest `TEMP/SIMTOWER.E1_` und `TEMP/SIMTOWER.E2_`, entpackt die beiden KWAJ-Teile und liest die Windows-NE-Ressourcentabelle. Die Datei `data/simtower.json` enthält 181 Grafiken und zehn Sounds dieser Ausgabe. Sie lässt sich auch bei leerem Server-Datenverzeichnis lokal im Browser auswählen. Die Originaldaten bleiben außerhalb von Git und Docker.

## Bauen

1. **Neuer Turm** beginnt mit 2 Mio. Dollar. Mit der Lobby im EG eine waagerechte Linie von etwa 60 Feldern ziehen.
2. Büros direkt darüber setzen. Mit **Boden** freie Stellen schließen. Aufzüge im EG ansetzen und senkrecht hochziehen. Treppen auf der unteren der beiden Etagen platzieren.
3. **Info / Miete** zeigt Raumdaten und Aufzugshalte. Ab 300 Personen werden weitere Werkzeuge freigeschaltet. Siehe [Spielhilfen](CHEAT.md).
4. Mausrad zum Zoomen, rechte Maustaste oder Pfeile zum Verschieben, Leertaste für Pause. **EG** setzt die Ansicht zurück.

**Speichern** überschreibt einen lokalen Browser-Spielstand. **Laden** oder **Weiterspielen** stellt ihn wieder her. Adresse, Port und Profil müssen gleich bleiben. Kein Import von Windows-`.TDT`-Dateien. Vor dem Schließen manuell speichern.

Es ist keine vollständige Emulation der Windows-Version. Die Oberfläche, Zeitsteuerung, sichtbaren Personen und Raumdarstellung sind vereinfacht. Einzelne Ereignistexte sind englisch. Die Simulation unterstützt spätere Einrichtungen und Ereignisse; die vollständige Kampagne bis zum höchsten Rang ist nicht durchgetestet.

## Docker und Kubernetes

```bash
docker build -t simtower-web:local .
docker run --rm -p 127.0.0.1:8086:8080 \
  --mount "type=bind,src=$PWD/data/simtower.json,dst=/usr/share/nginx/html/data/simtower.json,readonly" simtower-web:local
```

Den Python-Server vorher beenden oder einen anderen Port wählen. Der [Workflow](.github/workflows/docker.yml) baut und testet ohne CD und veröffentlicht bei Push auf `main` bzw. `v*` nach GHCR.

## Kubernetes mit Helm

**Zusätzlich zum Image erforderlich:** `simtower.json`. Für den automatischen Start auf `https://simtower.b.eumel.de` liest ein Init-Container die Originaldaten aus dem privaten Repository [spiele-data](https://github.com/eumelnet/spiele-data). Er prüft SHA-256, ergänzt fehlende Dateien im PVC `simtower-data` und bricht bei abweichenden Dateien ab. Der Webserver hat nur Lesezugriff auf die Daten.

Im Checkout von `spiele-data` einmal pro Cluster [Namespace und Secret einrichten](https://github.com/eumelnet/spiele-data#neuer-cluster). Dann im selben Checkout:

```sh
sh deploy.sh simtower
kubectl -n spiele rollout status deployment/simtower-web
```

Das Skript verwendet `webapp` 0.2.0 mit `common.yaml` und `helm/simtower.yaml`. Es setzt `local-path`, nginx-Ingress, OAuth und den ClusterIssuer `letsencrypt` voraus. Das [bisherige Manifest](k8s/deployment.yaml) bleibt als Alternative für manuell befüllte PVCs. Nicht parallel zum Helm-Release anwenden.

## Quellen

- [tower-together, Simulationskern von Patrick Hulin](https://github.com/phulin/tower-together/tree/073c0e4e4b78f440742d1f6ff8ea1ad8e7d52ccb/apps/worker/src/sim), MIT-Lizenz im Build unter `/LICENSE.md`.
- [OpenSkyscraper](https://github.com/fabianschuiki/OpenSkyscraper) als Referenz für Ressourcenkennungen und das Lobby-Bildformat.
- SimTower und die Spielressourcen gehören den jeweiligen Rechteinhabern. Die CD ist separat erforderlich.
