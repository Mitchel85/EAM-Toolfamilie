#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Baut EAM_Suite.html und .aspx (Familien-Version aus packages/core/pyproject.toml).

Aufbau der Einzeldatei:
  part1_head_body.html
  + Grundblock (qeaOpen-Reader + ADMBW_DATA: Referenz-Grid/Viewpoints/Topologie)
  + <script>sql.js-Glue (vendor/sql-wasm.js)</script>
  + <script>var SQLJS_WASM_B64="..."</script>   (eingebettetes SQLite-WASM, MIT-Lizenz)
  + <script>part2_app_core.js + part3_app_graph.js + part4_path.js + part5_edit.js
    + part5b_issue.js + part6_diagram.js</script>

ASPY-Regeln (Vorgabe Mitch, 10/2026):
  * Die ASPX-Datei beginnt DIREKT mit '<!DOCTYPE html>' — KEINE <%@ … %>-Direktive!
  * UTF-8 MIT BOM; Inhalt enthält keine '<%'-Sequenz.

Ausführen im Repository-Wurzelverzeichnis:  python3 src/build_release.py
"""
import base64
import os
import re
import subprocess
import sys
import tomllib

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(REPO, "src")
DIST = os.path.join(REPO, "dist")
VEND = os.path.join(REPO, "vendor")
NAME = "EAM_Suite"
DOCS = os.path.join(REPO, "docs")
os.makedirs(DOCS, exist_ok=True)


def rd(*parts):
    with open(os.path.join(*parts), "r", encoding="utf-8") as f:
        return f.read()


part1 = rd(SRC, "part1_head_body.html")
part2 = rd(SRC, "part2_app_core.js")
part3 = rd(SRC, "part3_app_graph.js")
part4 = rd(SRC, "part4_path.js")
part5 = rd(SRC, "part5_edit.js")
part5b = rd(SRC, "part5b_issue.js")
part6 = rd(SRC, "part6_diagram.js")
part8 = rd(SRC, "part8_stdimport.js")
script_reader = rd(SRC, "part0_reader_data.js")
sqlglue = rd(VEND, "sql-wasm.js")
formats_lib = rd(VEND, "eam-formats.js")
mdg_lib = rd(VEND, "eam-mdg.js")
with open(os.path.join(VEND, "sql-wasm.wasm"), "rb") as f:
    wasm_b64 = base64.b64encode(f.read()).decode("ascii")

assert "function qeaOpen(" in script_reader, "qeaOpen-Reader fehlt!"
assert "var ADMBW_DATA =" in script_reader, "ADMBW_DATA fehlt!"

# Der eingebettete Datensatz muss dem Regelwerk entsprechen. Weicht er ab,
# bricht der Bau -- sonst altert die Einzeldatei still weiter.
import subprocess as _sp
_wurzel = os.path.dirname(os.path.dirname(REPO))
if os.environ.get("EAM_ENGLISCH"):
    # Die englische Fassung tauscht die Quelldateien vor dem Bau aus; der
    # eingebettete Datensatz ist dann uebersetzt und weicht zwangslaeufig ab.
    print("ADMBW_DATA: Pruefung im englischen Lauf ausgelassen")
else:
    _pruefung = _sp.run(
        [sys.executable, os.path.join(_wurzel, "scripts", "build_html_data.py"),
         "--app", "html-editor", "--pruefen"],
        capture_output=True, text=True,
    )
    if _pruefung.returncode != 0:
        raise SystemExit(
            "ADMBW_DATA passt nicht zum Regelwerk:\n"
            + (_pruefung.stdout + _pruefung.stderr).strip()
            + "\nNeu schreiben: python3 scripts/build_html_data.py --app html-editor --schreiben"
        )
    print(_pruefung.stdout.strip())
assert "</script" not in sqlglue, "sql.js-Glue enthält '</script'!"
assert "</scr" not in script_reader, "Reader-Block enthält '</scr'-Sequenz!"
assert "</scr" not in formats_lib, "Format-Adapter enthält '</scr'-Sequenz!"
assert "</scr" not in mdg_lib, "MDG-Adapter enthält '</scr'-Sequenz!"
assert "global.EAMMDG" in mdg_lib, "MDG-Adapter (EAMMDG) fehlt!"

full_html = (
    part1.rstrip() + "\n" +
    "<script>\n" + script_reader.strip() + "\n</script>\n" +
    "<script>\n" + sqlglue.strip() + "\n</script>\n" +
    "<script>var SQLJS_WASM_B64=\"" + wasm_b64 + "\";</script>\n" +
    "<script>\n" + formats_lib.strip() + "\n\n" +
    mdg_lib.strip() + "\n\n" +
    part2.rstrip() + "\n\n" +
    part3.rstrip() + "\n\n" +
    part4.rstrip() + "\n\n" +
    part5.rstrip() + "\n\n" +
    part5b.rstrip() + "\n\n" +
    part6.rstrip() + "\n\n" +
    part8.rstrip() + "\n" +
    "</script>\n</body>\n</html>\n"
)

# Einheitliche Familien-Version aus packages/core/pyproject.toml einsetzen
with open(os.path.join(_wurzel, "packages", "core", "pyproject.toml"), "rb") as _fh:
    _family_version = str(tomllib.load(_fh)["project"]["version"]).strip()
assert "{{VERSION}}" in full_html, "Fehler: '{{VERSION}}'-Platzhalter fehlt!"
full_html = full_html.replace("{{VERSION}}", _family_version)
assert "{{VERSION}}" not in full_html, "Fehler: unaufgeloeste '{{VERSION}}'-Platzhalter!"

# ASPX-Sicherheit: keine Server-Direktiven im Inhalt
assert "<%" not in full_html, "Fehler: '<%' im HTML-Inhalt gefunden!"

# Alle <script>-Blöcke extrahieren und mit node --check prüfen
scripts = re.findall(r"<script[^>]*>(.*?)</script>", full_html, flags=re.S)
print(f"Gefundene <script>-Blöcke: {len(scripts)}")
assert len(scripts) == 4, f"Erwartet: 4 <script>-Blöcke, gefunden: {len(scripts)}"

for idx, sc in enumerate(scripts, 1):
    tmp_js = os.path.join(SRC, f"_check_block_{idx}.js")
    with open(tmp_js, "w", encoding="utf-8", newline="\n") as f:
        f.write(sc)
    subprocess.check_call(["node", "--check", tmp_js])
    os.remove(tmp_js)
    print(f"  Block {idx}: node --check OK ({len(sc)} chars)")

# 1. HTML schreiben
os.makedirs(DIST, exist_ok=True)
target_html = os.path.join(DIST, NAME + ".html")
with open(target_html, "w", encoding="utf-8", newline="\n") as f:
    f.write(full_html)

# 1b. GitHub-Pages-Spiegel in docs/ (index.html + App-Datei; Pages liefert /docs aus)
with open(os.path.join(DOCS, "index.html"), "w", encoding="utf-8", newline="\n") as f:
    f.write('<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">'
            '<meta http-equiv="refresh" content="0; url=' + NAME + '.html">'
            '<title>EAM Suite</title></head><body>'
            '<p>Weiterleitung … <a href="' + NAME + '.html">EAM Suite öffnen</a></p>'
            '</body></html>')
with open(os.path.join(DOCS, NAME + ".html"), "w", encoding="utf-8", newline="\n") as f:
    f.write(full_html)
with open(os.path.join(DIST, "index.html"), "w", encoding="utf-8", newline="\n") as f:
    f.write('<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">'
            '<meta http-equiv="refresh" content="0; url=' + NAME + '.html">'
            '<title>EAM Suite</title></head><body>'
            '<p>Weiterleitung … <a href="' + NAME + '.html">EAM Suite öffnen</a></p>'
            '</body></html>')

# 2. ASPX bauen (SharePoint-Fassung "Model-Viewer"): beginnt DIREKT mit <!DOCTYPE html>, UTF-8 mit BOM
aspx_html = (
    full_html
    .replace("<title>EAM Suite ", "<title>Model-Viewer ", 1)
    .replace("<h1>🤝 EAM Suite ", "<h1>🤝 Model-Viewer ", 1)
    .replace(f"<b>EAM Suite v{_family_version}</b>", f"<b>Model-Viewer v{_family_version}</b>", 1)
)
assert aspx_html.startswith('<!DOCTYPE html>')
assert aspx_html.lstrip('\ufeff').startswith('<!DOCTYPE html>'), "ASPY muss mit <!DOCTYPE html> beginnen!"
assert "<%" not in aspx_html, "Fehler: '<%' im ASPX-Inhalt gefunden!"
target_aspx = os.path.join(DIST, NAME + ".aspx")
with open(target_aspx, "wb") as f:
    f.write(b"\xef\xbb\xbf" + aspx_html.encode("utf-8"))

print("Build erfolgreich!")
print("  HTML:", target_html, os.path.getsize(target_html), "bytes")
print("  ASPX:", target_aspx, os.path.getsize(target_aspx), "bytes")
