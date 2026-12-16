"""Generische Positiv- und Negativtests fuer Diagramm-Eigentuemerschaft (ParentID)
und native EA-Composite-Navigation (NType=8 + t_xref DefaultDiagram) im QEA-Writer.

Rein fachneutrale Klassen-/Diagramm-Fixtures ohne Domaenenbezug (Issue #2).
"""

from __future__ import annotations

import copy
import random
import sqlite3
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CORE = ROOT / "packages" / "core"
if str(CORE) not in sys.path:
    sys.path.insert(0, str(CORE))

import ea_check  # type: ignore[import-not-found]
import qea_reader  # type: ignore[import-not-found]
from qea_writer import QeaWriterError, plan_model, render_bytes, write_qea  # type: ignore[import-not-found]


def _two_class_ir(diagrams: list[dict] | None = None) -> dict:
    """Neutrales Zwei-Klassen-/Zwei-Diagramme-Fixture ohne Fachdomaene."""
    return {
        "ir_version": 1,
        "technology": {"profile": ""},
        "packages": [
            {"path": "Model", "name": "Model"},
            {"path": "Model/Types", "name": "Types"},
            {"path": "Model/Views", "name": "Views"},
        ],
        "elements": [
            {
                "package": "Model/Types",
                "name": "ClassA",
                "ea_type": "Class",
                "stereotype": "",
            },
            {
                "package": "Model/Types",
                "name": "ClassB",
                "ea_type": "Class",
                "stereotype": "",
            },
        ],
        "connectors": [],
        "diagrams": diagrams if diagrams is not None else [],
    }


def _open(path: Path) -> sqlite3.Connection:
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    return con


# --------------------------------------------------------------------------
# Positivfaelle: Ownership vs. Composite-Navigation, Referenzformen, Stabilitaet
# --------------------------------------------------------------------------


def test_diagram_parent_ownership_without_composite(tmp_path: Path) -> None:
    """parent setzt t_diagram.ParentID, ohne automatisch Composite-Navigation zu aktivieren."""
    ir = _two_class_ir(
        diagrams=[
            {
                "name": "Overview",
                "package": "Model/Types",
                "type": "Logical",
                "members": [
                    {"element": "Model/Types::ClassA", "left": 40, "top": -40, "right": 200, "bottom": -120},
                    {"element": "Model/Types::ClassB", "left": 260, "top": -40, "right": 420, "bottom": -120},
                ],
            },
            {
                "name": "ClassA Details",
                "package": "Model/Types",
                "type": "Logical",
                "parent": "Model/Types::ClassA",
                "members": [
                    {"element": "Model/Types::ClassB", "left": 40, "top": -40, "right": 200, "bottom": -120},
                ],
            },
        ]
    )
    qea = write_qea(ir, tmp_path / "ownership.qea")
    con = _open(qea)
    try:
        obj_a = con.execute("SELECT Object_ID, NType, ea_guid FROM t_object WHERE Name = 'ClassA'").fetchone()
        obj_b = con.execute("SELECT Object_ID, NType, ea_guid FROM t_object WHERE Name = 'ClassB'").fetchone()
        d_over = con.execute("SELECT ParentID, ea_guid FROM t_diagram WHERE Name = 'Overview'").fetchone()
        d_sub = con.execute("SELECT ParentID, ea_guid FROM t_diagram WHERE Name = 'ClassA Details'").fetchone()
        xrefs = con.execute("SELECT * FROM t_xref WHERE Name = 'DefaultDiagram'").fetchall()

        assert d_over["ParentID"] == 0
        assert d_sub["ParentID"] == obj_a["Object_ID"]
        assert obj_a["NType"] == 0
        assert obj_b["NType"] == 0
        assert xrefs == []
    finally:
        con.close()

    # Readback & EA-Strukturpruefung bleiben gruen
    _, report = qea_reader.read_qea_ex(qea, strict=True)
    assert report.diagrams == 2
    assert not [b for b in ea_check.pruefe_datei(qea) if b.severity == "FEHLER"]


