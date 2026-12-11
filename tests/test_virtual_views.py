from __future__ import annotations

import hashlib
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

import virtual_views  # noqa: E402
import webui  # noqa: E402


def _sample_ir() -> dict:
    return {
        "elements": [
            {"id": "e1", "name": "Lagefuehrung", "stereotype": "Capability", "package": "Concepts/C1", "tags": {"source_ref": "Abschnitt 1.1"}},
            {"id": "e2", "name": "Aufklaerung", "stereotype": "Capability", "package": "Concepts/C1", "tags": {"source_ref": "Abschnitt 1.2"}},
            {"id": "e3", "name": "MASC Kern", "stereotype": "System", "package": "Physical Resource Specifications/P2", "tags": {"source_ref": "Abschnitt 2.1"}},
            {"id": "e4", "name": "Lagedienst", "stereotype": "ServiceSpecification", "package": "Service Specifications/S1", "tags": {}},
            {"id": "e5", "name": "Verwaiste Faehigkeit", "stereotype": "Capability", "package": "Concepts/C1", "tags": {}},
            {"id": "e6", "name": "Capability", "stereotype": "Capability", "package": "Modellelementekatalog/Capability", "tags": {}},
        ],
        "connectors": [
            {"source": "e3", "target": "e1", "stereotype": "Exhibits"},
            {"source": "e1", "target": "e2", "stereotype": "CapabilityDependency"},
            {"source": "e3", "target": "e4", "stereotype": "ServiceProvision"},
        ],
    }


def test_list_viewpoints_and_nl_parser() -> None:
    vps = {v["code"] for v in virtual_views.list_viewpoints()}
    assert {"C1", "C3", "Cr", "C1-S1", "L2", "L2-L3", "L3", "L8", "P2", "S1", "S3", "S4", "R2", "R3", "R7", "A1", "A7", "A8"}.issubset(vps)

    # Offizielle ADMBw-/MDG-/Leitfaden-V2.0-Farben pruefen
    assert virtual_views.colors_for_element("Capability")[0] == "#C8D300"
    assert virtual_views.colors_for_element("ServiceSpecification")[0] == "#CE8ABB"
    assert virtual_views.colors_for_element("ServicePort")[0] == "#F0DCE6"
    assert virtual_views.colors_for_element("OperationalPerformer")[0] == "#66B2E4"
    assert virtual_views.colors_for_element("OperationalRole")[0] == "#C8E1FA"
    assert virtual_views.colors_for_element("CapabilityConfiguration")[0] == "#EF7D00"
    assert virtual_views.colors_for_element("ResourceRole")[0] == "#FF9B37"
    assert virtual_views.colors_for_element("FunctionalRequirement")[0] == "#C8C8C8"
    assert virtual_views.colors_for_element("ArchitecturalDescription")[0] == "#FFD618"
    assert virtual_views.colors_for_element("DocumentReference")[0] == "#FFFFFF"

    p1 = virtual_views.parse_view_request("Zeig mir C3 rund um MASC ohne Waisen")
    assert p1["vp"] == "C3"
    assert p1["focus"].lower() == "masc"
    assert p1["include_orphans"] is False

    p2 = virtual_views.parse_view_request("Systemstruktur fuer Radardienst")
    assert p2["vp"] == "P2"
    assert "radardienst" in p2["focus"].lower()
    assert p2["include_orphans"] is True

    p3 = virtual_views.parse_view_request("Zeig mir C1-S1 fuer MASC")
    assert p3["vp"] == "C1-S1"


def test_project_and_render_virtual_view_from_ir() -> None:
    ir = _sample_ir()
    view = virtual_views.project_virtual_view(ir, "C3", include_orphans=True)
    names = {n["name"] for n in view["nodes"]}
    assert "Lagefuehrung" in names
    assert "MASC Kern" in names
    assert "Verwaiste Faehigkeit" in names
    # Abstrakter Katalog-Platzhalter (Name == Stereotyp) wird ausgeblendet
    assert "Capability" not in names
    assert view["stats"]["orphans"] == 1
    assert view["stats"]["edges"] >= 2

    # Waisen ausblenden
    view_no_orph = virtual_views.project_virtual_view(ir, "C3", include_orphans=False)
    assert "Verwaiste Faehigkeit" not in {n["name"] for n in view_no_orph["nodes"]}
    assert view_no_orph["stats"]["orphans"] == 0

    # Fokus-Filter
    view_focus = virtual_views.project_virtual_view(ir, "C3", focus="Lagedienst")
    focus_names = {n["name"] for n in view_focus["nodes"]}
    assert "MASC Kern" in focus_names

    svg = virtual_views.render_virtual_view_svg(view)
    assert svg.startswith("<svg ")
    assert "stroke-dasharray=" in svg
    assert "Abschnitt 1.1" in svg

    html_doc = virtual_views.render_virtual_view_html(view)
    assert "<!doctype html>" in html_doc.lower()
    assert "vv-node" in html_doc


