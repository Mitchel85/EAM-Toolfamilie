# EAM AI Suite — Dokumentation & Leitfaden für Websessions

> **Ziel dieses Dokuments:** Vollständige, präsentationsfertige Erklärung der **EAM AI Suite (HTML)** und der **EAM AI Suite Python (`eam-ai`)** inklusive aller vier Python-Betriebsarten, Architektur-Einordnung, Live-Demo-Regieplan und Antworten auf typische Fach- und Sicherheitsfragen.

---

## 1. Kurzvorstellung (Der 2-Minuten-Einstieg)

Die **EAM AI Suite** überführt fachliche Beschreibungen — Prosa, Handbücher, Word-Dokumente (`.docx`), PDFs, Tabellen (`.csv`/`.tsv`) oder Bilder — in **MDG-geprüfte Enterprise-Architecture-Modelle** (`.qea`, `.xmi`, `.json` sowie ArchiMate 3.2 `.xml`).

### Drei Leitprinzipien für das Publikum
1. **Technologie ist Daten, kein Code:** Kein Metamodell ist fest verdrahtet. Jede Sparx-EA-MDG-XML (Referenz: **ADMBw / NAF 4 / UAF**, offen für beliebige eigene MDGs) wird dynamisch eingelesen.
2. **Mit und ohne KI einsetzbar:** Die KI hilft beim Extrahieren aus unstrukturierten Quellen und beim Weiterbau per Sprache. **Prüfen, Vergleichen, Reparieren, Konvertieren und Exportieren** laufen streng deterministisch und regelbasiert.
3. **Null Vendor-Lock-in & maximale Betriebsfreiheit:** Läuft als einzelne HTML-Datei lokal im Browser, als SharePoint-ASPX, als abhängigkeitsfreie Python-CLI/WebUI, als Docker-Container oder direkt in **Open WebUI** (auch komplett ohne Container).

```mermaid
flowchart LR
    A["Quellen: Prosa, DOCX, PDF, Bild, CSV, Bestand .qea"] --> B["1. MDG-XML & Startpaket laden"]
    B --> C["2. Adaptive Extraktion (4k-16k / Batch / Stufen)"]
    C --> D["3. Deterministischer Modellbau (.qea / .xmi / .json / ArchiMate)"]
    D --> E["4. MDG- & ArchiMate-3.2-QS + Auto-Repair + Diff"]
    E --> F["5. Explorer, Live-Viewer, Chat with Data, NL-Edit & Sichten"]
```

---

## 2. HTML vs. Python im direkten Vergleich

Diese Tabelle eignet sich ideal als Übergangsfolie, um klar zu machen, **wann welches Werkzeug passt**:

| Kriterium | EAM AI Suite (HTML) | EAM AI Suite Python (`eam-ai`) |
|---|---|---|
| **Auslieferung** | 1 HTML-Datei (`EAM-AI-Suite.html`), SharePoint `.aspx`, oder direkt auf GitHub Pages | 4 Varianten: Python-ZIP (CLI/WebUI), Docker-Container (GHCR), Open WebUI (Dual-Mode), Open WebUI Standalone |
| **Installation** | **Keine** — herunterladen, Doppelklick, läuft im Browser | Python 3.10+ (nur Standardbibliothek!) oder Docker oder Import einer `.py`-Datei in Open WebUI |
| **Typischer Einsatz** | Einzelplatz, Workshop, schnelle Prototypen, SharePoint/IIS, lokale Arbeit ohne Admin-Rechte | Große Handbücher/Pflichtenhefte, Team-Server, CI/CD, Automatisierung, MCP-Anbindung, Open WebUI |
| **Eingaben** | Text, Markdown, `.docx`, `.pdf`, Bilder, `.csv`/`.tsv`, bestehende `.qea`/`.xmi`/`.json`/ArchiMate `.xml` | Identisch, zusätzlich Batch-/Stufenlauf (`stufe1`–`stufe4`) mit Pause/Resume und Mehrfachdateien |
| **Kontextlimit-Schutz** | Kontextprofil (`Standard`, `16k`, `8k`, `4k`), automatisches Chunking, rekursive Halbierung, `localStorage`-Checkpoint | `--kontext-tokens`, dynamische Regelwerk-Kompression (~80 % weniger Tokens), rekursive Halbierung, Stufenlauf |
| **Nachbearbeitung** | Explorer, Graph, QS, Diff & Undo, Auto-Repair-Vorschau, Chat with Data, Weiterbau per Sprache | Identisch in WebUI (`eam-ai serve`), CLI, Open WebUI (Tool & Pipe) sowie Stdlib-MCP (`eam-ai mcp`) |
| **Datenschutz** | 100 % lokal im Browser; Netz nur zur selbst gewählten KI-API (oder komplett lokal z. B. Ollama) | 100 % on-prem / air-gapped möglich; keine externen `pip`-Abhängigkeiten |

