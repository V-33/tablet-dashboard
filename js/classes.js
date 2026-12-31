import { h, button, sheet, confirmSheet } from './ui.js';
import { DAYS, hhmm, shortDate } from './clock.js';
import { parseWhen } from './schedule.js';
import { importSheet } from './import-sheet.js';
import { missText, newId } from './model.js';

const field = (label, props) => { const input = h('input', { class: 'field', ...props }); return { input, el: h('label', null, label, input) }; };
const num = (x) => (x.input.value === '' ? undefined : Math.max(0, Math.round(+x.input.value) || 0));

export function classesScreen({ model, notify, vtop }) {
  const { store } = model;
  const courseList = h('section', { class: 'panel pad scroll' }), right = h('section', { class: 'panel pad scroll' });
  const fetch = button('Import from VTOP', () => (vtop?.ready() ? vtop.start() : importSheet({ model, notify })));
  const addSlot = button('Add class time', () => slotSheet());
  const el = h('div', { class: 'page rise' }, h('header', null, h('h1', null, 'Classes'), fetch, button('Add course', () => courseSheet()), addSlot), h('div', { class: 'two' }, courseList, right));

  function courseSheet(c = {}) {
    sheet(c.id ? 'Edit course' : 'Add course', (close) => {
      const name = field('Name', { value: c.name || '', maxlength: 80 }), n = { type: 'number', inputmode: 'numeric', min: 0 };
      const min = field(`Minimum % (blank uses ${store.state.defaultMin}%)`, { ...n, max: 100, value: c.min ?? '' }), total = field('Classes in the whole term, if known', { ...n, value: c.total ?? '' });
      const att = field('Attended so far', { ...n, value: c.startAttended ?? '' }), held = field('Held so far', { ...n, value: c.startHeld ?? '' });
      const err = h('p', { class: 'warn', role: 'alert' });
      const save = () => {
        const next = { ...c, id: c.id || newId(), name: name.input.value.trim(), min: num(min), total: num(total), startAttended: num(att) || 0, startHeld: num(held) || 0 };
        if (!next.name) { err.textContent = 'Give the course a name.'; return; }
        if (next.startAttended > next.startHeld) { err.textContent = 'Attended cannot be more than held.'; return; }
        if (next.min > 100) next.min = 100;
        store.save('state', { courses: c.id ? store.state.courses.map((x) => (x.id === c.id ? next : x)) : [...store.state.courses, next] }); close();
      };
      const remove = () => { close(); confirmSheet(`Delete ${c.name}?`, 'Its class times, attendance, exams and topics go too. This cannot be undone.', 'Delete', () => store.save('state', { courses: store.state.courses.filter((x) => x.id !== c.id), slots: store.state.slots.filter((x) => x.courseId !== c.id), marks: store.state.marks.filter((x) => x.courseId !== c.id), diffs: store.state.diffs.filter((x) => x.courseId !== c.id), exams: store.state.exams.filter((x) => x.courseId !== c.id), topics: store.state.topics.filter((x) => x.courseId !== c.id) })); };
      return h('div', { class: 'form' }, name.el, h('div', { class: 'pair' }, att.el, held.el), min.el, total.el, h('p', { class: 'dim' }, 'Classes you mark here are added to the "so far" numbers.'), err,
        h('div', { class: 'acts' }, c.id ? button('Delete', remove, 'danger push') : h('span', { class: 'push' }), button('Cancel', close), button('Save', save, 'main')));
    });
  }
  function slotSheet(x = {}) {
    if (!store.state.courses.length) return notify('Add a course first.');
    sheet(x.id ? 'Edit class time' : 'Add class time', (close) => {
      const course = h('select', { class: 'field' }, store.state.courses.map((c) => h('option', { value: c.id }, c.name)));
      const day = h('select', { class: 'field' }, [1, 2, 3, 4, 5, 6, 0].map((d) => h('option', { value: d }, DAYS[d])));
      if (x.id) { course.value = x.courseId; day.value = x.day; } else day.value = slotSheet.day ?? 1;
      const a = field('Starts', { type: 'time', value: x.start || '09:00' }), b = field('Ends', { type: 'time', value: x.end || '10:00' }), room = field('Room', { value: x.room || '', maxlength: 60 });
      const err = h('p', { class: 'warn', role: 'alert' });
      const save = () => {
        if (!a.input.value || b.input.value <= a.input.value) { err.textContent = 'The end has to be after the start.'; return; }
        const next = { id: x.id || newId(), courseId: course.value, day: +day.value, start: a.input.value, end: b.input.value, room: room.input.value.trim() };
        slotSheet.day = next.day;
        store.save('state', { slots: x.id ? store.state.slots.map((s) => (s.id === x.id ? next : s)) : [...store.state.slots, next] }); close();
      };
      return h('div', { class: 'form' }, h('label', null, 'Course', course), h('label', null, 'Day', day), h('div', { class: 'pair' }, a.el, b.el), room.el, err,
        h('div', { class: 'acts' }, x.id ? button('Delete', () => { store.save('state', { slots: store.state.slots.filter((s) => s.id !== x.id) }); close(); }, 'danger push') : h('span', { class: 'push' }), button('Cancel', close), button('Save', save, 'main')));
    });
  }
  function update() {
    const { courses, slots } = store.state;
    addSlot.hidden = !courses.length; fetch.textContent = vtop?.ready() ? 'Sync with VTOP' : 'Import from VTOP';
    courseList.replaceChildren(h('h2', null, 'Attendance'), store.state.vtopAt ? h('p', { class: 'dim' }, `Last synced ${shortDate(new Date(store.state.vtopAt))}, ${hhmm(new Date(store.state.vtopAt))}${vtop?.live() ? '. Refreshing by itself.' : ''}`) : '', ...(courses.length ? courses.map((c) => {
      const wait = model.waiting(c), st = model.stats(c), [msg, tone] = missText(st);
      return h('button', { type: 'button', class: 'line', onclick: () => courseSheet(c) }, h('div', { class: 'g' }, h('div', null, c.name), h('div', { class: 'dim' }, `${st.attended} of ${st.held} attended, minimum ${st.min}%${wait ? `, ${wait} not on VTOP yet` : ''}`)), h('div', { class: 'end' }, h('div', null, st.percent === null ? '' : `${st.percent.toFixed(1)}%`), h('div', { class: tone }, msg)));
    }) : [h('p', { class: 'dim pad' }, 'No courses yet. Add one to start tracking.')]));
    const names = new Map(courses.map((c) => [c.id, c.name])), open = model.unmarked(), diffs = model.diffs();
    right.replaceChildren(...(diffs.length ? [h('h2', { class: 'acc' }, 'VTOP says otherwise'), ...diffs.map((d) => h('div', { class: 'line' }, h('div', { class: 'g' }, h('div', null, names.get(d.courseId)), h('div', { class: 'dim' }, `${shortDate(parseWhen(d.id.split('@')[1]))}. You marked ${d.mine}, VTOP says ${d.ok ? 'present' : 'absent'}`)), button('OK', () => store.save('state', { diffs: store.state.diffs.filter((x) => x.id !== d.id) }), '', { 'aria-label': 'Remove from this list' })))] : []), ...(open.length ? [h('h2', { class: 'acc' }, 'Not marked yet'), ...open.map((e) => h('div', { class: 'line' }, h('div', { class: 'g' }, h('div', null, e.title), h('div', { class: 'dim' }, `${shortDate(e.start)}, ${hhmm(e.start)}`)), button('Attended', () => model.mark(e, 'attended')), button('Missed', () => model.mark(e, 'missed')), button('Cancelled', () => model.mark(e, 'cancelled'))))] : []),
      h('h2', null, 'Weekly timetable'), store.state.daysTo ? h('p', { class: 'dim pad' }, `Holidays and day orders are known until ${shortDate(parseWhen(store.state.daysTo))}. Tap a date in Calendar to change one.`) : '', ...(slots.length ? [1, 2, 3, 4, 5, 6, 0].flatMap((d) => slots.filter((s) => s.day === d).sort((p, q) => p.start.localeCompare(q.start))
        .map((s) => h('button', { type: 'button', class: 'line', onclick: () => slotSheet(s) }, h('div', { class: 'dim' }, DAYS[d].slice(0, 3)), h('div', null, `${s.start} to ${s.end}`), h('div', { class: 'g' }, names.get(s.courseId) || ''), h('div', { class: 'dim' }, s.room)))) : [h('p', { class: 'dim pad' }, 'No class times yet.')]));
  }
  return { el, update };
}
