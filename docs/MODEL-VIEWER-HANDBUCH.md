# Model-Viewer v2.0.0 — Nutzerhandbuch (SharePoint / Intranet)

> **100 % lokal im Browser · Keine Installation · Keine KI · Keine Datenübertragung**
>
> Der **Model-Viewer** (`Model-Viewer.aspx`) ist die eigenständige SharePoint- und Intranet-Anwendung zum **Öffnen, Erkunden, Prüfen und Bearbeiten** von Sparx-Enterprise-Architect-Modellen (`.qea`, `.xmi`, `.json`, ArchiMate 3.2 und `.bpmn`). Obwohl die Datei über SharePoint gestartet wird, findet **die gesamte Verarbeitung ausschließlich lokal in Ihrem Browser** statt — Ihre Architekturdateien werden niemals auf einen Server hochgeladen.

---

## Schnellstart in 30 Sekunden (SharePoint & Intranet)

1. **In SharePoint bereitstellen (einmalig):**
   - Laden Sie die einzelne Datei **`Model-Viewer.aspx`** in eine beliebige SharePoint-Dokumentbibliothek hoch.
   - Es werden weder Server-Skripte noch Erweiterungen oder Admin-Rechte benötigt (`Model-Viewer.aspx` ist eine reine UTF-8-Datei mit BOM, startet direkt mit `<!DOCTYPE html>` und enthält keinerlei `<% … %>`-Code).
2. **Öffnen:**
   - Ein einfacher Klick auf **`Model-Viewer.aspx`** in SharePoint öffnet den Model-Viewer direkt im Browser (Edge, Chrome oder Firefox).
3. **Architektur laden:**
   - Klicken Sie auf **„📄 Eine Architektur laden“** oder ziehen Sie Ihre `.qea`-Datei direkt per Drag & Drop in das Fenster.
   - Mit **„🗂️ Mehrere verschmelzen“** laden Sie zwei oder mehr `.qea`-Dateien gleichzeitig in eine gemeinsame Landkarte.
4. **Dezente StEKa-Option:**
   - Die Klickbox *„StEKa komplett laden“* bleibt im Normalfall **aus** — ungenutzte Standardelemente aus dem Katalog (`StEKa`) werden automatisch ausgeblendet, während alle im Modell verwendeten Standardelemente sichtbar bleiben.

![Startbildschirm des Model-Viewers v2.0.0](images/model-viewer/01_start.png)

---

## Die 6 Arbeitsbereiche im Überblick

Oben sehen Sie die kompakte Aktionsleiste (**Öffnen**, **📋 Analysefragen**, **⚡ QS-Prüfung**, **Undo**, **Änderungen** sowie **⤓ Export & Mehr ▾**) und darunter genau **6 klare Reiter**:

| Reiter | Wofür Sie ihn im Alltag nutzen |
| :--- | :--- |
| **🧭 Erkunden** | Gewohnte Sparx-EA-Paketstruktur, Element-Steckbriefe, Beziehungen & **iterative Mehrfach-Suche (`+`)** |
| **✨ Virtuelle Sichten** | Farbtreue ADMBw-Sichten (`C1`, `C3`, `S1`, `L2`, `P2`, `R7`, `A8`) & **BPMN-2.0-Swimlanes** rein lesend direkt aus der Datenbasis |
| **🎯 Abhängigkeiten** | Deterministische Upstream-/Downstream-Beweisketten, Top-Drehkreuze & Pfadsuche zwischen zwei Elementen |
| **🕸️ Graph** | Interaktiver Gesamtgraph mit **Drag & Drop zum Entzerren**, **Doppelklick zum Nachbarn-Aufklappen** & Mehrfach-Suche |
| **🖼️ Modell-Sichten** | Alle bereits im Modell vorhandenen Sparx-EA-Diagramme |
| **✏️ Bearbeiten** | Elemente, Beziehungen und Prüf-Befunde (`Issue`) sicher vormerken, per Undo korrigieren & als **neue** `.qea` speichern |

---

## 1. Paketstruktur, Mehrfach-Suche (`+`) & smarter StEKa-Filter (`🧭 Erkunden`)

