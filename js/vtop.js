// Turns VTOP pages into courses, class times, exams and attendance.
// Works on plain tables (rows of cell texts), whether they come from a paste or from the bookmark.
import { readExamRows, examsToState } from './exams.js';
import { newId } from './ids.js';
import { readCalendar, mergeDays } from './academic.js';
import { readDetail, compare } from './posted.js';

const CODE = /\b([A-Z]{3,5}\d{3,4}[A-Z]?)\b/;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isLab = (s) => /\blab|\b(ELA|LO|LA)\b/i.test(s);
const DAY = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const mins = (t) => { const m = /(\d{1,2}):(\d{2})/.exec(t); return m ? +m[1] * 60 + +m[2] : null; };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const heads = (row) => row.map((c) => clean(c).toLowerCase());
export const cutTitle = (s) => clean(s).replace(/\s*\((?:[^()]*(?:theory|lab|project|only)[^()]*)\)\s*$/i, '');

// The weekly grid: two header rows of times for theory, two for lab, then a theory and a lab row per day.
function readGrid(rows) {
  const times = { theory: [], lab: [] }, found = []; let kind = '', key = '', day = -1, i = 0;
  for (const row of rows) for (const raw of row) {
    const c = clean(raw), low = c.toLowerCase();
    if (low === 'theory' || low === 'lab') { kind = low; i = 0; continue; }
    if (low === 'start' || low === 'end') { key = low; i = 0; continue; }
    if (/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.test(low)) { key = 'day'; day = DAY[low.slice(0, 3)]; i = 0; continue; }
    if (/^lunch$/.test(low) || !kind || !key) continue;
    if (key === 'start') { const prev = times[kind].at(-1)?.start ?? 0; let m = mins(c); if (m !== null && m < prev) m += 720; times[kind].push({ start: m }); }
    else if (key === 'end') { const t = times[kind][i++]; if (t) { let m = mins(c); if (m !== null && t.start !== null && m <= t.start) m += 720; t.end = m; } } else {
      const t = times[kind][i++], code = CODE.exec(c)?.[1];
      if (!code || !t || t.start == null || t.end == null) continue;
      const parts = c.split('-').map((x) => x.trim()), at = parts.findIndex((p) => p === code);
      found.push({ code, lab: kind === 'lab', day, start: t.start, end: t.end, room: parts.slice(at + 2).filter((p) => p && p !== 'ALL').join(' ') });
    }
  }
  // Two lab slots in a row are one class.
  const out = [];
  for (const s of found.sort((a, b) => a.day - b.day || a.start - b.start)) {
    const last = out.findLast((x) => x.day === s.day && x.code === s.code && x.lab === s.lab && x.room === s.room);
    if (last && s.start - last.end >= 0 && s.start - last.end <= 10) last.end = s.end; else out.push({ ...s });
  }
  return out;
}

export function readVtop(tables) {
  const out = { titles: {}, slots: [], attendance: [], exams: [], skipped: 0 };
  for (const rows of tables) {
    if (rows[0]?.[0] === 'TDCAL') { out.calendar = readCalendar(rows.slice(1)); out.calendarTried = true; continue; }
    if (rows[0]?.[0] === 'TDTERM') { out.term = clean(rows[0][1]); continue; }
    if (rows[0]?.[0] === 'TDATT') { const key = rows[0].slice(1).map(clean).join('|'), a = out.attendance.find((x) => x.key === key), got = readDetail(rows.slice(1)); if (a && (got.length || !a.held)) a.rows = got; continue; }
    const flat = rows.flat().map((c) => clean(c).toLowerCase());
    if (flat.includes('start') && flat.includes('end') && flat.some((c) => /^mon/.test(c))) { out.slots.push(...readGrid(rows)); continue; }
    const top = rows.findIndex((r) => r.length > 3 && heads(r).some((c) => /course|subject/.test(c))); if (top < 0) continue;
    const h = heads(rows[top]), col = (re) => h.findIndex((c) => re.test(c));
    const attended = col(/attended/), total = col(/total/);
    if (attended >= 0 && total >= 0) {
      const about = [col(/course.*(code|detail)/), col(/course.*title/), col(/course.*type/)].filter((i) => i >= 0);
      for (const r of rows.slice(top + 1)) {
        const text = about.map((i) => clean(r[i])).join(' - '), code = CODE.exec(text)?.[1], a = parseInt(r[attended], 10), t = parseInt(r[total], 10);
        if (!code || Number.isNaN(a) || Number.isNaN(t) || a > t) continue;
        const parts = text.split(' - ').map(clean); out.titles[code] ??= cutTitle(parts[parts.indexOf(code) + 1] || '');
        out.attendance.push({ code, lab: isLab(parts.at(-1)), attended: a, held: t, key: r.map(clean).join('|') });
      }
    } else if (col(/exam.*date|^date/) >= 0) {
      const got = readExamRows(rows.slice(top)); out.exams.push(...got.exams); out.skipped += got.skipped.length;
    } else if (col(/slot/) >= 0) {
      for (const r of rows.slice(top + 1)) { const cell = r.map(clean).find((c) => CODE.test(c) && /[a-z]{3}/.test(c.replace(CODE, ''))); if (!cell) continue; const code = CODE.exec(cell)[1]; const t = cutTitle(cell.slice(cell.indexOf(code) + code.length).replace(/^\s*-\s*/, '')); if (t) out.titles[code] = t; }
    }
  }
  return out;
}

