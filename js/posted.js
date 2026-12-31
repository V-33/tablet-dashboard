// VTOP's class-by-class attendance, and which of your own marks it already covers.
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';
const mins = (t) => { const m = /(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
const dateIn = (c) => {
  const m = /^(\d{1,2})[-/ ](\d{1,2}|[a-z]{3})[a-z]*[-/ ](\d{4})\b/i.exec(c); if (!m) return '';
  const n = /\d/.test(m[2]) ? +m[2] : MONTHS.indexOf(m[2].toLowerCase()) / 3 + 1;
  return n >= 1 && n <= 12 && n % 1 === 0 ? `${m[3]}-${String(n).padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};

// Rows of VTOP's detail page become { date, start, ok }. A row with an unknown status is left out rather than guessed.
export function readDetail(rows) {
  const out = [];
  for (const row of rows) {
    const cells = row.map(clean), date = cells.map(dateIn).find(Boolean), status = cells.findLast((c) => /^(present|absent|on[ -]?duty|od)\b/i.test(c));
    if (date && status) out.push({ date, start: mins(cells.find((c) => /\d{1,2}:\d{2}.*\d{1,2}:\d{2}/.test(c))), ok: !/^absent/i.test(status) });
  }
  return out;
}

// VTOP's rows for one class of yours. VTOP writes 2 PM as 02:00 in places, so times are compared on a 12-hour clock.
export function postedFor(course, id, slots) {
  if (!course?.posted) return [];
  const [slotId, date] = String(id).split('@'), rows = course.posted.filter((r) => r.date === date); if (!rows.length) return rows;
  const slot = slots.find((s) => s.id === slotId), from = mins(slot?.start), long = slot ? mins(slot.end) - from : 0;
  const hit = rows.filter((r) => r.start === null || from === null || (((r.start - from + 5) % 720) + 720) % 720 < long);
  if (hit.length) return hit;
  return slots.filter((s) => s.courseId === course.id && s.day === slot?.day).length <= 1 ? rows : [];
}

const agrees = (mine, rows) => rows.some((r) => mine === (r.ok ? 'attended' : 'missed'));
// Splits marks into those VTOP does not have yet, and the ones where VTOP says something else.
export function compare(course, marks, slots, was, oldest) {
  const keep = [], diffs = [];
  for (const m of marks) {
    if (m.courseId !== course.id) { keep.push(m); continue; }
    const rows = postedFor(course, m.id, slots);
    if (!rows.length) { if (m.id.split('@')[1] >= oldest) keep.push(m); } else if (!agrees(m.status, rows)) diffs.push({ id: m.id, courseId: m.courseId, mine: m.status, ok: rows[0].ok });
  }
  for (const d of was) if (d.courseId === course.id && !diffs.some((x) => x.id === d.id)) { const rows = postedFor(course, d.id, slots); if (!rows.length || !agrees(d.mine, rows)) diffs.push(d); }
  return { keep, diffs };
}
