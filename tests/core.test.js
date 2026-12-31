import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
import * as S from '../js/schedule.js'; import * as A from '../js/attendance.js'; import * as W from '../js/weather.js';
import * as G from '../js/google.js'; import * as B from '../js/backup.js'; import { openStore } from '../js/store.js';
const at = (h, m = 0) => new Date(2026, 11, 30, h, m); // a Wednesday
const courses = [{ id: 'os', name: 'Operating Systems' }, { id: 'la', name: 'Linear Algebra' }];
const slots = [{ id: 's1', courseId: 'os', day: 3, start: '10:30', end: '11:30', room: '204' }, { id: 's2', courseId: 'la', day: 3, start: '11:40', end: '12:40' }, { id: 's3', courseId: 'la', day: 4, start: '09:00', end: '10:00' }];
const events = [{ id: 'e1', title: 'Football', start: at(17, 30).toISOString(), end: at(19).toISOString() }, { id: 'e2', title: 'Holiday', allDay: true, start: '2026-12-30', end: '2026-12-31' }, { id: 'e3', title: 'Yesterday', allDay: true, start: '2026-12-29', end: '2026-12-30' }];
const day = () => S.entriesFor(at(10), { slots, courses, events });

test('day merges classes and events', () => assert.deepEqual(day().map((e) => e.title), ['Holiday', 'Operating Systems', 'Linear Algebra', 'Football']));
test('now and next, and the gap between classes', () => {
  const a = S.nowNext(day(), at(10, 42)); assert.equal(a.now.title, 'Operating Systems'); assert.equal(a.next.title, 'Linear Algebra'); assert.equal(a.progress, 0.2);
  const b = S.nowNext(day(), at(11, 35)); assert.equal(b.now, null); assert.equal(b.next.title, 'Linear Algebra');
  assert.equal(S.nowNext(day(), at(23)).next, null);
});
test('reminders and unmarked classes', () => {
  assert.deepEqual(S.dueReminders(day(), at(11, 31), 10, new Set()).map((e) => e.title), ['Linear Algebra']);
  const os = day()[1]; assert.equal(S.dueReminders(day(), at(10, 25), 10, new Set([os.id])).length, 0);
  assert.equal(S.unmarkedClasses(day(), at(12), []).length, 1);
  assert.equal(S.unmarkedClasses(day(), at(12), [{ id: os.id }]).length, 0);
});
test('attendance numbers hold when played forward', () => {
  const s = A.courseStats({ id: 'x', startAttended: 35, startHeld: 43 }, [], 75);
  assert.equal(s.canMiss, 3); assert.equal(Math.round(s.percent), 81);
  for (let held = 1; held < 60; held++) for (let att = 0; att <= held; att++) for (const min of [50, 75, 80, 85]) {
    const r = A.courseStats({ id: 'x', startAttended: att, startHeld: held, min }, [], 75);
    if (att * 100 >= min * held) { assert.ok(att * 100 >= min * (held + r.canMiss)); assert.ok(att * 100 < min * (held + r.canMiss + 1)); }
    else { const n = r.mustAttend; assert.ok((att + n) * 100 >= min * (held + n)); assert.ok((att + n - 1) * 100 < min * (held + n - 1)); }
  }
});
test('attendance: marks, cancelled, term total, edges', () => {
  const log = [{ id: 1, courseId: 'x', status: 'attended' }, { id: 2, courseId: 'x', status: 'cancelled' }, { id: 3, courseId: 'x', status: 'missed' }];
  assert.equal(A.courseStats({ id: 'x' }, log, 75).held, 2);
  assert.equal(A.courseStats({ id: 'x', startAttended: 35, startHeld: 43, total: 60 }, [], 75).canMiss, 7);
  assert.equal(A.courseStats({ id: 'x', startAttended: 10, startHeld: 30, total: 40 }, [], 75).reachable, false);
  assert.equal(A.courseStats({ id: 'x', startAttended: 1, startHeld: 2, min: 100 }, [], 75).reachable, false);
  assert.equal(A.courseStats({ id: 'x' }, [], 75).percent, null);
  assert.equal(A.tightest([{ id: 'a', name: 'a', startAttended: 9, startHeld: 10 }, { id: 'b', name: 'b', startAttended: 7, startHeld: 10 }], [], 75).course.id, 'b');
});
test('weather sends only a rounded position', () => { const u = new URL(W.forecastUrl({ lat: 12.97194, lon: 77.59369 })); assert.equal(u.searchParams.get('latitude'), '13'); assert.equal(u.searchParams.get('longitude'), '77.6'); });
test('weather reads when rain ends', () => {
  const t = Math.floor(at(10) / 1000); const time = Array.from({ length: 24 }, (_, i) => t + i * 3600);
  const r = W.readForecast({ current: { weather_code: 61, temperature_2m: 27.2, is_day: 1 }, hourly: { time, weather_code: time.map((_, i) => (i < 6 ? 61 : 2)) }, daily: { temperature_2m_max: [29.1], temperature_2m_min: [22.8], sunrise: [t], sunset: [t] } }, at(10, 42));
  assert.equal(r.label, 'Light rain'); assert.equal(new Date(r.changesAt).getHours(), 16);
});
test('store: backup state holds no Google key', () => {
  const m = new Map(); const mem = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const s = openStore(mem); s.save('bridge', { url: 'u', key: 'SECRET' }); s.save('state', { name: 'V' });
  assert.ok(!JSON.stringify(s.state).includes('SECRET')); s.restore({ name: 'N', key: 'x' }); assert.ok(!('key' in s.state));
  s.forgetGoogle(); assert.equal(m.has('td.bridge'), false); assert.equal(openStore(mem).state.name, 'N');
});
test('backup round trip, wrong passphrase, tampering', async () => {
  const data = new Uint8Array([1, 2, 3, 250]).buffer; const b = await B.lock({ state: { name: 'V' }, notes: [{ id: 'a', text: 'héllo' }, { id: 'p', data }] }, 'correct horse');
  assert.ok(!Buffer.from(b).toString('latin1').includes('llo'));
  const r = await B.unlock(b, 'correct horse'); assert.equal(r.notes[0].text, 'héllo'); assert.deepEqual([...new Uint8Array(r.notes[1].data)], [1, 2, 3, 250]);
  await assert.rejects(B.unlock(b, 'nope'), /Wrong passphrase/); b[60] ^= 1; await assert.rejects(B.unlock(b, 'correct horse'));
});

