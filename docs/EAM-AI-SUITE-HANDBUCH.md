# EAM AI Suite v2.0.0 — Nutzerhandbuch für Einsteiger & Prüfer

> **KI-Modellierung & nachvollziehbare Architektur-Analyse · 100 % lokal im Browser**
>
> Die **EAM AI Suite v2.0.0** (`EAM-AI-Suite.html` bzw. `EAM-AI-Suite.aspx` für SharePoint) verbindet zwei Welten in einer einzigen Datei ohne Installation:
> 1. **Bestehende Architekturen analysieren & prüfen (auch komplett ohne KI):** `.qea`, `.xmi`, `.json`, ArchiMate 3.2 und `.bpmn` sofort öffnen, ungenutzte `StEKa`-Elemente automatisch ausblenden, **33 standardisierte ADMBw-Analysefragen** per Klick beantworten, farbtreue ADMBw-Sichten & BPMN-Swimlanes rendern, Abhängigkeits-Beweisketten nachweisen, gegen das vollständige **ADMBw-2026.11-Regelwerk** prüfen und per SQL/Cypher abfragen.
> 2. **Neue Architekturen per KI aufbauen & weiterbauen:** Aus Prosa, Handbüchern, Word (`.docx`), PDF, Tabellen (`.csv`) oder Bildern ein **MDG-geprüftes NAFv4-/ADMBw-Modell** erstellen — inklusive Übernahme von Standardelementen aus einem Startpaket mit unveränderten Original-GUIDs.

---

## Schnellstart in 30 Sekunden

1. **Öffnen — ganz ohne Installation:**
   - **Lokal:** Doppelklick auf `EAM-AI-Suite.html` (Edge, Chrome oder Firefox).
   - **Im Browser (direkt online):** `https://mitchel85.github.io/EAM-Toolfamilie/eam-ai-suite/`
   - **Im Intranet / SharePoint:** `EAM-AI-Suite.aspx` in eine SharePoint-Dokumentbibliothek hochladen und per Klick starten *(UTF-8 mit BOM, kein Server-Code erforderlich)*.
2. **Einstieg wählen:**
   - **„📄 Architektur analysieren“:** Öffnet eine bestehende `.qea`, `.xmi`, `.json` oder ArchiMate-`.xml` (funktioniert vollständig ohne API-Key).
   - **„🗂️ Mehrere Architekturen koppeln“:** Verschmilzt zwei oder mehr Modelle über eindeutige GUIDs zu einer gemeinsamen Landkarte.
   - **„🤖 Neu per KI modellieren“:** Startet den geführten KI-Modellbau aus Text, Word, PDF, CSV oder Bild.
3. **Dezente StEKa-Option:** Unterhalb der Buttons sehen Sie die Klickbox *„StEKa komplett laden“*. Standardmäßig bleibt sie **aus** — dann werden ungenutzte `StEKa`-Standardelemente sauber ausgeblendet, während im Modell vernetzte Standardelemente automatisch sichtbar bleiben.

![Startbildschirm der EAM AI Suite v2.0.0](images/eam-ai-suite/01_start.png)

---

## Die Oberfläche auf einen Blick

Oben finden Sie eine kompakte, entschlackte Aktionsleiste (**Öffnen**, **📋 Analysefragen**, **⚡ QS-Prüfung**, **Undo**, **Änderungen**, **⤓ Export & Diff ▾**) und darunter die klaren Arbeitsbereiche:

| Reiter | Wofür Sie ihn nutzen |
| :--- | :--- |
| **🧭 Erkunden** | Gewohnte Sparx-EA-Paketstruktur, **iterative Mehrfach-Suche (`+`)**, Element-Steckbriefe & Beziehungen |
| **✨ Virtuelle Sichten** | Farbtreue ADMBw-Sichten (`C1`, `C3`, `S1`, `L2`, `P2`, `R7`, `A8`) & **BPMN-2.0-Swimlanes** rein lesend aus der Datenbasis — frei verschiebbar |
| **🎯 Abhängigkeiten** | Deterministische Upstream-/Downstream-Beweisketten, Top-Drehkreuze, Pfadsuche & optionale KI-Einordnung |
| **🕸️ Graph** | Interaktiver Gesamtgraph mit **Drag & Drop zum Entzerren**, **Doppelklick zum Aufklappen von Nachbarn** & Mehrfach-Suche |
| **💬 Fragen** | **Chat with Data**, **Read-Only SQL** & **Cypher-Abfragen** sowie Weiterbau per deutscher Anweisung |
| **🤖 KI-Modellierung** | Neue Architektur aus Text/PDF/DOCX/Bild bauen oder ein bestehendes Modell gezielt erweitern |
| **🖼️ Modell-Sichten** | Alle bereits im Modell gespeicherten Sparx-EA-Diagramme |
| **✏️ Bearbeiten** | Elemente, Pakete, Beziehungen und Prüf-Befunde sicher vormerken & als **neue** `.qea` speichern |

