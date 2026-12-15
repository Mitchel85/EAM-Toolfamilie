"""Einheitliche Familien-Version ueber das gesamte Monorepo.

Fuehrende Quelle ist ``packages/core/pyproject.toml`` (``[project].version``).
Dieser Test verhindert, dass einzelne Apps, Manifeste, HTML-Auslieferungen,
Open-WebUI-Skripte oder GitHub Pages jemals wieder auseinanderlaufen.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import sync_version  # noqa: E402


def test_sync_version_check_ist_gruen() -> None:
    ergebnis = subprocess.run(
        [sys.executable, "scripts/sync_version.py", "--check"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert ergebnis.returncode == 0, ergebnis.stdout + ergebnis.stderr


def test_alle_manifeste_tragen_die_familienversion() -> None:
    ver = sync_version.read_version()
    for rel in (*sync_version.PACKAGE_JSONS, *sync_version.APP_JSONS):
        daten = json.loads((ROOT / rel).read_text(encoding="utf-8"))
        assert daten.get("version") == ver, f"{rel}: {daten.get('version')!r} != {ver!r}"


def test_gebaute_html_auslieferungen_tragen_familienversion() -> None:
    ver = sync_version.read_version()
    kandidaten = (
        ROOT / "apps" / "html-suite" / "dist" / "EAM-AI-Suite.html",
        ROOT / "apps" / "html-editor" / "dist" / "EAM-Suite.html",
        ROOT / "apps" / "html-editor" / "dist" / "EAM-Suite-en.html",
        ROOT / "apps" / "html-sichten-archiv" / "dist" / "Sichten-Archiv.html",
        ROOT / "apps" / "bpmn-studio" / "dist" / "BPMN-Studio.html",
        ROOT / "apps" / "admbw-extractor" / "html" / "dist" / "ADMBw-Extraktor.html",
    )
    for pfad in kandidaten:
        if not pfad.is_file():
            continue
        text = pfad.read_text(encoding="utf-8")
        assert "{{VERSION}}" not in text, f"{pfad.name}: unaufgeloester Platzhalter"
        assert f"v{ver}" in text, f"{pfad.name}: v{ver} fehlt"
        for alt in ("v9.1", "v8.6", "ADMBw QEA Analyzer v4.0", "3.14.0"):
            assert alt not in text, f"{pfad.name}: Altnummer {alt!r} gefunden"


def test_startseite_traegt_familienversion() -> None:
    start = ROOT / "dist" / "START-HIER.html"
    if not start.is_file():
        return
    ver = sync_version.read_version()
    text = start.read_text(encoding="utf-8")
    assert f"Release {ver}" in text
    assert f"v{ver}" in text
    for alt in ("v9.1", "v8.6", "3.14.0"):
        assert alt not in text, f"START-HIER.html: Altnummer {alt!r} gefunden"
