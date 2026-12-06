"""query_engine.py -- Read-only SQL, Cypher-Subset, NL->Query & Sichten-/Leitfaden-QS (stdlib only).

Bietet deterministische Abfragen auf Sparx-EA-Modellen (.qea, sowie .xmi/.xml/.json
ueber In-Memory-Konvertierung) ohne externe Datenbank oder Neo4j-Server:

1. ``run_sql``: strikt Read-Only SQLite-Abfragen (SELECT / WITH) inkl. 7 sprechender
   EAM-Views (``v_elements``, ``v_connectors``, ``v_packages``, ``v_diagrams``,
   ``v_orphans``, ``v_tags``, ``v_unplaced_elements``).
2. ``run_cypher``: abhaengigkeitsfreies Cypher-Subset fuer Graphmuster
   (Knoten, Labels, gerichtete/ungerichtete Kanten, Pfadlaengen ``*1..N``,
   ``WHERE`` inkl. ``CONTAINS`` & ``NOT (n)-[]-()``, ``RETURN``, ``ORDER BY``, ``LIMIT``).
3. ``check_views_leitfaden``: Sichten- & Leitfaden-QS (leere/ueberfuellte Sichten >30,
   Sicht-Waisen, fehlende Diagramm-Links, Viewpoint-Treue gegen MDG, Geometrie).
4. ``nl_to_query``: natuerlichsprachliche Frage -> SQL/Cypher per KI -> lokale
   deterministische Ausfuehrung -> faktenbasierte Antwort.
"""

from __future__ import annotations

import re
import sqlite3
import tempfile
from collections import deque
from pathlib import Path
from typing import Any, Mapping, Sequence

MAX_ROWS_DEFAULT = 500
MAX_HOPS_LIMIT = 5
MAX_DIAGRAM_ELEMENTS = 30

_FORBIDDEN_SQL_RE = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX|TRIGGER)\b",
    re.IGNORECASE,
)

QUERY_PRESETS: list[dict[str, str]] = [
    {
        "id": "sql_caps",
        "mode": "sql",
        "label": "Alle Fähigkeiten (SQL)",
        "query": "SELECT name, package_name, notes FROM v_elements WHERE stereotype = 'Capability' ORDER BY name",
    },
    {
        "id": "sql_orphans",
        "mode": "sql",
        "label": "Waisenelemente (SQL)",
        "query": "SELECT name, stereotype, package_name FROM v_orphans ORDER BY stereotype, name",
    },
    {
        "id": "sql_unplaced",
        "mode": "sql",
        "label": "Sicht-Waisen / unplatziert (SQL)",
        "query": "SELECT name, stereotype, package_name FROM v_unplaced_elements ORDER BY stereotype, name",
    },
    {
        "id": "sql_overfull",
        "mode": "sql",
        "label": "Leitfaden: Sichten > 30 Elemente (SQL)",
        "query": "SELECT name, diagram_type, object_count, link_count FROM v_diagrams WHERE object_count > 30 OR object_count = 0 ORDER BY object_count DESC",
    },
    {
        "id": "sql_counts",
        "mode": "sql",
        "label": "Elemente je Stereotyp (SQL)",
        "query": "SELECT stereotype, COUNT(*) AS anzahl FROM v_elements GROUP BY stereotype ORDER BY anzahl DESC",
    },
    {
        "id": "cypher_sys_svc",
        "mode": "cypher",
        "label": "System → Dienst (Cypher)",
        "query": "MATCH (s:System)-[r:ServiceProvision]->(d:ServiceSpecification) RETURN s.name, type(r), d.name ORDER BY s.name",
    },
    {
        "id": "cypher_exhibits",
        "mode": "cypher",
        "label": "Wer weist welche Fähigkeit auf? (Cypher)",
        "query": "MATCH (a)-[r:Exhibits]->(c:Capability) RETURN a.name, a.stereotype, c.name ORDER BY c.name",
    },
    {
        "id": "cypher_orphans",
        "mode": "cypher",
        "label": "Waisenelemente (Cypher)",
        "query": "MATCH (n) WHERE NOT (n)-[]-() RETURN n.name, n.stereotype, n.package ORDER BY n.stereotype",
    },
    {
        "id": "cypher_impact",
        "mode": "cypher",
        "label": "2-Hop-Wirkungskette (Cypher)",
        "query": "MATCH (a:CapabilityConfiguration)-[r*1..2]->(b) RETURN a.name, b.name, b.stereotype LIMIT 50",
    },
]

