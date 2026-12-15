#!/usr/bin/env python3
"""Erzeugt das kompakte, verlustfreie ADMBw-QS-Regelset aus einer aramisM3-XML.

Eingabe:  ADMBw_rules_<version>.xml (aramisM3-Metamodell-Export)
Ausgabe:  knowledge/qs_rules_2026_11.json

Alle 336 Stereotype (Elemente & Konnektoren inkl. vererbter Metaklassen,
Generalisierungen, nameRequired, Tagged Values), abstrakte Basistypen,
alle 108.464 Konnektorregeln (verlustfrei ueber deduplizierte Zielmengen
indiziert) und alle 295 Property-Regeln bleiben vollstaendig erhalten.
"""
from __future__ import annotations

import argparse
import json
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "knowledge" / "qs_rules_2026_11.json"

CONN_MCS = {
    "Abstraction", "Aggregation", "Association", "CommunicationPath",
    "Composition", "Connector", "ControlFlow", "Dependency", "Deployment",
    "ElementImport", "Extend", "Generalization", "Include",
    "InformationFlow", "Manifestation", "Message", "Nesting", "NoteLink",
    "ObjectFlow", "PackageImport", "Realisation", "Realization",
    "StateFlow", "Substitution", "Transition", "Usage",
}


def _strip_ns(name: str) -> str:
    name = (name or "").strip()
    if name.startswith("NAFv4-ADMBw::"):
        return name[len("NAFv4-ADMBw::"):]
    return name