// Adds what was read to the saved state. Names, minimums, topics and notes that are already here stay.
export function applyVtop(state, got, today) {
  const courses = state.courses.map((c) => ({ ...c }));
  const course = (code, lab) => {
    const title = got.titles[code] || code, name = lab && !/\blab/i.test(title) ? `${title} Lab` : title;
    let c = courses.find((x) => x.code === code && !!x.lab === lab) || courses.find((x) => !x.code && x.name.toLowerCase() === name.toLowerCase());
    if (!c) { c = { id: newId(), name, startAttended: 0, startHeld: 0 }; courses.push(c); }
    c.code = code; c.lab = lab; if (c.name === code && title !== code) c.name = name;
    return c;
  };
  let { slots, marks } = state, diffs = state.diffs || [];
  const before = (n) => { const d = new Date(`${today}T12:00`); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  if (got.slots.length) {
    slots = [...slots.filter((s) => !s.id.startsWith('v:')), ...got.slots.map((s) => ({ id: `v:${s.code}${s.lab ? 'L' : ''}:${s.day}:${s.start}`, courseId: course(s.code, s.lab).id, day: s.day, start: hhmm(s.start), end: hhmm(s.end), room: s.room }))];
    const fresh = new Set(slots.filter((s) => s.id.startsWith('v:')).map((s) => `${s.courseId}|${s.day}|${s.start}`));
    slots = slots.filter((s) => s.id.startsWith('v:') || !fresh.has(`${s.courseId}|${s.day}|${s.start}`)); // the same class typed in by hand earlier
  }
  for (const a of got.attendance) {
    const c = course(a.code, a.lab);
    if (!a.rows && got.term && c.postedOn > before(3)) continue; // the class list failed to load this time, so keep the last good numbers
    c.startAttended = a.attended; c.startHeld = a.held; c.countedTo = today;
    if (a.rows) {
      c.posted = a.rows; c.postedOn = today;
      const r = compare(c, marks, slots, diffs, before(30)); marks = r.keep; diffs = [...diffs.filter((d) => d.courseId !== c.id), ...r.diffs]; continue;
    }
    delete c.posted; delete c.postedOn;
    marks = marks.filter((m) => m.courseId !== c.id || m.id.split('@')[1] >= today); // VTOP's count already has the earlier ones
  }
  const withExams = examsToState({ courses, exams: state.exams }, got.exams, (x) => (x.code ? course(x.code, !!x.lab) : null));
  return { courses: withExams.courses, slots, marks, exams: withExams.exams, ...(diffs.length || state.diffs ? { diffs } : {}), ...(got.term ? { vtopTerm: got.term } : {}), ...(got.calendar ? { days: mergeDays(state.days || {}, got.calendar), daysFrom: got.calendar.from, daysTo: got.calendar.to } : {}) };
}

// Tables from copied page HTML. Only cell text is kept; nothing is ever put on the page.
export function tablesFrom(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('table')].filter((t) => !t.querySelector('table')).map((t) => [...t.rows].map((r) => [...r.cells].map((c) => clean(c.textContent)))).filter((t) => t.length);
}
export function tablesFromText(text) {
  if (text.startsWith('TDV1')) { const t = JSON.parse(text.slice(4)); if (Array.isArray(t) && t.every((x) => Array.isArray(x) && x.every(Array.isArray))) return t; throw new Error('bad'); }
  return [text.split(/\r?\n/).map((l) => l.split('\t'))];
}

