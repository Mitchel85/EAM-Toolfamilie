"""Tests fuer Preflight, Checkpoints, Parallelisierung, DeepSeek max_tokens & Leitfaden-Pakete."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CORE = ROOT / "packages" / "core"
if str(CORE) not in sys.path:
    sys.path.insert(0, str(CORE))

import architektur  # noqa: E402
import extract  # noqa: E402
import mdg_parser  # noqa: E402


def _mini_rules() -> extract.RuleBook:
    return extract.rulebook_from_mapping(
        {
            "version": 1,
            "technology": {"name": "Test", "version": "1.0"},
            "elementStereotypes": [{"name": "System", "metaclass": "Class", "abstract": False}],
            "connectorRules": [],
        }
    )


def test_preflight_detects_null_bytes_and_spaced_letters() -> None:
    broken = " ".join(list("BedienerhandbuchMehrzweckraumschiffMASC" * 3)) + "\x00\x00"
    pf = extract.preflight_text([broken], budget_chars=12000)
    assert pf["null_bytes"] == 2
    assert pf["single_letter_ratio"] > 0.35
    assert len(pf["warnings"]) >= 2


def test_deepseek_chat_caps_max_tokens_to_8192() -> None:
    b_chat = extract.OpenAICompatibleBackend(model="deepseek-chat", base_url="https://api.deepseek.com/v1")
    assert b_chat.payload("hi")["max_tokens"] == 8192
    b_reas = extract.OpenAICompatibleBackend(model="deepseek-reasoner", base_url="https://api.deepseek.com/v1")
    assert b_reas.payload("hi")["max_tokens"] == 32768


def test_checkpoint_resume_skips_completed_batches(tmp_path: Path) -> None:
    rules = _mini_rules()
    text = "\n\n".join(f"Absatz {i}: System S{i} erbringt Leistung." for i in range(1, 50))
    ans = '{"elements":[{"name":"S1","stereotype":"System","notes":"N","source_ref":"D1-S1","confidence":0.9}],"connectors":[]}'
    cp_dir = tmp_path / "cp"

    b1 = extract.StaticBackend([ans], name="mock-llm", repeat_last=True)
    res1 = extract.extract_batched([text], rules=rules, backend=b1, budget_chars=800, threshold_chars=800, checkpoint_dir=cp_dir, max_workers=2)
    assert len(res1.elements) == 1
    assert len(b1.prompts) >= 2
    assert list(cp_dir.glob("batch_*.json"))

    # Zweiter Lauf mit demselben checkpoint_dir: darf keine neuen Chargen-LLM-Aufrufe mehr machen
    b2 = extract.StaticBackend([ans], name="mock-llm", repeat_last=True)
    res2 = extract.extract_batched([text], rules=rules, backend=b2, budget_chars=800, threshold_chars=800, checkpoint_dir=cp_dir, max_workers=2)
    assert len(res2.elements) == 1
    assert len(b2.prompts) == 0


def test_architektur_contains_all_abbildung1_requirements_packages() -> None:
    mdg_candidates = list(ROOT.glob("**/NAFv4*.xml")) + list(ROOT.glob("**/examples/**/*.xml"))
    mdg_path = next((p for p in mdg_candidates if "MDG" in p.name or "NAF" in p.name or "technologie" in p.name.lower()), None)
    if mdg_path is None:
        return
    rules_dict = json.loads(mdg_parser.dumps_rules(mdg_parser.parse_mdg(mdg_path)))
    auftrag = architektur.Auftrag(projekt="MASC", titel="MASC", architekt="", einstufung="OFFEN")
    ir = architektur.build_architektur(rules_dict, auftrag)
    paths = {p["path"] for p in ir["packages"]}
    for expected in (
        "MASC - Startseite",
        "MASC - Glossar",
        "MASC - Projektarchitektur",
        "MASC - Projektarchitektur/Concepts",
        "MASC - Projektarchitektur/Requirements",
        "MASC - Projektarchitektur/Requirements/R2",
        "MASC - Projektarchitektur/Requirements/R3",
        "MASC - Projektarchitektur/Requirements/R7",
        "MASC - Projektarchitektur/Requirements/R8",
        "MASC - Projektarchitektur/Requirements/Rr",
        "MASC - Projektarchitektur/Architecture Foundation",
        "MASC - Projektarchitektur/Logical Specifications",
        "MASC - Projektarchitektur/Physical Resource Specifications",
        "MASC - Projektarchitektur/Service Specifications",
        "MASC - Projektarchitektur/Modellelementekatalog",
        "MASC - PBN-Architektur",
    ):
        assert expected in paths, f"Fehlendes Leitfaden-Paket: {expected}"