def build_compact_rules(xml_path: Path) -> dict:
    tree = ET.parse(xml_path)
    root = tree.getroot()
    mm = root.find("metaModel")
    if mm is None:
        raise ValueError("metaModel-Element fehlt in XML")

    version = (root.findtext("./metaInfo/version") or "2026.11").strip()
    created_on = (root.findtext("./metaInfo/createdOn") or "").strip()

    # Pass 1: alle Stereotype einlesen
    raw_stereos = list(mm.findall("./stereotypes/stereotype"))
    raw_stereos.sort(key=lambda st: (0 if st.attrib.get("name", "").startswith("NAFv4-ADMBw::") else 1, st.attrib.get("name", "")))

    parsed: list[dict] = []
    by_short: dict[str, dict] = {}
    for st in raw_stereos:
        raw_name = (st.attrib.get("name") or "").strip()
        if not raw_name:
            continue
        short = _strip_ns(raw_name)
        mcs = sorted({(m.text or "").strip() for m in st.findall("./metaClasses/metaClass") if (m.text or "").strip()})
        gens = sorted({_strip_ns(g.text or "") for g in st.findall("./generalisations/generalisation") if (g.text or "").strip()})
        tvs = sorted({(t.attrib.get("name") or "").strip() for t in st.findall("./taggedValues/taggedValue") if (t.attrib.get("name") or "").strip()})
        rec = {
            "raw": raw_name,
            "short": short,
            "mcs": mcs,
            "gens": gens,
            "tvs": tvs,
            "is_abs": st.attrib.get("isAbstract", "").lower() == "true",
            "name_req": st.attrib.get("tag_nameRequired", "").lower() == "true",
        }
        parsed.append(rec)
        if short not in by_short:
            by_short[short] = rec

    # Pass 2: Metaklassen transitiv ueber Generalisierungen aufloesen
    def resolve_mcs(short: str, seen: set[str] | None = None) -> list[str]:
        seen = seen or set()
        if short in seen or short not in by_short:
            return []
        seen.add(short)
        rec = by_short[short]
        if rec["mcs"]:
            return list(rec["mcs"])
        inherited: set[str] = set()
        for g in rec["gens"]:
            inherited.update(resolve_mcs(g, seen))
        return sorted(inherited)

    # Konnektorregeln schon einlesen, damit bekannte Konnektor-Stereotype ohne direkte Metaklasse korrekt klassifiziert werden
    cr_by_conn: dict[str, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    for cr in mm.findall("./connectorRules/connector"):
        c = _strip_ns(cr.findtext("stereotype") or "")
        s = _strip_ns(cr.findtext("source") or "")
        t = _strip_ns(cr.findtext("target") or "")
        if c and s and t:
            cr_by_conn[c][s].add(t)

    elems: dict[str, dict] = {}
    conns: dict[str, dict] = {}
    conn_name_hints = {"ServiceConnector", "ServiceExchange", "StrategicExchange", "FillsPost", "ResponsibleFor", "Sequence"}

    for rec in parsed:
        mcs = resolve_mcs(rec["short"])
        is_conn = (bool(mcs) and all(m in CONN_MCS for m in mcs)) or (
            not mcs and (rec["short"] in cr_by_conn or rec["short"] in conn_name_hints)
        )
        entry: dict = {"m": mcs}
        if rec["gens"]:
            entry["g"] = rec["gens"]
        if rec["is_abs"]:
            entry["a"] = 1
        if rec["name_req"]:
            entry["r"] = 1
        if rec["tvs"]:
            entry["t"] = rec["tvs"]

        short = rec["short"]
        raw_name = rec["raw"]
        target = conns if is_conn else elems
        if short in target and "::" in raw_name:
            target[raw_name] = entry
        else:
            target[short] = entry

    # 108.464 Konnektorregeln verlustfrei ueber Vokabular + Zielmengen-Woerterbuch kodieren
    vocab = sorted({x for d in cr_by_conn.values() for s, ts in d.items() for x in ([s] + list(ts))})
    vidx = {x: i for i, x in enumerate(vocab)}

    tset_map: dict[tuple[int, ...], int] = {}
    tsets: list[list[int]] = []
    rules_compact: dict[str, list] = {}
    for c in sorted(cr_by_conn):
        smap = cr_by_conn[c]
        by_tt: dict[tuple[int, ...], list[int]] = defaultdict(list)
        for s in sorted(smap):
            key = tuple(sorted(vidx[t] for t in smap[s]))
            by_tt[key].append(vidx[s])
        pairs = []
        for tt in sorted(by_tt):
            if tt not in tset_map:
                tset_map[tt] = len(tsets)
                tsets.append(list(tt))
            pairs.append([sorted(by_tt[tt]), tset_map[tt]])
        rules_compact[c] = pairs

    rt_pairs = sum(len(srcs) * len(tsets[ti]) for pairs in rules_compact.values() for srcs, ti in pairs)
    unique_raw = sum(len(ts) for smap in cr_by_conn.values() for ts in smap.values())
    assert rt_pairs == unique_raw, f"Round-Trip-Fehler: {rt_pairs} != {unique_raw}"

    # Abstrakte Supertypen (in Generalisierungen oder Vokabular referenziert, aber nicht direkt konkret definiert)
    all_gens = {g for d in (elems, conns) for v in d.values() for g in v.get("g", [])}
    abstract_bases = sorted(
        x for x in (all_gens | set(vocab))
        if x not in elems and x not in conns and "::" not in x
    )

    # Property-Regeln (owner-type, property-stereotype, classifier)
    props = sorted({
        (
            _strip_ns(pr.findtext("type") or ""),
            _strip_ns(pr.findtext("stereotype") or ""),
            _strip_ns(pr.findtext("classifier") or ""),
        )
        for pr in mm.findall("./propertyRules/property")
    })

    return {
        "v": version,
        "createdOn": created_on,
        "stats": {
            "elements": len(elems),
            "connectors": len(conns),
            "abstractBases": len(abstract_bases),
            "connectorRuleTypes": len(rules_compact),
            "connectorRulePairs": rt_pairs,
            "propertyRules": len(props),
        },
        "el": dict(sorted(elems.items())),
        "cn": dict(sorted(conns.items())),
        "abs": abstract_bases,
        "vb": vocab,
        "ts": tsets,
        "cr": rules_compact,
        "pr": [list(p) for p in props],
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="ADMBw-QS-Regelset kompakt aus aramisM3-XML bauen.")
    ap.add_argument("xml", type=Path, help="Pfad zur ADMBw_rules_<ver>.xml")
    ap.add_argument("-o", "--out", type=Path, default=DEFAULT_OUT, help="Zieldatei (JSON)")
    args = ap.parse_args()

    payload = build_compact_rules(args.xml)
    encoded = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(encoded + "\n", encoding="utf-8")
    print(f"Geschrieben: {args.out} ({len(encoded):,} Bytes, Version {payload['v']})")
    print(f"Stats: {payload['stats']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
