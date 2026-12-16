# EAM Suite v2.0.0 (ohne KI) — Nutzerhandbuch für Einsteiger & Prüfer

> **100 % lokal · Keine Installation · Keine KI · Keine Datenübertragung**
>
> Die **EAM Suite v2.0.0** ist eine einzelne, eigenständige Browserdatei (`EAM-Suite.html` — sowie **`Model-Viewer.aspx`** als SharePoint-Fassung mit eigenem [Model-Viewer-Handbuch](MODEL-VIEWER-HANDBUCH.md)). Sie öffnen damit bestehende Sparx-EA-Architekturen (`.qea`, `.xmi`, `.json`, ArchiMate 3.2, `.bpmn`), blenden ungenutzte `StEKa`-Standardelemente automatisch aus, beantworten **33 standardisierte ADMBw-Analysefragen** per Klick, prüfen farbtreue ADMBw-Sichten & BPMN-Prozesse nach dem **ADMBw-2026.11-Regelwerk**, weisen Abhängigkeiten nach und speichern Änderungen sicher als **neue** `.qea`-Datei — vollständig lokal und bewusst **ohne jegliche KI-Funktionen oder KI-Artefakte**.

---

## Schnellstart in 30 Sekunden

1. **Datei öffnen:**
   - **Lokal auf dem Rechner:** Doppelklick auf `EAM-Suite.html` (öffnet sich direkt in Edge, Chrome oder Firefox).
   - **Im Browser (direkt online):** `https://mitchel85.github.io/EAM-Toolfamilie/eam-suite/`
   - **Im Intranet / SharePoint:** `Model-Viewer.aspx` in eine SharePoint-Dokumentbibliothek hochladen und per Klick direkt im Browser starten *(kein Server, kein Plug-in, kein `<%@ … %>`-Code-Behind erforderlich — UTF-8 mit BOM; eigenes Handbuch: `MODEL-VIEWER-HANDBUCH.pdf`)*.
2. **Architektur laden:** Klicken Sie auf **„📄 Eine Architektur laden“** (oder ziehen Sie Ihre `.qea`-Datei einfach per Drag & Drop in das Feld).
   - Mit **„🗂️ Mehrere verschmelzen“** laden Sie zwei oder mehr `.qea`-Dateien gleichzeitig in eine gemeinsame Landkarte.
3. **Dezente StEKa-Option:** Die Klickbox *„StEKa komplett laden“* bleibt im Normalfall **aus** — dann werden ungenutzte Katalogelemente sauber ausgeblendet und nur im Modell verwendete Standardelemente angezeigt.

![Startbildschirm der EAM Suite v2.0.0 (ohne KI)](images/eam-suite/01_start.png)

---

## Automatischer StEKa-Filter (Standardelemente sauber getrennt)

Viele Sparx-EA-Architekturen enthalten ein Paket **`StEKa`** (Standardelementekatalog) mit hunderten vorbefüllten Standardelementen, von denen nur ein kleiner Teil im eigentlichen Modell verwendet wird. Die EAM Suite filtert diese automatisch beim Laden:

- **Sichtbar bleiben** alle `StEKa`-Elemente, die tatsächlich **im Modell genutzt** werden — über eine direkte Beziehung zu einem Modellelement außerhalb von `StEKa`, eine Platzierung auf einem Modell-Diagramm oder eine Referenz als `Classifier` / `Parent`.
- **Automatisch ausgeblendet werden** sowohl reine `StEKa`-Waisen **als auch** `StEKa`-Elemente, die ausschließlich untereinander innerhalb von `StEKa` verbunden sind, aber keinen Bezug zum eigentlichen Modell haben.
- **Jederzeit umschaltbar:** Explorer, Suche, Analysefragen, Virtuelle Sichten, Abhängigkeitsanalyse, Graph und QS-Prüfung bleiben frei von Katalog-Ballast. Über die dezente Klickbox direkt in der Kopfzeile (`StEKa: X genutzt (Y ausgeblendet)`) schalten Sie jederzeit live auf den kompletten `StEKa`-Bestand um und wieder zurück. *(Öffnen Sie eine reine StEKa-Katalogdatei ohne Projektelemente, bleibt der Katalog automatisch vollständig sichtbar.)*

---

## Die 6 Bereiche im Überblick

Oben sehen Sie eine schlanke Aktionsleiste (**Öffnen**, **📋 Analysefragen**, **⚡ QS-Prüfung**, **Undo**, **Änderungen** sowie **⤓ Export & Mehr ▾** mit Mehrfach-Modus, Diff und Exporten) und darunter genau **6 klare Reiter**:

