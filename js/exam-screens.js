import { h, button, sheet, banner, calm } from './ui.js';
import { makeDial } from './dial.js';
import { now, hhmm, DAYS, shortDate } from './clock.js';
import { dayKey, parseWhen } from './schedule.js';
import { upcoming, dayWord, progress, notesFor, examStart } from './exams.js';
import { importSheet } from './import-sheet.js';
import { newId } from './model.js';
import { listNotes } from './notes-db.js';

const nice = (t) => t.replace(/^0/, '');
const times = (x) => `${nice(x.start)}${x.end ? ` to ${nice(x.end)}` : ''}`;
const longDate = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'long' })}`;
const nameOf = (model, x) => model.store.state.courses.find((c) => c.id === x.courseId)?.name || 'Exam';
const setStep = (model, topic, step) => model.store.save('state', { topics: model.store.state.topics.map((t) => (t.id === topic.id ? { ...t, step } : t)) });
export const addTopics = (model, courseId, text) => {
  const names = text.split(/\n/).map((t) => t.trim().slice(0, 200)).filter(Boolean);
  model.store.save('state', { topics: [...model.store.state.topics, ...names.map((name) => ({ id: newId(), courseId, name, step: 0 }))] });
};

// Takes the place of Home while exam mode is on.
export function examHome({ model, go, openNote, openCourse }) {
  const { store } = model, dial = makeDial(); let picked = '', notes = null;
  const top = h('section', { class: 'panel nextexam', 'aria-label': 'Next exam' });
  const column = (title) => { const count = h('span', { class: 'dim' }), fill = h('i'), list = h('div', { class: 'list' }); return { count, fill, list, el: h('section', { class: 'panel todo' }, h('div', { class: 'row between' }, h('h2', null, title), count), h('div', { class: 'bar' }, fill), list) }; };
  const cover = column('Left to cover'), revise = column('Left to revise'), noteList = h('div', { class: 'list' });
  revise.fill.style.setProperty('--c', 'var(--good)');
  const entry = h('input', { class: 'field', placeholder: 'Add a topic', 'aria-label': 'Add a topic', maxlength: 200, enterkeyhint: 'done', onkeydown: (e) => { if (e.key === 'Enter') add(); } });
  let shown = null;
  const add = () => { if (!entry.value.trim() || !shown) return entry.focus(); const t = entry.value; entry.value = ''; addTopics(model, shown.courseId, t); };
  const addRow = h('div', { class: 'addrow' }, entry, button('Add', add)); cover.el.append(addRow);
  const notesEl = h('section', { class: 'panel todo' }, h('div', { class: 'row between' }, h('h2', null, 'Notes'), button('Open', () => openCourse(shown?.courseId), '', { 'aria-label': 'Open notes for this subject' })), noteList);
  const strip = h('section', { class: 'panel att', 'aria-label': 'Exam schedule' });
  const el = h('div', { class: 'examhome rise' }, dial.el, top, h('div', { class: 'three' }, cover.el, revise.el, notesEl), strip);

  const topicRow = (t, label) => h('button', { type: 'button', class: 'task', 'aria-label': `${t.name}. ${label}`, onclick: (e) => {
    const step = t.step + 1, move = () => { setStep(model, t, step); banner(step === 1 ? 'Covered. Now left to revise.' : 'Revised.', { label: 'Undo', stay: 5000, action: () => setStep(model, t, t.step) }); };
    const row = e.currentTarget; row.disabled = true; // a double tap must not skip a step
    if (calm()) move(); else row.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(40px)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(move);
  } }, h('span', { class: 'ring' }), h('span', { class: 'x' }, t.name), '');

  function drawNotes(course) {
    if (!notes) return;
    const mine = course ? notesFor(notes, course) : [];
    noteList.replaceChildren(...(mine.length ? mine.map((n) => h('button', { type: 'button', class: 'task', onclick: () => openNote(n.id) }, h('span', { class: 'dim kind' }, { pdf: 'PDF', image: 'Pic', text: 'Text' }[n.kind]), h('span', { class: 'x' }, n.title || n.text.trim().split('\n')[0].slice(0, 60) || 'Note'), '')) : [h('p', { class: 'dim pad' }, course ? `No notes for ${course.name} yet. Open a note and choose this course to see it here.` : '')]));
  }
  function update() {
    const t = now(), list = upcoming(store.state.exams, t); dial.update(model.entries(t), t);
    shown = list.find((x) => x.id === picked) || list[0] || null;
    if (!shown) {
      top.replaceChildren(h('h1', null, 'No exams coming up'), h('div', { class: 'acts' }, button('Add exams', () => go('exams')), button('Leave exam mode', () => { store.save('state', { examMode: false }); go('home'); })));
    } else {
      const today = shown.date === dayKey(t), going = today && examStart(shown) <= t, word = dayWord(shown.date, t), day = parseWhen(shown.date);
      const seat = shown.seat ? `Seat ${shown.seat}` : '';
      top.classList.toggle('today-exam', today);
      top.replaceChildren(h('div', { class: 'row between' }, h('span', { class: 'acc' }, going ? 'Exam now' : shown === list[0] ? 'Next exam' : 'Later exam'), h('span', { class: 'dim' }, [shown.label, today ? longDate(day) : ''].filter(Boolean).join(', '))),
        h('h1', null, nameOf(model, shown)),
        today ? h('div', { class: 'huge' }, h('div', null, h('b', null, nice(shown.start)), h('span', { class: 'dim' }, shown.end ? `Ends ${nice(shown.end)}` : 'Starts')), h('div', null, h('b', null, shown.venue || 'No venue'), h('span', { class: 'dim' }, seat || 'Venue')))
          : h('div', { class: 'big' }, h('div', null, h('b', null, word || longDate(day)), h('span', { class: 'dim' }, word ? longDate(day) : '')), h('div', null, h('b', null, nice(shown.start)), h('span', { class: 'dim' }, [shown.venue, seat].filter(Boolean).join(', ') || 'Venue not set'))));
    }
    const p = progress(store.state.topics, shown?.courseId), covered = p.all - p.cover.length;
    cover.count.textContent = p.all ? `${p.cover.length} of ${p.all}` : ''; revise.count.textContent = p.all ? `${p.revise.length} of ${covered}` : '';
    cover.fill.style.transform = `scaleX(${p.all ? covered / p.all : 0})`; revise.fill.style.transform = `scaleX(${p.all ? p.done.length / p.all : 0})`;
    const say = (text) => [h('p', { class: 'dim pad' }, text)];
    cover.list.replaceChildren(...(p.cover.length ? p.cover.map((x) => topicRow(x, 'Mark as covered')) : say(!shown ? '' : p.all ? 'Everything is covered.' : 'Add the topics for this exam, then tap each one when you have covered it.')));
    revise.list.replaceChildren(...(p.revise.length ? p.revise.map((x) => topicRow(x, 'Mark as revised')) : say(p.all && p.done.length === p.all ? 'Everything is revised.' : shown ? 'Covered topics wait here until you have revised them.' : '')));
    addRow.hidden = !shown;
    strip.hidden = !list.length;
    strip.replaceChildren(...list.map((x) => { const q = progress(store.state.topics, x.courseId), left = q.cover.length + q.revise.length;
      return h('button', { type: 'button', class: 'course', 'aria-pressed': String(x === shown), onclick: () => { picked = x.id; update(); } }, h('div', { class: 'n' }, nameOf(model, x)), h('div', { class: 'd' }, dayWord(x.date, t) || shortDate(parseWhen(x.date))), h('div', { class: 's dim' }, `${nice(x.start)}${x.venue ? `, ${x.venue}` : ''}`), h('div', { class: `s ${q.all && !left ? 'good' : 'dim'}` }, q.all ? left ? `${left} left` : 'Ready' : 'No topics')); }));
    drawNotes(store.state.courses.find((c) => c.id === shown?.courseId));
  }
  listNotes().then((l) => { notes = l; update(); }).catch(() => { notes = []; update(); });
  return { el, update, ignite: dial.ignite, pulse: dial.pulse };
}

export function examsScreen({ model, go, notify }) {
  const { store } = model;
  const left = h('section', { class: 'panel pad scroll' }), right = h('section', { class: 'panel pad scroll' });
  const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': 'Exam mode', onclick: () => { const on = !store.state.examMode; store.save('state', { examMode: on }); if (on) go('home'); } });
  const el = h('div', { class: 'page rise' }, h('header', null, h('h1', null, 'Exams'), h('span', null, 'Exam mode'), sw, button('Import from VTOP', () => importSheet({ model, notify })), button('Add exam', () => examSheet(), 'main')), h('div', { class: 'two' }, left, right));
  const courseField = (value) => { const x = h('select', { class: 'field' }, store.state.courses.map((c) => h('option', { value: c.id }, c.name))); if (value) x.value = value; return x; };
  const lab = (text, ctl) => h('label', null, text, ctl);

  function examSheet(x = {}) {
    if (!store.state.courses.length) return notify('Add a course first.', { label: 'Classes', action: () => go('classes') });
    sheet(x.id ? 'Edit exam' : 'Add exam', (close) => {
      const f = (type, value, more) => h('input', { class: 'field', type, value: value || '', ...more });
      const course = courseField(x.courseId), date = f('date', x.date || dayKey(now())), a = f('time', x.start || '10:00'), b = f('time', x.end), venue = f('text', x.venue, { maxlength: 60 }), seat = f('text', x.seat, { maxlength: 30 }), err = h('p', { class: 'warn', role: 'alert' });
      const save = () => {
        if (!date.value || !a.value) { err.textContent = 'Set the date and start time.'; return; } if (b.value && b.value <= a.value) { err.textContent = 'The end has to be after the start.'; return; }
        const next = { id: x.id || newId(), courseId: course.value, date: date.value, start: a.value, end: b.value, venue: venue.value.trim(), seat: seat.value.trim(), label: x.label };
        store.save('state', { exams: x.id ? store.state.exams.map((e) => (e.id === x.id ? next : e)) : [...store.state.exams, next] }); close();
      };
      return h('div', { class: 'form' }, h('div', { class: 'pair' }, lab('Course', course), lab('Date', date)), h('div', { class: 'pair' }, lab('Starts', a), lab('Ends, if known', b)), h('div', { class: 'pair' }, lab('Venue', venue), lab('Seat', seat)), err,
        h('div', { class: 'acts' }, x.id ? button('Delete', () => { store.save('state', { exams: store.state.exams.filter((e) => e.id !== x.id) }); close(); }, 'danger push') : h('span', { class: 'push' }), button('Cancel', close), button('Save', save, 'main')));
    });
  }
  function topicsSheet(c) {
    sheet(`${c.name} topics`, (close) => {
      const text = h('textarea', { class: 'field', rows: 4, 'aria-label': 'Topics', placeholder: 'One topic per line. You can paste a syllabus.' }), list = h('div', { class: 'scroll found' });
      const draw = () => list.replaceChildren(...store.state.topics.filter((t) => t.courseId === c.id).map((t) => {
        const step = h('select', { class: 'field', 'aria-label': `${t.name} status`, onchange: () => setStep(model, t, +step.value) }, ['To cover', 'To revise', 'Revised'].map((x, i) => h('option', { value: i }, x))); step.value = t.step;
        return h('div', { class: 'line' }, h('div', { class: 'g' }, t.name), step, button('Delete', () => { store.save('state', { topics: store.state.topics.filter((x) => x.id !== t.id) }); draw(); }, 'danger')); }));
      draw();
      return h('div', { class: 'form' }, text, h('div', { class: 'acts' }, h('span', { class: 'push' }), button('Done', close), button('Add topics', () => { if (text.value.trim()) { addTopics(model, c.id, text.value); text.value = ''; draw(); } }, 'main')), list);
    });
  }
  function update() {
    const t = now(), next = upcoming(store.state.exams, t), past = store.state.exams.filter((x) => !next.includes(x)).sort((a, b) => examStart(b) - examStart(a));
    sw.setAttribute('aria-checked', String(store.state.examMode));
    const row = (x) => h('button', { type: 'button', class: 'line', onclick: () => examSheet(x) }, h('div', { class: 'g' }, h('div', null, nameOf(model, x)), h('div', { class: 'dim' }, [x.venue, x.seat && `Seat ${x.seat}`].filter(Boolean).join(', ') || 'Venue not set')), h('div', { class: 'end' }, h('div', null, shortDate(parseWhen(x.date))), h('div', { class: 'dim' }, times(x))));
    left.replaceChildren(h('h2', null, 'Schedule'), ...(next.length ? next.map(row) : [h('p', { class: 'dim pad' }, 'No exams yet. Add one, or import them from VTOP.')]), ...(past.length ? [h('h2', { class: 'dim' }, 'Finished'), ...past.map(row)] : []));
    right.replaceChildren(h('h2', null, 'Topics'), ...(store.state.courses.length ? store.state.courses.map((c) => { const p = progress(store.state.topics, c.id); return h('button', { type: 'button', class: 'line', onclick: () => topicsSheet(c) }, h('div', { class: 'g' }, h('div', null, c.name), h('div', { class: 'dim' }, p.all ? `${p.cover.length} to cover, ${p.revise.length} to revise, ${p.done.length} revised` : 'No topics yet'))); }) : [h('p', { class: 'dim pad' }, 'Add your courses first.')]));
  }
  return { el, update };
}
