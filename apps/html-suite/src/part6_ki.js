/* =====================================================================
   EAM AI Suite KI — part6_ki.js
   KI-Architekt: multimodaler Input (Text, docx/pdf, Bilder, optional Audio)
   -> ADMBw/NAFv4-konformes Modell -> .qea-Erzeugung (sql.js) + In-App-Analyse
   ===================================================================== */
(function () {
  'use strict';

  /* ---------- Canonical ADMBw/NAFv4-Zuordnung Stereotyp -> EA Object_Type
     (aus der Musterarchitektur MASC gelernt; Quelle der Wahrheit fuer Konformitaet) */
  var STEOTYPE_TO_TYPE = {
    ServiceSpecification: 'Class', FunctionalRequirement: 'Requirement', NonfunctionalRequirement: 'Requirement',
    BWRequirement: 'Requirement', Capability: 'Class', CapabilityConfiguration: 'Class', System: 'Class',
    Software: 'Class', Organization: 'Class', Person: 'Class', Post: 'Class',
    ActualOrganization: 'Object', ActualPerson: 'Object', ActualPost: 'Object', ActualResource: 'Object',
    ActualProject: 'Object', ActualProjectMilestone: 'Object', Project: 'Class', ProjectMilestone: 'Class',
    OperationalActivity: 'Activity', StandardOperationalActivity: 'Activity', BusinessProcess: 'Activity',
    FunctionAction: 'Action', OperationalRole: 'Part', ResourceRole: 'Part', Measurement: 'Part',
    InformationElement: 'Class', DataElement: 'Class', ResourceArtifact: 'Class', FulfilmentCriterion: 'Class',
    FitCriterion: 'Class', MeasurementType: 'Class', Standard: 'Class', DocumentReference: 'Class',
    ResourcePort: 'Port', ServicePort: 'Port', OperationalPort: 'Port',
    Location: 'Object', ActualLocation: 'Object', Environment: 'Object', ActualEnvironment: 'Object',
    OperationalConstraint: 'Class', ResourceConstraint: 'Class', StrategicConstraint: 'Class', ServicePolicy: 'Class',
    OperationalStateDescription: 'Class', ResourceStateDescription: 'Class', StateDescription: 'Class',
    ServiceFunction: 'Class', ServiceInterface: 'Class', ServiceMethod: 'Class', ServiceParameter: 'Class',
    OperationalInterface: 'Class', OperationalConnector: 'Class', ServiceConnector: 'Class', ResourceInterface: 'Class',
    OperationalExchange: 'Class', ResourceExchange: 'Class', ServiceMessage: 'Class', OperationalMessage: 'Class',
    OperationalExchangeItem: 'Class', ResourceExchangeItem: 'Class', OperationalPerformer: 'Class', ResourcePerformer: 'Class',
    Node: 'Node', PhysicalResource: 'Class', NaturalResource: 'Class', OrganizationalResource: 'Class',
    ArchitecturalDescription: 'Package', EnterpriseVision: 'Class', EnterpriseGoal: 'Class', EnduringTask: 'Class',
    ActualEnduringTask: 'Object', CapabilityDependency: 'Class', Protocol: 'Class', Protocolstack: 'Class',
    RequirementCategory: 'Class', RequirementCatalogue: 'Class', Reference: 'Class', PropertySet: 'Class',
    MeasurableElement: 'Class', OperationalAgent: 'Class', ProblemDomain: 'Class', HighLevelOperationalConcept: 'Class',
    Concern: 'Class', Viewpoint: 'Class', View: 'Class', Stakeholder: 'Class', Classification: 'Class'
  };

  /* Beziehungs-Stereotypen -> EA Connector_Type (NAF/ADMBw-Metamodell) */
  var REL_TO_CONNECTOR = {
    CapabilityGeneralization: 'Generalization', ServiceGeneralization: 'Generalization',
    Satisfy: 'Dependency', Implements: 'Abstraction', RealiseRequirement: 'Realization',
    Exhibits: 'Dependency', CapabilityForTask: 'Dependency', MapsToCapability: 'Dependency',
    OwnsMeasurement: 'Dependency', JustifiedBy: 'Dependency', ServiceDependency: 'Dependency',
    ServiceExchange: 'InformationFlow', ServiceConnector: 'Connector', ProvidesServiceFunction: 'Dependency',
    Provides: 'Dependency', Consumes: 'Dependency', ConsumedBy: 'Dependency',
    ActivitySupportsService: 'Realization', IsCapableToPerform: 'Dependency',
    IsResponsibleFor: 'Dependency', IsAccountableFor: 'Dependency',
    OperationalExchange: 'InformationFlow', ResourceExchange: 'InformationFlow',
    ServiceProvision: 'Dependency', ResourceDependency: 'Dependency', ResourceToServiceDependency: 'Dependency',
    HostedOn: 'Dependency', Responsible: 'Dependency', RequiredResource: 'Dependency',
    NeedsResource: 'Dependency', NeedsService: 'Dependency', Classified: 'Dependency',
    DataElementStoredIn: 'Dependency', DerivedFrom: 'Dependency', ToBeRealizedBy: 'Dependency',
    Requires: 'Dependency', Refines: 'Dependency', Replaces: 'Dependency',
    ConflictsWith: 'Dependency', StemsFrom: 'Dependency', IsDuplicateOf: 'Dependency',
    ArchitectureForProject: 'Dependency', DescribedBy: 'Dependency', Expresses: 'Dependency',
    CompliesViewpoint: 'Dependency', ConcernForView: 'Dependency', ViewpointToStakeholder: 'Dependency',
    LocationHolder: 'Dependency', PhysicalLocation: 'Dependency', RequiredEnvironment: 'Dependency',
    AchievedEffect: 'Dependency', DesiredEffect: 'Dependency', ProjectSequence: 'Dependency',
    MilestoneDependency: 'Dependency', OwnedMilestone: 'Dependency', Evaluates: 'Realization',
    SuccessorOf: 'Dependency', VersionReleased: 'Dependency', VersionWithdrawn: 'Dependency',
    RealizesRecommendation: 'Realization',
    FunctionControlFlow: 'ControlFlow', FunctionObjectFlow: 'ObjectFlow',
    OperationalControlFlow: 'ControlFlow', OperationalMessageFlow: 'ControlFlow', OperationalObjectFlow: 'ObjectFlow',
    Generalization: 'Generalization', Aggregation: 'Aggregation', Composition: 'Composite',
    Association: 'Association', Dependency: 'Dependency', Realization: 'Realization',
    Abstraction: 'Abstraction', InformationFlow: 'InformationFlow'
  };

  var S = { template: null, templateName: null, templateInv: '', templateInfo: null, model: null, bytes: null, modelName: null, busy: false, mdg: null, chat: [] };

  /* ---------- MDG-Regelbasis (ersetzt hartkodierte ADMBW_DATA) ---------- */
  function loadMdg(buffer, name) {
    // XML parsen -> gleiche Struktur wie tools/mdg_parser.py (admbw_rules.json)
    // Encoding aus der XML-Deklaration lesen (die offizielle MDG ist windows-1252).
    var bytes = new Uint8Array(buffer);
    var probe = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 300)));
    var encMatch = /encoding\s*=\s*["']([^"']+)/i.exec(probe);
    var enc = (encMatch ? encMatch[1] : 'utf-8').toLowerCase();
    if (enc === 'cp1252') enc = 'windows-1252';
    var xml = new DOMParser().parseFromString(new TextDecoder(enc).decode(bytes), 'application/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('MDG-XML konnte nicht geparst werden.');
    var rules = { profileName: name || '', version: '', elementStereo: {}, connectorStereo: {}, viewpoints: [], viewpointInfo: {}, toolbox: {} };
    /* Beziehungs-Metaklassen -- dieselbe Liste wie im Python-Parser
       (packages/rules/mdg_parser.py, CONNECTOR_METACLASSES). Ein Paket ist
       keine Beziehung, eine Nachricht (Message) schon. */
    var CONN = { 'Abstraction': 1, 'Aggregation': 1, 'Association': 1, 'Composition': 1, 'Connector': 1, 'ControlFlow': 1, 'Dependency': 1, 'Deployment': 1, 'Extend': 1, 'Generalization': 1, 'Include': 1, 'InformationFlow': 1, 'Manifestation': 1, 'Message': 1, 'ObjectFlow': 1, 'Realisation': 1, 'Realization': 1, 'Substitution': 1, 'Usage': 1 };
    var root = xml.documentElement;
    rules.version = root.getAttribute('version') || '';
    var techDoc = root.getElementsByTagName('Documentation')[0];
    rules.techId = (techDoc && techDoc.parentNode === root)
      ? (techDoc.getAttribute('id') || techDoc.getAttribute('name') || '')
      : '';

    // Stereotypen aus UMLProfiles/Content/Stereotypes
    var profiles = root.getElementsByTagName('UMLProfiles');
    if (profiles.length) {
      var profList = profiles[0].getElementsByTagName('UMLProfile');
      for (var i = 0; i < profList.length; i++) {
        var contents = profList[i].getElementsByTagName('Content');
        if (!contents.length) continue;
        var stereos = contents[0].getElementsByTagName('Stereotype');
        for (var j = 0; j < stereos.length; j++) {
          var s = stereos[j];
          var nm = s.getAttribute('name');
          if (!nm) continue;
          var info = { metatype: s.getAttribute('metatype') || '', abstract: s.getAttribute('isAbstract') === 'true', generalizes: s.getAttribute('generalizes') || '', base: s.getAttribute('baseStereotypes') || '', appliesTo: [], metaconstraints: [] };
          var at = s.getElementsByTagName('AppliesTo');
          if (at.length) {
            var applies = at[0].getElementsByTagName('Apply');
            for (var a = 0; a < applies.length; a++) if (applies[a].getAttribute('type')) info.appliesTo.push(applies[a].getAttribute('type'));
          }
          var mcs = s.getElementsByTagName('metaconstraint');
          for (var m = 0; m < mcs.length; m++) {
            var role = mcs[m].getAttribute('umlRole');
            var raw = mcs[m].getAttribute('constraint') || '';
            var parts = raw.split(';');
            for (var pi = 0; pi < parts.length; pi++) {
              var cst = parts[pi].split('::').pop().trim();
              if (role && cst) info.metaconstraints.push({ role: role, constraint: cst });
            }
          }
          var isConn = false;
          for (var k = 0; k < info.appliesTo.length; k++) if (CONN[info.appliesTo[k]]) { isConn = true; break; }
          /* baseStereotypes sind leerzeichen-/komma-getrennte Listen — normalisieren */
          info.bases = (info.base || '').split(/[,\s]+/).filter(Boolean);
          if (info.generalizes) info.bases.unshift(info.generalizes);
          rules[isConn ? 'connectorStereo' : 'elementStereo'][nm] = info;
        }
      }
    }
    // Verbindungehrefinitionen/-Norm (fürs Prompt): erlaubte Element-/Connector-Sets
    rules.elementNames = Object.keys(rules.elementStereo);
    rules.connectorNames = Object.keys(rules.connectorStereo);
    // UIToolboxes: Viewpoint -> erlaubte Stereotypen
    // Echte EA-MDGs tragen Eintraege in <Tag name="Profil::Stereotyp(UML::Metaklasse)"/>;
    // synthetische Auszuege teils direkt als <Stereotype name="...">.
    rules.toolbox = {};
    var tbs = root.getElementsByTagName('UIToolboxes');
    if (tbs.length) {
      var tbProfs = tbs[0].getElementsByTagName('UMLProfile');
      for (var t = 0; t < tbProfs.length; t++) {
        var tdoc = tbProfs[t].getElementsByTagName('Documentation');
        var tname = tdoc.length && tdoc[0].getAttribute('name') ? tdoc[0].getAttribute('name') : '';
        var used = [];
        var ttags = tbProfs[t].getElementsByTagName('Tag');
        for (var tg = 0; tg < ttags.length; tg++) {
          var tagName = (ttags[tg].getAttribute('name') || '').trim();
          var tm = /^(?:[^:(]+::)?([^(]+)\([^)]*\)\s*$/.exec(tagName);
          if (tm) {
            var stName = tm[1].trim();
            if (stName && used.indexOf(stName) < 0) used.push(stName);
          }
        }
        var tcontent = tbProfs[t].getElementsByTagName('Content');
        if (tcontent.length) {
          var tstereos = tcontent[0].getElementsByTagName('Stereotype');
          for (var ts = 0; ts < tstereos.length; ts++) {
            var tn = (tstereos[ts].getAttribute('name') || '').trim();
            if (tn && (rules.elementStereo[tn] || rules.connectorStereo[tn] || !used.length) && used.indexOf(tn) < 0) {
              used.push(tn);
            }
          }
        }
        if (tname) rules.toolbox[tname] = used;
      }
    }
    // DiagramProfile: Viewpoint-Namen aus den Diagram_Custom-Stereotypen
    rules.viewpoints = [];
    var dp = root.getElementsByTagName('DiagramProfile');
    if (dp.length) {
      var dpProfs = dp[0].getElementsByTagName('UMLProfile');
      for (var p = 0; p < dpProfs.length; p++) {
        var dpStereo = dpProfs[p].getElementsByTagName('Stereotype');
        for (var ps = 0; ps < dpStereo.length; ps++) {
          var vn = (dpStereo[ps].getAttribute('name') || '').trim();
          if (!vn || vn === 'Business Process') continue;
          if (rules.viewpoints.indexOf(vn) < 0) rules.viewpoints.push(vn);
          var props = {};
          var applies = dpStereo[ps].getElementsByTagName('Apply');
          for (var pa = 0; pa < applies.length; pa++) {
            var pprops = applies[pa].getElementsByTagName('Property');
            for (var pp = 0; pp < pprops.length; pp++) {
              var pn = pprops[pp].getAttribute('name');
              if (pn) props[pn] = pprops[pp].getAttribute('value') || '';
            }
          }
          rules.viewpointInfo[vn] = props;
        }
      }
    }
    S.mdg = rules;
    return rules;
  }
  function mdgVocab() {
    if (S.mdg && S.mdg.elementNames && S.mdg.elementNames.length) {
      return { els: S.mdg.elementNames, rels: S.mdg.connectorNames };
    }
    return collectVocabulary();
  }

  /* ---------- MDG-Vererbung + Validierung ---------- */
  function mdgAncestors(n) {
    if (!S.mdg) return {};
    var memo = S.mdg._ancMemo || (S.mdg._ancMemo = {});
    if (memo[n]) return memo[n];
    var res = {}, stack = [], es = S.mdg.elementStereo || {};
    var info = es[n];
    if (info) {
      (info.bases || []).forEach(function (b) { stack.push(b); });
    }
    while (stack.length) {
      var b = stack.pop();
      if (!b || res[b]) continue;
      res[b] = 1;
      var bi = es[b];
      if (bi) (bi.bases || []).forEach(function (x) { stack.push(x); });
    }
    memo[n] = res;
    return res;
  }
  function mdgMatches(stereo, constraint) {
    if (stereo === constraint) return true;
    return !!mdgAncestors(stereo)[constraint];
  }
  /* Validiert alle Beziehungen eines Modells gegen die MDG-Metaconstraints.
     Liefert { total, ok, free, unknown, viol: [{from,to,stereotype,why}] } */
  function validateModel(ir) {
    var v = { total: 0, ok: 0, free: 0, unknown: 0, viol: [] };
    if (!S.mdg || !S.mdg.connectorStereo) { v.noMdg = true; return v; }
    var cs = S.mdg.connectorStereo;
    var byName = {};
    (ir.elements || []).forEach(function (e) { byName[e.name] = e.stereotype; });
    (ir.connectors || []).forEach(function (c) {
      v.total++;
      var def = cs[c.stereotype];
      if (!def) { v.unknown++; c.__mdg = { ok: false, why: 'Stereotyp nicht in der MDG' }; v.viol.push({ from: c.from, to: c.to, stereotype: c.stereotype, why: 'Beziehungs-Stereotyp „' + c.stereotype + '“ ist nicht in der MDG definiert' }); return; }
      var mc = def.metaconstraints || [];
      if (!mc.length) { v.free++; c.__mdg = { ok: true, free: true }; return; }
      var fromAllowed = [], toAllowed = [], fromOK = null, toOK = null;
      mc.forEach(function (m) {
        if (m.role === 'client' || m.role === 'source' || m.role === 'end[0].role' || m.role === 'informationSource') { fromAllowed.push(m.constraint); }
        else if (m.role === 'supplier' || m.role === 'target' || m.role === 'end[1].role' || m.role === 'informationTarget') { toAllowed.push(m.constraint); }
      });
      var srcSt = byName[c.from], tgtSt = byName[c.to];
      if (fromAllowed.length) {
        fromOK = fromAllowed.some(function (a) { return mdgMatches(srcSt, a); });
      }
      if (toAllowed.length) {
        toOK = toAllowed.some(function (a) { return mdgMatches(tgtSt, a); });
      }
      if (fromOK !== false && toOK !== false) {
        v.ok++;
        c.__mdg = { ok: true, fromAllowed: fromAllowed, toAllowed: toAllowed };
      } else {
        var why = [];
        if (fromOK === false) why.push('Quelle „' + c.from + '“ («' + srcSt + '») darf nicht «' + c.stereotype + '» sein (erlaubt: ' + fromAllowed.join(', ') + ')');
        if (toOK === false) why.push('Ziel „' + c.to + '“ («' + tgtSt + '») darf nicht Ziel von «' + c.stereotype + '» sein (erlaubt: ' + toAllowed.join(', ') + ')');
        c.__mdg = { ok: false, why: why.join('; ') };
        v.viol.push({ from: c.from, to: c.to, stereotype: c.stereotype, why: why.join('; ') });
      }
    });
    return v;
  }
  /* Viewpoint-Abdeckung aus MDG-Toolbox (stereotype -> Codes) + Sichten */
  function mdgCoverage(ir) {
    if (!S.mdg || !S.mdg.toolbox) return null;
    var inv = {};
    for (var k in S.mdg.toolbox) {
      var m = String(k).match(/\b([CSLPAR])([rR]|\d+)\b/);
      var code = m ? (m[1] + (m[2] === 'R' ? 'r' : m[2])) : null;
      if (!code) continue;
      S.mdg.toolbox[k].forEach(function (sname) { (inv[sname] = inv[sname] || []); if (inv[sname].indexOf(code) < 0) inv[sname].push(code); });
    }
    var cov = {};
    (ir.elements || []).forEach(function (e) {
      (inv[e.stereotype] || []).forEach(function (code) { cov[code] = (cov[code] || 0) + 1; });
    });
    (ir.diagrams || []).forEach(function (d) {
      if (d && d.code) {
        var dm = String(d.code).match(/^([CSLPAR])([rR]|\d+)/);
        if (dm) {
          var dc = dm[1] + (dm[2] === 'R' ? 'r' : dm[2]);
          if (!cov[dc]) cov[dc] = (d.elements && d.elements.length) ? d.elements.length : 1;
        }
      }
    });
    return cov;
  }

  /* ---------- Einstellungen ---------- */
  function loadSettings() {
    var d = { base: '', model: '', vision: '', stt: '', key: '' };
    try {
      var raw = localStorage.getItem('amki_settings');
      if (raw) {
        var s = JSON.parse(raw);
        for (var k in d) if (k !== 'key' && typeof s[k] === 'string') d[k] = s[k];
      }
    } catch (e) { }
    return d;
  }
  function saveSettings() {
    var d = {
      base: el('ki-base').value.trim(),
      model: el('ki-model').value.trim(),
      vision: el('ki-vision').value.trim(),
      stt: el('ki-stt').value.trim(),
      key: el('ki-key').value.trim()
    };
    try {
      var toStore = { base: d.base, model: d.model, vision: d.vision, stt: d.stt };
      localStorage.setItem('amki_settings', JSON.stringify(toStore));
    } catch (e) { }
    return d;
  }

  /* ---------- ADMBw-Vokabular aus Referenz-Grid (runtime) ---------- */
  function collectVocabulary() {
    var els = {}, rels = {};
    var vp = (window.ADMBW_DATA && ADMBW_DATA.vp) || {};
    for (var code in vp) {
      if (!vp.hasOwnProperty(code)) continue;
      (vp[code].els || []).forEach(function (s) { els[s] = true; });
    }
    var topo = (window.ADMBW_DATA && ADMBW_DATA.topo) || {};
    for (var c2 in topo) {
      if (!topo.hasOwnProperty(c2)) continue;
      topo[c2].forEach(function (t) { if (t.rel) rels[t.rel] = true; });
    }
    /* eigene Kern-Vokabeln ergaenzen (im NAF-Katalog, aber sicherstellen) */
    ['Capability', 'CapabilityConfiguration', 'ServiceSpecification', 'ServiceFunction', 'ServiceInterface',
      'System', 'Software', 'Organization', 'Person', 'Post', 'OperationalActivity', 'StandardOperationalActivity',
      'BusinessProcess', 'InformationElement', 'DataElement', 'ResourceArtifact', 'ResourcePerformer',
      'OperationalPerformer', 'ResourcePort', 'ServicePort', 'FunctionalRequirement', 'NonfunctionalRequirement',
      'BWRequirement', 'OperationalConstraint', 'ResourceConstraint', 'StrategicConstraint', 'ServicePolicy',
      'Measurement', 'MeasurementType', 'FulfilmentCriterion', 'Protocol', 'Standard', 'Location', 'Environment',
      'Project', 'ActualProject', 'ActualProjectMilestone', 'OperationalExchange', 'ResourceExchange',
      'ArchitecturalDescription', 'EnterpriseVision', 'EnterpriseGoal', 'Classification', 'DocumentReference']
      .forEach(function (s) { els[s] = true; });
    ['Satisfy', 'Implements', 'Exhibits', 'CapabilityForTask', 'MapsToCapability', 'OwnsMeasurement', 'JustifiedBy',
      'ServiceDependency', 'ProvidesServiceFunction', 'Provides', 'Consumes', 'ConsumedBy', 'ActivitySupportsService',
      'IsCapableToPerform', 'IsResponsibleFor', 'IsAccountableFor', 'OperationalExchange', 'ResourceExchange',
      'ServiceProvision', 'ResourceDependency', 'HostedOn', 'Responsible', 'RequiredResource', 'NeedsResource',
      'Classified', 'DataElementStoredIn', 'DerivedFrom', 'ToBeRealizedBy', 'Requires', 'Refines', 'Replaces',
      'ConflictsWith', 'StemsFrom', 'IsDuplicateOf', 'ArchitectureForProject', 'CompliesViewpoint',
      'LocationHolder', 'PhysicalLocation', 'RequiredEnvironment', 'AchievedEffect', 'DesiredEffect',
      'CapabilityGeneralization', 'ServiceGeneralization', 'ProjectSequence', 'MilestoneDependency',
      'OwnedMilestone', 'Evaluates', 'RealiseRequirement', 'RealizesRecommendation',
      'FunctionControlFlow', 'FunctionObjectFlow', 'OperationalControlFlow', 'OperationalMessageFlow', 'OperationalObjectFlow']
      .forEach(function (s) { rels[s] = true; });
    return { els: Object.keys(els), rels: Object.keys(rels) };
  }

  /* ---------- System-Prompt ---------- */
  function ctxProfile() {
    var v = el('ki-ctx') ? String(el('ki-ctx').value || '') : '';
    if (v === '4096') return { compact: true, maxTokens: 1024, catalogLimit: 20, defaultCharge: 900 };
    if (v === '8192') return { compact: true, maxTokens: 2048, catalogLimit: 40, defaultCharge: 1800 };
    if (v === '16384') return { compact: true, maxTokens: 4096, catalogLimit: 80, defaultCharge: 3500 };
    return { compact: false, maxTokens: 8000, catalogLimit: 300, defaultCharge: TEIL_GRENZE };
  }
  function applyCtxProfile() {
    var p = ctxProfile();
    var c = el('ki-charge');
    if (c) c.value = String(p.defaultCharge);
  }
  function systemPrompt(voc, ruleText, compact) {
    if (compact) {
      var shortRules = ruleText ? String(ruleText).split('\n').slice(0, 60).join('; ') : '';
      var compactLines = [
        'Du bist Enterprise-Architekt (ADMBw / NAFv4). Extrahiere Elemente, Beziehungen, Pakete und Sichten als reines JSON (kein Markdown):',
        '{"name":"...","beschreibung":"...","packages":[{"name":"...","parent":null}],"elements":[{"name":"...","stereotype":"...","package":"...","note":"...","source_ref":"D1-S1"}],"connectors":[{"from":"...","to":"...","stereotype":"...","name":""}],"diagrams":[{"name":"...","package":"...","elements":["..."],"code":"C1"}]}',
        'ELEMENT-STEREOTYPEN: ' + voc.els.join(', '),
        'BEZIEHUNGS-STEREOTYPEN: ' + voc.rels.join(', '),
        'Regeln: Namen deutsch, Stereotypen exakt wie gelistet, nichts erfinden, nur MDG-konforme Endpunkte.'
      ];
      if (shortRules) compactLines.push('REGELN: ' + shortRules);
      return compactLines.join('\n');
    }
    var base = [
      'Du bist ein Enterprise-Architekt fuer die Domäne ADMBw (NAFv4/ADMBw-Metamodell).',
      'Deine Aufgabe: Extrahiere aus der bereitgestellten Beschreibung (Text und/oder Bild) ein vollstaendiges Architekturmodell als JSON.',
      '',
      'ANTWORTE AUSSCHLIESSLICH MIT JSON (kein Kommentar, kein Markdown). Format:',
      '{"name": "<Modellname>", "beschreibung": "<1-2 Saetze>",',
      ' "packages": [{"name": "...", "parent": null|<Name>}],',
      ' "elements": [{"name": "...", "stereotype": "...", "package": "<Name>", "note": "...", "source_ref": "D1-S<n>"}],',
      ' "connectors": [{"from": "<Elementname>", "to": "<Elementname>", "stereotype": "...", "name": ""}],',
      ' "diagrams": [{"name": "...", "package": "<Name>", "elements": ["<Name>", "..."], "code": "<C1|S1|L2|P2|...>"}]}',
      '',
      'ERLAUBTE ELEMENT-STEREOTYPEN (NAFv4/ADMBw) — NUR diese verwenden:',
      voc.els.join(', '),
      '',
      'ERLAUBTE BEZIEHUNGS-STEREOTYPEN — NUR diese verwenden:',
      voc.rels.join(', '),
      '',
      'REGELN:',
      '1. Namen auf Deutsch (Substantive), Stereotypen exakt wie oben (englisch).',
      '2. Jede Beziehung verbindet genau zwei Elemente, die in "elements" existieren (exakte Namen).',
      '3. Wichtige Stereotyp-Zuordnungen: Fähigkeiten mit "Capability", Fach-/IT-Dienste (...Service/...dienst) IMMER mit "ServiceSpecification" (nicht ServiceRole/ServiceFunction),',
      '   technische Systeme/Stationen/Satelliten mit "System", physische Baugruppen/Sensoren/Triebwerke mit "ResourceArtifact", Gesamtsystem mit "CapabilityConfiguration", Software mit "Software",',
      '   Aktivitäten mit "OperationalActivity", Akteure/Rollen mit "OperationalPerformer", Informationen mit "InformationElement"/"DataElement",',
      '   Anforderungen mit "FunctionalRequirement"/"NonfunctionalRequirement"/"BWRequirement", technische/betriebliche/strategische Vorgaben mit "ResourceConstraint"/"OperationalConstraint"/"StrategicConstraint",',
      '   Organisationen mit "Organization", Personen mit "Person", Standorte mit "Location" —',
      '   die "Actual..."-Varianten (z. B. ActualOrganization) NUR, wenn die Beschreibung ausdrücklich ein konkretes Individuum benennt.',
      '4. Beziehungen NUR mit MDG-konformen Endpunkten bilden (Quelle → Ziel):',
      '   "ist verantwortlich für" -> IsResponsibleFor (Organization → ServiceSpecification);',
      '   "umfasst"/"ist Unterfähigkeit von" -> CapabilityGeneralization (Capability → Capability);',
      '   "erfüllt die (strategische) Vorgabe"/"unterliegt" -> Satisfy (System/Organisation/Ressource → StrategicConstraint);',
      '   "weist die Fähigkeit ... nach" -> Exhibits (System/Organisation → Capability);',
      '   "tauscht Daten aus" zwischen Diensten -> ServiceExchange (ServiceSpecification → ServiceSpecification);',
      '   "tauscht Informationen aus" zwischen Prozessen -> OperationalExchange (OperationalActivity → OperationalActivity);',
      '   "verändert die Information" -> AffectedResource (OperationalActivity → InformationElement);',
      '   "setzt ... voraus" bei Anforderungen -> Requires (BWRequirement → BWRequirement);',
      '   "realisiert" nur zwischen strategischen Vorgaben -> Implements (StrategicConstraint → StrategicConstraint);',
      '   "nutzt den Dienst" bei Prozessschritten -> Consumes (OperationalActivityAction → ServiceSpecification).',
      '   WICHTIG: Anforderung → Fähigkeit (z. B. per Satisfy) ist in der MDG NICHT erlaubt;',
      '   "stellt bereit" nur Agent→Dienst (Provides: OperationalRole → ServiceSpecificationRole).',
      '5. Pakete logisch gruppieren (z.B. "Fähigkeiten", "Dienste", "Systeme", "Anforderungen");',
      '   Element ohne "package" landet im Stammpaket.',
      '6. Sichten ("diagrams"): gruppiere Elemente inhaltlich; "code" = NAF-Viewpoint-Code (C1, C2, C3, C4, C5, C7, C8, S1, S2, S3, S4, S5, S6, S7, S8, L1, L2, L3, L4, L5, L6, L7, L8, P1, P2, P3, P4, P5, P6, P7, P8, A1, A2, A3, R2, R3, R7, R8) oder null.',
      '7. Fehlende Information NICHT erfinden — nur aus der Beschreibung modellieren.',
      '8. "connectors": "name" leer lassen, wenn die Beziehung keine eigene Beschriftung braucht.',
      '9. "source_ref": Setze bei jedem Element die passende Absatzkennung (z.B. "D1-S1") aus den markierten Absätzen [D1-S1], [D1-S2], ... des Eingabetexts.'
    ];
    if (ruleText) {
      base.push('', 'OFFIZIELLE VERBINDUNGSREGELN (ADMBw-MDG). Format: Beziehungsstereotyp: Quelle → Ziel. Nutze NUR diese Kombinationen; Quelle/Ziel dürfen auch Untertypen (Spezialisierungen) der genannten Stereotypen sein:', ruleText);
    }
    return base.join('\n');
  }
  /* Kompakte Verbindungsregeln aus der MDG fürs Prompt */
  function mdgRuleText() {
    if (!S.mdg || !S.mdg.connectorStereo) return '';
    var lines = [];
    for (var k in S.mdg.connectorStereo) {
      var mc = S.mdg.connectorStereo[k].metaconstraints || [];
      if (mc.length < 2) continue;
      var fr = [], to = [];
      mc.forEach(function (m) {
        if (m.role === 'client' || m.role === 'source' || m.role === 'end[0].role' || m.role === 'informationSource') fr.push(m.constraint);
        else if (m.role === 'supplier' || m.role === 'target' || m.role === 'end[1].role' || m.role === 'informationTarget') to.push(m.constraint);
      });
      if (fr.length && to.length) lines.push(k + ': ' + fr.join('/') + ' → ' + to.join('/'));
    }
    return lines.join('\n');
  }

  /* ============================================================
     OPERATIONS-SPRACHE: Die KI ist Gehilfe, NICHT Modellträger.
     Sie liefert deterministische Operationen (bis), die die App
     auf das Modell anwendet. Damit skaliert die KI auch bei
     .qea-Dateien mit mehreren GB — nie das ganze Modell im Kontext.
     ============================================================ */
  var Op = {
    /* Operationen ausführen (Mutieren des Modells) */
    exec: function (model, op) {
      var typ = op && op.op;
      if (!typ) return { err: 'Operation ohne "op"-Feld' };
      var m = model;
      if (!m.elements) m.elements = [];
      if (!m.connectors) m.connectors = [];
      if (!m.packages) m.packages = [];
      if (!m.diagrams) m.diagrams = [];
      function byName(name) {
        for (var i = 0; i < m.elements.length; i++) if (m.elements[i].name === name) return m.elements[i];
        return null;
      }
      function pkgByName(name) {
        for (var i = 0; i < m.packages.length; i++) if (m.packages[i].name === name) return m.packages[i];
        return null;
      }
      function dup(prefix) { var n = prefix || 'Element'; var i = 2; while (byName(n)) n = (prefix || 'Element') + i++; return n; }
      switch (typ) {
        case 'addPackage': {
          var pnm = String(op.name || op.path || '').trim();
          if (!pnm) return { err: 'Paketname fehlt.' };
          if (!pkgByName(pnm)) m.packages.push({ name: pnm, parent: op.parent || (m.packages[0] && m.packages[0].name) || null });
          return { ok: true, name: pnm, summary: 'Paket „' + pnm + '“ hinzugefügt.' };
        }
        case 'addElement': {
          var nm = dup(op.name);
          m.elements.push({ name: nm, stereotype: op.stereotype || 'Class', type: stereotypeType(op.stereotype || 'Class'), package: op.package || (m.packages[0] && m.packages[0].name || ''), note: op.note || '' });
          if (op.package && !pkgByName(op.package)) { m.packages.push({ name: op.package, parent: null }); m.elements[m.elements.length - 1].package = op.package; }
          return { ok: true, name: nm, summary: 'Element „' + nm + '«' + (op.stereotype || 'Class') + '»" hinzugefügt.' };
        }
        case 'addConnector': {
          if (!byName(op.from)) return { err: 'Quelle „' + op.from + '" existiert nicht.' };
          if (!byName(op.to)) return { err: 'Ziel „' + op.to + '" existiert nicht.' };
          var st = op.stereotype || 'Dependency';
          var dupConn = m.connectors.some(function (c) { return c.from === op.from && c.to === op.to && c.stereotype === st; });
          if (dupConn) return { err: 'Beziehung ' + op.from + ' -«' + st + '»→ ' + op.to + ' existiert bereits.' };
          m.connectors.push({ from: op.from, to: op.to, stereotype: st, name: op.name || '' });
          return { ok: true, summary: 'Beziehung ' + op.from + ' -«' + st + '»→ ' + op.to + ' hinzugefügt.' };
        }
        case 'removeElement': {
          var idx = -1; for (var i = 0; i < m.elements.length; i++) if (m.elements[i].name === op.name) { idx = i; break; }
          if (idx < 0) return { err: 'Element „' + op.name + '" nicht gefunden.' };
          var removedName = m.elements[idx].name;
          m.elements.splice(idx, 1);
          m.connectors = m.connectors.filter(function (c) { return c.from !== removedName && c.to !== removedName; });
          return { ok: true, summary: 'Element „' + removedName + '" (und seine Beziehungen) entfernt.' };
        }
        case 'removeConnector': {
          var ri = -1; for (var i = 0; i < m.connectors.length; i++) if (m.connectors[i].from === op.from && m.connectors[i].to === op.to && (m.connectors[i].stereotype === op.stereotype)) { ri = i; break; }
          if (ri < 0) return { err: 'Beziehung ' + op.from + ' → ' + op.to + ' nicht gefunden.' };
          m.connectors.splice(ri, 1);
          return { ok: true, summary: 'Beziehung ' + op.from + ' → ' + op.to + ' entfernt.' };
        }
        case 'renameElement': {
          var re = byName(op.name); if (!re) return { err: 'Element „' + op.name + '" nicht gefunden.' };
          var oldName = re.name, newName = dup(op.to);
          re.name = newName;
          m.connectors.forEach(function (c) { if (c.from === oldName) c.from = newName; if (c.to === oldName) c.to = newName; });
          return { ok: true, summary: 'Element „' + oldName + '" → „' + newName + '" umbenannt.' };
        }
        case 'setStereotype': {
          var se = byName(op.name); if (!se) return { err: 'Element „' + op.name + '" nicht gefunden.' };
          se.stereotype = op.stereotype;
          se.type = stereotypeType(op.stereotype);
          return { ok: true, summary: 'Stereotyp von „' + op.name + '" auf «' + op.stereotype + '» gesetzt.' };
        }
        default:
          return { err: 'Unbekannte Operation „' + typ + '".' };
      }
    }
  };
  function chatAdd(role, html, marker) {
    var box = el('ki-chat-log');
    if (!box) return;
    var d = document.createElement('div');
    d.className = 'ki-chat-msg ' + (role === 'user' ? 'user' : (role === 'sys' ? 'sys' : 'ai'));
    if (marker) d.style.borderLeft = '3px solid ' + (marker === 'ok' ? '#1b7a2c' : marker === 'warn' ? '#e6a700' : '#c62828');
    d.innerHTML = html;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }
  function chatClear() {
    var box = el('ki-chat-log');
    if (box) box.innerHTML = '';
  }
  /* Das aktuelle Modell kompakt serialisieren (fürs Prompt als Kontext) */
  function modelToText() {
    var ir = S.model;
    if (!ir) return '(noch kein Modell)';
    var parts = [];
    parts.push('Aktuelles Modell „' + ir.name + '":');
    parts.push('  Elemente: ' + ir.elements.map(function (e) { return e.name + ' «' + e.stereotype + '»'; }).join('; '));
    parts.push('  Beziehungen: ' + ir.connectors.map(function (c) { return c.from + ' -«' + c.stereotype + '»→ ' + c.to; }).join('; '));
    if (ir.diagrams && ir.diagrams.length) parts.push('  Sichten: ' + ir.diagrams.map(function (d) { return d.name; }).join('; '));
    return parts.join('\n');
  }
  /* Nachricht senden -> KI liefert Ops, App führt sie aus (skalierbar) */
  function chatSend() {
    if (S.busy) return;
    var inp = el('ki-chat-input');
    var txt = inp.value.trim();
    if (!txt) return;
    var set = saveSettings();
    if (!set.key) { statusMsg('⚠ Bitte API-Schlüssel eintragen (Abschnitt 3).'); return; }
    chatAdd('user', esc(txt));
    inp.value = '';
    S.busy = true;
    el('ki-chat-send').disabled = true;
    statusMsg('⏳ KI formuliert Operationen …');
    var voc = mdgVocab();
    var ruleText = mdgRuleText();
    var inv = modelInventory(400);
    var msgs = [
      { role: 'system', content: opSystemPrompt(voc, ruleText) },
      { role: 'user', content: 'Aktuelle Inventar-Übersicht des Modells:\n' + inv },
      { role: 'user', content: 'Nutzeranweisung: ' + txt + '\n\nBitte antworte mit {"reply":"...","ops":[...]}, um diese Anweisung umzusetzen.' }
    ];
    chatComplete(set, msgs).then(function (content) {
      var parsed;
      try { parsed = JSON.parse(content); }
      catch (e) { throw new Error('KI-Antwort war kein gültiges JSON.'); }
      var reply = parsed.reply || '';
      var ops = parsed.ops || [];
      var ir = S.model;
      var results = runOps(ir, ops);
      var okCount = results.filter(function (r) { return r.ok; }).length;
      var errCount = results.length - okCount;
      populateLeitfadenViews(ir);
      ir.validation = validateModel(ir);
      ir.mdgCoverage = mdgCoverage(ir);
      S.bytes = null;
      renderResult(ir, voc);
      syncToApp(true);
      // Chat-Feedback
      chatAdd('ai', '<b>' + esc(reply) + '</b>');
      if (results.length) {
        var html = results.map(function (r) {
          return '<div style="color:' + (r.ok ? '#1b7a2c' : '#c62828') + '">' + (r.ok ? '✓ ' : '✗ ') + esc(r.msg) + '</div>';
        }).join('');
        chatAdd('sys', html);
      }
      var viol = ir.validation && ir.validation.viol ? ir.validation.viol.length : 0;
      var ack = okCount + '/' + results.length + ' Operationen ok' + (errCount ? ' · ' + errCount + ' fehlgeschlagen' : '') + (viol ? ' · ⚠ ' + viol + ' MDG-Verstoß' : ' · ✅ konform');
      statusMsg('✔ ' + ack);
    }).catch(function (e) {
      chatAdd('ai', '<span class="ki-bad">⚠ ' + esc(e.message) + '</span>');
      statusMsg('⚠ ' + e.message);
    }).then(function () {
      S.busy = false;
      el('ki-chat-send').disabled = false;
      inp.focus();
    });
  }
  function chatSystemPrompt(voc, ruleText) {
    var base = [
      'Du bist Enterprise-Architekt für ADMBw (NAFv4). Der Nutzer baut iterativ mit dir eine Architektur auf.',
      'Du hältst das aktuelle Modell im Blick und verfeinerst es anhand seiner Anweisungen im Dialog.',
      'Nach JEDER Nutzernachricht antwortest du mit dem VOLLSTÄNDIGEN aktualisierten Modell als JSON.',
      'Antworte NUR mit JSON. Format wie gehabt: {"name","beschreibung","packages","elements","connectors","diagrams"}.',
      'Erhalte unveränderte Teile, ändere nur das, was der Nutzer verlangt.',
      'ERLAUBTE ELEMENT-STEREOTYPEN: ' + voc.els.join(', '),
      'ERLAUBTE BEZIEHUNGS-STEREOTYPEN: ' + voc.rels.join(', ')
    ];
    if (ruleText) base.push('VERBINDUNGSREGELN (Quelle → Ziel):\n' + ruleText);
    return base.join('\n');
  }
  /* ---------- OPERATIONS-MODUS: KI als Gehilfe (skalierbar) ---------- */
  /* Inventar des Modells: NUR Namen + Stereotypen (kompakt), nie alle Daten.
     Bei sehr großen Modelle zusätzlich kappen (LIMIT). */
  function modelInventory(limit) {
    var ir = S.model;
    if (arguments.length > 1 && arguments[1]) ir = arguments[1];
    if (!ir) return '(kein Modell)';
    var els = ir.elements || [], lim = limit || 400;
    var head = [];
    for (var i = 0; i < Math.min(els.length, lim); i++) head.push(els[i].name + ' «' + els[i].stereotype + '»');
    var tail = els.length > lim ? '… (+' + (els.length - lim) + ' weitere Elemente) ' : '.';
    var conns = ir.connectors || [];
    return 'Modell „' + ir.name + '": ' + els.length + ' Elemente, ' + conns.length + ' Beziehungen.\n' +
      'Elemente: ' + head.join(', ') + tail + '\n' +
      'Vorhandene Beziehungen (Beispiele, max 80): ' + conns.slice(0, 80).map(function (c) { return c.from + ' -«' + c.stereotype + '»→ ' + c.to; }).join(', ') + (conns.length > 80 ? ' …' : '');
  }
  /* Operations-Systemprompt: KI antwortet mit Ops, App führt aus */
  function opSystemPrompt(voc, ruleText) {
    var base = [
      'Du bist Enterprise-Architekt für ADMBw (NAFv4). Du arbeitest als GEHILFE: Du formulierst präzise Operationen, die Anwendung führt sie deterministisch auf dem Modell aus.',
      'Du trägst NIE das ganze Modell im Kontext — du bekommst nur eine kompakte Inventar-Übersicht und antwortest mit Operationen.',
      '',
      'ANTWORTE NUR MIT JSON. Format:',
      '{"reply": "<kurze Antwort an den Nutzer>", "ops": [ {"op": "...", "..."}, ... ]}',
      '',
      'ERLAUBTE OPERATIONEN (op-Feld):',
      '  addPackage:    {"op":"addPackage","name":"...","parent":"..."}',
      '  addElement:    {"op":"addElement","name":"...","stereotype":"...","package":"...","note":"..."}',
      '  addConnector:  {"op":"addConnector","from":"A","to":"B","stereotype":"...","name":""}',
      '  removeElement: {"op":"removeElement","name":"..."}',
      '  removeConnector:{"op":"removeConnector","from":"A","to":"B","stereotype":"..."}',
      '  renameElement: {"op":"renameElement","name":"alt","to":"neu"}',
      '  setStereotype: {"op":"setStereotype","name":"...","stereotype":"..."}',
      '',
      'ERLAUBTE ELEMENT-STEREOTYPEN: ' + voc.els.join(', '),
      'ERLAUBTE BEZIEHUNGS-STEREOTYPEN: ' + voc.rels.join(', ')
    ];
    if (ruleText) base.push('VERBINDUNGSREGELN (Quelle → Ziel):\n' + ruleText);
    base.push('', 'REGELN:', '1. "reply" ist eine kurze Antwort (1-2 Sätze) an den Nutzer, kein Markdown.', '2. "ops" ist eine Liste der auszuführenden Operationen (kann leer sein, wenn du nur antwortest).', '3. Für jede gewünschte Änderung EINE Operation. Verbinde neue Elemente gleich mit addConnector.', '4. Nutze die Namen exakt wie in der Inventar-Übersicht; neue Namen eindeutig.');
    return base.join('\n');
  }
  /* Ops ausführen + Ergebnis sammeln (deterministisch, kein LLM) */
  function runOps(ir, ops) {
    var results = [];
    (ops || []).forEach(function (op) {
      var r = Op.exec(ir, op);
      results.push({ op: op.op, ok: !!r.ok, msg: r.ok ? r.summary : r.err });
    });
    return results;
  }
  /* Nach der Generierung: Chat mit Modell-Kontext initialisieren */
  function startChat(ir, voc) {
    S.chat = [
      { role: 'system', content: chatSystemPrompt(voc || mdgVocab(), mdgRuleText()) },
      { role: 'user', content: 'Erstelle folgendes Architekturmodell:\n' + (S.lastPrompt || '') },
      { role: 'assistant', content: JSON.stringify({ name: ir.name, elements: ir.elements, connectors: ir.connectors, packages: ir.packages, diagrams: ir.diagrams }) }
    ];
  }
  /* ---------- Lange Beschreibungen: in Teilen extrahieren ---------- */
  /* Ein Handbuch sprengt jedes Antwortlimit. Statt die Eingabe zu kuerzen
     (dann fehlt der halbe Bestand) wird sie an Kapitelgrenzen geteilt; die
     Teilmodelle werden ueber Name + Stereotyp zusammengefuehrt. */
  var TEIL_GRENZE = 12000;
  var KI_PAUSE_DEFAULT = 120;

  function schlafe(ms) {
    return new Promise(function (res) { setTimeout(res, ms); });
  }

  function zahlAus(id, fallback, min) {
    var feld = el(id);
    var wert = feld ? parseInt(String(feld.value || ''), 10) : NaN;
    if (!isFinite(wert) || wert < min) return fallback;
    return wert;
  }

  function pauseSekunden() { return zahlAus('ki-pause', KI_PAUSE_DEFAULT, 0); }
  function teilGrenze() { return zahlAus('ki-charge', ctxProfile().defaultCharge || TEIL_GRENZE, 600); }

  function runKey(text, sysMsg, grenze) {
    try {
      return 'eamai.ki.run.' + stableGuid(String(text).slice(0, 4000) + '|' + String(sysMsg).length + '|' + grenze);
    } catch (e) { return ''; }
  }

  function runLaden(key) {
    if (!key || typeof localStorage === 'undefined') return null;
    try {
      var roh = localStorage.getItem(key);
      if (!roh) return null;
      var daten = JSON.parse(roh);
      if (!daten || typeof daten !== 'object') return null;
      if (!daten.answers || typeof daten.answers !== 'object') daten.answers = {};
      return daten;
    } catch (e) { return null; }
  }

  function runSpeichern(key, daten) {
    if (!key || typeof localStorage === 'undefined') return;
    try { localStorage.setItem(key, JSON.stringify(daten)); } catch (e) { }
  }

  function runLoeschen(key) {
    if (!key || typeof localStorage === 'undefined') return;
    try { localStorage.removeItem(key); } catch (e) { }
  }

  function zerlegeInTeile(text, grenze) {
    grenze = grenze || TEIL_GRENZE;
    if (text.length <= grenze) return [text];
    var absaetze = text.split(/\n(?=##\s)/);
    var teile = [], aktuell = '';
    for (var i = 0; i < absaetze.length; i++) {
      var stueck = absaetze[i];
      if (aktuell && (aktuell.length + stueck.length + 1) > grenze) {
        teile.push(aktuell);
        aktuell = stueck;
      } else {
        aktuell = aktuell ? aktuell + '\n' + stueck : stueck;
      }
      /* Einzelnes Kapitel groesser als die Grenze: weiter teilen. Zuerst an
         Absaetzen, dann an Zeilen -- ein Anhang ist eine lange Namensliste
         ohne Leerzeilen und muss trotzdem in Portionen passen. */
      while (aktuell.length > grenze) {
        var schnitt = aktuell.lastIndexOf('\n\n', grenze);
        var versatz = 2;
        if (schnitt < grenze * 0.4) {
          schnitt = aktuell.lastIndexOf('\n', grenze);
          versatz = 1;
        }
        if (schnitt < grenze * 0.2) {
          schnitt = grenze;
          versatz = 0;
        }
        teile.push(aktuell.slice(0, schnitt));
        aktuell = aktuell.slice(schnitt + versatz);
      }
    }
    if (aktuell.trim()) teile.push(aktuell);
    /* Markdown-Tabellen und strukturierte Listen duerfen nicht verworfen werden,
       da sie oft wesentliche Architektur-Informationen tragen. */
    return teile.length ? teile : [text];
  }

  function verschmelzeAntworten(antworten) {
    var ganz = { name: '', beschreibung: '', packages: [], elements: [], connectors: [], diagrams: [] };
    var pakete = {}, elemente = {}, kanten = {}, sichten = {};
    antworten.forEach(function (roh) {
      var teil;
      try { teil = JSON.parse(roh); } catch (e) { return; }
      if (!ganz.name && teil.name) ganz.name = teil.name;
      if (!ganz.beschreibung && teil.beschreibung) ganz.beschreibung = teil.beschreibung;
      (teil.packages || []).forEach(function (p) {
        var schluessel = (p.parent ? p.parent + '/' : '') + p.name;
        if (!pakete[schluessel]) { pakete[schluessel] = true; ganz.packages.push(p); }
      });
      (teil.elements || []).forEach(function (e) {
        var schluessel = (e.name || '') + '|' + (e.stereotype || '');
        if (!elemente[schluessel]) { elemente[schluessel] = true; ganz.elements.push(e); }
      });
      (teil.connectors || []).forEach(function (c) {
        var schluessel = (c.from || '') + '|' + (c.to || '') + '|' + (c.stereotype || '');
        if (!kanten[schluessel]) { kanten[schluessel] = true; ganz.connectors.push(c); }
      });
      (teil.diagrams || []).forEach(function (d) {
        if (!sichten[d.name]) { sichten[d.name] = true; ganz.diagrams.push(d); }
      });
    });
    return ganz;
  }

  /* Ein Abschnitt, dessen Antwort nicht ins Limit passt, wird halbiert und
     erneut versucht. So passt sich der Lauf der tatsaechlichen Ausgabemenge
     und dem Kontextfenster des Modells an, statt an einer festen Groesse zu scheitern. */
  function holeAbschnitt(set, sysMsg, teil, nummer, gesamt, images) {
    statusMsg('⏳ Abschnitt ' + nummer + ' von ' + gesamt + ' wird ausgewertet …');
    var hinweis = 'Dies ist Abschnitt ' + nummer + ' von ' + gesamt +
      ' derselben Beschreibung. Extrahiere die darin genannten Elemente und Beziehungen. ' +
      'Weitere Abschnitte liefern weitere Elemente desselben Modells.\n\n';
    var userContent;
    var prof = ctxProfile();
    var opts = { maxTokens: prof.maxTokens };
    if (images && images.length) {
      opts.model = set.vision || set.model;
      userContent = [{ type: 'text', text: hinweis + teil }];
      images.forEach(function (im) {
        userContent.push({ type: 'image_url', image_url: { url: 'data:' + im.mime + ';base64,' + im.b64 } });
      });
    } else {
      userContent = hinweis + teil;
    }
    return chatComplete(set, [{ role: 'system', content: sysMsg }, { role: 'user', content: userContent }], opts)
      .catch(function (e) {
        var zuLang = /Tokenlimit|finish_reason=length|context[_ ]?length|maximum context|too many tokens|max_tokens|prompt is too long/i.test(e && e.message ? e.message : '');
        if (!zuLang || teil.length < 600) throw e;
        var mitte = teil.lastIndexOf('\n\n', Math.floor(teil.length / 2));
        if (mitte < teil.length * 0.2) mitte = teil.lastIndexOf('\n', Math.floor(teil.length / 2));
        if (mitte < teil.length * 0.2) mitte = Math.floor(teil.length / 2);
        var links = teil.slice(0, mitte);
        var rechts = teil.slice(mitte);
        return holeAbschnitt(set, sysMsg, links, nummer + 'a', gesamt, images)
          .then(function (a) {
            return holeAbschnitt(set, sysMsg, rechts, nummer + 'b', gesamt, images)
              .then(function (b) { return JSON.stringify(verschmelzeAntworten([a, b])); });
          });
      });
  }

  function inTeilenHolen(set, sysMsg, text, grenze, pause) {
    var images = arguments[5];
    grenze = grenze || TEIL_GRENZE;
    var teile = zerlegeInTeile(text, grenze);
    var key = runKey(text + (images ? images.length : 0), sysMsg, grenze);
    S.kiRunKey = key;
    var gespeichert = runLaden(key) || { answers: {}, fertig: false };
    if (gespeichert.fertig) {
      /* Der letzte Lauf war vollstaendig. Ein neuer Lauf mit derselben
         Beschreibung beginnt frisch; der alte Stand wird nicht wiederverwendet. */
      gespeichert = { answers: {}, fertig: false };
      runLoeschen(key);
    }
    var antworten = [];
    var kette = Promise.resolve();
    teile.forEach(function (teil, i) {
      kette = kette.then(function () {
        if (gespeichert.answers[i]) {
          antworten[i] = gespeichert.answers[i];
          statusMsg('↩ Abschnitt ' + (i + 1) + ' von ' + teile.length + ' aus dem letzten Lauf übernommen.');
          return;
        }
        return holeAbschnitt(set, sysMsg, teil, i + 1, teile.length, images).then(function (content) {
          antworten[i] = content;
          gespeichert.answers[i] = content;
          runSpeichern(key, gespeichert);
          if (pause > 0 && i + 1 < teile.length) {
            statusMsg('⏸ Pause ' + pause + ' s vor Abschnitt ' + (i + 2) + ' …');
            return schlafe(pause * 1000);
          }
        });
      });
    });
    return kette.then(function () {
      gespeichert.fertig = true;
      runSpeichern(key, gespeichert);
      var vorhanden = antworten.filter(function (x) { return !!x; });
      if (!vorhanden.length) throw new Error('Kein Abschnitt lieferte ein Ergebnis.');
      var ganz = verschmelzeAntworten(vorhanden);
      if (teile.length > 1 && (ganz.elements || []).length >= 4) {
        statusMsg('🔗 Verbinde Elemente über Abschnittsgrenzen hinweg …');
        var inv = ganz.elements.slice(0, 120).map(function (e) {
          return '- ' + e.name + ' «' + (e.stereotype || '') + '»';
        }).join('\n');
        var synthPrompt = 'Verbinde die bereits extrahierten ADMBw/NAFv4-Elemente über Kapitelgrenzen hinweg.\n' +
          'Nutze NUR exakte Namen aus der Liste (nichts erfinden) und MDG-konforme Beziehungen (ServiceProvision, Exhibits, ServiceDependency, ServiceGeneralization, CapabilityGeneralization, IsCapableToPerform, Consumes, ActsUpon, Satisfy, RealiseRequirement, ConformsTo, ResourceExchange).\n' +
          'Antworte NUR mit JSON: {"connectors":[{"from":"...","to":"...","stereotype":"...","name":""}]}\n\nElemente:\n' + inv;
        return chatComplete(set, [{ role: 'system', content: 'Du bist Enterprise-Architekt (ADMBw/NAFv4) und ergänzt fehlende schichtübergreifende Beziehungen als JSON.' }, { role: 'user', content: synthPrompt }], { maxTokens: 4000 })
          .then(function (cJson) {
            try {
              var parsed = JSON.parse(cJson);
              var exist = {};
              (ganz.connectors || []).forEach(function (c) { exist[(c.from + '|' + c.to + '|' + c.stereotype).toLowerCase()] = true; });
              var names = {};
              ganz.elements.forEach(function (e) { names[String(e.name).toLowerCase()] = e.name; });
              (parsed.connectors || []).forEach(function (c) {
                var f = names[String(c.from || '').toLowerCase()], t = names[String(c.to || '').toLowerCase()];
                var st = String(c.stereotype || '').trim();
                if (!f || !t || !st || f === t) return;
                var k = (f + '|' + t + '|' + st).toLowerCase();
                if (exist[k]) return;
                exist[k] = true;
                ganz.connectors.push({ from: f, to: t, stereotype: st, name: String(c.name || '') });
              });
            } catch (e) { }
            return JSON.stringify(ganz);
          }).catch(function () { return JSON.stringify(ganz); });
      }
      return JSON.stringify(ganz);
    });
  }

  function chatComplete(set, messages, opts) {
    opts = opts || {};
    var url = set.base.replace(/\/+$/, '') + '/chat/completions';
    var maxTok = opts.maxTokens || 12000;
    var versuch = 0;

    function ruf() {
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + set.key },
        body: JSON.stringify({ model: opts.model || set.model, messages: messages, response_format: { type: 'json_object' }, temperature: 0.2, max_tokens: maxTok, stream: false })
      }).then(function (r) {
        if (r.status === 429 || r.status >= 500) {
          if (versuch >= 4) {
            return r.json().then(function (j) {
              throw new Error('API-Fehler ' + r.status + ': ' + ((j.error && j.error.message) || JSON.stringify(j).substring(0, 200)));
            });
          }
          var warten = parseInt(r.headers.get('retry-after') || '', 10);
          if (!isFinite(warten) || warten <= 0) warten = Math.min(300, 30 * Math.pow(2, versuch));
          versuch++;
          statusMsg('⏸ Zugriffslimit/Serverfehler (' + r.status + ') — warte ' + warten + ' s, Versuch ' + versuch + '/4 …');
          return schlafe(warten * 1000).then(ruf);
        }
        return r.json().then(function (j) {
          if (!r.ok) throw new Error('API-Fehler ' + r.status + ': ' + ((j.error && j.error.message) || JSON.stringify(j).substring(0, 200)));
          if (!j.choices || !j.choices.length) throw new Error('Leere API-Antwort.');
          var ch = j.choices[0];
          var content = ch.message && ch.message.content;
          if (ch.finish_reason === 'length') {
            throw new Error('Antwort durch Tokenlimit abgeschnitten (finish_reason=length, max_tokens=' + maxTok + '). Bitte max_tokens erhöhen oder Eingabe kürzen.');
          }
          if (!content) {
            throw new Error('Leere KI-Antwort (finish_reason=' + (ch.finish_reason || 'unbekannt') + ').');
          }
          return content;
        });
      });
    }
    return ruf();
  }

  function statusMsg(t) { el('ki-status').textContent = t; }

  /* Muss eine MDG geladen sein, bevor gebaut wird? (harte Erzwingung,
     abschaltbar über Checkbox 'ki-mdg-enforce') */
  function mdgEnforced() {
    var chk = el('ki-mdg-enforce');
    return chk ? chk.checked : true;
  }
  /* Prüft ob MDG geladen; liefert true wenn OK oder nicht erzwungen */
  function requireMdg() {
    if (!mdgEnforced()) return true;
    if (!S.mdg || !S.mdg.elementNames || !S.mdg.elementNames.length) {
      statusMsg('⚠ MDG erforderlich: Bitte zuerst im Abschnitt „2 · Regeln (MDG)“ die offizielle MDG-Datei laden — oder Konformitätssperre deaktivieren.');
      return false;
    }
    return true;
  }

  /* ---------- Neu bauen: leeres Modell (wahlweise mit Sichten) anlegen ---------- */
  function newArchitecture(withViews) {
    // Wechselt in den KI-Tab und setzt S.model auf ein leeres Modell
    S.withViews = !!withViews;
    var sSel = el('ki-sichten');
    if (sSel) sSel.value = withViews ? 'leitfaden' : 'aus';
    var initialDiagrams = [];
    if (withViews && window.ADMBW_DATA && ADMBW_DATA.vp) {
      for (var vpId in ADMBW_DATA.vp) {
        if (!ADMBW_DATA.vp.hasOwnProperty(vpId)) continue;
        var vpObj = ADMBW_DATA.vp[vpId];
        initialDiagrams.push({
          name: vpId + ' — ' + (vpObj.n || vpId),
          diagram_type: 'Custom',
          diagram_type_raw: 'Logical',
          notes: vpObj.desc || ('ADMBw-Sicht ' + vpId),
          package: 'Modell',
          code: vpId,
          elements: []
        });
      }
    }
    S.model = {
      name: withViews ? 'Neue Architektur (mit Sichten)' : 'Neue Architektur',
      beschreibung: withViews ? 'Architekturvorlage mit ' + initialDiagrams.length + ' ADMBw-Sichten' : '',
      packages: [{ name: 'Modell', parent: null }],
      elements: [],
      connectors: [],
      diagrams: initialDiagrams
    };
    // Startseite ausblenden, Arbeitsbereich + Tab-Leiste einblenden
    el('upload').style.display = 'none';
    el('workspace').style.display = 'block';
    var mn = el('modellname'); if (mn) mn.textContent = withViews ? 'Neue Architektur (mit ' + initialDiagrams.length + ' Sichten)' : 'Neue Architektur (leer)';
    // Direkt in den KI-Tab wechseln (showView blendet alle Views + Tabs korrekt)
    try { showView('ki'); } catch (e) { }
    statusMsg(withViews ? '✔ Vorlage mit ' + initialDiagrams.length + ' ADMBw-Sichten angelegt (Modus: Leitfaden).' : '✔ Leeres Modell angelegt — im KI-Tab beschreiben oder MDG laden.');
  }

  /* ---------- ADMBw-Leitfaden-Sichten deterministisch aus Elementen befuellen ---------- */
  var DEFAULT_STEREO_TO_VP = {
    Capability: ['C1'], StrategicConstraint: ['C8'], EnterpriseVision: ['C1'], EnterpriseGoal: ['C1'],
    ServiceSpecification: ['S1', 'S2'], ServiceRole: ['S1'], ServiceFunction: ['S4'], ServicePolicy: ['S8'],
    OperationalPerformer: ['L1', 'L2'], OperationalRole: ['L2'], OperationalActivity: ['L4'],
    InformationElement: ['L7'], OperationalConstraint: ['L8'],
    CapabilityConfiguration: ['P1'], System: ['P1', 'P2'], ResourceArtifact: ['P1'], Software: ['P1'],
    Organization: ['P1'], Function: ['P4'], DataElement: ['P7'], ResourceConstraint: ['P8'],
    FunctionalRequirement: ['R7'], NonfunctionalRequirement: ['R7'], BWRequirement: ['R7'],
    Standard: ['A8'], Protocol: ['A8'], DocumentReference: ['A2'], SMEReference: ['A2']
  };
  var LEITFADEN_STEREO_PERSP = [
    ['Architectural', 'Architecture Foundation'], ['Classification', 'Architecture Foundation'],
    ['Standard', 'Architecture Foundation'], ['Protocol', 'Architecture Foundation'],
    ['View', 'Architecture Foundation'], ['Viewpoint', 'Architecture Foundation'],
    ['Concern', 'Architecture Foundation'], ['Finding', 'Architecture Foundation'],
    ['Recommendation', 'Architecture Foundation'], ['DocumentReference', 'Architecture Foundation'],
    ['SMEReference', 'Architecture Foundation'],
    ['Capability', 'Concepts'], ['Enterprise', 'Concepts'], ['WholeLife', 'Concepts'],
    ['ActualEnterprisePhase', 'Concepts'], ['Strategic', 'Concepts'],
    ['Operational', 'Logical Specifications'], ['Information', 'Logical Specifications'],
    ['Service', 'Service Specifications'],
    ['Resource', 'Physical Resource Specifications'], ['System', 'Physical Resource Specifications'],
    ['Software', 'Physical Resource Specifications'], ['Hardware', 'Physical Resource Specifications'],
    ['Organization', 'Physical Resource Specifications'], ['Function', 'Physical Resource Specifications'],
    ['DataElement', 'Physical Resource Specifications'],
    ['Requirement', 'Requirements'], ['FunctionalRequirement', 'Requirements'],
    ['NonfunctionalRequirement', 'Requirements'], ['NonFunctionalRequirement', 'Requirements'],
    ['BWRequirement', 'Requirements']
  ];
  var LEITFADEN_VP_PERSP = {
    A: 'Architecture Foundation', C: 'Concepts', L: 'Logical Specifications',
    S: 'Service Specifications', P: 'Physical Resource Specifications', R: 'Requirements'
  };
  function _leitfadenPerspForStereo(stereo) {
    var s = String(stereo || '');
    for (var i = 0; i < LEITFADEN_STEREO_PERSP.length; i++) {
      if (s.indexOf(LEITFADEN_STEREO_PERSP[i][0]) === 0) return LEITFADEN_STEREO_PERSP[i][1];
    }
    return 'Concepts';
  }
  function populateLeitfadenViews(ir) {
    if (!ir || !(ir.elements || []).length) return;
    var mode = el('ki-sichten') ? el('ki-sichten').value : (S.withViews ? 'leitfaden' : 'ki');
    if (mode === 'aus') { ir.diagrams = []; return; }
    if (mode !== 'leitfaden') return;

    /* 1) Uebergreifende Paketstruktur nach Leitfaden Abbildung 1 anlegen */
    var proj = String(ir.name || 'Architektur').trim() || 'Architektur';
    var startPkg = proj + ' - Startseite';
    var glossarPkg = proj + ' - Glossar';
    var archPkg = proj + ' - Projektarchitektur';
    var pbnPkg = proj + ' - PBN-Architektur';
    var pkgMap = {};
    var newPkgs = [];
    function ensurePkg(name, parent, opts) {
      if (pkgMap[name]) return pkgMap[name];
      var obj = { name: name, parent: parent || '', keep: !!(opts && opts.keep), stereotype: (opts && opts.stereotype) || '' };
      pkgMap[name] = obj;
      newPkgs.push(obj);
      return obj;
    }
    ensurePkg(proj, '', { keep: true });
    ensurePkg(startPkg, proj, { keep: true });
    ensurePkg(glossarPkg, proj, { keep: true });
    ensurePkg('Abkürzungsverzeichnis', glossarPkg, { keep: true });
    ensurePkg(archPkg, proj, { keep: true, stereotype: 'ArchitecturalDescription' });
    var hasElCat = !!(S.mdg && S.mdg.elementStereo && S.mdg.elementStereo.ElementCatalogue);
    ['Concepts', 'Requirements', 'Architecture Foundation', 'Logical Specifications', 'Physical Resource Specifications', 'Service Specifications', 'Modellelementekatalog'].forEach(function (persp) {
      ensurePkg(persp, archPkg, { keep: true, stereotype: persp === 'Modellelementekatalog' ? (hasElCat ? 'ElementCatalogue' : '') : 'ArchitecturalDescription' });
    });
    ['R2', 'R3', 'R7', 'R8', 'Rr'].forEach(function (rc) {
      ensurePkg(rc, 'Requirements', { keep: true });
    });
    ensurePkg(pbnPkg, proj, { keep: true, stereotype: 'ArchitecturalDescription' });

    /* Elemente deterministisch in die passende Leitfaden-Perspektive einsortieren */
    (ir.elements || []).forEach(function (e) {
      var persp = _leitfadenPerspForStereo(e.stereotype);
      e.package = persp;
    });

    /* 2) Leitfaden-Viewpoint-Sichten in ihren Viewpoint-Paketen aufbauen */
    var stereoToVp = {};
    if (S.mdg && S.mdg.toolbox) {
      for (var k in S.mdg.toolbox) {
        var m = String(k).match(/([CSLPRA]r?\d+)/i);
        var code = m ? m[1] : null;
        if (!code) continue;
        (S.mdg.toolbox[k] || []).forEach(function (sname) {
          (stereoToVp[sname] = stereoToVp[sname] || []);
          if (stereoToVp[sname].indexOf(code) < 0) stereoToVp[sname].push(code);
        });
      }
    }
    var byVp = {};
    (ir.elements || []).forEach(function (e) {
      var codes = stereoToVp[e.stereotype] || DEFAULT_STEREO_TO_VP[e.stereotype] || [];
      codes.slice(0, 2).forEach(function (c) {
        (byVp[c] = byVp[c] || []);
        if (byVp[c].indexOf(e.name) < 0 && byVp[c].length < 30) byVp[c].push(e.name);
      });
    });
    var existingByCode = {};
    (ir.diagrams || []).forEach(function (d) {
      if (d.code) existingByCode[d.code] = d;
    });
    Object.keys(byVp).sort().forEach(function (code) {
      var els = byVp[code];
      if (!els.length) return;
      var persp = LEITFADEN_VP_PERSP[String(code).charAt(0).toUpperCase()] || 'Concepts';
      ensurePkg(code, persp, { keep: true });
      if (existingByCode[code]) {
        var target = existingByCode[code];
        target.package = code;
        target.elements = target.elements || [];
        els.forEach(function (en) {
          if (target.elements.indexOf(en) < 0 && target.elements.length < 30) target.elements.push(en);
        });
      } else {
        var vpInfo = (window.ADMBW_DATA && ADMBW_DATA.vp && ADMBW_DATA.vp[code]) || null;
        ir.diagrams.push({
          name: code + ' : ' + proj + ' : ' + (vpInfo ? vpInfo.n : code),
          package: code,
          code: code,
          elements: els
        });
      }
    });
    /* Bestehende KI-Diagramme ohne Code ebenfalls unter Projektarchitektur erhalten */
    (ir.diagrams || []).forEach(function (d) {
      if (!d.package || !pkgMap[d.package]) {
        var p = d.code ? (LEITFADEN_VP_PERSP[String(d.code).charAt(0).toUpperCase()] || archPkg) : archPkg;
        d.package = p;
      }
    });
    ir.packages = newPkgs;
  }

  /* ---------- Datei-Anhänge verarbeiten ---------- */
  function readFileText(f) {
    return new Promise(function (res, rej) {
      var rd = new FileReader();
      rd.onload = function () { res(rd.result); };
      rd.onerror = function () { rej(new Error('Lesefehler: ' + f.name)); };
      rd.readAsText(f);
    });
  }
  function readFileB64(f) {
    return new Promise(function (res, rej) {
      var rd = new FileReader();
      rd.onload = function () { res(String(rd.result).split(',')[1] || String(rd.result)); };
      rd.onerror = function () { rej(new Error('Lesefehler: ' + f.name)); };
      rd.readAsDataURL(f);
    });
  }
  function _docxTableToMarkdown(tbl) {
    var trs = tbl.getElementsByTagNameNS('*', 'tr');
    if (!trs.length) trs = tbl.getElementsByTagName('w:tr');
    var rows = [];
    for (var i = 0; i < trs.length; i++) {
      var tcs = trs[i].getElementsByTagNameNS('*', 'tc');
      if (!tcs.length) tcs = trs[i].getElementsByTagName('w:tc');
      var row = [];
      for (var j = 0; j < tcs.length; j++) {
        var ps = tcs[j].getElementsByTagNameNS('*', 'p');
        if (!ps.length) ps = tcs[j].getElementsByTagName('w:p');
        var cellText = [];
        for (var k = 0; k < ps.length; k++) {
          var t = (ps[k].textContent || '').trim();
          if (t) cellText.push(t);
        }
        row.push(cellText.join(' ').replace(/\|/g, '\\|').replace(/\r?\n/g, ' '));
      }
      if (row.length) rows.push(row);
    }
    if (!rows.length) return '';
    var maxCols = 0;
    rows.forEach(function (r) { if (r.length > maxCols) maxCols = r.length; });
    if (!maxCols) return '';
    rows = rows.map(function (r) {
      while (r.length < maxCols) r.push('');
      return r;
    });
    var out = ['| ' + rows[0].join(' | ') + ' |', '| ' + Array(maxCols).fill('---').join(' | ') + ' |'];
    for (var ri = 1; ri < rows.length; ri++) {
      out.push('| ' + rows[ri].join(' | ') + ' |');
    }
    return out.join('\n');
  }

  function _docxNodesToText(container) {
    var paras = [];
    var children = container.childNodes;
    for (var i = 0; i < children.length; i++) {
      var node = children[i];
      var localName = node.localName || (node.nodeName || '').replace(/^w:/, '');
      if (localName === 'p') {
        var t = (node.textContent || '').trim();
        if (t) paras.push(t);
      } else if (localName === 'tbl') {
        var mdTbl = _docxTableToMarkdown(node);
        if (mdTbl) paras.push(mdTbl);
      } else if (node.hasChildNodes && node.hasChildNodes()) {
        var sub = _docxNodesToText(node);
        if (sub) paras.push(sub);
      }
    }
    return paras.join('\n\n');
  }

  function extractDocx(buf) {
    return new Promise(function (res, rej) {
      if (typeof JSZip === 'undefined') { rej(new Error('JSZip fehlt — Word-Auswertung nicht verfügbar.')); return; }
      JSZip.loadAsync(buf).then(function (zip) {
        var f = zip.file('word/document.xml');
        if (!f) { rej(new Error('Keine word/document.xml im Word-Dokument')); return; }

        var imgTasks = [];
        var mediaFiles = zip.file(/^word\/media\/.+/i);
        mediaFiles.forEach(function (mf) {
          var mName = mf.name.split('/').pop();
          var mime = /\.png$/i.test(mName) ? 'image/png' : (/\.webp$/i.test(mName) ? 'image/webp' : (/\.gif$/i.test(mName) ? 'image/gif' : 'image/jpeg'));
          imgTasks.push(mf.async('base64').then(function (b64) {
            return { type: 'image', mime: mime, b64: b64, name: mName };
          }));
        });

        var xmlFiles = [f];
        zip.file(/^word\/(header\d+|footer\d+|footnotes|endnotes)\.xml$/i).forEach(function (xf) {
          xmlFiles.push(xf);
        });

        Promise.all(xmlFiles.map(function (xf) { return xf.async('string'); })).then(function (xmlStrings) {
          var parser = new DOMParser();
          var allText = [];
          xmlStrings.forEach(function (xmlStr) {
            try {
              var dom = parser.parseFromString(xmlStr, 'application/xml');
              var txt = _docxNodesToText(dom.documentElement);
              if (txt) allText.push(txt);
            } catch (e) { }
          });
          Promise.all(imgTasks).then(function (extractedImages) {
            res({
              text: allText.join('\n\n').substring(0, 120000),
              images: extractedImages || []
            });
          }, function () {
            res({ text: allText.join('\n\n').substring(0, 120000), images: [] });
          });
        }, rej);
      }, rej);
    });
  }
  function extractPdf(buf) {
    return new Promise(function (res, rej) {
      if (typeof pdfjsLib === 'undefined') { rej(new Error('pdf.js fehlt — PDF-Auswertung nicht verfügbar.')); return; }
      try {
        if (window.PDFJS_WORKER_B64) {
          var raw = atob(window.PDFJS_WORKER_B64);
          var bytes = new Uint8Array(raw.length);
          for (var bi = 0; bi < raw.length; bi++) bytes[bi] = raw.charCodeAt(bi);
          pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([bytes], { type: 'application/javascript' }));
        }
      } catch (e) { }
      pdfjsLib.getDocument({ data: buf }).promise.then(function (pdf) {
        var pages = [], i;
        for (i = 1; i <= pdf.numPages; i++) pages.push(pdf.getPage(i));
        Promise.all(pages).then(function (pl) {
          Promise.all(pl.map(function (p) { return p.getTextContent(); })).then(function (tcs) {
            var out = tcs.map(function (tc) { return tc.items.map(function (it) { return it.str; }).join(' '); }).join('\n\n');
            res(out.substring(0, 120000));
          }, rej);
        }, rej);
      }, rej);
    });
  }

  /* ---------- Multimodale Eingabe sammeln ---------- */
  function collectParts(files) {
    var tasks = [];
    for (var i = 0; i < files.length; i++) (function (f) {
      var ext = (f.name.match(/\.([a-z0-9]+)$/i) || [])[1] ? f.name.toLowerCase() : '';
      if (/\.(txt|md|markdown|log|csv|tsv|json)$/i.test(f.name)) {
        tasks.push(readFileText(f).then(function (t) {
          return { type: 'text', text: '=== DOKUMENT: ' + f.name + ' ===\n' + t.substring(0, 120000) };
        }));
      } else if (/\.docx$/i.test(f.name)) {
        tasks.push(f.arrayBuffer().then(function (ab) {
          return extractDocx(ab).then(function (res) {
            var items = [{ type: 'text', text: '=== WORD-DOKUMENT: ' + f.name + ' ===\n' + res.text }];
            if (res.images && res.images.length) {
              res.images.forEach(function (im) { items.push(im); });
            }
            return items;
          }).catch(function (e) { return [{ type: 'text', text: '=== WORD-DOKUMENT: ' + f.name + ' (NICHT LESBAR: ' + e.message + ') ===' }]; });
        }));
      } else if (/\.pdf$/i.test(f.name)) {
        tasks.push(f.arrayBuffer().then(function (ab) {
          return extractPdf(ab).then(function (t) {
            return [{ type: 'text', text: '=== PDF: ' + f.name + ' ===\n' + t.substring(0, 120000) }];
          }).catch(function (e) { return [{ type: 'text', text: '=== PDF: ' + f.name + ' (NICHT LESBAR: ' + e.message + ') ===' }]; });
        }));
      } else if (/\.(png|jpe?g|webp|gif)$/i.test(f.name)) {
        tasks.push(readFileB64(f).then(function (b64) {
          var mime = /\.png$/i.test(f.name) ? 'image/png' : (/\.webp$/i.test(f.name) ? 'image/webp' : (/\.gif$/i.test(f.name) ? 'image/gif' : 'image/jpeg'));
          return [{ type: 'image', mime: mime, b64: b64, name: f.name }];
        }));
      } else if (/\.(m4a|mp3|wav|ogg|aac)$/i.test(f.name)) {
        tasks.push(Promise.resolve([{ type: 'audio', file: f, name: f.name }]));
      } else {
        tasks.push(Promise.resolve([{ type: 'text', text: '=== DATEI ' + f.name + ' (unbekanntes Format, übersprungen) ===' }]));
      }
    })(files[i]);
    return Promise.all(tasks).then(function (results) {
      var flat = [];
      results.forEach(function (r) {
        if (Array.isArray(r)) flat.push.apply(flat, r);
        else flat.push(r);
      });
      return flat;
    });
  }

  /* ---------- Text-Extraktion aus Bildern erfolgt durch das Vision-Modell (image_url) ---------- */

  function preflightText(text, grenze) {
    var s = String(text || '');
    var nulls = (s.match(/\x00/g) || []).length;
    var clean = nulls ? s.replace(/\x00/g, '') : s;
    var toks = clean.match(/\S+/g) || [];
    var singles = 0;
    for (var i = 0; i < toks.length; i++) {
      if (toks[i].length === 1 && /[A-Za-zÄÖÜäöüß]/.test(toks[i])) singles++;
    }
    var ratio = toks.length ? singles / toks.length : 0;
    var batches = Math.max(1, Math.ceil(clean.length / Math.max(600, grenze || 12000)));
    var warns = [];
    if (nulls) warns.push(nulls + ' Null-Byte(s) bereinigt');
    if (toks.length >= 40 && ratio > 0.35) warns.push('Viele Einzelbuchstaben (' + Math.round(ratio * 100) + ' %) — PDF-Export pruefen');
    return { clean: clean, chars: clean.length, batches: batches, warnings: warns };
  }

  function synthesizeCrossBatchConnectors(ir, set) {
    var els = (ir && ir.elements) ? ir.elements : [];
    if (els.length < 4 || !set || !set.key) return Promise.resolve(0);
    statusMsg('⏳ Querverbindungen zwischen Abschnitten werden ergänzt …');
    var ordered = els.slice(0, 120);
    var byName = {};
    ordered.forEach(function (e) { if (e && e.name) byName[String(e.name).toLowerCase()] = e; });
    var inv = ordered.map(function (e) {
      return '- ' + e.name + ' «' + (e.stereotype || '') + '»' + (e.source_ref ? ' [' + e.source_ref + ']' : '');
    }).join('\n');
    var prompt = 'Verbinde diese bereits extrahierten ADMBw/NAFv4-Architekturelemente über Kapitelgrenzen hinweg.\n' +
      'Regeln:\n1. Nutze AUSSCHLIESSLICH exakt die unten gelisteten Elementnamen (nichts erfinden).\n' +
      '2. Bilde eindeutige, MDG-konforme Beziehungen (ServiceProvision, Exhibits, ServiceDependency, CapabilityGeneralization, IsCapableToPerform, Consumes, ActsUpon, OperationalExchange, ResourceExchange, Implements, Satisfy, RealiseRequirement, ConformsTo).\n' +
      '3. Antworte NUR mit JSON: {"connectors":[{"from":"...","to":"...","stereotype":"...","notes":"..."}]}\n\n' +
      'Elemente:\n' + inv;
    return chatComplete(set, [{ role: 'user', content: prompt }], { maxTokens: 4096 }).then(function (raw) {
      var parsed = null;
      try {
        var clean = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        parsed = JSON.parse(clean);
      } catch (e) { return 0; }
      var list = parsed && Array.isArray(parsed.connectors) ? parsed.connectors : [];
      var existing = {};
      (ir.connectors || []).forEach(function (c) {
        existing[(String(c.from || '') + '|' + String(c.to || '') + '|' + String(c.stereotype || '')).toLowerCase()] = true;
      });
      var added = 0;
      list.forEach(function (c) {
        if (!c) return;
        var a = String(c.from || c.source || '').trim();
        var b = String(c.to || c.target || '').trim();
        var st = String(c.stereotype || '').trim();
        if (!a || !b || !st || a.toLowerCase() === b.toLowerCase()) return;
        var ea = byName[a.toLowerCase()], eb = byName[b.toLowerCase()];
        if (!ea || !eb) return;
        if (S.mdg && S.mdg.connectorStereo && !S.mdg.connectorStereo[st]) return;
        var key = (ea.name + '|' + eb.name + '|' + st).toLowerCase();
        if (existing[key]) return;
        existing[key] = true;
        ir.connectors.push({
          from: ea.name,
          to: eb.name,
          stereotype: st,
          type: 'Dependency',
          notes: String(c.notes || ('Querverbindung ' + ea.name + ' -> ' + eb.name)),
          source_ref: ea.source_ref || eb.source_ref || ''
        });
        added++;
      });
      return added;
    }).catch(function () { return 0; });
  }

  /* ---------- KI.generate ---------- */
  function generate() {
    if (S.busy) return;
    var set = saveSettings();
    if (!set.key) { statusMsg('⚠ Bitte API-Schlüssel eintragen (Abschnitt 3).'); return; }
    if (!requireMdg()) return;
    var promptText = el('ki-prompt').value.trim();
    var files = el('ki-files').files || [];
    if (!promptText && !files.length) { statusMsg('⚠ Beschreibung eingeben und/oder Dateien anhängen.'); return; }
    S.lastPrompt = promptText;
    S.busy = true;
    el('ki-gen-btn').disabled = true;
    statusMsg('⏳ Modell wird generiert …');
    var voc = mdgVocab();
    var ruleText = mdgRuleText();
    var prof = ctxProfile();
    var inv = (S.templateInv && !el('ki-clearmodel').checked) ? S.templateInv : '';
    var sysMsg = systemPrompt(voc, ruleText, prof.compact) + (inv ? '\n' + inv : '') + catalogInventory(prof.catalogLimit);
    var userParts = [{ type: 'text', text: promptText || 'Bitte extrahiere das Architekturmodell aus den beigefügten Dokumenten/Bildern.' }];
    collectParts(files).then(function (parts) {
      var images = parts.filter(function (p) { return p.type === 'image'; });
      var audios = parts.filter(function (p) { return p.type === 'audio'; });
      var texts = parts.filter(function (p) { return p.type === 'text'; });
      texts.forEach(function (t) { userParts.push({ type: 'text', text: t.text }); });
      /* Audio: transkribieren (optionales STT) */
      var audioChain = Promise.resolve();
      if (audios.length) {
        if (!set.stt) { userParts.push({ type: 'text', text: '=== AUDIO: ' + audios.map(function (a) { return a.name; }).join(', ') + ' (STT nicht konfiguriert — übergangen) ===' }); }
        else {
          audios.forEach(function (a) {
            audioChain = audioChain.then(function () {
              var fd = new FormData();
              fd.append('file', a.file);
              fd.append('model', set.stt);
              return fetch(set.base.replace(/\/+$/, '') + '/audio/transcriptions', { method: 'POST', headers: { 'Authorization': 'Bearer ' + set.key }, body: fd })
                .then(function (r) { return r.json(); })
                .then(function (j) {
                  var t = j.text || (j.error && j.error.message) || '';
                  userParts.push({ type: 'text', text: '=== SPRACHNOTIZ ' + a.name + ' ===\n' + t });
                }).catch(function () { userParts.push({ type: 'text', text: '=== SPRACHNOTIZ ' + a.name + ' (STT fehlgeschlagen) ===' }); });
            });
          });
        }
      }
      return audioChain.then(function () {
        var gesamtRaw = userParts.filter(function (p) { return p.type === 'text'; }).map(function (p) { return p.text; }).join('\n\n');
        var grenze = teilGrenze();
        var pf = preflightText(gesamtRaw, grenze);
        var gesamt = pf.clean;
        S._lastMultiBatch = pf.batches > 1;
        statusMsg('⏳ Preflight: ' + pf.chars + ' Zeichen, ~' + pf.batches + ' Abschnitt(e)' +
          (pf.warnings.length ? ' · ⚠ ' + pf.warnings.join('; ') : '') + ' …');
        if (images.length) {
          if (!set.vision) { statusMsg('⚠ Bilder angehängt — bitte Vision-Modell konfigurieren (Abschnitt 2).'); throw new Error('vision-needed'); }
          userParts.push({ type: 'text', text: 'Zusätzlich sind Bilder beigefügt (Whiteboard/Diagramm). Binde deren Inhalte in das Modell ein.' });
          images.forEach(function (im) { userParts.push({ type: 'image_url', image_url: { url: 'data:' + im.mime + ';base64,' + im.b64 } }); });
          if (gesamt.length > grenze) {
            return inTeilenHolen(set, sysMsg, gesamt, grenze, pauseSekunden(), images);
          }
          return chatComplete(set, [{ role: 'system', content: sysMsg }, { role: 'user', content: userParts }], { model: set.vision || set.model });
        }
        /* Lange Beschreibungen in Abschnitten auswerten -- sonst schneidet
           das Antwortlimit das Modell ab, und der Rest fehlt still. */
        window.__EAM_LAST_SOURCE_TEXT = gesamt;
        var nummeriert = gesamt;
        if (typeof EAMMDG !== 'undefined' && EAMMDG.evaluateCoverage) {
          var initCov = EAMMDG.evaluateCoverage({ elements: [], connectors: [] }, gesamt);
          if (initCov && initCov.quellen) {
            window.__EAM_LAST_QUELLEN = initCov.quellen;
            var abs = (initCov.quellen.absaetze || initCov.quellen.segments || []);
            if (abs.length) {
              nummeriert = abs.map(function (a, idx) {
                var id = a.id || a.ref || ('D1-S' + (idx + 1));
                var txt = a.text || a.inhalt || '';
                return '[' + id + '] ' + txt;
              }).join('\n\n');
            }
          }
        }
        if (nummeriert.length > grenze) {
          return inTeilenHolen(set, sysMsg, nummeriert, grenze, pauseSekunden());
        }
        return chatComplete(set, [{ role: 'system', content: sysMsg }, { role: 'user', content: nummeriert }], { maxTokens: prof.maxTokens })
          .catch(function (e) {
            var zuLang = /Tokenlimit|finish_reason=length|context[_ ]?length|maximum context|too many tokens|max_tokens|prompt is too long/i.test(e && e.message ? e.message : '');
            if (!zuLang || gesamt.length < 600) throw e;
            var compactSys = systemPrompt(voc, ruleText, true) + catalogInventory(Math.min(prof.catalogLimit, 40));
            return inTeilenHolen(set, compactSys, gesamt, Math.max(600, Math.floor(gesamt.length / 2)), pauseSekunden());
          });
      });
    }).then(function (content) {
      var ir = parseAndNormalize(content, voc);
      var katalogBericht = applyCatalog(ir);
      var bericht = null;
      var anknuepfen = el('ki-continue') ? el('ki-continue').checked : true;
      if (anknuepfen && S.model && (S.model.elements || []).length) {
        var zusammen = mergeModels(S.model, ir);
        ir = zusammen.ir;
        bericht = zusammen.bericht;
      }
      var crossPass = (S._lastMultiBatch && (ir.elements || []).length >= 4)
        ? synthesizeCrossBatchConnectors(ir, set)
        : Promise.resolve(0);
      return crossPass.then(function () {
        populateLeitfadenViews(ir);
        ir.validation = validateModel(ir);
        ir.mdgCoverage = mdgCoverage(ir);
        S.model = ir;
        S.bytes = null;
        startChat(ir, voc);
        renderResult(ir, voc);
        syncToApp(true);
        var vn = (ir.validation && ir.validation.viol) ? ir.validation.viol.length : 0;
        statusMsg('✔ Modell: ' + ir.elements.length + ' Elemente, ' + ir.connectors.length + ' Beziehungen' +
          (katalogBericht.katalog ? ' — ' + katalogBericht.katalog + ' aus dem Katalog übernommen' : '') +
          (bericht ? ' — ' + bericht.neu + ' neu, ' + bericht.zusammengefuehrt + ' zusammengeführt, ' +
            bericht.kanten_neu + ' neue Kanten' + (bericht.kanten_doppelt ? ', ' + bericht.kanten_doppelt + ' doppelte verworfen' : '') : '') + '.' +
          (vn ? ' ⛔ ' + vn + ' MDG-Verstoß/Verstöße — Export gesperrt (korrigieren oder „Trotzdem exportieren“).' : ' ✅ Alle Beziehungen MDG-konform — Export frei.'));
      });
    }).catch(function (e) {
      if (e.message !== 'vision-needed') statusMsg('⚠ ' + e.message);
    }).then(function () {
      S.busy = false;
      el('ki-gen-btn').disabled = false;
    });
  }

  /* ---------- JSON parsen + normalisieren + ADMBw-Konformitaet ---------- */
  function parseAndNormalize(content, voc) {
    var j;
    try { j = JSON.parse(content); }
    catch (e) {
      var m = String(content).match(/\{[\s\S]*\}/);
      if (!m) throw new Error('KI-Antwort enthielt kein JSON.');
      try { j = JSON.parse(m[0]); } catch (e2) { throw new Error('KI-Antwort war kein gültiges JSON.'); }
    }
    j = j || {};
    var ir = { name: String(j.name || 'KI-Architektur').substring(0, 120), beschreibung: String(j.beschreibung || ''), packages: [], elements: [], connectors: [], diagrams: [], warnings: [] };

    /* Pakete */
    var pkgNames = [];
    (j.packages || []).forEach(function (p) {
      var n = String(p && p.name || '').trim();
      if (n && pkgNames.indexOf(n) < 0) { pkgNames.push(n); ir.packages.push({ name: n, parent: String(p.parent || '').trim() || null }); }
    });
    if (ir.packages.length === 0) ir.packages.push({ name: ir.name, parent: null });

    /* Elemente */
    var nameIdx = {}, allowed = voc.els;
    (j.elements || []).forEach(function (e) {
      var n = String(e && e.name || '').trim();
      var st = String(e && e.stereotype || '').trim();
      if (!n) return;
      if (nameIdx[n] != null) { ir.warnings.push('Doppelter Elementname „' + n + '“ — zusammengefasst.'); return; }
      if (st && allowed.indexOf(st) < 0) { ir.warnings.push('„' + n + '“: Stereotyp „' + st + '“ ist nicht im ADMBw-Katalog — wird trotzdem übernommen.'); }
      var pkg = String(e.package || '').trim() || ir.packages[0].name;
      nameIdx[n] = ir.elements.length;
      ir.elements.push({ name: n, stereotype: st || 'Class', type: stereotypeType(st || 'Class'), package: pkg, note: String(e.note || '').substring(0, 2000), origin: String(e.origin || '').trim(), source_ref: String(e.source_ref || '').trim() });
    });
    if (!ir.elements.length) throw new Error('Die KI hat keine Elemente extrahiert — bitte Beschreibung präzisieren.');

    /* Beziehungen */
    (j.connectors || []).forEach(function (c) {
      var a = String(c && c.from || '').trim(), b = String(c && c.to || '').trim();
      if (a === b) return;
      if (nameIdx[a] == null || nameIdx[b] == null) { ir.warnings.push('Beziehung „' + a + ' → ' + b + '“: Element nicht gefunden — übersprungen.'); return; }
      var st = String(c && c.stereotype || 'Association').trim();
      if (st && voc.rels.indexOf(st) < 0) ir.warnings.push('Beziehungsstereotyp „' + st + '“ ist nicht im ADMBw-Katalog.');
      ir.connectors.push({ from: a, to: b, stereotype: st || 'Association', type: REL_TO_CONNECTOR[st] || 'Association', name: String(c && c.name || '').substring(0, 255) });
    });

    /* Sichten */
    (j.diagrams || []).forEach(function (d) {
      var nm = String(d && d.name || '').trim();
      var els = (d && d.elements || []).map(function (x) { return String(x).trim(); }).filter(function (x) { return x && nameIdx[x] != null; });
      if (!nm) return;
      ir.diagrams.push({ name: nm.substring(0, 255), package: String(d.package || '').trim() || ir.packages[0].name, elements: els, code: (String(d.code || '').match(/^[CSLPA]R?\d/)) ? String(d.code).trim() : null });
    });

    /* ADMBw-Abdeckung berechnen */
    var vp = (window.ADMBW_DATA && ADMBW_DATA.vp) || {};
    var coverage = {};
    ir.elements.forEach(function (e) {
      for (var code in vp) {
        if (!vp.hasOwnProperty(code)) continue;
        if ((vp[code].els || []).indexOf(e.stereotype) >= 0) coverage[code] = (coverage[code] || 0) + 1;
      }
    });
    ir.coverage = coverage;
    return ir;
  }

  /* ---------- Ergebnis-Rendering ---------- */
  function renderResult(ir, voc) {
    el('ki-output').style.display = 'block';
    var hasMdgCov = !!(ir.mdgCoverage && Object.keys(ir.mdgCoverage).length);
    var coverage = hasMdgCov ? ir.mdgCoverage : ir.coverage;
    var codes = Object.keys(coverage || {}).sort();
    var covLabel = hasMdgCov ? 'MDG-Viewpoints' : 'ADMBw-Abdeckung';
    var statHtml = '<b>' + esc(ir.name) + '</b> · ' + ir.elements.length + ' Elemente · ' + ir.connectors.length + ' Beziehungen · ' + ir.packages.length + ' Pakete · ' + ir.diagrams.length + ' Sichten' +
      '<br><span class="dim">' + covLabel + ': ' + codes.length + ' Viewpoints angesprochen (' + (codes.length ? codes.join(', ') : 'keine') + ')</span>';
    if (ir.validation && !ir.validation.noMdg) {
      var v = ir.validation;
      statHtml += '<br><span class="' + (v.viol.length ? 'ki-bad' : 'ki-good') + '" title="Prüft alle Beziehungen gegen die erlaubten Quellen/Ziele der geladenen MDG.">🔍 MDG-Validierung: ' + v.ok + '/' + v.total + ' Beziehungen konform' +
        (v.free ? ' · ' + v.free + ' ohne Regel' : '') +
        (v.unknown ? ' · ' + v.unknown + ' unbekannt' : '') +
        (v.viol.length ? ' · 🚫 ' + v.viol.length + ' VERSTOSS' : ' · ✅ alle geprüften Beziehungen regelkonform') + '</span>';
    }
    var connectedSet = {};
    (ir.connectors || []).forEach(function (c) {
      if (c && c.from) connectedSet[c.from] = true;
      if (c && c.to) connectedSet[c.to] = true;
    });
    var orphanEls = (ir.elements || []).filter(function (e) { return e && e.name && !connectedSet[e.name]; });
    if (orphanEls.length) {
      statHtml += '<br><span style="color:#b45309;cursor:help" title="Waisen sind Elemente ohne Beziehung zu anderen Elementen. Kein Export-Blocker — sie können per KI nachvernetzt oder bewusst stehen gelassen werden.">⚠ ' + orphanEls.length + ' verwaiste Element(e) (Waisen, ohne Beziehung)</span> ' +
        '<button type="button" class="btn-sm" style="margin-left:6px;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;font-weight:600" title="Startet einen gezielten KI-Lauf, um diese isolierten Elemente MDG-konform mit bestehenden Elementen zu verbinden." onclick="KI.connectOrphans()">🔗 Waisen per KI vernetzen</button>';
    }
    if (ir.beschreibung) statHtml += '<br><span class="dim">' + esc(ir.beschreibung) + '</span>';
    el('ki-stats').innerHTML = statHtml;

    var list = [];
    ir.packages.forEach(function (p) {
      var els = ir.elements.filter(function (e) { return e.package === p.name; });
      if (!els.length) return;
      list.push('<div class="ki-pkg"><b>📦 ' + esc(p.name) + '</b> <span class="dim">(' + els.length + ')</span></div>');
      list.push('<div class="ki-els">' + els.map(function (e) {
        return '<span class="ki-el" title="' + esc(e.stereotype) + '">' + esc(e.name) + ' <span class="dim">«' + esc(e.stereotype) + '»</span></span>';
      }).join('') + '</div>');
    });
    if (ir.connectors.length) {
      list.push('<div class="ki-pkg"><b>🔗 Beziehungen (' + ir.connectors.length + ')</b></div>');
      list.push('<div class="ki-els">' + ir.connectors.slice(0, 40).map(function (c) {
        return '<span class="ki-el dim">' + esc(c.from) + ' → ' + esc(c.to) + ' «' + esc(c.stereotype) + '»</span>';
      }).join('') + (ir.connectors.length > 40 ? ' <span class="dim">…</span>' : '') + '</div>');
    }
    if (ir.validation && ir.validation.viol && ir.validation.viol.length) {
      list.push('<div class="ki-pkg"><b>🚫 MDG-Verstöße (' + ir.validation.viol.length + ')</b></div>');
      list.push('<div class="ki-els">' + ir.validation.viol.map(function (x) {
        return '<span class="ki-el bad">' + esc(x.from) + ' -«' + esc(x.stereotype) + '»→ ' + esc(x.to) + '<br><span class="dim">' + esc(x.why) + '</span></span>';
      }).join('') + '</div>');
    }
    /* Export-Sperre: Warnbox + Override-Checkbox nur bei Verstößen zeigen */
    var violN = (ir.validation && ir.validation.viol) ? ir.validation.viol.length : 0;
    var expWarn = el('ki-export-warn');
    if (expWarn) {
      if (violN) {
        expWarn.style.display = 'block';
        expWarn.innerHTML = '<b>⛔ ' + violN + ' MDG-Verstoß/Verstöße — der .qea-Export ist gesperrt</b>, bis das Modell korrigiert ist (Dialog „Verfeinern“) oder „Trotzdem exportieren“ aktiviert wird. ' +
          '<button type="button" class="btn-sm amber" style="margin-left:8px" onclick="if(typeof openRepairPreviewModal===\'function\'){openRepairPreviewModal();}else{openQsModal();}">🔧 Regelbasierte Auto-Reparatur</button>';
      } else {
        expWarn.style.display = 'none';
        expWarn.innerHTML = '';
      }
    }
    var expLbl = el('ki-export-override-lbl');
    if (expLbl) expLbl.style.display = violN ? 'inline-block' : 'none';
    if (ir.warnings.length) {
      list.push('<div class="ki-pkg"><b>⚠ Hinweise (' + ir.warnings.length + ')</b></div>');
      list.push('<div class="ki-els">' + ir.warnings.slice(0, 12).map(function (w) { return '<span class="ki-el warn">' + esc(w) + '</span>'; }).join('') + '</div>');
    }
    el('ki-list').innerHTML = list.join('');
    el('ki-report-out').style.display = 'none';
    el('ki-report-out').innerHTML = '';
  }

  /* ---------- Standard-Elementekatalog (StEKa/Modellelementekatalog) ----------
     Der Katalog liegt als .qea vor. Gelesen werden nur Paketnamen und die
     Elemente (Name, Stereotyp, ea_guid). Getroffene Elemente uebernehmen die
     Katalog-Kennung und das Katalog-Paket; nur neue Elemente werden abgeleitet.
     Damit gilt im Browser derselbe Grundsatz wie im Python-Weg: eine
     Katalog-GUID wird nachgeschlagen, nie berechnet. */
  function catalogKey(name, stereotype) {
    return String(name || '').trim().toLowerCase() + '\u0000' + String(stereotype || '').trim().toLowerCase();
  }

  function applyCatalog(ir) {
    var katalog = S.katalog;
    if (!katalog || !katalog.length) return { katalog: 0, neu: 0 };
    var idx = {}, namen = {}, i, e, treffer;
    for (i = 0; i < katalog.length; i++) {
      e = katalog[i];
      var k = catalogKey(e.name, e.stereotype);
      if (idx[k] == null) idx[k] = e;
      if (namen[e.name.toLowerCase()] == null) namen[e.name.toLowerCase()] = [];
      namen[e.name.toLowerCase()].push(e);
    }
    var vorhandenePakete = {}, zaehler = { katalog: 0, neu: 0 };
    (ir.packages || []).forEach(function (p) { vorhandenePakete[String(p.name || '')] = true; });
    function paketkette(pfad) {
      var teile = String(pfad || '').split('/'), aktuell = '';
      for (var j = 0; j < teile.length; j++) {
        aktuell = aktuell ? aktuell + '/' + teile[j] : teile[j];
        if (aktuell && !vorhandenePakete[aktuell]) {
          ir.packages.push({ name: aktuell, parent: j ? teile.slice(0, j).join('/') : null });
          vorhandenePakete[aktuell] = true;
        }
      }
    }
      (ir.elements || []).forEach(function (el) {
      treffer = idx[catalogKey(el.name, el.stereotype)];
      if (!treffer) {
        var liste = namen[String(el.name || '').toLowerCase()] || [];
        treffer = liste.length === 1 ? liste[0] : null;
      }
      if (!treffer) { zaehler.neu++; return; }
      el.guid = treffer.guid;
      if (treffer.stereotype) el.stereotype = treffer.stereotype;
      if (treffer.type && !el.type) el.type = treffer.type;
      if (treffer.note && !el.note) el.note = treffer.note;
      if (treffer.tags && Object.keys(treffer.tags).length) {
        el.tags = el.tags || {};
        for (var tk in treffer.tags) {
          if (Object.prototype.hasOwnProperty.call(treffer.tags, tk)) {
            if (el.tags[tk] == null) el.tags[tk] = treffer.tags[tk];
          }
        }
      }
      if (treffer.xref_tags && Object.keys(treffer.xref_tags).length) {
        el.xref_tags = el.xref_tags || {};
        for (var xk in treffer.xref_tags) {
          if (Object.prototype.hasOwnProperty.call(treffer.xref_tags, xk)) {
            if (el.xref_tags[xk] == null) el.xref_tags[xk] = treffer.xref_tags[xk];
          }
        }
      }
      if (treffer.package) {
        el.package = treffer.package;
        paketkette(treffer.package);
      }
      zaehler.katalog++;
    });
    return zaehler;
  }

  function catalogInventory(limit) {
    if (!S.katalog || !S.katalog.length) return '';
    var grenze = limit || 300, zeilen = [];
    for (var i = 0; i < Math.min(S.katalog.length, grenze); i++) {
      var e = S.katalog[i];
      zeilen.push('- ' + e.name + ' «' + e.stereotype + '»');
    }
    return '\nSTANDARDELEMENTE AUS DEM KATALOG (Namen unveraendert verwenden):\n' + zeilen.join('\n');
  }

  function loadCatalogBytes(buffer) {
    return ensureSql().then(function (SQL) {
      var db = new SQL.Database(new Uint8Array(buffer));
      var pfade = {}, eltern = {};
      var st = db.prepare('SELECT Package_ID, Name, Parent_ID FROM t_package');
      while (st.step()) {
        var r = st.getAsObject();
        pfade[r.Package_ID] = String(r.Name || '');
        eltern[r.Package_ID] = Number(r.Parent_ID || 0);
      }
      st.free();
      function pfad(pid) {
        var teile = [], seen = {};
        while (pid && !seen[pid]) { seen[pid] = true; if (pfade[pid]) teile.push(pfade[pid]); pid = eltern[pid] || 0; }
        return teile.reverse().join('/');
      }
      var tagsByOid = {};
      try {
        var stp = db.prepare('SELECT Object_ID, Property, Value FROM t_objectproperties');
        while (stp.step()) {
          var rp = stp.getAsObject();
          var oidP = Number(rp.Object_ID || 0), prp = String(rp.Property || '').trim();
          if (oidP && prp) {
            if (!tagsByOid[oidP]) tagsByOid[oidP] = {};
            tagsByOid[oidP][prp] = rp.Value == null ? '' : String(rp.Value);
          }
        }
        stp.free();
      } catch (e) { }
      var xrefByGuid = {};
      try {
        var stx = db.prepare("SELECT Name, Description, Client FROM t_xref WHERE Name = 'CustomProperties'");
        while (stx.step()) {
          var rx = stx.getAsObject();
          var cg = String(rx.Client || '').trim().toUpperCase();
          var desc = String(rx.Description || '');
          if (!cg || !desc) continue;
          desc.split('@ENDPROP;').forEach(function (blk) {
            if (blk.indexOf('@NAME=') === -1) return;
            var nm = blk.split('@NAME=')[1].split('@ENDNAME;')[0].trim();
            var vl = blk.indexOf('@VALU=') !== -1 ? blk.split('@VALU=')[1].split('@ENDVALU;')[0] : '';
            if (nm) {
              if (!xrefByGuid[cg]) xrefByGuid[cg] = {};
              xrefByGuid[cg][nm] = vl;
            }
          });
        }
        stx.free();
      } catch (e) { }
      var eintraege = [];
      var so = db.prepare("SELECT Object_ID, Name, Stereotype, Object_Type, Note, ea_guid, Package_ID FROM t_object WHERE Object_Type <> 'Package' AND Name IS NOT NULL AND Name <> ''");
      while (so.step()) {
        var o = so.getAsObject();
        var guid = String(o.ea_guid || '').trim();
        if (!guid) continue;
        var oidK = Number(o.Object_ID || 0);
        eintraege.push({
          name: String(o.Name).trim(),
          stereotype: String(o.Stereotype || '').trim(),
          type: String(o.Object_Type || 'Class').trim() || 'Class',
          note: String(o.Note || ''),
          guid: guid,
          package: pfad(Number(o.Package_ID || 0)),
          tags: tagsByOid[oidK] || {},
          xref_tags: xrefByGuid[guid.toUpperCase()] || {}
        });
      }
      so.free();
      db.close();
      if (!eintraege.length) throw new Error('keine Elemente im Katalog');
      eintraege.sort(function (a, b) {
        return (a.stereotype + '|' + a.name).localeCompare(b.stereotype + '|' + b.name);
      });
      S.katalog = eintraege;
      return { anzahl: eintraege.length };
    });
  }

  function pickCatalog() {
    var inp = el('ki-katalog-file');
    if (!inp) return;
    inp.value = '';
    inp.click();
  }

  /* ---------- Modelle zusammenlegen (Wiederverwendung ueber Laeufe) ----------
     Gegenstueck zu --modell in der Python-Fassung: gleicher Name und gleicher
     Stereotyp bleiben eine Zeile, auch wenn das Element im neuen Lauf unter
     einem anderen Paket steht. Kanten werden auf die vorhandenen Endpunkte
     umgeschluesselt, doppelte Kanten verworfen. */
  function mergeKey(name, stereotype) {
    return String(name || '').trim().toLowerCase() + '\u0000' + String(stereotype || '').trim().toLowerCase();
  }

  function mergeModels(ziel, neu) {
    var bericht = { neu: 0, zusammengefuehrt: 0, kanten_neu: 0, kanten_doppelt: 0, pakete_neu: 0, sichten_neu: 0 };
    if (!ziel) return { ir: neu, bericht: bericht };
    var ir = {
      name: ziel.name || neu.name,
      beschreibung: ziel.beschreibung || neu.beschreibung || '',
      packages: [], elements: [], connectors: [], diagrams: [], warnings: []
    };
    var i, e, key, treffer;

    /* Pakete: gleicher Name = gleiches Paket */
    var pkgIdx = {};
    (ziel.packages || []).forEach(function (p) {
      var k = String(p.name || '').trim().toLowerCase();
      if (!k || pkgIdx[k] != null) return;
      pkgIdx[k] = ir.packages.length;
      ir.packages.push({ name: p.name, parent: p.parent || null });
    });
    (neu.packages || []).forEach(function (p) {
      var k = String(p.name || '').trim().toLowerCase();
      if (!k || pkgIdx[k] != null) return;
      pkgIdx[k] = ir.packages.length;
      ir.packages.push({ name: p.name, parent: p.parent || null });
      bericht.pakete_neu++;
    });

    /* Elemente: Schluessel Name + Stereotyp, ueber alle Pakete */
    var elIdx = {}, namen = {};
    function merke(e2, idx) {
      var k = mergeKey(e2.name, e2.stereotype);
      if (elIdx[k] == null) elIdx[k] = idx;
      if (namen[e2.name] == null) namen[e2.name] = e2.stereotype;
    }
    (ziel.elements || []).forEach(function (e2) {
      var kopie = {
        name: e2.name, stereotype: e2.stereotype, type: e2.type,
        package: e2.package, note: e2.note || '', origin: e2.origin || '',
        guid: e2.guid || '',
        tags: e2.tags ? Object.assign({}, e2.tags) : undefined,
        xref_tags: e2.xref_tags ? Object.assign({}, e2.xref_tags) : undefined
      };
      merke(kopie, ir.elements.length);
      ir.elements.push(kopie);
    });
    (neu.elements || []).forEach(function (e2) {
      key = mergeKey(e2.name, e2.stereotype);
      if (elIdx[key] != null) {
        treffer = ir.elements[elIdx[key]];
        if (!treffer.note && e2.note) treffer.note = e2.note;
        if (!treffer.guid && e2.guid) treffer.guid = e2.guid;
        if (e2.tags) {
          treffer.tags = Object.assign({}, e2.tags, treffer.tags || {});
        }
        if (e2.xref_tags) {
          treffer.xref_tags = Object.assign({}, e2.xref_tags, treffer.xref_tags || {});
        }
        bericht.zusammengefuehrt++;
        return;
      }
      var kopie = {
        name: e2.name, stereotype: e2.stereotype, type: e2.type,
        package: e2.package, note: e2.note || '', origin: e2.origin || '',
        guid: e2.guid || '',
        tags: e2.tags ? Object.assign({}, e2.tags) : undefined,
        xref_tags: e2.xref_tags ? Object.assign({}, e2.xref_tags) : undefined
      };
      merke(kopie, ir.elements.length);
      ir.elements.push(kopie);
      bericht.neu++;
    });

    /* Kanten: Endpunkte ueber den Namen, Doppelungen verwerfen */
    var kantenIdx = {};
    function kantenSchluessel(c2) {
      return [String(c2.from || '').trim().toLowerCase(), String(c2.to || '').trim().toLowerCase(),
        String(c2.stereotype || '').trim().toLowerCase()].join('\u0000');
    }
    function kanteUebernehmen(c2) {
      if (namen[c2.from] == null || namen[c2.to] == null) {
        ir.warnings.push('Beziehung „' + c2.from + ' → ' + c2.to + '“: Element nicht gefunden — übersprungen.');
        return;
      }
      var k = kantenSchluessel(c2);
      if (kantenIdx[k] != null) { bericht.kanten_doppelt++; return; }
      kantenIdx[k] = ir.connectors.length;
      ir.connectors.push({
        from: c2.from, to: c2.to, stereotype: c2.stereotype,
        type: c2.type, name: c2.name || ''
      });
    }
    (ziel.connectors || []).forEach(kanteUebernehmen);
    bericht.kanten_neu = ir.connectors.length;
    (neu.connectors || []).forEach(kanteUebernehmen);
    bericht.kanten_neu = ir.connectors.length - bericht.kanten_neu;

    /* Sichten: gleicher Name wird ergaenzt, nicht doppelt angelegt */
    var sichtIdx = {};
    (ziel.diagrams || []).forEach(function (d2) {
      var k = String(d2.name || '').trim().toLowerCase();
      if (!k || sichtIdx[k] != null) return;
      sichtIdx[k] = ir.diagrams.length;
      ir.diagrams.push({ name: d2.name, package: d2.package, elements: (d2.elements || []).slice(), code: d2.code || null });
    });
    (neu.diagrams || []).forEach(function (d2) {
      var k = String(d2.name || '').trim().toLowerCase();
      if (!k) return;
      if (sichtIdx[k] != null) {
        var da = ir.diagrams[sichtIdx[k]], gesehen = {};
        da.elements.forEach(function (n2) { gesehen[n2] = true; });
        (d2.elements || []).forEach(function (n2) { if (!gesehen[n2]) { gesehen[n2] = true; da.elements.push(n2); } });
        return;
      }
      sichtIdx[k] = ir.diagrams.length;
      ir.diagrams.push({ name: d2.name, package: d2.package, elements: (d2.elements || []).slice(), code: d2.code || null });
      bericht.sichten_neu++;
    });

    /* Warnungen: ohne Doppelungen */
    var warnungIdx = {};
    (ziel.warnings || []).concat(neu.warnings || []).forEach(function (w) {
      if (warnungIdx[w]) return;
      warnungIdx[w] = true;
      ir.warnings.push(w);
    });
    return { ir: ir, bericht: bericht };
  }

  /* ---------- Export: .qea bauen (sql.js) ---------- */
  function ensureSql() {
    if (S.sqlP) return S.sqlP;
    S.sqlP = new Promise(function (resolve, reject) {
      if (typeof initSqlJs !== 'function') { reject(new Error('SQLite-Engine fehlt im Build.')); return; }
      var b64 = window.SQLJS_WASM_B64 || '';
      var bin = atob(b64), n = bin.length, u8 = new Uint8Array(n), i;
      for (i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
      initSqlJs({ wasmBinary: u8.buffer }).then(resolve, function () {
        var url = URL.createObjectURL(new Blob([u8], { type: 'application/wasm' }));
        initSqlJs({ locateFile: function () { return url; } }).then(resolve, reject);
      });
    });
    return S.sqlP;
  }
  /* Kennung aus dem Inhalt: gleiches Element, gleiche GUID -- ueber Exporte
     und Sitzungen hinweg. Grundlage ist der Schluessel (Paketpfad | Stereotyp |
     Name), wie ihn das Python-Werkzeug bildet. Faellt SHA-256 aus, wird
     gewuerfelt; das Ergebnis bleibt dann wenigstens innerhalb des Laufs stabil. */
  function stableGuid(seed) {
    try {
      var bytes = new TextEncoder().encode(seed);
      var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
      var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
      var bitLen = bytes.length * 8;
      var withPad = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
      withPad.set(bytes);
      withPad[bytes.length] = 0x80;
      var dl = withPad.length;
      withPad[dl - 1] = bitLen & 0xff; withPad[dl - 2] = (bitLen >> 8) & 0xff;
      withPad[dl - 3] = (bitLen >> 16) & 0xff; withPad[dl - 4] = (bitLen >> 24) & 0xff;
      var w = new Array(64);
      for (var off = 0; off < dl; off += 64) {
        for (var i = 0; i < 16; i++) {
          w[i] = (withPad[off + i * 4] << 24) | (withPad[off + i * 4 + 1] << 16) |
                 (withPad[off + i * 4 + 2] << 8) | withPad[off + i * 4 + 3];
        }
        for (i = 16; i < 64; i++) {
          var s0 = (rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) | 0;
          var s1 = (rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)) | 0;
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], hh = H[7];
        for (i = 0; i < 64; i++) {
          var S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) | 0;
          var ch = ((e & f) ^ (~e & g)) | 0;
          var t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
          var S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) | 0;
          var maj = ((a & b) ^ (a & c) ^ (b & c)) | 0;
          var t2 = (S0 + maj) | 0;
          hh = g; g = f; f = e; e = (d + t1) | 0;
          d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + hh) | 0;
      }
      var hex = '';
      for (i = 0; i < 8; i++) hex += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
      hex = hex.substring(0, 32).toUpperCase();
      return '{' + hex.substring(0, 8) + '-' + hex.substring(8, 12) + '-' + hex.substring(12, 16) +
        '-' + hex.substring(16, 20) + '-' + hex.substring(20) + '}';
    } catch (err) {
      return newGuid();
    }
  }
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  /* Kennung eines Elements: aus der Herkunft (Katalogeintrag), sonst aus dem
     Inhalt. Katalogelemente behalten damit ihre Kennung, auch wenn sie in ein
     anderes Paket wandern (Labeled-Tree-Abgleich). */
  function elementGuid(ir, e) {
    /* Woertlich: eine geaenderte Schreibweise waere fuer den Versionsabgleich
       eine andere Kennung. */
    if (e && e.guid) return String(e.guid).trim();
    if (e && e.origin) return stableGuid('katalog:' + e.origin);
    return stableGuid(String(e.package || '') + '|' + String(e.stereotype || '') + '|' + String(e.name || ''));
  }

  function newGuid() {
    var h = '0123456789ABCDEF', g = '';
    for (var i = 0; i < 32; i++) g += h[Math.floor(Math.random() * 16)];
    return '{' + g.substring(0, 8) + '-' + g.substring(8, 12) + '-' + g.substring(12, 16) + '-' + g.substring(16, 20) + '-' + g.substring(20) + '}';
  }
  function nowStr() {
    var d = new Date();
    function p(x) { return (x < 10 ? '0' : '') + x; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function escSql(db, s) {
    /* Parameter über prepare/bind statt String-Escaping */
    return s;
  }

  /* Viewpoint einer Sicht: zuerst aus dem Namen ("C1 : ..."), sonst die
     Sichtart, deren Elementarten die meisten Elemente der Sicht abdecken.
     Ohne Zuordnung fehlt der Sicht im Werkzeug die Viewpoint-Kennung. */
  function sichtCode(d, vp) {
    var m = /^\s*([A-Z][0-9])\b/.exec(String(d.name || ''));
    if (m && vp[m[1]]) return m[1];
    var arten = {};
    ((S.model && S.model.elements) || []).forEach(function (e) { arten[e.name] = e.stereotype; });
    var best = '', bestN = 0;
    Object.keys(vp).sort().forEach(function (k) {
      var els = vp[k].els || [];
      var n = (d.elements || []).filter(function (nm) { return els.indexOf(arten[nm]) >= 0; }).length;
      if (n > bestN) { best = k; bestN = n; }
    });
    return best;
  }

  var EA17_FULL_DDL = "CREATE TABLE IF NOT EXISTS t_attribute ( Object_ID INTEGER NULL DEFAULT 0, Name TEXT NULL COLLATE NOCASE, Scope TEXT NULL COLLATE NOCASE, Stereotype TEXT NULL COLLATE NOCASE, Containment TEXT NULL COLLATE NOCASE, IsStatic INTEGER NULL DEFAULT 0, IsCollection INTEGER NULL DEFAULT 0, IsOrdered INTEGER NULL DEFAULT 0, AllowDuplicates INTEGER NULL DEFAULT 0, LowerBound TEXT NULL COLLATE NOCASE, UpperBound TEXT NULL COLLATE NOCASE, Container TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Derived TEXT NULL COLLATE NOCASE, ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Pos INTEGER NULL, GenOption TEXT NULL COLLATE NOCASE, Length INTEGER NULL, Precision INTEGER NULL, Scale INTEGER NULL, Const INTEGER NULL, Style TEXT NULL COLLATE NOCASE, Classifier TEXT NULL COLLATE NOCASE, 'Default' TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, StyleEx TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_attributeconstraints ( Object_ID INTEGER NULL DEFAULT 0, 'Constraint' TEXT NOT NULL COLLATE NOCASE, AttName TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, ID INTEGER NOT NULL, CONSTRAINT pk_attributeconstraints PRIMARY KEY ('Constraint',ID) );\nCREATE TABLE IF NOT EXISTS t_attributetag ( PropertyID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, ElementID INTEGER NULL DEFAULT 0, Property TEXT NULL COLLATE NOCASE, VALUE TEXT NULL COLLATE NOCASE, NOTES TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_authors ( AuthorName TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Roles TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_cardinality ( Cardinality TEXT NOT NULL COLLATE NOCASE PRIMARY KEY );\nCREATE TABLE IF NOT EXISTS t_category ( CategoryID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, NOTES TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_clients ( Name TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Organisation TEXT NULL COLLATE NOCASE, Phone1 TEXT NULL COLLATE NOCASE, Phone2 TEXT NULL COLLATE NOCASE, Mobile TEXT NULL COLLATE NOCASE, Fax TEXT NULL COLLATE NOCASE, Email TEXT NULL COLLATE NOCASE, Roles TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_complexitytypes ( Complexity TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, NumericWeight INTEGER NULL DEFAULT 0 );\nCREATE TABLE IF NOT EXISTS t_connector ( Connector_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Direction TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Connector_Type TEXT NULL COLLATE NOCASE, SubType TEXT NULL COLLATE NOCASE, SourceCard TEXT NULL COLLATE NOCASE, SourceAccess TEXT NULL COLLATE NOCASE, SourceElement TEXT NULL COLLATE NOCASE, DestCard TEXT NULL COLLATE NOCASE, DestAccess TEXT NULL COLLATE NOCASE, DestElement TEXT NULL COLLATE NOCASE, SourceRole TEXT NULL COLLATE NOCASE, SourceRoleType TEXT NULL COLLATE NOCASE, SourceRoleNote TEXT NULL COLLATE NOCASE, SourceContainment TEXT NULL COLLATE NOCASE, SourceIsAggregate INTEGER NULL DEFAULT 0, SourceIsOrdered INTEGER NULL DEFAULT 0, SourceQualifier TEXT NULL COLLATE NOCASE, DestRole TEXT NULL COLLATE NOCASE, DestRoleType TEXT NULL COLLATE NOCASE, DestRoleNote TEXT NULL COLLATE NOCASE, DestContainment TEXT NULL COLLATE NOCASE, DestIsAggregate INTEGER NULL DEFAULT 0, DestIsOrdered INTEGER NULL DEFAULT 0, DestQualifier TEXT NULL COLLATE NOCASE, Start_Object_ID INTEGER NULL DEFAULT 0, End_Object_ID INTEGER NULL DEFAULT 0, Top_Start_Label TEXT NULL COLLATE NOCASE, Top_Mid_Label TEXT NULL COLLATE NOCASE, Top_End_Label TEXT NULL COLLATE NOCASE, Btm_Start_Label TEXT NULL COLLATE NOCASE, Btm_Mid_Label TEXT NULL COLLATE NOCASE, Btm_End_Label TEXT NULL COLLATE NOCASE, Start_Edge INTEGER NULL DEFAULT 0, End_Edge INTEGER NULL DEFAULT 0, PtStartX INTEGER NULL DEFAULT 0, PtStartY INTEGER NULL DEFAULT 0, PtEndX INTEGER NULL DEFAULT 0, PtEndY INTEGER NULL DEFAULT 0, SeqNo INTEGER NULL DEFAULT 0, HeadStyle INTEGER NULL DEFAULT 0, LineStyle INTEGER NULL DEFAULT 0, RouteStyle INTEGER NULL DEFAULT 0, IsBold INTEGER NULL DEFAULT 0, LineColor INTEGER NULL DEFAULT 0, Stereotype TEXT NULL COLLATE NOCASE, VirtualInheritance TEXT NULL COLLATE NOCASE, LinkAccess TEXT NULL COLLATE NOCASE, PDATA1 TEXT NULL COLLATE NOCASE, PDATA2 TEXT NULL COLLATE NOCASE, PDATA3 TEXT NULL COLLATE NOCASE, PDATA4 TEXT NULL COLLATE NOCASE, PDATA5 TEXT NULL COLLATE NOCASE, DiagramID INTEGER NULL DEFAULT 0, ea_guid TEXT NULL COLLATE NOCASE, SourceConstraint TEXT NULL COLLATE NOCASE, DestConstraint TEXT NULL COLLATE NOCASE, SourceIsNavigable INTEGER NULL, DestIsNavigable INTEGER NULL, IsRoot INTEGER NULL, IsLeaf INTEGER NULL, IsSpec INTEGER NULL, SourceChangeable TEXT NULL COLLATE NOCASE, DestChangeable TEXT NULL COLLATE NOCASE, SourceTS TEXT NULL COLLATE NOCASE, DestTS TEXT NULL COLLATE NOCASE, StateFlags TEXT NULL COLLATE NOCASE, ActionFlags TEXT NULL COLLATE NOCASE, IsSignal INTEGER NULL, IsStimulus INTEGER NULL, DispatchAction TEXT NULL COLLATE NOCASE, Target2 INTEGER NULL, StyleEx TEXT NULL COLLATE NOCASE, SourceStereotype TEXT NULL COLLATE NOCASE, DestStereotype TEXT NULL COLLATE NOCASE, SourceStyle TEXT NULL COLLATE NOCASE, DestStyle TEXT NULL COLLATE NOCASE, EventFlags TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_connectorconstraint ( ConnectorID INTEGER NOT NULL DEFAULT 0, 'Constraint' TEXT NOT NULL COLLATE NOCASE, ConstraintType TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_connectorconstraint PRIMARY KEY (ConnectorID,'Constraint') );\nCREATE TABLE IF NOT EXISTS t_connectortag ( PropertyID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, ElementID INTEGER NULL DEFAULT 0, Property TEXT NULL COLLATE NOCASE, VALUE TEXT NULL COLLATE NOCASE, NOTES TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_connectortypes ( Connector_Type TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_constants ( ConstantName TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ConstantValue TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_constrainttypes ( 'Constraint' TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_datatypes ( Type TEXT NULL COLLATE NOCASE, ProductName TEXT NULL COLLATE NOCASE, DataType TEXT NULL COLLATE NOCASE, Size INTEGER NULL, MaxLen INTEGER NULL, MaxPrec INTEGER NULL, MaxScale INTEGER NULL DEFAULT 0, DefaultLen INTEGER NULL, DefaultPrec INTEGER NULL, DefaultScale INTEGER NULL, User INTEGER NULL, PDATA1 TEXT NULL COLLATE NOCASE, PDATA2 TEXT NULL COLLATE NOCASE, PDATA3 TEXT NULL COLLATE NOCASE, PDATA4 TEXT NULL COLLATE NOCASE, HasLength TEXT NULL COLLATE NOCASE, GenericType TEXT NULL COLLATE NOCASE, DatatypeID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT );\nCREATE TABLE IF NOT EXISTS t_diagram ( Diagram_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Package_ID INTEGER NULL DEFAULT 1, ParentID INTEGER NULL DEFAULT 0, Diagram_Type TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, Version TEXT NULL DEFAULT '1.0' COLLATE NOCASE, Author TEXT NULL COLLATE NOCASE, ShowDetails INTEGER NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, Stereotype TEXT NULL COLLATE NOCASE, AttPub INTEGER NOT NULL DEFAULT 1, AttPri INTEGER NOT NULL DEFAULT 1, AttPro INTEGER NOT NULL DEFAULT 1, Orientation TEXT NULL DEFAULT 'P' COLLATE NOCASE, cx INTEGER NULL DEFAULT 0, cy INTEGER NULL DEFAULT 0, Scale INTEGER NULL DEFAULT 100, CreatedDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, ModifiedDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, HTMLPath TEXT NULL COLLATE NOCASE, ShowForeign INTEGER NOT NULL DEFAULT 1, ShowBorder INTEGER NOT NULL DEFAULT 1, ShowPackageContents INTEGER NOT NULL DEFAULT 1, PDATA TEXT NULL COLLATE NOCASE, Locked INTEGER NOT NULL DEFAULT 0, ea_guid TEXT NULL COLLATE NOCASE, TPos INTEGER NULL, Swimlanes TEXT NULL COLLATE NOCASE, StyleEx TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_diagramlinks ( DiagramID INTEGER NULL, ConnectorID INTEGER NULL DEFAULT 0, Geometry TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, Hidden INTEGER NOT NULL DEFAULT 0, Path TEXT NULL COLLATE NOCASE, Instance_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT );\nCREATE TABLE IF NOT EXISTS t_diagramobjects ( Diagram_ID INTEGER NULL DEFAULT 0, Object_ID INTEGER NULL DEFAULT 0, RectTop INTEGER NULL DEFAULT 0, RectLeft INTEGER NULL DEFAULT 0, RectRight INTEGER NULL DEFAULT 0, RectBottom INTEGER NULL DEFAULT 0, Sequence INTEGER NULL DEFAULT 0, ObjectStyle TEXT NULL COLLATE NOCASE, Instance_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT );\nCREATE TABLE IF NOT EXISTS t_diagramtypes ( Diagram_Type TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Name TEXT NULL COLLATE NOCASE, Package_ID INTEGER NULL DEFAULT 0 );\nCREATE TABLE IF NOT EXISTS t_document ( DocID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, DocName TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, ElementID TEXT NOT NULL COLLATE NOCASE, ElementType TEXT NOT NULL COLLATE NOCASE, StrContent TEXT NULL COLLATE NOCASE, BinContent BLOB NULL, DocType TEXT NULL COLLATE NOCASE, Author TEXT NULL COLLATE NOCASE, Version TEXT NULL COLLATE NOCASE, IsActive INTEGER NULL DEFAULT 1, Sequence INTEGER NULL DEFAULT 0, DocDate TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_ecf ( ECFID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 1, Value REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_efforttypes ( EffortType TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_files ( FileID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, AppliesTo TEXT NULL COLLATE NOCASE, Category TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, File TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, FileDate TEXT NULL COLLATE NOCASE, FileSize INTEGER NULL );\nCREATE TABLE IF NOT EXISTS t_genopt ( AppliesTo TEXT NULL COLLATE NOCASE, Option TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_glossary ( Term TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Meaning TEXT NULL COLLATE NOCASE, GlossaryID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT );\nCREATE TABLE IF NOT EXISTS t_html ( Type TEXT NULL COLLATE NOCASE, Template TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_image ( ImageID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Image BLOB NULL );\nCREATE TABLE IF NOT EXISTS t_implement ( Type TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_issues ( Issue TEXT NULL COLLATE NOCASE, IssueDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Owner TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Resolver TEXT NULL COLLATE NOCASE, DateResolved TEXT NULL COLLATE NOCASE, Resolution TEXT NULL COLLATE NOCASE, IssueID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Category TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, Severity TEXT NULL COLLATE NOCASE, IssueType TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_lists ( ListID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Category TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, NVal INTEGER NULL, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_mainttypes ( MaintType TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_method ( Object_ID INTEGER NOT NULL DEFAULT 0, Name TEXT NOT NULL COLLATE NOCASE, Scope TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, CONSTRAINT pk_method PRIMARY KEY (Object_ID,Name) );\nCREATE TABLE IF NOT EXISTS t_metrictypes ( Metric TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_object ( Object_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Object_Type TEXT NULL COLLATE NOCASE, Diagram_ID INTEGER NULL DEFAULT 0, Name TEXT NULL COLLATE NOCASE, Alias TEXT NULL COLLATE NOCASE, Author TEXT NULL COLLATE NOCASE, Version TEXT NULL DEFAULT '1.0' COLLATE NOCASE, Note TEXT NULL COLLATE NOCASE, Package_ID INTEGER NULL DEFAULT 0, Stereotype TEXT NULL COLLATE NOCASE, NType INTEGER NULL DEFAULT 0, Complexity TEXT NULL DEFAULT '2' COLLATE NOCASE, Effort INTEGER NULL DEFAULT 0, Style TEXT NULL COLLATE NOCASE, Backcolor INTEGER NULL DEFAULT 0, BorderStyle INTEGER NULL DEFAULT 0, BorderWidth INTEGER NULL DEFAULT 0, Fontcolor INTEGER NULL DEFAULT 0, Bordercolor INTEGER NULL DEFAULT 0, CreatedDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, ModifiedDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, Abstract TEXT NULL COLLATE NOCASE, Tagged INTEGER NULL DEFAULT 0, PDATA1 TEXT NULL COLLATE NOCASE, PDATA2 TEXT NULL COLLATE NOCASE, PDATA3 TEXT NULL COLLATE NOCASE, PDATA4 TEXT NULL COLLATE NOCASE, PDATA5 TEXT NULL COLLATE NOCASE, Concurrency TEXT NULL COLLATE NOCASE, Visibility TEXT NULL COLLATE NOCASE, Persistence TEXT NULL COLLATE NOCASE, Cardinality TEXT NULL COLLATE NOCASE, GenType TEXT NULL COLLATE NOCASE, GenFile TEXT NULL COLLATE NOCASE, Header1 TEXT NULL COLLATE NOCASE, Header2 TEXT NULL COLLATE NOCASE, Phase TEXT NULL COLLATE NOCASE, Scope TEXT NULL COLLATE NOCASE, GenOption TEXT NULL COLLATE NOCASE, GenLinks TEXT NULL COLLATE NOCASE, Classifier INTEGER NULL, ea_guid TEXT NULL COLLATE NOCASE, ParentID INTEGER NULL, RunState TEXT NULL COLLATE NOCASE, Classifier_guid TEXT NULL COLLATE NOCASE, TPos INTEGER NULL, IsRoot INTEGER NULL DEFAULT 0, IsLeaf INTEGER NULL DEFAULT 0, IsSpec INTEGER NULL DEFAULT 0, IsActive INTEGER NULL DEFAULT 0, StateFlags TEXT NULL COLLATE NOCASE, PackageFlags TEXT NULL COLLATE NOCASE, Multiplicity TEXT NULL COLLATE NOCASE, StyleEx TEXT NULL COLLATE NOCASE, ActionFlags TEXT NULL COLLATE NOCASE, EventFlags TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_objectconstraint ( Object_ID INTEGER NOT NULL DEFAULT 0, 'Constraint' TEXT NOT NULL COLLATE NOCASE, ConstraintType TEXT NOT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectconstraint PRIMARY KEY (Object_ID,ConstraintType,'Constraint') );\nCREATE TABLE IF NOT EXISTS t_objecteffort ( Object_ID INTEGER NOT NULL DEFAULT 0, Effort TEXT NOT NULL COLLATE NOCASE, EffortType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objecteffort PRIMARY KEY (Object_ID,Effort) );\nCREATE TABLE IF NOT EXISTS t_objectfiles ( Object_ID INTEGER NOT NULL DEFAULT 0, FileName TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Note TEXT NULL COLLATE NOCASE, FileSize TEXT NULL COLLATE NOCASE, FileDate TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectfiles PRIMARY KEY (Object_ID,FileName) );\nCREATE TABLE IF NOT EXISTS t_objectmetrics ( Object_ID INTEGER NOT NULL DEFAULT 0, Metric TEXT NOT NULL COLLATE NOCASE, MetricType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectmetrics PRIMARY KEY (Object_ID,Metric) );\nCREATE TABLE IF NOT EXISTS t_objectproblems ( Object_ID INTEGER NOT NULL DEFAULT 0, Problem TEXT NOT NULL COLLATE NOCASE, ProblemType TEXT NOT NULL COLLATE NOCASE, DateReported TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, ProblemNotes TEXT NULL COLLATE NOCASE, ReportedBy TEXT NULL COLLATE NOCASE, ResolvedBy TEXT NULL COLLATE NOCASE, DateResolved TEXT NULL COLLATE NOCASE, Version TEXT NULL COLLATE NOCASE, ResolverNotes TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, Severity TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectproblems PRIMARY KEY (Object_ID,ProblemType,Problem) );\nCREATE TABLE IF NOT EXISTS t_objectproperties ( PropertyID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Object_ID INTEGER NULL DEFAULT 0, Property TEXT NULL COLLATE NOCASE, Value TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_objectrequires ( ReqID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Object_ID INTEGER NULL DEFAULT 0, Requirement TEXT NULL COLLATE NOCASE, ReqType TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Stability TEXT NULL COLLATE NOCASE, Difficulty TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, LastUpdate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_objectresource ( Object_ID INTEGER NOT NULL DEFAULT 0, Resource TEXT NOT NULL COLLATE NOCASE, Role TEXT NOT NULL COLLATE NOCASE, Time REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, PercentComplete INTEGER NULL DEFAULT 0, DateStart TEXT NULL COLLATE NOCASE, DateEnd TEXT NULL COLLATE NOCASE, History TEXT NULL COLLATE NOCASE, ExpectedHours INTEGER NULL DEFAULT 0, ActualHours INTEGER NULL DEFAULT 0, CONSTRAINT pk_objectresource PRIMARY KEY (Object_ID,Resource,Role) );\nCREATE TABLE IF NOT EXISTS t_objectrisks ( Object_ID INTEGER NOT NULL DEFAULT 0, Risk TEXT NOT NULL COLLATE NOCASE, RiskType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectrisks PRIMARY KEY (Object_ID,Risk) );\nCREATE TABLE IF NOT EXISTS t_objectscenarios ( Object_ID INTEGER NOT NULL DEFAULT 0, Scenario TEXT NOT NULL COLLATE NOCASE, ScenarioType TEXT NULL COLLATE NOCASE, EValue REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, XMLContent TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objectscenarios PRIMARY KEY (Object_ID,Scenario) );\nCREATE TABLE IF NOT EXISTS t_objecttests ( Object_ID INTEGER NOT NULL DEFAULT 0, Test TEXT NOT NULL COLLATE NOCASE, TestClass INTEGER NOT NULL DEFAULT 0, TestType TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, InputData TEXT NULL COLLATE NOCASE, AcceptanceCriteria TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, DateRun TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Results TEXT NULL COLLATE NOCASE, RunBy TEXT NULL COLLATE NOCASE, CheckBy TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objecttests PRIMARY KEY (Object_ID,Test,TestClass) );\nCREATE TABLE IF NOT EXISTS t_objecttrx ( Object_ID INTEGER NOT NULL DEFAULT 0, TRX TEXT NOT NULL COLLATE NOCASE, TRXType TEXT NOT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_objecttrx PRIMARY KEY (Object_ID,TRXType,TRX) );\nCREATE TABLE IF NOT EXISTS t_objecttypes ( Object_Type TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, DesignObject INTEGER NULL, ImageID INTEGER NULL DEFAULT 0 );\nCREATE TABLE IF NOT EXISTS t_ocf ( ObjectType TEXT NULL COLLATE NOCASE, ComplexityWeight REAL NULL DEFAULT 0 );\nCREATE TABLE IF NOT EXISTS t_operation ( OperationID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Object_ID INTEGER NULL DEFAULT 0, Name TEXT NULL COLLATE NOCASE, Scope TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, ReturnArray TEXT NULL COLLATE NOCASE, Stereotype TEXT NULL COLLATE NOCASE, IsStatic TEXT NULL COLLATE NOCASE, Concurrency TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Behaviour TEXT NULL COLLATE NOCASE, Abstract TEXT NULL COLLATE NOCASE, GenOption TEXT NULL COLLATE NOCASE, Synchronized TEXT NULL COLLATE NOCASE, Pos INTEGER NULL, Const INTEGER NULL, Style TEXT NULL COLLATE NOCASE, Pure INTEGER NULL DEFAULT 0, Throws TEXT NULL COLLATE NOCASE, Classifier TEXT NULL COLLATE NOCASE, Code TEXT NULL COLLATE NOCASE, IsRoot INTEGER NULL DEFAULT 0, IsLeaf INTEGER NULL DEFAULT 0, IsQuery INTEGER NULL DEFAULT 0, StateFlags TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, StyleEx TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_operationparams ( OperationID INTEGER NOT NULL DEFAULT 0, Name TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, 'Default' TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Pos INTEGER NULL DEFAULT 0, Const INTEGER NULL, Style TEXT NULL COLLATE NOCASE, Kind TEXT NULL COLLATE NOCASE, Classifier TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, StyleEx TEXT NULL COLLATE NOCASE, CONSTRAINT pk_operationparams PRIMARY KEY (OperationID,Name) );\nCREATE TABLE IF NOT EXISTS t_operationposts ( OperationID INTEGER NOT NULL DEFAULT 0, PostCondition TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_operationposts PRIMARY KEY (OperationID,PostCondition) );\nCREATE TABLE IF NOT EXISTS t_operationpres ( OperationID INTEGER NOT NULL DEFAULT 0, PreCondition TEXT NOT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_operationpres PRIMARY KEY (OperationID,PreCondition) );\nCREATE TABLE IF NOT EXISTS t_operationtag ( PropertyID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, ElementID INTEGER NULL DEFAULT 0, Property TEXT NULL COLLATE NOCASE, VALUE TEXT NULL COLLATE NOCASE, NOTES TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_package ( Package_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Parent_ID INTEGER NULL DEFAULT 0, CreatedDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, ModifiedDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, XMLPath TEXT NULL COLLATE NOCASE, IsControlled INTEGER NULL DEFAULT 0, LastLoadDate TEXT NULL COLLATE NOCASE, LastSaveDate TEXT NULL COLLATE NOCASE, Version TEXT NULL COLLATE NOCASE, Protected INTEGER NULL DEFAULT 0, PkgOwner TEXT NULL COLLATE NOCASE, UMLVersion TEXT NULL COLLATE NOCASE, UseDTD INTEGER NULL DEFAULT 0, LogXML INTEGER NULL DEFAULT 0, CodePath TEXT NULL COLLATE NOCASE, Namespace TEXT NULL COLLATE NOCASE, TPos INTEGER NULL, PackageFlags TEXT NULL COLLATE NOCASE, BatchSave INTEGER NULL, BatchLoad INTEGER NULL );\nCREATE TABLE IF NOT EXISTS t_palette ( PaletteID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_paletteitem ( PaletteID INTEGER NULL, ItemID INTEGER NULL );\nCREATE TABLE IF NOT EXISTS t_phase ( PhaseID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, PhaseName TEXT NULL COLLATE NOCASE, PhaseNotes TEXT NULL COLLATE NOCASE, PhaseStyle TEXT NULL COLLATE NOCASE, StartDate TEXT NULL COLLATE NOCASE, EndDate TEXT NULL COLLATE NOCASE, PhaseContent TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_primitives ( Datatype TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_problemtypes ( ProblemType TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_projectroles ( Role TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_propertytypes ( Property TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_requiretypes ( Requirement TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_resources ( Name TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Organisation TEXT NULL COLLATE NOCASE, Phone1 TEXT NULL COLLATE NOCASE, Phone2 TEXT NULL COLLATE NOCASE, Mobile TEXT NULL COLLATE NOCASE, Fax TEXT NULL COLLATE NOCASE, Email TEXT NULL COLLATE NOCASE, Roles TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_risktypes ( Risk TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_roleconstraint ( ConnectorID INTEGER NOT NULL DEFAULT 0, 'Constraint' TEXT NOT NULL COLLATE NOCASE, ConnectorEnd TEXT NOT NULL COLLATE NOCASE, ConstraintType TEXT NOT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, CONSTRAINT pk_roleconstraint PRIMARY KEY (ConnectorID,'Constraint',ConnectorEnd,ConstraintType) );\nCREATE TABLE IF NOT EXISTS t_rtf ( Type TEXT NULL COLLATE NOCASE, Template TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_rtfreport ( TemplateID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, RootPackage INTEGER NULL DEFAULT 0, Filename TEXT NULL COLLATE NOCASE, Details INTEGER NULL DEFAULT 0, ProcessChildren INTEGER NULL DEFAULT 0, ShowDiagrams INTEGER NULL DEFAULT 0, Heading TEXT NULL COLLATE NOCASE, Requirements INTEGER NULL DEFAULT 0, Associations INTEGER NULL DEFAULT 0, Scenarios INTEGER NULL DEFAULT 0, ChildDiagrams INTEGER NULL DEFAULT 0, Attributes INTEGER NULL DEFAULT 0, Methods INTEGER NULL DEFAULT 0, ImageType INTEGER NULL DEFAULT 0, Paging INTEGER NULL DEFAULT 0, Intro TEXT NULL COLLATE NOCASE, Resources INTEGER NULL DEFAULT 1, Constraints INTEGER NULL DEFAULT 1, Tagged INTEGER NULL DEFAULT 0, ShowTag INTEGER NULL DEFAULT 0, ShowAlias INTEGER NULL DEFAULT 0, PDATA1 TEXT NULL COLLATE NOCASE, PDATA2 TEXT NULL COLLATE NOCASE, PDATA3 TEXT NULL COLLATE NOCASE, PDATA4 TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_rules ( RuleID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, RuleName TEXT NULL COLLATE NOCASE, RuleType TEXT NULL COLLATE NOCASE, RuleActive INTEGER NULL DEFAULT 0, ErrorMsg TEXT NULL COLLATE NOCASE, Flags TEXT NULL COLLATE NOCASE, RuleOCL TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, RuleXML TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_scenariotypes ( ScenarioType TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_script ( ScriptID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, ScriptCategory TEXT NULL COLLATE NOCASE, ScriptName TEXT NULL COLLATE NOCASE, ScriptAuthor TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Script TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secgroup ( GroupID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, GroupName TEXT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secgrouppermission ( GroupID TEXT NOT NULL COLLATE NOCASE, PermissionID INTEGER NOT NULL DEFAULT 0, CONSTRAINT pk_secgrouppermission PRIMARY KEY (GroupID,PermissionID) );\nCREATE TABLE IF NOT EXISTS t_seclocks ( UserID TEXT NULL COLLATE NOCASE, GroupID TEXT NULL COLLATE NOCASE, EntityType TEXT NULL COLLATE NOCASE, EntityID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Timestamp TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, LockType TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secpermission ( PermissionID INTEGER NOT NULL PRIMARY KEY, PermissionName TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secpolicies ( Property TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Value TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secuser ( UserID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, UserLogin TEXT NULL COLLATE NOCASE, FirstName TEXT NULL COLLATE NOCASE, Surname TEXT NULL COLLATE NOCASE, Department TEXT NULL COLLATE NOCASE, Password TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_secusergroup ( UserID TEXT NOT NULL COLLATE NOCASE, GroupID TEXT NOT NULL COLLATE NOCASE, CONSTRAINT pk_secusergroup PRIMARY KEY (UserID,GroupID) );\nCREATE TABLE IF NOT EXISTS t_secuserpermission ( UserID TEXT NOT NULL COLLATE NOCASE, PermissionID INTEGER NOT NULL DEFAULT 0, CONSTRAINT pk_secuserpermission PRIMARY KEY (UserID,PermissionID) );\nCREATE TABLE IF NOT EXISTS t_snapshot ( SnapshotID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, SeriesID TEXT NULL COLLATE NOCASE, Position INTEGER NULL DEFAULT 0, SnapshotName TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, ElementID TEXT NULL COLLATE NOCASE, ElementType TEXT NULL COLLATE NOCASE, StrContent TEXT NULL COLLATE NOCASE, BinContent1 BLOB NULL, BinContent2 BLOB NULL );\nCREATE TABLE IF NOT EXISTS t_statustypes ( Status TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_stereotypes ( Stereotype TEXT NOT NULL COLLATE NOCASE, AppliesTo TEXT NOT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE, MFEnabled INTEGER NULL, MFPath TEXT NULL COLLATE NOCASE, Metafile BLOB NULL, Style TEXT NULL COLLATE NOCASE, ea_guid TEXT NULL COLLATE NOCASE, VisualType TEXT NULL COLLATE NOCASE, CONSTRAINT pk_stereotypes PRIMARY KEY (AppliesTo,Stereotype) );\nCREATE TABLE IF NOT EXISTS t_taggedvalue ( PropertyID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ElementID TEXT NULL COLLATE NOCASE, BaseClass TEXT NULL COLLATE NOCASE, TagValue TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_tasks ( TaskID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Name TEXT NULL COLLATE NOCASE, TaskType TEXT NULL COLLATE NOCASE, NOTES TEXT NULL COLLATE NOCASE, Priority TEXT NULL COLLATE NOCASE, Status TEXT NULL COLLATE NOCASE, Owner TEXT NULL COLLATE NOCASE, StartDate TEXT NULL COLLATE NOCASE, EndDate TEXT NULL COLLATE NOCASE, Phase TEXT NULL COLLATE NOCASE, History TEXT NULL COLLATE NOCASE, Percent INTEGER NULL, TotalTime INTEGER NULL, ActualTime INTEGER NULL, AssignedTo TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_tcf ( TCFID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, Weight REAL NULL DEFAULT 1, Value REAL NULL DEFAULT 0, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_template ( TemplateID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, TemplateType TEXT NULL COLLATE NOCASE, TemplateName TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, Template TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_testclass ( TestClass TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_testplans ( PlanID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Category TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, Author TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, TestPlan TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_testtypes ( TestType TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_trxtypes ( Description TEXT NULL COLLATE NOCASE, NumericWeight REAL NULL DEFAULT 1, Notes TEXT NULL COLLATE NOCASE, TRX TEXT NULL COLLATE NOCASE, TRX_ID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, Style TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_umlpattern ( PatternID INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, PatternCategory TEXT NULL COLLATE NOCASE, PatternName TEXT NULL COLLATE NOCASE, Style TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, PatternXML TEXT NULL COLLATE NOCASE, Version TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_version ( ElementID TEXT NOT NULL COLLATE NOCASE, VersionID TEXT NOT NULL COLLATE NOCASE, ElementType TEXT NULL COLLATE NOCASE, Flags TEXT NULL COLLATE NOCASE, ExternalFile TEXT NULL COLLATE NOCASE, Notes TEXT NULL COLLATE NOCASE, Owner TEXT NULL COLLATE NOCASE, VersionDate TEXT NULL DEFAULT (datetime('now','localtime')) COLLATE NOCASE, Branch TEXT NULL COLLATE NOCASE, ElementXML TEXT NULL COLLATE NOCASE, CONSTRAINT pk_version PRIMARY KEY (ElementID,VersionID) );\nCREATE TABLE IF NOT EXISTS t_xref ( XrefID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Visibility TEXT NULL COLLATE NOCASE, Namespace TEXT NULL COLLATE NOCASE, Requirement TEXT NULL COLLATE NOCASE, 'Constraint' TEXT NULL COLLATE NOCASE, Behavior TEXT NULL COLLATE NOCASE, 'Partition' TEXT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE, Client TEXT NULL COLLATE NOCASE, Supplier TEXT NULL COLLATE NOCASE, Link TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_xrefsystem ( XrefID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ToolID TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Visibility TEXT NULL COLLATE NOCASE, Namespace TEXT NULL COLLATE NOCASE, Requirement TEXT NULL COLLATE NOCASE, 'Constraint' TEXT NULL COLLATE NOCASE, Behavior TEXT NULL COLLATE NOCASE, 'Partition' TEXT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE, Client TEXT NULL COLLATE NOCASE, Supplier TEXT NULL COLLATE NOCASE, Link TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS t_xrefuser ( XrefID TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, ToolID TEXT NULL COLLATE NOCASE, Name TEXT NULL COLLATE NOCASE, Type TEXT NULL COLLATE NOCASE, Visibility TEXT NULL COLLATE NOCASE, Namespace TEXT NULL COLLATE NOCASE, Requirement TEXT NULL COLLATE NOCASE, 'Constraint' TEXT NULL COLLATE NOCASE, Behavior TEXT NULL COLLATE NOCASE, 'Partition' TEXT NULL COLLATE NOCASE, Description TEXT NULL COLLATE NOCASE, Client TEXT NULL COLLATE NOCASE, Supplier TEXT NULL COLLATE NOCASE, Link TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS usysOldTables ( TableName TEXT NULL COLLATE NOCASE, NewName TEXT NULL COLLATE NOCASE, RelOrder INTEGER NULL DEFAULT 0, FixCode INTEGER NULL );\nCREATE TABLE IF NOT EXISTS usysQueries ( QueryName TEXT NULL COLLATE NOCASE, NewName TEXT NULL COLLATE NOCASE, FixCode INTEGER NULL );\nCREATE TABLE IF NOT EXISTS usysTables ( TableName TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, RelOrder INTEGER NULL DEFAULT 0, DisplayName TEXT NULL COLLATE NOCASE, FromVer TEXT NULL COLLATE NOCASE, ToVer TEXT NULL COLLATE NOCASE );\nCREATE TABLE IF NOT EXISTS usys_schema ( V1558 TEXT NOT NULL COLLATE NOCASE PRIMARY KEY );\nCREATE TABLE IF NOT EXISTS usys_system ( Property TEXT NOT NULL COLLATE NOCASE PRIMARY KEY, Value TEXT NULL COLLATE NOCASE );";
  var EA17_SEED_SQL = "INSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Action','Action',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ActionPin','ActionPin',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Activity','Activity',0,21);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ActivityParameter','ActivityParameter',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ActivityPartition','ActivityPartition',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ActivityRegion','ActivityRegion',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Actor','Actor',0,6);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Artifact','UML Artifact',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Association','Association',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Boundary','Boundary',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('CentralBufferNode','CentralBufferNode',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Change','Change',1,19);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Class','Class',1,5);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Collaboration','Collaboration',0,7);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('CollaborationOccurrence','CollaborationOccurrence',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Comment','Comment',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Component','Component',1,10);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ConditionalNode','ConditionalNode',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Constraint','Constraint',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('DataStore','DataStore',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('DataType','DataType',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Decision','Decision',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('DeploymentSpecification','DeploymentSpecification',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Device','Device',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('DiagramFrame','DiagramFrame',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Entity','Entity',0,5);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('EntryPoint','UML Entry Point',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Enumeration','Enumeration',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Event','Event',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ExceptionHandler','ExceptionHandler',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ExecutionEnvironment','ExecutionEnvironment',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ExitPoint','UML Exit Point',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ExpansionNode','UML Expansion Node',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ExpansionRegion','ExpansionRegion',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Feature','Feature',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('GUIElement','User interface object',1,16);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('InformationItem','InformationItem',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Interaction','Interaction',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('InteractionFragment','InteractionFragment',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('InteractionOccurrence','InteractionOccurrence',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('InteractionState','InteractionState',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Interface','Interface',0,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('InterruptibleActivityRegion','InterruptibleActivityRegion',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Issue','Issue',1,19);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Label','Label',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('LoopNode','LoopNode',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('MergeNode','MergeNode',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('MessageEndpoint','MessageEndpoint',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Node','Node',1,9);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Note','Note',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Object','Object',0,5);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ObjectNode','ObjectNode',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Package','Package',1,4);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Parameter','UML Activity Parameter',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Part','Part',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Port','UML Port',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('PrimitiveType','PrimitiveType',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ProtocolStateMachine','ProtocolStateMachine',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('ProvidedInterface','ProvidedInterface',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Region','Region',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Report','System report',1,17);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('RequiredInterface','RequiredInterface',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Requirement','Requirement',1,19);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Risk','Risk',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Screen','Interface Screen',1,11);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Sequence','Sequence',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Signal','Signal',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('State','State Chart Object',1,20);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('StateMachine','StateMachine',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('StateNode','Start End State',0,59);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Synchronization','Synchronization',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Task','Task',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Text','Text',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('TimeLine','TimeLine',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Trigger','Trigger',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('UMLDiagram','UML Diagram',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('UseCase','UseCase',0,7);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('User','User',0,0);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Defect','Defect',1,8);\nINSERT OR IGNORE INTO \"t_objecttypes\" (\"Object_Type\",\"Description\",\"DesignObject\",\"ImageID\") VALUES ('Test','Test',1,8);\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Abstraction','Abstraction');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Aggregation','Aggregation');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Assembly','Assembly');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Association','Association');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Collaboration','Collaboration');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('CommunicationPath','CommunicationPath');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Connector','Composite Connector');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('ControlFlow','ControlFlow');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Delegate','Delegate');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Dependency','Dependency');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Deployment','Deployment');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('ERLink','ERLink');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Extension','Extension');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Generalization','Generalization');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('InformationFlow','InformationFlow');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Instantiation','Instantiation');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('InterruptFlow','InterruptFlow');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Manifest','Manifest');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Nesting','Nesting');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('NoteLink','NoteLink');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('ObjectFlow','ObjectFlow');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Package','Package');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('ProtocolConformance','ProtocolConformance');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('ProtocolTransition','ProtocolTransition');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Realisation','Realisation');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Sequence','Sequence');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('StateFlow','StateFlow');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Substitution','Substitution');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('Usage','Usage');\nINSERT OR IGNORE INTO \"t_connectortypes\" (\"Connector_Type\",\"Description\") VALUES ('UseCase','UseCase');\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Activity','Activity',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Analysis','Analysis',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Collaboration','Collaboration',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Component','Component',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('CompositeStructure','CompositeStructure',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Custom','Custom',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Deployment','Deployment',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('InteractionOverview','InteractionOverview',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Logical','Logical View',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Object','Object',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Package','Package',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Sequence','Sequence',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Statechart','Statechart',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Timing','Timing',1);\nINSERT OR IGNORE INTO \"t_diagramtypes\" (\"Diagram_Type\",\"Name\",\"Package_ID\") VALUES ('Use Case','Use Case View',1);\nINSERT OR IGNORE INTO \"t_statustypes\" (\"Status\",\"Description\") VALUES ('Approved','Item is approved');\nINSERT OR IGNORE INTO \"t_statustypes\" (\"Status\",\"Description\") VALUES ('Implemented','Finished');\nINSERT OR IGNORE INTO \"t_statustypes\" (\"Status\",\"Description\") VALUES ('Mandatory','Required');\nINSERT OR IGNORE INTO \"t_statustypes\" (\"Status\",\"Description\") VALUES ('Proposed','Item has been proposed');\nINSERT OR IGNORE INTO \"t_statustypes\" (\"Status\",\"Description\") VALUES ('Validated','Approved and Checked');\nINSERT OR IGNORE INTO \"t_complexitytypes\" (\"Complexity\",\"NumericWeight\") VALUES ('Extreme',6);\nINSERT OR IGNORE INTO \"t_complexitytypes\" (\"Complexity\",\"NumericWeight\") VALUES ('High',4);\nINSERT OR IGNORE INTO \"t_complexitytypes\" (\"Complexity\",\"NumericWeight\") VALUES ('Low',2);\nINSERT OR IGNORE INTO \"t_complexitytypes\" (\"Complexity\",\"NumericWeight\") VALUES ('Medium',3);\nINSERT OR IGNORE INTO \"t_complexitytypes\" (\"Complexity\",\"NumericWeight\") VALUES ('V.High',5);\nINSERT OR IGNORE INTO \"t_complexitytypes\" (\"Complexity\",\"NumericWeight\") VALUES ('V.Low',1);\nINSERT OR IGNORE INTO \"t_cardinality\" (\"Cardinality\") VALUES ('*');\nINSERT OR IGNORE INTO \"t_cardinality\" (\"Cardinality\") VALUES ('0');\nINSERT OR IGNORE INTO \"t_cardinality\" (\"Cardinality\") VALUES ('0..*');\nINSERT OR IGNORE INTO \"t_cardinality\" (\"Cardinality\") VALUES ('0..1');\nINSERT OR IGNORE INTO \"t_cardinality\" (\"Cardinality\") VALUES ('1');\nINSERT OR IGNORE INTO \"t_cardinality\" (\"Cardinality\") VALUES ('1..');\nINSERT OR IGNORE INTO \"t_cardinality\" (\"Cardinality\") VALUES ('1..*');\nINSERT OR IGNORE INTO \"t_constrainttypes\" (\"Constraint\",\"Description\",\"Notes\") VALUES ('Invariant','A state the object must always be in','1');\nINSERT OR IGNORE INTO \"t_constrainttypes\" (\"Constraint\",\"Description\",\"Notes\") VALUES ('Post-condition','An ending state that must be met','1');\nINSERT OR IGNORE INTO \"t_constrainttypes\" (\"Constraint\",\"Description\",\"Notes\") VALUES ('Pre-condition','A starting state that must be met','1');\nINSERT OR IGNORE INTO \"t_constrainttypes\" (\"Constraint\",\"Description\",\"Notes\") VALUES ('Process','A process that must occur','1');\nINSERT OR IGNORE INTO \"t_efforttypes\" (\"EffortType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Analysis','Analyzing System',1.0,'Analysis');\nINSERT OR IGNORE INTO \"t_efforttypes\" (\"EffortType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Coding','Developing code',1.0,'Code writing');\nINSERT OR IGNORE INTO \"t_efforttypes\" (\"EffortType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Construction','Design and build system components',1.0,'The construction phase is concerned with designing and building the components necessary to implement the system as specified.');\nINSERT OR IGNORE INTO \"t_efforttypes\" (\"EffortType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Design','Designing specifications',1.0,'Process of developing system design');\nINSERT OR IGNORE INTO \"t_efforttypes\" (\"EffortType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Elaboration','Refine specification. Set up project',1.0,'The elaboration phase is concerned with refining the system specification, setting up project infrastructure and agreeing on the body of work to be completed.');\nINSERT OR IGNORE INTO \"t_efforttypes\" (\"EffortType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Transition','Implementation, acceptance testing',1.0,'The Transition phase revolves around the implementation of the project and the acceptance testing carried out by the end user');\nINSERT OR IGNORE INTO \"t_metrictypes\" (\"Metric\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Breakage','Convergence, rework, software scrap',1.0,'Reworked SLOC per change. ');\nINSERT OR IGNORE INTO \"t_metrictypes\" (\"Metric\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Change','Change control, stability',1.0,'Change requests, ');\nINSERT OR IGNORE INTO \"t_metrictypes\" (\"Metric\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Cost','Budget, cost, expenditure',1.0,'Cost per day, percentage expended.');\nINSERT OR IGNORE INTO \"t_metrictypes\" (\"Metric\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Progress','Iteration, planning, actuals',1.0,'Measures such as function points, SLOC, scenarios, test cases.');\nINSERT OR IGNORE INTO \"t_metrictypes\" (\"Metric\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Team','Staffing, team dynamics',1.0,'Resource turnover');\nINSERT OR IGNORE INTO \"t_problemtypes\" (\"ProblemType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('HW','Hardware related',1.0,'1');\nINSERT OR IGNORE INTO \"t_problemtypes\" (\"ProblemType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Network','Network problems',1.0,'Network issues');\nINSERT OR IGNORE INTO \"t_problemtypes\" (\"ProblemType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Perform','Performance',1.5,'Performance related problems');\nINSERT OR IGNORE INTO \"t_problemtypes\" (\"ProblemType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('SW','Software',2.0,'Software related issues');\nINSERT OR IGNORE INTO \"t_problemtypes\" (\"ProblemType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('User','User caused problem',1.0,'Problems caused by user');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('Application Analyst','Define and model the application structure','1');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('Business Analyst','Model business processes','1');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('C++ Programmer','Programming in Visual C++','1');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('Developer','Application development','1');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('Java Programmer','Java programming','1');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('Project Manager','Manage schedule','Manage the project schedule ');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('Solution Architect','Lead Technical and Project Architect','Define and communicate application architecture');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('Use Case Modeller','Use Case modelling ','1');\nINSERT OR IGNORE INTO \"t_projectroles\" (\"Role\",\"Description\",\"Notes\") VALUES ('VB Programmer','Visual Basic Programming','1');\nINSERT OR IGNORE INTO \"t_requiretypes\" (\"Requirement\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Display','System will display in a specified format',1.0,'Information will be displayed in a particular way');\nINSERT OR IGNORE INTO \"t_requiretypes\" (\"Requirement\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Functional','Functional Requirement',1.0,'Comments here');\nINSERT OR IGNORE INTO \"t_requiretypes\" (\"Requirement\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Performance','Performance based requirement',1.0,'The system must meet some performance criteria');\nINSERT OR IGNORE INTO \"t_requiretypes\" (\"Requirement\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Printing','System printing requirement',1.0,'The system will allow the user(s) to print out some artifact as required by the specification. ');\nINSERT OR IGNORE INTO \"t_requiretypes\" (\"Requirement\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Report','The system will roduce a report',1.0,'The system will have the facility to produce a report as required');\nINSERT OR IGNORE INTO \"t_requiretypes\" (\"Requirement\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Testing','Testing requirement',1.6,'Testing requirement');\nINSERT OR IGNORE INTO \"t_requiretypes\" (\"Requirement\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Validate','Validate a particular rule',1.0,'The system will validate a specific rule as supplied in the business requirements');\nINSERT OR IGNORE INTO \"t_scenariotypes\" (\"ScenarioType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Alternate','Alternate pathway',1.0,'Path of execution that includes exceptional conditions.');\nINSERT OR IGNORE INTO \"t_scenariotypes\" (\"ScenarioType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Basic Path','Basic execution path',1.0,'The standard execution path with no exceptions');\nINSERT OR IGNORE INTO \"t_scenariotypes\" (\"ScenarioType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Simple','Standard scenario',1.0,'Used to describe ordinary usage');\nINSERT OR IGNORE INTO \"t_testtypes\" (\"TestType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Load','Performance under load',1.0,'Stress testing');\nINSERT OR IGNORE INTO \"t_testtypes\" (\"TestType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Regression','Regression Testing',1.0,'Regression');\nINSERT OR IGNORE INTO \"t_testtypes\" (\"TestType\",\"Description\",\"NumericWeight\",\"Notes\") VALUES ('Standard','Simple Test procedure',1.0,'Used to test basic path');\nINSERT OR IGNORE INTO \"t_constants\" (\"ConstantName\",\"ConstantValue\") VALUES ('CompanyName','Sparx Systems');\nINSERT OR IGNORE INTO \"t_constants\" (\"ConstantName\",\"ConstantValue\") VALUES ('ECF_EC','1.4');\nINSERT OR IGNORE INTO \"t_constants\" (\"ConstantName\",\"ConstantValue\") VALUES ('ECF_EWF','-0.03');\nINSERT OR IGNORE INTO \"t_constants\" (\"ConstantName\",\"ConstantValue\") VALUES ('HoursPerUCP','20');\nINSERT OR IGNORE INTO \"t_constants\" (\"ConstantName\",\"ConstantValue\") VALUES ('ProjectName','DOJ');\nINSERT OR IGNORE INTO \"t_constants\" (\"ConstantName\",\"ConstantValue\") VALUES ('TCF_TC','0.6');\nINSERT OR IGNORE INTO \"t_constants\" (\"ConstantName\",\"ConstantValue\") VALUES ('TCF_TWF','0.01');\nINSERT OR IGNORE INTO \"t_lists\" (\"ListID\",\"Category\",\"Name\",\"NVal\",\"Notes\") VALUES ('{1E9843C4-0788-4948-8FCA-EF9E0D9B9369}','ConstStatusType','Build',1,'1');\nINSERT OR IGNORE INTO \"t_lists\" (\"ListID\",\"Category\",\"Name\",\"NVal\",\"Notes\") VALUES ('{4C61C3E6-B721-41a7-BFB3-699DF50BC4D9}','ConstStatusType','Validated',1,'1');\nINSERT OR IGNORE INTO \"t_lists\" (\"ListID\",\"Category\",\"Name\",\"NVal\",\"Notes\") VALUES ('{5A276B14-D271-431f-A63C-D76B5572F829}','ConstStatusType','Proposed',1,'1');\nINSERT OR IGNORE INTO \"t_lists\" (\"ListID\",\"Category\",\"Name\",\"NVal\",\"Notes\") VALUES ('{AC15A9A3-8278-4e4e-AA88-23DF5EA35B43}','ConstStatusType','Approved',1,'1');\nINSERT OR IGNORE INTO \"t_lists\" (\"ListID\",\"Category\",\"Name\",\"NVal\",\"Notes\") VALUES ('{CD22EDBC-4F15-4b1c-A8D9-EAC780A2CE98}','ConstStatusType','Mandatory',1,'1');\nINSERT OR IGNORE INTO \"t_lists\" (\"ListID\",\"Category\",\"Name\",\"NVal\",\"Notes\") VALUES ('{FDF9A368-23F8-4730-9637-D43E35628A12}','ConstStatusType','Implemented',1,'1');\nINSERT OR IGNORE INTO \"t_xrefsystem\" (\"XrefID\",\"ToolID\",\"Name\",\"Type\",\"Visibility\",\"Namespace\",\"Requirement\",\"Constraint\",\"Behavior\",\"Partition\",\"Description\",\"Client\",\"Supplier\",\"Link\") VALUES ('{6E5FED3A-DF6C-40db-BEEC-4528AB8C8A2E}','1','Model Views','PView','1','8','1','1','1','1','1','0','ModelRoot','NULL');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_attribute',6,'Object Attributes','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_attributeconstraints',7,'Attribute Constraints','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_attributetag',7,'Attribute Tag','3.0.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_authors',1,'Project Authors','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_cardinality',1,'Object Cardinality','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_category',1,'Category','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_clients',1,'Project Clients','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_complexitytypes',1,'Complexity Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_connector',6,'Connectors','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_connectorconstraint',7,'Connector Constraints','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_connectortag',7,'Connector Tag','3.0.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_connectortypes',1,'Connector Types','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_constants',1,'Constants','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_constrainttypes',1,'Constraint Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_datatypes',1,'Data Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_diagram',5,'Diagrams','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_diagramlinks',6,'Diagram Links','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_diagramobjects',6,'Diagram Objects','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_diagramtypes',2,'Diagram Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_document',7,'Document','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_ecf',1,'ECF Values','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_efforttypes',1,'Effort Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_files',7,'Files','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_genopt',1,'Generation Options','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_glossary',2,'Glossary','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_html',7,'HTML','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_image',7,'Images','3.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_implement',2,'Implementation Details','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_issues',6,'Issue Details','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_lists',1,'Lists','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_mainttypes',1,'Maintenance Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_method',5,'Methods','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_metrictypes',1,'Metric Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_object',3,'Object Details','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectconstraint',5,'Object Constraints','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objecteffort',5,'Object Effort','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectfiles',5,'Object Files','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectmetrics',5,'Object Metrics','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectproblems',5,'Object Problems','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectproperties',5,'Object Properties','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectrequires',5,'Object Requires','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectresource',5,'Object Resources','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectrisks',5,'Object Risks','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objectscenarios',5,'Object Scenarios','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objecttests',5,'Object Tests','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objecttrx',5,'Object TRX','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_objecttypes',1,'Object Types','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_ocf',1,'OCF Values','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_operation',5,'Operations','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_operationparams',6,'Operation Parameters','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_operationposts',6,'Operation Post Conditions','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_operationpres',6,'Operation Pre Conditions','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_operationtag',7,'Operation Tag','3.0.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_package',1,'Packages','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_palette',5,'Palettes','3.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_paletteitem',7,'Palette Items','3.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_phase',7,'Phases','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_problemtypes',1,'Problem Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_projectroles',1,'Project Roles','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_propertytypes',1,'Property Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_requiretypes',1,'Require Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_resources',1,'Resources','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_risktypes',1,'Risk Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_roleconstraint',0,'Role Constraints','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_rtf',7,'RTF','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_rtfreport',1,'RTF Reports','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_rules',7,'Rules','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_scenariotypes',1,'Scenario Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_script',7,'Scripts','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_secgroup',3,'Security Groups','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_secgrouppermission',7,'Group Permissions','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_seclocks',7,'Security Locks','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_secpermission',3,'Permissions','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_secpolicies',1,'Security Policies','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_secuser',3,'Security User','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_secusergroup',7,'User Group','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_secuserpermission',7,'User Permissions','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_snapshot',7,'Snapshots','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_statustypes',1,'Status Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_stereotypes',1,'Stereotypes','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_taggedvalue',7,'Model Tagged Values','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_tasks',7,'To Do List','3.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_tcf',1,'TCF Values','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_template',7,'Templates','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_testclass',1,'Test Classes','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_testplans',7,'Test Plans','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_testtypes',1,'Test Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_trxtypes',1,'TRX Types','1.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_umlpattern',7,'UML Patterns','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_version',7,'Files','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_xref',7,'XRef','3.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_xrefsystem',7,'System XRef','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('t_xrefuser',7,'User XRef','3.5.0','9.9.9');\nINSERT OR IGNORE INTO \"usysTables\" (\"TableName\",\"RelOrder\",\"DisplayName\",\"FromVer\",\"ToVer\") VALUES ('usys_system',7,'System Settings','3.1.0','9.9.9');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_Category','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_Columns','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_FileTable','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_Generalization','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_Images','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_Metafile','2');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_Palette','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_QObject','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_TableList','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_TableList2','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_Tasks','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('310_XREF','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_AttGUID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_DataTypes','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_DiagramConnectorID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_DiagramObjectID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_DocumentEX','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_FeaturePos','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Flags','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_IssueEx','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_OpGUID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Package','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_ParamGUID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Phases','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_ResourceHours','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_ResourceTables','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_RoleExtra','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Scenario','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Snapshot','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Stereotype','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Styles','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_SystemTaggedValues','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_TableList','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_TableListEx','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_Tables','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_TestTables','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_TRXTypes','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('350_UserSecurity','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Association','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('AttID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('CheckObjectTypes','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Classifier','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('ClassifierGUID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('CodeGen','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Const','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('DDL','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('DiagramLink','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('DiagramObjectStyle','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA1000Updates','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA1310Updates','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA300Classifier','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA300MSAccessDT','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA300VBDT','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA3FieldSizes','3');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA3TableNames','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA600Updates','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA610Updates','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA650Updates','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA800Updates','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EA900Updates','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('EAGUID','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Elem300','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('FileDir','$EAPDIR');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Gen25Fixes','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('GenericDataType','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('GUID','2');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('IsNavigable','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('LangDT25','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('LastUpdate','3B58F782F406:123456789012');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Namespace','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('NodeStereo','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('ObjectParent','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('ObjectScope','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('OperationCode','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('OpPos','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('OpsClean','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Orphans30','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('PackageControl','3');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Packages','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('ParamIDX','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('QDF_25','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('QueryDefs_116','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('RoleConstraints','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('RTFFIELDS','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('RunState','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Seq_Gap','35');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Stereotypes','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Styles','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('TaggedVals','1');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('TPos','2');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('Version','4.01');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('VersionDate','Jan-31-2004');\nINSERT OR IGNORE INTO \"usys_system\" (\"Property\",\"Value\") VALUES ('WebStereo','1');";
  function createMinimalEaDb(SQL) {
    var db = new SQL.Database();
    db.run(EA17_FULL_DDL);
    db.run(EA17_SEED_SQL);
    db.run("INSERT OR REPLACE INTO usys_system (Property, Value) VALUES ('ProjectGUID', '" + stableGuid('project', 'EAM-AI-Suite') + "');");
    return db;
  }

  function buildQea(allowFallback) {
    return ensureSql().then(function (SQL) {
      var ir = S.model;
      if (!ir) throw new Error('Zuerst Modell generieren (Schritt 3).');
      var db;
      if (S.template) {
        db = new SQL.Database(new Uint8Array(S.template));
      } else if (allowFallback) {
        db = createMinimalEaDb(SQL);
      } else {
        throw new Error('Bitte zuerst EABase-Grundgerüst wählen (Schritt 1).');
      }
      var st, r;
      var clear = el('ki-clearmodel').checked;

      function maxId(tbl, col) {
        st = db.prepare('SELECT COALESCE(MAX(' + col + '),0) AS m FROM ' + tbl);
        var m = 0;
        if (st.step()) m = st.getAsObject().m;
        st.free();
        return m;
      }
      function ins(tbl, cols, vals) {
        db.run('INSERT INTO ' + tbl + ' (' + cols.join(',') + ') VALUES (' + cols.map(function () { return '?'; }).join(',') + ')', vals);
      }

      if (clear) {
        try { db.run("DELETE FROM t_xref WHERE Client IN (SELECT ea_guid FROM t_object) OR Client IN (SELECT ea_guid FROM t_package)"); } catch (e) { }
        ['t_diagramlinks', 't_diagramobjects', 't_objectproperties', 't_connectortag', 't_connector', 't_object', 't_diagram', 't_package'].forEach(function (t) {
          try { db.run('DELETE FROM ' + t); } catch (e) { }
        });
      }

      /* Bestand des Grundgerüsts (Startpaket): vorhandene Kennungen werden
         wiederverwendet statt ein zweites Mal angelegt. Verglichen wird ohne
         Gross-/Kleinschreibung, geschrieben bleibt die vorhandene Schreibweise. */
      var bestand = {}, bestandKanten = {};
      if (!clear) {
        try {
          st = db.prepare("SELECT Object_ID, ea_guid FROM t_object WHERE ea_guid IS NOT NULL AND ea_guid <> ''");
          while (st.step()) { r = st.getAsObject(); bestand[String(r.ea_guid).trim().toUpperCase()] = { id: r.Object_ID, guid: String(r.ea_guid).trim() }; }
          st.free();
          st = db.prepare("SELECT Connector_ID, ea_guid FROM t_connector WHERE ea_guid IS NOT NULL AND ea_guid <> ''");
          while (st.step()) { r = st.getAsObject(); bestandKanten[String(r.ea_guid).trim().toUpperCase()] = r.Connector_ID; }
          st.free();
        } catch (e) { }
      }
      S.uebernommen = 0;

      var oid = maxId('t_object', 'Object_ID'), pid = maxId('t_package', 'Package_ID'),
        cid = maxId('t_connector', 'Connector_ID'), did = maxId('t_diagram', 'Diagram_ID'),
        iid = maxId('t_diagramobjects', 'Instance_ID'), prpid = maxId('t_objectproperties', 'PropertyID'),
        lid = maxId('t_diagramlinks', 'Instance_ID');
      var ts = nowStr();

      /* 1) Root-Modell + Pakete */
      var rootPkg = ++pid;
      ins('t_package', ['Package_ID', 'Name', 'Parent_ID', 'CreatedDate', 'ModifiedDate', 'ea_guid'],
        [rootPkg, ir.name, 0, ts, ts, stableGuid('|Package|' + String(ir.name || ''))]);
      var pkgId = {}, pkgIds = {};
      pkgIds[ir.packages[0].name] = rootPkg;
      /* Nur Pakete anlegen, in denen am Ende etwas liegt: Elemente aus dem
         Grundgerüst bleiben in ihren Paketen; ein leerer Parallelbaum wäre
         für den Versionsabgleich nur Rauschen. */
      var elternVon = {}, noetig = {};
      ir.packages.forEach(function (p) { elternVon[p.name] = p.parent; });
      function markiere(name) {
        var schutz = 0;
        while (name && !noetig[name] && schutz++ < 100) { noetig[name] = true; name = elternVon[name]; }
      }
      ir.packages.forEach(function (p) { if (p && p.keep) markiere(p.name); });
      ir.elements.forEach(function (e) {
        if (!bestand[String(elementGuid(ir, e)).toUpperCase()]) markiere(e.package);
      });
      (ir.diagrams || []).forEach(function (d) { markiere(d.package); });
      var pkgXrefQueue = [];
      ir.packages.forEach(function (p) {
        if (p.name === ir.packages[0].name) return;
        if (!noetig[p.name]) return;
        var parent = p.parent && pkgIds[p.parent] != null ? pkgIds[p.parent] : rootPkg;
        var id = ++pid;
        pkgIds[p.name] = id;
        var pg = stableGuid(String(p.parent || '') + '|Package|' + String(p.name || ''));
        ins('t_package', ['Package_ID', 'Name', 'Parent_ID', 'CreatedDate', 'ModifiedDate', 'ea_guid'],
          [id, p.name, parent, ts, ts, pg]);
        /* Package-Objekt (EA-Konvention: sitzt im Elternpaket, PDATA1 = eigene
           Paket-ID, dieselbe Kennung wie die Paketzeile -- nicht gewuerfelt,
           sonst sieht der Versionsabgleich bei jedem Export ein neues Paket). */
        var o = ++oid;
        ins('t_object', ['Object_ID', 'Object_Type', 'Name', 'Stereotype', 'Package_ID', 'PDATA1', 'NType', 'ea_guid', 'Author', 'Version', 'CreatedDate', 'ModifiedDate'],
          [o, 'Package', p.name, p.stereotype || null, parent, String(id), 0, pg, 'EAM AI Suite KI', '1.0', ts, ts]);
        if (p.stereotype) pkgXrefQueue.push({ guid: pg, stereo: p.stereotype });
      });

      /* Hilfen fuer EA-Stereotyp-Bindung (t_xref / FQName) und Konnektortypen */
      var techId = (S.mdg && S.mdg.techId) ? S.mdg.techId : '';
      function normalizeConnType(t, stereo) {
        var raw = t || '';
        if ((!raw || raw === 'Association' || raw === 'Dependency') && stereo && S.mdg && S.mdg.connectorStereo && S.mdg.connectorStereo[stereo]) {
          var info = S.mdg.connectorStereo[stereo];
          if (info.appliesTo && info.appliesTo.length) raw = info.appliesTo[0];
        }
        raw = raw || 'Association';
        if (raw === 'Realization') raw = 'Realisation';
        return raw;
      }
      function hasStereoXref(guid) {
        try {
          var st = db.prepare("SELECT COUNT(*) FROM t_xref WHERE Client = ? AND Description LIKE '@STEREO;%'");
          st.bind([guid]);
          var cnt = st.step() ? st.get()[0] : 0;
          st.free();
          return cnt > 0;
        } catch (err) { return false; }
      }
      function ensureStereoXref(guid, type, stereo) {
        if (!stereo || !guid) return;
        if (S.mdg) {
          var inMdg = type === 'element property'
            ? !!(S.mdg.elementStereo && S.mdg.elementStereo[stereo])
            : !!(S.mdg.connectorStereo && S.mdg.connectorStereo[stereo]);
          if (!inMdg) return;
        }
        if (hasStereoXref(guid)) return;
        try {
          var desc = '@STEREO;Name=' + stereo + ';' + (techId ? 'FQName=' + techId + '::' + stereo + ';' : '') + '@ENDSTEREO;';
          ins('t_xref', ['XrefID', 'Name', 'Type', 'Visibility', 'Description', 'Client'],
            [stableGuid('xref|stereo|' + type + '|' + guid + '|' + stereo), 'Stereotypes', type, 'Public', desc, guid]);
        } catch (errX) { }
      }
      pkgXrefQueue.forEach(function (px) { ensureStereoXref(px.guid, 'element property', px.stereo); });

      /* 2) Elemente */
      var objId = {}, guidOf = {};
      ir.elements.forEach(function (e) {
        var g = elementGuid(ir, e);
        var vorhanden = bestand[String(g).toUpperCase()];
        if (vorhanden) {
          /* Steht schon im Grundgerüst: dieselbe Zeile, dieselbe Kennung.
             Hat das Grundgerüst dort noch keinen Vermerk, wird der aus dem
             Quelltext ergänzt (vorhandene Vermerke bleiben unangetastet). */
          objId[e.name] = vorhanden.id;
          guidOf[e.name] = vorhanden.guid;
          if (e.note) {
            try {
              db.run("UPDATE t_object SET Note = ? WHERE Object_ID = ? AND (Note IS NULL OR TRIM(Note) = '')",
                [String(e.note), vorhanden.id]);
            } catch (err) { }
          }
          S.uebernommen++;
          return;
        }
        var o = ++oid;
        objId[e.name] = o;
        guidOf[e.name] = g;
        bestand[String(g).toUpperCase()] = { id: o, guid: g };
        var pkg = pkgIds[e.package] != null ? pkgIds[e.package] : rootPkg;
        ins('t_object', ['Object_ID', 'Object_Type', 'Name', 'Note', 'Package_ID', 'ea_guid', 'Author', 'Version', 'Stereotype', 'CreatedDate', 'ModifiedDate', 'Status', 'Abstract'],
          [o, e.type || 'Class', e.name, e.note || '', pkg, g, 'EAM AI Suite KI', '1.0', e.stereotype || '', ts, ts, 'Proposed', 0]);
        if (e.stereotype) {
          ensureStereoXref(g, 'element property', e.stereotype);
        }
        var tagObj = Object.assign({}, e.tags || {});
        if (e.origin && !tagObj.Herkunft) tagObj.Herkunft = 'katalog:' + e.origin;
        if (e.source_ref && !tagObj.source_ref) tagObj.source_ref = e.source_ref;
        Object.keys(tagObj).sort().forEach(function (tk) {
          try {
            ins('t_objectproperties', ['PropertyID', 'Object_ID', 'Property', 'Value', 'Notes', 'ea_guid'],
              [++prpid, o, tk, String(tagObj[tk] == null ? '' : tagObj[tk]), '', stableGuid('tag|' + g + '|' + tk)]);
          } catch (errT) { }
        });
        if (e.xref_tags && Object.keys(e.xref_tags).length) {
          Object.keys(e.xref_tags).sort().forEach(function (xk) {
            try {
              var xv = String(e.xref_tags[xk] == null ? '' : e.xref_tags[xk]);
              ins('t_xref', ['XrefID', 'Name', 'Type', 'Visibility', 'Description', 'Client'],
                [stableGuid('xref|CustomProperties|' + g + '|' + xk), 'CustomProperties', 'element property', 'Public',
                 '@PROP=@NAME=' + xk + '@ENDNAME;@TYPE=String@ENDTYPE;@VALU=' + xv + '@ENDVALU;@PRMT=@ENDPRMT;@ENDPROP;', g]);
            } catch (errC) { }
          });
        }
      });

      /* 3) Beziehungen */
      ir.connectors.forEach(function (c) {
        var a = objId[c.from], b = objId[c.to];
        if (a == null || b == null) return;
        var connType = normalizeConnType(c.type, c.stereotype);
        var kg = stableGuid(String(guidOf[c.from] || '') + '|' + String(guidOf[c.to] || '') + '|' + String(c.stereotype || '') + '|' + String(connType || '') + '|' + String(c.name || ''));
        var schon = bestandKanten[String(kg).toUpperCase()];
        if (schon != null) {
          c.__cid = schon;
          if (c.stereotype) ensureStereoXref(kg, 'connector property', c.stereotype);
          return;
        }
        var id = ++cid;
        c.__cid = id;
        bestandKanten[String(kg).toUpperCase()] = id;
        ins('t_connector', ['Connector_ID', 'Connector_Type', 'Name', 'Notes', 'Direction', 'Start_Object_ID', 'End_Object_ID', 'ea_guid', 'Stereotype', 'SourceAccess', 'DestAccess', 'RouteStyle'],
          [id, connType, c.name || '', c.note || '', 'Source -> Destination', a, b, kg, c.stereotype || '', 'Public', 'Public', 3]);
        if (c.stereotype) ensureStereoXref(kg, 'connector property', c.stereotype);
      });

      /* 4) Sichten (fehlen sie -> automatisch je Viewpoint-Code gruppieren) */
      var diagrams = ir.diagrams.slice();
      if (!diagrams.length) {
        var vp = (window.ADMBW_DATA && ADMBW_DATA.vp) || {};
        var order = ['C1', 'C2', 'C3', 'C4', 'C5', 'C7', 'C8', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'A1', 'A2', 'A3', 'R2', 'R3', 'R7', 'R8'];
        order.forEach(function (code) {
          if (!vp[code]) return;
          var els = ir.elements.filter(function (e) { return (vp[code].els || []).indexOf(e.stereotype) >= 0; });
          if (els.length) diagrams.push({ name: code + ' : ' + ir.name + ' : ' + vp[code].n, package: ir.packages[0].name, elements: els.map(function (e) { return e.name; }), code: code });
        });
      }
      var dgId = {};
      diagrams.forEach(function (d, di) {
        var id = ++did;
        dgId[d.name + '|' + di] = id;
        var pkg = pkgIds[d.package] != null ? pkgIds[d.package] : rootPkg;
        var vpInfo = null, code = d.code;
        var vp = (window.ADMBW_DATA && ADMBW_DATA.vp) || {};
        if (!code || !vp[code]) code = sichtCode(d, vp);
        if (code && vp[code]) vpInfo = vp[code];
        var mdg = vpInfo ? 'NAFv4-ADMBw ' + vpInfo.layer + '::' + code + ' - ' + vpInfo.n : '';
        var styleEx = 'SaveTag=' + newGuid().replace(/[{}]/g, '').substring(0, 8) + ';ExcludeRTF=0;DocAll=0;HideQuals=0;AttPkg=1;ShowTests=0;ShowMaint=0;SuppressFOC=1;' + (mdg ? 'MDGDgm=' + mdg + ';' : '');
        ins('t_diagram', ['Diagram_ID', 'Package_ID', 'Name', 'ParentID', 'Diagram_Type', 'ea_guid', 'Version', 'Author', 'CreatedDate', 'ModifiedDate', 'StyleEx', 'ShowForeign', 'ShowPackageContents', 'Orientation', 'Scale'],
          [id, pkg, d.name, 0, 'Custom', stableGuid('|Diagram|' + String(d.package || '') + '|' + String(d.name || '') + '|' + di), '1.0', 'EAM AI Suite KI', ts, ts, styleEx, 1, 1, 'P', 100]);
        /* Layout: 3 Spalten */
        var i, n = d.elements.length, dx = 0, dy = 0;
        for (i = 0; i < n; i++) {
          var o = objId[d.elements[i]];
          if (o == null) continue;
          var col = i % 3, row = Math.floor(i / 3);
          var x = 30 + col * 420, y = 30 + row * 130;
          var oi = ++iid;
          ins('t_diagramobjects', ['Instance_ID', 'Diagram_ID', 'Object_ID', 'RectTop', 'RectLeft', 'RectRight', 'RectBottom', 'Sequence', 'ObjectStyle'],
            [oi, id, o, -y, x, x + 380, -y - 90, i + 1, 'HideIcon=0;DUID=' + newGuid().replace(/[{}]/g, '').substring(0, 8) + ';']);
        }
        /* Diagrammlinks fuer Beziehungen zwischen Elementen dieser Sicht */
        ir.connectors.forEach(function (c) {
          var a = objId[c.from], b = objId[c.to];
          if (a == null || b == null) return;
          if (d.elements.indexOf(c.from) >= 0 && d.elements.indexOf(c.to) >= 0) {
            ins('t_diagramlinks', ['Instance_ID', 'DiagramID', 'ConnectorID', 'Geometry'],
              [++lid, id, c.__cid, '']);
          }
        });
      });

      var out = db.export();
      db.close();
      /* ArrayBuffer mit exakter Länge (nicht die Sicht) — qeaOpen erwartet ArrayBuffer */
      return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
    });
  }

  /* MDG-Prüfung vor dem Export: liefert die aktuelle Validierung oder null,
     wenn keine Verstöße bekannt sind (bzw. keine MDG geladen ist). */
  function mdgExportGate() {
    var ir = S.model;
    if (!ir || !S.mdg || !S.mdg.connectorStereo) return null;
    var v = validateModel(ir);
    ir.validation = v;
    return (v.viol && v.viol.length) ? v : null;
  }

  function exportQea() {
    if (S.busy) return;
    var v = mdgExportGate();
    var force = el('ki-export-override') && el('ki-export-override').checked;
    if (v && !force) {
      var n = v.viol.length;
      var warn = el('ki-export-warn');
      if (warn) {
        warn.style.display = 'block';
        warn.innerHTML = '<b>⛔ Export blockiert: ' + n + ' MDG-Verstoß/Verstöße.</b> Korrigieren Sie die Beziehungen im Dialog „Verfeinern“ — oder aktivieren Sie unten „Trotzdem exportieren“.';
      }
      var lbl = el('ki-export-override-lbl');
      if (lbl) lbl.style.display = 'inline-block';
      statusMsg('⛔ Export blockiert: ' + n + ' MDG-Verstoß/Verstöße — Modell korrigieren oder „Trotzdem exportieren“ aktivieren.');
      return;
    }
    if (v) statusMsg('⚠ Export trotz ' + v.viol.length + ' MDG-Verstößen (Override aktiv) — wird erzeugt …');
    else statusMsg('⏳ .qea wird erzeugt …');
    S.busy = true;
    buildQea(true).then(function (bytes) {
      S.bytes = bytes;
      S.modelName = (S.model && S.model.name) || 'Modell';
      var fname = safeName(S.modelName) + '_KI_' + new Date().toISOString().replace(/[-:T]/g, '').substring(0, 12) + '.qea';
      var blob = new Blob([bytes], { type: 'application/octet-stream' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fname;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      statusMsg('✔ ' + fname + ' exportiert.');
      S.busy = false;
    }).catch(function (e) {
      statusMsg('⚠ ' + e.message);
      S.busy = false;
    });
  }

  /* ---------- In der App analysieren & Live-Sync (Roundtrip durch den nativen Reader) ---------- */
  function syncToApp(keepView) {
    if (!S.model) return Promise.resolve(false);
    return buildQea(true).then(function (bytes) {
      if (typeof EDIT !== 'undefined' && EDIT.pushSnapshot && EDIT._srcInfo) {
        var cur = EDIT._srcInfo();
        if (cur && cur.bytes && cur.bytes.byteLength) EDIT.pushSnapshot(cur.bytes, cur.name || 'Vorheriger Stand');
      }
      S.bytes = bytes;
      SINGLE = true; MULTI_MODE = false;
      loadQea(bytes, (S.model && S.model.name) || 'KI-Architektur', !!keepView);
      return true;
    }).catch(function () { return false; });
  }

  function openInTab(target) {
    var ready = S.bytes
      ? Promise.resolve(true).then(function () {
          if (!DB || !Object.keys(OBJS).length) return syncToApp(true);
          return true;
        })
      : syncToApp(true);
    return ready.then(function (ok) {
      if (!ok) { statusMsg('⚠ Zuerst ein Modell generieren.'); return; }
      if (target === 'graph') { openGlobalGraph(); }
      else if (target === 'qs') { openQsModal(); }
      else { showView(target || 'explorer'); }
    });
  }

  function analyzeInApp() {
    return openInTab('explorer').then(function () {
      statusMsg('✔ Modell geladen — erkunden Sie es in Explorer, Graph, QS, Fragen & Bearbeiten.');
    });
  }

  /* ---------- KI-Analysebericht ---------- */
  function report() {
    var set = saveSettings();
    if (!set.key || !S.model) { statusMsg('⚠ Erst Modell generieren.'); return; }
    statusMsg('⏳ Analysebericht wird erstellt …');
    var ir = S.model;
    var cover = Object.keys(ir.coverage).sort();
    var summary = JSON.stringify({
      name: ir.name,
      packages: ir.packages.length,
      elements: ir.elements.map(function (e) { return e.name + ' «' + e.stereotype + '»'; }),
      connectors: ir.connectors.map(function (c) { return c.from + ' -«' + c.stereotype + '»-> ' + c.to; }),
      diagrams: ir.diagrams.map(function (d) { return d.name + ' (' + d.elements.length + ' Elemente)'; }),
      admbw_coverage: cover
    });
    var msgs = [
      { role: 'system', content: 'Du bist Enterprise-Architekt. Erstelle einen kompakten Analysebericht (Deutsch) zu dem Architekturmodell: 1) Zweck & Schichten, 2) ADMBw/NAFv4-Abdeckung & Lücken, 3) Risiken/Unstimmigkeiten, 4) konkrete nächste Modellierungsschritte. Antwort als JSON: {"bericht": "..."} (Markdown erlaubt im Text).' },
      { role: 'user', content: 'Modell:\n' + summary }
    ];
    chatComplete(set, msgs).then(function (c) {
      var j = {};
      try { j = JSON.parse(c); } catch (e) { var m = String(c).match(/\{[\s\S]*\}/); if (m) try { j = JSON.parse(m[0]); } catch (e2) { } }
      var txt = j.bericht || c;
      el('ki-report-out').style.display = 'block';
      el('ki-report-out').innerHTML = '<b>📋 KI-Analysebericht</b><br>' + String(txt)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>').replace(/^### (.*)$/gm, '<b>$1</b>').replace(/^## (.*)$/gm, '<b>$1</b>');
      statusMsg('✔ Bericht fertig.');
    }).catch(function (e) { statusMsg('⚠ ' + e.message); });
  }

  var KI_PRESETS = {
    custom:     { url: '', models: ['deepseek-chat', 'qwen3.5:4b', 'gpt-5.4-mini'] },
    ollama:     { url: 'http://127.0.0.1:11434/v1', models: ['qwen3.5:4b', 'gemma4', 'llama3.1', 'mistral', 'deepseek-r1'] },
    llama:      { url: 'http://127.0.0.1:8080/v1', models: ['qwen3.5:4b', 'gemma4', 'llama3.1'] },
    openai:     { url: 'https://api.openai.com/v1', models: ['gpt-5.4-mini', 'gpt-5.4', 'gpt-4.1-mini', 'gpt-4o-mini'] },
    gemini:     { url: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-3-flash-preview', 'gemini-3.1-pro-preview', 'gemini-3.1-flash-lite-preview'] },
    mistral:    { url: 'https://api.mistral.ai/v1', models: ['mistral-small-latest', 'mistral-large-latest', 'codestral-latest'] },
    openrouter: { url: 'https://openrouter.ai/api/v1', models: ['openai/gpt-5.4-mini', 'google/gemini-3-flash-preview', 'anthropic/claude-sonnet-4', 'mistralai/mistral-large-latest'] },
    deepseek:   { url: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'] }
  };

  function fillModelDatalist(extra) {
    var dl = el('ki-model-list');
    if (!dl) return;
    var pKey = (el('ki-preset') && el('ki-preset').value) || 'custom';
    var preset = KI_PRESETS[pKey] || KI_PRESETS.custom;
    var list = (extra || []).concat(preset.models || []);
    var seen = {};
    dl.innerHTML = '';
    list.forEach(function (m) {
      if (!m || seen[m]) return;
      seen[m] = true;
      var o = document.createElement('option');
      o.value = m;
      dl.appendChild(o);
    });
  }

  function fetchModels() {
    var out = el('ki-test-status');
    var base = (el('ki-base') ? el('ki-base').value : '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
    var key = (el('ki-key') ? el('ki-key').value : '').trim();
    if (!base) { if (out) { out.className = 'ki-bad'; out.textContent = '❌ Bitte zuerst eine Basis-URL eintragen.'; } return; }
    if (out) { out.className = 'dim'; out.textContent = '⏳ Lade Modellliste von ' + base + '/models …'; }
    var headers = {};
    if (key) headers.Authorization = 'Bearer ' + key;
    fetch(base + '/models', { headers: headers }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      var list = Array.isArray(data && data.data) ? data.data.map(function (m) { return m && m.id; }).filter(Boolean) : [];
      if (!list.length) {
        if (out) { out.className = 'dim'; out.textContent = 'ℹ Endpunkt erreichbar, aber keine Modelle gemeldet.'; }
        return;
      }
      fillModelDatalist(list);
      if (el('ki-model') && !el('ki-model').value.trim()) { el('ki-model').value = list[0]; saveSettings(); }
      if (out) { out.className = 'ki-good'; out.textContent = '✅ ' + list.length + ' Modelle in die Vorauswahl übernommen.'; }
    }).catch(function (e) {
      if (out) { out.className = 'ki-bad'; out.textContent = '❌ Modellliste nicht abrufbar (' + ((e && e.message) || e) + ').'; }
    });
  }

  /* ---------- UI-Verdrahtung ---------- */
  function init() {
    var s = loadSettings();
    el('ki-base').value = s.base;
    el('ki-model').value = s.model;
    if (el('ki-vision')) el('ki-vision').value = s.vision;
    if (el('ki-stt')) el('ki-stt').value = s.stt;
    el('ki-key').value = s.key;
    if (el('ki-preset')) {
      el('ki-preset').addEventListener('change', function () {
        var p = KI_PRESETS[el('ki-preset').value];
        if (!p) return;
        if (p.url) el('ki-base').value = p.url;
        if (p.models && p.models.length) el('ki-model').value = p.models[0];
        fillModelDatalist();
        saveSettings();
      });
    }
    if (el('ki-model-clear')) {
      el('ki-model-clear').addEventListener('click', function () {
        el('ki-model').value = '';
        el('ki-model').focus();
        saveSettings();
      });
    }
    fillModelDatalist();
    ['ki-base', 'ki-model', 'ki-vision', 'ki-stt', 'ki-key'].forEach(function (id) {
      var e = el(id);
      if (e) e.addEventListener('change', saveSettings);
    });
    if (el('ki-katalog-file')) el('ki-katalog-file').addEventListener('change', function () {
      var f = el('ki-katalog-file').files && el('ki-katalog-file').files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        statusMsg('⏳ Katalog wird gelesen …');
        loadCatalogBytes(rd.result).then(function (r) {
          el('ki-katalog-info').textContent = '✓ ' + r.anzahl + ' Standardelemente geladen';
          statusMsg('✔ Katalog: ' + r.anzahl + ' Elemente.');
        }).catch(function (e) { el('ki-katalog-info').textContent = '⚠ ' + e.message; });
      };
      rd.readAsArrayBuffer(f);
    });
    if (el('ki-files')) el('ki-files').addEventListener('change', function () {
      var n = (el('ki-files').files || []).length;
      el('ki-files-info').textContent = n ? n + ' Anhang/Anhänge' : '';
    });
  }

  /* ---------- Stereotyp -> Object_Type: MDG zuerst, sonst Fallback ---------- */
  function stereotypeType(st) {
    if (S.mdg && S.mdg.elementStereo && S.mdg.elementStereo[st]) {
      var a = S.mdg.elementStereo[st].appliesTo || [];
      if (a.length) return a[0];
    }
    return STEOTYPE_TO_TYPE[st] || 'Class';
  }

  /* ---------- MDG-Datei wählen ---------- */
  function setMdgFromBytes(buffer, name) {
    var rules = loadMdg(buffer, name);
    el('ki-mdg-info').textContent = (rules.profileName || name) + ' · ' + rules.elementNames.length + ' Stereotypen / ' + rules.connectorNames.length + ' Beziehungen ✓';
    return rules;
  }
  function pickMdg() {
    var inp = el('ki-mdg-file');
    if (!inp) {
      inp = document.createElement('input');
      inp.type = 'file';
      inp.id = 'ki-mdg-file';
      inp.accept = '.xml,.mdgts,.mdg,.technology';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function () {
          try { setMdgFromBytes(rd.result, f.name); }
          catch (e) { el('ki-mdg-info').textContent = '⚠ ' + e.message; }
        };
        rd.onerror = function () { el('ki-mdg-info').textContent = 'Lesefehler.'; };
        rd.readAsArrayBuffer(f);
      });
    }
    inp.click();
  }

  /* ---------- Template wählen ---------- */
  /* Elemente des Grundgerüsts (Name, Stereotyp) für den Prompt. Ohne diese
     Liste erfindet das Modell Elemente, die im Startpaket schon stehen --
     gleicher Name, andere Kennung, und der Merge findet sie nicht zusammen. */
  function templateInventory(buffer) {
    return ensureSql().then(function (SQL) {
      var lines = [];
      try {
        var db = new SQL.Database(new Uint8Array(buffer));
        var st = db.prepare(
          "SELECT Name, IFNULL(Stereotype,'') AS ST FROM t_object " +
          "WHERE Object_Type <> 'Package' AND Name IS NOT NULL AND Name<>'' " +
          "ORDER BY Name LIMIT 300"
        );
        while (st.step()) {
          var row = st.getAsObject();
          lines.push('- ' + row.Name + ' «' + row.ST + '»');
        }
        st.free();
        db.close();
      } catch (e) { lines = []; }
      return lines.length
        ? 'Bereits im Grundgerüst vorhanden (exakt diese Namen verwenden, keine Dubletten):\n' + lines.join('\n') + '\n\n'
        : '';
    }).catch(function () { return ''; });
  }
  function setTemplate(buffer, name) {
    S.template = buffer;
    S.templateName = name || 'EABase.qea';
    S.templateInv = '';
    el('ki-template-info').textContent = S.templateName + ' (' + Math.round((buffer.byteLength || 0) / 1024) + ' KB) ✓';
    templateInventory(buffer).then(function (inv) {
      S.templateInv = inv;
      if (inv) el('ki-template-info').textContent += ' · ' + (inv.match(/^- /gm) || []).length + ' Standardelemente im Prompt';
    });
  }
  function pickTemplate() {
    var inp = el('ki-template-file');
    if (!inp) {
      inp = document.createElement('input');
      inp.type = 'file';
      inp.id = 'ki-template-file';
      inp.accept = '.qea,.eapx,.qeax,.sqlite';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function () { setTemplate(rd.result, f.name); };        rd.onerror = function () { el('ki-template-info').textContent = 'Lesefehler.'; };
        rd.readAsArrayBuffer(f);
      });
    }
    inp.click();
  }

  /* ---------- Beispiel ---------- */
  /* MDG-konformes Beispiel (Nachtlauf 19.10.2026): jede Beziehung entspricht
     den Metaconstraints der offiziellen MDG 2026.05. Insbesondere:
     Satisfy = Subjekt (System/Organisation/Ressource) -> StrategicConstraint;
     Anforderung -> Fähigkeit ist NICHT modellierbar (keine MDG-Regel) —
     Anforderungen verbinden sich per Requires (BWRequirement -> BWRequirement). */
  function fillExample() {
    el('ki-prompt').value = 'Wir entwickeln die Anwendung "Beispielportal" (BSP).\n' +
      'Die Organisation Stabsstelle Steuerung ist verantwortlich für den Dienst Auskunftsdienst.\n' +
      'Die Fähigkeit Kartendarstellung ist eine Unterfähigkeit der Fähigkeit Lagebildbereitstellung.\n' +
      'Das System Lagebild-Server erfüllt die strategische Vorgabe Ausfallsicherheit gewährleisten.\n' +
      'Das System Endgerät Tablet weist die Fähigkeit Kartendarstellung nach.\n' +
      'Der Prozess Lagebild erstellen tauscht Informationen aus mit dem Prozess Alarmierung durchführen.\n' +
      'Der Prozess Lagebild erstellen verändert die Information Lagedaten.\n' +
      'Der Dienst Lagedienst tauscht Daten aus mit dem Dienst Alarmierungsdienst.\n' +
      'Die Anforderung Sturmalarm setzt die Anforderung Schnelle Warnausgabe voraus.';
  }

  function resetRun() {
    if (S.kiRunKey) runLoeschen(S.kiRunKey);
    S.kiRunKey = '';
    statusMsg('↺ Gespeicherter Laufstand gelöscht — der nächste Lauf beginnt bei Abschnitt 1.');
  }

  function testApi() {
    var btn = el('ki-test-btn');
    var out = el('ki-test-status');
    var base = (el('ki-base') ? el('ki-base').value : '').trim().replace(/\/+$/, '');
    var model = (el('ki-model') ? el('ki-model').value : '').trim();
    var key = (el('ki-key') ? el('ki-key').value : '').trim();
    function show(cls, msg) {
      if (!out) return;
      out.className = cls || 'dim';
      out.textContent = msg;
    }
    if (!base) { show('ki-bad', '❌ Bitte zuerst eine Basis-URL eintragen.'); return; }
    if (!model) { show('ki-bad', '❌ Bitte zuerst ein Modell eintragen.'); return; }
    if (btn) btn.disabled = true;
    show('dim', '⏳ Prüfe Verbindung zu ' + base + ' …');
    var t0 = Date.now();
    var headers = { 'Content-Type': 'application/json' };
    if (key) headers.Authorization = 'Bearer ' + key;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 20000) : null;
    var opts = {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        model: model,
        messages: [{ role: 'user', content: 'Antworte nur mit OK.' }],
        max_tokens: 8,
        temperature: 0
      })
    };
    if (ctrl) opts.signal = ctrl.signal;
    fetch(base + '/chat/completions', opts).then(function (r) {
      return r.text().then(function (txt) {
        var ms = Date.now() - t0;
        if (r.ok) {
          show('ki-good', '✅ Verbindung OK (' + ms + ' ms · Modell: ' + model + ')');
          return;
        }
        var detail = '';
        try {
          var j = JSON.parse(txt);
          detail = (j.error && (j.error.message || j.error)) || j.message || '';
        } catch (e) { detail = txt || ''; }
        detail = String(detail).replace(/\s+/g, ' ').trim().substring(0, 180);
        if (r.status === 401 || r.status === 403) {
          show('ki-bad', '❌ Authentifizierung fehlgeschlagen (HTTP ' + r.status + ') — API-Schlüssel prüfen.' + (detail ? ' (' + detail + ')' : ''));
        } else if (r.status === 404) {
          show('ki-bad', '❌ Endpunkt oder Modell nicht gefunden (HTTP 404) — Basis-URL & Modellnamen prüfen.' + (detail ? ' (' + detail + ')' : ''));
        } else if (r.status === 429) {
          show('ki-bad', '❌ Kontingent / Rate-Limit erreicht (HTTP 429).' + (detail ? ' ' + detail : ''));
        } else {
          show('ki-bad', '❌ HTTP ' + r.status + (detail ? ' — ' + detail : ''));
        }
      });
    }).catch(function (e) {
      var msg = String((e && e.message) || e || '');
      if (e && e.name === 'AbortError') {
        show('ki-bad', '❌ Zeitüberschreitung (20 s) — Server antwortet nicht.');
      } else if (/generativelanguage\.googleapis\.com/i.test(base) && !/\/openai\b/i.test(base)) {
        show('ki-bad', '❌ Verbindung blockiert (Failed to fetch) — für Google Gemini bitte /v1beta/openai an die Basis-URL anhängen.');
      } else {
        show('ki-bad', '❌ Verbindung blockiert (' + (msg || 'Failed to fetch') + ') — CORS-Freigabe, https→http oder Basis-URL prüfen.');
      }
    }).then(function () {
      if (timer) clearTimeout(timer);
      if (btn) btn.disabled = false;
    });
  }

  function extractFileText(f) {
    if (!f) return Promise.resolve('');
    if (/\.docx$/i.test(f.name)) {
      return f.arrayBuffer().then(function (ab) { return extractDocx(ab).then(function (r) { return r.text || ''; }); });
    }
    if (/\.pdf$/i.test(f.name)) {
      return f.arrayBuffer().then(function (ab) { return extractPdf(ab); });
    }
    return readFileText(f);
  }

  /* ---------- Sichten- & Leitfaden-QS (Browser) ---------- */
  function checkViewsLeitfaden() {
    var objs = (typeof OBJS !== 'undefined' && OBJS) ? OBJS : {};
    var diags = (typeof DIAGS !== 'undefined' && DIAGS) ? DIAGS : [];
    var diagObj = (typeof DIAGOBJ !== 'undefined' && DIAGOBJ) ? DIAGOBJ : {};
    var placedSet = {};
    var leere = [];
    var ueberfuellte = [];
    var presentVps = {};
    diags.forEach(function (d) {
      var list = diagObj[d.id] || [];
      if (list.length === 0) leere.push(d.name);
      if (list.length > 30) ueberfuellte.push({ name: d.name, object_count: list.length });
      list.forEach(function (it) { placedSet[it.oid] = true; });
      var m = String(d.name || '').trim().match(/^([CSLPRA]r?\d+)\b/i);
      if (m) presentVps[m[1].toUpperCase()] = true;
      if (d.prefix) presentVps[String(d.prefix).toUpperCase()] = true;
    });
    var total = 0, unplaced = [], presentStereos = {};
    Object.keys(objs).forEach(function (k) {
      var o = objs[k];
      if (!o || o.type === 'Package' || !o.name) return;
      total++;
      var oSt = o.st || o.stereo || '';
      if (oSt) presentStereos[oSt] = true;
      if (!placedSet[o.id]) unplaced.push({ id: o.id, name: o.name, stereotype: oSt });
    });
    var fehlendeVps = [];
    Object.keys(DEFAULT_STEREO_TO_VP).forEach(function (st) {
      if (!presentStereos[st]) return;
      DEFAULT_STEREO_TO_VP[st].forEach(function (code) {
        if (!presentVps[code.toUpperCase()] && fehlendeVps.indexOf(code) < 0) fehlendeVps.push(code);
      });
    });
    fehlendeVps.sort();
    var placedCount = Math.max(0, total - unplaced.length);
    return {
      sichten_gesamt: diags.length,
      elemente_gesamt: total,
      elemente_platziert: placedCount,
      sichten_abdeckung_prozent: total ? Math.round((placedCount / total) * 1000) / 10 : 100,
      leere_sichten: leere,
      ueberfuellte_sichten: ueberfuellte,
      sicht_waisen_anzahl: unplaced.length,
      sicht_waisen: unplaced.slice(0, 50),
      fehlende_leitfaden_viewpoints: fehlendeVps,
      leitfaden_ok: diags.length > 0 && leere.length === 0 && ueberfuellte.length === 0
    };
  }

  /* ---------- Read-Only SQL & Cypher-Subset im Browser ---------- */
  var LAST_QUERY_RESULT = null;
  var FORBIDDEN_SQL_RE = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX|TRIGGER)\b/i;
  var EAM_SQL_VIEWS = [
    "CREATE TEMP VIEW IF NOT EXISTS v_packages AS SELECT Package_ID AS id, Name AS name, Parent_ID AS parent_id, ea_guid AS guid, Notes AS notes FROM t_package",
    "CREATE TEMP VIEW IF NOT EXISTS v_elements AS SELECT o.Object_ID AS id, o.Name AS name, COALESCE(o.Stereotype,'') AS stereotype, COALESCE(o.Object_Type,'') AS object_type, o.Package_ID AS package_id, COALESCE(p.Name,'') AS package_name, COALESCE(o.ea_guid,'') AS guid, COALESCE(o.Alias,'') AS alias, COALESCE(o.Status,'') AS status, COALESCE(o.Note,'') AS notes FROM t_object o LEFT JOIN t_package p ON p.Package_ID = o.Package_ID WHERE COALESCE(o.Object_Type,'') <> 'Package' AND o.Name IS NOT NULL AND o.Name <> ''",
    "CREATE TEMP VIEW IF NOT EXISTS v_connectors AS SELECT c.Connector_ID AS id, COALESCE(c.Name,'') AS name, COALESCE(c.Stereotype,'') AS stereotype, COALESCE(c.Connector_Type,'') AS connector_type, COALESCE(c.Direction,'') AS direction, c.Start_Object_ID AS source_id, COALESCE(s.Name,'') AS source_name, COALESCE(s.Stereotype,'') AS source_stereotype, c.End_Object_ID AS target_id, COALESCE(t.Name,'') AS target_name, COALESCE(t.Stereotype,'') AS target_stereotype, COALESCE(c.ea_guid,'') AS guid, COALESCE(c.Notes,'') AS notes FROM t_connector c LEFT JOIN t_object s ON s.Object_ID = c.Start_Object_ID LEFT JOIN t_object t ON t.Object_ID = c.End_Object_ID",
    "CREATE TEMP VIEW IF NOT EXISTS v_diagrams AS SELECT d.Diagram_ID AS id, COALESCE(d.Name,'') AS name, COALESCE(d.Diagram_Type,'') AS diagram_type, d.Package_ID AS package_id, COALESCE(p.Name,'') AS package_name, (SELECT COUNT(*) FROM t_diagramobjects o WHERE o.Diagram_ID = d.Diagram_ID) AS object_count, (SELECT COUNT(*) FROM t_diagramlinks l WHERE l.DiagramID = d.Diagram_ID) AS link_count, COALESCE(d.ea_guid,'') AS guid, COALESCE(d.Notes,'') AS notes FROM t_diagram d LEFT JOIN t_package p ON p.Package_ID = d.Package_ID",
    "CREATE TEMP VIEW IF NOT EXISTS v_orphans AS SELECT e.id, e.name, e.stereotype, e.object_type, e.package_name, e.guid FROM v_elements e WHERE NOT EXISTS (SELECT 1 FROM t_connector c WHERE c.Start_Object_ID = e.id OR c.End_Object_ID = e.id)",
    "CREATE TEMP VIEW IF NOT EXISTS v_unplaced_elements AS SELECT e.id, e.name, e.stereotype, e.object_type, e.package_name, e.guid FROM v_elements e WHERE NOT EXISTS (SELECT 1 FROM t_diagramobjects d WHERE d.Object_ID = e.id)",
    "CREATE TEMP VIEW IF NOT EXISTS v_tags AS SELECT op.Object_ID AS object_id, COALESCE(o.Name,'') AS object_name, COALESCE(o.Stereotype,'') AS stereotype, COALESCE(op.Property,'') AS tag, COALESCE(op.Value,'') AS value, COALESCE(op.Notes,'') AS notes FROM t_objectproperties op LEFT JOIN t_object o ON o.Object_ID = op.Object_ID"
  ];

  function validateReadOnlySql(sql) {
    var cleaned = String(sql || '').replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!cleaned) throw new Error('Leere SQL-Abfrage.');
    if (cleaned.endsWith(';')) cleaned = cleaned.slice(0, -1).trim();
    if (cleaned.indexOf(';') >= 0) throw new Error('Nur eine einzelne SQL-Abfrage erlaubt.');
    var head = (cleaned.split(/\s+/)[0] || '').toUpperCase();
    if (head !== 'SELECT' && head !== 'WITH') throw new Error('Nur Read-Only-Abfragen (SELECT / WITH) erlaubt.');
    if (FORBIDDEN_SQL_RE.test(cleaned)) throw new Error('Schreibende SQL-Befehle sind im Read-Only-Modus gesperrt.');
    return cleaned;
  }

  var _sqlCache = { buf: null, db: null };
  function runSql(sql, limit) {
    var stmt = validateReadOnlySql(sql);
    var maxRows = limit || 500;
    var buf = window.__EAM_LAST_QEA_BUF || S.bytes || null;
    if (!buf) {
      return Promise.reject(new Error('Keine SQLite-Datenbank geladen (bitte .qea laden oder zuerst ein Modell bauen).'));
    }
    return ensureSql().then(function (SQL) {
      var rawDb;
      if (_sqlCache.buf === buf && _sqlCache.db) {
        rawDb = _sqlCache.db;
      } else {
        if (_sqlCache.db) { try { _sqlCache.db.close(); } catch (e) { } }
        var u8 = (buf instanceof Uint8Array) ? buf : new Uint8Array(buf);
        rawDb = new SQL.Database(u8);
        EAM_SQL_VIEWS.forEach(function (ddl) { try { rawDb.run(ddl); } catch (e) { } });
        _sqlCache.buf = buf;
        _sqlCache.db = rawDb;
      }
      var resArr = rawDb.exec(stmt);
      if (!resArr || !resArr.length) return { mode: 'sql', query: stmt, columns: [], rows: [], row_count: 0, truncated: false };
      var first = resArr[0];
      var truncated = first.values.length > maxRows;
      var rows = first.values.slice(0, maxRows);
      return { mode: 'sql', query: stmt, columns: first.columns, rows: rows, row_count: rows.length, truncated: truncated };
    });
  }

  function runCypher(cypher, limit) {
    var raw = String(cypher || '').trim().replace(/;$/, '').trim();
    if (!raw) throw new Error('Leere Cypher-Abfrage.');
    if (/\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE)\b/i.test(raw)) throw new Error('Nur lesende Cypher-Abfragen (MATCH ... RETURN ...) erlaubt.');
    var m = raw.match(/^MATCH\s+([\s\S]+?)\s+(?:WHERE\s+([\s\S]+?)\s+)?RETURN\s+(DISTINCT\s+)?([\s\S]+?)(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?$/i);
    if (!m) throw new Error('Cypher-Syntax nicht erkannt. Beispiel: MATCH (a:System)-[r]->(b) RETURN a.name, type(r), b.name');
    var pattern = m[1].replace(/\s+/g, ' ').trim();
    var whereStr = (m[2] || '').trim();
    var distinct = !!m[3];
    var returnStr = m[4].trim();
    var orderStr = (m[5] || '').trim();
    var effLimit = Math.min(m[6] ? parseInt(m[6], 10) : (limit || 500), limit || 500);

    var objs = (typeof OBJS !== 'undefined' && OBJS) ? OBJS : {};
    var cons = (typeof CONS !== 'undefined' && CONS) ? CONS : [];
    var nodes = {}, degree = {}, outAdj = {}, inAdj = {};
    Object.keys(objs).forEach(function (k) {
      var o = objs[k];
      if (!o || o.type === 'Package' || !o.name) return;
      nodes[o.id] = { id: o.id, name: o.name || '', stereotype: o.st || o.stereo || '', type: o.type || '', package: o.pkg || o.pkgPath || '', guid: o.guid || '', notes: o.note || '' };
    });
    cons.forEach(function (c) {
      var srcId = (c.a != null) ? c.a : c.from;
      var tgtId = (c.b != null) ? c.b : c.to;
      if (!nodes[srcId] || !nodes[tgtId]) return;
      var cSt = c.st || c.stereo || '';
      var e = { id: c.id, source: srcId, target: tgtId, type: cSt || c.type || '', stereotype: cSt, connector_type: c.type || '', name: c.name || '' };
      degree[e.source] = (degree[e.source] || 0) + 1;
      degree[e.target] = (degree[e.target] || 0) + 1;
      (outAdj[e.source] = outAdj[e.source] || []).push(e);
      (inAdj[e.target] = inAdj[e.target] || []).push(e);
    });
    function nMatch(n, lbl) { return !lbl || n.stereotype.toLowerCase() === lbl.toLowerCase() || n.type.toLowerCase() === lbl.toLowerCase(); }
    function eMatch(e, rt) { return !rt || e.type.toLowerCase() === rt.toLowerCase() || e.connector_type.toLowerCase() === rt.toLowerCase(); }
    function evalEx(ex, b) {
      var s = ex.trim();
      var mt = s.match(/^type\(\s*([A-Za-z_]\w*)\s*\)$/i);
      if (mt) { var v = b[mt[1]]; return Array.isArray(v) ? v.map(function (x) { return x.type; }).join(' -> ') : (v && v.type) || ''; }
      var mp = s.match(/^([A-Za-z_]\w*)\.([A-Za-z_]\w*)$/);
      if (mp) return (b[mp[1]] && b[mp[1]][mp[2].toLowerCase()] != null) ? b[mp[1]][mp[2].toLowerCase()] : '';
      if (b[s]) return b[s].name != null ? b[s].name : b[s];
      if ((s[0] === "'" && s[s.length - 1] === "'") || (s[0] === '"' && s[s.length - 1] === '"')) return s.slice(1, -1);
      return s;
    }
    function evalWhere(b) {
      if (!whereStr) return true;
      return whereStr.split(/\bOR\b/i).some(function (orPart) {
        return orPart.split(/\bAND\b/i).every(function (cond) {
          var c = cond.trim();
          if (!c) return true;
          var mo = c.match(/^NOT\s*\(\s*([A-Za-z_]\w*)\s*\)\s*-\s*\[\s*\]\s*-\s*\(\s*\)$/i);
          if (mo) { var nd = b[mo[1]]; return !!nd && !(degree[nd.id] > 0); }
          var mc = c.match(/^(.+?)\s*(=|<>|!=|CONTAINS|STARTS\s+WITH|ENDS\s+WITH)\s*(.+)$/i);
          if (!mc) throw new Error('Nicht unterstützte WHERE-Bedingung: ' + c);
          var lhs = String(evalEx(mc[1], b)).toLowerCase();
          var op = mc[2].replace(/\s+/g, ' ').trim().toUpperCase();
          var rhs = String(evalEx(mc[3], b)).toLowerCase();
          if (op === '=') return lhs === rhs;
          if (op === '<>' || op === '!=') return lhs !== rhs;
          if (op === 'CONTAINS') return lhs.indexOf(rhs) >= 0;
          if (op === 'STARTS WITH') return lhs.indexOf(rhs) === 0;
          if (op === 'ENDS WITH') return lhs.slice(-rhs.length) === rhs;
          return false;
        });
      });
    }

    var bindings = [];
    var mn = pattern.match(/^\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*\)$/);
    var me = pattern.match(/^\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*\)\s*(<-|-)\[\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*(?:\*(\d+)(?:\.\.(\d+))?)?\s*\](->|-)\s*\(\s*([A-Za-z_]\w*)?\s*(?::\s*([A-Za-z_][\w-]*))?\s*\)$/);
    if (mn) {
      var va = mn[1] || 'n', la = mn[2];
      Object.keys(nodes).forEach(function (id) {
        if (nMatch(nodes[id], la)) { var b = {}; b[va] = nodes[id]; if (evalWhere(b)) bindings.push(b); }
      });
    } else if (me) {
      var vA = me[1] || 'a', lA = me[2], lArr = me[3], vR = me[4] || 'r', rT = me[5];
      var minH = me[6] ? parseInt(me[6], 10) : 1, maxH = Math.min(me[7] ? parseInt(me[7], 10) : minH, 5);
      var rArr = me[8], vB = me[9] || 'b', lB = me[10];
      var dir = (lArr === '<-' && rArr === '-') ? 'in' : ((lArr === '-' && rArr === '-') ? 'both' : 'out');
      Object.keys(nodes).forEach(function (sid) {
        var sNode = nodes[sid];
        if (!nMatch(sNode, lA)) return;
        var q = [[sid, [], {}]];
        q[0][2][sid] = true;
        var seenPairs = {};
        while (q.length) {
          var cur = q.shift(), cid = cur[0], path = cur[1], vis = cur[2];
          if (path.length >= maxH) continue;
          var cands = [];
          if (dir === 'out' || dir === 'both') (outAdj[cid] || []).forEach(function (e) { cands.push([e, e.target]); });
          if (dir === 'in' || dir === 'both') (inAdj[cid] || []).forEach(function (e) { cands.push([e, e.source]); });
          cands.forEach(function (pair) {
            var e = pair[0], nid = pair[1];
            if (vis[nid] || !eMatch(e, rT)) return;
            var np = path.concat([e]);
            if (np.length >= minH && nodes[nid] && nMatch(nodes[nid], lB)) {
              var pk = sid + '->' + nid + (minH === 1 && maxH === 1 ? ':' + e.id : '');
              if (!seenPairs[pk]) {
                seenPairs[pk] = true;
                var b = {}; b[vA] = sNode; b[vR] = (minH === 1 && maxH === 1) ? e : np; b[vB] = nodes[nid];
                if (evalWhere(b)) bindings.push(b);
              }
            }
            if (np.length < maxH) {
              var nv = Object.assign({}, vis); nv[nid] = true;
              q.push([nid, np, nv]);
            }
          });
        }
      });
    } else {
      throw new Error('Cypher-Muster nicht unterstützt: ' + pattern);
    }

    var cols = [], exprs = [];
    returnStr.split(',').forEach(function (it) {
      var s = it.trim(); if (!s) return;
      var ma = s.match(/^(.+?)\s+AS\s+([A-Za-z_]\w*)$/i);
      exprs.push(ma ? ma[1].trim() : s);
      cols.push(ma ? ma[2].trim() : s);
    });
    if (exprs.length === 1 && /^count\(/i.test(exprs[0])) {
      return { mode: 'cypher', query: raw, columns: cols, rows: [[bindings.length]], row_count: 1, truncated: false };
    }
    var rows = [], seenR = {};
    bindings.forEach(function (b) {
      var row = exprs.map(function (ex) { return evalEx(ex, b); });
      if (distinct) { var rk = row.join('\u0001'); if (seenR[rk]) return; seenR[rk] = true; }
      rows.push(row);
    });
    if (orderStr) {
      var mo2 = orderStr.match(/^(.+?)(?:\s+(ASC|DESC))?$/i);
      if (mo2) {
        var oc = mo2[1].trim(), desc = (mo2[2] || 'ASC').toUpperCase() === 'DESC';
        var oi = cols.indexOf(oc); if (oi < 0) oi = exprs.indexOf(oc); if (oi < 0) oi = 0;
        rows.sort(function (a, b) {
          var sa = String(a[oi] || '').toLowerCase(), sb = String(b[oi] || '').toLowerCase();
          return desc ? sb.localeCompare(sa) : sa.localeCompare(sb);
        });
      }
    }
    var truncated = rows.length > effLimit;
    rows = rows.slice(0, effLimit);
    return { mode: 'cypher', query: raw, columns: cols, rows: rows, row_count: rows.length, truncated: truncated };
  }

  function setQueryPreset(mode, q) {
    if (el('qa-q-mode')) el('qa-q-mode').value = mode || 'sql';
    if (el('qa-q-input')) el('qa-q-input').value = q || '';
  }

  function renderQueryResult(res) {
    LAST_QUERY_RESULT = res;
    var out = el('qa-q-out');
    if (!out) return;
    if (!res.columns || !res.columns.length) {
      out.innerHTML = '<div class="dim">Keine Treffer.</div>';
      return;
    }
    var h = ['<table class="data-table" style="width:100%;font-size:12px;border-collapse:collapse"><thead><tr style="background:#e5e7eb;text-align:left">'];
    res.columns.forEach(function (c) { h.push('<th style="padding:4px 8px">' + esc(c) + '</th>'); });
    h.push('</tr></thead><tbody>');
    res.rows.forEach(function (r, idx) {
      h.push('<tr style="background:' + (idx % 2 ? '#f9fafb' : '#fff') + ';border-bottom:1px solid #e5e7eb">');
      r.forEach(function (v) { h.push('<td style="padding:4px 8px">' + esc(v == null ? '' : String(v)) + '</td>'); });
      h.push('</tr>');
    });
    h.push('</tbody></table>');
    out.innerHTML = h.join('');
  }

  function runQueryUi() {
    var mode = el('qa-q-mode') ? el('qa-q-mode').value : 'sql';
    var q = el('qa-q-input') ? el('qa-q-input').value.trim() : '';
    var st = el('qa-q-status');
    if (!q) { if (st) st.textContent = '⚠ Bitte Abfrage eingeben.'; return; }
    if (mode === 'sql' || mode === 'cypher') {
      if (st) st.textContent = '⏳ Abfrage läuft …';
      Promise.resolve().then(function () {
        return mode === 'cypher' ? runCypher(q) : runSql(q);
      }).then(function (res) {
        if (st) st.textContent = '✔ ' + res.row_count + ' Zeile(n)' + (res.truncated ? ' (gekürzt)' : '');
        renderQueryResult(res);
      }).catch(function (e) {
        if (st) st.textContent = '⚠ ' + e.message;
      });
      return;
    }
    var set = saveSettings();
    if (!set.key) { if (st) st.textContent = '⚠ Für KI-Übersetzung bitte API-Schlüssel im Tab „🤖 KI-Architekt“ eintragen.'; return; }
    var target = mode === 'nl_cypher' ? 'cypher' : 'sql';
    if (st) st.textContent = '⏳ KI erzeugt ' + target.toUpperCase() + ' …';
    var curElSt = {}, curRelSt = {};
    if (typeof OBJS !== 'undefined' && OBJS) Object.keys(OBJS).forEach(function (k) { var o = OBJS[k]; if (o && (o.st || o.stereo)) curElSt[o.st || o.stereo] = true; });
    if (typeof CONS !== 'undefined' && CONS) CONS.forEach(function (c) { var r = c && (c.st || c.stereo || c.type); if (r) curRelSt[r] = true; });
    var stHint = '\nTatsächlich im Modell vorhandene Element-Stereotypen (EXAKT diese verwenden, z.B. ServiceSpecification statt Service): ' + Object.keys(curElSt).sort().slice(0, 40).join(', ') +
      '\nTatsächlich vorhandene Beziehungs-Stereotypen: ' + Object.keys(curRelSt).sort().slice(0, 40).join(', ');
    var sys = 'Übersetze die Frage zu einem ADMBw/NAFv4-Architekturmodell in genau EINE lesende ' + target.toUpperCase() +
      '-Abfrage. Antworte AUSSCHLIESSLICH mit gültigem JSON im Format {"query": "<Abfrage>"}.\n' +
      'SQL-Views: v_elements(id,name,stereotype,object_type,package_name,notes), v_connectors(source_name,source_stereotype,stereotype,target_name,target_stereotype), v_packages(id,name,parent_id), v_diagrams(name,object_count,link_count), v_orphans(name,stereotype,package_name), v_unplaced_elements(name,stereotype,package_name), v_tags(object_name,tag,value).\n' +
      'Cypher-Subset: MATCH (a:Stereotyp)-[r:Typ]->(b:Stereotyp) WHERE ... RETURN a.name, type(r), b.name LIMIT 50.' + stHint;
    chatComplete(set, [{ role: 'system', content: sys }, { role: 'user', content: q }]).then(function (gen) {
      var clean = String(gen || '').trim();
      try {
        var parsed = JSON.parse(clean);
        if (parsed && parsed.query) clean = String(parsed.query).trim();
      } catch (e) { }
      clean = clean.replace(/^```(?:sql|cypher)?\s*/i, '').replace(/\s*```$/, '').trim();
      return Promise.resolve(target === 'cypher' ? runCypher(clean) : runSql(clean)).then(function (res) {
        if (st) st.textContent = '✔ ' + res.row_count + ' Zeile(n) · ' + target.toUpperCase() + ': ' + clean;
        renderQueryResult(res);
      });
    }).catch(function (e) {
      if (st) st.textContent = '⚠ ' + e.message;
    });
  }

  function exportQueryCsv() {
    if (!LAST_QUERY_RESULT || !LAST_QUERY_RESULT.columns || !LAST_QUERY_RESULT.columns.length) {
      if (el('qa-q-status')) el('qa-q-status').textContent = '⚠ Zuerst eine Abfrage ausführen.';
      return;
    }
    var lines = [LAST_QUERY_RESULT.columns.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(';')];
    LAST_QUERY_RESULT.rows.forEach(function (r) {
      lines.push(r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(';'));
    });
    var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'abfrage-ergebnis.csv';
    a.click();
  }

  function connectOrphans() {
    if (S.busy) return;
    if (!S.model || !S.model.elements || !S.model.elements.length) {
      if (typeof alert === 'function') {
        alert('Für die KI-Vernetzung muss das Modell im Tab „🤖 KI-Architekt“ geladen oder gebaut sein.');
      }
      return;
    }
    var connected = {};
    (S.model.connectors || []).forEach(function (c) {
      if (c && c.from) connected[c.from] = true;
      if (c && c.to) connected[c.to] = true;
    });
    var orphans = S.model.elements.filter(function (e) { return e && e.name && !connected[e.name]; });
    if (!orphans.length) {
      statusMsg('✔ Keine verwaisten Elemente vorhanden — alle Elemente sind bereits verbunden.');
      return;
    }
    var qsModal = el('qs-modal');
    if (qsModal) qsModal.style.display = 'none';
    if (typeof showTab === 'function') {
      try { showTab('ki'); } catch (e) { }
    }
    var list = orphans.slice(0, 40).map(function (e) {
      return e.name + (e.stereotype ? ' «' + e.stereotype + '»' : '');
    }).join(', ');
    var extra = orphans.length > 40 ? ' (erste 40 von ' + orphans.length + ')' : '';
    var prompt = 'Verbinde diese bisher unverbundenen Elemente (Waisen' + extra + ') über MDG-konforme Beziehungen mit den passenden bestehenden Elementen im Modell (keine neuen Elemente erfinden, nur sinnvolle fachliche Verbindungen ergänzen): ' + list;
    var inp = el('ki-chat-input');
    if (!inp) return;
    inp.value = prompt;
    try { inp.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { }
    chatSend();
  }

  window.KI = { init: init, pickTemplate: pickTemplate, setTemplate: setTemplate, pickMdg: pickMdg, setMdgFromBytes: setMdgFromBytes, loadMdg: loadMdg, validateModel: validateModel, getModel: function () { return S.model; }, newArchitecture: newArchitecture, requireMdg: requireMdg, fillExample: fillExample, generate: generate, testApi: testApi, fetchModels: fetchModels, exportQea: exportQea, analyzeInApp: analyzeInApp, syncToApp: syncToApp, openInTab: openInTab, applyCtxProfile: applyCtxProfile, ctxProfile: ctxProfile, report: report, chatSend: chatSend, chatAdd: chatAdd, connectOrphans: connectOrphans, modelToText: modelToText, modelInventory: modelInventory, mergeModels: mergeModels, resetRun: resetRun, stableGuid: stableGuid, elementGuid: elementGuid, loadCatalogBytes: loadCatalogBytes, pickCatalog: pickCatalog, applyCatalog: applyCatalog, getCatalog: function () { return S.katalog || []; }, runOps: runOps, Op: Op, buildBytes: function () { return buildQea(true); }, extractFileText: extractFileText, populateLeitfadenViews: populateLeitfadenViews, checkViewsLeitfaden: checkViewsLeitfaden, runSql: runSql, runCypher: runCypher, setQueryPreset: setQueryPreset, runQueryUi: runQueryUi, exportQueryCsv: exportQueryCsv,
    /* Nur LESENDER Zugriff auf die bestehende KI-Konfiguration (Felder des KI-Tabs,
       Fallback: zuletzt gespeicherte Einstellungen). Wird vom Rückweg (Teil 7)
       genutzt, damit es KEINE zweite Konfiguration gibt. Kein Schreiben. */
    cfg: function () {
      var d = loadSettings();
      try {
        if (el('ki-base')) d.base = el('ki-base').value.trim() || d.base;
        if (el('ki-model')) d.model = el('ki-model').value.trim() || d.model;
        if (el('ki-key')) d.key = el('ki-key').value.trim();
      } catch (e) { }
      return d;
    }
  };
  window.newArchitecture = newArchitecture;
  try { init(); } catch (e) { if (window.console) console.error('KI.init:', e); }
})();
