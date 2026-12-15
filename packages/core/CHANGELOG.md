# Changelog

Alle Aenderungen am Lieferumfang. Fuehrende Quelle fuer die gemeinsame
Familien-Version ist `packages/core/pyproject.toml`; `scripts/sync_version.py`
und `tests/test_version_unity.py` halten Python-Kern, alle `package.json`-/
`app.json`-Manifeste, HTML-Apps, GitHub Pages, Container-Tags und diese Datei
synchron.

## 2.0.0 - 2026-12-15

### Einheitliche Familien-Version `v2.0.0` & Browser-Suite-Umbau (ADMBw 2026.11)

- **Einheitliche Versionierung (`scripts/sync_version.py`, `tests/test_version_unity.py`):**
  `packages/core/pyproject.toml` ist einzige Quelle der Wahrheit fuer alle
  12 Zellen (`package.json`), 5 App-Manifeste (`app.json`), alle HTML-/ASPX-Apps
  (per `{{VERSION}}`-Platzhalter beim Bauen), Open-WebUI-Skripte, GitHub Pages
  (`START-HIER.html`), GitHub Releases und GHCR-Container-Tags. Historische
  Einzelnummern (`v9.1`, `v8.6`, `3.14.0`, `v1.0`, `v4.0`) sind vollstaendig
  entfernt.
- **EAM AI Suite & EAM Suite (DE/EN):**
  - Iterative Mehrfach-Suche (`+`) in globaler Suche, Tabellen-Filter und Graph
    (inkl. `maxN`-Steuerung) ohne UI-Ueberladung.
  - Graph-Doppelklick zum Aufklappen direkter Nachbarn repariert.
  - Export- und Mehrfachauswahl-Popups direkt am ausloesenden Button (`position:fixed`).
  - 33 standardisierte ADMBw-Analysefragen kompakt im Analysefragen-Modal.
  - Dunkles Design vollstaendig entfernt und Oberflaeche entschlackt (QuickBar).
  - QS-Pruefung auf das vollstaendige Regelwerk `ADMBw_rules_2026.11` umgestellt
    (189 Element-, 147 Konnektor-Stereotype, 108.464 Konnektorregeln, 295 Property-Regeln
    inkl. Richtungspruefung und Auto-Repair).

## 1.0.0 - 2026-11-27

### Erstes einheitliches Release der EAM Toolfamilie (Neustart der Versionierung bei 1.0.0)

- Einheitlicher Startpunkt `v1.0.0` fuer Python-Kern (`eam-ai`), HTML-/ASPX-Suiten,
  GitHub Pages (`START-HIER.html` im `estel.email`-Design) und GHCR-Container.
- Umfasst alle Funktionen aus der vorherigen Entwicklungsreihe: 4-Format-Schicht
  (`.qea`, `.xmi`, ArchiMate `.xml`, `.json`), Modell-Diff & Undo, kleiner Kontext-Support
  (`4k`–`16k`, Kompaktmodus, rekursive Halbierung, dynamischer Stereotyp-Filter),
  Textabdeckung & Quellabsatz-Sprung, ArchiMate-3.2-Matrix & Auto-Repair im Browser,
  BPMN-L3-Katalogbruecke, abhaengigkeitsfreier 4-Format-MCP-Server (`eam-ai mcp`)
  sowie automatischer Container-Sync auf `main`.

## 3.15.0 - 2026-11-26

### Modell-Diff, Undo, Textabdeckung, Auto-Repair, kleiner Kontext-Support & Stdlib-MCP

- **Modell-Diff & Undo (`model_diff.py`, `eam-ai diff`, WebUI `/diff` & `/undo`):**
  Semantischer Vorher-Nachher-Vergleich ueber alle vier Formate (`.qea`, `.xmi`,
  ArchiMate `.xml`, `.json`) inklusive Befund-Delta sowie Revisions-Snapshots in
  `eam-ai serve`.
- **Kleine Kontextfenster (`4k`–`16k`) & Stufenlauf-Filter (`extract.py`, `stufen.py`):**
  `--kontext-tokens` in `build`, `stufe2`, `alle` und `serve` mit Kompaktmodus,
  rekursiver Chargen-Halbierung, Wortstamm-Abgleich in `_bekannte_fuer()` und
  dynamischer Filterung der Konnektor-Regeln auf aktive Element-Stereotype;
  HTTP-Timeout (`120 s`) sauber vom Gesamt-Joblimit (`1800 s`) entkoppelt.
- **Pflichtenheft-Textabdeckung & Quellsprung (`text_coverage.py`, `viewer_html.py`):**
  `eam-ai qs --text` prueft prozentual je Absatz und Kapitel die `source_ref`-Belegung;
  der HTML-Viewer bindet `quellen.json` automatisch ein.
- **Regelbasierte MDG-Reparatur (`eam-ai repair`, WebUI `/repair`):**
  Interaktive Vorschau und Anwendung deterministischer MDG-Korrekturen ohne KI.
- **Abhaengigkeitsfreier 4-Format-MCP-Server (`mcp_stdio.py`, `eam-ai mcp`):**
  Neun MCP-Werkzeuge ueber JSON-RPC 2.0 / stdio rein mit der Python-Standardbibliothek.
- **Container & Quellarchiv selbsttragend:** `Dockerfile` und `eam-ai-suite-python.zip`
  liefern `knowledge/regelwerk.json` sowie die Referenz-MDG direkt mit; das
  GHCR-Image baut bei jedem gruenen Push auf `main` automatisch neu.

## 3.9.0 - 2026-11-19

### Sichten abschaltbar, Sichten kleiner

`build --ohne-sichten` und `eam-ai stufe3 --ohne-sichten` bauen nur Pakete,
Elemente und Beziehungen. Fuer Pipelines (Pruefung, Dashboards, QEA-Analyse)
sind Diagramme ohne Wert; der Paketbaum bleibt dabei unveraendert.

Die Sichten sind ausserdem auf 30 Mitglieder je Diagramm begrenzt (vorher 60).
Eine Sicht mit mehr Kaestchen ist ein Raster, keine Aussage. Die Grenze gilt
auch fuer die Viewpoint-Uebersicht, die Startseite und die nachgezogenen
Pflichtstereotype.

## 3.8.0 - 2026-11-17

### Stufenlauf: Regelwerk, Elemente, Bau und Pruefung getrennt

`packages/core/stufen.py` und die CLI-Befehle `eam-ai stufe1` bis `stufe4`
(plus `alle`) trennen den bisherigen Einzelaufruf. Grund: Bei grossen Quellen
wanderte das komplette Regelwerk plus Quelle in jeden Prompt; der Lauf lief in
Zugriffslimits.

