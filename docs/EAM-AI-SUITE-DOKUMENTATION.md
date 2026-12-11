# KI-Modellierung & Analyse-Unterstützung (NAFv4 / ADMBw) — Dokumentation (HTML & Python)

Vollständige Übersicht der **Browser-Suite (`EAM-AI-Suite.html`)** und der **Python-Pipeline (`eam-ai`)** zur KI-unterstützten Modellierung, **virtuellen ADMBw-Sichten on-demand** und **nachvollziehbaren Multi-Architektur-Abhängigkeitsanalyse** (bewusst keine generische EAM-Plattform, sondern fokussierte Modellierungs- und QS-Werkzeuge).

---

## 1. Überblick

Die Werkzeuge verbinden zwei Kernaufgaben in einer niederschwelligen Oberfläche:
1. **Analysieren & QS (auch komplett ohne KI):** Bestehende Sparx-EA-Modelle (`.qea`, `.xmi`, `.json`) sofort öffnen, **virtuelle ADMBw-Sichten on-demand** (`C1`, `C3`, `L2`, `P2`, `S1`, `R7`, `A8` …) per Knopfdruck oder deutscher Spracheingabe rein lesend aus der Datenbasis erzeugen, und **modellübergreifende Abhängigkeits- & Auswirkungsanalysen** (Upstream, Downstream, Pfadnachweise, Top-Drehkreuze) mit lückenloser **Beweiskette** (`A —«Stereotyp»→ B —«Stereotyp»→ C`, Herkunftsmodell, Brückenart `EXACT_GUID`/`STEKA_STANDARD`/`NAME_STEREO` und `source_ref`) ausführen.
2. **KI-Modellierung:** Fachliche Beschreibungen — Prosa, Handbücher, `.docx`, `.pdf`, `.csv`/`.tsv` oder Bilder — in **MDG-geprüfte NAFv4-/ADMBw-Modelle** (`.qea` inkl. aller 99 Sparx-EA-17-Systemtabellen, `.xmi`, `.json` sowie ArchiMate 3.2 `.xml`) überführen.

### Leitprinzipien
1. **Technologie ist Daten, kein Code:** Kein Metamodell ist fest verdrahtet. Jede Sparx-EA-MDG-XML (Referenz: **ADMBw / NAF 4 / UAF**, offen für beliebige eigene MDGs) wird dynamisch eingelesen.
2. **Mit und ohne KI einsetzbar:** Die KI unterstützt beim Extrahieren aus unstrukturierten Quellen und beim Weiterbau per Sprache. **Prüfen, Vergleichen, Reparieren, Konvertieren und Exportieren** laufen deterministisch und regelbasiert.
3. **Keine Herstellerbindung, flexible Betriebsarten:** Läuft als einzelne HTML-Datei lokal im Browser, als SharePoint-ASPX, als abhängigkeitsfreie Python-CLI/WebUI, als Docker-Container oder über **Open WebUI** (Tool, Pipe & Skill).

```mermaid
flowchart LR
    A["Quellen: Prosa, DOCX, PDF, Bild, CSV, Bestand .qea"] --> B["1. MDG-XML & Startpaket laden"]
    B --> C["2. Adaptive Extraktion (4k-16k / Batch / Stufen)"]
    C --> D["3. Deterministischer Modellbau (.qea / .xmi / .json / ArchiMate)"]
    D --> E["4. MDG- & ArchiMate-3.2-QS + Auto-Repair + Diff"]
    E --> F["5. Explorer, Live-Viewer, Chat with Data, NL-Edit & Sichten"]
```

---

## 2. HTML vs. Python im Vergleich

