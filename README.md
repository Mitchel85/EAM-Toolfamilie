# KI-Modellierung & Analyse-Unterstützung (NAFv4 / ADMBw) — EAM Tool-Familie

> **Privates Projekt von Michael Estel.** Kein offizielles Angebot des Planungsamts der
> Bundeswehr und auch sonst keiner Dienststelle — weder herausgegeben noch geprüft oder
> freigegeben. Die Referenz auf ADMBw/NAFv4 bezeichnet das *Format*, an dem sich die
> Werkzeuge orientieren, keine dienstliche Zuordnung.

Werkzeuge zur **KI-gestützten Modellierung und nachvollziehbaren Architektur-Analyse** nach **NAF 4 / UAF** (Referenz-MDG: ADMBw, offen für eigene MDG-XMLs) — bewusst keine generische EAM-Plattform, sondern schlanke, niederschwellige Werkzeuge für **virtuelle ADMBw-Sichten on-demand**, **modellübergreifende Abhängigkeits-Beweisketten**, **MDG-QS** und **KI-unterstützten Modellbau** in `.qea`, `.xmi`, `.json` sowie ArchiMate 3.2 Exchange `.xml`. Jede Anwendung läuft lokal im Browser oder als abhängigkeitsfreies Python-Paket (`eam-ai` CLI, WebUI & MCP).

## Einstieg

**<https://mitchel85.github.io/EAM-Toolfamilie/>** — Übersichtsseite mit allen Werkzeugen,
je eine Karte mit Zweck, Download und Direktlink. Ein Klick lädt die Datei; sie öffnet
sich anschließend im Browser. Viele HTML-Werkzeuge laufen dort auch ohne Herunterladen
direkt im Browser.

**Nutzerhandbücher v2.0.0 (inkl. Screenshots & PDF):**
- **EAM AI Suite (mit KI):** [docs/EAM-AI-SUITE-HANDBUCH.md](docs/EAM-AI-SUITE-HANDBUCH.md) · [PDF](docs/EAM-AI-SUITE-HANDBUCH.pdf) *(technische Referenz HTML & Python: [docs/EAM-AI-SUITE-DOKUMENTATION.md](docs/EAM-AI-SUITE-DOKUMENTATION.md))*
- **EAM Suite (ohne KI):** [docs/EAM-SUITE-ANLEITUNG.md](docs/EAM-SUITE-ANLEITUNG.md) · [PDF](docs/EAM-SUITE-ANLEITUNG.pdf)
- **Model-Viewer (SharePoint `.aspx` der EAM Suite):** [docs/MODEL-VIEWER-HANDBUCH.md](docs/MODEL-VIEWER-HANDBUCH.md) · [PDF](docs/MODEL-VIEWER-HANDBUCH.pdf)

## Der Ablauf — und welches Werkzeug ihn trägt

Eine Architektur entsteht in einem festen Prozess. Jeder Schritt hat sein Werkzeug; Daten
und Wissensbasis ziehen sich durch den ganzen Weg — sie werden nicht gepflegt, sondern
aus **einer** Quelle erzeugt: dem Regelwerk der Technologie (MDG-XML). Daraus gehen
Stereotypen, Beziehungsregeln, Sichten und Tags hervor; dazu kommen die
Standardelemente (StEKa), die mit unveränderten Kennungen übernommen werden, damit
Modelle zusammenfinden.

