/* แกนคำนวณตารางเวรสายตรวจ — ฟังก์ชันล้วน ไม่แตะ DOM ใช้ได้ทั้งเบราว์เซอร์และ Node */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- วันที่ (ใช้เลขวันแบบ UTC เพื่อตัดปัญหาเขตเวลา) ---------- */
  const DAY = 86400000;
  const dn = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const mod = (a, n) => ((a % n) + n) % n;
  const dow = (s) => new Date(dn(s) * DAY).getUTCDay(); // 0 = อาทิตย์
  const range = (a, b) => { const o = []; for (let i = dn(a); i <= dn(b); i++) o.push(iso(i)); return o; };
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1..12
  const list = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

  /* ---------- การเข้าถึงข้อมูล ---------- */
  const cfgMap = (d) => Object.fromEntries((d.config || []).map((r) => [r.key, r.value]));
  const person = (d, id) => (d.personnel || []).find((p) => p.id === id);
  const unitOf = (d, id) => (d.units || []).find((u) => u.unit_id === id);
  const periodOf = (d, id) => (d.periods || []).find((p) => p.period_id === id);
  const pName = (d, id) => { const p = person(d, id); return p ? p.rank + p.name : '(ไม่พบ ' + id + ')'; };
  const pFull = (d, id) => { const p = person(d, id); return p ? p.rank + p.name + (p.position ? ' ' + p.position : '') : '(ไม่พบ ' + id + ')'; };

  /* ---------- วงรอบ ---------- */
  // mode 'continuous' = นับต่อเนื่องจากวันอ้างอิง, 'monthly' = เริ่มใหม่ทุกวันที่ 1 ของเดือน
  function cycleIndex(date, n, mode, anchor) {
    if (mode === 'monthly') return mod(Number(date.slice(8, 10)) - 1, n);
    return mod(dn(date) - dn(anchor), n);
  }
  const parsePattern = (s) => String(s).split(';').map((x) => x.split('-').map(Number));
  const parseCalls = (s) => Object.fromEntries(String(s).split(';').map((x) => { const [k, v] = x.split(':'); return [Number(k), v.split(',').map((c) => c.trim())]; }));
  const isCover = (ref) => String(ref || '').startsWith('COVER:');

  /* ---------- สร้างตารางทั้งงวด ---------- */
  function buildSchedule(d, periodId) {
    const period = periodOf(d, periodId);
    if (!period) throw new Error('ไม่พบงวด ' + periodId);
    const cfg = cfgMap(d);
    const pattern = parsePattern(cfg.CYCLE_PATTERN);
    const calls = parseCalls(cfg.UNIT_CALLSIGNS);
    const mode = cfg.CYCLE_MODE || 'continuous';
    const dates = range(period.start, period.end);
    const asg = (d.assignments || []).filter((a) => a.period_id === periodId);
    const holidays = new Set((d.holidays || []).map((h) => h.date));

    const days = dates.map((date) => {
      const ci = cycleIndex(date, pattern.length, mode, cfg.CYCLE_ANCHOR);
      const units = pattern[ci];
      return { date, cycleDay: ci + 1, units, moto: units.map((u) => calls[u]) };
    });

    const crews = {}, moto = {}, z304 = {};
    asg.forEach((a) => {
      if (a.group === 'CAR') crews[a.slot] = list(a.ref);
      if (a.group === 'MOTO') moto[a.slot] = a.ref;
      if (a.group === 'Z304') z304[a.slot] = a.ref;
    });

    const duties = {};
    (d.duties || []).filter((x) => x.period_id === periodId).forEach((x) => {
      const order = list(x.order);
      const perDate = dates.map((date) => {
        if (!order.length) return { date, id: null };
        if (x.duty === 'PR') {
          const w = dow(date);
          if (w === 0 || w === 6 || holidays.has(date)) return null; // ไม่มีเวรวันหยุด
        }
        const i = cycleIndex(date, order.length, x.mode || 'continuous', x.anchor || period.start);
        return { date, id: order[i] };
      }).filter(Boolean);
      duties[x.duty] = { order, mode: x.mode, anchor: x.anchor, perDate };
    });

    return { period, days, crews, moto, z304, duties, calls, pattern };
  }

  // จัดแถวตามวันในวงรอบ เช่น "16,24" (เรียงตามวันที่ปรากฏก่อน)
  function groupByCycleDay(days) {
    const g = new Map();
    days.forEach((x) => { if (!g.has(x.cycleDay)) g.set(x.cycleDay, { cycleDay: x.cycleDay, dates: [], units: x.units, moto: x.moto }); g.get(x.cycleDay).dates.push(x.date); });
    return [...g.values()];
  }
  // จัดกลุ่มรายการต่อคนตามลำดับที่ปรากฏ เช่น สายตรวจตำบล
  function groupByPerson(perDate) {
    const g = new Map();
    perDate.forEach((x) => { if (!g.has(x.id)) g.set(x.id, []); g.get(x.id).push(x.date); });
    return [...g.entries()].map(([id, dates]) => ({ id, dates }));
  }

  /* ---------- ตรวจกฎ ---------- */
  function validate(d, periodId, today) {
    const out = [];
    const E = (m) => out.push({ level: 'error', msg: m });
    const W = (m) => out.push({ level: 'warn', msg: m });
    const period = periodOf(d, periodId);
    if (!period) return [{ level: 'error', msg: 'ไม่พบงวด ' + periodId }];
    if (!period.start || !period.end || dn(period.end) < dn(period.start)) E('วันที่เริ่ม/สิ้นสุดของงวดไม่ถูกต้อง');
    (d.periods || []).filter((p) => p.period_id !== periodId && p.start && p.end).forEach((p) => {
      if (dn(p.start) <= dn(period.end) && dn(period.start) <= dn(p.end)) E('ช่วงวันที่ซ้อนกับงวด ' + p.period_id);
    });
    if (!person(d, period.signer)) E('ยังไม่ได้ระบุผู้ลงนาม');
    if (period.supervisor2 && !person(d, period.supervisor2)) E('ไม่พบผู้ควบคุมชั้นที่สอง');

    const draft = period.status !== 'อนุมัติ'; // งวดที่อนุมัติแล้วถือเป็นบันทึกในอดีต ไม่ตรวจสถานะปัจจุบันของคน/หน่วย
    const asg = (d.assignments || []).filter((a) => a.period_id === periodId);
    const where = new Map(); // personId -> ["ชุดที่ 1 รถยนต์", ...]
    const use = (id, label) => { if (!where.has(id)) where.set(id, []); where.get(id).push(label); };
    const cfg = cfgMap(d);
    const nUnits = parsePattern(cfg.CYCLE_PATTERN || '1').flat().reduce((m, x) => Math.max(m, x), 0);
    const calls = parseCalls(cfg.UNIT_CALLSIGNS || '');

    for (let s = 1; s <= nUnits; s++) {
      const car = asg.find((a) => a.group === 'CAR' && String(a.slot) === String(s));
      if (!car || !list(car.ref).length) E('รถยนต์ ชุดที่ ' + s + ' ไม่มีกำลังพล');
      else {
        if (list(car.ref).length < 2) W('รถยนต์ ชุดที่ ' + s + ' มีกำลังพลน้อยกว่า 2 นาย');
        list(car.ref).forEach((id) => use(id, 'รถยนต์ชุด ' + s));
      }
      const z = asg.find((a) => a.group === 'Z304' && String(a.slot) === String(s));
      if (!z || !z.ref) E('เขต 304 ชุดที่ ' + s + ' ยังไม่ระบุผู้ปฏิบัติ');
    }
    Object.values(calls).flat().forEach((c) => {
      if (!asg.find((a) => a.group === 'MOTO' && String(a.slot) === c && a.ref)) E('จักรยานยนต์ ' + c + ' ยังไม่มีคู่ปฏิบัติ');
    });
    asg.filter((a) => (a.group === 'MOTO' || a.group === 'Z304') && a.ref && !isCover(a.ref)).forEach((a) => {
      const u = unitOf(d, a.ref);
      const label = a.group === 'MOTO' ? 'จยย.' + a.slot : 'เขต 304 ชุด ' + a.slot;
      if (!u) return E(label + ': ไม่พบหน่วย ' + a.ref);
      if (draft && u.status === 'พักใช้งาน') E(label + ': หน่วย ' + u.unit_id + ' อยู่ในสถานะพักใช้งาน');
      [u.p1, u.p2].filter(Boolean).forEach((id) => use(id, label));
    });
    // ทะเบียนรถซ้ำ
    const veh = new Map();
    asg.filter((a) => a.group !== 'CAR' && a.ref && !isCover(a.ref)).forEach((a) => {
      const u = unitOf(d, a.ref); if (!u || !u.vehicle) return;
      if (veh.has(u.vehicle) && veh.get(u.vehicle) !== a.ref) W('รถหมายเลข ' + u.vehicle + ' ถูกใช้โดยหลายหน่วย');
      veh.set(u.vehicle, a.ref);
    });
    // คนอยู่หลายที่
    where.forEach((labels, id) => {
      const uniq = [...new Set(labels)];
      if (uniq.length > 1) E(pName(d, id) + ' ถูกจัดซ้ำหลายที่: ' + uniq.join(', '));
    });
    // สถานะบุคคล
    const bad = new Set();
    const checkStatus = (id, label) => {
      const p = person(d, id); if (!p) return E(label + ': ไม่พบรหัสบุคคล ' + id);
      if (p.status && p.status !== 'ปฏิบัติงาน' && !bad.has(id + label)) {
        bad.add(id + label);
        const back = p.return_date ? ' (กลับ ' + p.return_date + ')' : '';
        if (p.return_date && dn(p.return_date) > dn(period.start) && dn(p.return_date) <= dn(period.end)) W(pName(d, id) + ' อยู่ในสถานะ' + p.status + back + ' และจะกลับกลางงวด — ' + label);
        else if (!p.return_date || dn(p.return_date) > dn(period.start)) E(pName(d, id) + ' อยู่ในสถานะ' + p.status + back + ' แต่ถูกจัดเวร — ' + label);
      }
    };
    if (draft) where.forEach((labels, id) => checkStatus(id, labels[0]));
    // เวรอื่น ๆ
    (d.duties || []).filter((x) => x.period_id === periodId).forEach((x) => {
      const order = list(x.order);
      if (!order.length) E('เวร ' + x.duty + ' ยังไม่มีรายชื่อ');
      if (draft) order.forEach((id) => checkStatus(id, 'เวร ' + x.duty));
    });
    if (today) {
      (d.personnel || []).filter((p) => p.status === 'อบรม' && p.return_date && dn(p.return_date) >= dn(today) && dn(p.return_date) - dn(today) <= 14)
        .forEach((p) => W(pName(d, p.id) + ' จะกลับจากอบรมวันที่ ' + p.return_date + ' (ภายใน 14 วัน)'));
    }
    return out;
  }

  /* ---------- หน่วยที่พร้อมกลับ / ช่องที่รองรับ ---------- */
  function unitReadiness(d, today) {
    return (d.units || []).filter((u) => u.status === 'พักใช้งาน').map((u) => {
      const members = [u.p1, u.p2].filter(Boolean).map((id) => {
        const p = person(d, id);
        const ok = p && (p.status === 'ปฏิบัติงาน' || (p.return_date && today && dn(p.return_date) <= dn(today)));
        return { id, name: pName(d, id), status: p ? p.status : '?', return_date: p ? p.return_date : '', ready: !!ok };
      });
      return { unit: u, members, ready: members.every((m) => m.ready) };
    });
  }
  function slotOptions(d, periodId) {
    const cfg = cfgMap(d);
    const asg = (d.assignments || []).filter((a) => a.period_id === periodId);
    const opts = [];
    Object.values(parseCalls(cfg.UNIT_CALLSIGNS)).flat().forEach((c) => {
      const a = asg.find((x) => x.group === 'MOTO' && String(x.slot) === c);
      opts.push({ group: 'MOTO', slot: c, label: 'จยย. ' + c, current: a && a.ref, free: !a || !a.ref });
    });
    asg.filter((a) => a.group === 'Z304').sort((a, b) => a.slot - b.slot).forEach((a) => {
      opts.push({ group: 'Z304', slot: String(a.slot), label: 'เขต 304 ชุดที่ ' + a.slot, current: a.ref, free: !a.ref || isCover(a.ref) });
    });
    return opts;
  }

  /* ---------- การแก้ไขข้อมูล = ชุดคำสั่ง upsert/delete (ใช้ได้ทั้ง Google Sheet และโหมดสาธิต) ---------- */
  const KEYS = { Personnel: ['id'], Units: ['unit_id'], Periods: ['period_id'], Assignments: ['period_id', 'group', 'slot'], Duties: ['period_id', 'duty'], Holidays: ['date'], Config: ['key'], Texts: ['key'] };
  const COLL = { Personnel: 'personnel', Units: 'units', Periods: 'periods', Assignments: 'assignments', Duties: 'duties', Holidays: 'holidays', Config: 'config', Texts: 'texts' };
  function applyOps(d, ops) {
    ops.forEach((o) => {
      const arr = d[COLL[o.tab]]; if (!arr) throw new Error('ไม่รู้จักแท็บ ' + o.tab);
      const idx = arr.findIndex((r) => Object.keys(o.key).every((k) => String(r[k]) === String(o.key[k])));
      if (o.op === 'delete') { if (idx >= 0) arr.splice(idx, 1); }
      else if (idx >= 0) Object.assign(arr[idx], o.values || {});
      else arr.push(Object.assign({}, o.key, o.values || {}));
    });
    return d;
  }

  const opSetPerson = (id, status, return_date, note) => [{ op: 'upsert', tab: 'Personnel', key: { id }, values: { status, return_date: return_date || '', note: note || '' } }];

  // ดึงหน่วยกลับเข้าเวร: ลงช่อง + ปรับสถานะหน่วย + ถอนสมาชิกออกจากชุดรถยนต์ที่ยืมตัวไว้ในงวดนั้น
  function opAssignUnit(d, periodId, group, slot, unitId) {
    const u = unitOf(d, unitId); const ops = []; const notes = [];
    const cur = (d.assignments || []).find((a) => a.period_id === periodId && a.group === group && String(a.slot) === String(slot));
    if (cur && cur.ref && cur.ref !== unitId && !isCover(cur.ref)) notes.push('หน่วย ' + cur.ref + ' จะถูกแทนที่ในช่องนี้');
    ops.push({ op: 'upsert', tab: 'Assignments', key: { period_id: periodId, group, slot: String(slot) }, values: { ref: unitId } });
    (d.assignments || []).filter((a) => a.period_id === periodId && a.group === 'CAR').forEach((a) => {
      const crew = list(a.ref); const keep = crew.filter((id) => id !== u.p1 && id !== u.p2);
      if (keep.length !== crew.length) {
        ops.push({ op: 'upsert', tab: 'Assignments', key: { period_id: periodId, group: 'CAR', slot: String(a.slot) }, values: { ref: keep.join(',') } });
        crew.filter((id) => !keep.includes(id)).forEach((id) => notes.push(pName(d, id) + ' ออกจากรถยนต์ชุด ' + a.slot + ' (เหลือ ' + keep.length + ' นาย)'));
      }
    });
    if (u.status !== 'ใช้งาน') ops.push({ op: 'upsert', tab: 'Units', key: { unit_id: unitId }, values: { status: 'ใช้งาน' } });
    return { ops, notes };
  }

  function nextPeriodDates(period) {
    const [y, m] = period.end.split('-').map(Number);
    if (Number(period.end.slice(8)) <= 15) return { start: iso(dn(period.end) + 1), end: iso(dn(period.end) + 1 + lastDay(y, m) - 16) };
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    const p = (n) => String(n).padStart(2, '0');
    return { start: ny + '-' + p(nm) + '-01', end: ny + '-' + p(nm) + '-15' };
  }
  function opClonePeriod(d, fromId, newId, start, end) {
    const src = periodOf(d, fromId); const ops = [];
    ops.push({ op: 'upsert', tab: 'Periods', key: { period_id: newId }, values: { start, end, signer: src.signer, signer_title: src.signer_title || '', supervisor2: src.supervisor2 || '', supervisor_daily: src.supervisor_daily || '', status: 'ร่าง', note: 'คัดลอกจาก ' + fromId } });
    (d.assignments || []).filter((a) => a.period_id === fromId).forEach((a) =>
      ops.push({ op: 'upsert', tab: 'Assignments', key: { period_id: newId, group: a.group, slot: String(a.slot) }, values: { ref: a.ref, note: a.note || '' } }));
    (d.duties || []).filter((x) => x.period_id === fromId).forEach((x) => {
      // เวรประจำวันที่เดิน "ต่อเนื่อง" ใช้วันอ้างอิงเดิมต่อไปได้ ยกเว้นเวรที่ผูกกับต้นงวด (DESK) ให้ตั้งใหม่
      const anchor = x.duty === 'DESK' ? start : x.anchor;
      ops.push({ op: 'upsert', tab: 'Duties', key: { period_id: newId, duty: x.duty }, values: { order: x.order, mode: x.mode, anchor, note: x.note || '' } });
    });
    return ops;
  }

  return { dn, iso, dow, range, lastDay, list, cfgMap, person, unitOf, periodOf, pName, pFull, cycleIndex, parsePattern, parseCalls, isCover,
    buildSchedule, groupByCycleDay, groupByPerson, validate, unitReadiness, slotOptions, applyOps, KEYS, opSetPerson, opAssignUnit, nextPeriodDates, opClonePeriod };
});