> **Merksatz für die Session:** *Die **HTML-Variante** ist der sofort startbare Einzelplatz ohne Installation. Die **Python-Variante** ist derselbe Workflow für große Quellen, Teams, Automatisierung, Docker und Open WebUI.*

---

## 3. Teil 1: EAM AI Suite (HTML) im Detail

### 3.1 Bereitstellung & Start
- **Direkt im Browser (ohne Download):** `https://mitchel85.github.io/EAM-Toolfamilie/eam-ai-suite/`
- **Offline-Einzeldatei:** `EAM-AI-Suite.html` (enthält HTML, CSS, JS, SQLite-WASM und MDG-Engine in einer Datei — kein Nachladen aus dem Internet).
- **SharePoint / IIS:** `EAM-AI-Suite.aspx` (identische Anwendung mit UTF-8-BOM für SharePoint-Dokumentbibliotheken).

### 3.2 Der Arbeitsablauf in der Oberfläche
1. **Einstieg wählen:**
   - **`🆕 Architektur neu bauen`**: Startet schlank ohne vorgefertigte Diagrammsichten (reine Modellsubstanz: Pakete, Elemente, Beziehungen, Tags, GUIDs).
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
   - **Explorer & Interaktiver Graph:** Navigation durch Pakete, Elemente, Beziehungen und Tagged Values.
   - **`⚡ QS-Prüfung`:** Dynamische MDG-Konformitätsprüfung (Stereotypen, Metaklassen, `metarelationships`, abstrakte Stereotypen, Tags, GUIDs), Waisen-Erkennung, **Textabdeckung** gegen die Eingabequelle sowie native **ArchiMate-3.2-Matrixprüfung** (`EAMMDG.validateArchimate`, 61 Konzepte, 7 Schichten).
   - **Herkunft (`source_ref`):** Klickbarer Sprung von einem erzeugten Element zurück zum exakten Originalabsatz in der Quelle.
   - **`🔧 Auto-Repair`:** Regelbasierte Reparatur-Vorschau **ohne KI** — erst prüfen, dann übernehmen.
   - **`🔀 Diff & Undo`:** Vorher-Nachher-Modellvergleich nach jeder Änderung mit 1-Klick-Undo.
   - **Chat with Data & Weiterbau:** Fragen strikt anhand des geladenen Modells stellen oder per deutscher Anweisung neue Elemente/Beziehungen anlegen.
5. **Export (Stufe 7):**
   - Direkt als **`.qea`** (sofort in Sparx Enterprise Architect öffenbar), **`.xmi`**, **`.json`** oder als **ArchiMate-3.2-`.xml`**.

---

## 4. Teil 2: EAM AI Suite Python (`eam-ai`) — Vier Betriebsarten aus einem Kern