_TEMP_VIEWS_SQL: tuple[str, ...] = (
    """
    CREATE TEMP VIEW v_packages AS
    SELECT Package_ID AS id, Name AS name, Parent_ID AS parent_id, ea_guid AS guid, Notes AS notes
    FROM t_package
    """,
    """
    CREATE TEMP VIEW v_elements AS
    SELECT o.Object_ID AS id,
           o.Name AS name,
           COALESCE(o.Stereotype, '') AS stereotype,
           COALESCE(o.Object_Type, '') AS object_type,
           o.Package_ID AS package_id,
           COALESCE(p.Name, '') AS package_name,
           COALESCE(o.ea_guid, '') AS guid,
           COALESCE(o.Alias, '') AS alias,
           COALESCE(o.Status, '') AS status,
           COALESCE(o.Note, '') AS notes
    FROM t_object o
    LEFT JOIN t_package p ON p.Package_ID = o.Package_ID
    WHERE COALESCE(o.Object_Type, '') <> 'Package'
      AND o.Name IS NOT NULL AND o.Name <> ''
    """,
    """
    CREATE TEMP VIEW v_connectors AS
    SELECT c.Connector_ID AS id,
           COALESCE(c.Name, '') AS name,
           COALESCE(c.Stereotype, '') AS stereotype,
           COALESCE(c.Connector_Type, '') AS connector_type,
           COALESCE(c.Direction, '') AS direction,
           c.Start_Object_ID AS source_id,
           COALESCE(s.Name, '') AS source_name,
           COALESCE(s.Stereotype, '') AS source_stereotype,
           c.End_Object_ID AS target_id,
           COALESCE(t.Name, '') AS target_name,
           COALESCE(t.Stereotype, '') AS target_stereotype,
           COALESCE(c.ea_guid, '') AS guid,
           COALESCE(c.Notes, '') AS notes
    FROM t_connector c
    LEFT JOIN t_object s ON s.Object_ID = c.Start_Object_ID
    LEFT JOIN t_object t ON t.Object_ID = c.End_Object_ID
    """,
    """
    CREATE TEMP VIEW v_diagrams AS
    SELECT d.Diagram_ID AS id,
           COALESCE(d.Name, '') AS name,
           COALESCE(d.Diagram_Type, '') AS diagram_type,
           d.Package_ID AS package_id,
           COALESCE(p.Name, '') AS package_name,
           (SELECT COUNT(*) FROM t_diagramobjects o WHERE o.Diagram_ID = d.Diagram_ID) AS object_count,
           (SELECT COUNT(*) FROM t_diagramlinks l WHERE l.DiagramID = d.Diagram_ID) AS link_count,
           COALESCE(d.ea_guid, '') AS guid,
           COALESCE(d.Notes, '') AS notes
    FROM t_diagram d
    LEFT JOIN t_package p ON p.Package_ID = d.Package_ID
    """,
    """
    CREATE TEMP VIEW v_orphans AS
    SELECT e.id, e.name, e.stereotype, e.object_type, e.package_name, e.guid
    FROM v_elements e
    WHERE NOT EXISTS (
        SELECT 1 FROM t_connector c
        WHERE c.Start_Object_ID = e.id OR c.End_Object_ID = e.id
    )
    """,
    """
    CREATE TEMP VIEW v_unplaced_elements AS
    SELECT e.id, e.name, e.stereotype, e.object_type, e.package_name, e.guid
    FROM v_elements e
    WHERE NOT EXISTS (
        SELECT 1 FROM t_diagramobjects d WHERE d.Object_ID = e.id
    )
    """,
    """
    CREATE TEMP VIEW v_tags AS
    SELECT op.Object_ID AS object_id,
           COALESCE(o.Name, '') AS object_name,
           COALESCE(o.Stereotype, '') AS stereotype,
           COALESCE(op.Property, '') AS tag,
           COALESCE(op.Value, '') AS value,
           COALESCE(op.Notes, '') AS notes
    FROM t_objectproperties op
    LEFT JOIN t_object o ON o.Object_ID = op.Object_ID
    """,
)


class QueryError(ValueError):
    """Fehlerhafte oder nicht erlaubte Abfrage."""


def _ensure_qea(model_path: str | Path) -> tuple[Path, Path | None]:
    """Stellt sicher, dass eine .qea vorliegt (konvertiert .xmi/.xml/.json temporaer)."""
    p = Path(model_path)
    if not p.is_file():
        raise QueryError(f"Modelldatei nicht gefunden: {p}")
    if p.suffix.lower() in (".qea", ".qeax", ".eapx", ".sqlite", ".db"):
        return p, None
    import model_io
    import qea_writer

    ir = model_io.read_model(p)
    tmp = Path(tempfile.mkdtemp(prefix="eam-query-")) / "model.qea"
    qea_writer.write_qea(ir, tmp)
    return tmp, tmp