def test_diagram_parent_and_native_composite_navigation(tmp_path: Path) -> None:
    """parent + composite=True persistiert Eigentuemerschaft und EA-Composite-Navigation."""
    ir = _two_class_ir(
        diagrams=[
            {
                "name": "Overview",
                "package": "Model/Types",
                "type": "Logical",
                "members": [
                    {"element": "Model/Types::ClassA", "left": 40, "top": -40, "right": 200, "bottom": -120},
                ],
            },
            {
                "name": "ClassA Composite",
                "package": "Model/Types",
                "type": "CompositeStructure",
                "parent": "Model/Types::ClassA",
                "composite": True,
                "members": [
                    {"element": "Model/Types::ClassB", "left": 40, "top": -40, "right": 200, "bottom": -120},
                ],
            },
        ]
    )
    qea = write_qea(ir, tmp_path / "composite_owned.qea")
    con = _open(qea)
    try:
        obj_a = con.execute("SELECT Object_ID, NType, ea_guid FROM t_object WHERE Name = 'ClassA'").fetchone()
        obj_b = con.execute("SELECT Object_ID, NType FROM t_object WHERE Name = 'ClassB'").fetchone()
        diag = con.execute("SELECT Diagram_ID, ParentID, ea_guid FROM t_diagram WHERE Name = 'ClassA Composite'").fetchone()
        xref = con.execute(
            "SELECT Name, Type, Visibility, Description, Client, Supplier FROM t_xref WHERE Name = 'DefaultDiagram'"
        ).fetchone()

        assert diag["ParentID"] == obj_a["Object_ID"]
        assert obj_a["NType"] == 8
        assert obj_b["NType"] == 0
        assert xref is not None
        assert xref["Type"] == "element property"
        assert xref["Visibility"] == "Public"
        assert xref["Description"] is None
        assert xref["Client"] == obj_a["ea_guid"]
        assert xref["Supplier"] == diag["ea_guid"]
    finally:
        con.close()


def test_composite_navigation_without_ownership_across_packages(tmp_path: Path) -> None:
    """composite='<element-ref>' ohne parent trennt Navigation sauber von Eigentuemerschaft."""
    ir = _two_class_ir(
        diagrams=[
            {
                "name": "Cross-Package Composite",
                "package": "Model/Views",
                "type": "Logical",
                "composite": "Model/Types::ClassB",
                "members": [
                    {"element": "Model/Types::ClassA", "left": 40, "top": -40, "right": 200, "bottom": -120},
                ],
            }
        ]
    )
    qea = write_qea(ir, tmp_path / "composite_only.qea")
    con = _open(qea)
    try:
        obj_b = con.execute("SELECT Object_ID, NType, ea_guid FROM t_object WHERE Name = 'ClassB'").fetchone()
        diag = con.execute("SELECT ParentID, ea_guid FROM t_diagram WHERE Name = 'Cross-Package Composite'").fetchone()
        xref = con.execute(
            "SELECT Client, Supplier FROM t_xref WHERE Name = 'DefaultDiagram'"
        ).fetchone()

        assert diag["ParentID"] == 0
        assert obj_b["NType"] == 8
        assert xref["Client"] == obj_b["ea_guid"]
        assert xref["Supplier"] == diag["ea_guid"]
    finally:
        con.close()


def test_parent_resolution_guid_disambiguated_and_bare_name(tmp_path: Path) -> None:
    """Unterstuetzt GUID, #N-Disambiguierung bei Duplikaten und eindeutigen Kurznamen."""
    fixed_guid = "{11111111-2222-3333-4444-555555555555}"
    ir = _two_class_ir(
        diagrams=[
            {"name": "ByGuid", "package": "Model/Types", "parent": fixed_guid},
            {"name": "ByOccurrence", "package": "Model/Types", "parent": "Model/Types::Dup#2"},
            {"name": "ByBareName", "package": "Model/Types", "parent": "ClassB"},
        ]
    )
    ir["elements"][0]["guid"] = fixed_guid
    ir["elements"].extend(
        [
            {"package": "Model/Types", "name": "Dup", "ea_type": "Class", "stereotype": "", "notes": "first"},
            {"package": "Model/Types", "name": "Dup", "ea_type": "Class", "stereotype": "", "notes": "second"},
        ]
    )
    qea = write_qea(ir, tmp_path / "refs.qea")
    con = _open(qea)
    try:
        id_a = con.execute("SELECT Object_ID FROM t_object WHERE ea_guid = ?", (fixed_guid,)).fetchone()[0]
        id_b = con.execute("SELECT Object_ID FROM t_object WHERE Name = 'ClassB'").fetchone()[0]
        id_dup2 = con.execute("SELECT Object_ID FROM t_object WHERE Name = 'Dup' AND Note = 'second'").fetchone()[0]

        parents = dict(con.execute("SELECT Name, ParentID FROM t_diagram").fetchall())
        assert parents == {"ByGuid": id_a, "ByOccurrence": id_dup2, "ByBareName": id_b}
    finally:
        con.close()