Der Python-Kern (`packages/core`) benötigt **keine externen `pip`-Pakete** — er nutzt ausschließlich die Python-Standardbibliothek (`sqlite3`, `xml.etree.ElementTree`, `json`, `zipfile`, `http.server`, `urllib`). Dadurch läuft er überall identisch: vom Laptop über Air-Gapped-Server bis in einen fremden Open-WebUI-Host.

```mermaid
flowchart TD
    Core["EAM AI Suite Python-Kern (packages/core · Stdlib-only · MDG-Engine)"]
    Core --> V1["1. Python CLI & WebUI\neam-ai-suite-python.zip\nTerminal, Batch, Stufen 1-4, MCP"]
    Core --> V2["2. Docker-Container (GHCR)\nghcr.io/mitchel85/eam-toolfamilie:latest\nFertiger Webdienst + API"]
    Core --> V3["3. Open WebUI (Dual-Mode)\nEAM-AI-Suite-OpenWebUI.zip\nTool + Pipe + Skill + Docker Compose"]
    Core --> V4["4. Open WebUI Standalone\nEAM-AI-Suite-OpenWebUI-Standalone.zip\nZero-Container, Zero-pip, Air-Gapped"]
```

### 4.1 Variante 1 — Python CLI, WebUI & Stdlib-MCP (`eam-ai-suite-python.zip`)

**Installation (30 Sekunden):**
```bash
unzip eam-ai-suite-python.zip
pip install ./eam-ai-suite-python
eam-ai --help
```

**Die wichtigsten Befehle nach Lebenszyklus:**

| Phase | Befehl | Zweck |
|---|---|---|
| **Bauen** | `eam-ai build --mdg mdg.xml --text quelle.pdf --out modell.qea` | Komplettlauf (Formate: `.qea`, `.xmi`, `.xml`, `.json`; Backends: `openai`, `ollama`, `datei` offline) |
| **Weiterbauen** | `eam-ai build --mdg mdg.xml --text neu.md --modell bestand.qea --out gesamt.qea` | Bestehendes Modell in den Prompt geben, dublettenfrei erweitern |
| **Große Quellen** | `eam-ai stufe1` → `stufe2` → `stufe3` → `stufe4` (oder `eam-ai alle`) | Chargenweiser Stufenlauf mit `--pause`, `--charge`, `--kontext-tokens` und sicherem Fortsetzen nach Abbruch |
| **Standardelemente** | `eam-ai toolbox --kasten katalog.qea --nur "StEKa Bw" --out neu.qea` | GUID-erhaltende Übernahme bzw. Harmonisierung mit Standardkatalogen |
| **Zusammenführen** | `eam-ai merge --qea a.qea --qea b.qea --out gesamt.qea [--per-name]` | Mehrere Läufe über `ea_guid` (optional auch Name) zusammenführen |
| **Prüfen & QS** | `eam-ai validate` / `eam-ai qs --text pflichtenheft.docx` / `eam-ai ea-check` | MDG-Validierung, Waisen, Textabdeckung, EA-SQLite-Integritätsprüfung |
| **Diff & Repair** | `eam-ai diff --alt v1.qea --neu v2.qea --format md` · `eam-ai repair [--apply]` | Semantischer 4-Format-Vergleich inkl. Befund-Delta; regelbasierte Reparatur ohne KI |
| **Dialog & Edit** | `eam-ai frage` · `eam-ai edit` · `eam-ai korrigiere` | Chat with Data, gezielte Operationen, natürlichsprachliche Änderungen |
| **Konvertieren** | `eam-ai convert` · `eam-ai archimate` · `eam-ai archimate-read` · `eam-ai archimate-check` | Verlustfreier Tausch (`.qea`↔`.xmi`↔`.json`) sowie ArchiMate-3.2-Export, -Import & Matrixprüfung |
| **Ansicht & Doku** | `eam-ai viewer` · `eam-ai handbuch` · `eam-ai graph` | Selbsttragender HTML-Viewer (inkl. `source_ref`), Betriebshandbuch, SQLite-Graph-Abfragen |
| **Sichten** | `--sichten {aus,mdg,leitfaden,wizard}` · `eam-ai sichten-archiv {pack,unpack,verify}` | Optionale Diagramme (max. 30 Elemente/Sicht) bzw. bit-identisches SHA-256-Sichten-Archiv |
| **WebUI & MCP** | `eam-ai serve --host 127.0.0.1 --port 8080` · `eam-ai mcp` | Lokaler Webdienst (Live-Viewer, Chat, NL-Edit, Diff, Repair, Undo) & abhängigkeitsfreier Stdlib-MCP-Server |