def _open_ro_with_views(qea_path: Path) -> sqlite3.Connection:
    uri = qea_path.resolve().as_uri() + "?mode=ro"
    con = sqlite3.connect(uri, uri=True)
    con.row_factory = sqlite3.Row
    for ddl in _TEMP_VIEWS_SQL:
        try:
            con.execute(ddl)
        except sqlite3.Error:
            pass
    return con


def _validate_readonly_sql(sql: str) -> str:
    cleaned = sql.strip()
    if not cleaned:
        raise QueryError("Leere SQL-Abfrage.")
    # Fuehrende Kommentare entfernen
    no_comments = re.sub(r"--[^\n]*", "", cleaned)
    no_comments = re.sub(r"/\*.*?\*/", "", no_comments, flags=re.DOTALL).strip()
    if not no_comments:
        raise QueryError("SQL-Abfrage enthaelt nur Kommentare.")
    # Abschliessendes Semikolon erlauben, aber keine Mehrfach-Statements
    if no_comments.endswith(";"):
        no_comments = no_comments[:-1].strip()
    if ";" in no_comments:
        raise QueryError("Nur eine einzelne SQL-Abfrage erlaubt (kein ';').")
    head = no_comments.split(None, 1)[0].upper()
    if head not in ("SELECT", "WITH", "PRAGMA"):
        raise QueryError(f"Nur Read-Only-Abfragen (SELECT / WITH / PRAGMA) erlaubt, nicht: {head}")
    if head == "PRAGMA" and not re.match(r"^PRAGMA\s+(table_info|table_list)\b", no_comments, re.IGNORECASE):
        raise QueryError("Nur PRAGMA table_info / table_list ist im Read-Only-Modus erlaubt.")
    if _FORBIDDEN_SQL_RE.search(no_comments):
        raise QueryError("Schreibende SQL-Schluesselwoerter sind im Read-Only-Modus gesperrt.")
    return no_comments


def run_sql(model_path: str | Path, sql: str, *, limit: int = MAX_ROWS_DEFAULT) -> dict[str, Any]:
    """Fuehrt eine Read-Only-SQL-Abfrage auf dem Modell aus."""
    stmt = _validate_readonly_sql(sql)
    qea, tmp = _ensure_qea(model_path)
    try:
        con = _open_ro_with_views(qea)
        try:
            cur = con.execute(stmt)
            cols = [d[0] for d in (cur.description or ())]
            fetched = cur.fetchmany(limit + 1)
            truncated = len(fetched) > limit
            rows = [list(r) for r in fetched[:limit]]
            return {
                "mode": "sql",
                "query": stmt,
                "columns": cols,
                "rows": rows,
                "row_count": len(rows),
                "truncated": truncated,
            }
        except sqlite3.Error as exc:
            raise QueryError(f"SQL-Fehler: {exc}") from exc
        finally:
            con.close()
    finally:
        if tmp and tmp.exists():
            tmp.unlink(missing_ok=True)
            try:
                tmp.parent.rmdir()
            except OSError:
                pass


# ---------------------------------------------------------------------------
# Cypher-Subset-Evaluator (abhaengigkeitsfrei direkt auf dem Modellgraphen)
# ---------------------------------------------------------------------------

def _load_graph(qea_path: Path) -> tuple[dict[int, dict[str, Any]], list[dict[str, Any]]]:
    con = _open_ro_with_views(qea_path)
    try:
        nodes: dict[int, dict[str, Any]] = {}
        for r in con.execute("SELECT * FROM v_elements"):
            nodes[int(r["id"])] = {
                "id": int(r["id"]),
                "name": str(r["name"] or ""),
                "stereotype": str(r["stereotype"] or ""),
                "type": str(r["object_type"] or ""),
                "package": str(r["package_name"] or ""),
                "guid": str(r["guid"] or ""),
                "alias": str(r["alias"] or ""),
                "status": str(r["status"] or ""),
                "notes": str(r["notes"] or ""),
            }
        edges: list[dict[str, Any]] = []
        for r in con.execute("SELECT * FROM v_connectors"):
            s_id = r["source_id"]
            t_id = r["target_id"]
            if s_id is None or t_id is None:
                continue
            edges.append(
                {
                    "id": int(r["id"]),
                    "source": int(s_id),
                    "target": int(t_id),
                    "type": str(r["stereotype"] or r["connector_type"] or ""),
                    "stereotype": str(r["stereotype"] or ""),
                    "connector_type": str(r["connector_type"] or ""),
                    "name": str(r["name"] or ""),
                    "notes": str(r["notes"] or ""),
                }
            )
        return nodes, edges
    finally:
        con.close()