// The real script, run against stand-ins for Google's services.
function bridge() {
  const props = {}, cache = {}, calls = []; let log; const list = [{ id: 't1', title: 'Print', due: '2026-12-31T00:00:00.000Z' }];
  const ctx = vm.createContext({ console: { log: (x) => { log = x; } }, Utilities: { getUuid: () => crypto.randomUUID() },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
    Calendar: { CalendarList: { list: () => ({ items: [{ id: 'c', selected: true }, { id: 'hidden' }] }) }, Events: { list: (id) => { calls.push(id); return { items: [{ id: 'e', summary: 'Lab', description: 'private', attendees: [{ email: 'a@b.c' }], start: { dateTime: at(14).toISOString() }, end: { dateTime: at(16).toISOString() } }] }; } } },
    Tasks: { Tasks: { insert: (t) => { calls.push('insert'); list.push({ id: 'n' + list.length, ...t }); }, patch: (p, l, id) => { if (id === 'gone') throw new Error('Not Found'); calls.push(['patch', id, p.status]); }, list: () => ({ items: list }) } } });
  vm.runInContext(fs.readFileSync(new URL('../bridge/Code.gs', import.meta.url), 'utf8'), ctx); ctx.makeKey();
  return { key: log, calls, fetch: async (url, o) => { assert.ok(!url.includes(log)); const out = ctx.doPost({ postData: { contents: o.body } }); return { ok: true, json: async () => JSON.parse(out.t) }; } };
}
const url = 'https://script.google.com/macros/s/AKfy-x_1/exec';
test('bridge refuses a wrong or missing key without touching Google', async () => {
  const b = bridge(); for (const key of ['', 'x', b.key.slice(1)]) await assert.rejects(G.sync({ url, key }, [], b.fetch), /Wrong key/); assert.deepEqual(b.calls, []);
});
test('bridge syncs, sends the queue once, hides private fields', async () => {
  const b = bridge(); const q = [{ opId: 'o1', type: 'add', title: 'Ink' }, { opId: 'o2', type: 'done', taskId: 't1', done: true }, { opId: 'o3', type: 'done', taskId: 'gone', done: true }];
  assert.equal(G.applyQueue([{ id: 't1', title: 'Print', done: false }], q).length, 2);
  const r = await G.sync({ url, key: b.key }, q, b.fetch); assert.deepEqual(r.queue, []); assert.ok(!/private|a@b/.test(JSON.stringify(r.events)));
  await G.sync({ url, key: b.key }, q, b.fetch); assert.equal(b.calls.filter((c) => c === 'insert').length, 1); assert.ok(!b.calls.includes('hidden'));
});
test('bridge address must be Google', async () => { await assert.rejects(G.callBridge({ url: 'https://evil.example/exec', key: 'k' }, {}), /not an Apps Script/); });

