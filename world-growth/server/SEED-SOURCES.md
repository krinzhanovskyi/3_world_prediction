# Mitgelieferte Wirtschaftsdaten

Die Datei `seed.json` enthält 5 973 veröffentlichte Jahreswerte für die 45 Länder der Projektauswahl. Die Daten stammen aus den **World Development Indicators** der Weltbank. Alle vier CSV-Quelldateien nennen den **11. November 2026** als Aktualisierungsdatum. Das Beobachtungsjahr steht bei jedem einzelnen Wert.

| Kennzahl und Einheit | Originaldaten und Quellenangaben | Jahreswerte |
|---|---|---:|
| Bevölkerung in Personen | [SP.POP.TOTL](https://data.worldbank.org/indicator/SP.POP.TOTL) | 1 620 |
| BIP in laufenden US-Dollar | [NY.GDP.MKTP.CD](https://data.worldbank.org/indicator/NY.GDP.MKTP.CD) | 1 557 |
| Reales BIP-Wachstum gegenüber dem Vorjahr in Prozent | [NY.GDP.MKTP.KD.ZG](https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG) | 1 530 |
| Bevölkerung mit Zugang zu Elektrizität in Prozent | [EG.ELC.ACCS.ZS](https://data.worldbank.org/indicator/EG.ELC.ACCS.ZS) | 1 266 |

Die Weltbank stellt die Indikatoren unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) bereit. Die verlinkten Indikatorseiten nennen die beteiligten Statistikämter und Datenproduzenten. Die Projektdatei filtert die vier Originaltabellen nach den 45 ISO-Ländercodes und den Jahren ab 1990, überspringt leere Zellen und überträgt die Werte in JSON. Zeitpunkt und Umfang der letzten Beobachtung können je nach Land abweichen. Der jüngste Wert im Snapshot liegt für Elektrizität im Jahr 2024, für die übrigen Kennzahlen im Jahr 2025. Neue Veröffentlichungen können frühere Beobachtungen revidieren.

Die offiziellen CSV-Downloadadressen stehen im Feld `sources` der Datei. Jede Zeitreihe ist aufsteigend nach Jahr sortiert. Modellrechnungen des Projekts werden getrennt erzeugt.
