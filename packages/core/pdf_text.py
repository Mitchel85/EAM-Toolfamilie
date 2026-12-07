"""PDF-Text lesen -- ohne Fremdbibliothek, nur Standardbibliothek.

Warum eigener Leser: Der Kern ist bewusst abhaengigkeitsfrei (siehe README).
Ein PDF ist ein Behaelter aus Objekten, deren Inhaltsstroeme meist mit zlib
gepackt sind. Fuer Prosa genuegt es, diese Stroeme zu entpacken und die
Textoperatoren (``Tj``, ``TJ``, ``'``, ``"``) auszulesen. Schriften mit
Teilmenge bringen eine ``/ToUnicode``-Tabelle mit; ohne sie waeren Umlaute
und Sonderzeichen falsch. Beides wird hier bedient.

Grenzen, die bewusst laut gemeldet werden statt still falschen Text zu liefern:

* verschluesselte PDFs (Passwort) -- nicht lesbar,
* Scans ohne Textebene -- es gibt nichts zu extrahieren,
* Stroeme mit Filtern ausser ``FlateDecode`` (z. B. JPEG2000-Bilder) --
  die tragen ohnehin keinen Text.
"""

from __future__ import annotations

import re
import zlib
from dataclasses import dataclass, field
from pathlib import Path


class PdfError(ValueError):
    """PDF nicht lesbar -- Meldung ist fuer den Benutzer gedacht."""


# --------------------------------------------------------------------------
# Objekte und Stroeme
# --------------------------------------------------------------------------

_OBJ_RE = re.compile(rb"(?<![0-9])(\d+)\s+(\d+)\s+obj\b(.*?)\bendobj\b", re.S)
_STREAM_RE = re.compile(rb"stream\r?\n(.*?)\r?\n?endstream", re.S)
_REF_RE = re.compile(rb"(\d+)\s+\d+\s+R")


@dataclass
class PdfObject:
    number: int
    body: bytes
    stream: bytes | None = None

    @property
    def dictionary(self) -> bytes:
        if self.stream is None:
            return self.body
        head, sep, _ = self.body.partition(b"stream")
        return head if sep else self.body


def _decode_stream(obj: PdfObject) -> bytes:
    """Stream entpacken, sofern ein bekannter Filter gesetzt ist."""
    data = obj.stream
    if data is None:
        return b""
    dictionary = obj.dictionary
    if b"/FlateDecode" in dictionary:
        try:
            return zlib.decompress(data)
        except zlib.error:
            # Manche Erzeuger schreiben den zlib-Kopf nicht mit.
            try:
                return zlib.decompress(data, -15)
            except zlib.error:
                return b""
    if b"/Filter" in dictionary:
        # Andere Filter (Bilder, LZW, RunLength) tragen keinen Fliesstext.
        return b""
    return data


def _parse_objects(raw: bytes) -> dict[int, PdfObject]:
    objects: dict[int, PdfObject] = {}
    for match in _OBJ_RE.finditer(raw):
        number = int(match.group(1))
        body = match.group(3)
        stream_match = _STREAM_RE.search(body)
        stream = stream_match.group(1) if stream_match else None
        objects[number] = PdfObject(number=number, body=body, stream=stream)
    return objects