_NODE_PAT = re.compile(r"^\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*\)$")
_EDGE_PAT = re.compile(
    r"^\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*\)\s*"
    r"(<-|-)\[\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*(?:\*(\d+)(?:\.\.(\d+))?)?\s*\](->|-)\s*"
    r"\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*\)$"
)


def _node_matches(node: Mapping[str, Any], label: str | None) -> bool:
    if not label:
        return True
    lbl = label.casefold()
    return node["stereotype"].casefold() == lbl or node["type"].casefold() == lbl


def _edge_matches(edge: Mapping[str, Any], rel_type: str | None) -> bool:
    if not rel_type:
        return True
    rt = rel_type.casefold()
    return edge["type"].casefold() == rt or edge["connector_type"].casefold() == rt


def _eval_expr(expr: str, binding: Mapping[str, Any]) -> Any:
    ex = expr.strip()
    m_type = re.match(r"^type\(\s*([A-Za-z_]\w*)\s*\)$", ex, re.IGNORECASE)
    if m_type:
        val = binding.get(m_type.group(1))
        if isinstance(val, Mapping):
            return val.get("type", "")
        if isinstance(val, list):
            return " -> ".join(str(e.get("type", "")) for e in val)
        return ""
    m_prop = re.match(r"^([A-Za-z_]\w*)\.([A-Za-z_]\w*)$", ex)
    if m_prop:
        obj = binding.get(m_prop.group(1))
        if isinstance(obj, Mapping):
            return obj.get(m_prop.group(2).lower(), "")
        return ""
    if ex in binding:
        obj = binding[ex]
        return obj.get("name", obj) if isinstance(obj, Mapping) else obj
    if (ex.startswith("'") and ex.endswith("'")) or (ex.startswith('"') and ex.endswith('"')):
        return ex[1:-1]
    try:
        return int(ex)
    except ValueError:
        return ex


def _eval_where(
    where_str: str,
    binding: Mapping[str, Any],
    degree: Mapping[int, int],
) -> bool:
    if not where_str:
        return True
    # OR-Gruppen, darin AND-Bedingungen
    for or_part in re.split(r"\bOR\b", where_str, flags=re.IGNORECASE):
        and_ok = True
        for cond in re.split(r"\bAND\b", or_part, flags=re.IGNORECASE):
            c = cond.strip()
            if not c:
                continue
            m_orphan = re.match(r"^NOT\s*\(\s*([A-Za-z_]\w*)\s*\)\s*-\s*\[\s*\]\s*-\s*\(\s*\)$", c, re.IGNORECASE)
            if m_orphan:
                node = binding.get(m_orphan.group(1))
                if not isinstance(node, Mapping) or degree.get(int(node["id"]), 0) > 0:
                    and_ok = False
                    break
                continue
            m_cmp = re.match(
                r"^(.+?)\s*(=|<>|!=|CONTAINS|STARTS\s+WITH|ENDS\s+WITH)\s*(.+)$",
                c,
                re.IGNORECASE,
            )
            if not m_cmp:
                raise QueryError(f"Nicht unterstuetzte WHERE-Bedingung in Cypher: {c}")
            lhs = str(_eval_expr(m_cmp.group(1), binding))
            op = re.sub(r"\s+", " ", m_cmp.group(2).strip().upper())
            rhs = str(_eval_expr(m_cmp.group(3), binding))
            if op == "=":
                ok = lhs.casefold() == rhs.casefold()
            elif op in ("<>", "!="):
                ok = lhs.casefold() != rhs.casefold()
            elif op == "CONTAINS":
                ok = rhs.casefold() in lhs.casefold()
            elif op == "STARTS WITH":
                ok = lhs.casefold().startswith(rhs.casefold())
            elif op == "ENDS WITH":
                ok = lhs.casefold().endswith(rhs.casefold())
            else:
                ok = False
            if not ok:
                and_ok = False
                break
        if and_ok:
            return True
    return False