import { isNight, screenPlan } from '../js/power.js';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
test('standby: night hours cross midnight', () => {
  const at = (h, m = 0) => new Date(2026, 11, 30, h, m);
  assert.equal(isNight(at(23), '23:00', '06:30'), true);
  assert.equal(isNight(at(6, 29), '23:00', '06:30'), true);
  assert.equal(isNight(at(6, 30), '23:00', '06:30'), false);
  assert.equal(isNight(at(9), '08:00', '10:00'), true);
  assert.equal(isNight(at(9), '08:00', '08:00'), false);
});
test('standby: screen goes off at night and on battery', () => {
  assert.equal(screenPlan({ choice: 'auto', night: false, plugged: true }), 'clock');
  assert.equal(screenPlan({ choice: 'auto', night: false, plugged: false }), 'off');
  assert.equal(screenPlan({ choice: 'auto', night: false, plugged: null }), 'clock');
  assert.equal(screenPlan({ choice: 'dim', night: false, plugged: false }), 'clock');
  assert.equal(screenPlan({ choice: 'dim', night: true, plugged: true }), 'off');
});
test('sw.js matches the app files (run npm run sw after a change)', () => {
  const root = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8');
  const files = JSON.parse(/const FILES = (.*);/.exec(sw)[1]).slice(1), hash = createHash('sha256');
  files.forEach((f) => hash.update(f).update(readFileSync(new URL(f, root))));
  assert.ok(sw.includes(hash.digest('hex').slice(0, 12)));
  for (const f of readdirSync(new URL('js', root))) assert.ok(files.includes(`js/${f}`), f);
});
import { fitScale } from '../js/fit.js';
test('fit: shrinks only small landscape windows', () => {
  assert.equal(fitScale(1280, 800), 1); assert.equal(fitScale(800, 1280), 1);
  assert.equal(fitScale(1536, 592), 0.8); assert.equal(fitScale(590, 500), 0.5);
});