| Kriterium | EAM AI Suite (HTML) | EAM AI Suite Python (`eam-ai`) |
|---|---|---|
| **Auslieferung** | 1 HTML-Datei (`EAM-AI-Suite.html`), SharePoint `.aspx`, oder direkt auf GitHub Pages | 3 Varianten: Python-ZIP (CLI/WebUI), Docker-Container (GHCR), Open WebUI (Tool, Pipe & Skill) |
| **Installation** | **Keine** — herunterladen, öffnen, läuft im Browser | Python 3.10+ (nur Standardbibliothek) oder Docker |
| **Typischer Einsatz** | Einzelplatz, Workshop, schnelle Prototypen, SharePoint/IIS, lokale Arbeit ohne Admin-Rechte | Große Handbücher/Pflichtenhefte, Team-Server, CI/CD, Automatisierung, MCP-Anbindung, Open WebUI |
| **Eingaben** | Text, Markdown, `.docx`, `.pdf`, Bilder, `.csv`/`.tsv`, bestehende `.qea`/`.xmi`/`.json`/ArchiMate `.xml` | Identisch, zusätzlich Batch-/Stufenlauf (`stufe1`–`stufe4`) mit Pause/Resume und Mehrfachdateien |
| **Kontextlimit-Schutz & Stabilität** | Input-Preflight, Kontextprofil (`Standard` = 12.000 Zeichen/Abschnitt, `16k`, `8k`, `4k`), automatisches Chunking, Cross-Batch-Kanten-Pass, rekursive Halbierung, `localStorage`-Checkpoint | Input-Preflight, `--kontext-tokens`, Standard `12.000` Zeichen/Charge, **parallele Chargen (`--parallel 3`) & Festplatten-Checkpoints (`--checkpoint-dir`)**, 2-Byte-PDF-Decoder, dynamische Regelwerk-Kompression (~80 % weniger Tokens), Cross-Batch-Kanten-Pass + regelbasiertes `relation_fill.py`, fortsetzbarer 2-Pass-Stufenlauf (`stufe1`–`stufe4`) |
| **Paketstruktur, Reparatur & Sichten** | Verbindliche **Leitfaden-Abbildung-1-Paketstruktur** (inkl. `Requirements/R2, R3, R7, R8, Rr`), 1-Klick-Auto-Repair-Vorschau ohne KI, **`🔗 Waisen per KI vernetzen`** & Klartext-Tooltips; Sichten-Modi `aus`, `Nur KI-Sichten`, `leitfaden` | Identische **Leitfaden-Abbildung-1-Paketstruktur**, vollautomatisches `--repair` (bis 6 Runden, Standard in WebUI mit `deepseek-chat`), **`Waisen per KI vernetzen`** in WebUI; Sichten-Modi `aus`, `mdg`, `leitfaden`, `wizard` (`--wizard-dir`) |
| **ArchiMate 3.2** | Native 61×61-Matrix-QS im Browser (`validateArchimate`); vereinfachte Export-Projektion | Native 61×61-Matrix-QS (`archimate-check`) + volle Export-Projektion inkl. Näherungsreport (`--strict`) |
| **Nachbearbeitung** | Explorer, Graph, QS (inkl. Sichten-/Leitfaden-QS), Diff & Undo, Auto-Repair-Vorschau, Chat with Data, **SQL/Cypher/KI-Abfragekonsole**, Weiterbau per Sprache | Identisch in WebUI (`eam-ai serve` inkl. `/open` & `/query`), CLI (`eam-ai query`), Open WebUI (Tool & Pipe) sowie Stdlib-MCP (`eam-ai mcp`) |
| **Datenschutz** | 100 % lokal im Browser; Netz nur zur selbst gewählten KI-API (oder lokal z. B. Ollama) | 100 % on-prem / air-gapped möglich; keine externen `pip`-Abhängigkeiten |

**Wann welche Variante?** Für **kleine bis mittlere Quellen, Workshops, Einzelplatz und Demos ohne Installation** ist die **HTML-Variante** sofort startbar und gleichwertig. Für **große Handbücher (> 50.000 Zeichen), 2-Pass-Stufenläufe, vollautomatisches `--repair`, `relation_fill.py`, Model-Wizard-Vorlagen, Docker und CI/CD** ist die **Python-Variante** überlegen.

---

## 3. EAM AI Suite (HTML)

### 3.1 Bereitstellung & Start
- **Direkt im Browser (ohne Download):** `https://mitchel85.github.io/EAM-Toolfamilie/eam-ai-suite/`
- **Offline-Einzeldatei:** `EAM-AI-Suite.html` (enthält HTML, CSS, JS, SQLite-WASM und MDG-Engine in einer Datei — kein Nachladen aus dem Internet).
- **SharePoint / IIS:** `EAM-AI-Suite.aspx` (identische Anwendung mit UTF-8-BOM für SharePoint-Dokumentbibliotheken).