def test_stable_guids_and_determinism_with_parent_and_composite() -> None:
    """Element- und Diagramm-GUIDs bleiben stabil; Eingabereihenfolge aendert Bytes nicht."""
    base_ir = _two_class_ir(
        diagrams=[
            {"name": "Overview", "package": "Model/Types"},
            {"name": "Sub", "package": "Model/Types"},
        ]
    )
    with_parent_ir = copy.deepcopy(base_ir)
    with_parent_ir["diagrams"][1]["parent"] = "Model/Types::ClassA"
    with_parent_ir["diagrams"][1]["composite"] = True

    plan_base = plan_model(base_ir)
    plan_parent = plan_model(with_parent_ir)

    assert {e.name: e.guid for e in plan_base.elements} == {e.name: e.guid for e in plan_parent.elements}
    assert {d.name: d.guid for d in plan_base.diagrams} == {d.name: d.guid for d in plan_parent.diagrams}

    ref_bytes = render_bytes(with_parent_ir)
    rng = random.Random(42)
    shuffled = copy.deepcopy(with_parent_ir)
    rng.shuffle(shuffled["elements"])
    rng.shuffle(shuffled["diagrams"])
    assert render_bytes(shuffled) == ref_bytes


# --------------------------------------------------------------------------
# Negativfaelle: keine stille Ignoranz, harte Fehler bei ungueltigen/mehrdeutigen Angaben
# --------------------------------------------------------------------------


def test_unknown_parent_is_rejected() -> None:
    ir = _two_class_ir(diagrams=[{"name": "Sub", "package": "Model/Types", "parent": "Model/Types::Missing"}])
    with pytest.raises(QeaWriterError, match="parent"):
        plan_model(ir)


def test_unknown_parent_guid_is_rejected() -> None:
    ir = _two_class_ir(
        diagrams=[{"name": "Sub", "package": "Model/Types", "parent": "{99999999-9999-9999-9999-999999999999}"}]
    )
    with pytest.raises(QeaWriterError, match="GUID"):
        plan_model(ir)


def test_ambiguous_parent_in_same_package_is_rejected() -> None:
    ir = _two_class_ir(diagrams=[{"name": "Sub", "package": "Model/Types", "parent": "Model/Types::Dup"}])
    ir["elements"].extend(
        [
            {"package": "Model/Types", "name": "Dup", "ea_type": "Class", "stereotype": "", "notes": "1"},
            {"package": "Model/Types", "name": "Dup", "ea_type": "Class", "stereotype": "", "notes": "2"},
        ]
    )
    with pytest.raises(QeaWriterError, match="mehrdeutig"):
        plan_model(ir)


def test_ambiguous_bare_parent_name_is_rejected() -> None:
    ir = _two_class_ir(diagrams=[{"name": "Sub", "package": "Model/Types", "parent": "Dup"}])
    ir["elements"].extend(
        [
            {"package": "Model/Types", "name": "Dup", "ea_type": "Class", "stereotype": "", "notes": "1"},
            {"package": "Model/Types", "name": "Dup", "ea_type": "Class", "stereotype": "", "notes": "2"},
        ]
    )
    with pytest.raises(QeaWriterError, match="mehrdeutig"):
        plan_model(ir)


def test_package_as_parent_is_rejected() -> None:
    ir = _two_class_ir(diagrams=[{"name": "Sub", "package": "Model/Types", "parent": "Model/Types"}])
    with pytest.raises(QeaWriterError, match="Paket"):
        plan_model(ir)


def test_cross_package_parent_ownership_is_rejected() -> None:
    ir = _two_class_ir(diagrams=[{"name": "Sub", "package": "Model/Views", "parent": "Model/Types::ClassA"}])
    with pytest.raises(QeaWriterError, match="dasselbe Paket"):
        plan_model(ir)


def test_composite_true_without_parent_is_rejected() -> None:
    ir = _two_class_ir(diagrams=[{"name": "Sub", "package": "Model/Types", "composite": True}])
    with pytest.raises(QeaWriterError, match="parent"):
        plan_model(ir)


def test_duplicate_composite_for_same_element_is_rejected() -> None:
    ir = _two_class_ir(
        diagrams=[
            {"name": "Sub1", "package": "Model/Types", "parent": "Model/Types::ClassA", "composite": True},
            {"name": "Sub2", "package": "Model/Types", "parent": "Model/Types::ClassA", "composite": True},
        ]
    )
    with pytest.raises(QeaWriterError, match="DefaultDiagram"):
        plan_model(ir)


def test_unsupported_composite_element_type_is_rejected() -> None:
    ir = _two_class_ir(
        diagrams=[{"name": "Sub", "package": "Model/Types", "parent": "Model/Types::MyNote", "composite": True}]
    )
    ir["elements"].append({"package": "Model/Types", "name": "MyNote", "ea_type": "Note", "stereotype": ""})
    with pytest.raises(QeaWriterError, match="unterstuetzt keine native Composite-Navigation"):
        plan_model(ir)


def test_invalid_composite_type_is_rejected() -> None:
    ir = _two_class_ir(diagrams=[{"name": "Sub", "package": "Model/Types", "composite": 123}])
    with pytest.raises(QeaWriterError, match="Wahrheitswert oder Element-Referenz"):
        plan_model(ir)
