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

## Die 5 Arbeitsbereiche im Überblick

Oben sehen Sie die schlanke Aktionsleiste (**Öffnen**, **📋 Analysefragen**, **⚡ QS-Prüfung** sowie **⤓ Export & Mehr ▾** — **Undo** und **💾 Änderungen** erscheinen erst, sobald Sie tatsächlich etwas ändern) und darunter die **← / → Zurück-Navigation** (`Alt + ←` / `Alt + →`) sowie genau **5 klare Reiter**:

| Reiter | Wofür Sie ihn im Alltag nutzen |
| :--- | :--- |
| **🧭 Erkunden** | Gewohnte Sparx-EA-Paketstruktur, Element-Steckbriefe, Beziehungen & **Auswahl-Chips (`＋ Merken`)** |
| **🖼️ Sichten** | Vereinter Sichten-Bereich mit 3 Unter-Reitern: **Im Modell vorhanden** · **Virtuell erzeugen (ADMBw)** · **BPMN-Prozesse** |
| **🎯 Abhängigkeiten** | 3 klare Modi: **Auswirkungsanalyse** (mit Live-Vorschlägen), **Verbindung A ↔ B (Pfad)** & **Top-Drehkreuze & Brücken** |
| **🕸️ Graph** | Interaktiver Graph für **Ihre gemerkte Auswahl** (inkl. Verbindungspfaden) oder das Gesamtmodell, **Drag & Drop** & **Doppelklick-Nachbarn** |
| **✏️ Bearbeiten** | Elemente, Beziehungen und Prüf-Befunde (`Issue`) sicher vormerken, per Undo korrigieren & als **neue** `.qea` speichern |

---

## 1. Paketstruktur, Mehrfach-Auswahl (`＋ Merken`) & Zurück-Navigation (`🧭 Erkunden`)

- **Paketbaum & Zurück-Verlauf (`← / →`):** Links navigieren Sie durch die bekannte Sparx-EA-Ordnerstruktur, rechts sehen Sie Unterpakete, Diagramme und Elemente. Mit **`←`** / **`→`** (oder `Alt + ←` / `Alt + →` bzw. Browser-Zurück) springen Sie jederzeit zur vorherigen Sicht oder zum vorigen Element zurück — ohne jemals neu zu laden.
- **Mehrfach-Auswahl mit persistenten Chips (`＋ Merken`):** Tippen Sie oben einen Namen oder Stereotyp ein — über **`＋ Merken`** im Treffer-Dropdown (oder **`📌 Begriff merken`**) bleiben beliebig viele ausgewählte Elemente als farbige Chips oben stehen, über alle Reiter hinweg.
  - Ein Klick auf **`🕸️ Im Graph (N)`** zeigt genau Ihre gemerkten Elemente gemeinsam im Graph — auf Wunsch inklusive der verbindenden Zwischenknoten (bis 3 Hops).
  - Ein Klick auf **`🎯 Abhängigkeiten`** startet bei 1 Element direkt die Auswirkungsanalyse und bei 2 Elementen direkt die Pfadsuche A ↔ B.
- **Automatischer StEKa-Filter (live umschaltbar):** Enthält Ihre `.qea` ein Paket **`StEKa`** (Standardelementekatalog), filtert der Model-Viewer automatisch:
  - **Sichtbar bleiben** alle `StEKa`-Elemente, die tatsächlich im Modell genutzt werden (direkte Beziehung zu einem Modellelement, Platzierung auf einem Modell-Diagramm oder Referenz als `Classifier`/`Parent`).
  - **Ausgeblendet werden** reine `StEKa`-Waisen sowie `StEKa`-Elemente, die ausschließlich untereinander innerhalb von `StEKa` verknüpft sind, aber keinen Bezug zum eigentlichen Modell haben.
  - Direkt in der Kopfzeile zeigt die kleine Klickbox `StEKa: X genutzt (Y ausgeblendet)` den Stand an — ein Klick schaltet bei Bedarf jederzeit um.

![Paketstruktur, Auswahl-Chips und Live-StEKa-Filter im Model-Viewer v2.0.0](images/model-viewer/02_erkunden.png)

---

## 2. Vereinter Sichten-Bereich: Modell-Sichten & Virtuelle ADMBw-Sichten (`🖼️ Sichten`)

Alle Sichten sitzen gebündelt im Reiter **`🖼️ Sichten`** mit drei klaren Unter-Reitern (**Im Modell vorhanden** · **Virtuell erzeugen (ADMBw)** · **BPMN-Prozesse**). In jeder geöffneten virtuellen Sicht steht oben zusätzlich eine **Schnellwechsel-Leiste** (`Alle 52 Sichten | C1 | C3 | S1 | L2 | P2 | R7 | A8 | BPMN`), sodass Sie ohne Umweg zwischen Sichten wechseln können.

- **Vertraute ADMBw-Farben:** Fähigkeiten in Limettengrün (`#C8D300`), Services in Rosé (`#CE8ABB`), Logik in Blau (`#66B2E4`), physische Ressourcen in Orange (`#EF7D00`), Anforderungen in Grau (`#C8C8C8`), Foundation in Gelb (`#FFD618`).
- **Karten per Drag & Drop entzerren:** Greifen Sie jede Karte mit der Maus und verschieben Sie sie frei — alle Verbindungspfeile wandern live mit. **`↺ Layout zurücksetzen`** stellt die Ausgangslage wieder her; **`⤓ SVG laden`** speichert die entzerrte Grafik.
- **QS-Hinweise direkt im Bild:** Isolierte Elemente (Waisen) sind rot gestrichelt markiert; fehlende Beschreibungen (`ohne Notes`, Leitfaden VÜ-MK01) werden direkt ausgewiesen.