- **Stufe 1** liest MDG und Startpaket und legt `01_regelwerk.json`,
  `01_startpaket.json` und `01_steka.qea` ab. Das Startpaket wird nicht als
  Modell kopiert -- nur seine Elemente als Katalog unter einer eigenen
  `StEKa`-Wurzel. Fremde Wurzelpakete und Sichten (MASC-Problem) bleiben draussen.
  Ein StEKa ohne `ea_guid` wird trotzdem gelesen; die Kennungen werden dann
  deterministisch aus Paket, Stereotyp und Name gebildet.
- **Stufe 2** extrahiert zuerst nur Elemente, dann nur Beziehungen, je Quelle
  in Chargen. Jeder Aufruf wird als `02_chargen/*.json` gespeichert; ein
  erneuter Lauf setzt an der ersten fehlenden Charge fort. `--pause` wartet
  zwischen zwei Aufrufen (Default 120 s), auch zwischen Element- und
  Beziehungslauf.
- **Stufe 3** baut aus `02_antwort.json` die Leitfaden-Architektur (offline,
  `--backend datei`) und nutzt das Startpaket als EA-Tabellenhuelle. Die
  Ausgabe ist damit in Enterprise Architect zu oeffnen, ohne fremde Inhalte.
- **Stufe 4** prueft Leitfaden, Geometrie, Integritaet und EA-Oeffnung und
  schreibt einen JSON-Bericht.

Die Prompts von Stufe 2 sind kleiner als der Vollprompt: Elementlauf ohne
Beziehungsmatrix, Beziehungslauf nur mit den bereits erfassten Endpunkten.
`eam-ai build` bleibt unveraendert der Einzelaufruf.

### Leitfaden-Struktur und `--ohne-wizard`

`knowledge/leitfaden/pruefung.json` fuehrt jetzt 46 Pakete, 44 Sichten und
22 Pflichtstereotype (`A2/Stakeholder`, `L2-L3`, `C1-S1`,
`S1/Service Taxonomy`). `build_regelwerk.py --ohne-wizard` uebernimmt den
Model-Wizard-Anteil aus dem vorhandenen Artefakt, wenn das Vorlagenverzeichnis
fehlt. Der Architekturbau zieht die Paketachse aus `leitfaden.PACKAGES`, bricht
bei fehlenden Zielpaketen ab und legt fuer leere Sichten ein Note-Element an.
Sichtgeometrie folgt der EA-Konvention (RectTop naeher an 0 als RectBottom).

### Weboberfläche: ein Feld für das Startpaket

`eam-ai serve` hat in Schritt „2. Startpaket“ genau ein Dateifeld: die
`.qea`-Datei mit den Standardelementen. Sie geht als `--startpaket`
und zugleich als `--katalog` an denselben Aufruf wie auf der Kommandozeile,
damit genannte Standardelemente die EA-Kennung, ihr Heimatpaket und die
daranhängenden Taxonomien behalten. Das Paket wird nur gelesen und nie als
Modell kopiert; eine defekte oder falsch benannte Datei wird schon beim Upload
mit Klartext abgelehnt, nicht erst im Lauf.

Die Seite ist zweispaltig, sodass der gesamte Ablauf ohne Scrollen sichtbar
ist.

## 3.7.0 - 2026-11-09

### Graph: Modelle als SQLite-Graph abfragen

`packages/core/graph.py` legt ein Modell als Graphen ab (SQLite, kein Neo4j) --
aus `.qea`, ArchiMate-XML oder IR-JSON, mit denselben Kennungen. Knoten sind
Elemente und Pakete (Typ, Stereotyp, Kennung, ArchiMate-Typ), Kanten die
Beziehungen. Zwei Abfragen sind der Zweck: welche Elemente an einer Faehigkeit
haengen (`elemente_an_faehigkeit`, BFS oder rekursives SQL ueber
`v_nachbarschaft`) und welche Kanten ungueltig sind (`ungueltige_kanten` gegen
die ArchiMate-3.2-Matrix). Der Graph zeigt das Modell, wie es ist, und
repariert nichts -- die Befunde K02/K04/K05 decken sich exakt mit den Zaehlern
des Writers (`self_edges`, `remapped`, `inverted`); Ports/Parts/Pins werden wie
im Export auf den Traeger gezogen und als Hinweis K09/K10 ausgewiesen.
Doku: `docs/GRAPH.md`, 40 Tests: `tests/core/test_graph.py`.

### ArchiMate lesen: XML zurueck ins IR, Rundlauf bewiesen

Die Familie kann ArchiMate jetzt auch lesen. `packages/core/archimate_reader.py`
ist die Umkehrung des Writers: Es parst das Open-Group Model Exchange Format und
liefert dasselbe IR wie `qea_reader.py` (`packages`, `elements`, `connectors`,
`diagrams`). Aufruf ueber `eam-ai archimate-read --in MODELL.xml --out IR.json`
oder direkt als Modul.

- **Was gelesen wird:** Elemente, Beziehungen, Properties, der
  Organisationsbaum (`<organizations>`) und `Grouping`-Elemente. Die vier
  ADMBw-Properties des Writers werden zu IR-Feldern, jede weitere Property zum
  Tagged Value; fehlt die Metaklasse, gilt der `xsi:type` als `ea_type`
  (Import aus fremden ArchiMate-Werkzeugen).
- **Dokumentreihenfolge bleibt erhalten.** Anders als der qea-Reader sortiert
  der ArchiMate-Reader nicht -- der Writer schreibt in IR-Reihenfolge, und nur
  so ist der Rueckweg byte-identisch.
- **Identitaet:** Die XML-Kennung wird woertlich uebernommen, wenn sie sich
  nicht aus der GUID ableiten laesst (neues optionales IR-Feld `identifier`),
  und vom Writer bevorzugt. Das betrifft die aus Paketen erzeugten
  Grouping-Elemente und alle Beziehungen (das Format kennt dort keine
  GUID-Property).
- **Writer idempotent:** Bereits vorhandene ArchiMate-Typen bleiben Typ
  (`Serving`, `Flow`, `Triggering`, `Access`, `Influence`, `Assignment`,
  `Specialization` waren im `TYPE_MAP` nicht enthalten und waeren beim
  Rueckweg verloren gegangen); Modellname und -kennung kommen aus
  `meta.archimate`.
- **Rundlauf bewiesen:** `qea -> XML -> IR -> XML` ist byte-identisch --
  Testarchitektur 399 Elemente/422 Beziehungen (402.890 Bytes), MASC 1.019/1.569
  (1.165.972 Bytes); das IR ist nach dem zweiten Lesen gleich dem nach dem
  ersten. Das gelesene IR laeuft unveraendert durch `qea_writer.plan_model`
  und `validator.validate_model` (Rueckweg nach `.qea` getestet). Die erste
  Strecke ist bewusst verlustbehaftet und im Writer-Report gezaehlt
  (Darstellungstypen, BPMN-Mechanik, zusammengefasste Ports); byte-identisch
  ist die Strecke ab XML.
