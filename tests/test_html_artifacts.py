"""Die beiden HTML-Auslieferungen sind eigenständige Altwerkzeuge.

Kein gemeinsamer UI-Kern, keine per CSS versteckten Reiter: Jede Datei hat
ihren eigenen Quellstand, ihre eigene Größe, ihren eigenen Titel und ihre
eigenen Funktionsmarker. Der Test baut beide aus den Quellen und prüft
genau das.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
with (ROOT / "packages" / "core" / "pyproject.toml").open("rb") as _fh:
    FAMILY_VERSION = str(tomllib.load(_fh)["project"]["version"]).strip()
APPS = {
    "html-suite": {
        "product": "KI-Modellierung & Analyse-Unterstützung",
        "version": f"v{FAMILY_VERSION}",
        "title": "KI-Modellierung &amp; Analyse-Unterstützung (NAFv4 / ADMBw)",
        "bytes": 4_123_932,
        "min_size": 3_000_000,
        "max_size": 4_200_000,
        "markers": ("window.KI", "var EDIT =", "var MERGE", "var STDIMPORT =", "function openAny(", "function exportXmi(", "syncToApp", "applyLive", "testApi", "projectVirtualViewJS", "runJsImpactAnalysis", "openBpmnView", "applyStekaFilter", "toggleIncludeUnusedSteka", "openAnalysisQuestionsModal", "addGlobalSearchField", "graphExpandNeighbors", "initFixedDropdowns", "expandCompactQsRules", "ensureStereoXref", "normalizeConnType"),
        "forbidden": ("auf dem Handy", "Dunkles Design", "toggleTheme", "themeBtn", "v9.1", "{{VERSION}}", "deepseek-flash"),
    },
    "html-editor": {
        "product": "EAM Suite",
        "version": f"v{FAMILY_VERSION}",
        "title": "EAM Suite — QEA-Architekturen analysieren, erkunden, bearbeiten &amp; exportieren",
        "bytes": 1_884_923,
        "min_size": 1_000_000,
        "max_size": 2_100_000,
        "markers": ("var EDIT =", "var MERGE", "var ISSUE =", "var STDIMPORT =", "function openAny(", "function exportXmi(", "projectVirtualViewJS", "runJsImpactAnalysis", "openBpmnView", "applyStekaFilter", "toggleIncludeUnusedSteka", "openAnalysisQuestionsModal", "addGlobalSearchField", "graphExpandNeighbors", "initFixedDropdowns", "expandCompactQsRules", "navBack", "selToggleElement", "openSelectionInGraph", "impTypeahead", "computeGraphViewBox", "buildHumanAnalysisAnswer", "switchSichtenSubtab"),
        "forbidden": ("window.KI", "var DIAG =", "BPMN.modus", "part7_bpmn", "buildArchitectureWithViews", "Textabdeckung prüfen", "onCoverageFileChosen", "openSourceRefModal", "missingSourceRef", "auf dem Handy", "Dunkles Design", "toggleTheme", "themeBtn", "v8.6", "v9.1", "ADMBw QEA Analyzer v4.0", "{{VERSION}}", "EAM_AI_Suite_Pfad_"),
    },
    "html-sichten-archiv": {
        "product": "Sichten-Archiv",
        "version": f"v{FAMILY_VERSION}",
        "title": "Sichten-Archiv — QEA verkleinern ohne Datenverlust",
        "bytes": 952_633,
        "min_size": 700_000,
        "max_size": 1_500_000,
        "markers": ("Sichten-Archiv", "t_diagram", "t_diagramobjects", "t_diagramlinks"),
        "forbidden": ("window.KI", "{{VERSION}}"),
    },
}


def _manifest(app: str) -> dict:
    return json.loads((ROOT / "apps" / app / "app.json").read_text(encoding="utf-8"))


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


@pytest.fixture(scope="session")
def gebaut() -> dict[str, dict]:
    ergebnis: dict[str, dict] = {}
    for app in APPS:
        subprocess.run(
            [sys.executable, "scripts/build_legacy_app.py", f"apps/{app}"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        manifest = _manifest(app)
        html = ROOT / "apps" / app / "dist" / manifest["output"]
        aspx = ROOT / "apps" / app / "dist" / manifest["aspx"]
        ergebnis[app] = {"html": html, "aspx": aspx, "manifest": manifest}
    # Die englische Fassung gehört zum Manifest und wird wie in der CI
    # mitgebaut; der danach erneute Alt-Bau stellt den deutschen Stand her
    # und räumt die Arbeitsdateien des Übersetzungslaufs auf.
    subprocess.run(
        [sys.executable, "apps/html-editor/build_english.py"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    subprocess.run(
        [sys.executable, "scripts/build_legacy_app.py", "apps/html-editor"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    return ergebnis


def test_bau_ist_deterministisch(gebaut: dict[str, dict]) -> None:
    for app, dateien in gebaut.items():
        vorher = _sha(dateien["html"])
        subprocess.run(
            [sys.executable, "scripts/build_legacy_app.py", f"apps/{app}"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        assert _sha(dateien["html"]) == vorher, f"{app}: zwei Bauten unterscheiden sich"


def test_zwei_verschiedene_werkzeuge(gebaut: dict[str, dict]) -> None:
    groessen = {app: d["html"].stat().st_size for app, d in gebaut.items()}
    hashes = {app: _sha(d["html"]) for app, d in gebaut.items()}
    assert len(set(hashes.values())) == len(APPS)
    assert max(groessen.values()) > 2 * min(groessen.values())
    for app, regeln in APPS.items():
        assert regeln["min_size"] <= groessen[app] <= regeln["max_size"], app
    assert groessen["html-sichten-archiv"] < groessen["html-editor"] < groessen["html-suite"]


def test_titel_und_versionen(gebaut: dict[str, dict]) -> None:
    for app, regeln in APPS.items():
        text = gebaut[app]["html"].read_text(encoding="utf-8")
        assert f"<title>{regeln['title']}</title>" in text, app
        assert regeln["version"] in text, app
        assert "(EXPERIMENTELL)" not in text.split("</h1>", 1)[0], app


def test_groessen_sind_festgehalten(gebaut: dict[str, dict]) -> None:
    for app, regeln in APPS.items():
        assert gebaut[app]["html"].stat().st_size == regeln["bytes"], app


def test_funktionsmarker_sind_getrennt(gebaut: dict[str, dict]) -> None:
    for app, regeln in APPS.items():
        text = gebaut[app]["html"].read_text(encoding="utf-8")
        for marker in regeln["markers"]:
            assert marker in text, f"{app}: Marker fehlt: {marker}"
        for marker in regeln["forbidden"]:
            assert marker not in text, f"{app}: verbotener Marker vorhanden: {marker}"


def test_suite_legt_modelle_zusammen(gebaut: dict[str, dict]) -> None:
    """Die Suite kann an ein vorhandenes Modell anknuepfen (Name + Stereotyp)."""
    text = gebaut["html-suite"]["html"].read_text(encoding="utf-8")
    assert "function mergeModels(" in text
    assert "mergeModels: mergeModels" in text
    assert 'id="ki-continue"' in text
    assert "An vorhandenes Modell anknüpfen" in text


def test_aspx_hat_bom_und_gleichen_inhalt(gebaut: dict[str, dict]) -> None:
    for app, dateien in gebaut.items():
        roh = dateien["aspx"].read_bytes()
        assert roh[:3] == b"\xef\xbb\xbf", app
        assert b"<%" not in roh, app
        aspx_brand = dateien["manifest"].get("aspxBrand")
        if aspx_brand:
            aspx_text = roh[3:].decode("utf-8")
            html_text = dateien["html"].read_text(encoding="utf-8")
            assert f"<title>{aspx_brand} " in aspx_text, app
            assert f"<h1>🤝 {aspx_brand} " in aspx_text, app
            assert f"<b>{aspx_brand} v" in aspx_text, app
            assert re.findall(r"<script[^>]*>.*?</script>", aspx_text, flags=re.S) == re.findall(
                r"<script[^>]*>.*?</script>", html_text, flags=re.S
            ), f"{app}: ASPX-Skripte weichen von HTML ab"
        else:
            assert roh[3:] == dateien["html"].read_bytes(), app


def test_keine_externen_ressourcen(gebaut: dict[str, dict]) -> None:
    for app, dateien in gebaut.items():
        text = dateien["html"].read_text(encoding="utf-8")
        assert not re.search(r"""(?:src|href)\s*=\s*['"]?https?://""", text, re.I), app
        assert not re.search(r"url\(\s*https?://", text, re.I), app


def test_herkunft_steht_im_manifest() -> None:
    for app in APPS:
        manifest = _manifest(app)
        assert manifest["sourceRepo"].startswith("Mitchel85/")
        assert len(manifest["sourceCommit"]) == 7
        assert manifest["kind"] == "standalone"
        assert manifest["sourceNote"], app


def test_quellbaum_ist_unveraendert() -> None:
    for app in APPS:
        manifest = _manifest(app)
        digest = hashlib.sha256()
        dateien = sorted(
            p for p in (ROOT / "apps" / app / "src").rglob("*")
            if p.is_file() and "__pycache__" not in p.parts
        )
        for pfad in dateien:
            digest.update(pfad.relative_to(ROOT / "apps" / app).as_posix().encode())
            digest.update(b"\0")
            digest.update(pfad.read_bytes())
        assert digest.hexdigest() == manifest["sourceTreeSha256"], app


def test_kein_gemeinsamer_ui_kern_mehr() -> None:
    assert not (ROOT / "packages" / "ui").exists()
    for app in APPS:
        manifest = _manifest(app)
        assert "tabs" not in manifest
        assert "allowCreate" not in manifest
        assert manifest["output"] != manifest["aspx"]


def test_app_dist_enthaelt_nur_das_manifest(gebaut: dict[str, dict]) -> None:
    for app, dateien in gebaut.items():
        extra = set(dateien["manifest"].get("extra", []))
        erlaubt = {dateien["html"].name, dateien["aspx"].name} | extra
        vorhanden = {p.name for p in (ROOT / "apps" / app / "dist").iterdir()}
        assert vorhanden == erlaubt, f"{app}: {sorted(vorhanden - erlaubt)}"


def test_suite_laedt_standardelemente(gebaut: dict[str, dict]) -> None:
    """Katalog laden und zuordnen: die Kennung kommt aus dem Katalog, nie berechnet."""
    html = gebaut["html-suite"]["html"].read_text(encoding="utf-8")
    assert "function loadCatalogBytes(" in html
    assert "loadCatalogBytes: loadCatalogBytes" in html
    assert 'id="ki-katalog-file"' in html
    assert "Katalog laden" in html
    assert "STANDARDELEMENTE AUS DEM KATALOG" in html


def test_suite_arbeitet_iterativ_mit_pause_und_fortsetzung(gebaut: dict[str, dict]) -> None:
    """Lange Texte laufen abschnittsweise, mit Pause und gespeichertem Laufstand."""
    html = gebaut["html-suite"]["html"].read_text(encoding="utf-8")
    for marker in (
        'id="ki-pause"',
        'id="ki-charge"',
        "function pauseSekunden()",
        "function inTeilenHolen(set, sysMsg, text, grenze, pause)",
        "function runSpeichern(",
        "function runLaden(",
        "Zugriffslimit/Serverfehler",
        "resetRun: resetRun",
    ):
        assert marker in html, marker


def test_editor_issue_writer_schreibt_befunde_in_qea(gebaut: dict[str, dict], tmp_path: Path) -> None:
    """Der Befund-Schreiber (part5b_issue.js) legt Issue-Elemente und betrifft-Kanten an."""
    import os
    import qea_writer  # type: ignore[import-not-found]

    env = dict(os.environ, ISSUE_TEST_OUT_DIR=str(tmp_path))
    standard_masc = ROOT / "packages" / "core" / "fixtures" / "Musterarchitektur_MASC.qea"
    if not env.get("MASC_QEA_PATH") and not standard_masc.is_file():
        mini_qea = qea_writer.write_qea(
            {
                "ir_version": 1,
                "packages": [{"path": "Demo", "name": "Demo"}],
                "elements": [
                    {
                        "package": "Demo",
                        "name": "BeispielDienst",
                        "stereotype": "ServiceSpecification",
                        "ea_type": "Class",
                    }
                ],
                "connectors": [],
                "diagrams": [],
            },
            tmp_path / "mini.qea",
        )
        env["MASC_QEA_PATH"] = str(mini_qea)
    ergebnis = subprocess.run(
        ["node", "--no-wasm-tier-up", "apps/html-editor/test_issue_writer.js"],
        cwd=ROOT,
        env=env,
        check=True,
        capture_output=True,
        text=True,
        timeout=60,
    )
    daten = json.loads(ergebnis.stdout.strip().splitlines()[-1])
    assert daten["angelegt"] == 2
    assert Path(daten["datei"]).is_file()


def test_natives_archimate_vermeidet_mdg_fehlalarme(gebaut: dict[str, dict]) -> None:
    """Native ArchiMate-3.2-Modelle werden erkannt und nicht gegen ADMBw/UAF-MDG geprüft."""
    for app in ("html-suite", "html-editor"):
        html = gebaut[app]["html"].read_text(encoding="utf-8")
        assert "dbArch.__x.nativeArchimate = isNativeArchimate;" in html, app
        assert "var isNativeArchimate =" in html, app
        assert "eam-ai archimate-check" in html, app


def test_suite_chat_live_sync_und_nl_ausbau(gebaut: dict[str, dict]) -> None:
    """Nach dem KI-Bau: Live-Sync in die App, Direkt-Buttons, Chat with Data & NL-Ausbau."""
    html = gebaut["html-suite"]["html"].read_text(encoding="utf-8")
    for marker in (
        "function syncToApp(",
        "function openInTab(",
        "KI.openInTab('qa')",
        "KI.openInTab('graph')",
        "KI.openInTab('qs')",
        "function applyLive(",
        "NL.applyLive()",
        "op.op === 'add_package'",
        "op.op === 'add_element'",
        'id="ki-ctx"',
        "function ctxProfile()",
    ):
        assert marker in html, f"Suite-Marker fehlt: {marker}"


def test_browser_archimate_matrix_diff_undo_repair_und_coverage(gebaut: dict[str, dict]) -> None:
    """Beide Browser-Suiten enthalten ArchiMate-3.2-Matrix, Auto-Repair, Diff & Undo; Textabdeckung/Quellbeleg nur in KI-Suite."""
    for app in ("html-suite", "html-editor"):
        html = gebaut[app]["html"].read_text(encoding="utf-8")
        for marker in (
            "function validateArchimate(",
            "function proposeRepairs(",
            "function diffModels(",
            "function openDiffModal(",
            "function openRepairPreviewModal(",
            "function undoLive(",
            "function applyStekaFilter(",
        ):
            assert marker in html, f"{app}: Browser-Optimierungsmarker fehlt: {marker}"
    suite_html = gebaut["html-suite"]["html"].read_text(encoding="utf-8")
    for ki_marker in ("function evaluateCoverage(", "openSourceRefModal"):
        assert ki_marker in suite_html, f"html-suite: KI-Marker fehlt: {ki_marker}"