---

### 4.2 Variante 2 — Docker-Container (`ghcr.io/mitchel85/eam-toolfamilie:latest`)

Ideal für Teams oder Server ohne lokale Python-Einrichtung:
```bash
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/mitchel85/eam-toolfamilie:latest
```
- Startet direkt die vollständige WebUI (`eam-ai serve`) samt mitgeliefertem Regelwerk (`knowledge/regelwerk.json` + aktuelle MDG-XML).
- **Entkoppelte Timeouts:** Gesamt-Laufzeitlimit (Default 1800 s = 30 Min.) ist sauber vom HTTP-Timeout je Einzelcharge (120 s) getrennt.
- **Sicherheit:** Upload-Grenze, isolierte Job-Verzeichnisse mit TTL, API-Keys gehen ausschließlich über Prozessumgebung (nie in Logs/CLI).
- **Immer aktuell:** Baut bei jedem grünen Push auf `main` automatisch neu (`:latest`, `:main`, `:v<version>`, `:sha-...`).

---

### 4.3 Variante 3 — Open WebUI mit Server/Container (`EAM-AI-Suite-OpenWebUI.zip`)

Für Umgebungen, in denen Open WebUI neben dem GHCR-Container (oder lokalem `eam-ai`) läuft:

| Datei | Ort in Open WebUI | Funktion |
|---|---|---|
| `eam_ai_suite_openwebui.py` | *Workspace → Tools* | Dual-Mode (`mode="http"` oder `mode="local"`): 8 Werkzeuge (`build_architecture`, `validate_and_qs`, `diff_architectures`, `repair_architecture`, `edit_architecture`, `undo_architecture`, `ask_architecture`, `convert_architecture`) |
| `eam_ai_suite_pipe.py` | *Workspace → Functions* | Eigenes wählbares Modell **„EAM AI Suite (7-Stufen-Architekt)“** mit Live-Fortschritt, Download-Links und Folgekommandos (`frage`, `aendere`, `diff`, `repair`, `undo`) |
| `eam_ai_suite_skill.md` | *Workspace → Skills* | Verbindlicher Leitfaden für das LLM (erst prüfen, Repair zuerst als Vorschau, Quellen nennen) |
| `docker-compose.openwebui.yml` | Docker Compose | 1-Befehl-Stack: Open WebUI + `ghcr.io/mitchel85/eam-toolfamilie:latest` im internen Netz |

---

### 4.4 Variante 4 — Open WebUI Standalone ohne Container (`EAM-AI-Suite-OpenWebUI-Standalone.zip`)

> **Das Highlight für restriktive Zielhosts:** Entwickelt für Umgebungen, in denen man **nur Open-WebUI-Funktionen und Skills importieren**, aber **keine Docker-Container deployen** und kein `pip install` ausführen kann (auch komplett **air-gapped**).