- **Grenzen, offen ausgewiesen:** Eigene Properties und der Organisationsbaum
  werden gelesen, aber vom Writer nicht zurueckgeschrieben; ein fremdes Modell
  ist deshalb erst ab dem ersten eigenen Export ein Fixpunkt. Sichten werden
  gezaehlt, nicht uebernommen.
- Neue Tests: `tests/core/test_archimate_reader.py` (25 Tests: Lesen,
  Properties, Organisationsbaum, Kennungen, laute Fehler, Rundlauf beider
  Modelle, IR-Kompatibilitaet fuer `qea_writer` und `validator`, CLI).

### ArchiMate verstehen und pruefen

`packages/core/archimate_check.py` ist der Werkzeugpfad fuer die KI: **lesen ->
zusammenfassen -> beurteilen**. Es nimmt Model Exchange XML, IR-JSON oder
`.qea` (`eam-ai archimate-check --in MODELL`) und liefert einen
Qualitaetsbefund in der Sprache der Suite.

- **Drei Pruefungen aus der Aufgabe:** offene Referenzen (Kante zeigt auf ein
  fehlendes Element), Matrixverstoesse (Typpaar laut ArchiMate-3.2-Matrix
  nicht erlaubt -- dieselbe `archimate/relationships.xml`, die der Writer
  anwendet) und verwaiste Elemente (an keiner aufloesbaren Beziehung). Dazu
  doppelte Kennungen, Selbstbezuege und unbenannte Elemente.
- **Nicht pruefbar bleibt sichtbar:** Elemente ohne Konzept, Kanten ohne
  Beziehungsart und Pakete als Kantenendpunkt werden gezaehlt, nicht geraten.
- **Eine Zuordnungskette:** Stereotyp und Metaklasse loest dieselbe Funktion
  auf wie beim Schreiben (`archimate_writer.archimate_konzept`). Der Befund
  beurteilt damit dasselbe Modell, das der Export schreibt.
- **Vier Ausgaben:** Text, Markdown, JSON und `prompt`. Der Prompt-Kopf sagt
  der KI, dass nur der Befund gilt: keine erfundenen Elemente, Beziehungen,
  Zahlen oder Quellen; Antwort auf Deutsch; Belegstelle `<Paket>::<Element>`
  oder Kennung. Er stimmt woertlich mit `qea_chat.PROMPT_KOPF` ueberein (Test).
- **Deterministisch und laut:** kein Zeitstempel, kein Zufall; unlesbare
  Datei/fehlende Matrix -> `ArchimateCheckError`, Exit 3. Exit 1 bei Fehlern,
  mit `--strict` auch bei Warnungen.
- **Beispielberichte im Paket:** `examples/archimate/BEISPIELBERICHT.md`
  (Pruefmodell, 3 Fehler/4 Warnungen) und `fixtures/BEISPIELBERICHT-MASC.md` (Test-Fixture)
  (Musterarchitektur, 1.430 Elemente/1.747 Beziehungen: 61 Fehler -- 60
  Matrixverstoesse und eine doppelte Kennung --, 171 Warnungen). Der kleine
  Bericht wird im Test Byte fuer Byte gegen die Ausgabe geprueft.
- Neue Tests: `tests/core/test_archimate_check.py` (35 Tests: Konzept- und
  Beziehungsaufloesung, jede Pruefung, Formate, Determinismus, Prompt-Regeln,
  CLI und `eam-ai`-Verdrahtung, Matrix-Konformitaet der Writer-Ausgabe; beide
  Beispielberichte werden Byte fuer Byte gegen die Ausgabe geprueft).

### Konverter nach Audit korrigiert (Guide 2026.06)

Der Writer folgt jetzt dem NAFv4.1-ArchiMate-Guide, soweit die
ArchiMate-3.2-Beziehungsmatrix es erlaubt. Grundlage war der Soll-Ist-Audit
gegen 513 Guide-Zeilen (47 Viewpoint-Tabellen).

- **23 Element-Regeln berichtigt:** View/Viewpoint/ArchitecturalDescription ->
  Representation, Standard -> Contract, Constraint-Familie -> Requirement,
  ProjectMilestone -> ImplementationEvent, Function -> BusinessProcess,
  Software -> SystemSoftware, Protocol -> Artifact, Energy -> Material u. a.
- **Beziehungen aus der Matrix:** `Influence` und `Assignment` entstehen aus
  den Guide-Relationen statt aus einem Serving-Default; ein unbekannter
  Stereotyp wird `Dependency`/`Association`, nie Serving.
- **Kantenlogik:** Ist eine Kante nur in Gegenrichtung legal, wird sie
  invertiert und gezaehlt (`inverted`). Sonst greift ein semantisch geordneter
  Fallback (Serving -> Assignment, Realization -> Serving/Assignment,
  Composition -> Aggregation; Specialization nie als Realization-Ersatz).
- **Report zaehlt jede Naeherung getrennt:** `inverted`, `self_edges`,
  `duplicates`, `note_links`, `skipped_display` vs. `skipped_fachlich`,
  Paketzaehler (`packages`, `packages_emitted`, `packages_not_emitted`),
  `approximations`, `remap_by_type`; der CLI-Report zusaetzlich `unmapped`
  und `remap_samples`.
- **MASC nach der Korrektur:** 1.019 Elemente/1.569 Beziehungen (vorher
  984/1.526), Umbauten 116 -> 38, offene Kanten 100 -> 51, Influence 336,
  Assignment 11; Ausgabe deterministisch (drei Laeufe byte-identisch).
- **Regeln mit Test:** 33 Beziehungs- und 27 Element-Regeln, je ein Test in
  `tests/core/test_archimate_mapping.py`; die Report-Matrix in
  `tests/core/test_archimate_format.py`.

### Doku und CLI

README (Familie und Paket) beschreiben ArchiMate als Lese-, Schreib- und
Pruefformat. Die CLI-Uebersicht nennt die vier Aufgaben: Export
(`eam-ai archimate`), Import (`eam-ai archimate-read`), Pruefung
(`--strict` plus `--report`, Exit 1 bei offenen Kanten oder Warnungen) und
Modellbefund (`eam-ai archimate-check` mit `--format text|md|json|prompt`).
Die Grenzen je Richtung stehen im Paket-README und im Writer-Report.

## 3.6.0 - 2026-11-07

### ArchiMate 3.2 als viertes Zielformat

Der Konverter ist Teil der Familie geworden: `packages/core/archimate_writer.py`
liest dasselbe IR wie `.qea`, `.xmi` und `.json` und schreibt das Open-Group
Model Exchange Format. Aufruf ueber `eam-ai archimate --ir MODELL --out ZIEL`.

