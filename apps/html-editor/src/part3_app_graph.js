/* EAM Suite — Teil 2: Globale Suche, Viewpoints, Steckbrief, Interaktives Diagramm & Prägnanter Graph */

/* ---------- Statistik pro ADMBw-Viewpoint ---------- */
function computeStats() {
  VPSTAT = {};
  var d = ADMBW_DATA, k, i;
  for (k in d.vp) {
    if (!d.vp.hasOwnProperty(k)) continue;
    VPSTAT[k] = { els: 0, rels: 0, diags: 0 };
  }
  var byvp = {};
  for (k in d.vp) {
    if (!d.vp.hasOwnProperty(k)) continue;
    var els = d.vp[k].els, j;
    for (j = 0; j < els.length; j++) {
      if (!byvp[els[j]]) byvp[els[j]] = [];
      byvp[els[j]].push(k);
    }
  }
  for (var oid in OBJS) {
    if (!OBJS.hasOwnProperty(oid)) continue;
    var st = OBJS[oid].st;
    if (!st || !byvp[st]) continue;
    var vlist = byvp[st];
    for (i = 0; i < vlist.length; i++) VPSTAT[vlist[i]].els++;
  }
  for (k in d.topo) {
    if (!d.topo.hasOwnProperty(k) || !VPSTAT[k]) continue;
    var rules = d.topo[k], relSet = {};
    for (i = 0; i < rules.length; i++) relSet[rules[i].rel] = 1;
    for (i = 0; i < CONS.length; i++) {
      if (relSet[CONS[i].st]) VPSTAT[k].rels++;
    }
  }
  for (i = 0; i < DIAGS.length; i++) {
    var p = DIAGS[i].prefix;
    if (p && VPSTAT[p]) VPSTAT[p].diags++;
  }
}

/* ---------- ADMBw-Referenz-Grid ---------- */
function renderGrid() {
  var d = ADMBW_DATA.grid;
  var onlyFilled = el('gridonlyfilled') ? el('gridonlyfilled').checked : false;
  var h = [];
  h.push('<table class="grid"><thead><tr><th class="corner">Schicht&nbsp;/&nbsp;Aspekt</th>');
  var c;
  for (c = 0; c < d.cols.length; c++) {
    h.push('<th>' + esc(d.cols[c]) + '<span>' + esc(d.col_de[c]) + '</span></th>');
  }
  h.push('</tr></thead><tbody>');
  for (var r = 0; r < d.rows.length; r++) {
    var row = d.rows[r];
    h.push('<tr' + (row.bridge ? ' class="bridge"' : '') + '>');
    h.push('<th class="rowhead"><b>' + esc(row.label) + '</b><span>' + esc(row.desc) + '</span></th>');
    for (c = 0; c < row.cells.length; c++) {
      var vp = row.cells[c];
      if (!vp) { h.push('<td class="empty"></td>'); continue; }
      var info = ADMBW_DATA.vp[vp] || { n: vp, els: [] };
      var st = VPSTAT[vp] || { els: 0, rels: 0, diags: 0 };
      var hasData = (st.els > 0 || st.diags > 0);
      var cls = !hasData ? 'cell nodata' : 'cell';
      var styleExtra = (onlyFilled && !hasData) ? ' style="opacity:0.25"' : '';
      h.push('<td class="' + cls + '"' + styleExtra + ' onclick="openVP(\'' + vp + '\')" title="' + esc(info.n) + ' (' + st.els + ' Elemente, ' + st.diags + ' Diagramme)">');
      h.push('<div class="vpcode">' + esc(vp) + '</div>');
      h.push('<div class="vpname">' + esc(info.n) + '</div>');
      h.push('<div class="badges">');
      if (st.diags) h.push('<span class="b b-diag">🖼️ ' + st.diags + ' Diagr.</span>');
      if (st.els) h.push('<span class="b b-els">' + st.els + ' El.</span>');
      if (st.rels) h.push('<span class="b b-rel">' + st.rels + ' Bez.</span>');
      if (!st.els && !st.rels && !st.diags) h.push('<span class="b b-none">keine Daten</span>');
      h.push('</div></td>');
    }
    h.push('</tr>');
  }
  h.push('</tbody></table>');
  el('gridbox').innerHTML = h.join('');
  el('legend').innerHTML = '<span class="b b-diag">🖼️ n Diagr.</span> Vorhandene Diagramme &nbsp; <span class="b b-els">n El.</span> Elemente &nbsp; <span class="b b-rel">n Bez.</span> Beziehungen &nbsp; <span class="b b-none">keine Daten</span> keine sichtkonformen Inhalte';
  renderOverview();
}

function renderOverview() {
  var ov = el('overview');
  if (!ov) return;
  var filled = 0, empty = 0, k;
  for (k in VPSTAT) {
    if (!VPSTAT.hasOwnProperty(k)) continue;
    if (VPSTAT[k].els || VPSTAT[k].diags) filled++; else empty++;
  }
  if (el('cnt-grid')) el('cnt-grid').textContent = filled + '/' + (filled + empty);
  ov.innerHTML = '<div class="ov-line"><b>' + filled + '</b> von ' + (filled + empty) + ' ADMBw-Referenzsichten sind mit Elementen oder Diagrammen befüllt. (Alle <b>' + DIAGS.length + '</b> real vorhandenen Diagramme finden Sie im Reiter <b>„🖼️ Sichten“</b> und im <b>„🧭 Erkunden“</b>-Bereich.)</div>';
  ov.style.display = 'block';
}

/* ---------- Virtuelle ADMBw-Sichten on-demand (exakte ADMBw-MDG-/Leitfaden-Farben, rein lesend) ---------- */
var VV_PERSP_COLORS = {
  'Concepts': ['#C8D300', '#8A9400', '#223000'],
  'Service Specifications': ['#CE8ABB', '#9C5388', '#3B0A2E'],
  'Logical Specifications': ['#66B2E4', '#2B7CB3', '#082F49'],
  'Physical Resource Specifications': ['#EF7D00', '#B55D00', '#2B1400'],
  'Requirements': ['#C8C8C8', '#7F7F7F', '#1E293B'],
  'Architecture Foundation': ['#FFD618', '#B89600', '#2E2400']
};

var VV_STEREO_COLORS = {
  'OperationalRole': ['#C8E1FA', '#2B7CB3', '#082F49'],
  'OperationalActivityAction': ['#C8E1FA', '#2B7CB3', '#082F49'],
  'OperationalPort': ['#C8E1FA', '#2B7CB3', '#082F49'],
  'InformationRole': ['#C8E1FA', '#2B7CB3', '#082F49'],
  'ResourceRole': ['#FF9B37', '#B55D00', '#2B1400'],
  'ResourcePort': ['#FF9B37', '#B55D00', '#2B1400'],
  'PostRole': ['#FF9B37', '#B55D00', '#2B1400'],
  'DataRole': ['#FF9B37', '#B55D00', '#2B1400'],
  'ServiceSpecificationRole': ['#F0DCE6', '#9C5388', '#3B0A2E'],
  'ServicePort': ['#F0DCE6', '#9C5388', '#3B0A2E'],
  'ServiceFunctionAction': ['#F0DCE6', '#9C5388', '#3B0A2E'],
  'CapabilityRole': ['#DCDC78', '#8A9400', '#223000'],
  'ProtocolLayer': ['#FFE664', '#B89600', '#2E2400'],
  'DocumentReference': ['#FFFFFF', '#64748B', '#334155'],
  'SMEReference': ['#FFFFFF', '#64748B', '#334155'],
  'Reference': ['#FFFFFF', '#64748B', '#334155'],
  'Classification': ['#FFFFFF', '#64748B', '#334155'],
  'Measurement': ['#FFFFFF', '#64748B', '#334155'],
  'MeasurementType': ['#FFFFFF', '#64748B', '#334155'],
  'Change': ['#FFFDE0', '#94A3B8', '#334155'],
  'SecurityConstraint': ['#9370DB', '#6D28D9', '#FFFFFF'],
  'SecurityEnclave': ['#9370DB', '#6D28D9', '#FFFFFF'],
  'SecurityProcess': ['#9370DB', '#6D28D9', '#FFFFFF']
};

function vvPerspectiveFor(st) {
  var s = String(st || '');
  if (/Requirement|FitCriterion|FulfilmentCriterion/.test(s)) return 'Requirements';
  if (/^(CapabilityConfiguration|ActualOrganization|ActualPost|ActualPerson|ActualResource|Resource|System|Software|Hardware|Organization|PostRole|Function|DataElement|DataModel|DataRole|Physical)/.test(s)) return 'Physical Resource Specifications';
  if (/^(Capability|Enterprise|WholeLife|ActualEnterprise|Strategic|EnduringTask|ActualEnduringTask)/.test(s)) return 'Concepts';
  if (/^Service/.test(s)) return 'Service Specifications';
  if (/^(Operational|HighLevelOperational|Information|Location|ActualLocation|Environment|ActualEnvironment|Condition|ActualCondition|ActualProject|Project|Logical|Node)/.test(s)) return 'Logical Specifications';
  return 'Architecture Foundation';
}

function vvColorsFor(st, persp) {
  var s = String(st || '');
  if (VV_STEREO_COLORS[s]) return VV_STEREO_COLORS[s];
  return VV_PERSP_COLORS[persp || vvPerspectiveFor(s)] || VV_PERSP_COLORS['Architecture Foundation'];
}

function vvPerspectiveForCode(vpCode) {
  var c = String(vpCode || '').toUpperCase();
  if (c === 'C1-S1' || c.charAt(0) === 'S') return 'Service Specifications';
  if (c.charAt(0) === 'C') return 'Concepts';
  if (c.charAt(0) === 'L') return 'Logical Specifications';
  if (c.charAt(0) === 'P') return 'Physical Resource Specifications';
  if (c.charAt(0) === 'R') return 'Requirements';
  return 'Architecture Foundation';
}

function vvLayoutFor(vp) {
  if (/^(C1|L1|P1|S1)$/.test(vp)) return 'tree';
  if (/^(C2|L7|P7|A2|A8|R2)$/.test(vp)) return 'columns';
  return 'flow';
}

