// Reminders you set on your own events and to-dos. Class reminders are separate (Settings > Remind me before).
import { h, button, sheet, confirmSheet } from './ui.js';
import { now, hhmm, shortDate, addDays } from './clock.js';
import { dayKey, parseWhen } from './schedule.js';
import { newId } from './ids.js';

const LEADS = [['', 'None'], ['0', 'At the time'], ['10', '10 min before'], ['60', '1 hour before'], ['1440', '1 day before']];
const pad = (n) => String(n).padStart(2, '0'), clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const eventStart = (x) => parseWhen(`${x.date}T${x.start || '09:00'}`); // all-day events remind at 9:00
export const eventReminder = (x) => (x.remind === '' || x.remind === undefined ? null : +eventStart(x) - x.remind * 60000);
export const todoReminder = (task, list) => list.find((r) => r.id === task.id) || list.find((r) => r.title === task.title); // Google gives a new to-do another id when it syncs
export const whenText = (d, t) => (dayKey(d) === dayKey(t) ? hhmm(d) : `${shortDate(d).replace(',', '')} ${hhmm(d)}`);

export function allReminders({ ownEvents = [], todoReminders = [] }, tasks) {
  const out = ownEvents.map((x) => ({ key: `e:${x.id}@${eventReminder(x)}`, at: eventReminder(x), title: x.title, text: x.start ? `${shortDate(eventStart(x))}, ${hhmm(eventStart(x))}` : shortDate(eventStart(x)) }));
  for (const t of tasks) { const r = !t.done && todoReminder(t, todoReminders); if (r) out.push({ key: `t:${r.id}@${r.at}`, at: r.at, title: t.title, text: 'To-do' }); }
  return out.filter((r) => r.at).sort((a, b) => a.at - b.at);
}
export const dueNow = (list, t, shown) => list.filter((r) => r.at <= t && t - r.at < 12 * 3600000 && !shown.includes(r.key));

export function ownSheet(model, x = {}) {
  const { store } = model;
  sheet(x.id ? 'Edit event' : 'Add event', (close) => {
    const f = (props) => h('input', { class: 'field', ...props });
    const title = f({ value: x.title || '', maxlength: 120, autofocus: !x.id }), date = f({ type: 'date', value: x.date || dayKey(now()) }), a = f({ type: 'time', value: x.start || '' }), b = f({ type: 'time', value: x.end || '' });
    const remind = h('select', { class: 'field' }, LEADS.map(([v, t]) => h('option', { value: v }, t))), err = h('p', { class: 'warn', role: 'alert' }); remind.value = x.remind ?? '';
    const save = () => {
      const next = { id: x.id || newId(), title: title.value.trim(), date: date.value, start: a.value, end: a.value ? b.value : '', remind: remind.value };
      if (!next.title) { err.textContent = 'Give the event a name.'; return; } if (!next.date) { err.textContent = 'Choose a date.'; return; }
      if (next.start && !next.end) { const e = parseWhen(`${next.date}T${next.start}`); e.setHours(e.getHours() + 1); next.end = dayKey(e) === next.date ? clock(e) : '23:59'; }
      if (next.start && next.end <= next.start) { err.textContent = 'The end has to be after the start.'; return; }
      model.quiet([{ key: `e:${next.id}@${eventReminder(next)}`, at: eventReminder(next) }]);
      store.save('state', { ownEvents: [...store.state.ownEvents.filter((e) => e.id !== next.id), next] }); close();
    };
    const remove = () => { close(); confirmSheet(`Delete ${x.title}?`, 'It is removed from this tablet.', 'Delete', () => store.save('state', { ownEvents: store.state.ownEvents.filter((e) => e.id !== x.id) })); };
    return h('div', { class: 'form' }, h('label', null, 'Name', title), h('label', null, 'Date', date), h('div', { class: 'pair' }, h('label', null, 'Starts (blank for all day)', a), h('label', null, 'Ends', b)), h('label', null, 'Reminder', remind), err,
      h('div', { class: 'acts' }, x.id ? button('Delete', remove, 'danger push') : h('span', { class: 'push' }), button('Cancel', close), button('Save', save, 'main')));
  });
}

export function todoSheet(model, task) {
  const { store } = model, had = todoReminder(task, store.state.todoReminders);
  sheet('Remind me', (close) => {
    const start = had ? new Date(had.at) : new Date(+now() + 3600000); if (!had) start.setMinutes(0, 0, 0);
    const date = h('input', { class: 'field', type: 'date', value: dayKey(start) }), time = h('input', { class: 'field', type: 'time', value: clock(start) }), err = h('p', { class: 'warn', role: 'alert' });
    const put = (r) => { store.save('state', { todoReminders: [...store.state.todoReminders.filter((x) => x !== had && x.at > addDays(now(), -30)), ...(r ? [r] : [])] }); close(); };
    const save = () => { const at = date.value && time.value ? +parseWhen(`${date.value}T${time.value}`) : 0; if (!(at > now())) { err.textContent = 'Choose a time that is still to come.'; return; } put({ id: task.id, title: task.title, at }); };
    return h('div', { class: 'form' }, h('p', null, task.title), h('div', { class: 'pair' }, h('label', null, 'Date', date), h('label', null, 'Time', time)), err,
      h('div', { class: 'acts' }, had ? button('Remove', () => put(null), 'push') : h('span', { class: 'push' }), button('Cancel', close), button('Save', save, 'main')));
  });
}