- **Eigener Unterbefehl** `eam-ai archimate` (Exit 1 bei `--strict`, wenn
  Kanten nicht aufloesbar sind) plus eigenstaendiger Modulaufruf
- **Traeger-Aufloesung:** Ports, Parts und ActionPins entfallen als Element,
  ihre Kanten laufen auf das Traegerelement. Der Reader liefert dafuer neu
  `with_refs=True` (Feld `ref`) und `with_owners=True` (Feld `owner`) --
  additiv, bestehende IR-Aufrufer bleiben unberuehrt
- **Beziehungsmatrix** aus Archi (EPL-2.0, `archimate/relationships.xml`):
  illegale Kanten werden ueber `Realization -> Serving -> Association`
  umgebaut und im Report gezaehlt, nicht still umgedeutet
- **Kein 1:1-Mapping:** Der NAFv4.1-Guide (2026.06) laesst mehrere ArchiMate-
  Typen je NAF-Element zu; die Tabelle steht in `ELEMENT_MAP`, Fallbacks
  (`element_fallback_*`) und nicht abbildbare EA-Typen stehen im Report
- **Deterministisch:** GUID aus dem IR, sonst SHA-256 aus Paketpfad, Stereotyp
  und Name; zwei Laeufe erzeugen dieselben Bytes
- MASC: 984 Elemente, 1.526 Beziehungen, 122 eingezogene Ports/Parts,
  116 umgebaute und 100 nicht aufloesbare Kanten (Zustaende/Ereignisse/
  Entscheidungen ohne ArchiMate-Aequivalent)
- Neue Tests: `tests/core/test_archimate_format.py` (Determinismus,
  geschlossene Referenzen, Traeger-Aufloesung, laute Fehler, Typweissliste)

## 3.5.1 - 2026-11-06

### Extraktor: amtliche MDG per Knopfdruck, besserer Kontrast, iterativer Prompt

Das feste Release v3.5.0 enthielt noch den Stand von gestern Abend -- die
Aenderungen vom 06.11. waren nur auf der Projektseite und im Nachtlauf.
Diese Fassung bringt beides wieder zusammen.

- ADMBw Extraktor: Knopf "Amtliche MDG laden" holt die vom Waechter gepflegte
  Datei von der Projektseite (gleiche Herkunft, kein CORS) und prueft die
  SHA-256 im Browser, bevor er verarbeitet
- Anleitung "Regeldateien in einem Chatbot nutzen" folgt dem Theme; im Dark
  Mode war heller Text auf fast weissem Grund (Kontrast jetzt 12,5:1)
- Master-Prompt verlangt iteratives Arbeiten: 10-15 Elemente pro Schritt,
  Zwischenstand ausgeben -- Schutz vor Kontext-Ueberlauf
- Die Iterationsregel steht im Generator (packages/rules/documents.py), damit
  die Ein-Quellen-Regel gilt und die Wissensbasis reproduzierbar bleibt
- Projektseite: Publish-Job liest das Repository (Checkout), sonst fehlt
  packages/rules/CURRENT beim Ausliefern

## 3.5.0 - 2026-11-05

### Zwei neue Zielformate: XMI 2.1 und JSON-Batch

`.xmi` und `.json` sind jetzt Ausgabeformate wie `.qea`: dieselbe Quelle,
dasselbe Regelwerk, dasselbe Governance-Gate (Export erst bei 0 Fehlern).

- `eam-ai build --format {qea,xmi,json}` -- die Endung der Zieldatei muss
  zum Format passen, sonst bricht der Lauf laut ab
- `xmi_writer.py` / `xmi_reader.py`: UML 2.x + EA-Erweiterungen
  (Stereotypen, Tagged Values, Sichten); Roundtrip verlustfrei
  (Fixpoint und Querformat qea -> xmi -> ir geprueft)
- `json_batch.py`: Knoten/Kanten-Graph fuer ArAMIS/Neo4j; verbindliches
  Schema `batch-schema.json` (JSON Schema 2020-12); Pakete sind Knoten,
  Zaehler sind gezaehlt
- QEA-Analyzer (Open-WebUI/MCP) liest `.xmi`-Modelle: Konvertierung beim
  Laden in eine Temp-`.qea` ueber die Kern-Module, Zahlen identisch zum
  `.qea`-Original
- Format-Module sind eigene Kanten im Abhaengigkeitsgraphen
  (`scripts/sync_dependency_files.py`, `scripts/dependency_rules.py`)

## 3.4.3 - 2026-11-05

### Pronomen in der Prosa-Extraktion

"Danach sendet sie die Rechnung an den Kunden" ergab bisher den Schritt
"Sie die Rechnung senden". Das Pronomen ist das Subjekt im Inversionssatz,
nicht das Objekt: es wird uebersprungen, die Rolle aus dem vorigen Satz
uebernommen und die Begruendung nennt das Pronomen.

- Schrittnamen jetzt "Rechnung senden", "Zahlungseingang buchen"
- Gleiche Korrektur im HTML-Studio (JS-Port)
- Test fuer Objekt, Rolle und Begruendung

## 3.4.2 - 2026-11-05

### Auftrag bei der Prosa-Extraktion

Neben dem Text laesst sich ein Auftrag mitgeben, etwa "Anbei das Handbuch,
extrahiere den Prozess Rechnungslauf". Genannt der Auftrag einen Prozess,
schneidet das Werkzeug genau diesen Abschnitt aus dem Dokument; ohne Treffer
wird der ganze Text ausgewertet, und der Hinweis sagt das offen.

- HTML-Studio: Feld "Auftrag (optional)" ueber dem Prozesstext
- Kommandozeile: `--anweisung`
- KI-Adapter: der Auftrag geht als Vorgabe in die Anfrage
- Test: Abschnittswahl in Python, Marker im Studio

## 3.4.1 - 2026-11-05

### BPMN Studio: Kommandozeile

`python -m bpmn.cli` mit vier Befehlen: `pruefen`, `konform`, `export`
(XML/SVG/PNG) und `extrahieren`. Damit ist die Python-Fassung nicht nur eine
Bibliothek, sondern ein benutzbares Werkzeug. Test deckt alle vier Befehle ab.

## 3.4.0 - 2026-11-05

### Neues Werkzeug: BPMN Studio

Prozesse als BPMN 2.0 lesen, anzeigen, bearbeiten, pruefen und ausgeben.
Zwei Fassungen aus einer Quelle: `packages/bpmn/` (Python) und
`apps/bpmn-studio/` (Einzeldatei, offline).

- BPMN 2.0 mit Diagrammgeometrie; XSD-validiert, Roundtrip byte-stabil
- Pruefung nach den L4-MK-Konventionen des Leitfadens (20 Regeln), Befunde
  mit Regel-ID und Objektname