function parseVirtualViewRequest(text) {
  var raw = String(text || '').trim();
  var lower = raw.toLowerCase();
  var includeOrphans = !/\bohne\s+waisen\b|\bverbunden\b|\bconnected\b/.test(lower);
  var vp = '';
  var m = raw.match(/\b([CLPSRA][1-8r]|Cr|Lr|Pr|Sr|Rr|Ar)\b/i);
  if (m) {
    vp = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
    if (/^[CLPSRA]\d$/.test(m[1].toUpperCase())) vp = m[1].toUpperCase();
  }
  if (!vp) {
    var kw = [
      ['C3', /fähigkeitsabhäng|faehigkeitsabhaeng|abhängigkeit|abhaengigkeit/],
      ['C1', /fähigkeit|faehigkeit|taxonomie/],
      ['L2', /logisch|operativ|informationsfluss|szenario/],
      ['L4', /aktivität|aktivitaet|prozess/],
      ['P2', /systemstruktur|schnittstelle|ressource|physisch|system/],
      ['S1', /dienst|service/],
      ['R7', /anforderung|requirement|trace/],
      ['A8', /standard|protokoll|norm/]
    ];
    for (var i = 0; i < kw.length; i++) {
      if (kw[i][1].test(lower)) { vp = kw[i][0]; break; }
    }
  }
  if (!vp) vp = 'C3';
  var focus = '';
  var fm = raw.match(/(?:rund\s+um|fuer|für|fokus|focus|um|zu)\s+["„']?([A-Za-z0-9ÄÖÜäöüß_\-. ]{2,48})["“']?/i);
  if (fm) {
    focus = fm[1].replace(/\b(?:ohne\s+waisen|mit\s+waisen|anzeigen|zeigen|darstellen|bitte)\b/gi, '').replace(/[.,;:!? ]+$/, '').trim();
  }
  return { vp: vp, focus: focus, includeOrphans: includeOrphans };
}

function openVirtualViewFromInput(inputId) {
  var inp = el(inputId);
  var raw = inp ? String(inp.value || '') : '';
  if (/\b(bpmn|swimlanes?|gesch(?:ae|ä)ftsprozess(?:e)?|prozessdiagramm|business\s+process)\b/i.test(raw)) {
    var fm = raw.match(/(?:rund\s+um|f(?:ue|ü)r|zu|fokus)\s+([A-Za-z0-9ÄÖÜäöüß._ -]{2,40})/i);
    openBpmnView({ focus: fm ? fm[1].trim() : '' });
    return;
  }
  var req = parseVirtualViewRequest(raw);
  openVP(req.vp, { focus: req.focus, includeOrphans: req.includeOrphans });
}

/* ==========================================================================
   BPMN 2.0 SWIMLANE-ANSICHT & LANE-MAPPING AUF OPERATIONALARCHITECTURE
   ========================================================================== */
var BPMN_STATE = { externalXml: null, externalName: '', manualMap: {}, focus: '' };

var BPMN_LANE_TARGET_ORDER = [
  'OperationalArchitecture', 'OperationalPerformer', 'OperationalRole',
  'Organization', 'ActualOrganization', 'System', 'CapabilityConfiguration'
];

function bpmnCollectArchCandidatesJS() {
  var prio = {}, i, k, out = [];
  for (i = 0; i < BPMN_LANE_TARGET_ORDER.length; i++) prio[BPMN_LANE_TARGET_ORDER[i]] = i;
  for (k in OBJS) {
    if (!OBJS.hasOwnProperty(k)) continue;
    var ob = OBJS[k];
    if (!ob || !ob.name) continue;
    if (/modellelementekatalog/i.test(String(ob.pkg || '')) && ob.st && String(ob.name).toLowerCase() === String(ob.st).toLowerCase()) continue;
    if (prio.hasOwnProperty(ob.st)) {
      out.push({ id: String(ob.id), guid: String(ob.guid || ''), name: ob.name, st: ob.st, prio: prio[ob.st] });
    }
  }
  out.sort(function (a, b) {
    if (a.prio !== b.prio) return a.prio - b.prio;
    return String(a.name).localeCompare(String(b.name), 'de');
  });
  return out;
}

function bpmnParseXmlJS(xmlText) {
  var parser = new DOMParser();
  var doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Ungültiges BPMN-2.0-XML');
  var els = [], conns = [], procToPool = {}, nodeToLane = {};

  function byLocal(parent, localName) {
    var all = parent.getElementsByTagName('*'), res = [];
    for (var i = 0; i < all.length; i++) {
      var ln = all[i].localName || all[i].nodeName.split(':').pop();
      if (ln === localName) res.push(all[i]);
    }
    return res;
  }
  function directChildren(parent) {
    var res = [];
    for (var c = parent.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) res.push(c);
    return res;
  }

  var parts = byLocal(doc, 'participant');
  var i, j;
  for (i = 0; i < parts.length; i++) {
    var p = parts[i];
    var pid = p.getAttribute('id') || ('pool-' + (i + 1));
    var pname = (p.getAttribute('name') || pid).trim();
    var pref = p.getAttribute('processRef') || '';
    if (pref) procToPool[pref] = pid;
    els.push({ id: pid, guid: pid, name: pname, st: 'Pool', type: 'ActivityPartition', parentId: '', classifier: '', tags: { bpmn_id: pid } });
  }
  var mfs = byLocal(doc, 'messageFlow');
  for (i = 0; i < mfs.length; i++) {
    var mf = mfs[i], ms = mf.getAttribute('sourceRef') || '', mt = mf.getAttribute('targetRef') || '';
    if (ms && mt) conns.push({ source: ms, target: mt, st: 'OperationalMessageFlow', name: (mf.getAttribute('name') || '').trim() });
  }

  var procs = byLocal(doc, 'process');
  for (i = 0; i < procs.length; i++) {
    var pr = procs[i];
    var prid = pr.getAttribute('id') || ('proc-' + (i + 1));
    var poolId = procToPool[prid] || '';
    if (!poolId) {
      poolId = 'pool-' + prid;
      els.push({ id: poolId, guid: poolId, name: (pr.getAttribute('name') || 'Geschäftsprozess').trim(), st: 'Pool', type: 'ActivityPartition', parentId: '', classifier: '', tags: { bpmn_id: prid } });
    }
    var lanes = byLocal(pr, 'lane');
    for (j = 0; j < lanes.length; j++) {
      var ln = lanes[j];
      var lid = ln.getAttribute('id') || ('lane-' + (j + 1));
      var lname = (ln.getAttribute('name') || lid).trim();
      var ltags = { bpmn_id: lid };
      var refs = byLocal(ln, 'flowNodeRef');
      for (var r = 0; r < refs.length; r++) {
        var rtxt = (refs[r].textContent || '').trim();
        if (rtxt) nodeToLane[rtxt] = lid;
      }
      var exts = byLocal(ln, 'extensionElements');
      for (var ex = 0; ex < exts.length; ex++) {
        var subAll = exts[ex].getElementsByTagName('*');
        for (var sa = 0; sa < subAll.length; sa++) {
          var attrs = subAll[sa].attributes;
          for (var ai = 0; ai < attrs.length; ai++) ltags[attrs[ai].localName || attrs[ai].name] = attrs[ai].value;
        }
      }
      els.push({ id: lid, guid: lid, name: lname, st: 'Lane', type: 'ActivityPartition', parentId: poolId, classifier: '', tags: ltags });
    }
    var chs = directChildren(pr);
    for (j = 0; j < chs.length; j++) {
      var ch = chs[j], lt = ch.localName || ch.nodeName.split(':').pop();
      var cid = ch.getAttribute('id') || '';
      var cname = (ch.getAttribute('name') || '').trim();
      if (lt === 'sequenceFlow') {
        var sref = ch.getAttribute('sourceRef') || '', tref = ch.getAttribute('targetRef') || '';
        if (sref && tref) conns.push({ source: sref, target: tref, st: 'OperationalControlFlow', name: cname });
        continue;
      }
      var st = '', tp = 'Action';
      if (lt === 'startEvent') { st = 'StartEvent'; tp = 'Event'; }
      else if (lt === 'intermediateCatchEvent' || lt === 'intermediateThrowEvent' || lt === 'boundaryEvent') { st = 'IntermediateEvent'; tp = 'Event'; }
      else if (lt === 'endEvent') { st = 'EndEvent'; tp = 'Event'; }
      else if (/Gateway$/.test(lt)) { st = 'Gateway'; tp = 'Decision'; }
      else if (/^(task|userTask|serviceTask|scriptTask|manualTask|sendTask|receiveTask|businessRuleTask|subProcess|callActivity)$/.test(lt)) { st = 'OperationalActivityAction'; tp = 'Action'; }
      else continue;
      els.push({ id: cid || ('fn-' + j), guid: cid, name: cname || lt, st: st, type: tp, parentId: nodeToLane[cid] || poolId, classifier: '', tags: { bpmn_type: lt, bpmn_id: cid } });
    }
  }
  return { els: els, conns: conns };
}

function resolveBpmnLaneTargetJS(lane, cands, candById, candByGuid, candByName) {
  var lid = String(lane.id);
  if (BPMN_STATE.manualMap.hasOwnProperty(lid)) {
    var mid = BPMN_STATE.manualMap[lid];
    if (!mid) return null;
    var mc = candById[mid];
    if (mc) return { id: mc.id, guid: mc.guid, name: mc.name, st: mc.st, match: 'MANUAL' };
  }
  if (lane.classifier && candById[String(lane.classifier)]) {
    var cc = candById[String(lane.classifier)];
    return { id: cc.id, guid: cc.guid, name: cc.name, st: cc.st, match: 'CLASSIFIER' };
  }
  var tagList = (typeof TAGS !== 'undefined' && TAGS[lid]) ? TAGS[lid] : [];
  var tagMap = Object.assign({}, lane.tags || {});
  var i;
  for (i = 0; i < tagList.length; i++) if (tagList[i].p) tagMap[String(tagList[i].p)] = String(tagList[i].v || '');
  var keys = ['admbw_target_guid', 'operational_architecture', 'mapped_architecture', 'admbw_target', 'ea_guid_ref'];
  for (i = 0; i < keys.length; i++) {
    var tv = String(tagMap[keys[i]] || '').trim();
    if (!tv) continue;
    var th = candByGuid[tv.toLowerCase()] || candById[tv] || candByName[tv.toLowerCase()];
    if (th) return { id: th.id, guid: th.guid, name: th.name, st: th.st, match: 'TAG' };
  }
  for (i = 0; i < CONS.length; i++) {
    var ca = String(CONS[i].a), cb = String(CONS[i].b);
    if (ca === lid && candById[cb]) { var h1 = candById[cb]; return { id: h1.id, guid: h1.guid, name: h1.name, st: h1.st, match: 'CONNECTOR' }; }
    if (cb === lid && candById[ca]) { var h2 = candById[ca]; return { id: h2.id, guid: h2.guid, name: h2.name, st: h2.st, match: 'CONNECTOR' }; }
  }
  var ln = String(lane.name || '').trim().toLowerCase();
  if (ln && candByName[ln]) {
    var nh = candByName[ln];
    return { id: nh.id, guid: nh.guid, name: nh.name, st: nh.st, match: 'NAME' };
  }
  return null;
}

function buildBpmnModelJS(focus) {
  var cands = bpmnCollectArchCandidatesJS();
  var candById = {}, candByGuid = {}, candByName = {}, i, k;
  for (i = 0; i < cands.length; i++) {
    candById[cands[i].id] = cands[i];
    if (cands[i].guid) candByGuid[cands[i].guid.toLowerCase()] = cands[i];
    var nl = cands[i].name.toLowerCase();
    if (!candByName[nl]) candByName[nl] = cands[i];
  }

  var srcEls = [], srcConns = [], isExt = false;
  if (BPMN_STATE.externalXml) {
    var parsed = bpmnParseXmlJS(BPMN_STATE.externalXml);
    srcEls = parsed.els;
    srcConns = parsed.conns;
    isExt = true;
  } else {
    for (k in OBJS) {
      if (!OBJS.hasOwnProperty(k)) continue;
      var ob = OBJS[k];
      if (!ob || ob.type === 'Package' || ob.type === 'Note' || ob.type === 'Text' || ob.type === 'Boundary') continue;
      if (/modellelementekatalog/i.test(String(ob.pkg || '')) && ob.st && String(ob.name).toLowerCase() === String(ob.st).toLowerCase()) continue;
      srcEls.push({
        id: String(ob.id), guid: String(ob.guid || ''), name: ob.name || '',
        st: ob.st || '', type: ob.type || '', parentId: String(ob.parentId || ''),
        classifier: String(ob.classifier || ''), tags: {}
      });
    }
    for (i = 0; i < CONS.length; i++) {
      srcConns.push({ source: String(CONS[i].a), target: String(CONS[i].b), st: CONS[i].st || CONS[i].type || '', name: CONS[i].name || '' });
    }
  }

  var elById = {}, pinOwner = {}, poolsRaw = [], lanesRaw = [], poolIds = {}, laneIds = {};
  for (i = 0; i < srcEls.length; i++) elById[srcEls[i].id] = srcEls[i];
  for (i = 0; i < srcEls.length; i++) {
    var e0 = srcEls[i];
    if (e0.type === 'ActionPin' && e0.parentId && elById[e0.parentId]) pinOwner[e0.id] = e0.parentId;
    if (e0.st === 'Pool') { poolsRaw.push(e0); poolIds[e0.id] = 1; }
    else if (e0.st === 'Lane' || e0.type === 'ActivityPartition') { lanesRaw.push(e0); laneIds[e0.id] = 1; }
  }

  var flowSt = { StartEvent: 1, IntermediateEvent: 1, EndEvent: 1, Gateway: 1, OperationalActivityAction: 1, FunctionAction: 1, OperationalActivity: 1, Task: 1 };
  var flowTp = { Event: 1, Decision: 1, MergeNode: 1, Action: 1, StateNode: 1 };
  var flowRaw = [], flowIdSet = {};
  for (i = 0; i < srcEls.length; i++) {
    var ef = srcEls[i];
    if (poolIds[ef.id] || laneIds[ef.id] || ef.type === 'ActionPin') continue;
    if (flowSt[ef.st] || (flowTp[ef.type] && (laneIds[ef.parentId] || poolIds[ef.parentId]))) {
      flowRaw.push(ef);
      flowIdSet[ef.id] = 1;
    }
  }

  var flowEdges = [], seenEk = {}, connFlow = {};
  for (i = 0; i < srcConns.length; i++) {
    var ce = srcConns[i];
    var sid = pinOwner[ce.source] || ce.source, tid = pinOwner[ce.target] || ce.target;
    if (sid === tid) continue;
    if (!(flowIdSet[sid] || poolIds[sid] || laneIds[sid]) || !(flowIdSet[tid] || poolIds[tid] || laneIds[tid])) continue;
    if (/Flow|Exchange/i.test(ce.st)) {
      var ek = sid + '|' + tid + '|' + ce.st;
      if (seenEk[ek]) continue;
      seenEk[ek] = 1;
      flowEdges.push({ source: sid, target: tid, st: ce.st, name: ce.name || '' });
      connFlow[sid] = 1; connFlow[tid] = 1;
    }
  }

  var keptFlow = [];
  for (i = 0; i < flowRaw.length; i++) {
    var kf = flowRaw[i];
    if (laneIds[kf.parentId] || poolIds[kf.parentId] || connFlow[kf.id]) keptFlow.push(kf);
  }

  var poolMap = {}, laneMap = {};
  for (i = 0; i < poolsRaw.length; i++) {
    var pr0 = poolsRaw[i];
    poolMap[pr0.id] = { id: pr0.id, name: pr0.name || 'Pool', guid: pr0.guid, mapped: resolveBpmnLaneTargetJS(pr0, cands, candById, candByGuid, candByName), lanes: [], directNodes: [] };
  }
  for (i = 0; i < lanesRaw.length; i++) {
    var lr0 = lanesRaw[i];
    var pid0 = poolMap[lr0.parentId] ? lr0.parentId : '';
    var le0 = { id: lr0.id, name: lr0.name || 'Lane', guid: lr0.guid, poolId: pid0, mapped: resolveBpmnLaneTargetJS(lr0, cands, candById, candByGuid, candByName), nodes: [] };
    laneMap[lr0.id] = le0;
    if (pid0) poolMap[pid0].lanes.push(le0);
  }
  var orphanLanes = [];
  for (k in laneMap) if (laneMap.hasOwnProperty(k) && !laneMap[k].poolId) orphanLanes.push(laneMap[k]);
  if (orphanLanes.length) poolMap['_def_pool'] = { id: '_def_pool', name: 'Prozessbereich', guid: '', mapped: null, lanes: orphanLanes, directNodes: [] };

  var unassigned = [];
  for (i = 0; i < keptFlow.length; i++) {
    var kn = keptFlow[i];
    if (laneMap[kn.parentId]) laneMap[kn.parentId].nodes.push(kn);
    else if (poolMap[kn.parentId]) poolMap[kn.parentId].directNodes.push(kn);
    else unassigned.push(kn);
  }
  if (unassigned.length) {
    var byAct = {};
    for (i = 0; i < unassigned.length; i++) {
      var parEl = elById[unassigned[i].parentId];
      var albl = (parEl && parEl.name) ? parEl.name : 'Prozessfluss';
      if (!byAct[albl]) byAct[albl] = [];
      byAct[albl].push(unassigned[i]);
    }
    if (!poolMap['_auto_pool']) poolMap['_auto_pool'] = { id: '_auto_pool', name: 'Prozessaktivitäten (L4 / BPMN)', guid: '', mapped: null, lanes: [], directNodes: [] };
    var aKeys = Object.keys(byAct).sort();
    for (i = 0; i < aKeys.length; i++) {
      var alid = '_lane_auto_' + i;
      var fLane = { id: alid, name: aKeys[i], guid: '', classifier: '', tags: {} };
      var lObj = { id: alid, name: aKeys[i], guid: '', poolId: '_auto_pool', mapped: resolveBpmnLaneTargetJS(fLane, cands, candById, candByGuid, candByName), nodes: byAct[aKeys[i]] };
      laneMap[alid] = lObj;
      poolMap['_auto_pool'].lanes.push(lObj);
    }
  }

  var poolsOrdered = [];
  for (k in poolMap) {
    if (!poolMap.hasOwnProperty(k)) continue;
    var pm0 = poolMap[k];
    if (pm0.directNodes.length) {
      pm0.lanes.unshift({ id: pm0.id + '_main', name: pm0.name, guid: pm0.guid, poolId: pm0.id, mapped: pm0.mapped, nodes: pm0.directNodes });
    }
    var hasC = false;
    for (i = 0; i < pm0.lanes.length; i++) if (pm0.lanes[i].nodes.length) hasC = true;
    for (i = 0; i < flowEdges.length; i++) if (flowEdges[i].source === pm0.id || flowEdges[i].target === pm0.id) hasC = true;
    if (hasC) poolsOrdered.push(pm0);
  }

  if (focus && String(focus).trim()) {
    var fq = String(focus).trim().toLowerCase();
    var filteredPools = [];
    for (i = 0; i < poolsOrdered.length; i++) {
      var fp = poolsOrdered[i];
      var hit = fp.name.toLowerCase().indexOf(fq) >= 0;
      for (var li0 = 0; li0 < fp.lanes.length; li0++) {
        if (fp.lanes[li0].name.toLowerCase().indexOf(fq) >= 0) hit = true;
        for (var ni0 = 0; ni0 < fp.lanes[li0].nodes.length; ni0++) {
          if (fp.lanes[li0].nodes[ni0].name.toLowerCase().indexOf(fq) >= 0) hit = true;
        }
      }
      if (hit) filteredPools.push(fp);
    }
    if (filteredPools.length) poolsOrdered = filteredPools;
  }

  // Topologische Spalten (links -> rechts)
  var placed = [], placedMap = {}, adj = {}, indeg = {};
  for (i = 0; i < poolsOrdered.length; i++) {
    for (var li = 0; li < poolsOrdered[i].lanes.length; li++) {
      for (var ni = 0; ni < poolsOrdered[i].lanes[li].nodes.length; ni++) {
        var pn = poolsOrdered[i].lanes[li].nodes[ni];
        placed.push(pn); placedMap[pn.id] = pn; adj[pn.id] = []; indeg[pn.id] = 0;
      }
    }
  }
  for (i = 0; i < flowEdges.length; i++) {
    var fe = flowEdges[i];
    if (placedMap[fe.source] && placedMap[fe.target] && fe.source !== fe.target) {
      adj[fe.source].push(fe.target);
      indeg[fe.target]++;
    }
  }
  var colOf = {}, q = [];
  for (i = 0; i < placed.length; i++) {
    if (indeg[placed[i].id] === 0) { colOf[placed[i].id] = 0; q.push(placed[i].id); }
  }
  var qh = 0;
  while (qh < q.length) {
    var u = q[qh++], nxt = adj[u] || [];
    for (i = 0; i < nxt.length; i++) {
      var v = nxt[i], cand = (colOf[u] || 0) + 1;
      if ((colOf[v] == null || cand > colOf[v]) && cand <= 14) colOf[v] = cand;
      indeg[v]--;
      if (indeg[v] === 0) q.push(v);
    }
  }
  for (i = 0; i < placed.length; i++) if (colOf[placed[i].id] == null) colOf[placed[i].id] = 0;

  // Swimlane-Geometrie
  var POOL_HDR_W = 42, LANE_HDR_W = 210, CONTENT_X0 = 36 + POOL_HDR_W + LANE_HDR_W + 34, COL_STEP = 232, ROW_STEP = 94;
  var curY = 74, maxX = 1120, laidNodes = [], laneSummaries = [];
  for (i = 0; i < poolsOrdered.length; i++) {
    var po = poolsOrdered[i];
    po.x = 36; po.y = curY;
    if (!po.lanes.length) {
      po.h = 84; po.w = 1040;
      laidNodes.push({ id: po.id, name: po.name, st: 'Pool', x: po.x + POOL_HDR_W, y: po.y, w: po.w - POOL_HDR_W, h: po.h, shape: 'pool_blackbox' });
      laneSummaries.push({ id: po.id, pool: po.name, name: po.name + ' (Pool)', nodesCount: 0, mapped: po.mapped });
      curY += po.h + 26;
      continue;
    }
    var ly = curY;
    for (var lix = 0; lix < po.lanes.length; lix++) {
      var la = po.lanes[lix], byCol = {}, maxR = 1;
      for (var nix = 0; nix < la.nodes.length; nix++) {
        var colI = colOf[la.nodes[nix].id] || 0;
        if (!byCol[colI]) byCol[colI] = [];
        byCol[colI].push(la.nodes[nix]);
        if (byCol[colI].length > maxR) maxR = byCol[colI].length;
      }
      var lh = Math.max(122, maxR * ROW_STEP + 34);
      la.x = po.x + POOL_HDR_W; la.y = ly; la.h = lh;
      var colKeys = Object.keys(byCol).map(Number).sort(function (a, b) { return a - b; });
      for (var cki = 0; cki < colKeys.length; cki++) {
        var cList = byCol[colKeys[cki]];
        for (var rix = 0; rix < cList.length; rix++) {
          var nd = cList[rix], nw = 176, nh = 64, shape = 'Task';
          if (nd.st === 'StartEvent' || nd.st === 'IntermediateEvent' || nd.st === 'EndEvent') { nw = 44; nh = 44; shape = nd.st; }
          else if (nd.st === 'Gateway' || nd.type === 'Decision' || nd.type === 'MergeNode') { nw = 48; nh = 48; shape = 'Gateway'; }
          var cx = CONTENT_X0 + colKeys[cki] * COL_STEP;
          var cy = ly + 22 + rix * ROW_STEP + (64 - nh) / 2;
          if (cx + nw + 70 > maxX) maxX = Math.round(cx + nw + 70);
          laidNodes.push(Object.assign({}, nd, { x: cx, y: cy, w: nw, h: nh, shape: shape }));
        }
      }
      laneSummaries.push({ id: la.id, pool: po.name, name: la.name, nodesCount: la.nodes.length, mapped: la.mapped });
      ly += lh;
    }
    po.h = ly - curY;
    curY = ly + 26;
  }

  var totalW = Math.max(1120, maxX);
  for (i = 0; i < poolsOrdered.length; i++) {
    poolsOrdered[i].w = totalW - 72;
    for (var l2 = 0; l2 < poolsOrdered[i].lanes.length; l2++) poolsOrdered[i].lanes[l2].w = poolsOrdered[i].w - POOL_HDR_W;
  }
  var validIds = {};
  for (i = 0; i < laidNodes.length; i++) {
    if (laidNodes[i].shape === 'pool_blackbox') laidNodes[i].w = totalW - 72 - POOL_HDR_W;
    validIds[laidNodes[i].id] = 1;
  }
  var keptEdges = [];
  for (i = 0; i < flowEdges.length; i++) if (validIds[flowEdges[i].source] && validIds[flowEdges[i].target]) keptEdges.push(flowEdges[i]);
  var mappedCnt = 0;
  for (i = 0; i < laneSummaries.length; i++) if (laneSummaries[i].mapped) mappedCnt++;

  return {
    isExternal: isExt, sourceName: isExt ? BPMN_STATE.externalName : (MODELLNAME || 'Aktuelles Modell'),
    width: totalW, height: Math.max(400, curY + 26),
    pools: poolsOrdered, lanes: laneSummaries, candidates: cands,
    nodes: laidNodes, edges: keptEdges,
    stats: { pools: poolsOrdered.length, lanes: laneSummaries.length, mappedLanes: mappedCnt, nodes: laidNodes.length, edges: keptEdges.length }
  };
}

function renderBpmnSwimlaneSVG(model) {
  var w = model.width, h = model.height, pools = model.pools, nodes = model.nodes, edges = model.edges;
  var nm = {}, i;
  for (i = 0; i < nodes.length; i++) nm[nodes[i].id] = nodes[i];
  var s = [];
  s.push('<svg xmlns="http://www.w3.org/2000/svg" id="vv-svg-el" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" style="font-family:Segoe UI,system-ui,sans-serif;background:#FFFFFF;max-width:100%;height:auto;border:1px solid #CBD5E1;border-radius:8px">');
  s.push('<defs>' +
    '<marker id="bpmn-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#334155"/></marker>' +
    '<marker id="bpmn-msg-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#FFFFFF" stroke="#0284C7" stroke-width="1.4"/></marker>' +
    '<marker id="bpmn-msg-s" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6"><circle cx="5" cy="5" r="3.5" fill="#FFFFFF" stroke="#0284C7" stroke-width="1.5"/></marker>' +
    '</defs>');
  s.push('<rect x="0" y="0" width="' + w + '" height="54" fill="#1E293B"/>');
  s.push('<rect x="16" y="12" width="68" height="30" rx="5" fill="#0EA5E9" stroke="#0284C7" stroke-width="1.5"/>');
  s.push('<text x="50" y="32" text-anchor="middle" fill="#FFFFFF" font-size="13.5" font-weight="800">BPMN</text>');
  s.push('<text x="96" y="28" fill="#F8FAFC" font-size="15" font-weight="700">Business Process &amp; Swimlanes — ' + esc(model.sourceName) + '</text>');
  s.push('<text x="96" y="45" fill="#CBD5E1" font-size="11">' + model.stats.pools + ' Pools · ' + model.stats.lanes + ' Lanes (' + model.stats.mappedLanes + ' auf ADMBw-Architektur/Performer gemappt) · ' + model.stats.nodes + ' Schritte · ' + model.stats.edges + ' Flüsse</text>');

  for (i = 0; i < pools.length; i++) {
    var p = pools[i];
    s.push('<rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" rx="6" fill="#F8FAFC" stroke="#475569" stroke-width="1.8"/>');
    s.push('<rect x="' + p.x + '" y="' + p.y + '" width="42" height="' + p.h + '" rx="4" fill="#1E3A5F" stroke="#475569" stroke-width="1.2"/>');
    s.push('<text x="' + (p.x + 26) + '" y="' + (p.y + p.h / 2).toFixed(1) + '" text-anchor="middle" fill="#FFFFFF" font-size="12.5" font-weight="700" transform="rotate(-90 ' + (p.x + 26) + ' ' + (p.y + p.h / 2).toFixed(1) + ')">' + esc(String(p.name).slice(0, 26)) + '</text>');
    if (!p.lanes.length) {
      var bTxt = p.mapped ? ('→ «' + p.mapped.st + '» ' + p.mapped.name) : 'Externer Pool (Nachrichtenaustausch)';
      s.push('<text x="' + (p.x + 64) + '" y="' + (p.y + 36) + '" fill="#0F172A" font-size="14" font-weight="700">' + esc(p.name) + '</text>');
      if (p.mapped) {
        s.push('<text x="' + (p.x + 64) + '" y="' + (p.y + 58) + '" fill="#0284C7" font-size="11.5" font-weight="700" style="cursor:pointer" onclick="openElement(\'' + esc(p.mapped.id) + '\')">' + esc(bTxt) + ' ↗</text>');
      } else {
        s.push('<text x="' + (p.x + 64) + '" y="' + (p.y + 58) + '" fill="#64748B" font-size="11.5">' + esc(bTxt) + '</text>');
      }
      continue;
    }
    for (var li = 0; li < p.lanes.length; li++) {
      var l = p.lanes[li];
      s.push('<rect x="' + l.x + '" y="' + l.y + '" width="' + l.w + '" height="' + l.h + '" fill="' + (li % 2 === 0 ? '#F0F7FD' : '#FFFFFF') + '" stroke="#94A3B8" stroke-width="1.2"/>');
      s.push('<rect x="' + l.x + '" y="' + l.y + '" width="210" height="' + l.h + '" fill="#E2EEF8" stroke="#94A3B8" stroke-width="1.2"/>');
      s.push('<text x="' + (l.x + 12) + '" y="' + (l.y + 28) + '" fill="#0F172A" font-size="12.5" font-weight="700">' + esc(String(l.name).slice(0, 26)) + '</text>');
      if (l.mapped) {
        var mc = vvColorsFor(l.mapped.st);
        var mNm = l.mapped.name.length > 24 ? (l.mapped.name.slice(0, 23) + '…') : l.mapped.name;
        s.push('<g style="cursor:pointer" onclick="openElement(\'' + esc(l.mapped.id) + '\')">' +
          '<title>ADMBw-Mapping (' + esc(l.mapped.match) + '): «' + esc(l.mapped.st) + '» ' + esc(l.mapped.name) + ' — Klick öffnet Steckbrief</title>' +
          '<rect x="' + (l.x + 10) + '" y="' + (l.y + 40) + '" width="190" height="48" rx="5" fill="' + mc[0] + '" stroke="' + mc[1] + '" stroke-width="1.4"/>' +
          '<text x="' + (l.x + 18) + '" y="' + (l.y + 57) + '" fill="' + mc[2] + '" font-size="9.5" font-weight="700">«' + esc(l.mapped.st) + '»</text>' +
          '<text x="' + (l.x + 18) + '" y="' + (l.y + 76) + '" fill="#0F172A" font-size="11" font-weight="700">' + esc(mNm) + '</text></g>');
      } else {
        s.push('<text x="' + (l.x + 12) + '" y="' + (l.y + 54) + '" fill="#64748B" font-size="10.5" font-style="italic">Oben auf Architektur mappen</text>');
      }
    }
  }

  for (i = 0; i < edges.length; i++) {
    var e = edges[i], src = nm[e.source], tgt = nm[e.target];
    if (!src || !tgt) continue;
    var isMsg = /Message/i.test(e.st), isData = /Object|Exchange/i.test(e.st), pts, stAttr;
    if (isMsg) {
      var sxM = src.shape !== 'pool_blackbox' ? (src.x + src.w / 2) : (tgt.x + tgt.w / 2);
      var txM = tgt.shape !== 'pool_blackbox' ? (tgt.x + tgt.w / 2) : (src.x + src.w / 2);
      var syM = src.y < tgt.y ? (src.y + src.h) : src.y;
      var tyM = src.y < tgt.y ? tgt.y : (tgt.y + tgt.h);
      pts = [[sxM, syM], [sxM, (syM + tyM) / 2], [txM, (syM + tyM) / 2], [txM, tyM]];
      stAttr = 'stroke="#0284C7" stroke-width="1.6" stroke-dasharray="6,4" marker-start="url(#bpmn-msg-s)" marker-end="url(#bpmn-msg-arr)"';
    } else {
      var dxC = (tgt.x + tgt.w / 2) - (src.x + src.w / 2);
      var sx = dxC >= -10 ? (src.x + src.w) : src.x, sy = src.y + src.h / 2;
      var tx = dxC >= -10 ? tgt.x : (tgt.x + tgt.w), ty = tgt.y + tgt.h / 2;
      var mx = (sx + tx) / 2;
      pts = Math.abs(sy - ty) < 4 ? [[sx, sy], [tx, ty]] : [[sx, sy], [mx, sy], [mx, ty], [tx, ty]];
      stAttr = isData ? 'stroke="#64748B" stroke-width="1.3" stroke-dasharray="3,3" marker-end="url(#bpmn-arr)"' : 'stroke="#334155" stroke-width="1.7" marker-end="url(#bpmn-arr)"';
    }
    s.push('<path class="vv-edge" data-idx="' + i + '" data-src="' + esc(e.source) + '" data-tgt="' + esc(e.target) + '" d="' + vvOrthoPath(pts, 8) + '" fill="none" ' + stAttr + '><title>' + esc(src.name + ' —«' + e.st + '»→ ' + tgt.name) + '</title></path>');
  }

  for (i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    if (n.shape === 'pool_blackbox') continue;
    var sn = n.name.length > 22 ? (n.name.slice(0, 21) + '…') : n.name;
    var gO = '<g class="vv-node" data-id="' + esc(n.id) + '" data-x="' + n.x.toFixed(1) + '" data-y="' + n.y.toFixed(1) + '" data-w="' + n.w + '" data-h="' + n.h + '" transform="translate(' + n.x.toFixed(1) + ',' + n.y.toFixed(1) + ')" style="cursor:grab;user-select:none">' +
      '<title>' + esc(n.name + ' («' + (n.st || n.shape) + '») — Ziehen: Verschieben · Klick: Steckbrief') + '</title>';
    if (n.shape === 'StartEvent') {
      s.push(gO + '<circle cx="' + (n.w / 2) + '" cy="' + (n.h / 2) + '" r="' + (n.w / 2 - 2) + '" fill="#DCFCE7" stroke="#16A34A" stroke-width="2.4"/><text x="' + (n.w / 2) + '" y="' + (n.h + 15) + '" text-anchor="middle" fill="#1E293B" font-size="10.5" font-weight="600" style="pointer-events:none">' + esc(sn) + '</text></g>');
    } else if (n.shape === 'IntermediateEvent') {
      s.push(gO + '<circle cx="' + (n.w / 2) + '" cy="' + (n.h / 2) + '" r="' + (n.w / 2 - 2) + '" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/><circle cx="' + (n.w / 2) + '" cy="' + (n.h / 2) + '" r="' + (n.w / 2 - 6) + '" fill="none" stroke="#D97706" stroke-width="1.5"/><text x="' + (n.w / 2) + '" y="' + (n.h + 15) + '" text-anchor="middle" fill="#1E293B" font-size="10.5" font-weight="600" style="pointer-events:none">' + esc(sn) + '</text></g>');
    } else if (n.shape === 'EndEvent') {
      s.push(gO + '<circle cx="' + (n.w / 2) + '" cy="' + (n.h / 2) + '" r="' + (n.w / 2 - 2) + '" fill="#FEE2E2" stroke="#DC2626" stroke-width="4"/><text x="' + (n.w / 2) + '" y="' + (n.h + 15) + '" text-anchor="middle" fill="#1E293B" font-size="10.5" font-weight="600" style="pointer-events:none">' + esc(sn) + '</text></g>');
    } else if (n.shape === 'Gateway') {
      var sym = /und|parallel/i.test(n.name + ' ' + ((n.tags && n.tags.bpmn_type) || '')) ? '+' : '×';
      var cx = n.w / 2, cy = n.h / 2;
      s.push(gO + '<polygon points="' + cx + ',2 ' + (n.w - 2) + ',' + cy + ' ' + cx + ',' + (n.h - 2) + ' 2,' + cy + '" fill="#FEF9C3" stroke="#CA8A04" stroke-width="2.2"/><text x="' + cx + '" y="' + (cy + 6) + '" text-anchor="middle" fill="#854D0E" font-size="18" font-weight="800" style="pointer-events:none">' + sym + '</text><text x="' + cx + '" y="' + (n.h + 14) + '" text-anchor="middle" fill="#475569" font-size="10" style="pointer-events:none">' + esc(sn) + '</text></g>');
    } else {
      s.push(gO + '<rect x="0" y="0" width="' + n.w + '" height="' + n.h + '" rx="10" fill="#66B2E4" stroke="#2B7CB3" stroke-width="1.8"/><text x="10" y="18" fill="#082F49" font-size="9.5" font-weight="700" style="pointer-events:none">«' + esc(n.st || 'Task') + '»</text><text x="10" y="42" fill="#0F172A" font-size="12" font-weight="700" style="pointer-events:none">' + esc(sn) + '</text></g>');
    }
  }
  if (!nodes.length && !pools.length) {
    s.push('<text x="' + Math.round(w / 2) + '" y="' + Math.round(h / 2) + '" text-anchor="middle" fill="#64748B" font-size="14">Keine BPMN-Prozesse in diesem Modell — über „📥 .bpmn laden“ können Sie jede BPMN-2.0-Datei direkt anzeigen und Lanes auf das Modell mappen.</text>');
  }
  s.push('</svg>');
  return s.join('');
}

function setBpmnLaneMapping(laneId, targetId) {
  BPMN_STATE.manualMap[String(laneId)] = String(targetId || '');
  openBpmnView({ focus: BPMN_STATE.focus });
}

function jumpFromBpmnLaneToImpact(targetName) {
  showView('path');
  setTimeout(function () {
    var inp = el('imp-js-query');
    if (inp) inp.value = targetName || '';
    if (typeof runJsImpactAnalysis === 'function') runJsImpactAnalysis('impact');
  }, 60);
}

function loadExternalBpmnFile(input) {
  var f = input && input.files && input.files[0];
  if (!f) return;
  var rd = new FileReader();
  rd.onload = function () {
    BPMN_STATE.externalXml = String(rd.result || '');
    BPMN_STATE.externalName = f.name;
    openBpmnView({ focus: '' });
  };
  rd.readAsText(f, 'utf-8');
}

function clearExternalBpmnFile() {
  BPMN_STATE.externalXml = null;
  BPMN_STATE.externalName = '';
  openBpmnView({ focus: '' });
}

function vpQuickStripHtml(activeCode) {
  var quick = [
    ['C1', '#C8D300', '#223000', '#8A9400'],
    ['C3', '#C8D300', '#223000', '#8A9400'],
    ['S1', '#CE8ABB', '#3B0A2E', '#9C5388'],
    ['L2', '#66B2E4', '#082F49', '#2B7CB3'],
    ['P2', '#EF7D00', '#2B1400', '#B55D00'],
    ['R7', '#C8C8C8', '#1E293B', '#7F7F7F'],
    ['A8', '#FFD618', '#2E2400', '#B89600']
  ];
  var h = ['<div class="vp-quick-strip"><span class="vqs-lbl">Sichten-Schnellwechsel:</span>' +
    '<button type="button" class="btn-sm" onclick="showView(\'grid\')">📋 Alle 52 Sichten</button>'];
  for (var i = 0; i < quick.length; i++) {
    var q = quick[i];
    h.push('<button type="button" class="btn-sm' + (activeCode === q[0] ? ' active-vp' : '') +
      '" style="background:' + q[1] + ';color:' + q[2] + ';border-color:' + q[3] + ';font-weight:700;padding:3px 8px" onclick="openVP(\'' + q[0] + '\')">' + q[0] + '</button>');
  }
  h.push('<button type="button" class="btn-sm' + (activeCode === 'BPMN' ? ' active-vp' : '') +
    '" style="background:#0EA5E9;color:#fff;border-color:#0284C7;font-weight:700;padding:3px 8px" onclick="openBpmnView()">BPMN</button></div>');
  return h.join('');
}

function compactExportMenuHtml(opts) {
  var o = opts || {};
  var h = [];
  if (o.png !== false) h.push('<button class="exp-png" onclick="' + (o.pngFn || 'exportCurrentPNG()') + '" title="Als hochauflösendes PNG exportieren">📸 PNG</button>');
  if (o.xls !== false) h.push('<button class="exp-xls" onclick="' + (o.xlsFn || 'exportCurrentXLSX()') + '" title="Als Excel (.xlsx) exportieren">📊 Excel</button>');
  h.push('<details class="exp-more"><summary class="btn-sm">⤓ Mehr ▾</summary><div class="exp-more-menu">' +
    '<button class="btn-sm" onclick="exportElementsCSV();this.closest(\'details\').open=false">⤓ Elemente (CSV)</button>' +
    (o.relsCsv !== false ? '<button class="btn-sm" onclick="exportRelsCSV();this.closest(\'details\').open=false">⤓ Beziehungen (CSV)</button>' : '') +
    '<button class="btn-sm" onclick="exportPDF();this.closest(\'details\').open=false">🖨 Drucken / PDF</button>' +
    '</div></details>');
  return h.join('');
}

function openBpmnView(opts) {
  var o = opts || {};
  if (o.focus !== undefined) BPMN_STATE.focus = String(o.focus || '');
  navPush({ kind: 'bpmn', args: [{ focus: BPMN_STATE.focus }], label: 'BPMN-Prozesse' });
  var model = buildBpmnModelJS(BPMN_STATE.focus);
  var h = [];
  h.push('<div class="crumb"><a href="javascript:showView(\'explorer\')">🧭 Erkunden</a> &nbsp;·&nbsp; <a href="javascript:showView(\'sichten\')">🖼️ Sichten</a> &nbsp;▸&nbsp; <b>BPMN</b></div>');
  h.push(vpQuickStripHtml('BPMN'));
  h.push('<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin:6px 0 10px">');
  h.push('<div><h2 style="margin:0">🔄 BPMN 2.0 Swimlanes &amp; OperationalArchitecture-Mapping</h2><span class="dim" style="font-size:12px">Zeigt BPMN-/L4-Prozesse aus dem Modell oder externen .bpmn-Dateien und verknüpft einzelne Lanes direkt mit OperationalArchitecture / OperationalPerformer</span></div>');
  h.push('<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' +
    '<input type="text" id="bpmn-focus" class="eh-q" style="width:170px;padding:4px 8px;font-size:12px" placeholder="Fokus (z. B. Kernprozess)" value="' + esc(BPMN_STATE.focus) + '" onkeydown="if(event.key===\'Enter\')openBpmnView({focus:this.value})">' +
    '<label class="btn-sm" style="cursor:pointer">📥 .bpmn laden<input type="file" id="bpmn-file-in" accept=".bpmn,.xml" style="display:none" onchange="loadExternalBpmnFile(this)"></label>' +
    (model.isExternal ? '<button type="button" class="btn-sm" onclick="clearExternalBpmnFile()">↩ Modell-Prozesse</button>' : '') +
    '<button type="button" class="btn-sm" onclick="openBpmnView({focus:BPMN_STATE.focus})">↺ Layout zurücksetzen</button>' +
    '<button type="button" class="btn-sm pri" onclick="downloadVirtualViewSVG(\'BPMN\')">⤓ SVG laden</button>' +
  '</div></div>');

  // Interaktive Lane -> OperationalArchitecture / Performer Mapping-Leiste
  if (model.lanes.length) {
    h.push('<div class="card" style="padding:10px 12px;margin-bottom:10px;background:#F0F7FD;border-left:4px solid #0EA5E9">');
    h.push('<div style="font-size:12.5px;font-weight:700;margin-bottom:6px;color:#0F172A">🔗 Lane-Mapping auf ADMBw-Architektur (OperationalArchitecture / Performer / Role):</div>');
    h.push('<div style="display:flex;flex-wrap:wrap;gap:8px">');
    for (var i = 0; i < model.lanes.length; i++) {
      var la = model.lanes[i];
      var curId = la.mapped ? la.mapped.id : '';
      var optsHtml = '<option value="">— nicht gemappt —</option>';
      for (var ci = 0; ci < model.candidates.length; ci++) {
        var cd = model.candidates[ci];
        optsHtml += '<option value="' + esc(cd.id) + '"' + (cd.id === curId ? ' selected' : '') + '>«' + esc(cd.st) + '» ' + esc(cd.name) + '</option>';
      }
      h.push('<div style="display:inline-flex;align-items:center;gap:6px;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:8px;padding:5px 8px;font-size:12px">' +
        '<b>' + esc(la.name) + '</b> → ' +
        '<select style="font-size:12px;border:1px solid #CBD5E1;border-radius:5px;padding:2px 6px;max-width:250px" onchange="setBpmnLaneMapping(\'' + esc(la.id) + '\', this.value)">' + optsHtml + '</select>' +
        (la.mapped ? ('<button type="button" class="btn-sm" style="padding:2px 6px;font-size:11px" onclick="openElement(\'' + esc(la.mapped.id) + '\')" title="Steckbrief öffnen">🔎</button>' +
          '<button type="button" class="btn-sm" style="padding:2px 6px;font-size:11px" onclick="jumpFromBpmnLaneToImpact(\'' + esc(la.mapped.name) + '\')" title="Abhängigkeits-Impact dieser Architektur prüfen">🎯 Impact</button>') : '') +
      '</div>');
    }
    h.push('</div></div>');
  }

  h.push('<div id="bpmn-canvas" style="overflow:auto">' + renderBpmnSwimlaneSVG(model) + '</div>');
  h.push('<div class="dim" style="font-size:11.5px;margin-top:6px">Tipp: Prozessschritte per <b>Ziehen</b> frei verschieben zum Entzerren · <b>Klick</b> auf einen Schritt oder ein Lane-Badge öffnet den Steckbrief · <b>🎯 Impact</b> springt direkt in die Abhängigkeitsanalyse der gemappten Architektur.</div>');

  el('vpbox').innerHTML = h.join('');
  showView('vp', 'sichten');
  initVirtualViewDrag(el('vv-svg-el'));
}

function vvSourceRef(oid) {
  var t = (typeof TAGS !== 'undefined' && TAGS[oid]) ? TAGS[oid] : [];
  for (var i = 0; i < t.length; i++) {
    if (String(t[i].p || '').toLowerCase() === 'source_ref' && t[i].v) return String(t[i].v);
  }
  return '';
}

function projectVirtualViewJS(vpCode, opts) {
  var o = opts || {};
  var vp = ADMBW_DATA.vp[vpCode] || { n: vpCode, els: [] };
  var want = {};
  var i, k;
  for (i = 0; i < (vp.els || []).length; i++) want[vp.els[i]] = 1;
  var rules = (ADMBW_DATA.topo && ADMBW_DATA.topo[vpCode]) || [];
  var wantRel = {};
  for (i = 0; i < rules.length; i++) wantRel[rules[i].rel] = 1;

  var globalConn = {};
  for (i = 0; i < CONS.length; i++) {
    globalConn[String(CONS[i].a)] = 1;
    globalConn[String(CONS[i].b)] = 1;
  }

  var selected = {}, allById = {};
  for (k in OBJS) {
    if (!OBJS.hasOwnProperty(k)) continue;
    var ob = OBJS[k];
    if (!ob || !ob.name) continue;
    if (ob.type === 'Package' || ob.type === 'Note' || ob.type === 'Boundary' || ob.type === 'Text') continue;
    if (/modellelementekatalog/i.test(String(ob.pkg || '')) && ob.st && String(ob.name).toLowerCase() === String(ob.st).toLowerCase()) continue;
    allById[String(k)] = ob;
    if (want[ob.st]) selected[String(k)] = 1;
  }

  // Zugehoerige Nachbarn ueber erlaubte Viewpoint-Kanten mit aufnehmen
  var extra = {};
  for (i = 0; i < CONS.length; i++) {
    var c = CONS[i], ca = String(c.a), cb = String(c.b);
    if (!allById[ca] || !allById[cb]) continue;
    if (wantRel[c.st] && (selected[ca] || selected[cb])) {
      extra[ca] = 1;
      extra[cb] = 1;
    }
  }
  for (k in extra) if (extra.hasOwnProperty(k)) selected[k] = 1;

  // Fokus-Filter (1-Hop Nachbarschaft)
  var focus = String(o.focus || '').trim();
  if (focus) {
    var fl = focus.toLowerCase(), seeds = {}, hasSeed = false;
    for (k in allById) {
      if (!allById.hasOwnProperty(k)) continue;
      if ((allById[k].name + ' ' + (allById[k].st || '') + ' ' + (allById[k].pkg || '')).toLowerCase().indexOf(fl) >= 0) {
        seeds[k] = 1; hasSeed = true;
      }
    }
    if (hasSeed) {
      var neigh = {};
      for (k in seeds) if (seeds.hasOwnProperty(k)) neigh[k] = 1;
      for (i = 0; i < CONS.length; i++) {
        var sa = String(CONS[i].a), sb = String(CONS[i].b);
        if (seeds[sa] && allById[sb]) neigh[sb] = 1;
        if (seeds[sb] && allById[sa]) neigh[sa] = 1;
      }
      var filt = {}, filtCount = 0;
      for (k in selected) if (selected.hasOwnProperty(k) && neigh[k]) { filt[k] = 1; filtCount++; }
      selected = filtCount ? filt : neigh;
    }
  }

  var includeOrphans = (o.includeOrphans !== false);
  if (!includeOrphans) {
    for (k in selected) if (selected.hasOwnProperty(k) && !globalConn[k]) delete selected[k];
  }

  var deg = {};
  for (i = 0; i < CONS.length; i++) {
    var ea = String(CONS[i].a), eb = String(CONS[i].b);
    if (selected[ea] && selected[eb]) {
      deg[ea] = (deg[ea] || 0) + 1;
      deg[eb] = (deg[eb] || 0) + 1;
    }
  }

  var list = [];
  for (k in selected) if (selected.hasOwnProperty(k) && allById[k]) list.push(allById[k]);
  list.sort(function (a, b) {
    var ca = want[a.st] ? 0 : 1, cb = want[b.st] ? 0 : 1;
    if (ca !== cb) return ca - cb;
    var da = deg[String(a.id)] || 0, db = deg[String(b.id)] || 0;
    if (da !== db) return db - da;
    return String(a.name).localeCompare(String(b.name), 'de');
  });

  var maxNodes = o.maxNodes || 30;
  var truncated = Math.max(0, list.length - maxNodes);
  var kept = list.slice(0, maxNodes);
  var keptMap = {};
  for (i = 0; i < kept.length; i++) keptMap[String(kept[i].id)] = 1;

  var edges = [], inViewConn = {}, seenEdge = {};
  for (i = 0; i < CONS.length; i++) {
    var ce = CONS[i], cea = String(ce.a), ceb = String(ce.b);
    if (keptMap[cea] && keptMap[ceb] && cea !== ceb) {
      var ek = cea + '|' + ceb + '|' + (ce.st || '');
      if (seenEdge[ek]) continue;
      seenEdge[ek] = 1;
      edges.push({ source: cea, target: ceb, st: ce.st || '' });
      inViewConn[cea] = 1;
      inViewConn[ceb] = 1;
    }
  }

  var nodes = [];
  for (i = 0; i < kept.length; i++) {
    var elObj = kept[i], sid = String(elObj.id);
    var sref = vvSourceRef(sid);
    var hasNotes = !!String(elObj.note || '').trim();
    nodes.push({
      id: sid,
      name: elObj.name,
      st: elObj.st || elObj.type || '',
      pkg: elObj.pkg || '',
      persp: vvPerspectiveFor(elObj.st),
      isOrphan: !globalConn[sid],
      viewOrphan: !inViewConn[sid],
      sourceRef: sref,
      hasRef: !!sref,
      hasNotes: hasNotes,
      x: 0, y: 0, w: 232, h: 76
    });
  }

  // 2-Pass Barycenter-Sortierung reduziert Kantenkreuzungen zwischen Nachbarspalten
  function barycenterSortCols(colLists) {
    if (colLists.length < 2) return;
    var nb = {}, bi, bj, ci;
    for (bi = 0; bi < edges.length; bi++) {
      var e0 = edges[bi];
      if (!nb[e0.source]) nb[e0.source] = [];
      if (!nb[e0.target]) nb[e0.target] = [];
      nb[e0.source].push(e0.target);
      nb[e0.target].push(e0.source);
    }
    function avgPos(id, posMap) {
      var arr = nb[id] || [], sum = 0, cnt = 0;
      for (var k0 = 0; k0 < arr.length; k0++) {
        if (posMap.hasOwnProperty(arr[k0])) { sum += posMap[arr[k0]]; cnt++; }
      }
      return cnt ? (sum / cnt) : 999;
    }
    for (var pass = 0; pass < 2; pass++) {
      for (ci = 1; ci < colLists.length; ci++) {
        var prevMap = {};
        for (bj = 0; bj < colLists[ci - 1].length; bj++) prevMap[colLists[ci - 1][bj].id] = bj;
        colLists[ci].sort(function (a, b) {
          var da = avgPos(a.id, prevMap), db = avgPos(b.id, prevMap);
          return da !== db ? da - db : String(a.name).localeCompare(String(b.name), 'de');
        });
      }
      for (ci = colLists.length - 2; ci >= 0; ci--) {
        var nextMap = {};
        for (bj = 0; bj < colLists[ci + 1].length; bj++) nextMap[colLists[ci + 1][bj].id] = bj;
        colLists[ci].sort(function (a, b) {
          var da = avgPos(a.id, nextMap), db = avgPos(b.id, nextMap);
          return da !== db ? da - db : String(a.name).localeCompare(String(b.name), 'de');
        });
      }
    }
  }

  // Layout mit grosszuegigen Konnektor-Gassen (strikt ueberlappungsfrei)
  var NW = 232, NH = 76, GX = 144, GY = 50, MX = 36, TOP = 82;
  var layout = vvLayoutFor(vpCode);
  var width = 1040, height = 380;
  var maxX = 980, maxY = 280;

  if (layout === 'columns') {
    var groups = {}, gKeys = [];
    for (i = 0; i < nodes.length; i++) {
      var gk = nodes[i].st || 'Element';
      if (!groups[gk]) { groups[gk] = []; gKeys.push(gk); }
      groups[gk].push(nodes[i]);
    }
    gKeys.sort();
    var colArr = gKeys.map(function (gk0) { return groups[gk0]; });
    barycenterSortCols(colArr);
    for (var ci = 0; ci < colArr.length; ci++) {
      var col = colArr[ci];
      for (var ri = 0; ri < col.length; ri++) {
        col[ri].x = MX + ci * (NW + GX);
        col[ri].y = TOP + ri * (NH + GY);
        if (col[ri].x + NW > maxX) maxX = col[ri].x + NW;
        if (col[ri].y + NH > maxY) maxY = col[ri].y + NH;
      }
    }
  } else {
    var connNodes = [], isoNodes = [];
    for (i = 0; i < nodes.length; i++) {
      if (inViewConn[nodes[i].id]) connNodes.push(nodes[i]);
      else isoNodes.push(nodes[i]);
    }
    var outAdj = {}, inDeg = {};
    for (i = 0; i < connNodes.length; i++) { outAdj[connNodes[i].id] = []; inDeg[connNodes[i].id] = 0; }
    for (i = 0; i < edges.length; i++) {
      if (outAdj[edges[i].source] && inDeg.hasOwnProperty(edges[i].target)) {
        outAdj[edges[i].source].push(edges[i].target);
        inDeg[edges[i].target]++;
      }
    }
    var layer = {}, q = [];
    for (i = 0; i < connNodes.length; i++) {
      if (inDeg[connNodes[i].id] === 0) { layer[connNodes[i].id] = 0; q.push(connNodes[i].id); }
    }
    var head = 0;
    while (head < q.length) {
      var u = q[head++], nxt = outAdj[u] || [];
      for (i = 0; i < nxt.length; i++) {
        var v = nxt[i];
        var cand = (layer[u] || 0) + 1;
        if (layer[v] == null || cand > layer[v]) {
          layer[v] = Math.min(cand, 6);
          q.push(v);
        }
      }
    }
    var cols = {};
    for (i = 0; i < connNodes.length; i++) {
      var ly = layer[connNodes[i].id] || 0;
      if (!cols[ly]) cols[ly] = [];
      cols[ly].push(connNodes[i]);
    }
    var cIdx = Object.keys(cols).map(Number).sort(function (a, b) { return a - b; });
    var orderedCols = cIdx.map(function (k0) { return cols[k0]; });
    barycenterSortCols(orderedCols);
    for (var lx = 0; lx < orderedCols.length; lx++) {
      var cList = orderedCols[lx];
      for (var lyi = 0; lyi < cList.length; lyi++) {
        cList[lyi].x = MX + lx * (NW + GX);
        cList[lyi].y = TOP + lyi * (NH + GY);
        if (cList[lyi].x + NW > maxX) maxX = cList[lyi].x + NW;
        if (cList[lyi].y + NH > maxY) maxY = cList[lyi].y + NH;
      }
    }
    var startY = connNodes.length ? (maxY + 56) : TOP;
    var isoCols = 4;
    for (i = 0; i < isoNodes.length; i++) {
      var colI = i % isoCols, rowI = Math.floor(i / isoCols);
      isoNodes[i].x = MX + colI * (NW + 44);
      isoNodes[i].y = startY + rowI * (NH + 34);
      if (isoNodes[i].x + NW > maxX) maxX = isoNodes[i].x + NW;
      if (isoNodes[i].y + NH > maxY) maxY = isoNodes[i].y + NH;
    }
  }
  width = Math.max(1040, maxX + 64);
  height = Math.max(320, maxY + 52);

  var orphanCnt = 0, noRefCnt = 0, noNotesCnt = 0;
  for (i = 0; i < nodes.length; i++) {
    if (nodes[i].isOrphan) orphanCnt++;
    if (!nodes[i].hasRef) noRefCnt++;
    if (!nodes[i].hasNotes && !/Role$/.test(nodes[i].st)) noNotesCnt++;
  }
  return {
    vp: vpCode, title: vp.n || vpCode, layout: layout, focus: focus,
    includeOrphans: includeOrphans, width: width, height: height,
    nodes: nodes, edges: edges,
    stats: { nodes: nodes.length, edges: edges.length, orphans: orphanCnt, noRef: noRefCnt, noNotes: noNotesCnt, truncated: truncated }
  };
}

function vvOrthoPath(pts, radius) {
  var r0 = radius || 8;
  var clean = [pts[0]], i;
  for (i = 1; i < pts.length; i++) {
    if (Math.abs(pts[i][0] - clean[clean.length - 1][0]) > 0.5 || Math.abs(pts[i][1] - clean[clean.length - 1][1]) > 0.5) {
      clean.push(pts[i]);
    }
  }
  if (clean.length <= 2) {
    return 'M ' + clean[0][0].toFixed(1) + ' ' + clean[0][1].toFixed(1) + ' L ' + clean[clean.length - 1][0].toFixed(1) + ' ' + clean[clean.length - 1][1].toFixed(1);
  }
  var d = ['M ' + clean[0][0].toFixed(1) + ' ' + clean[0][1].toFixed(1)];
  for (i = 1; i < clean.length - 1; i++) {
    var p0 = clean[i - 1], p1 = clean[i], p2 = clean[i + 1];
    var v1x = p1[0] - p0[0], v1y = p1[1] - p0[1];
    var v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
    var l1 = Math.sqrt(v1x * v1x + v1y * v1y), l2 = Math.sqrt(v2x * v2x + v2y * v2y);
    if (l1 < 1 || l2 < 1) { d.push('L ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1)); continue; }
    var r = Math.min(r0, l1 * 0.45, l2 * 0.45);
    var ax = p1[0] - (v1x / l1) * r, ay = p1[1] - (v1y / l1) * r;
    var bx = p1[0] + (v2x / l2) * r, by = p1[1] + (v2y / l2) * r;
    d.push('L ' + ax.toFixed(1) + ' ' + ay.toFixed(1) + ' Q ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) + ' ' + bx.toFixed(1) + ' ' + by.toFixed(1));
  }
  d.push('L ' + clean[clean.length - 1][0].toFixed(1) + ' ' + clean[clean.length - 1][1].toFixed(1));
  return d.join(' ');
}

function vvRectsOverlap(a, b) {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function renderVirtualViewSVG(view) {
  var w = view.width, h = view.height, nodes = view.nodes, edges = view.edges;
  var nm = {}, i;
  for (i = 0; i < nodes.length; i++) nm[nodes[i].id] = nodes[i];
  var vpCol = VV_PERSP_COLORS[vvPerspectiveForCode(view.vp)] || VV_PERSP_COLORS['Architecture Foundation'];
  var bw = String(view.vp || '').length > 3 ? 68 : 54;
  var s = [];
  s.push('<svg xmlns="http://www.w3.org/2000/svg" id="vv-svg-el" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" style="font-family:Segoe UI,system-ui,sans-serif;background:#FFFFFF;max-width:100%;height:auto;border:1px solid #CBD5E1;border-radius:8px">');
  s.push('<defs>' +
    '<marker id="vv-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#475569"/></marker>' +
    '<marker id="vv-arr-m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#94A3B8"/></marker>' +
    '</defs>');
  s.push('<rect x="0" y="0" width="' + w + '" height="50" fill="#1E293B"/>');
  s.push('<rect x="14" y="10" width="' + bw + '" height="30" rx="5" fill="' + vpCol[0] + '" stroke="' + vpCol[1] + '" stroke-width="1.5"/>');
  s.push('<text x="' + (14 + Math.round(bw / 2)) + '" y="30" text-anchor="middle" fill="' + vpCol[2] + '" font-size="13.5" font-weight="800">' + esc(view.vp) + '</text>');
  s.push('<text x="' + (26 + bw) + '" y="26" fill="#F8FAFC" font-size="14.5" font-weight="700">' + esc(view.title) + (view.focus ? ' · Fokus: ' + esc(view.focus) : '') + '</text>');
  s.push('<text x="' + (26 + bw) + '" y="42" fill="#CBD5E1" font-size="11">ADMBw-Farbschema (Leitfaden · rein lesend) · ' + view.stats.nodes + ' Elemente · ' + view.stats.edges + ' Beziehungen · ' + view.stats.orphans + ' Waisen · ' + view.stats.noNotes + ' ohne Notes (VÜ-MK01)</text>');

  // --- Ueberlappungsarmes Konnektor-Routing mit verteilten Ports & Gassen ---
  var validEdges = [];
  for (i = 0; i < edges.length; i++) {
    if (nm[edges[i].source] && nm[edges[i].target]) validEdges.push(edges[i]);
  }
  var xsMap = {}, distinctXs = [];
  for (i = 0; i < nodes.length; i++) {
    var rx = Math.round(nodes[i].x);
    if (!xsMap[rx]) { xsMap[rx] = 1; distinctXs.push(rx); }
  }
  distinctXs.sort(function (a, b) { return a - b; });
  var xToCol = {};
  for (i = 0; i < distinctXs.length; i++) xToCol[distinctXs[i]] = i;

  var outPorts = {}, inPorts = {}, edgeKind = [], gutterGrp = {}, sameColGrp = {}, skipGrp = {};
  function addMapList(m, key, val) { if (!m[key]) m[key] = []; m[key].push(val); }

  for (i = 0; i < validEdges.length; i++) {
    var ve = validEdges[i], src = nm[ve.source], tgt = nm[ve.target];
    var sc = xToCol[Math.round(src.x)] || 0, tc = xToCol[Math.round(tgt.x)] || 0;
    if (sc === tc) {
      var yLo = Math.min(src.y, tgt.y), yHi = Math.max(src.y, tgt.y), blocked = false;
      for (var ni = 0; ni < nodes.length; ni++) {
        var nn = nodes[ni];
        if (nn.id !== src.id && nn.id !== tgt.id && Math.abs(nn.x - src.x) < 24 && nn.y > yLo && nn.y < yHi) { blocked = true; break; }
      }
      if (!blocked && tgt.y > src.y) {
        edgeKind.push('v_direct');
        addMapList(outPorts, src.id + '|bottom', i);
        addMapList(inPorts, tgt.id + '|top', i);
      } else {
        edgeKind.push('same_col_loop');
        addMapList(outPorts, src.id + '|right', i);
        addMapList(inPorts, tgt.id + '|right', i);
        addMapList(sameColGrp, sc, i);
      }
    } else if (tc === sc + 1) {
      edgeKind.push('adj_fwd');
      addMapList(outPorts, src.id + '|right', i);
      addMapList(inPorts, tgt.id + '|left', i);
      addMapList(gutterGrp, sc, i);
    } else {
      edgeKind.push('long_span');
      addMapList(outPorts, src.id + '|' + (tc > sc ? 'right' : 'left'), i);
      addMapList(inPorts, tgt.id + '|' + (tc > sc ? 'left' : 'right'), i);
      addMapList(skipGrp, Math.round(Math.min(src.y, tgt.y) / 110), i);
    }
  }

  var outPos = {}, inPos = {}, pk, pArr, rank, frac, pParts, pNode, pSide, xPt;
  for (pk in outPorts) {
    if (!outPorts.hasOwnProperty(pk)) continue;
    pParts = pk.split('|'); pNode = nm[pParts[0]]; pSide = pParts[1]; pArr = outPorts[pk];
    if (pSide === 'right' || pSide === 'left') {
      pArr.sort(function (a, b) { return nm[validEdges[a].target].y - nm[validEdges[b].target].y; });
      xPt = pSide === 'right' ? (pNode.x + pNode.w) : pNode.x;
      for (rank = 0; rank < pArr.length; rank++) {
        frac = pArr.length === 1 ? 0.5 : (0.20 + 0.60 * rank / (pArr.length - 1));
        outPos[pArr[rank]] = [xPt, pNode.y + pNode.h * frac];
      }
    } else {
      pArr.sort(function (a, b) { return nm[validEdges[a].target].x - nm[validEdges[b].target].x; });
      for (rank = 0; rank < pArr.length; rank++) {
        frac = pArr.length === 1 ? 0.5 : (0.30 + 0.40 * rank / (pArr.length - 1));
        outPos[pArr[rank]] = [pNode.x + pNode.w * frac, pNode.y + pNode.h];
      }
    }
  }
  for (pk in inPorts) {
    if (!inPorts.hasOwnProperty(pk)) continue;
    pParts = pk.split('|'); pNode = nm[pParts[0]]; pSide = pParts[1]; pArr = inPorts[pk];
    if (pSide === 'right' || pSide === 'left') {
      pArr.sort(function (a, b) { return nm[validEdges[a].source].y - nm[validEdges[b].source].y; });
      xPt = pSide === 'right' ? (pNode.x + pNode.w) : pNode.x;
      for (rank = 0; rank < pArr.length; rank++) {
        frac = pArr.length === 1 ? 0.5 : (0.20 + 0.60 * rank / (pArr.length - 1));
        inPos[pArr[rank]] = [xPt, pNode.y + pNode.h * frac];
      }
    } else {
      pArr.sort(function (a, b) { return nm[validEdges[a].source].x - nm[validEdges[b].source].x; });
      for (rank = 0; rank < pArr.length; rank++) {
        frac = pArr.length === 1 ? 0.5 : (0.30 + 0.40 * rank / (pArr.length - 1));
        inPos[pArr[rank]] = [pNode.x + pNode.w * frac, pNode.y];
      }
    }
  }

  var gutterLaneX = {}, sameLaneX = {}, skipOff = {};
  for (pk in gutterGrp) {
    if (!gutterGrp.hasOwnProperty(pk)) continue;
    var gSc = Number(pk); pArr = gutterGrp[pk];
    pArr.sort(function (a, b) { return (outPos[a][1] + inPos[a][1]) - (outPos[b][1] + inPos[b][1]); });
    var xl = distinctXs[gSc] + 232 + 22;
    var xr = (gSc + 1 < distinctXs.length) ? (distinctXs[gSc + 1] - 22) : (xl + 80);
    var sp = Math.max(12, xr - xl);
    for (rank = 0; rank < pArr.length; rank++) gutterLaneX[pArr[rank]] = xl + (sp * (rank + 1) / (pArr.length + 1));
  }
  for (pk in sameColGrp) {
    if (!sameColGrp.hasOwnProperty(pk)) continue;
    var sBase = distinctXs[Number(pk)] + 232 + 14;
    pArr = sameColGrp[pk];
    for (rank = 0; rank < pArr.length; rank++) sameLaneX[pArr[rank]] = sBase + Math.min(rank, 6) * 8.5;
  }
  for (pk in skipGrp) {
    if (!skipGrp.hasOwnProperty(pk)) continue;
    pArr = skipGrp[pk];
    for (rank = 0; rank < pArr.length; rank++) skipOff[pArr[rank]] = -18 - (rank % 4) * 7.5;
  }

  var nodeBoxes = nodes.map(function (n0) { return [n0.x - 6, n0.y - 6, n0.x + n0.w + 6, n0.y + n0.h + 6]; });
  var placedLabels = [], labelParts = [], drawOrder = [];
  for (i = 0; i < validEdges.length; i++) if (edgeKind[i] === 'long_span') drawOrder.push(i);
  for (i = 0; i < validEdges.length; i++) if (edgeKind[i] !== 'long_span') drawOrder.push(i);

  for (var di = 0; di < drawOrder.length; di++) {
    var ei = drawOrder[di], e = validEdges[ei], srcE = nm[e.source], tgtE = nm[e.target], kind = edgeKind[ei];
    var op = outPos[ei], ip = inPos[ei], sx = op[0], sy = op[1], tx = ip[0], ty = ip[1];
    var pts, lx, ly, scCol = '#475569', dashAttr = '', mk = 'url(#vv-arr)', sw = '1.5';
    if (kind === 'v_direct') {
      pts = [[sx, sy], [sx, (sy + ty) / 2], [tx, (sy + ty) / 2], [tx, ty]];
      lx = (sx + tx) / 2; ly = (sy + ty) / 2;
    } else if (kind === 'adj_fwd') {
      var lnx = gutterLaneX[ei];
      if (Math.abs(sy - ty) < 4) { pts = [[sx, sy], [tx, ty]]; lx = (sx + tx) / 2; ly = sy - 9; }
      else { pts = [[sx, sy], [lnx, sy], [lnx, ty], [tx, ty]]; lx = lnx; ly = (sy + ty) / 2; }
    } else if (kind === 'same_col_loop') {
      var slx = sameLaneX[ei];
      pts = [[sx, sy], [slx, sy], [slx, ty], [tx, ty]];
      lx = slx + 4; ly = (sy + ty) / 2; scCol = '#64748B'; sw = '1.35';
    } else {
      var cy = Math.min(srcE.y, tgtE.y) + (skipOff[ei] || -20);
      if (cy < 60) cy = Math.max(srcE.y + srcE.h, tgtE.y + tgtE.h) + 18;
      var dxO = tx >= sx ? 16 : -16, dxI = tx >= sx ? -16 : 16;
      pts = [[sx, sy], [sx + dxO, sy], [sx + dxO, cy], [tx + dxI, cy], [tx + dxI, ty], [tx, ty]];
      lx = (sx + tx) / 2; ly = cy; scCol = '#94A3B8'; dashAttr = ' stroke-dasharray="5,3"'; mk = 'url(#vv-arr-m)'; sw = '1.25';
    }
    var tip = esc(srcE.name + ' —«' + e.st + '»→ ' + tgtE.name);
    s.push('<path class="vv-edge" data-idx="' + ei + '" data-src="' + esc(e.source) + '" data-tgt="' + esc(e.target) + '" d="' + vvOrthoPath(pts, 8) + '" fill="none" stroke="' + scCol + '" stroke-width="' + sw + '"' + dashAttr + ' marker-end="' + mk + '" opacity="0.92"><title>' + tip + '</title></path>');

    if (kind !== 'long_span' && e.st) {
      var rawLbl = '«' + e.st + '»';
      var shortLbl = rawLbl.length <= 24 ? rawLbl : (rawLbl.slice(0, 22) + '…»');
      var lw = shortLbl.length * 5.6 + 10, lh = 15;
      var candBox = [lx - lw / 2, ly - lh / 2, lx + lw / 2, ly + lh / 2];
      var collides = false, ci0;
      for (ci0 = 0; ci0 < nodeBoxes.length; ci0++) if (vvRectsOverlap(candBox, nodeBoxes[ci0])) { collides = true; break; }
      if (!collides) for (ci0 = 0; ci0 < placedLabels.length; ci0++) if (vvRectsOverlap(candBox, placedLabels[ci0])) { collides = true; break; }
      if (!collides) {
        placedLabels.push(candBox);
        labelParts.push(
          '<g class="vv-elbl" data-idx="' + ei + '" data-src="' + esc(e.source) + '" data-tgt="' + esc(e.target) + '" transform="translate(' + lx.toFixed(1) + ',' + ly.toFixed(1) + ')" style="pointer-events:none">' +
          '<rect x="' + (-lw / 2).toFixed(1) + '" y="' + (-lh / 2).toFixed(1) + '" width="' + lw.toFixed(1) + '" height="' + lh.toFixed(1) + '" rx="3" fill="#FFFFFF" fill-opacity="0.94" stroke="#E2E8F0" stroke-width="0.8"/>' +
          '<text x="0" y="3.2" text-anchor="middle" fill="#334155" font-size="9.5" font-weight="600">' + esc(shortLbl) + '</text>' +
          '</g>'
        );
      }
    }
  }
  for (i = 0; i < labelParts.length; i++) s.push(labelParts[i]);

  for (i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    var col = vvColorsFor(n.st, n.persp);
    var dash = n.isOrphan ? ' stroke-dasharray="6,3"' : '';
    var strokeCol = n.isOrphan ? '#B91C1C' : col[1];
    var strokeW = n.isOrphan ? '2.4' : '1.8';
    var shortName = n.name.length > 29 ? (n.name.slice(0, 28) + '…') : n.name;
    var pkgParts = String(n.pkg || '').split('/').map(function (x) { return x.trim(); }).filter(Boolean);
    var pkgLeaf = pkgParts.length ? pkgParts[pkgParts.length - 1] : '—';
    var flags = [];
    if (n.isOrphan) flags.push('WAISE');
    if (!n.hasNotes && !/Role$/.test(n.st)) flags.push('ohne Notes');
    var flagTxt = flags.length ? (' · ' + flags.join(' · ')) : '';
    var titleCol = (col[0] === '#9370DB') ? '#FFFFFF' : '#111827';
    var subCol = (col[0] === '#9370DB') ? '#F1F5F9' : '#1F2937';
    s.push('<g class="vv-node" data-id="' + esc(n.id) + '" data-x="' + n.x + '" data-y="' + n.y + '" data-w="' + n.w + '" data-h="' + n.h + '" transform="translate(' + n.x + ',' + n.y + ')" style="cursor:grab;user-select:none">' +
      '<title>' + esc(n.name + ' («' + n.st + '»)\nPaket: ' + n.pkg + '\nZiehen: Verschieben · Klick: Steckbrief') + '</title>' +
      '<rect x="0" y="0" width="' + n.w + '" height="' + n.h + '" rx="4" fill="' + col[0] + '" stroke="' + strokeCol + '" stroke-width="' + strokeW + '"' + dash + '/>' +
      '<text x="10" y="18" fill="' + col[2] + '" font-size="10.5" font-weight="700" style="pointer-events:none">«' + esc(n.st) + '»' + esc(flagTxt) + '</text>' +
      '<text x="10" y="41" fill="' + titleCol + '" font-size="13" font-weight="700" style="pointer-events:none">' + esc(shortName) + '</text>' +
      '<text x="10" y="62" fill="' + subCol + '" font-size="10" opacity="0.82" style="pointer-events:none">Paket: ' + esc(pkgLeaf.slice(0, 32)) + '</text>' +
      '</g>');
  }
  if (!nodes.length) {
    s.push('<text x="' + Math.round(w / 2) + '" y="' + Math.round(h / 2) + '" text-anchor="middle" fill="#64748B" font-size="14">Keine passenden Elemente für Sicht ' + esc(view.vp) + ' in der Datenbasis.</text>');
  }
  s.push('</svg>');
  return s.join('');
}

function initVirtualViewDrag(svgEl) {
  if (!svgEl) return;
  var nodeState = {};
  var gNodes = svgEl.querySelectorAll('g.vv-node');
  var i;
  for (i = 0; i < gNodes.length; i++) {
    var gn = gNodes[i];
    nodeState[gn.getAttribute('data-id')] = {
      el: gn,
      x: parseFloat(gn.getAttribute('data-x')) || 0,
      y: parseFloat(gn.getAttribute('data-y')) || 0,
      w: parseFloat(gn.getAttribute('data-w')) || 232,
      h: parseFloat(gn.getAttribute('data-h')) || 76
    };
  }
  var pathEls = svgEl.querySelectorAll('path.vv-edge');
  var lblByIdx = {};
  var lblEls = svgEl.querySelectorAll('g.vv-elbl');
  for (i = 0; i < lblEls.length; i++) lblByIdx[lblEls[i].getAttribute('data-idx')] = lblEls[i];

  function rerouteEdgesFor(nid) {
    for (var ei = 0; ei < pathEls.length; ei++) {
      var p = pathEls[ei];
      var sid = p.getAttribute('data-src'), tid = p.getAttribute('data-tgt');
      if (sid !== nid && tid !== nid) continue;
      var a = nodeState[sid], b = nodeState[tid];
      if (!a || !b) continue;
      var sx, sy, tx, ty, pts, lx, ly;
      var dxC = (b.x + b.w / 2) - (a.x + a.w / 2);
      var dyC = (b.y + b.h / 2) - (a.y + a.h / 2);
      if (Math.abs(dxC) >= Math.abs(dyC) * 0.75) {
        if (dxC >= 0) {
          sx = a.x + a.w; sy = a.y + a.h / 2;
          tx = b.x; ty = b.y + b.h / 2;
        } else {
          sx = a.x; sy = a.y + a.h / 2;
          tx = b.x + b.w; ty = b.y + b.h / 2;
        }
        var mx = (sx + tx) / 2;
        pts = Math.abs(sy - ty) < 4 ? [[sx, sy], [tx, ty]] : [[sx, sy], [mx, sy], [mx, ty], [tx, ty]];
        lx = mx; ly = (sy + ty) / 2;
      } else {
        if (dyC >= 0) {
          sx = a.x + a.w / 2; sy = a.y + a.h;
          tx = b.x + b.w / 2; ty = b.y;
        } else {
          sx = a.x + a.w / 2; sy = a.y;
          tx = b.x + b.w / 2; ty = b.y + b.h;
        }
        var my = (sy + ty) / 2;
        pts = Math.abs(sx - tx) < 4 ? [[sx, sy], [tx, ty]] : [[sx, sy], [sx, my], [tx, my], [tx, ty]];
        lx = (sx + tx) / 2; ly = my;
      }
      p.setAttribute('d', vvOrthoPath(pts, 8));
      var lbl = lblByIdx[p.getAttribute('data-idx')];
      if (lbl) lbl.setAttribute('transform', 'translate(' + lx.toFixed(1) + ',' + ly.toFixed(1) + ')');
    }
  }

  function svgPoint(ev) {
    var pt = svgEl.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    var ctm = svgEl.getScreenCTM();
    return ctm ? pt.matrixTransform(ctm.inverse()) : { x: ev.clientX, y: ev.clientY };
  }

  var active = null;
  svgEl.addEventListener('pointerdown', function (ev) {
    var g = ev.target && ev.target.closest ? ev.target.closest('g.vv-node') : null;
    if (!g) return;
    ev.preventDefault();
    var id = g.getAttribute('data-id'), st = nodeState[id];
    if (!st) return;
    var p0 = svgPoint(ev);
    active = { id: id, st: st, sx: p0.x, sy: p0.y, ox: st.x, oy: st.y, moved: false };
    g.style.cursor = 'grabbing';
    svgEl.appendChild(g); // gezogenes Element in den Vordergrund holen
    if (svgEl.setPointerCapture) { try { svgEl.setPointerCapture(ev.pointerId); } catch (_) {} }
  });

  svgEl.addEventListener('pointermove', function (ev) {
    if (!active) return;
    var p1 = svgPoint(ev);
    var dx = p1.x - active.sx, dy = p1.y - active.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) active.moved = true;
    var nx = Math.max(8, active.ox + dx);
    var ny = Math.max(58, active.oy + dy);
    active.st.x = nx; active.st.y = ny;
    active.st.el.setAttribute('transform', 'translate(' + nx.toFixed(1) + ',' + ny.toFixed(1) + ')');
    active.st.el.setAttribute('data-x', nx.toFixed(1));
    active.st.el.setAttribute('data-y', ny.toFixed(1));
    rerouteEdgesFor(active.id);
  });

  function finishDrag(ev) {
    if (!active) return;
    var cur = active;
    active = null;
    cur.st.el.style.cursor = 'grab';
    if (svgEl.releasePointerCapture && ev && ev.pointerId != null) {
      try { svgEl.releasePointerCapture(ev.pointerId); } catch (_) {}
    }
    if (!cur.moved) {
      openElement(cur.id);
    }
  }
  svgEl.addEventListener('pointerup', finishDrag);
  svgEl.addEventListener('pointercancel', finishDrag);
}

function downloadVirtualViewSVG(vpCode) {
  var svgEl = el('vv-svg-el');
  if (!svgEl) return;
  var blob = new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Virtuelle_Sicht_' + (vpCode || 'ADMBw') + '.svg';
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
}

function refreshVirtualViewInVP(vpCode) {
  var focusInp = el('vp-vv-focus');
  var orphChk = el('vp-vv-orphans');
  var host = el('vp-vv-canvas');
  var info = el('vp-vv-info');
  if (!host) return;
  var view = projectVirtualViewJS(vpCode, {
    focus: focusInp ? focusInp.value : '',
    includeOrphans: orphChk ? orphChk.checked : true
  });
  host.innerHTML = renderVirtualViewSVG(view);
  initVirtualViewDrag(el('vv-svg-el'));
  if (info) {
    info.innerHTML = '<b>' + view.stats.nodes + '</b> Elemente · <b>' + view.stats.edges + '</b> Beziehungen · ' +
      '<span style="color:#B45309"><b>' + view.stats.orphans + '</b> Waisen (gestrichelt)</span>' +
      (view.stats.truncated ? ' · <i>+' + view.stats.truncated + ' weitere über Fokus filterbar</i>' : '') +
      ' — <i>Elemente lassen sich per Ziehen verschieben · Klick öffnet den Steckbrief</i>';
  }
}

/* ---------- ADMBw-Viewpoint öffnen ---------- */
function openVP(id, vvOpts) {
  CURVP = id;
  var vp = ADMBW_DATA.vp[id];
  if (!vp) return;
  navPush({ kind: 'vp', args: [id, vvOpts || null], label: 'Sicht ' + id });
  EXPCTX = { fname: 'Viewpoint_' + id, kind: 'ADMBw-Viewpoint', label: 'Sicht ' + id + ' – ' + vp.n };
  PRINTCTX = 'Sicht ' + id + ' – ' + vp.n;
  G.mode = 'vp'; G.root = null; G.built = false;
  var st = VPSTAT[id] || { els: 0, rels: 0, diags: 0 };
  var d = ADMBW_DATA;
  var h = [];
  h.push('<div class="crumb"><a href="javascript:showView(\'explorer\')">🧭 Erkunden</a> &nbsp;·&nbsp; <a href="javascript:showView(\'grid\')">🖼️ Sichten (ADMBw)</a> &nbsp;▸&nbsp; <b>' + esc(id) + '</b></div>');
  h.push(vpQuickStripHtml(id));
  h.push('<h2>' + esc(id) + ' &ndash; ' + esc(vp.n) + '</h2>');
  h.push('<div class="kpis"><span><b>' + st.diags + '</b> Diagramme</span><span><b>' + st.els + '</b> Elemente</span><span><b>' + st.rels + '</b> Beziehungen</span></div>');
  if (vp.desc) h.push('<div class="purpose"><b>Zweck (ADMBw-Dokumentation):</b> ' + esc(vp.desc) + '</div>');

  h.push('<div class="vp-actions">');
  h.push('<span class="vswitch">Ansicht: <button id="btn-mode-list" class="on" onclick="setVPMode(\'list\')">☰ Virtuelle Sicht &amp; Details</button><button id="btn-mode-graph" onclick="setVPMode(\'graph\')">◉ Zusammenhänge (Graph)</button></span>');
  h.push('<span class="vexport">' + compactExportMenuHtml() + '</span>');
  h.push('</div>');

  h.push('<div class="vp-list" id="vp-list">');

  // Virtuelle On-Demand-Sicht direkt aus der Datenbasis (rein lesend)
  var vInitFocus = (vvOpts && vvOpts.focus) ? String(vvOpts.focus) : '';
  var vInitOrph = (vvOpts && vvOpts.includeOrphans === false) ? '' : ' checked';
  h.push('<div class="diagbox" style="border-left:4px solid #0F766E;margin-bottom:14px">' +
    '<div class="diagbox-hdr">' +
      '<div><span class="diagtitle">✨ Virtuelle Sicht ' + esc(id) + ' on-demand</span> <span class="diagsub">(aus Datenbasis generiert · ändert das Modell nicht)</span></div>' +
      '<div class="diagtools" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        '<input type="text" id="vp-vv-focus" class="eh-q" list="eam-st-list" style="width:180px;padding:4px 7px;font-size:12px" placeholder="Fokus-Filter …" value="' + esc(vInitFocus) + '" oninput="refreshVirtualViewInVP(\'' + esc(id) + '\')">' +
        '<label style="font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:4px"><input type="checkbox" id="vp-vv-orphans"' + vInitOrph + ' onchange="refreshVirtualViewInVP(\'' + esc(id) + '\')"> Waisen zeigen</label>' +
        '<button type="button" class="btn-sm" onclick="refreshVirtualViewInVP(\'' + esc(id) + '\')" title="Manuell verschobene Elemente wieder anordnen">↺ Layout zurücksetzen</button>' +
        '<button type="button" class="btn-sm pri" onclick="downloadVirtualViewSVG(\'' + esc(id) + '\')">⤓ SVG laden</button>' +
      '</div>' +
    '</div>' +
    '<div id="vp-vv-info" class="dim" style="font-size:12px;padding:6px 12px 4px"></div>' +
    '<div id="vp-vv-canvas" style="padding:8px 12px 12px;overflow:auto"></div>' +
    '</div>');

  var diags = [], i;
  for (i = 0; i < DIAGS.length; i++) if (DIAGS[i].prefix === id) diags.push(DIAGS[i]);
  h.push('<h3>Vorhandene Diagramme zu dieser Sicht (' + diags.length + ')</h3>');
  if (!diags.length) {
    h.push('<div class="hint">Keine Diagramme mit dem Präfix „' + esc(id) + '“ im Modell gefunden. Tipp: Prüfen Sie den Reiter <b>„🧭 Erkunden“</b> für frei benannte Diagramme.</div>');
  } else {
    h.push('<div class="diaglist">');
    for (i = 0; i < diags.length; i++) {
      var dg = diags[i];
      h.push('<div class="diagbox">' +
        '<div class="diagbox-hdr">' +
          '<div><span class="diagtitle">🖼️ ' + esc(dg.name) + '</span><span class="diagsub">(📁 ' + esc(dg.pkgPath) + ')</span></div>' +
          '<div class="diagtools">' +
            '<button class="btn-sm pri" onclick="openDiagramView(' + dg.id + ')">🔍 Einzel-Sicht</button>' +
            '<button class="btn-sm" onclick="openDiagramView(' + dg.id + ', \'graph\')">◉ Graph</button>' +
            '<button class="btn-sm amber" onclick="exportDiagramPNG(' + dg.id + ')">📸 PNG</button>' +
            '<button class="btn-sm green" onclick="exportDiagramXLSX(' + dg.id + ')">📊 Excel (.xlsx)</button>' +
          '</div>' +
        '</div>' +
        '<div class="svgwrap" id="diag-' + dg.id + '"></div></div>');
    }
    h.push('</div>');
  }

  var els = [], want = {};
  for (i = 0; i < vp.els.length; i++) want[vp.els[i]] = 1;
  for (var oid in OBJS) {
    if (!OBJS.hasOwnProperty(oid)) continue;
    if (want[OBJS[oid].st]) els.push(OBJS[oid]);
  }
  els.sort(function (a, b) { return a.st === b.st ? a.name.localeCompare(b.name, 'de') : a.st.localeCompare(b.st, 'de'); });

  h.push(renderDistBar(els, 'vp-list'));
  h.push('<div class="vpfilterwrap"><input class="vpfilter" list="eam-st-list" placeholder="🔍 Tabellen filtern (Name, Alias, Stereotype, Paket) …" oninput="filterRows(this)"><button type="button" class="ms-add" onclick="addTableFilter(this)" title="Weiteres Filterfeld ergänzen (ODER-verknüpft)">＋</button></div>');
  h.push('<h3>Elemente im Modell (' + els.length + ')</h3>');
  if (!els.length) {
    h.push('<div class="hint">Keine Modell-Elemente dieser Sicht vorhanden.</div>');
  } else {
    h.push('<table class="data"><thead><tr><th>Name</th><th>Stereotype</th><th>Alias</th><th>Paketpfad</th><th>Sichten</th></tr></thead><tbody>');
    for (i = 0; i < els.length; i++) {
      var dc = (OBJ_DIAGS[String(els[i].id)] || []).length;
      h.push('<tr class="clickable" onclick="openElement(\'' + els[i].id + '\')"><td><b>' + esc(els[i].name) + '</b></td><td><code>' + esc(els[i].st) + '</code></td><td>' + esc(els[i].alias) + '</td><td class="dim">' + esc(els[i].pkg) + '</td><td>' + (dc ? '<span class="b b-diag">' + dc + '</span>' : '–') + '</td></tr>');
    }
    h.push('</tbody></table>');
  }

  var rules = d.topo[id] || [], relSet = {};
  for (i = 0; i < rules.length; i++) relSet[rules[i].rel] = 1;
  var rels = [];
  for (i = 0; i < CONS.length; i++) {
    if (relSet[CONS[i].st]) rels.push(CONS[i]);
  }
  h.push('<h3>Beziehungen im Modell (' + rels.length + ')</h3>');
  if (!rels.length) {
    h.push('<div class="hint">Keine Modell-Beziehungen dieser Sicht vorhanden.</div>');
  } else {
    h.push('<table class="data"><thead><tr><th>Quelle</th><th>Beziehung</th><th>Ziel</th></tr></thead><tbody>');
    var shown = 0;
    for (i = 0; i < rels.length && shown < 300; i++) {
      var a = OBJS[rels[i].a], b = OBJS[rels[i].b];
      h.push('<tr class="clickable" onclick="openElement(\'' + rels[i].a + '\')"><td>' + esc(a ? a.name : '?') + '</td><td><code>' + esc(rels[i].st) + '</code></td><td>' + esc(b ? b.name : '?') + '</td></tr>');
      shown++;
    }
    h.push('</tbody></table>');
    if (rels.length > 300) h.push('<div class="hint">… ' + (rels.length - 300) + ' weitere (vollständig im Excel-/CSV-Export).</div>');
  }

  h.push('<h3>ADMBw-Regelwerk dieser Sicht</h3>');
  h.push('<div class="rules"><div class="rulecol"><b>Erlaubte Meta-Modell-Elemente (' + vp.els.length + ')</b><div class="rulelist">');
  for (i = 0; i < vp.els.length; i++) h.push('<code>' + esc(vp.els[i]) + '</code> ');
  h.push('</div></div><div class="rulecol"><b>Erlaubte Topologie (' + rules.length + ' Regeln)</b><div class="rulelist">');
  for (i = 0; i < rules.length; i++) {
    h.push('<div class="rule"><span class="dim">' + esc(rules[i]['from'].join('; ')) + '</span> &rarr; <code>' + esc(rules[i].rel) + '</code> &rarr; <span class="dim">' + esc(rules[i].to.join('; ')) + '</span></div>');
  }
  if (!rules.length) h.push('<span class="dim">Keine Topologie-Regeln hinterlegt.</span>');
  h.push('</div></div></div>');

  h.push('</div>'); /* /vp-list */
  h.push('<div class="vp-graph" id="vp-graph" style="display:none"></div>');

  CURDATA = { els: els, rels: rels, diags: diags };
  VPMODE = 'list';
  el('vpbox').innerHTML = h.join('');
  showView('vp', 'sichten');

  refreshVirtualViewInVP(id);
  for (i = 0; i < diags.length; i++) renderDiagram(diags[i], el('diag-' + diags[i].id));
}

/* ================================================================
   SEARCH-FIRST: GLOBALE SUCHE ÜBER SICHTEN, PAKETE & ELEMENTE
   (inkl. iterativer Mehrfach-Suchfelder via + Symbol)
   ================================================================ */
var SEARCH_EXTRA = [];
var SEARCH_MODE = 'or'; /* 'or' = zusätzlich ergänzen, 'and' = einschränken */
var SEL_ITEMS = []; /* Persistente Auswahl-Chips: {kind:'el'|'term', id, label, st} */
var SEL_BRIDGE = true; /* Verbindungspfade (bis 3 Hops) zwischen ausgewählten Elementen im Graph mit anzeigen */

function selIndexOfEl(oid) {
  oid = String(oid);
  for (var i = 0; i < SEL_ITEMS.length; i++) if (SEL_ITEMS[i].kind === 'el' && SEL_ITEMS[i].id === oid) return i;
  return -1;
}
function selHasEl(oid) { return selIndexOfEl(oid) >= 0; }
function selIndexOfTerm(term) {
  var tl = String(term || '').trim().toLowerCase();
  for (var i = 0; i < SEL_ITEMS.length; i++) if (SEL_ITEMS[i].kind === 'term' && SEL_ITEMS[i].label.toLowerCase() === tl) return i;
  return -1;
}
function selToggleElement(oid, silent) {
  oid = String(oid);
  var o = OBJS[oid];
  if (!o) return;
  var idx = selIndexOfEl(oid);
  if (idx >= 0) {
    SEL_ITEMS.splice(idx, 1);
    if (!silent) toast('Aus Auswahl entfernt: ' + (o.name || oid));
  } else {
    SEL_ITEMS.push({ kind: 'el', id: oid, label: o.name || '(ohne Name)', st: o.st || '' });
    if (!silent) toast('Zur Auswahl gemerkt (' + SEL_ITEMS.length + '): ' + (o.name || oid));
  }
  renderSelectionBar();
  var box = el('gsres');
  if (box && box.style.display === 'block') globalSearch();
}
function selAddTerm(term) {
  var t = String(term || '').trim();
  if (t.length < 2) return;
  if (selIndexOfTerm(t) < 0) {
    SEL_ITEMS.push({ kind: 'term', id: null, label: t, st: '' });
  }
  var inp = el('globalsearch');
  if (inp) { inp.value = ''; inp.focus(); }
  var box = el('gsres');
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
  var clr = el('gsclear');
  if (clr) clr.style.display = 'none';
  renderSelectionBar();
}
function selRemove(idx) {
  if (idx < 0 || idx >= SEL_ITEMS.length) return;
  SEL_ITEMS.splice(idx, 1);
  renderSelectionBar();
  var box = el('gsres');
  if (box && box.style.display === 'block') globalSearch();
}
function selClear() {
  SEL_ITEMS = [];
  renderSelectionBar();
  var box = el('gsres');
  if (box && box.style.display === 'block') globalSearch();
}
function selResolveElements() {
  var seen = {}, els = [], pinnedIds = {}, i, k;
  for (i = 0; i < SEL_ITEMS.length; i++) {
    var it = SEL_ITEMS[i];
    if (it.kind === 'el' && it.id && OBJS[it.id]) {
      if (!seen[it.id]) { seen[it.id] = true; els.push(OBJS[it.id]); }
      pinnedIds[it.id] = true;
    } else if (it.kind === 'term') {
      var tl = it.label.toLowerCase();
      for (k in OBJS) {
        if (!OBJS.hasOwnProperty(k)) continue;
        var o = OBJS[k];
        if (!o || o.type === 'Boundary' || /^proxyconn?ector$/i.test(o.st || '')) continue;
        if ((o.name + ' ' + o.alias + ' ' + o.st + ' ' + o.pkg).toLowerCase().indexOf(tl) >= 0) {
          if (!seen[o.id]) { seen[o.id] = true; els.push(o); }
          pinnedIds[String(o.id)] = true;
        }
      }
    }
  }
  return { els: els, pinnedIds: pinnedIds };
}
function renderSelectionBar() {
  var bar = el('selbar');
  if (!bar) return;
  if (!SEL_ITEMS.length) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  var resolved = selResolveElements();
  var elCount = resolved.els.length;
  var h = [];
  h.push('<span class="sel-lbl">📌 Auswahl (' + SEL_ITEMS.length + '):</span>');
  h.push('<div class="sel-chips">');
  for (var i = 0; i < SEL_ITEMS.length; i++) {
    var it = SEL_ITEMS[i];
    var dot = it.kind === 'el' ? stColor(it.st) : '#004471';
    var clickAttr = it.kind === 'el' ? (' onclick="openElement(\'' + esc(it.id) + '\')" style="cursor:pointer" title="Steckbrief öffnen"') : ' title="Gepinnter Suchbegriff"';
    h.push('<span class="sel-chip">' +
      '<span class="sdot" style="background:' + dot + '"></span>' +
      '<b' + clickAttr + '>' + esc(shortLabel(it.label, 28)) + '</b>' +
      (it.st ? '<span class="sst">«' + esc(shortLabel(it.st, 16)) + '»</span>' : '<span class="sst">Begriff</span>') +
      '<button type="button" onclick="selRemove(' + i + ')" title="Aus Auswahl entfernen">✕</button>' +
    '</span>');
  }
  h.push('</div>');
  h.push('<div class="sel-acts">' +
    '<button type="button" class="btn-sm pri" onclick="openSelectionInGraph()" title="Genau diese ausgewählten Elemente gemeinsam im Graph darstellen">🕸️ Im Graph (' + elCount + ')</button>' +
    '<button type="button" class="btn-sm" onclick="openSelectionInDeps()" title="Auswirkungen oder Verbindungspfad für diese Auswahl prüfen">🎯 Abhängigkeiten</button>' +
    '<button type="button" class="btn-sm" onclick="selClear()" title="Auswahl leeren">✕ Leeren</button>' +
  '</div>');
  bar.innerHTML = h.join('');
  bar.style.display = 'flex';
}
function toggleSelBridge(cb) {
  SEL_BRIDGE = !!(cb && cb.checked);
  openSelectionInGraph(SEL_BRIDGE);
}
function openSelectionInGraph(bridgeOverride) {
  var useBridge = (bridgeOverride === undefined) ? SEL_BRIDGE : !!bridgeOverride;
  SEL_BRIDGE = useBridge;
  var resolved = selResolveElements();
  if (!resolved.els.length) {
    toast('Keine Elemente in der Auswahl — bitte erst Elemente oder Begriffe merken.');
    return;
  }
  var box = el('gsres'); if (box) box.style.display = 'none';
  var elMap = {}, els = [], i, j;
  for (i = 0; i < resolved.els.length; i++) {
    var o = resolved.els[i];
    elMap[String(o.id)] = o;
    els.push(o);
  }
  var bridgeCount = 0;
  /* Bei 2..15 ausgewählten Elementen optional verbindende Zwischenknoten (bis 3 Hops) automatisch ergänzen */
  if (useBridge && resolved.els.length >= 2 && resolved.els.length <= 15 && typeof buildAdjacency === 'function' && typeof findShortestPath === 'function') {
    var adj = buildAdjacency();
    for (i = 0; i < resolved.els.length; i++) {
      for (j = i + 1; j < resolved.els.length; j++) {
        var sp = findShortestPath(adj, String(resolved.els[i].id), String(resolved.els[j].id), false, 3);
        if (sp && sp.steps && sp.steps.length) {
          for (var s = 0; s < sp.steps.length; s++) {
            var ids = [String(sp.steps[s].from), String(sp.steps[s].to)];
            for (var k = 0; k < 2; k++) {
              if (!elMap[ids[k]] && OBJS[ids[k]]) {
                elMap[ids[k]] = OBJS[ids[k]];
                els.push(OBJS[ids[k]]);
                bridgeCount++;
              }
            }
          }
        }
      }
    }
  }
  var rels = [];
  for (i = 0; i < CONS.length; i++) {
    var c = CONS[i];
    if (elMap[String(c.a)] && elMap[String(c.b)]) rels.push(c);
  }
  var lbl = SEL_ITEMS.map(function (x) { return x.label; }).slice(0, 4).join(' + ') + (SEL_ITEMS.length > 4 ? ' …' : '');
  CURDATA = { els: els, rels: rels, diags: [] };
  EXPCTX = { fname: 'Auswahl_' + lbl, kind: 'Auswahl-Graph', label: 'Auswahl: ' + lbl };
  PRINTCTX = 'Auswahl-Graph: ' + lbl;
  G.mode = 'selection'; G.root = null; G.built = false;
  G.selHighlight = resolved.pinnedIds;
  navPush({ kind: 'selgraph', args: [useBridge], label: 'Auswahl-Graph (' + resolved.els.length + ')' });

  var h = [];
  h.push('<div class="crumb"><a href="javascript:showView(\'explorer\')">🧭 Erkunden</a> &nbsp;▸&nbsp; <b>🕸️ Auswahl-Graph (' + resolved.els.length + ' ausgewählt' + (bridgeCount ? ' + ' + bridgeCount + ' Verbindungsknoten' : '') + ')</b></div>');
  h.push('<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">' +
    '<h2>🕸️ Auswahl im Graph: ' + esc(shortLabel(lbl, 70)) + '</h2>' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' +
      (resolved.els.length >= 2 && resolved.els.length <= 15
        ? '<label class="btn-sm" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox"' + (useBridge ? ' checked' : '') + ' onchange="toggleSelBridge(this)"> 🔗 Verbindungspfade dazwischen (bis 3 Hops)</label>'
        : '') +
      '<button class="btn-sm" onclick="loadFullModelIntoGraph()">🌐 Gesamtmodell laden</button>' +
    '</div></div>');
  h.push('<div class="vp-graph" id="vp-graph" style="display:block"></div>');
  el('vpbox').innerHTML = h.join('');
  showView('vp', 'graphhub');
  VPMODE = 'graph';
  G.built = false;
  initGraph(el('vp-graph'));
  /* Bei reiner Auswahl auch unverbundene Zielknoten sichtbar lassen! */
  if (G.f.only && (!rels.length || resolved.els.length <= 15)) {
    G.f.only = false;
    var cbOnly = el('gonly'); if (cbOnly) cbOnly.checked = false;
    applyGraphFilters(true);
  }
}
function openSelectionInDeps() {
  var resolved = selResolveElements();
  if (!resolved.els.length) {
    toast('Bitte zuerst mindestens ein Element merken.');
    return;
  }
  var box = el('gsres'); if (box) box.style.display = 'none';
  if (resolved.els.length === 2 && typeof pathSetBothEndpoints === 'function') {
    pathSetBothEndpoints(String(resolved.els[0].id), String(resolved.els[1].id));
  } else if (typeof impSelectAndRun === 'function') {
    showView('path');
    if (typeof pathSwitchMode === 'function') pathSwitchMode('impact');
    impSelectAndRun(String(resolved.els[0].id));
  } else {
    showView('path');
  }
}

function matchesTerms(hay, terms, mode) {
  if (!terms || !terms.length) return true;
  if (mode === 'and') {
    for (var i = 0; i < terms.length; i++) {
      if (hay.indexOf(terms[i]) < 0) return false;
    }
    return true;
  }
  for (var j = 0; j < terms.length; j++) {
    if (hay.indexOf(terms[j]) >= 0) return true;
  }
  return false;
}

function getGlobalSearchTerms() {
  var out = [];
  var inp = el('globalsearch');
  var v0 = inp ? (inp.value || '').trim().toLowerCase() : '';
  if (v0) out.push(v0);
  for (var i = 0; i < SEARCH_EXTRA.length; i++) {
    var vi = String(SEARCH_EXTRA[i] || '').trim().toLowerCase();
    if (vi) out.push(vi);
  }
  return out;
}

function renderGlobalSearchExtra(focusIdx) {
  var box = el('gs-extra');
  if (!box) return;
  if (!SEARCH_EXTRA.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  var h = [];
  for (var i = 0; i < SEARCH_EXTRA.length; i++) {
    h.push('<div class="ms-extra-item">' +
      '<input type="text" class="gs-ex-inp" data-idx="' + i + '" list="eam-st-list" placeholder="＋ weiterer Suchbegriff (z. B. OperationalConstraint, Prozess) …" value="' + esc(SEARCH_EXTRA[i]) + '" oninput="updateGlobalSearchExtra(Number(this.dataset.idx),this.value)" onkeydown="globalSearchKey(event)">' +
      '<button type="button" class="ms-rem" data-idx="' + i + '" onclick="removeGlobalSearchField(Number(this.dataset.idx))" title="Suchfeld entfernen">✕</button>' +
    '</div>');
  }
  h.push('<span class="ms-mode-row" style="margin-top:0">' +
    '<button type="button" class="ms-pill' + (SEARCH_MODE === 'or' ? ' on' : '') + '" data-m="or" onclick="setGlobalSearchMode(this.dataset.m)" title="Treffer aller Suchfelder kombinieren (ODER)">＋ ODER</button>' +
    '<button type="button" class="ms-pill' + (SEARCH_MODE === 'and' ? ' on' : '') + '" data-m="and" onclick="setGlobalSearchMode(this.dataset.m)" title="Nur Treffer mit allen Begriffen (UND)">∩ UND</button>' +
  '</span>');
  box.innerHTML = h.join('');
  box.style.display = 'flex';
  if (typeof focusIdx === 'number') {
    var ins = box.querySelectorAll('.gs-ex-inp');
    if (ins[focusIdx]) ins[focusIdx].focus();
  }
}

function addGlobalSearchField(initVal) {
  SEARCH_EXTRA.push(initVal || '');
  renderGlobalSearchExtra(SEARCH_EXTRA.length - 1);
  if (initVal) globalSearch();
}

function updateGlobalSearchExtra(idx, val) {
  SEARCH_EXTRA[idx] = val;
  globalSearch();
}

function removeGlobalSearchField(idx) {
  SEARCH_EXTRA.splice(idx, 1);
  renderGlobalSearchExtra();
  globalSearch();
}

function setGlobalSearchMode(m) {
  SEARCH_MODE = (m === 'and') ? 'and' : 'or';
  renderGlobalSearchExtra();
  globalSearch();
}

function setSearchScope(sc) {
  SEARCH_SCOPE = sc;
  var btns = document.querySelectorAll('#searchscopes .scope-btn');
  for (var i = 0; i < btns.length; i++) {
    btns[i].className = 'scope-btn' + (btns[i].getAttribute('data-scope') === sc ? ' on' : '');
  }
  globalSearch();
}

function clearGlobalSearch() {
  var inp = el('globalsearch'), box = el('gsres'), clr = el('gsclear');
  if (inp) inp.value = '';
  SEARCH_EXTRA = [];
  renderGlobalSearchExtra();
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
  if (clr) clr.style.display = 'none';
  GLOBHITS = [];
}

function fillSearch(q) {
  var si = el('globalsearch');
  if (!si) return;
  if (si.value && si.value.trim() && si.value.trim().toLowerCase() !== String(q).toLowerCase()) {
    addGlobalSearchField(q);
  } else {
    si.value = q;
    globalSearch();
    si.focus();
  }
}

function collectSearchHits(qOrTerms, mode) {
  var terms = Array.isArray(qOrTerms) ? qOrTerms : (qOrTerms ? [String(qOrTerms).toLowerCase()] : []);
  var m = mode || SEARCH_MODE || 'or';
  var diagHits = [], pkgHits = [], elHits = [], i, k;
  if (SEARCH_SCOPE === 'all' || SEARCH_SCOPE === 'diag') {
    for (i = 0; i < DIAGS.length; i++) {
      var d = DIAGS[i];
      if (matchesTerms((d.name + ' ' + d.pkgFull + ' ' + d.prefix + ' ' + d.type + ' ' + d.notes).toLowerCase(), terms, m)) {
        diagHits.push(d);
      }
    }
  }
  if (SEARCH_SCOPE === 'all' || SEARCH_SCOPE === 'pkg') {
    for (k in PKG) {
      if (!PKG.hasOwnProperty(k)) continue;
      var p = PKG[k];
      if (matchesTerms((p.name + ' ' + p.path + ' ' + p.notes).toLowerCase(), terms, m)) {
        pkgHits.push(p);
      }
    }
  }
  if (SEARCH_SCOPE === 'all' || SEARCH_SCOPE === 'el') {
    for (k in OBJS) {
      if (!OBJS.hasOwnProperty(k)) continue;
      var o = OBJS[k];
      if (o.type === 'Boundary' || /^proxyconn?ector$/i.test(o.st)) continue;
      if (matchesTerms((o.name + ' ' + o.alias + ' ' + o.st + ' ' + o.pkg + ' ' + o.note).toLowerCase(), terms, m)) {
        elHits.push(o);
      }
    }
    elHits.sort(function (a, b) { return (CONNCOUNT[b.id] || 0) - (CONNCOUNT[a.id] || 0); });
  }
  return { diags: diagHits, pkgs: pkgHits, els: elHits };
}

function globalSearch() {
  var inp = el('globalsearch'), box = el('gsres'), clr = el('gsclear');
  if (!inp || !box) return;
  var terms = getGlobalSearchTerms();
  var hasAny = terms.length > 0 || SEARCH_EXTRA.length > 0;
  if (clr) clr.style.display = hasAny ? 'block' : 'none';
  var validTerms = terms.filter(function (t) { return t.length >= 2; });
  if (!validTerms.length) { box.style.display = 'none'; box.innerHTML = ''; GLOBHITS = []; return; }

  var res = collectSearchHits(validTerms, SEARCH_MODE);
  var total = res.diags.length + res.pkgs.length + res.els.length;
  GLOBHITS = res.els;
  var qLbl = validTerms.join(SEARCH_MODE === 'and' ? ' UND ' : ' + ');

  if (!total) {
    box.innerHTML = '<div class="gsrow dim">Keine Treffer für „' + esc(qLbl) + '“</div>';
    box.style.display = 'block';
    return;
  }

  var h = [], i;
  var curInputVal = (inp.value || '').trim();
  h.push('<div class="gs-hdr">' +
    '<span>Treffer für „' + esc(qLbl) + '“: ' + res.diags.length + ' Sichten · ' + res.pkgs.length + ' Pakete · ' + res.els.length + ' Elemente</span>' +
    '<span style="display:inline-flex;gap:5px;flex-wrap:wrap">' +
      (curInputVal.length >= 2 ? '<button class="gs-btn" onclick="event.stopPropagation();selAddTerm(el(\'globalsearch\').value)" title="Suchbegriff oben als Chip merken und weiteren Begriff tippen">📌 Begriff „' + esc(shortLabel(curInputVal, 18)) + '“ merken</button>' : '') +
      '<button class="gs-btn" onclick="openSearchResultsView()">🔎 Alle als Sicht öffnen</button>' +
    '</span>' +
  '</div>');

  /* 1. Sichten / Diagramme */
  var maxD = SEARCH_SCOPE === 'diag' ? 30 : 8;
  for (i = 0; i < res.diags.length && i < maxD; i++) {
    var d = res.diags[i];
    h.push('<div class="gsrow">' +
      '<span class="gs-kind k-diag">🖼️ Sicht</span>' +
      '<span class="gs-name" onclick="openDiagramView(' + d.id + ')"><b>' + esc(d.name) + '</b> <span class="gs-meta">📁 ' + esc(d.pkgPath) + ' (' + d.objCount + ' El.)</span></span>' +
      '<button class="gs-btn" onclick="event.stopPropagation();openDiagramView(' + d.id + ', \'graph\')">◉ Graph</button>' +
      '<button class="gs-btn" onclick="event.stopPropagation();exportDiagramPNG(' + d.id + ')">📸 PNG</button>' +
      '<button class="gs-btn" onclick="event.stopPropagation();exportDiagramXLSX(' + d.id + ')">📊 Excel</button>' +
    '</div>');
  }

  /* 2. Pakete */
  var maxP = SEARCH_SCOPE === 'pkg' ? 30 : 6;
  for (i = 0; i < res.pkgs.length && i < maxP; i++) {
    var p = res.pkgs[i];
    h.push('<div class="gsrow">' +
      '<span class="gs-kind k-pkg">📁 Paket</span>' +
      '<span class="gs-name" onclick="openPackage(' + p.id + ')"><b>' + esc(p.name) + '</b> <span class="gs-meta">' + esc(p.path) + ' (' + diagN(p.allDiagsCount) + ' · ' + elN(p.allObjsCount) + ')</span></span>' +
      '<button class="gs-btn" onclick="event.stopPropagation();openPackage(' + p.id + ')">🧭 Im Explorer</button>' +
    '</div>');
  }

  /* 3. Elemente */
  var maxE = SEARCH_SCOPE === 'el' ? 40 : 20;
  for (i = 0; i < res.els.length && i < maxE; i++) {
    var o = res.els[i];
    var n = CONNCOUNT[o.id] || 0;
    var isPin = selHasEl(o.id);
    h.push('<div class="gsrow">' +
      '<span class="gs-kind k-el">📦 Element</span>' +
      '<span class="gs-name" onclick="openElement(\'' + o.id + '\')"><b>' + esc(o.name || '(ohne Name)') + '</b> <code>' + esc(o.st) + '</code><span class="gs-meta">' + esc(shortLabel(o.pkg || '', 42)) + '</span></span>' +
      '<span class="gs-conn">' + n + ' Verb.</span>' +
      '<button class="gs-btn' + (isPin ? ' pinned' : '') + '" onclick="event.stopPropagation();selToggleElement(\'' + o.id + '\')" title="Element oben in der Auswahl merken (bleibt für Graph &amp; Abhängigkeiten erhalten)">' + (isPin ? '✓ Gemerkt' : '＋ Merken') + '</button>' +
      '<button class="gs-btn" onclick="event.stopPropagation();openElement(\'' + o.id + '\', \'graph\')">◉ Umfeld</button>' +
    '</div>');
  }

  box.innerHTML = h.join('');
  box.style.display = 'block';
}

function globalSearchKey(e) {
  if (e.keyCode === 13) {
    e.preventDefault();
    openSearchResultsView();
  } else if (e.keyCode === 27) {
    var box = el('gsres'); if (box) box.style.display = 'none';
  }
}

/* Öffnet alle Suchergebnisse als vollwertige, im Graphen visualisierbare & als Excel/PNG exportierbare Sicht! */
function openSearchResultsView() {
  var terms = getGlobalSearchTerms();
  if (!terms.length && SEL_ITEMS.length) {
    openSelectionInGraph();
    return;
  }
  if (!terms.length) {
    toast('Bitte zuerst einen Suchbegriff eingeben oder Elemente merken.');
    return;
  }
  var q = terms.join(SEARCH_MODE === 'and' ? ' UND ' : ' + ');
  navPush({ kind: 'search', args: [terms.slice(0), SEARCH_MODE], label: 'Suche: ' + shortLabel(q, 24) });
  var box = el('gsres'); if (box) box.style.display = 'none';
  var res = collectSearchHits(terms, SEARCH_MODE);
  var elSet = {}, i;
  for (i = 0; i < res.els.length; i++) elSet[res.els[i].id] = true;
  var rels = [];
  for (i = 0; i < CONS.length; i++) {
    if (elSet[CONS[i].a] || elSet[CONS[i].b]) rels.push(CONS[i]);
  }

  CURDATA = { els: res.els, rels: rels, diags: res.diags };
  EXPCTX = { fname: 'Suche_' + q, kind: 'Suchergebnis', label: 'Suchergebnis: „' + q + '“' };
  PRINTCTX = 'Suchergebnis für „' + q + '“';
  G.mode = 'search'; G.root = null; G.built = false;

  var h = [];
  h.push('<div class="crumb"><a href="javascript:showView(\'explorer\')">🧭 Erkunden</a> &nbsp;▸&nbsp; <b>🔎 Suchergebnisse für „' + esc(q) + '“</b></div>');
  h.push('<h2>🔎 Suchergebnisse für „' + esc(q) + '“</h2>');
  h.push('<div class="kpis">' +
    '<span><b>' + res.diags.length + '</b> gefundene Sichten (Diagramme)</span>' +
    '<span><b>' + res.pkgs.length + '</b> gefundene Pakete</span>' +
    '<span><b>' + res.els.length + '</b> gefundene Elemente</span>' +
    '<span><b>' + rels.length + '</b> verknüpfte Beziehungen</span>' +
  '</div>');

  h.push('<div class="vp-actions">');
  h.push('<span class="vswitch">Ansicht: ' +
    '<button id="btn-mode-list" class="on" onclick="setVPMode(\'list\')">☰ Trefferliste (Sichten, Pakete &amp; Elemente)</button>' +
    '<button id="btn-mode-graph" onclick="setVPMode(\'graph\')">◉ Gefundene Elemente im Graph visualisieren</button>' +
  '</span>');
  h.push('<span class="vexport">' +
    '<button class="exp-xls" onclick="exportCurrentXLSX()">📊 Treffer als Excel (.xlsx) exportieren</button>' +
    '<button class="exp-png" onclick="exportCurrentPNG()">📸 Graph als PNG exportieren</button>' +
    '<button onclick="exportElementsCSV()">⤓ CSV</button>' +
    '<button onclick="exportPDF()">🖨 PDF</button>' +
  '</span>');
  h.push('</div>');

  h.push('<div id="vp-list">');
  if (res.diags.length) {
    h.push('<h3>Gefundene Sichten / Diagramme (' + res.diags.length + ')</h3>');
    h.push('<div class="diag-cards">');
    for (i = 0; i < res.diags.length && i < 24; i++) {
      var d = res.diags[i];
      h.push('<div class="dcard">' +
        '<div><div class="dcard-title" onclick="openDiagramView(' + d.id + ')">🖼️ ' + esc(d.name) + '</div>' +
        '<div class="dcard-path">📁 ' + esc(d.pkgPath) + '</div>' +
        '<div class="dcard-badges"><span class="b b-els">' + d.objCount + ' El.</span><span class="b b-rel">' + d.linkCount + ' Kanten</span></div></div>' +
        '<div class="dcard-acts">' +
          '<button class="btn-sm pri" onclick="openDiagramView(' + d.id + ')">🔍 Öffnen</button>' +
          '<button class="btn-sm amber" onclick="exportDiagramPNG(' + d.id + ')">📸 PNG</button>' +
          '<button class="btn-sm green" onclick="exportDiagramXLSX(' + d.id + ')">📊 Excel</button>' +
        '</div></div>');
    }
    h.push('</div>');
  }
  if (res.pkgs.length) {
    h.push('<h3>Gefundene Pakete (' + res.pkgs.length + ')</h3>');
    h.push('<div class="subpkg-grid">');
    for (i = 0; i < res.pkgs.length && i < 16; i++) {
      var p = res.pkgs[i];
      h.push('<div class="pkg-card" onclick="openPackage(' + p.id + ')"><div class="pkg-card-title">📁 ' + esc(p.name) + '</div><div class="pkg-card-meta">' + esc(p.path) + '<br><b>' + diagN(p.allDiagsCount) + '</b> · <b>' + elN(p.allObjsCount) + '</b></div></div>');
    }
    h.push('</div>');
  }
  h.push(renderDistBar(res.els, 'vp-list'));
  h.push('<h3>Gefundene Elemente (' + res.els.length + ')</h3>');
  if (!res.els.length) {
    h.push('<div class="hint">Keine Elemente gefunden.</div>');
  } else {
    h.push('<table class="data"><thead><tr><th>Name</th><th>Stereotype</th><th>Alias</th><th>Paketpfad</th><th>Sichten</th><th>Verb.</th></tr></thead><tbody>');
    for (i = 0; i < res.els.length && i < 200; i++) {
      var o = res.els[i];
      var dc = (OBJ_DIAGS[String(o.id)] || []).length;
      h.push('<tr class="clickable" onclick="openElement(\'' + o.id + '\')">' +
        '<td><b>' + esc(o.name) + '</b></td>' +
        '<td><code>' + esc(o.st) + '</code></td>' +
        '<td>' + esc(o.alias) + '</td>' +
        '<td class="dim">' + esc(o.pkg) + '</td>' +
        '<td>' + (dc ? '<span class="b b-diag">' + dc + '</span>' : '–') + '</td>' +
        '<td><span class="b b-rel">' + (CONNCOUNT[String(o.id)] || 0) + '</span></td>' +
      '</tr>');
    }
    h.push('</tbody></table>');
  }
  h.push('</div>');
  h.push('<div class="vp-graph" id="vp-graph" style="display:none"></div>');

  el('vpbox').innerHTML = h.join('');
  showView('vp');
}

/* ================================================================
   ELEMENT-STECKBRIEF & NACHBARSCHAFT
   ================================================================ */
function elementNeighborhood(oid, hops, cap) {
  oid = String(oid); cap = cap || 600;
  var set = {}, order = [oid], frontier = [oid], capped = false;
  var i, j, s, c, other;
  set[oid] = 1;
  for (s = 0; s < hops && !capped; s++) {
    var nf = [];
    for (i = 0; i < frontier.length; i++) {
      var fid = frontier[i];
      for (j = 0; j < CONS.length; j++) {
        c = CONS[j];
        var ca = String(c.a), cb = String(c.b);
        other = null;
        if (ca === fid) other = cb; else if (cb === fid) other = ca;
        if (other && !set[other]) {
          if (order.length >= cap) { capped = true; break; }
          set[other] = 1; order.push(other); nf.push(other);
        }
      }
      if (capped) break;
    }
    frontier = nf;
  }
  var els = [], rels = [];
  for (i = 0; i < order.length; i++) { if (OBJS[order[i]]) els.push(OBJS[order[i]]); }
  for (i = 0; i < CONS.length; i++) {
    c = CONS[i];
    if (set[String(c.a)] && set[String(c.b)]) rels.push(c);
  }
  return { els: els, rels: rels, capped: capped, count: order.length };
}

function vpsForStereotype(st) {
  var out = [], k;
  for (k in ADMBW_DATA.vp) {
    if (!ADMBW_DATA.vp.hasOwnProperty(k)) continue;
    if (ADMBW_DATA.vp[k].els && ADMBW_DATA.vp[k].els.indexOf(st) >= 0) out.push(k);
  }
  return out;
}

function openElement(oid, mode, focusModel) {
  oid = String(oid);
  var o = OBJS[oid];
  if (!o) return;
  navPush({ kind: 'elem', args: [oid, mode || 'list', focusModel || null], label: shortLabel(o.name || 'Element', 26) });
  ELEMFOCUS = focusModel ? Number(focusModel) : null;
  var d = el('gsres'); if (d) d.style.display = 'none';
  var i, c, other;
  var outgoing = [], incoming = [];
  for (i = 0; i < CONS.length; i++) {
    c = CONS[i];
    if (String(c.a) === oid) outgoing.push(c);
    else if (String(c.b) === oid) incoming.push(c);
  }
  var nb = elementNeighborhood(oid, 1, 500);
  CURDATA = { els: nb.els, rels: nb.rels, diags: [] };
  G.mode = 'elem'; G.root = oid; G.hops = 1; G.capped = nb.capped; G.built = false;
  EXPCTX = { fname: 'Element_' + (o.name || 'Steckbrief'), kind: 'Element-Umfeld (1 Ebene)', label: 'Element: ' + (o.name || '(ohne Name)') };
  PRINTCTX = 'Element – ' + (o.name || '') + ' «' + (o.st || '') + '»';

  var usedDiagIds = OBJ_DIAGS[oid] || [];
  var h = [];
  h.push('<div class="crumb"><a href="javascript:showView(\'explorer\')">🧭 Erkunden</a>' +
    (o.pkgId && PKG[o.pkgId] ? ' &nbsp;·&nbsp; 📁 <a href="javascript:openPackage(' + o.pkgId + ')">' + esc(o.pkg) + '</a>' : '') +
    ' &nbsp;▸&nbsp; <b>📦 ' + esc(o.name || '(ohne Name)') + '</b></div>');

  h.push('<h2>📦 ' + esc(o.name || '(ohne Name)') + '</h2>');
  var mCh = coModelBlock(o, oid);
  if (mCh) h.push(mCh);
  h.push('<div class="kpis">' +
    '<span>Stereotype: <code>' + esc(o.st || '–') + '</code></span>' +
    '<span><b>' + (CONNCOUNT[oid] || 0) + '</b> Verbindungen</span>' +
    '<span><b>' + usedDiagIds.length + '</b> vorhandene Sicht(en)</span>' +
    '<span class="dim">📁 ' + esc(o.pkg || '') + '</span>' +
  '</div>');
  if (o.alias) h.push('<div class="purpose"><b>Alias:</b> ' + esc(o.alias) + '</div>');
  if (o.note) h.push('<div class="purpose"><b>Beschreibung / Notiz:</b> ' + esc(o.note) + '</div>');

  h.push('<div class="vp-actions">');
  h.push('<span class="vswitch">Ansicht: ' +
    '<button id="btn-mode-list" class="' + (mode === 'graph' ? '' : 'on') + '" onclick="setVPMode(\'list\')">☰ Steckbrief &amp; Verwendung</button>' +
    '<button id="btn-mode-graph" class="' + (mode === 'graph' ? 'on' : '') + '" onclick="setVPMode(\'graph\')">◉ Umfeld im Graph visualisieren</button>' +
  '</span>');
  h.push('<span class="vswitch" style="margin-left:6px">' +
    '<button onclick="selToggleElement(\'' + oid + '\')" title="Dieses Element oben in der Auswahl merken">' + (selHasEl(oid) ? '✓ Gemerkt' : '📌 Merken') + '</button>' +
    '<button onclick="pathSetEndpoint(\'start\',\'' + oid + '\')" title="Dieses Element als Start der Verbindungsanalyse setzen">🔗 Start</button>' +
    '<button onclick="pathSetEndpoint(\'end\',\'' + oid + '\')" title="Dieses Element als Ziel der Verbindungsanalyse setzen">🔗 Ziel</button>' +
    '<button onclick="showView(\'path\');if(typeof pathSwitchMode===\'function\')pathSwitchMode(\'impact\');if(typeof impSelectAndRun===\'function\')impSelectAndRun(\'' + oid + '\')" title="Auswirkungsanalyse (Upstream/Downstream) für dieses Element">🎯 Impact</button>' +
  '</span>');
  var veditBtns = (o.type === 'Package')
    ? '<button onclick="EDIT.pkgEdit(EDIT.pkgIdForObject(\'' + oid + '\'))">✏️ Paket bearbeiten</button>'
    : '<button onclick="EDIT.elEdit(\'' + oid + '\')">✏️ Bearbeiten</button>' +
      '<button onclick="EDIT.connNew(\'' + oid + '\')">＋ Beziehung</button>' +
      '<button class="delbtn" onclick="EDIT.elDel(\'' + oid + '\')">🗑 Löschen</button>';
  h.push('<span class="vedit">' + veditBtns + '</span>');
  h.push('<span class="vexport">' + compactExportMenuHtml() + '</span>');
  h.push('</div>');

  h.push('<div class="vp-list" id="vp-list">');

  /* NEU: Tatsächlich vorhandene Sichten (Diagramme), auf denen dieses Element vorkommt! */
  h.push('<h3>🖼️ Dargestellt auf vorhandenen Sichten / Diagrammen (' + usedDiagIds.length + ')</h3>');
  if (!usedDiagIds.length) {
    h.push('<div class="hint">Dieses Element ist auf keinem Diagramm direkt platziert (nur im Paketbaum/Modellkatalog geführt).</div>');
  } else {
    h.push('<div class="diag-cards">');
    for (i = 0; i < usedDiagIds.length; i++) {
      var dg = DIAGMAP[usedDiagIds[i]];
      if (!dg) continue;
      h.push('<div class="dcard">' +
        '<div><div class="dcard-title" onclick="openDiagramView(' + dg.id + ')">🖼️ ' + esc(dg.name) + '</div>' +
        '<div class="dcard-path">📁 ' + esc(dg.pkgPath) + '</div>' +
        '<div class="dcard-badges"><span class="b b-els">' + dg.objCount + ' El.</span><span class="b b-rel">' + dg.linkCount + ' Kanten</span></div></div>' +
        '<div class="dcard-acts">' +
          '<button class="btn-sm pri" onclick="openDiagramView(' + dg.id + ')">🔍 Sicht öffnen</button>' +
          '<button class="btn-sm amber" onclick="exportDiagramPNG(' + dg.id + ')">📸 PNG</button>' +
          '<button class="btn-sm green" onclick="exportDiagramXLSX(' + dg.id + ')">📊 Excel</button>' +
        '</div></div>');
    }
    h.push('</div>');
  }

  h.push('<div class="vpfilterwrap"><input class="vpfilter" list="eam-st-list" placeholder="🔍 Beziehungen &amp; Eigenschaften filtern …" oninput="filterRows(this)"><button type="button" class="ms-add" onclick="addTableFilter(this)" title="Weiteres Filterfeld ergänzen (ODER-verknüpft)">＋</button></div>');
  h.push(relTable('Ausgehende Beziehungen', outgoing, oid, 'b'));
  h.push(relTable('Eingehende Beziehungen', incoming, oid, 'a'));

  var tags = TAGS[oid] || [];
  h.push('<h3>Tagged Values / Eigenschaften (' + tags.length + ') <button class="btn-sm" style="margin-left:8px;vertical-align:middle" onclick="EDIT.tagOpen(\'' + oid + '\')" title="Tags dieses Elements bearbeiten (ändern, ergänzen, entfernen)">🏷️ Bearbeiten</button></h3>');
  if (!tags.length) h.push('<div class="hint">Keine Tagged Values zu diesem Element erfasst.</div>');
  else {
    h.push('<table class="data"><thead><tr><th>Eigenschaft</th><th>Wert</th><th>Notiz</th></tr></thead><tbody>');
    for (i = 0; i < tags.length && i < 150; i++) {
      var tvCell = esc(shortLabel(tags[i].v, 140));
      h.push('<tr><td><b>' + esc(tags[i].p) + '</b></td><td>' + tvCell + '</td><td class="dim">' + esc(shortLabel(tags[i].n, 90)) + '</td></tr>');
    }
    h.push('</tbody></table>');
  }

  var vps = vpsForStereotype(o.st);
  h.push('<h3>Theoretische Zuordnung im ADMBw-Referenz-Grid (' + vps.length + ')</h3>');
  if (!vps.length) h.push('<div class="hint">Kein Standard-ADMBw-Viewpoint für Stereotyp „' + esc(o.st) + '“.</div>');
  else {
    h.push('<div class="rulelist">');
    for (i = 0; i < vps.length; i++) {
      var vp = ADMBW_DATA.vp[vps[i]];
      h.push('<span class="gchip vpchip" onclick="openVP(\'' + vps[i] + '\')" title="' + esc(vp.n) + '">' + esc(vps[i]) + ' <em>' + esc(shortLabel(vp.n, 34)) + '</em></span> ');
    }
    h.push('</div>');
  }
  h.push('</div>');
  h.push('<div class="vp-graph" id="vp-graph" style="display:none"></div>');

  el('vpbox').innerHTML = h.join('');
  showView('vp');
  setVPMode(mode === 'graph' ? 'graph' : 'list');
}

/* Beziehungstabelle eines Elements. side='b' = ausgehend (Gegenüber ist Ziel),
   side='a' = eingehend (Gegenüber ist Quelle).
   Im Mehrfach-Modus: Spalte „Architektur“ mit Modellkennzeichnung, fett markierte
   Zeilen für Beziehungen über eine Modellgrenze, plus Fokus-Filter (ELEMFOCUS). */
function relTable(title, list, oid, side) {
  var multi = MULTI_MODE && (typeof MODEL_FILES !== 'undefined' && MODEL_FILES.length > 1);
  var h = [], i, c, other;
  var ownNo = 1;
  var pg = parseG(oid);
  if (pg) ownNo = pg.n;

  /* Fokus: nur Beziehungen einer bestimmten Architektur zeigen */
  var shown = list, fmod = ELEMFOCUS;
  if (fmod) {
    shown = [];
    for (i = 0; i < list.length; i++) {
      var p = parseG(list[i][side]);
      if ((p ? p.n : 1) === fmod) shown.push(list[i]);
    }
  }

  h.push('<h3>' + esc(title) + ' (' + shown.length + (fmod ? ' von ' + list.length : '') + ')' +
    (multi ? '<span class="mhint">Mehrfach-Modus: Zeilen mit <b>Modellkennung</b> verbinden verschiedene Architekturen.</span>' : '') + '</h3>');
  if (!shown.length) {
    h.push('<div class="hint">Keine ' + esc(title.toLowerCase()) + (fmod ? ' in dieser Architektur' : '') + '.</div>');
    return h.join('');
  }
  h.push('<table class="data"><thead><tr><th>' + (side === 'b' ? 'Ziel' : 'Quelle') + '</th><th>Beziehung</th><th>Stereotype</th>' +
    (multi ? '<th>Architektur</th>' : '') + '<th>Paket</th><th style="width:36px"></th></tr></thead><tbody>');
  for (i = 0; i < shown.length && i < 300; i++) {
    c = shown[i];
    var otherKey = String(c[side]);
    other = OBJS[otherKey];
    var po = parseG(otherKey), otherNo = po ? po.n : 1;
    var isCross = multi && (otherNo !== ownNo);
    var ziel = String(c.a) === String(oid) ? String(c.b) : String(c.a);
    h.push('<tr class="clickable' + (isCross ? ' xmodel' : '') + '" onclick="openElement(\'' + ziel + '\')">' +
      '<td><b>' + esc(other ? other.name : '?') + '</b></td>' +
      '<td><code>' + esc(c.st || c.type || '→') + '</code></td>' +
      '<td>' + esc(other ? other.st : '') + '</td>' +
      (multi ? '<td>' + (isCross
        ? '<span class="mchip mchip-m' + otherNo + '">' + esc(mLabelNo(otherNo)) + '</span> <span class="xbadge">Modellgrenze</span>'
        : '<span class="mchip mchip-m' + otherNo + '">' + esc(mLabelNo(otherNo)) + '</span>') + '</td>' : '') +
      '<td class="dim">' + esc(other ? other.pkg : '') + '</td>' +
      '<td><button class="btn-sm" style="padding:2px 7px;font-size:11px" onclick="event.stopPropagation();EDIT.connEdit(' + c.id + ')" title="Diese Beziehung bearbeiten">✏️</button></td>' +
    '</tr>');
  }
  h.push('</tbody></table>');
  if (shown.length > 300) h.push('<div class="hint">… ' + (shown.length - 300) + ' weitere (vollständig im Excel-/CSV-Export).</div>');
  return h.join('');
}

/* ----------------------------------------------------------------
   Modellübergreifender Fokus: zeigt, in welchen geladenen Architekturen
   dieses Element vorkommt, und listet Beziehungen, die über Modellgrenzen
   laufen (M1 ↔ M2). Nur im Mehrfach-Modus mit mehr als einer Datei.
   ---------------------------------------------------------------- */
function mLabelNo(n) {
  var f = (typeof MODEL_FILES !== 'undefined' && MODEL_FILES[n - 1]) ? MODEL_FILES[n - 1] : null;
  return 'M' + n + (f && f.name ? ' · ' + f.name : '');
}
function coModelBlock(o, oid) {
  if (!MULTI_MODE || (typeof MODEL_FILES === 'undefined' || MODEL_FILES.length < 2)) return '';
  var models = (o.models || []).slice().sort(function (a, b) { return a - b; });
  var i, c, k, h = [];
  var cross = [];
  for (i = 0; i < CONS.length; i++) {
    c = CONS[i];
    if (String(c.a) !== String(oid) && String(c.b) !== String(oid)) continue;
    var isA = (String(c.a) === String(oid));
    var pa = parseG(c.a), pb = parseG(c.b);
    /* Modellzugehörigkeit je Seite: Präfix, sonst M1 */
    var na = pa ? pa.n : 1, nb = pb ? pb.n : 1;
    if (na !== nb) {
      cross.push({ con: c, own: (isA ? na : nb), otherNo: (isA ? nb : na), dir: isA ? 'ausgehend' : 'eingehend' });
    }
  }
  h.push('<div class="modelband">');
  h.push('<div class="mb-row"><b>🏷️ Vorkommen in geladenen Architekturen:</b> ');
  for (i = 0; i < models.length; i++) {
    h.push('<span class="mchip mchip-m' + models[i] + '" title="Element ist in dieser Architektur enthalten">' + esc(mLabelNo(models[i])) + '</span> ');
  }
  if (models.length > 1) h.push('<span class="mb-note">→ in <b>' + models.length + '</b> Architekturen vorhanden (gemeinsames Element)</span>');
  /* Welches Kriterium hat den Treffer erbracht? */
  if (o.matchkind && o.matchkind !== 'name') {
    var kindTxt = { guid: 'Über die GUID erkannt', alias: 'Über den Alias erkannt' };
    h.push('<span class="semlvl" title="Kriterium, das über die Architekturgrenze hinweg zum Treffer führte">'
      + esc(kindTxt[o.matchkind] || o.matchkind) + (o.altname ? ': „' + esc(o.altname) + '“' : '') + '</span>');
  }
  h.push('</div>');

  /* Sprung zu den Quell-Vorkommen */
  if (o.srcs) {
    var jump = [];
    for (k in o.srcs) {
      if (!o.srcs.hasOwnProperty(k)) continue;
      if (String(k) === '1' && models.length === 1) continue;
      jump.push('<button class="btn-sm" onclick="openElement(\'' + oid + '\', null, ' + Number(k) + ')" title="Beziehungen aus Sicht von ' + esc(mLabelNo(Number(k))) + ' zeigen">🔎 Fokus ' + esc(mLabelNo(Number(k))) + '</button>');
    }
    if (jump.length > 1) h.push('<div class="mb-row mb-jump">' + jump.join(' ') + '</div>');
  }

  /* Modellübergreifende Beziehungen */
  h.push('<div class="mb-cross"><b>🔗 Modellübergreifende Beziehungen (' + cross.length + '):</b> ');
  if (!cross.length) {
    h.push('<span class="mb-note">Keine direkte Beziehung über eine Architekturgrenze. ' +
      (models.length > 1 ? 'Das Element ist in mehreren Architekturen vorhanden, hat aber (noch) keine Verbindung zu Elementen der jeweils anderen.' : 'Dieses Element kommt nur in einer Architektur vor.') + '</span>');
  } else {
    h.push('<table class="data mb-table"><thead><tr><th>Richtung</th><th>Gegenüber</th><th>Beziehung</th><th>Architektur</th><th></th></tr></thead><tbody>');
    for (i = 0; i < cross.length && i < 60; i++) {
      var x = cross[i];
      var otherKey = (String(x.con.a) === String(oid)) ? String(x.con.b) : String(x.con.a);
      var other = OBJS[otherKey];
      h.push('<tr class="clickable" onclick="openElement(\'' + otherKey + '\')">' +
        '<td><span class="dir-' + (x.dir === 'ausgehend' ? 'out' : 'in') + '">' + (x.dir === 'ausgehend' ? '→ hinaus' : '← herein') + '</span></td>' +
        '<td><b>' + esc(other ? other.name : '?') + '</b></td>' +
        '<td><code>' + esc(x.con.st || x.con.type || '') + '</code></td>' +
        '<td><span class="mchip mchip-m' + x.otherNo + '">' + esc(mLabelNo(x.otherNo)) + '</span></td>' +
        '<td><button class="btn-sm" onclick="event.stopPropagation();EDIT.connEdit(' + x.con.id + ')" title="Beziehung bearbeiten">✏️</button></td>' +
      '</tr>');
    }
    h.push('</tbody></table>');
    if (cross.length > 60) h.push('<div class="hint">… ' + (cross.length - 60) + ' weitere modellübergreifende Beziehungen.</div>');
  }
  h.push('</div>');
  h.push('</div>');
  return h.join('');
}

function elementExpand(hops) {
  if (!G.root) return;
  var res = elementNeighborhood(G.root, hops, 600);
  G.hops = hops;
  G.capped = res.capped;
  CURDATA = { els: res.els, rels: res.rels, diags: [] };
  G.keepFilters = true;
  G.built = false;
  initGraph();
}

function addTableFilter(btn) {
  var fw = btn && btn.closest ? btn.closest('.vpfilterwrap') : (btn && btn.parentNode);
  if (!fw) return;
  var item = document.createElement('span');
  item.className = 'ms-extra-item';
  item.innerHTML = '<input class="vpfilter" list="eam-st-list" placeholder="＋ weiterer Filterbegriff …" oninput="filterRows(this)"><button type="button" class="ms-rem" onclick="removeTableFilter(this)" title="Filterfeld entfernen">✕</button>';
  fw.appendChild(item);
  if (!fw.querySelector('.tf-mode-btn')) {
    var mb = document.createElement('button');
    mb.type = 'button';
    mb.className = 'ms-pill on tf-mode-btn';
    mb.textContent = '＋ ODER';
    mb.title = 'Verknüpfung umschalten (ODER / UND)';
    mb.onclick = function () {
      var next = (fw.getAttribute('data-fmode') === 'and') ? 'or' : 'and';
      fw.setAttribute('data-fmode', next);
      mb.textContent = next === 'and' ? '∩ UND' : '＋ ODER';
      var firstInp = fw.querySelector('.vpfilter');
      if (firstInp) filterRows(firstInp);
    };
    fw.appendChild(mb);
  }
  var newInp = item.querySelector('input');
  if (newInp) newInp.focus();
}

function removeTableFilter(btn) {
  var fw = btn && btn.closest ? btn.closest('.vpfilterwrap') : null;
  var item = btn && btn.closest ? btn.closest('.ms-extra-item') : null;
  if (item && item.parentNode) item.parentNode.removeChild(item);
  if (fw) {
    var all = fw.querySelectorAll('.vpfilter');
    if (all.length <= 1) {
      var mb = fw.querySelector('.tf-mode-btn');
      if (mb && mb.parentNode) mb.parentNode.removeChild(mb);
      fw.removeAttribute('data-fmode');
    }
    if (all[0]) filterRows(all[0]);
  }
}

function filterRows(inp) {
  var fw = inp && inp.closest ? inp.closest('.vpfilterwrap') : null;
  var mode = (fw && fw.getAttribute('data-fmode') === 'and') ? 'and' : 'or';
  var terms = [];
  if (fw) {
    var inps = fw.querySelectorAll('.vpfilter');
    for (var fi = 0; fi < inps.length; fi++) {
      var tv = (inps[fi].value || '').trim().toLowerCase();
      if (tv) terms.push(tv);
    }
  } else if (inp) {
    var q0 = (inp.value || '').trim().toLowerCase();
    if (q0) terms.push(q0);
  }
  var wrap = findUp(inp, 'vp-list') || el('vp-list') || document;
  var tables = wrap.querySelectorAll('table.data');
  for (var t = 0; t < tables.length; t++) {
    var tb = tables[t].getElementsByTagName('tbody')[0];
    if (!tb) continue;
    var rows = tb.getElementsByTagName('tr');
    for (var r = 0; r < rows.length; r++) {
      rows[r].style.display = matchesTerms(rows[r].textContent.toLowerCase(), terms, mode) ? '' : 'none';
    }
  }
}

/* ---------- Ansicht Umschalten (Liste / Graph) ---------- */
function setVPMode(m) {
  VPMODE = m;
  var scope = (CURVIEW === 'explorer') ? el('pkgmain') : el('vpbox');
  if (!scope) scope = document;
  var l = scope.querySelector('#vp-list, .vp-list'), g = scope.querySelector('#vp-graph, .vp-graph');
  if (l) { l.id = 'vp-list'; l.style.display = m === 'list' ? 'block' : 'none'; }
  if (g) { g.id = 'vp-graph'; g.style.display = m === 'graph' ? 'block' : 'none'; }
  var bl = scope.querySelector('#btn-mode-list'), bg = scope.querySelector('#btn-mode-graph');
  if (bl) bl.className = m === 'list' ? 'on' : '';
  if (bg) bg.className = m === 'graph' ? 'on' : '';
  if (m === 'graph' && g) initGraph(g);
}

/* ---------- Klickbares EA-Diagramm als SVG rendern ---------- */
function renderDiagram(diag, host) {
  if (!host) return;
  var objs = DIAGOBJ[diag.id] || [];
  var links = DIAGLINK[diag.id] || [];
  if (!objs.length) { host.innerHTML = '<div class="hint">Leeres Diagramm (keine platzierten Elemente).</div>'; return; }

  var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  var i, o, rects = {};
  for (i = 0; i < objs.length; i++) {
    o = objs[i];
    var obj = OBJS[o.oid];
    if (!obj) continue;
    var x = o.l, y = -o.t, w = o.r - o.l, hgt = o.t - o.b;
    rects[o.oid] = { oid: o.oid, x: x, y: y, w: w, h: hgt, name: obj.name, st: obj.st, seq: o.seq || 0, type: obj.type };
    if (x < minX) minX = x;
    if (x + w > maxX) maxX = x + w;
    if (y < minY) minY = y;
    if (y + hgt > maxY) maxY = y + hgt;
  }
  if (minX === Infinity) { host.innerHTML = '<div class="hint">Leeres Diagramm.</div>'; return; }
  var pad = 20;
  var W = maxX - minX + 2 * pad, H = maxY - minY + 2 * pad;
  var fs = 11;
  var ox = -minX + pad, oy = -minY + pad;

  function clipseg(x1, y1, x2, y2, rx, ry, rw, rh) {
    var dx = x2 - x1, dy = y2 - y1, t = 1;
    if (dx > 0) t = Math.min(t, (rx + rw - x1) / dx); else if (dx < 0) t = Math.min(t, (rx - x1) / dx);
    if (dy > 0) t = Math.min(t, (ry + rh - y1) / dy); else if (dy < 0) t = Math.min(t, (ry - y1) / dy);
    return { x: x1 + dx * t, y: y1 + dy * t };
  }

  var parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(W) + '" height="' + Math.round(H) + '" viewBox="0 0 ' + W + ' ' + H + '">');
  parts.push('<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#004471"/></marker></defs>');

  var cmap = CONNMAP;
  for (i = 0; i < links.length; i++) {
    var cn = cmap[String(links[i].cid)];
    if (!cn) continue;
    var ra = rects[cn.a], rb = rects[cn.b];
    if (!ra || !rb || ra === rb) continue;
    var x1 = ra.x + ra.w / 2, y1 = ra.y + ra.h / 2, x2 = rb.x + rb.w / 2, y2 = rb.y + rb.h / 2;
    var p1 = clipseg(x1, y1, x2, y2, ra.x, ra.y, ra.w, ra.h);
    var p2 = clipseg(x2, y2, x1, y1, rb.x, rb.y, rb.w, rb.h);
    var mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
    parts.push('<line x1="' + (p1.x + ox).toFixed(1) + '" y1="' + (p1.y + oy).toFixed(1) + '" x2="' + (p2.x + ox).toFixed(1) + '" y2="' + (p2.y + oy).toFixed(1) + '" stroke="#004471" stroke-width="1.3" marker-end="url(#arr)"/>');
    var llen = Math.sqrt((p2.x - p1.x) * (p2.x - p1.x) + (p2.y - p1.y) * (p2.y - p1.y));
    if (cn.st && llen > 85) {
      parts.push('<text x="' + (mx + ox).toFixed(1) + '" y="' + ((my + oy) - 3).toFixed(1) + '" font-size="8.5" fill="#475569" text-anchor="middle" style="paint-order:stroke;stroke:#FFFFFF;stroke-width:2.5px">' + esc(cn.st.length > 28 ? cn.st.substring(0, 26) + '…' : cn.st) + '</text>');
    }
  }

  var list = [];
  for (var key in rects) { if (rects.hasOwnProperty(key)) list.push(rects[key]); }
  list.sort(function (a, b) { return a.seq - b.seq; });
  for (var bi = 0; bi < list.length; bi++) {
    var rc = list[bi];
    if (!rc.name && !rc.st) continue;
    if (/^proxyconn?ector$/i.test(rc.st)) continue;
    var isBoundary = (rc.type === 'Boundary');
    var isLane = /^(pool|lane)$/i.test(rc.st);
    var fill = stFill(rc.st), dash = '', stroke = stColor(rc.st);
    if (isBoundary) { fill = 'none'; dash = ' stroke-dasharray="5 4"'; stroke = '#8AA0B0'; }
    else if (isLane) { fill = '#EEF4F8'; stroke = '#004471'; }
    var clickAttr = (!isBoundary && rc.oid) ? ' class="diag-node" onclick="openElement(\'' + rc.oid + '\')"' : '';
    parts.push('<g' + clickAttr + '><title>' + esc(rc.name + (rc.st ? '  «' + rc.st + '»' : '') + ' — Klick öffnet Element-Steckbrief') + '</title>');
    parts.push('<rect x="' + (rc.x + ox).toFixed(1) + '" y="' + (rc.y + oy).toFixed(1) + '" width="' + rc.w.toFixed(1) + '" height="' + rc.h.toFixed(1) + '" rx="4" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.4"' + dash + '/>');
    var nm = rc.name.replace(/\r?\n/g, ' ');
    if (rc.st && !isBoundary && rc.w >= 58) {
      var bandTxt = '«' + rc.st + '»';
      if (isLane && nm) bandTxt = '«' + rc.st + '» ' + nm;
      var maxB = Math.max(6, Math.floor((rc.w - 10) / 4.6));
      if (bandTxt.length > maxB) bandTxt = bandTxt.substring(0, Math.max(5, maxB - 1)) + '…';
      parts.push('<rect x="' + (rc.x + ox).toFixed(1) + '" y="' + (rc.y + oy).toFixed(1) + '" width="' + rc.w.toFixed(1) + '" height="13" rx="3" fill="' + stroke + '" opacity="0.14"/>');
      parts.push('<text x="' + (rc.x + ox + rc.w / 2).toFixed(1) + '" y="' + (rc.y + oy + 9.5).toFixed(1) + '" font-size="7.5" font-weight="600" fill="' + stroke + '" text-anchor="middle">' + esc(bandTxt) + '</text>');
    }
    if (isBoundary) {
      var maxL = Math.max(6, Math.floor((rc.w - 10) / (fs * 0.66)));
      var lab = nm.length > maxL ? nm.substring(0, Math.max(3, maxL - 1)) + '…' : nm;
      parts.push('<text x="' + (rc.x + ox + 6).toFixed(1) + '" y="' + (rc.y + oy + 12).toFixed(1) + '" font-size="' + fs.toFixed(1) + '" font-weight="600" fill="#5A7285" text-anchor="start">' + esc(lab) + '</text>');
    } else if (isLane) {
      /* Name im Band */
    } else if (rc.w < 72) {
      var shortN = nm.length > 24 ? nm.substring(0, 22) + '…' : nm;
      parts.push('<text x="' + (rc.x + ox + rc.w + 4).toFixed(1) + '" y="' + (rc.y + oy + rc.h / 2 + 3).toFixed(1) + '" font-size="8.5" fill="#1A1A1A" text-anchor="start">' + esc(shortN) + '</text>');
    } else {
      var lines = [];
      var maxc = Math.max(6, Math.floor((rc.w - 8) / (fs * 0.66)));
      if (nm.length <= maxc) { lines.push(nm); }
      else {
        var cut = nm.lastIndexOf(' ', maxc);
        if (cut < 4) cut = maxc;
        lines.push(nm.substring(0, cut));
        var rest = nm.substring(cut + 1);
        if (rest.length > maxc) rest = rest.substring(0, Math.max(1, maxc - 1)) + '…';
        lines.push(rest);
      }
      var ty = rc.y + oy + 13 + (rc.h - 15) / 2 - (lines.length - 1) * (fs * 0.62);
      for (var li = 0; li < lines.length; li++) {
        parts.push('<text x="' + (rc.x + ox + rc.w / 2).toFixed(1) + '" y="' + (ty + li * fs * 1.2).toFixed(1) + '" font-size="' + fs.toFixed(1) + '" font-weight="600" fill="#1A1A1A" text-anchor="middle">' + esc(lines[li]) + '</text>');
      }
    }
    parts.push('</g>');
  }
  parts.push('</svg>');
  host.innerHTML = parts.join('');
}

/* ================================================================
   PRÄGNANTE GRAPH-VISUALISIERUNG v3.0
   (Manuelle Knotenzahl + Schieberegler step=1 + 3 Layouts + PNG/Excel)
   ================================================================ */
function openGlobalGraph() {
  /* Sind Elemente in der oberen Auswahl gemerkt und der Nutzer klickt auf Graph? Direkt diese Auswahl zeigen! */
  if (SEL_ITEMS.length && G.mode !== 'all') {
    openSelectionInGraph();
    return;
  }
  /* Wenn noch keine spezifische Sicht geladen oder der Nutzer auf den Graph-Reiter klickt:
     Aktuelle Auswahl (oder das gesamte Modell) im großen Graph-Modus öffnen */
  G.selHighlight = null;
  if (!CURDATA || !CURDATA.els || !CURDATA.els.length) {
    var allEls = [];
    for (var oid in OBJS) {
      if (!OBJS.hasOwnProperty(oid)) continue;
      var o = OBJS[oid];
      if (o.type === 'Boundary' || /^proxyconn?ector$/i.test(o.st)) continue;
      allEls.push(o);
    }
    CURDATA = { els: allEls, rels: CONS.slice(0), diags: DIAGS };
    EXPCTX = { fname: 'Gesamtmodell_Graph', kind: 'Gesamtmodell', label: 'Gesamtarchitektur: ' + MODELLNAME };
    PRINTCTX = 'Gesamtarchitektur-Graph: ' + MODELLNAME;
    G.mode = 'all'; G.root = null; G.built = false;
  }
  navPush({ kind: 'graph', args: [], label: 'Graph' });
  var h = [];
  h.push('<div class="crumb"><a href="javascript:showView(\'explorer\')">🧭 Erkunden</a> &nbsp;·&nbsp; <a href="javascript:showView(\'sichten\')">🖼️ Sichten</a> &nbsp;▸&nbsp; <b>🕸️ Interaktiver Architektur-Graph</b></div>');
  h.push('<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">' +
    '<h2>🕸️ Architektur-Graph: ' + esc((EXPCTX && EXPCTX.label) || MODELLNAME) + '</h2>' +
    '<div>' +
      '<button class="btn-sm" onclick="loadFullModelIntoGraph()">🌐 Gesamtes Modell in den Graph laden (' + Object.keys(OBJS).length + ' Elemente)</button>' +
    '</div></div>');
  h.push('<div class="vp-graph" id="vp-graph" style="display:block"></div>');
  el('vpbox').innerHTML = h.join('');
  showView('vp', 'graphhub');
  VPMODE = 'graph';
  G.built = false;
  initGraph(el('vp-graph'));
}

function loadFullModelIntoGraph() {
  var allEls = [];
  for (var oid in OBJS) {
    if (!OBJS.hasOwnProperty(oid)) continue;
    var o = OBJS[oid];
    if (o.type === 'Boundary' || /^proxyconn?ector$/i.test(o.st)) continue;
    allEls.push(o);
  }
  CURDATA = { els: allEls, rels: CONS.slice(0), diags: DIAGS };
  EXPCTX = { fname: 'Gesamtmodell_Graph', kind: 'Gesamtmodell', label: 'Gesamtarchitektur: ' + MODELLNAME };
  PRINTCTX = 'Gesamtarchitektur-Graph: ' + MODELLNAME;
  G.mode = 'all'; G.root = null; G.built = false; G.selHighlight = null;
  openGlobalGraph();
}

function getActiveGraphHost() {
  if (CURVIEW === 'explorer' && el('pkgmain')) {
    var g1 = el('pkgmain').querySelector('#vp-graph');
    if (g1) return g1;
  }
  return el('vp-graph');
}

function initGraph(hostOverride) {
  var host = hostOverride || getActiveGraphHost();
  if (!host) return;
  G.hostEl = host;

  var i;
  var nodes = [], byId = {};
  for (i = 0; i < CURDATA.els.length; i++) {
    var o = CURDATA.els[i];
    if (o.type === 'Boundary' || /^proxyconn?ector$/i.test(o.st)) continue;
    var n = { id: String(o.id), name: o.name, st: o.st, alias: o.alias, pkg: o.pkg, deg: 0, x: 0, y: 0, dx: 0, dy: 0 };
    nodes.push(n); byId[String(o.id)] = n;
    if (!G.keepFilters || !G.f.types.hasOwnProperty(o.st)) G.f.types[o.st] = true;
  }
  var links = [], relTypes = {};
  for (i = 0; i < CURDATA.rels.length; i++) {
    var c = CURDATA.rels[i];
    var na = byId[String(c.a)], nb = byId[String(c.b)];
    if (!na || !nb || na === nb) continue;
    var rst = c.st || c.type || 'Verbindung';
    links.push({ a: String(c.a), b: String(c.b), st: rst, na: na, nb: nb });
    relTypes[rst] = (relTypes[rst] || 0) + 1;
  }
  for (i = 0; i < links.length; i++) { links[i].na.deg++; links[i].nb.deg++; }

  var typeCount = {};
  for (i = 0; i < nodes.length; i++) typeCount[nodes[i].st] = (typeCount[nodes[i].st] || 0) + 1;

  G.baseNodes = nodes;
  G.baseLinks = links;
  G.typeCount = typeCount;
  G.relTypes = relTypes;

  if (!G.keepFilters) {
    G.pos = {};
    G.pinned = {};
    G._isolatedFocus = null;
    var defMax = Math.min(Math.max(nodes.length, 10), 120);
    G.f = { q: '', qs: [''], qMode: 'or', types: {}, rels: {}, only: links.length > 0, maxN: defMax, hops: 0 };
    for (var tk in typeCount) if (typeCount.hasOwnProperty(tk)) G.f.types[tk] = true;
    for (var rk in relTypes) if (relTypes.hasOwnProperty(rk)) G.f.rels[rk] = true;
  } else {
    if (!G.f.qs || !G.f.qs.length) G.f.qs = [G.f.q || ''];
    if (!G.f.qMode) G.f.qMode = 'or';
    if (!G.pinned) G.pinned = {};
  }
  G.keepFilters = false;
  G.built = true;

  G.nbr = {};
  for (i = 0; i < links.length; i++) {
    var l = links[i];
    if (!G.nbr[l.a]) G.nbr[l.a] = [];
    if (!G.nbr[l.b]) G.nbr[l.b] = [];
    G.nbr[l.a].push({ id: l.b, st: l.st, dir: 1 });
    G.nbr[l.b].push({ id: l.a, st: l.st, dir: -1 });
  }

  if (G.mode === 'elem' && G.root && byId[String(G.root)]) {
    G.focus = String(G.root);
    var fset0 = {}; fset0[String(G.root)] = true;
    var rn0 = G.nbr[String(G.root)] || [];
    for (i = 0; i < rn0.length; i++) fset0[rn0[i].id] = true;
    G.fset = fset0;
  } else {
    G.focus = null; G.fset = null;
  }

  buildGraphPanel(host);
  syncGraphPanelUI();
  applyGraphFilters(true);
}

function syncGraphPanelUI() {
  var slider = el('gmax'), numInp = el('gmaxnum');
  if (slider) slider.value = G.f.maxN;
  if (numInp) numInp.value = G.f.maxN;
  if (el('gonly')) el('gonly').checked = G.f.only;
  var hs = el('ghopsel');
  if (hs) hs.value = String(G.f.hops || 0);
  renderGraphSearchFields();
}

function renderGraphSearchFields(focusIdx) {
  var host = el('gq-wrap');
  if (!host) return;
  if (!G.f.qs || !G.f.qs.length) G.f.qs = [G.f.q || ''];
  var h = [];
  for (var i = 0; i < G.f.qs.length; i++) {
    var isFirst = (i === 0);
    var ph = isFirst ? '🔍 Knoten filtern (z. B. Capability) …' : '＋ weiterer Suchbegriff (z. B. OperationalConstraint) …';
    h.push('<div class="ms-row">' +
      '<input' + (isFirst ? ' id="gq"' : '') + ' class="gq" data-idx="' + i + '" list="eam-st-list" placeholder="' + ph + '" value="' + esc(G.f.qs[i] || '') + '" oninput="graphSearchInput(Number(this.dataset.idx),this.value)">' +
      (isFirst
        ? '<button type="button" class="ms-add" onclick="graphAddSearch()" title="Weiteres Suchfeld hinzufügen (ODER-verknüpft)">＋</button>'
        : '<button type="button" class="ms-rem" data-idx="' + i + '" onclick="graphRemoveSearch(Number(this.dataset.idx))" title="Suchfeld entfernen">✕</button>') +
    '</div>');
  }
  if (G.f.qs.length > 1) {
    h.push('<div class="ms-mode-row">' +
      '<span>Kombination:</span>' +
      '<button type="button" class="ms-pill' + (G.f.qMode !== 'and' ? ' on' : '') + '" data-m="or" onclick="graphSetSearchMode(this.dataset.m)" title="Zusätzliche Elemente einblenden (ODER)">＋ ODER</button>' +
      '<button type="button" class="ms-pill' + (G.f.qMode === 'and' ? ' on' : '') + '" data-m="and" onclick="graphSetSearchMode(this.dataset.m)" title="Nur Treffer mit allen Begriffen (UND)">∩ UND</button>' +
      '<button type="button" class="ms-pill" onclick="graphClearSearches()" title="Alle Suchfelder leeren">Leeren</button>' +
    '</div>');
  }
  host.innerHTML = h.join('');
  if (typeof focusIdx === 'number') {
    var ins = host.querySelectorAll('input.gq');
    if (ins[focusIdx]) ins[focusIdx].focus();
  }
}

function graphSearchInput(idx, val) {
  if (!G.f.qs) G.f.qs = [''];
  G.f.qs[idx] = val;
  G.f.q = G.f.qs[0] || '';
  applyGraphFilters(false);
}

function graphAddSearch() {
  if (!G.f.qs) G.f.qs = [G.f.q || ''];
  G.f.qs.push('');
  renderGraphSearchFields(G.f.qs.length - 1);
}

function graphRemoveSearch(idx) {
  if (!G.f.qs || G.f.qs.length <= 1) return;
  G.f.qs.splice(idx, 1);
  G.f.q = G.f.qs[0] || '';
  renderGraphSearchFields();
  applyGraphFilters(false);
}

function graphSetSearchMode(m) {
  G.f.qMode = (m === 'and') ? 'and' : 'or';
  renderGraphSearchFields();
  applyGraphFilters(false);
}

function graphClearSearches() {
  G.f.qs = [''];
  G.f.q = '';
  G.pinned = {};
  renderGraphSearchFields(0);
  applyGraphFilters(true);
}

function refreshGraphChips() {
  var tc = [], t, k, i, types = [];
  for (k in G.typeCount) { if (G.typeCount.hasOwnProperty(k)) types.push(k); }
  types.sort(function (a, b) { return G.typeCount[b] - G.typeCount[a]; });
  for (i = 0; i < types.length; i++) {
    t = types[i];
    tc.push('<span class="gchip' + (G.f.types[t] ? '' : ' off') + '" data-t="' + esc(t) + '" onclick="graphToggleType(this.dataset.t)"><i style="background:' + stColor(t) + '"></i>' + esc(t || '(ohne)') + ' <em>' + G.typeCount[t] + '</em></span>');
  }
  if (el('gtypes')) el('gtypes').innerHTML = tc.join('') || '<span class="dim">—</span>';

  var rc = [], rels = [];
  for (k in G.relTypes) { if (G.relTypes.hasOwnProperty(k)) rels.push(k); }
  rels.sort(function (a, b) { return G.relTypes[b] - G.relTypes[a]; });
  for (i = 0; i < rels.length; i++) {
    t = rels[i];
    if (!G.f.rels.hasOwnProperty(t)) G.f.rels[t] = true;
    rc.push('<span class="gchip rel' + (G.f.rels[t] ? '' : ' off') + '" data-t="' + esc(t) + '" onclick="graphToggleRel(this.dataset.t)">' + esc(t) + ' <em>' + G.relTypes[t] + '</em></span>');
  }
  if (el('grels')) el('grels').innerHTML = rc.join('') || '<span class="dim">—</span>';
}

/* Synchronisierte Steuerung: Schieberegler + Manuelles Zahlenfeld + Schnellwahl-Pills! */
function graphSetMaxN(val, fromInput) {
  var total = Math.max(1, G.baseNodes.length || 500);
  var n = parseInt(val, 10);
  if (isNaN(n) || n < 1) n = 1;
  if (n > 5000) n = 5000;
  G.f.maxN = n;
  G.pos = {};
  var slider = el('gmax'), numInp = el('gmaxnum');
  if (slider) {
    if (n > parseInt(slider.max, 10)) slider.max = String(n);
    if (fromInput !== 'slider') slider.value = String(n);
  }
  if (numInp && String(numInp.value) !== String(n)) {
    numInp.value = String(n);
  }
  var pills = document.querySelectorAll('.gpill');
  for (var i = 0; i < pills.length; i++) {
    var pv = parseInt(pills[i].getAttribute('data-n'), 10);
    pills[i].className = 'gpill' + (pv === n ? ' on' : '');
  }
  applyGraphFilters(true);
}

function graphSetLayout(lay) {
  G.layout = lay;
  G.pos = {};
  var btns = document.querySelectorAll('.glay-btn');
  for (var i = 0; i < btns.length; i++) {
    btns[i].className = (btns[i].getAttribute('data-lay') === lay) ? 'on' : '';
  }
  graphSim();
}

function graphSetLblMode(m) {
  G.lblMode = m;
  drawGraph(true);
}

function graphToggleEdgeLbl(cb) {
  G.showEdgeLbl = !!cb.checked;
  drawGraph(true);
}

function buildGraphPanel(host) {
  host = host || getActiveGraphHost();
  if (!host) return;
  var maxSlider = Math.max(50, G.baseNodes.length || 300);
  var i, k, h = [];
  h.push('<div class="gwrap">');
  h.push('<div class="gpanel">');
  h.push('<div class="ghead">🎛️ Graph-Steuerung &amp; Filter</div>');

  h.push('<div class="grow" id="gq-wrap"></div>');
  h.push('<div class="grow"><label class="gcb"><input type="checkbox" id="gonly" ' + (G.f.only ? 'checked ' : '') + 'onchange="applyGraphFilters(true)"> Nur verbundene Knoten zeigen</label></div>');

  /* FEINGRANULARE KNOTENANZAHL: Manuelles Zahlenfeld + Schieberegler (step=1) + Schnellwahl */
  h.push('<div class="grow" style="background:#F8FAFC;border:1px solid var(--border);border-radius:8px;padding:7px 9px">');
  h.push('<div class="g-num-row">' +
    '<label for="gmaxnum" style="font-weight:700;color:var(--bw-blue);font-size:12px">Max. Knoten:</label>' +
    '<input type="number" id="gmaxnum" class="g-num-inp" min="1" max="5000" step="1" value="' + G.f.maxN + '" title="Knotenanzahl manuell eingeben" oninput="graphSetMaxN(this.value, \x27number\x27)">' +
  '</div>');
  h.push('<input type="range" id="gmax" style="width:100%;accent-color:var(--bw-blue);cursor:pointer" min="1" max="' + maxSlider + '" step="1" value="' + G.f.maxN + '" oninput="graphSetMaxN(this.value, \x27slider\x27)">');
  var allN = Math.max(1, G.baseNodes.length);
  h.push('<div class="g-quick-pills">' +
    '<span class="gpill" data-n="15" onclick="graphSetMaxN(15)">15</span>' +
    '<span class="gpill" data-n="30" onclick="graphSetMaxN(30)">30</span>' +
    '<span class="gpill" data-n="50" onclick="graphSetMaxN(50)">50</span>' +
    '<span class="gpill" data-n="100" onclick="graphSetMaxN(100)">100</span>' +
    '<span class="gpill" data-n="250" onclick="graphSetMaxN(250)">250</span>' +
    '<span class="gpill" data-n="' + allN + '" onclick="graphSetMaxN(' + allN + ')">Alle (' + allN + ')</span>' +
  '</div>');
  h.push('</div>');

  /* Layout-Wahl */
  h.push('<div class="gsect"><b>Layout</b>' +
    '<div class="gbtns" style="margin-top:4px">' +
      '<button class="glay-btn' + (G.layout === 'force' ? ' on' : '') + '" data-lay="force" onclick="graphSetLayout(this.dataset.lay)" title="Kraftbasiertes Cluster-Netzwerk">⚡ Netzwerk</button>' +
      '<button class="glay-btn' + (G.layout === 'layered' ? ' on' : '') + '" data-lay="layered" onclick="graphSetLayout(this.dataset.lay)" title="Geordnet nach Architektur-Schichten">🏛️ Schichten</button>' +
      '<button class="glay-btn' + (G.layout === 'radial' ? ' on' : '') + '" data-lay="radial" onclick="graphSetLayout(this.dataset.lay)" title="Konzentrische Ringe um Fokus">🎯 Radial</button>' +
    '</div></div>');

  if (G.mode === 'elem' && G.root) {
    var rn = OBJS[String(G.root)];
    h.push('<div class="gsect"><b>Umfeld-Tiefe von:</b><div class="dim">' + esc(rn ? rn.name : '') + '</div>');
    h.push('<div class="gbtns" style="margin-top:4px">Ebenen: ' +
      '<button class="' + (G.hops === 1 ? 'on' : '') + '" onclick="elementExpand(1)">1</button>' +
      '<button class="' + (G.hops === 2 ? 'on' : '') + '" onclick="elementExpand(2)">2</button>' +
      '<button class="' + (G.hops === 3 ? 'on' : '') + '" onclick="elementExpand(3)">3</button>' +
    '</div>');
    h.push('<div class="dim" id="glvl">aktuell: ' + G.hops + ' Ebene(n) · ' + G.baseNodes.length + ' Knoten</div></div>');
  }

  h.push('<details class="gsect gsect-det" open><summary>Elementtypen</summary>' +
    '<div style="margin:3px 0"><a href="javascript:graphAllTypes(true)" style="font-size:11px;color:var(--bw-blue)">Alle an</a> · <a href="javascript:graphAllTypes(false)" style="font-size:11px;color:var(--bw-blue)">Alle aus</a></div>' +
    '<div class="gchips" id="gtypes"></div></details>');
  h.push('<details class="gsect gsect-det"><summary>Beziehungstypen</summary><div class="gchips" id="grels"></div></details>');

  h.push('<div class="gsect"><b>Fokus &amp; Nachbarn</b><div class="dim" id="gfocus">Klick: Details · Doppelklick: Nachbarn einblenden</div>' +
    '<div class="grow" id="ghops" style="display:' + (G.focus ? 'block' : 'none') + '">Nachbarschaft isolieren: <select id="ghopsel" onchange="applyGraphFilters(true)"><option value="0">Aus (alle zeigen)</option><option value="1">1 Ebene um Fokus</option><option value="2">2 Ebenen um Fokus</option><option value="3">3 Ebenen um Fokus</option></select></div></div>');
  h.push('<div class="gsect dim" id="gstat"></div>');
  h.push('</div>'); /* /gpanel */

  /* Rechte Hauptspalte: Toolbar + Farblegende + Großer Canvas + Info-Steckbrief */
  h.push('<div class="gmain">');
  h.push('<div class="gtoolbar">' +
    '<div class="gbtns">' +
      '<button onclick="graphZoom(0.5, 0.5, 0.82)" title="Vergrößern">🔍＋</button>' +
      '<button onclick="graphZoom(0.5, 0.5, 1.22)" title="Verkleinern">🔍－</button>' +
      '<button onclick="graphResetView()">⛶ Einpassen</button>' +
      '<button onclick="graphRelayout()">🔄 Neu anordnen</button>' +
      '<span style="margin-left:6px">Labels: ' +
        '<select onchange="graphSetLblMode(this.value)" style="padding:3px 6px;border:1px solid #C6D2DA;border-radius:5px;font-size:11.5px">' +
          '<option value="auto"' + (G.lblMode === 'auto' ? ' selected' : '') + '>Auto</option>' +
          '<option value="all"' + (G.lblMode === 'all' ? ' selected' : '') + '>Alle</option>' +
          '<option value="hubs"' + (G.lblMode === 'hubs' ? ' selected' : '') + '>Hauptknoten</option>' +
        '</select>' +
      '</span> ' +
      '<label style="margin-left:6px;cursor:pointer"><input type="checkbox" ' + (G.showEdgeLbl ? 'checked ' : '') + 'onchange="graphToggleEdgeLbl(this)"> Kanten-Labels</label>' +
    '</div>' +
    '<div class="gbtns">' +
      '<button style="background:#FEF3C7;color:#92400E;border-color:#F59E0B" onclick="exportGraphPNG()">📸 PNG</button>' +
      '<button style="background:#E6F4F1;color:#065F46;border-color:#10B981" onclick="exportGraphXLSX()">📊 Excel</button>' +
    '</div>' +
  '</div>');

  /* Farblegende der Architekturschichten */
  h.push('<div class="glegend">');
  for (var ck in CAT_META) {
    if (!CAT_META.hasOwnProperty(ck)) continue;
    h.push('<span class="gleg-item"><i class="gleg-dot" style="background:' + CAT_META[ck].fill + ';border:2px solid ' + CAT_META[ck].color + ';border-radius:50%"></i>' + esc(CAT_META[ck].label) + '</span>');
  }
  h.push('</div>');

  h.push('<div class="gcanvas" id="gcanvas"><div class="hint" style="padding:24px">Graph-Layout wird berechnet …</div></div>');
  h.push('<div class="ginfo" id="ginfo" style="display:none"></div>');
  h.push('</div>'); /* /gmain */
  h.push('</div>'); /* /gwrap */
  host.innerHTML = h.join('');
  renderGraphSearchFields();
  refreshGraphChips();
}

function graphAllTypes(on) {
  for (var k in G.typeCount) {
    if (G.typeCount.hasOwnProperty(k)) G.f.types[k] = !!on;
  }
  refreshGraphChips();
  applyGraphFilters(true);
}

function graphQuickChange() {
  var q = el('gq');
  if (q) {
    G.f.q = q.value;
    if (!G.f.qs) G.f.qs = [''];
    G.f.qs[0] = q.value;
  }
  applyGraphFilters(false);
}
function graphToggleType(t) {
  G.f.types[t] = !G.f.types[t];
  refreshGraphChips();
  applyGraphFilters(false);
}
function graphToggleRel(t) {
  G.f.rels[t] = !G.f.rels[t];
  refreshGraphChips();
  applyGraphFilters(false);
}

function applyGraphFilters(doLayout) {
  var i, j;
  var only = el('gonly') ? el('gonly').checked : G.f.only;
  G.f.only = only;
  if (!G.f.qs || !G.f.qs.length) G.f.qs = [G.f.q || ''];
  var terms = [];
  for (i = 0; i < G.f.qs.length; i++) {
    var tv = String(G.f.qs[i] || '').trim().toLowerCase();
    if (tv) terms.push(tv);
  }
  G.f.q = G.f.qs[0] || '';
  var qMode = G.f.qMode || 'or';
  var hasPinned = !!(G.pinned && Object.keys(G.pinned).length > 0);

  var links = [];
  for (i = 0; i < G.baseLinks.length; i++) {
    if (G.f.rels[G.baseLinks[i].st] === false) continue;
    links.push(G.baseLinks[i]);
  }
  var nodeSet = {}, keep = [];
  for (i = 0; i < G.baseNodes.length; i++) {
    var n = G.baseNodes[i];
    var isPin = !!(G.pinned && G.pinned[n.id]);
    if (!isPin) {
      if (!G.f.types[n.st]) continue;
      if (terms.length && !matchesTerms((n.name + ' ' + n.alias + ' ' + n.st + ' ' + (n.pkg || '')).toLowerCase(), terms, qMode)) continue;
    }
    nodeSet[n.id] = n;
    keep.push(n);
  }
  var flinks = [];
  for (i = 0; i < links.length; i++) {
    if (nodeSet[links[i].a] && nodeSet[links[i].b]) flinks.push(links[i]);
  }
  if (G.f.only && !terms.length && !hasPinned && flinks.length > 0) {
    var deg = {};
    for (i = 0; i < flinks.length; i++) { deg[flinks[i].a] = (deg[flinks[i].a] || 0) + 1; deg[flinks[i].b] = (deg[flinks[i].b] || 0) + 1; }
    var keep2 = [];
    for (i = 0; i < keep.length; i++) {
      if (deg[keep[i].id]) keep2.push(keep[i]);
    }
    keep = keep2;
  }

  var hops = el('ghopsel') ? parseInt(el('ghopsel').value, 10) || 0 : G.f.hops;
  G.f.hops = hops;
  if (hops > 0 && G.focus) {
    var allowed = {}, frontier = [G.focus];
    allowed[G.focus] = true;
    for (var s = 0; s < hops; s++) {
      var nf = [];
      for (i = 0; i < frontier.length; i++) {
        var nb = G.nbr[frontier[i]] || [];
        for (j = 0; j < nb.length; j++) {
          if (!allowed[nb[j].id]) { allowed[nb[j].id] = true; nf.push(nb[j].id); }
        }
      }
      frontier = nf;
    }
    var keep3 = [];
    for (i = 0; i < keep.length; i++) { if (allowed[keep[i].id]) keep3.push(keep[i]); }
    keep = keep3;
    var fl2 = [];
    for (i = 0; i < flinks.length; i++) { if (allowed[flinks[i].a] && allowed[flinks[i].b]) fl2.push(flinks[i]); }
    flinks = fl2;
  }

  /* Max. Knoten (Fokus & aufgeklappte Nachbarn zuerst, dann nach Verbindungsgrad) */
  if (keep.length > G.f.maxN) {
    var sorted = keep.slice(0);
    sorted.sort(function (a, b) {
      if (G.focus) {
        if (a.id === G.focus) return -1;
        if (b.id === G.focus) return 1;
      }
      var pa = (G.pinned && G.pinned[a.id]) ? 1 : 0;
      var pb = (G.pinned && G.pinned[b.id]) ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return b.deg - a.deg;
    });
    var adjMap = {};
    for (i = 0; i < flinks.length; i++) {
      if (!adjMap[flinks[i].a]) adjMap[flinks[i].a] = [];
      if (!adjMap[flinks[i].b]) adjMap[flinks[i].b] = [];
      adjMap[flinks[i].a].push(nodeSet[flinks[i].b]);
      adjMap[flinks[i].b].push(nodeSet[flinks[i].a]);
    }
    var cut = {}, fin = [];
    for (i = 0; i < sorted.length && fin.length < G.f.maxN; i++) {
      var seed = sorted[i];
      if (!cut[seed.id]) {
        cut[seed.id] = seed;
        fin.push(seed);
      }
      if (G.f.only && adjMap[seed.id]) {
        var nbs = adjMap[seed.id].slice(0).sort(function (x, y) { return y.deg - x.deg; });
        for (j = 0; j < nbs.length && fin.length < G.f.maxN && j < 5; j++) {
          if (nbs[j] && !cut[nbs[j].id]) {
            cut[nbs[j].id] = nbs[j];
            fin.push(nbs[j]);
          }
        }
      }
    }
    keep = fin;
    var fl3 = [];
    for (i = 0; i < flinks.length; i++) { if (cut[flinks[i].a] && cut[flinks[i].b]) fl3.push(flinks[i]); }
    flinks = fl3;
  }

  /* Aktuellen Sicht-Grad je Knoten aktualisieren */
  var vdeg = {};
  for (i = 0; i < flinks.length; i++) {
    vdeg[flinks[i].a] = (vdeg[flinks[i].a] || 0) + 1;
    vdeg[flinks[i].b] = (vdeg[flinks[i].b] || 0) + 1;
  }
  for (i = 0; i < keep.length; i++) keep[i].vdeg = vdeg[keep[i].id] || 0;

  G.viewNodes = keep;
  G.viewLinks = flinks;

  var stat = el('gstat');
  if (stat) stat.innerHTML = 'Angezeigt: <b>' + keep.length + '</b> von ' + G.baseNodes.length + ' Knoten · <b>' + flinks.length + '</b> von ' + G.baseLinks.length + ' Beziehungen';

  graphSim();
}

function layoutLayered(nodes) {
  /* Ordnet Knoten in 5 klaren horizontalen Architektur-Schichten (Top-Down) an */
  var bands = [[], [], [], [], []], i;
  for (i = 0; i < nodes.length; i++) {
    var cat = archCategory(nodes[i].st);
    var r = (CAT_META[cat] && CAT_META[cat].rank != null) ? CAT_META[cat].rank : 3;
    bands[r].push(nodes[i]);
  }
  var yStep = 145;
  var curY = -220;
  for (var b = 0; b < bands.length; b++) {
    var row = bands[b];
    if (!row.length) continue;
    row.sort(function (x, y) { return (y.vdeg || y.deg) - (x.vdeg || x.deg); });
    var cols = Math.min(row.length, Math.max(6, Math.ceil(Math.sqrt(row.length) * 2.2)));
    var xStep = 145;
    for (i = 0; i < row.length; i++) {
      var rIdx = Math.floor(i / cols);
      var cIdx = i % cols;
      var rowCount = Math.min(cols, row.length - rIdx * cols);
      row[i].x = (cIdx - (rowCount - 1) / 2) * xStep;
      row[i].y = curY + rIdx * 68;
      G.pos[row[i].id] = { x: row[i].x, y: row[i].y };
    }
    curY += yStep + Math.floor((row.length - 1) / cols) * 68;
  }
}

function layoutRadial(nodes, links) {
  /* Konzentrische Ringe um das Fokus-Element bzw. den stärksten Hub */
  var centerId = G.focus;
  var i, j;
  if (!centerId || ! nodes.some(function (n) { return n.id === centerId; })) {
    var best = nodes[0];
    for (i = 1; i < nodes.length; i++) if ((nodes[i].vdeg || nodes[i].deg) > (best.vdeg || best.deg)) best = nodes[i];
    centerId = best ? best.id : null;
  }
  var dist = {}, adj = {};
  for (i = 0; i < nodes.length; i++) adj[nodes[i].id] = [];
  for (i = 0; i < links.length; i++) {
    if (adj[links[i].a] && adj[links[i].b]) {
      adj[links[i].a].push(links[i].b);
      adj[links[i].b].push(links[i].a);
    }
  }
  if (centerId) {
    dist[centerId] = 0;
    var q = [centerId];
    while (q.length) {
      var cur = q.shift();
      var nbs = adj[cur] || [];
      for (i = 0; i < nbs.length; i++) {
        if (dist[nbs[i]] === undefined) {
          dist[nbs[i]] = dist[cur] + 1;
          q.push(nbs[i]);
        }
      }
    }
  }
  var rings = [[], [], [], [], []];
  for (i = 0; i < nodes.length; i++) {
    var d = dist[nodes[i].id];
    if (d === undefined || d > 4) d = 4;
    rings[d].push(nodes[i]);
  }
  for (var r = 0; r < rings.length; r++) {
    var list = rings[r];
    if (!list.length) continue;
    if (r === 0) {
      list[0].x = 0; list[0].y = 0;
      G.pos[list[0].id] = { x: 0, y: 0 };
    } else {
      var rad = r * 145 + Math.max(0, list.length - 12) * 3.5;
      for (j = 0; j < list.length; j++) {
        var ang = (j / list.length) * Math.PI * 2 - Math.PI / 2;
        list[j].x = Math.cos(ang) * rad;
        list[j].y = Math.sin(ang) * rad;
        G.pos[list[j].id] = { x: list[j].x, y: list[j].y };
      }
    }
  }
}

function graphSim() {
  var nodes = G.viewNodes;
  if (G.simTimer) { clearTimeout(G.simTimer); G.simTimer = null; }
  if (!nodes.length) { drawGraph(true); return; }

  if (G.layout === 'layered') {
    layoutLayered(nodes);
    G._autoFit = true;
    drawGraph(true);
    return;
  }
  if (G.layout === 'radial') {
    layoutRadial(nodes, G.viewLinks);
    G._autoFit = true;
    drawGraph(true);
    return;
  }

  var i;
  var R = Math.max(120, 28 * Math.sqrt(nodes.length));
  for (i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    if (G.pos[n.id]) { n.x = G.pos[n.id].x; n.y = G.pos[n.id].y; }
    else {
      var ang = (i / nodes.length) * Math.PI * 2;
      var jit = ((i * 2654435761) % 1000) / 1000 - 0.5;
      n.x = Math.cos(ang) * R * (1 + jit * 0.15);
      n.y = Math.sin(ang) * R * (1 + jit * 0.15);
    }
  }
  var iters = nodes.length > 260 ? 150 : (nodes.length > 120 ? 200 : 280);
  var k = 96;
  var t0 = k * 1.3;
  var iter = 0;
  function stepSim() {
    var chunk = Math.max(6, Math.round(3000 / Math.max(1, nodes.length)));
    var temp;
    for (var s = 0; s < chunk && iter < iters; s++, iter++) {
      temp = t0 * (1 - iter / iters) + 0.3;
      simulateOnce(nodes, G.viewLinks, k, temp);
    }
    drawGraph(false);
    if (iter < iters) { G.simTimer = setTimeout(stepSim, 6); }
    else {
      G.simTimer = null;
      /* Ausreißer sanft begrenzen + Mindestabstand (Collision-Push) gegen Label-Überlappung */
      var maxR = Math.max(260, 62 * Math.sqrt(nodes.length)), q, p2;
      for (q = 0; q < nodes.length; q++) {
        var dist0 = Math.sqrt(nodes[q].x * nodes[q].x + nodes[q].y * nodes[q].y);
        if (dist0 > maxR) {
          nodes[q].x = (nodes[q].x / dist0) * maxR;
          nodes[q].y = (nodes[q].y / dist0) * maxR;
        }
      }
      var boxW = 165, boxH = 38;
      for (var pass = 0; pass < 14; pass++) {
        for (q = 0; q < nodes.length; q++) {
          for (p2 = q + 1; p2 < nodes.length; p2++) {
            var dx = nodes[q].x - nodes[p2].x, dy = nodes[q].y - nodes[p2].y;
            var adx = Math.abs(dx), ady = Math.abs(dy);
            if (adx < boxW && ady < boxH) {
              var ox = (boxW - adx) * 0.52, oy = (boxH - ady) * 0.52;
              if (ox < oy) {
                var sx = dx >= 0 ? 1 : -1;
                nodes[q].x += sx * ox * 0.5; nodes[p2].x -= sx * ox * 0.5;
              } else {
                var sy = dy >= 0 ? 1 : -1;
                nodes[q].y += sy * oy * 0.5; nodes[p2].y -= sy * oy * 0.5;
              }
            }
          }
        }
      }
      for (q = 0; q < nodes.length; q++) {
        G.pos[nodes[q].id] = { x: nodes[q].x, y: nodes[q].y };
      }
      G._autoFit = true;
      drawGraph(true);
    }
  }
  stepSim();
}

function simulateOnce(nodes, links, k, temp) {
  var i, j, dx, dy, d2, d, f, ux, uy, len, lim;
  var n = nodes.length;
  for (i = 0; i < n; i++) { nodes[i].dx = 0; nodes[i].dy = 0; }
  for (i = 0; i < n; i++) {
    var a = nodes[i];
    for (j = i + 1; j < n; j++) {
      var b = nodes[j];
      dx = a.x - b.x; dy = a.y - b.y;
      d2 = dx * dx + dy * dy;
      if (d2 < 1) { d2 = 1; dx = 0.05 + (i - j) * 0.01; dy = 0.05; }
      d = Math.sqrt(d2);
      f = (k * k * 1.1) / d;
      ux = dx / d; uy = dy / d;
      a.dx += ux * f; a.dy += uy * f;
      b.dx -= ux * f; b.dy -= uy * f;
    }
  }
  for (i = 0; i < links.length; i++) {
    var l = links[i];
    if (!l.na || !l.nb) continue;
    dx = l.nb.x - l.na.x; dy = l.nb.y - l.na.y;
    d2 = dx * dx + dy * dy; if (d2 < 1) d2 = 1;
    d = Math.sqrt(d2);
    f = d2 / k;
    ux = dx / d; uy = dy / d;
    l.na.dx += ux * f; l.na.dy += uy * f;
    l.nb.dx -= ux * f; l.nb.dy -= uy * f;
  }
  for (i = 0; i < n; i++) {
    var m = nodes[i];
    var grav = (m.vdeg && m.vdeg > 0) ? 0.14 : 0.42;
    m.dx += -m.x * grav;
    m.dy += -m.y * grav;
    len = Math.sqrt(m.dx * m.dx + m.dy * m.dy);
    if (len > 0) {
      lim = Math.min(len, temp);
      m.x += (m.dx / len) * lim;
      m.y += (m.dy / len) * lim;
    }
  }
}

function applyViewBox(svg) {
  if (!svg || !G.vb) return;
  svg.setAttribute('viewBox', G.vb.x.toFixed(1) + ' ' + G.vb.y.toFixed(1) + ' ' + G.vb.w.toFixed(1) + ' ' + G.vb.h.toFixed(1));
}
function computeGraphViewBox(nodes) {
  if (!nodes || !nodes.length) return { x: -420, y: -280, w: 840, h: 560 };
  var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (var i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y; if (n.y > maxY) maxY = n.y;
  }
  var host = el('gcanvas');
  var cw = (host && host.clientWidth > 200) ? host.clientWidth : 960;
  var ch = (host && host.clientHeight > 200) ? host.clientHeight : 620;
  var pad = 95;
  var rawW = (maxX - minX) + 2 * pad;
  var rawH = (maxY - minY) + 2 * pad;
  /* Verhindert Riesen-Zoom bei 1-6 Knoten (Schrift bleibt bei ~11-13 px statt 40 px!) */
  var minW = Math.max(cw * 0.85, 760);
  var minH = Math.max(ch * 0.85, 500);
  var w = Math.max(rawW, minW);
  var h = Math.max(rawH, minH);
  var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
}
function graphFit() {
  G.vb = computeGraphViewBox(G.viewNodes);
}
function graphResetView() {
  graphFit();
  applyViewBox(el('gsvg'));
}
function graphRelayout() {
  G.pos = {};
  graphSim();
}
function graphZoom(fx, fy, factor) {
  if (!G.vb) return;
  var vb = G.vb;
  var mx = vb.x + fx * vb.w, my = vb.y + fy * vb.h;
  var nw = vb.w * factor, nh = vb.h * factor;
  if (nw < 60 || nw > 25000) return;
  vb.x = mx - (mx - vb.x) * factor;
  vb.y = my - (my - vb.y) * factor;
  vb.w = nw; vb.h = nh;
  applyViewBox(el('gsvg'));
}

function drawGraph(final) {
  var host = el('gcanvas');
  if (!host) return;
  var nodes = G.viewNodes, links = G.viewLinks;
  if (!nodes.length) {
    host.innerHTML = '<div class="hint" style="padding:30px">Keine Knoten mit den aktuellen Filtern — bitte Filter anpassen oder „Nur verbundene Knoten“ deaktivieren.</div>';
    return;
  }
  var i;
  var showAll = (G.lblMode === 'all') || (G.lblMode === 'auto' && nodes.length <= 65);
  var degMin = G.lblMode === 'hubs' ? 4 : (nodes.length > 140 ? 5 : (nodes.length > 75 ? 3 : 2));
  var parts = [];
  if (!G.vb || G._autoFit) { G.vb = computeGraphViewBox(nodes); G._autoFit = false; }

  parts.push('<svg id="gsvg" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet" viewBox="' + G.vb.x.toFixed(1) + ' ' + G.vb.y.toFixed(1) + ' ' + G.vb.w.toFixed(1) + ' ' + G.vb.h.toFixed(1) + '">');
  parts.push('<defs>' +
    '<marker id="garr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#94A3B8"/></marker>' +
    '<marker id="garrH" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#B45309"/></marker>' +
  '</defs>');

  /* Kanten */
  for (i = 0; i < links.length; i++) {
    var l = links[i];
    var hi = G.fset && G.fset[l.a] && G.fset[l.b];
    parts.push('<line class="gk' + (hi ? ' hi' : '') + '" data-a="' + l.a + '" data-b="' + l.b + '" x1="' + l.na.x.toFixed(1) + '" y1="' + l.na.y.toFixed(1) + '" x2="' + l.nb.x.toFixed(1) + '" y2="' + l.nb.y.toFixed(1) + '" marker-end="' + (hi ? 'url(#garrH)' : 'url(#garr)') + '"/>');
    if ((G.showEdgeLbl || hi) && l.st) {
      var mx = (l.na.x + l.nb.x) / 2, my = (l.na.y + l.nb.y) / 2;
      parts.push('<text class="gk-lbl" data-a="' + l.a + '" data-b="' + l.b + '" x="' + mx.toFixed(1) + '" y="' + (my - 3).toFixed(1) + '" text-anchor="middle">' + esc(shortLabel(l.st, 22)) + '</text>');
    }
  }

  /* Knoten (prägnant, mit Halo, Farb-Dot und Verbindungszahl — frei verschiebbar per Drag & Drop) */
  for (i = 0; i < nodes.length; i++) {
    var nd = nodes[i];
    var degVal = nd.vdeg != null ? nd.vdeg : nd.deg;
    var r = 9 + Math.min(11, Math.sqrt(degVal) * 2.5);
    var dim = G.fset && !G.fset[nd.id];
    var sel = G.focus === nd.id || !!(G.selHighlight && G.selHighlight[nd.id]);
    var col = stColor(nd.st), fl = stFill(nd.st);
    var showLbl = showAll || degVal >= degMin || sel || (G.fset && G.fset[nd.id]);
    var lbl = showLbl ? shortLabel(nd.name || '(ohne Name)', 28) : '';
    parts.push('<g class="gn' + (dim ? ' fdim' : '') + (sel ? ' fsel' : '') + '" data-oid="' + nd.id + '" transform="translate(' + nd.x.toFixed(1) + ',' + nd.y.toFixed(1) + ')" style="cursor:grab;user-select:none">');
    if (sel) parts.push('<circle r="' + (r + 7).toFixed(1) + '" fill="none" stroke="#B45309" stroke-width="2.5" stroke-dasharray="4 2"/>');
    parts.push('<circle class="nshape" r="' + r.toFixed(1) + '" fill="' + fl + '" stroke="' + col + '"/>');
    if (degVal >= 1) {
      parts.push('<text y="3.5" text-anchor="middle" font-size="9" font-weight="700" fill="#1F2937" style="pointer-events:none">' + degVal + '</text>');
    }
    if (lbl) {
      parts.push('<text class="nlbl" y="' + (-r - 5).toFixed(1) + '" text-anchor="middle">' + esc(lbl) + '</text>');
      if ((sel || (G.fset && G.fset[nd.id])) && nd.st) {
        parts.push('<text class="nst" y="' + (r + 12).toFixed(1) + '" text-anchor="middle">«' + esc(shortLabel(nd.st, 22)) + '»</text>');
      }
    }
    parts.push('<title>' + esc(nd.name + (nd.st ? '  «' + nd.st + '»' : '') + ' (' + degVal + ' Verbindungen) — Ziehen: Verschieben · Klick: Fokus · Doppelklick: Nachbarn einblenden / isolieren') + '</title>');
    parts.push('</g>');
  }
  parts.push('</svg>');
  host.innerHTML = parts.join('');

  if (!host.dataset.dblBound) {
    host.dataset.dblBound = '1';
    host.addEventListener('dblclick', function (e) {
      var g = findUp(e.target, 'gn');
      if (!g) return;
      var oid = g.getAttribute('data-oid');
      if (oid && Date.now() - _lastGExpandTs > 450) {
        graphExpandNeighbors(oid);
      }
    });
  }

  var svg = el('gsvg');
  if (!svg) return;
  svg.addEventListener('mousedown', graphPanStart);
  svg.addEventListener('wheel', graphWheel, false);
  svg.addEventListener('click', graphClick);
  if (final) renderGraphInfo();
}

var _pan = null, _panned = false, _dragNode = null;
var _lastGClick = { oid: '', ts: 0 }, _lastGExpandTs = 0;
function graphPanStart(e) {
  var svg = el('gsvg');
  if (!svg || !G.vb) return;
  var rect = svg.getBoundingClientRect();
  if (!rect.width) return;
  _panned = false;
  var kx = G.vb.w / rect.width, ky = G.vb.h / rect.height;
  var g = findUp(e.target, 'gn');
  if (g && G.viewNodes) {
    var oid = g.getAttribute('data-oid');
    var nd = null;
    for (var i = 0; i < G.viewNodes.length; i++) {
      if (String(G.viewNodes[i].id) === String(oid)) { nd = G.viewNodes[i]; break; }
    }
    if (nd) {
      e.preventDefault();
      var conLines = [], conLbls = [];
      var lines = svg.querySelectorAll('line.gk');
      for (var li = 0; li < lines.length; li++) {
        var ln = lines[li];
        var a = ln.getAttribute('data-a'), b = ln.getAttribute('data-b');
        if (a === String(oid) || b === String(oid)) conLines.push({ el: ln, isA: a === String(oid), isB: b === String(oid) });
      }
      var lbls = svg.querySelectorAll('text.gk-lbl');
      for (var ti = 0; ti < lbls.length; ti++) {
        var tl = lbls[ti];
        var la = tl.getAttribute('data-a'), lb = tl.getAttribute('data-b');
        if (la === String(oid) || lb === String(oid)) conLbls.push({ el: tl, a: la, b: lb });
      }
      g.style.cursor = 'grabbing';
      _dragNode = { g: g, nd: nd, oid: String(oid), sx: e.clientX, sy: e.clientY, ox: nd.x, oy: nd.y, kx: kx, ky: ky, lines: conLines, lbls: conLbls, lifted: false };
      window.addEventListener('mousemove', graphPanMove);
      window.addEventListener('mouseup', graphPanEnd);
      return;
    }
  }
  _pan = { sx: e.clientX, sy: e.clientY, vx: G.vb.x, vy: G.vb.y, kx: kx, ky: ky };
  window.addEventListener('mousemove', graphPanMove);
  window.addEventListener('mouseup', graphPanEnd);
}
function graphPanMove(e) {
  if (_dragNode) {
    var d = _dragNode;
    var dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      _panned = true;
      if (!d.lifted) {
        d.lifted = true;
        var sEl = el('gsvg');
        if (sEl && d.g.parentNode === sEl) sEl.appendChild(d.g);
      }
    }
    d.nd.x = d.ox + dx * d.kx;
    d.nd.y = d.oy + dy * d.ky;
    d.g.setAttribute('transform', 'translate(' + d.nd.x.toFixed(1) + ',' + d.nd.y.toFixed(1) + ')');
    var i;
    for (i = 0; i < d.lines.length; i++) {
      var item = d.lines[i];
      if (item.isA) { item.el.setAttribute('x1', d.nd.x.toFixed(1)); item.el.setAttribute('y1', d.nd.y.toFixed(1)); }
      if (item.isB) { item.el.setAttribute('x2', d.nd.x.toFixed(1)); item.el.setAttribute('y2', d.nd.y.toFixed(1)); }
    }
    if (d.lbls.length && G.viewNodes) {
      var byId = {};
      for (i = 0; i < G.viewNodes.length; i++) byId[String(G.viewNodes[i].id)] = G.viewNodes[i];
      for (i = 0; i < d.lbls.length; i++) {
        var lb = d.lbls[i], na = byId[lb.a], nb = byId[lb.b];
        if (na && nb) {
          lb.el.setAttribute('x', ((na.x + nb.x) / 2).toFixed(1));
          lb.el.setAttribute('y', (((na.y + nb.y) / 2) - 3).toFixed(1));
        }
      }
    }
    return;
  }
  if (!_pan || !G.vb) return;
  if (Math.abs(e.clientX - _pan.sx) + Math.abs(e.clientY - _pan.sy) > 5) _panned = true;
  G.vb.x = _pan.vx - (e.clientX - _pan.sx) * _pan.kx;
  G.vb.y = _pan.vy - (e.clientY - _pan.sy) * _pan.ky;
  applyViewBox(el('gsvg'));
}
function graphPanEnd() {
  if (_dragNode) {
    _dragNode.g.style.cursor = 'grab';
    if (_panned && _dragNode.nd) {
      G.pos[_dragNode.nd.id] = { x: _dragNode.nd.x, y: _dragNode.nd.y };
    }
    _dragNode = null;
  }
  _pan = null;
  window.removeEventListener('mousemove', graphPanMove);
  window.removeEventListener('mouseup', graphPanEnd);
}
function graphWheel(e) {
  e.preventDefault();
  var svg = el('gsvg');
  if (!svg || !G.vb) return;
  var rect = svg.getBoundingClientRect();
  if (!rect.width) return;
  var fx = (e.clientX - rect.left) / rect.width;
  var fy = (e.clientY - rect.top) / rect.height;
  graphZoom(fx, fy, e.deltaY < 0 ? 0.85 : 1.18);
}
function graphExpandNeighbors(oid) {
  oid = String(oid || '');
  if (!oid) return;
  _lastGExpandTs = Date.now();
  var i, center = null;
  var baseMap = {};
  for (i = 0; i < G.baseNodes.length; i++) {
    baseMap[String(G.baseNodes[i].id)] = G.baseNodes[i];
    if (String(G.baseNodes[i].id) === oid) center = G.baseNodes[i];
  }
  if (!center) return;
  var viewSet = {};
  for (i = 0; i < (G.viewNodes || []).length; i++) viewSet[String(G.viewNodes[i].id)] = true;

  /* Alle direkten Nachbarn aus dem Gesamtmodell (CONS/OBJS) ermitteln */
  var nbIds = {}, nbList = [];
  for (i = 0; i < CONS.length; i++) {
    var c = CONS[i];
    var ca = String(c.a), cb = String(c.b), other = null;
    if (ca === oid && cb !== oid) other = cb;
    else if (cb === oid && ca !== oid) other = ca;
    if (!other || nbIds[other]) continue;
    var ob = OBJS[other];
    if (!ob || ob.type === 'Boundary' || /^proxyconn?ector$/i.test(ob.st || '')) continue;
    nbIds[other] = true;
    nbList.push(ob);
  }
  if (!nbList.length) {
    toast('Knoten „' + (center.name || oid) + '“ hat keine weiteren Nachbarn im Modell.');
    return;
  }

  if (!G.pinned) G.pinned = {};
  G.pinned[oid] = true;
  var addedVisible = 0, addedBase = 0;
  var cx = center.x || 0, cy = center.y || 0;
  for (i = 0; i < nbList.length; i++) {
    var nbObj = nbList[i], nid = String(nbObj.id);
    G.pinned[nid] = true;
    if (!viewSet[nid]) addedVisible++;
    if (!baseMap[nid]) {
      var ang = (i / Math.max(1, nbList.length)) * Math.PI * 2;
      var rad = 115 + (i % 2) * 32;
      var nn = { id: nid, name: nbObj.name, st: nbObj.st, alias: nbObj.alias, pkg: nbObj.pkg, deg: 0, x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad, dx: 0, dy: 0 };
      G.baseNodes.push(nn);
      baseMap[nid] = nn;
      G.pos[nid] = { x: nn.x, y: nn.y };
      G.typeCount[nn.st] = (G.typeCount[nn.st] || 0) + 1;
      addedBase++;
    }
    G.f.types[nbObj.st] = true;
  }

  /* Fehlende Kanten zu neuen/sichtbaren Nachbarn in G.baseLinks & G.nbr aufnehmen */
  var linkKeys = {};
  for (i = 0; i < G.baseLinks.length; i++) {
    var bl = G.baseLinks[i];
    linkKeys[bl.a + '|' + bl.b + '|' + bl.st] = true;
  }
  for (i = 0; i < CONS.length; i++) {
    var cn = CONS[i], la = String(cn.a), lb = String(cn.b);
    if (!baseMap[la] || !baseMap[lb] || la === lb) continue;
    if (!(la === oid || lb === oid || nbIds[la] || nbIds[lb])) continue;
    var rst = cn.st || cn.type || 'Verbindung';
    var lk = la + '|' + lb + '|' + rst;
    if (linkKeys[lk]) continue;
    linkKeys[lk] = true;
    var nl = { a: la, b: lb, st: rst, na: baseMap[la], nb: baseMap[lb] };
    G.baseLinks.push(nl);
    baseMap[la].deg++; baseMap[lb].deg++;
    G.relTypes[rst] = (G.relTypes[rst] || 0) + 1;
    G.f.rels[rst] = true;
    if (!G.nbr[la]) G.nbr[la] = [];
    if (!G.nbr[lb]) G.nbr[lb] = [];
    G.nbr[la].push({ id: lb, st: rst, dir: 1 });
    G.nbr[lb].push({ id: la, st: rst, dir: -1 });
  }
  /* Auch bereits vorhandene ausgeblendete Beziehungstypen am Fokus einblenden */
  var curNb = G.nbr[oid] || [];
  for (i = 0; i < curNb.length; i++) G.f.rels[curNb[i].st] = true;

  G.focus = oid;
  var fs = {}; fs[oid] = true;
  for (i = 0; i < nbList.length; i++) fs[String(nbList[i].id)] = true;
  G.fset = fs;

  var sel = el('ghopsel');
  if (addedVisible > 0) {
    if (sel) sel.value = '0';
    G.f.hops = 0;
    G._isolatedFocus = null;
    var needMax = (G.viewNodes ? G.viewNodes.length : 0) + addedVisible;
    if (needMax > G.f.maxN) {
      G.f.maxN = Math.min(5000, needMax);
      var sl = el('gmax'), nm = el('gmaxnum');
      if (sl) { if (G.f.maxN > parseInt(sl.max, 10)) sl.max = String(G.f.maxN); sl.value = String(G.f.maxN); }
      if (nm) nm.value = String(G.f.maxN);
    }
    refreshGraphChips();
    G._autoFit = true;
    applyGraphFilters(true);
    var fdiv1 = el('gfocus'); if (fdiv1) fdiv1.textContent = 'Fokus: ' + center.name + ' (+' + addedVisible + ' Nachbarn)';
    var hops1 = el('ghops'); if (hops1) hops1.style.display = 'block';
    if (typeof toast === 'function') toast('✓ ' + addedVisible + ' Nachbar(n) von „' + esc(center.name) + '“ eingeblendet (' + nbList.length + ' direkt verbunden)');
  } else {
    /* Alle direkten Nachbarn bereits sichtbar -> 1-Hop-Nachbarschaft umschalten (isolieren / wieder alle zeigen) */
    var nextHops = (G.f.hops === 1 && G._isolatedFocus === oid) ? 0 : 1;
    if (sel) sel.value = String(nextHops);
    G.f.hops = nextHops;
    G._isolatedFocus = nextHops ? oid : null;
    G._autoFit = true;
    applyGraphFilters(true);
    var fdiv2 = el('gfocus'); if (fdiv2) fdiv2.textContent = 'Fokus: ' + center.name + (nextHops ? ' (Nachbarschaft isoliert)' : '');
    var hops2 = el('ghops'); if (hops2) hops2.style.display = 'block';
    if (typeof toast === 'function') toast(nextHops ? ('🎯 Nachbarschaft von „' + esc(center.name) + '“ isoliert (' + nbList.length + ' Nachbarn) — erneut doppelklicken zeigt wieder alle') : '✓ Alle Knoten wieder eingeblendet');
  }
}
function graphClick(e) {
  if (_panned) { _panned = false; return; }
  var g = findUp(e.target, 'gn');
  if (g) {
    var oid = g.getAttribute('data-oid');
    var now = Date.now();
    if (String(_lastGClick.oid) === String(oid) && (now - _lastGClick.ts) < 460) {
      _lastGClick = { oid: '', ts: 0 };
      graphExpandNeighbors(oid);
      return;
    }
    _lastGClick = { oid: String(oid), ts: now };
    graphFocus(oid);
  } else {
    _lastGClick = { oid: '', ts: 0 };
    G.focus = null; G.fset = null; G._isolatedFocus = null;
    var sel = el('ghopsel'); if (sel) sel.value = '0'; G.f.hops = 0;
    drawGraph(true);
    var fdiv = el('gfocus'); if (fdiv) fdiv.textContent = 'Klick: Details · Doppelklick: Nachbarn einblenden';
    var hops = el('ghops'); if (hops) hops.style.display = 'none';
  }
}
function graphFocus(oid) {
  var node = null, i;
  for (i = 0; i < G.baseNodes.length; i++) if (G.baseNodes[i].id === oid) { node = G.baseNodes[i]; break; }
  if (!node) return;
  G.focus = oid;
  var fs = {}; fs[oid] = true;
  var nb = G.nbr[oid] || [];
  for (i = 0; i < nb.length; i++) fs[nb[i].id] = true;
  G.fset = fs;
  drawGraph(true);
  var fdiv = el('gfocus');
  if (fdiv) fdiv.textContent = 'Fokus: ' + node.name;
  var hops = el('ghops');
  if (hops) hops.style.display = 'block';
}
function renderGraphInfo() {
  var box = el('ginfo');
  if (!box) return;
  if (!G.focus) { box.style.display = 'none'; return; }
  var node = null, i;
  for (i = 0; i < G.baseNodes.length; i++) if (G.baseNodes[i].id === G.focus) { node = G.baseNodes[i]; break; }
  if (!node) { box.style.display = 'none'; return; }
  var nb = G.nbr[G.focus] || [];
  var h = [];
  h.push('<div class="gi-head">' +
    '<span><span class="gi-dot" style="background:' + stColor(node.st) + '"></span><b>' + esc(node.name) + '</b> <code>' + esc(node.st) + '</code></span>' +
    '<span>' +
      '<button class="btn-sm pri" onclick="openElement(\'' + node.id + '\')">📋 Steckbrief</button> ' +
      '<button class="btn-sm" onclick="selToggleElement(\'' + node.id + '\')">' + (selHasEl(node.id) ? '✓ Gemerkt' : '📌 Merken') + '</button> ' +
      '<button class="btn-sm" onclick="openElement(\'' + node.id + '\', \'graph\')">🎯 Umfeld</button> ' +
      '<button class="btn-sm" onclick="pathSetEndpoint(\'start\',\'' + node.id + '\')" title="Als Start der Verbindungsanalyse setzen">🔗 Start</button> ' +
      '<button class="btn-sm" onclick="pathSetEndpoint(\'end\',\'' + node.id + '\')" title="Als Ziel der Verbindungsanalyse setzen">🔗 Ziel</button>' +
    '</span>' +
  '</div>');
  h.push('<div class="gi-meta">' + (node.alias ? 'Alias: <b>' + esc(node.alias) + '</b> · ' : '') + '📁 Paket: ' + esc(node.pkg || '—') + ' · Vernetzung in dieser Sicht: <b>' + nb.length + '</b> Beziehungen</div>');
  if (nb.length) {
    h.push('<div class="gi-nbs">');
    for (i = 0; i < nb.length && i < 45; i++) {
      var x = OBJS[nb[i].id];
      if (!x) continue;
      var arrow = nb[i].dir > 0 ? '→' : '←';
      h.push('<div class="gi-nb" onclick="graphFocus(\'' + nb[i].id + '\')">' +
        '<span class="dim">' + arrow + ' <code>' + esc(shortLabel(nb[i].st, 26)) + '</code></span> ' +
        '<b>' + esc(x.name) + '</b> <span class="dim">«' + esc(x.st) + '»</span>' +
      '</div>');
    }
    if (nb.length > 45) h.push('<div class="dim">… ' + (nb.length - 45) + ' weitere Verbindungen</div>');
    h.push('</div>');
  }
  box.innerHTML = h.join('');
  box.style.display = 'block';
}

/* ---------- Navigationshistorie (Zurück / Vor ohne Neuladen) ---------- */
var NAV_HIST = [];
var NAV_IDX = -1;
var NAV_SUPPRESS = false;
var SICHTEN_SUB = 'diags';

function navKeyOf(entry) {
  try { return entry.kind + ':' + JSON.stringify(entry.args || []); } catch (e) { return entry.kind; }
}
function navPush(entry) {
  if (NAV_SUPPRESS || !entry) return;
  if (NAV_IDX >= 0 && NAV_HIST[NAV_IDX] && navKeyOf(NAV_HIST[NAV_IDX]) === navKeyOf(entry)) return;
  if (NAV_IDX < NAV_HIST.length - 1) NAV_HIST = NAV_HIST.slice(0, NAV_IDX + 1);
  NAV_HIST.push(entry);
  if (NAV_HIST.length > 40) NAV_HIST.shift();
  NAV_IDX = NAV_HIST.length - 1;
  navUpdateButtons();
  try {
    if (window.history && history.pushState) history.pushState({ eamNavIdx: NAV_IDX }, '');
  } catch (e) { }
}
function navUpdateButtons() {
  var bBack = el('nav-back-btn'), bFwd = el('nav-fwd-btn');
  if (bBack) {
    bBack.disabled = NAV_IDX <= 0;
    bBack.title = (NAV_IDX > 0 && NAV_HIST[NAV_IDX - 1])
      ? ('Zurück zu: ' + NAV_HIST[NAV_IDX - 1].label + ' (Alt + ←)')
      : 'Zurück zur vorherigen Ansicht (Alt + ←)';
  }
  if (bFwd) {
    bFwd.disabled = NAV_IDX < 0 || NAV_IDX >= NAV_HIST.length - 1;
    bFwd.title = (NAV_IDX >= 0 && NAV_IDX < NAV_HIST.length - 1 && NAV_HIST[NAV_IDX + 1])
      ? ('Vorwärts zu: ' + NAV_HIST[NAV_IDX + 1].label + ' (Alt + →)')
      : 'Vorwärts (Alt + →)';
  }
}
function navReplay(entry) {
  if (!entry) return;
  NAV_SUPPRESS = true;
  try {
    var a = entry.args || [];
    if (entry.kind === 'view') showView(a[0], a[1]);
    else if (entry.kind === 'sichten') { showView('sichten'); switchSichtenSubtab(a[0] || 'diags', true); }
    else if (entry.kind === 'pkg') openPackage(a[0]);
    else if (entry.kind === 'vp') openVP(a[0], a[1]);
    else if (entry.kind === 'diag') openDiagramView(a[0], a[1]);
    else if (entry.kind === 'bpmn') openBpmnView(a[0]);
    else if (entry.kind === 'elem') openElement(a[0], a[1], a[2]);
    else if (entry.kind === 'aq') runAnalysisQuestion(a[0]);
    else if (entry.kind === 'selgraph') openSelectionInGraph(a[0]);
    else if (entry.kind === 'graph') openGlobalGraph();
    else if (entry.kind === 'search') {
      if (el('globalsearch') && a[0] && a[0].length) {
        el('globalsearch').value = a[0][0] || '';
        SEARCH_EXTRA = a[0].slice(1);
        SEARCH_MODE = a[1] || 'or';
        renderGlobalSearchExtra();
        openSearchResultsView();
      } else { showView('explorer'); }
    }
  } finally {
    NAV_SUPPRESS = false;
    navUpdateButtons();
  }
}
function navBack() {
  if (NAV_IDX <= 0) return;
  NAV_IDX--;
  navReplay(NAV_HIST[NAV_IDX]);
}
function navForward() {
  if (NAV_IDX < 0 || NAV_IDX >= NAV_HIST.length - 1) return;
  NAV_IDX++;
  navReplay(NAV_HIST[NAV_IDX]);
}
if (!window._eamNavBound) {
  window._eamNavBound = true;
  window.addEventListener('keydown', function (ev) {
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); navBack(); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); navForward(); }
    }
  });
  window.addEventListener('popstate', function (ev) {
    if (ev.state && typeof ev.state.eamNavIdx === 'number' && NAV_HIST[ev.state.eamNavIdx]) {
      NAV_IDX = ev.state.eamNavIdx;
      navReplay(NAV_HIST[NAV_IDX]);
    }
  });
}

