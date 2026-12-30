import { h, s, button, icon, countTo, calm } from './ui.js';
import { makeDial } from './dial.js';
import { now, hhmm, span, shortDate, DAYS } from './clock.js';
import { nowNext, dayKey, parseWhen } from './schedule.js';
import { missText, toneColor, newId } from './model.js';
import { saveNote } from './notes-db.js';
import { eventSheet } from './calendar.js';
import { todoSheet, todoReminder, whenText } from './reminders.js';

export function greeting(t) {
  const x = t.getHours();
  return x < 5 ? 'Still up' : x < 12 ? 'Good morning' : x < 17 ? 'Good afternoon' : x < 22 ? 'Good evening' : 'Good night';
}
const spanEl = (cls, text = '') => h('span', { class: cls }, text);
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export function homeScreen({ model, go, notify }) {
  const { store } = model;
  const dial = makeDial();
  const hello = h('div'), sync = h('div', { class: 'dim' }), sun = h('div', { class: 'dim' }), date = h('div', { class: 'date' }, h('div'), h('div'));

  const nowState = spanEl(''), nowRight = spanEl('dim'), title = h('h1'), where = h('div', { class: 'dim' }), fill = h('i'), nowBar = h('div', { class: 'bar' }, fill);
  let target = null;
  const MARKS = [['attended', 'Attended', 'var(--good)'], ['missed', 'Missed', 'var(--warn)'], ['cancelled', 'Cancelled', '#d3d6d9']];
  const marks = h('div', { class: 'marks', role: 'group', 'aria-label': 'Mark this class' }, MARKS.map(([key, text, on]) => {
    const b = button(text, () => { if (target) model.mark(target, key); }, '', { 'data-key': key });
    b.style.setProperty('--on', on); return b;
  }));
  const next = h('div', { class: 'next' });
  const nowCard = h('section', { class: 'panel now', 'aria-label': 'Now and next' }, h('div', { class: 'row between' }, nowState, nowRight), title, where, nowBar, marks, next);

  const wx = h('section', { class: 'panel wx', 'aria-label': 'Weather' });
  const todayCount = spanEl('dim'), todayList = h('div', { class: 'list' });
  const today = h('section', { class: 'panel today' }, h('div', { class: 'row between' }, h('h2', null, 'Today'), todayCount), todayList);

  const left = spanEl('dim'), taskList = h('div', { class: 'list' });
  const entry = h('input', { class: 'field', placeholder: 'Add a to-do', 'aria-label': 'Add a to-do', maxlength: 300, enterkeyhint: 'done', onkeydown: (e) => { if (e.key === 'Enter') add(); } });
  const add = () => { const t = entry.value.trim(); if (!t) return entry.focus(); entry.value = ''; model.addTask(t); };
  const todo = h('section', { class: 'panel todo' }, h('div', { class: 'row between' }, h('h2', null, 'To-do'), left), taskList, h('div', { class: 'addrow' }, entry, button('Add', add)));

  const text = h('textarea', { class: 'field', placeholder: 'Write a note', 'aria-label': 'Quick note' });
  text.value = homeScreen.draft || '';
  text.addEventListener('input', () => { homeScreen.draft = text.value; });
  const keep = async () => {
    const t = text.value.trim(); if (!t) return text.focus();
    try { await saveNote({ id: newId(), kind: 'text', title: '', text: t, changed: Date.now() }); } catch { return notify('The note could not be saved. Storage may be full.'); }
    text.value = homeScreen.draft = ''; notify('Saved to Notes', { stay: 2500 });
  };
  const quick = h('section', { class: 'panel quick' }, h('div', { class: 'row between' }, h('h2', null, 'Quick note'), button('Save', keep)), text);
  const att = h('section', { class: 'panel att', 'aria-label': 'Attendance' });

  const col = (w, ...k) => { const c = h('div', { class: 'col rise' }, ...k); c.style.setProperty('--w', w); return c; };
  att.classList.add('rise'); att.style.setProperty('--w', '.21s');
  const el = h('div', { class: 'home' }, col('0s', h('section', { class: 'hero' }, dial.el, h('div', null, date, hello, sun, sync)), nowCard), col('.07s', wx, today), col('.14s', todo, quick), att);

  function drawNow(entries, t) {
    const { now: cur, next: nx, progress } = nowNext(entries, t);
    const waiting = entries.filter((e) => model.needsMark(e, t)).at(-1);
    const lastClass = entries.filter((e) => e.kind === 'class' && e.end <= t).at(-1);
    target = cur?.kind === 'class' ? cur : !cur ? waiting || lastClass || null : null;
    const shown = cur || target;
    set(nowState, cur ? 'Now' : target ? (t - target.end < 30 * 60000 ? 'Just finished' : 'Last class') : 'Now'); nowState.className = cur ? 'acc' : 'dim';
    set(nowRight, cur ? `${span(cur.end - t)} left` : target ? `Ended ${hhmm(target.end)}` : '');
    set(title, shown ? shown.title : nx ? 'Free' : 'Nothing else today');
    set(where, shown ? [`${hhmm(shown.start)} to ${hhmm(shown.end)}`, shown.place].filter(Boolean).join(', ') : nx ? `Until ${hhmm(nx.start)}` : '');
    nowBar.hidden = !cur; fill.style.transform = `scaleX(${progress.toFixed(3)})`;
    marks.hidden = !target;
    const m = target && model.markOf(target.id);
    for (const b of marks.children) b.setAttribute('aria-pressed', b.dataset.key === m);
    next.replaceChildren(...(nx ? [h('div', { class: 'row between' }, spanEl('dim', 'Next'), spanEl('dim', `in ${span(nx.start - t)}`)),
      h('div', { class: 'row between' }, h('b', { class: 'cut' }, nx.title), spanEl('keep', [hhmm(nx.start), nx.place].filter(Boolean).join(', ')))]
      : [spanEl('dim', shown ? 'Nothing else today' : '')]));
  }

  let wxKey = '';
  function drawWeather(t) {
    const w = store.cache.weather, place = store.state.place;
    const hours = (w?.hours || []).filter((x) => x.time > t - 3600000).slice(0, 8);
    const key = JSON.stringify([w?.fetchedAt, place?.label, model.weatherProblem, hours[0]?.time, store.state.effects]);
    if (key === wxKey) return; wxKey = key;
    if (!place) return wx.replaceChildren(h('div', { class: 'empty' }, h('p', null, 'Set your town to see the weather.'), button('Choose town', () => go('settings'))));
    if (!w) return wx.replaceChildren(h('div', { class: 'empty dim' }, model.weatherProblem || 'Getting the weather'));
    const change = w.changesAt && w.changesAt > t ? `${w.wetNow ? 'Dry' : 'Rain'} from ${hhmm(new Date(w.changesAt))}` : w.wetNow ? 'Rain all day' : 'No rain ahead';
    const old = t - w.fetchedAt > 2 * 3600000;
    const wet = ['rain', 'heavy', 'storm'].includes(w.scene) && store.state.effects && !old;
    wx.replaceChildren(wet ? h('div', { class: `sky rain ${w.scene} ${w.scene === 'storm' ? 'flash' : ''}`, 'aria-hidden': 'true' }, h('i'), h('i')) : '',
      h('div', { class: 'top' }, h('div', { class: 'big' }, `${w.temp}°`),
        h('div', null, h('div', null, w.label), h('div', { class: 'dim' }, `${w.low}° to ${w.high}°`)),
        spanEl(old ? 'warn' : 'dim', old ? `From ${hhmm(new Date(w.fetchedAt))}` : change)),
      h('div', { class: 'hours', role: 'img', 'aria-label': `Chance of rain: ${hours.map((x) => `${new Date(x.time).getHours()}:00 ${x.chance}%`).join(', ')}` },
        hours.map((x, i) => {
          const bar = h('i'); bar.style.transform = `scaleY(${Math.max(0.05, x.chance / 100)})`; if (x.chance < 15) bar.style.background = '#3a3f44';
          if (!calm()) bar.animate([{ transform: 'scaleY(0)' }, { transform: bar.style.transform }], { duration: 500, delay: 250 + i * 50, fill: 'backwards', easing: 'ease-out' });
          return h('div', null, h('div', { class: 'cell' }, bar), h('div', { class: 't' }, String(new Date(x.time).getHours())), h('div', { class: 'dim' }, `${x.chance}%`));
        })));
  }

  function drawToday(entries, t) {
    set(todayCount, entries.some((e) => e.kind !== 'day') ? `${entries.filter((e) => e.kind !== 'day' && (e.allDay || e.end > t)).length} left` : '');
    if (!entries.length) return todayList.replaceChildren(h('div', { class: 'empty' }, h('p', { class: 'dim' }, store.state.slots.length || model.linked() ? 'Nothing on today.' : 'Add your timetable, or link Google Calendar in Settings.'), store.state.slots.length || model.linked() ? '' : button('Add classes', () => go('classes'))));
    todayList.replaceChildren(...entries.map((e) => {
      const live = !e.allDay && e.start <= t && e.end > t, past = !e.allDay && e.end <= t, m = model.markOf(e.id);
      const side = m ? [m[0].toUpperCase() + m.slice(1), { attended: 'good', missed: 'warn', cancelled: 'dim' }[m]] : model.needsMark(e, t) ? ['Mark', 'acc'] : [e.place, 'dim'];
      return h('button', { type: 'button', class: `ev ${live ? 'live' : past ? 'past' : ''}`, onclick: () => eventSheet(model, e) }, spanEl('t', e.allDay ? 'Day' : hhmm(e.start)), spanEl('n', e.title), spanEl(`s ${side[1]}`, side[0]));
    }));
  }

  let taskKey = '';
  function drawTasks(t) {
    const tasks = model.tasks(), k = JSON.stringify(tasks.map((x) => [x.id, x.title, x.due, x.done, todoReminder(x, store.state.todoReminders)?.at])) + dayKey(t);
    set(left, tasks.length ? `${tasks.filter((x) => !x.done).length} left` : '');
    if (k !== taskKey) {
      const before = new Set([...taskList.children].map((n) => n.dataset.id)), first = !taskKey; taskKey = k;
      const soon = dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1));
      taskList.replaceChildren(...(tasks.length ? tasks.map((x) => {
        const find = () => model.tasks().find((y) => y.id === x.id) || x, at = !x.done && todoReminder(x, store.state.todoReminders)?.at, set = at > t - 60000 ? whenText(new Date(at), t) : '';
        const row = h('div', { class: 'taskrow', 'data-id': x.id }, h('button', { type: 'button', class: 'task', onclick: () => model.toggleTask(find()) },
          s('svg', { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', 'stroke-width': 2, 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 12, r: 10 }), s('path', { d: 'M7.500 12.500l3 3 6-7' })),
          spanEl('x', x.title), x.due ? spanEl(`due ${x.due <= soon ? 'soon' : ''}`, x.due < dayKey(t) ? 'Late' : x.due === dayKey(t) ? 'Today' : x.due === soon ? 'Tomorrow' : shortDate(parseWhen(x.due))) : set ? spanEl('due soon', set) : ''),
          x.done ? '' : h('button', { type: 'button', class: `bell ${set ? 'on' : ''}`, 'aria-label': set ? `Reminder at ${set} for ${x.title}. Change` : `Set a reminder for ${x.title}`, onclick: () => todoSheet(model, find()) }, icon('bell')));
        if (!first && !before.has(x.id) && !calm()) row.animate([{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
        return row;
      }) : [h('p', { class: 'dim pad' }, 'Nothing to do.')]));
    }
    tasks.forEach((x) => [...taskList.children].find((n) => n.dataset.id === x.id)?.querySelector('.task').setAttribute('aria-pressed', x.done));
  }

  const cards = new Map(); let attKey = '';
  function drawAttendance() {
    const { courses } = store.state, k = courses.map((c) => c.id).join();
    if (k !== attKey || !att.children.length) {
      attKey = k; cards.clear();
      att.replaceChildren(...(courses.length ? courses.map((c) => {
        const x = { n: h('div', { class: 'n' }), p: spanEl('p'), s: spanEl('s'), i: h('i'), u: h('u') };
        x.i.style.transform = 'scaleX(0)'; cards.set(c.id, x);
        return h('button', { type: 'button', class: 'course', onclick: () => go('classes') }, x.n, h('div', { class: 'row between' }, x.p, x.s), h('div', { class: 'gauge' }, h('div', { class: 'bar' }, x.i), x.u));
      }) : [h('div', { class: 'empty' }, h('p', null, 'Add your courses to track attendance.'), button('Add courses', () => go('classes')))]));
    }
    requestAnimationFrame(() => courses.forEach((c) => {
      const x = cards.get(c.id); if (!x) return;
      const st = model.stats(c), [msg, tone] = missText(st);
      set(x.n, c.name); set(x.s, msg); x.s.className = `s ${tone}`;
      st.percent === null ? set(x.p, '–') : countTo(x.p, Math.floor(st.percent)); // rounding down never hides a shortfall
      x.i.style.transform = `scaleX(${(st.percent || 0) / 100})`; x.i.style.setProperty('--c', toneColor[tone]); x.u.style.left = `${st.min}%`;
    }));
  }

  function update() {
    const t = now(), entries = model.entries(t), w = store.cache.weather, name = store.state.name;
    dial.update(entries, t);
    set(date.firstChild, DAYS[t.getDay()]); set(date.lastChild, `${t.getDate()} ${t.toLocaleDateString('en-GB', { month: 'long' })}`);
    set(hello, name ? `${greeting(t)}, ${name}` : greeting(t));
    set(sun, w?.sunset > t && w.sunrise < t ? `Sunset ${hhmm(new Date(w.sunset))}` : w?.sunrise > t ? `Sunrise ${hhmm(new Date(w.sunrise))}` : '');
    set(sync, !model.linked() ? '' : model.problem ? `Not synced: ${model.problem}` : store.cache.syncedAt ? `Synced ${hhmm(new Date(store.cache.syncedAt))}` : 'Syncing');
    drawNow(entries, t); drawWeather(t); drawToday(entries, t); drawTasks(t); drawAttendance();
  }
  return { el, update, ignite: dial.ignite, pulse: dial.pulse };
}
