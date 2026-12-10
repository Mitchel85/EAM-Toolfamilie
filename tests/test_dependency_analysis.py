from __future__ import annotations

import json
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CORE = ROOT / "packages" / "core"
if str(CORE) not in sys.path:
    sys.path.insert(0, str(CORE))

import dependency_analysis  # noqa: E402
import webui  # noqa: E402


def _arch_a() -> dict:
    return {
        "name": "Architektur_A",
        "elements": [
            {"id": "a1", "guid": "{11111111-2222-3333-4444-555555555555}", "name": "MASC Kern", "stereotype": "System", "package": "P2", "tags": {"source_ref": "Handbuch A Kap. 2"}},
            {"id": "a2", "guid": "{AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE}", "name": "Lagedienst", "stereotype": "ServiceSpecification", "package": "S1", "tags": {"source_ref": "Handbuch A Kap. 3"}},
            {"id": "a3", "name": "Funknetz", "stereotype": "System", "package": "P2", "tags": {}},
        ],
        "connectors": [
            {"source": "a1", "target": "a2", "stereotype": "ServiceProvision"},
            {"source": "a3", "target": "a1", "stereotype": "ResourceExchange"},
        ],
    }


def _arch_b() -> dict:
    return {
        "name": "Architektur_B",
        "elements": [
            {"id": "b1", "guid": "{AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE}", "name": "Lagedienst", "stereotype": "ServiceSpecification", "package": "S1", "tags": {"source_ref": "Handbuch B Kap. 1"}},
            {"id": "b2", "name": "Lagefuehrung", "stereotype": "Capability", "package": "C1", "tags": {"source_ref": "Handbuch B Kap. 4"}},
            {"id": "b3", "name": "Funknetz", "stereotype": "System", "package": "P2", "tags": {}},
        ],
        "connectors": [
            {"source": "b1", "target": "b2", "stereotype": "Exhibits"},
            {"source": "b3", "target": "b2", "stereotype": "MapsToCapability"},
        ],
    }


def test_multi_arch_bridges_and_cross_impact() -> None:
    graph = dependency_analysis.load_unified_graph(
        [("Arch_A.json", _arch_a()), ("Arch_B.json", _arch_b())],
        include_name_bridges=True,
    )
    bridge_map = {b["name"]: b["bridge_type"] for b in graph["bridges"]}
    assert bridge_map["Lagedienst"] == "EXACT_GUID"
    assert bridge_map["Funknetz"] == "NAME_STEREO"

    # Strenger Modus ohne Namensbruecken
    strict_graph = dependency_analysis.load_unified_graph(
        [("Arch_A.json", _arch_a()), ("Arch_B.json", _arch_b())],
        include_name_bridges=False,
    )
    strict_map = {b["name"]: b["bridge_type"] for b in strict_graph["bridges"]}
    assert strict_map == {"Lagedienst": "EXACT_GUID"}

    # Cross-Architektur Downstream-Impact von MASC Kern (Arch A) -> Lagefuehrung (Arch B) ueber Lagedienst (EXACT_GUID)
    imp = dependency_analysis.analyze_impact(graph, "MASC Kern", max_depth=4)
    assert imp["ok"] is True
    dn_names = [x["target_name"] for x in imp["downstream"]]
    assert "Lagedienst" in dn_names
    assert "Lagefuehrung" in dn_names
    lf = next(x for x in imp["downstream"] if x["target_name"] == "Lagefuehrung")
    assert lf["is_cross_architecture"] is True
    assert lf["hops"] == 2
    assert "EXACT_GUID" in lf["bridge_types"]
    assert "Arch_A.json" in lf["models_crossed"] and "Arch_B.json" in lf["models_crossed"]
    assert "ServiceProvision" in lf["chain_text"] and "Exhibits" in lf["chain_text"]

    # Upstream von MASC Kern enthaelt Funknetz
    up_names = [x["target_name"] for x in imp["upstream"]]
    assert "Funknetz" in up_names