/* ---------- Vereinter Sichten-Tab: Unter-Reiter umschalten ---------- */
function switchSichtenSubtab(sub, silentNav) {
  sub = (sub === 'virtual' || sub === 'grid') ? 'virtual' : (sub === 'bpmn' ? 'bpmn' : 'diags');
  SICHTEN_SUB = sub;
  if (sub === 'bpmn') {
    var btabs = ['diags', 'virtual', 'bpmn'];
    for (var bi = 0; bi < btabs.length; bi++) {
      var bEl = el('stab-' + btabs[bi]);
      if (bEl) bEl.className = 'stab' + (btabs[bi] === 'bpmn' ? ' on' : '');
    }
    openBpmnView();
    return;
  }
  var pDiags = el('view-diags'), pGrid = el('grid'), pBpmn = el('view-bpmn-inline');
  if (pDiags) pDiags.style.display = (sub === 'diags') ? 'block' : 'none';
  if (pGrid) pGrid.style.display = (sub === 'virtual') ? 'block' : 'none';
  if (pBpmn) pBpmn.style.display = 'none';
  var tabs = ['diags', 'virtual', 'bpmn'];
  for (var i = 0; i < tabs.length; i++) {
    var sb = el('stab-' + tabs[i]);
    if (sb) sb.className = 'stab' + (tabs[i] === sub ? ' on' : '');
  }
  if (!silentNav) {
    navPush({ kind: 'sichten', args: [sub], label: sub === 'virtual' ? 'Virtuelle Sichten' : 'Modell-Sichten' });
  }
}

