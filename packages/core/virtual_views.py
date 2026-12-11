"""virtual_views.py -- Virtuelle ADMBw-/NAFv4-Sichten on-demand (rein lesend, stdlib-only).

Erzeugt aus einer reinen Modell-Datenbasis (`.qea`, `.xmi`, `.json` oder IR)
auf Knopfdruck oder per Spracheingabe eine fachgerecht gelayoutete
ADMBw-Viewpoint-Ansicht (z. B. C1, C3, L2, P2, S1, R7, A8) -- **ohne** das
zugrundeliegende Modell zu veraendern.

Zweck fuer QS & Analyse:
- Trennt Datenhaltung (sichtenlos baubare Datenbasis) von Darstellung.
- Klassische Sparx-EA-Pruefer sehen auf Knopfdruck genau ihre gewohnte Sicht
  (z. B. C3 Faehigkeitsabhaengigkeiten oder P2 Ressourcenstruktur) inklusive
  QS-Overlay (Waisen, fehlende Quellbelege, MDG-Beziehungen, Herkunft source_ref).
"""

from __future__ import annotations

import html
import json
import re
import sqlite3
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Mapping, Sequence

# Exakte offizielle ADMBw-MDG-/Model-Wizard-Farben (Quelle: NAFv4-ADMBw-MDG-2026.05.xml
# & Leitfaden "Architekturen fuer FFFmLV" V2.0 vom 17.04.2026, Abb. 2-49):
# Tupel: (Fuellfarbe, Rahmenfarbe, Akzent-/Textfarbe)
PERSPECTIVE_COLORS: dict[str, tuple[str, str, str]] = {
    "Concepts": ("#C8D300", "#8A9400", "#223000"),
    "Service Specifications": ("#CE8ABB", "#9C5388", "#3B0A2E"),
    "Logical Specifications": ("#66B2E4", "#2B7CB3", "#082F49"),
    "Physical Resource Specifications": ("#EF7D00", "#B55D00", "#2B1400"),
    "Requirements": ("#C8C8C8", "#7F7F7F", "#1E293B"),
    "Architecture Foundation": ("#FFD618", "#B89600", "#2E2400"),
}

# Exakte Stereotyp-Farbabweichungen aus der ADMBw-MDG (Rollen, Ports, Referenzen, Messwerte)
STEREOTYPE_COLORS: dict[str, tuple[str, str, str]] = {
    # Rollen / Bestandteile (hellere ADMBw-Toene wie im Leitfaden & Model Wizard)
    "OperationalRole": ("#C8E1FA", "#2B7CB3", "#082F49"),
    "OperationalActivityAction": ("#C8E1FA", "#2B7CB3", "#082F49"),
    "OperationalPort": ("#C8E1FA", "#2B7CB3", "#082F49"),
    "InformationRole": ("#C8E1FA", "#2B7CB3", "#082F49"),
    "ResourceRole": ("#FF9B37", "#B55D00", "#2B1400"),
    "ResourcePort": ("#FF9B37", "#B55D00", "#2B1400"),
    "PostRole": ("#FF9B37", "#B55D00", "#2B1400"),
    "DataRole": ("#FF9B37", "#B55D00", "#2B1400"),
    "ServiceSpecificationRole": ("#F0DCE6", "#9C5388", "#3B0A2E"),
    "ServicePort": ("#F0DCE6", "#9C5388", "#3B0A2E"),
    "ServiceFunctionAction": ("#F0DCE6", "#9C5388", "#3B0A2E"),
    "CapabilityRole": ("#DCDC78", "#8A9400", "#223000"),
    "ProtocolLayer": ("#FFE664", "#B89600", "#2E2400"),
    # Referenzen, Einstufungen, Messwerte (weiss mit grauem Rahmen wie Abb. 4, 16, 20, 26, 46, 49)
    "DocumentReference": ("#FFFFFF", "#64748B", "#334155"),
    "SMEReference": ("#FFFFFF", "#64748B", "#334155"),
    "Reference": ("#FFFFFF", "#64748B", "#334155"),
    "Classification": ("#FFFFFF", "#64748B", "#334155"),
    "Measurement": ("#FFFFFF", "#64748B", "#334155"),
    "MeasurementType": ("#FFFFFF", "#64748B", "#334155"),
    "Change": ("#FFFDE0", "#94A3B8", "#334155"),
    # Security (ADMBw Violett)
    "SecurityConstraint": ("#9370DB", "#6D28D9", "#FFFFFF"),
    "SecurityEnclave": ("#9370DB", "#6D28D9", "#FFFFFF"),
    "SecurityProcess": ("#9370DB", "#6D28D9", "#FFFFFF"),
}

