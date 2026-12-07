"""Regressionstests fuer 2-Byte-CMap-PDFs (Identity-H / wkhtmltopdf) und Chargen-Fortschritt."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CORE = ROOT / "packages" / "core"
if str(CORE) not in sys.path:
    sys.path.insert(0, str(CORE))

import extract  # noqa: E402
import pdf_text  # noqa: E402


def test_parse_cmap_preserves_2byte_width_for_small_subset_font() -> None:
    """Ein Subset-Font mit < 256 Glyphen hat max(code) <= 0xFF, bleibt aber 2-Byte."""
    cmap_stream = (
        b"1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n"
        b"5 beginbfchar\n"
        b"<0000> <0000>\n"
        b"<0001> <004D>\n"
        b"<0002> <0041>\n"
        b"<0003> <0053>\n"
        b"<0004> <0043>\n"
        b"endbfchar\n"
    )
    table = pdf_text._parse_cmap(cmap_stream)
    assert getattr(table, "width", 1) == 2
    decoded = pdf_text._decode_with(table, b"\x00\x01\x00\x02\x00\x03\x00\x04")
    assert decoded == "MASC"
    assert "\x00" not in decoded


def test_extract_from_stream_keeps_horizontal_td_on_same_word() -> None:
    """Horizontales Kerning ``tx 0 Td`` darf keine Leerzeichen/Zeilenumbrueche einfuegen."""
    cmap_stream = (
        b"1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n"
        b"5 beginbfchar\n"
        b"<0001> <004D>\n"
        b"<0002> <0041>\n"
        b"<0003> <0053>\n"
        b"<0004> <0043>\n"
        b"<0005> <0009>\n"
        b"endbfchar\n"
    )
    table = pdf_text._parse_cmap(cmap_stream)
    stream = (
        b"BT\n"
        b"/F7 20 Tf 1 0 0 -1 0 0 Tm\n"
        b"10 -100 Td <0001> Tj\n"
        b"15 0 Td <0002> Tj\n"
        b"14 0 Td <0003> Tj\n"
        b"14 0 Td <0004> Tj\n"
        b"10 0 Td <0005> Tj\n"
        b"10 0 Td <0001> Tj\n"
        b"15 0 Td <0002> Tj\n"
        b"ET"
    )
    text = pdf_text._normalise(pdf_text._extract_from_stream(stream, {"F7": table}, {}))
    assert text == "MASC MA"
    assert "\x00" not in text


def test_extract_batched_emits_progress_callback() -> None:
    """Chargen-Extraktion meldet Start und Abschluss jeder Charge ueber on_progress."""
    rules = extract.rulebook_from_mapping(
        {
            "version": 1,
            "technology": {"name": "Test", "version": "1.0"},
            "elementStereotypes": [
                {"name": "System", "metaclass": "Class", "abstract": False}
            ],
            "connectorRules": [],
        }
    )
    backend = extract.StaticBackend(
        ['{"elements":[{"name":"Alpha","stereotype":"System","notes":"N","source_ref":"D1-S1","confidence":0.9}],"connectors":[]}'],
        repeat_last=True,
    )
    long_text = "\n\n".join(f"Absatz {i}: System Alpha verarbeitet Datenpaket {i}." for i in range(1, 60))
    events: list[str] = []
    res = extract.extract_batched(
        [long_text],
        rules=rules,
        backend=backend,
        budget_chars=800,
        threshold_chars=800,
        on_progress=events.append,
    )
    assert len(res.elements) == 1
    assert any("Charge 1/" in e and "..." in e for e in events)
    assert any("Charge 1/" in e and "fertig:" in e for e in events)