- Knopf "ADMBw-konform machen": Transformation mit Protokoll, idempotent
- Export XML, SVG, PNG; SVG und PNG deterministisch
- Prosa-Extraktion regelbasiert; KI-Adapter optional und standardmaessig aus
- `.qea`-Bruecke ueber den vorhandenen Writer
- bpmn.js 18.31.1 (MIT) gebuendelt, keine Laufzeit-Netzabhaengigkeit

Kompatibilitaet zu bpmn.io selbst geprueft (Import, 10/10 Assoziationen,
0 Seitenfehler); ARIS und Enterprise Architect nur aus Dokumenten belegt --
siehe `docs/BPMN-KOMPATIBILITAET.md`.

## 3.3.6 - 2026-11-04

### Altnamen wirklich im Release

3.3.4 hat die Altnamen gebaut, aber der Release-Ablauf laedt nur eine feste
Dateiliste hoch -- `EAM-MDG-Parser.html` und `eam-mdg-parser.py` fehlten
deshalb im Release und die alten Links liefen ins Leere. Die Liste ist
ergaenzt; beide Namen werden jetzt mitgeliefert.

## 3.3.5 - 2026-11-04

### Anleitung: Regeldateien im Chatbot

Der ADMBw Extraktor, die Startseite und die README erklaeren jetzt an derselben
Stelle, wie die sechs Markdown-Regeldateien in einem Chatbot genutzt werden --
mit Schritt fuer Schritt fuer Open WebUI (Knowledge-Sammlung, `#` im Chat,
Zuordnung am Modell) und fuer ChatGPT, Claude, Gemini und lokale Modelle.

Klarstellung: Der Chatbot schlaegt vor, er prueft nicht; bei Widerspruch gilt
die MDG.

## 3.3.4 - 2026-11-04

### Altnamen bleiben bedienbar

`ADMBw-Extraktor.html` und `admbw-extraktor.py` werden zusaetzlich unter den
frueheren Namen `EAM-MDG-Parser.html` und `eam-mdg-parser.py` ausgeliefert.
Inhalt und Pruefsumme sind identisch; alte Links und Lesezeichen laufen
weiter. Die neuen Namen bleiben die empfohlenen.

## 3.3.3 - 2026-11-04

### ADMBw Extraktor

Der MDG-Parser heisst nach aussen ADMBw Extraktor. Umbenannt sind die
Auslieferungen (ADMBw-Extraktor.html, admbw-extraktor.py), die Titel in der
Browser-Fassung und die Hinweise in README und Release-Seite.

Die Engine bleibt `mdg_parser.py` und technologieneutral: sie liest jede
MDG-/UML-Profil-XML. Die Marke steht nur in der Auslieferung.

## 3.3.2 - 2026-11-04

### EAM Suite

Die Referenzdaten (ADMBW-Grid, Viewpoint-Namen, Elementlisten, Topologie)
werden beim Bauen aus `knowledge/regelwerk.json` erzeugt, nicht mehr von Hand
gepflegt. Damit stimmen die angezeigten Elemente mit der MDG ueberein; die
bisherige Liste war eine abgeschriebene NAF-Fassung und wich bei allen 52
Sichten ab. Der Bau bricht ab, wenn die eingebettete Fassung vom Regelwerk
abweicht.

Version 8.6.

## 3.3.1 - 2026-11-04

### EAM Suite

Die Sicht-Renderer- und BPMN-Ansicht aus 3.3.0 ist zurueckgenommen: Die
EAM Suite zeichnet Sichten nicht mehr selbst. Erhalten bleiben Bearbeiten,
Zusammenlegen, Notizen und der Issue-Tracker (Stereotyp «Issue», JSON- und
.qea-Export).

Diese Fassung ist die gueltige Auslieferung; 3.3.0 enthaelt noch die
BPMN-Ansicht.

## 3.3.0 - 2026-11-04

### Wissensbasis

Ein Artefakt statt drei getrennter Quellen: `knowledge/regelwerk.json` fuehrt
je Viewpoint zusammen, was die MDG erlaubt, was die Leitfaeden verlangen und
wie der Model Wizard die Sicht mustert. 54 Viewpoints, jede Aussage mit
Herkunft, Widersprueche gemeldet statt stillschweigend aufgeloest.

### Leitfaeden

Der bisher fehlende Leitfaden "Projektarchitekturen (PBN) - Anteil Service und
System" (V2.1) ist ausgewertet: 226 Modellierungskonventionen. Die
FFfmLV-Konventionen wurden neu aus dem PDF gewonnen (303 Eintraege); dabei
sind Reste der Verweisspalte aus dem Text verschwunden.

### MDG-Leser

`UIToolboxes` werden gelesen: 53 Werkzeugkaesten mit Stereotyp und
Metaklasse. Damit ist belegt, welche Elemente eine Sicht vorsieht.

### Model Wizard

Assoziationen der 52 Vorlagen werden aufgeloest statt nur gezaehlt -- beide
Enden ueber die xmi.id, auch fuer ActionState, Transition und ClassifierRole.

### EAM Suite

Die Fassung mit BPMN-Darstellung ersetzt die vorherige Auslieferung.

## 3.2.7 - 2026-10-27

### EAM Suite

Die Schaltfläche „MASC laden" und die zugehörige Ladefunktion entfallen. Die
Musterarchitektur wird bei Bedarf über „Eine Architektur laden" geöffnet.

## 3.2.6 - 2026-10-27

### Release-Asset

`EAM-Suite-en.html` wird jetzt auch als Release-Asset veröffentlicht. In 3.2.5
lag die Datei zwar auf GitHub Pages und in der Prüfsummenliste, fehlte aber in
der Asset-Liste des Releases.

## 3.2.5 - 2026-10-27

### Englische Fassung der EAM Suite

Die EAM Suite gibt es zusätzlich als `EAM-Suite-en.html` mit englischer
Oberfläche. Die Datei steht im Release neben der SharePoint-Fassung; die
Quellen und das Übersetzungswörterbuch liegen unter `apps/html-editor/`.

## 3.2.4 - 2026-10-27

### Beschreibung

Die EAM AI Suite wird als Bauen, Prüfen, Ansehen, Bearbeiten und Speichern
beschrieben. Das Handbuch ist kein Produktmerkmal; der Rückweg `.qea` →
Handbuch → Vergleich steht als Test in der README, nicht im Workflow.

## 3.2.3 - 2026-10-27

### Startseite

Der einleitende Absatz und die drei Schritte (Werkzeug wählen, Datei
herunterladen, im Browser öffnen) entfallen. Unter „Welches Werkzeug wofür"
stehen direkt die Karten.

## 3.2.2 - 2026-10-27

### Auslieferung