- **Wie es technisch funktioniert:** Der gesamte Python-Kern (`packages/core`), der MDG-Parser (`mdg_parser.py`) und das aktuelle Regelwerk (`regelwerk.json` + MDG-XML) sind deterministisch komprimiert (ZIP + Base64) direkt in der `.py`-Datei eingebettet.
- Beim ersten Aufruf entpackt sich die Laufzeitumgebung einmalig atomar ins Cache-Verzeichnis und startet einen **internen Loopback-Dienst (`127.0.0.1:<freier Port>`)** im eigenen Python-Prozess von Open WebUI — von außen unerreichbar, ohne Port-Konflikte, ohne Root-Rechte.
- **Enthaltene Dateien:**
  - `eam_ai_suite_openwebui_standalone.py` (*Workspace → Tools*, inkl. `export_artifact` für Host-Export oder Base64-Ausgabe)
  - `eam_ai_suite_pipe_standalone.py` (*Workspace → Functions*, Modell *„EAM AI Suite Standalone (7-Stufen-Architekt, ohne Container)“* inkl. `export <datei>`)
  - `eam_ai_suite_skill.md` (*Workspace → Skills*)

---

## 5. ArchiMate 3.2 — Klare Einordnung für die Diskussion

In Websessions kommt fast immer die Frage: *„Kann das auch ArchiMate?“* — hier die ehrliche, saubere Antwort:

| Was funktioniert | Bewusste Grenzen |
|---|---|
| **Export-Projektion** NAF 4 / UAF → ArchiMate 3.2 Exchange `.xml` (`eam-ai archimate`) gemäß NAFv4.1-ArchiMate-Guide inkl. Näherungsreport | **Kein nativer KI-Modellbau** direkt in ArchiMate 3.2 — die KI baut NAF 4 / UAF bzw. die geladene MDG |
| **Native 61×61-Beziehungsmatrix-Prüfung** bestehender ArchiMate-Modelle in Python (`archimate-check`), MCP **und direkt im Browser** (`EAMMDG.validateArchimate`) | **Keine automatische 1:1-Übersetzung** fremder ArchiMate-Modelle in NAFv4/UAF-Stereotypen |
| **Verlustfreier Rückweg** nach `.qea`/IR für Dateien aus dem eigenen Exporter (Rundlauf `.qea → XML → IR → XML` byte-identisch) | UAF und ArchiMate sind unterschiedliche Metamodelle (z. B. Ports/Parts, Viewpoints) |

---

## 6. Nachhaltige Synchronität aller Artefakte

Ein starkes Argument für IT-Betrieb und Qualitätssicherung: **Keine manuell gepflegten Kopien.**
- **Ein-Quellen-Regel (CI-erzwungen):** Genau ein MDG-Parser (`packages/rules/mdg_parser.py`), eine Wissensbasis (`knowledge/`), geprüft durch `check_single_source.py`, `propagate.py --check` und `verify_graph.py`.
- **Vollautomatischer Sync bei jedem grünen Push auf `main`:**
  1. `_build.yml` prüft alles, baut alle HTML-/ASPX-Apps, Python-ZIPs und Open-WebUI-Standalone-Dateien und fährt sämtliche Tests inkl. EA-Öffnungstest (`ea_check.py`).
  2. `release.yml` synchronisiert das GitHub-Release (`EAM Toolfamilie v<version>` / `releases/latest/download/*` + `SHA256SUMS`).
  3. `pages.yml` deployed `https://mitchel85.github.io/EAM-Toolfamilie/` (Startseite + alle 5 Browser-Apps + MDG).
  4. `container.yml` pusht `ghcr.io/mitchel85/eam-toolfamilie:latest`, `:main` und `:v<version>`.

---

## 7. Regieplan für deine Websession (30–45 Minuten)

