/**
 * ระบบจัดเวรสายตรวจ — ตัวกลางอ่าน/เขียน Google Sheet
 * วางไฟล์นี้ใน Extensions ▸ Apps Script ของ Google Sheet ที่เก็บข้อมูล (container-bound)
 * ขั้นตอน: รัน setup() หนึ่งครั้ง ▸ ดูรหัส API ใน Execution log ▸ Deploy ▸ Web app
 */
const TABS = {
  Personnel:   { key: ['id'],                           cols: ['id','rank','name','position','status','return_date','note'] },
  Units:       { key: ['unit_id'],                      cols: ['unit_id','p1','p2','vehicle','status','note'] },
  Periods:     { key: ['period_id'],                    cols: ['period_id','start','end','signer','signer_title','supervisor2','supervisor_daily','status','note'] },
  Assignments: { key: ['period_id','group','slot'],     cols: ['period_id','group','slot','ref','note'] },
  Duties:      { key: ['period_id','duty'],             cols: ['period_id','duty','order','mode','anchor','note'] },
  Holidays:    { key: ['date'],                         cols: ['date','name'] },
  Config:      { key: ['key'],                          cols: ['key','value'] },
  Texts:       { key: ['key'],                          cols: ['key','text'] }
};
const COLLECTION = { Personnel:'personnel', Units:'units', Periods:'periods', Assignments:'assignments', Duties:'duties', Holidays:'holidays', Config:'config', Texts:'texts' };

/** รันครั้งเดียว: สร้างแท็บที่ขาด ใส่หัวคอลัมน์ และสร้างรหัส API */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) { sh.appendRow(TABS[name].cols); sh.setFrozenRows(1); sh.getRange(1, 1, 1, TABS[name].cols.length).setFontWeight('bold'); }
  });
  if (!ss.getSheetByName('Log')) { const l = ss.insertSheet('Log'); l.appendRow(['เวลา', 'ผู้ใช้', 'คำสั่ง']); l.setFrozenRows(1); }
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('API_TOKEN')) props.setProperty('API_TOKEN', Utilities.getUuid() + Utilities.getUuid().replace(/-/g, ''));
  Logger.log('รหัส API (นำไปกรอกในหน้าเว็บ ▸ เชื่อมต่อข้อมูล): ' + props.getProperty('API_TOKEN'));
}
/** ดูรหัสอีกครั้ง หรือเปลี่ยนรหัสใหม่ด้วย resetToken() */
function showToken() { Logger.log(PropertiesService.getScriptProperties().getProperty('API_TOKEN')); }
function resetToken() { PropertiesService.getScriptProperties().setProperty('API_TOKEN', Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '')); showToken(); }

function doGet() { return json_({ ok: true, service: 'duty-roster', hint: 'ใช้ POST' }); }

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (!authOk_(body.token)) return json_({ ok: false, error: 'รหัสเข้าใช้ไม่ถูกต้อง' });
    if (body.action === 'all') return json_({ ok: true, data: readAll_() });
    if (body.action === 'write') { writeOps_(body.ops || []); return json_({ ok: true }); }
    return json_({ ok: false, error: 'ไม่รู้จักคำสั่ง' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function authOk_(t) {
  const real = PropertiesService.getScriptProperties().getProperty('API_TOKEN') || '';
  t = String(t || '');
  if (!real || t.length !== real.length) return false;
  let diff = 0; for (let i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ t.charCodeAt(i);
  return diff === 0;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function cell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return v === null || v === undefined ? '' : String(v).trim();
}
function readAll_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), out = {};
  Object.keys(TABS).forEach(function (name) {
    const sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) { out[COLLECTION[name]] = []; return; }
    const vals = sh.getDataRange().getValues(), head = vals[0].map(cell_);
    out[COLLECTION[name]] = vals.slice(1).map(function (r) {
      const o = {}; head.forEach(function (h, i) { if (h) o[h] = cell_(r[i]); }); return o;
    }).filter(function (o) { return Object.keys(o).some(function (k) { return o[k] !== ''; }); });
  });
  return out;
}

function writeOps_(ops) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ops.forEach(function (o) {
      const def = TABS[o.tab]; if (!def) throw new Error('ไม่รู้จักแท็บ ' + o.tab);
      if (o.op !== 'upsert' && o.op !== 'delete') throw new Error('คำสั่งไม่ถูกต้อง');
      def.key.forEach(function (k) { if (o.key[k] === undefined || o.key[k] === '') throw new Error('ขาดคีย์ ' + k); });
      const sh = ss.getSheetByName(o.tab); if (!sh) throw new Error('ไม่มีแท็บ ' + o.tab + ' (รัน setup())');
      const vals = sh.getDataRange().getValues(), head = vals[0].map(cell_);
      let row = -1;
      for (let r = 1; r < vals.length && row < 0; r++) {
        let hit = true;
        def.key.forEach(function (k) { if (cell_(vals[r][head.indexOf(k)]) !== String(o.key[k])) hit = false; });
        if (hit) row = r + 1;
      }
      if (o.op === 'delete') { if (row > 0) sh.deleteRow(row); return; }
      const merged = {}; Object.keys(o.key).forEach(function (k) { merged[k] = o.key[k]; });
      Object.keys(o.values || {}).forEach(function (k) { merged[k] = o.values[k]; });
      if (row > 0) {
        Object.keys(o.values || {}).forEach(function (k) { const c = head.indexOf(k); if (c >= 0) sh.getRange(row, c + 1).setNumberFormat('@').setValue(String(o.values[k])); });
      } else {
        const line = head.map(function (h) { return merged[h] === undefined ? '' : String(merged[h]); });
        sh.appendRow(line);
        sh.getRange(sh.getLastRow(), 1, 1, line.length).setNumberFormat('@').setValues([line]);
      }
    });
    ss.getSheetByName('Log') && ss.getSheetByName('Log').appendRow([new Date(), Session.getActiveUser().getEmail() || '(web)', JSON.stringify(ops).slice(0, 4000)]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
}
