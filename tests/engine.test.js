const test = require('node:test');
const assert = require('node:assert');
const E = require('../docs/js/engine.js');
const R = require('../docs/js/render.js');
const fresh = () => JSON.parse(JSON.stringify(require('../docs/demo-data.json')));
const A = '2569-12-A', B = '2569-12-B';

test('วงรอบรถยนต์ 8 วัน ต่อเนื่องข้ามงวด', () => {
  const d = fresh(), a = E.buildSchedule(d, A), b = E.buildSchedule(d, B);
  assert.deepStrictEqual(a.days[0].units, [4, 1, 2]);      // 1 ธ.ค.
  assert.deepStrictEqual(a.days[8].units, [4, 1, 2]);      // 9 ธ.ค. (รอบที่ 2)
  assert.deepStrictEqual(a.days[14].units, [1, 2, 3]);     // 15 ธ.ค.
  assert.deepStrictEqual(b.days[0].units, [1, 2, 3]);      // 16 ธ.ค.
  assert.deepStrictEqual(b.days[15].units, [1, 2, 3]);     // 31 ธ.ค.
});

test('จัดแถวตามวันในวงรอบเหมือนเอกสารเดิม ("16,24")', () => {
  const g = E.groupByCycleDay(E.buildSchedule(fresh(), B).days);
  assert.strictEqual(g.length, 8);
  assert.deepStrictEqual(g[0].dates, ['2026-12-16', '2026-12-24']);
  assert.deepStrictEqual(g[7].dates, ['2026-12-23', '2026-12-31']);
});

test('จักรยานยนต์ผูกกับชุดรถยนต์ 1:1', () => {
  const s = E.buildSchedule(fresh(), B);
  assert.deepStrictEqual(s.days[1].moto, [['127', '128'], ['121', '122'], ['123', '124']]); // 17 ธ.ค.
});

test('ประชาสัมพันธ์: เฉพาะวันทำการ เว้นวันหยุด', () => {
  const dates = (id) => E.buildSchedule(fresh(), id).duties.PR.perDate.map((x) => Number(x.date.slice(8)));
  assert.deepStrictEqual(dates(A), [1, 2, 3, 4, 8, 9, 11, 14, 15]);
  assert.deepStrictEqual(dates(B), [16, 17, 18, 21, 22, 23, 24, 25, 28, 29, 30]);
});

test('เวรหมุน 3 คน และเวรคนเดียว', () => {
  const d = fresh();
  const a = E.buildSchedule(d, A).duties.DESK.perDate, b = E.buildSchedule(d, B).duties.DESK.perDate;
  assert.strictEqual(new Set(a.map((x) => x.id)).size, 1);
  assert.deepStrictEqual(b.slice(0, 4).map((x) => x.id), [b[0].id, b[1].id, b[2].id, b[0].id]);
  assert.strictEqual(new Set(b.map((x) => x.id)).size, 3);
});

test('โหมด monthly เริ่มวงรอบใหม่ทุกวันที่ 1', () => {
  assert.strictEqual(E.cycleIndex('2027-01-01', 3, 'monthly', ''), 0);
  assert.strictEqual(E.cycleIndex('2027-01-01', 3, 'continuous', '2026-12-01'), 1); // 31 วันหลังวันอ้างอิง
});

test('งวดที่อนุมัติแล้วผ่านการตรวจกฎ', () => {
  const d = fresh();
  assert.deepStrictEqual(E.validate(d, A, '2026-12-14'), []);
  assert.deepStrictEqual(E.validate(d, B, '2026-12-14'), []);
});

test('สร้างงวดถัดไป: วันที่ถูกต้อง', () => {
  const d = fresh();
  assert.deepStrictEqual(E.nextPeriodDates(E.periodOf(d, A)), { start: '2026-12-16', end: '2026-12-31' });
  assert.deepStrictEqual(E.nextPeriodDates(E.periodOf(d, B)), { start: '2027-01-01', end: '2027-01-15' });
  assert.deepStrictEqual(E.nextPeriodDates({ start: '2027-02-01', end: '2027-02-15' }), { start: '2027-02-16', end: '2027-02-28' });
});

