/* สร้าง HTML ของเอกสารตารางเวรตามรูปแบบหนังสือราชการเดิม */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.Render = factory(root.Engine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const th = (s) => String(s).replace(/\d/g, (c) => '๐๑๒๓๔๕๖๗๘๙'[c]);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ymd = (s) => { const [y, m, d] = s.split('-').map(Number); return { y: y + 543, m, d }; };
  // "16,24 ธันวาคม ๒๕๖๙"
  const dateLabel = (dates) => { const f = ymd(dates[0]); return th(dates.map((x) => ymd(x).d).join(',') + ' ' + MONTHS[f.m - 1] + ' ' + f.y); };
  const rangeLabel = (p) => { const a = ymd(p.start), b = ymd(p.end); return th(a.m === b.m ? a.d + ' - ' + b.d + ' ' + MONTHS[a.m - 1] + ' ' + a.y : a.d + ' ' + MONTHS[a.m - 1] + ' - ' + b.d + ' ' + MONTHS[b.m - 1] + ' ' + b.y); };

  const table = (head, rows, cls) => '<table class="' + (cls || '') + '"><thead>' + head + '</thead><tbody>' + rows.join('') + '</tbody></table>';
  const tr = (cells) => '<tr>' + cells.map((c) => '<td>' + c + '</td>').join('') + '</tr>';

  function notes(d, key, period) {
    const t = (d.texts || []).find((x) => x.key === key); if (!t || !t.text) return '';
    const fill = (s) => s.replace(/\{\{SUP2\}\}/g, E.pFull(d, period.supervisor2)).replace(/\{\{SUP_DAILY\}\}/g, E.pFull(d, period.supervisor_daily));
    return '<div class="notes">' + t.text.split('\n').filter(Boolean).map((l) => '<p>' + esc(fill(l)) + '</p>').join('') + '</div>';
  }

  function sign(d, period) {
    const p = E.person(d, period.signer);
    return '<div class="sign"><p>ตรวจแล้วถูกต้อง</p><p class="gap"></p><p>' + esc(p ? p.rank : '') + '</p><p>( ' + esc(p ? p.name : '') + ' )</p><p>' +
      esc(period.signer_title || (p && p.position) || '') + '</p></div>';
  }
  const page = (id, title, period, body, d, extra) =>
    '<section class="sheet" id="sec-' + id + '"><h2>' + esc(title) + '</h2><h3>ระหว่างวันที่ ' + rangeLabel(period) + '</h3>' + body + sign(d, period) + (extra || '') + '</section>';

  const shiftHead = '<tr><th>วัน เดือน ปี</th><th>เวลา ๐๘.๐๑-๑๖.๐๐ น.</th><th>เวลา ๑๖.๐๑-๒๔.๐๐ น.</th><th>เวลา ๐๐.๐๑-๐๘.๐๐ น. ของวันรุ่งขึ้น</th></tr>';
  const simpleHead = (cols) => '<tr>' + cols.map((c) => '<th>' + c + '</th>').join('') + '</tr>';

  function sections(d, periodId) {
    const s = E.buildSchedule(d, periodId), p = s.period, nm = (id) => esc(E.pName(d, id));
    const out = [];
    const perDay = (key) => (s.duties[key] ? s.duties[key].perDate : []);

    // 1. เวรงานป้องกันปราบปราม
    out.push({ id: 'desk', title: 'เวรงานป้องกันปราบปราม', html: page('desk', 'ตารางปฏิบัติหน้าที่เวรงานป้องกันปราบปราม', p,
      table(simpleHead(['วัน เดือน ปี', 'ยศ ชื่อ สกุล', 'ตำแหน่ง']), perDay('DESK').map((x) => { const q = E.person(d, x.id); return tr([dateLabel([x.date]), nm(x.id), esc(q ? q.position : '')]); })), d) });

    // 2. รถยนต์
    const groups = E.groupByCycleDay(s.days);
    const crewRows = [1, 2, 3, 4].map((u) => tr(['ชุดที่ ' + th(u), (s.crews[u] || []).map(nm).join('<br>')]));
    const carCycle = table(shiftHead, groups.map((g) => tr([dateLabel(g.dates), ...g.units.map((u) => 'ชุดที่ ' + th(u))])));
    out.push({ id: 'car', title: 'สายตรวจรถยนต์', html: page('car', 'ตารางการจัดหน้าที่สายตรวจรถยนต์', p,
      '<h4>๑. ทำหน้าที่ร้อยเวรงานป้องกันปราบปราม (ร้อยเวร ๒๐) และสายตรวจรถยนต์</h4>' + table(simpleHead(['ชุดที่', 'เจ้าหน้าที่ตำรวจผู้ปฏิบัติ']), crewRows) +
      '<h4>๒. การปฏิบัติหน้าที่ของชุด ในแต่ละห้วงเวลา</h4>' + carCycle + notes(d, 'CAR_NOTES', p), d) });

    // 3. จักรยานยนต์
    const motoRows = Object.keys(s.moto).sort().map((c) => {
      const u = E.unitOf(d, s.moto[c]); return tr([th(c), u ? nm(u.p1) : '', u ? nm(u.p2) : '', u ? 'รถจักรยานยนต์ ' + th(u.vehicle) : '']);
    });
    const motoHead = '<tr><th rowspan="2">วัน เดือน ปี</th><th colspan="2">๐๘.๐๑-๑๖.๐๐ น.</th><th colspan="2">๑๖.๐๑-๒๔.๐๐ น.</th><th colspan="2">๐๐.๐๑-๐๘.๐๐ น.</th></tr><tr><th>เขต ๑</th><th>เขต ๒</th><th>เขต ๑</th><th>เขต ๒</th><th>เขต ๑</th><th>เขต ๒</th></tr>';
    const motoDays = s.days.map((x) => tr([dateLabel([x.date]), ...x.moto.flat().map(th)]));
    out.push({ id: 'moto', title: 'สายตรวจรถจักรยานยนต์', html: page('moto', 'ตารางการจัดหน้าที่สายตรวจรถจักรยานยนต์', p,
      '<h4>๑. ทำหน้าที่สายตรวจรถจักรยานยนต์</h4>' + table(simpleHead(['นามเรียกขาน', 'เจ้าหน้าที่ตำรวจผู้ปฏิบัติ', '', 'หมายเหตุ']), motoRows) +
      '<h4>๒. การปฏิบัติหน้าที่ในแต่ละห้วงเวลา (รหัสนามเรียกขาน)</h4>' + table(motoHead, motoDays, 'tight') + notes(d, 'MOTO_NOTES', p), d) });

    // 4. เขต 304
    const zRows = [1, 2, 3, 4].map((u) => {
      const ref = s.z304[u];
      if (!ref) return tr(['ชุดที่ ' + th(u), '', '', '']);
      if (E.isCover(ref)) return tr(['ชุดที่ ' + th(u), esc(ref.slice(6).replace(/\d+/, (x) => th(x))), '', '']);
      const q = E.unitOf(d, ref); return tr(['ชุดที่ ' + th(u), q ? nm(q.p1) : '', q ? nm(q.p2) : '', q ? 'รถจักรยานยนต์ ' + th(q.vehicle) : '']);
    });
    out.push({ id: 'z304', title: 'เขตนิคมอุตสาหกรรม ๓๐๔', html: page('z304', 'ตารางการจัดหน้าที่สายตรวจรถยนต์ - รถจักรยานยนต์ ประจำเขตนิคมอุตสาหกรรม ๓๐๔', p,
      '<h4>๑. ทำหน้าที่สายตรวจ ประจำเขตนิคมอุตสาหกรรม ๓๐๔</h4>' + table(simpleHead(['ชุดที่', 'เจ้าหน้าที่ตำรวจผู้ปฏิบัติ', '', 'หมายเหตุ']), zRows) +
      '<h4>๒. การปฏิบัติหน้าที่ในแต่ละห้วงเวลา (รหัสเขตตรวจ ๑๒๓)</h4>' + carCycle + notes(d, 'Z304_NOTES', p), d) });

    // 5. วิทยุ
    const daily = (key, head) => table(simpleHead(['วัน เดือน ปี', head + ' (๐๘.๐๐ – ๐๘.๐๐ น.)']), perDay(key).map((x) => tr([dateLabel([x.date]), nm(x.id)])));
    out.push({ id: 'radio', title: 'เวรวิทยุสื่อสาร', html: page('radio', 'ตารางจัดเวรวิทยุสื่อสาร', p, daily('RADIO', 'เจ้าหน้าที่ผู้ปฏิบัติ'), d) });

    // 6. สายตรวจตำบล
    const tambon = Object.keys(s.duties).filter((k) => k.startsWith('TAMBON:'));
    out.push({ id: 'tambon', title: 'สายตรวจตำบล', html: page('tambon', 'เจ้าหน้าที่ตำรวจที่ปฏิบัติหน้าที่สายตรวจตำบล', p,
      tambon.map((k, i) => '<h4>' + th(i + 1) + '. สายตรวจตำบล' + esc(k.slice(7)) + '</h4>' +
        table(simpleHead(['วัน เดือน ปี', 'ยศ ชื่อ - สกุล']), E.groupByPerson(s.duties[k].perDate).map((g) => tr(['วันที่ ' + dateLabel(g.dates), nm(g.id)])))).join(''), d) });

    // 7. สิบเวร
    out.push({ id: 'jail', title: 'สิบเวร', html: page('jail', 'สิบเวร/เจ้าหน้าที่ควบคุมผู้ต้องหาประจำสถานี', p, daily('JAIL', 'เจ้าหน้าที่ผู้ปฏิบัติ'), d) });

    // 8. ประชาสัมพันธ์
    out.push({ id: 'pr', title: 'ประชาสัมพันธ์', html: page('pr', 'ตารางปฏิบัติหน้าที่เจ้าหน้าที่ประชาสัมพันธ์', p,
      table(simpleHead(['วัน เดือน ปี', 'เจ้าหน้าที่ผู้ปฏิบัติ (๐๘.๓๐ – ๑๖.๓๐ น.)']), perDay('PR').map((x) => tr([dateLabel([x.date]), nm(x.id)]))), d) });
    return out;
  }

  return { th, esc, dateLabel, rangeLabel, sections, MONTHS };
});
