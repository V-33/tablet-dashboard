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
