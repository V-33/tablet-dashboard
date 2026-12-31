import { h, button, sheet } from './ui.js';
import { now, shortDate } from './clock.js';
import { dayKey, parseWhen } from './schedule.js';
import { readVtop, applyVtop, tablesFrom, tablesFromText, bookmark } from './vtop.js';
import { countDays } from './academic.js';
import { readExamTable, examsToState } from './exams.js';
import { tablet } from './tablet.js';
import { openVtop } from './vtop-sync.js';

export function importSheet({ model, notify }, given = '') {
  const home = location.origin + location.pathname;
  const { store } = model;
  sheet('Import from VTOP', (close) => {
    const text = h('textarea', { class: 'field', rows: 3, 'aria-label': 'Paste here', placeholder: 'Paste here' });
    const out = h('div', { class: 'scroll found', role: 'status' }), ok = button('Import', save, 'main', { disabled: true });
    let next = null;
    const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    function look(tables, plain) {
      next = null; let lines = [];
      try {
        const got = readVtop(tables), other = !got.exams.length && plain ? readExamTable(plain).exams : [];
        if (got.slots.length) lines.push(`Timetable: ${count(got.slots.length, 'class', 'classes')} a week`);
        if (got.attendance.length) { const n = got.attendance.filter((a) => a.rows).length; lines.push(`Attendance: ${count(got.attendance.length, 'course')}${n ? `, class by class for ${n === got.attendance.length ? 'all' : n}` : ''}`); }
        if (got.calendar) { const n = countDays(got.calendar.days); lines.push(`Academic calendar, ${shortDate(parseWhen(got.calendar.from))} to ${shortDate(parseWhen(got.calendar.to))}: ${count(n.off, 'weekday')} without classes, ${count(n.swapped, 'day')} on another day's timetable`); }
        else if (got.calendarTried) lines.push('The academic calendar could not be read, so holidays stay as they are.');
        const exams = got.exams.length ? got.exams : other;
        if (exams.length) lines.push(`Exams: ${exams.map((x) => `${x.name}, ${shortDate(parseWhen(x.date))}`).join('; ')}`);
        if (got.skipped) lines.push(`${count(got.skipped, 'exam')} without a date or time yet`);
        if (got.slots.length || got.attendance.length || got.exams.length || got.calendar) next = { ...applyVtop(store.state, got, dayKey(now())), ...(got.attendance.length ? { vtopAt: +now() } : {}) };
        else if (other.length) next = examsToState(store.state, other);
      } catch { lines = []; next = null; }
      out.replaceChildren(...(lines.length ? lines.map((x) => h('p', null, x)) : [h('p', { class: 'warn' }, 'No timetable, attendance or exams found in that. Copy the whole page or table and try again.')]));
      ok.disabled = !next;
    }
    text.addEventListener('paste', (e) => {
      const html = e.clipboardData?.getData('text/html'), plain = e.clipboardData?.getData('text/plain') || '';
      e.preventDefault(); text.value = plain.slice(0, 200); // the full copy can be large, so only a glimpse is shown
      try { const tables = plain.startsWith('TDV1') || !html ? tablesFromText(plain) : tablesFrom(html); look(tables.length ? tables : tablesFromText(plain), plain); } catch { look([], ''); }
    });
    text.addEventListener('input', () => { try { look(tablesFromText(text.value), text.value); } catch { look([], ''); } });
    if (given) { try { look(tablesFromText(given), given); } catch { look([], ''); } }
    function save() { store.save('state', next); close(); notify('Imported from VTOP', { stay: 3000 }); }
    const copy = button('Copy bookmark', async () => { try { await navigator.clipboard.writeText(bookmark(home)); copy.textContent = 'Copied'; } catch { text.value = bookmark(home); text.select(); } });
    const signIn = button('Open VTOP', () => { close(); openVtop(); }, 'main', { autofocus: true });
    return h('div', { class: 'form' },
      h('p', { class: 'dim' }, given ? 'This is what VTOP sent. Check it, then import.' : tablet() ? 'Open VTOP and sign in there. The import then starts by itself, or tap Import at the top. The app does not read or keep your password. You can also copy a VTOP page and paste it here.' : 'Sign in to VTOP in Chrome and use the bookmark. It sends everything here. Without the bookmark, copy the timetable, attendance or exam page and paste them one at a time. Your password never comes here.'),
      given ? '' : text, out, h('div', { class: 'acts' }, h('span', { class: 'push' }, given ? '' : tablet() ? signIn : copy), button('Cancel', close), ok));
  });
}