/* ---------- Hauptansicht wechseln ---------- */
function showView(v, activeTabOverride) {
  /* Rückwärtskompatibilität: 'diags' und 'grid' öffnen den vereinten Tab 'sichten' */
  var targetSub = null;
  if (v === 'diags') { v = 'sichten'; targetSub = 'diags'; }
  else if (v === 'grid') { v = 'sichten'; targetSub = 'virtual'; }
  else if (v === 'sichten' && !targetSub) { targetSub = SICHTEN_SUB || (DIAGS.length ? 'diags' : 'virtual'); }

  CURVIEW = v;
  if (v === 'vp' && el('pkgmain')) {
    var oldG = el('pkgmain').querySelector('#vp-graph');
    if (oldG) { oldG.innerHTML = ''; oldG.removeAttribute('id'); }
    var oldL = el('pkgmain').querySelector('#vp-list');
    if (oldL) { oldL.removeAttribute('id'); }
  }
  var views = {
    explorer: el('view-explorer'),
    sichten: el('view-sichten'),
    path: el('view-path'),
    vp: el('vp'),
    edit: el('view-edit')
  };
  for (var k in views) {
    if (views.hasOwnProperty(k) && views[k]) {
      views[k].style.display = (k === v) ? 'block' : 'none';
    }
  }
  var tabKey = activeTabOverride || (v === 'vp' ? '' : v);
  if (tabKey === 'diags' || tabKey === 'grid') tabKey = 'sichten';
  var tabs = ['explorer', 'sichten', 'graphhub', 'path', 'edit'];
  for (var i = 0; i < tabs.length; i++) {
    var tb = el('tab-' + tabs[i]);
    if (tb) tb.className = 'mtab' + (tabs[i] === tabKey ? ' on' : '');
  }
  if (v === 'sichten' && targetSub) {
    switchSichtenSubtab(targetSub, true);
  }
  if (v !== 'vp') {
    var labels = { explorer: 'Erkunden', sichten: (targetSub === 'virtual' ? 'Virtuelle Sichten' : 'Sichten'), path: 'Abhängigkeiten', edit: 'Bearbeiten' };
    navPush({ kind: (v === 'sichten' ? 'sichten' : 'view'), args: (v === 'sichten' ? [targetSub] : [v]), label: labels[v] || v });
  }
  if (v === 'path' && typeof pathOnTabVisible === 'function') { try { pathOnTabVisible(); } catch (e0) { } }
  if (v === 'edit' && window.EDIT && EDIT.hubRender) { try { EDIT.hubRender(); } catch (e) { } }
  updatePrintMeta();
}