def _expand_object_streams(objects: dict[int, PdfObject]) -> None:
    """Objekte aus komprimierten Objektstroemen (``/Type /ObjStm``) nachziehen.

    Viele Erzeuger legen Schriften, Seiten und ``/ToUnicode``-Tabellen nicht
    als freie Objekte ab, sondern gepackt in einem Objektstrom. Ohne dieses
    Auspacken findet der Leser weder Schrift noch Zeichentabelle -- der Text
    kaeme dann als Zeichensalat heraus.
    """
    additions: dict[int, PdfObject] = {}
    for container in list(objects.values()):
        if container.stream is None or b"/ObjStm" not in container.dictionary:
            continue
        payload = _decode_stream(container)
        if not payload:
            continue
        count_match = re.search(rb"/N\s+(\d+)", container.dictionary)
        first_match = re.search(rb"/First\s+(\d+)", container.dictionary)
        if not count_match or not first_match:
            continue
        count = int(count_match.group(1))
        first = int(first_match.group(1))
        header = payload[:first].split()
        if len(header) < count * 2:
            continue
        for index in range(count):
            try:
                number = int(header[index * 2])
                offset = int(header[index * 2 + 1])
            except (IndexError, ValueError):
                continue
            start = first + offset
            end = first + int(header[(index + 1) * 2 + 1]) if index + 1 < count else len(payload)
            body = payload[start:end]
            if number not in objects:
                additions[number] = PdfObject(number=number, body=body, stream=None)
    objects.update(additions)


def _resolve(objects: dict[int, PdfObject], token: bytes) -> PdfObject | None:
    match = _REF_RE.search(token)
    if not match:
        return None
    return objects.get(int(match.group(1)))


# --------------------------------------------------------------------------
# ToUnicode-Tabellen
# --------------------------------------------------------------------------

_HEX_PAIR_RE = re.compile(rb"<([0-9A-Fa-f]+)>")
_BFCHAR_RE = re.compile(rb"beginbfchar(.*?)endbfchar", re.S)
_BFRANGE_RE = re.compile(rb"beginbfrange(.*?)endbfrange", re.S)


def _utf16be(code: bytes) -> str:
    try:
        return code.decode("utf-16-be", errors="ignore")
    except Exception:  # pragma: no cover - defensiv
        return ""


class _CMap(dict[int, str]):
    """Code->Zeichen-Tabelle mit der tatsaechlichen Bytebreite der Quellcodes."""

    def __init__(self, width: int = 1) -> None:
        super().__init__()
        self.width = width


_CODESPACE_RE = re.compile(rb"begincodespacerange(.*?)endcodespacerange", re.S)


