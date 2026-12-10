"""virtual_views.py -- Virtuelle ADMBw-/NAFv4-Sichten on-demand (rein lesend, stdlib-only).

Erzeugt aus einer reinen Modell-Datenbasis (`.qea`, `.xmi`, `.json` oder IR)
auf Knopfdruck oder per Spracheingabe eine fachgerecht gelayoutete
ADMBw-Viewpoint-Ansicht (z. B. C1, C3, L2, P2, S1, R7, A8) -- **ohne** das
zugrundeliegende Modell zu veraendern.

Zweck fuer QS & Analyse:
- Trennt Datenhaltung (sichtenlos baubare Datenbasis) von Darstellung.
- Klassische Sparx-EA-Pruefer sehen auf Knopfdruck genau ihre gewohnte Sicht
  (z. B. C3 Faehigkeitsabhaengigkeiten oder P2 Ressourcenstruktur) inklusive
  QS-Overlay (Waisen, fehlende Quellbelege, MDG-Beziehungen, Herkunft source_ref).
"""

from __future__ import annotations

import html
import json
import re
import sqlite3
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Mapping, Sequence

# Offizielle NAFv4-/ADMBw-Perspektivfarben (Hintergrund, Rahmen, Akzent)
PERSPECTIVE_COLORS: dict[str, tuple[str, str, str]] = {
    "Concepts": ("#fef3c7", "#d97706", "#92400e"),
    "Logical Specifications": ("#e0f2fe", "#0284c7", "#075985"),
    "Service Specifications": ("#ede9fe", "#7c3aed", "#5b21b6"),
    "Physical Resource Specifications": ("#d1fae5", "#059669", "#065f46"),
    "Requirements": ("#ffe4e6", "#e11d48", "#9f1239"),
    "Architecture Foundation": ("#f1f5f9", "#475569", "#1e293b"),
}

