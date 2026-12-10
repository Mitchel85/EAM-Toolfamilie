"""dependency_analysis.py -- Nachvollziehbare Abhaengigkeits- & Multi-Architektur-Analyse.

Kernprinzip (QS- und prueftauglich):
1. Deterministische Kopplung von 1..N Architekturen (.qea, .xmi, .xml, .json) mit
   explizit gekennzeichneter Brueckenart:
   - EXACT_GUID      : identische EA-/NATO-GUID (hoechste Sicherheit)
   - STEKA_STANDARD  : gleicher Name + Stereotyp im StEKa-/Standardelemente-Kontext
   - NAME_STEREO     : gleicher Name + Stereotyp ueber Modellgrenzen (pruefpflichtig)
2. Deterministische Upstream-/Downstream-Impact- & Pfadanalyse mit vollstaendiger
   Beweiskette je Treffer (Element, Stereotyp, Kante, Herkunftsmodell, Brueckenart,
   Quellbeleg source_ref).
3. Optionale KI-Einordnung ausschliesslich auf Basis der deterministisch belegten
   Beweisketten (keine Erfindung neuer Elemente oder Beziehungen).
"""

from __future__ import annotations

import html
import json
import re
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Mapping, Sequence

import virtual_views

BRIDGE_CONFIDENCE: dict[str, tuple[float, str]] = {
    "EXACT_GUID": (1.0, "Identische EA-/NATO-GUID (eindeutig)"),
    "STEKA_STANDARD": (0.9, "StEKa-/Standardelement (Name + Stereotyp)"),
    "NAME_STEREO": (0.7, "Namens- & Stereotyp-Bruecke (pruefpflichtig)"),
}


def _norm_guid(raw: str) -> str:
    g = str(raw or "").strip().strip("{}").upper()
    if len(g) < 8:
        return ""
    return g


def _norm_name(raw: str) -> str:
    return re.sub(r"\s+", " ", str(raw or "").strip()).casefold()


def _is_steka_pkg(pkg: str) -> bool:
    low = str(pkg or "").casefold()
    return any(tok in low for tok in ("steka", "standardelement", "katalog"))


def _source_label(src: Any, index: int) -> str:
    if isinstance(src, (tuple, list)) and len(src) == 2:
        return str(src[0] or f"Architektur-{index}")
    if isinstance(src, (str, Path)):
        return Path(src).name
    if isinstance(src, Mapping):
        return str(src.get("name") or src.get("project") or f"Architektur-{index}")
    return f"Architektur-{index}"


def _unwrap_source(src: Any) -> Any:
    if isinstance(src, (tuple, list)) and len(src) == 2:
        return src[1]
    return src