test('คัดลอกงวด → ตรวจพบผู้ไปอบรมที่ยังถูกจัดเวร', () => {
  const d = fresh();
  E.applyOps(d, E.opClonePeriod(d, B, '2570-01-A', '2027-01-01', '2027-01-15'));
  assert.strictEqual(E.periodOf(d, '2570-01-A').status, 'ร่าง');
  assert.deepStrictEqual(E.validate(d, '2570-01-A', '2027-01-01'), []);
  const victim = E.list(d.assignments.find((a) => a.period_id === '2570-01-A' && a.group === 'CAR' && a.slot === '2').ref)[0];
  E.applyOps(d, E.opSetPerson(victim, 'อบรม', '', ''));
  const errs = E.validate(d, '2570-01-A', '2027-01-01').filter((x) => x.level === 'error');
  assert.ok(errs.some((x) => x.msg.includes('อบรม')));
});

test('ดึงคู่ที่กลับจากอบรมเข้าเวร และถอนคนที่ยืมตัวออกจากรถยนต์', () => {
  const d = fresh();
  const resting = d.units.filter((u) => u.status === 'พักใช้งาน');
  assert.strictEqual(resting.length, 2);
  assert.ok(E.unitReadiness(d, '2026-12-14').every((r) => !r.ready)); // ยังไม่กลับ
  // วันที่ผู้ไปอบรมกลับ
  d.personnel.filter((p) => p.status === 'อบรม').forEach((p) => E.applyOps(d, E.opSetPerson(p.id, 'ปฏิบัติงาน', '', '')));
  assert.ok(E.unitReadiness(d, '2027-03-01').every((r) => r.ready));
  E.applyOps(d, E.opClonePeriod(d, B, '2570-01-A', '2027-01-01', '2027-01-15'));
  const borrowed = resting.find((u) => d.assignments.some((a) => a.period_id === '2570-01-A' && a.group === 'CAR' && (E.list(a.ref).includes(u.p1) || E.list(a.ref).includes(u.p2))));
  assert.ok(borrowed, 'ต้องมีหน่วยที่สมาชิกถูกยืมตัวไปรถยนต์');
  const slot = E.slotOptions(d, '2570-01-A').find((o) => o.group === 'Z304' && o.free);
  const r = E.opAssignUnit(d, '2570-01-A', slot.group, slot.slot, borrowed.unit_id);
  assert.ok(r.notes.some((n) => n.includes('ออกจากรถยนต์')));
  E.applyOps(d, r.ops);
  assert.strictEqual(E.unitOf(d, borrowed.unit_id).status, 'ใช้งาน');
  const errs = E.validate(d, '2570-01-A', '2027-01-01').filter((x) => x.level === 'error');
  assert.deepStrictEqual(errs.map((x) => x.msg), []);
});

test('ตรวจพบคนซ้ำสองช่อง และช่องว่าง', () => {
  const d = fresh();
  E.applyOps(d, E.opClonePeriod(d, B, 'X', '2027-01-01', '2027-01-15'));
  const c1 = d.assignments.find((a) => a.period_id === 'X' && a.group === 'CAR' && a.slot === '1');
  const c2 = d.assignments.find((a) => a.period_id === 'X' && a.group === 'CAR' && a.slot === '2');
  c2.ref += ',' + E.list(c1.ref)[0];
  E.applyOps(d, [{ op: 'delete', tab: 'Assignments', key: { period_id: 'X', group: 'MOTO', slot: '125' } }]);
  const msgs = E.validate(d, 'X', '2027-01-01').map((x) => x.msg).join('\n');
  assert.match(msgs, /ซ้ำหลายที่/);
  assert.match(msgs, /125 ยังไม่มีคู่ปฏิบัติ/);
});

test('เอกสาร: มีครบ 8 ส่วน เลขไทย ไม่มี undefined/NaN', () => {
  const secs = R.sections(fresh(), B);
  assert.strictEqual(secs.length, 8);
  const html = secs.map((s) => s.html).join('');
  assert.ok(html.includes('๑๖,๒๔ ธันวาคม ๒๕๖๙'));
  assert.ok(html.includes('๑๖ - ๓๑ ธันวาคม ๒๕๖๙'));
  assert.ok(!/undefined|NaN/.test(html));
  assert.ok(!html.includes('{{SUP'));
});