# Kern-Definitionen der wichtigsten ADMBw-Viewpoints (plus Fallback fuer alle 52 Codes)
VIEWPOINT_SPECS: dict[str, dict[str, Any]] = {
    "C1": {
        "title": "Capability Taxonomy (Faehigkeitentaxonomie)",
        "perspective": "Concepts",
        "layout": "tree",
        "elements": ("Capability", "WholeLifeEnterprise", "EnterprisePhase", "ActualEnterprisePhase"),
        "connectors": ("CapabilityGeneralization", "Specializes", "Generalization", "Aggregation", "Composition"),
        "keywords": ("faehigkeitentaxonomie", "fähigkeiten", "faehigkeiten", "taxonomy", "taxonomie"),
    },
    "C2": {
        "title": "Enterprise Vision (Unternehmensvision & Kontext)",
        "perspective": "Concepts",
        "layout": "columns",
        "elements": ("EnterpriseVision", "WholeLifeEnterprise", "Capability", "CapabilityConfiguration", "StrategicConstraint"),
        "connectors": ("Exhibits", "MapsToCapability", "Achieves", "CapabilityDependency"),
        "keywords": ("vision", "kontext", "strategic"),
    },
    "C3": {
        "title": "Capability Dependencies (Faehigkeitsabhaengigkeiten)",
        "perspective": "Concepts",
        "layout": "flow",
        "elements": ("Capability", "CapabilityConfiguration", "System", "ServiceSpecification"),
        "core_elements": ("Capability",),
        "connectors": ("CapabilityDependency", "CapabilityGeneralization", "Exhibits", "MapsToCapability", "ServiceProvision"),
        "keywords": ("faehigkeitsabhaengigkeiten", "fähigkeitsabhängigkeiten", "abhaengigkeit", "abhängigkeit"),
    },
    "C8": {
        "title": "Capability Effects & Constraints (Strategische Vorgaben)",
        "perspective": "Concepts",
        "layout": "flow",
        "elements": ("Capability", "StrategicConstraint", "FunctionalRequirement", "NonfunctionalRequirement"),
        "connectors": ("Satisfy", "CapabilityDependency", "RealiseRequirement"),
        "keywords": ("strategische vorgaben", "effects"),
    },
    "L1": {
        "title": "Node Types (Logische Akteure & Rollen)",
        "perspective": "Logical Specifications",
        "layout": "tree",
        "elements": ("OperationalPerformer", "OperationalArchitecture", "OperationalRole", "Organization"),
        "connectors": ("Generalization", "Aggregation", "IsCapableToPerform"),
        "keywords": ("akteure", "rollen", "performer"),
    },
    "L2": {
        "title": "Logical Scenario (Logische Struktur & Informationsfluesse)",
        "perspective": "Logical Specifications",
        "layout": "flow",
        "elements": ("OperationalPerformer", "OperationalArchitecture", "OperationalActivity", "InformationElement", "ServiceSpecification"),
        "core_elements": ("OperationalPerformer", "OperationalActivity", "InformationElement"),
        "connectors": ("OperationalExchange", "IsCapableToPerform", "ActsUpon", "Consumes", "Control"),
        "keywords": ("logische struktur", "operativ", "informationsfluss", "szenario"),
    },
    "L4": {
        "title": "Logical Activities (Prozesse & Aktivitaeten)",
        "perspective": "Logical Specifications",
        "layout": "flow",
        "elements": ("OperationalActivity", "OperationalPerformer", "InformationElement", "OperationalConstraint"),
        "core_elements": ("OperationalActivity",),
        "connectors": ("IsCapableToPerform", "ActsUpon", "Control", "OperationalExchange", "Satisfy"),
        "keywords": ("aktivitaeten", "aktivitäten", "prozesse"),
    },
    "L7": {
        "title": "Logical Data Model (Informationsobjekte)",
        "perspective": "Logical Specifications",
        "layout": "columns",
        "elements": ("InformationElement", "DataElement", "OperationalActivity"),
        "connectors": ("ActsUpon", "OperationalExchange", "Association", "Aggregation"),
        "keywords": ("datenmodell", "informationsobjekt", "lagebild"),
    },
    "P1": {
        "title": "Resource Types (System- & Ressourcentaxonomie)",
        "perspective": "Physical Resource Specifications",
        "layout": "tree",
        "elements": ("System", "ResourceArtifact", "Software", "Hardware", "CapabilityConfiguration", "Organization"),
        "connectors": ("Generalization", "Aggregation", "Composition", "HostedOn"),
        "keywords": ("systemtaxonomie", "ressourcen", "systeme"),
    },
    "P2": {
        "title": "Resource Structure & Connectivity (Systemstruktur & Schnittstellen)",
        "perspective": "Physical Resource Specifications",
        "layout": "flow",
        "elements": ("CapabilityConfiguration", "System", "ResourceArtifact", "Software", "Hardware", "ServiceSpecification", "Capability"),
        "core_elements": ("CapabilityConfiguration", "System", "ResourceArtifact", "Software", "Hardware"),
        "connectors": ("ResourceExchange", "ResourceDependency", "HostedOn", "Control", "ServiceProvision", "Exhibits", "Implements", "ResourceToServiceDependency"),
        "keywords": ("systemstruktur", "schnittstellen", "physisch", "konnektivitaet", "konnektivität"),
    },
    "P4": {
        "title": "Resource Functions (Systemfunktionen)",
        "perspective": "Physical Resource Specifications",
        "layout": "flow",
        "elements": ("Function", "System", "Software", "ResourceArtifact", "OperationalActivity"),
        "connectors": ("Implements", "Control", "ResourceExchange"),
        "keywords": ("funktionen", "systemfunktionen"),
    },
    "P7": {
        "title": "Physical Data Model (Physische Daten)",
        "perspective": "Physical Resource Specifications",
        "layout": "columns",
        "elements": ("DataElement", "InformationElement", "System", "Software"),
        "connectors": ("ResourceExchange", "Implements", "Association"),
        "keywords": ("physische daten",),
    },
    "P8": {
        "title": "Resource Constraints (Technische Vorgaben)",
        "perspective": "Physical Resource Specifications",
        "layout": "flow",
        "elements": ("ResourceConstraint", "System", "ResourceArtifact", "Software", "Standard", "Protocol"),
        "connectors": ("Satisfy", "ConformsTo", "ResourceDependency"),
        "keywords": ("technische vorgaben", "constraints"),
    },
    "S1": {
        "title": "Service Taxonomy & Provision (Dienste & Bereitstellung)",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceSpecification", "System", "ResourceArtifact", "Software", "OperationalActivity", "Capability"),
        "core_elements": ("ServiceSpecification",),
        "connectors": ("ServiceProvision", "ServiceDependency", "ServiceGeneralization", "Consumes", "Exhibits", "ResourceToServiceDependency"),
        "keywords": ("dienste", "services", "dienstbereitstellung"),
    },
    "S2": {
        "title": "Service Structure & Dependencies (Dienstabhaengigkeiten)",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceSpecification", "System", "OperationalActivity", "Protocol", "Standard"),
        "core_elements": ("ServiceSpecification",),
        "connectors": ("ServiceDependency", "ServiceProvision", "Consumes", "ConformsTo"),
        "keywords": ("dienstabhaengigkeiten", "dienstabhängigkeiten"),
    },
    "R2": {
        "title": "Requirements Taxonomy (Anforderungshierarchie)",
        "perspective": "Requirements",
        "layout": "tree",
        "elements": ("FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Requirement"),
        "connectors": ("DerivedFrom", "Refine", "Generalization", "Aggregation"),
        "keywords": ("anforderungshierarchie",),
    },
    "R7": {
        "title": "Requirements Realisation (Anforderungsabdeckung)",
        "perspective": "Requirements",
        "layout": "flow",
        "elements": ("FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Requirement", "System", "ServiceSpecification", "Capability", "OperationalActivity", "ResourceArtifact"),
        "core_elements": ("FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Requirement"),
        "connectors": ("RealiseRequirement", "Satisfy", "DerivedFrom", "Verify"),
        "keywords": ("anforderungen", "anforderungsabdeckung", "requirements"),
    },
    "A2": {
        "title": "Architecture Products & References (Architekturprodukte)",
        "perspective": "Architecture Foundation",
        "layout": "columns",
        "elements": ("ArchitecturalDescription", "Viewpoint", "View", "Concern", "DocumentReference", "SMEReference"),
        "connectors": ("ConformsTo", "Association", "Dependency"),
        "keywords": ("architekturprodukte", "referenzen"),
    },
    "A8": {
        "title": "Standards & Protocols (Standards-Konformitaet)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("Standard", "Protocol", "System", "ServiceSpecification", "ResourceArtifact", "Software"),
        "core_elements": ("Standard", "Protocol"),
        "connectors": ("ConformsTo", "ResourceDependency", "ServiceDependency"),
        "keywords": ("standards", "protokolle", "konformitaet", "konformität"),
    },
}

