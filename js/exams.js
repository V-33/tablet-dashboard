// Exam logic: which exam is next, what is left to study, and reading a pasted exam table.
// Exam: {id, courseId, date 'YYYY-MM-DD', start 'HH:MM', end, venue, seat}. Topic: {id, courseId, name, step}
// step 0 = still to cover, 1 = covered and still to revise, 2 = revised.
import { newId } from './ids.js';
import { parseWhen, dayKey } from './schedule.js';

export const examStart = (x) => parseWhen(`${x.date}T${x.start}`);
export const examEnd = (x) => (x.end ? parseWhen(`${x.date}T${x.end}`) : new Date(+examStart(x) + 3 * 3600000));
export const upcoming = (exams, now) => exams.filter((x) => examEnd(x) > now).sort((a, b) => examStart(a) - examStart(b));
export function dayWord(date, now) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return date === dayKey(now) ? 'Today' : date === dayKey(tomorrow) ? 'Tomorrow' : '';
}
export function progress(topics, courseId) {
  const mine = topics.filter((t) => t.courseId === courseId);
  return { all: mine.length, cover: mine.filter((t) => t.step === 0), revise: mine.filter((t) => t.step === 1), done: mine.filter((t) => t.step === 2) };
}
export const notesFor = (notes, course) => notes.filter((n) => n.courseId === course.id
  || (!n.courseId && n.title.toLowerCase().includes(course.name.toLowerCase())));

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = (n) => String(n).padStart(2, '0');
export function readDate(text) {
  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text), y, mo, d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([a-z]{3})[a-z]*[\s\-/.,]+(\d{4}|\d{2})\b/i.exec(text)) && MONTHS.includes(m[2].toLowerCase())) [d, mo, y] = [+m[1], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[3]];
  else if ((m = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})\b/.exec(text))) [d, mo, y] = [+m[1], +m[2], +m[3]]; // day first
  else return '';
  if (y < 100) y += 2000;
  const real = new Date(y, mo - 1, d);
  return real.getMonth() === mo - 1 && real.getDate() === d ? `${y}-${two(mo)}-${two(d)}` : '';
}
export function readTimes(text) {
  const found = [...text.matchAll(/\b(\d{1,2})[:.](\d{2})\s*([ap])?\.?m?\b/gi)].filter((m) => +m[1] < 24 && +m[2] < 60).slice(0, 2);
  const late = found.at(-1)?.[3]; // "9:30 - 11:00 AM" gives its half of the day to both
  return found.map((m) => { let h = +m[1]; const half = (m[3] || late || '').toLowerCase(); if (half === 'p' && h < 12) h += 12; if (half === 'a' && h === 12) h = 0; return `${two(h)}:${m[2]}`; })
    .map((t, i, all) => (i === 0 && all[1] && t > all[1] && !found[0][3] ? `${two(+t.slice(0, 2) - 12)}${t.slice(2)}` : t));
}
const HEADS = { name: /course (title|name)|subject|^(course|title|paper)$/i, code: /code/i, date: /date/i, time: /exam time|^time|timing/i, venue: /venue|hall|room|^location/i, seat: /seat no|^seat$|seat number/i, row: /seat location/i, type: /course type/i };
// Reads exam rows: one exam per row. A row with a single cell, such as "FAT", names the exams under it.
export function readExamRows(input) {
  const rows = input.map((r) => r.map((c) => String(c).trim())).filter((r) => r.some(Boolean));
  let heads = null, label = ''; const out = [], skipped = [];
  for (const r of rows) {
    const line = r.join(' '), full = r.filter(Boolean);
    if (full.length === 1 && heads) { label = full[0].slice(0, 20); continue; }
    if (!heads || r.length > 2) {
      const h = Object.fromEntries(Object.entries(HEADS).map(([k, re]) => [k, r.findIndex((c) => re.test(c))]));
      if (h.date >= 0 && h.name >= 0 && r.length > 2 && !readDate(line)) { heads = h; continue; }
    }
    const get = (k) => (heads && heads[k] >= 0 ? (r[heads[k]] || '').replace(/^-+$/, '') : '');
    const date = readDate(get('date') || line);
    if (!date) { if (r.length > 2) skipped.push(line); continue; }
    const [start, end = ''] = readTimes(get('time') || (heads ? '' : r.filter((c) => !readDate(c)).join(' ')));
    const plain = r.filter((c) => /[a-z]{3}/i.test(c) && !readDate(c) && !readTimes(c).length && !/^[A-Z]{2,5}\s?\d{3,}[A-Z]?$/.test(c));
    const name = get('name') || plain[0] || '';
    if (!name || !start) { skipped.push(line); continue; }
    const x = { name, date, start, end: end > start ? end : '', venue: heads ? get('venue') : plain[1] || '', seat: [get('row'), get('seat')].filter(Boolean).join(', ') };
    if (get('code')) x.code = get('code'); if (/lab/i.test(get('type'))) x.lab = true; if (label) x.label = label;
    out.push(x);
  }
  return { exams: out, skipped };
}
export const readExamTable = (text) => readExamRows(text.split(/\r?\n/).map((l) => l.split(/\t| {3,}|\s\|\s/)));

// Importing again updates an exam instead of adding it twice. Courses that are not here yet are added.
export function examsToState(state, found, courseFor = () => null) {
  const courses = [...state.courses], exams = [...state.exams];
  for (const { name, code, lab, ...x } of found) {
    let c = courseFor({ name, code, lab }) || courses.find((y) => y.name.toLowerCase() === name.toLowerCase());
    if (!c) { c = { id: newId(), name: name.slice(0, 80), startAttended: 0, startHeld: 0 }; courses.push(c); }
    else if (!courses.includes(c)) courses.push(c);
    if (code && c.name === code) courses[courses.indexOf(c)] = c = { ...c, name: `${name.slice(0, 76)}${lab ? ' Lab' : ''}` };
    const at = exams.findIndex((e) => e.courseId === c.id && (e.date === x.date || (x.label && e.label === x.label)));
    const next = { ...x, courseId: c.id, id: at < 0 ? newId() : exams[at].id };
    if (at < 0) exams.push(next); else exams[at] = next;
  }
  return { courses, exams };
}