---

## 1. Per KI eine Architektur bauen (`🤖 KI-Modellierung`)

Die KI arbeitet strikt nach dem geladenen Regelwerk — kein Metamodell ist fest verdrahtet:

1. **Quelle eingeben:** Beschreiben Sie Ihre Architektur in eigenen Worten oder hängen Sie `.txt`, `.md`, `.docx` (inkl. Tabellen & Bildern), `.pdf`, `.csv` oder Bilder an.
2. **KI-Zugang wählen:** Tragen Sie Ihren eigenen API-Key (z. B. OpenAI, DeepSeek oder lokales Ollama/LM Studio) ein — er verbleibt ausschließlich lokal in Ihrem Browser.
3. **Erweiterte Bau-Optionen (aufklappbar):**
   - **Regelwerk (MDG-XML):** Die aktuelle ADMBw-MDG ist bereits geladen; jede eigene Sparx-EA-MDG-XML lässt sich per Drag & Drop einlesen.
   - **Startpaket / Katalog (`.qea`):** Erkannte Standardelemente übernehmen ihre **exakte Original-`ea_guid`** und ihr Heimatpaket, statt doppelt neu erzeugt zu werden.
   - **Kontextprofil (`16k`, `8k`, `4k`) & Sichten-Modus:** Lange Texte laufen automatisch abschnittsweise mit Browser-Checkpoint; Sie entscheiden selbst, ob erst die reine Datenbasis (*Aus*) oder direkt ADMBw-Leitfaden-Sichten (*Leitfaden*) erzeugt werden.

![KI-Modellierung mit Text-/Dokument-Eingabe und lokaler KI-Anbindung](images/eam-ai-suite/02_ki_bauen.png)

---

## 2. Erkunden, Mehrfach-Suche (`+`) & smarter StEKa-Filter (`🧭 Erkunden`)

- **Paketbaum & iterative Mehrfach-Suche (`+`):** Links navigieren Sie durch die bekannte Sparx-EA-Paketstruktur, rechts sehen Sie Unterpakete, Diagramme und Elemente. Über die Suchleiste oben (inklusive **`+`** für kombinierte Mehrfach-Suchen) filtern Sie gezielt über Pakete, Sichten, Tabellen und Graph hinweg.
- **Automatischer StEKa-Filter (live umschaltbar):** Enthält Ihre Architektur ein Paket **`StEKa`** (Standardelementekatalog), filtert die Suite beim Laden automatisch:
  - **Sichtbar bleiben** alle `StEKa`-Elemente, die tatsächlich **mit dem Modell verbunden** sind (direkte Beziehung zu einem Modellelement, Platzierung auf einem Modell-Diagramm oder Referenz als `Classifier`/`Parent`).
  - **Ausgeblendet werden** reine `StEKa`-Waisen sowie `StEKa`-Elemente, die ausschließlich untereinander innerhalb von `StEKa` verknüpft sind, ohne Verbindung zum eigentlichen Modell.
  - Direkt in der Kopfzeile sehen Sie die dezente Klickbox `StEKa: X genutzt (Y ausgeblendet)` — ein Klick schaltet jederzeit live um.

![Paketstruktur, Mehrfach-Suche und Live-StEKa-Filter in der EAM AI Suite v2.0.0](images/eam-ai-suite/03_erkunden_steka.png)

---

## 3. Virtuelle ADMBw-Sichten in Leitfaden-Farben (`✨ Virtuelle Sichten`)