def load_unified_graph(
    sources: Sequence[Any],
    *,
    include_name_bridges: bool = True,
) -> dict[str, Any]:
    """Laedt 1..N Architekturen rein lesend und koppelt sie zu einem nachvollziehbaren Gesamtgraphen."""
    if not sources:
        raise ValueError("Mindestens eine Architekturquelle erforderlich.")

    models_meta: list[dict[str, Any]] = []
    nodes: dict[str, dict[str, Any]] = {}
    guid_index: dict[str, str] = {}
    name_stereo_index: dict[tuple[str, str], str] = {}
    bridges_by_uid: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, Any]] = []
    seen_edge_keys: set[tuple[str, str, str, str]] = set()

    for m_idx, raw_src in enumerate(sources, start=1):
        label = _source_label(raw_src, m_idx)
        actual_src = _unwrap_source(raw_src)
        els, conns = virtual_views._load_model_graph(actual_src)

        local_to_uid: dict[str, str] = {}
        for e in els:
            name = str(e.get("name") or "").strip()
            if not name:
                continue
            stereo = str(e.get("stereotype") or e.get("ea_type") or "").strip()
            pkg = str(e.get("package") or "").strip()
            guid = _norm_guid(str(e.get("guid") or ""))
            src_ref = str(e.get("source_ref") or "").strip()
            nkey = (_norm_name(name), stereo.casefold())

            matched_uid = ""
            bridge_kind = ""
            if guid and guid in guid_index:
                matched_uid = guid_index[guid]
                bridge_kind = "EXACT_GUID"
            elif nkey in name_stereo_index:
                cand_uid = name_stereo_index[nkey]
                cand_node = nodes[cand_uid]
                if label not in cand_node["models"]:
                    if _is_steka_pkg(pkg) or any(_is_steka_pkg(p) for p in cand_node["packages"]):
                        matched_uid = cand_uid
                        bridge_kind = "STEKA_STANDARD"
                    elif include_name_bridges:
                        matched_uid = cand_uid
                        bridge_kind = "NAME_STEREO"

            if matched_uid:
                uid = matched_uid
                nd = nodes[uid]
                if label not in nd["models"]:
                    nd["models"].append(label)
                if pkg and pkg not in nd["packages"]:
                    nd["packages"].append(pkg)
                if guid and guid not in nd["guids"]:
                    nd["guids"].append(guid)
                    guid_index[guid] = uid
                if src_ref and src_ref not in nd["source_refs"]:
                    nd["source_refs"].append(src_ref)
                if not nd["notes"] and e.get("notes"):
                    nd["notes"] = str(e["notes"]).strip()
                if bridge_kind:
                    if bridge_kind not in nd["bridge_types"]:
                        nd["bridge_types"].append(bridge_kind)
                    conf, desc = BRIDGE_CONFIDENCE[bridge_kind]
                    bridges_by_uid[uid] = {
                        "node_id": uid,
                        "name": nd["name"],
                        "stereotype": nd["stereotype"],
                        "bridge_type": nd["bridge_types"][0],
                        "bridge_types": list(nd["bridge_types"]),
                        "confidence": conf,
                        "reason": desc,
                        "models": list(nd["models"]),
                        "packages": list(nd["packages"]),
                        "guids": list(nd["guids"]),
                    }
            else:
                uid = f"n{len(nodes) + 1}"
                nodes[uid] = {
                    "id": uid,
                    "name": name,
                    "stereotype": stereo,
                    "perspective": virtual_views.perspective_for_stereotype(stereo),
                    "models": [label],
                    "packages": [pkg] if pkg else [],
                    "guids": [guid] if guid else [],
                    "source_refs": [src_ref] if src_ref else [],
                    "notes": str(e.get("notes") or "").strip(),
                    "bridge_types": [],
                }
                if guid:
                    guid_index[guid] = uid
                name_stereo_index.setdefault(nkey, uid)
            local_to_uid[str(e["id"])] = uid

        model_edge_count = 0
        for c in conns:
            su = local_to_uid.get(str(c["source"]))
            tu = local_to_uid.get(str(c["target"]))
            if not su or not tu or su == tu:
                continue
            c_stereo = str(c.get("stereotype") or "Dependency").strip()
            ek = (su, tu, c_stereo, label)
            if ek in seen_edge_keys:
                continue
            seen_edge_keys.add(ek)
            model_edge_count += 1
            edges.append({
                "id": f"e{len(edges) + 1}",
                "source": su,
                "target": tu,
                "stereotype": c_stereo,
                "name": str(c.get("name") or "").strip(),
                "source_model": label,
            })

        models_meta.append({
            "label": label,
            "elements": len(local_to_uid),
            "connectors": model_edge_count,
        })

    out_adj: dict[str, list[dict[str, Any]]] = defaultdict(list)
    in_adj: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for ed in edges:
        out_adj[ed["source"]].append(ed)
        in_adj[ed["target"]].append(ed)

    bridges = sorted(
        bridges_by_uid.values(),
        key=lambda b: (-b["confidence"], -len(b["models"]), b["name"].casefold()),
    )
    return {
        "models": models_meta,
        "nodes": nodes,
        "edges": edges,
        "out_adj": out_adj,
        "in_adj": in_adj,
        "bridges": bridges,
        "include_name_bridges": include_name_bridges,
    }


def _resolve_node_ids(graph: Mapping[str, Any], query: str) -> list[str]:
    q = _norm_name(query)
    if not q:
        return []
    nodes: Mapping[str, dict[str, Any]] = graph["nodes"]
    exact_id = [uid for uid in nodes if uid.casefold() == q]
    if exact_id:
        return exact_id
    q_guid = _norm_guid(query)
    if q_guid:
        by_guid = [uid for uid, nd in nodes.items() if q_guid in nd["guids"]]
        if by_guid:
            return by_guid
    exact_name = [uid for uid, nd in nodes.items() if _norm_name(nd["name"]) == q]
    if exact_name:
        return exact_name
    starts = [uid for uid, nd in nodes.items() if _norm_name(nd["name"]).startswith(q)]
    if starts:
        return sorted(starts, key=lambda u: nodes[u]["name"].casefold())
    contains = [
        uid for uid, nd in nodes.items()
        if q in _norm_name(nd["name"]) or q in nd["stereotype"].casefold()
    ]
    return sorted(contains, key=lambda u: (len(nodes[u]["name"]), nodes[u]["name"].casefold()))


