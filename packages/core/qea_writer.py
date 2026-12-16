"""Deterministischer .qea-Writer: IR-JSON -> SQLite-Datei im Sparx-EA-Format.

Kernziel: gleicher IR-Input -> byte-identische Datei. Deshalb
  * keine Zeitstempel (CreatedDate/ModifiedDate bleiben leer),
  * keine Zufalls-GUIDs (sha256 aus Inhalt),
  * keine abhaengige Reihenfolge von der Reihenfolge im IR
    (alles wird kanonisch sortiert, IDs fortlaufend ab 1),
  * nur stdlib + sqlite3, kein Netzwerk.

IR-Format: siehe IR_SPEC.md. Oeffentliche API:

    plan_model(ir)                -> ModelPlan (validiert, sortiert, IDs + GUIDs)
    write_qea(ir_oder_pfad, ziel) -> Path
    render_bytes(ir)              -> bytes
    guid_for(paketpfad, stereotype, name) -> "{...}"
    normalize_guid(wert, feld)    -> "{...}"

Optional kann jedes Paket, Element und jede Kante ein Feld ``guid`` vorgeben
(Format ``{8-4-4-4-12}``, Hex, Gross-/Kleinschreibung und fehlende Klammern
egal; EA-Platzhalter-GUIDs werden ebenfalls akzeptiert). Fehlt es, wird die
GUID wie bisher deterministisch aus dem Inhalt berechnet. Dubletten je Tabelle
brechen laut ab. Elemente kennen zusaetzlich ``xref_tags``: Tagged Values, die
EA in ``t_xref``/``CustomProperties`` haelt.

Fehler werden laut geworfen (QeaWriterError), nie still verschluckt.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping, NoReturn, Sequence

try:  # Paket-Import (Wheel/PyPI)
    from .ea_check import formatieren as ea_check_formatieren
    from .ea_check import pruefe_abfragen, pruefe_geometrie, pruefe_tabellen
except ImportError:  # Einzeldatei-Import: Module liegen flach nebeneinander
    from ea_check import formatieren as ea_check_formatieren
    from ea_check import pruefe_abfragen, pruefe_geometrie, pruefe_tabellen

IR_VERSION = 1

# Kein Zeitstempel im Modell: EA-Defaults mit datetime('now') sind bewusst entfernt.
FIXED_DATE = ""
FIXED_VERSION = "1.0"
DEFAULT_DIRECTION = "Source -> Destination"
DEFAULT_OBJECT_TYPE = "Class"
DEFAULT_CONNECTOR_TYPE = "Dependency"

#: Schema-Version, die EA in ``usys_system`` ablegt (alle geprueften EA-Dateien).
SYSTEM_SCHEMA_VERSION = "4.01"

#: Wenn True, bricht das Schreiben bei jedem EA-Befund ab (statt nur zu warnen).
#: Fuer Auslieferungen an Enterprise Architect geeignet; fuer AAroN-Pipelines
#: bleibt der Standard False, weil dort nur die 15 Lesetabellen verlangt sind.
STRICT_EA = False

#: EA-Geometrie-Konvention: y wächst nach UNTEN, gespeichert wird es negativ.
#: Ein Kasten ``(links, oben, breite, hoehe)`` wird deshalb zu
#: RectTop = -oben, RectBottom = -(oben + hoehe). Positive Werte kippen die
#: Höhe und lassen die Kästen in EA übereinander liegen.
def rechteck(links: float, oben: float, rechts: float, unten: float) -> tuple[float, float]:
    """Rechner mit y-nach-unten-Koordinaten -> (RectTop, RectBottom).

    Die Sichtmitglieder im IR tragen bereits EA-Koordinaten (``top`` negativ,
    ``top - bottom > 0``). Diese Hilfe ist fuer Aufrufer gedacht, die mit
    Bildschirmkoordinaten rechnen und sie erst umrechnen muessen.
    """
    return (-oben, -unten)

#: Pflicht-Tabellen laut AAroN (github.com/schmitze87/AAroN).
#:
#: ``AAroN-Core/src/main/java/aaron/sparx/SparxSQLiteConverter.java`` fragt
#: diese Tabellen in ``convert()`` bedingungslos ab; ``handleTable()`` faengt
#: die ``SQLException`` einer fehlenden Tabelle nicht ab, der Import bricht ab.
#: Deshalb legt der Writer sie alle an -- auch leer (0 Zeilen), denn AAroN
#: liest eine Tabelle, nicht ihre Zeilen.
AARON_REQUIRED_TABLES: tuple[str, ...] = (
    "usys_system",
    "t_package",
    "t_diagram",
    "t_object",
    "t_objectproperties",
    "t_attributeconstraints",
    "t_connector",
    "t_connectortag",
    "t_connectorconstraint",
    "t_diagramobjects",
    "t_diagramlinks",
    "t_operation",
    "t_operationtag",
    "t_attribute",
    "t_attributetag",
)

#: Zusaetzlich zu den 15 Pflichttabellen liest AAroN ``t_xref`` (Stereotype).
AARON_READ_TABLES: tuple[str, ...] = AARON_REQUIRED_TABLES + ("t_xref",)


_TOP_LEVEL_KEYS = {
    "ir_version",
    "technology",
    "meta",
    "packages",
    "elements",
    "connectors",
    "diagrams",
}
_TECHNOLOGY_KEYS = {"profile", "name", "version"}
_PACKAGE_KEYS = {"path", "name", "notes", "stereotype", "tags", "guid", "parent"}
_ELEMENT_KEYS = {
    "package",
    "name",
    "stereotype",
    "ea_type",
    "notes",
    "alias",
    "status",
    "tags",
    "guid",
    "origin",
    "owner",
    "ref",
    "xref_tags",
    # Kennung des ArchiMate-Austauschformats (``archimate_reader``). Sie ist
    # keine EA-Identitaet: der Writer leitet seine GUID wie bisher ab und
    # ignoriert das Feld -- es bleibt aber im IR zulaessig, damit ein
    # gelesenes XML ohne Umweg durch die uebrigen Werkzeuge laeuft.
    "identifier",
}
_CONNECTOR_KEYS = {
    "source",
    "target",
    "stereotype",
    "ea_type",
    "name",
    "direction",
    "notes",
    "tags",
    "guid",
    "identifier",
}


class QeaWriterError(ValueError):
    """Eingabe- oder Zustandsfehler. Immer laut, nie still."""


# --------------------------------------------------------------------------
# GUIDs
# --------------------------------------------------------------------------


def guid_for(package_path: str, stereotype: str, name: str) -> str:
    """Kanonische Element-GUID: sha256("<paketpfad>|<stereotype>|<name>").

    Ergebnis im EA-Format {XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX} (32 Hex,
    Grossbuchstaben). Doppelte Elemente (gleicher Schluessel) bekommen
    "#2", "#3", ... angehaengt -- siehe _assign_guids().
    """
    return _format_guid(f"{package_path}|{stereotype}|{name}")


_ORIGIN_PREFIX = "katalog:"


def _origin_key(value: Any, what: str) -> str:
    """Herkunftsschluessel eines Katalogelements, z. B. ``katalog:D-001/Kampfpanzer``.

    Die Kennung leitet sich daraus ab (GUID und Kabelbaum bleiben stabil, auch
    wenn das Element seine Rolle, sein Paket oder seine Beschriftung wechselt).
    Ohne Herkunft rechnet der Writer wie bisher aus dem Inhalt.
    """
    text = _text(value, what, default="")
    if not text:
        return ""
    if len(text) > 200:
        _fail(f"{what}: Herkunftsschluessel laenger als 200 Zeichen")
    if "|" in text:
        _fail(f"{what}: Herkunftsschluessel darf kein '|' enthalten")
    return _ORIGIN_PREFIX + text


def _format_guid(seed: str) -> str:
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:32].upper()
    return (
        "{" + digest[0:8] + "-" + digest[8:12] + "-" + digest[12:16] + "-"
        + digest[16:20] + "-" + digest[20:32] + "}"
    )


_GUID_HEX_RE = re.compile(
    r"^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$"
)
#: EA schreibt in Testmodellen auch Platzhalter-GUIDs wie
#: ``{MASC-PKG-0000-0000-0000-000000000001}``. Sie sind nicht hexadezimal,
#: aber gueltige, eindeutige EA-GUIDs -- der Writer nimmt sie unveraendert an
#: (nur Grossschreibung und Klammern werden kanonisiert), statt den Rueckweg
#: an einer Formalie scheitern zu lassen.
_GUID_LEGACY_RE = re.compile(r"^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){3,}$")


def normalize_guid(value: Any, what: str) -> str:
    """Kanonische EA-GUID: ``{8-4-4-4-12}`` in Grossbuchstaben.

    Akzeptiert mit und ohne geschweifte Klammern. Die Schreibweise bleibt
    woertlich erhalten: eine Kennung aus Katalog oder Startpaket muss nach
    dem Export Zeichen fuer Zeichen dieselbe sein, sonst sieht der
    Versionsabgleich ein anderes Element. Zusaetzlich werden die in
    EA-Testmodellen vorkommenden Platzhalter-GUIDs (Buchstaben statt
    Hexziffern) angenommen.
    """
    text = _text(value, what, allow_empty=False).strip()
    if text.startswith("{") or text.endswith("}"):
        if not (text.startswith("{") and text.endswith("}")):
            _fail(f"{what}: unbalancierte geschweifte Klammern in {text!r}")
        text = text[1:-1]
    if not text or len(text) > 64:
        _fail(f"{what}: ungueltige GUID {value!r}")
    if any(character.isspace() for character in text):
        _fail(f"{what}: Leerzeichen in GUID {value!r}")
    if _GUID_HEX_RE.match(text):
        return "{" + text + "}"
    if _GUID_LEGACY_RE.match(text):
        return "{" + text + "}"
    _fail(
        f"{what}: GUID {value!r} hat nicht das Format "
        "'{8-4-4-4-12}' (Hexziffern) -- Beispiel: {00000000-0000-0000-0000-000000000000}"
    )


def _optional_guid(value: Any, what: str) -> str:
    """``guid`` ist optional; fehlt es, vergibt :func:`plan_model` wie bisher."""
    if value is None:
        return ""
    return normalize_guid(value, what)


# --------------------------------------------------------------------------
# Validierung
# --------------------------------------------------------------------------


def _fail(message: str) -> NoReturn:
    raise QeaWriterError(message)


def _mapping(value: Any, what: str) -> Mapping[str, Any]:
    if not isinstance(value, Mapping):
        _fail(f"{what}: JSON-Objekt erwartet, gefunden {type(value).__name__}")
    return value


def _sequence(value: Any, what: str) -> Sequence[Any]:
    if isinstance(value, (str, bytes)) or not isinstance(value, Sequence):
        _fail(f"{what}: JSON-Liste erwartet, gefunden {type(value).__name__}")
    return value


def _text(
    value: Any,
    what: str,
    *,
    default: str | None = None,
    allow_empty: bool = True,
) -> str:
    if value is None:
        if default is None:
            _fail(f"{what}: Pflichtfeld fehlt")
        return default
    if not isinstance(value, str):
        _fail(f"{what}: Zeichenkette erwartet, gefunden {type(value).__name__}")
    if not allow_empty and not value.strip():
        _fail(f"{what}: darf nicht leer sein")
    return value


def _free_text(value: Any, what: str, *, default: str = "") -> str:
    """Freitext (Notizen, Tag-Werte): Inhalt unveraendert, auch mit Zeilenumbruechen."""
    if value is None:
        return default
    if not isinstance(value, str):
        _fail(f"{what}: Zeichenkette erwartet, gefunden {type(value).__name__}")
    return value


def _check_keys(obj: Mapping[str, Any], allowed: set[str], what: str) -> None:
    unknown = sorted(set(obj) - allowed)
    if unknown:
        _fail(f"{what}: unbekannte Felder {unknown} (erlaubt: {sorted(allowed)})")


def _tags(value: Any, what: str) -> tuple[tuple[str, str], ...]:
    """Tagged Values als Tupel (Property, Value), kanonisch sortiert."""
    if value is None:
        return ()
    obj = _mapping(value, what)
    rows: list[tuple[str, str]] = []
    for key, val in obj.items():
        prop = _text(key, f"{what}.<Schluessel>", allow_empty=False)
        if isinstance(val, bool):
            text = "True" if val else "False"
        elif isinstance(val, (int, float)):
            text = str(val)
        elif val is None:
            _fail(f"{what}[{prop!r}]: Wert ist null")
        else:
            text = _free_text(val, f"{what}[{prop!r}]")
        rows.append((prop, text))
    return tuple(sorted(rows))


def _normalize_path(raw: Any, what: str) -> str:
    path = _text(raw, what, allow_empty=False)
    if "\\" in path:
        _fail(f"{what}: Backslash in Pfad {path!r} -- Pfadtrenner ist '/'")
    if "::" in path:
        _fail(f"{what}: '::' ist als Trenner fuer Element-Referenzen reserviert ({path!r})")
    if path.startswith("/") or path.endswith("/") or "//" in path:
        _fail(f"{what}: ungueltiger Pfad {path!r} (kein fuehrender/abschliessender '/', kein '//')")
    parts = path.split("/")
    for part in parts:
        if part in ("", ".", ".."):
            _fail(f"{what}: ungueltiges Pfadsegment {part!r} in {path!r}")
    return path


# --------------------------------------------------------------------------
# Plan (validiertes, sortiertes Modell)
# --------------------------------------------------------------------------


@dataclass
class Package:
    path: str
    name: str
    parent_path: str
    stereotype: str
    notes: str
    tags: tuple[tuple[str, str], ...]
    guid: str = ""
    package_id: int = 0
    tpos: int = 0
    mirror_object_id: int | None = None
    mirror_tpos: int = 0


@dataclass
class Element:
    package_path: str
    name: str
    stereotype: str
    ea_type: str
    notes: str
    alias: str
    status: str
    tags: tuple[tuple[str, str], ...]
    guid: str = ""
    #: Herkunftsschluessel aus dem Katalog (``origin``). Ist er gesetzt, leitet
    #: sich die GUID daraus ab -- das Element behaelt seine Kennung, auch wenn
    #: es seine Rolle oder sein Paket wechselt.
    origin: str = ""
    #: Tags, die EA in ``t_xref`` (Name='CustomProperties') haelt.
    xref_tags: tuple[tuple[str, str], ...] = ()
    object_id: int = 0
    tpos: int = 0
    #: EA-Objekt-Untertyp: 0 = normal, 8 = Composite-Element (Doppelklick oeffnet DefaultDiagram).
    ntype: int = 0


@dataclass
class Ref:
    """Kantenendpunkt: Element oder Paket (EA erlaubt beides)."""

    kind: str  # "element" | "package"
    package_path: str  # Containerpfad des Elements bzw. Pfad des Pakets
    name: str  # Elementname; "" bei Paketen
    element: Element | None = field(default=None, repr=False, compare=False)
    package: Package | None = field(default=None, repr=False, compare=False)


@dataclass
class Connector:
    source_package: str
    source_name: str
    target_package: str
    target_name: str
    stereotype: str
    ea_type: str
    name: str
    direction: str
    notes: str
    tags: tuple[tuple[str, str], ...]
    source: Ref | None = field(default=None, repr=False, compare=False)
    target: Ref | None = field(default=None, repr=False, compare=False)
    source_object_id: int = 0
    target_object_id: int = 0
    guid: str = ""
    connector_id: int = 0


@dataclass
class DiagramMembership:
    """Ein Element auf einer Sicht: Position optional, Reihenfolge fest."""

    object_id: int
    left: int = 0
    top: int = 0
    right: int = 0
    bottom: int = 0
    sequence: int = 0


@dataclass
class Diagram:
    """Eine Sicht (t_diagram) mit ihren Mitgliedern (t_diagramobjects)."""

    name: str
    package_path: str
    diagram_type: str = "Custom"
    mdg_viewpoint: str = ""
    notes: str = ""
    stereotype: str = ""
    is_default: bool = False
    parent_name: str = ""
    parent_object_id: int = 0
    composite_object_id: int = 0
    composite_client_guid: str = ""
    members: tuple[DiagramMembership, ...] = ()
    guid: str = ""
    diagram_id: int = 0


@dataclass
class ModelPlan:
    profile: str
    packages: list[Package]
    elements: list[Element]
    connectors: list[Connector]
    # (object_id, property, value, guid)
    object_tags: list[tuple[int, str, str, str]] = field(default_factory=list)
    # (connector_id, property, value, guid)
    connector_tags: list[tuple[int, str, str, str]] = field(default_factory=list)
    # (xref_id, xref_name, xref_type, description, client_guid, supplier_guid, visibility)
    xrefs: list[tuple[str, str, str, str | None, str, str | None, str | None]] = field(
        default_factory=list
    )
    # Sichten. Der Writer legt keine Geometrie fest -- er schreibt nur, was im
    # IR belegt ist. Leere Geometrie ist erlaubt: EA ordnet beim ersten
    # Oeffnen an (Auto Layout), die Sicht und ihre Mitglieder stehen aber.
    diagrams: list["Diagram"] = field(default_factory=list)


# --------------------------------------------------------------------------
# Aufbau
# --------------------------------------------------------------------------


def _read_packages(ir: Mapping[str, Any]) -> list[Package]:
    raw = _sequence(ir.get("packages"), "packages")
    packages: dict[str, Package] = {}
    for index, item in enumerate(raw):
        what = f"packages[{index}]"
        obj = _mapping(item, what)
        _check_keys(obj, _PACKAGE_KEYS, what)
        raw_path = obj.get("path")
        if raw_path is None:
            raw_parent = obj.get("parent")
            raw_name = obj.get("name")
            if raw_parent:
                raw_path = f"{raw_parent}/{raw_name}"
            else:
                raw_path = raw_name
        path = _normalize_path(raw_path, f"{what}.path")
        if path in packages:
            _fail(f"{what}.path: Paket {path!r} ist mehrfach deklariert")
        segment = path.rsplit("/", 1)[-1]
        declared = obj.get("name")
        name = (
            segment
            if declared is None
            else _text(declared, f"{what}.name", allow_empty=False)
        )
        packages[path] = Package(
            path=path,
            name=name,
            parent_path=path.rsplit("/", 1)[0] if "/" in path else "",
            stereotype=_text(obj.get("stereotype"), f"{what}.stereotype", default=""),
            notes=_free_text(obj.get("notes"), f"{what}.notes"),
            tags=_tags(obj.get("tags"), f"{what}.tags"),
            guid=_optional_guid(obj.get("guid"), f"{what}.guid"),
        )
    if not packages:
        _fail("packages: das IR enthaelt kein Paket -- eine leere .qea ist kein Ergebnis")
    for pkg in packages.values():
        if pkg.parent_path and pkg.parent_path not in packages:
            _fail(
                f"packages: Elternpaket {pkg.parent_path!r} von {pkg.path!r} ist nicht deklariert"
            )
    return [packages[path] for path in sorted(packages)]


def _element_name(value: Any, what: str) -> str:
    """Elementname verbatim. Leer ist erlaubt (echte Modelle enthalten z. B.
    unbenannte Notizen/Texte); referenziert werden sie ueber 'paket::#N'."""
    name = _text(value, what)
    if "::" in name:
        _fail(f"{what}: '::' ist im Elementnamen reserviert ({name!r})")
    return name


def _read_elements(ir: Mapping[str, Any], packages: Mapping[str, Package]) -> list[Element]:
    raw = _sequence(ir.get("elements"), "elements")
    elements: list[Element] = []
    for index, item in enumerate(raw):
        what = f"elements[{index}]"
        obj = _mapping(item, what)
        _check_keys(obj, _ELEMENT_KEYS, what)
        package = _normalize_path(obj.get("package"), f"{what}.package")
        if package not in packages:
            _fail(f"{what}.package: Paket {package!r} ist nicht deklariert")
        elements.append(
            Element(
                package_path=package,
                name=_element_name(obj.get("name"), f"{what}.name"),
                stereotype=_text(obj.get("stereotype"), f"{what}.stereotype", default=""),
                ea_type=_text(
                    obj.get("ea_type"),
                    f"{what}.ea_type",
                    default=DEFAULT_OBJECT_TYPE,
                    allow_empty=False,
                ),
                notes=_free_text(obj.get("notes"), f"{what}.notes"),
                alias=_text(obj.get("alias"), f"{what}.alias", default=""),
                status=_text(obj.get("status"), f"{what}.status", default=""),
                tags=_tags(obj.get("tags"), f"{what}.tags"),
                guid=_optional_guid(obj.get("guid"), f"{what}.guid"),
                origin=_origin_key(obj.get("origin"), f"{what}.origin"),
                xref_tags=_tags(obj.get("xref_tags"), f"{what}.xref_tags"),
            )
        )
    return elements


def _element_index(elements: Sequence[Element]) -> dict[tuple[str, str], list[Element]]:
    """(Paket, Name) -> Treffer in kanonischer Reihenfolge.

    Gleichnamige Elemente im selben Paket sind in echten Modellen vorhanden.
    Sie werden nach Inhalt sortiert; die Position (1-basiert) ist die Nummer,
    mit der eine Kanten-Referenz eindeutig adressiert ('paket::name#2').
    """
    index: dict[tuple[str, str], list[Element]] = {}
    for element in elements:
        index.setdefault((element.package_path, element.name), []).append(element)
    for group in index.values():
        group.sort(key=lambda e: (e.ea_type, e.notes, e.alias, e.status, tuple(sorted(e.tags)), e.origin, (e.guid or "").upper()))
    return index


def _resolve_ref(
    ref: Any,
    what: str,
    index: Mapping[tuple[str, str], list[Element]],
    packages: Mapping[str, Package],
) -> Ref:
    """Liest einen Endpunkt: '<paketpfad>::<elementname>[#N]' oder '<paketpfad>'."""
    text = _text(ref, what, allow_empty=False)

    if "::" not in text:
        path = _normalize_path(text, what)
        package = packages.get(path)
        if package is None:
            _fail(f"{what}: Referenz {text!r} zeigt auf kein deklariertes Paket")
        if not package.parent_path:
            _fail(
                f"{what}: Wurzelpaket {path!r} hat keinen t_object-Spiegel "
                "und kann kein Kantenendpunkt sein"
            )
        return Ref(kind="package", package_path=path, name="", package=package)

    package_path, rest = text.rsplit("::", 1)
    package_path = _normalize_path(package_path, f"{what}.package")
    if not rest:
        _fail(
            f"{what}: Elementname in Referenz {text!r} fehlt "
            "(unbenannte Elemente mit '<paket>::#<n>' adressieren)"
        )

    occurrence: int | None = None
    group = index.get((package_path, rest))
    if group is None:
        name, sep, number = rest.rpartition("#")
        if sep and number.isdigit():
            group = index.get((package_path, name))
            if group is not None:
                occurrence = int(number)
                rest = name
    if group is None:
        _fail(f"{what}: Referenz {text!r} zeigt auf kein deklariertes Element")
    if occurrence is None:
        if len(group) > 1:
            forms = ", ".join(f"{package_path}::{rest}#{pos}" for pos in range(1, len(group) + 1))
            _fail(
                f"{what}: Referenz {text!r} ist mehrdeutig ({len(group)} gleichnamige Elemente) "
                f"-- eindeutig mit {forms}"
            )
        element = group[0]
    else:
        if not 1 <= occurrence <= len(group):
            _fail(
                f"{what}: Referenz {text!r} verlangt Vorkommen {occurrence}, "
                f"vorhanden sind {len(group)}"
            )
        element = group[occurrence - 1]
    return Ref(
        kind="element",
        package_path=package_path,
        name=element.name,
        element=element,
    )


def _read_connectors(
    ir: Mapping[str, Any],
    elements: Sequence[Element],
    packages: Mapping[str, Package],
) -> list[Connector]:
    raw = _sequence(ir.get("connectors"), "connectors")
    index = _element_index(elements)
    connectors: list[Connector] = []
    for pos, item in enumerate(raw):
        what = f"connectors[{pos}]"
        obj = _mapping(item, what)
        _check_keys(obj, _CONNECTOR_KEYS, what)
        source = _resolve_ref(obj.get("source"), f"{what}.source", index, packages)
        target = _resolve_ref(obj.get("target"), f"{what}.target", index, packages)
        connectors.append(
            Connector(
                source_package=source.package_path,
                source_name=source.name,
                target_package=target.package_path,
                target_name=target.name,
                stereotype=_text(obj.get("stereotype"), f"{what}.stereotype", default=""),
                ea_type=_text(
                    obj.get("ea_type"),
                    f"{what}.ea_type",
                    default=DEFAULT_CONNECTOR_TYPE,
                    allow_empty=False,
                ),
                name=_text(obj.get("name"), f"{what}.name", default=""),
                direction=_text(
                    obj.get("direction"),
                    f"{what}.direction",
                    default=DEFAULT_DIRECTION,
                    allow_empty=False,
                ),
                notes=_free_text(obj.get("notes"), f"{what}.notes"),
                tags=_tags(obj.get("tags"), f"{what}.tags"),
                guid=_optional_guid(obj.get("guid"), f"{what}.guid"),
                source=source,
                target=target,
            )
        )
    return connectors


def _ref_guid(ref: Ref) -> str:
    if ref.element is not None:
        return ref.element.guid
    if ref.package is not None:
        return ref.package.guid
    _fail("interner Fehler: Endpunkt ohne Objekt")  # pragma: no cover


def _ref_object_id(ref: Ref) -> int:
    if ref.element is not None:
        return ref.element.object_id
    if ref.package is not None and ref.package.mirror_object_id is not None:
        return ref.package.mirror_object_id
    _fail(f"interner Fehler: Endpunkt {ref.package_path!r} ohne Object_ID")  # pragma: no cover


def _connector_base_key(connector: Connector) -> str:
    """GUID-Basis einer Kante: Endpunkt-Identitaet + Stereotyp + Name + Typ."""
    if connector.source is None or connector.target is None:  # pragma: no cover
        _fail("interner Fehler: Kante ohne aufgeloeste Endpunkte")
    return (
        f"connector|{_ref_guid(connector.source)}|{_ref_guid(connector.target)}"
        f"|{connector.stereotype}|{connector.name}|{connector.ea_type}"
    )


def _assign_guids(
    items: Sequence[Any],
    base_key,
    content_key,
    set_guid,
) -> None:
    """GUIDs deterministisch vergeben, Duplikate mit #2, #3 ... nummerieren.

    Der erste Treffer einer Basis behaelt die kanonische GUID. Weitere Treffer
    werden nach ihrem Inhalt sortiert und mit '<basis>#<n>' gehasht. Bei
    inhaltlich identischen Duplikaten ist die Zuordnung beliebig -- das
    Ergebnis ist trotzdem byte-identisch, weil die Zeilen ununterscheidbar sind.

    Objekte mit bereits gesetzter ``guid`` (Vorgabe aus dem IR) bleiben
    unangetastet; ihre Eindeutigkeit prueft :func:`_check_unique`.
    """
    groups: dict[str, list[Any]] = {}
    for item in items:
        if getattr(item, "guid", ""):
            continue
        origin = getattr(item, "origin", "")
        if origin:
            # Katalogelement: die Kennung folgt der Herkunft -- nicht dem Ort,
            # dem Namen oder der Rolle im Modell. Gleiche Herkunft, gleiche
            # Kennung; eine etwaige Zufallskennung des Katalogs tritt zurueck.
            set_guid(item, _format_guid(origin))
            continue
        groups.setdefault(base_key(item), []).append(item)
    for key in sorted(groups):
        group = sorted(groups[key], key=content_key)
        # Schon vorhandene Kennungen (etwa die des Katalogs) bleiben reserviert.
        belegt = {getattr(item, "guid", "").upper() for item in items if getattr(item, "guid", "")}
        for offset, item in enumerate(group):
            kandidat = _format_guid(key if offset == 0 else f"{key}#{offset + 1}")
            stufe = offset + 1
            while kandidat.upper() in belegt:
                stufe += 1
                kandidat = _format_guid(f"{key}#{stufe}")
            belegt.add(kandidat.upper())
            set_guid(item, kandidat)


def plan_model(ir: Any, *, allow_empty: bool = False) -> ModelPlan:
    """Validiert das IR, vergibt GUIDs und IDs, liefert den Schreibplan."""
    obj = _mapping(ir, "IR")
    _check_keys(obj, _TOP_LEVEL_KEYS, "IR")
    version = obj.get("ir_version")
    if version != IR_VERSION:
        _fail(f"ir_version: erwartet {IR_VERSION}, gefunden {version!r}")
    technology = _mapping(obj.get("technology", {}), "technology")
    _check_keys(technology, _TECHNOLOGY_KEYS, "technology")
    profile = _text(technology.get("profile"), "technology.profile", default="")
    # Sichten sind ab 2.5 Teil des Writers: Name, Typ, Paket und Mitglieder.
    # Geometrie bleibt optional; fehlt sie, ordnet EA beim Oeffnen an.

    packages = _read_packages(obj)
    package_map = {pkg.path: pkg for pkg in packages}
    elements = _read_elements(obj, package_map)
    if not elements and not allow_empty:
        _fail("elements: das IR enthaelt kein Element -- Abbruch statt leeres Modell")
    connectors = _read_connectors(obj, elements, package_map)

    # Paket-GUID: letztes Pfadsegment (logischer Schluessel), nicht der Anzeigename
    _assign_guids(
        packages,
        base_key=lambda p: f"{p.parent_path}|Package|{p.path.rsplit('/', 1)[-1]}",
        content_key=lambda p: (p.notes, p.tags),
        set_guid=lambda p, g: setattr(p, "guid", g),
    )
    # Element-GUID: sha256("<paketpfad>|<stereotype>|<name>")
    _assign_guids(
        elements,
        base_key=lambda e: f"{e.package_path}|{e.stereotype}|{e.name}",
        content_key=lambda e: (e.ea_type, e.notes, e.alias, e.status, e.tags),
        set_guid=lambda e, g: setattr(e, "guid", g),
    )

    # Paket-IDs: 1..N in Pfadsortierung (stabil), TPos je Elternpaket
    sibling_positions: dict[str, int] = {}
    for package in sorted(packages, key=lambda p: p.path):
        package.tpos = sibling_positions.get(package.parent_path, 0)
        sibling_positions[package.parent_path] = package.tpos + 1
    for package_id, package in enumerate(sorted(packages, key=lambda p: p.path), start=1):
        package.package_id = package_id

    # Objekt-IDs: Paketspiegel + Elemente gemeinsam, getrennte Nummernraeume
    # zu t_package. Sortierung (Paketpfad, Name, Stereotyp, ea_type, GUID).
    object_rows: list[tuple[tuple[Any, ...], Any]] = []
    for package in packages:
        if not package.parent_path:
            continue  # Wurzelpaket hat keinen t_object-Spiegel (EA-Konvention)
        object_rows.append(
            (
                (package.parent_path, package.name, "Package", "Package", package.guid),
                package,
            )
        )
    for element in elements:
        object_rows.append(
            (
                (element.package_path, element.name, element.stereotype, element.ea_type, element.guid),
                element,
            )
        )
    object_rows.sort(key=lambda item: item[0])
    per_package_tpos: dict[str, int] = {}
    for object_id, (_, owner) in enumerate(object_rows, start=1):
        if isinstance(owner, Package):
            owner.mirror_object_id = object_id
            owner.mirror_tpos = owner.tpos
            per_package_tpos.setdefault(owner.parent_path, 0)
        else:
            owner.object_id = object_id
            owner.tpos = per_package_tpos.get(owner.package_path, 0)
            per_package_tpos[owner.package_path] = owner.tpos + 1

    # Kanten-GUID: Endpunkt-GUIDs + Stereotyp + Name + Typ, Duplikate #n
    _assign_guids(
        connectors,
        base_key=_connector_base_key,
        content_key=lambda c: (c.direction, c.notes, c.tags),
        set_guid=lambda c, g: setattr(c, "guid", g),
    )
    for connector_id, connector in enumerate(
        sorted(
            connectors,
            key=lambda c: (
                c.source_package,
                c.source_name,
                c.target_package,
                c.target_name,
                c.stereotype,
                c.name,
                c.ea_type,
                c.guid,
            ),
        ),
        start=1,
    ):
        connector.connector_id = connector_id
        if connector.source is None or connector.target is None:  # pragma: no cover
            _fail("interner Fehler: Kante ohne aufgeloeste Endpunkte")
        connector.source_object_id = _ref_object_id(connector.source)
        connector.target_object_id = _ref_object_id(connector.target)

    # Tagged Values: eigene GUIDs, IDs in (Owner-ID, Property)-Sortierung
    object_tags: list[tuple[int, str, str, str]] = []
    for element in sorted(elements, key=lambda e: e.object_id):
        # Herkunft mitschreiben: aus ihr leitet der naechste Lauf die GUID ab,
        # ohne dass sich etwas aendert, wenn das Element umzieht oder umbenannt wird.
        paare = dict(element.tags)
        if element.origin:
            paare["Herkunft"] = "katalog:" + element.origin
        for prop, wert in sorted(paare.items()):
            object_tags.append(
                (element.object_id, prop, wert, _format_guid(f"tag|{element.guid}|{prop}"))
            )
    for package in sorted(packages, key=lambda p: p.package_id):
        owner_guid = package.guid
        owner_id = package.mirror_object_id if package.mirror_object_id else 0
        if not owner_id:
            # Wurzelpaket ohne Spiegel: Tags haengen am Paket selbst (Object_ID 0
            # waere falsch) -- deshalb laut abbrechen statt still verlieren.
            if package.tags:
                _fail(
                    f"packages[{package.path!r}].tags: Wurzelpakete haben keinen "
                    "t_object-Spiegel und koennen keine Tagged Values tragen"
                )
            continue
        for prop, value in sorted(package.tags):
            object_tags.append((owner_id, prop, value, _format_guid(f"tag|{owner_guid}|{prop}")))
    object_tags.sort(key=lambda row: (row[0], row[1]))

    connector_tags: list[tuple[int, str, str, str]] = []
    for connector in sorted(connectors, key=lambda c: c.connector_id):
        for prop, value in sorted(connector.tags):
            connector_tags.append(
                (connector.connector_id, prop, value, _format_guid(f"tag|{connector.guid}|{prop}"))
            )
    connector_tags.sort(key=lambda row: (row[0], row[1]))

    # t_xref: Stereotyp-Eintraege (EA-Konvention @STEREO;Name=...;FQName=...;@ENDSTEREO;),
    # CustomProperties (Tagged Values in t_xref) sowie DefaultDiagram-Links fuer
    # native EA-Composite-Navigation (NType=8 + Client=Element-GUID, Supplier=Diagramm-GUID).
    # Tupel: (XrefID, Name, Type, Description, Client, Supplier, Visibility)
    xrefs: list[tuple[str, str, str, str | None, str, str | None, str | None]] = []
    for package in packages:
        if package.stereotype:
            xrefs.append(
                (
                    _format_guid(f"xref|element property|{package.guid}|{package.stereotype}"),
                    "Stereotypes",
                    "element property",
                    _stereo_description(package.stereotype, profile),
                    package.guid,
                    None,
                    None,
                )
            )
    for element in elements:
        if element.stereotype:
            xrefs.append(
                (
                    _format_guid(f"xref|element property|{element.guid}|{element.stereotype}"),
                    "Stereotypes",
                    "element property",
                    _stereo_description(element.stereotype, profile),
                    element.guid,
                    None,
                    None,
                )
            )
        for prop, value in sorted(element.xref_tags):
            xrefs.append(
                (
                    _format_guid(f"xref|CustomProperties|{element.guid}|{prop}"),
                    "CustomProperties",
                    "element property",
                    _custom_prop_description(prop, value),
                    element.guid,
                    None,
                    None,
                )
            )
    for connector in connectors:
        if connector.stereotype:
            xrefs.append(
                (
                    _format_guid(f"xref|connector property|{connector.guid}|{connector.stereotype}"),
                    "Stereotypes",
                    "connector property",
                    _stereo_description(connector.stereotype, profile),
                    connector.guid,
                    None,
                    None,
                )
            )

    _check_unique([p.guid for p in packages], "t_package.ea_guid")
    _check_unique([e.guid for e in elements], "t_object.ea_guid (Elemente)")
    all_object_guids = [p.guid for p in packages] + [e.guid for e in elements]
    _check_unique(all_object_guids, "t_object.ea_guid")
    _check_unique([c.guid for c in connectors], "t_connector.ea_guid")

    diagrams = _read_diagrams(obj, package_map, elements)
    # Kennung erst vergeben, dann Eindeutigkeit pruefen -- vorher sind alle
    # Felder leer und die Pruefung meldete faelschlich "".
    _assign_guids(
        diagrams,
        base_key=lambda d: f"Diagram|{d.package_path}|{d.name}",
        content_key=lambda d: (
            d.diagram_type,
            d.mdg_viewpoint,
            d.notes,
            d.parent_object_id,
            d.composite_object_id,
            d.members,
        ),
        set_guid=lambda d, g: setattr(d, "guid", g),
    )
    _check_unique([d.guid for d in diagrams], "t_diagram.ea_guid")

    # Native EA-Composite-Navigation (getrennt von Eigentuemerschaft t_diagram.ParentID):
    # Markiert das Ziel-Element mit t_object.NType = 8 und traegt den EA-kompatiblen
    # DefaultDiagram-Verweis in t_xref ein (Client = Element-GUID, Supplier = Diagramm-GUID).
    elements_by_id = {e.object_id: e for e in elements}
    for diagram in diagrams:
        if diagram.composite_object_id:
            target_el = elements_by_id[diagram.composite_object_id]
            target_el.ntype = 8
            xrefs.append(
                (
                    _format_guid(f"xref|DefaultDiagram|{target_el.guid}|{diagram.guid}"),
                    "DefaultDiagram",
                    "element property",
                    None,
                    target_el.guid,
                    diagram.guid,
                    "Public",
                )
            )

    xrefs.sort(key=lambda row: (row[4], row[2], row[1], row[3] or "", row[5] or ""))
    _check_unique(
        [r[0] for r in xrefs], "t_xref.XrefID (GUID-Kollision zwischen t_xref-Eintraegen)"
    )

    return ModelPlan(
        profile=profile,
        packages=sorted(packages, key=lambda p: p.package_id),
        elements=sorted(elements, key=lambda e: e.object_id),
        connectors=sorted(connectors, key=lambda c: c.connector_id),
        object_tags=object_tags,
        connector_tags=connector_tags,
        xrefs=xrefs,
        diagrams=sorted(diagrams, key=lambda d: (d.package_path, d.parent_object_id, d.name)),
    )


_DIAGRAM_KEYS = {
    "name",
    "package",
    "type",
    "diagram_type",
    "mdg",
    "notes",
    "stereotype",
    "default",
    "is_default",
    "parent",
    "composite",
    "members",
    "guid",
}
_DIAGRAM_MEMBER_KEYS = {"element", "left", "top", "right", "bottom", "sequence"}
_COMPOSITE_UNSUPPORTED_TYPES = frozenset({"Package", "Note", "Text", "Boundary", "DiagramFrame"})


def _resolve_diagram_element_ref(
    raw_ref: Any,
    what: str,
    *,
    diagram_package: str,
    index: Mapping[tuple[str, str], list[Element]],
    by_guid: Mapping[str, Element],
    by_name: Mapping[str, list[Element]],
    packages: Mapping[str, Package],
    kind_label: str,
) -> Element:
    """Loest eine Element-Referenz fuer Diagramm-Parent oder Composite eindeutig auf.

    Unterstuetzt die bestehenden IR-Referenzkonventionen:
    - ``<paketpfad>::<elementname>[#<n>]`` (wie Kantenendpunkte)
    - Element-GUID (mit oder ohne geschweifte Klammern)
    - eindeutiger Kurzname im selben Paket (oder modellweit, wenn eindeutig)

    Paketpfade, unbekannte oder mehrdeutige Referenzen werden laut abgelehnt.
    """
    text = _text(raw_ref, what, allow_empty=False).strip()
    if "::" in text:
        resolved = _resolve_ref(text, what, index, packages)
        if resolved.element is None:  # pragma: no cover
            _fail(f"{what}: Referenz {text!r} zeigt auf kein Element")
        return resolved.element

    # GUID-Referenz (mit oder ohne geschweifte Klammern)
    guid_key = text.upper()
    if guid_key in by_guid:
        return by_guid[guid_key]
    if not (guid_key.startswith("{") and guid_key.endswith("}")):
        braced = "{" + guid_key + "}"
        if braced in by_guid:
            return by_guid[braced]
    if text.startswith("{") and text.endswith("}"):
        _fail(f"{what}: Element-GUID {text!r} steht nicht im IR")

    # Paketpfad ist kein Element-Parent und kein Composite-Ziel
    normalized_pkg = "/".join(seg.strip() for seg in text.split("/") if seg.strip())
    if normalized_pkg in packages:
        _fail(
            f"{what}: Paket {text!r} ist kein gueltiges {kind_label} "
            "(Paket-Zugehoerigkeit ueber 'package' angeben; Element-Referenz als '<paket>::<name>' oder GUID)"
        )

    # Eindeutiger Kurzname: zuerst im Diagrammpaket, dann modellweit
    local_hits = index.get((diagram_package, text))
    if local_hits is not None:
        if len(local_hits) > 1:
            forms = ", ".join(
                f"{diagram_package}::{text}#{pos}" for pos in range(1, len(local_hits) + 1)
            )
            _fail(
                f"{what}: Referenz {text!r} ist mehrdeutig ({len(local_hits)} gleichnamige Elemente "
                f"in {diagram_package!r}) -- eindeutig mit {forms}"
            )
        return local_hits[0]

    global_hits = by_name.get(text)
    if global_hits:
        if len(global_hits) > 1:
            forms = ", ".join(sorted({f"{e.package_path}::{e.name}" for e in global_hits}))
            _fail(
                f"{what}: Referenz {text!r} ist mehrdeutig ({len(global_hits)} gleichnamige Elemente) "
                f"-- eindeutig mit {forms}"
            )
        return global_hits[0]

    _fail(f"{what}: Referenz {text!r} zeigt auf kein deklariertes Element")


def _read_diagrams(
    ir: Mapping[str, Any],
    packages: Mapping[str, "Package"],
    elements: Sequence["Element"],
) -> list["Diagram"]:
    """Sichten aus dem IR lesen und ihre Mitglieder, Eigentuemer und Composite-Links pruefen.

    ``members[].element``, ``parent`` und ``composite`` (falls Referenz) nutzen
    die bestehenden IR-Referenzkonventionen (``<paketpfad>::<name>[#<n>]`` oder
    Element-GUID). Unbekannte oder mehrdeutige Referenzen sind ein harter Fehler.
    """
    raw = ir.get("diagrams", [])
    if raw is None:
        raw = []
    if not isinstance(raw, Sequence) or isinstance(raw, (str, bytes)):
        _fail("diagrams: Liste erwartet")
    index = _element_index(elements)
    by_guid = {e.guid.upper(): e for e in elements}
    by_ref: dict[str, list["Element"]] = {}
    by_name: dict[str, list["Element"]] = {}
    for element in elements:
        by_ref.setdefault(f"{element.package_path}::{element.name}", []).append(element)
        by_name.setdefault(element.name, []).append(element)

    out: list[Diagram] = []
    composite_owners: dict[int, str] = {}
    for index_pos, item in enumerate(raw):
        what = f"diagrams[{index_pos}]"
        entry = _mapping(item, what)
        _check_keys(entry, _DIAGRAM_KEYS, what)
        name = _text(entry.get("name"), f"{what}.name", allow_empty=False)
        package_path = _normalize_path(entry.get("package"), f"{what}.package")
        if package_path not in packages:
            _fail(f"{what}.package: Paket {package_path!r} ist nicht deklariert")
        diagram_type = _text(
            entry.get("type", entry.get("diagram_type")), f"{what}.type", default="Custom"
        )
        mdg = _text(entry.get("mdg"), f"{what}.mdg", default="")
        is_default = entry.get("default", entry.get("is_default", False))
        if not isinstance(is_default, bool):
            _fail(f"{what}.default: Wahrheitswert erwartet")

        # 1) Diagramm-Eigentuemerschaft (t_diagram.ParentID)
        parent_el: Element | None = None
        parent_name = ""
        raw_parent = entry.get("parent")
        if raw_parent is not None:
            raw_parent_text = _text(raw_parent, f"{what}.parent", default="").strip()
            if raw_parent_text:
                parent_el = _resolve_diagram_element_ref(
                    raw_parent_text,
                    f"{what}.parent",
                    diagram_package=package_path,
                    index=index,
                    by_guid=by_guid,
                    by_name=by_name,
                    packages=packages,
                    kind_label="Element-Parent",
                )
                if parent_el.package_path != package_path:
                    _fail(
                        f"{what}.parent: Eltern-Element {parent_el.package_path}::{parent_el.name} "
                        f"liegt in Paket {parent_el.package_path!r}, Sicht aber in {package_path!r} -- "
                        "Eigentuemerschaft erfordert dasselbe Paket "
                        "(fuer paketuebergreifende Navigation 'composite' ohne 'parent' verwenden)"
                    )
                parent_name = f"{parent_el.package_path}::{parent_el.name}"

        # 2) Native EA-Composite-Navigation (getrennt von Eigentuemerschaft)
        composite_el: Element | None = None
        raw_composite = entry.get("composite")
        if raw_composite is None or raw_composite is False:
            composite_el = None
        elif raw_composite is True:
            if parent_el is None:
                _fail(
                    f"{what}.composite: true erfordert ein gesetztes 'parent'-Element "
                    "(oder eine explizite Element-Referenz)"
                )
            composite_el = parent_el
        elif isinstance(raw_composite, str):
            raw_comp_text = raw_composite.strip()
            if raw_comp_text:
                composite_el = _resolve_diagram_element_ref(
                    raw_comp_text,
                    f"{what}.composite",
                    diagram_package=package_path,
                    index=index,
                    by_guid=by_guid,
                    by_name=by_name,
                    packages=packages,
                    kind_label="Composite-Element",
                )
        else:
            _fail(
                f"{what}.composite: Wahrheitswert oder Element-Referenz erwartet, "
                f"gefunden {type(raw_composite).__name__}"
            )

        if composite_el is not None:
            if composite_el.ea_type in _COMPOSITE_UNSUPPORTED_TYPES:
                _fail(
                    f"{what}.composite: Element-Typ {composite_el.ea_type!r} "
                    "unterstuetzt keine native Composite-Navigation"
                )
            previous = composite_owners.get(composite_el.object_id)
            if previous is not None:
                _fail(
                    f"{what}.composite: Element {composite_el.package_path}::{composite_el.name} "
                    f"hat bereits die Composite-Sicht {previous!r} -- EA erlaubt nur ein DefaultDiagram je Element"
                )
            composite_owners[composite_el.object_id] = name

        members: list[DiagramMembership] = []
        raw_members = entry.get("members", []) or []
        if not isinstance(raw_members, Sequence) or isinstance(raw_members, (str, bytes)):
            _fail(f"{what}.members: Liste erwartet")
        for position, raw_member in enumerate(raw_members):
            member_what = f"{what}.members[{position}]"
            member = _mapping(raw_member, member_what)
            _check_keys(member, _DIAGRAM_MEMBER_KEYS, member_what)
            ref = _text(member.get("element"), f"{member_what}.element", allow_empty=False)
            treffer = by_ref.get(ref)
            if not treffer and ref.upper() in by_guid:
                treffer = [by_guid[ref.upper()]]
            if not treffer:
                _fail(f"{member_what}.element: Element {ref!r} steht nicht im IR")
            element = treffer[0]
            left = _int(member.get("left"), f"{member_what}.left", default=0)
            top = _int(member.get("top"), f"{member_what}.top", default=0)
            right = _int(member.get("right"), f"{member_what}.right", default=left + 180)
            def_bottom = (top - 80) if top < 0 else (-80 if top == 0 else -(top + 80))
            raw_bottom = member.get("bottom")
            bottom = _int(raw_bottom, f"{member_what}.bottom", default=def_bottom) if raw_bottom is not None else def_bottom
            if top < 0 and bottom >= top:
                bottom = top - 80
            members.append(
                DiagramMembership(
                    object_id=element.object_id,
                    left=left,
                    top=top,
                    right=right,
                    bottom=bottom,
                    sequence=_int(member.get("sequence"), f"{member_what}.sequence", default=position),
                )
            )

        out.append(
            Diagram(
                name=name,
                package_path=package_path,
                diagram_type=diagram_type,
                mdg_viewpoint=mdg,
                notes=_free_text(entry.get("notes"), f"{what}.notes"),
                stereotype=_text(entry.get("stereotype"), f"{what}.stereotype", default=""),
                is_default=is_default,
                parent_name=parent_name,
                parent_object_id=parent_el.object_id if parent_el is not None else 0,
                composite_object_id=composite_el.object_id if composite_el is not None else 0,
                composite_client_guid=composite_el.guid if composite_el is not None else "",
                members=tuple(members),
                guid=_optional_guid(entry.get("guid"), f"{what}.guid"),
            )
        )
    names = [(d.package_path, d.parent_object_id, d.name.casefold()) for d in out]
    if len(set(names)) != len(names):
        _fail("diagrams: Name je Paket/Eigentuemer doppelt -- EA zeigt sonst zwei gleiche Sichten")
    return out


def _int(value: Any, what: str, *, default: int = 0) -> int:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, int):
        _fail(f"{what}: Ganzzahl erwartet, gefunden {type(value).__name__}")
    return value


def _check_unique(values: Sequence[str], what: str) -> None:
    # Verglichen wird ohne Gross-/Kleinschreibung: zwei Zeilen, die sich nur
    # darin unterscheiden, waeren fuer EA dieselbe Kennung.
    seen: dict[str, int] = {}
    first: dict[str, str] = {}
    for value in values:
        key = value.upper()
        seen[key] = seen.get(key, 0) + 1
        first.setdefault(key, value)
    duplicates = sorted(first[k] for k, count in seen.items() if count > 1)
    if duplicates:
        _fail(f"{what}: doppelte GUID(s) {duplicates[:5]} -- Input nicht eindeutig")


def _stereo_description(stereotype: str, profile: str) -> str:
    fq = f"FQName={profile}::{stereotype};" if profile else ""
    return f"@STEREO;Name={stereotype};{fq}@ENDSTEREO;"


def _custom_prop_description(prop: str, value: str) -> str:
    """Ein ``@PROP=``-Block, wie EA ihn in ``t_xref.Description`` ablegt."""
    return (
        f"@PROP=@NAME={prop}@ENDNAME;@TYPE=string@ENDTYPE;"
        f"@VALU={value}@ENDVALU;@PRMT=@ENDPRMT;@ENDPROP;"
    )


# --------------------------------------------------------------------------
# Schema
# --------------------------------------------------------------------------

_TABLE_DDL: dict[str, tuple[str, ...]] = {
    "t_package": (
        '"Package_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"Name" TEXT NULL COLLATE NOCASE',
        '"Parent_ID" INTEGER NULL DEFAULT 0',
        f'"CreatedDate" TEXT NULL DEFAULT \'{FIXED_DATE}\' COLLATE NOCASE',
        f'"ModifiedDate" TEXT NULL DEFAULT \'{FIXED_DATE}\' COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
        '"XMLPath" TEXT NULL COLLATE NOCASE',
        '"IsControlled" INTEGER NULL DEFAULT 0',
        '"LastLoadDate" TEXT NULL COLLATE NOCASE',
        '"LastSaveDate" TEXT NULL COLLATE NOCASE',
        f'"Version" TEXT NULL DEFAULT \'{FIXED_VERSION}\' COLLATE NOCASE',
        '"Protected" INTEGER NULL DEFAULT 0',
        '"PkgOwner" TEXT NULL COLLATE NOCASE',
        '"UMLVersion" TEXT NULL COLLATE NOCASE',
        '"UseDTD" INTEGER NULL DEFAULT 0',
        '"LogXML" INTEGER NULL DEFAULT 0',
        '"CodePath" TEXT NULL COLLATE NOCASE',
        '"Namespace" TEXT NULL COLLATE NOCASE',
        '"TPos" INTEGER NULL',
        '"PackageFlags" TEXT NULL COLLATE NOCASE',
        '"BatchSave" INTEGER NULL',
        '"BatchLoad" INTEGER NULL',
    ),
    "t_object": (
        '"Object_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"Object_Type" TEXT NULL COLLATE NOCASE',
        '"Diagram_ID" INTEGER NULL DEFAULT 0',
        '"Name" TEXT NULL COLLATE NOCASE',
        '"Alias" TEXT NULL COLLATE NOCASE',
        '"Author" TEXT NULL COLLATE NOCASE',
        f'"Version" TEXT NULL DEFAULT \'{FIXED_VERSION}\' COLLATE NOCASE',
        '"Note" TEXT NULL COLLATE NOCASE',
        '"Package_ID" INTEGER NULL DEFAULT 0',
        '"Stereotype" TEXT NULL COLLATE NOCASE',
        '"NType" INTEGER NULL DEFAULT 0',
        '"Complexity" TEXT NULL DEFAULT \'2\' COLLATE NOCASE',
        '"Effort" INTEGER NULL DEFAULT 0',
        '"Style" TEXT NULL COLLATE NOCASE',
        '"Backcolor" INTEGER NULL DEFAULT 0',
        '"BorderStyle" INTEGER NULL DEFAULT 0',
        '"BorderWidth" INTEGER NULL DEFAULT 0',
        '"Fontcolor" INTEGER NULL DEFAULT 0',
        '"Bordercolor" INTEGER NULL DEFAULT 0',
        f'"CreatedDate" TEXT NULL DEFAULT \'{FIXED_DATE}\' COLLATE NOCASE',
        f'"ModifiedDate" TEXT NULL DEFAULT \'{FIXED_DATE}\' COLLATE NOCASE',
        '"Status" TEXT NULL COLLATE NOCASE',
        '"Abstract" TEXT NULL COLLATE NOCASE',
        '"Tagged" INTEGER NULL DEFAULT 0',
        '"PDATA1" TEXT NULL COLLATE NOCASE',
        '"PDATA2" TEXT NULL COLLATE NOCASE',
        '"PDATA3" TEXT NULL COLLATE NOCASE',
        '"PDATA4" TEXT NULL COLLATE NOCASE',
        '"PDATA5" TEXT NULL COLLATE NOCASE',
        '"Concurrency" TEXT NULL COLLATE NOCASE',
        '"Visibility" TEXT NULL COLLATE NOCASE',
        '"Persistence" TEXT NULL COLLATE NOCASE',
        '"Cardinality" TEXT NULL COLLATE NOCASE',
        '"GenType" TEXT NULL COLLATE NOCASE',
        '"GenFile" TEXT NULL COLLATE NOCASE',
        '"Header1" TEXT NULL COLLATE NOCASE',
        '"Header2" TEXT NULL COLLATE NOCASE',
        '"Phase" TEXT NULL COLLATE NOCASE',
        '"Scope" TEXT NULL COLLATE NOCASE',
        '"GenOption" TEXT NULL COLLATE NOCASE',
        '"GenLinks" TEXT NULL COLLATE NOCASE',
        '"Classifier" INTEGER NULL',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
        '"ParentID" INTEGER NULL',
        '"RunState" TEXT NULL COLLATE NOCASE',
        '"Classifier_guid" TEXT NULL COLLATE NOCASE',
        '"TPos" INTEGER NULL',
        '"IsRoot" INTEGER NULL DEFAULT 0',
        '"IsLeaf" INTEGER NULL DEFAULT 0',
        '"IsSpec" INTEGER NULL DEFAULT 0',
        '"IsActive" INTEGER NULL DEFAULT 0',
        '"StateFlags" TEXT NULL COLLATE NOCASE',
        '"PackageFlags" TEXT NULL COLLATE NOCASE',
        '"Multiplicity" TEXT NULL COLLATE NOCASE',
        '"StyleEx" TEXT NULL COLLATE NOCASE',
        '"ActionFlags" TEXT NULL COLLATE NOCASE',
        '"EventFlags" TEXT NULL COLLATE NOCASE',
    ),
    "t_connector": (
        '"Connector_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"Name" TEXT NULL COLLATE NOCASE',
        '"Direction" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"Connector_Type" TEXT NULL COLLATE NOCASE',
        '"SubType" TEXT NULL COLLATE NOCASE',
        '"SourceCard" TEXT NULL COLLATE NOCASE',
        '"SourceAccess" TEXT NULL COLLATE NOCASE',
        '"SourceElement" TEXT NULL COLLATE NOCASE',
        '"DestCard" TEXT NULL COLLATE NOCASE',
        '"DestAccess" TEXT NULL COLLATE NOCASE',
        '"DestElement" TEXT NULL COLLATE NOCASE',
        '"SourceRole" TEXT NULL COLLATE NOCASE',
        '"SourceRoleType" TEXT NULL COLLATE NOCASE',
        '"SourceRoleNote" TEXT NULL COLLATE NOCASE',
        '"SourceContainment" TEXT NULL COLLATE NOCASE',
        '"SourceIsAggregate" INTEGER NULL DEFAULT 0',
        '"SourceIsOrdered" INTEGER NULL DEFAULT 0',
        '"SourceQualifier" TEXT NULL COLLATE NOCASE',
        '"DestRole" TEXT NULL COLLATE NOCASE',
        '"DestRoleType" TEXT NULL COLLATE NOCASE',
        '"DestRoleNote" TEXT NULL COLLATE NOCASE',
        '"DestContainment" TEXT NULL COLLATE NOCASE',
        '"DestIsAggregate" INTEGER NULL DEFAULT 0',
        '"DestIsOrdered" INTEGER NULL DEFAULT 0',
        '"DestQualifier" TEXT NULL COLLATE NOCASE',
        '"Start_Object_ID" INTEGER NULL DEFAULT 0',
        '"End_Object_ID" INTEGER NULL DEFAULT 0',
        '"Top_Start_Label" TEXT NULL COLLATE NOCASE',
        '"Top_Mid_Label" TEXT NULL COLLATE NOCASE',
        '"Top_End_Label" TEXT NULL COLLATE NOCASE',
        '"Btm_Start_Label" TEXT NULL COLLATE NOCASE',
        '"Btm_Mid_Label" TEXT NULL COLLATE NOCASE',
        '"Btm_End_Label" TEXT NULL COLLATE NOCASE',
        '"Start_Edge" INTEGER NULL DEFAULT 0',
        '"End_Edge" INTEGER NULL DEFAULT 0',
        '"PtStartX" INTEGER NULL DEFAULT 0',
        '"PtStartY" INTEGER NULL DEFAULT 0',
        '"PtEndX" INTEGER NULL DEFAULT 0',
        '"PtEndY" INTEGER NULL DEFAULT 0',
        '"SeqNo" INTEGER NULL DEFAULT 0',
        '"HeadStyle" INTEGER NULL DEFAULT 0',
        '"LineStyle" INTEGER NULL DEFAULT 0',
        '"RouteStyle" INTEGER NULL DEFAULT 0',
        '"IsBold" INTEGER NULL DEFAULT 0',
        '"LineColor" INTEGER NULL DEFAULT 0',
        '"Stereotype" TEXT NULL COLLATE NOCASE',
        '"VirtualInheritance" TEXT NULL COLLATE NOCASE',
        '"LinkAccess" TEXT NULL COLLATE NOCASE',
        '"PDATA1" TEXT NULL COLLATE NOCASE',
        '"PDATA2" TEXT NULL COLLATE NOCASE',
        '"PDATA3" TEXT NULL COLLATE NOCASE',
        '"PDATA4" TEXT NULL COLLATE NOCASE',
        '"PDATA5" TEXT NULL COLLATE NOCASE',
        '"DiagramID" INTEGER NULL DEFAULT 0',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
        '"SourceConstraint" TEXT NULL COLLATE NOCASE',
        '"DestConstraint" TEXT NULL COLLATE NOCASE',
        '"SourceIsNavigable" INTEGER NULL',
        '"DestIsNavigable" INTEGER NULL',
        '"IsRoot" INTEGER NULL',
        '"IsLeaf" INTEGER NULL',
        '"IsSpec" INTEGER NULL',
        '"SourceChangeable" TEXT NULL COLLATE NOCASE',
        '"DestChangeable" TEXT NULL COLLATE NOCASE',
        '"SourceTS" TEXT NULL COLLATE NOCASE',
        '"DestTS" TEXT NULL COLLATE NOCASE',
        '"StateFlags" TEXT NULL COLLATE NOCASE',
        '"ActionFlags" TEXT NULL COLLATE NOCASE',
        '"IsSignal" INTEGER NULL',
        '"IsStimulus" INTEGER NULL',
        '"DispatchAction" TEXT NULL COLLATE NOCASE',
        '"Target2" INTEGER NULL',
        '"StyleEx" TEXT NULL COLLATE NOCASE',
        '"SourceStereotype" TEXT NULL COLLATE NOCASE',
        '"DestStereotype" TEXT NULL COLLATE NOCASE',
        '"SourceStyle" TEXT NULL COLLATE NOCASE',
        '"DestStyle" TEXT NULL COLLATE NOCASE',
        '"EventFlags" TEXT NULL COLLATE NOCASE',
    ),
    "t_objectproperties": (
        '"PropertyID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"Object_ID" INTEGER NULL DEFAULT 0',
        '"Property" TEXT NULL COLLATE NOCASE',
        '"Value" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
    ),
    "t_connectortag": (
        '"PropertyID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"ElementID" INTEGER NULL DEFAULT 0',
        '"Property" TEXT NULL COLLATE NOCASE',
        '"VALUE" TEXT NULL COLLATE NOCASE',
        '"NOTES" TEXT NULL COLLATE NOCASE',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
    ),
    "t_diagram": (
        '"Diagram_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"Package_ID" INTEGER NULL DEFAULT 1',
        '"ParentID" INTEGER NULL DEFAULT 0',
        '"Diagram_Type" TEXT NULL COLLATE NOCASE',
        '"Name" TEXT NULL COLLATE NOCASE',
        f'"Version" TEXT NULL DEFAULT \'{FIXED_VERSION}\' COLLATE NOCASE',
        '"Author" TEXT NULL COLLATE NOCASE',
        '"ShowDetails" INTEGER NULL DEFAULT 0',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"Stereotype" TEXT NULL COLLATE NOCASE',
        '"AttPub" INTEGER NOT NULL DEFAULT 1',
        '"AttPri" INTEGER NOT NULL DEFAULT 1',
        '"AttPro" INTEGER NOT NULL DEFAULT 1',
        '"Orientation" TEXT NULL DEFAULT \'P\' COLLATE NOCASE',
        '"cx" INTEGER NULL DEFAULT 0',
        '"cy" INTEGER NULL DEFAULT 0',
        '"Scale" INTEGER NULL DEFAULT 100',
        f'"CreatedDate" TEXT NULL DEFAULT \'{FIXED_DATE}\' COLLATE NOCASE',
        f'"ModifiedDate" TEXT NULL DEFAULT \'{FIXED_DATE}\' COLLATE NOCASE',
        '"HTMLPath" TEXT NULL COLLATE NOCASE',
        '"ShowForeign" INTEGER NOT NULL DEFAULT 1',
        '"ShowBorder" INTEGER NOT NULL DEFAULT 1',
        '"ShowPackageContents" INTEGER NOT NULL DEFAULT 1',
        '"PDATA" TEXT NULL COLLATE NOCASE',
        '"Locked" INTEGER NOT NULL DEFAULT 0',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
        '"TPos" INTEGER NULL',
        '"Swimlanes" TEXT NULL COLLATE NOCASE',
        '"StyleEx" TEXT NULL COLLATE NOCASE',
    ),
    "t_xref": (
        '"XrefID" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Name" TEXT NULL COLLATE NOCASE',
        '"Type" TEXT NULL COLLATE NOCASE',
        '"Visibility" TEXT NULL COLLATE NOCASE',
        '"Namespace" TEXT NULL COLLATE NOCASE',
        '"Requirement" TEXT NULL COLLATE NOCASE',
        '"Constraint" TEXT NULL COLLATE NOCASE',
        '"Behavior" TEXT NULL COLLATE NOCASE',
        '"Partition" TEXT NULL COLLATE NOCASE',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"Client" TEXT NULL COLLATE NOCASE',
        '"Supplier" TEXT NULL COLLATE NOCASE',
        '"Link" TEXT NULL COLLATE NOCASE',
    ),
    # --- AAroN-Pflichttabellen: Spalten exakt wie Sparx EA -------------------
    # Belegt an drei unabhaengig erzeugten EA-Dateien (identische DDL). Die
    # Tabellen bleiben leer, wenn das IR nichts dafuer enthaelt; Ausnahmen:
    # usys_system (Projektkennung + Schema-Version).
    "usys_system": (
        '"Property" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Value" TEXT NULL COLLATE NOCASE',
    ),
    "t_attribute": (
        '"Object_ID" INTEGER NULL DEFAULT 0',
        '"Name" TEXT NULL COLLATE NOCASE',
        '"Scope" TEXT NULL COLLATE NOCASE',
        '"Stereotype" TEXT NULL COLLATE NOCASE',
        '"Containment" TEXT NULL COLLATE NOCASE',
        '"IsStatic" INTEGER NULL DEFAULT 0',
        '"IsCollection" INTEGER NULL DEFAULT 0',
        '"IsOrdered" INTEGER NULL DEFAULT 0',
        '"AllowDuplicates" INTEGER NULL DEFAULT 0',
        '"LowerBound" TEXT NULL COLLATE NOCASE',
        '"UpperBound" TEXT NULL COLLATE NOCASE',
        '"Container" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"Derived" TEXT NULL COLLATE NOCASE',
        '"ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"Pos" INTEGER NULL',
        '"GenOption" TEXT NULL COLLATE NOCASE',
        '"Length" INTEGER NULL',
        '"Precision" INTEGER NULL',
        '"Scale" INTEGER NULL',
        '"Const" INTEGER NULL',
        '"Style" TEXT NULL COLLATE NOCASE',
        '"Classifier" TEXT NULL COLLATE NOCASE',
        '"Default" TEXT NULL COLLATE NOCASE',
        '"Type" TEXT NULL COLLATE NOCASE',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
        '"StyleEx" TEXT NULL COLLATE NOCASE',
    ),
    "t_attributetag": (
        '"PropertyID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"ElementID" INTEGER NULL DEFAULT 0',
        '"Property" TEXT NULL COLLATE NOCASE',
        '"VALUE" TEXT NULL COLLATE NOCASE',
        '"NOTES" TEXT NULL COLLATE NOCASE',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
    ),
    "t_attributeconstraints": (
        '"Object_ID" INTEGER NULL DEFAULT 0',
        '"Constraint" TEXT NOT NULL COLLATE NOCASE',
        '"AttName" TEXT NULL COLLATE NOCASE',
        '"Type" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"ID" INTEGER NOT NULL',
        'CONSTRAINT pk_attributeconstraints PRIMARY KEY ("Constraint", "ID")',
    ),
    "t_operation": (
        '"OperationID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"Object_ID" INTEGER NULL DEFAULT 0',
        '"Name" TEXT NULL COLLATE NOCASE',
        '"Scope" TEXT NULL COLLATE NOCASE',
        '"Type" TEXT NULL COLLATE NOCASE',
        '"ReturnArray" TEXT NULL COLLATE NOCASE',
        '"Stereotype" TEXT NULL COLLATE NOCASE',
        '"IsStatic" TEXT NULL COLLATE NOCASE',
        '"Concurrency" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"Behaviour" TEXT NULL COLLATE NOCASE',
        '"Abstract" TEXT NULL COLLATE NOCASE',
        '"GenOption" TEXT NULL COLLATE NOCASE',
        '"Synchronized" TEXT NULL COLLATE NOCASE',
        '"Pos" INTEGER NULL',
        '"Const" INTEGER NULL',
        '"Style" TEXT NULL COLLATE NOCASE',
        '"Pure" INTEGER NULL DEFAULT 0',
        '"Throws" TEXT NULL COLLATE NOCASE',
        '"Classifier" TEXT NULL COLLATE NOCASE',
        '"Code" TEXT NULL COLLATE NOCASE',
        '"IsRoot" INTEGER NULL DEFAULT 0',
        '"IsLeaf" INTEGER NULL DEFAULT 0',
        '"IsQuery" INTEGER NULL DEFAULT 0',
        '"StateFlags" TEXT NULL COLLATE NOCASE',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
        '"StyleEx" TEXT NULL COLLATE NOCASE',
    ),
    "t_operationtag": (
        '"PropertyID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
        '"ElementID" INTEGER NULL DEFAULT 0',
        '"Property" TEXT NULL COLLATE NOCASE',
        '"VALUE" TEXT NULL COLLATE NOCASE',
        '"NOTES" TEXT NULL COLLATE NOCASE',
        '"ea_guid" TEXT NULL COLLATE NOCASE',
    ),
    "t_connectorconstraint": (
        '"ConnectorID" INTEGER NOT NULL DEFAULT 0',
        '"Constraint" TEXT NOT NULL COLLATE NOCASE',
        '"ConstraintType" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        'CONSTRAINT pk_connectorconstraint PRIMARY KEY ("ConnectorID", "Constraint")',
    ),
    "t_diagramobjects": (
        '"Diagram_ID" INTEGER NULL DEFAULT 0',
        '"Object_ID" INTEGER NULL DEFAULT 0',
        '"RectTop" INTEGER NULL DEFAULT 0',
        '"RectLeft" INTEGER NULL DEFAULT 0',
        '"RectRight" INTEGER NULL DEFAULT 0',
        '"RectBottom" INTEGER NULL DEFAULT 0',
        '"Sequence" INTEGER NULL DEFAULT 0',
        '"ObjectStyle" TEXT NULL COLLATE NOCASE',
        '"Instance_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
    ),
    "t_diagramlinks": (
        '"DiagramID" INTEGER NULL',
        '"ConnectorID" INTEGER NULL DEFAULT 0',
        '"Geometry" TEXT NULL COLLATE NOCASE',
        '"Style" TEXT NULL COLLATE NOCASE',
        '"Hidden" INTEGER NOT NULL DEFAULT 0',
        '"Path" TEXT NULL COLLATE NOCASE',
        '"Instance_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
    ),
    # --- Sparx EA System- und Nachschlagetabellen (ea_check.EA_REQUIRED_TABLES) ---
    # EA prueft beim Oeffnen alle diese Tabellen (SQL API Open FAILED bei Fehlen).
    "t_document": (
        '"DocID" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"DocName" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"Style" TEXT NULL COLLATE NOCASE',
        '"ElementID" TEXT NOT NULL COLLATE NOCASE',
        '"ElementType" TEXT NOT NULL COLLATE NOCASE',
        '"StrContent" TEXT NULL COLLATE NOCASE',
        '"BinContent" BLOB NULL',
        '"DocType" TEXT NULL COLLATE NOCASE',
        '"Author" TEXT NULL COLLATE NOCASE',
        '"Version" TEXT NULL COLLATE NOCASE',
        '"IsActive" INTEGER NULL DEFAULT 1',
        '"Sequence" INTEGER NULL DEFAULT 0',
        '"DocDate" TEXT NULL COLLATE NOCASE',
    ),
    "t_genopt": (
        '"AppliesTo" TEXT NULL COLLATE NOCASE',
        '"Option" TEXT NULL COLLATE NOCASE',
    ),
    "t_datatypes": (
        '"Type" TEXT NULL COLLATE NOCASE',
        '"ProductName" TEXT NULL COLLATE NOCASE',
        '"DataType" TEXT NULL COLLATE NOCASE',
        '"Size" INTEGER NULL',
        '"MaxLen" INTEGER NULL',
        '"MaxPrec" INTEGER NULL',
        '"MaxScale" INTEGER NULL DEFAULT 0',
        '"DefaultLen" INTEGER NULL',
        '"DefaultPrec" INTEGER NULL',
        '"DefaultScale" INTEGER NULL',
        '"User" INTEGER NULL',
        '"PDATA1" TEXT NULL COLLATE NOCASE',
        '"PDATA2" TEXT NULL COLLATE NOCASE',
        '"PDATA3" TEXT NULL COLLATE NOCASE',
        '"PDATA4" TEXT NULL COLLATE NOCASE',
        '"HasLength" TEXT NULL COLLATE NOCASE',
        '"GenericType" TEXT NULL COLLATE NOCASE',
        '"DatatypeID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT',
    ),
    "t_rules": (
        '"RuleID" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"RuleName" TEXT NULL COLLATE NOCASE',
        '"RuleType" TEXT NULL COLLATE NOCASE',
        '"RuleActive" INTEGER NULL DEFAULT 0',
        '"ErrorMsg" TEXT NULL COLLATE NOCASE',
        '"Flags" TEXT NULL COLLATE NOCASE',
        '"RuleOCL" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
        '"RuleXML" TEXT NULL COLLATE NOCASE',
    ),
    "t_mainttypes": (
        '"MaintType" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 1',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_objecttypes": (
        '"Object_Type" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"DesignObject" INTEGER NULL',
        '"ImageID" INTEGER NULL DEFAULT 0',
    ),
    "t_diagramtypes": (
        '"Diagram_Type" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Name" TEXT NULL COLLATE NOCASE',
        '"Package_ID" INTEGER NULL DEFAULT 0',
    ),
    "t_connectortypes": (
        '"Connector_Type" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
    ),
    "t_statustypes": (
        '"Status" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
    ),
    "t_requiretypes": (
        '"Requirement" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 1',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_complexitytypes": (
        '"Complexity" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"NumericWeight" INTEGER NULL DEFAULT 0',
    ),
    "t_efforttypes": (
        '"EffortType" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 0',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_constrainttypes": (
        '"Constraint" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_authors": (
        '"AuthorName" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Roles" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_cardinality": (
        '"Cardinality" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
    ),
    "t_clients": (
        '"Name" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Organisation" TEXT NULL COLLATE NOCASE',
        '"Phone1" TEXT NULL COLLATE NOCASE',
        '"Phone2" TEXT NULL COLLATE NOCASE',
        '"Mobile" TEXT NULL COLLATE NOCASE',
        '"Fax" TEXT NULL COLLATE NOCASE',
        '"Email" TEXT NULL COLLATE NOCASE',
        '"Roles" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_metrictypes": (
        '"Metric" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 1',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_phase": (
        '"PhaseID" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"PhaseName" TEXT NULL COLLATE NOCASE',
        '"PhaseNotes" TEXT NULL COLLATE NOCASE',
        '"PhaseStyle" TEXT NULL COLLATE NOCASE',
        '"StartDate" TEXT NULL COLLATE NOCASE',
        '"EndDate" TEXT NULL COLLATE NOCASE',
        '"PhaseContent" TEXT NULL COLLATE NOCASE',
    ),
    "t_problemtypes": (
        '"ProblemType" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 1',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_projectroles": (
        '"Role" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_resources": (
        '"Name" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Organisation" TEXT NULL COLLATE NOCASE',
        '"Phone1" TEXT NULL COLLATE NOCASE',
        '"Phone2" TEXT NULL COLLATE NOCASE',
        '"Mobile" TEXT NULL COLLATE NOCASE',
        '"Fax" TEXT NULL COLLATE NOCASE',
        '"Email" TEXT NULL COLLATE NOCASE',
        '"Roles" TEXT NULL COLLATE NOCASE',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_risktypes": (
        '"Risk" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 0',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_scenariotypes": (
        '"ScenarioType" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 1',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
    "t_testtypes": (
        '"TestType" TEXT NOT NULL COLLATE NOCASE PRIMARY KEY',
        '"Description" TEXT NULL COLLATE NOCASE',
        '"NumericWeight" REAL NULL DEFAULT 1',
        '"Notes" TEXT NULL COLLATE NOCASE',
    ),
}

_INDEX_DDL: tuple[str, ...] = (
    'CREATE INDEX "ix_package_parentid" ON "t_package" ("Parent_ID" ASC)',
    'CREATE UNIQUE INDEX "uq_package_eaguid" ON "t_package" ("ea_guid" ASC)',
    'CREATE INDEX "ix_object_packageid" ON "t_object" ("Package_ID" ASC)',
    'CREATE INDEX "ix_object_name" ON "t_object" ("Name" ASC)',
    'CREATE INDEX "ix_object_objecttype" ON "t_object" ("Object_Type" ASC)',
    'CREATE UNIQUE INDEX "uq_object_eaguid" ON "t_object" ("ea_guid" ASC)',
    'CREATE INDEX "ix_connector_startobjectid" ON "t_connector" ("Start_Object_ID" ASC)',
    'CREATE INDEX "ix_connector_endobjectid" ON "t_connector" ("End_Object_ID" ASC)',
    'CREATE INDEX "ix_connector_connectortype" ON "t_connector" ("Connector_Type" ASC)',
    'CREATE UNIQUE INDEX "uq_connector_eaguid" ON "t_connector" ("ea_guid" ASC)',
    'CREATE INDEX "ix_objectproperties_objectid" ON "t_objectproperties" ("Object_ID" ASC)',
    'CREATE INDEX "ix_objectproperties_property" ON "t_objectproperties" ("Property" ASC)',
    'CREATE INDEX "ix_connectortag_elementid" ON "t_connectortag" ("ElementID" ASC)',
    'CREATE INDEX "ix_xref_client" ON "t_xref" ("Client" ASC)',
    'CREATE INDEX "ix_xref_type" ON "t_xref" ("Type" ASC)',
)

_INSERT_COLUMNS: dict[str, tuple[str, ...]] = {
    "t_package": (
        "Package_ID",
        "Name",
        "Parent_ID",
        "CreatedDate",
        "ModifiedDate",
        "Notes",
        "ea_guid",
        "TPos",
        "Version",
    ),
    "t_object": (
        "Object_ID",
        "Object_Type",
        "Name",
        "Alias",
        "Note",
        "Package_ID",
        "Stereotype",
        "NType",
        "PDATA1",
        "Status",
        "TPos",
        "Version",
        "CreatedDate",
        "ModifiedDate",
        "ea_guid",
    ),
    "t_connector": (
        "Connector_ID",
        "Name",
        "Direction",
        "Notes",
        "Connector_Type",
        "Stereotype",
        "Start_Object_ID",
        "End_Object_ID",
        "ea_guid",
    ),
    "t_objectproperties": ("PropertyID", "Object_ID", "Property", "Value", "Notes", "ea_guid"),
    "t_connectortag": ("PropertyID", "ElementID", "Property", "VALUE", "NOTES", "ea_guid"),
    "t_xref": ("XrefID", "Name", "Type", "Visibility", "Description", "Client", "Supplier"),
    "usys_system": ("Property", "Value"),
    "t_diagram": (
        "Diagram_ID",
        "Package_ID",
        "ParentID",
        "Diagram_Type",
        "Name",
        "Version",
        "Author",
        "ShowDetails",
        "Notes",
        "Stereotype",
        "AttPub",
        "AttPri",
        "AttPro",
        "Orientation",
        "cx",
        "cy",
        "Scale",
        "CreatedDate",
        "ModifiedDate",
        "HTMLPath",
        "ShowForeign",
        "ShowBorder",
        "ShowPackageContents",
        "PDATA",
        "Locked",
        "ea_guid",
        "TPos",
        "Swimlanes",
        "StyleEx",
    ),
    "t_diagramlinks": (
        "DiagramID",
        "ConnectorID",
        "Geometry",
        "Style",
        "Hidden",
        "Path",
    ),
    "t_diagramobjects": (
        "Diagram_ID",
        "Object_ID",
        "RectTop",
        "RectLeft",
        "RectRight",
        "RectBottom",
        "Sequence",
        "ObjectStyle",
    ),
}


def project_guid(plan: ModelPlan) -> str:
    """Projektkennung des Modells: deterministisch aus dem Paketbaum.

    EA legt sie in ``usys_system`` ab (``Property='ProjectGUID'``); AAroN baut
    daraus den Projektknoten (``EA_Project``), von dem CONTAINS-Kanten zu den
    Wurzelpaketen ausgehen. Abgeleitet wird aus Technologieprofil und sortierten
    Paketpfaden -- gleicher Modellaufbau, gleiche Kennung; kein Zeitstempel,
    keine Zufalls-GUID.
    """
    seed = "project|" + plan.profile + "|" + "|".join(sorted(p.path for p in plan.packages))
    return _format_guid(seed)


def _system_rows(plan: ModelPlan) -> tuple[tuple[str, str], ...]:
    """Zeilen fuer ``usys_system``: Projektkennung, EA-Schemaversion, Startseite.

    Das Standarddiagramm steht in ``usys_system`` als ``DefaultDiagram`` mit
    der Diagramm-ID (Leitfaden St-MK03: die Startseite oeffnet sich zuerst).
    """
    rows: list[tuple[str, str]] = [
        ("ProjectGUID", project_guid(plan)),
        ("Version", SYSTEM_SCHEMA_VERSION),
    ]
    default_diag = None
    for diagram in plan.diagrams:
        if diagram.is_default and diagram.diagram_id:
            default_diag = diagram
            break
    if not default_diag and plan.diagrams:
        default_diag = max(plan.diagrams, key=lambda d: len(d.members))
    if default_diag and default_diag.diagram_id:
        rows.append(("DefaultDiagram", str(default_diag.diagram_id)))
    return tuple(rows)


def _quote(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


# Vollstaendiger Sparx-EA-17-Tabellensatz (restliche 59 offiziellen EA-Tabellen,
# inkl. t_lists, t_propertytypes, t_glossary, t_stereotypes, usysTables u.a.).
_EA17_EXTRA_DDL = "CREATE TABLE IF NOT EXISTS t_category ( CategoryID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, NOTES TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_constants ( ConstantName TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ConstantValue TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_ecf ( ECFID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 1, Value REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_files ( FileID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, AppliesTo TEXT NULL COLLATE NOCASE, Category TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, File TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, FileDate TEXT NULL COLLATE NOCASE, FileSize INTEGER NULL );\nCREATE TABLE IF NOT EXISTS t_glossary ( Term TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Meaning TEXT NULL COLLATE NOCASE, GlossaryID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT );\nCREATE TABLE IF NOT EXISTS t_html ( Type TEXT NULL COLLATE NOCASE, Template TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_image ( ImageID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Image BLOB NULL );\nCREATE TABLE IF NOT EXISTS t_implement ( Type TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_issues ( Issue TEXT NULL COLLATE NOCASE, IssueDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Owner TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Resolver TEXT NULL COLLATE NOCASE, DateResolved TEXT NULL COLLATE NOCASE, Resolution TEXT NULL COLLATE NOCASE, IssueID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Category TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, Severity TEXT NULL COLLATE NOCASE, IssueType TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_lists ( ListID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Category TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, NVal INTEGER NULL, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_method ( Object_ID INTEGER NOT NULL DEFAULT 0, Name TEXT NOT NULL COLLATE NOCASE, Scope TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, CONSTRAINT pk_method PRIMARY KEY (Object_ID,Name) );\nCREATE TABLE IF NOT EXISTS t_objectconstraint ( Object_ID INTEGER NOT NULL DEFAULT 0, 'Constraint' TEXT NOT NULL COLLATE NOCASE, ConstraintType TEXT NOT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectconstraint PRIMARY KEY (Object_ID,ConstraintType,'Constraint') );\nCREATE TABLE IF NOT EXISTS t_objecteffort ( Object_ID INTEGER NOT NULL DEFAULT 0, Effort TEXT NOT NULL COLLATE NOCASE, EffortType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objecteffort PRIMARY KEY (Object_ID,Effort) );\nCREATE TABLE IF NOT EXISTS t_objectfiles ( Object_ID INTEGER NOT NULL DEFAULT 0, FileName TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Note TEXT NULL COLLATE NOCASE, FileSize TEXT NULL COLLATE NOCASE, FileDate TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectfiles PRIMARY KEY (Object_ID,FileName) );\nCREATE TABLE IF NOT EXISTS t_objectmetrics ( Object_ID INTEGER NOT NULL DEFAULT 0, Metric TEXT NOT NULL COLLATE NOCASE, MetricType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectmetrics PRIMARY KEY (Object_ID,Metric) );\nCREATE TABLE IF NOT EXISTS t_objectproblems ( Object_ID INTEGER NOT NULL DEFAULT 0, Problem TEXT NOT NULL COLLATE NOCASE, ProblemType TEXT NOT NULL COLLATE NOCASE, DateReported TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, ProblemNotes TEXT NULL COLLATE NOCASE, ReportedBy TEXT NULL COLLATE NOCASE, ResolvedBy TEXT NULL COLLATE NOCASE, DateResolved TEXT NULL COLLATE NOCASE, Version TEXT NULL COLLATE NOCASE, ResolverNotes TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, Severity TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectproblems PRIMARY KEY (Object_ID,ProblemType,Problem) );\nCREATE TABLE IF NOT EXISTS t_objectrequires ( ReqID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Object_ID INTEGER NULL DEFAULT 0, Requirement TEXT NULL COLLATE NOCASE, ReqType TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Stability TEXT NULL COLLATE NOCASE, Difficulty TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, LastUpdate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_objectresource ( Object_ID INTEGER NOT NULL DEFAULT 0, Resource TEXT NOT NULL COLLATE NOCASE, Role TEXT NOT NULL COLLATE NOCASE, Time REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, PercentComplete INTEGER NULL DEFAULT 0, DateStart TEXT NULL COLLATE NOCASE, DateEnd TEXT NULL COLLATE NOCASE, History TEXT NULL COLLATE NOCASE, ExpectedHours INTEGER NULL DEFAULT 0, ActualHours INTEGER NULL DEFAULT 0, CONSTRAINT pk_objectresource PRIMARY KEY (Object_ID,Resource,Role) );\nCREATE TABLE IF NOT EXISTS t_objectrisks ( Object_ID INTEGER NOT NULL DEFAULT 0, Risk TEXT NOT NULL COLLATE NOCASE, RiskType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectrisks PRIMARY KEY (Object_ID,Risk) );\nCREATE TABLE IF NOT EXISTS t_objectscenarios ( Object_ID INTEGER NOT NULL DEFAULT 0, Scenario TEXT NOT NULL COLLATE NOCASE, ScenarioType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, XMLContent TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectscenarios PRIMARY KEY (Object_ID,Scenario) );\nCREATE TABLE IF NOT EXISTS t_objecttests ( Object_ID INTEGER NOT NULL DEFAULT 0, Test TEXT NOT NULL COLLATE NOCASE, TestClass INTEGER NOT NULL DEFAULT 0, TestType TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, InputData TEXT NULL COLLATE NOCASE, AcceptanceCriteria TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, DateRun TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Results TEXT NULL COLLATE NOCASE, RunBy TEXT NULL COLLATE NOCASE, CheckBy TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objecttests PRIMARY KEY (Object_ID,Test,TestClass) );\nCREATE TABLE IF NOT EXISTS t_objecttrx ( Object_ID INTEGER NOT NULL DEFAULT 0, TRX TEXT NOT NULL COLLATE NOCASE, TRXType TEXT NOT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objecttrx PRIMARY KEY (Object_ID,TRXType,TRX) );\nCREATE TABLE IF NOT EXISTS t_ocf ( ObjectType TEXT NULL COLLATE NOCASE, ComplexityWeight REAL NULL DEFAULT 0 );\nCREATE TABLE IF NOT EXISTS t_operationparams ( OperationID INTEGER NOT NULL DEFAULT 0, Name TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, 'Default' TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Pos INTEGER NULL DEFAULT 0, Const INTEGER NULL, Style TEXT NULL COLLATE NOCASE, Kind TEXT NULL COLLATE NOCASE, Classifier TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, StyleEx TEXT NULL COLLATE NOCASE, CONSTRAINT pk_operationparams PRIMARY KEY (OperationID,Name) );\nCREATE TABLE IF NOT EXISTS t_operationposts ( OperationID INTEGER NOT NULL DEFAULT 0, PostCondition TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_operationposts PRIMARY KEY (OperationID,PostCondition) );\nCREATE TABLE IF NOT EXISTS t_operationpres ( OperationID INTEGER NOT NULL DEFAULT 0, PreCondition TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_operationpres PRIMARY KEY (OperationID,PreCondition) );\nCREATE TABLE IF NOT EXISTS t_palette ( PaletteID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_paletteitem ( PaletteID INTEGER NULL, ItemID INTEGER NULL );\nCREATE TABLE IF NOT EXISTS t_primitives ( Datatype TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_propertytypes ( Property TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_roleconstraint ( ConnectorID INTEGER NOT NULL DEFAULT 0, 'Constraint' TEXT NOT NULL COLLATE NOCASE, ConnectorEnd TEXT NOT NULL COLLATE NOCASE, ConstraintType TEXT NOT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_roleconstraint PRIMARY KEY (ConnectorID,'Constraint',ConnectorEnd,ConstraintType) );\nCREATE TABLE IF NOT EXISTS t_rtf ( Type TEXT NULL COLLATE NOCASE, Template TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_rtfreport ( TemplateID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, RootPackage INTEGER NULL DEFAULT 0, Filename TEXT NULL COLLATE NOCASE, Details INTEGER NULL DEFAULT 0, ProcessChildren INTEGER NULL DEFAULT 0, ShowDiagrams INTEGER NULL DEFAULT 0, Heading TEXT NULL COLLATE NOCASE, Requirements INTEGER NULL DEFAULT 0, Associations INTEGER NULL DEFAULT 0, Scenarios INTEGER NULL DEFAULT 0, ChildDiagrams INTEGER NULL DEFAULT 0, Attributes INTEGER NULL DEFAULT 0, Methods INTEGER NULL DEFAULT 0, ImageType INTEGER NULL DEFAULT 0, Paging INTEGER NULL DEFAULT 0, Intro TEXT NULL COLLATE NOCASE, Resources INTEGER NULL DEFAULT 1, Constraints INTEGER NULL DEFAULT 1, Tagged INTEGER NULL DEFAULT 0, ShowTag INTEGER NULL DEFAULT 0, ShowAlias INTEGER NULL DEFAULT 0, PDATA1 TEXT NULL COLLATE NOCASE, PDATA2 TEXT NULL COLLATE NOCASE, PDATA3 TEXT NULL COLLATE NOCASE, PDATA4 TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_script ( ScriptID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, ScriptCategory TEXT NULL COLLATE NOCASE, ScriptName TEXT NULL COLLATE NOCASE, ScriptAuthor TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Script TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secgroup ( GroupID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, GroupName TEXT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secgrouppermission ( GroupID TEXT NOT NULL COLLATE NOCASE, PermissionID INTEGER NOT NULL DEFAULT 0, CONSTRAINT pk_secgrouppermission PRIMARY KEY (GroupID,PermissionID) );\nCREATE TABLE IF NOT EXISTS t_seclocks ( UserID TEXT NULL COLLATE NOCASE, GroupID TEXT NULL COLLATE NOCASE, EntityType TEXT NULL COLLATE NOCASE, EntityID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Timestamp TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, LockType TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secpermission ( PermissionID INTEGER NOT NULL PRIMARY KEY, PermissionName TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secpolicies ( Property TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Value TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secuser ( UserID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, UserLogin TEXT NULL COLLATE NOCASE, FirstName TEXT NULL COLLATE NOCASE, Surname TEXT NULL COLLATE NOCASE, Department TEXT NULL COLLATE NOCASE, Password TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secusergroup ( UserID TEXT NOT NULL COLLATE NOCASE, GroupID TEXT NOT NULL COLLATE NOCASE, CONSTRAINT pk_secusergroup PRIMARY KEY (UserID,GroupID) );\nCREATE TABLE IF NOT EXISTS t_secuserpermission ( UserID TEXT NOT NULL COLLATE NOCASE, PermissionID INTEGER NOT NULL DEFAULT 0, CONSTRAINT pk_secuserpermission PRIMARY KEY (UserID,PermissionID) );\nCREATE TABLE IF NOT EXISTS t_snapshot ( SnapshotID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, SeriesID TEXT NULL COLLATE NOCASE, Position INTEGER NULL DEFAULT 0, SnapshotName TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, ElementID TEXT NULL COLLATE NOCASE, ElementType TEXT NULL COLLATE NOCASE, StrContent TEXT NULL COLLATE NOCASE, BinContent1 BLOB NULL, BinContent2 BLOB NULL );\nCREATE TABLE IF NOT EXISTS t_stereotypes ( Stereotype TEXT NOT NULL COLLATE NOCASE, AppliesTo TEXT NOT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE, MFEnabled INTEGER NULL, MFPath TEXT NULL COLLATE NOCASE, Metafile BLOB NULL, Style TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, VisualType TEXT NULL COLLATE NOCASE, CONSTRAINT pk_stereotypes PRIMARY KEY (AppliesTo,Stereotype) );\nCREATE TABLE IF NOT EXISTS t_taggedvalue ( PropertyID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ElementID TEXT NULL COLLATE NOCASE, BaseClass TEXT NULL COLLATE NOCASE, TagValue TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_tasks ( TaskID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, TaskType TEXT NULL COLLATE NOCASE, NOTES TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, Owner TEXT NULL COLLATE NOCASE, StartDate TEXT NULL COLLATE NOCASE, EndDate TEXT NULL COLLATE NOCASE, Phase TEXT NULL COLLATE NOCASE, History TEXT NULL COLLATE NOCASE, Percent INTEGER NULL, TotalTime INTEGER NULL, ActualTime INTEGER NULL, AssignedTo TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_tcf ( TCFID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 1, Value REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_template ( TemplateID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, TemplateType TEXT NULL COLLATE NOCASE, TemplateName TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, Template TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_testclass ( TestClass TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_testplans ( PlanID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Category TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, Author TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, TestPlan TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_trxtypes ( Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE, TRX TEXT NULL COLLATE NOCASE, TRX_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Style TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_umlpattern ( PatternID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, PatternCategory TEXT NULL COLLATE NOCASE, PatternName TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, PatternXML TEXT NULL COLLATE NOCASE, Version TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_version ( ElementID TEXT NOT NULL COLLATE NOCASE, VersionID TEXT NOT NULL COLLATE NOCASE, ElementType TEXT NULL COLLATE NOCASE, Flags TEXT NULL COLLATE NOCASE, ExternalFile TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Owner TEXT NULL COLLATE NOCASE, VersionDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Branch TEXT NULL COLLATE NOCASE, ElementXML TEXT NULL COLLATE NOCASE, CONSTRAINT pk_version PRIMARY KEY (ElementID,VersionID) );\nCREATE TABLE IF NOT EXISTS t_xrefsystem ( XrefID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ToolID TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Visibility TEXT NULL COLLATE NOCASE, Namespace TEXT NULL COLLATE NOCASE, Requirement TEXT NULL COLLATE NOCASE, 'Constraint' TEXT NULL COLLATE NOCASE, Behavior TEXT NULL COLLATE NOCASE, 'Partition' TEXT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE, Client TEXT NULL COLLATE NOCASE, Supplier TEXT NULL COLLATE NOCASE, Link TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_xrefuser ( XrefID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ToolID TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Visibility TEXT NULL COLLATE NOCASE, Namespace TEXT NULL COLLATE NOCASE, Requirement TEXT NULL COLLATE NOCASE, 'Constraint' TEXT NULL COLLATE NOCASE, Behavior TEXT NULL COLLATE NOCASE, 'Partition' TEXT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE, Client TEXT NULL COLLATE NOCASE, Supplier TEXT NULL COLLATE NOCASE, Link TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS usysOldTables ( TableName TEXT NULL COLLATE NOCASE, NewName TEXT NULL COLLATE NOCASE, RelOrder INTEGER NULL DEFAULT 0, FixCode INTEGER NULL );\nCREATE TABLE IF NOT EXISTS usysQueries ( QueryName TEXT NULL COLLATE NOCASE, NewName TEXT NULL COLLATE NOCASE, FixCode INTEGER NULL );\nCREATE TABLE IF NOT EXISTS usysTables ( TableName TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, RelOrder INTEGER NULL DEFAULT 0, DisplayName TEXT NULL COLLATE NOCASE, FromVer TEXT NULL COLLATE NOCASE, ToVer TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS usys_schema ( V1558 TEXT NOT NULL COLLATE NOCASE PRIMARY KEY );"

# Generische Sparx-EA-17-Nachschlagezeilen (Typen, Status, usys_system-Flags).
_EA17_SEED_SQL = 'INSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Action\',\'Action\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ActionPin\',\'ActionPin\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Activity\',\'Activity\',0,21);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ActivityParameter\',\'ActivityParameter\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ActivityPartition\',\'ActivityPartition\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ActivityRegion\',\'ActivityRegion\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Actor\',\'Actor\',0,6);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Artifact\',\'UML Artifact\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Association\',\'Association\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Boundary\',\'Boundary\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'CentralBufferNode\',\'CentralBufferNode\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Change\',\'Change\',1,19);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Class\',\'Class\',1,5);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Collaboration\',\'Collaboration\',0,7);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'CollaborationOccurrence\',\'CollaborationOccurrence\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Comment\',\'Comment\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Component\',\'Component\',1,10);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ConditionalNode\',\'ConditionalNode\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Constraint\',\'Constraint\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'DataStore\',\'DataStore\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'DataType\',\'DataType\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Decision\',\'Decision\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'DeploymentSpecification\',\'DeploymentSpecification\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Device\',\'Device\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'DiagramFrame\',\'DiagramFrame\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Entity\',\'Entity\',0,5);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'EntryPoint\',\'UML Entry Point\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Enumeration\',\'Enumeration\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Event\',\'Event\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ExceptionHandler\',\'ExceptionHandler\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ExecutionEnvironment\',\'ExecutionEnvironment\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ExitPoint\',\'UML Exit Point\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ExpansionNode\',\'UML Expansion Node\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ExpansionRegion\',\'ExpansionRegion\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Feature\',\'Feature\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'GUIElement\',\'User interface object\',1,16);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'InformationItem\',\'InformationItem\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Interaction\',\'Interaction\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'InteractionFragment\',\'InteractionFragment\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'InteractionOccurrence\',\'InteractionOccurrence\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'InteractionState\',\'InteractionState\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Interface\',\'Interface\',0,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'InterruptibleActivityRegion\',\'InterruptibleActivityRegion\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Issue\',\'Issue\',1,19);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Label\',\'Label\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'LoopNode\',\'LoopNode\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'MergeNode\',\'MergeNode\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'MessageEndpoint\',\'MessageEndpoint\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Node\',\'Node\',1,9);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Note\',\'Note\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Object\',\'Object\',0,5);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ObjectNode\',\'ObjectNode\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Package\',\'Package\',1,4);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Parameter\',\'UML Activity Parameter\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Part\',\'Part\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Port\',\'UML Port\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'PrimitiveType\',\'PrimitiveType\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ProtocolStateMachine\',\'ProtocolStateMachine\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'ProvidedInterface\',\'ProvidedInterface\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Region\',\'Region\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Report\',\'System report\',1,17);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'RequiredInterface\',\'RequiredInterface\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Requirement\',\'Requirement\',1,19);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Risk\',\'Risk\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Screen\',\'Interface Screen\',1,11);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Sequence\',\'Sequence\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Signal\',\'Signal\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'State\',\'State Chart Object\',1,20);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'StateMachine\',\'StateMachine\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'StateNode\',\'Start End State\',0,59);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Synchronization\',\'Synchronization\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Task\',\'Task\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Text\',\'Text\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'TimeLine\',\'TimeLine\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Trigger\',\'Trigger\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'UMLDiagram\',\'UML Diagram\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'UseCase\',\'UseCase\',0,7);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'User\',\'User\',0,0);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Defect\',\'Defect\',1,8);\nINSERT OR IGNORE INTO "t_objecttypes" ("Object_Type","Description","DesignObject","ImageID") VALUES (\'Test\',\'Test\',1,8);\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Abstraction\',\'Abstraction\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Aggregation\',\'Aggregation\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Assembly\',\'Assembly\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Association\',\'Association\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Collaboration\',\'Collaboration\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'CommunicationPath\',\'CommunicationPath\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Connector\',\'Composite Connector\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'ControlFlow\',\'ControlFlow\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Delegate\',\'Delegate\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Dependency\',\'Dependency\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Deployment\',\'Deployment\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'ERLink\',\'ERLink\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Extension\',\'Extension\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Generalization\',\'Generalization\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'InformationFlow\',\'InformationFlow\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Instantiation\',\'Instantiation\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'InterruptFlow\',\'InterruptFlow\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Manifest\',\'Manifest\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Nesting\',\'Nesting\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'NoteLink\',\'NoteLink\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'ObjectFlow\',\'ObjectFlow\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Package\',\'Package\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'ProtocolConformance\',\'ProtocolConformance\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'ProtocolTransition\',\'ProtocolTransition\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Realisation\',\'Realisation\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Sequence\',\'Sequence\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'StateFlow\',\'StateFlow\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Substitution\',\'Substitution\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'Usage\',\'Usage\');\nINSERT OR IGNORE INTO "t_connectortypes" ("Connector_Type","Description") VALUES (\'UseCase\',\'UseCase\');\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Activity\',\'Activity\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Analysis\',\'Analysis\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Collaboration\',\'Collaboration\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Component\',\'Component\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'CompositeStructure\',\'CompositeStructure\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Custom\',\'Custom\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Deployment\',\'Deployment\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'InteractionOverview\',\'InteractionOverview\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Logical\',\'Logical View\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Object\',\'Object\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Package\',\'Package\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Sequence\',\'Sequence\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Statechart\',\'Statechart\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Timing\',\'Timing\',1);\nINSERT OR IGNORE INTO "t_diagramtypes" ("Diagram_Type","Name","Package_ID") VALUES (\'Use Case\',\'Use Case View\',1);\nINSERT OR IGNORE INTO "t_statustypes" ("Status","Description") VALUES (\'Approved\',\'Item is approved\');\nINSERT OR IGNORE INTO "t_statustypes" ("Status","Description") VALUES (\'Implemented\',\'Finished\');\nINSERT OR IGNORE INTO "t_statustypes" ("Status","Description") VALUES (\'Mandatory\',\'Required\');\nINSERT OR IGNORE INTO "t_statustypes" ("Status","Description") VALUES (\'Proposed\',\'Item has been proposed\');\nINSERT OR IGNORE INTO "t_statustypes" ("Status","Description") VALUES (\'Validated\',\'Approved and Checked\');\nINSERT OR IGNORE INTO "t_complexitytypes" ("Complexity","NumericWeight") VALUES (\'Extreme\',6);\nINSERT OR IGNORE INTO "t_complexitytypes" ("Complexity","NumericWeight") VALUES (\'High\',4);\nINSERT OR IGNORE INTO "t_complexitytypes" ("Complexity","NumericWeight") VALUES (\'Low\',2);\nINSERT OR IGNORE INTO "t_complexitytypes" ("Complexity","NumericWeight") VALUES (\'Medium\',3);\nINSERT OR IGNORE INTO "t_complexitytypes" ("Complexity","NumericWeight") VALUES (\'V.High\',5);\nINSERT OR IGNORE INTO "t_complexitytypes" ("Complexity","NumericWeight") VALUES (\'V.Low\',1);\nINSERT OR IGNORE INTO "t_cardinality" ("Cardinality") VALUES (\'*\');\nINSERT OR IGNORE INTO "t_cardinality" ("Cardinality") VALUES (\'0\');\nINSERT OR IGNORE INTO "t_cardinality" ("Cardinality") VALUES (\'0..*\');\nINSERT OR IGNORE INTO "t_cardinality" ("Cardinality") VALUES (\'0..1\');\nINSERT OR IGNORE INTO "t_cardinality" ("Cardinality") VALUES (\'1\');\nINSERT OR IGNORE INTO "t_cardinality" ("Cardinality") VALUES (\'1..\');\nINSERT OR IGNORE INTO "t_cardinality" ("Cardinality") VALUES (\'1..*\');\nINSERT OR IGNORE INTO "t_constrainttypes" ("Constraint","Description","Notes") VALUES (\'Invariant\',\'A state the object must always be in\',\'1\');\nINSERT OR IGNORE INTO "t_constrainttypes" ("Constraint","Description","Notes") VALUES (\'Post-condition\',\'An ending state that must be met\',\'1\');\nINSERT OR IGNORE INTO "t_constrainttypes" ("Constraint","Description","Notes") VALUES (\'Pre-condition\',\'A starting state that must be met\',\'1\');\nINSERT OR IGNORE INTO "t_constrainttypes" ("Constraint","Description","Notes") VALUES (\'Process\',\'A process that must occur\',\'1\');\nINSERT OR IGNORE INTO "t_efforttypes" ("EffortType","Description","NumericWeight","Notes") VALUES (\'Analysis\',\'Analyzing System\',1.0,\'Analysis\');\nINSERT OR IGNORE INTO "t_efforttypes" ("EffortType","Description","NumericWeight","Notes") VALUES (\'Coding\',\'Developing code\',1.0,\'Code writing\');\nINSERT OR IGNORE INTO "t_efforttypes" ("EffortType","Description","NumericWeight","Notes") VALUES (\'Construction\',\'Design and build system components\',1.0,\'The construction phase is concerned with designing and building the components necessary to implement the system as specified.\');\nINSERT OR IGNORE INTO "t_efforttypes" ("EffortType","Description","NumericWeight","Notes") VALUES (\'Design\',\'Designing specifications\',1.0,\'Process of developing system design\');\nINSERT OR IGNORE INTO "t_efforttypes" ("EffortType","Description","NumericWeight","Notes") VALUES (\'Elaboration\',\'Refine specification. Set up project\',1.0,\'The elaboration phase is concerned with refining the system specification, setting up project infrastructure and agreeing on the body of work to be completed.\');\nINSERT OR IGNORE INTO "t_efforttypes" ("EffortType","Description","NumericWeight","Notes") VALUES (\'Transition\',\'Implementation, acceptance testing\',1.0,\'The Transition phase revolves around the implementation of the project and the acceptance testing carried out by the end user\');\nINSERT OR IGNORE INTO "t_metrictypes" ("Metric","Description","NumericWeight","Notes") VALUES (\'Breakage\',\'Convergence, rework, software scrap\',1.0,\'Reworked SLOC per change. \');\nINSERT OR IGNORE INTO "t_metrictypes" ("Metric","Description","NumericWeight","Notes") VALUES (\'Change\',\'Change control, stability\',1.0,\'Change requests, \');\nINSERT OR IGNORE INTO "t_metrictypes" ("Metric","Description","NumericWeight","Notes") VALUES (\'Cost\',\'Budget, cost, expenditure\',1.0,\'Cost per day, percentage expended.\');\nINSERT OR IGNORE INTO "t_metrictypes" ("Metric","Description","NumericWeight","Notes") VALUES (\'Progress\',\'Iteration, planning, actuals\',1.0,\'Measures such as function points, SLOC, scenarios, test cases.\');\nINSERT OR IGNORE INTO "t_metrictypes" ("Metric","Description","NumericWeight","Notes") VALUES (\'Team\',\'Staffing, team dynamics\',1.0,\'Resource turnover\');\nINSERT OR IGNORE INTO "t_problemtypes" ("ProblemType","Description","NumericWeight","Notes") VALUES (\'HW\',\'Hardware related\',1.0,\'1\');\nINSERT OR IGNORE INTO "t_problemtypes" ("ProblemType","Description","NumericWeight","Notes") VALUES (\'Network\',\'Network problems\',1.0,\'Network issues\');\nINSERT OR IGNORE INTO "t_problemtypes" ("ProblemType","Description","NumericWeight","Notes") VALUES (\'Perform\',\'Performance\',1.5,\'Performance related problems\');\nINSERT OR IGNORE INTO "t_problemtypes" ("ProblemType","Description","NumericWeight","Notes") VALUES (\'SW\',\'Software\',2.0,\'Software related issues\');\nINSERT OR IGNORE INTO "t_problemtypes" ("ProblemType","Description","NumericWeight","Notes") VALUES (\'User\',\'User caused problem\',1.0,\'Problems caused by user\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'Application Analyst\',\'Define and model the application structure\',\'1\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'Business Analyst\',\'Model business processes\',\'1\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'C++ Programmer\',\'Programming in Visual C++\',\'1\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'Developer\',\'Application development\',\'1\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'Java Programmer\',\'Java programming\',\'1\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'Project Manager\',\'Manage schedule\',\'Manage the project schedule \');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'Solution Architect\',\'Lead Technical and Project Architect\',\'Define and communicate application architecture\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'Use Case Modeller\',\'Use Case modelling \',\'1\');\nINSERT OR IGNORE INTO "t_projectroles" ("Role","Description","Notes") VALUES (\'VB Programmer\',\'Visual Basic Programming\',\'1\');\nINSERT OR IGNORE INTO "t_requiretypes" ("Requirement","Description","NumericWeight","Notes") VALUES (\'Display\',\'System will display in a specified format\',1.0,\'Information will be displayed in a particular way\');\nINSERT OR IGNORE INTO "t_requiretypes" ("Requirement","Description","NumericWeight","Notes") VALUES (\'Functional\',\'Functional Requirement\',1.0,\'Comments here\');\nINSERT OR IGNORE INTO "t_requiretypes" ("Requirement","Description","NumericWeight","Notes") VALUES (\'Performance\',\'Performance based requirement\',1.0,\'The system must meet some performance criteria\');\nINSERT OR IGNORE INTO "t_requiretypes" ("Requirement","Description","NumericWeight","Notes") VALUES (\'Printing\',\'System printing requirement\',1.0,\'The system will allow the user(s) to print out some artifact as required by the specification. \');\nINSERT OR IGNORE INTO "t_requiretypes" ("Requirement","Description","NumericWeight","Notes") VALUES (\'Report\',\'The system will roduce a report\',1.0,\'The system will have the facility to produce a report as required\');\nINSERT OR IGNORE INTO "t_requiretypes" ("Requirement","Description","NumericWeight","Notes") VALUES (\'Testing\',\'Testing requirement\',1.6,\'Testing requirement\');\nINSERT OR IGNORE INTO "t_requiretypes" ("Requirement","Description","NumericWeight","Notes") VALUES (\'Validate\',\'Validate a particular rule\',1.0,\'The system will validate a specific rule as supplied in the business requirements\');\nINSERT OR IGNORE INTO "t_scenariotypes" ("ScenarioType","Description","NumericWeight","Notes") VALUES (\'Alternate\',\'Alternate pathway\',1.0,\'Path of execution that includes exceptional conditions.\');\nINSERT OR IGNORE INTO "t_scenariotypes" ("ScenarioType","Description","NumericWeight","Notes") VALUES (\'Basic Path\',\'Basic execution path\',1.0,\'The standard execution path with no exceptions\');\nINSERT OR IGNORE INTO "t_scenariotypes" ("ScenarioType","Description","NumericWeight","Notes") VALUES (\'Simple\',\'Standard scenario\',1.0,\'Used to describe ordinary usage\');\nINSERT OR IGNORE INTO "t_testtypes" ("TestType","Description","NumericWeight","Notes") VALUES (\'Load\',\'Performance under load\',1.0,\'Stress testing\');\nINSERT OR IGNORE INTO "t_testtypes" ("TestType","Description","NumericWeight","Notes") VALUES (\'Regression\',\'Regression Testing\',1.0,\'Regression\');\nINSERT OR IGNORE INTO "t_testtypes" ("TestType","Description","NumericWeight","Notes") VALUES (\'Standard\',\'Simple Test procedure\',1.0,\'Used to test basic path\');\nINSERT OR IGNORE INTO "t_constants" ("ConstantName","ConstantValue") VALUES (\'CompanyName\',\'Sparx Systems\');\nINSERT OR IGNORE INTO "t_constants" ("ConstantName","ConstantValue") VALUES (\'ECF_EC\',\'1.4\');\nINSERT OR IGNORE INTO "t_constants" ("ConstantName","ConstantValue") VALUES (\'ECF_EWF\',\'-0.03\');\nINSERT OR IGNORE INTO "t_constants" ("ConstantName","ConstantValue") VALUES (\'HoursPerUCP\',\'20\');\nINSERT OR IGNORE INTO "t_constants" ("ConstantName","ConstantValue") VALUES (\'ProjectName\',\'DOJ\');\nINSERT OR IGNORE INTO "t_constants" ("ConstantName","ConstantValue") VALUES (\'TCF_TC\',\'0.6\');\nINSERT OR IGNORE INTO "t_constants" ("ConstantName","ConstantValue") VALUES (\'TCF_TWF\',\'0.01\');\nINSERT OR IGNORE INTO "t_lists" ("ListID","Category","Name","NVal","Notes") VALUES (\'{1E9843C4-0788-4948-8FCA-EF9E0D9B9369}\',\'ConstStatusType\',\'Build\',1,\'1\');\nINSERT OR IGNORE INTO "t_lists" ("ListID","Category","Name","NVal","Notes") VALUES (\'{4C61C3E6-B721-41a7-BFB3-699DF50BC4D9}\',\'ConstStatusType\',\'Validated\',1,\'1\');\nINSERT OR IGNORE INTO "t_lists" ("ListID","Category","Name","NVal","Notes") VALUES (\'{5A276B14-D271-431f-A63C-D76B5572F829}\',\'ConstStatusType\',\'Proposed\',1,\'1\');\nINSERT OR IGNORE INTO "t_lists" ("ListID","Category","Name","NVal","Notes") VALUES (\'{AC15A9A3-8278-4e4e-AA88-23DF5EA35B43}\',\'ConstStatusType\',\'Approved\',1,\'1\');\nINSERT OR IGNORE INTO "t_lists" ("ListID","Category","Name","NVal","Notes") VALUES (\'{CD22EDBC-4F15-4b1c-A8D9-EAC780A2CE98}\',\'ConstStatusType\',\'Mandatory\',1,\'1\');\nINSERT OR IGNORE INTO "t_lists" ("ListID","Category","Name","NVal","Notes") VALUES (\'{FDF9A368-23F8-4730-9637-D43E35628A12}\',\'ConstStatusType\',\'Implemented\',1,\'1\');\nINSERT OR IGNORE INTO "t_xrefsystem" ("XrefID","ToolID","Name","Type","Visibility","Namespace","Requirement","Constraint","Behavior","Partition","Description","Client","Supplier","Link") VALUES (\'{6E5FED3A-DF6C-40db-BEEC-4528AB8C8A2E}\',\'1\',\'Model Views\',\'PView\',\'1\',\'8\',\'1\',\'1\',\'1\',\'1\',\'1\',\'0\',\'ModelRoot\',\'NULL\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_attribute\',6,\'Object Attributes\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_attributeconstraints\',7,\'Attribute Constraints\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_attributetag\',7,\'Attribute Tag\',\'3.0.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_authors\',1,\'Project Authors\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_cardinality\',1,\'Object Cardinality\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_category\',1,\'Category\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_clients\',1,\'Project Clients\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_complexitytypes\',1,\'Complexity Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_connector\',6,\'Connectors\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_connectorconstraint\',7,\'Connector Constraints\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_connectortag\',7,\'Connector Tag\',\'3.0.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_connectortypes\',1,\'Connector Types\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_constants\',1,\'Constants\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_constrainttypes\',1,\'Constraint Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_datatypes\',1,\'Data Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_diagram\',5,\'Diagrams\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_diagramlinks\',6,\'Diagram Links\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_diagramobjects\',6,\'Diagram Objects\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_diagramtypes\',2,\'Diagram Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_document\',7,\'Document\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_ecf\',1,\'ECF Values\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_efforttypes\',1,\'Effort Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_files\',7,\'Files\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_genopt\',1,\'Generation Options\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_glossary\',2,\'Glossary\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_html\',7,\'HTML\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_image\',7,\'Images\',\'3.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_implement\',2,\'Implementation Details\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_issues\',6,\'Issue Details\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_lists\',1,\'Lists\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_mainttypes\',1,\'Maintenance Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_method\',5,\'Methods\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_metrictypes\',1,\'Metric Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_object\',3,\'Object Details\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectconstraint\',5,\'Object Constraints\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objecteffort\',5,\'Object Effort\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectfiles\',5,\'Object Files\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectmetrics\',5,\'Object Metrics\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectproblems\',5,\'Object Problems\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectproperties\',5,\'Object Properties\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectrequires\',5,\'Object Requires\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectresource\',5,\'Object Resources\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectrisks\',5,\'Object Risks\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objectscenarios\',5,\'Object Scenarios\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objecttests\',5,\'Object Tests\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objecttrx\',5,\'Object TRX\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_objecttypes\',1,\'Object Types\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_ocf\',1,\'OCF Values\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_operation\',5,\'Operations\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_operationparams\',6,\'Operation Parameters\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_operationposts\',6,\'Operation Post Conditions\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_operationpres\',6,\'Operation Pre Conditions\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_operationtag\',7,\'Operation Tag\',\'3.0.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_package\',1,\'Packages\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_palette\',5,\'Palettes\',\'3.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_paletteitem\',7,\'Palette Items\',\'3.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_phase\',7,\'Phases\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_problemtypes\',1,\'Problem Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_projectroles\',1,\'Project Roles\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_propertytypes\',1,\'Property Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_requiretypes\',1,\'Require Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_resources\',1,\'Resources\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_risktypes\',1,\'Risk Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_roleconstraint\',0,\'Role Constraints\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_rtf\',7,\'RTF\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_rtfreport\',1,\'RTF Reports\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_rules\',7,\'Rules\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_scenariotypes\',1,\'Scenario Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_script\',7,\'Scripts\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_secgroup\',3,\'Security Groups\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_secgrouppermission\',7,\'Group Permissions\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_seclocks\',7,\'Security Locks\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_secpermission\',3,\'Permissions\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_secpolicies\',1,\'Security Policies\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_secuser\',3,\'Security User\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_secusergroup\',7,\'User Group\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_secuserpermission\',7,\'User Permissions\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_snapshot\',7,\'Snapshots\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_statustypes\',1,\'Status Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_stereotypes\',1,\'Stereotypes\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_taggedvalue\',7,\'Model Tagged Values\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_tasks\',7,\'To Do List\',\'3.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_tcf\',1,\'TCF Values\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_template\',7,\'Templates\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_testclass\',1,\'Test Classes\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_testplans\',7,\'Test Plans\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_testtypes\',1,\'Test Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_trxtypes\',1,\'TRX Types\',\'1.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_umlpattern\',7,\'UML Patterns\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_version\',7,\'Files\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_xref\',7,\'XRef\',\'3.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_xrefsystem\',7,\'System XRef\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'t_xrefuser\',7,\'User XRef\',\'3.5.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usysTables" ("TableName","RelOrder","DisplayName","FromVer","ToVer") VALUES (\'usys_system\',7,\'System Settings\',\'3.1.0\',\'9.9.9\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_Category\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_Columns\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_FileTable\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_Generalization\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_Images\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_Metafile\',\'2\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_Palette\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_QObject\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_TableList\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_TableList2\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_Tasks\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'310_XREF\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_AttGUID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_DataTypes\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_DiagramConnectorID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_DiagramObjectID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_DocumentEX\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_FeaturePos\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Flags\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_IssueEx\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_OpGUID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Package\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_ParamGUID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Phases\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_ResourceHours\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_ResourceTables\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_RoleExtra\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Scenario\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Snapshot\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Stereotype\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Styles\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_SystemTaggedValues\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_TableList\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_TableListEx\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_Tables\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_TestTables\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_TRXTypes\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'350_UserSecurity\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Association\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'AttID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'CheckObjectTypes\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Classifier\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'ClassifierGUID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'CodeGen\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Const\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'DDL\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'DiagramLink\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'DiagramObjectStyle\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA1000Updates\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA1310Updates\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA300Classifier\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA300MSAccessDT\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA300VBDT\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA3FieldSizes\',\'3\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA3TableNames\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA600Updates\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA610Updates\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA650Updates\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA800Updates\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EA900Updates\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'EAGUID\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Elem300\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'FileDir\',\'$EAPDIR\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Gen25Fixes\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'GenericDataType\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'GUID\',\'2\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'IsNavigable\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'LangDT25\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'LastUpdate\',\'3B58F782F406:123456789012\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Namespace\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'NodeStereo\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'ObjectParent\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'ObjectScope\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'OperationCode\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'OpPos\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'OpsClean\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Orphans30\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'PackageControl\',\'3\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Packages\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'ParamIDX\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'QDF_25\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'QueryDefs_116\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'RoleConstraints\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'RTFFIELDS\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'RunState\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Seq_Gap\',\'35\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Stereotypes\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Styles\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'TaggedVals\',\'1\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'TPos\',\'2\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'Version\',\'4.01\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'VersionDate\',\'Jan-31-2004\');\nINSERT OR IGNORE INTO "usys_system" ("Property","Value") VALUES (\'WebStereo\',\'1\');'


def _ddl_script() -> str:
    # Absicherung: keine AAroN-Pflichttabelle darf beim Umbau des Schemas
    # verloren gehen -- AAroN bricht sonst beim Import ab.
    missing = [table for table in AARON_READ_TABLES if table not in _TABLE_DDL]
    if missing:
        _fail(f"Schema unvollstaendig: AAroN liest {missing} bedingungslos")
    statements = [
        f"CREATE TABLE {_quote(table)} (\n    " + ",\n    ".join(columns) + "\n)"
        for table, columns in _TABLE_DDL.items()
    ]
    statements.extend(_INDEX_DDL)
    return ";\n".join(statements) + ";\n" + _EA17_EXTRA_DDL


# --------------------------------------------------------------------------
# Schreiben
# --------------------------------------------------------------------------


def _object_rows(plan: ModelPlan, package_ids: Mapping[str, int]) -> list[tuple[Any, ...]]:
    rows: list[tuple[Any, ...]] = []
    rows.extend(
        (
            package.mirror_object_id,
            "Package",
            package.name,
            "",
            "",
            package_ids[package.parent_path] if package.parent_path else 0,
            "",
            0,
            str(package.package_id),
            "",
            package.mirror_tpos,
            FIXED_VERSION,
            FIXED_DATE,
            FIXED_DATE,
            package.guid,
        )
        for package in plan.packages
        if package.mirror_object_id is not None
    )
    rows.extend(
        (
            element.object_id,
            element.ea_type,
            element.name,
            element.alias,
            element.notes,
            package_ids[element.package_path],
            element.stereotype,
            element.ntype,
            None,
            element.status,
            element.tpos,
            FIXED_VERSION,
            FIXED_DATE,
            FIXED_DATE,
            element.guid,
        )
        for element in plan.elements
    )
    rows.sort(key=lambda row: row[0])
    return rows


def _package_rows(plan: ModelPlan, package_ids: Mapping[str, int]) -> list[tuple[Any, ...]]:
    return [
        (
            package.package_id,
            package.name,
            package_ids[package.parent_path] if package.parent_path else 0,
            FIXED_DATE,
            FIXED_DATE,
            package.notes,
            package.guid,
            package.tpos,
            FIXED_VERSION,
        )
        for package in plan.packages
    ]


def _connector_rows(plan: ModelPlan) -> list[tuple[Any, ...]]:
    return [
        (
            connector.connector_id,
            connector.name,
            connector.direction,
            connector.notes,
            connector.ea_type,
            connector.stereotype,
            connector.source_object_id,
            connector.target_object_id,
            connector.guid,
        )
        for connector in plan.connectors
    ]


def _insert(con: sqlite3.Connection, table: str, rows: Sequence[Sequence[Any]]) -> int:
    if not rows:
        return 0
    columns = _INSERT_COLUMNS[table]
    placeholders = ", ".join("?" for _ in columns)
    sql = (
        f"INSERT INTO {_quote(table)} ("
        + ", ".join(_quote(column) for column in columns)
        + f") VALUES ({placeholders})"
    )
    con.executemany(sql, rows)
    return len(rows)


def _diagram_rows(plan: ModelPlan, package_ids: Mapping[str, int]) -> list[tuple]:
    """Zeilen fuer ``t_diagram`` -- Reihenfolge nach Diagramm-ID."""
    rows: list[tuple] = []
    for number, diagram in enumerate(plan.diagrams, start=1):
        diagram.diagram_id = number
        style_ex = (
            "ExcludeRTF=0;DocAll=0;HideQuals=0;AttPkg=1;ShowTests=0;ShowMaint=0;"
            "SuppressFOC=1;MatrixActive=0;SwimlanesActive=1;KanbanActive=0;"
            "MatrixLineWidth=1;MatrixLineClr=0;MatrixLocked=0;"
            "TConnectorNotation=UML 2.1;TExplicitNavigability=0;"
            "AdvancedElementProps=1;AdvancedFeatureProps=1;AdvancedConnectorProps=1;"
            "m_bElementClassifier=1;SPT=1;"
        )
        if diagram.mdg_viewpoint:
            style_ex += f"MDGDgm={diagram.mdg_viewpoint};"
        style_ex += "STBLDgm=;ShowNotes=0;VisibleAttributeDetail=0;ShowOpRetType=1;"
        style_ex += "SuppressBrackets=0;SuppConnectorLabels=0;PrintPageHeadFoot=0;"
        style_ex += "ShowAsList=0;SuppressedCompartments=;ShowElementData=0;"
        rows.append(
            (
                diagram.diagram_id,
                package_ids[diagram.package_path],
                diagram.parent_object_id,
                diagram.diagram_type,
                diagram.name,
                FIXED_VERSION,
                "",
                1 if diagram.is_default else 0,
                diagram.notes,
                diagram.stereotype,
                1,
                1,
                1,
                "P",
                _diagram_width(diagram),
                _diagram_height(diagram),
                100,
                FIXED_DATE,
                FIXED_DATE,
                "",
                1,
                1,
                1,
                "HideRel=0;ShowTags=0;ShowReqs=0;ShowCons=0;OpParams=1;ShowSN=0;"
                "ScalePI=0;PPgs.cx=0;PPgs.cy=0;PSize=9;ShowIcons=1;SuppCN=0;"
                "HideProps=0;HideParents=0;UseAlias=0;HideAtts=0;HideOps=0;"
                "HideStereo=0;HideEStereo=0;ShowRec=1;ShowRes=0;ShowShape=1;FormName=;",
                0,
                diagram.guid,
                0,
                "",
                style_ex,
            )
        )
    return rows


def _diagram_width(diagram: "Diagram") -> int:
    if not diagram.members:
        return 827
    return max(member.right for member in diagram.members) + 80


def _diagram_height(diagram: "Diagram") -> int:
    if not diagram.members:
        return 1169
    bottoms = [abs(member.bottom) for member in diagram.members]
    return max(bottoms) + 80 if bottoms else 1169


def _diagram_object_rows(plan: ModelPlan) -> list[tuple]:
    """Zeilen fuer ``t_diagramobjects``; Positionen kommen aus dem IR."""
    rows: list[tuple] = []
    order: dict[int, str] = {id(d): d.guid for d in plan.diagrams}
    guid_to_diagram = {d.guid: d for d in plan.diagrams}
    for diagram in plan.diagrams:
        for member in sorted(diagram.members, key=lambda m: (m.sequence, m.object_id)):
            rows.append(
                (
                    diagram.diagram_id,
                    member.object_id,
                    member.top,
                    member.left,
                    member.right,
                    member.bottom,
                    member.sequence,
                    "",
                )
            )
    return rows


def _connect_ro(path: Path) -> sqlite3.Connection:
    """Nur-Lese-Verbindung für Nachprüfungen."""
    con = sqlite3.connect(str(path))
    con.execute("PRAGMA query_only = ON")
    return con


def _diagram_link_rows(plan: ModelPlan) -> list[tuple]:
    """Zeilen fuer ``t_diagramlinks``: lässt Kanten auf Sichten sichtbar werden.

    Eine Kante erscheint in EA nur dann auf einer Sicht, wenn dort eine Zeile
    steht UND beide Enden als Sichtobjekte vorhanden sind. Ohne diese Tabelle
    zeigt EA ein Kästchenraster ohne Linien.
    """
    geometrie = "SX=0;SY=0;EX=0;EY=0;EDGE=2;$LLB=;LLT=;LMT=;LMB=;LRT=;LRB=;IRHS=;ILHS=;"
    stil = "Mode=2;Color=-1;LWidth=0;"
    rows: list[tuple] = []
    for diagram in plan.diagrams:
        if not diagram.diagram_id:
            continue
        objekte = {member.object_id for member in diagram.members}
        for connector in plan.connectors:
            if connector.source_object_id in objekte and connector.target_object_id in objekte:
                rows.append((diagram.diagram_id, connector.connector_id, geometrie, stil, 0, None))
    return rows


def _is_default_diagram(plan: ModelPlan, diagram_id: int) -> bool:
    for diagram in plan.diagrams:
        if diagram.diagram_id == diagram_id:
            return diagram.is_default
    return False


def _write_file(plan: ModelPlan, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    handle, temp_name = tempfile.mkstemp(
        prefix=target.name + ".", suffix=".tmp", dir=str(target.parent)
    )
    os.close(handle)
    temp_path = Path(temp_name)
    try:
        con = sqlite3.connect(temp_path)
        try:
            # Feste Seiten-/Kodierparameter: keine Ableitung aus Build-Defaults.
            con.execute("PRAGMA page_size = 4096")
            con.execute("PRAGMA encoding = 'UTF-8'")
            con.execute("PRAGMA auto_vacuum = 0")
            con.executescript(_ddl_script())
            package_ids = {package.path: package.package_id for package in plan.packages}
            with con:
                _insert(con, "t_package", _package_rows(plan, package_ids))
                _insert(con, "t_object", _object_rows(plan, package_ids))
                _insert(con, "t_connector", _connector_rows(plan))
                _insert(
                    con,
                    "t_objectproperties",
                    [
                        (property_id, object_id, prop, value, "", guid)
                        for property_id, (object_id, prop, value, guid) in enumerate(
                            plan.object_tags, start=1
                        )
                    ],
                )
                _insert(
                    con,
                    "t_connectortag",
                    [
                        (property_id, element_id, prop, value, "", guid)
                        for property_id, (element_id, prop, value, guid) in enumerate(
                            plan.connector_tags, start=1
                        )
                    ],
                )
                _insert(
                    con,
                    "t_xref",
                    [
                        (xref_id, xref_name, xref_type, visibility, description, client, supplier)
                        for xref_id, xref_name, xref_type, description, client, supplier, visibility in plan.xrefs
                    ],
                )
                # Sichten: erst die Koepfe (t_diagram), dann die Mitglieder.
                # Die Reihenfolge ist wichtig, weil die Mitglieder die
                # Diagramm-ID tragen.
                _insert(con, "t_diagram", _diagram_rows(plan, package_ids))
                _insert(con, "t_diagramobjects", _diagram_object_rows(plan))
                _insert(con, "t_diagramlinks", _diagram_link_rows(plan))
                # Projektkennung + Schemaversion: AAroN baut daraus den
                # Projektknoten; EA legt beides an.
                _insert(con, "usys_system", _system_rows(plan))
            con.executescript(_EA17_SEED_SQL)
            result = con.execute("PRAGMA integrity_check").fetchone()
            if not result or result[0] != "ok":
                _fail(f"SQLite integrity_check fehlgeschlagen: {result!r}")
        finally:
            con.close()

        # EA-Öffnungsprüfung: verhindert, dass eine Datei ausgeliefert wird, an der
        # Enterprise Architect mit "SQL API Open FAILED" scheitert. Bewusst NUR
        # Warnung — die Standardschreibweise bleibt ein reines Leseformat für
        # AAroN. Wer EA-Auslieferung braucht, ruft `finalize_for_ea` auf oder
        # schaltet hier hart: ``STRICT_EA = True``.
        ro_con = _connect_ro(temp_path)
        try:
            befunde = pruefe_geometrie(ro_con)
        finally:
            ro_con.close()
        if befunde:
            meldung = ea_check_formatieren(befunde)
            if STRICT_EA:
                temp_path.unlink(missing_ok=True)
                _fail(meldung)
            print(meldung, file=sys.stderr)

        os.chmod(temp_path, 0o644)
        if os.name == "nt" and target.exists():
            os.chmod(target, 0o666)
        os.replace(temp_path, target)
    except BaseException:
        temp_path.unlink(missing_ok=True)
        raise


def write_qea(
    ir: "Mapping[str, Any] | str | os.PathLike[str]",
    target: str | os.PathLike[str],
    *,
    ea_vorlage: str | os.PathLike[str] | None = None,
) -> Path:
    """Schreibt eine .qea aus einem IR-Dict oder einer IR-JSON-Datei.

    Ohne Vorlage entsteht das AAroN-Leseformat (17 Tabellen). Mit ``ea_vorlage``
    — oder wenn die Umgebungsvariable ``EAM_EA_VORLAGE`` gesetzt ist — wird das
    Modell in eine echte EA-Datei eingesetzt und geprüft. Damit liefern alle
    Erzeuger (CLI, WebUI, MCP, Prosa-Import) EA-öffnungsfähige Dateien, ohne
    dass jeder Aufrufer die Nachbearbeitung kennen muss.

    Rueckgabe: Pfad der geschriebenen Datei. Fehler: QeaWriterError.
    """
    if isinstance(ir, (str, os.PathLike)):
        ir = load_ir(ir)
    plan = plan_model(ir)
    path = Path(target)
    if path.suffix.lower() != ".qea":
        _fail(f"Ziel {str(path)!r} hat nicht die Endung .qea")

    vorlage = ea_vorlage or os.environ.get("EAM_EA_VORLAGE")
    if not vorlage:
        _write_file(plan, path)
        return path

    vorlage_pfad = Path(vorlage)
    if not vorlage_pfad.is_file():
        _fail(f"EA-Vorlage {str(vorlage_pfad)!r} fehlt")
    with tempfile.TemporaryDirectory(prefix="qea-ea-") as workdir:
        roh = Path(workdir) / "roh.qea"
        _write_file(plan, roh)
        finalize_for_ea(roh, path, vorlage=vorlage_pfad)
    return path


def render_bytes(ir: "Mapping[str, Any] | str | os.PathLike[str]") -> bytes:
    """Baut die Datei im Temp-Verzeichnis und liefert die Bytes (fuer Tests/Hashes)."""
    if isinstance(ir, (str, os.PathLike)):
        ir = load_ir(ir)
    with tempfile.TemporaryDirectory(prefix="qea-writer-") as workdir:
        path = Path(workdir) / "model.qea"
        _write_file(plan_model(ir), path)
        return path.read_bytes()


def finalize_for_ea(
    quelle: str | os.PathLike[str],
    ziel: str | os.PathLike[str],
    vorlage: str | os.PathLike[str],
    start_sicht_praefix: str = "",
) -> Path:
    """Setzt ein erzeugtes Modell in eine echte EA-Datei ein.

    Der Writer allein erzeugt ein Leseformat (AAroN: 15 Tabellen, plus `t_xref`).
    Enterprise Architect prüft beim Öffnen seinen kompletten internen Tabellensatz
    und bricht bei der ersten fehlenden Tabelle ab. Deshalb wird hier die
    Datenbankhülle einer Datei verwendet, die EA nachweislich öffnet; nur die
    Modelltabellen werden geleert und mit den eigenen Zeilen gefüllt.

    ``vorlage`` muss ein EA-Projekt mit vollständigem Tabellensatz sein.
    ``start_sicht_praefix`` wählt die Startsicht (z. B. ``"R2 "``); ohne Angabe
    gewinnt die Sicht mit den meisten Elementen.
    """
    quelle, ziel, vorlage = Path(quelle), Path(ziel), Path(vorlage)
    if not quelle.is_file() or not vorlage.is_file():
        _fail("Quelle oder Vorlage fehlt")
    if ziel.suffix.lower() != ".qea":
        _fail(f"Ziel {str(ziel)!r} hat nicht die Endung .qea")
    if quelle.resolve() == ziel.resolve():
        _fail("Quelle und Ziel dürfen nicht dieselbe Datei sein")

    modelltabellen = (
        "t_diagramlinks", "t_diagramobjects", "t_objectproperties", "t_connectortag",
        "t_connectorconstraint", "t_attributeconstraints", "t_attribute",
        "t_attributetag", "t_operation", "t_operationtag", "t_connector",
        "t_object", "t_diagram", "t_package", "t_xref",
    )
    uebernehmen = (
        "t_package", "t_object", "t_connector", "t_objectproperties",
        "t_connectortag", "t_diagram", "t_diagramobjects", "t_diagramlinks",
        "t_xref",
    )

    ziel.parent.mkdir(parents=True, exist_ok=True)
    if os.name == "nt" and ziel.exists():
        os.chmod(ziel, 0o666)
    shutil.copyfile(vorlage, ziel)
    if os.name == "nt":
        os.chmod(ziel, 0o666)
    con = sqlite3.connect(ziel)
    try:
        con.execute("ATTACH DATABASE ? AS quelle", (str(quelle),))
        for tabelle in modelltabellen:
            con.execute(f'DELETE FROM main."{tabelle}"')
            con.execute("DELETE FROM main.sqlite_sequence WHERE name = ?", (tabelle,))

        for tabelle in uebernehmen:
            ziel_spalten = [r[1] for r in con.execute(f"PRAGMA main.table_info({tabelle})")]
            quell_spalten = {r[1] for r in con.execute(f"PRAGMA quelle.table_info({tabelle})")}
            gemeinsam = [c for c in ziel_spalten if c in quell_spalten]
            if not gemeinsam:
                continue
            liste = ", ".join(f'"{c}"' for c in gemeinsam)
            con.execute(
                f'INSERT INTO main."{tabelle}" ({liste}) '
                f'SELECT {liste} FROM quelle."{tabelle}"'
            )

        # Vollstaendigen Sparx-EA-17-Tabellensatz (99 Tabellen) absichern.
        con.executescript(_EA17_EXTRA_DDL)

        # Startsicht: Präfix bevorzugt, sonst die größte Sicht.
        start = None
        if start_sicht_praefix:
            start = con.execute(
                "SELECT d.Diagram_ID FROM main.t_diagram d "
                "LEFT JOIN main.t_diagramobjects o ON o.Diagram_ID = d.Diagram_ID "
                "WHERE d.Name LIKE ? GROUP BY d.Diagram_ID "
                "ORDER BY count(o.Object_ID) DESC, d.Diagram_ID LIMIT 1",
                (start_sicht_praefix + "%",),
            ).fetchone()
        if not start:
            start = con.execute(
                "SELECT Diagram_ID FROM main.t_diagramobjects GROUP BY Diagram_ID "
                "ORDER BY count(*) DESC, Diagram_ID LIMIT 1"
            ).fetchone()
        if start:
            con.execute("DELETE FROM main.usys_system WHERE Property = 'DefaultDiagram'")
            con.execute(
                "INSERT INTO main.usys_system (Property, Value) VALUES ('DefaultDiagram', ?)",
                (str(start[0]),),
            )

        con.commit()
        # Geleerte Tabellen hinterlassen tote Seiten (real: 9,8 MB -> 2,4 MB).
        con.execute("VACUUM")
    finally:
        try:
            con.execute("DETACH DATABASE quelle")
        except sqlite3.Error:
            pass
        con.close()

    befunde = [b for b in _pruefe_ea_ziel(ziel) if b.severity == "FEHLER"]
    if befunde:
        _fail(ea_check_formatieren(befunde))
    return ziel


def _pruefe_ea_ziel(pfad: Path):
    """Vollprüfung über ``ea_check`` (Tabellen, Abfragen, Geometrie, Integrität)."""
    import ea_check

    return ea_check.pruefe_datei(pfad)


def load_ir(path: str | os.PathLike[str]) -> dict[str, Any]:
    """Liest IR-JSON von Platte. Kaputtes JSON wird laut gemeldet."""
    raw = Path(path).read_text(encoding="utf-8")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as error:
        _fail(f"{path}: kein gueltiges JSON ({error})")
    return _mapping(data, str(path))  # type: ignore[return-value]


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# --------------------------------------------------------------------------
# Selbsttest / CLI
# --------------------------------------------------------------------------


def _selftest() -> int:
    """Baut das mitgelieferte Mini-IR zweimal und vergleicht die Hashes."""
    fixture = Path(__file__).resolve().parent / "fixtures" / "ir_synthetic_mini.json"
    if not fixture.exists():
        print(f"FEHLER: Fixture fehlt: {fixture}", file=sys.stderr)
        return 2
    ir = load_ir(fixture)
    first = render_bytes(ir)
    second = render_bytes(ir)
    if first != second:
        print(
            "FEHLER: zwei Builds sind nicht byte-identisch "
            f"({digest(first)} != {digest(second)})",
            file=sys.stderr,
        )
        return 1
    plan = plan_model(ir)
    print(
        f"OK: {digest(first)} | {len(first)} Bytes | "
        f"{len(plan.packages)} Pakete, {len(plan.elements)} Elemente, "
        f"{len(plan.connectors)} Kanten, "
        f"{len(plan.object_tags) + len(plan.connector_tags)} Tags, "
        f"{len(plan.xrefs)} t_xref-Eintraege"
    )
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Deterministischer .qea-Writer: IR-JSON -> SQLite (.qea)."
    )
    parser.add_argument("ir", nargs="?", help="IR-JSON-Datei")
    parser.add_argument("out", nargs="?", help="Ziel .qea")
    parser.add_argument("--selftest", action="store_true", help="Mini-IR zweimal bauen und vergleichen")
    args = parser.parse_args(argv)

    if args.selftest:
        return _selftest()
    if not args.ir or not args.out:
        parser.error("ir und out sind Pflicht (oder --selftest)")
    try:
        ir = load_ir(args.ir)
        plan = plan_model(ir)
        path = write_qea(ir, args.out)
    except QeaWriterError as error:
        print(f"FEHLER: {error}", file=sys.stderr)
        return 2
    print(
        f"{path}: {len(plan.packages)} Pakete, {len(plan.elements)} Elemente, "
        f"{len(plan.connectors)} Kanten, "
        f"{len(plan.object_tags) + len(plan.connector_tags)} Tags"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