3.2.1 zeigte als Tag auf den Stand vor zwei Nachbesserungen: die Startseite
sagt wieder „Fünf Werkzeuge", und der MCP-Server findet das Open-WebUI-Tool
auch unter dem Auslieferungsnamen `eam_qea_analyzer_openwebui.py`. 3.2.2 baut
alle Assets reproduzierbar aus genau diesem Stand; die Dateien sind sonst
unverändert.

## 3.2.1 - 2026-10-27

### Lieferumfang

Der EAM QEA Analyzer ist keine eigene HTML-Auslieferung mehr; Analyse, Sichten
und Viewer stecken in der EAM Suite. Dafür werden zwei eigene Python-Wege
ausgeliefert: das Open-WebUI-Tool und der MCP-Server (beide brauchen einander).
Der EAM MDG Parser liegt als HTML und als Python-Skript bei; das Python-Skript
ist dieselbe Datei wie `mdg_parser.py` im Python-ZIP.

## 3.2.0 - 2026-10-26

### Kennungen woertlich erhalten (Gross-/Kleinschreibung)
`catalog_index`, `qea_writer` und die HTML-Suite behandelten `ea_guid` bisher
als Grossbuchstaben. Eine Kennung mit Kleinbuchstaben aus Katalog oder
Startpaket kam zwar als dieselbe UUID heraus, aber nicht Zeichen fuer Zeichen
identisch. Jetzt wird nur ohne Gross-/Kleinschreibung verglichen; geschrieben
bleibt die vorhandene Schreibweise. In der HTML-Suite werden vorhandene Zeilen
des Grundgeruests ausserdem direkt wiederverwendet statt neu angelegt.

### Vermerke an wiederverwendeten Bestandselementen
Traf ein extrahiertes Element auf eine vorhandene Zeile im Startpaket ohne
eigenen Vermerk (`Note`), ging der aus dem Quelltext gewonnene Absatz beim
Zusammenfuehren verloren (`model_merge` und HTML-Suite). Leere Vermerke am
Bestandselement werden jetzt aus der Quelle gefuellt, vorhandene Vermerke
bleiben unangetastet.

### Chargen nach Quelltextlaenge und Bestand im Prompt
`extract_batched` misst die Chargenschwelle jetzt am Quelltext statt am Prompt
und waehlt je Abschnitt zuerst die im Abschnitt genannten Bestandselemente.
Endpunkte einer Beziehung, die im Bestand stehen und im zitierten Absatz
woertlich vorkommen, werden mit diesem Absatz als Beleg uebernommen.

### Einheitliche Zaehlung und bereinigte Auslieferungen
Python-Parser, HTML-Suite und MDG-Web-Parser nutzen dieselben 19
Beziehungs-Metaklassen (138 Beziehungs-Stereotype in NAFv4-ADMBw 2026.05).
Hersteller- und Systemkuerzel in den ausgelieferten HTML-Werkzeugen sind durch
neutrale Fachbegriffe ersetzt.

### Lange Beschreibungen im Browser
Die HTML-Suite schickte die ganze Quelle in einem Aufruf und schnitt bei
12.000 Ausgabetokens ab -- ein Handbuch passt dort nie hinein. Jetzt teilt sie
an Kapitelgrenzen, ueberspringt reine Verzeichnisse (Namenslisten ohne Satz),
fuehrt die Teile ueber Name und Stereotyp zusammen und halbiert einen Abschnitt
erneut, wenn die Antwort trotzdem zu lang ist.

### Kanten folgen ihren Elementen
Uebernimmt der Katalog ein Element in sein Heimatpaket, zeigten dessen Kanten
weiter auf das alte Paket; der Export brach mit "zeigt auf kein deklariertes
Element" ab. Die Referenzen werden jetzt mitgezogen. Zusaetzlich haengt eine
Kante am Paket ihres Elements, nicht am Zielpaket des Laufs.

### Zusammenfuehren ohne Kennungsgleichheit
`merge_models` loeste Endpunkte nur ueber die `ea_guid`. Zwei Laeufe, die
dasselbe Element unabhaengig anlegen, verloren die Kante still. Jetzt greift
ein Rueckgriff ueber Paketpfad, Name und Stereotyp.

### Keine Modellbesonderheiten im Anwendungscode
Ein fest eingetragenes Baugruppenverzeichnis, ein Beispielszenario in
Platzhalter und Slider, ein Beispielname in Vorlage und Rezept sowie ein
Pruefskript mit eingehaerteten Modellnamen sind entfernt. Das Handbuch
erklaert Baugruppen jetzt aus Name und Vermerk. `scripts/check_no_model_leak.py`
prueft den Anwendungscode gegen die Namen eines beliebigen Modells.

### Handbuch vertraegt beliebige Modelle
Ein Modell darf "Architektur" heissen und gesperrte Begriffe in Notizen
tragen: der erzählende Teil ersetzt sie, das Verzeichnis nennt weiter die
echten Namen. Zahlen ohne Beleg, Wiederholungen und unerzaehlte Kanten sind
Befunde im Bericht statt Abbruchgruende.

## 3.1.1 - 2026-10-26

### Dokumentation

- Bauanleitung nennt `--katalog`: Standardelemente werden beim Bauen aus Prosa
  uebernommen (Kennung und Heimatpaket aus dem Katalog), neue Elemente bleiben
  abgeleitet.

## 3.1.0 - 2026-10-26

### Neu

- **Standardelemente aus dem Katalog.** `eam-ai build --katalog katalog.qea`
  liest den Standard-Elementekatalog (z. B. `Modellelementekatalog` der MASC,
  1.162 Elemente) und uebernimmt fuer genannte Elemente Kennung, Stereotyp und
  Heimatpaket. Neue Elemente behalten ihre abgeleitete Kennung. Die HTML-Fassung
  laedt denselben Katalog ueber die Schaltflaeche „Katalog laden" und wendet ihn
  vor der Pruefung an.
- **Kennungen ueberleben den Weg durch das IR.** Der Leser gibt gefuehrte
  Kennungen (`ea_guid`) woertlich zurueck, der Schreiber verwendet sie
  unveraendert. Der Weg `.qea -> IR -> .qea` ist damit byte-gleich; auch
  Umziehen oder Umbenennen aendert die Identitaet eines Katalogelements nicht.

- **Chargen fuer grosse Quellen.** `eam-ai build` teilt den Quelltext ab einer
  Promptlaenge von 200.000 Zeichen in Abschnitte von 120.000 Zeichen
  (`--chargen-zeichen`, `--chargen-schwelle`) und setzt sie vor der Pruefung
  wieder zusammen. Jede Charge sieht die bereits erfassten Elemente, damit
  Querverweise keine Dubletten erzeugen. Der Bericht nennt die Chargen in
  `meta.extraction.chargen`.
  Messung am MASC-Handbuch (106 Absaetze, vier Chargen): 114 Elemente und
  50 Beziehungen gegenueber 109 und 48 im Einzelaufruf, 0 Findings.