/* The bookmark. It runs in your own VTOP tab after you have signed in, asks VTOP for the same three
   pages you could open from the menu, and hands the tables to your own dashboard when you tap. It sends nothing anywhere else
   and does not touch the password or the captcha. */
/* c8 ignore start */
async function reader(home, app, term) {
  const say = document.createElement('div');
  say.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:20px;transform:translateX(-50%);background:#111;color:#fff;font:18px sans-serif;padding:18px 24px;border-radius:16px;box-shadow:0 8px 40px #0008';
  document.body.append(say); say.textContent = 'Reading VTOP';
  try {
    if (!/^vtop\w*\.vit\.ac\.in$/.test(location.hostname)) throw new Error('Open VTOP and sign in first.');
    const id = document.querySelector('#authorizedIDX,#authorizedID,[name=authorizedID]')?.value, csrf = document.querySelector('[name=_csrf]')?.value || (typeof csrfValue === 'undefined' ? '' : csrfValue);
    if (!id || !csrf) throw new Error(term ? 'out' : 'Sign in to VTOP first, then try again.');
    const ask = async (path, more) => {
      const r = await fetch(`/vtop/${path}`, { method: 'POST', credentials: 'same-origin', body: new URLSearchParams({ _csrf: csrf, authorizedID: id, ...more }) });
      if (!r.ok) throw new Error(term ? 'out' : `VTOP answered ${r.status}. Sign in again.`);
      return new DOMParser().parseFromString(await r.text(), 'text/html');
    };
    const tables = (d) => [...d.querySelectorAll('table')].filter((t) => !t.querySelector('table')).map((t) => [...t.rows].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim())));
    // The attendance page, then the class-by-class list behind each course's View button.
    const attendance = async (sem, to) => {
      const d = await ask('processViewStudentAttendance', { semesterSubId: sem }), all = tables(d); to.push(...all);
      if (!all.some((t) => t.some((r) => r.some((c) => /attended/i.test(c))))) return false;
      for (const row of d.querySelectorAll('tr')) {
        const link = [...row.querySelectorAll('[onclick],[href]')].map((e) => `${e.getAttribute('onclick')} ${e.getAttribute('href')}`).find((x) => /AttendanceDetail\w*\(/.test(x)); if (!link || row.querySelector('tr')) continue;
        const args = [...link.slice(link.indexOf('(')).matchAll(/['"]([^'"]*)['"]/g)].map((m) => m[1]), [classId, slotName] = args.length > 3 ? args.slice(2) : args;
        try { to.push([['TDATT', ...[...row.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim())], ...tables(await ask('processViewAttendanceDetail', { semesterSubId: sem, classId, slotName })).flat()]); } catch { /* the totals are still useful */ }
      }
      return true;
    };
    if (term) {
      const out = [[['TDTERM', term]]]; if (!await attendance(term, out)) throw new Error('out');
      try { out.push(...tables(await ask('examinations/doSearchExamScheduleForStudent', { semesterSubId: term }))); } catch { /* next time */ }
      window.__td = `TDV1${JSON.stringify(out)}`; say.remove(); return;
    }
    const menu = await ask('academics/common/StudentTimeTableChn', { verifyMenu: 'true' });
    const terms = [...menu.querySelectorAll('#semesterSubId option')].filter((o) => o.value).slice(0, 4);
    if (!terms.length) throw new Error('VTOP did not list any semesters.');
    let out = null, name = '';
    for (const t of terms) { const d = await ask('processViewTimeTable', { semesterSubId: t.value }); if (d.querySelector('#timeTableStyle')) { out = tables(d); name = t.textContent.trim(); out.push([['TDTERM', t.value]]); say.textContent = 'Reading attendance';
      for (const f of [() => attendance(t.value, out), async () => out.push(...tables(await ask('examinations/doSearchExamScheduleForStudent', { semesterSubId: t.value })))]) { try { await f(); } catch { name += ', one page missing'; } }
      // The academic calendar for General Semester: pick the class group, list its months, open each one.
      const cal = [['TDCAL']];
      try {
        say.textContent = 'Reading the academic calendar'; await ask('academics/common/CalendarPreview', { verifyMenu: 'true' });
        const groups = [...(await ask('getDateForSemesterPreview', { paramReturnId: 'getDateForSemesterPreview', semSubId: t.value })).querySelectorAll('option')].filter((o) => o.value);
        const group = (groups.find((o) => /general/i.test(o.textContent) && /semester/i.test(o.textContent) && !/flex/i.test(o.textContent)) || groups.find((o) => o.value === 'ALL'))?.value || 'ALL';
        const list = await ask('getListForSemester', { paramReturnId: 'getListForSemester', semSubId: t.value, classGroupId: group });
        const months = [...new Set([...list.querySelectorAll('[onclick],[href]')].flatMap((e) => `${e.getAttribute('onclick')} ${e.getAttribute('href')}`.match(/\b\d{2}-[A-Za-z]{3}-\d{4}\b/g) || []))].slice(0, 14);
        for (const m of months) {
          const page = await ask('processViewCalendar', { calDate: m, semSubId: t.value, classGroupId: group }), n = 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.indexOf(m.slice(3, 6).toUpperCase()) / 3 + 1;
          for (const td of page.querySelectorAll('td')) {
            if (td.querySelector('td')) continue;
            const parts = [...td.querySelectorAll('span')].filter((x) => !x.querySelector('span')).map((x) => x.textContent), words = (parts.length ? parts : [/^\s*\d+/.exec(td.textContent)?.[0] || '', td.textContent.replace(/^\s*\d+/, '')]).map((x) => x.replace(/\s+/g, ' ').trim());
            if (/^\d{1,2}$/.test(words[0]) && +words[0] > 0 && +words[0] < 32) cal.push([`${m.slice(7)}-${String(n).padStart(2, '0')}-${words[0].padStart(2, '0')}`, ...words.slice(1).filter(Boolean)]);
          }
        }
      } catch { /* the rest is still useful */ }
      out.push(cal); break; } }
    if (!out) throw new Error('No timetable found in the latest semesters.');
    if (app) { window.__td = `TDV1${JSON.stringify(out)}`; say.remove(); return; }
    const b = document.createElement('button'); b.textContent = 'Copy'; b.style.cssText = 'font:18px sans-serif;margin-left:16px;padding:10px 18px;border:0;border-radius:20px;background:#ff8a3a;color:#111';
    const send = b.cloneNode(true); send.textContent = 'Send to the dashboard';
    send.onclick = () => {
      const to = new URL(home).origin, w = window.open(`${home}#import`, '_blank');
      const hear = (e) => { if (e.source !== w || e.origin !== to || e.data !== 'td-ready') return; removeEventListener('message', hear); w.postMessage(`TDV1${JSON.stringify(out)}`, to); say.textContent = 'Sent to the dashboard.'; setTimeout(() => say.remove(), 4000); };
      if (w) addEventListener('message', hear); else say.append(' The new tab was blocked. Use Copy.');
    };
    b.onclick = async () => { await navigator.clipboard.writeText(`TDV1${JSON.stringify(out)}`); say.textContent = 'Copied. Paste it in the dashboard.'; setTimeout(() => say.remove(), 4000); };
    say.textContent = name; say.append(send, b);
  } catch (e) { if (app) window.__td = `!${e.message}`; say.textContent = e.message; setTimeout(() => say.remove(), 7000); }
}
/* c8 ignore stop */
export const bookmark = (home) => `javascript:${encodeURIComponent(`(${reader})(${JSON.stringify(home)})`)}`;

