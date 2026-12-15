(function () {
  'use strict';
  const E = window.Engine, R = window.Render, esc = R.esc, th = R.th;
  const S = { data: null, view: 'schedule', periodId: null, q: '', f: '', dlg: null };
  const $ = (s, r) => (r || document).querySelector(s);
  const STATUS = ['ปฏิบัติงาน', 'อบรม', 'ลา'];

  const today = () => { const t = new Date(); const p = (n) => String(n).padStart(2, '0'); return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()); };
  const byStart = (a, b) => a.start.localeCompare(b.start);
  const thDate = (s) => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return th(d + ' ' + R.MONTHS[m - 1] + ' ' + (y + 543)); };
  const badge = (st) => '<span class="badge ' + (st === 'ปฏิบัติงาน' || st === 'ใช้งาน' || st === 'อนุมัติ' ? 'ok' : 'warn') + '">' + esc(st || '-') + '</span>';

  function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), err ? 6000 : 2600); }
  const dlg = $('#dlg');
  function openDlg(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
  const closeDlg = () => { if (dlg.open) dlg.close(); S.dlg = null; };

  async function run(ops, okMsg) {
    try { await Api.write(ops); S.data = await Api.load(); closeDlg(); render(); toast(okMsg || 'บันทึกแล้ว'); }
    catch (e) { toast('บันทึกไม่สำเร็จ: ' + e.message, true); }
  }

  /* ---------- ตารางเวร ---------- */
  function viewSchedule() {
    const d = S.data, pers = [...d.periods].sort(byStart);
    if (!pers.length) return '<h1>ตารางเวร</h1><p class="muted">ยังไม่มีงวดเวรในฐานข้อมูล — เพิ่มที่แท็บ Periods ใน Google Sheet</p>';
    if (!E.periodOf(d, S.periodId)) { const t = today(); const cur = pers.find((p) => p.start <= t && t <= p.end); S.periodId = (cur || pers[pers.length - 1]).period_id; }
    const p = E.periodOf(d, S.periodId);
    const issues = E.validate(d, S.periodId, today());
    const ne = issues.filter((x) => x.level === 'error').length, nw = issues.filter((x) => x.level === 'warn').length;
    let secs = [], fail = '';
    try { secs = R.sections(d, S.periodId); } catch (e) { fail = '<div class="checks has-err">สร้างตารางไม่ได้: ' + esc(e.message) + '</div>'; }
    return '<h1>ตารางเวร</h1>' +
      '<div class="bar"><label>งวด <select id="periodSel">' + pers.map((x) => '<option value="' + esc(x.period_id) + '"' + (x.period_id === S.periodId ? ' selected' : '') + '>' + esc(x.period_id) + ' (' + R.rangeLabel(x) + ')</option>').join('') + '</select></label>' +
      badge(p.status) + '<span class="grow"></span><button class="btn" data-act="print">พิมพ์ / บันทึกเป็น PDF</button></div>' +
      '<div class="checks ' + (ne ? 'has-err' : nw ? 'has-warn' : '') + '"><b>' + (ne ? 'พบข้อผิดพลาด ' + ne + ' รายการ' : nw ? 'ผ่านการตรวจกฎ มีข้อควรทราบ ' + nw + ' รายการ' : 'ผ่านการตรวจกฎ ไม่พบปัญหา') + '</b>' +
      (issues.length ? '<ul>' + issues.map((x) => '<li class="' + x.level + '">' + esc(x.msg) + '</li>').join('') + '</ul>' : '') +
      (p.status === 'อนุมัติ' ? '<div class="hint">งวดที่อนุมัติแล้วไม่ตรวจสถานะปัจจุบันของกำลังพล/หน่วย</div>' : '') + '</div>' +
      '<div class="jump">' + secs.map((x) => '<a href="#sec-' + x.id + '">' + esc(x.title) + '</a>').join('') + '</div>' + fail + secs.map((x) => x.html).join('');
  }

  /* ---------- กำลังพลและหน่วย ---------- */
  function peopleTable() {
    const d = S.data, q = S.q.trim();
    const rows = d.personnel.filter((p) => (!S.f || p.status === S.f) && (!q || (p.rank + p.name + (p.position || '')).includes(q)));
    return '<table class="data"><thead><tr><th>ยศ ชื่อ สกุล</th><th>ตำแหน่ง</th><th>สถานะ</th><th>วันกลับ</th><th>หมายเหตุ</th><th></th></tr></thead><tbody>' +
      rows.map((p) => '<tr><td>' + esc(p.rank + p.name) + '</td><td>' + esc(p.position) + '</td><td>' + badge(p.status) + '</td><td>' + esc(thDate(p.return_date)) + '</td><td>' + esc(p.note) + '</td><td><button class="btn sm alt" data-act="editPerson" data-id="' + esc(p.id) + '">แก้สถานะ</button></td></tr>').join('') +
      '</tbody></table><p class="hint">แสดง ' + rows.length + ' จาก ' + d.personnel.length + ' นาย</p>';
  }
  function viewPeople() {
    const d = S.data, rd = E.unitReadiness(d, today());
    const members = (u) => [u.p1, u.p2].filter(Boolean).map((id) => { const p = E.person(d, id); return esc(E.pName(d, id)) + (p && p.status !== 'ปฏิบัติงาน' ? ' ' + badge(p.status) : ''); }).join('<br>');
    return '<h1>กำลังพลและหน่วย</h1>' +
      (rd.length ? '<h2>หน่วยที่พักใช้งาน</h2><div class="cards">' + rd.map((r) =>
        '<div class="card ' + (r.ready ? 'ready' : 'notready') + '"><h3>หน่วย ' + esc(r.unit.unit_id) + ' · รถ ' + esc(r.unit.vehicle) + ' ' + (r.ready ? '<span class="badge ok">พร้อมกลับเข้าเวร</span>' : '<span class="badge warn">ยังไม่พร้อม</span>') + '</h3>' +
        r.members.map((m) => '<div>' + esc(m.name) + ' — ' + badge(m.status) + (m.return_date ? ' กลับ ' + esc(thDate(m.return_date)) : '') + '</div>').join('') +
        (r.unit.note ? '<div class="hint">' + esc(r.unit.note) + '</div>' : '') +
        '<div class="row-end"><button class="btn sm" data-act="returnUnit" data-id="' + esc(r.unit.unit_id) + '"' + (r.ready ? '' : ' title="สมาชิกยังไม่พร้อม แต่ยังกดจัดได้"') + '>ดึงกลับเข้าเวร</button></div></div>').join('') + '</div>' : '') +
      '<h2>หน่วยจักรยานยนต์ทั้งหมด (คู่ + รถ)</h2><table class="data"><thead><tr><th>หน่วย</th><th>ผู้ปฏิบัติ</th><th>รถ</th><th>สถานะ</th></tr></thead><tbody>' +
      d.units.map((u) => '<tr><td>' + esc(u.unit_id) + '</td><td>' + members(u) + '</td><td>' + esc(u.vehicle) + '</td><td>' + badge(u.status) + '</td></tr>').join('') + '</tbody></table>' +
      '<h2>กำลังพลทั้งหมด</h2><div class="bar"><input id="q" placeholder="ค้นหาชื่อ/ตำแหน่ง" value="' + esc(S.q) + '"><select id="f"><option value="">ทุกสถานะ</option>' + STATUS.map((s) => '<option' + (S.f === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div><div id="ptable">' + peopleTable() + '</div>';
  }

  function dlgPerson(id) {
    const p = E.person(S.data, id);
    openDlg('<h3>แก้สถานะ: ' + esc(p.rank + p.name) + '</h3>' +
      '<div class="field"><label>สถานะ</label><select id="d_status">' + STATUS.map((s) => '<option' + (p.status === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>วันที่กลับ (ถ้าทราบ)</label><input type="date" id="d_ret" value="' + esc(p.return_date) + '"></div>' +
      '<div class="field"><label>หมายเหตุ</label><input id="d_note" value="' + esc(p.note) + '"></div>' +
      '<div class="row-end"><button class="btn alt" data-act="close">ยกเลิก</button><button class="btn" data-act="savePerson" data-id="' + esc(id) + '">บันทึก</button></div>');
  }

  function dlgReturn(unitId) {
    const d = S.data; S.dlg = { unitId, periodId: S.periodId || (d.periods[0] || {}).period_id, slot: null };
    paintReturn();
  }
  function paintReturn() {
    const d = S.data, st = S.dlg, u = E.unitOf(d, st.unitId);
    const pers = [...d.periods].sort(byStart).reverse();
    const opts = E.slotOptions(d, st.periodId);
    if (!st.slot || !opts.find((o) => o.group + ':' + o.slot === st.slot)) { const f = opts.find((o) => o.free); st.slot = f ? f.group + ':' + f.slot : null; }
    let preview = '';
    if (st.slot) { const [g, s] = st.slot.split(':'); const r = E.opAssignUnit(d, st.periodId, g, s, st.unitId); preview = r.notes.length ? '<ul class="note-list">' + r.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '<p class="hint">ไม่กระทบรายการอื่น</p>'; }
    const per = E.periodOf(d, st.periodId);
    openDlg('<h3>ดึงหน่วย ' + esc(u.unit_id) + ' กลับเข้าเวร</h3><p class="hint">' + esc([u.p1, u.p2].map((i) => E.pName(d, i)).join(' / ')) + ' · รถ ' + esc(u.vehicle) + '</p>' +
      '<div class="field"><label>งวด</label><select data-dlg="period">' + pers.map((p) => '<option value="' + esc(p.period_id) + '"' + (p.period_id === st.periodId ? ' selected' : '') + '>' + esc(p.period_id) + ' (' + esc(p.status) + ')</option>').join('') + '</select></div>' +
      (per && per.status === 'อนุมัติ' ? '<p class="hint" style="color:var(--warn)">งวดนี้อนุมัติแล้ว — การแก้ไขจะเปลี่ยนเอกสารที่ลงนามไปแล้ว แนะนำให้สร้างงวดร่างใหม่ที่แท็บ "งวดเวร"</p>' : '') +
      '<div class="field"><label>ช่องที่จะลง</label><select data-dlg="slot">' + opts.map((o) => '<option value="' + o.group + ':' + esc(o.slot) + '"' + (st.slot === o.group + ':' + o.slot ? ' selected' : '') + '>' + esc(o.label) + ' — ' + (o.free ? (o.current ? 'ว่าง (' + esc(o.current.replace('COVER:', 'ครอบคลุมโดย ')) + ')' : 'ว่าง') : 'มีหน่วย ' + esc(o.current) + ' (จะถูกแทนที่)') + '</option>').join('') + '</select></div>' +
      '<b>ผลที่จะเกิดขึ้น</b>' + preview +
      '<div class="row-end"><button class="btn alt" data-act="close">ยกเลิก</button><button class="btn" data-act="doReturn"' + (st.slot ? '' : ' disabled') + '>ยืนยัน</button></div>');
  }

  /* ---------- งวดเวร ---------- */
  function viewPeriods() {
    const d = S.data, pers = [...d.periods].sort(byStart);
    return '<h1>งวดเวร</h1><p class="hint">งวดแบ่งตามวันเปลี่ยนผลัด คือ วันที่ ๑–๑๕ และ ๑๖–สิ้นเดือน</p>' +
      '<table class="data"><thead><tr><th>งวด</th><th>ช่วงวันที่</th><th>ผู้ลงนาม</th><th>สถานะ</th><th></th></tr></thead><tbody>' +
      pers.map((p) => '<tr><td>' + esc(p.period_id) + '</td><td>' + R.rangeLabel(p) + '</td><td>' + esc(E.pName(d, p.signer)) + '</td><td>' + badge(p.status) + '</td><td>' +
        '<button class="btn sm alt" data-act="toggleStatus" data-id="' + esc(p.period_id) + '">' + (p.status === 'อนุมัติ' ? 'ถอนกลับเป็นร่าง' : 'อนุมัติ') + '</button> ' +
        '<button class="btn sm" data-act="cloneDlg" data-id="' + esc(p.period_id) + '">สร้างงวดถัดไปจากงวดนี้</button></td></tr>').join('') + '</tbody></table>' +
      '<p class="hint">การสร้างงวดถัดไปจะคัดลอกการจัดช่องและรายชื่อเวรทั้งหมด เป็นงวดสถานะ "ร่าง" ให้แก้ไขต่อใน Google Sheet แล้วจึงอนุมัติ</p>';
  }
  function dlgClone(fromId) {
    const p = E.periodOf(S.data, fromId), n = E.nextPeriodDates(p), [y, m, dd] = n.start.split('-');
    const id = (Number(y) + 543) + '-' + m + '-' + (dd === '01' ? 'A' : 'B');
    openDlg('<h3>สร้างงวดถัดไปจาก ' + esc(fromId) + '</h3>' +
      '<div class="field"><label>รหัสงวดใหม่</label><input id="c_id" value="' + id + '"></div>' +
      '<div class="field"><label>วันที่เริ่ม</label><input type="date" id="c_s" value="' + n.start + '"></div>' +
      '<div class="field"><label>วันที่สิ้นสุด</label><input type="date" id="c_e" value="' + n.end + '"></div>' +
      '<div class="row-end"><button class="btn alt" data-act="close">ยกเลิก</button><button class="btn" data-act="doClone" data-id="' + esc(fromId) + '">สร้าง</button></div>');
  }

  /* ---------- เชื่อมต่อ ---------- */
  function viewConnect() {
    const c = Api.conf();
    return '<h1>เชื่อมต่อข้อมูล</h1>' +
      '<div class="card"><b>' + (Api.isDemo() ? 'โหมดสาธิต — ใช้ข้อมูลตัวอย่าง ไม่เชื่อมต่อ Google Sheet' : 'เชื่อมต่อ Google Sheet แล้ว') + '</b>' +
      '<div class="field"><label>Web App URL (Google Apps Script, ลงท้าย /exec)</label><input id="s_url" value="' + esc(c.url) + '" placeholder="https://script.google.com/macros/s/…/exec"></div>' +
      '<div class="field"><label>รหัสเข้าใช้ (API token)</label><input id="s_tok" type="password" value="' + esc(c.token) + '" autocomplete="off"></div>' +
      '<div class="row-end"><button class="btn alt" data-act="useDemo">กลับไปโหมดสาธิต</button><button class="btn" data-act="saveConn">บันทึกและทดสอบ</button></div></div>' +
      '<p class="hint">URL และรหัสเก็บไว้ในเบราว์เซอร์เครื่องนี้เท่านั้น (ไม่ถูกส่งไปที่ GitHub) ข้อมูลกำลังพลอยู่ใน Google Sheet ของหน่วย ไม่อยู่ในโค้ดบน GitHub</p>';
  }

  /* ---------- วาดหน้า ---------- */
  function render() {
    $('#mode').textContent = Api.isDemo() ? 'โหมดสาธิต' : 'เชื่อมต่อ Google Sheet';
    document.querySelectorAll('.rail button').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view));
    const v = { schedule: viewSchedule, people: viewPeople, periods: viewPeriods, connect: viewConnect }[S.view];
    $('#main').innerHTML = S.data || S.view === 'connect' ? v() : '<p class="muted pad">ไม่มีข้อมูล</p>';
  }

  /* ---------- เหตุการณ์ ---------- */
  document.addEventListener('click', (ev) => {
    const nav = ev.target.closest('.rail button'); if (nav) { S.view = nav.dataset.view; return render(); }
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id, act = b.dataset.act, d = S.data;
    if (act === 'print') return window.print();
    if (act === 'close') return closeDlg();
    if (act === 'editPerson') return dlgPerson(id);
    if (act === 'savePerson') return run(E.opSetPerson(id, $('#d_status').value, $('#d_ret').value, $('#d_note').value), 'บันทึกสถานะแล้ว');
    if (act === 'returnUnit') return dlgReturn(id);
    if (act === 'doReturn') { const [g, s] = S.dlg.slot.split(':'); return run(E.opAssignUnit(d, S.dlg.periodId, g, s, S.dlg.unitId).ops, 'ดึงหน่วยกลับเข้าเวรแล้ว'); }
    if (act === 'toggleStatus') { const p = E.periodOf(d, id); return run([{ op: 'upsert', tab: 'Periods', key: { period_id: id }, values: { status: p.status === 'อนุมัติ' ? 'ร่าง' : 'อนุมัติ' } }], 'เปลี่ยนสถานะงวดแล้ว'); }
    if (act === 'cloneDlg') return dlgClone(id);
    if (act === 'doClone') {
      const nid = $('#c_id').value.trim(), s = $('#c_s').value, e = $('#c_e').value;
      if (!nid || !s || !e || e < s) return toast('กรอกรหัสงวดและช่วงวันที่ให้ถูกต้อง', true);
      if (E.periodOf(d, nid)) return toast('มีรหัสงวดนี้อยู่แล้ว', true);
      S.periodId = nid; S.view = 'schedule';
      return run(E.opClonePeriod(d, id, nid, s, e), 'สร้างงวด ' + nid + ' แล้ว');
    }
    if (act === 'saveConn') {
      Api.save($('#s_url').value, $('#s_tok').value);
      return Api.load().then((x) => { S.data = x; S.periodId = null; render(); toast(Api.isDemo() ? 'ใช้โหมดสาธิต' : 'เชื่อมต่อสำเร็จ'); }).catch((e) => toast('เชื่อมต่อไม่สำเร็จ: ' + e.message, true));
    }
    if (act === 'useDemo') { Api.clear(); return Api.load().then((x) => { S.data = x; S.periodId = null; render(); toast('กลับสู่โหมดสาธิต'); }); }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'periodSel') { S.periodId = t.value; render(); }
    if (t.id === 'f') { S.f = t.value; $('#ptable').innerHTML = peopleTable(); }
    if (t.dataset.dlg === 'period') { S.dlg.periodId = t.value; S.dlg.slot = null; paintReturn(); }
    if (t.dataset.dlg === 'slot') { S.dlg.slot = t.value; paintReturn(); }
  });
  document.addEventListener('input', (ev) => { if (ev.target.id === 'q') { S.q = ev.target.value; $('#ptable').innerHTML = peopleTable(); } });

  Api.load().then((x) => { S.data = x; render(); }).catch((e) => { $('#main').innerHTML = '<div class="checks has-err"><b>โหลดข้อมูลไม่สำเร็จ</b><br>' + esc(e.message) + '<br>ตรวจที่แท็บ "เชื่อมต่อข้อมูล"</div>'; S.view = 'connect'; document.querySelectorAll('.rail button').forEach((b) => b.classList.toggle('on', b.dataset.view === 'connect')); });
})();