def _build_proof_entry(
    graph: Mapping[str, Any],
    node_seq: list[str],
    edge_seq: list[tuple[dict[str, Any], str]],
) -> dict[str, Any]:
    """Baut eine lueckenlose, menschen- und maschinenlesbare Beweiskette fuer einen Pfad."""
    nodes: Mapping[str, dict[str, Any]] = graph["nodes"]
    steps: list[dict[str, Any]] = []
    models_crossed: list[str] = []
    bridge_types: list[str] = []
    missing_refs: list[str] = []
    text_parts: list[str] = []

    def _add_model(m: str) -> None:
        if m and m not in models_crossed:
            models_crossed.append(m)

    for idx, (ed, direction) in enumerate(edge_seq):
        u_id = node_seq[idx]
        v_id = node_seq[idx + 1]
        u = nodes[u_id]
        v = nodes[v_id]
        _add_model(ed["source_model"])
        for bt in u.get("bridge_types", ()) + v.get("bridge_types", ()):
            if bt not in bridge_types:
                bridge_types.append(bt)
        if not u["source_refs"] and u["name"] not in missing_refs:
            missing_refs.append(u["name"])
        if not v["source_refs"] and v["name"] not in missing_refs:
            missing_refs.append(v["name"])

        u_bridge = u["bridge_types"][0] if len(u["models"]) > 1 and u["bridge_types"] else ""
        v_bridge = v["bridge_types"][0] if len(v["models"]) > 1 and v["bridge_types"] else ""
        arrow = f"—«{ed['stereotype']}»→" if direction == "out" else f"←«{ed['stereotype']}»—"
        if idx == 0:
            u_tag = f" [{' ⇄ '.join(u['models'])} | {u_bridge}]" if u_bridge else f" [{u['models'][0]}]"
            text_parts.append(f"{u['name']} («{u['stereotype']}»){u_tag}")
        v_tag = f" [{' ⇄ '.join(v['models'])} | {v_bridge}]" if v_bridge else f" [{v['models'][0]}]"
        text_parts.append(f"{arrow} ({ed['source_model']}) {v['name']} («{v['stereotype']}»){v_tag}")

        steps.append({
            "step": idx + 1,
            "from_id": u_id,
            "from_name": u["name"],
            "from_stereotype": u["stereotype"],
            "from_source_ref": "; ".join(u["source_refs"]) or "ohne Beleg",
            "connector_stereotype": ed["stereotype"],
            "direction": "forward" if direction == "out" else "reverse",
            "to_id": v_id,
            "to_name": v["name"],
            "to_stereotype": v["stereotype"],
            "to_source_ref": "; ".join(v["source_refs"]) or "ohne Beleg",
            "source_model": ed["source_model"],
            "bridge_at_target": v_bridge,
        })

    target = nodes[node_seq[-1]]
    return {
        "target_id": target["id"],
        "target_name": target["name"],
        "target_stereotype": target["stereotype"],
        "target_perspective": target["perspective"],
        "target_models": list(target["models"]),
        "target_source_ref": "; ".join(target["source_refs"]) or "ohne Beleg",
        "hops": len(edge_seq),
        "models_crossed": models_crossed,
        "is_cross_architecture": len(models_crossed) > 1 or len(target["models"]) > 1,
        "bridge_types": bridge_types,
        "missing_source_refs": missing_refs,
        "chain_text": " ".join(text_parts),
        "steps": steps,
    }