/* ---------- Zusammenführungs-Kriterien: Bedienung ---------- */
function setSemMode(on) {
  SEM_MODE = !!on;
  var w = document.querySelector('.semwrap');
  /* Kriterien nur optisch sperren, Startbildschirm bleibt stehen */
  if (w) w.className = SEM_MODE ? 'semwrap' : 'semwrap off';
  updateSemNote();
  if (MULTI_MODE && MODEL_FILES.length > 1) rebuildMergeCands();
}

/* Einzelnes Kriterium ein-/ausschalten */
function setMatchPrinciple(which, on) {
  if (which === 'guid') MATCH_PRINCIPLE.guid = !!on;
  else if (which === 'name') MATCH_PRINCIPLE.name = !!on;
  else if (which === 'alias') MATCH_PRINCIPLE.alias = !!on;
  SEM_MODE = true;
  var chk = el('semchk');
  if (chk) chk.checked = true;
  var w = document.querySelector('.semwrap');
  if (w) w.className = 'semwrap';
  updateSemNote();
  if (MULTI_MODE && MODEL_FILES.length > 1) rebuildMergeCands();
}

function updateSemNote() {
  var n = el('semnote');
  if (!n) return;
  if (!SEM_MODE) {
    n.className = 'semnote';
    n.innerHTML = 'Die Architekturen werden nur <b>gegenübergestellt</b>: keine Elemente werden zusammengelegt, auch nicht bei identischem Namen. Verbindungen über die Architekturgrenze bleiben dadurch unsichtbar.';
    return;
  }
  var P = MATCH_PRINCIPLE;
  var aktiv = [];
  if (P.guid) aktiv.push('GUID');
  if (P.name) aktiv.push('Name');
  if (P.alias) aktiv.push('Alias');
  if (!aktiv.length) {
    n.className = 'semnote';
    n.innerHTML = 'Kein Kriterium aktiv — es wird nichts zusammengelegt.';
    return;
  }
  /* Warnung: GUID ist empfohlen, alle anderen gelten als experimentell */
  var exp = [];
  if (P.name) exp.push('Name');
  if (P.alias) exp.push('Alias');
  var warn = '';
  if (exp.length) {
    n.className = 'semnote warn';
    warn = ' ⚠ <b>Achtung:</b> Die Kriterien ' + esc(exp.join(' und ')) + ' gelten als <b>experimentell</b>. '
      + 'Je mehr Kriterien aktiv sind, desto <b>instabiler</b> wird die Anwendung und desto höher ist die Wahrscheinlichkeit, dass sie <b>abstürzt</b>.';
  } else {
    n.className = 'semnote';
    warn = ' <span class="ok">✅ Das ist die empfohlene und stabilste Einstellung.</span>';
  }
  n.innerHTML = 'Aktiv: <b>' + esc(aktiv.join(' und ')) + '</b>. Elemente werden zusammengelegt, wenn sie in einem der aktivierten Merkmale übereinstimmen.' + warn;
}

