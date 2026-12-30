import { h, button, sheet } from './ui.js';
import { dayTitle } from './academic.js';
import { now, addDays, hhmm, DAYS, shortDate } from './clock.js';
import { dayKey } from './schedule.js';
import { ownSheet } from './reminders.js';
import { dayRange } from './dial.js';

export function eventSheet(model, e) {
  const own = String(e.id).startsWith('own:') && model.store.state.ownEvents.find((x) => `own:${x.id}` === e.id); if (own) { ownSheet(model, own); return; }
  sheet(e.title, (close) => h('div', { class: 'form' },
    h('p', null, e.allDay ? `${shortDate(e.start)}, all day` : `${shortDate(e.start)}, ${hhmm(e.start)} to ${hhmm(e.end)}`),
    e.place ? h('p', { class: 'dim' }, e.place) : '',
    e.kind === 'class' && e.start <= now() ? h('div', { class: 'marks' }, [['attended', 'Attended'], ['missed', 'Missed'], ['cancelled', 'Cancelled']]
      .map(([k, t]) => button(t, () => { model.mark(e, k); close(); }, '', { 'aria-pressed': String(model.markOf(e.id) === k) }))) : '',
    h('div', { class: 'acts' }, button('Close', close))));
}
// For when the university changes a day after the calendar was imported.
function daySheet(model, d) {
  const { store } = model, k = dayKey(d), x = store.state.days[k];
  sheet(shortDate(d), (close) => {
    const pick = h('select', { class: 'field' }, h('option', { value: '' }, 'As usual'), h('option', { value: 'off' }, 'No classes'), [1, 2, 3, 4, 5, 6, 0].filter((n) => n !== d.getDay()).map((n) => h('option', { value: n }, `${DAYS[n]} timetable`)));
    pick.value = x?.off ? 'off' : x?.order !== undefined && x.order !== d.getDay() ? String(x.order) : '';
    const save = () => { const v = pick.value; store.save('state', { days: { ...store.state.days, [k]: v === 'off' ? { ...(x?.off ? x : {}), off: true, mine: true } : { order: v === '' ? d.getDay() : +v, mine: true } } }); close(); };
    return h('div', { class: 'form' }, dayTitle(d, store.state.days) ? h('p', null, dayTitle(d, store.state.days)) : '', h('label', null, 'Classes on this day', pick), h('p', { class: 'dim' }, 'A day you set here stays that way when you import from VTOP again.'), h('div', { class: 'acts' }, button('Cancel', close), button('Save', save, 'main')));
  });
}
// Side by side when two things overlap.
function lanes(list) {
  const out = []; let group = [], until = 0;
  const flush = () => { const n = Math.max(0, ...group.map((g) => g.lane)) + 1; group.forEach((g) => { g.of = n; }); group = []; };
  for (const e of list) {
    if (+e.start >= until) { flush(); until = 0; }
    const used = new Set(group.filter((g) => g.e.end > e.start).map((g) => g.lane)); let lane = 0; while (used.has(lane)) lane++;
    const g = { e, lane, of: 1 }; group.push(g); out.push(g); until = Math.max(until, +e.end);
  }
  flush(); return out;
}
export function calendarScreen({ model }) {
  let week = 0;
  const title = h('h1'), grid = h('section', { class: 'panel week' });
  const step = (n) => () => { week = n ? week + n : 0; update(); };
  const el = h('div', { class: 'page rise' }, h('header', null, title, button('Add', () => ownSheet(model)), button('Earlier', step(-1)), button('This week', step(0)), button('Later', step(1))), grid);
  function update() {
    const t = now(), monday = addDays(t, -((t.getDay() + 6) % 7) + week * 7);
    const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(monday, i); return { d, list: model.entries(d) }; });
    const ranges = days.map(({ d, list }) => dayRange(list.map((e) => ({ ...e, start: new Date(Math.max(e.start, d)), end: new Date(Math.min(e.end, addDays(d, 1))) })), new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)));
    const lo = Math.min(...ranges.map((r) => r.lo)), hi = Math.max(...ranges.map((r) => r.hi)), pos = (x) => `${(x - lo) / (hi - lo) * 100}%`;
    const last = days[6].d;
    title.textContent = `${monday.getDate()}${monday.getMonth() === last.getMonth() ? '' : ` ${monday.toLocaleDateString('en-GB', { month: 'long' })}`} to ${last.getDate()} ${last.toLocaleDateString('en-GB', { month: 'long' })}`;
    const hours = Array.from({ length: (hi - lo) / 2 - 1 }, (_, i) => lo + 2 + i * 2);
    const line = (x, cls = 'ln') => { const n = h('div', { class: cls }, cls === 'ln' ? '' : h('i')); n.style.top = pos(x); return n; };
    grid.replaceChildren(h('div'), ...days.map(({ d, list }) => h('div', { class: `d ${dayKey(d) === dayKey(t) ? 'on' : ''}` }, h('button', { type: 'button', class: 'date', 'aria-label': `Classes on ${shortDate(d)}`, onclick: () => daySheet(model, d) }, `${DAYS[d.getDay()].slice(0, 3)} `, h('b', null, String(d.getDate()))),
      list.filter((e) => e.allDay).map((e) => h('button', { type: 'button', class: `chip ${e.kind}`, onclick: () => (e.kind === 'day' ? daySheet(model, d) : eventSheet(model, e)) }, e.title)))),
    h('div', { class: 'hrs' }, hours.map((x) => { const n = h('span', null, String(x)); n.style.top = pos(x); return n; })),
    ...days.map(({ d, list }) => h('div', { class: `lane ${dayKey(d) === dayKey(t) ? 'on' : ''}`, onclick: (e) => { // an empty spot adds an event there
      if (e.target.closest('.blk')) return; const r = e.currentTarget.getBoundingClientRect(), x = Math.min(23, Math.max(0, Math.floor(lo + (e.clientY - r.top) / r.height * (hi - lo))));
      ownSheet(model, { date: dayKey(d), start: `${String(x).padStart(2, '0')}:00` });
    } }, hours.map((x) => line(x)),
      dayKey(d) === dayKey(t) ? line((t - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 3600000, 'nowline') : '',
      lanes(list.filter((e) => !e.allDay)).map(({ e, lane, of }) => {
        const a = Math.max(0, (e.start - d.setHours(0, 0, 0, 0)) / 3600000), b = Math.min(24, (e.end - d) / 3600000);
        const n = h('button', { type: 'button', class: `blk ${e.kind} ${model.markOf(e.id)}`, 'aria-label': `${e.title}, ${hhmm(e.start)}`, onclick: () => eventSheet(model, e) }, h('div', null, e.title), h('div', null, hhmm(e.start)));
        Object.assign(n.style, { top: pos(a), height: `max(30px, ${(b - a) / (hi - lo) * 100}%)`, left: `${lane / of * 100}%`, width: `calc(${100 / of}% - 3px)` }); return n;
      }))));
  }
  return { el, update };
}