- **Wiederverwendung ueber Paketgrenzen.** Das Startpaket ist beim Bauen die
  Basis: seine Kennungen bleiben woertlich erhalten, gleiche Elemente aus dem
  Lauf werden ueber Name und Stereotyp auf die vorhandene Zeile gebogen -- auch
  dann, wenn sie im Arbeitspaket statt im Standardpaket stehen. Ein Kasten, der
  seine Wurzel wie das Dach nennt, legt kein zweites Dach mehr an
  (`Standard/Standard`).
- **Fortsetzen statt neu bauen.** `--modell bestand.qea` liest die Elemente des
  vorhandenen Modells und legt sie als bekannten Bestand in den Prompt. Das
  Ergebnis enthaelt Bestand und Neues; die Kennungen des Bestands bleiben
  unveraendert, der Bericht nennt den Gesamtstand und den Zuwachs des Laufs.
- **Namensabgleich beim Zusammenfuehren.** `merge --per-name` legt Elemente
  zusaetzlich ueber Name und Stereotyp zusammen. Ohne den Schalter entscheidet
  allein die `ea_guid`; der Writer vergibt fuer gleiche Pakete, Namen und
  Stereotypen dieselbe Kennung, sodass getrennte Laeufe aus demselben Haus
  ohnehin zusammenfinden. Der Schalter ist fuer Modelle aus fremder Quelle.
- **Startpaket im Bau.** `--startpaket` liest die Standardelemente (StEKa) und
  legt sie in den Prompt; nach dem Export werden sie uebernommen, mit
  woertlich unveraenderter `ea_guid`. Die HTML-Fassung liest das geladene
  Grundgeruest und nennt bis zu 300 Elemente im Prompt.
  Damit entstehen keine Dubletten mehr zu Elementen, die im Startpaket stehen.

## 3.0.4 - 2026-10-25

### Geaendert

- **Version angeglichen.** Paket (`eam_ai.__version__`, `pyproject.toml`) und
  Release-Tags liefen auseinander: im Release 3.0.3 steckte ein Paket 2.4.0.
  Beide stehen jetzt auf 3.0.4.
- **README neu.** Einstieg ohne Vorkenntnisse, Workflow in sieben Schritten,
  je ein Satz pro Werkzeug, alle Downloads auf `EAM-Toolfamilie`. Der
  Rueckweg ist ausdruecklich als Test beschrieben, nicht als Ablaufschritt.
- **Startseite.** Workflow-Abschnitt ergaenzt; keine festen Katalogzahlen mehr
  in der MDG-Karte (die Anzahl haengt vom MDG-Stand ab).
- **Container-Angaben** kommen aus einer Konstante; Image-Name und Link
  stimmen wieder mit dem ausgelieferten Paket ueberein.

### Behoben

- **`merge` scheiterte an aelteren Modellen.** `t_xref.XrefID` ist dort eine
  Zahl, in neueren eine GUID. Der Code schrieb immer eine GUID und brach mit
  `datatype mismatch` mitten im Schreiben ab. Die Form richtet sich jetzt nach
  dem Zielschema; eine Vorabpruefung nennt Tabelle und Spalte statt der
  SQLite-Meldung.
- **Vererbung aus `baseStereotypes` wurde ignoriert.** Die MDG verteilt Eltern
  auf `generalizes` und `baseStereotypes`. Ohne das zweite Feld listete die
  Sammelrolle `CapableElement` nur 12 statt 30 Mitglieder; Kanten wie
  `Exhibits` (Dienst erbringt Faehigkeit) entfielen still, der Validator
  verwarf sie zusaetzlich. Betroffen waren Extraktion **und** Pruefung. Die
  Eltern stehen jetzt zusaetzlich an jeder Elementzeile im Prompt.
  Messbar am MASC-Handbuch: 38 auf 48 Beziehungen, davon 9 neue `Exhibits`.
- **Speichern im Editor scheiterte an aelteren Modellen.** Das Update schrieb
  unbedingt in `ModifiedDate`, das diese Schemata in `t_object` und `t_diagram`
  nicht fuehren — jede Aenderung endete mit "no such column", ohne dass eine
  Datei entstand. Schreibspalten werden jetzt gegen `PRAGMA table_info`
  geprueft (Editor, Suite, Analyzer).

## 2.4.0 - 2026-10-24

### Hinzugefuegt

- **Natuerlichsprachliche Korrektur (`eam-ai korrigiere`).** Eine Anweisung
  wird zu einer nachpruefbaren Operationsliste. Mit `--backend openai/ollama`
  formuliert ein Sprachmodell die Operationen; ohne Backend arbeitet eine
  feste deutsche Befehlsgrammatik. Jedes Ziel wird gegen das geladene Modell
  aufgeloest -- erfundene Namen werden abgelehnt.
- **Zweistufig und schonend.** Ohne `--apply` bleibt der Lauf eine Vorschau.
  Mit `--apply` entsteht eine neue `.qea`; das Original bleibt unberuehrt.
  Loeschoperationen verlangen zusaetzlich `--ja`.
- **MDG-Pruefung auch fuer Korrekturen.** Mit `--mdg` wird jede Operation vor
  dem Schreiben gegen das Regelwerk geprueft; ein neuer Fehler fuehrt zur
  Ablehnung der Operation.

## 2.3.1 - 2026-10-24

### Geaendert

- **Produktname durchgaengig: EAM AI Suite Python.** README, Weboberflaeche,
  CLI-Beschreibung, Dockerfile, CI und Schema tragen denselben Namen; das
  Repository heisst `EAM-AI-Suite-Python`. Technische Kennungen bleiben
  stabil: Python-Modul `eam_ai`, Befehl `eam-ai`, Wheel-Name.

## 2.3.0 - 2026-10-24

### Hinzugefuegt

- **Pipeline ohne internen Fixture-Store.** `ci.stage_fixtures --optional`
  laesst den Build-Job auch dann laufen, wenn kein Store konfiguriert ist;
  als Technologie dient der synthetische Auszug `tests/fixtures/admbw_auszug.xml`.
  Ist ein Store gesetzt, bleibt die Pruefung streng (Groesse, SHA-256).
- **Freigabe aus der Pipeline.** Der Release-Job reicht `GITHUB_TOKEN` durch
  und legt fuer Tags `vX.Y.Z` eine Freigabe mit Pruefsummen und Modell an.
- **Container 2.3.0** enthaelt den vollen Befehlssatz (Ansicht, Handbuch,
  Rueckweg, Werkzeugkasten), nicht nur die Weboberflaeche.

### Behoben