def test_virtual_view_readonly_on_real_qea(tmp_path: Path) -> None:
    qea = CORE / "fixtures" / "Musterarchitektur_MASC.qea"
    if not qea.is_file():
        return
    before_hash = hashlib.sha256(qea.read_bytes()).hexdigest()
    view = virtual_views.project_virtual_view(qea, "P2")
    after_hash = hashlib.sha256(qea.read_bytes()).hexdigest()
    assert before_hash == after_hash
    assert view["viewpoint"] == "P2"
    assert view["stats"]["nodes"] > 0

    # CLI eam-ai view pruefen
    out_svg = tmp_path / "p2.svg"
    proc = subprocess.run(
        [sys.executable, str(CORE / "eam_ai.py"), "view", "--in", str(qea), "--vp", "P2", "--format", "svg", "--out", str(out_svg)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert out_svg.is_file()
    assert "<svg " in out_svg.read_text(encoding="utf-8")


def test_virtual_view_zero_box_overlap_across_viewpoints() -> None:
    """Stellt sicher, dass sich Element-Kaesten in keiner virtuellen Sicht ueberlappen (inkl. Tree-Mode C1)."""
    qea = CORE / "fixtures" / "Musterarchitektur_MASC.qea"
    if not qea.is_file():
        return
    for vp in ("C1", "C1-S1", "L2", "P2", "R7", "A8"):
        view = virtual_views.project_virtual_view(qea, vp)
        nodes = view["nodes"]
        for i, a in enumerate(nodes):
            for b in nodes[i + 1 :]:
                overlap_x = a["x"] < b["x"] + b["w"] and a["x"] + a["w"] > b["x"]
                overlap_y = a["y"] < b["y"] + b["h"] and a["y"] + a["h"] > b["y"]
                assert not (overlap_x and overlap_y), f"Ueberlappung in {vp}: {a['name']} vs {b['name']}"


def test_bpmn_swimlane_projection_and_operational_architecture_mapping() -> None:
    """Prueft BPMN-Swimlanes aus QEA + .bpmn-XML inkl. Lane-Mapping auf OperationalArchitecture."""
    assert virtual_views.parse_view_request("Zeig mir BPMN Swimlanes")["vp"] == "BPMN"

    qea = CORE / "fixtures" / "Musterarchitektur_MASC.qea"
    if qea.is_file():
        v = virtual_views.project_virtual_view(qea, "BPMN")
        assert v["viewpoint"] == "BPMN"
        assert v["stats"]["pools"] >= 2
        assert v["stats"]["lanes"] >= 3
        assert v["stats"]["mapped_lanes"] >= 2
        assert v["stats"]["nodes"] >= 10
        assert v["stats"]["edges"] >= 10
        # Explizites Mapping einer Lane auf eine OperationalArchitecture pruefen
        oa = next((c for c in v["arch_candidates"] if c["stereotype"] == "OperationalArchitecture"), None)
        assert oa is not None
        first_lane = v["lanes"][0]
        v_mapped = virtual_views.project_bpmn_view(qea, lane_mappings={first_lane["id"]: oa["id"]})
        hit = next(l for l in v_mapped["lanes"] if l["id"] == first_lane["id"])
        assert hit["mapped_target"]["stereotype"] == "OperationalArchitecture"
        assert hit["mapped_target"]["name"] == oa["name"]
        html_out = virtual_views.render_virtual_view_html(v_mapped)
        assert "BPMN 2.0" in html_out
        assert oa["name"] in html_out

    bpmn_file = ROOT / "tests" / "bpmn" / "fixtures" / "bpmn-io-example.bpmn"
    if bpmn_file.is_file():
        vb = virtual_views.project_virtual_view(bpmn_file, "BPMN")
        assert vb["stats"]["nodes"] >= 4
        assert vb["stats"]["edges"] >= 3
        svg = virtual_views.render_virtual_view_svg(vb)
        assert "<svg " in svg and "BPMN" in svg


def test_webui_open_and_virtual_view_endpoint(tmp_path: Path) -> None:
    ir_path = tmp_path / "demo.json"
    ir_path.write_text(json.dumps(_sample_ir(), ensure_ascii=False), encoding="utf-8")

    server = webui.make_server(host="127.0.0.1", port=0, workdir=tmp_path / "work")
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        boundary = "----TestBoundaryVV123"
        body = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="model"; filename="demo.json"\r\n'
            "Content-Type: application/json\r\n\r\n"
        ).encode("utf-8") + ir_path.read_bytes() + f"\r\n--{boundary}--\r\n".encode("utf-8")

        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/open",
            data=body,
            headers={"Content-Type": f"multipart/form-data; boundary={boundary}", "Content-Length": str(len(body))},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            assert resp.status == 200
            opened = json.loads(resp.read().decode("utf-8"))
        assert opened["ok"] is True
        view_url = opened["job"]["links"]["view"]

        with urllib.request.urlopen(f"http://127.0.0.1:{port}{view_url}?vp=C3&format=json", timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        assert data["ok"] is True
        assert data["view"]["viewpoint"] == "C3"
        assert data["view"]["stats"]["nodes"] >= 3

        with urllib.request.urlopen(f"http://127.0.0.1:{port}{view_url}?vp=C3&format=svg", timeout=10) as resp:
            svg_txt = resp.read().decode("utf-8")
        assert "<svg " in svg_txt

        with urllib.request.urlopen(
            f"http://127.0.0.1:{port}{view_url}?q=Zeig+mir+C3+ohne+Waisen&format=json", timeout=10
        ) as resp:
            nl_data = json.loads(resp.read().decode("utf-8"))
        assert nl_data["view"]["stats"]["orphans"] == 0
    finally:
        server.shutdown()
        server.stop()


def test_steka_filter_hides_unused_and_internal_clusters_keeps_model_linked() -> None:
    """StEKa-Waisen & rein StEKa-interne Verbunde verschwinden; im Modell vernetzte StEKa bleiben."""
    ir = {
        "elements": [
            {"id": "m1", "name": "Projekt-System", "stereotype": "System", "package": "Projekt/Physical Resource Specifications"},
            {"id": "m2", "name": "Projekt-Aktion", "stereotype": "OperationalActivityAction", "package": "Projekt/Logical Specifications", "classifier": "s_clf"},
            # StEKa: 1) direkt mit Modell verbunden -> SICHTBAR
            {"id": "s_used", "name": "StEKa-Genutzte-Faehigkeit", "stereotype": "Capability", "package": "StEKa/Concepts"},
            # StEKa: 2) als Classifier eines Modellelements referenziert -> SICHTBAR
            {"id": "s_clf", "name": "StEKa-Classifier-Aktivitaet", "stereotype": "OperationalActivity", "package": "StEKa/Logical"},
            # StEKa: 3) reine Waise -> AUSGEBLENDET
            {"id": "s_orphan", "name": "StEKa-Waise", "stereotype": "Capability", "package": "StEKa/Concepts"},
            # StEKa: 4) untereinander verbunden, aber KEINE Verbindung zum Modell -> BEIDE AUSGEBLENDET
            {"id": "s_cluster_a", "name": "StEKa-Cluster-A", "stereotype": "Capability", "package": "StEKa/Concepts"},
            {"id": "s_cluster_b", "name": "StEKa-Cluster-B", "stereotype": "Capability", "package": "StEKa/Concepts"},
            # StEKa: 5) nur an s_used innerhalb StEKa angehaengt, nicht ans Modell -> AUSGEBLENDET
            {"id": "s_tail", "name": "StEKa-Unbenutzter-Nachbar", "stereotype": "Capability", "package": "StEKa/Concepts"},
        ],
        "connectors": [
            {"source": "m1", "target": "s_used", "stereotype": "Exhibits"},
            {"source": "s_cluster_a", "target": "s_cluster_b", "stereotype": "CapabilityDependency"},
            {"source": "s_used", "target": "s_tail", "stereotype": "CapabilityDependency"},
        ],
    }
    els, conns = virtual_views._load_model_graph(ir)
    ids = {e["id"] for e in els}
    assert ids == {"m1", "m2", "s_used", "s_clf"}
    assert len(conns) == 1
    assert conns[0]["source"] == "m1" and conns[0]["target"] == "s_used"

    # Sonderfall: reine StEKa-Katalogdatei (0 Elemente ausserhalb StEKa) -> nichts ausblenden
    steka_only = {
        "elements": [
            {"id": "s1", "name": "Std-A", "stereotype": "Capability", "package": "StEKa/Concepts"},
            {"id": "s2", "name": "Std-B", "stereotype": "Capability", "package": "StEKa/Concepts"},
        ],
        "connectors": [{"source": "s1", "target": "s2", "stereotype": "CapabilityDependency"}],
    }
    els_cat, conns_cat = virtual_views._load_model_graph(steka_only)
    assert {e["id"] for e in els_cat} == {"s1", "s2"}
    assert len(conns_cat) == 1