def _bfs_impact(
    graph: Mapping[str, Any],
    seed_id: str,
    direction: str,
    max_depth: int,
    max_items: int,
) -> list[dict[str, Any]]:
    """BFS fuer Downstream ('out') oder Upstream ('in') inkl. kuerzester Beweiskette."""
    adj = graph["out_adj"] if direction == "out" else graph["in_adj"]
    visited: set[str] = {seed_id}
    parent: dict[str, tuple[str, dict[str, Any]]] = {}
    depth: dict[str, int] = {seed_id: 0}
    q: deque[str] = deque([seed_id])
    reached: list[str] = []

    while q and len(reached) < max_items:
        cur = q.popleft()
        if depth[cur] >= max_depth:
            continue
        for ed in adj.get(cur, ()):
            nxt = ed["target"] if direction == "out" else ed["source"]
            if nxt in visited:
                continue
            visited.add(nxt)
            depth[nxt] = depth[cur] + 1
            parent[nxt] = (cur, ed)
            reached.append(nxt)
            q.append(nxt)
            if len(reached) >= max_items:
                break

    items: list[dict[str, Any]] = []
    for uid in reached:
        node_seq: list[str] = [uid]
        edge_seq: list[tuple[dict[str, Any], str]] = []
        cur = uid
        while cur != seed_id:
            prev, ed = parent[cur]
            node_seq.append(prev)
            edge_seq.append((ed, direction))
            cur = prev
        node_seq.reverse()
        edge_seq.reverse()
        items.append(_build_proof_entry(graph, node_seq, edge_seq))

    items.sort(key=lambda x: (x["hops"], 0 if x["is_cross_architecture"] else 1, x["target_name"].casefold()))
    return items


def analyze_impact(
    graph: Mapping[str, Any],
    query: str,
    *,
    max_depth: int = 4,
    max_items: int = 60,
) -> dict[str, Any]:
    """Deterministische Upstream-/Downstream-Auswirkungsanalyse mit Beweisketten."""
    matches = _resolve_node_ids(graph, query)
    if not matches:
        return {
            "kind": "impact",
            "ok": False,
            "query": query,
            "error": f"Kein Element passend zu '{query}' gefunden.",
            "models": list(graph["models"]),
            "bridges": list(graph["bridges"]),
            "upstream": [],
            "downstream": [],
        }

    focus_id = matches[0]
    focus = graph["nodes"][focus_id]
    upstream = _bfs_impact(graph, focus_id, "in", max_depth=max_depth, max_items=max_items)
    downstream = _bfs_impact(graph, focus_id, "out", max_depth=max_depth, max_items=max_items)

    cross_up = sum(1 for x in upstream if x["is_cross_architecture"])
    cross_down = sum(1 for x in downstream if x["is_cross_architecture"])
    all_items = upstream + downstream
    missing_ref_nodes = sorted({
        name for item in all_items for name in item["missing_source_refs"]
    })

    return {
        "kind": "impact",
        "ok": True,
        "query": query,
        "max_depth": max_depth,
        "models": list(graph["models"]),
        "bridges": list(graph["bridges"]),
        "focus": {
            "id": focus["id"],
            "name": focus["name"],
            "stereotype": focus["stereotype"],
            "perspective": focus["perspective"],
            "models": list(focus["models"]),
            "packages": list(focus["packages"]),
            "source_ref": "; ".join(focus["source_refs"]) or "ohne Beleg",
            "bridge_types": list(focus["bridge_types"]),
            "notes": focus["notes"],
        },
        "alternative_matches": [
            {"id": u, "name": graph["nodes"][u]["name"], "stereotype": graph["nodes"][u]["stereotype"]}
            for u in matches[1:8]
        ],
        "stats": {
            "models_count": len(graph["models"]),
            "bridges_count": len(graph["bridges"]),
            "upstream_count": len(upstream),
            "downstream_count": len(downstream),
            "total_impacted": len({x["target_id"] for x in all_items}),
            "cross_architecture_links": cross_up + cross_down,
            "missing_source_ref_count": len(missing_ref_nodes),
        },
        "upstream": upstream,
        "downstream": downstream,
        "qs_hints": _build_qs_hints(focus, upstream, downstream, graph["bridges"], missing_ref_nodes),
    }


def _build_qs_hints(
    focus: Mapping[str, Any],
    upstream: Sequence[Mapping[str, Any]],
    downstream: Sequence[Mapping[str, Any]],
    bridges: Sequence[Mapping[str, Any]],
    missing_ref_nodes: Sequence[str],
) -> list[str]:
    hints: list[str] = []
    if not upstream and not downstream:
        hints.append(f"'{focus['name']}' ist eine isolierte Waise ohne ein- oder ausgehende Beziehungen.")
    if focus.get("source_ref") == "ohne Beleg":
        hints.append(f"Fokus-Element '{focus['name']}' hat keinen Quellbeleg (source_ref).")
    if missing_ref_nodes:
        hints.append(f"{len(missing_ref_nodes)} Element(e) in den Abhaengigkeitsketten tragen keinen Quellbeleg (source_ref).")
    name_bridges = [b for b in bridges if b["bridge_type"] == "NAME_STEREO"]
    if name_bridges:
        hints.append(f"{len(name_bridges)} Architektur-Bruecke(n) basieren nur auf Name+Stereotyp (ohne identische GUID) — bitte in QS pruefen.")
    if len(downstream) >= 10:
        hints.append(f"Hohes Aenderungsrisiko: '{focus['name']}' wirkt direkt/indirekt auf {len(downstream)} nachgelagerte Elemente.")
    return hints