def run_cypher(model_path: str | Path, cypher: str, *, limit: int = MAX_ROWS_DEFAULT) -> dict[str, Any]:
    """Wertet ein schlankes Cypher-Subset deterministisch auf dem Modellgraphen aus."""
    raw = cypher.strip().rstrip(";").strip()
    if not raw:
        raise QueryError("Leere Cypher-Abfrage.")
    if re.search(r"\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE)\b", raw, re.IGNORECASE):
        raise QueryError("Nur lesende Cypher-Abfragen (MATCH ... RETURN ...) erlaubt.")

    m = re.match(
        r"^MATCH\s+(.+?)\s+(?:WHERE\s+(.+?)\s+)?RETURN\s+(DISTINCT\s+)?(.+?)"
        r"(?:\s+ORDER\s+BY\s+(.+?))?(?:\s+LIMIT\s+(\d+))?$",
        raw,
        re.IGNORECASE | re.DOTALL,
    )
    if not m:
        raise QueryError(
            "Cypher-Syntax nicht erkannt. Erwartet: MATCH <Muster> [WHERE ...] RETURN <Felder> [ORDER BY ...] [LIMIT N]"
        )

    pattern = re.sub(r"\s+", " ", m.group(1).strip())
    where_str = (m.group(2) or "").strip()
    distinct = bool(m.group(3))
    return_str = m.group(4).strip()
    order_str = (m.group(5) or "").strip()
    user_limit = int(m.group(6)) if m.group(6) else limit
    eff_limit = min(user_limit, limit)

    qea, tmp = _ensure_qea(model_path)
    try:
        nodes, edges = _load_graph(qea)
    finally:
        if tmp and tmp.exists():
            tmp.unlink(missing_ok=True)
            try:
                tmp.parent.rmdir()
            except OSError:
                pass

    degree: dict[int, int] = {}
    out_adj: dict[int, list[dict[str, Any]]] = {}
    in_adj: dict[int, list[dict[str, Any]]] = {}
    for e in edges:
        degree[e["source"]] = degree.get(e["source"], 0) + 1
        degree[e["target"]] = degree.get(e["target"], 0) + 1
        out_adj.setdefault(e["source"], []).append(e)
        in_adj.setdefault(e["target"], []).append(e)

    bindings: list[dict[str, Any]] = []
    m_node = _NODE_PAT.match(pattern)
    m_edge = _EDGE_PAT.match(pattern)

    if m_node:
        var_a = m_node.group(1) or "n"
        lbl_a = m_node.group(2)
        for node in nodes.values():
            if _node_matches(node, lbl_a):
                b = {var_a: node}
                if _eval_where(where_str, b, degree):
                    bindings.append(b)
    elif m_edge:
        var_a = m_edge.group(1) or "a"
        lbl_a = m_edge.group(2)
        left_arrow = m_edge.group(3)
        var_r = m_edge.group(4) or "r"
        rel_type = m_edge.group(5)
        min_h = int(m_edge.group(6)) if m_edge.group(6) else 1
        max_h = int(m_edge.group(7)) if m_edge.group(7) else min_h
        max_h = min(max_h, MAX_HOPS_LIMIT)
        right_arrow = m_edge.group(8)
        var_b = m_edge.group(9) or "b"
        lbl_b = m_edge.group(10)

        direction = "out"
        if left_arrow == "<-" and right_arrow == "-":
            direction = "in"
        elif left_arrow == "-" and right_arrow == "-":
            direction = "both"

        for start_id, start_node in nodes.items():
            if not _node_matches(start_node, lbl_a):
                continue
            if min_h == 1 and max_h == 1:
                cand_edges: list[tuple[dict[str, Any], int]] = []
                if direction in ("out", "both"):
                    cand_edges.extend((e, e["target"]) for e in out_adj.get(start_id, ()))
                if direction in ("in", "both"):
                    cand_edges.extend((e, e["source"]) for e in in_adj.get(start_id, ()))
                for e, next_id in cand_edges:
                    if not _edge_matches(e, rel_type):
                        continue
                    end_node = nodes.get(next_id)
                    if not end_node or not _node_matches(end_node, lbl_b):
                        continue
                    b = {var_a: start_node, var_r: e, var_b: end_node}
                    if _eval_where(where_str, b, degree):
                        bindings.append(b)
            else:
                # BFS fuer Multi-Hop *min..max
                queue: deque[tuple[int, list[dict[str, Any]], set[int]]] = deque([(start_id, [], {start_id})])
                seen_pairs: set[tuple[int, int]] = set()
                while queue:
                    cur_id, path_edges, visited = queue.popleft()
                    depth = len(path_edges)
                    if depth >= max_h:
                        continue
                    cand_edges = []
                    if direction in ("out", "both"):
                        cand_edges.extend((e, e["target"]) for e in out_adj.get(cur_id, ()))
                    if direction in ("in", "both"):
                        cand_edges.extend((e, e["source"]) for e in in_adj.get(cur_id, ()))
                    for e, next_id in cand_edges:
                        if next_id in visited or not _edge_matches(e, rel_type):
                            continue
                        new_path = path_edges + [e]
                        new_depth = depth + 1
                        if new_depth >= min_h:
                            end_node = nodes.get(next_id)
                            if end_node and _node_matches(end_node, lbl_b):
                                pair = (start_id, next_id)
                                if pair not in seen_pairs:
                                    seen_pairs.add(pair)
                                    b = {var_a: start_node, var_r: new_path, var_b: end_node}
                                    if _eval_where(where_str, b, degree):
                                        bindings.append(b)
                        if new_depth < max_h:
                            queue.append((next_id, new_path, visited | {next_id}))
    else:
        raise QueryError(
            f"Cypher-Muster nicht unterstuetzt: {pattern}. "
            "Beispiel: MATCH (a:System)-[r:ServiceProvision]->(b:ServiceSpecification) RETURN a.name, b.name"
        )

    # Projektion (RETURN)
    raw_items = [it.strip() for it in return_str.split(",") if it.strip()]
    cols: list[str] = []
    exprs: list[str] = []
    for it in raw_items:
        m_as = re.match(r"^(.+?)\s+AS\s+([A-Za-z_]\w*)$", it, re.IGNORECASE)
        if m_as:
            exprs.append(m_as.group(1).strip())
            cols.append(m_as.group(2).strip())
        else:
            exprs.append(it)
            cols.append(it)

    # Spezialfall: reine COUNT-Aggregation
    if len(exprs) == 1 and re.match(r"^count\(", exprs[0], re.IGNORECASE):
        return {
            "mode": "cypher",
            "query": raw,
            "columns": cols,
            "rows": [[len(bindings)]],
            "row_count": 1,
            "truncated": False,
        }

    rows: list[list[Any]] = []
    seen_rows: set[tuple[Any, ...]] = set()
    for b in bindings:
        row = [_eval_expr(ex, b) for ex in exprs]
        if distinct:
            key = tuple(str(x) for x in row)
            if key in seen_rows:
                continue
            seen_rows.add(key)
        rows.append(row)

    # ORDER BY
    if order_str:
        m_ord = re.match(r"^(.+?)(?:\s+(ASC|DESC))?$", order_str, re.IGNORECASE)
        if m_ord:
            ord_col = m_ord.group(1).strip()
            desc = (m_ord.group(2) or "ASC").upper() == "DESC"
            idx = 0
            if ord_col in cols:
                idx = cols.index(ord_col)
            elif ord_col in exprs:
                idx = exprs.index(ord_col)
            rows.sort(key=lambda r: str(r[idx]).casefold(), reverse=desc)

    truncated = len(rows) > eff_limit
    rows = rows[:eff_limit]
    return {
        "mode": "cypher",
        "query": raw,
        "columns": cols,
        "rows": rows,
        "row_count": len(rows),
        "truncated": truncated,
    }


