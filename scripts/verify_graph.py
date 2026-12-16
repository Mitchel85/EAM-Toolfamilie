#!/usr/bin/env python3
"""Prüft den Auslieferungsgraphen: jeder Knoten existiert und wird wirklich gelesen.

    python3 scripts/verify_graph.py [--json bericht.json] [--md bericht.md]

Das Repo hat eine Quelle (`packages/rules`) und mehrere Auslieferungen. Die
`package.json`-Dateien beschreiben die Absicht; der native GitHub-Graph ist
hier nicht aktiv. Dieses Skript belegt, dass die Absicht im Arbeitsbaum gilt:

1. Jede Zelle hat eine `package.json` mit Namen und Version.
2. Jede deklarierte Abhängigkeit zeigt auf eine Zelle, die es gibt.
3. Die Wissensbasis-Symlinks der Apps zeigen auf `knowledge/` (keine Kopie).
4. Jedes erwartete Auslieferungsartefakt existiert und hat eine Größe.
5. Jedes Artefakt hat einen Eintrag in `dist/SHA256SUMS`, wenn `dist/` existiert.

Exit 0 = alles verbunden, Exit 1 = mindestens ein Befund.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

#: Zellen, die im Auslieferungsgraphen als Knoten erscheinen.
ZELLEN = {
    "packages/rules": "@mitchel85/eam-rules",
    "packages/core": "@mitchel85/eam-core",
    "packages/bpmn": "@mitchel85/eam-bpmn",
    "vendor": "@mitchel85/eam-vendor",
    "apps/html-suite": "eam-ai-suite",
    "apps/html-editor": "eam-suite",
    "apps/html-sichten-archiv": "eam-sichten-archiv",
    "apps/admbw-extractor/html": "eam-admbw-extractor-html",
    "apps/bpmn-studio": "eam-bpmn-studio",
    "apps/mcp": "eam-mcp",
    "apps/admbw-extractor": "eam-admbw-extractor",
    "apps/cli": "eam-ai-cli",
}

#: Erwartete Auslieferung: Datei -> Zelle, die sie erzeugt.
ARTEFAKTE = {
    "apps/html-suite/dist/EAM-AI-Suite.html": "apps/html-suite",
    "apps/html-suite/dist/EAM-AI-Suite.aspx": "apps/html-suite",
    "apps/html-editor/dist/EAM-Suite.html": "apps/html-editor",
    "apps/html-editor/dist/Model-Viewer.aspx": "apps/html-editor",
    "apps/html-sichten-archiv/dist/Sichten-Archiv.html": "apps/html-sichten-archiv",
    "apps/html-sichten-archiv/dist/Sichten-Archiv.aspx": "apps/html-sichten-archiv",
    "apps/admbw-extractor/html/dist/ADMBw-Extraktor.html": "apps/admbw-extractor/html",
    "apps/bpmn-studio/dist/BPMN-Studio.html": "apps/bpmn-studio",
    "apps/bpmn-studio/dist/BPMN-Studio.aspx": "apps/bpmn-studio",
    "apps/cli/openwebui/eam_ai_suite_openwebui.py": "apps/cli",
    "apps/cli/openwebui/eam_ai_suite_pipe.py": "apps/cli",
    "apps/mcp/eam_qea_tool.py": "apps/mcp",
    "apps/mcp/mcp_server.py": "apps/mcp",
    "packages/rules/mdg_parser.py": "packages/rules",
}

#: Dokumentationsdateien, deren genannte Release-Artefakte gegen collect_releases.py geprueft werden.
DOKU_DATEIEN = (
    "README.md",
    "docs/EAM-AI-SUITE-DOKUMENTATION.md",
    "apps/cli/openwebui/README.md",
)

#: Muster fuer Release-Artefaktnamen in der Dokumentation.
_ARTEFAKT_MUSTER = re.compile(
    r"\b("
    r"(?:EAM|Model-Viewer|Sichten-Archiv|BPMN-Studio|ADMBw-Extraktor)(?:-[A-Za-z0-9._-]+)?\.(?:zip|html|aspx)"
    r"|eam[-_][a-z0-9_-]+\.(?:zip|py)"
    r"|admbw-extraktor\.py"
    r")\b"
)

#: Interne Quelldateien, die in Doku erwaehnt werden duerfen, aber keine Release-Dateinamen sind.
_INTERNE_QUELLDATEIEN = {"eam_ai.py", "eam_suite.py", "eam_qea_tool.py"}

#: Apps, die die Wissensbasis über Symlinks lesen müssen (keine Kopien).
WISSEN_APPS = ("apps/admbw-extractor",)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def pruefe() -> dict:
    befunde: list[str] = []
    knoten: list[dict] = []
    namen: dict[str, str] = {}

    for rel, erwartet in ZELLEN.items():
        datei = ROOT / rel / "package.json"
        if not datei.is_file():
            befunde.append(f"keine package.json: {rel}")
            continue
        try:
            daten = json.loads(datei.read_text(encoding="utf-8"))
        except json.JSONDecodeError as fehler:
            befunde.append(f"package.json nicht lesbar: {rel} ({fehler})")
            continue
        if daten.get("name") != erwartet:
            befunde.append(f"Name abweichend: {rel} -> {daten.get('name')} statt {erwartet}")
        if not daten.get("version"):
            befunde.append(f"keine Version: {rel}")
        namen[daten.get("name", rel)] = rel
        knoten.append(
            {
                "path": rel,
                "name": daten.get("name"),
                "version": daten.get("version"),
                "dependencies": daten.get("dependencies", {}),
                "devDependencies": daten.get("devDependencies", {}),
            }
        )

    for k in knoten:
        for feld in ("dependencies", "devDependencies"):
            for abhaengig in k[feld]:
                if abhaengig not in namen:
                    befunde.append(f"{feld}-Abhängigkeit ohne Zelle: {k['path']} -> {abhaengig}")

    # Vendor: kanonische Quelle und lokale Kopien müssen byte-gleich sein.
    from sync_vendor import ZUORDNUNG, unterschiede  # noqa: PLC0415

    for app in sorted(ZUORDNUNG):
        befunde.extend(f"Vendor: {b}" for b in unterschiede(app))

    # Wissensbasis: Symlinks, keine Kopien
    # README.md beschreibt die Wissensbasis, ist aber selbst keine Wissensdatei.
    # Ohne die Ausnahme gilt jedes README einer Zelle als Kopie.
    wissensbasis = {
        p.name
        for p in (ROOT / "knowledge").glob("*")
        if p.is_file() and p.name.lower() not in {"readme.md"}
    }
    for rel in WISSEN_APPS:
        ordner = ROOT / rel
        for datei in sorted(ordner.iterdir()):
            if datei.name not in wissensbasis:
                continue  # eigene Dateien der Zelle (README, Prompt, package.json)
            if not datei.is_symlink():
                befunde.append(f"Kopie statt Symlink: {datei.relative_to(ROOT)}")
                continue
            ziel = (datei.parent / datei.readlink()).resolve()
            if ziel.parent.name != "knowledge":
                befunde.append(f"Symlink zeigt nicht in die Wissensbasis: {datei.relative_to(ROOT)}")

    # Auslieferungen
    artefakte: list[dict] = []
    for rel, zelle in ARTEFAKTE.items():
        datei = ROOT / rel
        if not datei.is_file():
            befunde.append(f"Artefakt fehlt: {rel} (erzeugt von {zelle})")
            continue
        artefakte.append({"path": rel, "cell": zelle, "bytes": datei.stat().st_size, "sha256": sha256(datei)})

    sums = ROOT / "dist" / "SHA256SUMS"
    if sums.is_file():
        text = sums.read_text(encoding="utf-8")
        for a in artefakte:
            name = Path(a["path"]).name
            # Quelldateien mit abweichendem Auslieferungsnamen (z. B. eam_qea_tool.py) ueber collect_releases pruefen
            if name in {"eam_qea_tool.py", "mcp_server.py", "mdg_parser.py"}:
                continue
            if name not in text:
                befunde.append(f"nicht in dist/SHA256SUMS: {name}")

    # Dokumentation vs. echte Release-Auslieferungen (kein Drift durch veraltete Paketnamen)
    import collect_releases  # noqa: PLC0415

    echte_auslieferungen = (
        {zielname for _, zielname, *_ in collect_releases.AUSLIEFERUNGEN}
        | {f"{b['name']}.zip" for b in collect_releases.APP_ZIPS}
        | {"eam-ai-suite-python.zip", collect_releases.STARTSEITE}
    )
    for rel_doku in DOKU_DATEIEN:
        doku_pfad = ROOT / rel_doku
        if not doku_pfad.is_file():
            continue
        doku_text = doku_pfad.read_text(encoding="utf-8")
        for treffer in sorted(set(_ARTEFAKT_MUSTER.findall(doku_text))):
            if treffer in _INTERNE_QUELLDATEIEN:
                continue
            if treffer not in echte_auslieferungen:
                befunde.append(f"Doku nennt nicht ausgeliefertes Artefakt: {treffer} ({rel_doku})")

    return {"knoten": knoten, "artefakte": artefakte, "befunde": befunde, "ok": not befunde}


def als_markdown(bericht: dict) -> str:
    zeilen = ["# Auslieferungsgraph", ""]
    zeilen.append(f"Stand: {len(bericht['knoten'])} Zellen, {len(bericht['artefakte'])} Artefakte, "
                  f"{len(bericht['befunde'])} Befund(e).")
    zeilen += ["", "| Zelle | Name | Version | abhängig von |", "|---|---|---|---|"]
    for k in bericht["knoten"]:
        deps = [*k["dependencies"], *k.get("devDependencies", {})]
        deps_text = ", ".join(f"`{d}`" for d in deps) or "—"
        zeilen.append(f"| `{k['path']}` | {k['name']} | {k['version']} | {deps_text} |")
    zeilen += ["", "| Artefakt | Bytes | SHA-256 |", "|---|---|---|"]
    for a in bericht["artefakte"]:
        zeilen.append(f"| `{a['path']}` | {a['bytes']} | `{a['sha256'][:16]}…` |")
    if bericht["befunde"]:
        zeilen += ["", "## Befunde", ""] + [f"- {b}" for b in bericht["befunde"]]
    else:
        zeilen += ["", "Kein Befund: jede Zelle vorhanden, jede Kante aufgelöst, jede Auslieferung gebaut."]
    return "\n".join(zeilen) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Auslieferungsgraph prüfen.")
    ap.add_argument("--json", help="Bericht als JSON schreiben")
    ap.add_argument("--md", help="Bericht als Markdown schreiben")
    args = ap.parse_args()
    bericht = pruefe()
    if args.json:
        Path(args.json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.json).write_text(json.dumps(bericht, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")
    if args.md:
        Path(args.md).parent.mkdir(parents=True, exist_ok=True)
        Path(args.md).write_text(als_markdown(bericht), encoding="utf-8", newline="\n")
    for b in bericht["befunde"]:
        print(f"BEFUND: {b}")
    print(f"{len(bericht['knoten'])} Zellen, {len(bericht['artefakte'])} Artefakte, "
          f"{len(bericht['befunde'])} Befund(e)")
    return 0 if bericht["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