| Zeit | Block | Was du zeigst & sagst |
|---|---|---|
| **00–05 Min.** | **Problem & Vision** | Zeige `https://mitchel85.github.io/EAM-Toolfamilie/`. Botschaft: *Prosa/Handbuch rein → MDG-geprüftes `.qea`-Modell raus. Regelwerk ist Daten (MDG-XML), nicht Code. Läuft mit und ohne KI.* |
| **05–15 Min.** | **Live-Demo: HTML AI Suite** | Öffne `EAM-AI-Suite.html` im Browser. 1) Kurze Fachprosa eingeben (oder kleines Bestandsmodell laden). 2) Kontextprofil (`4k`/`8k`/`16k`) kurz zeigen. 3) Modell bauen → **Explorer/Graph** → **`⚡ QS-Prüfung`** → Klick auf **`source_ref`** (Sprung zum Originalabsatz!) → **`🔧 Auto-Repair-Vorschau`** → **`🔀 Diff & Undo`** → Export als `.qea`. |
| **15–22 Min.** | **Übergang: Warum Python?** | Zeige die Vergleichstabelle (Kapitel 2) und den Abschnitt **„EAM AI Suite Python“** auf GitHub Pages: *Was, wenn das Pflichtenheft 150 Seiten hat, im Team gearbeitet wird oder das Ganze in CI/CD bzw. Open WebUI laufen soll?* |
| **22–32 Min.** | **Live-Demo: Python-Varianten** | 1) **CLI / WebUI:** `eam-ai serve` oder `docker run ... ghcr.io/mitchel85/eam-toolfamilie:latest` öffnen (zeigt identische Pipeline + Live-Viewer + Chat + Diff + Undo). 2) **Stufenlauf** (`stufe1`–`stufe4`) für große Quellen kurz erklären. 3) **Open WebUI:** Unterschied zwischen Variante 3 (mit Container) und **Variante 4 (Standalone ohne Container)** erklären — besonders relevant für behördliche/restriktive Hosts! |
| **32–37 Min.** | **ArchiMate & Qualitätssicherung** | Kurze, ehrliche Einordnung von ArchiMate 3.2 (Kapitel 5) + Hinweis auf `ea_check.py` (EA-Öffnungstest) und automatische CI-Synchronität. |
| **37–45 Min.** | **Q&A** | Offene Fragen (Spickzettel siehe Kapitel 8). |

---

## 8. Q&A-Spickzettel für typische Rückfragen

**1. „Gehen unsere internen Dokumente oder Modelle in die Cloud?“**
> Nein, standardmäßig nicht. Die HTML-Suite arbeitet komplett lokal im Browser; die Python-Suite läuft on-prem, im eigenen Docker-Container oder als autarke Open-WebUI-Standalone-Datei. Nur wenn du ausdrücklich ein KI-Backend konfigurierst, geht der ausgewählte Textabschnitt dorthin — und das kann genauso ein **lokales Modell** (Ollama, vLLM, interne Open-WebUI-Instanz) sein.

**2. „Funktioniert das auch mit kleinen lokalen Modellen (z. B. 8k-Kontext)?“**
> Ja. Beide Pipelines sind gezielt dafür gebaut: automatisches Chunking, dynamische Regelwerk-Kompression (~80 % weniger Tokens), rekursive Halbierung bei Token-Limits sowie in Python der unterbrechbare Stufenlauf (`stufe1`–`stufe4`).

**3. „Öffnet Sparx Enterprise Architect die erzeugte `.qea` wirklich sauber?“**
> Ja. Jede erzeugte `.qea` ist eine vollständige EA-SQLite-Datenbank inklusive `t_object`, `t_connector`, `t_package`, `t_objectproperties`, `t_xref` und korrekten GUIDs. In der CI läuft zusätzlich bei jedem Build ein automatischer EA-Integritätstest (`ea_check.py`).

**4. „Sind wir an ADMBw gebunden?“**
> Nein. ADMBw ist nur die mitgelieferte Referenz-MDG. Du kannst jede eigene Sparx-EA-MDG-XML laden — Stereotypen, Metaklassen, erlaubte Kanten, Tags und Viewpoints werden dynamisch daraus gelesen.

**5. „Wir dürfen auf unserem Zielsystem keine Docker-Container betreiben — sind wir bei Open WebUI raus?“**
> Nein — genau dafür gibt es die **4. Variante (Open WebUI Standalone)**: eine einzelne `.py`-Datei ohne Docker, ohne `pip` und ohne Internetzugang, die sich direkt in *Workspace → Tools* oder *Workspace → Functions* importieren lässt.