# ---------------------------------------------------------------------------
# Sichten- & Leitfaden-QS (Diagramm-Vollstaendigkeit, Hygiene & Viewpoint-Treue)
# ---------------------------------------------------------------------------

_DEFAULT_VP_STEREOTYPES: dict[str, set[str]] = {
    "C1": {"Capability", "EnterpriseVision", "EnterpriseGoal", "EnduringTask"},
    "C8": {"StrategicConstraint", "Capability"},
    "S1": {"ServiceSpecification", "ServiceRole", "ServiceFunction"},
    "S2": {"ServiceSpecification", "ServiceRole", "ServiceInterface"},
    "S8": {"ServicePolicy", "ServiceSpecification"},
    "L1": {"OperationalPerformer", "OperationalRole", "Organization", "Person", "Post"},
    "L2": {"OperationalPerformer", "OperationalRole", "OperationalActivity", "Location"},
    "L4": {"OperationalActivity", "StandardOperationalActivity", "BusinessProcess", "OperationalPerformer"},
    "L7": {"InformationElement", "OperationalActivity"},
    "L8": {"OperationalConstraint", "OperationalPerformer", "OperationalActivity"},
    "P1": {"CapabilityConfiguration", "System", "ResourceArtifact", "Software", "Organization", "ResourcePerformer"},
    "P2": {"CapabilityConfiguration", "System", "ResourceArtifact", "Software", "ResourceInterface"},
    "P4": {"Function", "FunctionAction", "System", "Software", "ResourceArtifact"},
    "P7": {"DataElement", "Function", "System"},
    "P8": {"ResourceConstraint", "System", "ResourceArtifact", "Software", "CapabilityConfiguration"},
    "R7": {"FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Capability", "System"},
    "A2": {"DocumentReference", "SMEReference", "Concern", "Viewpoint", "Stakeholder"},
    "A8": {"Standard", "Protocol", "Protocolstack"},
}