import { upcoming, dayWord, progress, readDate, readTimes, readExamTable, notesFor } from '../js/exams.js';
test('exams: next one stays until it ends', () => {
  const x = [{ id: 'b', date: '2027-01-05', start: '14:00', end: '17:00' }, { id: 'a', date: '2027-01-04', start: '09:30', end: '' }];
  assert.deepEqual(upcoming(x, new Date(2027, 0, 1)).map((e) => e.id), ['a', 'b']);
  assert.deepEqual(upcoming(x, new Date(2027, 0, 4, 12, 0)).map((e) => e.id), ['a', 'b']);
  assert.deepEqual(upcoming(x, new Date(2027, 0, 4, 12, 31)).map((e) => e.id), ['b']);
  assert.equal(dayWord('2027-01-01', new Date(2026, 11, 31, 23)), 'Tomorrow');
});
test('exams: topics and notes per course', () => {
  const p = progress([{ courseId: 'c', step: 0 }, { courseId: 'c', step: 1 }, { courseId: 'c', step: 2 }, { courseId: 'd', step: 0 }], 'c');
  assert.deepEqual([p.all, p.cover.length, p.revise.length, p.done.length], [3, 1, 1, 1]);
  assert.equal(notesFor([{ title: 'maths sheet' }, { title: 'x', courseId: 'c' }, { title: 'Maths', courseId: 'z' }], { id: 'c', name: 'Maths' }).length, 2);
});
test('exams: dates and times as sites write them', () => {
  assert.equal(readDate('04-Jan-2027'), '2027-01-04'); assert.equal(readDate('4th January, 2027'), '2027-01-04');
  assert.equal(readDate('04/01/2027'), '2027-01-04'); assert.equal(readDate('31/02/2027'), ''); assert.equal(readDate('2027-01-04'), '2027-01-04');
  assert.deepEqual(readTimes('09:30 AM - 12:30 PM'), ['09:30', '12:30']); assert.deepEqual(readTimes('2:00 - 5:00 PM'), ['14:00', '17:00']);
  assert.deepEqual(readTimes('11:00 - 1:00 PM'), ['11:00', '13:00']); assert.deepEqual(readTimes('14:00'), ['14:00']);
});
test('exams: pasted tables', () => {
  const a = readExamTable('S.No\tCourse Code\tCourse Title\tSlot\tExam Date\tReporting Time\tExam Time\tVenue\tSeat No.\n1\tCS101\tOperating Systems\tA1\t04-Jan-2027\t09:15 AM\t09:30 AM - 12:30 PM\tSJT 401\t23\n2\tMA201\tMaths\tB1\tTBA\t\t\t\t');
  assert.deepEqual(a.exams, [{ name: 'Operating Systems', date: '2027-01-04', start: '09:30', end: '12:30', venue: 'SJT 401', seat: '23', code: 'CS101' }]); assert.equal(a.skipped.length, 1);
  assert.equal(readExamTable('CS101\tPhysics\t05/01/2027\t2:00 - 5:00 PM\tMain Hall').exams[0].venue, 'Main Hall');
  assert.equal(readExamTable('hello').exams.length, 0);
});

import { readVtop, applyVtop, tablesFromText, bookmark, fromVtop } from '../js/vtop.js';
// Shaped like VTOP's pages as the open-source VIT Chennai app reads them. The data is made up.
const GRID = [['THEORY', 'Start', '08:00', '08:55', 'Lunch', '14:00'], ['End', '08:50', '09:45', 'Lunch', '14:50'], ['LAB', 'Start', '08:00', '08:50', 'Lunch', '02:00'], ['End', '08:50', '09:40', 'Lunch', '02:50'],
  ['MON', 'THEORY', 'A1-BCSE303L-TH-AB1-408-ALL', 'F1', 'Lunch', 'A2'], ['LAB', 'L1', 'L2', 'Lunch', 'L31'],
  ['TUE', 'THEORY', 'B1', 'G1', 'Lunch', 'B2'], ['LAB', 'L7-BCSE303P-LO-AB2-203-ALL', 'L8-BCSE303P-LO-AB2-203-ALL', 'Lunch', 'L37-BPHY101P-LO-AB3-1-ALL']];
const LIST = [['Sl.No', 'Class Group', 'Course', 'L T P J C', 'Category', 'Slot - Venue', 'Faculty Details'], ['1', 'General', 'BCSE303L - Operating Systems ( Theory Only )', '3 0 0 0 3.0', 'PC', 'A1+TA1 - AB1-408', 'X - SCOPE'], ['2', 'General', 'BCSE303P - Operating Systems Lab ( Lab Only )', '0 0 2 0 1.0', 'PC', 'L7+L8 - AB2-203', 'X - SCOPE']];
const ATT = [['Sl.No', 'Course Detail', 'Class Detail', 'Faculty Detail', 'Attended Classes', 'Total Classes', 'Attendance Percentage'], ['1', 'BCSE303L - Operating Systems - Theory Only', 'CH1 - A1+TA1 - AB1-408', 'X', '20', '25', '80'], ['2', 'BCSE303P - Operating Systems Lab - Lab Only', 'CH2 - L7+L8 - AB2-203', 'X', '9', '10', '90']];
const EXAM = [['S.No.', 'Course Code', 'Course Title', 'Course Type', 'Class ID', 'Slot', 'Exam Date', 'Exam Session', 'Reporting Time', 'Exam Time', 'Venue', 'Seat Location', 'Seat No.'], ['FAT'],
  ['1', 'BCSE303L', 'Operating Systems', 'TH', 'CH1', 'A1+TA1', '04-Jan-2027', 'FN', '09:15 AM', '09:30 AM - 12:30 PM', 'AB1-408', 'R3C2', '14'], ['2', 'BMAT202L', 'Probability', 'TH', 'CH5', 'B1', '', '', '', '-', '-', '-', '-']];