_PERSP_BY_LETTER: dict[str, str] = {
    "A": "Architecture Foundation",
    "C": "Concepts",
    "L": "Logical Specifications",
    "S": "Service Specifications",
    "P": "Physical Resource Specifications",
    "R": "Requirements",
}

_STEREO_PERSP: tuple[tuple[str, str], ...] = (
    ("Capability", "Concepts"),
    ("Enterprise", "Concepts"),
    ("WholeLife", "Concepts"),
    ("Strategic", "Concepts"),
    ("Operational", "Logical Specifications"),
    ("Information", "Logical Specifications"),
    ("Service", "Service Specifications"),
    ("Resource", "Physical Resource Specifications"),
    ("System", "Physical Resource Specifications"),
    ("Software", "Physical Resource Specifications"),
    ("Hardware", "Physical Resource Specifications"),
    ("Organization", "Physical Resource Specifications"),
    ("Function", "Physical Resource Specifications"),
    ("DataElement", "Physical Resource Specifications"),
    ("Requirement", "Requirements"),
    ("FunctionalRequirement", "Requirements"),
    ("NonfunctionalRequirement", "Requirements"),
    ("NonFunctionalRequirement", "Requirements"),
    ("BWRequirement", "Requirements"),
)


def perspective_for_stereotype(stereotype: str) -> str:
    s = str(stereotype or "").strip()
    for prefix, persp in _STEREO_PERSP:
        if s.startswith(prefix):
            return persp
    return "Architecture Foundation"


def list_viewpoints() -> list[dict[str, str]]:
    """Liefert alle unterstuetzten ADMBw-Viewpoints sortiert fuer UI-Auswahl."""
    order = ("C1", "C2", "C3", "C8", "L1", "L2", "L4", "L7", "P1", "P2", "P4", "P7", "P8", "S1", "S2", "R2", "R7", "A2", "A8")
    out: list[dict[str, str]] = []
    for code in order:
        spec = VIEWPOINT_SPECS[code]
        out.append({
            "code": code,
            "title": spec["title"],
            "perspective": spec["perspective"],
            "layout": spec["layout"],
        })
    return out


def parse_view_request(text: str) -> dict[str, Any]:
    """Interpretiert eine natuerliche deutsche Anfrage wie 'Zeig mir C3 rund um MASC'."""
    raw = str(text or "").strip()
    low = raw.casefold()
    vp = ""
    # 1. Expliziter ADMBw-Viewpoint-Code (z.B. C3, P2, L2, S1, R7, A8, Cr, Rr)
    m = re.search(r"\b([ACLPSSRaclpstr](?:r|\d))\b", raw)
    if m:
        cand = m.group(1)
        code = cand[0].upper() + cand[1:].lower()
        if code in VIEWPOINT_SPECS or code[0] in _PERSP_BY_LETTER:
            vp = code
    # 2. Fachbegriffs-Erkennung
    if not vp:
        for code, spec in VIEWPOINT_SPECS.items():
            for kw in spec.get("keywords", ()):
                if kw in low:
                    vp = code
                    break
            if vp:
                break
    if not vp:
        vp = "C3"

    # 3. Optionaler Fokus ("rund um X", "fuer X", "zu X", "fokus X")
    focus = ""
    fm = re.search(
        r"(?:rund\s+um|f(?:ue|ü)r|fokus(?:\s+auf)?|zu|um)\s+[\"„']?([A-Za-z0-9ÄÖÜäöüß._ -]{2,50})",
        raw,
        re.IGNORECASE,
    )
    if fm:
        focus = re.sub(r"\b(mit|ohne|inklusive|inkl\.?|waisen|anzeigen|zeigen)\b.*$", "", fm.group(1), flags=re.I).strip(" .,;:!?\"'")

    include_orphans = True
    if re.search(r"\bohne\s+waisen\b", low):
        include_orphans = False

    return {
        "vp": vp,
        "focus": focus,
        "include_orphans": include_orphans,
        "raw": raw,
    }