Selbst wenn ein Modell noch keine gezeichneten Diagramme enthält, erzeugt die Suite jede wichtige ADMBw-Sicht **rein lesend auf Knopfdruck oder per Stichwort** — ohne die `.qea`-Datei zu verändern:

- **Farbige Schnellknöpfe:** **`C1`**, **`C3`**, **`S1`**, **`L2`**, **`P2`**, **`R7`**, **`A8`** und **`BPMN`** — oder Eingabe wie *„C3 ohne Waisen“* im Suchfeld.
- **Offizielle ADMBw-Leitfaden-Farben:** Fähigkeiten in Limettengrün (`#C8D300`), Services in Rosé (`#CE8ABB`), Logik in Blau (`#66B2E4`), physische Ressourcen in Orange (`#EF7D00`), Anforderungen in Grau (`#C8C8C8`), Foundation in Gelb (`#FFD618`).
- **Live entzerren per Drag & Drop:** Greifen Sie jede Karte mit der Maus und ziehen Sie sie frei an eine ruhigere Stelle — alle orthogonalen Verbindungspfeile passen sich sofort live an. Mit **`↺ Layout zurücksetzen`** kehren Sie zur Ausgangsanordnung zurück, **`⤓ SVG laden`** speichert die entzerrte Grafik.

![Virtuelle ADMBw-Sicht P2 in offiziellen Leitfaden-Farben](images/eam-ai-suite/04_virtuelle_sichten.png)

---

## 4. BPMN-2.0-Swimlanes & Mapping auf `OperationalArchitecture`

Über den blauen **`BPMN`**-Knopf im Reiter **✨ Virtuelle Sichten** öffnen Sie die Prozess- und Swimlane-Ansicht:

- **Aus `.qea` oder externer `.bpmn`-Datei:** Erkennt vorhandene ADMBw-Prozess-Pools, Lanes, Events, Gateways, Aktivitäten sowie Kontroll-, Nachrichten- und Datenflüsse. Über **`📥 .bpmn laden`** öffnen Sie zusätzlich jede Standard-BPMN-2.0-Datei direkt im Browser.
- **Einzelne Lanes auf `OperationalArchitecture` / `OperationalPerformer` mappen:** Über die **Lane-Mapping-Leiste** ordnen Sie jede Lane per Dropdown direkt einer `«OperationalArchitecture»`, einem `«OperationalPerformer»` oder einer `«OperationalRole»` zu. Mit **`🔎`** öffnen Sie den Steckbrief, mit **`🎯 Impact`** springen Sie direkt in deren Abhängigkeitsanalyse.
- **Entzerren & Export:** Alle Prozessschritte sind per Drag & Drop frei verschiebbar und als `.svg` speicherbar.

![BPMN 2.0 Swimlanes mit Lane-Mapping auf OperationalArchitecture](images/eam-ai-suite/05_bpmn_swimlanes.png)

---

## 5. 33 Standardisierte ADMBw-Analysefragen (`📋 Analysefragen`)

Neu in **v2.0.0**: Über **`📋 Analysefragen`** in der Kopfzeile öffnen Sie den kompakten Katalog mit **33 standardisierten ADMBw-Analysefragen** (z. B. Fähigkeitsabdeckung, Schnittstellen, Dienste, Anforderungen, Lücken und Verantwortlichkeiten). Ein Klick wertet die gewählte Frage sofort deterministisch gegen Ihr geladenes Modell aus — ohne eine einzige Abfrage selbst schreiben zu müssen.

![33 standardisierte ADMBw-Analysefragen direkt am Modell](images/eam-ai-suite/08_analysefragen.png)

---

## 6. Nachvollziehbare Abhängigkeiten & Multi-Architektur (`🎯 Abhängigkeiten`)

- **Deterministische Beweisketten:** Wählen Sie ein Element und starten Sie **„🎯 Impact analysieren“**. Die Suite berechnet alle **Upstream-** (Voraussetzungen) und **Downstream-Ketten** (Betroffene bei Änderung) samt exaktem Beziehungstyp und Herkunftsmodell — komplett nachprüfbar ohne Halluzinationen.
- **Top-Drehkreuze & Brücken:** Mit **„📊 Top-Drehkreuze & Brücken“** erkennen Sie sofort die kritischsten Knoten Ihrer Architektur — und bei mehreren gekoppelten Modellen alle modellübergreifenden Brücken (`EXACT_GUID`, `STEKA_STANDARD`).
- **Optionale KI-Einordnung & Export:** Auf Wunsch fasst **„🤖 Mit KI einordnen“** die nachgewiesenen Ketten verständlich zusammen; **„⤓ Bericht (.md)“** exportiert alle Ergebnisse als prüfbares Markdown-Protokoll.