### 3.2 Arbeitsablauf in der Oberfläche
1. **Einstieg wählen:**
   - **`🆕 Architektur neu bauen`**: Startet ohne vorgefertigte Diagrammsichten (reine Modellsubstanz: Pakete, Elemente, Beziehungen, Tags, GUIDs).
   - **`🖼️ Architektur mit Sichten bauen`**: Legt zusätzlich die 52 ADMBw-Sichten vorab an.
   - **Bestandsmodell öffnen**: Bestehende `.qea`, `.xmi`, `.json` oder ArchiMate-`.xml` laden, um sie zu prüfen, zu befragen oder per Sprache weiterzubauen.
2. **Regelwerk & Startpaket (Stufen 1 & 2):**
   - Standardmäßig ist die aktuelle ADMBw-MDG geladen; jede eigene MDG-XML lässt sich per Drag & Drop einlesen.
   - Ein Startpaket (z. B. `StEKa` / Musterarchitektur) kann übernommen werden — **EA-GUIDs, NATO-GUIDs (`OriginalGUID`, `URI`, `Uuid`), `StandardElement` und `t_xref` bleiben exakt erhalten**.
3. **Quelle eingeben & Kontextprofil wählen (Stufe 3):**
   - Prosa, Markdown, `.docx` (inkl. Tabellen & Bildern), `.pdf`, Bilder oder `.csv`/`.tsv`.
   - **Kontextprofil (`Standard`, `16k`, `8k`, `4k`):** Für kleine lokale Modelle (z. B. Ollama / LM Studio) passt die Suite automatisch `max_tokens`, Regelwerk-Kompaktheit, Katalog-Limit und Abschnittsgrenzen an.
   - Läuft ein Abschnitt in ein Kontext- oder Token-Limit (`finish_reason=length` oder HTTP 400), halbiert die App den Abschnitt automatisch rekursiv bis auf 600 Zeichen und sichert Zwischenstände im `localStorage`.
4. **Prüfen, Vergleichen, Reparieren & Befragen (Stufen 4–6):**
   - **Steuerbarer StEKa-Filter (Klickbox):** Standardelemente aus dem Paket **`StEKa`** (inkl. Unterpaketen) bleiben standardmäßig nur dann sichtbar, wenn sie tatsächlich mit dem eigentlichen Modell vernetzt sind (direkte Beziehung, Platzierung auf einem Modell-Diagramm oder Referenz als `Classifier`/`ParentID`). Reine StEKa-Waisen sowie StEKa-Elemente, die ausschließlich untereinander innerhalb von `StEKa` verbunden sind, werden automatisch ausgeblendet. Über die Klickbox **„StEKa komplett laden“** (auf der Startseite sowie live in der Modell-Kopfzeile) lässt sich jederzeit umschalten, ob ungenutzte `StEKa`-Elemente mit geladen werden sollen.
   - **Explorer, Virtuelle Sichten, BPMN-2.0-Swimlanes & Interaktiver Graph:** Navigation durch Pakete, Elemente, Beziehungen und Tagged Values; farbtreue virtuelle ADMBw-Sichten (`C1`, `C3`, `S1`, `L2`, `P2`, `R7`, `A8` …) sowie **BPMN-2.0-Swimlanes** (aus `.qea` oder per `.bpmn`-Upload inkl. interaktivem Lane-Mapping auf `«OperationalArchitecture»` / `«OperationalPerformer»`) — in allen Sichten und im Gesamtgraphen lassen sich Knoten per **Drag & Drop** frei entzerren.
   - **`⚡ QS-Prüfung`:** Dynamische MDG-Konformitätsprüfung (Stereotypen, Metaklassen, `metarelationships`, abstrakte Stereotypen, Tags, GUIDs), Waisen-Erkennung, **Sichten- & Leitfaden-QS** (Sichten-Abdeckung %, leere/überfüllte Sichten > 30, Sicht-Waisen, fehlende Viewpoints), **Textabdeckung** (`.txt`, `.md`, `.docx`, `.pdf`, `.csv`, `.tsv`) sowie native **ArchiMate-3.2-Matrixprüfung** (`EAMMDG.validateArchimate`, 61 Konzepte, 7 Schichten).
   - **Herkunft (`source_ref`):** Klickbarer Sprung von einem erzeugten Element zurück zum exakten Originalabsatz in der Quelle.
   - **`🔧 Auto-Repair`:** Regelbasierte Reparatur-Vorschau **ohne KI** — erst prüfen, dann übernehmen.
   - **`🔀 Diff & Undo`:** Vorher-Nachher-Modellvergleich nach jeder Änderung mit 1-Klick-Undo.
   - **Chat with Data, Weiterbau & SQL-/Cypher-Konsole:** Fragen strikt anhand des geladenen Modells stellen, per deutscher Anweisung weiterbauen (inkl. automatischem Sichten-Update) oder im Fragen-Tab direkt **Read-Only SQL** (7 EAM-Views auf `sql.js`), **Cypher-Subset** (`MATCH … RETURN …`) bzw. **KI → SQL/Cypher** ausführen und als CSV exportieren.