- **Paketbaum & Steckbriefe:** Links navigieren Sie durch die bekannte Sparx-EA-Ordnerstruktur, rechts sehen Sie alle Unterpakete, Diagramme und Elemente. Ein Klick auf ein Element öffnet seinen vollständigen **Steckbrief** samt ein- und ausgehenden Beziehungen sowie Eigenschaften (Tagged Values).
- **Iterative Mehrfach-Suche (`+`):** Tippen Sie oben einen Suchbegriff ein — mit dem **`+`**-Knopf fügen Sie beliebig weitere Suchbegriffe hinzu und schränken Treffer über Pakete, Sichten, Tabellen und Graph schrittweise ein.
- **Automatischer StEKa-Filter (live umschaltbar):** Enthält Ihre `.qea` ein Paket **`StEKa`** (Standardelementekatalog), filtert der Model-Viewer automatisch:
  - **Sichtbar bleiben** alle `StEKa`-Elemente, die tatsächlich im Modell genutzt werden (direkte Beziehung zu einem Modellelement, Platzierung auf einem Modell-Diagramm oder Referenz als `Classifier`/`Parent`).
  - **Ausgeblendet werden** reine `StEKa`-Waisen sowie `StEKa`-Elemente, die ausschließlich untereinander innerhalb von `StEKa` verknüpft sind, aber keinen Bezug zum eigentlichen Modell haben.
  - Direkt in der Kopfzeile zeigt die kleine Klickbox `StEKa: X genutzt (Y ausgeblendet)` den Stand an — ein Klick schaltet bei Bedarf jederzeit auf den kompletten `StEKa`-Bestand um und wieder zurück.

![Paketstruktur, Mehrfach-Suche und Live-StEKa-Filter im Model-Viewer v2.0.0](images/model-viewer/02_erkunden.png)

---

## 2. Virtuelle ADMBw-Sichten in Leitfaden-Farben (`✨ Virtuelle Sichten`)

Sie müssen nicht erst prüfen, ob ein bestimmtes Diagramm im Modell bereits gezeichnet wurde: Über die farbigen Schnellknöpfe (**`C1`**, **`C3`**, **`S1`**, **`L2`**, **`P2`**, **`R7`**, **`A8`**, **`BPMN`**) oder das Stichwortfeld (z. B. *„C3 ohne Waisen“*) erzeugt der Model-Viewer jede Sicht **rein lesend aus der Datenbasis** — Ihre `.qea` bleibt dabei völlig unverändert. Darunter lässt sich bei Bedarf die vollständige 52-Viewpoint-Matrix auf- und zuklappen.

- **Vertraute ADMBw-Farben:** Fähigkeiten in Limettengrün (`#C8D300`), Services in Rosé (`#CE8ABB`), Logik in Blau (`#66B2E4`), physische Ressourcen in Orange (`#EF7D00`), Anforderungen in Grau (`#C8C8C8`), Foundation in Gelb (`#FFD618`).
- **Karten per Drag & Drop entzerren:** Greifen Sie jede Karte mit der Maus und verschieben Sie sie frei — alle Verbindungspfeile wandern live mit. **`↺ Layout zurücksetzen`** stellt die Ausgangslage wieder her; **`⤓ SVG laden`** speichert die entzerrte Grafik.
- **QS-Hinweise direkt im Bild:** Isolierte Elemente (Waisen) sind rot gestrichelt markiert; fehlende Beschreibungen (`ohne Notes`, Leitfaden VÜ-MK01) werden direkt ausgewiesen.

![Virtuelle ADMBw-Sicht P2 im Model-Viewer v2.0.0](images/model-viewer/03_virtuelle_sichten.png)

---

## 3. BPMN-2.0-Swimlanes & Mapping auf `OperationalArchitecture`

Über den blauen **`BPMN`**-Knopf im Reiter **✨ Virtuelle Sichten** öffnen Sie die Prozess- und Swimlane-Ansicht:

- **Direkt aus der `.qea` oder per `.bpmn`-Upload:** Erkennt vorhandene ADMBw-Prozess-Pools, Lanes, Events, Gateways, `OperationalActivityAction`-Schritte sowie Kontroll-, Nachrichten- und Datenflüsse. Über **`📥 .bpmn laden`** öffnen Sie zusätzlich jede Standard-BPMN-2.0-Datei direkt im Browser.
- **Lanes auf `OperationalArchitecture` / `OperationalPerformer` mappen:** Über die **Lane-Mapping-Leiste** oberhalb des Diagramms ordnen Sie jede Lane per Dropdown direkt einer `«OperationalArchitecture»`, einem `«OperationalPerformer»` oder einer `«OperationalRole»` zu.
  - **`🔎`** öffnet sofort den Steckbrief der zugeordneten Architektur.
  - **`🎯 Impact`** springt direkt in deren Abhängigkeitsanalyse.
- **Entzerren & Export:** Alle Prozessschritte sind per Drag & Drop frei verschiebbar und als `.svg` exportierbar.

![BPMN 2.0 Swimlanes mit Lane-Mapping im Model-Viewer v2.0.0](images/model-viewer/04_bpmn_swimlanes.png)

---