def _load_model_graph(source: str | Path | Mapping[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Liest Elemente (inkl. Tags/source_ref) und Beziehungen rein lesend aus .qea, .json oder IR."""
    if isinstance(source, Mapping):
        els = []
        by_key: dict[str, str] = {}
        for idx, e in enumerate(source.get("elements") or (), start=1):
            if not isinstance(e, Mapping):
                continue
            name = str(e.get("name") or "").strip()
            pkg = str(e.get("package") or "").strip()
            if "Modellelementekatalog" in pkg:
                continue
            eid = str(e.get("guid") or e.get("id") or f"el-{idx}")
            tags = e.get("tags") or {}
            src_ref = str(e.get("source_ref") or (tags.get("source_ref") if isinstance(tags, Mapping) else "") or "")
            els.append({
                "id": eid,
                "guid": str(e.get("guid") or "").strip(),
                "name": name,
                "stereotype": str(e.get("stereotype") or "").strip(),
                "ea_type": str(e.get("ea_type") or "Class"),
                "package": pkg,
                "notes": str(e.get("notes") or "").strip(),
                "source_ref": src_ref,
            })
            by_key[eid] = eid
            if e.get("id"):
                by_key[str(e["id"])] = eid
            by_key[f"{pkg}::{name}"] = eid
            by_key.setdefault(name, eid)
        conns = []
        for idx, c in enumerate(source.get("connectors") or (), start=1):
            if not isinstance(c, Mapping):
                continue
            s_raw = str(c.get("source") or "")
            t_raw = str(c.get("target") or "")
            sid = by_key.get(s_raw) or by_key.get(s_raw.split("::")[-1])
            tid = by_key.get(t_raw) or by_key.get(t_raw.split("::")[-1])
            if sid and tid:
                conns.append({
                    "id": str(c.get("guid") or f"cn-{idx}"),
                    "source": sid,
                    "target": tid,
                    "stereotype": str(c.get("stereotype") or c.get("ea_type") or "Dependency").strip(),
                    "name": str(c.get("name") or "").strip(),
                    "notes": str(c.get("notes") or "").strip(),
                })
        return els, conns

    path = Path(source)
    if path.suffix.lower() == ".json":
        return _load_model_graph(json.loads(path.read_text(encoding="utf-8")))

    if path.suffix.lower() == ".qea":
        con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        try:
            pkgs = {r[0]: (str(r[1] or ""), r[2]) for r in con.execute("SELECT Package_ID, Name, Parent_ID FROM t_package")}
            def _pkg_path(pid: int | None) -> str:
                parts: list[str] = []
                seen: set[int] = set()
                cur = pid
                while cur and cur in pkgs and cur not in seen:
                    seen.add(cur)
                    n, par = pkgs[cur]
                    parts.append(n)
                    cur = par
                return "/".join(reversed(parts))

            tags_by_oid: dict[int, dict[str, str]] = defaultdict(dict)
            try:
                for oid, prop, val in con.execute("SELECT Object_ID, Property, Value FROM t_objectproperties"):
                    if oid is not None and prop:
                        tags_by_oid[int(oid)][str(prop)] = str(val or "")
            except sqlite3.Error:
                pass

            els = []
            for oid, otype, name, stereo, pid, note, guid in con.execute(
                "SELECT Object_ID, Object_Type, Name, Stereotype, Package_ID, Note, ea_guid "
                "FROM t_object WHERE Object_Type NOT IN ('Package', 'Note', 'Text', 'Boundary')"
            ):
                pkg_p = _pkg_path(pid)
                # Modellelementekatalog-Definitionen fuer Fachsichten ausblenden (keine Projektinstanzen)
                if "Modellelementekatalog" in pkg_p:
                    continue
                tmap = tags_by_oid.get(int(oid), {})
                els.append({
                    "id": str(oid),
                    "guid": str(guid or ""),
                    "name": str(name or "").strip(),
                    "stereotype": str(stereo or "").strip(),
                    "ea_type": str(otype or "Class"),
                    "package": pkg_p,
                    "notes": str(note or "").strip(),
                    "source_ref": tmap.get("source_ref", ""),
                })
            valid_ids = {e["id"] for e in els}
            conns = []
            for cid, sid, tid, stereo, ctype, cname, notes in con.execute(
                "SELECT Connector_ID, Start_Object_ID, End_Object_ID, Stereotype, Connector_Type, Name, Notes FROM t_connector"
            ):
                s_id, t_id = str(sid), str(tid)
                if s_id in valid_ids and t_id in valid_ids and s_id != t_id:
                    conns.append({
                        "id": str(cid),
                        "source": s_id,
                        "target": t_id,
                        "stereotype": str(stereo or ctype or "Dependency").strip(),
                        "name": str(cname or "").strip(),
                        "notes": str(notes or "").strip(),
                    })
            return els, conns
        finally:
            con.close()

    # Fallback fuer .xmi / .xml ueber vorhandene Reader
    import qea_reader  # lokal, kein Zyklus
    ir = qea_reader.read_any(path) if hasattr(qea_reader, "read_any") else qea_reader.read_qea(path)
    return _load_model_graph(ir)


def _layout_nodes(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    mode: str,
) -> tuple[int, int]:
    """Berechnet saubere, ueberlappungsfreie Koordinaten je nach Viewpoint-Layouttyp."""
    card_w, card_h = 236, 78
    gap_x, gap_y = 74, 34
    pad_x, pad_y = 48, 86

    if not nodes:
        return 960, 420

    node_by_id = {n["id"]: n for n in nodes}

    if mode in ("flow", "tree"):
        # Topologische Schichtung (Kahn-Algorithmus mit zyklenfestem Fallback)
        adj: dict[str, list[str]] = defaultdict(list)
        indeg: dict[str, int] = {n["id"]: 0 for n in nodes}
        for e in edges:
            s, t = e["source"], e["target"]
            if s in node_by_id and t in node_by_id and s != t:
                adj[s].append(t)
                indeg[t] += 1

        layer: dict[str, int] = {}
        q: deque[str] = deque(sorted(nid for nid, d in indeg.items() if d == 0))
        for nid in q:
            layer[nid] = 0
        while q:
            u = q.popleft()
            for v in sorted(adj.get(u, ())):
                cand = layer[u] + 1
                if cand > layer.get(v, -1) and cand <= 8:
                    layer[v] = cand
                indeg[v] -= 1
                if indeg[v] == 0:
                    q.append(v)
        # Restknoten (Zyklen oder isolierte) sauber nach Stereotyp einordnen
        for n in nodes:
            if n["id"] not in layer:
                layer[n["id"]] = 0

        # Kompakte Spaltennummerierung
        by_layer: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for n in sorted(nodes, key=lambda x: (layer[x["id"]], x["stereotype"], x["name"].casefold())):
            by_layer[layer[n["id"]]].append(n)
        ordered_layers = sorted(by_layer.keys())

        if mode == "tree":
            max_row_w = 0
            for r_idx, lnum in enumerate(ordered_layers):
                row_nodes = by_layer[lnum]
                # Umbruch bei mehr als 6 Knoten in einer Ebene
                chunks = [row_nodes[i : i + 6] for i in range(0, len(row_nodes), 6)]
                y_base = pad_y + r_idx * (card_h + gap_y + 24)
                for c_idx, chunk in enumerate(chunks):
                    for col, n in enumerate(chunk):
                        n["x"] = pad_x + col * (card_w + 36)
                        n["y"] = y_base + c_idx * (card_h + 24)
                        n["w"], n["h"] = card_w, card_h
                        max_row_w = max(max_row_w, n["x"] + card_w + pad_x)
            max_y = max(n["y"] + card_h + 56 for n in nodes)
            return max(980, max_row_w), max(460, max_y)

        # mode == "flow" (links -> rechts: verbundene Ketten oben, isolierte Knoten als kompaktes 4-Spalten-Raster darunter)
        connected_ids = {e["source"] for e in edges if e["source"] in node_by_id and e["target"] in node_by_id} | {
            e["target"] for e in edges if e["source"] in node_by_id and e["target"] in node_by_id
        }
        conn_layers: dict[int, list[dict[str, Any]]] = defaultdict(list)
        iso_nodes: list[dict[str, Any]] = []
        for lnum in ordered_layers:
            for n in by_layer[lnum]:
                if n["id"] in connected_ids:
                    conn_layers[lnum].append(n)
                else:
                    iso_nodes.append(n)

        max_x, max_y = 1120, 460
        conn_bottom = pad_y
        for col_idx, lnum in enumerate(sorted(conn_layers.keys())):
            for row_idx, n in enumerate(conn_layers[lnum]):
                n["x"] = pad_x + col_idx * (card_w + gap_x)
                n["y"] = pad_y + row_idx * (card_h + gap_y)
                n["w"], n["h"] = card_w, card_h
                max_x = max(max_x, n["x"] + card_w + pad_x)
                conn_bottom = max(conn_bottom, n["y"] + card_h + 44)
        if iso_nodes:
            iso_start_y = conn_bottom + (20 if conn_layers else 0)
            iso_cols = 4
            for i_idx, n in enumerate(iso_nodes):
                c = i_idx % iso_cols
                r = i_idx // iso_cols
                n["x"] = pad_x + c * (card_w + 28)
                n["y"] = iso_start_y + r * (card_h + 24)
                n["w"], n["h"] = card_w, card_h
                max_x = max(max_x, n["x"] + card_w + pad_x)
                max_y = max(max_y, n["y"] + card_h + 56)
        max_y = max(max_y, conn_bottom + 32)
        return max_x, max_y

    # mode == "columns" (nach Stereotyp gruppiert)
    by_stereo: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for n in sorted(nodes, key=lambda x: (x["stereotype"], x["name"].casefold())):
        by_stereo[n["stereotype"] or "Sonstige"].append(n)
    max_x, max_y = 980, 480
    for col_idx, stereo in enumerate(sorted(by_stereo)):
        for row_idx, n in enumerate(by_stereo[stereo]):
            n["x"] = pad_x + col_idx * (card_w + 48)
            n["y"] = pad_y + row_idx * (card_h + 28)
            n["w"], n["h"] = card_w, card_h
            max_x = max(max_x, n["x"] + card_w + pad_x)
            max_y = max(max_y, n["y"] + card_h + 56)
    return max_x, max_y


def project_virtual_view(
    source: str | Path | Mapping[str, Any],
    viewpoint: str,
    *,
    focus: str = "",
    include_orphans: bool = True,
    max_nodes: int = 45,
) -> dict[str, Any]:
    """Projiziert eine virtuelle ADMBw-Sicht rein lesend aus der Modell-Datenbasis."""
    code = str(viewpoint or "C3").strip()
    if len(code) >= 2:
        code = code[0].upper() + code[1:].lower()
    spec = VIEWPOINT_SPECS.get(code)
    if spec is None:
        persp = _PERSP_BY_LETTER.get(code[:1].upper(), "Concepts")
        spec = {
            "title": f"{code} ({persp})",
            "perspective": persp,
            "layout": "flow",
            "elements": (),
            "connectors": (),
        }

    all_els, all_conns = _load_model_graph(source)
    el_by_id = {e["id"]: e for e in all_els}

    # Globale Vernetzung (fuer Waisen-Erkennung)
    globally_connected: set[str] = set()
    for c in all_conns:
        globally_connected.add(c["source"])
        globally_connected.add(c["target"])

    allowed_els = set(spec.get("elements") or ())
    core_els = set(spec.get("core_elements") or allowed_els)
    allowed_conns = set(spec.get("connectors") or ())

    # 1. Kandidaten-Elemente fuer den Viewpoint
    if allowed_els:
        core_ids = {e["id"] for e in all_els if e["stereotype"] in core_els}
        if not core_ids:
            core_ids = {e["id"] for e in all_els if e["stereotype"] in allowed_els}
    else:
        target_persp = spec["perspective"]
        core_ids = {e["id"] for e in all_els if perspective_for_stereotype(e["stereotype"]) == target_persp}

    # 2. Relevante Kanten + 1-Hop-Nachbarn aus erlaubten Stereotypen hinzunehmen
    selected_ids: set[str] = set(core_ids)
    for c in all_conns:
        s_in = c["source"] in core_ids
        t_in = c["target"] in core_ids
        if not (s_in or t_in):
            continue
        conn_ok = (not allowed_conns) or (c["stereotype"] in allowed_conns)
        if not conn_ok:
            continue
        other = c["target"] if s_in else c["source"]
        if (not allowed_els) or (el_by_id[other]["stereotype"] in allowed_els):
            selected_ids.add(other)

    # 3. Optionaler Fokus-Filter (z.B. "rund um MASC")
    focus_q = focus.strip().casefold()
    if focus_q:
        seed_ids = {
            e["id"] for e in all_els
            if focus_q in e["name"].casefold() or focus_q in e["stereotype"].casefold()
        }
        if seed_ids:
            neigh: set[str] = set(seed_ids)
            for c in all_conns:
                if c["source"] in seed_ids:
                    neigh.add(c["target"])
                elif c["target"] in seed_ids:
                    neigh.add(c["source"])
            filtered = selected_ids & neigh
            selected_ids = filtered if filtered else neigh

    # 4. Option: Waisen ein-/ausblenden
    if not include_orphans:
        selected_ids = {eid for eid in selected_ids if eid in globally_connected}

    # 5. Auf max_nodes begrenzen (verbundene Kernknoten priorisieren)
    conn_deg: dict[str, int] = defaultdict(int)
    for c in all_conns:
        if c["source"] in selected_ids and c["target"] in selected_ids:
            conn_deg[c["source"]] += 1
            conn_deg[c["target"]] += 1

    ranked = sorted(
        (el_by_id[eid] for eid in selected_ids),
        key=lambda e: (
            0 if e["stereotype"] in core_els else 1,
            -conn_deg.get(e["id"], 0),
            e["stereotype"],
            e["name"].casefold(),
        ),
    )
    truncated = max(0, len(ranked) - max_nodes)
    kept_els = ranked[:max_nodes]
    kept_ids = {e["id"] for e in kept_els}

    kept_edges = [
        dict(c) for c in all_conns
        if c["source"] in kept_ids and c["target"] in kept_ids
    ]
    in_view_conn: set[str] = set()
    for c in kept_edges:
        in_view_conn.add(c["source"])
        in_view_conn.add(c["target"])

    nodes: list[dict[str, Any]] = []
    for e in kept_els:
        persp = perspective_for_stereotype(e["stereotype"])
        nodes.append({
            **e,
            "perspective": persp,
            "is_orphan": e["id"] not in globally_connected,
            "view_orphan": e["id"] not in in_view_conn,
            "has_source_ref": bool(e.get("source_ref")),
            "degree": conn_deg.get(e["id"], 0),
        })

    width, height = _layout_nodes(nodes, kept_edges, spec["layout"])
    orphan_cnt = sum(1 for n in nodes if n["is_orphan"])
    view_orphan_cnt = sum(1 for n in nodes if n["view_orphan"])
    no_ref_cnt = sum(1 for n in nodes if not n["has_source_ref"])

    hints: list[str] = []
    if not nodes:
        hints.append(f"Keine passenden Elemente fuer Viewpoint {code} in der Datenbasis gefunden.")
    if orphan_cnt:
        hints.append(f"{orphan_cnt} globale Waise(n) ohne jede Beziehung im Modell (gestrichelt gelb markiert).")
    if view_orphan_cnt > orphan_cnt:
        hints.append(f"{view_orphan_cnt - orphan_cnt} Element(e) ohne direkte Verbindung innerhalb dieser Sicht {code}.")
    if truncated:
        hints.append(f"Ansicht auf {max_nodes} wichtigste Elemente begrenzt ({truncated} weitere ueber Fokus-Filter erreichbar).")

    return {
        "viewpoint": code,
        "title": spec["title"],
        "perspective": spec["perspective"],
        "layout": spec["layout"],
        "focus": focus,
        "width": width,
        "height": height,
        "stats": {
            "nodes": len(nodes),
            "edges": len(kept_edges),
            "orphans": orphan_cnt,
            "view_orphans": view_orphan_cnt,
            "missing_source_ref": no_ref_cnt,
            "truncated": truncated,
            "total_model_elements": len(all_els),
        },
        "nodes": nodes,
        "edges": kept_edges,
        "hints": hints,
    }


def render_virtual_view_svg(view: Mapping[str, Any]) -> str:
    """Erzeugt ein druck- und browserfaehiges SVG der virtuellen ADMBw-Sicht inkl. QS-Overlay."""
    w = int(view.get("width") or 980)
    h = int(view.get("height") or 480)
    nodes = list(view.get("nodes") or ())
    edges = list(view.get("edges") or ())
    node_map = {n["id"]: n for n in nodes}
    vp = html.escape(str(view.get("viewpoint") or ""))
    title = html.escape(str(view.get("title") or ""))
    st = view.get("stats") or {}

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        'style="font-family:Segoe UI,system-ui,sans-serif;background:#f8fafc">',
        "<defs>"
        '<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        '<path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/></marker>'
        '<filter id="sh" x="-5%" y="-5%" width="110%" height="115%">'
        '<feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.08"/></filter>'
        "</defs>",
        # Kopfleiste
        f'<rect x="0" y="0" width="{w}" height="54" fill="#0f172a"/>',
        f'<rect x="16" y="12" width="54" height="30" rx="6" fill="#0f766e"/>',
        f'<text x="43" y="32" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="700">{vp}</text>',
        f'<text x="84" y="28" fill="#f8fafc" font-size="15" font-weight="700">{title}</text>',
        f'<text x="84" y="45" fill="#94a3b8" font-size="11">Virtuelle On-Demand-Sicht (nur Ansicht, Modell unveraendert) · '
        f'{st.get("nodes", 0)} Elemente · {st.get("edges", 0)} Beziehungen · {st.get("orphans", 0)} Waisen</text>',
    ]

    # Kanten zuerst (unter den Kaesten)
    for e in edges:
        src = node_map.get(e["source"])
        tgt = node_map.get(e["target"])
        if not src or not tgt:
            continue
        sx, sy = src["x"] + src["w"], src["y"] + src["h"] / 2
        tx, ty = tgt["x"], tgt["y"] + tgt["h"] / 2
        if abs(src["x"] - tgt["x"]) < 20:
            sx, sy = src["x"] + src["w"] / 2, src["y"] + src["h"]
            tx, ty = tgt["x"] + tgt["w"] / 2, tgt["y"]
            cx1, cy1, cx2, cy2 = sx, (sy + ty) / 2, tx, (sy + ty) / 2
        elif src["x"] > tgt["x"]:
            sx, sy = src["x"], src["y"] + src["h"] / 2
            tx, ty = tgt["x"] + tgt["w"], tgt["y"] + tgt["h"] / 2
            dx = max(40, abs(sx - tx) * 0.4)
            cx1, cy1, cx2, cy2 = sx - dx, sy - 25, tx + dx, ty - 25
        else:
            dx = max(40, abs(tx - sx) * 0.42)
            cx1, cy1, cx2, cy2 = sx + dx, sy, tx - dx, ty
        lbl = html.escape(f"«{e.get('stereotype', '')}»")
        mx, my = (sx + tx) / 2, (sy + ty) / 2 - 5
        parts.append(
            f'<path d="M {sx:.1f} {sy:.1f} C {cx1:.1f} {cy1:.1f}, {cx2:.1f} {cy2:.1f}, {tx:.1f} {ty:.1f}" '
            'fill="none" stroke="#64748b" stroke-width="1.6" marker-end="url(#arrow)"/>'
        )
        parts.append(
            f'<text x="{mx:.1f}" y="{my:.1f}" text-anchor="middle" fill="#334155" font-size="10" '
            f'paint-order="stroke" stroke="#f8fafc" stroke-width="3">{lbl}</text>'
        )

    # Knoten
    for n in nodes:
        bg, border, accent = PERSPECTIVE_COLORS.get(n["perspective"], ("#f1f5f9", "#475569", "#1e293b"))
        dash = ' stroke-dasharray="6,3"' if n.get("is_orphan") else ""
        stroke_col = "#d97706" if n.get("is_orphan") else border
        x, y, nw, nh = n["x"], n["y"], n["w"], n["h"]
        stereo = html.escape(f"«{n.get('stereotype') or n.get('ea_type')}»")
        raw_name = str(n.get("name") or "")
        short_name = html.escape(raw_name if len(raw_name) <= 30 else raw_name[:29] + "…")
        ref_txt = html.escape(n.get("source_ref") or "ohne Beleg")
        ref_col = "#0f766e" if n.get("has_source_ref") else "#94a3b8"
        orphan_badge = " · WAISE" if n.get("is_orphan") else ""
        parts.append(
            f'<g class="vv-node" data-id="{html.escape(n["id"])}" style="cursor:pointer">'
            f'<rect x="{x}" y="{y}" width="{nw}" height="{nh}" rx="8" fill="{bg}" '
            f'stroke="{stroke_col}" stroke-width="2"{dash} filter="url(#sh)"/>'
            f'<text x="{x + 10}" y="{y + 18}" fill="{accent}" font-size="10.5" font-weight="600">{stereo}{orphan_badge}</text>'
            f'<text x="{x + 10}" y="{y + 41}" fill="#0f172a" font-size="13" font-weight="700">{short_name}</text>'
            f'<text x="{x + 10}" y="{y + 64}" fill="{ref_col}" font-size="10">Beleg: {ref_txt}</text>'
            "</g>"
        )

    if not nodes:
        parts.append(
            f'<text x="{w // 2}" y="{h // 2}" text-anchor="middle" fill="#64748b" font-size="15">'
            f'Keine passenden Elemente fuer Sicht {vp} im Modell vorhanden.</text>'
        )
    parts.append("</svg>")
    return "\n".join(parts)


def render_virtual_view_html(view: Mapping[str, Any]) -> str:
    """Interaktive, selbsttragende HTML-Ansicht einer virtuellen ADMBw-Sicht."""
    svg = render_virtual_view_svg(view)
    data_json = json.dumps(view, ensure_ascii=False).replace("</", "<\\/")
    title = html.escape(f"{view.get('viewpoint', '')} — {view.get('title', '')}")
    return f"""<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>{title}</title>
<style>
body{{margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:flex;flex-direction:column;height:100vh}}
.wrap{{display:flex;flex:1;overflow:hidden}}
.canvas{{flex:1;overflow:auto;padding:12px}}
.side{{width:320px;border-left:1px solid #cbd5e1;background:#fff;padding:14px;overflow:auto;font-size:13px}}
.badge{{display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600;background:#e2e8f0;margin-right:4px}}
.warn{{background:#fef3c7;color:#92400e}}
</style></head><body>
<div class="wrap">
  <div class="canvas">{svg}</div>
  <aside class="side" id="side"><h3>Element-Details</h3><p style="color:#64748b">Klicke auf ein Element in der Sicht, um Stereotyp, Paket, Notiz, Beziehungen und Quellbeleg (<code>source_ref</code>) zu pruefen.</p></aside>
</div>
<script>
const V = {data_json};
const byId = Object.fromEntries((V.nodes||[]).map(n => [n.id, n]));
document.querySelectorAll('.vv-node').forEach(g => {{
  g.addEventListener('click', () => {{
    const n = byId[g.dataset.id]; if (!n) return;
    const rels = (V.edges||[]).filter(e => e.source === n.id || e.target === n.id).map(e => {{
      const s = byId[e.source]?.name || e.source, t = byId[e.target]?.name || e.target;
      return `<li><b>${{s}}</b> —«${{e.stereotype}}»→ <b>${{t}}</b></li>`;
    }}).join('') || '<li><i>Keine Kanten in dieser Sicht</i></li>';
    document.getElementById('side').innerHTML =
      `<h3 style="margin-top:0">${{n.name}}</h3>` +
      `<div><span class="badge">«${{n.stereotype || n.ea_type}}»</span>` +
      (n.is_orphan ? `<span class="badge warn">Waise</span>` : '') + `</div>` +
      `<p><b>Perspektive:</b> ${{n.perspective}}<br><b>Paket:</b> <code>${{n.package || '-'}}</code><br>` +
      `<b>Quellbeleg:</b> <code>${{n.source_ref || 'ohne Beleg'}}</code></p>` +
      `<p><b>Notiz:</b><br>${{(n.notes || '—').replace(/</g,'&lt;')}}</p>` +
      `<h4>Beziehungen in Sicht ${{V.viewpoint}}</h4><ul style="padding-left:18px">${{rels}}</ul>`;
  }});
}});
</script></body></html>"""