5. **Export (Stufe 7):**
   - Direkt als **`.qea`** (standardmäßig inkl. aller EA-Systemtabellen, sofort in Sparx Enterprise Architect öffenbar), **`.xmi`**, **`.json`** oder als **ArchiMate-3.2-`.xml`**.

---

## 4. EAM AI Suite Python (`eam-ai`) — Drei Betriebsarten aus einem Kern

Der Python-Kern (`packages/core`) benötigt **keine externen `pip`-Pakete** — er nutzt ausschließlich die Python-Standardbibliothek (`sqlite3`, `xml.etree.ElementTree`, `json`, `zipfile`, `http.server`, `urllib`).

```mermaid
flowchart TD
    Core["EAM AI Suite Python-Kern (packages/core · Stdlib-only · MDG-Engine)"]
    Core --> V1["1. Python CLI & WebUI\neam-ai-suite-python.zip\nTerminal, Batch, Stufen 1-4, MCP"]
    Core --> V2["2. Docker-Container (GHCR)\nghcr.io/mitchel85/eam-toolfamilie:latest\nFertiger Webdienst + API"]
    Core --> V3["3. Open WebUI (Dual-Mode)\nEAM-AI-Suite-OpenWebUI.zip\nTool + Pipe + Skill + Docker Compose"]
```

### 4.1 Variante 1 — Python CLI, WebUI & Stdlib-MCP (`eam-ai-suite-python.zip`)

**Installation:**
```bash
unzip eam-ai-suite-python.zip
pip install ./eam-ai-suite-python
eam-ai --help
```

**Befehlsreferenz nach Lebenszyklus:**