## 4. 33 Standardisierte ADMBw-Analysefragen (`📋 Analysefragen`)

Über **`📋 Analysefragen`** in der Kopfzeile öffnen Sie den kompakten Katalog mit **33 standardisierten ADMBw-Analysefragen** (filterbar nach Stakeholder, Schicht oder Trefferzahl). Ein Klick wertet die ausgewählte Frage sofort deterministisch am geladenen Modell aus — ganz ohne eigene Abfragesprache und ohne KI.

![33 standardisierte ADMBw-Analysefragen im Model-Viewer v2.0.0](images/model-viewer/05_analysefragen.png)

---

## 5. Nachvollziehbare Abhängigkeiten (`🎯 Abhängigkeiten`)

Wovon hängt ein Element ab — und was ist betroffen, wenn es sich ändert?

- **Impact analysieren:** Elementnamen eingeben und **„🎯 Impact analysieren“** klicken. Der Model-Viewer berechnet rein deterministisch alle **Upstream-** und **Downstream-Beweisketten** samt Beziehungstyp und Herkunftsmodell.
- **Top-Drehkreuze & Pfadsuche:** **„📊 Top-Drehkreuze & Brücken“** zeigt auf einen Blick die kritischsten Knoten Ihrer Architektur samt Paket; direkt darunter finden Sie die kürzeste Verbindungskette zwischen zwei beliebigen Elementen.
- **Prüfbericht speichern:** **„⤓ Bericht (.md)“** exportiert alle Beweisketten direkt als Markdown-Protokoll.

![Deterministische Abhängigkeitsanalyse im Model-Viewer v2.0.0](images/model-viewer/06_abhaengigkeiten.png)

---

## 6. Interaktiver Gesamtgraph & Export (`🕸️ Graph` · `⤓ Export & Mehr ▾`)

- **Graph frei entzerren & Nachbarn aufklappen:** Im Reiter **🕸️ Graph** verschieben Sie einzelne Knoten direkt mit der Maus — Kanten und Beschriftungen folgen live. Ein **Doppelklick auf einen Knoten** klappt seine direkten Nachbarn sofort auf.
- **Export, Diff & Mehrfach-Modus:** Im Menü **`⤓ Export & Mehr ▾`** finden Sie den **Mehrfach-Modus** (mehrere Modelle zusammenführen), den **Modell-Diff** (Vergleich zweier Stände) sowie den Export nach **XMI 2.1**, **JSON** und **ArchiMate 3.2**.

![Interaktiver Gesamtgraph und Export-Menü im Model-Viewer v2.0.0](images/model-viewer/07_graph_export.png)

---

## 7. ADMBw-2026.11-QS-Prüfung & sicheres Bearbeiten (`⚡ QS-Prüfung` · `✏️ Bearbeiten`)

- **Qualitätssicherung nach ADMBw 2026.11 (`⚡ QS-Prüfung`):** Prüft Ihr Modell deterministisch gegen das vollständige Regelwerk **ADMBw 2026.11** (189 Element-Stereotype, 147 Konnektor-Stereotype, 108.464 Konnektorregeln & 295 Property-Regeln inkl. Richtungsprüfung) bzw. nativ gegen die **ArchiMate-3.2-Matrix** — bereinigt um ausgeblendete `StEKa`-Elemente und komplett ohne KI-Artefakte. Eindeutig ableitbare Regelverstöße lassen sich über die **Regelbasierte Reparatur-Vorschau** sicher korrigieren.
- **Sicher bearbeiten & Undo:** Im Reiter **✏️ Bearbeiten** legen Sie neue Elemente, Beziehungen oder Prüf-Befunde (`Issue`) an und machen Änderungen jederzeit über **`↩️ Undo`** rückgängig. Ihre Originaldatei wird **nie überschrieben** — beim Speichern entsteht immer eine neue `.qea`-Datei.

![ADMBw-2026.11-QS-Prüfung im Model-Viewer v2.0.0](images/model-viewer/08_qs_pruefung.png)

---

## Datenschutz & Technik auf einen Blick

- **Kein Server-Upload:** Alle `.qea`-, `.xmi`-, `.json`- und `.bpmn`-Dateien bleiben ausschließlich im Arbeitsspeicher Ihres lokalen Browsers.
- **Keine KI, keine externen Aufrufe:** Der Model-Viewer arbeitet zu 100 % offline, ohne API-Schlüssel und ohne externe Skripte oder Schriftarten.
- **SharePoint-kompatibel:** `Model-Viewer.aspx` beginnt direkt mit `<!DOCTYPE html>` (UTF-8 mit BOM) und enthält keine serverseitigen `<% … %>`-Anweisungen.