- Tests hingen an einem absoluten Entwicklerpfad; auf dem CI-Runner brach
  dadurch die Sammlung mit `PermissionError` ab. Die Fixture-Suche prueft
  jetzt Store, Repo und Altpfad und behandelt fehlende Rechte wie "fehlt".

### Hinzugefuegt

- **Grafische Modellansicht.** `viewer_html.py` baut aus einer `.qea` eine
  einzige, selbsttragende HTML-Datei (Canvas + Vanilla-JS, kein CDN, kein
  Netz): Force-Layout mit festem Startwert, Zoom/Pan, Knoten ziehen, Farbe je
  Paket, Filter nach Paket/Stereotyp/Typ, Volltextsuche mit Hervorhebung,
  Detailpanel mit Notiz und allen ein- und ausgehenden Kanten, Legende und
  Zaehler. Kanten auf Paketspiegel werden gezaehlt und gemeldet,
  `--max-knoten` kappt sehr grosse Modelle sichtbar.
- **„Modell ansehen“ in der Weboberflaeche.** Nach einem erfolgreichen Bau
  liefert `/api/jobs/<id>/viewer` (Alias `/job/<id>/viewer`) die Ansicht der
  erzeugten `.qea` on the fly; das Manifest verlinkt sie als
  `links.viewer`.
- `tests/test_viewer_html.py`: 19 Faelle — Selbsttragung, valides JSON,
  Determinismus (zwei Laeufe byte-identisch), Umlaute, XSS ueber einen
  Elementnamen mit `<script>`, Spiegel-Kanten, `--max-knoten`, klare Fehler.

## 2.2.0 - 2026-10-22

### Hinzugefuegt

- **PDF als Prosa-Quelle.** `.pdf` wird von CLI und Weboberflaeche gelesen --
  ohne Fremdbibliothek (`pdf_text.py`, nur Standardbibliothek). Der Leser
  entpackt Objekt- und Inhaltsstroeme, wertet `Tj`/`TJ` aus, zieht
  `/ToUnicode`-Tabellen fuer Umlaute heran und setzt den Zeichenzustand ueber
  Stroemgrenzen hinweg fort (Word-Exporte beginnen mitten im Text).
- `tests/test_pdf_text.py`: acht Faelle -- Prosa, Umlaute ueber ToUnicode,
  `TJ`-Arrays und Absaetze, unkomprimierte Stroeme, Scan ohne Textebene,
  passwortgeschuetzte Datei, falscher Dateityp, leere Datei.

### Grenzen (werden laut gemeldet, nicht still falsch beantwortet)

- Reine Scans ohne Textebene brechen mit Hinweis ab.
- Passwortgeschuetzte PDFs brechen mit Hinweis ab.
- Schriften ohne jede Zeichentabelle koennen nicht sicher zugeordnet werden;
  der Leser liefert dann keinen Zeichensalat, sondern einen Fehler.

## 2.1.0 - 2026-10-22

### Hinzugefuegt

- `eam-ai serve`: Weboberflaeche auf Basis von `http.server` (Standard-
  bibliothek, kein Framework), eine Seite mit Upload, Text, optionalem
  Modell-Endpunkt, Fortschritt und ZIP-Download. Jeder Bau laeuft als eigener
  Prozess mit demselben CLI-Aufruf; Grenzen fuer Upload (25 MB), Zeit (120 s),
  parallele Laeufe (2) und Aufbewahrung, Aufraeumen der Arbeitsverzeichnisse,
  sanitisierte Dateinamen, kein Verzeichnis-Listing.
- `Dockerfile` und `.dockerignore`: `python:3.12-slim`, Benutzer `eamai`
  (UID 10001), `HEALTHCHECK` auf `/healthz`, Grenzen im Startbefehl.
- `tests/test_webui.py`: HTTP-Endpunkt baut aus Beispiel-Text eine von
  `qea_reader` lesbare `.qea`, Upload ueber der Grenze, sanitisierte Namen,
  Zeitlimit, Aufraeumen, klare Fehler.
- `ci/lint_core.py`: `webui.py` ist die benannte Netz-Ausnahme (Frontend) und
  darf den Kern nicht importieren; Regel `kern`.
- `README.md`: Abschnitt „Weboberflaeche und Container“ inklusive
  `docker save`/`docker load` fuer den Offline-Transfer.
- Pipeline `lint -> test -> build -> release` in `.gitlab-ci.yml` (GitLab
  Community Edition, on-prem) und `.github/workflows/ci.yml` (GitHub Actions,
  identische Befehlsfolge; `ci/validate_pipeline.py` prueft die Paritaet).
- CI-Bausteine in `ci/`: `lint_core`, `validate_pipeline`, `stage_fixtures`
  (Fixtures aus internem Store, SHA-256 gegen Manifest), `run_tests`
  (pytest mit Netzsperre und JUnit-Bericht), `build_reference` (zwei Seeds,
  Byte-Vergleich), `release` (Berichte und Freigabe, `--dry-run` ohne Netz).
- `CI.md` mit Aufbau, Variablen, Artefakten und dem Nachweis des
  Container-Laufs.
- `pyproject.toml` mit Entry-Point `eam-ai = "eam_ai:main"`, keine
  Laufzeitabhaengigkeiten, Mindeststand Python 3.11.
- Deterministisches PEP-517-Backend `build_backend.py` (nur Standardbibliothek):
  feste Zeitstempel, sortierte Eintraege, keine Kompression, keine Build-IDs.
- Offline-Bundle `tools/build_bundle.py`: Wheel, Start- und Installationsskripte
  fuer Linux und Windows, Beispiel, Quellstand, `BUILD-INFO.json`,
  `SHA256SUMS.txt` sowie `.zip` und `.tar.gz`.
- `eam-ai --version`.
- `PACKAGING.md` und `tests/test_packaging.py` (Version, Inhalt, Reproduzierbarkeit).

### Geaendert

- `README.md` verweist auf Installation und Offline-Betrieb.

## 2.0.0 - 2026-10-22

Sammelstand des Gesamtlaufs:

- `eam_ai.py` und `eam-ai`: MDG laden, Text lesen, extrahieren, validieren,
  emittieren; `findings.json` in jedem Lauf, Exit 0 nur bei null Fehlern.
- Herkunft je KI-Element als Tagged Value plus `quellen.json`.
- Alle 15 AAroN-Pflichttabellen im `.qea`-Writer.
- Golden-Test gegen die Musterarchitektur (byte-identischer Roundtrip).
- Regelpfad ohne KI (`eam_suite.py`, `table_import.py`), CSV/XLSX nur mit stdlib.

## 1.0.0 - 2026-10-21

Grundgeruest: `mdg_parser`, `rules_schema`, `validator`, `qea_reader`,
`qea_writer` und `IR_SPEC.md`.