| Phase | Befehl | Zweck |
|---|---|---|
| **Bauen** | `eam-ai build --mdg mdg.xml --text quelle.pdf --out modell.qea` | Komplettlauf (Formate: `.qea`, `.xmi`, `.xml`, `.json`; Backends: `openai`, `ollama`, `datei` offline) |
| **Weiterbauen** | `eam-ai build --mdg mdg.xml --text neu.md --modell bestand.qea --out gesamt.qea` | Bestehendes Modell in den Prompt geben, dublettenfrei erweitern |
| **Große Quellen** | `eam-ai stufe1` → `stufe2` → `stufe3` → `stufe4` (oder `eam-ai alle`) | Chargenweiser Stufenlauf mit `--pause`, `--charge`, `--kontext-tokens` und sicherem Fortsetzen nach Abbruch |
| **Standardelemente** | `eam-ai toolbox --kasten katalog.qea --nur "StEKa Bw" --out neu.qea` | GUID-erhaltende Übernahme bzw. Harmonisierung mit Standardkatalogen |
| **Zusammenführen** | `eam-ai merge --qea a.qea --qea b.qea --out gesamt.qea [--per-name]` | Mehrere Läufe über `ea_guid` (optional auch Name) zusammenführen |
| **Prüfen & QS** | `eam-ai validate` / `eam-ai qs --text pflichtenheft.docx` / `eam-ai ea-check` | MDG-Validierung, Waisen, **Sichten- & Leitfaden-QS** (leere/>30 Sichten, Sicht-Waisen, Viewpoint-Treue), Textabdeckung, EA-SQLite-Integritätsprüfung |
| **Diff & Repair** | `eam-ai diff --alt v1.qea --neu v2.qea --format md` · `eam-ai repair [--apply]` | Semantischer 4-Format-Vergleich inkl. Befund-Delta; regelbasierte Reparatur ohne KI |
| **Dialog & Edit** | `eam-ai frage` · `eam-ai edit` · `eam-ai korrigiere` | Chat with Data, gezielte Operationen, natürlichsprachliche Änderungen |
| **SQL & Cypher** | `eam-ai query --in modell.qea (--sql "…" \| --cypher "…" \| --nl "…")` | Read-Only SQL (7 EAM-Views `v_elements`, `v_connectors`, `v_diagrams`, `v_orphans`, `v_unplaced_elements`, `v_tags`), Cypher-Subset (`MATCH … RETURN …`) & KI Text-to-Query |
| **Konvertieren** | `eam-ai convert` · `eam-ai archimate` · `eam-ai archimate-read` · `eam-ai archimate-check` | Verlustfreier Tausch (`.qea`↔`.xmi`↔`.json`) sowie ArchiMate-3.2-Export, -Import & Matrixprüfung |
| **Ansicht & Doku** | `eam-ai viewer` · `eam-ai handbuch` · `eam-ai graph` | Selbsttragender HTML-Viewer (inkl. `source_ref`), Betriebshandbuch, SQLite-Graph-Abfragen |
| **Sichten** | `--sichten {aus,mdg,leitfaden,wizard}` · `eam-ai sichten-archiv {pack,unpack,verify}` | Optionale Diagramme (max. 30 Elemente/Sicht) bzw. bit-identisches SHA-256-Sichten-Archiv |
| **WebUI & MCP** | `eam-ai serve --host 127.0.0.1 --port 8080` · `eam-ai mcp` | Lokaler Webdienst (Live-Viewer, `/open`, QS, Chat, NL-Edit, **SQL/Cypher-Konsole**, Diff, Repair, Undo) & Stdlib-MCP-Server (inkl. `eam_query_sql_cypher`, `eam_views_qs`) |

---

### 4.2 Variante 2 — Docker-Container (`ghcr.io/mitchel85/eam-toolfamilie:latest`)

Fertiger Webdienst ohne lokale Python-Installation:
```bash
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/mitchel85/eam-toolfamilie:latest
```
- Startet direkt die vollständige WebUI (`eam-ai serve`) samt mitgeliefertem Regelwerk (`knowledge/regelwerk.json` + aktuelle MDG-XML).
- **Entkoppelte Timeouts:** Gesamt-Laufzeitlimit (Default 1800 s = 30 Min.) ist vom HTTP-Timeout je Einzelcharge (120 s) getrennt.
- **Sicherheit:** Upload-Grenze, isolierte Job-Verzeichnisse mit TTL, API-Keys gehen ausschließlich über die Prozessumgebung (nie in Logs oder CLI-Argumenten).
- **Automatische Aktualisierung:** Baut bei jedem grünen Push auf `main` neu (`:latest`, `:main`, `:v<version>`, `:sha-...`).

---

### 4.3 Variante 3 — Open WebUI mit Server/Container (`EAM-AI-Suite-OpenWebUI.zip`)

Für Umgebungen, in denen Open WebUI neben dem GHCR-Container (oder lokalem `eam-ai`) läuft:

| Datei | Ort in Open WebUI | Funktion |
|---|---|---|
| `eam_ai_suite_openwebui.py` | *Workspace → Tools* | Dual-Mode (`mode="http"` oder `mode="local"`): 8 Werkzeuge (`build_architecture`, `validate_and_qs`, `diff_architectures`, `repair_architecture`, `edit_architecture`, `undo_architecture`, `ask_architecture`, `convert_architecture`) |
| `eam_ai_suite_pipe.py` | *Workspace → Functions* | Eigenes wählbares Modell **„EAM AI Suite (7-Stufen-Architekt)“** mit Live-Fortschritt, Download-Links und Folgekommandos (`frage`, `aendere`, `diff`, `repair`, `undo`) |
| `eam_ai_suite_skill.md` | *Workspace → Skills* | Verbindlicher Leitfaden für das LLM (erst prüfen, Repair zuerst als Vorschau, Quellen nennen) |
| `docker-compose.openwebui.yml` | Docker Compose | Startet Open WebUI + `ghcr.io/mitchel85/eam-toolfamilie:latest` im internen Netz |