| Reiter | Wofür Sie ihn nutzen |
| :--- | :--- |
| **🧭 Erkunden** | Klassische Sparx-EA-Paketstruktur, Elemente, Steckbriefe & **iterative Mehrfach-Suche (`+`)** |
| **✨ Virtuelle Sichten** | Farbtreue ADMBw-Sichten (`C1`, `C3`, `S1`, `L2`, `P2`, `R7`, `A8`) & **BPMN-Swimlanes** direkt aus der Datenbasis — rein lesend, inkl. aufklappbarer 52-Viewpoint-Matrix |
| **🎯 Abhängigkeiten** | Deterministische Impact-Beweisketten (Upstream/Downstream), Top-Drehkreuze & Pfadsuche zwischen zwei Elementen |
| **🕸️ Graph** | Interaktiver Gesamtgraph mit **Drag & Drop zum Entzerren**, **Doppelklick zum Nachbarn-Aufklappen**, Zoom & Mehrfach-Suche |
| **🖼️ Modell-Sichten** | Alle bereits im Modell vorhandenen Sparx-EA-Diagramme |
| **✏️ Bearbeiten** | Elemente/Beziehungen anlegen oder ändern, Befunde (`Issue`) erfassen, optional Standardelemente mit Original-GUID übernehmen & als neue `.qea` speichern |

---

## 1. Paketstruktur, Mehrfach-Suche (`+`) & Live-StEKa-Steuerung (`🧭 Erkunden`)

Links sehen Sie den gewohnten Paketbaum Ihres Modells (bereinigt um ungenutzte `StEKa`-Pakete), rechts alle enthaltenen Unterpakete, Diagramme und Elemente. Über die Suchleiste oben (inklusive **`+`** für kombinierte Mehrfach-Suchen) finden Sie sofort jedes Element, Paket oder Diagramm — ein Klick öffnet den vollständigen **Steckbrief** inklusive aller ein- und ausgehenden Beziehungen.

![Paketstruktur, Mehrfach-Suche und Live-StEKa-Steuerung in der EAM Suite v2.0.0](images/eam-suite/02_erkunden.png)

---

## 2. Virtuelle ADMBw-Sichten in Leitfaden-Farben (`✨ Virtuelle Sichten`)

Sie müssen nicht suchen, ob ein bestimmtes Diagramm im Modell bereits gezeichnet wurde: Ganz oben stehen die farbigen Schnellknöpfe (**`C1`**, **`C3`**, **`S1`**, **`L2`**, **`P2`**, **`R7`**, **`A8`**, **`BPMN`**) und ein einfaches Stichwortfeld (z. B. *„C3 ohne Waisen“* oder *„P2“*). Darunter lässt sich bei Bedarf die vollständige 52-Viewpoint-Referenz-Matrix auf- und zuklappen.

- **Vertraute ADMBw-Farben:** Fähigkeiten in Limettengrün (`#C8D300`), Services in Rosé (`#CE8ABB`), Logik in Blau (`#66B2E4`), physische Ressourcen in Orange (`#EF7D00`), Anforderungen in Grau (`#C8C8C8`), Foundation in Gelb (`#FFD618`).
- **QS-Hinweise direkt im Bild:** Isolierte Elemente (Waisen) sind rot gestrichelt markiert; fehlende Beschreibungen (`ohne Notes`, Leitfaden VÜ-MK01) werden direkt ausgewiesen.
- **Elemente verschieben zum Entzerren:** Jede Karte lässt sich mit der Maus greifen und frei verschieben — alle Pfeile wandern live mit. Mit **`↺ Layout zurücksetzen`** kehren Sie jederzeit zur Ausgangsanordnung zurück, und **`⤓ SVG laden`** speichert Ihr entzerrtes Schaubild als Vektorgrafik.

![Virtuelle ADMBw-Sicht P2 in offiziellen Leitfaden-Farben](images/eam-suite/03_virtuelle_sichten.png)

---

## 3. BPMN-2.0-Swimlanes & Lane-Mapping auf `OperationalArchitecture`

Über den blauen **`BPMN`**-Knopf (im Reiter **✨ Virtuelle Sichten** oder über Eingabe von *„BPMN“* im Stichwortfeld) öffnen Sie die Prozess- und Swimlane-Ansicht:

- **Direkt aus der `.qea`:** Erkennt vorhandene ADMBw-Business-Process-Pools, Lanes, Events (`StartEvent`, `IntermediateEvent`, `EndEvent`), Gateways, `OperationalActivityAction`-Schritte sowie Kontroll-, Nachrichten- und Datenflüsse.
- **Externe `.bpmn`-Dateien laden:** Über **`📥 .bpmn laden`** können Sie jede beliebige Standard-BPMN-2.0-Datei direkt im Browser anzeigen.
- **Einzelne Lanes auf eine `OperationalArchitecture` mappen:** Über die **Lane-Mapping-Leiste** oberhalb des Diagramms ordnen Sie jede Lane per Dropdown direkt einer **`«OperationalArchitecture»`**, einem `«OperationalPerformer»` oder einer `«OperationalRole»` zu. Per Klick auf **`🔎`** öffnen Sie den Steckbrief — und per Klick auf **`🎯 Impact`** springen Sie direkt in deren Abhängigkeitsanalyse.
- **Entzerren & Export:** Auch alle BPMN-Prozessschritte sind per Drag & Drop frei verschiebbar und als `.svg` exportierbar.