def check_views_leitfaden(
    model_path: str | Path,
    *,
    mdg_path: str | Path | None = None,
    max_per_diagram: int = MAX_DIAGRAM_ELEMENTS,
) -> dict[str, Any]:
    """Prueft Sichten-Aufbereitung und Leitfaden-Konformitaet eines Modells."""
    qea, tmp = _ensure_qea(model_path)
    try:
        con = _open_ro_with_views(qea)
        try:
            diagrams = [dict(r) for r in con.execute("SELECT * FROM v_diagrams ORDER BY name")]
            total_elements = int(con.execute("SELECT COUNT(*) FROM v_elements").fetchone()[0])
            unplaced = [dict(r) for r in con.execute("SELECT * FROM v_unplaced_elements ORDER BY stereotype, name")]

            leere = [d["name"] for d in diagrams if int(d["object_count"]) == 0]
            ueberfuellte = [
                {"name": d["name"], "object_count": int(d["object_count"])}
                for d in diagrams
                if int(d["object_count"]) > max_per_diagram
            ]

            # Fehlende Diagramm-Links: 2 verbundene Elemente auf derselben Sicht ohne t_diagramlinks
            missing_links_rows = con.execute(
                """
                SELECT d.Name AS diagram_name, c.Connector_ID AS connector_id,
                       s.Name AS source_name, t.Name AS target_name,
                       COALESCE(c.Stereotype, c.Connector_Type) AS rel
                FROM t_diagram d
                JOIN t_diagramobjects o1 ON o1.Diagram_ID = d.Diagram_ID
                JOIN t_diagramobjects o2 ON o2.Diagram_ID = d.Diagram_ID
                JOIN t_connector c ON c.Start_Object_ID = o1.Object_ID AND c.End_Object_ID = o2.Object_ID
                LEFT JOIN t_diagramlinks dl ON dl.DiagramID = d.Diagram_ID AND dl.ConnectorID = c.Connector_ID
                LEFT JOIN t_object s ON s.Object_ID = c.Start_Object_ID
                LEFT JOIN t_object t ON t.Object_ID = c.End_Object_ID
                WHERE dl.Instance_ID IS NULL
                LIMIT 100
                """
            ).fetchall()
            fehlende_links = [dict(r) for r in missing_links_rows]

            # Viewpoint-Abdeckung & Viewpoint-Treue
            present_vps: set[str] = set()
            vp_re = re.compile(r"^([CSLPRA]r?\d+)\b", re.IGNORECASE)
            vp_mismatch: list[dict[str, str]] = []
            for d in diagrams:
                m_vp = vp_re.match(d["name"].strip())
                if not m_vp:
                    continue
                code = m_vp.group(1)
                present_vps.add(code.upper())
                allowed = _DEFAULT_VP_STEREOTYPES.get(code.upper())
                if allowed:
                    placed = con.execute(
                        """
                        SELECT o.Name, COALESCE(o.Stereotype, '') AS st
                        FROM t_diagramobjects do
                        JOIN t_object o ON o.Object_ID = do.Object_ID
                        WHERE do.Diagram_ID = ? AND COALESCE(o.Object_Type, '') <> 'Package'
                        """,
                        (d["id"],),
                    ).fetchall()
                    for nm, st in placed:
                        if st and st not in allowed and code.upper() in ("C1", "S1", "L7", "P7", "A8"):
                            vp_mismatch.append(
                                {"diagram": d["name"], "viewpoint": code, "element": str(nm), "stereotype": str(st)}
                            )

            # Welche Leitfaden-Viewpoints fehlen trotz passender Elemente?
            present_stereos = {
                str(r[0])
                for r in con.execute("SELECT DISTINCT stereotype FROM v_elements WHERE stereotype <> ''")
            }
            fehlende_vps: list[str] = []
            for code, stereos in sorted(_DEFAULT_VP_STEREOTYPES.items()):
                if (stereos & present_stereos) and code.upper() not in present_vps:
                    fehlende_vps.append(code)

            # Geometrie-Check (ueberlappende / gekippte Kaesten)
            import ea_check

            geo_befunde = [
                {"severity": b.severity, "objekt": b.objekt, "meldung": b.meldung}
                for b in ea_check.pruefe_geometrie(con)
            ]
        finally:
            con.close()
    finally:
        if tmp and tmp.exists():
            tmp.unlink(missing_ok=True)
            try:
                tmp.parent.rmdir()
            except OSError:
                pass

    placed_count = max(0, total_elements - len(unplaced))
    coverage_pct = round((placed_count / total_elements) * 100.0, 1) if total_elements else 100.0

    return {
        "sichten_gesamt": len(diagrams),
        "elemente_gesamt": total_elements,
        "elemente_platziert": placed_count,
        "sichten_abdeckung_prozent": coverage_pct,
        "leere_sichten": leere,
        "ueberfuellte_sichten": ueberfuellte,
        "sicht_waisen_anzahl": len(unplaced),
        "sicht_waisen": unplaced[:50],
        "fehlende_diagramm_links_anzahl": len(fehlende_links),
        "fehlende_diagramm_links": fehlende_links[:30],
        "fehlende_leitfaden_viewpoints": fehlende_vps,
        "viewpoint_abweichungen": vp_mismatch[:30],
        "geometrie_befunde": geo_befunde[:30],
        "leitfaden_ok": (
            len(diagrams) > 0
            and len(leere) == 0
            and len(ueberfuellte) == 0
            and len(geo_befunde) == 0
        ),
    }