// The Android app has its own VTOP screen, and runs the same reader there when you tap Import.
export const VTOP = 'https://vtopcc.vit.ac.in/vtop/login';
export const appReader = (term = '') => `(${reader})('', true, ${JSON.stringify(term)})`;
// True once you are signed in. Reads only whether VTOP's page has your session on it.
export const SIGNED_IN = "document.readyState==='complete'&&!!document.querySelector('#authorizedIDX,#authorizedID,[name=authorizedID]')?.value&&![...document.querySelectorAll('input[type=\"password\"]')].some((e)=>e.offsetParent)";

// The other half: a dashboard tab opened by the bookmark says it is ready and takes one message, from VTOP only.
export const fromVtop = (origin) => /^https:\/\/vtop\w*\.vit\.ac\.in$/.test(origin);
export function receive(use) {
  if (location.hash !== '#import') return;
  history.replaceState(null, '', location.pathname);
  const from = window.opener; if (!from) return;
  const hear = (e) => { if (e.source !== from || !fromVtop(e.origin) || typeof e.data !== 'string' || e.data.length > 2e6) return; removeEventListener('message', hear); window.opener = null; use(e.data); };
  addEventListener('message', hear);
  from.postMessage('td-ready', '*'); // says nothing private, so any opener may hear it
}