def test_cross_arch_trace_paths_and_landscape() -> None:
    graph = dependency_analysis.load_unified_graph([("Arch_A", _arch_a()), ("Arch_B", _arch_b())])
    tr = dependency_analysis.trace_paths(graph, "MASC Kern", "Lagefuehrung", max_depth=5)
    assert tr["ok"] is True
    assert tr["paths_count"] >= 1
    assert tr["paths"][0]["is_cross_architecture"] is True

    land = dependency_analysis.analyze_landscape(graph)
    assert land["ok"] is True
    assert land["stats"]["models_count"] == 2
    assert land["stats"]["bridges_count"] == 2
    assert len(land["top_hubs"]) >= 3

    class _FakeAI:
        model = "fake-audit-model"

        def complete(self, system: str, user: str) -> str:
            assert "[D1]" in user or "[P1]" in user
            return "Kritische Kette belegt durch [P1]."

    expl = dependency_analysis.explain_analysis(tr, backend=_FakeAI())
    assert expl["mode"] == "ai"
    assert "[P1]" in expl["text"]

    md = dependency_analysis.format_analysis_markdown(tr, explanation=expl)
    assert "Pfadnachweis" in md
    html_out = dependency_analysis.render_analysis_html(tr, explanation=expl)
    assert "<!doctype html>" in html_out.lower()


def test_cli_impact_multi_model(tmp_path: Path) -> None:
    p1 = tmp_path / "a.json"
    p2 = tmp_path / "b.json"
    p1.write_text(json.dumps(_arch_a()), encoding="utf-8")
    p2.write_text(json.dumps(_arch_b()), encoding="utf-8")
    out_md = tmp_path / "impact.md"
    proc = subprocess.run(
        [
            sys.executable,
            str(CORE / "eam_ai.py"),
            "impact",
            "--in", str(p1),
            "--in", str(p2),
            "--element", "MASC Kern",
            "--format", "md",
            "--out", str(out_md),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    txt = out_md.read_text(encoding="utf-8")
    assert "Lagefuehrung" in txt
    assert "EXACT_GUID" in txt


def test_webui_impact_endpoint_single_and_multi(tmp_path: Path) -> None:
    p1 = tmp_path / "a.json"
    p2 = tmp_path / "b.json"
    p1.write_text(json.dumps(_arch_a()), encoding="utf-8")
    p2.write_text(json.dumps(_arch_b()), encoding="utf-8")

    server = webui.make_server(host="127.0.0.1", port=0, workdir=tmp_path / "work")
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        # 1. Architektur A oeffnen
        bnd = "----OpenA123"
        body = (
            f"--{bnd}\r\nContent-Disposition: form-data; name=\"model\"; filename=\"a.json\"\r\n"
            "Content-Type: application/json\r\n\r\n"
        ).encode() + p1.read_bytes() + f"\r\n--{bnd}--\r\n".encode()
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/open",
            data=body,
            headers={"Content-Type": f"multipart/form-data; boundary={bnd}", "Content-Length": str(len(body))},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            opened = json.loads(resp.read().decode("utf-8"))
        imp_url = opened["job"]["links"]["impact"]

        # 2. Einzelmodell-Impact via JSON
        jbody = json.dumps({"mode": "impact", "element": "MASC Kern", "depth": 3}).encode("utf-8")
        req2 = urllib.request.Request(
            f"http://127.0.0.1:{port}{imp_url}",
            data=jbody,
            headers={"Content-Type": "application/json", "Content-Length": str(len(jbody))},
            method="POST",
        )
        with urllib.request.urlopen(req2, timeout=10) as resp:
            res1 = json.loads(resp.read().decode("utf-8"))
        assert res1["ok"] is True
        assert res1["analysis"]["stats"]["downstream_count"] == 1

        # 3. Multi-Architektur-Impact via multipart (a.json + extra b.json)
        bnd2 = "----MultiB456"
        mp = (
            f"--{bnd2}\r\nContent-Disposition: form-data; name=\"mode\"\r\n\r\nimpact\r\n"
            f"--{bnd2}\r\nContent-Disposition: form-data; name=\"element\"\r\n\r\nMASC Kern\r\n"
            f"--{bnd2}\r\nContent-Disposition: form-data; name=\"extra_models\"; filename=\"b.json\"\r\n"
            "Content-Type: application/json\r\n\r\n"
        ).encode("utf-8") + p2.read_bytes() + f"\r\n--{bnd2}--\r\n".encode("utf-8")
        req3 = urllib.request.Request(
            f"http://127.0.0.1:{port}{imp_url}",
            data=mp,
            headers={"Content-Type": f"multipart/form-data; boundary={bnd2}", "Content-Length": str(len(mp))},
            method="POST",
        )
        with urllib.request.urlopen(req3, timeout=10) as resp:
            res2 = json.loads(resp.read().decode("utf-8"))
        assert res2["ok"] is True
        assert res2["analysis"]["stats"]["models_count"] == 2
        dn = {x["target_name"] for x in res2["analysis"]["downstream"]}
        assert "Lagefuehrung" in dn
    finally:
        server.shutdown()
        server.stop()