test('VTOP: timetable, titles, attendance and exams', () => {
  const g = readVtop([GRID, LIST, ATT, EXAM]);
  assert.deepEqual(g.slots.map((s) => [s.code, s.lab, s.day, s.start, s.end, s.room]), [['BCSE303L', false, 1, 480, 530, 'AB1 408'], ['BCSE303P', true, 2, 480, 580, 'AB2 203'], ['BPHY101P', true, 2, 840, 890, 'AB3 1']]);
  assert.equal(g.titles.BCSE303L, 'Operating Systems'); assert.equal(g.titles.BCSE303P, 'Operating Systems Lab');
  assert.deepEqual(g.attendance.map((a) => [a.code, a.lab, a.attended, a.held]), [['BCSE303L', false, 20, 25], ['BCSE303P', true, 9, 10]]);
  assert.deepEqual(g.exams, [{ name: 'Operating Systems', date: '2027-01-04', start: '09:30', end: '12:30', venue: 'AB1-408', seat: 'R3C2, 14', code: 'BCSE303L', label: 'FAT' }]); assert.equal(g.skipped, 1);
});
test('VTOP: importing twice changes nothing, and keeps what was set by hand', () => {
  const empty = { courses: [{ id: 'mine', name: 'operating systems', min: 80 }], slots: [{ id: 'hand', courseId: 'mine', day: 5, start: '10:00', end: '11:00' }], marks: [{ id: 'hand@2026-12-20', courseId: 'mine', status: 'missed' }, { id: 'hand@2026-12-30', courseId: 'mine', status: 'missed' }], exams: [] };
  const g = readVtop(tablesFromText(`TDV1${JSON.stringify([GRID, LIST, ATT, EXAM])}`));
  const one = applyVtop(empty, g, '2026-12-30'), two = applyVtop({ ...empty, ...one }, g, '2026-12-30');
  assert.deepEqual(two, one);
  const os = one.courses.find((c) => c.code === 'BCSE303L'); assert.equal(os.id, 'mine'); assert.equal(os.min, 80); assert.equal(os.startHeld, 25);
  assert.deepEqual(one.courses.map((c) => c.name), ['operating systems', 'Operating Systems Lab', 'BPHY101P Lab']);
  assert.deepEqual(one.marks.map((m) => m.id), ['hand@2026-12-30']); assert.ok(one.slots.some((s) => s.id === 'hand')); assert.equal(one.exams[0].courseId, 'mine');
  assert.equal(empty.courses[0].code, undefined); // the saved state is not changed in place
});
import { readDetail, postedFor } from '../js/posted.js';
import { makeModel } from '../js/model.js';
const HEAD = ['Sl.No', 'Attendance Date', 'Attendance Slot', 'Day / Time', 'Attendance Status'];
const DETAIL = [HEAD, ['1', '14-Dec-2026', 'A1', 'MON,08:00-08:50', 'Present'], ['2', '21-Dec-2026', 'A1', 'MON,08:00-08:50', 'Absent'], ['3', '22-12-2026', 'A1', 'TUE,08:00-08:50', 'On Duty'], ['4', '23-Dec-2026', 'A1', 'x', 'Unknown']];
test('VTOP: class by class, compared with your own marks', () => {
  assert.deepEqual(readDetail(DETAIL), [{ date: '2026-12-14', start: 480, ok: true }, { date: '2026-12-21', start: 480, ok: false }, { date: '2026-12-22', start: 480, ok: true }]);
  const base = { courses: [], slots: [], exams: [], marks: [], diffs: [] }, one = applyVtop(base, readVtop([GRID, LIST, ATT]), '2026-12-10'), os = one.courses.find((c) => c.code === 'BCSE303L').id, id = 'v:BCSE303L:1:480@';
  const mark = (d, status) => ({ id: id + d, courseId: os, status });
  const mine = { ...base, ...one, marks: [mark('2026-12-14', 'attended'), mark('2026-12-21', 'attended'), mark('2026-12-28', 'missed'), mark('2026-11-02', 'attended')] };
  const sync = (s, detail, att = ATT) => ({ ...s, ...applyVtop(s, { ...readVtop([[['TDTERM', 'S1']], att, [['TDATT', ...att[1]], ...detail]]), slots: [] }, '2026-12-29') });
  const two = sync(mine, DETAIL);
  assert.deepEqual(two.marks.map((m) => m.id), [`${id}2026-12-28`]); // agreed and covered ones go, the class VTOP lacks stays, a month-old one goes
  assert.deepEqual(two.diffs, [{ id: `${id}2026-12-21`, courseId: os, mine: 'attended', ok: false }]); assert.equal(two.vtopTerm, 'S1');
  const m = makeModel({ state: { ...two, defaultMin: 75 }, bridge: {}, cache: {} }, { online: false }), c = two.courses.find((x) => x.id === os), st = m.stats(c);
  assert.deepEqual([st.attended, st.held, m.waiting(c)], [20, 26, 1]);
  const cls = (d) => ({ kind: 'class', id: id + d, courseId: os, start: new Date(`${d}T08:00`), end: new Date(`${d}T08:50`) }), at = new Date('2026-12-29T12:00');
  assert.equal(m.needsMark(cls('2026-12-21'), at), false); assert.equal(m.needsMark(cls('2026-12-07'), at), true); assert.equal(m.shown(cls('2026-12-21')), 'missed'); assert.equal(m.shown(cls('2026-12-28')), 'missed');
  assert.deepEqual(sync(two, DETAIL), two); // a second sync changes nothing
  const fixed = sync(two, DETAIL.map((r) => (r[0] === '2' ? [...r.slice(0, 4), 'Present'] : r))); assert.deepEqual(fixed.diffs, []);
  const failed = sync(two, []); assert.deepEqual([failed.marks, failed.courses.find((x) => x.id === os)], [two.marks, c]); // the list did not load: nothing is lost
  // Afternoon times, and two classes of one course on a day.
  const slots = [{ id: 'a', courseId: 'c', day: 1, start: '14:00', end: '14:50' }, { id: 'b', courseId: 'c', day: 1, start: '16:00', end: '16:50' }], pm = { id: 'c', posted: [{ date: '2026-12-21', start: 120, ok: true }] };
  assert.equal(postedFor(pm, 'a@2026-12-21', slots).length, 1); assert.equal(postedFor(pm, 'b@2026-12-21', slots).length, 0);
});
test('VTOP: the bookmark only talks to VTOP', () => {
  const code = decodeURIComponent(bookmark('https://me.test/dash/')); assert.ok(code.startsWith('javascript:(async function'));
  assert.deepEqual([...code.matchAll(/https?:\/\/[^'"`]+/g)].map((m) => m[0]), ['https://me.test/dash/']); assert.ok(!/passw|captcha/i.test(code));
  assert.ok(fromVtop('https://vtopcc.vit.ac.in')); for (const bad of ['https://vtopcc.vit.ac.in.evil.com', 'http://vtopcc.vit.ac.in', 'https://evilvtop.vit.ac.in.x', 'null']) assert.ok(!fromVtop(bad));
});
import { appReader } from '../js/vtop.js';
test('update.json lists every app file as it is now (run npm run sw after a change)', () => {
  const root = new URL('../', import.meta.url), { build, files } = JSON.parse(readFileSync(new URL('update.json', root)));
  assert.ok(build > 0 && files['index.html'] && files['js/tablet.js']);
  for (const [f, sum] of Object.entries(files)) assert.equal(createHash('sha256').update(readFileSync(new URL(f, root))).digest('hex'), sum, f);
  const js = appReader(); assert.ok(js.startsWith('(async function reader')); assert.ok(!/passw|captcha/i.test(js));
});
import { readDay, readCalendar, dayTitle } from '../js/academic.js';
test('academic calendar: what each kind of day means', () => {
  for (const on of [['Instructional Day'], ['Instructional Day - General (Semester)', '(WorkingDay)'], ['Working Day']]) assert.equal(readDay(on), null, on.join());
  for (const [t, order] of [['(Friday Day Order)', 5], ['Monday Day Order', 1], ['(Day Order: Thursday)', 4], ["Wednesday's time table", 3], ['(Tue Day Order)', 2]]) assert.deepEqual(readDay(['Instructional Day', t]), { order }, t);
  assert.deepEqual(readDay(['Holiday', '(Pongal)']), { off: true, note: 'Pongal', holiday: true });
  for (const t of ['No Instructional Day', 'Non Instructional Day', 'Non-Instructional Day', 'No instruction day', 'Non working day', '']) assert.deepEqual(readDay([t]), { off: true }, t);
  assert.deepEqual(readDay(['No Instructional Day', '(Sunday)']), { off: true });
  assert.deepEqual(readDay(['Instructional Day', '(Winter Vacation)']), { off: true, note: 'Winter Vacation' });
  assert.deepEqual(readDay(['Instructional Day', '(Friday Day Order, in lieu of holiday)']), { order: 5 });
  assert.deepEqual(readDay(['Holiday', '(Monday Day Order moved)']).off, true);
});
const january = () => Array.from({ length: 31 }, (_, i) => { const d = new Date(2027, 0, i + 1), w = d.getDay(), k = S.dayKey(d); return [k, ...(k === '2027-01-15' ? ['Holiday', '(Pongal)'] : k === '2027-01-20' ? ['No Instructional Day'] : k === '2027-01-23' ? ['Instructional Day', '(Friday Day Order)'] : w % 6 === 0 ? ['Holiday', `(${w ? 'Saturday' : 'Sunday'})`] : i < 3 ? [] : ['Instructional Day'])]; });
test('academic calendar: classes, notes, and a day set by hand', () => {
  const base = { courses: [{ id: 'c', name: 'Maths' }], exams: [], marks: [], slots: [5, 3].map((day) => ({ id: `s${day}`, courseId: 'c', day, start: '09:00', end: '10:00' })), days: { '2027-01-22': { off: true, mine: true }, '2026-12-25': { off: true, note: 'Christmas' }, '2027-01-28': { off: true } } };
  const got = readVtop([[['TDCAL'], ...january()]]), next = applyVtop(base, got, '2026-12-31');
  const on = (d) => S.entriesFor(new Date(2027, 0, d), next).map((e) => e.title);
  assert.deepEqual(on(8), ['Maths']); assert.deepEqual(on(15), ['Holiday: Pongal']); assert.deepEqual(on(20), ['No classes']);
  assert.deepEqual(on(23), ['Friday timetable', 'Maths']); assert.deepEqual(on(30), []); assert.deepEqual(on(22), ['No classes']);
  assert.ok(next.days['2026-12-25']); assert.equal(next.days['2027-01-28'], undefined); assert.equal(next.days['2027-01-01'].off, true); assert.equal(next.daysTo, '2027-01-31');
  assert.equal(dayTitle(new Date(2027, 0, 24), next.days), '');
  // An empty or odd calendar must never cancel classes.
  assert.equal(readCalendar([]), null); assert.equal(readCalendar(january().map(([d]) => [d])), null); assert.ok(!('days' in applyVtop(base, readVtop([[['TDCAL']]]), '2026-12-31')));
});
import { allReminders, dueNow, todoReminder } from '../js/reminders.js';
test('own reminders: when they are due, once each', () => {
  const at = (h, m = 0, d = 31) => new Date(2026, 11, d, h, m), state = { ownEvents: [
    { id: 'a', title: 'Dentist', date: '2026-12-31', start: '16:00', end: '17:00', remind: '60' }, { id: 'b', title: 'Trip', date: '2026-12-31', start: '', end: '', remind: '1440' }, { id: 'c', title: 'Quiet', date: '2026-12-31', start: '10:00', end: '11:00', remind: '' }],
    todoReminders: [{ id: 'old-id', title: 'Buy pens', at: +at(18) }, { id: 'x', title: 'Done one', at: +at(18) }] };
  const list = allReminders(state, [{ id: 'new-id', title: 'Buy pens' }, { id: 'x', title: 'Done one', done: true }]);
  assert.deepEqual(list.map((r) => [r.title, r.at]), [['Trip', +at(9, 0, 30)], ['Dentist', +at(15)], ['Buy pens', +at(18)]]);
  assert.deepEqual(dueNow(list, at(14, 59), []).map((r) => r.title), []); assert.deepEqual(dueNow(list, at(15), []).map((r) => r.title), ['Dentist']); assert.deepEqual(dueNow(list, at(15), [list[1].key]), []);
  assert.deepEqual(dueNow(list, new Date(+at(15) + 13 * 3600000), []).map((r) => r.title), ['Buy pens']); assert.equal(todoReminder({ id: 'q', title: 'Other' }, state.todoReminders), undefined);
});

import { plan, places } from '../js/folder.js';
test('subject folders: what is copied, brought in, moved and removed', () => {
  const courses = [{ id: 'os', name: 'Operating Systems' }, { id: 'x', name: 'A/B: "C"' }], pdf = (id, title, courseId, changed = 1) => ({ id, kind: 'pdf', title, courseId, size: 9, changed });
  const p = places([pdf('1', 'Lab', 'os'), pdf('2', 'lab', 'os'), pdf('3', '..', 'x'), { id: '4', kind: 'text', title: '', text: 'Milk\nEggs', courseId: 'gone' }], courses);
  assert.deepEqual([...p.at.values()].map((v) => `${v.dir}/${v.name}`), ['Operating Systems/Lab.pdf', 'Operating Systems/lab 2.pdf', 'A B C/Note.pdf', 'No subject/Milk.txt']);
  const f = (id, dir, name, size = 9, time = 5) => ({ id, dir, name, size, time }), k = (note, want, more) => ({ note, size: 9, time: 5, changed: 1, want, ...more }), does = (...a) => plan(...a, courses).map((t) => [t.do, t.note ?? t.file.id, t.courseId ?? t.dir ?? '']);
  const n = pdf('1', 'Lab', 'os'), at = 'Operating Systems/Lab.pdf', here = f('a', 'Operating Systems', 'Lab.pdf'), known = { a: k('1', at) };
  assert.deepEqual(does([n], [], {}), [['write', '1', 'Operating Systems']]);
  assert.deepEqual(does([n], [here], known), []); assert.deepEqual(does([n], [here], {}), [['same', '1', '']]);
  assert.deepEqual(does([n], [], known), [['write', '1', 'Operating Systems']]); // a file deleted on the laptop never deletes the note
  assert.deepEqual(does([], [here], known), [['remove', 'a', '']]); assert.deepEqual(does([], [{ ...here, size: 10 }], known), [['add', 'a', 'os']]);
  assert.deepEqual(does([n], [f('b', '', 'Lab.pdf')], known), [['moved', '1', '']]); assert.deepEqual(does([n], [f('b', 'operating systems', 'New.pdf')], known), [['moved', '1', 'os']]);
  assert.deepEqual(does([n], [{ ...here, time: 6 }], known), [['edited', '1', '']]);
  assert.deepEqual(does([{ ...n, changed: 2 }], [{ ...here, time: 6 }], known), [['add', 'a', 'os'], ['write', '1', 'Operating Systems']]); // both changed: both kept
  assert.deepEqual(plan([{ ...n, changed: 2 }], [here], known, courses).map((t) => [t.do, t.over]), [['write', 'a']]); assert.deepEqual(plan([{ ...n, title: 'Two' }], [here], known, courses).map((t) => [t.name, t.old]), [['Two.pdf', 'a']]);
  assert.deepEqual(does([n], [here, f('z', 'x', 'a.zip'), f('q', 'Physics', 'q.pdf')], known), [['add', 'q', '']]); assert.deepEqual(does([n], [here, f('q', '', 'q.pdf')], { ...known, q: { bad: true, size: 9, time: 5 } }), []);
});