def trace_paths(
    graph: Mapping[str, Any],
    start_query: str,
    end_query: str,
    *,
    max_depth: int = 6,
    max_paths: int = 5,
    directed: bool = False,
) -> dict[str, Any]:
    """Findet kuerzeste und alternative Beweisketten zwischen zwei Elementen ueber 1..N Architekturen."""
    s_matches = _resolve_node_ids(graph, start_query)
    e_matches = _resolve_node_ids(graph, end_query)
    if not s_matches:
        return {"kind": "paths", "ok": False, "error": f"Startelement '{start_query}' nicht gefunden.", "paths": []}
    if not e_matches:
        return {"kind": "paths", "ok": False, "error": f"Zielelement '{end_query}' nicht gefunden.", "paths": []}

    s_id, e_id = s_matches[0], e_matches[0]
    nodes = graph["nodes"]
    found_paths: list[dict[str, Any]] = []
    seen_seqs: set[tuple[str, ...]] = set()

    # BFS ueber Pfade bis max_depth (liefert garantiert kuerzeste Pfade zuerst)
    queue: deque[tuple[list[str], list[tuple[dict[str, Any], str]]]] = deque([([s_id], [])])
    expansions = 0
    max_expansions = 12000

    while queue and len(found_paths) < max_paths and expansions < max_expansions:
        nseq, eseq = queue.popleft()
        cur = nseq[-1]
        if cur == e_id and eseq:
            sig = tuple(nseq)
            if sig not in seen_seqs:
                seen_seqs.add(sig)
                found_paths.append(_build_proof_entry(graph, nseq, eseq))
            continue
        if len(eseq) >= max_depth:
            continue
        expansions += 1

        candidates: list[tuple[str, dict[str, Any], str]] = []
        for ed in graph["out_adj"].get(cur, ()):
            candidates.append((ed["target"], ed, "out"))
        if not directed:
            for ed in graph["in_adj"].get(cur, ()):
                candidates.append((ed["source"], ed, "in"))

        # Direkte Treffer zum Ziel zuerst pruefen
        candidates.sort(key=lambda item: (0 if item[0] == e_id else 1, nodes[item[0]]["name"].casefold()))
        for nxt, ed, d in candidates:
            if nxt in nseq:
                continue
            queue.append((nseq + [nxt], eseq + [(ed, d)]))

    return {
        "kind": "paths",
        "ok": True,
        "models": list(graph["models"]),
        "bridges": list(graph["bridges"]),
        "start": {"id": s_id, "name": nodes[s_id]["name"], "stereotype": nodes[s_id]["stereotype"], "models": list(nodes[s_id]["models"])},
        "end": {"id": e_id, "name": nodes[e_id]["name"], "stereotype": nodes[e_id]["stereotype"], "models": list(nodes[e_id]["models"])},
        "directed": directed,
        "max_depth": max_depth,
        "paths_count": len(found_paths),
        "paths": found_paths,
    }


