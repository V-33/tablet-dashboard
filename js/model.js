// The one place screens read from and write to.
import { entriesFor, dayKey } from './schedule.js';
import { courseStats } from './attendance.js';
import { applyQueue, sync, checkBridgeUrl } from './google.js';
import { examEnd } from './exams.js';
import { getWeather } from './weather.js';
import { newId } from './ids.js';
import { postedFor } from './posted.js';
import { now, addDays } from './clock.js';
import { allReminders } from './reminders.js';

export { newId } from './ids.js';

export function makeModel(store, { online = true } = {}) {
  let busy = false;
  const m = {
    store, problem: '', weatherProblem: '',
    linked: () => checkBridgeUrl(store.bridge.url) && !!store.bridge.key,
    entries(day) {
      const names = new Map(store.state.courses.map((c) => [c.id, c.name]));
      const exams = store.state.exams.map((x) => ({ id: `exam:${x.id}`, title: `${names.get(x.courseId) || ''} exam`.trim(), place: x.venue, start: `${x.date}T${x.start}`, end: x.end ? `${x.date}T${x.end}` : +examEnd(x) }));
      const own = store.state.ownEvents.map((x) => ({ id: `own:${x.id}`, title: x.title, allDay: !x.start, start: x.start ? `${x.date}T${x.start}` : x.date, end: x.start ? `${x.date}T${x.end}` : dayKey(addDays(new Date(`${x.date}T12:00`), 1)) }));
      return entriesFor(day, { slots: store.state.slots, courses: store.state.courses, days: store.state.days, events: [...store.cache.events, ...own, ...exams] })
        .map((e) => (String(e.id).startsWith('exam:') ? { ...e, kind: 'exam' } : e));
    },
    reminders: () => allReminders(store.state, m.tasks()),
    reminded(list) { store.save('cache', { reminded: [...store.cache.reminded, ...list.map((r) => r.key)].slice(-100) }); },
    quiet(list) { const past = list.filter((r) => r.at && r.at <= now()); if (past.length) m.reminded(past); }, // set for a time already gone: say nothing
    markOf: (id) => store.state.marks.find((x) => x.id === id)?.status || '',
    // Your own mark, or what VTOP shows for that class.
    shown(e) {
      const own = m.markOf(e.id); if (own || e.kind !== 'class') return own;
      const rows = postedFor(store.state.courses.find((c) => c.id === e.courseId), e.id, store.state.slots); return rows.length ? (rows[0].ok ? 'attended' : 'missed') : '';
    },
    mark(entry, status) {
      const rest = store.state.marks.filter((x) => x.id !== entry.id);
      if (m.markOf(entry.id) !== status) rest.push({ id: entry.id, courseId: entry.courseId, status });
      store.save('state', { marks: rest });
    },
    stats: (course) => courseStats(course, store.state.marks.filter((x) => x.courseId !== course.id || !postedFor(course, x.id, store.state.slots).length), store.state.defaultMin),
    // Your own marks that VTOP does not show yet.
    waiting: (course) => (course.posted ? store.state.marks.filter((x) => x.courseId === course.id && x.status !== 'cancelled' && !postedFor(course, x.id, store.state.slots).length).length : 0),
    diffs: () => store.state.diffs.filter((d) => store.state.courses.some((c) => c.id === d.courseId)),
    // Imported attendance already counts the days before countedTo.
    needsMark(e, t = now()) {
      if (e.kind !== 'class' || e.end > t || m.markOf(e.id)) return false;
      const c = store.state.courses.find((x) => x.id === e.courseId);
      return c?.posted ? !postedFor(c, e.id, store.state.slots).length : !(c?.countedTo > dayKey(e.start));
    },
    // Classes from the last week that nobody marked, newest first.
    unmarked() {
      const t = now(); const out = [];
      for (let i = 0; i < 7; i++) out.push(...m.entries(addDays(t, -i)).filter((e) => m.needsMark(e, t)).reverse());
      return out;
    },
    // With Google linked the list is Google Tasks plus waiting changes. Without it, the list lives here.
    tasks() {
      const today = dayKey(now());
      const own = store.state.localTasks.filter((t) => !t.done || t.doneOn === today);
      return m.linked() ? [...own, ...applyQueue(store.cache.tasks, store.cache.queue)] : own;
    },
    addTask(title) {
      if (m.linked()) { store.save('cache', { queue: [...store.cache.queue, { type: 'add', opId: newId(), title }] }); m.sync(); }
      else store.save('state', { localTasks: [...store.state.localTasks, { id: newId(), title, done: false }] });
    },
    toggleTask(task) {
      const done = !task.done;
      if (store.state.localTasks.some((t) => t.id === task.id)) {
        store.save('state', { localTasks: store.state.localTasks.map((t) => (t.id === task.id ? { ...t, done, doneOn: done ? dayKey(now()) : '' } : t)) });
        return;
      }
      const waiting = store.cache.queue.find((op) => op.type === 'add' && op.opId === task.id);
      if (waiting) { store.save('cache', { queue: store.cache.queue.filter((op) => op !== waiting) }); return; } // never sent, so just drop it
      store.save('cache', { queue: [...store.cache.queue.filter((op) => op.taskId !== task.id), { type: 'done', opId: newId(), taskId: task.id, done }] });
      m.sync();
    },
    async sync() {
      if (!online || busy || !m.linked()) return;
      busy = true;
      const sent = store.cache.queue;
      try {
        const got = await sync(store.bridge, sent);
        if (!m.linked()) return; // unlinked while the answer was on its way
        const during = store.cache.queue.filter((op) => !sent.includes(op)); // changes made meanwhile
        m.problem = '';
        store.save('cache', { ...got, queue: [...got.queue.filter((op) => store.cache.queue.includes(op)), ...during] });
      } catch (e) { m.problem = navigator.onLine === false ? 'Offline' : e.message; store.save('cache', {}); }
      finally { busy = false; }
    },
    async weather(force) {
      const w = store.cache.weather, place = store.state.place;
      if (!online || !place || (!force && w && now() - w.fetchedAt < 30 * 60000)) return;
      try { const got = await getWeather(place); m.weatherProblem = ''; store.save('cache', { weather: got }); }
      catch (e) { m.weatherProblem = navigator.onLine === false ? 'Offline' : 'Weather is not answering'; store.save('cache', {}); }
    },
  };
  return m;
}
export function missText(st) {
  if (st.percent === null) return ['No classes marked yet', 'dim'];
  if (!st.reachable) return [`Below ${st.min}% for this term`, 'warn'];
  if (st.mustAttend) return [`Attend next ${st.mustAttend}`, 'warn'];
  if (st.canMiss === 0) return ["Can't miss any", 'tight'];
  return [st.canMiss === Infinity ? 'Can miss any' : `Can miss ${st.canMiss}`, st.canMiss <= 1 ? 'tight' : 'good'];
}
export const toneColor = { warn: 'var(--warn)', tight: 'var(--tight)', good: 'var(--good)', dim: 'var(--dim)' };