def _parse_cmap(payload: bytes) -> dict[int, str]:
    """``beginbfchar``/``beginbfrange`` in eine Code->Zeichen-Tabelle uebersetzen."""
    width = 1
    for block in _CODESPACE_RE.findall(payload):
        for low_hex, _high_hex in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            width = max(width, max(1, len(low_hex) // 2))

    table = _CMap(width=width)

    for block in _BFCHAR_RE.findall(payload):
        pairs = re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block)
        for source, target in pairs:
            try:
                table.width = max(table.width, max(1, len(source) // 2))
                table[int(source, 16)] = _utf16be(bytes.fromhex(target.decode()))
            except ValueError:
                continue

    for block in _BFRANGE_RE.findall(payload):
        for source_low, source_high, rest in re.findall(
            rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(\[[^\]]*\]|<[0-9A-Fa-f]+>)",
            block,
        ):
            try:
                low, high = int(source_low, 16), int(source_high, 16)
            except ValueError:
                continue
            if high < low or high - low > 65535:
                continue
            table.width = max(table.width, max(1, len(source_low) // 2))
            if rest.startswith(b"["):
                targets = _HEX_PAIR_RE.findall(rest)
                for offset, target in enumerate(targets[: high - low + 1]):
                    table[low + offset] = _utf16be(bytes.fromhex(target.decode()))
            else:
                base = bytes.fromhex(rest.strip(b"<>").decode())
                if not base:
                    continue
                start = int.from_bytes(base, "big")
                bwidth = len(base)
                for offset in range(high - low + 1):
                    value = (start + offset).to_bytes(bwidth, "big")
                    table[low + offset] = _utf16be(value)
    return table


def _font_cmaps(objects: dict[int, PdfObject]) -> tuple[dict[str, dict[int, str]], dict[int, dict[int, str]]]:
    """Schriftname -> Tabelle und Objektnummer -> Tabelle."""
    by_name: dict[str, dict[int, str]] = {}
    by_object: dict[int, dict[int, str]] = {}

    for number, obj in objects.items():
        dictionary = obj.dictionary
        if b"/Font" not in dictionary and b"/BaseFont" not in dictionary:
            continue
        match = re.search(rb"/ToUnicode\s+(\d+)\s+\d+\s+R", dictionary)
        if not match:
            continue
        target = objects.get(int(match.group(1)))
        if target is None:
            continue
        table = _parse_cmap(_decode_stream(target))
        if table:
            by_object[number] = table

    # Ressourcen fuehren Namen auf Objekte: /Font << /F1 5 0 R /F2 7 0 R >>
    # Die Klammerung wird gezaehlt, weil Schrift-Diktionare selbst verschachtelt
    # sein koennen (DescendantFonts, FontDescriptor) -- ein Regex bis zum ersten
    # ">>" schneidet sonst mitten im Eintrag ab.
    for obj in objects.values():
        for match in re.finditer(rb"/Font\s*<<", obj.body):
            start = match.end() - 2
            depth = 0
            end = start
            while end < len(obj.body):
                if obj.body[end : end + 2] == b"<<":
                    depth += 1
                    end += 2
                    continue
                if obj.body[end : end + 2] == b">>":
                    depth -= 1
                    end += 2
                    if depth == 0:
                        break
                    continue
                end += 1
            block = obj.body[start:end]
            for name, number in re.findall(rb"/([A-Za-z0-9_.+-]+)\s+(\d+)\s+\d+\s+R", block):
                table = by_object.get(int(number))
                if table:
                    by_name[name.decode("latin-1", "ignore")] = table
    return by_name, by_object


# --------------------------------------------------------------------------
# Inhaltsstroeme
# --------------------------------------------------------------------------

_TEXT_ESCAPES = {
    ord("n"): b"\n",
    ord("r"): b"\r",
    ord("t"): b"\t",
    ord("b"): b"\b",
    ord("f"): b"\f",
    ord("("): b"(",
    ord(")"): b")",
    ord("\\"): b"\\",
}


def _unescape(payload: bytes) -> bytes:
    out = bytearray()
    index = 0
    while index < len(payload):
        byte = payload[index]
        if byte != 0x5C:  # backslash
            out.append(byte)
            index += 1
            continue
        index += 1
        if index >= len(payload):
            break
        nxt = payload[index]
        if nxt in _TEXT_ESCAPES:
            out.extend(_TEXT_ESCAPES[nxt])
            index += 1
        elif 0x30 <= nxt <= 0x37:  # oktal
            digits = bytearray()
            while index < len(payload) and len(digits) < 3 and 0x30 <= payload[index] <= 0x37:
                digits.append(payload[index])
                index += 1
            out.append(int(digits.decode(), 8) & 0xFF)
        elif nxt in (0x0A, 0x0D):  # Zeilenfortsetzung
            index += 1
            if nxt == 0x0D and index < len(payload) and payload[index] == 0x0A:
                index += 1
        else:
            out.append(nxt)
            index += 1
    return bytes(out)


def _decode_with(table: dict[int, str] | None, payload: bytes) -> str:
    if not table:
        return payload.decode("latin-1", errors="replace").replace("\x00", "")
    width = getattr(table, "width", 2 if max(table) > 0xFF else 1)
    chars: list[str] = []
    for offset in range(0, len(payload) - width + 1, width):
        code = int.from_bytes(payload[offset : offset + width], "big")
        if code in table:
            ch = table[code]
            if ch and ch != "\x00":
                chars.append(ch)
        elif width == 1 and 0x20 <= code < 0x7F:
            # Teilmenge der Tabelle: ASCII-Zeichen unveraendert durchreichen,
            # sonst gingen Ziffern und Satzzeichen in Mischschnitten verloren.
            chars.append(chr(code))
    return "".join(chars)


_TOKEN_RE = re.compile(
    rb"""
    (?P<literal>\((?:\\.|[^\\()])*\))      # (Text)
  | (?P<hex><[0-9A-Fa-f\s]*>)              # <48656C6C6F>
  | (?P<array>\[)                          # [ ... ] TJ
  | (?P<array_end>\])
  | (?P<name>/[^\s/\[\]()<>{}]+)           # /F1
  | (?P<number>-?\d+(?:\.\d+)?)            # 12.5
  | (?P<operator>[A-Za-z'"*]+)             # Tj, TJ, Td, Tf ...
  | (?P<other>\S)
    """,
    re.X | re.S,
)


def _extract_from_stream(
    payload: bytes,
    cmaps_by_name: dict[str, dict[int, str]],
    cmaps_by_object: dict[int, dict[int, str]],
) -> str:
    """Text aus einem Inhaltsstrom lesen. Gibt Prosa mit Zeilenumbruechen zurueck."""
    current: dict[int, str] | None = None
    pending_name: str | None = None
    font_size: float = 0.0
    pieces: list[str] = []
    array_buffer: list[str] | None = None
    operands: list[str] = []
    numbers: list[float] = []

    def newline() -> None:
        if pieces and pieces[-1] != "\n":
            pieces.append("\n")

    def space() -> None:
        if pieces and not pieces[-1].endswith((" ", "\t", "\n")):
            pieces.append(" ")

    def paragraph_break() -> None:
        while pieces and pieces[-1] in ("\n", "\n\n"):
            pieces.pop()
        if pieces:
            pieces.append("\n\n")

    for match in _TOKEN_RE.finditer(payload):
        kind = match.lastgroup
        token = match.group()

        if kind == "number":
            try:
                numbers.append(float(token))
            except ValueError:
                pass
            continue

        if kind == "name":
            name = token[1:].decode("latin-1", "ignore")
            if name in cmaps_by_name:
                current = cmaps_by_name[name]
            pending_name = name
            continue

        if kind == "array":
            array_buffer = []
            continue

        if kind == "array_end":
            if array_buffer is not None:
                operands.append("".join(array_buffer))
            array_buffer = None
            continue

        if kind == "literal":
            raw = _unescape(token[1:-1])
            text = _decode_with(current, raw)
            if array_buffer is not None:
                array_buffer.append(text)
            else:
                operands.append(text)
            continue

        if kind == "hex":
            cleaned = re.sub(rb"[^0-9A-Fa-f]", b"", token[1:-1])
            if len(cleaned) % 2:
                cleaned += b"0"
            raw = bytes.fromhex(cleaned.decode())
            text = _decode_with(current, raw)
            if array_buffer is not None:
                array_buffer.append(text)
            else:
                operands.append(text)
            continue

        if kind == "operator":
            # Nur Textoperatoren geben ihre Operanden aus. Ein Literal in einem
            # Markierungs-Diktionar (``/P<</Lang(de-DE)>>BDC``) ist *kein* Text --
            # ohne diese Trennung landen Sprachkuerzel wie "de-DE" tausendfach
            # mitten in der Prosa.
            if token == b"Tf" and pending_name is not None:
                current = cmaps_by_name.get(pending_name, current)
                if numbers:
                    font_size = abs(numbers[-1])
            elif token == b"BT":
                newline()
            elif token == b"ET":
                paragraph_break()
            elif token == b"T*":
                newline()
            elif token in (b"Td", b"TD"):
                # Horizontales Kerning/Positionieren auf derselben Zeile (ty == 0)
                # darf keinen Zeilenumbruch ausloesen, sonst zerfaellt jedes Wort
                # bei glyphenweise gesetzten PDFs (z.B. wkhtmltopdf/Qt/Chrome)
                # in Einzelbuchstaben.
                if len(numbers) >= 2:
                    tx, ty = numbers[-2], numbers[-1]
                    if abs(ty) > 0.5:
                        newline()
                    elif font_size > 0 and tx > font_size * 1.4:
                        space()
                else:
                    newline()
            elif token in (b"Tj", b"TJ", b"'", b'"'):
                if operands:
                    if token in (b"'", b'"'):
                        newline()
                    pieces.append("".join(operands))
            operands.clear()
            numbers.clear()
            pending_name = None
    return "".join(pieces)


def _looks_like_content(payload: bytes) -> bool:
    if b"BT" not in payload:
        return False
    return b"Tj" in payload or b"TJ" in payload


def _content_streams(objects: dict[int, PdfObject]) -> list[bytes]:
    """Seiteninhalte in Dokumentreihenfolge.

    Zuerst ueber ``/Contents`` der Seitenobjekte, danach als Rueckfall alle
    Stroeme, die wie Inhaltsstroeme aussehen. Der Rueckfall hilft bei PDFs mit
    ungewoehnlicher Objektordnung, ohne Bilddaten einzuschleusen.
    """
    ordered: list[bytes] = []
    seen: set[int] = set()

    for obj in objects.values():
        if b"/Type" not in obj.body or b"/Page" not in obj.body:
            continue
        if b"/Pages" in obj.body:
            continue
        match = re.search(rb"/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)", obj.body)
        if not match:
            continue
        for number in re.findall(rb"(\d+)\s+\d+\s+R", match.group(1)):
            index = int(number)
            if index in seen:
                continue
            target = objects.get(index)
            if target is None or target.stream is None:
                continue
            payload = _decode_stream(target)
            if payload:
                seen.add(index)
                ordered.append(payload)

    if ordered:
        return ordered

    for obj in objects.values():
        if obj.stream is None:
            continue
        payload = _decode_stream(obj)
        if payload and _looks_like_content(payload):
            ordered.append(payload)
    return ordered


# --------------------------------------------------------------------------
# Oeffentliche Schnittstelle
# --------------------------------------------------------------------------

@dataclass
class PdfText:
    text: str
    pages: int = 0
    tables: int = 0
    warnings: list[str] = field(default_factory=list)


def _normalise(text: str) -> str:
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    paragraphs: list[str] = []
    buffer: list[str] = []
    for line in lines:
        if line:
            buffer.append(line)
        elif buffer:
            paragraphs.append(" ".join(buffer))
            buffer = []
    if buffer:
        paragraphs.append(" ".join(buffer))
    # Silbentrennung am Zeilenende aufloesen: "Architek-\ntur" -> "Architektur".
    joined = "\n\n".join(paragraphs)
    return re.sub(r"(\w)-\n(\w)", r"\1\2", joined)


def extract_text(source: str | Path, *, max_chars: int = 2_000_000) -> PdfText:
    """Text aus einem PDF lesen.

    :raises PdfError: Datei fehlt, ist verschluesselt, beschaedigt oder ein
        Scan ohne Textebene.
    """
    path = Path(source)
    try:
        raw = path.read_bytes()
    except FileNotFoundError as exc:
        raise PdfError(f"PDF {path}: Datei nicht gefunden") from exc
    except OSError as exc:
        raise PdfError(f"PDF {path}: nicht lesbar ({exc})") from exc

    if not raw.startswith(b"%PDF"):
        raise PdfError(f"PDF {path}: keine PDF-Datei (Kopfzeile %PDF fehlt)")
    if b"/Encrypt" in raw[-4000:] or re.search(rb"\btrailer\b[^>]*?/Encrypt", raw):
        raise PdfError(
            f"PDF {path}: passwortgeschuetzt -- bitte ohne Schutz exportieren"
        )
    if b"%%EOF" not in raw[-2000:]:
        # Kein harter Abbruch: manche Erzeuger lassen die Marke weg.
        pass

    objects = _parse_objects(raw)
    if not objects:
        raise PdfError(f"PDF {path}: keine lesbaren Objekte -- Datei beschaedigt?")
    _expand_object_streams(objects)

    cmaps_by_name, cmaps_by_object = _font_cmaps(objects)
    page_count = sum(
        1
        for obj in objects.values()
        if b"/Type" in obj.body and b"/Page" in obj.body and b"/Pages" not in obj.body
    )

    # Inhaltsstroeme einer Seite sind Teil desselben Zeichenzustands: Schrift-
    # wechsel (``Tf``) und Textposition gelten ueber die Stroemgrenze hinweg.
    # Getrennt ausgewertet ginge die Schrift verloren, sobald ein Strom mitten
    # im Text beginnt -- genau das passiert bei Word-Exporten haeufig.
    payload = b"\n".join(_content_streams(objects))
    text = _normalise(_extract_from_stream(payload, cmaps_by_name, cmaps_by_object))
    if not text.strip():
        img_count = sum(
            1
            for obj in objects.values()
            if obj.stream is not None
            and (b"/Subtype /Image" in obj.dictionary or b"/Subtype/Image" in obj.dictionary)
        )
        if img_count > 0:
            raise PdfError(
                f"PDF {path}: Scan-PDF ohne Textebene ({img_count} Bild(er) gefunden). "
                "Nutze ein Vision-Backend zur Extraktion oder liefere ein durchsuchbares PDF."
            )
        raise PdfError(
            f"PDF {path}: kein Text enthalten -- vermutlich ein Scan ohne Textebene. "
            "Bitte durchsuchbares PDF exportieren oder Text als .txt/.docx liefern."
        )
    if len(text) > max_chars:
        text = text[:max_chars]
    return PdfText(text=text, pages=page_count)


def _make_png(raw_pixels: bytes, width: int, height: int, color_type: int = 2) -> bytes:
    """Packt rohe Pixel (RGB oder Graustufen) in ein gueltiges PNG (stdlib)."""
    import binascii
    import struct

    channels = 3 if color_type == 2 else 1
    stride = width * channels
    scanlines = bytearray()
    for y in range(height):
        scanlines.append(0)  # Filter byte None
        start = y * stride
        scanlines.extend(raw_pixels[start : start + stride])
    idat = zlib.compress(bytes(scanlines))

    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = binascii.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def extract_images(source: str | Path | bytes) -> list[tuple[bytes, str]]:
    """Extrahiert Rasterbilder (JPEG/PNG) aus PDF-Objekten (stdlib-only)."""
    if isinstance(source, (str, Path)):
        raw = Path(source).read_bytes()
    else:
        raw = source
    objects = _parse_objects(raw)
    _expand_object_streams(objects)
    images: list[tuple[bytes, str]] = []

    for obj in objects.values():
        if obj.stream is None:
            continue
        d = obj.dictionary
        if b"/Subtype /Image" not in d and b"/Subtype/Image" not in d:
            continue
        stream = obj.stream
        # 1. JPEG
        if b"/DCTDecode" in d or stream.startswith(b"\xff\xd8\xff"):
            images.append((stream, "image/jpeg"))
            continue
        # 2. FlateDecode
        if b"/FlateDecode" in d:
            try:
                decompressed = zlib.decompress(stream)
            except zlib.error:
                try:
                    decompressed = zlib.decompress(stream, -15)
                except zlib.error:
                    continue
            w_m = re.search(rb"/Width\s+(\d+)", d)
            h_m = re.search(rb"/Height\s+(\d+)", d)
            if w_m and h_m:
                w, h = int(w_m.group(1)), int(h_m.group(1))
                color_type = 2 if b"/DeviceRGB" in d else 0
                channels = 3 if color_type == 2 else 1
                if len(decompressed) >= w * h * channels:
                    try:
                        png_data = _make_png(decompressed, w, h, color_type)
                        images.append((png_data, "image/png"))
                    except Exception:
                        pass
    return images