def analyze_landscape(
    graph: Mapping[str, Any],
    *,
    top_n: int = 15,
    max_depth: int = 3,
) -> dict[str, Any]:
    """Ermittelt Top-Drehkreuze (Single Points of Failure) und Architektur-Bruecken fuer die QS."""
    nodes: Mapping[str, dict[str, Any]] = graph["nodes"]
    hubs: list[dict[str, Any]] = []
    for uid, nd in nodes.items():
        direct_in = len(graph["in_adj"].get(uid, ()))
        direct_out = len(graph["out_adj"].get(uid, ()))
        if direct_in + direct_out == 0 and len(nd["models"]) <= 1:
            continue
        up = _bfs_impact(graph, uid, "in", max_depth=max_depth, max_items=40)
        down = _bfs_impact(graph, uid, "out", max_depth=max_depth, max_items=40)
        cross = sum(1 for x in (up + down) if x["is_cross_architecture"])
        hubs.append({
            "id": uid,
            "name": nd["name"],
            "stereotype": nd["stereotype"],
            "perspective": nd["perspective"],
            "models": list(nd["models"]),
            "bridge_types": list(nd["bridge_types"]),
            "has_source_ref": bool(nd["source_refs"]),
            "direct_in": direct_in,
            "direct_out": direct_out,
            "upstream_reach": len(up),
            "downstream_reach": len(down),
            "total_reach": len({x["target_id"] for x in up + down}),
            "cross_architecture_reach": cross,
        })

    hubs.sort(key=lambda h: (-h["cross_architecture_reach"], -h["total_reach"], -(h["direct_in"] + h["direct_out"]), h["name"].casefold()))
    orphan_count = sum(
        1 for uid in nodes
        if not graph["in_adj"].get(uid) and not graph["out_adj"].get(uid)
    )
    bridge_summary: dict[str, int] = defaultdict(int)
    for b in graph["bridges"]:
        bridge_summary[b["bridge_type"]] += 1

    return {
        "kind": "landscape",
        "ok": True,
        "models": list(graph["models"]),
        "stats": {
            "models_count": len(graph["models"]),
            "total_nodes": len(nodes),
            "total_edges": len(graph["edges"]),
            "orphan_nodes": orphan_count,
            "bridges_count": len(graph["bridges"]),
            "bridges_by_type": dict(bridge_summary),
        },
        "bridges": list(graph["bridges"]),
        "top_hubs": hubs[:top_n],
    }


def explain_analysis(
    analysis: Mapping[str, Any],
    *,
    backend: Any = None,
    question: str = "",
) -> dict[str, Any]:
    """Erzeugt eine nachvollziehbare Einordnung (deterministisch oder optional per KI auf Beweisketten)."""
    kind = str(analysis.get("kind") or "impact")
    chains: list[str] = []
    if kind == "impact":
        for idx, item in enumerate(analysis.get("downstream", ())[:20], start=1):
            chains.append(f"[D{idx}] {item['chain_text']} (Beleg Ziel: {item['target_source_ref']})")
        for idx, item in enumerate(analysis.get("upstream", ())[:20], start=1):
            chains.append(f"[U{idx}] {item['chain_text']} (Beleg Ziel: {item['target_source_ref']})")
    elif kind == "paths":
        for idx, item in enumerate(analysis.get("paths", ())[:15], start=1):
            chains.append(f"[P{idx}] {item['chain_text']}")
    else:
        for idx, h in enumerate(analysis.get("top_hubs", ())[:15], start=1):
            chains.append(
                f"[H{idx}] {h['name']} («{h['stereotype']}», Modelle: {', '.join(h['models'])}) — "
                f"Upstream {h['upstream_reach']}, Downstream {h['downstream_reach']}, "
                f"Modelluebergreifend {h['cross_architecture_reach']}, Beleg: {'ja' if h['has_source_ref'] else 'fehlt'}"
            )

    if backend is None:
        return {
            "mode": "deterministic",
            "model": "deterministisch (ohne KI)",
            "text": _deterministic_summary(analysis),
            "citations_count": len(chains),
        }

    system = (
        "Du bist ein deutscher EAM-/ADMBw-Qualitaetspruefer. "
        "Dir liegen ausschliesslich deterministisch berechnete Abhaengigkeits-Beweisketten vor. "
        "REGELN: "
        "1) Erfinde KEINE Elemente, Systeme oder Beziehungen, die nicht in den Beweisketten stehen. "
        "2) Belege jede fachliche Aussage mit der genauen Ketten-ID in eckigen Klammern (z. B. [D1], [U2], [P1], [H1]). "
        "3) Gliedere knapp in: (a) Kritische Auswirkungen / Risiken, (b) Modelluebergreifende Bruecken (falls vorhanden), (c) Konkrete QS-Pruefhinweise."
    )
    user_prompt = (
        f"Analyse-Typ: {kind}\n"
        f"Nutzerfrage: {question or 'Fasse die wichtigsten Abhaengigkeiten, Risiken und QS-Luecken zusammen.'}\n\n"
        f"Statistik: {json.dumps(analysis.get('stats', {}), ensure_ascii=False)}\n"
        f"QS-Hinweise: {json.dumps(analysis.get('qs_hints', []), ensure_ascii=False)}\n\n"
        "Deterministische Beweisketten:\n" + ("\n".join(chains) if chains else "(keine Ketten gefunden)")
    )
    try:
        answer = backend.complete(system, user_prompt)
        return {
            "mode": "ai",
            "model": getattr(backend, "model", "KI"),
            "text": str(answer or "").strip(),
            "citations_count": len(chains),
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "mode": "deterministic",
            "model": f"Fallback deterministisch (KI-Fehler: {exc})",
            "text": _deterministic_summary(analysis),
            "citations_count": len(chains),
        }