![Virtuelle ADMBw-Sicht P2 im Model-Viewer v2.0.0](images/model-viewer/03_virtuelle_sichten.png)

---

## 3. BPMN-2.0-Swimlanes & Mapping auf `OperationalArchitecture`

Über den Unter-Reiter **`🔄 BPMN-Prozesse`** (oder den blauen **`BPMN`**-Schnellknopf) im Reiter **🖼️ Sichten** öffnen Sie die Prozess- und Swimlane-Ansicht:

- **Direkt aus der `.qea` oder per `.bpmn`-Upload:** Erkennt vorhandene ADMBw-Prozess-Pools, Lanes, Events, Gateways, `OperationalActivityAction`-Schritte sowie Kontroll-, Nachrichten- und Datenflüsse. Über **`📥 .bpmn laden`** öffnen Sie zusätzlich jede Standard-BPMN-2.0-Datei direkt im Browser.
- **Lanes auf `OperationalArchitecture` / `OperationalPerformer` mappen:** Über die **Lane-Mapping-Leiste** oberhalb des Diagramms ordnen Sie jede Lane per Dropdown direkt einer `«OperationalArchitecture»`, einem `«OperationalPerformer»` oder einer `«OperationalRole»` zu.
  - **`🔎`** öffnet sofort den Steckbrief der zugeordneten Architektur.
  - **`🎯 Impact`** springt direkt in deren Abhängigkeitsanalyse.
- **Entzerren & Export:** Alle Prozessschritte sind per Drag & Drop frei verschiebbar und als `.svg` exportierbar.

![BPMN 2.0 Swimlanes mit Lane-Mapping im Model-Viewer v2.0.0](images/model-viewer/04_bpmn_swimlanes.png)

---

## 4. 33 Standardisierte ADMBw-Analysefragen im Klartext (`📋 Analysefragen`)

Über **`📋 Analysefragen`** in der Kopfzeile öffnen Sie den kompakten Katalog mit **33 standardisierten ADMBw-Analysefragen** (filterbar nach Stakeholder, Schicht oder Trefferzahl). Ein Klick wertet die Frage sofort deterministisch am geladenen Modell aus und formuliert eine **menschenlesbare Kurzantwort im Klartext** (inkl. Fachbegriffen auf Deutsch, strukturierten Prozess-/Beziehungskarten und Lückenhinweisen) — direkt kopierbar (`📋 Kopieren`) oder als Markdown-Bericht (`⤓ Antwort (.md)`) speicherbar, komplett ohne KI.

![Klartext-Antwort auf eine ADMBw-Analysefrage im Model-Viewer v2.0.0](images/model-viewer/05_analysefragen.png)

---

## 5. Nachvollziehbare Abhängigkeiten & Top-Drehkreuze (`🎯 Abhängigkeiten`)

Der Reiter **`🎯 Abhängigkeiten`** bündelt drei klar getrennte Analysemodi:

- **Auswirkungsanalyse (1 Element):** Live-Vorschlagsliste zeigt beim Klick sofort die meistvernetzten Elemente und filtert beim Tippen nach Name, Alias, Stereotyp oder Paket. Ergebnis sind vollständige **Downstream-** und **Upstream-Beweisketten** (auch direkt aus der oberen Auswahl-Leiste übernehmbar).
- **Verbindung A ↔ B (Pfad):** Findet die kürzeste oder bis zu 5 alternative Verbindungsketten zwischen zwei Elementen und diagnostiziert getrennte Teilarchitekturen.
- **Top-Drehkreuze & Brücken:** Ermittelt transparent und ungedeckelt die kritischsten Fach-Elemente nach **direkten Verbindungen (Ein-/Ausgehend)**, **2-Hop-Reichweite** und **Modell-Brücken** — filterbar nach Architekturschicht und bereinigt um Meta-/View-Objekte. Über **„⤓ Bericht (.md)“** speichern Sie das Protokoll direkt als Markdown.

![Top-Drehkreuze und Abhängigkeitsanalyse im Model-Viewer v2.0.0](images/model-viewer/06_abhaengigkeiten.png)

---

## 6. Interaktiver Graph für Auswahl & Gesamtmodell (`🕸️ Graph` · `⤓ Export & Mehr ▾`)

- **Gezielte Element-Auswahl im Graph:** Merken Sie oben 2, 3 oder mehr Elemente über **`＋ Merken`** und klicken Sie auf **`🕸️ Im Graph (N)`** — der Model-Viewer zeigt genau diese Elemente gestochen scharf (ohne Schriftverzerrung) und blendet auf Wunsch automatisch die verbindenden Zwischenknoten (bis 3 Hops) ein.
- **Frei entzerren & Nachbarn aufklappen:** Einzelne Knoten lassen sich direkt mit der Maus verschieben; ein **Doppelklick** klappt direkte Nachbarn sofort auf. Im Menü **`⤓ Export & Mehr ▾`** finden Sie den **Mehrfach-Modus**, den **Modell-Diff** sowie Exporte nach **XMI 2.1**, **JSON** und **ArchiMate 3.2**.

![Interaktiver Auswahl-Graph im Model-Viewer v2.0.0](images/model-viewer/07_graph_export.png)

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