# Kern-Definitionen der wichtigsten ADMBw-Viewpoints (plus Fallback fuer alle 52 Codes)
VIEWPOINT_SPECS: dict[str, dict[str, Any]] = {
    "C1": {
        "title": "Capability Taxonomy (Faehigkeitentaxonomie)",
        "perspective": "Concepts",
        "layout": "tree",
        "elements": ("Capability", "WholeLifeEnterprise", "EnterprisePhase", "ActualEnterprisePhase"),
        "connectors": ("CapabilityGeneralization", "Specializes", "Generalization", "Aggregation", "Composition"),
        "keywords": ("faehigkeitentaxonomie", "fähigkeiten", "faehigkeiten", "taxonomy", "taxonomie"),
    },
    "C2": {
        "title": "Enterprise Vision (Unternehmensvision & Kontext)",
        "perspective": "Concepts",
        "layout": "columns",
        "elements": ("EnterpriseVision", "WholeLifeEnterprise", "Capability", "CapabilityConfiguration", "StrategicConstraint"),
        "connectors": ("Exhibits", "MapsToCapability", "Achieves", "CapabilityDependency"),
        "keywords": ("vision", "kontext", "strategic"),
    },
    "C3": {
        "title": "Capability Dependencies (Faehigkeitsabhaengigkeiten)",
        "perspective": "Concepts",
        "layout": "flow",
        "elements": ("Capability", "CapabilityConfiguration", "System", "ServiceSpecification"),
        "core_elements": ("Capability",),
        "connectors": ("CapabilityDependency", "CapabilityGeneralization", "Exhibits", "MapsToCapability", "ServiceProvision"),
        "keywords": ("faehigkeitsabhaengigkeiten", "fähigkeitsabhängigkeiten", "abhaengigkeit", "abhängigkeit"),
    },
    "C8": {
        "title": "Planning Assumptions (Strategische Vorgaben)",
        "perspective": "Concepts",
        "layout": "flow",
        "elements": ("Capability", "StrategicConstraint", "DocumentReference", "SMEReference", "Reference", "Classification"),
        "core_elements": ("Capability", "StrategicConstraint"),
        "connectors": ("Satisfy", "JustifiedBy", "Classified", "CapabilityDependency"),
        "keywords": ("strategische vorgaben", "planning assumptions", "annahmen"),
    },
    "Cr": {
        "title": "Capability Roadmap (Faehigkeiten & Ressourcenverbund)",
        "perspective": "Concepts",
        "layout": "flow",
        "elements": ("Capability", "CapabilityConfiguration", "ActualEnterprisePhase", "StrategicConstraint"),
        "core_elements": ("Capability", "CapabilityConfiguration"),
        "connectors": ("Exhibits", "MapsToCapability", "Achieves"),
        "keywords": ("capability roadmap", "faehigkeitsroadmap", "fähigkeitsroadmap"),
    },
    "C1-S1": {
        "title": "Capability to Service Mapping (Einordnung Faehigkeitslage)",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceSpecification", "Capability", "Environment", "ActualEnvironment"),
        "core_elements": ("ServiceSpecification", "Capability"),
        "connectors": ("Exhibits", "EnvironmentalCondition", "MapsToCapability"),
        "keywords": ("capability to service", "einordnung faehigkeitslage", "c1-s1"),
    },
    "L1": {
        "title": "Node Types (Logische Aufgabentraeger-Taxonomie)",
        "perspective": "Logical Specifications",
        "layout": "tree",
        "elements": ("OperationalPerformer", "OperationalArchitecture", "OperationalRole"),
        "connectors": ("PropertySetGeneralisation", "Generalization", "Aggregation"),
        "keywords": ("aufgabentraeger", "aufgabenträger", "node types", "akteure"),
    },
    "L2-L3": {
        "title": "Logical Concept (Operationelles Gesamtkonzept)",
        "perspective": "Logical Specifications",
        "layout": "columns",
        "elements": ("HighLevelOperationalConcept", "OperationalArchitecture", "OperationalPerformer"),
        "connectors": ("Association", "Dependency", "DescribedBy"),
        "keywords": ("logical concept", "big picture", "gesamtkonzept"),
    },
    "L2": {
        "title": "Logical Scenario (Anwendungsfaelle & Logische Struktur)",
        "perspective": "Logical Specifications",
        "layout": "flow",
        "elements": ("OperationalArchitecture", "OperationalPerformer", "OperationalRole", "Measurement", "Location", "ActualLocation", "ActualEnvironment", "Environment", "ServiceSpecification"),
        "core_elements": ("OperationalArchitecture", "OperationalPerformer", "OperationalRole"),
        "connectors": ("ConsumedBy", "LocationType", "RequiredEnvironment", "EnvironmentalContext", "OperationalExchange", "IsCapableToPerform"),
        "keywords": ("logische struktur", "anwendungsfall", "szenario", "logical nodes"),
    },
    "L3": {
        "title": "Node Interaction (Informationsaustauschbeziehungen)",
        "perspective": "Logical Specifications",
        "layout": "flow",
        "elements": ("OperationalArchitecture", "OperationalRole", "OperationalPerformer", "InformationElement", "Measurement"),
        "core_elements": ("OperationalRole", "OperationalPerformer", "InformationElement"),
        "connectors": ("OperationalExchange", "Conveys", "ActsUpon"),
        "keywords": ("node interaction", "informationsaustausch", "austauschbeziehung"),
    },
    "L4": {
        "title": "Logical Activities (Prozesse & Aktivitaeten)",
        "perspective": "Logical Specifications",
        "layout": "flow",
        "elements": ("OperationalActivity", "OperationalActivityAction", "OperationalPerformer", "OperationalArchitecture", "OperationalRole", "InformationElement"),
        "core_elements": ("OperationalActivity", "OperationalActivityAction"),
        "connectors": ("Implements", "PerformsInContext", "IsCapableToPerform", "ControlFlow", "OperationalControlFlow", "OperationalMessageFlow", "ActsUpon"),
        "keywords": ("aktivitaeten", "aktivitäten", "prozesse", "bpmn"),
    },
    "L7": {
        "title": "Information Model (Konzeptionelles Informationsmodell)",
        "perspective": "Logical Specifications",
        "layout": "tree",
        "elements": ("InformationElement", "Classification", "DataModel"),
        "core_elements": ("InformationElement",),
        "connectors": ("Generalization", "Aggregation", "Composition", "Classified", "Implements", "Association"),
        "keywords": ("informationsmodell", "informationsobjekt", "lagebild"),
    },
    "L8": {
        "title": "Logical Constraints (Operationelle Vorgaben)",
        "perspective": "Logical Specifications",
        "layout": "flow",
        "elements": ("OperationalConstraint", "OperationalActivity", "OperationalPerformer", "StrategicConstraint", "DocumentReference", "SMEReference", "Classification"),
        "core_elements": ("OperationalConstraint",),
        "connectors": ("Satisfy", "Implements", "JustifiedBy", "Classified"),
        "keywords": ("operationelle vorgaben", "logical constraints"),
    },
    "P1": {
        "title": "Resource Types & Service Provision (Ressourcentaxonomie)",
        "perspective": "Physical Resource Specifications",
        "layout": "tree",
        "elements": ("CapabilityConfiguration", "ResourceArchitecture", "System", "ResourceArtifact", "Software", "Hardware", "Organization", "ServiceSpecification", "ActualEnterprisePhase"),
        "core_elements": ("CapabilityConfiguration", "ResourceArchitecture", "System", "ResourceArtifact", "Software", "Hardware"),
        "connectors": ("PropertySetGeneralisation", "Generalization", "ServiceProvision", "Forecast", "ForecastPeriod", "Aggregation"),
        "keywords": ("systemtaxonomie", "ressourcentaxonomie", "service provision", "systeme"),
    },
    "P2": {
        "title": "Resource Structure & Dependencies (Systemstruktur, Hosting & Realisierung)",
        "perspective": "Physical Resource Specifications",
        "layout": "flow",
        "elements": ("CapabilityConfiguration", "ResourceArchitecture", "ResourceRole", "System", "ResourceArtifact", "Software", "Hardware", "Organization", "ActualProject", "OperationalArchitecture", "OperationalRole", "ActualEnvironment", "Measurement"),
        "core_elements": ("CapabilityConfiguration", "ResourceArchitecture", "ResourceRole", "System", "ResourceArtifact", "Software", "Hardware"),
        "connectors": ("ResourceExchange", "ResourceDependency", "HostedOn", "Implements", "RequiredEnvironment", "IsResponsibleFor", "IsAccountableFor", "ServiceProvision", "Exhibits"),
        "keywords": ("systemstruktur", "schnittstellen", "physisch", "hosting", "node realization"),
    },
    "P4": {
        "title": "Resource Functions (Systemfunktionen)",
        "perspective": "Physical Resource Specifications",
        "layout": "flow",
        "elements": ("Function", "System", "Software", "ResourceArtifact", "OperationalActivity"),
        "connectors": ("Implements", "Control", "ResourceExchange"),
        "keywords": ("funktionen", "systemfunktionen"),
    },
    "P7": {
        "title": "Data Model (Physisches Datenmodell)",
        "perspective": "Physical Resource Specifications",
        "layout": "columns",
        "elements": ("DataModel", "DataElement", "InformationElement", "System", "Software"),
        "core_elements": ("DataModel", "DataElement"),
        "connectors": ("ResourceExchange", "Implements", "Aggregation", "Association"),
        "keywords": ("datenmodell", "physische daten", "datenelement"),
    },
    "P8": {
        "title": "Resource Constraints (Implementierungsvorgaben)",
        "perspective": "Physical Resource Specifications",
        "layout": "flow",
        "elements": ("ResourceConstraint", "CapabilityConfiguration", "ResourceArtifact", "System", "Software", "OperationalConstraint", "DocumentReference", "SMEReference", "Classification", "Standard"),
        "core_elements": ("ResourceConstraint",),
        "connectors": ("Satisfy", "Implements", "JustifiedBy", "Classified", "ConformsTo"),
        "keywords": ("implementierungsvorgaben", "technische vorgaben", "resource constraints"),
    },
    "S1": {
        "title": "Service Taxonomy & Variants (IT-Services & Varianten)",
        "perspective": "Service Specifications",
        "layout": "tree",
        "elements": ("ServiceSpecification", "CapabilityConfiguration", "System", "Capability"),
        "core_elements": ("ServiceSpecification",),
        "connectors": ("ServiceGeneralization", "ServiceProvision", "Exhibits", "ServiceDependency"),
        "keywords": ("dienste", "services", "service taxonomy", "servicevarianten"),
    },
    "S2": {
        "title": "Service Structure, Dependencies & Warranties",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceSpecification", "ServiceSpecificationRole", "Measurement", "ActualEnvironment", "ResourceArchitecture", "System"),
        "core_elements": ("ServiceSpecification", "ServiceSpecificationRole"),
        "connectors": ("ServiceDependency", "ServiceConnector", "EnvironmentalContext", "ServiceProvision"),
        "keywords": ("dienstabhaengigkeiten", "dienstabhängigkeiten", "warranties", "service structure"),
    },
    "S3": {
        "title": "Service Interfaces (Logische Kontextsicht & Schnittstellen)",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceSpecification", "ServicePort", "ServiceInterface", "DataElement", "Standard"),
        "core_elements": ("ServiceSpecification", "ServicePort", "ServiceInterface"),
        "connectors": ("ServiceConnector", "ConformsTo"),
        "keywords": ("service interfaces", "serviceschnittstelle", "logische kontextsicht"),
    },
    "S4": {
        "title": "Service Functions (Servicefunktionen)",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceSpecification", "ServiceFunction"),
        "core_elements": ("ServiceSpecification", "ServiceFunction"),
        "connectors": ("IsCapableToPerform",),
        "keywords": ("servicefunktionen", "service functions"),
    },
    "S7": {
        "title": "Service Interface Parameters (Schnittstellenfunktionen)",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceInterface", "ServicePort", "ServiceFunction"),
        "core_elements": ("ServiceInterface", "ServiceFunction"),
        "connectors": ("ProvidesServiceFunction",),
        "keywords": ("service interface parameters", "schnittstellenfunktionen"),
    },
    "Sr": {
        "title": "Service Change (Aenderungsbedarf an Services)",
        "perspective": "Service Specifications",
        "layout": "flow",
        "elements": ("ServiceSpecification", "Change"),
        "core_elements": ("ServiceSpecification", "Change"),
        "connectors": ("Trace", "trace", "Dependency"),
        "keywords": ("service change", "aenderungsbedarf", "änderungsbedarf"),
    },
    "R2": {
        "title": "Requirements Catalogue (Priorisierter Forderungskatalog PFK)",
        "perspective": "Requirements",
        "layout": "tree",
        "elements": ("RequirementCatalogue", "RequirementCategory", "FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Requirement"),
        "connectors": ("PartOfCatalogue", "PartOfCategory", "DerivedFrom", "Generalization", "Aggregation"),
        "keywords": ("forderungskatalog", "pfk", "anforderungshierarchie"),
    },
    "R3": {
        "title": "Requirement Dependencies (Forderungsabhaengigkeiten)",
        "perspective": "Requirements",
        "layout": "flow",
        "elements": ("FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Requirement"),
        "connectors": ("IsDuplicateOf", "DuplicateOf", "Refines", "ConflictsWith", "Requires", "Replaces"),
        "keywords": ("forderungsabhaengigkeiten", "forderungsabhängigkeiten", "widerspruch"),
    },
    "R7": {
        "title": "Requirement Derivation (Forderungsableitung & Realisierung)",
        "perspective": "Requirements",
        "layout": "flow",
        "elements": ("FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Requirement", "OperationalConstraint", "OperationalArchitecture", "OperationalRole", "CapabilityConfiguration", "ResourceRole", "System", "SMEReference", "DocumentReference"),
        "core_elements": ("FunctionalRequirement", "NonfunctionalRequirement", "BWRequirement", "Requirement"),
        "connectors": ("DerivedFrom", "ToBeRealizedBy", "RealiseRequirement", "Satisfy", "Implements", "JustifiedBy"),
        "keywords": ("anforderungen", "forderungsableitung", "anforderungsabdeckung", "requirements"),
    },
    "A1": {
        "title": "Meta-Data Definitions (Architekturbeschreibung & Metadaten)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("ArchitecturalDescription", "Standard", "Classification", "ActualProject", "ActualProjectMilestone", "CapabilityConfiguration", "OperationalArchitecture"),
        "core_elements": ("ArchitecturalDescription",),
        "connectors": ("ConformsTo", "Classified", "ArchitectureForProject", "DescribedBy", "Expresses"),
        "keywords": ("metadaten", "architekturbeschreibung", "a1"),
    },
    "A2": {
        "title": "Architecture Products (Stakeholder, Concerns & Viewpoints)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("ArchitecturalDescription", "ActualPost", "ActualOrganization", "ActualPerson", "Concern", "Viewpoint", "View", "ActualEnterprisePhase"),
        "core_elements": ("Concern", "Viewpoint", "View"),
        "connectors": ("StakeholderConcern", "ViewpointToStakeholder", "ConcernForViewpoint", "ConcernForView", "CompliesViewpoint", "ConcernForActualEnterprisePhase"),
        "keywords": ("architekturprodukte", "stakeholder", "analysefragen", "concerns"),
    },
    "A3": {
        "title": "Architecture Correspondence (Abhaengigkeiten zu anderen Architekturen)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("ArchitecturalDescription",),
        "connectors": ("ArchitecturalReference",),
        "keywords": ("correspondence", "fremdarchitektur", "architekturreferenz"),
    },
    "A6": {
        "title": "Architecture Versions (Versionsgeschichte)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("ArchitecturalDescription",),
        "connectors": ("ArchitecturalSequence",),
        "keywords": ("versionen", "versionsgeschichte"),
    },
    "A7": {
        "title": "Architecture Compliance (Findings, Recommendations & SameAs)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("Finding", "Recommendation", "Information", "OperationalPerformer", "CapabilityConfiguration", "System"),
        "core_elements": ("Finding", "Recommendation"),
        "connectors": ("RefersTo", "ResultsFrom", "RealizesRecommendation", "SameAs", "NoteLink"),
        "keywords": ("compliance", "findings", "erkenntnisse", "empfehlungen"),
    },
    "A8": {
        "title": "Standards & Protocols (Verwendete Normen & Protokollstacks)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("Standard", "Protocol", "Protocolstack", "ProtocolLayer", "ActualOrganization", "System", "ServiceSpecification"),
        "core_elements": ("Standard", "Protocol", "Protocolstack"),
        "connectors": ("RatifiedStandards", "ConformsTo", "ResourceDependency", "ServiceDependency"),
        "keywords": ("standards", "protokolle", "normen", "konformitaet", "konformität"),
    },
    "Ar": {
        "title": "Architecture Roadmap (Zukuenftige Architekturentwicklung)",
        "perspective": "Architecture Foundation",
        "layout": "flow",
        "elements": ("ArchitecturalDescription",),
        "connectors": ("ArchitecturalSequence",),
        "keywords": ("architecture roadmap", "architekturroadmap"),
    },
}