def _deterministic_summary(analysis: Mapping[str, Any]) -> str:
    kind = str(analysis.get("kind") or "impact")
    if kind == "impact":
        focus = analysis.get("focus") or {}
        st = analysis.get("stats") or {}
        lines = [
            f"Abhaengigkeitsanalyse fuer **{focus.get('name', '?')}** («{focus.get('stereotype', '')}»):",
            f"- Modelle: {st.get('models_count', 1)} | Bruecken: {st.get('bridges_count', 0)} | "
            f"Upstream (Voraussetzungen): {st.get('upstream_count', 0)} | "
            f"Downstream (Auswirkungen): {st.get('downstream_count', 0)} | "
            f"Modelluebergreifend: {st.get('cross_architecture_links', 0)}",
        ]
        for h in analysis.get("qs_hints") or ():
            lines.append(f"- QS-Hinweis: {h}")
        return "\n".join(lines)
    if kind == "paths":
        s = (analysis.get("start") or {}).get("name", "?")
        e = (analysis.get("end") or {}).get("name", "?")
        cnt = analysis.get("paths_count", 0)
        return f"Pfadnachweis von **{s}** nach **{e}**: {cnt} belegte Verbindungskette(n) gefunden."
    st = analysis.get("stats") or {}
    return (
        f"Landschafts-Ueberblick ueber {st.get('models_count', 1)} Architektur(en): "
        f"{st.get('total_nodes', 0)} eindeutige Elemente, {st.get('total_edges', 0)} Beziehungen, "
        f"{st.get('bridges_count', 0)} Architektur-Bruecken, {st.get('orphan_nodes', 0)} Waisen."
    )


def format_analysis_markdown(analysis: Mapping[str, Any], explanation: Mapping[str, Any] | None = None) -> str:
    """Formatiert Impact-, Pfad- oder Landschaftsanalyse als prueffaehiges Markdown."""
    kind = str(analysis.get("kind") or "impact")
    lines: list[str] = []
    if kind == "impact":
        focus = analysis.get("focus") or {}
        lines.append(f"# Abhaengigkeitsanalyse: {focus.get('name', '?')} («{focus.get('stereotype', '')}»)")
        lines.append("")
        lines.append(_deterministic_summary(analysis))
        if explanation and explanation.get("mode") == "ai":
            lines += ["", f"## KI-Einordnung ({explanation.get('model', 'KI')})", "", str(explanation.get("text", ""))]
        lines += ["", "## Downstream — Betroffene Elemente bei Aenderung (mit Beweiskette)", ""]
        if analysis.get("downstream"):
            for idx, item in enumerate(analysis["downstream"], start=1):
                cross = " **[Modelluebergreifend]**" if item["is_cross_architecture"] else ""
                lines.append(f"- **[D{idx}]** ({item['hops']} Hop(s){cross}): {item['chain_text']} *(Beleg: {item['target_source_ref']})*")
        else:
            lines.append("_Keine nachgelagerten Abhaengigkeiten gefunden._")
        lines += ["", "## Upstream — Voraussetzungen / Abhaengigkeiten (mit Beweiskette)", ""]
        if analysis.get("upstream"):
            for idx, item in enumerate(analysis["upstream"], start=1):
                cross = " **[Modelluebergreifend]**" if item["is_cross_architecture"] else ""
                lines.append(f"- **[U{idx}]** ({item['hops']} Hop(s){cross}): {item['chain_text']} *(Beleg: {item['target_source_ref']})*")
        else:
            lines.append("_Keine vorgelagerten Voraussetzungen gefunden._")
    elif kind == "paths":
        s = (analysis.get("start") or {}).get("name", "?")
        e = (analysis.get("end") or {}).get("name", "?")
        lines.append(f"# Pfadnachweis: {s} -> {e}")
        lines.append("")
        if explanation and explanation.get("mode") == "ai":
            lines += [f"## KI-Einordnung ({explanation.get('model', 'KI')})", "", str(explanation.get("text", "")), ""]
        for idx, p in enumerate(analysis.get("paths") or (), start=1):
            cross = " **[Modelluebergreifend]**" if p["is_cross_architecture"] else ""
            lines.append(f"- **[P{idx}]** ({p['hops']} Hop(s){cross}): {p['chain_text']}")
        if not analysis.get("paths"):
            lines.append("_Keine Verbindung zwischen den beiden Elementen innerhalb der gewaehlten Tiefe._")
    else:
        lines.append("# Multi-Architektur-Uebersicht & Top-Abhaengigkeitsknoten")
        lines.append("")
        lines.append(_deterministic_summary(analysis))
        if explanation and explanation.get("mode") == "ai":
            lines += ["", f"## KI-Einordnung ({explanation.get('model', 'KI')})", "", str(explanation.get("text", ""))]
        lines += ["", "## Top-Drehkreuze (hoechste Reichweite / Risiko)", "", "| Element | Stereotyp | Modelle | Upstream | Downstream | Uebergreifend | Beleg |", "| --- | --- | --- | ---: | ---: | ---: | --- |"]
        for h in analysis.get("top_hubs") or ():
            lines.append(
                f"| {h['name']} | {h['stereotype']} | {', '.join(h['models'])} | "
                f"{h['upstream_reach']} | {h['downstream_reach']} | {h['cross_architecture_reach']} | "
                f"{'ja' if h['has_source_ref'] else 'fehlt'} |"
            )

    if analysis.get("bridges"):
        lines += ["", "## Architektur-Bruecken (Kopplungsnachweis)", "", "| Element | Stereotyp | Brueckenart | Sicherheit | Modelle |", "| --- | --- | --- | ---: | --- |"]
        for b in analysis["bridges"][:50]:
            lines.append(
                f"| {b['name']} | {b['stereotype']} | `{b['bridge_type']}` | {int(b['confidence'] * 100)}% | {', '.join(b['models'])} |"
            )
    return "\n".join(lines) + "\n"


