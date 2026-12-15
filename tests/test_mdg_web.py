"""Der ADMBw Extraktor bleibt die eigenständige Browser-Fassung.

Die Platform liefert den Parser mit Datei-Upload, fünf Ansichten und sechs
Exporten aus. Der Test hält fest, dass `dist/` wirklich die alte Fassung ist
und nicht wieder durch eine reine Tabellen-Seite ersetzt wird.
"""

from __future__ import annotations

import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "apps" / "admbw-extractor" / "html" / "index.html"
OUT = ROOT / "apps" / "admbw-extractor" / "html" / "dist" / "ADMBw-Extraktor.html"
PYPROJECT = ROOT / "packages" / "core" / "pyproject.toml"


PROMPT = ROOT / "apps" / "admbw-extractor" / "ADMBw-Prompt.md"


def test_auslieferung_ist_die_alte_fassung() -> None:
    if not OUT.is_file():
        pytest.skip("ADMBw Extraktor nicht gebaut")
    with PYPROJECT.open("rb") as fh:
        family_version = str(tomllib.load(fh)["project"]["version"]).strip()
    # Master-Prompt und Familien-Version werden beim Bauen eingesetzt; sonst byte-gleich.
    erwartet = (
        SRC.read_text(encoding="utf-8")
        .replace("{{MASTER_PROMPT}}", PROMPT.read_text(encoding="utf-8").strip("\n"), 1)
        .replace("{{VERSION}}", family_version)
    )
    assert OUT.read_text(encoding="utf-8") == erwartet
    assert "{{MASTER_PROMPT}}" not in OUT.read_text(encoding="utf-8")
    assert "{{VERSION}}" not in OUT.read_text(encoding="utf-8")
    assert f"v{family_version}" in OUT.read_text(encoding="utf-8")
    text = OUT.read_text(encoding="utf-8")
    assert 'id="file"' in text
    for ansicht in ("Stereotype", "Topologie", "Viewpoints", "Tag-Typen", "Stereotyp-Tags"):
        assert ansicht in text
    assert "downloadAll" in text
    assert "downloadMd" in text
    assert "6 Regeldateien" in text


def test_master_prompt_ist_downloadbar() -> None:
    """Der Prompt des ehemaligen Extraktors ist optionaler Teil des Parsers."""
    if not OUT.is_file():
        pytest.skip("ADMBw Extraktor nicht gebaut")
    text = OUT.read_text(encoding="utf-8")
    assert "downloadPrompt" in text
    assert "ADMBw-Prompt.md" in text
    # Der Text steht vollstaendig in der Datei, nicht nur ein Verweis.
    prompt = PROMPT.read_text(encoding="utf-8").strip("\n")
    assert prompt in text