/* Vorschläge mit den aktuellen Kriterien neu bestimmen (ohne etwas zusammenzulegen) */
function rebuildMergeCands() {
  if (!MULTI_MODE) return;
  /* Nur neu rechnen, wenn noch Elemente mit Modell-Präfix vorhanden sind.
     Nach einer abgeschlossenen Fusion sind die Elemente in den Trägerknoten
     übergegangen und es gibt nichts mehr zu erkennen. */
  var nochOffen = false, k;
  for (k in OBJS) {
    if (!OBJS.hasOwnProperty(k)) continue;
    if (Number(OBJS[k].m) > 1) { nochOffen = true; break; }
  }
  if (!nochOffen) {
    renderMergeBar();
    return;
  }
  MERGE_CANDS = [];
  for (var n = 2; n <= MODEL_N; n++) {
    finalizeMerge(n);
  }
  renderMergeBar();
}

/* ---------- Upload-Verdrahtung ---------- */
/* Dateiauswahl starten. multi=true erzwingt das Verschmelzen mehrerer Dateien. */
function pickFiles(multi) {
  var input = el('file');
  if (!input) return;
  window.__pickMode = !!multi;
  if (multi && !MULTI_MODE) toggleMultiMode(true);
  input.click();
}

/* Fortschritt/Hinweis im Upload-Bereich anzeigen (wird nach dem Laden ausgeblendet) */
function showUpHint(html) {
  var h = el('uphint');
  if (!h) return;
  h.style.display = 'block';
  h.innerHTML = html;
}
/* Lade-Overlay (synchrones Parsen großer QEA-Dateien -> sichtbare Rückmeldung) */
function showLoadOverlay(txt) {
  var ov = el('loadovl');
  if (!ov) return;
  var t = el('loadovltxt');
  if (t && txt) t.textContent = txt;
  ov.removeAttribute('hidden');
}
function hideLoadOverlay() {
  var ov = el('loadovl');
  if (ov) ov.setAttribute('hidden', '');
}
function wireUpload() {
  var zone = el('dropzone'), input = el('file');
  if (!zone || !input) return;
  zone.onclick = function (e) {
    /* Klicks auf die beiden Schaltflächen haben eigene Handler */
    if (e && e.target && e.target.closest && e.target.closest('.upbtn')) return;
    if (e && e.target && e.target.closest && e.target.closest('.up-hint')) return;
    /* Kriterien-Häkchen & Warnhinweis: NICHT den Dateidialog öffnen (Bubbling-Bug) */
    if (e && e.target && e.target.closest && e.target.closest('.semwrap')) return;
    pickFiles(false);
  };
  input.onchange = function () {
    var f = null;
    try { f = window.__pickMode; } catch (e) { f = null; }
    if (input.files && input.files.length) handleFiles(input.files, f);
    window.__pickMode = null;
  };
  /* Dateien der Reihe nach einlesen (Mehrfach-Modus: nacheinander verschmelzen)
     forceMulti: true  = mehrere Dateien verschmelzen erzwingen (Schaltfläche)
                 false = genau eine Datei laden/ersetzen
                 null  = automatisch (mehrere Dateien => verschmelzen) */
  function handleFiles(files, forceMulti) {
    if (!files || !files.length) return;
    var arr = [], i;
    for (i = 0; i < files.length; i++) arr.push(files[i]);
    var multi = (forceMulti === true) ? true : (forceMulti === false ? false : (arr.length > 1));
    if (multi && !MULTI_MODE) { toggleMultiMode(true); }
    if (multi) { showUpHint('Verschmelze ' + arr.length + ' Architekturdatei(en) zu einer Landkarte …'); }
    var idx = 0;
    (function next() {
      if (idx >= arr.length) { input.value = ''; window.__pickMode = null; return; }
      var f = arr[idx++];
      var rd = new FileReader();
      rd.onload = function () {
        /* Einzelmodus nur, wenn der Nutzer genau eine Datei ohne Mehrfach-Modus lädt:
           dann ersetzt die Datei das Modell wie bisher. */
        SINGLE = !multi;
        /* Lade-Overlay ANZEIGEN und erst rendern lassen, BEVOR das synchrone Parsen
           losläuft — sonst friert der Bildschirm ohne Rückmeldung ein (v. a. Handy:
           große QEA-Dateien brauchen dort deutlich länger). */
        showLoadOverlay('🔃 ' + esc(f.name) + ' wird eingelesen … bitte warten');
        setTimeout(function () {
          try {
            loadQea(rd.result, f.name);
          } catch (e) {
            hideLoadOverlay();
            toast('⚠ Fehler beim Lesen von ' + esc(f.name) + ': ' + e.message);
            return;
          }
          hideLoadOverlay();
          if (multi) showUpHint('Verschmelze … ' + idx + '/' + arr.length + ' (' + esc(f.name) + ')');
          setTimeout(next, 60);
        }, 80);
      };
      rd.readAsArrayBuffer(f);
    })();
  }
  zone.addEventListener('dragenter', function (e) { e.preventDefault(); zone.className = 'drop over'; });
  zone.addEventListener('dragover', function (e) { e.preventDefault(); zone.className = 'drop over'; });
  zone.addEventListener('dragleave', function (e) { e.preventDefault(); zone.className = 'drop'; });
  zone.addEventListener('drop', function (e) {
    e.preventDefault(); zone.className = 'drop';
    if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files, null);
  });
  document.addEventListener('click', function (e) {
    var d = el('gsres');
    if (d && d.style.display === 'block' && !findUp(e.target, 'mbsearch')) d.style.display = 'none';
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wireUpload);
} else { wireUpload(); }