# ---------------------------------------------------------------------------
# NL -> SQL / Cypher (Text-to-Query via LLM-Backend)
# ---------------------------------------------------------------------------

_NL_SCHEMA_HINT = """Verfuegbare Read-Only SQLite-Views:
- v_elements (id, name, stereotype, object_type, package_name, guid, alias, status, notes)
- v_connectors (id, name, stereotype, connector_type, source_name, source_stereotype, target_name, target_stereotype, notes)
- v_packages (id, name, parent_id, guid, notes)
- v_diagrams (id, name, diagram_type, package_name, object_count, link_count, notes)
- v_orphans (id, name, stereotype, object_type, package_name, guid)
- v_unplaced_elements (id, name, stereotype, object_type, package_name, guid)
- v_tags (object_id, object_name, stereotype, tag, value, notes)

Alternativ Cypher-Subset:
- MATCH (a:Stereotyp)-[r:BeziehungsStereotyp]->(b:Stereotyp) WHERE ... RETURN a.name, type(r), b.name ORDER BY ... LIMIT 50
- Waisen: MATCH (n) WHERE NOT (n)-[]-() RETURN n.name, n.stereotype
"""


def nl_to_query(
    model_path: str | Path,
    frage: str,
    *,
    mode: str = "sql",
    backend: Any = None,
    backend_name: str | None = None,
    model: str | None = None,
    base_url: str | None = None,
    timeout: float = 120.0,
    limit: int = MAX_ROWS_DEFAULT,
) -> dict[str, Any]:
    """Uebersetzt eine deutsche Frage per KI in SQL oder Cypher und fuehrt sie lokal aus."""
    if backend is None and backend_name:
        import extract as _extract_mod

        backend = _extract_mod.make_backend(
            backend_name,
            model=model,
            base_url=base_url,
            timeout=timeout,
        )
    if backend is None:
        raise QueryError("Fuer natuerlichsprachliche Abfragen (--nl) wird ein KI-Backend benoetigt.")
    target_mode = "cypher" if str(mode).lower() == "cypher" else "sql"
    # Vorhandene Stereotypen aus dem Modell lesen, damit die KI exakte Werte nutzt (z.B. ServiceSpecification statt Service)
    st_hint = ""
    try:
        el_st = run_sql(model_path, "SELECT DISTINCT stereotype FROM v_elements WHERE stereotype <> '' ORDER BY stereotype", limit=60)
        rel_st = run_sql(model_path, "SELECT DISTINCT stereotype FROM v_connectors WHERE stereotype <> '' ORDER BY stereotype", limit=60)
        el_list = [str(r[0]) for r in el_st.get("rows", ())]
        rel_list = [str(r[0]) for r in rel_st.get("rows", ())]
        if el_list or rel_list:
            st_hint = (
                "\nTatsaechlich im Modell vorhandene Element-Stereotypen (EXAKT diese verwenden): "
                + ", ".join(el_list)
                + "\nVorhandene Beziehungs-Stereotypen: "
                + ", ".join(rel_list)
                + "\n"
            )
    except Exception:  # noqa: BLE001
        pass
    system_prompt = (
        "Du uebersetzt Fragen zu einem Enterprise-Architecture-Modell (NAFv4/ADMBw) "
        f"in genau EINE lesende {target_mode.upper()}-Abfrage. "
        'Antworte AUSSCHLIESSLICH mit gueltigem JSON im Format {"query": "<Abfrage>"}.\n\n'
        + _NL_SCHEMA_HINT
        + st_hint
    )
    raw_resp = backend.complete(system_prompt + "\n\nFrage:\n" + frage).strip()
    raw_query = raw_resp
    try:
        import json as _json

        parsed = _json.loads(raw_resp)
        if isinstance(parsed, Mapping) and parsed.get("query"):
            raw_query = str(parsed["query"]).strip()
    except Exception:  # noqa: BLE001
        pass
    # Eventuelle Markdown-Codefences entfernen
    raw_query = re.sub(r"^```(?:sql|cypher)?\s*", "", raw_query, flags=re.IGNORECASE)
    raw_query = re.sub(r"\s*```$", "", raw_query).strip()

    if target_mode == "cypher":
        res = run_cypher(model_path, raw_query, limit=limit)
    else:
        res = run_sql(model_path, raw_query, limit=limit)

    res["frage"] = frage
    res["generated_by_ai"] = True
    return res
