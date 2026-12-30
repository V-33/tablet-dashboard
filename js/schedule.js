import { weekdayFor, dayTitle } from './academic.js';
// Merges the weekly timetable with calendar events, and answers "now and next".
export function atTime(day, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

// "2026-12-30" means that day on this tablet, not midnight UTC.
export function parseWhen(value) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return d ? new Date(+d[1], d[2] - 1, +d[3]) : new Date(value);
}

export function dayKey(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function entriesFor(day, { slots = [], courses = [], events = [], days = {} }) {
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const to = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const names = new Map(courses.map((c) => [c.id, c.name]));
  const weekday = weekdayFor(day, days), note = dayTitle(day, days);
  const special = note ? [{ kind: 'day', id: `day:${dayKey(day)}`, title: note, place: '', allDay: true, start: from, end: to }] : [];
  const classes = slots
    .filter((s) => s.day === weekday && names.has(s.courseId))
    .map((s) => ({
      kind: 'class', id: `${s.id}@${dayKey(day)}`, slotId: s.id, courseId: s.courseId,
      title: names.get(s.courseId), place: s.room || '', allDay: false,
      start: atTime(day, s.start), end: atTime(day, s.end),
    }));
  const fromCalendar = events
    .map((e) => ({
      kind: 'event', id: e.id, title: e.title || 'Busy', place: e.place || '',
      allDay: !!e.allDay, start: parseWhen(e.start), end: parseWhen(e.end),
    }))
    .filter((e) => e.start < to && (e.end > from || (e.start >= from && +e.start === +e.end)));
  return [...special, ...classes, ...fromCalendar]
    .sort((a, b) => b.allDay - a.allDay || a.start - b.start || a.end - b.end);
}

export function nowNext(entries, now) {
  const timed = entries.filter((e) => !e.allDay);
  const running = timed.filter((e) => e.start <= now && now < e.end);
  const current = running.at(-1) || null; // the most recently started wins an overlap
  const upcoming = timed.filter((e) => e.start > now);
  return {
    now: current,
    next: upcoming[0] || null,
    later: upcoming.slice(1),
    progress: current ? (now - current.start) / (current.end - current.start) : 0,
  };
}

// Entries whose reminder moment has passed but which have not started, once each.
export function dueReminders(entries, now, leadMinutes, alreadyShown) {
  return entries.filter((e) => !e.allDay && e.start > now
    && e.start - now <= leadMinutes * 60000 && !alreadyShown.has(e.id));
}

// Classes that ended today and still need "attended or missed?".
export function unmarkedClasses(entries, now, log) {
  const marked = new Set(log.map((m) => m.id));
  return entries.filter((e) => e.kind === 'class' && e.end <= now && !marked.has(e.id));
}