| Schritt | Was passiert | Werkzeug |
|---|---|---|
| **1 · MDG rein** | MDG-XML dynamisch laden: Stereotypen, `metarelationships`, `TaggedValueTypes`, `<ModelTemplates>` & Sichten | **ADMBw Extraktor** · **EAM AI Suite** · **EAM Suite** · `eam-ai` |
| **2 · Startpaket rein** | Startpaket (StEKa, Kataloge) übernehmen — EA GUIDs, NATO GUIDs (`OriginalGUID`, `URI`, `Uuid`), `StandardElement` & `t_xref` bleiben exakt erhalten | **EAM AI Suite** · **EAM Suite** (`STDIMPORT`) · `eam-ai toolbox` |
| **3 · Prosa rein (multimodal)** | Text, Markdown, Word (`.docx` inkl. Tabellen & Bildern), PDF, Bilder (`.png`/`.jpg`) oder CSV/TSV-Tabellen — **iterativ/batchweise ohne Kontextlimit** | **EAM AI Suite** (HTML & Python) · **BPMN Studio** |
| **4 · Architektur bauen** | Native Ausgabe in `.qea`, `.xmi` (UML 2.x/1.3) und `.json`; zusätzlich Projektion nach ArchiMate 3.2 Exchange `.xml` | **EAM AI Suite** · **EAM Suite** · `eam-ai build`/`convert`/`archimate` |
| **5 · MDG-Validierung & Auto-Repair** | Dynamische Konformitätsprüfung gegen die geladene MDG-XML (Endpunkte, Metaklassen, abstrakte Stereotypen, Tags, GUIDs), regelbasierte **Reparatur-Vorschau ohne KI** (`repair`) sowie **ArchiMate-3.2-Matrixprüfung** in Python & Browser | **EAM AI Suite** · **EAM Suite** · `eam-ai validate`/`repair`/`archimate-check` · **EAM Analyzer** · **BPMN Studio** |
| **6 · Virtuelle Sichten, Abhängigkeiten & QS** | **Virtuelle ADMBw-Sichten on-demand** (C1, C3, L2, P2, S1, R7 … per Knopfdruck oder Sprache rein lesend aus der Datenbasis, ohne das Modell zu ändern), **Multi-Architektur-Abhängigkeitsanalyse mit Beweisketten** (`EXACT_GUID` / `STEKA_STANDARD` / `NAME_STEREO` + optionale KI-Einordnung), Waisen-/Sichten-QS, Read-Only SQL & Cypher, Modell-Diff & Undo, Quellbeleg (`source_ref`) & Textabdeckung | **KI-Modellierung & Analyse-Unterstützung** (HTML `✨ Virtuelle Sichten`, `🎯 Abhängigkeiten`, `⚡ QS-Prüfung`) · `eam-ai view`/`impact`/`qs`/`query`/`diff`/`viewer`/`mcp` · **EAM Suite** · **EAM Analyzer** |
| **7 · Sparx-EA-Sichten & Archiv** | Wahlweise Sichten gemäß MDG, Leitfaden oder Model Wizard (`--sichten`, `--wizard-dir`, Button `🖼️ Architektur mit Sichten bauen`) + SHA-256-Sichten-Archiv | **EAM AI Suite** · `eam-ai` · **Sichten-Archiv** · **BPMN Studio** |

### Metamodelle & Formate: NAF 4 / UAF vs. ArchiMate 3.2

- **Kern-Metamodell (NAF 4 / UAF, Standard-MDG: ADMBw, offen für eigene MDG-XMLs):** `.qea`, `.xmi` (UML 2.x/1.3) und `.json` transportieren dasselbe Metamodell und lassen sich verlustfrei ineinander konvertieren.
- **ArchiMate 3.2 (`.xml`, Brücken- & Prüf-Format):** Deterministische Export-Projektion gemäß NAFv4.1-ArchiMate-Guide (`packages/core/archimate_writer.py`) inkl. Näherungsreport und verlustfreiem Rückweg für eigene Exporte. Bestehende ArchiMate-3.2-Modelle werden über `eam-ai archimate-check`, MCP und beide Browser-Suiten (`EAMMDG.validateArchimate`) nativ gegen die offizielle **ArchiMate-3.2-Beziehungsmatrix** (61 Konzepte, 7 Schichten) geprüft — ohne NAFv4/UAF-Fehlalarme. Kein nativer KI-Modellbau in ArchiMate und keine automatische 1:1-Übersetzung fremder ArchiMate-Modelle nach NAF 4 / UAF.

## Die Werkzeuge im Vergleich

Kurz, was jedes Werkzeug kann — und wie sie sich unterscheiden.