![Abhängigkeits- und Auswirkungsanalyse mit Top-Drehkreuzen](images/eam-ai-suite/06_abhaengigkeiten.png)

---

## 7. Fragen stellen, SQL/Cypher ausführen & per Sprache weiterbauen (`💬 Fragen`)

- **Chat with Data:** Stellen Sie fachliche Fragen in normalem Deutsch — die KI antwortet streng anhand der tatsächlich geladenen Elemente und Beziehungen.
- **Read-Only SQL & Cypher direkt im Browser:** Führen Sie prüfbare Abfragen gegen das geladene Modell aus (7 vorbereitete EAM-Views wie `v_elements`, `v_connectors`, `v_orphans`, `v_diagrams` sowie Cypher-Muster wie `MATCH (a)-[r]->(b) RETURN ...`) und exportieren Sie Treffer als CSV.
- **Weiterbauen per Sprache:** Ergänzen Sie neue Elemente, Beziehungen oder Änderungen per deutscher Anweisung — inklusive Live-Vorschau, Modell-Diff und 1-Klick-**`↩️ Undo`**.

![Fragen, Chat with Data und SQL/Cypher-Konsole](images/eam-ai-suite/07_fragen_sql_cypher.png)

---

## 8. ADMBw-2026.11-QS, Auto-Repair, Diff & Export (`⚡ QS-Prüfung`)

- **Vollständige Regelprüfung (`⚡ QS-Prüfung`):**
  - Prüft seit **v2.0.0** gegen das vollständige Regelwerk **ADMBw 2026.11** (189 Element-Stereotype, 147 Konnektor-Stereotype, 108.464 Konnektorregeln und 295 Property-Regeln inklusive Richtungsprüfung) bzw. nativ gegen die **ArchiMate-3.2-Matrix**.
  - **Waisen-Erkennung** (bereinigt um ausgeblendete StEKa-Elemente) mit optionalem **`🔗 Waisen per KI vernetzen`**.
  - **Sichten- & Leitfaden-QS** sowie **Textabdeckung** gegen das Ausgangsdokument (`.txt`, `.md`, `.docx`, `.pdf`) mit klickbarem Sprung zum Originalabsatz (`source_ref`).
  - **Regelbasierte Reparatur-Vorschau ohne KI:** Behebt eindeutig ableitbare MDG-Befunde deterministisch nach Ihrer Bestätigung.
- **Sicheres Speichern & Export:** Ihre Originaldatei wird **nie überschrieben**. Speichern Sie als sofort in Sparx Enterprise Architect öffenbare **`.qea`**, vergleichen Sie Stände per **`🔀 Modell-Diff`** oder exportieren Sie nach **XMI 2.1**, **JSON** und **ArchiMate 3.2**.

![Qualitätssicherung nach ADMBw 2026.11 in der EAM AI Suite v2.0.0](images/eam-ai-suite/09_qs_pruefung.png)

---

## Wann welche Variante der EAM Tool-Familie?

- **EAM AI Suite v2.0.0 (HTML / SharePoint `.aspx`):** Ideal für Workshops, Einzelplatz, schnelle KI-Entwürfe, Analysen, Sichten und Prüfungen direkt im Browser ohne Installation.
- **EAM AI Suite Python (`eam-ai` CLI, WebUI, Docker & MCP):** Gleicher Regelkern für sehr große Dokumente (> 50.000 Zeichen), parallele Chargen mit Festplatten-Checkpoint, vollautomatisches `--repair`, CI/CD-Pipelines sowie Anbindung an Open WebUI & MCP.
- **EAM Suite v2.0.0 (ohne KI):** Die bewusst auf das Wesentliche reduzierte Schwester-App ohne KI-Funktionen und ohne API-Key — perfekt für reine Prüfer, Offline-Umgebungen und den schnellen Einsatz in SharePoint.