![BPMN 2.0 Swimlanes mit Lane-Mapping auf OperationalArchitecture](images/eam-suite/04_bpmn_swimlanes.png)

---

## 4. 33 Standardisierte ADMBw-Analysefragen (`📋 Analysefragen`)

Neu in **v2.0.0**: Über **`📋 Analysefragen`** in der Kopfzeile greifen Sie auf **33 vorgefertigte, standardisierte ADMBw-Analysefragen** zu. Ein Klick beantwortet die ausgewählte Frage sofort direkt aus der geladenen Datenbasis — komplett deterministisch und ohne KI.

![33 standardisierte ADMBw-Analysefragen in der EAM Suite v2.0.0](images/eam-suite/07_analysefragen.png)

---

## 5. Nachvollziehbare Abhängigkeiten (`🎯 Abhängigkeiten`)

- **Impact analysieren:** Tippen Sie einen Elementnamen ein und klicken Sie auf **„🎯 Impact analysieren“**. Die Suite berechnet rein deterministisch alle **Upstream-** und **Downstream-Beweisketten** inklusive Beziehungstyp und Herkunftsmodell.
- **Top-Drehkreuze & Pfadsuche:** Mit **„📊 Top-Drehkreuze & Brücken“** erkennen Sie sofort die kritischsten Knoten Ihrer Architektur samt zugehörigem Paket; direkt darunter finden Sie die kürzeste Verbindungskette zwischen zwei beliebigen Elementen.
- **Bericht exportieren:** Mit **„⤓ Bericht (.md)“** speichern Sie alle Beweisketten direkt als prüfbares Markdown-Protokoll.

![Deterministische Abhängigkeitsanalyse mit Beweisketten](images/eam-suite/05_abhaengigkeiten.png)

---

## 6. Interaktiver Gesamtgraph & Export (`🕸️ Graph` · `⤓ Export & Mehr ▾`)

- **Graph frei entzerren & Nachbarn aufklappen:** Im Reiter **🕸️ Graph** lassen sich einzelne Knoten direkt mit der Maus greifen und verschieben; Kanten und Beschriftungen folgen live. Ein **Doppelklick auf einen Knoten** klappt dessen direkte Nachbarn sofort auf.
- **Export, Diff & Mehrfach-Modus:** Im Menü **`⤓ Export & Mehr ▾`** finden Sie den **Mehrfach-Modus**, den **Modell-Diff** (Vergleich zweier Stände) sowie den Export als **XMI 2.1**, **JSON** und **ArchiMate 3.2**.

![Interaktiver Graph und Export-Menü der EAM Suite v2.0.0](images/eam-suite/06_graph_export.png)

---

## 7. ADMBw-2026.11-QS-Prüfung & sicheres Bearbeiten (`⚡ QS-Prüfung` · `✏️ Bearbeiten`)

- **Vollständige, KI-freie QS-Prüfung (`⚡ QS-Prüfung`):** Prüft seit **v2.0.0** gegen das vollständige Regelwerk **ADMBw 2026.11** (189 Element-, 147 Konnektor-Stereotype, 108.464 Konnektorregeln & 295 Property-Regeln inkl. Richtungsprüfung) bzw. nativ gegen die **ArchiMate-3.2-Matrix**, bereinigt um ungenutzte `StEKa`-Elemente und frei von KI-Artefakten — inklusive **regelbasiertem Auto-Repair ohne KI**.
- **Sicher bearbeiten & Undo:** Im Reiter **✏️ Bearbeiten** legen Sie neue Elemente, Beziehungen oder Prüf-Befunde (`Issue`) an und machen Änderungen jederzeit über **`↩️ Undo`** rückgängig. Ihre Originaldatei wird **nie überschrieben** — beim Speichern entsteht immer eine neue `.qea`.

![Regelbasierte ADMBw-2026.11-QS-Prüfung ohne KI-Ballast](images/eam-suite/08_qs_pruefung.png)

---

## Hinweise zur SharePoint-Version (`Model-Viewer.aspx`)

- **Warum `.aspx`?** Viele SharePoint-Umgebungen laden `.html`-Dateien nur zum Download herunter, öffnen `.aspx`-Dateien hingegen direkt im Browser.
- **Technisch sauber:** `Model-Viewer.aspx` ist technisch identisch mit `EAM-Suite.html` (tritt im Browser unter dem Namen **Model-Viewer** auf), beginnt direkt mit `<!DOCTYPE html>` (UTF-8 mit BOM) und enthält keinerlei serverseitige `<% … %>`-Skripte.
- **Datenschutz:** Auch beim Start über SharePoint läuft die gesamte Verarbeitung **ausschließlich lokal im Browser** des Nutzers — geöffnete `.qea`-Modelle werden niemals an einen Server gesendet.
- **Eigenes Handbuch für SharePoint-Nutzer:** [MODEL-VIEWER-HANDBUCH.md](MODEL-VIEWER-HANDBUCH.md) · [MODEL-VIEWER-HANDBUCH.pdf](MODEL-VIEWER-HANDBUCH.pdf)
