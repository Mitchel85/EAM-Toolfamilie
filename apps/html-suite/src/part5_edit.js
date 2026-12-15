/* ============================================================================
   EAM AI Suite (Edit-Edition) — Teil 5: BEARBEITEN + SPEICHERN
   ----------------------------------------------------------------------------
   Vorgemerkte Änderungen werden beim Speichern mit einer eingebetteten
   SQLite-Engine (sql.js, MIT-Lizenz, https://github.com/sql-js/sql.js) in eine
   NEUE .qea-Datei geschrieben. Die Originaldatei bleibt unverändert.

   EA-Konventionen (an Musterarchitektur_MASC.qea verifiziert):
   - Notizen: nicht-ASCII als &#NNN;-Entities, Zeilenumbrüche als CRLF
   - Namen/Alias/Stereotype/Tag-Werte: roher UTF-8-Text
   - Datum: 'YYYY-MM-DD HH:MM:SS' (TEXT)
   - IDs: je Tabelle eigene AUTOINCREMENT-Sequenz -> beim Einfügen weglassen
   - Pakete doppelt (t_package + t_object), Verknüpfung über ea_guid
   - Stereotype zusätzlich in t_xref ('@STEREO;Name=...;FQName=...;')
   ============================================================================ */

var EDIT = (function () {
  var changes = [];
  var changeId = 0;
  var srcBytes = null;
  var srcName = '';
  var srcN = 1;              /* Dateinummer (Mehrfach-Modus) */
  var dbRef = null;          /* SQLite-Handle der geladenen Datei (für den Schreibpfad) */
  var srcCount = 0;          /* Anzahl geladener Dateien (Mehrfach-Modus) */
  var srcArr = [];           /* je Datei: {bytes, name, n} */
  var sqlPromise = null;
  var formHandler = null;
  var _connSrcOid = null;
  var _connEndOid = null;
  var toastTimer = null;
  var _undoStack = [];

  function syncUndoBtn() {
    var b = el('undobtn');
    if (b) b.style.display = _undoStack.length ? 'inline-block' : 'none';
  }
  function pushSnapshot(bytes, label) {
    if (!bytes) return;
    try {
      var copy = (bytes instanceof Uint8Array) ? bytes.slice() : new Uint8Array(bytes.slice ? bytes.slice(0) : bytes);
      if (!copy.byteLength) return;
      _undoStack.push({ bytes: copy, name: label || srcName || MODELLNAME || 'Architektur' });
      if (_undoStack.length > 10) _undoStack.shift();
      syncUndoBtn();
    } catch (e) { }
  }
  function prevBytes() {
    return _undoStack.length ? _undoStack[_undoStack.length - 1].bytes : null;
  }
  function canUndo() { return _undoStack.length > 0; }
  function undoLive() {
    if (!_undoStack.length) { toast('Kein vorheriger Stand zum Zurücksetzen.'); return; }
    var snap = _undoStack.pop();
    syncUndoBtn();
    loadQea(snap.bytes.slice().buffer, snap.name, true);
    toast('↩️ Auf vorherigen Stand zurückgesetzt.');
  }

  /* ================= kleine Helfer ================= */
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function nowStamp() {
    var d = new Date();
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
  }
  function fileStamp() {
    var d = new Date();
    return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes());
  }
  function newGuid() {
    var hex = '0123456789ABCDEF';
    var rnd = new Uint8Array(16), i;
    if (window.crypto && window.crypto.getRandomValues) { window.crypto.getRandomValues(rnd); }
    else { for (i = 0; i < 16; i++) rnd[i] = Math.floor(Math.random() * 256); }
    function by(x) { return hex.charAt(x >> 4) + hex.charAt(x & 15); }
    return '{' + by(rnd[0]) + by(rnd[1]) + by(rnd[2]) + by(rnd[3]) + '-' + by(rnd[4]) + by(rnd[5]) + '-' + by(rnd[6]) + by(rnd[7]) + '-' + by(rnd[8]) + by(rnd[9]) + '-' + by(rnd[10]) + by(rnd[11]) + by(rnd[12]) + by(rnd[13]) + by(rnd[14]) + by(rnd[15]) + '}';
  }
  function s0(v) { return v == null ? '' : String(v); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function keys(o) { var n = 0, k; for (k in o) if (has(o, k)) n++; return n; }

  /* Notiz-Kodierung: EA-Konvention (Entities + CRLF) */
  function encNote(s) {
    s = s0(s).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var out = '', i, ch, code;
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i); code = s.charCodeAt(i);
      if (ch === '\n') out += '\r\n';
      else if (code === 9) out += '\t';
      else if (code < 32) out += ' ';
      else if (code > 126) out += '&#' + code + ';';
      else out += ch;
    }
    return out;
  }
  function decNote(s) {
    s = s0(s);
    s = s.replace(/&#(\d+);/g, function (m, n) { var c = parseInt(n, 10); return c ? String.fromCharCode(c) : m; });
    s = s.replace(/&#[xX]([0-9a-fA-F]+);/g, function (m, n) { var c = parseInt(n, 16); return c ? String.fromCharCode(c) : m; });
    s = s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  /* ================= Rohdatenzugriff über den bestehenden Parser ================= */
  function rowsOf(table, db) { db = db || MODEL_DB; try { return (db && db.rows) ? db.rows(table) : []; } catch (e) { return []; } }
  function findRow(table, keyCol, keyVal, db) {
    var rows = rowsOf(table, db), i, v;
    for (i = 0; i < rows.length; i++) {
      v = qcol(rows[i], keyCol);
      if (v != null && String(v) === String(keyVal)) return rows[i];
    }
    return null;
  }
  function rv(row, col) { return row ? qcol(row, col) : null; }
  function pkgIdForObject(oid) {
    oid = String(oid);
    var o = OBJS[oid];
    if (o && o.pkgId != null) return o.pkgId;   /* bereits globaler Paket-Schlüssel */
    var g = groupOf(oid);
    var r = findRow('t_object', 'Object_ID', g.l, g.db);
    if (!r) return null;
    var gn = s0(rv(r, 'ea_guid'));
    if (!gn) return null;
    var p = findRow('t_package', 'ea_guid', gn, g.db);
    if (!p) return null;
    var lok = rv(p, 'Package_ID');
    return (g.n > 1) ? ('m' + g.n + '_p' + lok) : String(lok);
  }

  /* ================= Mehrfach-Modus: Kennung <-> Datei / lokale ID =================
     groupOf(x):          {db, k, n, g, l} — Datei, Dateinummer, globale und lokale Kennung
     Modell 1: unveränderte Original-Kennungen (z. B. "123").
     Modell 2+: eigene Kennungen m2_o101 (Element), m2_p7 (Paket),
                m2_d5 (Sicht), m2_c33 (Beziehung). */
  function groupOf(x) {
    x = String(x);
    if (!MULTI_MODE) return { db: MODEL_DB, k: x, n: 1, g: x, l: x };
    var p = parseG(x);
    if (p) return { db: MODEL_DBS[p.n] || MODEL_DB, k: x, n: p.n, g: x, l: String(p.l) };
    return { db: MODEL_DBS[1] || MODEL_DB, k: x, n: 1, g: x, l: x };
  }
  function normalizeToLocal(x) {
    if (!MULTI_MODE) return String(x);
    return groupOf(x).l;
  }
  /* groupOf muss auch aus part4 (Verbindungsanalyse) erreichbar sein */
  window.groupOf = groupOf;
  window.normalizeToLocal = normalizeToLocal;
  /* Ausgabe-Zuordnung nach dem Verschmelzen neu aufbauen */
  function rebase() { }

  /* Gruppen-Schlüssel des Gegenübers einer Beziehung (Mehrfach-Modus) */
  function gOfEnd(g, raw) {
    var srcIsA = (String(g.g) === String(decAny(raw, 'Start_Object_ID')));
    var other = Number(rv(raw, srcIsA ? 'End_Object_ID' : 'Start_Object_ID'));
    if (!MULTI_MODE) return String(other);
    return (g.n > 1) ? ('m' + g.n + '_o' + other) : String(other);
  }
  function decAny(raw, col) {
    var pid = groupOf(String(rv(raw, col)));
    return pid.l;
  }

  /* ================= ausstehende Vormerkung zu Objekt finden ================= */
  function findPending(kind, key) {
    for (var i = 0; i < changes.length; i++) if (changes[i].kind === kind && changes[i].key === key) return changes[i];
    return null;
  }

  /* ================= Änderung einreihen ================= */
  function q(ch) {
    var i;
    if (ch.key) {
      for (i = 0; i < changes.length; i++) {
        if (changes[i].kind === ch.kind && changes[i].key === ch.key) { changes.splice(i, 1); break; }
      }
    }
    ch.cid = ++changeId;
    changes.push(ch);
    renderDrawer(); updateBadge();
    toast(ch.label + ' — vorgemerkt');
  }
  function removeChange(cid) {
    for (var i = 0; i < changes.length; i++) if (changes[i].cid === cid) { changes.splice(i, 1); break; }
    renderDrawer(); updateBadge();
  }
  function clearAll(silent) {
    changes = [];
    renderDrawer(); updateBadge();
    if (!silent) toast('Alle Vormerkungen verworfen.');
  }
  function clearAllConfirm() {
    if (!changes.length) { toast('Keine Vormerkungen vorhanden.'); return; }
    openModal('🗑 Alle Änderungen verwerfen',
      '<div class="eform"><p style="font-size:13px">Alle <b>' + changes.length + '</b> vorgemerkten Änderungen verwerfen? Die geladene Datei selbst ist davon nicht betroffen — nur die Vormerkliste wird geleert.</p></div>',
      '<button class="btn-sm" onclick="EDIT.modalClose()">Abbrechen</button><button class="btn-sm danger" onclick="EDIT._clearConfirmOk()">Alle verwerfen</button>');
  }
  function _clearConfirmOk() { modalClose(); clearAll(false); }

  /* ================= UI: Badge / Drawer / Toasts ================= */
  function updateBadge() {
    var n = changes.length;
    var c = el('editcnt'); if (c) c.textContent = n;
    var b = el('editbtn'); if (b) b.className = n ? 'btn-sm amber hot' : 'btn-sm amber';
    if (el('eh-stat')) { try { hubRender(); } catch (e) { } }
  }
  var ICONS = { 'el.set': '📦', 'pkg.set': '📁', 'pkg.create': '📁', 'diag.set': '🖼️', 'conn.set': '🔗', 'tag.set': '🏷️', 'tag.add': '🏷️', 'tag.del': '🏷️', 'el.create': '➕', 'conn.create': '➕', 'el.del': '🗑️', 'conn.del': '🗑️' };
  function renderDrawer() {
    var d = el('editdrawer');
    if (!d) return;
    var h = [];
    h.push('<div class="edr-head"><b>✏️ Änderungen an der Architektur (' + changes.length + ')</b><button onclick="EDIT.closePanel()" title="Schließen">✕</button></div>');
    h.push('<div class="edr-hint">Gespeichert wird erst über <b>„Als neue .qea speichern“</b> — in eine <b>neue Datei</b>. Die Originaldatei bleibt unverändert. Für den ersten Test: Ergebnis in einer <b>Kopie</b> im Modellierungswerkzeug prüfen.</div>');
    if (!changes.length) {
      h.push('<div class="edr-empty">Noch keine Änderungen vorgemerkt.<br><span class="dim">Nutzen Sie die ✏️-Buttons an Elementen, Paketen, Sichten und Beziehungen.</span></div>');
    } else {
      h.push('<div class="edr-list">');
      for (var i = 0; i < changes.length; i++) {
        var c = changes[i];
        h.push('<div class="edr-item"><span class="edr-ic">' + (ICONS[c.kind] || '•') + '</span><div class="edr-txt"><b>' + esc(c.label || c.kind) + '</b>' +
          (c.sub ? '<div class="edr-sub">' + esc(c.sub) + '</div>' : '') +
          '</div><button class="edr-del" onclick="EDIT.removeChange(' + c.cid + ')" title="Vormerkung entfernen">✕</button></div>');
      }
      h.push('</div>');
    }
    h.push('<div class="edr-foot">' +
      '<button id="edr-save" class="btn-sm pri" onclick="EDIT.save()"' + (changes.length ? '' : ' disabled') + '>💾 Als neue .qea speichern</button>' +
      '<button class="btn-sm" onclick="EDIT.exportCSV()">⤓ Protokoll (CSV)</button>' +
      '<button class="btn-sm amber" onclick="EDIT.clearAllConfirm()"' + (changes.length ? '' : ' disabled') + '>🗑 Verwerfen</button>' +
      '</div>');
    d.innerHTML = h.join('');
  }
  function openPanel() { var d = el('editdrawer'); if (!d) return; renderDrawer(); d.removeAttribute('hidden'); }
  function closePanel() { var d = el('editdrawer'); if (d) d.setAttribute('hidden', ''); }
  function toast(msg) {
    var t = el('edittoast');
    if (!t) return;
    t.textContent = msg;
    t.removeAttribute('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.setAttribute('hidden', ''); }, 2600);
  }

  /* ================= UI: Modal ================= */
  function escKey(e) { if (e.keyCode === 27) modalClose(); }
  function openModal(title, bodyHtml, footHtml) {
    var m = el('editmodal');
    if (!m) return;
    m.innerHTML = '<div class="em-back" onclick="EDIT.modalClose()"></div><div class="em-box">' +
      '<div class="em-head"><b>' + title + '</b><button onclick="EDIT.modalClose()" title="Schließen (Esc)">✕</button></div>' +
      '<div class="em-body">' + bodyHtml + '</div>' +
      '<div class="em-foot">' + (footHtml || '<button class="btn-sm" onclick="EDIT.modalClose()">Schließen</button>') + '</div>' +
      '</div>';
    m.removeAttribute('hidden');
    document.addEventListener('keydown', escKey);
  }
  function modalClose() {
    var m = el('editmodal');
    if (m) { m.setAttribute('hidden', ''); m.innerHTML = ''; }
    formHandler = null;
    document.removeEventListener('keydown', escKey);
  }
  function formOk() { if (formHandler) formHandler(); }
  function okFooter(label, cls) {
    return '<button class="btn-sm" onclick="EDIT.modalClose()">Abbrechen</button><button class="btn-sm ' + (cls || 'pri') + '" onclick="EDIT.formOk()">' + (label || 'Vormerken') + '</button>';
  }
  function fld(label, id, val, hint) {
    return '<label for="' + id + '">' + label + '</label><input type="text" id="' + id + '" value="' + esc(s0(val)) + '">' + (hint ? '<div class="dim">' + hint + '</div>' : '');
  }
  function fldTA(label, id, val) {
    return '<label for="' + id + '">' + label + '</label><textarea id="' + id + '">' + esc(s0(val)) + '</textarea>';
  }
  function gv(id) { var e = el(id); return e ? e.value : ''; }
  function sel(id, options, cur) {
    var h = '<select id="' + id + '">', i;
    for (i = 0; i < options.length; i++) {
      h += '<option value="' + esc(options[i]) + '"' + (options[i] === cur ? ' selected' : '') + '>' + esc(options[i]) + '</option>';
    }
    return h + '</select>';
  }
  function diffLine(lbl, oldV, newV) {
    if (oldV === newV) return '';
    return lbl + ': „' + shortLabel(s0(oldV).replace(/\n/g, ' '), 70) + '“ → „' + shortLabel(s0(newV).replace(/\n/g, ' '), 70) + '“';
  }
  function objectTypeList() {
    var counts = {}, rows = rowsOf('t_object'), i, t;
    for (i = 0; i < rows.length; i++) { t = s0(qcol(rows[i], 'Object_Type')) || 'Class'; counts[t] = (counts[t] || 0) + 1; }
    var arr = [];
    for (var k in counts) if (has(counts, k) && k !== 'Package' && k !== 'Text') arr.push([k, counts[k]]);
    arr.sort(function (a, b) { return b[1] - a[1]; });
    var out = [];
    for (i = 0; i < arr.length && i < 24; i++) out.push(arr[i][0]);
    if (out.indexOf('Class') < 0) out.unshift('Class');
    return out;
  }
  var COMMON_CONNTYPES = ['Dependency', 'Realisation', 'Generalization', 'Association', 'Aggregation', 'Composition', 'InformationFlow', 'ControlFlow', 'ObjectFlow', 'StateFlow', 'Abstraction', 'Usage', 'Connector', 'NoteLink', 'Package'];
  function connTypeList() {
    var counts = {}, i, t, arr = [];
    for (i = 0; i < CONS.length; i++) { t = CONS[i].type || ''; if (t) counts[t] = (counts[t] || 0) + 1; }
    for (var k in counts) if (has(counts, k)) arr.push([k, counts[k]]);
    arr.sort(function (a, b) { return b[1] - a[1]; });
    var out = [];
    for (i = 0; i < arr.length; i++) out.push(arr[i][0]);
    for (i = 0; i < COMMON_CONNTYPES.length; i++) if (out.indexOf(COMMON_CONNTYPES[i]) < 0) out.push(COMMON_CONNTYPES[i]);
    return out;
  }
  var DIRECTIONS = ['Source -> Destination', 'Destination -> Source', 'Unspecified'];

  /* ================= Editor: Element ================= */
  function elEdit(oid) {
    oid = String(oid);
    var o = OBJS[oid];
    if (!o) return;
    var pend = findPending('el.set', 'el:' + oid);
    var g0 = groupOf(oid);
    var raw = findRow('t_object', 'Object_ID', g0.l, g0.db);
    if (!raw) { toast('Elementzeile nicht gefunden.'); return; }
    var curName = s0(rv(raw, 'Name')), curSt = s0(rv(raw, 'Stereotype')), curAlias = s0(rv(raw, 'Alias'));
    var curStatus = s0(rv(raw, 'Status')), curNote = decNote(rv(raw, 'Note'));
    if (pend) {
      if (has(pend.fields, 'Name')) curName = pend.fields.Name;
      if (has(pend.fields, 'Stereotype')) curSt = pend.fields.Stereotype;
      if (has(pend.fields, 'Alias')) curAlias = pend.fields.Alias;
      if (has(pend.fields, 'Status')) curStatus = pend.fields.Status;
      if (has(pend.fields, 'Note')) curNote = pend.fields.Note;
    }
    var body = '<div class="eform">' +
      fld('Name', 'ee-name', curName) +
      fld('Stereotype', 'ee-st', curSt) +
      fld('Alias', 'ee-alias', curAlias) +
      '<label for="ee-status">Status</label><input type="text" id="ee-status" value="' + esc(curStatus) + '" list="edstatuslist"><datalist id="edstatuslist"><option>Proposed</option><option>Validated</option><option>Approved</option><option>Implemented</option><option>Mandatory</option></datalist>' +
      fldTA('Beschreibung / Notiz', 'ee-note', curNote) +
      '<div class="dim">Element-ID ' + esc(oid) + ' · Typ ' + esc(o.type || '') + ' · Paket: ' + esc(o.pkg || '') + '</div>' +
      '<div style="margin-top:10px" class="dim">Element löschen: über „🗑 Löschen“ im Steckbrief.</div>' +
      '</div>';
    formHandler = function () {
      var nm = gv('ee-name'), st = gv('ee-st'), al = gv('ee-alias'), stat = gv('ee-status'), nt = gv('ee-note');
      var fields = {}, subs = [];
      var t1;
      t1 = diffLine('Name', s0(rv(raw, 'Name')), nm); if (t1) { fields.Name = nm; subs.push(t1); }
      t1 = diffLine('Stereotype', s0(rv(raw, 'Stereotype')), st); if (t1) { fields.Stereotype = st; subs.push(t1); }
      t1 = diffLine('Alias', s0(rv(raw, 'Alias')), al); if (t1) { fields.Alias = al; subs.push(t1); }
      t1 = diffLine('Status', s0(rv(raw, 'Status')), stat); if (t1) { fields.Status = stat; subs.push(t1); }
      t1 = diffLine('Notiz', decNote(rv(raw, 'Note')), nt); if (t1) { fields.Note = nt; subs.push(t1); }
      if (!keys(fields)) { toast('Keine Änderung.'); modalClose(); return; }
      if (!nm) { toast('Hinweis: Element ohne Namen kann in EA Probleme machen.'); }
      var ch = { kind: 'el.set', key: 'el:' + oid, id: Number(groupOf(oid).l), oid: oid, srcNo: groupOf(oid).n, fields: fields, oldStereotype: s0(rv(raw, 'Stereotype')), label: 'Element „' + shortLabel(stripPrefix(nm) || o.nameBase || o.name, 44) + '“', sub: subs.join('\n') };
      modalClose(); q(ch);
    };
    openModal('✏️ Element bearbeiten', body, okFooter('Änderung vormerken'));
  }

  /* ================= Editor: Paket ================= */
  function pkgEdit(pid) {
    if (pid == null) return;
    var p = PKG[pid];
    var g = groupOf(String(pid));
    var raw = findRow('t_package', 'Package_ID', g.l, g.db);
    if (!p || !raw) { toast('Paket nicht gefunden.'); return; }
    var pend = findPending('pkg.set', 'pkg:' + pid);
    var curName = s0(rv(raw, 'Name')), curNotes = decNote(rv(raw, 'Notes'));
    if (pend) {
      if (has(pend.fields, 'Name')) curName = pend.fields.Name;
      if (has(pend.fields, 'Notes')) curNotes = pend.fields.Notes;
    }
    var body = '<div class="eform">' +
      fld('Paketname', 'ep-name', curName) +
      fldTA('Beschreibung / Notiz', 'ep-notes', curNotes) +
      '<div class="dim">Der Name wird in <code>t_package</code> und in der gespiegelten <code>t_object</code>-Zeile aktualisiert.</div>' +
      '</div>';
    formHandler = function () {
      var nm = gv('ep-name'), nt = gv('ep-notes');
      var fields = {}, subs = [], t1;
      t1 = diffLine('Name', s0(rv(raw, 'Name')), nm); if (t1) { fields.Name = nm; subs.push(t1); }
      t1 = diffLine('Notiz', decNote(rv(raw, 'Notes')), nt); if (t1) { fields.Notes = nt; subs.push(t1); }
      if (!keys(fields)) { toast('Keine Änderung.'); modalClose(); return; }
      modalClose();
      q({ kind: 'pkg.set', key: 'pkg:' + pid, id: Number(g.l), pkgId: pid, srcNo: g.n, fields: fields, label: 'Paket „' + shortLabel(stripPrefix(nm) || p.nameBase || p.name, 44) + '“', sub: subs.join('\n') });
    };
    openModal('✏️ Paket bearbeiten', body, okFooter('Änderung vormerken'));
  }

  /* ================= Editor: Sicht (Diagramm) ================= */
  function diagEdit(diagId) {
    if (diagId == null) return;
    var d = DIAGMAP[diagId];
    var g = groupOf(String(diagId));
    var raw = findRow('t_diagram', 'Diagram_ID', g.l, g.db);
    if (!d || !raw) { toast('Sicht nicht gefunden.'); return; }
    var pend = findPending('diag.set', 'diag:' + diagId);
    var curName = s0(rv(raw, 'Name')), curNotes = decNote(rv(raw, 'Notes'));
    if (pend) {
      if (has(pend.fields, 'Name')) curName = pend.fields.Name;
      if (has(pend.fields, 'Notes')) curNotes = pend.fields.Notes;
    }
    var body = '<div class="eform">' +
      fld('Sicht-/Diagrammname', 'ed-name', curName) +
      fldTA('Sicht-Beschreibung', 'ed-notes', curNotes) +
      '<div class="dim">Diagramm-ID ' + esc(String(diagId)) + ' · Typ ' + esc(d.type || '') + '</div>' +
      '</div>';
    formHandler = function () {
      var nm = gv('ed-name'), nt = gv('ed-notes');
      var fields = {}, subs = [], t1;
      t1 = diffLine('Name', s0(rv(raw, 'Name')), nm); if (t1) { fields.Name = nm; subs.push(t1); }
      t1 = diffLine('Beschreibung', decNote(rv(raw, 'Notes')), nt); if (t1) { fields.Notes = nt; subs.push(t1); }
      if (!keys(fields)) { toast('Keine Änderung.'); modalClose(); return; }
      modalClose();
      q({ kind: 'diag.set', key: 'diag:' + diagId, id: Number(g.l), diagId: diagId, srcNo: g.n, fields: fields, label: 'Sicht „' + shortLabel(stripPrefix(nm) || d.nameBase || d.name, 44) + '“', sub: subs.join('\n') });
    };
    openModal('✏️ Sicht bearbeiten', body, okFooter('Änderung vormerken'));
  }

  /* ================= Editor: Beziehung ================= */
  function connEdit(cid) {
    if (cid == null) return;
    var g = groupOf(String(cid));
    var db = g.db || MODEL_DB;
    var raw = findRow('t_connector', 'Connector_ID', g.l, g.db);
    if (!raw) { toast('Beziehung nicht gefunden.'); return; }
    var pend = findPending('conn.set', 'conn:' + cid);
    var a = OBJS[g.g], b = OBJS[gOfEnd(g, raw)];
    var curName = s0(rv(raw, 'Name')), curSt = s0(rv(raw, 'Stereotype')), curDir = s0(rv(raw, 'Direction')), curNotes = decNote(rv(raw, 'Notes'));
    if (pend) {
      if (has(pend.fields, 'Name')) curName = pend.fields.Name;
      if (has(pend.fields, 'Stereotype')) curSt = pend.fields.Stereotype;
      if (has(pend.fields, 'Direction')) curDir = pend.fields.Direction;
      if (has(pend.fields, 'Notes')) curNotes = pend.fields.Notes;
    }
    var body = '<div class="eform">' +
      '<div class="dim">Verbindung: <b>' + esc(a ? a.name : ('#' + rv(raw, 'Start_Object_ID'))) + '</b> → <b>' + esc(b ? b.name : ('#' + rv(raw, 'End_Object_ID'))) + '</b> · Typ ' + esc(s0(rv(raw, 'Connector_Type'))) + '</div>' +
      fld('Beziehungsname (optional)', 'ec-name', curName) +
      fld('Stereotype', 'ec-st', curSt) +
      '<label>Richtung</label>' + sel('ec-dir', DIRECTIONS, curDir) +
      fldTA('Beschreibung / Notiz', 'ec-notes', curNotes) +
      '</div>';
    var foot = '<button class="btn-sm danger" onclick="EDIT._connDelFromEdit(' + cid + ')">🗑 Beziehung entfernen…</button><span style="flex:1"></span><button class="btn-sm" onclick="EDIT.modalClose()">Abbrechen</button><button class="btn-sm pri" onclick="EDIT.formOk()">Änderung vormerken</button>';
    formHandler = function () {
      var nm = gv('ec-name'), st = gv('ec-st'), dir = gv('ec-dir'), nt = gv('ec-notes');
      var fields = {}, subs = [], t1;
      t1 = diffLine('Name', s0(rv(raw, 'Name')), nm); if (t1) { fields.Name = nm; subs.push(t1); }
      t1 = diffLine('Stereotype', s0(rv(raw, 'Stereotype')), st); if (t1) { fields.Stereotype = st; subs.push(t1); }
      t1 = diffLine('Richtung', s0(rv(raw, 'Direction')), dir); if (t1) { fields.Direction = dir; subs.push(t1); }
      t1 = diffLine('Notiz', decNote(rv(raw, 'Notes')), nt); if (t1) { fields.Notes = nt; subs.push(t1); }
      if (!keys(fields)) { toast('Keine Änderung.'); modalClose(); return; }
      modalClose();
      var lbl = 'Beziehung „' + shortLabel(st || s0(rv(raw, 'Connector_Type')), 40) + '“ zwischen „' + shortLabel(a ? a.name : '?', 30) + '“ und „' + shortLabel(b ? b.name : '?', 30) + '“';
      q({ kind: 'conn.set', key: 'conn:' + cid, id: Number(g.l), cid: cid, srcNo: g.n, fields: fields, oldStereotype: s0(rv(raw, 'Stereotype')), label: lbl, sub: subs.join('\n') });
    };
    openModal('✏️ Beziehung bearbeiten', body, foot);
  }
  function _connDelFromEdit(cid) { modalClose(); connDel(cid); }

  /* ================= Editor: Tags (Tagged Values) ================= */
  function tagOpen(oid) {
    oid = String(oid);
    var o = OBJS[oid];
    if (!o) return;
    var gT = groupOf(oid);
    var all = rowsOf('t_objectproperties', gT.db), rows = [], i, r, p1;
    var objectLocal = gT.l;
    var deleted = {}, sets = {};
    for (i = 0; i < changes.length; i++) {
      var c = changes[i];
      if (c.kind === 'tag.del' && String(c.oid) === oid) deleted[String(c.pid)] = true;
      if (c.kind === 'tag.set' && String(c.oid) === oid) sets[String(c.pid)] = c.fields;
    }
    for (i = 0; i < all.length; i++) {
      r = all[i];
      if (String(qcol(r, 'Object_ID')) !== String(objectLocal)) continue;
      p1 = String(rv(r, 'PropertyID'));
      if (deleted[p1]) continue;
      var prop = s0(rv(r, 'Property')), val = s0(rv(r, 'Value')), mark = '';
      if (sets[p1]) {
        if (has(sets[p1], 'Property')) prop = sets[p1].Property;
        if (has(sets[p1], 'Value')) val = sets[p1].Value;
        mark = ' <span class="b b-diag">geändert (vorgemerkt)</span>';
      }
      rows.push({ pid: p1, prop: prop, val: val, pend: !!sets[p1] });
    }
    var adds = [];
    for (i = 0; i < changes.length; i++) {
      if (changes[i].kind === 'tag.add' && String(changes[i].oid) === oid) adds.push(changes[i]);
    }
    var h = ['<div class="eform">'];
    h.push('<div class="dim">Element: <b>' + esc(o.name) + '</b> · ' + (rows.length + adds.length) + ' Tag(s)</div>');
    h.push('<table class="data" style="font-size:12px;margin-top:8px"><thead><tr><th>Eigenschaft</th><th>Wert</th><th style="width:70px"></th></tr></thead><tbody>');
    for (i = 0; i < rows.length; i++) {
      var rr = rows[i];
      h.push('<tr><td><b>' + esc(rr.prop) + '</b>' + (rr.pend ? ' ✦' : '') + '</td><td>' + esc(shortLabel(rr.val, 90)) + '</td>' +
        '<td><button class="btn-sm" onclick="EDIT._tagEdit(\'' + oid + '\',' + rr.pid + ')" title="Tag bearbeiten">✏️</button> ' +
        '<button class="btn-sm" onclick="EDIT._tagDel(\'' + oid + '\',' + rr.pid + ')" title="Tag entfernen">🗑</button></td></tr>');
    }
    for (i = 0; i < adds.length; i++) {
      h.push('<tr><td><b>' + esc(adds[i].prop) + '</b> <span class="b b-els">neu</span></td><td>' + esc(shortLabel(adds[i].val, 90)) + '</td>' +
        '<td><button class="btn-sm" onclick="EDIT.removeChange(' + adds[i].cid + ')" title="Vormerkung entfernen">✕</button></td></tr>');
    }
    if (!rows.length && !adds.length) h.push('<tr><td colspan="3" class="dim">Keine Tags vorhanden.</td></tr>');
    h.push('</tbody></table>');
    h.push('<h3 style="margin-top:14px">Neuen Tag hinzufügen</h3>');
    h.push(fld('Eigenschaft', 'et-prop', '') );
    h.push(fld('Wert', 'et-val', ''));
    h.push('<button class="btn-sm green" style="margin-top:8px" onclick="EDIT._tagAdd(\'' + oid + '\')">＋ Tag vormerken</button>');
    h.push('<div class="dim" style="margin-top:8px">✦ = es liegt bereits eine vorgemerkte Änderung vor (wird beim Speichern angewendet).</div>');
    h.push('</div>');
    openModal('🏷️ Tags bearbeiten', h.join(''), '<button class="btn-sm" onclick="EDIT.modalClose()">Fertig</button>');
  }
  function _tagEdit(oid, pid) {
    var raw = null, all = rowsOf('t_objectproperties', groupOf(oid).db), i;
    for (i = 0; i < all.length; i++) { if (String(rv(all[i], 'PropertyID')) === String(pid)) { raw = all[i]; break; } }
    if (!raw) { toast('Tag nicht gefunden.'); return; }
    var pend = findPending('tag.set', 'tag:' + pid);
    var curProp = s0(rv(raw, 'Property')), curVal = s0(rv(raw, 'Value')), curNotes = s0(rv(raw, 'Notes'));
    if (pend) {
      if (has(pend.fields, 'Property')) curProp = pend.fields.Property;
      if (has(pend.fields, 'Value')) curVal = pend.fields.Value;
      if (has(pend.fields, 'Notes')) curNotes = pend.fields.Notes;
    }
    var body = '<div class="eform">' + fld('Eigenschaft', 'te-prop', curProp) + fld('Wert', 'te-val', curVal) + fld('Notiz (optional)', 'te-notes', curNotes) + '</div>';
    formHandler = function () {
      var pr = gv('te-prop'), va = gv('te-val'), no = gv('te-notes');
      var fields = {}, subs = [], t1;
      t1 = diffLine('Eigenschaft', s0(rv(raw, 'Property')), pr); if (t1) { fields.Property = pr; subs.push(t1); }
      t1 = diffLine('Wert', s0(rv(raw, 'Value')), va); if (t1) { fields.Value = va; subs.push(t1); }
      t1 = diffLine('Notiz', s0(rv(raw, 'Notes')), no); if (t1) { fields.Notes = no; subs.push(t1); }
      if (!keys(fields)) { toast('Keine Änderung.'); modalClose(); return; }
      modalClose();
      q({ kind: 'tag.set', key: 'tag:' + pid, id: Number(pid), oid: oid, fields: fields, label: 'Tag „' + shortLabel(pr, 40) + '“', sub: subs.join('\n') });
      tagOpen(oid);
    };
    openModal('🏷️ Tag bearbeiten', body, okFooter('Änderung vormerken'));
  }
  function _tagDel(oid, pid) {
    q({ kind: 'tag.del', key: 'tagdel:' + pid, id: Number(pid), oid: oid, label: 'Tag entfernen (Element „' + shortLabel((OBJS[oid] || {}).name || oid, 34) + '“)', sub: 'PropertyID ' + pid });
    tagOpen(oid);
  }
  function _tagAdd(oid) {
    var pr = gv('et-prop'), va = gv('et-val');
    if (!pr) { toast('Bitte eine Eigenschaft angeben.'); return; }
    q({ kind: 'tag.add', oid: oid, prop: pr, val: va, label: 'Neuer Tag „' + shortLabel(pr, 40) + '“', sub: 'Wert: „' + shortLabel(va, 50) + '“' });
    tagOpen(oid);
  }

  /* ================= Neu: Element ================= */
  function elNew(pid) {
    var p = PKG[pid];
    if (!p) { toast('Paket nicht gefunden.'); return; }
    var types = objectTypeList();
    var body = '<div class="eform">' +
      '<label>Objekttyp</label>' + sel('en-type', types, 'Class') +
      fld('Name', 'en-name', '') +
      fld('Stereotype', 'en-st', '') +
      fldTA('Beschreibung / Notiz', 'en-note', '') +
      '<div class="dim">Neues Element im Paket <b>„' + esc(p.name) + '“</b>' + (p.path ? ' (' + esc(p.shortPath || p.path) + ')' : '') + '.</div>' +
      '</div>';
    formHandler = function () {
      var ty = gv('en-type'), nm = gv('en-name'), st = gv('en-st'), nt = gv('en-note');
      if (!nm) { toast('Bitte einen Namen angeben.'); return; }
      modalClose();
      q({ kind: 'el.create', key: null, pkgId: Number(groupOf(String(pid)).l), pkgGlobal: pid, srcNo: groupOf(String(pid)).n, objType: ty, name: nm, stereotype: st, note: nt, label: 'Neues Element „' + shortLabel(nm, 44) + '“', sub: 'Typ: ' + ty + ' · Paket: ' + shortLabel(stripPrefix(p.nameBase || p.name), 40) + (MULTI_MODE ? ' · Herkunft: M' + groupOf(String(pid)).n : '') });
    };
    openModal('➕ Neues Element anlegen', body, okFooter('Element vormerken'));
  }

  /* ================= Neu: Beziehung ================= */
  var _connEndSearch = function () {
    var inp = el('cn-endq');
    var res = el('cn-endres');
    if (!inp || !res) return;
    var qq = norm(inp.value || '').toLowerCase();
    if (!qq) { res.style.display = 'none'; res.innerHTML = ''; return; }
    var ids = Object.keys(OBJS), i, o, n = 0, h = '';
    for (i = 0; i < ids.length && n < 9; i++) {
      o = OBJS[ids[i]];
      if (String(o.id) === String(_connSrcOid)) continue;
      if (o.type === 'Package') continue;
      if ((o.name + ' ' + o.alias + ' ' + o.st).toLowerCase().indexOf(qq) >= 0) {
        h += '<div class="epickrow" onclick="EDIT._connEndPick(\'' + o.id + '\')"><b>' + esc(o.name) + '</b> <span class="dim">' + esc(o.st || '') + ' · ' + esc(o.pkg || '') + '</span></div>';
        n++;
      }
    }
    if (!h) h = '<div class="epickrow dim">Keine Treffer.</div>';
    res.innerHTML = h;
    res.style.display = 'block';
  };
  function connNew(oid) {
    oid = String(oid);
    var o = OBJS[oid];
    if (!o) return;
    _connSrcOid = oid;
    _connEndOid = null;
    var types = connTypeList();
    var body = '<div class="eform">' +
      '<div class="dim">Quelle: <b>' + esc(o.name) + '</b> <span>' + esc(o.st || '') + '</span></div>' +
      '<label>Ziel-Element suchen &amp; anklicken</label>' +
      '<input type="text" id="cn-endq" placeholder="🔍 Name / Alias / Stereotype …" oninput="EDIT._connEndSearch()">' +
      '<div class="epickres" id="cn-endres"></div>' +
      '<div id="cn-endsel" class="pchipsel" style="display:none"></div>' +
      '<label>Beziehungstyp</label>' + sel('cn-type', types, 'Dependency') +
      fld('Beziehungsname (optional)', 'cn-name', '') +
      fld('Stereotype', 'cn-st', '') +
      '<label>Richtung</label>' + sel('cn-dir', DIRECTIONS, 'Source -> Destination') +
      fldTA('Beschreibung / Notiz', 'cn-note', '') +
      '</div>';
    formHandler = function () {
      if (!_connEndOid) { toast('Bitte zuerst das Ziel-Element auswählen.'); return; }
      var ty = gv('cn-type'), nm = gv('cn-name'), st = gv('cn-st'), dir = gv('cn-dir'), nt = gv('cn-note');
      var target = OBJS[String(_connEndOid)];
      modalClose();
      q({ kind: 'conn.create', key: null, a: Number(groupOf(oid).l), b: Number(groupOf(String(_connEndOid)).l), aGlobal: oid, bGlobal: String(_connEndOid), srcNo: groupOf(oid).n, connType: ty, name: nm, stereotype: st, direction: dir, note: nt, label: 'Neue Beziehung „' + shortLabel(nm || ty, 40) + '“', sub: shortLabel(o.nameBase || o.name, 34) + ' → ' + shortLabel(target ? (target.nameBase || target.name) : _connEndOid, 34) + ' · Typ: ' + ty + (MULTI_MODE ? ' · Herkunft: M' + groupOf(oid).n : '') });
    };
    openModal('➕ Neue Beziehung anlegen', body, okFooter('Beziehung vormerken'));
  }
  var _connEndPick = function (oid) {
    _connEndOid = oid;
    var o = OBJS[String(oid)];
    var s = el('cn-endsel');
    if (s) {
      s.innerHTML = '<span>Ziel:</span> <b>' + esc(o ? o.name : oid) + '</b> <a href="javascript:void(0)" onclick="EDIT._connEndClear()">✕ ändern</a>';
      s.style.display = 'inline-flex';
    }
    var res = el('cn-endres'); if (res) { res.style.display = 'none'; }
    var inp = el('cn-endq'); if (inp) inp.value = '';
    toast('Ziel gewählt: ' + shortLabel(o ? o.name : oid, 40));
  };
  var _connEndClear = function () {
    _connEndOid = null;
    var s = el('cn-endsel'); if (s) { s.style.display = 'none'; s.innerHTML = ''; }
  };

  /* ================= Löschen: Element ================= */
  function elDel(oid) {
    oid = String(oid);
    var o = OBJS[oid];
    if (!o) return;
    if (o.type === 'Package') { toast('Pakete werden hier nicht gelöscht — bitte im Modellierungswerkzeug.'); return; }
    var conns = 0, i, kinds = [];
    for (i = 0; i < CONS.length; i++) { if (String(CONS[i].a) === oid || String(CONS[i].b) === oid) { conns++; if (kinds.length < 4) kinds.push(s0(CONS[i].st) || s0(CONS[i].type)); } }
    var dgs = 0, k;
    for (k in DIAGOBJ) if (has(DIAGOBJ, k)) { var arr = DIAGOBJ[k]; for (i = 0; i < arr.length; i++) if (String(arr[i].oid) === oid) dgs++; }
    var tags = (TAGS[oid] || []).length;
    var attrs = 0, ar = rowsOf('t_attribute');
    for (i = 0; i < ar.length; i++) if (String(rv(ar[i], 'Object_ID')) === oid) attrs++;
    var body = '<div class="eform"><div class="danger"><b>Element „' + esc(o.name) + '“ aus der Datei entfernen?</b><br>' +
      (MULTI_MODE ? '<span class="dim">Herkunft: M' + groupOf(oid).n + '</span><br>' : '') +
      'Beim Speichern werden mitentfernt:<br>• <b>' + conns + '</b> Beziehung(en)' + (kinds.length ? ' (u. a. ' + esc(kinds.join(', ')) + ')' : '') + '<br>' +
      '• <b>' + dgs + '</b> Sicht-Platzierung(en) (t_diagramobjects)<br>' +
      '• <b>' + tags + '</b> Tag(s)' + (attrs ? '<br>• <b>' + attrs + '</b> Attribut(e)' : '') + '<br>• zugehörige xref-/Link-Einträge.</div>' +
      '<div class="dim">Die Aktion wird erst beim Speichern in der neuen Datei wirksam — Original bleibt unverändert.</div></div>';
    formHandler = function () {
      modalClose();
      q({ kind: 'el.del', key: 'eldel:' + oid, id: Number(groupOf(oid).l), oid: oid, srcNo: groupOf(oid).n, label: '🗑 Element „' + shortLabel(o.nameBase || o.name, 40) + '“ löschen', sub: 'Entfernt ' + conns + ' Beziehung(en), ' + dgs + ' Sicht-Platzierung(en), ' + tags + ' Tag(s)' + (attrs ? ', ' + attrs + ' Attribut(e)' : '') + '.' });
    };
    openModal('🗑 Element löschen', body, '<button class="btn-sm" onclick="EDIT.modalClose()">Abbrechen</button><button class="btn-sm danger" onclick="EDIT.formOk()">Löschen vormerken</button>');
  }

  /* ================= Löschen: Beziehung ================= */
  function connDel(cid) {
    if (cid == null) return;
    var g = groupOf(String(cid));
    var raw = findRow('t_connector', 'Connector_ID', g.l, g.db);
    if (!raw) { toast('Beziehung nicht gefunden.'); return; }
    var a = OBJS[g.g], b = OBJS[gOfEnd(g, raw)];
    var body = '<div class="eform"><div class="danger"><b>Beziehung entfernen?</b><br>' +
      '„' + esc(a ? a.name : '?') + '“ → „' + esc(b ? b.name : '?') + '“ · Typ ' + esc(s0(rv(raw, 'Connector_Type'))) + (s0(rv(raw, 'Stereotype')) ? ' · «' + esc(s0(rv(raw, 'Stereotype'))) + '»' : '') +
      '<br><span class="dim">Wird beim Speichern aus t_connector, den Diagramm-Links und den Architektur-Eigenschaften entfernt.</span></div></div>';
    formHandler = function () {
      modalClose();
      q({ kind: 'conn.del', key: 'conndel:' + cid, id: Number(g.l), cid: cid, srcNo: g.n, label: '🗑 Beziehung „' + shortLabel(s0(rv(raw, 'Stereotype')) || s0(rv(raw, 'Connector_Type')), 34) + '“ zwischen „' + shortLabel(a ? a.name : '?', 28) + '“ und „' + shortLabel(b ? b.name : '?', 28) + '“', sub: '' });
    };
    openModal('🗑 Beziehung löschen', body, '<button class="btn-sm" onclick="EDIT.modalClose()">Abbrechen</button><button class="btn-sm danger" onclick="EDIT.formOk()">Löschen vormerken</button>');
  }

  /* ================= Quelle (Original-Bytes) ================= */
  function setSource(buffer, name, n) {
    try {
      srcBytes = (buffer instanceof Uint8Array) ? new Uint8Array(buffer) : new Uint8Array(buffer);
    } catch (e) { srcBytes = null; }
    srcName = name || 'modell.qea';
    srcN = (n == null) ? 1 : Number(n);
    if (MODEL_DBS[srcN] == null && MODEL_DB) MODEL_DBS[srcN] = MODEL_DB;   /* Quelldatei für Rohdatenzugriffe */
    /* Quelle auch Mehrfach verfügbar machen (Bytes als Datei 1 registrieren) */
    while (srcArr.length < 1) srcArr.push({ bytes: null, name: '', n: 1 });
    if (!srcArr[0].bytes) srcArr[0] = { bytes: srcBytes, name: srcName, n: 1 };
    changes = [];
    changeId = 0;
    renderDrawer();
    updateBadge();
  }

  /* ================= SQLite-Engine (sql.js) ================= */
  function loadSQL() {
    if (sqlPromise) return sqlPromise;
    sqlPromise = new Promise(function (resolve, reject) {
      if (typeof initSqlJs !== 'function') { reject(new Error('SQLite-Engine (sql.js) nicht geladen — Edit-Edition unvollständig gebaut?')); return; }
      var b64 = window.SQLJS_WASM_B64 || '';
      if (!b64) { reject(new Error('Eingebettete WASM-Daten fehlen.')); return; }
      var bin, i, n, u8;
      try {
        bin = atob(b64);
        n = bin.length;
        u8 = new Uint8Array(n);
        for (i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
      } catch (e) { reject(new Error('WASM-Daten konnten nicht dekodiert werden.')); return; }
      /* 1) bevorzugt: wasmBinary direkt (funktioniert auch bei file://) */
      var tried = false;
      function fallback() {
        if (tried) return; tried = true;
        try {
          var url = URL.createObjectURL(new Blob([u8], { type: 'application/wasm' }));
          initSqlJs({ locateFile: function () { return url; } }).then(resolve, reject);
        } catch (e2) { reject(e2); }
      }
      try {
        initSqlJs({ wasmBinary: u8.buffer }).then(resolve, function () { fallback(); });
      } catch (e3) { fallback(); }
    });
    return sqlPromise;
  }

  /* Schemakundige Schreibhilfen: aeltere .qea-Dateien fuehren z. B. kein
     ModifiedDate in t_object. Ein blindes UPDATE bricht dann mit
     "no such column" ab und das Speichern scheitert ohne Not. */
  function spalteDa(db, tabelle, spalte) {
    if (!db.__spalten) db.__spalten = {};
    var key = tabelle + '.' + spalte;
    if (db.__spalten[key] === undefined) {
      var ok = false;
      try {
        var r = db.exec('PRAGMA table_info(' + tabelle + ')');
        if (r.length) {
          for (var i = 0; i < r[0].values.length; i++) {
            if (String(r[0].values[i][1]) === spalte) { ok = true; break; }
          }
        }
      } catch (e) { ok = false; }
      db.__spalten[key] = ok;
    }
    return db.__spalten[key];
  }
  function stempel(db, tabelle, sets, vals, now) {
    if (spalteDa(db, tabelle, 'ModifiedDate')) { sets.push('ModifiedDate=?'); vals.push(now); }
  }

  function execRows(db, sql, params) {
    var st = db.prepare(sql), rows = [];
    if (params) st.bind(params);
    while (st.step()) rows.push(st.getAsObject());
    st.free();
    return rows;
  }
  function one(db, sql, params) { var r = execRows(db, sql, params); return r.length ? r[0] : null; }
  function tablesSet(db) {
    var m = {}, r = db.exec("SELECT name FROM sqlite_master WHERE type='table'");
    if (r.length) for (var i = 0; i < r[0].values.length; i++) m[r[0].values[i][0]] = true;
    return m;
  }
  function colNames(db, table) {
    var out = [], r = db.exec('PRAGMA table_info(' + table + ')');
    if (r.length) for (var i = 0; i < r[0].values.length; i++) out.push(r[0].values[i][1]);
    return out;
  }

  /* Stereotype-Eintrag in t_xref nachführen (EA: '@STEREO;Name=…;FQName=…;')
     AAroN-Referenz (schmitze87/AAroN, EAXref/XRefProcessor): t_xref.Client =
     ea_guid des Elements/Connectors, Type = 'element property' bzw.
     'connector property', Description = '@STEREO;Name=…;FQName=…;@ENDSTEREO;'.
     Beim Anlegen fehlte der Eintrag bisher komplett — jetzt wird er ergänzt. */
  function stereoXrefSync(db, guid, type, newSt) {
    if (!guid) return;
    var rows = execRows(db, 'SELECT XrefID, Description FROM t_xref WHERE Client=? AND Type=?', [guid, type]);
    var found = false;
    for (var i = 0; i < rows.length; i++) {
      var desc = s0(rows[i].Description);
      if (desc.indexOf('@STEREO;') !== 0) continue;
      found = true;
      if (!newSt) { db.run('DELETE FROM t_xref WHERE XrefID=?', [rows[i].XrefID]); continue; }
      var newDesc, m = /FQName=([^;]*);/.exec(desc);
      if (m && m[1]) {
        var fq = m[1], ix = fq.lastIndexOf('::');
        newDesc = '@STEREO;Name=' + newSt + ';FQName=' + (ix >= 0 ? fq.substring(0, ix + 2) + newSt : newSt) + ';@ENDSTEREO;';
      } else {
        newDesc = '@STEREO;Name=' + newSt + ';@ENDSTEREO;';
      }
      db.run('UPDATE t_xref SET Description=? WHERE XrefID=?', [newDesc, rows[i].XrefID]);
    }
    if (!found && newSt) {
      var fqName = '';
      var tpl = execRows(db, 'SELECT Description FROM t_xref WHERE Description LIKE ? LIMIT 1', ['@STEREO;Name=' + newSt + ';%']);
      if (tpl.length) {
        var tm = /FQName=([^;]*);/.exec(s0(tpl[0].Description));
        if (tm && tm[1]) fqName = tm[1];
      }
      var insDesc = '@STEREO;Name=' + newSt + ';' + (fqName ? 'FQName=' + fqName + ';' : '') + '@ENDSTEREO;';
      db.run('INSERT INTO t_xref (XrefID, Type, Description, Client) VALUES (?,?,?,?)', [newGuid(), type, insDesc, guid]);
    }
  }

  /* Hilfen fuer Paketpfade & neue Elemente innerhalb einer Schreib-Transaktion */
  function ensurePkgPathInDb(db, pkgPath, now) {
    var segs = s0(pkgPath).split('/').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!segs.length) {
      var first = one(db, 'SELECT Package_ID FROM t_package ORDER BY Package_ID LIMIT 1');
      return first ? Number(first.Package_ID) : 1;
    }
    var parentId = 0, curId = null, i;
    var pcols = colNames(db, 't_package');
    var ocols = colNames(db, 't_object');
    for (i = 0; i < segs.length; i++) {
      var seg = segs[i];
      var existing = one(db, 'SELECT Package_ID FROM t_package WHERE Name=? AND Parent_ID=?', [seg, parentId]);
      if (existing) {
        curId = Number(existing.Package_ID);
      } else {
        var pg = newGuid();
        var prow = { Name: seg, Parent_ID: parentId, ea_guid: pg };
        if (pcols.indexOf('CreatedDate') >= 0) prow.CreatedDate = now;
        if (pcols.indexOf('ModifiedDate') >= 0) prow.ModifiedDate = now;
        var pc = [], pp = [], pv = [];
        for (var pk in prow) if (has(prow, pk) && pcols.indexOf(pk) >= 0) { pc.push(pk); pp.push('?'); pv.push(prow[pk]); }
        db.run('INSERT INTO t_package (' + pc.join(',') + ') VALUES (' + pp.join(',') + ')', pv);
        var rid = one(db, 'SELECT last_insert_rowid() AS id');
        curId = rid ? Number(rid.id) : 1;
        if (parentId > 0) {
          var orow = { Object_Type: 'Package', Name: seg, Package_ID: parentId, PDATA1: String(curId), NType: 0, ea_guid: pg, Status: 'Proposed' };
          if (ocols.indexOf('CreatedDate') >= 0) orow.CreatedDate = now;
          if (ocols.indexOf('ModifiedDate') >= 0) orow.ModifiedDate = now;
          var oc = [], op2 = [], ov = [];
          for (var ok in orow) if (has(orow, ok) && ocols.indexOf(ok) >= 0) { oc.push(ok); op2.push('?'); ov.push(orow[ok]); }
          db.run('INSERT INTO t_object (' + oc.join(',') + ') VALUES (' + op2.join(',') + ')', ov);
        }
      }
      parentId = curId;
    }
    return curId;
  }

  function resolveObjIdInDb(db, oid, name, txMap) {
    if (oid != null && Number(oid) > 0) return Number(oid);
    var key = nlNorm(name);
    if (txMap && txMap[key] != null) return txMap[key];
    var row = one(db, "SELECT Object_ID FROM t_object WHERE LOWER(Name)=LOWER(?) AND Object_Type <> 'Package' ORDER BY Object_ID DESC LIMIT 1", [s0(name)]);
    if (row && row.Object_ID != null) return Number(row.Object_ID);
    throw new Error('Element „' + name + '“ in der Datenbank nicht gefunden.');
  }

  /* Eine Änderung auf die SQLite-Verbindung anwenden */
  function applyChange(db, ch, txCtx) {
    var now = nowStamp(), f = ch.fields || {}, i, t;
    if (ch.kind === 'pkg.create') {
      ensurePkgPathInDb(db, ch.path, now);
      return;
    }
    if (ch.kind === 'el.set') {
      var sets = [], vals = [];
      if (has(f, 'Name')) { sets.push('Name=?'); vals.push(f.Name); }
      if (has(f, 'Stereotype')) { sets.push('Stereotype=?'); vals.push(f.Stereotype || null); }
      if (has(f, 'Alias')) { sets.push('Alias=?'); vals.push(f.Alias || null); }
      if (has(f, 'Status')) { sets.push('Status=?'); vals.push(f.Status || null); }
      if (has(f, 'Note')) { sets.push('Note=?'); vals.push(encNote(f.Note) || null); }
      stempel(db, 't_object', sets, vals, now);
      vals.push(ch.id);
      db.run('UPDATE t_object SET ' + sets.join(', ') + ' WHERE Object_ID=?', vals);
      if (has(f, 'Stereotype')) {
        var g1 = one(db, 'SELECT ea_guid FROM t_object WHERE Object_ID=?', [ch.id]);
        stereoXrefSync(db, g1 ? g1.ea_guid : null, 'element property', f.Stereotype);
      }
      return;
    }
    if (ch.kind === 'pkg.set') {
      var psets = [], pvals = [];
      if (has(f, 'Name')) { psets.push('Name=?'); pvals.push(f.Name); }
      if (has(f, 'Notes') && spalteDa(db, 't_package', 'Notes')) { psets.push('Notes=?'); pvals.push(encNote(f.Notes)); }
      stempel(db, 't_package', psets, pvals, now); pvals.push(ch.id);
      db.run('UPDATE t_package SET ' + psets.join(', ') + ' WHERE Package_ID=?', pvals);
      var p = one(db, 'SELECT ea_guid FROM t_package WHERE Package_ID=?', [ch.id]);
      if (p && p.ea_guid) {
        var osets = [], ovals = [];
        if (has(f, 'Name')) { osets.push('Name=?'); ovals.push(f.Name); }
        if (has(f, 'Notes') && spalteDa(db, 't_object', 'Note')) { osets.push('Note=?'); ovals.push(encNote(f.Notes)); }
        if (osets.length) {
          if (spalteDa(db, 't_object', 'ModifiedDate')) { osets.push('ModifiedDate=?'); ovals.push(now); }
          ovals.push(p.ea_guid);
          db.run('UPDATE t_object SET ' + osets.join(', ') + ' WHERE ea_guid=?', ovals);
        }
      }
      return;
    }
    if (ch.kind === 'diag.set') {
      var dsets = [], dvals = [];
      if (has(f, 'Name')) { dsets.push('Name=?'); dvals.push(f.Name); }
      if (has(f, 'Notes') && spalteDa(db, 't_diagram', 'Notes')) { dsets.push('Notes=?'); dvals.push(encNote(f.Notes)); }
      stempel(db, 't_diagram', dsets, dvals, now); dvals.push(ch.id);
      db.run('UPDATE t_diagram SET ' + dsets.join(', ') + ' WHERE Diagram_ID=?', dvals);
      return;
    }
    if (ch.kind === 'conn.set') {
      var csets = [], cvals = [];
      if (has(f, 'Name')) { csets.push('Name=?'); cvals.push(f.Name || null); }
      if (has(f, 'Stereotype')) { csets.push('Stereotype=?'); cvals.push(f.Stereotype || null); }
      if (has(f, 'Direction')) { csets.push('Direction=?'); cvals.push(f.Direction || null); }
      if (has(f, 'Notes')) { csets.push('Notes=?'); cvals.push(encNote(f.Notes) || null); }
      cvals.push(ch.id);
      db.run('UPDATE t_connector SET ' + csets.join(', ') + ' WHERE Connector_ID=?', cvals);
      if (has(f, 'Stereotype')) {
        var g2 = one(db, 'SELECT ea_guid FROM t_connector WHERE Connector_ID=?', [ch.id]);
        stereoXrefSync(db, g2 ? g2.ea_guid : null, 'connector property', f.Stereotype);
        if (ch.oldStereotype) {
          var lblCols = ['Top_Start_Label', 'Top_Mid_Label', 'Top_End_Label', 'Btm_Start_Label', 'Btm_Mid_Label', 'Btm_End_Label'];
          var oldLbl = '«' + ch.oldStereotype + '»', newLbl = f.Stereotype ? ('«' + f.Stereotype + '»') : '';
          for (i = 0; i < lblCols.length; i++) {
            db.run('UPDATE t_connector SET ' + lblCols[i] + "=REPLACE(COALESCE(" + lblCols[i] + ",''), ?, ?) WHERE Connector_ID=? AND COALESCE(" + lblCols[i] + ",'') LIKE '%'||?||'%'", [oldLbl, newLbl, ch.id, oldLbl]);
          }
        }
      }
      return;
    }
    if (ch.kind === 'tag.set') {
      var tsets = [], tvals = [];
      if (has(f, 'Property')) { tsets.push('Property=?'); tvals.push(f.Property); }
      if (has(f, 'Value')) { tsets.push('Value=?'); tvals.push(f.Value == null ? null : String(f.Value)); }
      if (has(f, 'Notes')) { tsets.push('Notes=?'); tvals.push(f.Notes || null); }
      if (!tsets.length) return;
      tvals.push(ch.id);
      db.run('UPDATE t_objectproperties SET ' + tsets.join(', ') + ' WHERE PropertyID=?', tvals);
      return;
    }
    if (ch.kind === 'tag.add') {
      db.run('INSERT INTO t_objectproperties (Object_ID, Property, Value, Notes, ea_guid) VALUES (?,?,?,?,?)', [Number(ch.oid), ch.prop, ch.val == null ? '' : String(ch.val), null, newGuid()]);
      return;
    }
    if (ch.kind === 'tag.del') {
      db.run('DELETE FROM t_objectproperties WHERE PropertyID=?', [ch.id]);
      return;
    }
    if (ch.kind === 'el.create') {
      var cols = colNames(db, 't_object');
      var t1 = execRows(db, 'SELECT * FROM t_object WHERE Object_Type=? LIMIT 1', [ch.objType]);
      var tmpl = t1.length ? t1[0] : one(db, 'SELECT * FROM t_object WHERE Object_Type=? LIMIT 1', ['Class']);
      if (!tmpl) tmpl = {};
      /* Im Mehrfach-Modus ggf. Stereotype-Vorlage aus dem Gesamtmodell nutzen (gleiche Werte) */
      if (!t1.length && MULTI_MODE && MODEL_DB && MODEL_DB !== db) {
        var t1b = execRows(MODEL_DB, 'SELECT * FROM t_object WHERE Object_Type=? LIMIT 1', [ch.objType]);
        if (t1b.length) { tmpl = {}; }
      }
      var row = {};
      for (i = 0; i < cols.length; i++) row[cols[i]] = has(tmpl, cols[i]) ? tmpl[cols[i]] : null;
      row.Object_Type = ch.objType;
      row.Name = ch.name;
      row.Stereotype = ch.stereotype || null;
      row.Alias = null;
      row.Note = ch.note ? encNote(ch.note) : null;
      row.Package_ID = (ch.pkgId != null && Number(ch.pkgId) > 0) ? Number(ch.pkgId) : ensurePkgPathInDb(db, ch.pkgPath || '', now);
      row.ea_guid = newGuid();
      if (has(row, 'CreatedDate')) row.CreatedDate = now;
      if (has(row, 'ModifiedDate')) row.ModifiedDate = now;
      row.Author = '';
      row.Status = 'Proposed';
      row.Diagram_ID = 0; row.TPos = 0; row.ParentID = 0; row.Classifier = 0;
      row.StyleEx = null; row.StateFlags = null; row.ActionFlags = null; row.EventFlags = null; row.PackageFlags = null; row.Classifier_guid = null;
      if (has(row, 'Object_ID')) delete row.Object_ID;
      var ic = [], ph = [], iv = [];
      for (var k1 in row) if (has(row, k1)) { ic.push(k1); ph.push('?'); iv.push(row[k1] === undefined ? null : row[k1]); }
      db.run('INSERT INTO t_object (' + ic.join(',') + ') VALUES (' + ph.join(',') + ')', iv);
      if (txCtx && txCtx.newObjs) {
        var newOid = one(db, 'SELECT last_insert_rowid() AS id');
        if (newOid && newOid.id != null) txCtx.newObjs[nlNorm(ch.name)] = Number(newOid.id);
      }
      stereoXrefSync(db, row.ea_guid, 'element property', ch.stereotype);
      return;
    }
    if (ch.kind === 'conn.create') {
      var ccols = colNames(db, 't_connector');
      var t2 = execRows(db, 'SELECT * FROM t_connector WHERE Connector_Type=? LIMIT 1', [ch.connType]);
      var tmpl2 = t2.length ? t2[0] : one(db, 'SELECT * FROM t_connector LIMIT 1');
      if (!tmpl2) tmpl2 = {};
      var crow = {};
      for (i = 0; i < ccols.length; i++) crow[ccols[i]] = has(tmpl2, ccols[i]) ? tmpl2[ccols[i]] : null;
      crow.Connector_Type = ch.connType;
      crow.Start_Object_ID = resolveObjIdInDb(db, ch.a, ch.aName, txCtx && txCtx.newObjs);
      crow.End_Object_ID = resolveObjIdInDb(db, ch.b, ch.bName, txCtx && txCtx.newObjs);
      crow.Name = ch.name || null;
      crow.Stereotype = ch.stereotype || null;
      crow.Notes = ch.note ? encNote(ch.note) : null;
      crow.Direction = ch.direction || 'Source -> Destination';
      crow.ea_guid = newGuid();
      crow.DiagramID = 0;
      var nulls = ['Top_Start_Label', 'Top_Mid_Label', 'Top_End_Label', 'Btm_Start_Label', 'Btm_Mid_Label', 'Btm_End_Label', 'PDATA1', 'PDATA2', 'PDATA3', 'PDATA4', 'PDATA5', 'StyleEx', 'StateFlags', 'ActionFlags', 'EventFlags'];
      for (i = 0; i < nulls.length; i++) if (has(crow, nulls[i])) crow[nulls[i]] = null;
      if (has(crow, 'Connector_ID')) delete crow.Connector_ID;
      var ic2 = [], ph2 = [], iv2 = [];
      for (var k2 in crow) if (has(crow, k2)) { ic2.push(k2); ph2.push('?'); iv2.push(crow[k2] === undefined ? null : crow[k2]); }
      db.run('INSERT INTO t_connector (' + ic2.join(',') + ') VALUES (' + ph2.join(',') + ')', iv2);
      stereoXrefSync(db, crow.ea_guid, 'connector property', ch.stereotype);
      return;
    }
    if (ch.kind === 'el.del') {
      var g3 = one(db, 'SELECT ea_guid FROM t_object WHERE Object_ID=?', [ch.id]);
      var myGuid = g3 ? g3.ea_guid : null;
      var cgs = execRows(db, 'SELECT ea_guid FROM t_connector WHERE Start_Object_ID=? OR End_Object_ID=?', [ch.id, ch.id]);
      var sub = 'SELECT Connector_ID FROM t_connector WHERE Start_Object_ID=? OR End_Object_ID=?';
      if (T_ok('t_connectortag')) db.run('DELETE FROM t_connectortag WHERE ElementID IN (' + sub + ')', [ch.id, ch.id]);
      if (T_ok('t_diagramlinks')) db.run('DELETE FROM t_diagramlinks WHERE ConnectorID IN (' + sub + ')', [ch.id, ch.id]);
      for (i = 0; i < cgs.length; i++) if (cgs[i].ea_guid) db.run("DELETE FROM t_xref WHERE Client=? AND Type='connector property'", [cgs[i].ea_guid]);
      db.run('DELETE FROM t_connector WHERE Start_Object_ID=? OR End_Object_ID=?', [ch.id, ch.id]);
      if (T_ok('t_attributetag') && T_ok('t_attribute')) db.run('DELETE FROM t_attributetag WHERE ElementID IN (SELECT ID FROM t_attribute WHERE Object_ID=?)', [ch.id]);
      if (T_ok('t_attribute')) db.run('DELETE FROM t_attribute WHERE Object_ID=?', [ch.id]);
      var sat = ['t_objectconstraint', 't_objecteffort', 't_objectfiles', 't_objectmetrics', 't_objectproblems', 't_objectproperties', 't_objectrequires', 't_objectresource', 't_objectrisks', 't_objectscenarios', 't_objecttests', 't_objecttrx', 't_method'];
      for (i = 0; i < sat.length; i++) { t = sat[i]; if (T_ok(t)) db.run('DELETE FROM ' + t + ' WHERE Object_ID=?', [ch.id]); }
      if (T_ok('t_diagramobjects')) db.run('DELETE FROM t_diagramobjects WHERE Object_ID=?', [ch.id]);
      if (T_ok('t_document')) db.run('DELETE FROM t_document WHERE ElementID=?', [ch.id]);
      if (myGuid) db.run("DELETE FROM t_xref WHERE Client=? AND Type='element property'", [myGuid]);
      db.run('DELETE FROM t_object WHERE Object_ID=?', [ch.id]);
      return;
    }
    if (ch.kind === 'conn.del') {
      var g4 = one(db, 'SELECT ea_guid FROM t_connector WHERE Connector_ID=?', [ch.id]);
      if (T_ok('t_connectortag')) db.run('DELETE FROM t_connectortag WHERE ElementID=?', [ch.id]);
      if (T_ok('t_diagramlinks')) db.run('DELETE FROM t_diagramlinks WHERE ConnectorID=?', [ch.id]);
      if (g4 && g4.ea_guid) db.run("DELETE FROM t_xref WHERE Client=? AND Type='connector property'", [g4.ea_guid]);
      db.run('DELETE FROM t_connector WHERE Connector_ID=?', [ch.id]);
      return;
    }
    throw new Error('Unbekannte Änderungsart: ' + ch.kind);
  }
  /* Tabellen-Check für die aktuelle Speicher-Session */
  var _tables = {};
  function T_ok(t) { return !!_tables[t]; }

  /* ================= Speichern ================= */
  function makeFileName() {
    var base = srcName.replace(/\.(qea|qeax|eapx|sqlite)$/i, '');
    if (!base) base = 'Modell';
    return base + '_bearbeitet_' + fileStamp() + '.qea';
  }
  function snapCounts(db) {
    var keysL = ['t_object', 't_connector', 't_objectproperties', 't_diagramobjects', 't_diagram', 't_package'];
    var o = {};
    for (var i = 0; i < keysL.length; i++) {
      try { var r = db.exec('SELECT COUNT(*) FROM ' + keysL[i]); o[keysL[i]] = r.length ? r[0].values[0][0] : -1; } catch (e) { o[keysL[i]] = -1; }
    }
    return o;
  }
  var COUNT_LABEL = { t_object: 'Elemente', t_connector: 'Beziehungen', t_objectproperties: 'Tags', t_diagramobjects: 'Sicht-Platzierungen', t_diagram: 'Sichten', t_package: 'Pakete' };
  function deltaStr(b, a) {
    var parts = [];
    for (var k in COUNT_LABEL) if (has(COUNT_LABEL, k)) {
      if (b[k] !== a[k]) parts.push(COUNT_LABEL[k] + ' ' + b[k] + ' → ' + a[k]);
    }
    return parts.length ? parts.join(' · ') : 'keine Bestandsänderungen (nur Feldwerte aktualisiert)';
  }
  function reenableSave() {
    var b = el('edr-save');
    if (b) {
      b.disabled = false;
      b.textContent = (srcCount > 1) ? '💾 Alle Dateien als neue .qea speichern' : '💾 Als neue .qea speichern';
    }
  }
  function failSave(msg) {
    openModal('⚠️ Speichern nicht möglich',
      '<div class="eform"><div class="danger"><b>Es wurde nichts geschrieben.</b><br>' + esc(msg) + '</div>' +
      '<div class="dim">Die Originaldatei und Ihre Vormerkliste bleiben unverändert.</div></div>',
      '<button class="btn-sm" onclick="EDIT.modalClose()">OK</button>');
    reenableSave();
  }
  function save() {
    if (!changes.length) { toast('Keine Änderungen vorgemerkt.'); return; }
    if (!srcBytes) { toast('Keine QEA-Datei geladen.'); return; }
    /* .qea-Schreiben setzt eine .qea-Quelle voraus: die Original-Bytes werden
       kopiert und mutiert. Quellen im .xmi/.json-Format werden stattdessen
       ueber die Buttons "XMI"/"JSON" in der Kopfleiste exportiert. */
    var quellenBytes = [srcBytes];
    if (typeof srcArr !== 'undefined' && srcArr && srcArr.length) {
      quellenBytes = [];
      for (var qi = 0; qi < srcArr.length; qi++) quellenBytes.push(srcArr[qi] && srcArr[qi].bytes);
    }
    for (var si = 0; si < quellenBytes.length; si++) {
      var qb = quellenBytes[si];
      if (qb && typeof EAMF !== 'undefined' && !EAMF.isSqliteBytes(qb instanceof Uint8Array ? qb : new Uint8Array(qb))) {
        failSave('Eine Quelldatei ist .xmi/.json. Das Schreiben einer neuen .qea setzt eine .qea-Quelldatei voraus. Bitte das Modell ueber die Buttons "XMI" bzw. "JSON" in der Kopfleiste exportieren.');
        return;
      }
    }
    var n = changes.length, list = changes.slice();
    var sb = el('edr-save');
    if (sb) { sb.disabled = true; sb.textContent = '⏳ Schreibe …'; }
    _tables = {};
    loadSQL().then(function (SQL) {
      /* Änderungen nach Herkunftsdatei gruppieren (Mehrfach-Modus).
         Jede Datei wird getrennt bearbeitet und als eigene neue Datei ausgegeben. */
      var groups = {}, order = [], i, kk;
      for (i = 0; i < list.length; i++) {
        var srcNo = list[i].srcNo || 1;
        if (!groups[srcNo]) { groups[srcNo] = { srcNo: srcNo, list: [] }; order.push(srcNo); }
        groups[srcNo].list.push(list[i]);
      }
      order.sort(function (a, b) { return a - b; });
      var written = [], failed = null;

      for (var g = 0; g < order.length && !failed; g++) {
        var grp = groups[order[g]];
        var bytes = srcNoBytes(grp.srcNo);
        if (!bytes) { failed = 'Für Datei M' + grp.srcNo + ' liegen keine Originaldaten vor.'; break; }
        var db;
        try { db = new SQL.Database(bytes); }
        catch (e) { failed = 'QEA-Datei M' + grp.srcNo + ' konnte nicht in der SQLite-Engine geöffnet werden: ' + e.message; break; }
        try {
          _tables = tablesSet(db);
          var before = snapCounts(db);
          var txCtx = { newObjs: {} };
          db.run('BEGIN');
          for (i = 0; i < grp.list.length; i++) applyChange(db, grp.list[i], txCtx);
          var chk = db.exec('PRAGMA integrity_check');
          var okv = (chk.length && chk[0].values.length) ? String(chk[0].values[0][0]) : '?';
          if (okv.toLowerCase() !== 'ok') throw new Error('SQLite-Integritätsprüfung (M' + grp.srcNo + ') meldet: ' + okv);
          db.run('COMMIT');
          var after = snapCounts(db);
          var out = db.export();
          /* Selbsttest: mit der eingebauten Reader-Engine erneut einlesen */
          var probe;
          try { probe = qeaOpen(out.slice().buffer); }
          catch (e2) { throw new Error('Selbsttest M' + grp.srcNo + ' fehlgeschlagen (Ausgabedatei nicht lesbar): ' + e2.message); }
          var cnt2 = 0;
          try { cnt2 = probe.rows('t_object').length; } catch (e3) { }
          if (after.t_object >= 0 && cnt2 !== after.t_object) {
            throw new Error('Selbsttest M' + grp.srcNo + ': Elementzahl weicht ab (' + cnt2 + ' vs. ' + after.t_object + ').');
          }
          var fname = makeFileNameFor(grp.srcNo);
          var dstr = deltaStr(before, after);
          deliver(out, fname);
          written.push({ fname: fname, dstr: dstr, count: grp.list.length, srcNo: grp.srcNo, out: out });
        } catch (e) {
          try { db.run('ROLLBACK'); } catch (e7) { }
          failed = (e.message || String(e));
        } finally {
          try { db.close(); } catch (e8) { }
        }
      }

      reenableSave();

      if (failed) {
        openModal('⚠️ Speichern abgebrochen',
          '<div class="eform"><div class="danger"><b>Es wurde nichts geschrieben.</b><br>' + esc(failed) + '</div>' +
          (written.length ? '<div class="dim">Bereits vorbereitete Dateien wurden verworfen — es wurde keine Datei ausgegeben.</div>' : '') +
          '<div class="dim">Die Originaldateien und Ihre Vormerkliste bleiben unverändert.</div></div>',
          '<button class="btn-sm" onclick="EDIT.modalClose()">OK</button>');
        return;
      }

      /* Erfolgsfenster */
      var h = ['<div class="eform"><p style="font-size:13px"><b>' + n + '</b> Änderungen wurden in <b>' + written.length + '</b> neue Datei(en) geschrieben:</p>'];
      for (i = 0; i < written.length; i++) {
        h.push('<div class="ok"><b>' + esc(written[i].fname) + '</b><br><span class="dim">' +
          (written.length > 1 ? 'M' + written[i].srcNo + ' · ' : '') + written[i].count + ' Änderung(en) · ' + esc(written[i].dstr) + '</span></div>');
      }
      h.push('<p class="dim">Die Originaldatei' + (written.length > 1 ? 'en wurden' : ' wurde') + ' nicht verändert. Empfehlung: Die neue(n) Datei(en) zunächst in einer Kopie im Modellierungswerkzeug öffnen und prüfen.</p></div>');
      openModal('✅ Änderungen gespeichert', h.join(''), '<button class="btn-sm pri" onclick="EDIT.modalClose()">OK</button>');

      /* Ansicht aktualisieren (setzt auch die Vormerkliste zurück) */
      setTimeout(function () {
        try {
          if (written.length === 1 && srcCount <= 1) {
            loadQea(written[0].out.slice().buffer, written[0].fname);
            toast('Ansicht auf gespeicherten Stand aktualisiert.');
          } else {
            toast('Dateien gespeichert. Zum Prüfen die neue(n) Datei(en) erneut laden.');
          }
        } catch (e6) { }
      }, 80);
    }, function (e) {
      failSave('SQLite-Engine konnte nicht geladen werden: ' + (e && e.message ? e.message : e));
    });
  }

  /* Direkt in den Arbeitsspeicher anwenden (ohne Download), sofort in Explorer/Graph/QS/Fragen sichtbar */
  function applyLive(cb) {
    if (!changes.length) { if (cb) cb('Keine Änderungen vorgemerkt.'); return; }
    if (!srcBytes || srcCount > 1) { if (cb) cb('Direktübernahme steht im Einzelmodell-Modus zur Verfügung.'); return; }
    var list = changes.slice();
    _tables = {};
    loadSQL().then(function (SQL) {
      var db = new SQL.Database(srcBytes);
      try {
        _tables = tablesSet(db);
        var txCtx = { newObjs: {} };
        db.run('BEGIN');
        for (var i = 0; i < list.length; i++) applyChange(db, list[i], txCtx);
        var chk = db.exec('PRAGMA integrity_check');
        var okv = (chk.length && chk[0].values.length) ? String(chk[0].values[0][0]) : '?';
        if (okv.toLowerCase() !== 'ok') throw new Error('SQLite-Integritätsprüfung: ' + okv);
        db.run('COMMIT');
        var out = db.export();
        var probe = qeaOpen(out.slice().buffer);
        if (!probe) throw new Error('Ausgabemodell nicht lesbar.');
        pushSnapshot(srcBytes, srcName || MODELLNAME || 'Architektur');
        loadQea(out.slice().buffer, srcName || MODELLNAME || 'Architektur', true);
        toast('Modell aktualisiert — alle Ansichten sind auf dem neuesten Stand.');
        if (cb) cb(null);
      } catch (e) {
        try { db.run('ROLLBACK'); } catch (e2) { }
        if (cb) cb(e && e.message ? e.message : String(e));
      } finally {
        try { db.close(); } catch (e3) { }
      }
    }, function (e) {
      if (cb) cb(e && e.message ? e.message : String(e));
    });
  }

  /* Ausgabedatei benennen (Mehrfach-Modus: je Quell-Datei eigener Name) */
  function makeFileNameFor(srcNo) {
    var base;
    if (srcCount > 1) {
      base = String((MODEL_FILES[srcNo - 1] && MODEL_FILES[srcNo - 1].name) || srcName || 'Modell');
      base = base.replace(/\.(qea|qeax|eapx|sqlite)$/i, '');
    } else {
      base = srcName.replace(/\.(qea|qeax|eapx|sqlite)$/i, '');
    }
    if (!base) base = 'Modell';
    return base + '_bearbeitet_' + fileStamp() + '.qea';
  }
  /* Original-Bytes einer Datei (Einzelmodell: die geladene Datei) */
  function srcNoBytes(srcNo) {
    if (srcCount <= 1) return srcBytes;
    var s = srcArr[srcNo - 1];
    if (s && s.bytes) return s.bytes;
    if (srcNo === 1 && srcBytes) return srcBytes;   /* Einzelmodell wurde als M1 übernommen */
    var f = MODEL_FILES[srcNo - 1];
    return (f && f.bytes) ? f.bytes : null;
  }
  /* Ausgabe (Download bzw. Test-Senke) */
  function deliver(out, fname) {
    if (typeof window.__editSink === 'function') {
      try { window.__editSink(out, fname); } catch (e) { }
      return;
    }
    var blob = new Blob([out], { type: 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = fname;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) { } }, 4000);
  }
  /* Durchgereichte Quellwechsel (Mehrfach-Modus) */
  function setSourceCount(c) { srcCount = Number(c) || 1; reenableSave(); }
  /* Eine weitere Datei als Quelle registrieren (Mehrfach-Modus) */
  function addSource(buffer, name, n) {
    var bytes = null;
    try { bytes = (buffer instanceof Uint8Array) ? new Uint8Array(buffer) : new Uint8Array(buffer); } catch (e) { bytes = null; }
    var idx = Math.max(0, (Number(n) || 1) - 1);
    while (srcArr.length <= idx) srcArr.push({ bytes: null, name: '', n: srcArr.length + 1 });
    srcArr[idx] = { bytes: bytes, name: name || ('Modell ' + (idx + 1)), n: idx + 1 };
    var f = MODEL_FILES[idx];
    if (f) f.bytes = bytes;
    if (idx === 0) { srcBytes = bytes; srcName = name || srcBytes; }
    srcCount = Math.max(srcCount, srcArr.length);
    reenableSave();
  }

  /* ================= CSV-Protokoll ================= */
  function csvc(v) {
    v = s0(v);
    if (v.indexOf(';') >= 0 || v.indexOf('"') >= 0 || v.indexOf('\n') >= 0) {
      return '"' + v.replace(/"/g, '""') + '"';
    }
    return v;
  }
  function exportCSV() {
    if (!changes.length) { toast('Keine Änderungen vorgemerkt.'); return; }
    var labels = { 'el.set': 'Element geändert', 'pkg.set': 'Paket geändert', 'pkg.create': 'Paket neu', 'diag.set': 'Sicht geändert', 'conn.set': 'Beziehung geändert', 'tag.set': 'Tag geändert', 'tag.add': 'Tag neu', 'tag.del': 'Tag entfernt', 'el.create': 'Element neu', 'conn.create': 'Beziehung neu', 'el.del': 'Element gelöscht', 'conn.del': 'Beziehung gelöscht' };
    var lines = ['Nr;Aktion;Objekt;Details'];
    for (var i = 0; i < changes.length; i++) {
      var c = changes[i];
      lines.push([String(i + 1), csvc(labels[c.kind] || c.kind), csvc(c.label), csvc(s0(c.sub).replace(/\n/g, ' | '))].join(';'));
    }
    downloadText('ADMBw_Aenderungen_' + safeName(MODELLNAME || 'Modell') + '_' + fileStamp() + '.csv', '\ufeff' + 'sep=;\r\n' + lines.join('\r\n'));
  }

  /* ================= Hauptstand: Bearbeiten-Hub =================
     Reine Bedienoberfläche auf die BESTEHENDEN Funktionen dieses Moduls
     (elEdit, pkgEdit, elNew, connNew, tagOpen, elDel, save, exportCSV).
     Es wird keine zweite Bearbeitungslogik implementiert. */
  var HUB_LIMIT = 300;
  function hubAttr(x) { return String(x == null ? '' : x).replace(/[^A-Za-z0-9_\-]/g, ''); }
  function hubRender() {
    var stat = el('eh-stat');
    if (!stat) return;
    var lstEl = el('eh-ellist'), lstPk = el('eh-pklist');
    if (typeof DB === 'undefined' || !DB) {
      stat.innerHTML = '<span><b>Keine Datei geladen</b></span>';
      if (lstEl) lstEl.innerHTML = '<div class="eh-note">Bitte zuerst eine .qea laden.</div>';
      if (lstPk) lstPk.innerHTML = '<div class="eh-note">Bitte zuerst eine .qea laden.</div>';
      if (el('eh-elcount')) el('eh-elcount').textContent = '';
      if (el('eh-pkcount')) el('eh-pkcount').textContent = '';
      return;
    }
    stat.innerHTML =
      '<span>Modell: <b>' + esc(shortLabel(MODELLNAME || '—', 70)) + '</b></span>' +
      '<span>Elemente: <b>' + fmt(Object.keys(OBJS).length) + '</b></span>' +
      '<span>Pakete: <b>' + fmt(Object.keys(PKG).length) + '</b></span>' +
      '<span>Vorgemerkt: <b>' + fmt(changes.length) + '</b></span>';
    var fEl = el('eh-elq') ? String(el('eh-elq').value || '').toLowerCase() : '';
    var fPk = el('eh-pkgq') ? String(el('eh-pkgq').value || '').toLowerCase() : '';
    var els = [], pkgs = [], k, o;
    for (k in OBJS) {
      if (!has(OBJS, k)) continue;
      o = OBJS[k];
      if (!o || o.type === 'Package') continue;
      if (fEl && String(o.name || '').toLowerCase().indexOf(fEl) < 0 &&
          String(o.st || '').toLowerCase().indexOf(fEl) < 0 &&
          String(o.pkg || '').toLowerCase().indexOf(fEl) < 0) continue;
      els.push(o);
    }
    els.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'de'); });
    for (k in PKG) {
      if (!has(PKG, k)) continue;
      o = PKG[k];
      if (fPk && String(o.path || o.name || '').toLowerCase().indexOf(fPk) < 0) continue;
      pkgs.push(o);
    }
    pkgs.sort(function (a, b) { return String(a.path || a.name).localeCompare(String(b.path || b.name), 'de'); });

    var h = [], i, x, id, n = 0;
    for (i = 0; i < els.length && i < HUB_LIMIT; i++) {
      x = els[i]; id = hubAttr(x.id);
      h.push('<div class="eh-item"><span class="eh-nm" title="' + esc(x.name) + '">' + esc(x.name || '(ohne Name)') + '</span>' +
        '<span class="eh-st">' + esc(x.st ? '«' + x.st + '»' : '') + '</span>' +
        '<button onclick="EDIT.elEdit(\'' + id + '\')" title="Name, Stereotyp, Status, Notiz ändern">✏️</button>' +
        '<button onclick="EDIT.connNew(\'' + id + '\')" title="Beziehung von diesem Element anlegen">＋</button>' +
        '<button onclick="EDIT.tagOpen(\'' + id + '\')" title="Tags (t_objectproperties) bearbeiten">🏷️</button>' +
        '<button class="del" onclick="EDIT.elDel(\'' + id + '\')" title="Löschen vormerken">🗑</button></div>');
      n++;
    }
    if (!n) h.push('<div class="eh-note">Kein Element gefunden.</div>');
    else if (els.length > n) h.push('<div class="eh-note">… ' + fmt(els.length - n) + ' weitere — bitte Filter eingrenzen.</div>');
    if (lstEl) lstEl.innerHTML = h.join('');
    if (el('eh-elcount')) el('eh-elcount').textContent = '(' + fmt(els.length) + ')';

    var h2 = [], m = 0;
    for (i = 0; i < pkgs.length && i < HUB_LIMIT; i++) {
      x = pkgs[i]; id = hubAttr(x.id);
      h2.push('<div class="eh-item"><span class="eh-nm" title="' + esc(x.path || x.name) + '">' + esc(x.path || x.name) + '</span>' +
        '<span class="eh-st">' + fmt((x.objs || []).length) + ' El.</span>' +
        '<button onclick="EDIT.pkgEdit(\'' + id + '\')" title="Paketname / Beschreibung ändern">✏️</button>' +
        '<button onclick="EDIT.elNew(\'' + id + '\')" title="Neues Element in diesem Paket anlegen">＋</button></div>');
      m++;
    }
    if (!m) h2.push('<div class="eh-note">Kein Paket gefunden.</div>');
    else if (pkgs.length > m) h2.push('<div class="eh-note">… ' + fmt(pkgs.length - m) + ' weitere — bitte Filter eingrenzen.</div>');
    if (lstPk) lstPk.innerHTML = h2.join('');
    if (el('eh-pkcount')) el('eh-pkcount').textContent = '(' + fmt(pkgs.length) + ')';
  }
  function hubFilter() { hubRender(); }

  /* ================= Natuerlichsprachliche Korrektur (Teil 10) =================
     Nimmt bereits gepruefte Operationen entgegen und erzeugt dieselben
     Vormerkungen wie die Formulare. Kein zweiter Schreibpfad. */

  function nlNorm(v) { return s0(v).trim().replace(/^["'„“”‚‘«»]+|["'„“”‚‘«»]+$/g, '').replace(/\s+/g, ' ').toLowerCase(); }

  function nlElement(op) {
    if (op.oid != null && OBJS[String(op.oid)]) return OBJS[String(op.oid)];
    var wanted = nlNorm(op.name), hits = [], k, o;
    for (k in OBJS) {
      if (!has(OBJS, k)) continue;
      o = OBJS[k];
      if (!o || o.type === 'Package') continue;
      if (nlNorm(o.name) !== wanted) continue;
      if (op.package) {
        var actual = nlNorm(o.pkgFull || o.pkg || ''), wish = nlNorm(op.package);
        if (actual !== wish && actual.slice(-wish.length - 1) !== '/' + wish) continue;
      }
      hits.push(o);
    }
    if (hits.length === 1) return hits[0];
    if (!hits.length) throw new Error('Element „' + op.name + '“ nicht gefunden.');
    throw new Error('Element „' + op.name + '“ ist nicht eindeutig — Paket angeben.');
  }

  function nlConnector(op) {
    if (op.cid != null) {
      for (var i = 0; i < CONS.length; i++) if (String(CONS[i].id) === String(op.cid)) return CONS[i];
    }
    var a = op.source_name ? nlElement({ name: op.source_name }) : null;
    var b = op.target_name ? nlElement({ name: op.target_name }) : null;
    var hits = [];
    for (var j = 0; j < CONS.length; j++) {
      var c = CONS[j];
      if (a && String(c.a) !== String(a.id)) continue;
      if (b && String(c.b) !== String(b.id)) continue;
      if (op.stereotype && nlNorm(c.st) !== nlNorm(op.stereotype)) continue;
      hits.push(c);
    }
    if (hits.length === 1) return hits[0];
    throw new Error('Beziehung nicht eindeutig oder nicht gefunden.');
  }

  function nlQueue(ch) {
    if (ch.kind === 'el.set') {
      for (var i = 0; i < changes.length; i++) {
        if (changes[i].kind === 'el.set' && changes[i].key === ch.key) {
          for (var k in ch.fields) if (has(ch.fields, k)) changes[i].fields[k] = ch.fields[k];
          if (ch.sub) changes[i].sub = (changes[i].sub ? changes[i].sub + '\n' : '') + ch.sub;
          if (has(ch.fields, 'Stereotype')) changes[i].oldStereotype = ch.oldStereotype;
          renderDrawer(); updateBadge();
          toast(ch.label + ' — ergänzt');
          return;
        }
      }
    }
    q(ch);
  }

  function applyNlOps(ops) {
    var results = [], i;
    for (i = 0; i < (ops || []).length; i++) {
      var op = ops[i];
      try {
        if (op.op === 'add_package') {
          var pPath = s0(op.path || op.package).trim().replace(/^\/+|\/+$/g, '');
          if (!pPath) throw new Error('Paketpfad fehlt.');
          nlQueue({
            kind: 'pkg.create', key: 'pkgcreate:' + nlNorm(pPath), path: pPath, srcNo: 1,
            label: 'KI: Neues Paket „' + shortLabel(pPath, 42) + '“',
            sub: 'Legt den Paketpfad im Modell an.'
          });
          results.push({ ok: true, msg: 'Paket neu: ' + pPath });
        } else if (op.op === 'add_element') {
          var newNm = s0(op.name).trim();
          if (!newNm) throw new Error('Elementname fehlt.');
          var targetPkg = s0(op.package).trim().replace(/^\/+|\/+$/g, '');
          var pkgIdFound = null;
          if (targetPkg) {
            for (var pkKey in PKG) {
              if (!has(PKG, pkKey)) continue;
              if (nlNorm(PKG[pkKey].path || PKG[pkKey].name) === nlNorm(targetPkg)) {
                pkgIdFound = Number(groupOf(PKG[pkKey].id).l);
                break;
              }
            }
          } else if (PKG_ROOTS && PKG_ROOTS.length) {
            pkgIdFound = Number(groupOf(PKG_ROOTS[0].id).l);
            targetPkg = (PKG[PKG_ROOTS[0].id] && (PKG[PKG_ROOTS[0].id].path || PKG[PKG_ROOTS[0].id].name)) || '';
          }
          nlQueue({
            kind: 'el.create', key: null,
            pkgId: pkgIdFound, pkgPath: targetPkg, srcNo: 1,
            objType: op.ea_type || 'Class', name: newNm,
            stereotype: op.stereotype || '', note: op.note || '',
            label: 'KI: Neues Element „' + shortLabel(newNm, 40) + '“',
            sub: (op.stereotype ? '«' + op.stereotype + '» · ' : '') + (targetPkg || 'Wurzelpaket')
          });
          results.push({ ok: true, msg: 'Element neu: ' + newNm });
        } else if (op.op === 'set_name' || op.op === 'set_note' || op.op === 'set_status' || op.op === 'set_alias' || op.op === 'set_stereotype') {
          var o = nlElement(op), g = groupOf(o.id);
          var raw = findRow('t_object', 'Object_ID', g.l, g.db);
          if (!raw) throw new Error('Elementzeile nicht gefunden.');
          var col = { set_name: 'Name', set_note: 'Note', set_status: 'Status', set_alias: 'Alias', set_stereotype: 'Stereotype' }[op.op];
          var old = decNote(rv(raw, col));
          var val = s0(op.value);
          if (old === val) { results.push({ ok: true, msg: 'unverändert: ' + o.name }); continue; }
          var fields = {}, subs = [];
          fields[col] = val;
          subs.push(diffLine(col === 'Note' ? 'Notiz' : col, old, val));
          nlQueue({
            kind: 'el.set', key: 'el:' + o.id, id: Number(g.l), oid: o.id, srcNo: g.n,
            fields: fields, oldStereotype: s0(rv(raw, 'Stereotype')),
            label: 'KI: Element „' + shortLabel(o.nameBase || o.name, 40) + '“',
            sub: subs.join('\n')
          });
          results.push({ ok: true, msg: op.op + ': ' + o.name });
        } else if (op.op === 'delete_element') {
          var od = nlElement(op), gd = groupOf(od.id), conns = 0, dgs = 0, ntags = (TAGS[String(od.id)] || []).length, nattrs = 0, arr0;
          for (var ci = 0; ci < CONS.length; ci++) if (String(CONS[ci].a) === String(od.id) || String(CONS[ci].b) === String(od.id)) conns++;
          for (var dk in DIAGOBJ) if (has(DIAGOBJ, dk)) for (var di = 0; di < DIAGOBJ[dk].length; di++) if (String(DIAGOBJ[dk][di].oid) === String(od.id)) dgs++;
          try { arr0 = rowsOf('t_attribute'); for (var ai = 0; ai < arr0.length; ai++) if (String(rv(arr0[ai], 'Object_ID')) === String(od.id)) nattrs++; } catch (e0) { nattrs = 0; }
          nlQueue({
            kind: 'el.del', key: 'eldel:' + od.id, id: Number(gd.l), oid: od.id, srcNo: gd.n,
            label: 'KI: 🗑 Element „' + shortLabel(od.nameBase || od.name, 40) + '“ löschen',
            sub: 'Entfernt ' + conns + ' Beziehung(en), ' + dgs + ' Sicht-Platzierung(en), ' + ntags + ' Tag(s)' + (nattrs ? ', ' + nattrs + ' Attribut(e)' : '') + '.'
          });
          results.push({ ok: true, msg: 'löschen: ' + od.name });
        } else if (op.op === 'add_connector') {
          var sa = null, ta = null, ga = null, gb = null;
          try { sa = nlElement({ oid: op.source_oid, name: op.source_name, package: op.source_pkg }); ga = groupOf(sa.id); } catch (eS) { sa = null; }
          try { ta = nlElement({ oid: op.target_oid, name: op.target_name, package: op.target_pkg }); gb = groupOf(ta.id); } catch (eT) { ta = null; }
          if (!sa && !op.source_name) throw new Error('Quelle fehlt.');
          if (!ta && !op.target_name) throw new Error('Ziel fehlt.');
          nlQueue({
            kind: 'conn.create', key: null,
            a: ga ? Number(ga.l) : null, b: gb ? Number(gb.l) : null,
            aName: sa ? sa.name : op.source_name, bName: ta ? ta.name : op.target_name,
            aGlobal: sa ? sa.id : null, bGlobal: ta ? ta.id : null, srcNo: ga ? ga.n : (gb ? gb.n : 1),
            connType: op.ea_type || 'Dependency', name: op.name || '', stereotype: op.stereotype || '',
            direction: op.direction || 'Source -> Destination', note: '',
            label: 'KI: Neue Beziehung „' + shortLabel(op.stereotype || op.ea_type || 'Dependency', 40) + '“',
            sub: shortLabel(sa ? (sa.nameBase || sa.name) : op.source_name, 34) + ' → ' + shortLabel(ta ? (ta.nameBase || ta.name) : op.target_name, 34)
          });
          results.push({ ok: true, msg: 'Beziehung: ' + (sa ? sa.name : op.source_name) + ' → ' + (ta ? ta.name : op.target_name) });
        } else if (op.op === 'delete_connector') {
          var c = nlConnector(op), gc = groupOf(c.id), craw = findRow('t_connector', 'Connector_ID', gc.l, gc.db);
          var ca = OBJS[c.a], cb = OBJS[c.b];
          nlQueue({
            kind: 'conn.del', key: 'conndel:' + c.id, id: Number(gc.l), cid: c.id, srcNo: gc.n,
            label: 'KI: 🗑 Beziehung „' + shortLabel(s0(c.st) || s0(c.type), 34) + '“',
            sub: shortLabel(ca ? ca.name : '?', 28) + ' ↔ ' + shortLabel(cb ? cb.name : '?', 28) + (craw ? '' : ' •')
          });
          results.push({ ok: true, msg: 'Beziehung löschen: ' + (ca ? ca.name : '?') + ' → ' + (cb ? cb.name : '?') });
        } else if (op.op === 'set_connector_stereotype') {
          var cs = op.cid != null ? { id: String(op.cid), a: null, b: null, st: op.oldStereotype || '' } : nlConnector({ source: op.source, target: op.target, stereotype: op.oldStereotype || '' });
          var gcs = groupOf(cs.id);
          nlQueue({
            kind: 'conn.set', key: 'conn:' + cs.id, id: Number(gcs.l), cid: cs.id, srcNo: gcs.n,
            fields: { Stereotype: s0(op.value) }, oldStereotype: s0(op.oldStereotype || cs.st),
            label: 'Regel-Reparatur: Beziehung «' + shortLabel(s0(op.oldStereotype || cs.st), 24) + '» → «' + shortLabel(s0(op.value), 24) + '»',
            sub: shortLabel(s0(op.source), 30) + ' → ' + shortLabel(s0(op.target), 30)
          });
          results.push({ ok: true, msg: 'Kantenstereotyp: ' + s0(op.value) });
        } else {
          throw new Error('Unbekannte Operation „' + op.op + '“');
        }
      } catch (e) {
        results.push({ ok: false, msg: (e && e.message) ? e.message : String(e) });
      }
    }
    return results;
  }

  /* ================= Export der Fassade ================= */
  return {
    version: 'v{{VERSION}}',
    setSource: setSource,
    addSource: addSource,
    setSourceCount: setSourceCount,
    normalizeToLocal: normalizeToLocal,
    q: q,
    save: save,
    applyLive: applyLive,
    pushSnapshot: pushSnapshot,
    undoLive: undoLive,
    canUndo: canUndo,
    prevBytes: prevBytes,
    removeChange: removeChange,
    clearAll: clearAll,
    clearAllConfirm: clearAllConfirm,
    _clearConfirmOk: _clearConfirmOk,
    openPanel: openPanel,
    closePanel: closePanel,
    hubRender: hubRender,
    hubFilter: hubFilter,
    togglEdit: function () { },
    modalClose: modalClose,
    openModal: openModal,
    formOk: formOk,
    exportCSV: exportCSV,
    elEdit: elEdit,
    pkgEdit: pkgEdit,
    diagEdit: diagEdit,
    connEdit: connEdit,
    tagOpen: tagOpen,
    elNew: elNew,
    connNew: connNew,
    elDel: elDel,
    connDel: connDel,
    pkgIdForObject: pkgIdForObject,
    _tagEdit: _tagEdit,
    _tagDel: _tagDel,
    _tagAdd: _tagAdd,
    _connEndSearch: _connEndSearch,
    _connEndPick: _connEndPick,
    _connEndClear: _connEndClear,
    _connDelFromEdit: _connDelFromEdit,
    /* Durchreichen für den Standardelemente-Import (Teil 8): gleiche
       SQLite-Engine, gleiche Quelldaten, gleiche Ausgabe (Download/Test-Senke). */
    _loadSQL: loadSQL,
    _srcInfo: function () { return { name: srcName, n: srcN, count: srcCount, bytes: srcBytes }; },
    _deliver: deliver,
    applyNlOps: applyNlOps,
    _internal: { count: function () { return changes.length; }, list: function () { return changes.slice(); } }
  };
})();
