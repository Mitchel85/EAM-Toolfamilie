"""Tests fuer query_engine.py (Read-Only SQL, Cypher-Subset, Sichten-QS, CLI & MCP)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CORE = ROOT / "packages" / "core"
if str(CORE) not in sys.path:
    sys.path.insert(0, str(CORE))

import eam_ai
import mcp_stdio
import query_engine

MASC = CORE / "fixtures" / "Musterarchitektur_MASC.qea"


def test_sql_readonly_guard_blocks_writes() -> None:
    for bad in (
        "DELETE FROM t_object",
        "DROP TABLE t_object",
        "INSERT INTO t_object (Name) VALUES ('x')",
        "UPDATE t_object SET Name = 'x'",
        "SELECT 1; DROP TABLE t_object",
        "ATTACH DATABASE 'x.db' AS x",
    ):
        with pytest.raises(query_engine.QueryError):
            query_engine.run_sql(MASC, bad)


@pytest.mark.skipif(not MASC.is_file(), reason="Fixture Musterarchitektur_MASC.qea fehlt")
def test_sql_views_on_masc() -> None:
    res = query_engine.run_sql(
        MASC,
        "SELECT stereotype, COUNT(*) AS n FROM v_elements GROUP BY stereotype ORDER BY n DESC LIMIT 5",
    )
    assert res["columns"] == ["stereotype", "n"]
    assert res["row_count"] == 5
    assert res["rows"][0][1] > 0

    for view in ("v_packages", "v_connectors", "v_diagrams", "v_orphans", "v_unplaced_elements", "v_tags"):
        r = query_engine.run_sql(MASC, f"SELECT * FROM {view} LIMIT 3")
        assert r["mode"] == "sql"
        assert isinstance(r["columns"], list) and len(r["columns"]) >= 3


@pytest.mark.skipif(not MASC.is_file(), reason="Fixture Musterarchitektur_MASC.qea fehlt")
def test_cypher_node_edge_multihop_and_orphans() -> None:
    r_nodes = query_engine.run_cypher(
        MASC,
        "MATCH (c:Capability) WHERE c.name CONTAINS 'Weltraum' RETURN c.name, c.stereotype ORDER BY c.name LIMIT 10",
    )
    assert r_nodes["row_count"] > 0
    assert all("weltraum" in str(row[0]).lower() for row in r_nodes["rows"])

    r_edges = query_engine.run_cypher(
        MASC,
        "MATCH (a)-[r:Exhibits]->(c:Capability) RETURN a.name, type(r), c.name LIMIT 10",
    )
    assert r_edges["row_count"] > 0
    assert all(row[1] == "Exhibits" for row in r_edges["rows"])

    r_multi = query_engine.run_cypher(
        MASC,
        "MATCH (a)-[r*1..2]->(b:Capability) RETURN DISTINCT a.name, b.name LIMIT 15",
    )
    assert r_multi["row_count"] > 0

    r_cnt = query_engine.run_cypher(MASC, "MATCH (n) WHERE NOT (n)-[]-() RETURN count(n) AS waisen")
    assert r_cnt["columns"] == ["waisen"]
    assert isinstance(r_cnt["rows"][0][0], int)

    with pytest.raises(query_engine.QueryError):
        query_engine.run_cypher(MASC, "MATCH (n) DELETE n RETURN n")


@pytest.mark.skipif(not MASC.is_file(), reason="Fixture Musterarchitektur_MASC.qea fehlt")
def test_check_views_leitfaden_on_masc() -> None:
    qs = query_engine.check_views_leitfaden(MASC)
    assert qs["sichten_gesamt"] > 0
    assert qs["elemente_gesamt"] > 0
    assert 0.0 <= qs["sichten_abdeckung_prozent"] <= 100.0
    assert isinstance(qs["leere_sichten"], list)
    assert isinstance(qs["ueberfuellte_sichten"], list)
    assert isinstance(qs["fehlende_leitfaden_viewpoints"], list)


@pytest.mark.skipif(not MASC.is_file(), reason="Fixture Musterarchitektur_MASC.qea fehlt")
def test_cli_query_and_mcp_tools(tmp_path: Path) -> None:
    out_json = tmp_path / "res.json"
    rc = eam_ai.main([
        "query", "--in", str(MASC),
        "--sql", "SELECT name FROM v_elements WHERE stereotype = 'Capability' LIMIT 3",
        "--format", "json", "--out", str(out_json),
    ])
    assert rc == 0
    data = json.loads(out_json.read_text(encoding="utf-8"))
    assert data["row_count"] == 3

    mcp_res = mcp_stdio._call_tool(
        "eam_query_sql_cypher",
        {"path": str(MASC), "mode": "cypher", "query": "MATCH (c:Capability) RETURN c.name LIMIT 3"},
    )
    assert mcp_res["row_count"] == 3

    mcp_vqs = mcp_stdio._call_tool("eam_views_qs", {"path": str(MASC)})
    assert mcp_vqs["sichten_gesamt"] > 0