_PERSP_BY_LETTER: dict[str, str] = {
    "A": "Architecture Foundation",
    "C": "Concepts",
    "L": "Logical Specifications",
    "S": "Service Specifications",
    "P": "Physical Resource Specifications",
    "R": "Requirements",
}

# Reihenfolge kritisch! Spezifischere Praefixe (z.B. CapabilityConfiguration, ActualOrganization)
# stehen VOR allgemeineren Praefixen (Capability, Actual...).
_STEREO_PERSP: tuple[tuple[str, str], ...] = (
    # Spezifische Praefixe zuerst (Requirements VOR Function; CapabilityConfiguration VOR Capability!)
    ("FunctionalRequirement", "Requirements"),
    ("NonfunctionalRequirement", "Requirements"),
    ("NonFunctionalRequirement", "Requirements"),
    ("BWRequirement", "Requirements"),
    ("Requirement", "Requirements"),
    ("FitCriterion", "Requirements"),
    ("FulfilmentCriterion", "Requirements"),
    ("CapabilityConfiguration", "Physical Resource Specifications"),
    ("ActualOrganization", "Physical Resource Specifications"),
    ("ActualPost", "Physical Resource Specifications"),
    ("ActualPerson", "Physical Resource Specifications"),
    ("ActualResource", "Physical Resource Specifications"),
    ("Resource", "Physical Resource Specifications"),
    ("System", "Physical Resource Specifications"),
    ("Software", "Physical Resource Specifications"),
    ("Hardware", "Physical Resource Specifications"),
    ("Organization", "Physical Resource Specifications"),
    ("PostRole", "Physical Resource Specifications"),
    ("Function", "Physical Resource Specifications"),
    ("DataElement", "Physical Resource Specifications"),
    ("DataModel", "Physical Resource Specifications"),
    ("DataRole", "Physical Resource Specifications"),
    ("Capability", "Concepts"),
    ("Enterprise", "Concepts"),
    ("WholeLife", "Concepts"),
    ("ActualEnterprise", "Concepts"),
    ("EnduringTask", "Concepts"),
    ("ActualEnduringTask", "Concepts"),
    ("Strategic", "Concepts"),
    ("Service", "Service Specifications"),
    ("Operational", "Logical Specifications"),
    ("HighLevelOperational", "Logical Specifications"),
    ("Information", "Logical Specifications"),
    ("Location", "Logical Specifications"),
    ("ActualLocation", "Logical Specifications"),
    ("Environment", "Logical Specifications"),
    ("ActualEnvironment", "Logical Specifications"),
    ("Condition", "Logical Specifications"),
    ("ActualCondition", "Logical Specifications"),
    ("ActualProject", "Logical Specifications"),
    ("Project", "Logical Specifications"),
)


def perspective_for_stereotype(stereotype: str) -> str:
    s = str(stereotype or "").strip()
    for prefix, persp in _STEREO_PERSP:
        if s.startswith(prefix):
            return persp
    return "Architecture Foundation"


def colors_for_element(stereotype: str, perspective: str | None = None) -> tuple[str, str, str]:
    """Liefert exakte ADMBw-MDG-Farben (bg, border, text) fuer ein Element."""
    s = str(stereotype or "").strip()
    if s in STEREOTYPE_COLORS:
        return STEREOTYPE_COLORS[s]
    persp = perspective or perspective_for_stereotype(s)
    return PERSPECTIVE_COLORS.get(persp, ("#FFD618", "#B89600", "#2E2400"))


def list_viewpoints() -> list[dict[str, str]]:
    """Liefert alle unterstuetzten Leitfaden-V2.0-/ADMBw-Viewpoints sortiert fuer UI-Auswahl."""
    order = (
        "C1", "C2", "C3", "C8", "Cr",
        "C1-S1", "S1", "S2", "S3", "S4", "S7", "Sr",
        "L1", "L2-L3", "L2", "L3", "L4", "L7", "L8",
        "P1", "P2", "P4", "P7", "P8",
        "R2", "R3", "R7",
        "A1", "A2", "A3", "A6", "A7", "A8", "Ar",
    )
    out: list[dict[str, str]] = []
    for code in order:
        spec = VIEWPOINT_SPECS[code]
        bg, border, fg = PERSPECTIVE_COLORS.get(spec["perspective"], ("#FFD618", "#B89600", "#2E2400"))
        out.append({
            "code": code,
            "title": spec["title"],
            "perspective": spec["perspective"],
            "layout": spec["layout"],
            "color": bg,
            "border": border,
            "text_color": fg,
        })
    return out


def parse_view_request(text: str) -> dict[str, Any]:
    """Interpretiert eine natuerliche deutsche Anfrage wie 'Zeig mir C3 rund um MASC'."""
    raw = str(text or "").strip()
    low = raw.casefold()
    vp = ""
    # 1. Expliziter ADMBw-Viewpoint-Code inkl. Hybrid-Codes (C1-S1, L2-L3, C3, P2, Cr, Sr, Ar)
    m_hyb = re.search(r"\b(C1-S1|L2-L3|L4-P4)\b", raw, re.IGNORECASE)
    if m_hyb:
        vp = m_hyb.group(1).upper()
    if not vp:
        m = re.search(r"\b([ACLPSSRaclpstr](?:r|\d))\b", raw)
        if m:
            cand = m.group(1)
            code = cand[0].upper() + cand[1:].lower()
            if code in VIEWPOINT_SPECS or code[0] in _PERSP_BY_LETTER:
                vp = code
    # 2. Fachbegriffs-Erkennung
    if not vp:
        for code, spec in VIEWPOINT_SPECS.items():
            for kw in spec.get("keywords", ()):
                if kw in low:
                    vp = code
                    break
            if vp:
                break
    if not vp:
        vp = "C3"

    # 3. Optionaler Fokus ("rund um X", "fuer X", "zu X", "fokus X")
    focus = ""
    fm = re.search(
        r"(?:rund\s+um|f(?:ue|ü)r|fokus(?:\s+auf)?|zu|um)\s+[\"„']?([A-Za-z0-9ÄÖÜäöüß._ -]{2,50})",
        raw,
        re.IGNORECASE,
    )
    if fm:
        focus = re.sub(r"\b(mit|ohne|inklusive|inkl\.?|waisen|anzeigen|zeigen)\b.*$", "", fm.group(1), flags=re.I).strip(" .,;:!?\"'")

    include_orphans = True
    if re.search(r"\bohne\s+waisen\b", low):
        include_orphans = False

    return {
        "vp": vp,
        "focus": focus,
        "include_orphans": include_orphans,
        "raw": raw,
    }


