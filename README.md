# Nocterra · Wirtschaftsatlas

Nocterra ist ein interaktiver Wirtschaftsatlas mit deutscher Oberfläche zum Vergleichen von Daten aus 45 Ländern.

Das Projekt verbindet einen interaktiven 3D-Globus, die Ländersuche, Kennzahlen der World Bank World Development Indicators und Prognosen zum jährlichen Wachstum des realen Bruttoinlandsprodukts.

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D24-339933)
![Express](https://img.shields.io/badge/Express-5.1.0-000000)
![SQLite](https://img.shields.io/badge/SQLite-builtin-003B57)
![Three.js](https://img.shields.io/badge/Three.js-0.180.0-000000)

## Funktionen

- interaktiver Three.js-Globus mit Tages- und Nachtansicht;
- Ländersuche auf Deutsch und Russisch sowie nach ISO-3-Code;
- Kennzahlen zu Bevölkerung, BIP, realem BIP-Wachstum und Stromversorgung;
- automatische Aktualisierung der Daten über die World-Bank-API;
- lokaler SQLite-Cache mit mitgelieferten Ausgangsdaten;
- Prognosen zum Wachstum des realen BIP für 1, 3, 5 oder 10 Jahre;
- responsives Interface, Tastaturbedienung und Ersatzkarte ohne WebGL;
- integrierte Methodenbeschreibung und HTML-Tabelle mit Jahreswerten.

## Schnellstart

### Voraussetzungen

- Node.js 24 oder neuer;
- npm;
- Internetzugang zur Installation der npm-Pakete und Aktualisierung der Daten.

### Installation und Start

```powershell
cd world-growth
npm ci
npm start
```

Danach ist der Atlas unter <http://localhost:3000> erreichbar.

Den Server kannst du mit `Strg+C` stoppen.

Für einen anderen Port:

```powershell
npm start -- --port 3001
```

Falls PowerShell die Ausführung von `npm.ps1` blockiert, verwende:

```powershell
npm.cmd ci
npm.cmd start
```

Eine separate SQLite-Installation ist nicht erforderlich. Das Projekt verwendet das in Node.js integrierte Modul `node:sqlite`.

## Projektstruktur

```text
world-growth/
├── public/
│   ├── index.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── app.js
│       ├── chart.js
│       ├── globe.js
│       └── insight.js
├── server/
│   ├── server.js
│   ├── countries.js
│   ├── statistics.js
│   ├── forecast.js
│   ├── seed.json
│   └── SEED-SOURCES.md
├── data/
│   └── atlas.sqlite
├── test/
│   └── atlas.test.js
└── package.json
```

## Befehle

```powershell
npm start       # Server starten
npm test        # Tests ausführen
npm run dev     # Server im Entwicklungsmodus starten
```

Der Server nimmt standardmässig lokale Verbindungen unter `127.0.0.1:3000` entgegen.

## API

| Methode | Pfad                                  | Funktion                                      |
| ------- | ------------------------------------- | --------------------------------------------- |
| `GET`   | `/api/health`                         | Serverstatus prüfen                           |
| `GET`   | `/api/countries?search=nepal`         | Unter 45 Ländern suchen                       |
| `GET`   | `/api/countries/AGO/summary`          | Aktuelle Werte und Metadaten abrufen          |
| `POST`  | `/api/countries/AGO/refresh`          | Aktualisierung über die World-Bank-API prüfen |
| `GET`   | `/api/countries/AGO/forecast?years=5` | Prognose zum realen BIP-Wachstum abrufen      |

Zulässige Prognosehorizonte sind `1`, `3`, `5` und `10` Jahre.

## Datenspeicherung

Beim ersten Start wird die SQLite-Datenbank in `world-growth/data/atlas.sqlite` erstellt.

Die wichtigsten Tabellen sind:

- `observations` — Jahreswerte nach Land und Kennzahl;
- `revisions` — Veröffentlichungsdatum, Prüfzeitpunkt und Datenquelle.

Der Ausgangsdatenbestand befindet sich in `world-growth/server/seed.json`. Er enthält 5973 veröffentlichte Jahreswerte für 45 Länder.

Aktualitätsprüfungen werden automatisch vom Browser ausgelöst und für 24 Stunden zwischengespeichert. Ist die World-Bank-API nicht erreichbar, behält der Server die gespeicherte Statistik verfügbar.

## Prognosemethode

Die Zielgrösse ist die jährliche Veränderung des realen BIP in Prozent:

```text
World-Bank-Indikator: NY.GDP.MKTP.KD.ZG
```

Das Modell verwendet eine zusammenhängende Wachstumsreihe von mindestens acht Jahren und vergleicht drei Ansätze:

1. Wiederholung des letzten beobachteten Werts;
2. Mittelwert der letzten fünf Jahre;
3. autoregressives Modell AR(1).

Für jeden Horizont wird der Ansatz mit dem kleineren mittleren absoluten Fehler in der historischen Prüfung ausgewählt. Bei unzureichenden Daten wird das Fünfjahresmittel verwendet oder keine Prognose erstellt.

## Quellen

- Wirtschaftsdaten: [World Bank World Development Indicators](https://databank.worldbank.org/source/world-development-indicators);
- detaillierte Angaben zum Ausgangsdatenbestand: [`world-growth/server/SEED-SOURCES.md`](world-growth/server/SEED-SOURCES.md);
- Quellenangaben zu Geodaten und Texturen: [`world-growth/public/assets/geo/SOURCES.txt`](world-growth/public/assets/geo/SOURCES.txt);
- Lizenz des verwendeten Schrifttyps: [`world-growth/public/assets/fonts/DM-Sans-LICENSE.txt`](world-growth/public/assets/fonts/DM-Sans-LICENSE.txt).

Die Daten der World Bank werden unter [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/) bereitgestellt.