| Werkzeug | Formate | KI | Wofür es gut ist | Im Browser |
|---|---|---|---|---|
| **EAM AI Suite** (HTML) | `.qea` · `.xmi` · `.json` · ArchiMate `.xml` · `.bpmn` | ja (eigener Zugang, iterativ) | Die ganze 7-Stufen-Kette in einer Datei: aus Text, DOCX, PDF, CSV/TSV oder Bild iterativ ein MDG-geprüftes NAFv4/UAF-Modell bauen (inkl. Startpaket/GUIDs & EA-Systemtabellen), direkt in Explorer (mit **iterativer Mehrfach-Suche**), **virtuellen ADMBw-Sichten + BPMN-2.0-Swimlanes (mit OA-Mapping & Drag & Drop)**, **33 standardisierten ADMBw-Analysefragen**, Abhängigkeitsanalyse & **ADMBw-2026.11-QS** ansehen (inkl. **automatischem StEKa-Filter** für ungenutzte Standardelemente, Sichten-/Leitfaden-QS, Textabdeckung, Quellabsatz-Sprung, Auto-Repair, **Modell-Diff & Undo**), per **Chat with Data** sowie **SQL/Cypher/KI-Abfragekonsole** befragen, per Sprache weiterbauen und exportieren | [öffnen](https://mitchel85.github.io/EAM-Toolfamilie/eam-ai-suite/) |
| **EAM AI Suite** (Python `eam-ai`) | `.qea` · `.xmi` · `.json` · ArchiMate `.xml` · `.bpmn` | ja (Backend, Batch/Stufen) | Dieselbe Kette ohne Browser — für große Quellen (Batch/Stufen 1–4), WebUI (`serve` inkl. `/open`, **virtueller ADMBw-/BPMN-Sichten mit Drag & Drop**, **StEKa-Filter**, Live-Viewer, Chat, NL-Edit, **SQL/Cypher-Konsole**, **Diff, Auto-Repair & Undo**), MDG-Validierung, ArchiMate-3.2-Projektion & `archimate-check`, QS inkl. **Sichten-/Leitfaden-QS** & Textabdeckung (`qs --text`), `query` (SQL/Cypher/NL), `diff`, `repair` & abhängigkeitsfreiem 4-Format-MCP (`eam-ai mcp`) | — |
| **EAM Suite** (HTML & SharePoint `.aspx`) | `.qea` · `.xmi` (UML 2.x/1.3) · `.json` · ArchiMate `.xml` · `.bpmn` | nein (100 % offline & KI-frei) | Schlanke, bewusst einfache Oberfläche ohne KI-Artefakte: bestehende Modelle laden, mit **iterativer Mehrfach-Suche** & **33 standardisierten ADMBw-Analysefragen** erkunden, **virtuelle ADMBw-Sichten & BPMN-2.0-Swimlanes (mit `OperationalArchitecture`-Mapping & Drag & Drop)** anzeigen, **ungenutzte StEKa-Standardelemente automatisch ausblenden** (vernetzte bleiben sichtbar), deterministische Abhängigkeits-Beweisketten & Gesamtgraph entzerren, verschmelzen, vergleichen (`🔀 Modell-Diff`), bearbeiten mit `↩️ Undo`, regelbasiert reparieren und per `⚡ QS-Prüfung` gegen das vollständige **ADMBw-Regelwerk 2026.11** prüfen ([Kurzanleitung](docs/EAM-SUITE-ANLEITUNG.md)) | [öffnen](https://mitchel85.github.io/EAM-Toolfamilie/eam-suite/) |
| **Sichten-Archiv** (HTML, Python) | `.qea` · `.archiv` | nein | Sichten und Layout aus einer `.qea` mit bit-identischer SHA-256-Prüfsumme auslagern und verlustfrei zurückspielen | [öffnen](https://mitchel85.github.io/EAM-Toolfamilie/sichten-archiv/) |
| **EAM Analyzer** (Open WebUI, MCP) | `.qea` · `.xmi` · ArchiMate `.xml` · `.json` | über das KI-Modell des Werkzeugs | Modelle befragen, gegen MDG/ArchiMate validieren, vergleichen, reparieren sowie Impact-/Nachbarschafts-/Pfadanalysen fahren (`eam-qea-mcp-server.py` + abhängigkeitsfreies `eam-ai mcp`) | — |
| **ADMBw Extraktor** (HTML, Python) | MDG-XML · JSON | nein | Regelwerk durchsuchen und als sechs Markdown-Dateien oder maschinenlesbares JSON (`rules.json`, `stereotypes`, `aliases`) exportieren | [öffnen](https://mitchel85.github.io/EAM-Toolfamilie/admbw-extraktor/) |
| **BPMN Studio** (HTML, Python) | BPMN 2.0, PDF/DOCX/Bild, `.qea`, `.xmi`, ArchiMate `.xml`, `.json` | optional (gechunked) | Prozesse lesen, zeichnen, gegen 15 L4-Regeln prüfen, ADMBw-konform machen, **gegen L3-Architekturkatalog abgleichen** (`OperationalPerformer`/`OperationalActivity` GUIDs & `Represents`); Export inkl. BPMN-Aktivitätsdiagramm in `.qea`, `.xmi`, `.xml`, `.json`, SVG, PNG | [öffnen](https://mitchel85.github.io/EAM-Toolfamilie/bpmn-studio/) |

Der Unterschied in einem Satz: die **AI Suiten bauen** Modelle (iterativ mit KI), die **EAM Suite
analysiert, validiert und bearbeitet** sie (bewusst ohne KI), der **EAM Analyzer befragt und prüft** sie (als Werkzeug
in Open WebUI bzw. MCP), der **ADMBw Extraktor** liefert das Regelwerk und **BPMN Studio**
arbeitet an Prozessen.

### Bewusste Grenzen — was die Toolfamilie nicht kann

Transparenz schafft Vertrauen — diese Dinge sind bewusst **nicht** Teil der EAM Tool-Familie:

- **Kein Mehrbenutzer-Repository-Server:** Kein Live-Locking, kein RBAC und keine zentrale Mandanten-Datenbank (wie Sparx Pro Cloud Server, LeanIX oder Alfabet). Modelle bleiben portabel als Dateien (`.qea`/`.xmi`/`.json`); Zusammenarbeit läuft über Git, `eam-ai merge` und `eam-ai diff`.
- **Kein WYSIWYG-Diagramm-Zeichenbrett:** Diagramme werden deterministisch nach MDG, Leitfaden oder Model Wizard erzeugt (max. 30 Elemente je Sicht). Freies grafisches Layouting oder Druck-Feinschliff bleiben bei Bedarf im Desktop-Werkzeug (z. B. Sparx EA).
- **Keine Portfolio-/Governance-Suite:** Keine Freigabe-Workflows, kein Budget-/Zeitachsen-Server und keine automatische CMDB-Discovery.
- **Kein Neo4j-Server & kein nativer ArchiMate-KI-Bau:** Abfragen laufen direkt über Read-Only-SQL (SQLite) und ein abhängigkeitsfreies Cypher-Subset ohne externen Graphserver; ArchiMate 3.2 ist Export-Projektion und Prüf-Format.
- **Keine automatische Fachabnahme:** KI beschleunigt Extraktion und Weiterbau, ersetzt aber keine fachliche Prüfung — deshalb sind MDG-Validierung, Sichten-/Leitfaden-QS, Quellbelege (`source_ref`) und Diff fester Bestandteil des Ablaufs.

## Große Architekturen & Schutz vor KI-Kontextlimits

Auch umfangreiche Handbücher laufen mit kleinen lokalen LLMs (4k–16k Tokens, z. B. Ollama / LM Studio) zuverlässig durch:

- **HTML AI Suite:** Wählbares Kontextprofil (`Standard`, `16k`, `8k`, `4k`), automatisches Chunking mit `localStorage`-Checkpoint und rekursive Abschnittshalbierung bei Token- oder Kontextlimits.
- **Python-Pipeline (`eam-ai` & WebUI):** Automatisches Batching mit `--kontext-tokens <N>` (~80 % komprimiertes Regelwerk, sichere `max_tokens`/`num_ctx`), automatische Halbierung bei Kontextfehlern, entkoppeltes Gesamt-Zeitlimit in der WebUI (`1800 s` vs. `120 s` je Charge) sowie fortsetzbarer Stufenlauf (`stufe1`–`stufe4`).
- **BPMN Studio:** Regelbasierte Standard-Extraktion ohne Kontextlimit; optionale KI-Pfade chunken lange Prozesstexte automatisch mit rekursiver Halbierung.

## Optionale Sichten (Sparx EA MDG, Leitfaden & Model Wizard)

> **Leitprinzip — Datenbasis zuerst, Sichten nach Bedarf:** Kernprodukt jeder Pipeline ist eine belastbare, MDG-konforme und abfragbare Modell-Datenbasis (Pakete, Elemente, Beziehungen, stabile GUIDs, Tags und Quellbelege). Sichten sind in allen Pipelines optional steuerbar — entweder bewusst deaktiviert für die reine Datenbasis oder automatisch nach Leitfaden erzeugt für QS, Vollständigkeitsprüfung und schnellen Überblick:

- **Python CLI (`build`, `stufe3`, `alle`) & WebUI (`serve`)**: `--sichten {aus,mdg,leitfaden,wizard}` (bzw. `--ohne-sichten` als Alias für `aus`) sowie `--wizard-dir <ordner>` für lokale Model-Wizard-XMI-Vorlagen; `view_builder.py` platziert Elemente deterministisch (`RectTop > RectBottom`) und setzt `DefaultDiagram` in `usys_system`.
- **EAM AI Suite (HTML)**: `🆕 Architektur neu bauen` startet ohne Sichten, `🖼️ Architektur mit Sichten bauen` (bzw. Auswahlfeld **`Sichten-Erstellung`** im KI-Tab: `Leitfaden` / `Nur KI-Sichten` / `Aus`) ordnet extrahierte Elemente automatisch und deterministisch den passenden ADMBw-Leitfaden-Sichten (max. 30 Elemente/Sicht) zu — auch nach Prompt-Änderungen.
- **EAM Suite (HTML, ohne KI)**: Lädt, analysiert, verschmilzt und bearbeitet bestehende Modelle inkl. vorhandener Sichten (kein Neuaufbau von Grund auf — dafür ist die **EAM AI Suite** bzw. `eam-ai` vorgesehen).
- **BPMN (`qea_bpmn.py`)**: `als_ir(..., sichten=True|False)` steuert, ob pro Prozess ein BPMN-Aktivitätsdiagramm erzeugt wird.

## Architektur — der Wissensgraph

![Wissensgraph der EAM Toolfamilie: Regelwerk und Wissensbasis als Quelle, Werkzeuge und Auslieferung mit typisierten Beziehungen](docs/architekturkarte.png)

- Jede Kante ist eine echte Beziehung — *erzeugt · wird gelesen · wird gespiegelt · wird
  genutzt · liefert*; der Pfeil zeigt den Wissensfluss von der Quelle zum Verbraucher.
- Die Zone „Regelwerk fließt in jede Funktion" ist CI-erzwungen: `scripts/verify_graph.py`
  prüft jede Kante, bevor etwas ausgeliefert wird. `BPMN Studio` und `Sichten-Archiv`
  stehen bewusst draußen (eigenständig, ohne MDG-Abhängigkeit).
- Die genauen Kanten stehen maschinenlesbar in `scripts/dependency_rules.py`, lesbar in
  [docs/ABHAENGIGKEITEN.md](docs/ABHAENGIGKEITEN.md) — erzeugt, nicht von Hand gepflegt.

## Herunterladen

Alle Dateien liegen im öffentlichen Release. Jedes Werkzeug gibt es einzeln und als
komplettes Paket (Anwendung + Kurzanleitung).

| Werkzeug | Einzeldatei | Paket |
|---|---|---|
| EAM AI Suite | [EAM-AI-Suite.html](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-AI-Suite.html) · [.aspx](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-AI-Suite.aspx) | [EAM-AI-Suite.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-AI-Suite.zip) |
| EAM AI Suite Python | [eam-ai-suite-python.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/eam-ai-suite-python.zip) · [Open-WebUI-Tool](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/eam_ai_suite_openwebui.py) · [Pipe](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/eam_ai_suite_pipe.py) | [EAM-AI-Suite-OpenWebUI.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-AI-Suite-OpenWebUI.zip) |
| EAM Suite / Model-Viewer | [EAM-Suite.html](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-Suite.html) · [Model-Viewer.aspx](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/Model-Viewer.aspx) · [en](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-Suite-en.html) | [EAM-Suite.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-Suite.zip) |
| Sichten-Archiv | [Sichten-Archiv.html](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/Sichten-Archiv.html) · [.aspx](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/Sichten-Archiv.aspx) | [Sichten-Archiv.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/Sichten-Archiv.zip) |
| EAM Analyzer | [Open-WebUI-Tool](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/eam_qea_analyzer_openwebui.py) · [MCP-Server](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/eam-qea-mcp-server.py) | [EAM-Analyzer.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/EAM-Analyzer.zip) |
| ADMBw Extraktor | [ADMBw-Extraktor.html](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/ADMBw-Extraktor.html) · [admbw-extraktor.py](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/admbw-extraktor.py) | [ADMBw-Extraktor.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/ADMBw-Extraktor.zip) |
| BPMN Studio | [BPMN-Studio.html](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/BPMN-Studio.html) · [.aspx](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/BPMN-Studio.aspx) | [BPMN-Studio.zip](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/BPMN-Studio.zip) |

Übersicht und Prüfsummen: [START-HIER.html](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/START-HIER.html) ·
[RELEASES.md](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/RELEASES.md) ·
[SHA256SUMS](https://github.com/Mitchel85/EAM-Toolfamilie/releases/latest/download/SHA256SUMS)

So geht's: Datei herunterladen, im Browser öffnen (`.py`-Dateien sind für CLI, Open WebUI oder MCP) und die eigene Modell- bzw. MDG-Datei hineinziehen.

## Schnell in den Werkzeugen

### EAM AI Suite Python

```bash
unzip eam-ai-suite-python.zip
pip install ./eam-ai-suite-python
eam-ai --help
```

Die wichtigsten Kernbefehle (vollständige Befehlsreferenz in [docs/EAM-AI-SUITE-DOKUMENTATION.md](docs/EAM-AI-SUITE-DOKUMENTATION.md)):

- **Bauen & Weiterbauen:** `eam-ai build --mdg technologie.xml --text quelle.pdf [--bild plan.png] [--modell bestand.qea] --out modell.qea` — Backends `openai`, `ollama` oder `datei` (offline); Zielformate `.qea`, `.xmi`, `.xml` (ArchiMate), `.json`; ohne `--text`/`--bild` entsteht ein MDG-Gerüst.
- **Prüfen, QS & Repair:** `eam-ai qs --in modell.qea --mdg technologie.xml [--text pflichtenheft.docx] --out qs.json` (MDG-Validierung, Waisen, **Sichten- & Leitfaden-QS**, EA-Check & Textabdeckung), `eam-ai validate`, `eam-ai repair [--apply]`, `eam-ai diff --alt v1.qea --neu v2.qea --format md`, `eam-ai ea-check`.
- **SQL-, Cypher- & KI-Abfragen:** `eam-ai query --in modell.qea (--sql "…" | --cypher "…" | --nl "…") [--format table|md|json|csv]` — Read-Only SQL (7 EAM-Views: `v_elements`, `v_connectors`, `v_packages`, `v_diagrams`, `v_orphans`, `v_unplaced_elements`, `v_tags`), Cypher-Subset (`MATCH … RETURN …`) oder KI-Übersetzung (`--nl`); zusätzlich `eam-ai frage`, `eam-ai graph` (Details: [docs/GRAPH.md](docs/GRAPH.md)).
- **Weiterbearbeiten & Katalog:** `eam-ai korrigiere`, `eam-ai edit`, `eam-ai merge`, `eam-ai toolbox` (StEKa-Übernahme), `eam-ai viewer`, `eam-ai handbuch`, `eam-ai sichten-archiv {pack,unpack,verify}`.
- **Konvertieren & ArchiMate 3.2:** `eam-ai convert`, `eam-ai archimate` (Export mit Report/`--strict`), `eam-ai archimate-read` (Import) und `eam-ai archimate-check --in modell.xml --format md|prompt`.
- **WebUI & MCP:** `eam-ai serve` (lokaler Webdienst inkl. `/open`, `/validate` und `/api/jobs/<id>/(viewer|qs|query|chat|edit|extend|repair|diff|undo|handbuch)`) sowie `eam-ai mcp` (abhängigkeitsfreier 4-Format-MCP-Server für Claude Desktop, Cursor, Antigravity & VS Code).
- **Stufenlauf für große Quellen** (fortsetzbar je Charge, Default `--pause 120` s; `eam-ai alle` fährt alle 4 Stufen am Stück):
  ```bash
  eam-ai stufe1 --mdg technologie.xml --startpaket start.qea --text quelle.pdf --workdir lauf --projekt NSS
  eam-ai stufe2 --workdir lauf --backend openai --model deepseek-flash --pause 120 --charge 12000
  eam-ai stufe3 --workdir lauf --out modell.qea
  eam-ai stufe4 --workdir lauf --bericht pruefbericht.json
  ```

### ADMBw Extraktor (Python)

```bash
python admbw-extraktor.py technologie.xml -o rules.json --check
```

Dieselbe Datei liegt im Python-ZIP als `mdg_parser.py`; sie wird nicht doppelt gepflegt.

### EAM Analyzer (Open WebUI / MCP)

Open-WebUI-Tool: `eam_qea_analyzer_openwebui.py` unter **Werkzeuge** einfügen.
MCP-Server: beide Dateien in einen Ordner legen, dann

```bash
pip install "mcp>=1.28,<2" pandas networkx requests
python eam-qea-mcp-server.py --sse          # http://localhost:8000/sse
python eam-qea-mcp-server.py --http         # http://localhost:8000/mcp
```

Der MCP-Server importiert `eam_qea_tool.py`; die Open-WebUI-Datei muss deshalb im selben
Ordner liegen.

### Regeldateien in einem Chatbot nutzen

Der ADMBw Extraktor schreibt sechs Markdown-Dateien — reine Fachdaten, die sich in jedem
Chatbot als Wissensquelle ablegen lassen (ChatGPT, Claude, Gemini, Open WebUI, lokal).
Der Chatbot schlägt damit vor; prüfen tut er nicht.

1. Im ADMBw Extraktor die MDG-XML laden und „Alle 6" herunterladen: `admbw-knowledge-stereotypes.md`,
   `-topology.md`, `-viewpoints.md`, `-tagtypes.md`, `-stereotype-tags.md`, `admbw-meta.md`.
2. **Open WebUI:** *Workspace → Knowledge → „+“*, Dateien hochladen, Sammlung
   *ADMBw-Regelwerk* nennen; im Chat mit `#` anhängen oder beim Modell als Knowledge
   eintragen.
3. **Andere Chatbots:** ChatGPT Projekt/Custom GPT → Knowledge; Claude Projekt →
   Knowledge; Gemini Gem oder Notebook; lokal in den Kontext legen.
4. **Master-Prompt:** `knowledge/admbw-prompt.md` als System-Anweisung, die sechs Dateien als
   Knowledge — der Prompt sagt, wie gebaut wird; die Dateien sagen, was erlaubt ist.
5. **Grenzen:** Die Dateien sind Daten, keine Befehle. Bei Widerspruch gilt die MDG.

## Häufige Fragen

**Ist das für interne Modelle sicher?**
Die HTML-Werkzeuge laden nichts nach und senden nichts weg; sie arbeiten ohne Netz.
Einzige Ausnahme: die AI Suiten dürfen auf Wunsch eine KI anbinden — nur wenn ein Zugang
eingetragen ist, und nur der ausgewählte Text bzw. Modellausschnitt geht dorthin.

**Warum sehe ich auf GitHub nur Text, wenn ich auf die Datei klicke?**
Weil GitHub HTML als Quelltext anzeigt. Nimm die Download-Links oben oder die
Übersichtsseite <https://mitchel85.github.io/EAM-Toolfamilie/>.

**Welche Datei ist die richtige: `.html` oder `.aspx`?**
`.html` für den eigenen Rechner. `.aspx` nur, wenn die Datei auf einem SharePoint-/IIS-Server
liegt.

**Was ist eigentlich eine `.qea`?**
Die Modelldatenbank eines Enterprise-Architecture-Werkzeugs (SQLite-Format). Diese
Werkzeuge lesen und schreiben das Format, brauchen aber kein solches Programm und keine
Lizenz. Die Formate `.xmi` (offener Austauschstandard) und `.json` (für Auswertung und
Graphdatenbanken) sind gleichwertig.

**Darf ich die Dateien weitergeben?**
Ja, unverändert weitergeben ist erlaubt (MIT-Lizenz). Details in [LICENSE](LICENSE) und
[NOTICE.md](NOTICE.md).

## Für Entwickler

Aufbau
- `packages/rules/` — MDG-Leser und einzige Quelle für Regeln; welche MDG-Datei gilt,
  steht in `packages/rules/CURRENT`. Neue MDG-Stände prüft der tägliche Wächter
  (`rules-watch.yml`) und schlägt sie als PR vor.
- `packages/core/` — Python-Kern: lesen, prüfen, schreiben, zusammenführen, bearbeiten,
  Viewer, Handbuch.
- `apps/` — die HTML-Auslieferungen mit eigenem Quellstand und eigenem Build;
  `apps/cli`, `apps/mcp` — Kommandozeile, MCP und Open WebUI.
- `knowledge/` — Wissensbasis, **erzeugt** aus der MDG; nicht von Hand ändern.
- `vendor/` — Browser-Bibliotheken, kanonisch; wird beim Bauen in die Apps gespiegelt
  (`apps/*/vendor/` ist nicht versioniert).

Keine festen Zahlen
- Die MDG ändert sich laufend: Stereotypen, Regeln, Sichten und Tags kommen und gehen.
  Zahlen eines Stands stehen in `packages/rules/schemas/baseline-mdg-<release>.json` und
  `knowledge/admbw-meta.md` — nicht in Code, README oder Prüfskript.

Bauen und prüfen

```bash
python3 scripts/build_knowledge.py --check --check-provenance
python3 scripts/propagate.py --check
python3 scripts/build_all.py
python -m pytest -q
python3 scripts/verify_graph.py
```

- Builds sind deterministisch; `tests/test_html_artifacts.py` hält Größe, Titel,
  Funktionsmarker und die Trennung der Werkzeuge fest.
- Optionale große Referenzmodelle (z. B. `Musterarchitektur_MASC.qea`, Prüfsumme in
  `packages/core/ci/fixtures_manifest.json`) liegen nicht im öffentlichen Repository.
  `EAM_FIXTURE_STORE` bindet bei Bedarf einen lokalen Fixture-Ordner ein; die MCP-Tests
  akzeptieren zusätzlich `MASC_QEA_PATH`. Ohne Referenzmodell werden davon abhängige Tests
  automatisch übersprungen.
- Regelpfad ohne KI im Quellstand: in `packages/core/` `python3 eam_suite.py --no-llm run …`.
- Der Abhängigkeitsgraph (12 Zellen) wird von `scripts/verify_graph.py` geprüft und in der
  CI erzwungen; jede neue Datei braucht ihre Kante.

Weiterlesen
- [docs/HERKUNFT.md](docs/HERKUNFT.md) — Herkunft der Einzelwerkzeuge und gebaute Hashes
- [docs/STRUKTUR.md](docs/STRUKTUR.md) — Struktur und Auslieferungen
- [docs/ABHAENGIGKEITEN.md](docs/ABHAENGIGKEITEN.md) — Abhängigkeitskarte (erzeugt)
- [docs/MIGRATION.md](docs/MIGRATION.md) — Migration
- [docs/ABNAHME.md](docs/ABNAHME.md) — Abnahmelauf und Prüfungen

## Danksagung

Der EAM Analyzer baut auf den Erfahrungen und dem Code von **Markus Schmitz**
([@schmitze87](https://github.com/schmitze87)) auf — sein Projekt
[**AAroN (ArAMIS)**](https://github.com/schmitze87/AAroN) hat die QEA-Tabellenstruktur
von Sparx EA dokumentiert und als Open-Source-Prozessoren verfügbar gemacht. Ohne diese
Arbeit wäre der Analyzer nicht entstanden: danke dafür. Die QEA-Analyse in
`apps/mcp/eam_qea_tool.py` ist daraus abgeleitet; der Lizenztext (Apache-2.0) liegt im
Repository als [`apps/mcp/LICENSE-AAroN.txt`](apps/mcp/LICENSE-AAroN.txt). Details zu
Rechten Dritter stehen in [NOTICE.md](NOTICE.md).

Lizenz: [LICENSE](LICENSE) · Hinweise zu Drittkomponenten & Markenunabhängigkeit: [NOTICE.md](NOTICE.md)

> **Marken- & Unabhängigkeitshinweis:** Dieses Projekt ist ein unabhängiges Open-Source-Werkzeug und steht in keiner Verbindung zu Sparx Systems Pty Ltd oder The Open Group; es wird von dort weder gesponsert noch unterstützt. *Sparx®*, *Enterprise Architect®* und *ArchiMate®* sind eingetragene Marken der jeweiligen Rechteinhaber und dienen ausschließlich der Beschreibung unterstützter Dateiformate.

---

## Projekt unterstützen

Wenn dir dieses Projekt weiterhilft, freue ich mich über eine kleine Unterstützung:

[![Einen Kaffee spenden (PayPal)](https://img.shields.io/badge/PayPal-Einen%20Kaffee%20spenden-00457C?style=for-the-badge&logo=paypal&logoColor=white)](https://www.paypal.com/donate/?business=michaestel%40gmail.com&no_recurring=0&currency_code=EUR)

Direkt per PayPal: `michaestel@gmail.com`