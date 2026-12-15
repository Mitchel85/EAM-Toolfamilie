#!/usr/bin/env python3
"""Einzige Quelle der Wahrheit fuer die Familien-Version der EAM Toolfamilie.

    python3 scripts/sync_version.py --write
    python3 scripts/sync_version.py --check

Fuehrende Quelle ist ``packages/core/pyproject.toml`` (``[project].version``).
Dieses Skript haelt alle Manifeste (12 ``package.json``-Zellen, 5 ``app.json``),
Python-Module (``eam_ai.__version__``, ``mcp_stdio``, ``packages/bpmn``) und
Open-WebUI-Header synchron und prueft gegenueber ``CHANGELOG.md`` sowie gegen
veraltete Einzel-App-Nummern (``v9.1``, ``v8.6``, ``3.14.0``).

HTML-Auslieferungen lesen ``read_version()`` bzw. ``pyproject.toml`` direkt beim
Bauen ueber den Platzhalter ``{{VERSION}}``.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PYPROJECT = ROOT / "packages" / "core" / "pyproject.toml"
CHANGELOG = ROOT / "packages" / "core" / "CHANGELOG.md"

SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")

#: Alle 12 Zellen-Manifeste (``package.json``) im Monorepo.
PACKAGE_JSONS: tuple[str, ...] = (
    "packages/core/package.json",
    "packages/bpmn/package.json",
    "packages/rules/package.json",
    "vendor/package.json",
    "apps/cli/package.json",
    "apps/mcp/package.json",
    "apps/html-suite/package.json",
    "apps/html-editor/package.json",
    "apps/html-sichten-archiv/package.json",
    "apps/bpmn-studio/package.json",
    "apps/admbw-extractor/package.json",
    "apps/admbw-extractor/html/package.json",
)

#: Alle 5 Browser-App-Manifeste (``app.json``).
APP_JSONS: tuple[str, ...] = (
    "apps/html-suite/app.json",
    "apps/html-editor/app.json",
    "apps/html-sichten-archiv/app.json",
    "apps/bpmn-studio/app.json",
    "apps/admbw-extractor/html/app.json",
)

#: Textdateien mit einer synchronisierten Versionszeile: (Pfad, Regex, Ersatz-Template).
TEXT_ZIELE: tuple[tuple[str, str, str], ...] = (
    (
        "packages/core/eam_ai.py",
        r'(?m)^(__version__\s*=\s*")[^"]+(")$',
        r'\g<1>{version}\g<2>',
    ),
    (
        "packages/core/mcp_stdio.py",
        r'(def dispatch_request\([^)]*version:\s*str\s*=\s*")[^"]+(")',
        r'\g<1>{version}\g<2>',
    ),
    (
        "packages/bpmn/__init__.py",
        r'(?m)^(__version__\s*=\s*")[^"]+(")$',
        r'\g<1>{version}\g<2>',
    ),
    (
        "apps/cli/openwebui/eam_ai_suite_openwebui.py",
        r'(?m)^(version:\s*)\S+$',
        r'\g<1>{version}',
    ),
    (
        "apps/cli/openwebui/eam_ai_suite_pipe.py",
        r'(?m)^(version:\s*)\S+$',
        r'\g<1>{version}',
    ),
)

#: Veraltete Einzel-App-Nummern, die in aktiven Quellen/Katalogen nicht mehr
#: vorkommen duerfen.
VERALTETE_NUMMERN: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("scripts/collect_releases.py", ("v9.1", "v8.6", "Sichten-Archiv v1.0")),
    ("scripts/make_workflow_image.py", ("HTML · 9.1", "HTML · 8.6", "HTML · 1.0")),
    ("apps/html-suite/src/part1_head_body.html", ("v9.1",)),
    ("apps/html-suite/src/part2_app_core.js", ("v9.1",)),
    ("apps/html-suite/src/part4_path.js", ("v9.1",)),
    ("apps/html-editor/src/part1_head_body.html", ("v8.6", "v9.1")),
    ("apps/html-editor/src/part2_app_core.js", ("v4.0", "v8.6", "v9.1", "ADMBw QEA Analyzer")),
    ("apps/html-editor/src/part4_path.js", ("v8.6", "v9.1", "EAM AI Suite")),
    ("apps/html-sichten-archiv/src/app.html", ('class="badge">v1.0<',)),
    ("apps/bpmn-studio/build.py", ('VERSION = "3.14.0"',)),
)


def read_version() -> str:
    """Liest die fuehrende Familien-Version aus ``packages/core/pyproject.toml``."""
    with PYPROJECT.open("rb") as handle:
        ver = str(tomllib.load(handle)["project"]["version"]).strip()
    if not SEMVER_RE.fullmatch(ver):
        raise SystemExit(f"Ungueltige SemVer-Version in {PYPROJECT}: {ver!r}")
    return ver


def _sync_json(rel: str, version: str, *, write: bool) -> list[str]:
    pfad = ROOT / rel
    if not pfad.is_file():
        return [f"FEHLT: {rel}"]
    daten = json.loads(pfad.read_text(encoding="utf-8"))
    if daten.get("version") == version:
        return []
    alt = daten.get("version")
    if write:
        daten["version"] = version
        pfad.write_text(
            json.dumps(daten, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
            newline="\n",
        )
        return [f"aktualisiert: {rel} ({alt!r} -> {version!r})"]
    return [f"ABWEICHUNG: {rel} hat version={alt!r}, erwartet {version!r}"]


def _sync_text(rel: str, muster: str, ersatz: str, version: str, *, write: bool) -> list[str]:
    pfad = ROOT / rel
    if not pfad.is_file():
        return [f"FEHLT: {rel}"]
    roh = pfad.read_text(encoding="utf-8")
    neu, anzahl = re.subn(muster, ersatz.format(version=version), roh, count=1)
    if anzahl != 1:
        return [f"MUSTER NICHT GEFUNDEN: {rel}"]
    if neu == roh:
        return []
    if write:
        pfad.write_text(neu, encoding="utf-8", newline="\n")
        return [f"aktualisiert: {rel} -> {version}"]
    return [f"ABWEICHUNG: {rel} stimmt nicht mit {version} ueberein"]


def _pruefe_changelog(version: str) -> list[str]:
    if not CHANGELOG.is_file():
        return [f"FEHLT: {CHANGELOG.relative_to(ROOT)}"]
    text = CHANGELOG.read_text(encoding="utf-8")
    if not re.search(rf"^## {re.escape(version)} - \d{{4}}-\d{{2}}-\d{{2}}$", text, re.MULTILINE):
        return [f"ABWEICHUNG: {CHANGELOG.relative_to(ROOT)} hat keinen Abschnitt '## {version} - YYYY-MM-DD'"]
    return []


def _pruefe_altnummern() -> list[str]:
    befunde: list[str] = []
    for rel, verboten in VERALTETE_NUMMERN:
        pfad = ROOT / rel
        if not pfad.is_file():
            continue
        text = pfad.read_text(encoding="utf-8")
        for token in verboten:
            if token in text:
                befunde.append(f"ALTNUMMER: {rel} enthaelt noch {token!r}")
    return befunde


def run(*, write: bool) -> tuple[str, list[str]]:
    version = read_version()
    meldungen: list[str] = []
    for rel in (*PACKAGE_JSONS, *APP_JSONS):
        meldungen.extend(_sync_json(rel, version, write=write))
    for rel, muster, ersatz in TEXT_ZIELE:
        meldungen.extend(_sync_text(rel, muster, ersatz, version, write=write))
    if not write:
        meldungen.extend(_pruefe_changelog(version))
        meldungen.extend(_pruefe_altnummern())
    return version, meldungen


def main() -> int:
    ap = argparse.ArgumentParser(description="Familien-Version synchronisieren oder pruefen.")
    ap.add_argument("--write", action="store_true", help="Version aus pyproject.toml ueberall eintragen")
    ap.add_argument("--check", action="store_true", help="nur pruefen, nichts schreiben")
    args = ap.parse_args()
    if args.write == args.check:
        ap.error("genau eines von --check oder --write angeben")

    version, meldungen = run(write=args.write)
    if args.write:
        if meldungen:
            for m in meldungen:
                print(m)
        else:
            print(f"alle {len(PACKAGE_JSONS) + len(APP_JSONS) + len(TEXT_ZIELE)} Dateien bereits auf {version}")
        return 0

    if meldungen:
        for m in meldungen:
            print(m)
        return 1
    gesamt = len(PACKAGE_JSONS) + len(APP_JSONS) + len(TEXT_ZIELE)
    print(f"Version {version} einheitlich ueber {gesamt} Manifeste/Module + CHANGELOG.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