def _load_model_graph(source: str | Path | Mapping[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Liest Elemente (inkl. Tags/source_ref) und Beziehungen rein lesend aus .qea, .json oder IR."""
    if isinstance(source, Mapping):
        els = []
        by_key: dict[str, str] = {}
        for idx, e in enumerate(source.get("elements") or (), start=1):
            if not isinstance(e, Mapping):
                continue
            name = str(e.get("name") or "").strip()
            pkg = str(e.get("package") or "").strip()
            stereo = str(e.get("stereotype") or "").strip()
            # Nur abstrakte Stereotyp-Platzhalter (Name == Stereotyp) im Modellelementekatalog ausblenden;
            # echte Projektelemente im Modellelementekatalog (gemaess Leitfaden V2.0!) bleiben voll sichtbar!
            if "Modellelementekatalog" in pkg and stereo and name.casefold() == stereo.casefold():
                continue
            eid = str(e.get("guid") or e.get("id") or f"el-{idx}")
            tags = e.get("tags") or {}
            src_ref = str(e.get("source_ref") or (tags.get("source_ref") if isinstance(tags, Mapping) else "") or "")
            els.append({
                "id": eid,
                "guid": str(e.get("guid") or "").strip(),
                "name": name,
                "stereotype": stereo,
                "ea_type": str(e.get("ea_type") or "Class"),
                "package": pkg,
                "notes": str(e.get("notes") or "").strip(),
                "source_ref": src_ref,
            })
            by_key[eid] = eid
            if e.get("id"):
                by_key[str(e["id"])] = eid
            by_key[f"{pkg}::{name}"] = eid
            by_key.setdefault(name, eid)
        conns = []
        for idx, c in enumerate(source.get("connectors") or (), start=1):
            if not isinstance(c, Mapping):
                continue
            s_raw = str(c.get("source") or "")
            t_raw = str(c.get("target") or "")
            sid = by_key.get(s_raw) or by_key.get(s_raw.split("::")[-1])
            tid = by_key.get(t_raw) or by_key.get(t_raw.split("::")[-1])
            if sid and tid:
                conns.append({
                    "id": str(c.get("guid") or f"cn-{idx}"),
                    "source": sid,
                    "target": tid,
                    "stereotype": str(c.get("stereotype") or c.get("ea_type") or "Dependency").strip(),
                    "name": str(c.get("name") or "").strip(),
                    "notes": str(c.get("notes") or "").strip(),
                })
        return els, conns

    path = Path(source)
    if path.suffix.lower() == ".json":
        return _load_model_graph(json.loads(path.read_text(encoding="utf-8")))

    if path.suffix.lower() == ".qea":
        con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        try:
            pkgs = {r[0]: (str(r[1] or ""), r[2]) for r in con.execute("SELECT Package_ID, Name, Parent_ID FROM t_package")}
            def _pkg_path(pid: int | None) -> str:
                parts: list[str] = []
                seen: set[int] = set()
                cur = pid
                while cur and cur in pkgs and cur not in seen:
                    seen.add(cur)
                    n, par = pkgs[cur]
                    parts.append(n)
                    cur = par
                return "/".join(reversed(parts))

            tags_by_oid: dict[int, dict[str, str]] = defaultdict(dict)
            try:
                for oid, prop, val in con.execute("SELECT Object_ID, Property, Value FROM t_objectproperties"):
                    if oid is not None and prop:
                        tags_by_oid[int(oid)][str(prop)] = str(val or "")
            except sqlite3.Error:
                pass

            els = []
            for oid, otype, name, stereo, pid, note, guid in con.execute(
                "SELECT Object_ID, Object_Type, Name, Stereotype, Package_ID, Note, ea_guid "
                "FROM t_object WHERE Object_Type NOT IN ('Package', 'Note', 'Text', 'Boundary')"
            ):
                pkg_p = _pkg_path(pid)
                clean_name = str(name or "").strip()
                clean_stereo = str(stereo or "").strip()
                # Nur Stereotyp-Definitionen (Name == Stereotyp) im Modellelementekatalog ausblenden;
                # echte Projektelemente im Modellelementekatalog (z. B. MASC nach Leitfaden V2.0!) bleiben erhalten!
                if "Modellelementekatalog" in pkg_p and clean_stereo and clean_name.casefold() == clean_stereo.casefold():
                    continue
                tmap = tags_by_oid.get(int(oid), {})
                els.append({
                    "id": str(oid),
                    "guid": str(guid or ""),
                    "name": str(name or "").strip(),
                    "stereotype": str(stereo or "").strip(),
                    "ea_type": str(otype or "Class"),
                    "package": pkg_p,
                    "notes": str(note or "").strip(),
                    "source_ref": tmap.get("source_ref", ""),
                })
            valid_ids = {e["id"] for e in els}
            conns = []
            for cid, sid, tid, stereo, ctype, cname, notes in con.execute(
                "SELECT Connector_ID, Start_Object_ID, End_Object_ID, Stereotype, Connector_Type, Name, Notes FROM t_connector"
            ):
                s_id, t_id = str(sid), str(tid)
                if s_id in valid_ids and t_id in valid_ids and s_id != t_id:
                    conns.append({
                        "id": str(cid),
                        "source": s_id,
                        "target": t_id,
                        "stereotype": str(stereo or ctype or "Dependency").strip(),
                        "name": str(cname or "").strip(),
                        "notes": str(notes or "").strip(),
                    })
            return els, conns
        finally:
            con.close()

    # Fallback fuer .xmi / .xml ueber vorhandene Reader
    import qea_reader  # lokal, kein Zyklus
    ir = qea_reader.read_any(path) if hasattr(qea_reader, "read_any") else qea_reader.read_qea(path)
    return _load_model_graph(ir)


def _barycenter_sort(
    cols: list[list[dict[str, Any]]],
    edges: list[dict[str, Any]],
) -> None:
    """Reduziert Kantenkreuzungen zwischen benachbarten Spalten per 2-Pass-Barycenter-Sortierung."""
    if len(cols) < 2:
        return
    neighbors: dict[str, list[str]] = defaultdict(list)
    for e in edges:
        neighbors[e["source"]].append(e["target"])
        neighbors[e["target"]].append(e["source"])

    for _ in range(2):
        # Vorwaerts-Pass (links -> rechts)
        for ci in range(1, len(cols)):
            prev_pos = {n["id"]: idx for idx, n in enumerate(cols[ci - 1])}
            cols[ci].sort(
                key=lambda n: (
                    (
                        sum(prev_pos[nb] for nb in neighbors.get(n["id"], ()) if nb in prev_pos)
                        / max(1, sum(1 for nb in neighbors.get(n["id"], ()) if nb in prev_pos))
                    )
                    if any(nb in prev_pos for nb in neighbors.get(n["id"], ()))
                    else 999.0,
                    n["stereotype"],
                    n["name"].casefold(),
                )
            )
        # Rueckwaerts-Pass (rechts -> links)
        for ci in range(len(cols) - 2, -1, -1):
            next_pos = {n["id"]: idx for idx, n in enumerate(cols[ci + 1])}
            cols[ci].sort(
                key=lambda n: (
                    (
                        sum(next_pos[nb] for nb in neighbors.get(n["id"], ()) if nb in next_pos)
                        / max(1, sum(1 for nb in neighbors.get(n["id"], ()) if nb in next_pos))
                    )
                    if any(nb in next_pos for nb in neighbors.get(n["id"], ()))
                    else 999.0,
                    n["stereotype"],
                    n["name"].casefold(),
                )
            )


def _layout_nodes(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    mode: str,
) -> tuple[int, int]:
    """Berechnet saubere, strikt ueberlappungsfreie Koordinaten mit grosszuegigen Konnektor-Korridoren."""
    card_w, card_h = 236, 78
    gap_x, gap_y = 148, 52
    pad_x, pad_y = 48, 92

    if not nodes:
        return 960, 420

    node_by_id = {n["id"]: n for n in nodes}

    if mode in ("flow", "tree"):
        # Topologische Schichtung (Kahn-Algorithmus mit zyklenfestem Fallback)
        adj: dict[str, list[str]] = defaultdict(list)
        indeg: dict[str, int] = {n["id"]: 0 for n in nodes}
        for e in edges:
            s, t = e["source"], e["target"]
            if s in node_by_id and t in node_by_id and s != t:
                adj[s].append(t)
                indeg[t] += 1

        layer: dict[str, int] = {}
        q: deque[str] = deque(sorted(nid for nid, d in indeg.items() if d == 0))
        for nid in q:
            layer[nid] = 0
        while q:
            u = q.popleft()
            for v in sorted(adj.get(u, ())):
                cand = layer[u] + 1
                if cand > layer.get(v, -1) and cand <= 7:
                    layer[v] = cand
                indeg[v] -= 1
                if indeg[v] == 0:
                    q.append(v)
        for n in nodes:
            if n["id"] not in layer:
                layer[n["id"]] = 0

        connected_ids = {e["source"] for e in edges if e["source"] in node_by_id and e["target"] in node_by_id} | {
            e["target"] for e in edges if e["source"] in node_by_id and e["target"] in node_by_id
        }
        conn_layers: dict[int, list[dict[str, Any]]] = defaultdict(list)
        iso_nodes: list[dict[str, Any]] = []
        for n in sorted(nodes, key=lambda x: (layer[x["id"]], x["stereotype"], x["name"].casefold())):
            if n["id"] in connected_ids:
                conn_layers[layer[n["id"]]].append(n)
            else:
                iso_nodes.append(n)

        if mode == "tree":
            # Strikt akkumuliertes cur_y verhindert jegliche Ueberlappung auch bei mehrzeiligen Ebenen
            cur_y = pad_y
            max_row_w = 1040
            tree_gap_x, tree_gap_y = 84, 62
            for lnum in sorted(conn_layers.keys()):
                row_nodes = conn_layers[lnum]
                chunks = [row_nodes[i : i + 4] for i in range(0, len(row_nodes), 4)]
                for chunk in chunks:
                    for col, n in enumerate(chunk):
                        n["x"] = pad_x + col * (card_w + tree_gap_x)
                        n["y"] = cur_y
                        n["w"], n["h"] = card_w, card_h
                        n["_col"], n["_row"] = col, cur_y
                        max_row_w = max(max_row_w, n["x"] + card_w + pad_x + 40)
                    cur_y += card_h + tree_gap_y
                cur_y += 26  # Zusatzabstand zwischen Hierarchie-Ebenen
            if iso_nodes:
                if conn_layers:
                    cur_y += 14
                for idx_i, n in enumerate(iso_nodes):
                    col = idx_i % 4
                    row = idx_i // 4
                    n["x"] = pad_x + col * (card_w + 48)
                    n["y"] = cur_y + row * (card_h + 36)
                    n["w"], n["h"] = card_w, card_h
                    n["_col"], n["_row"] = col, n["y"]
                    max_row_w = max(max_row_w, n["x"] + card_w + pad_x + 40)
                cur_y += ((len(iso_nodes) - 1) // 4 + 1) * (card_h + 36)
            return max(1040, max_row_w), max(460, cur_y + 44)

        # mode == "flow": Spalten links -> rechts mit Barycenter-Sortierung
        ordered_cols = [conn_layers[lnum] for lnum in sorted(conn_layers.keys())]
        _barycenter_sort(ordered_cols, edges)

        max_x, max_y = 1120, 460
        conn_bottom = pad_y
        for col_idx, col_list in enumerate(ordered_cols):
            for row_idx, n in enumerate(col_list):
                n["x"] = pad_x + col_idx * (card_w + gap_x)
                n["y"] = pad_y + row_idx * (card_h + gap_y)
                n["w"], n["h"] = card_w, card_h
                n["_col"], n["_row"] = col_idx, row_idx
                max_x = max(max_x, n["x"] + card_w + pad_x + 48)
                conn_bottom = max(conn_bottom, n["y"] + card_h + 52)
        if iso_nodes:
            iso_start_y = conn_bottom + (24 if ordered_cols else 0)
            iso_cols = 4
            for i_idx, n in enumerate(iso_nodes):
                c = i_idx % iso_cols
                r = i_idx // iso_cols
                n["x"] = pad_x + c * (card_w + 48)
                n["y"] = iso_start_y + r * (card_h + 34)
                n["w"], n["h"] = card_w, card_h
                n["_col"], n["_row"] = c, 100 + r
                max_x = max(max_x, n["x"] + card_w + pad_x + 48)
                max_y = max(max_y, n["y"] + card_h + 56)
        max_y = max(max_y, conn_bottom + 40)
        return max_x, max_y

    # mode == "columns" (nach Stereotyp gruppiert, ebenfalls mit Barycenter-Sortierung)
    by_stereo: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for n in sorted(nodes, key=lambda x: (x["stereotype"], x["name"].casefold())):
        by_stereo[n["stereotype"] or "Sonstige"].append(n)
    ordered_cols = [by_stereo[s] for s in sorted(by_stereo)]
    _barycenter_sort(ordered_cols, edges)
    max_x, max_y = 1040, 480
    col_gap_x, col_gap_y = 136, 50
    for col_idx, col_list in enumerate(ordered_cols):
        for row_idx, n in enumerate(col_list):
            n["x"] = pad_x + col_idx * (card_w + col_gap_x)
            n["y"] = pad_y + row_idx * (card_h + col_gap_y)
            n["w"], n["h"] = card_w, card_h
            n["_col"], n["_row"] = col_idx, row_idx
            max_x = max(max_x, n["x"] + card_w + pad_x + 48)
            max_y = max(max_y, n["y"] + card_h + 56)
    return max_x, max_y


def project_virtual_view(
    source: str | Path | Mapping[str, Any],
    viewpoint: str,
    *,
    focus: str = "",
    include_orphans: bool = True,
    max_nodes: int = 32,
) -> dict[str, Any]:
    """Projiziert eine virtuelle ADMBw-Sicht rein lesend aus der Modell-Datenbasis."""
    raw_code = str(viewpoint or "C3").strip()
    if raw_code.upper() in ("C1-S1", "L2-L3", "L4-P4"):
        code = raw_code.upper()
    elif len(raw_code) >= 2:
        code = raw_code[0].upper() + raw_code[1:].lower()
    else:
        code = raw_code.upper() or "C3"
    spec = VIEWPOINT_SPECS.get(code)
    if spec is None:
        persp = _PERSP_BY_LETTER.get(code[:1].upper(), "Concepts")
        spec = {
            "title": f"{code} ({persp})",
            "perspective": persp,
            "layout": "flow",
            "elements": (),
            "connectors": (),
        }

    all_els, all_conns = _load_model_graph(source)
    el_by_id = {e["id"]: e for e in all_els}

    # Globale Vernetzung (fuer Waisen-Erkennung)
    globally_connected: set[str] = set()
    for c in all_conns:
        globally_connected.add(c["source"])
        globally_connected.add(c["target"])

    allowed_els = set(spec.get("elements") or ())
    core_els = set(spec.get("core_elements") or allowed_els)
    allowed_conns = set(spec.get("connectors") or ())

    # 1. Kandidaten-Elemente fuer den Viewpoint
    if allowed_els:
        core_ids = {e["id"] for e in all_els if e["stereotype"] in core_els}
        if not core_ids:
            core_ids = {e["id"] for e in all_els if e["stereotype"] in allowed_els}
    else:
        target_persp = spec["perspective"]
        core_ids = {e["id"] for e in all_els if perspective_for_stereotype(e["stereotype"]) == target_persp}

    # 2. Relevante Kanten + 1-Hop-Nachbarn aus erlaubten Stereotypen hinzunehmen
    selected_ids: set[str] = set(core_ids)
    for c in all_conns:
        s_in = c["source"] in core_ids
        t_in = c["target"] in core_ids
        if not (s_in or t_in):
            continue
        conn_ok = (not allowed_conns) or (c["stereotype"] in allowed_conns)
        if not conn_ok:
            continue
        other = c["target"] if s_in else c["source"]
        if (not allowed_els) or (el_by_id[other]["stereotype"] in allowed_els):
            selected_ids.add(other)

    # 3. Optionaler Fokus-Filter (z.B. "rund um MASC")
    focus_q = focus.strip().casefold()
    if focus_q:
        seed_ids = {
            e["id"] for e in all_els
            if focus_q in e["name"].casefold() or focus_q in e["stereotype"].casefold()
        }
        if seed_ids:
            neigh: set[str] = set(seed_ids)
            for c in all_conns:
                if c["source"] in seed_ids:
                    neigh.add(c["target"])
                elif c["target"] in seed_ids:
                    neigh.add(c["source"])
            filtered = selected_ids & neigh
            selected_ids = filtered if filtered else neigh

    # 4. Option: Waisen ein-/ausblenden
    if not include_orphans:
        selected_ids = {eid for eid in selected_ids if eid in globally_connected}

    # 5. Auf max_nodes begrenzen (verbundene Kernknoten priorisieren)
    conn_deg: dict[str, int] = defaultdict(int)
    for c in all_conns:
        if c["source"] in selected_ids and c["target"] in selected_ids:
            conn_deg[c["source"]] += 1
            conn_deg[c["target"]] += 1

    ranked = sorted(
        (el_by_id[eid] for eid in selected_ids),
        key=lambda e: (
            0 if e["stereotype"] in core_els else 1,
            -conn_deg.get(e["id"], 0),
            e["stereotype"],
            e["name"].casefold(),
        ),
    )
    truncated = max(0, len(ranked) - max_nodes)
    kept_els = ranked[:max_nodes]
    kept_ids = {e["id"] for e in kept_els}

    kept_edges: list[dict[str, Any]] = []
    seen_edge_keys: set[tuple[str, str, str]] = set()
    for c in all_conns:
        if c["source"] in kept_ids and c["target"] in kept_ids:
            ek = (c["source"], c["target"], c["stereotype"])
            if ek in seen_edge_keys:
                continue
            seen_edge_keys.add(ek)
            kept_edges.append(dict(c))
    in_view_conn: set[str] = set()
    for c in kept_edges:
        in_view_conn.add(c["source"])
        in_view_conn.add(c["target"])

    nodes: list[dict[str, Any]] = []
    for e in kept_els:
        persp = perspective_for_stereotype(e["stereotype"])
        bg_c, bd_c, fg_c = colors_for_element(e["stereotype"], persp)
        nodes.append({
            **e,
            "perspective": persp,
            "color_bg": bg_c,
            "color_border": bd_c,
            "color_text": fg_c,
            "is_orphan": e["id"] not in globally_connected,
            "view_orphan": e["id"] not in in_view_conn,
            "has_source_ref": bool(e.get("source_ref")),
            "has_notes": bool(str(e.get("notes") or "").strip()),
            "degree": conn_deg.get(e["id"], 0),
        })

    width, height = _layout_nodes(nodes, kept_edges, spec["layout"])
    orphan_cnt = sum(1 for n in nodes if n["is_orphan"])
    view_orphan_cnt = sum(1 for n in nodes if n["view_orphan"])
    no_ref_cnt = sum(1 for n in nodes if not n["has_source_ref"])
    no_notes_cnt = sum(1 for n in nodes if not n["has_notes"] and not str(n["stereotype"]).endswith("Role"))

    hints: list[str] = []
    if not nodes:
        hints.append(f"Keine passenden Elemente fuer Viewpoint {code} in der Datenbasis gefunden.")
    if orphan_cnt:
        hints.append(f"{orphan_cnt} globale Waise(n) ohne jede Beziehung im Modell (gestrichelt rot markiert).")
    if no_notes_cnt:
        hints.append(f"Leitfaden VÜ-MK01: {no_notes_cnt} Element(e) ohne Beschreibung im Notes-Feld.")
    if view_orphan_cnt > orphan_cnt:
        hints.append(f"{view_orphan_cnt - orphan_cnt} Element(e) ohne direkte Verbindung innerhalb dieser Sicht {code}.")
    if truncated:
        hints.append(f"Ansicht auf {max_nodes} wichtigste Elemente begrenzt ({truncated} weitere ueber Fokus-Filter erreichbar).")

    return {
        "viewpoint": code,
        "title": spec["title"],
        "perspective": spec["perspective"],
        "layout": spec["layout"],
        "focus": focus,
        "width": width,
        "height": height,
        "stats": {
            "nodes": len(nodes),
            "edges": len(kept_edges),
            "orphans": orphan_cnt,
            "view_orphans": view_orphan_cnt,
            "missing_source_ref": no_ref_cnt,
            "missing_notes": no_notes_cnt,
            "truncated": truncated,
            "total_model_elements": len(all_els),
        },
        "nodes": nodes,
        "edges": kept_edges,
        "hints": hints,
    }


def _rects_overlap(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return not (a[2] < b[0] or a[0] > b[2] or a[3] < b[1] or a[1] > b[3])


def _ortho_path(pts: list[tuple[float, float]], radius: float = 8.0) -> str:
    """Erzeugt einen sauberen orthogonalen SVG-Pfad mit sanft abgerundeten Ecken."""
    clean: list[tuple[float, float]] = [pts[0]]
    for pt in pts[1:]:
        if abs(pt[0] - clean[-1][0]) > 0.5 or abs(pt[1] - clean[-1][1]) > 0.5:
            clean.append(pt)
    if len(clean) <= 2:
        p0, p1 = clean[0], clean[-1]
        return f"M {p0[0]:.1f} {p0[1]:.1f} L {p1[0]:.1f} {p1[1]:.1f}"
    cmds = [f"M {clean[0][0]:.1f} {clean[0][1]:.1f}"]
    for idx in range(1, len(clean) - 1):
        p_prev, p_cur, p_next = clean[idx - 1], clean[idx], clean[idx + 1]
        v1x, v1y = p_cur[0] - p_prev[0], p_cur[1] - p_prev[1]
        v2x, v2y = p_next[0] - p_cur[0], p_next[1] - p_cur[1]
        l1 = (v1x * v1x + v1y * v1y) ** 0.5
        l2 = (v2x * v2x + v2y * v2y) ** 0.5
        if l1 < 1.0 or l2 < 1.0:
            cmds.append(f"L {p_cur[0]:.1f} {p_cur[1]:.1f}")
            continue
        r = min(radius, l1 * 0.45, l2 * 0.45)
        ax, ay = p_cur[0] - (v1x / l1) * r, p_cur[1] - (v1y / l1) * r
        bx, by = p_cur[0] + (v2x / l2) * r, p_cur[1] + (v2y / l2) * r
        cmds.append(f"L {ax:.1f} {ay:.1f} Q {p_cur[0]:.1f} {p_cur[1]:.1f} {bx:.1f} {by:.1f}")
    cmds.append(f"L {clean[-1][0]:.1f} {clean[-1][1]:.1f}")
    return " ".join(cmds)


def render_virtual_view_svg(view: Mapping[str, Any]) -> str:
    """Erzeugt ein druck- und browserfaehiges SVG der virtuellen ADMBw-Sicht in offiziellen MDG-/Leitfaden-Farben."""
    w = int(view.get("width") or 980)
    h = int(view.get("height") or 480)
    nodes = list(view.get("nodes") or ())
    edges = list(view.get("edges") or ())
    node_map = {n["id"]: n for n in nodes}
    vp = html.escape(str(view.get("viewpoint") or ""))
    title = html.escape(str(view.get("title") or ""))
    st = view.get("stats") or {}
    vp_bg, vp_bd, vp_fg = PERSPECTIVE_COLORS.get(
        str(view.get("perspective") or ""), ("#FFD618", "#B89600", "#2E2400")
    )
    badge_w = 72 if len(str(view.get("viewpoint") or "")) > 3 else 56

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        'style="font-family:Segoe UI,system-ui,sans-serif;background:#ffffff">',
        "<defs>"
        '<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">'
        '<path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#475569"/></marker>'
        '<marker id="arrow-muted" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">'
        '<path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#94a3b8"/></marker>'
        '<filter id="sh" x="-5%" y="-5%" width="110%" height="115%">'
        '<feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-color="#0f172a" flood-opacity="0.12"/></filter>'
        "</defs>",
        # Kopfleiste mit offizieller ADMBw-Perspektivfarbe am Viewpoint-Badge
        f'<rect x="0" y="0" width="{w}" height="54" fill="#1e293b"/>',
        f'<rect x="16" y="12" width="{badge_w}" height="30" rx="5" fill="{vp_bg}" stroke="{vp_bd}" stroke-width="1.5"/>',
        f'<text x="{16 + badge_w // 2}" y="32" text-anchor="middle" fill="{vp_fg}" font-size="13.5" font-weight="800">{vp}</text>',
        f'<text x="{28 + badge_w}" y="28" fill="#f8fafc" font-size="15" font-weight="700">{title}</text>',
        f'<text x="{28 + badge_w}" y="45" fill="#cbd5e1" font-size="11">ADMBw-Farbschema (Leitfaden · rein lesend) · '
        f'{st.get("nodes", 0)} Elemente · {st.get("edges", 0)} Beziehungen · {st.get("orphans", 0)} Waisen · {st.get("missing_notes", 0)} ohne Notes (VÜ-MK01)</text>',
    ]

    # --- Sauberes, ueberlappungsarmes Konnektor-Routing mit verteilten Ports & Gassen ---
    valid_edges = [e for e in edges if e["source"] in node_map and e["target"] in node_map]
    # Spalten-X-Koordinaten fuer praezise Erkennung von Nachbar- vs. Fernkanten
    distinct_xs = sorted({round(n["x"]) for n in nodes})
    x_to_col = {xv: idx for idx, xv in enumerate(distinct_xs)}

    # Ports pro Knoten-Kante verteilen (sortiert nach Gegenpartner-Koordinate gegen Kreuzungen)
    out_ports: dict[tuple[str, str], list[int]] = defaultdict(list)
    in_ports: dict[tuple[str, str], list[int]] = defaultdict(list)
    edge_kind: list[str] = []
    gutter_groups: dict[int, list[int]] = defaultdict(list)
    same_col_groups: dict[int, list[int]] = defaultdict(list)
    skip_groups: dict[int, list[int]] = defaultdict(list)

    for idx, e in enumerate(valid_edges):
        src, tgt = node_map[e["source"]], node_map[e["target"]]
        sc = x_to_col.get(round(src["x"]), 0)
        tc = x_to_col.get(round(tgt["x"]), 0)
        if sc == tc:
            # Pruefen, ob Ziel direkt unter/ueber Quelle liegt (ohne Zwischenbox)
            y_lo, y_hi = min(src["y"], tgt["y"]), max(src["y"], tgt["y"])
            blocked = any(
                n["id"] not in (src["id"], tgt["id"])
                and abs(n["x"] - src["x"]) < 24
                and y_lo < n["y"] < y_hi
                for n in nodes
            )
            if not blocked and tgt["y"] > src["y"]:
                edge_kind.append("v_direct")
                out_ports[(src["id"], "bottom")].append(idx)
                in_ports[(tgt["id"], "top")].append(idx)
            else:
                edge_kind.append("same_col_loop")
                out_ports[(src["id"], "right")].append(idx)
                in_ports[(tgt["id"], "right")].append(idx)
                same_col_groups[sc].append(idx)
        elif tc == sc + 1:
            edge_kind.append("adj_fwd")
            out_ports[(src["id"], "right")].append(idx)
            in_ports[(tgt["id"], "left")].append(idx)
            gutter_groups[sc].append(idx)
        else:
            edge_kind.append("long_span")
            out_ports[(src["id"], "right" if tc > sc else "left")].append(idx)
            in_ports[(tgt["id"], "left" if tc > sc else "right")].append(idx)
            band = round(min(src["y"], tgt["y"]) / 110)
            skip_groups[band].append(idx)

    # Ports sortieren, damit Leitungen am Rand nicht sofort ueberkreuzen
    out_pos: dict[int, tuple[float, float]] = {}
    in_pos: dict[int, tuple[float, float]] = {}
    for (nid, side), idxs in out_ports.items():
        n = node_map[nid]
        if side in ("right", "left"):
            idxs.sort(key=lambda i: node_map[valid_edges[i]["target"]]["y"])
            x_pt = n["x"] + n["w"] if side == "right" else n["x"]
            for rank, i in enumerate(idxs):
                frac = 0.5 if len(idxs) == 1 else (0.20 + 0.60 * rank / (len(idxs) - 1))
                out_pos[i] = (x_pt, n["y"] + n["h"] * frac)
        else:
            idxs.sort(key=lambda i: node_map[valid_edges[i]["target"]]["x"])
            for rank, i in enumerate(idxs):
                frac = 0.5 if len(idxs) == 1 else (0.30 + 0.40 * rank / (len(idxs) - 1))
                out_pos[i] = (n["x"] + n["w"] * frac, n["y"] + n["h"])

    for (nid, side), idxs in in_ports.items():
        n = node_map[nid]
        if side in ("right", "left"):
            idxs.sort(key=lambda i: node_map[valid_edges[i]["source"]]["y"])
            x_pt = n["x"] + n["w"] if side == "right" else n["x"]
            for rank, i in enumerate(idxs):
                frac = 0.5 if len(idxs) == 1 else (0.20 + 0.60 * rank / (len(idxs) - 1))
                in_pos[i] = (x_pt, n["y"] + n["h"] * frac)
        else:
            idxs.sort(key=lambda i: node_map[valid_edges[i]["source"]]["x"])
            for rank, i in enumerate(idxs):
                frac = 0.5 if len(idxs) == 1 else (0.30 + 0.40 * rank / (len(idxs) - 1))
                in_pos[i] = (n["x"] + n["w"] * frac, n["y"])

    # Feste Gassen-X pro Nachbarspalten-Korridor
    gutter_lane_x: dict[int, float] = {}
    for sc, idxs in gutter_groups.items():
        idxs.sort(key=lambda i: (out_pos[i][1] + in_pos[i][1]) * 0.5)
        x_left = distinct_xs[sc] + 236 + 22
        x_right = (distinct_xs[sc + 1] - 22) if (sc + 1 < len(distinct_xs)) else (x_left + 80)
        span = max(12.0, x_right - x_left)
        for rank, i in enumerate(idxs):
            gutter_lane_x[i] = x_left + (span * (rank + 1) / (len(idxs) + 1))

    same_col_lane_x: dict[int, float] = {}
    for sc, idxs in same_col_groups.items():
        base_x = distinct_xs[sc] + 236 + 14
        for rank, i in enumerate(idxs):
            same_col_lane_x[i] = base_x + min(rank, 6) * 8.5

    skip_lane_offset: dict[int, float] = {}
    for _band, idxs in skip_groups.items():
        for rank, i in enumerate(idxs):
            skip_lane_offset[i] = -18.0 - (rank % 4) * 7.5

    # Hindernis-Rechtecke (alle Knoten mit Randabstand) fuer kollisionsfreie Labels
    node_boxes = [(n["x"] - 6.0, n["y"] - 6.0, n["x"] + n["w"] + 6.0, n["y"] + n["h"] + 6.0) for n in nodes]
    placed_labels: list[tuple[float, float, float, float]] = []
    label_svg_parts: list[str] = []

    # 1) Erst Fern-/Rueckkanten (dezenter Hintergrund), 2) dann direkte Hauptkanten
    draw_order = [i for i, k in enumerate(edge_kind) if k == "long_span"] + [
        i for i, k in enumerate(edge_kind) if k != "long_span"
    ]
    for idx in draw_order:
        e = valid_edges[idx]
        src, tgt = node_map[e["source"]], node_map[e["target"]]
        kind = edge_kind[idx]
        sx, sy = out_pos[idx]
        tx, ty = in_pos[idx]
        lbl_raw = f"«{e.get('stereotype', '')}»"
        lbl = html.escape(lbl_raw)
        tip = html.escape(f"{src['name']} —{lbl_raw}→ {tgt['name']}")

        if kind == "v_direct":
            pts = [(sx, sy), (sx, (sy + ty) / 2), (tx, (sy + ty) / 2), (tx, ty)]
            lx, ly = (sx + tx) / 2, (sy + ty) / 2
            stroke_c, dash_a, mk, sw = "#475569", "", "url(#arrow)", "1.5"
        elif kind == "adj_fwd":
            lane_x = gutter_lane_x[idx]
            if abs(sy - ty) < 4:
                pts = [(sx, sy), (tx, ty)]
                lx, ly = (sx + tx) / 2, sy - 9
            else:
                pts = [(sx, sy), (lane_x, sy), (lane_x, ty), (tx, ty)]
                lx, ly = lane_x, (sy + ty) / 2
            stroke_c, dash_a, mk, sw = "#475569", "", "url(#arrow)", "1.5"
        elif kind == "same_col_loop":
            lane_x = same_col_lane_x[idx]
            pts = [(sx, sy), (lane_x, sy), (lane_x, ty), (tx, ty)]
            lx, ly = lane_x + 4, (sy + ty) / 2
            stroke_c, dash_a, mk, sw = "#64748b", "", "url(#arrow)", "1.35"
        else:
            # Fern- oder Rueckkante sauber ueber den naechsten horizontalen Zeilenkorridor fuehren
            corridor_y = min(src["y"], tgt["y"]) + skip_lane_offset.get(idx, -20.0)
            if corridor_y < 64:
                corridor_y = max(src["y"] + src["h"], tgt["y"] + tgt["h"]) + 18.0
            dx_out = 16.0 if tx >= sx else -16.0
            dx_in = -16.0 if tx >= sx else 16.0
            pts = [(sx, sy), (sx + dx_out, sy), (sx + dx_out, corridor_y), (tx + dx_in, corridor_y), (tx + dx_in, ty), (tx, ty)]
            lx, ly = (sx + tx) / 2, corridor_y
            stroke_c, dash_a, mk, sw = "#94a3b8", ' stroke-dasharray="5,3"', "url(#arrow-muted)", "1.25"

        d_str = _ortho_path(pts, radius=8.0)
        parts.append(
            f'<path class="vv-edge" data-idx="{idx}" data-src="{html.escape(e["source"])}" data-tgt="{html.escape(e["target"])}" '
            f'd="{d_str}" fill="none" stroke="{stroke_c}" stroke-width="{sw}"{dash_a} '
            f'marker-end="{mk}" opacity="0.92"><title>{tip}</title></path>'
        )

        # Label nur platzieren, wenn es keine Box und kein anderes Label ueberlappt (max. 24 Zeichen)
        if kind != "long_span" and e.get("stereotype"):
            short_lbl = lbl_raw if len(lbl_raw) <= 24 else (lbl_raw[:22] + "…»")
            lw = len(short_lbl) * 5.6 + 10.0
            lh = 15.0
            cand = (lx - lw / 2, ly - lh / 2, lx + lw / 2, ly + lh / 2)
            if not any(_rects_overlap(cand, nb) for nb in node_boxes) and not any(
                _rects_overlap(cand, pl) for pl in placed_labels
            ):
                placed_labels.append(cand)
                label_svg_parts.append(
                    f'<g class="vv-elbl" data-idx="{idx}" data-src="{html.escape(e["source"])}" data-tgt="{html.escape(e["target"])}" '
                    f'transform="translate({lx:.1f},{ly:.1f})" style="pointer-events:none">'
                    f'<rect x="{-lw / 2:.1f}" y="{-lh / 2:.1f}" width="{lw:.1f}" height="{lh:.1f}" rx="3" '
                    'fill="#ffffff" fill-opacity="0.94" stroke="#e2e8f0" stroke-width="0.8"/>'
                    f'<text x="0" y="3.2" text-anchor="middle" fill="#334155" '
                    f'font-size="9.5" font-weight="600">{html.escape(short_lbl)}</text></g>'
                )

    parts.extend(label_svg_parts)

    # Knoten in exakten ADMBw-/Model-Wizard-Farben (frei verschiebbar per Drag & Drop)
    for n in nodes:
        bg, border, accent = colors_for_element(n.get("stereotype", ""), n.get("perspective"))
        dash = ' stroke-dasharray="6,3"' if n.get("is_orphan") else ""
        stroke_col = "#b91c1c" if n.get("is_orphan") else border
        stroke_w = "2.4" if n.get("is_orphan") else "1.8"
        x, y, nw, nh = n["x"], n["y"], n["w"], n["h"]
        stereo = html.escape(f"«{n.get('stereotype') or n.get('ea_type')}»")
        raw_name = str(n.get("name") or "")
        short_name = html.escape(raw_name if len(raw_name) <= 30 else raw_name[:29] + "…")
        ref_txt = html.escape(n.get("source_ref") or "ohne Beleg")
        qs_flags = []
        if n.get("is_orphan"):
            qs_flags.append("WAISE")
        if not n.get("has_notes") and not str(n.get("stereotype") or "").endswith("Role"):
            qs_flags.append("ohne Notes")
        qs_txt = (" · " + " · ".join(qs_flags)) if qs_flags else ""
        title_col = "#ffffff" if bg.upper() == "#9370DB" else "#111827"
        sub_col = "#f1f5f9" if bg.upper() == "#9370DB" else "#1f2937"
        parts.append(
            f'<g class="vv-node" data-id="{html.escape(n["id"])}" data-x="{x}" data-y="{y}" data-w="{nw}" data-h="{nh}" '
            f'transform="translate({x},{y})" style="cursor:grab;user-select:none">'
            f'<title>{html.escape(raw_name)} ({stereo}) — Ziehen: Verschieben · Klick: Details</title>'
            f'<rect x="0" y="0" width="{nw}" height="{nh}" rx="4" fill="{bg}" '
            f'stroke="{stroke_col}" stroke-width="{stroke_w}"{dash} filter="url(#sh)"/>'
            f'<text x="10" y="18" fill="{accent}" font-size="10.5" font-weight="700" style="pointer-events:none">{stereo}{html.escape(qs_txt)}</text>'
            f'<text x="10" y="41" fill="{title_col}" font-size="13" font-weight="700" style="pointer-events:none">{short_name}</text>'
            f'<text x="10" y="64" fill="{sub_col}" font-size="10" opacity="0.82" style="pointer-events:none">Beleg: {ref_txt}</text>'
            "</g>"
        )

    if not nodes:
        parts.append(
            f'<text x="{w // 2}" y="{h // 2}" text-anchor="middle" fill="#64748b" font-size="15">'
            f'Keine passenden Elemente fuer Sicht {vp} im Modell vorhanden.</text>'
        )
    parts.append("</svg>")
    return "\n".join(parts)


def render_virtual_view_html(view: Mapping[str, Any]) -> str:
    """Interaktive, selbsttragende HTML-Ansicht einer virtuellen ADMBw-Sicht (inkl. Drag & Drop zum Entzerren)."""
    svg = render_virtual_view_svg(view)
    data_json = json.dumps(view, ensure_ascii=False).replace("</", "<\\/")
    title = html.escape(f"{view.get('viewpoint', '')} — {view.get('title', '')}")
    return f"""<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>{title}</title>
<style>
body{{margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:flex;flex-direction:column;height:100vh}}
.bar{{display:flex;align-items:center;justify-content:space-between;padding:6px 12px;background:#f1f5f9;border-bottom:1px solid #cbd5e1;font-size:12px;color:#475569}}
.bar button{{padding:4px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#0f172a;font-size:12px;font-weight:600;cursor:pointer}}
.bar button:hover{{background:#e2e8f0}}
.wrap{{display:flex;flex:1;overflow:hidden}}
.canvas{{flex:1;overflow:auto;padding:12px}}
.side{{width:320px;border-left:1px solid #cbd5e1;background:#fff;padding:14px;overflow:auto;font-size:13px}}
.badge{{display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600;background:#e2e8f0;margin-right:4px}}
.warn{{background:#fef3c7;color:#92400e}}
</style></head><body>
<div class="bar">
  <span>Elemente per <b>Ziehen</b> frei verschieben zum Entzerren · <b>Klick</b> öffnet Details rechts</span>
  <button type="button" id="vv-reset">↺ Layout zurücksetzen</button>
</div>
<div class="wrap">
  <div class="canvas" id="canvas">{svg}</div>
  <aside class="side" id="side"><h3>Element-Details</h3><p style="color:#64748b">Klicke auf ein Element in der Sicht, um Stereotyp, Paket, Notiz, Beziehungen und Quellbeleg (<code>source_ref</code>) zu pruefen.</p></aside>
</div>
<script>
const V = {data_json};
const byId = Object.fromEntries((V.nodes||[]).map(n => [n.id, n]));
const initSvgMarkup = document.getElementById('canvas').innerHTML;

function showDetails(id) {{
  const n = byId[id]; if (!n) return;
  const rels = (V.edges||[]).filter(e => e.source === n.id || e.target === n.id).map(e => {{
    const s = byId[e.source]?.name || e.source, t = byId[e.target]?.name || e.target;
    return `<li><b>${{s}}</b> —«${{e.stereotype}}»→ <b>${{t}}</b></li>`;
  }}).join('') || '<li><i>Keine Kanten in dieser Sicht</i></li>';
  document.getElementById('side').innerHTML =
    `<h3 style="margin-top:0">${{n.name}}</h3>` +
    `<div><span class="badge">«${{n.stereotype || n.ea_type}}»</span>` +
    (n.is_orphan ? `<span class="badge warn">Waise</span>` : '') + `</div>` +
    `<p><b>Perspektive:</b> ${{n.perspective}}<br><b>Paket:</b> <code>${{n.package || '-'}}</code><br>` +
    `<b>Quellbeleg:</b> <code>${{n.source_ref || 'ohne Beleg'}}</code></p>` +
    `<p><b>Notiz:</b><br>${{(n.notes || '—').replace(/</g,'&lt;')}}</p>` +
    `<h4>Beziehungen in Sicht ${{V.viewpoint}}</h4><ul style="padding-left:18px">${{rels}}</ul>`;
}}

function orthoPath(pts, r0 = 8) {{
  const clean = [pts[0]];
  for (let i = 1; i < pts.length; i++) {{
    if (Math.abs(pts[i][0] - clean[clean.length - 1][0]) > 0.5 || Math.abs(pts[i][1] - clean[clean.length - 1][1]) > 0.5) clean.push(pts[i]);
  }}
  if (clean.length <= 2) return `M ${{clean[0][0].toFixed(1)}} ${{clean[0][1].toFixed(1)}} L ${{clean[clean.length-1][0].toFixed(1)}} ${{clean[clean.length-1][1].toFixed(1)}}`;
  const d = [`M ${{clean[0][0].toFixed(1)}} ${{clean[0][1].toFixed(1)}}`];
  for (let i = 1; i < clean.length - 1; i++) {{
    const p0 = clean[i - 1], p1 = clean[i], p2 = clean[i + 1];
    const v1x = p1[0] - p0[0], v1y = p1[1] - p0[1], v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1 || l2 < 1) {{ d.push(`L ${{p1[0].toFixed(1)}} ${{p1[1].toFixed(1)}}`); continue; }}
    const r = Math.min(r0, l1 * 0.45, l2 * 0.45);
    const ax = p1[0] - (v1x / l1) * r, ay = p1[1] - (v1y / l1) * r;
    const bx = p1[0] + (v2x / l2) * r, by = p1[1] + (v2y / l2) * r;
    d.push(`L ${{ax.toFixed(1)}} ${{ay.toFixed(1)}} Q ${{p1[0].toFixed(1)}} ${{p1[1].toFixed(1)}} ${{bx.toFixed(1)}} ${{by.toFixed(1)}}`);
  }}
  d.push(`L ${{clean[clean.length-1][0].toFixed(1)}} ${{clean[clean.length-1][1].toFixed(1)}}`);
  return d.join(' ');
}}

function bindDrag() {{
  const svg = document.querySelector('#canvas svg');
  if (!svg) return;
  const state = {{}};
  svg.querySelectorAll('g.vv-node').forEach(g => {{
    state[g.dataset.id] = {{
      el: g,
      x: parseFloat(g.dataset.x) || 0,
      y: parseFloat(g.dataset.y) || 0,
      w: parseFloat(g.dataset.w) || 236,
      h: parseFloat(g.dataset.h) || 78,
    }};
  }});
  const edges = Array.from(svg.querySelectorAll('path.vv-edge'));
  const lblByIdx = Object.fromEntries(Array.from(svg.querySelectorAll('g.vv-elbl')).map(g => [g.dataset.idx, g]));

  function reroute(nid) {{
    for (const p of edges) {{
      if (p.dataset.src !== nid && p.dataset.tgt !== nid) continue;
      const a = state[p.dataset.src], b = state[p.dataset.tgt];
      if (!a || !b) continue;
      const dxC = (b.x + b.w / 2) - (a.x + a.w / 2), dyC = (b.y + b.h / 2) - (a.y + a.h / 2);
      let sx, sy, tx, ty, pts, lx, ly;
      if (Math.abs(dxC) >= Math.abs(dyC) * 0.75) {{
        if (dxC >= 0) {{ sx = a.x + a.w; sy = a.y + a.h / 2; tx = b.x; ty = b.y + b.h / 2; }}
        else {{ sx = a.x; sy = a.y + a.h / 2; tx = b.x + b.w; ty = b.y + b.h / 2; }}
        const mx = (sx + tx) / 2;
        pts = Math.abs(sy - ty) < 4 ? [[sx, sy], [tx, ty]] : [[sx, sy], [mx, sy], [mx, ty], [tx, ty]];
        lx = mx; ly = (sy + ty) / 2;
      }} else {{
        if (dyC >= 0) {{ sx = a.x + a.w / 2; sy = a.y + a.h; tx = b.x + b.w / 2; ty = b.y; }}
        else {{ sx = a.x + a.w / 2; sy = a.y; tx = b.x + b.w / 2; ty = b.y + b.h; }}
        const my = (sy + ty) / 2;
        pts = Math.abs(sx - tx) < 4 ? [[sx, sy], [tx, ty]] : [[sx, sy], [sx, my], [tx, my], [tx, ty]];
        lx = (sx + tx) / 2; ly = my;
      }}
      p.setAttribute('d', orthoPath(pts, 8));
      const lbl = lblByIdx[p.dataset.idx];
      if (lbl) lbl.setAttribute('transform', `translate(${{lx.toFixed(1)}},${{ly.toFixed(1)}})`);
    }}
  }}

  function svgPt(ev) {{
    const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    const ctm = svg.getScreenCTM();
    return ctm ? pt.matrixTransform(ctm.inverse()) : {{ x: ev.clientX, y: ev.clientY }};
  }}

  let active = null;
  svg.addEventListener('pointerdown', ev => {{
    const g = ev.target.closest('g.vv-node');
    if (!g) return;
    ev.preventDefault();
    const st = state[g.dataset.id]; if (!st) return;
    const p0 = svgPt(ev);
    active = {{ id: g.dataset.id, st, sx: p0.x, sy: p0.y, ox: st.x, oy: st.y, moved: false }};
    g.style.cursor = 'grabbing';
    svg.appendChild(g);
    try {{ svg.setPointerCapture(ev.pointerId); }} catch (_) {{}}
  }});
  svg.addEventListener('pointermove', ev => {{
    if (!active) return;
    const p1 = svgPt(ev);
    const dx = p1.x - active.sx, dy = p1.y - active.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) active.moved = true;
    const nx = Math.max(8, active.ox + dx), ny = Math.max(60, active.oy + dy);
    active.st.x = nx; active.st.y = ny;
    active.st.el.setAttribute('transform', `translate(${{nx.toFixed(1)}},${{ny.toFixed(1)}})`);
    active.st.el.dataset.x = nx.toFixed(1);
    active.st.el.dataset.y = ny.toFixed(1);
    reroute(active.id);
  }});
  const endDrag = ev => {{
    if (!active) return;
    const cur = active; active = null;
    cur.st.el.style.cursor = 'grab';
    try {{ if (ev && ev.pointerId != null) svg.releasePointerCapture(ev.pointerId); }} catch (_) {{}}
    if (!cur.moved) showDetails(cur.id);
  }};
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
}}

bindDrag();
document.getElementById('vv-reset').addEventListener('click', () => {{
  document.getElementById('canvas').innerHTML = initSvgMarkup;
  bindDrag();
}});
</script></body></html>"""