---

## 5. ArchiMate 3.2 — Einordnung

| Was funktioniert | Bewusste Grenzen |
|---|---|
| **Export-Projektion** NAF 4 / UAF → ArchiMate 3.2 Exchange `.xml` (`eam-ai archimate`) gemäß NAFv4.1-ArchiMate-Guide inkl. Näherungsreport | **Kein nativer KI-Modellbau** direkt in ArchiMate 3.2 — die KI baut NAF 4 / UAF bzw. die geladene MDG |
| **Native 61×61-Beziehungsmatrix-Prüfung** bestehender ArchiMate-Modelle in Python (`archimate-check`), MCP **und direkt im Browser** (`EAMMDG.validateArchimate`) | **Keine automatische 1:1-Übersetzung** fremder ArchiMate-Modelle in NAFv4/UAF-Stereotypen |
| **Verlustfreier Rückweg** nach `.qea`/IR für Dateien aus dem eigenen Exporter (Rundlauf `.qea → XML → IR → XML` byte-identisch) | UAF und ArchiMate sind unterschiedliche Metamodelle (z. B. Ports/Parts, Viewpoints) |

---

## 6. Automatische Synchronität aller Artefakte

- **Ein-Quellen-Regel (CI-erzwungen):** Genau ein MDG-Parser (`packages/rules/mdg_parser.py`), eine Wissensbasis (`knowledge/`), geprüft durch `check_single_source.py`, `propagate.py --check` und `verify_graph.py`.
- **Vollautomatischer Sync bei jedem grünen Push auf `main`:**
  1. `_build.yml` prüft alle Regeln, baut alle HTML-/ASPX-Apps, Python-ZIPs und Open-WebUI-Pakete und führt sämtliche Tests inkl. EA-Öffnungstest (`ea_check.py`) aus.
  2. `release.yml` synchronisiert das GitHub-Release (`EAM Toolfamilie v<version>` / `releases/latest/download/*` + `SHA256SUMS`).
  3. `pages.yml` deployed `https://mitchel85.github.io/EAM-Toolfamilie/` (Startseite + alle 5 Browser-Apps + MDG).
  4. `container.yml` pusht `ghcr.io/mitchel85/eam-toolfamilie:latest`, `:main` und `:v<version>`.

---

## 7. Häufige Fragen (FAQ)

**Gehen interne Dokumente oder Modelle in die Cloud?**
> Nein, standardmäßig nicht. Die HTML-Suite arbeitet lokal im Browser; die Python-Suite läuft on-prem, lokal oder im eigenen Docker-Container. Nur wenn ausdrücklich ein KI-Backend konfiguriert wird, geht der ausgewählte Textabschnitt dorthin — das kann auch ein **lokales Modell** (Ollama, vLLM, interne Open-WebUI-Instanz) sein.

**Funktioniert das auch mit kleinen lokalen Modellen (z. B. 8k-Kontext)?**
> Ja. Beide Pipelines nutzen automatisches Chunking, dynamische Regelwerk-Kompression (~80 % weniger Tokens), rekursive Halbierung bei Token-Limits sowie in Python den unterbrechbaren Stufenlauf (`stufe1`–`stufe4`).

**Öffnet Sparx Enterprise Architect die erzeugten `.qea`-Dateien fehlerfrei?**
> Ja. Jede erzeugte `.qea` ist eine vollständige EA-SQLite-Datenbank inklusive `t_object`, `t_connector`, `t_package`, `t_objectproperties`, `t_xref` und korrekten GUIDs. In der CI läuft zusätzlich bei jedem Build ein automatischer EA-Integritätstest (`ea_check.py`).

**Ist die Suite an ADMBw gebunden?**
> Nein. ADMBw ist die mitgelieferte Referenz-MDG. Jede eigene Sparx-EA-MDG-XML kann geladen werden — Stereotypen, Metaklassen, erlaubte Kanten, Tags und Viewpoints werden dynamisch daraus gelesen.