def render_analysis_html(analysis: Mapping[str, Any], explanation: Mapping[str, Any] | None = None) -> str:
    """Interaktive, selbsttragende HTML-Ausgabe der Abhaengigkeitsanalyse inkl. Beweisketten."""
    md = format_analysis_markdown(analysis, explanation=explanation)
    title = html.escape(
        f"Abhaengigkeitsanalyse — {(analysis.get('focus') or {}).get('name') or analysis.get('kind', 'Uebersicht')}"
    )
    chains_html: list[str] = []
    for label, key in (("Downstream (Auswirkungen)", "downstream"), ("Upstream (Voraussetzungen)", "upstream"), ("Belegte Pfade", "paths")):
        items = analysis.get(key) or []
        if not items:
            continue
        rows = []
        for idx, it in enumerate(items, start=1):
            badge = '<span class="b cross">Modelluebergreifend</span>' if it["is_cross_architecture"] else ""
            rows.append(
                f"<div class='chain'><b>#{idx}</b> ({it['hops']} Hop(s)) {badge}<br>"
                f"<code>{html.escape(it['chain_text'])}</code><br>"
                f"<small>Ziel-Beleg: {html.escape(it.get('target_source_ref', 'ohne Beleg'))}</small></div>"
            )
        chains_html.append(f"<h2>{html.escape(label)} ({len(items)})</h2>" + "".join(rows))

    expl_html = ""
    if explanation and explanation.get("text"):
        expl_html = (
            f"<section class='card'><h2>Einordnung ({html.escape(str(explanation.get('model', '')))})</h2>"
            f"<pre>{html.escape(str(explanation['text']))}</pre></section>"
        )

    return f"""<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>{title}</title>
<style>
body{{font-family:Segoe UI,system-ui,sans-serif;margin:0;background:#f8fafc;color:#0f172a;padding:24px}}
main{{max-width:1100px;margin:0 auto}}
.card{{background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:16px 20px;margin-bottom:16px}}
.chain{{background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #0f766e;border-radius:8px;padding:10px 12px;margin:8px 0}}
.b.cross{{display:inline-block;background:#fef3c7;color:#92400e;border:1px solid #f59e0b;border-radius:10px;padding:1px 8px;font-size:11px;font-weight:700}}
code{{font-family:ui-monospace,Consolas,monospace;font-size:12.5px}}
pre{{white-space:pre-wrap;font-family:inherit;line-height:1.5;margin:0}}
</style></head><body><main>
<h1>{title}</h1>
{expl_html}
<section class="card">{''.join(chains_html) or '<pre>' + html.escape(md) + '</pre>'}</section>
</main></body></html>
"""
