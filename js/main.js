import { openStore } from './store.js';
import { makeModel } from './model.js';
import { makePower } from './power.js';
import { h, s, icon, banner } from './ui.js';
import { now, hhmm, span } from './clock.js';
import { dueReminders } from './schedule.js';
import { dueNow } from './reminders.js';
import { keepFitted } from './fit.js';
import { homeScreen } from './home.js';
import { calendarScreen } from './calendar.js';
import { notesScreen, importFile } from './notes.js';
import { classesScreen } from './classes.js';
import { examHome, examsScreen } from './exam-screens.js';
import { watchFolder } from './folder.js';
import { receive } from './vtop.js';
import { importSheet } from './import-sheet.js';
import { vtopSync } from './vtop-sync.js';
import { settingsScreen } from './settings.js';
import { tablet, watchUpdates, watchPictures, watchFiles } from './tablet.js';

export function start({ storage, online = true } = {}) {
  const store = openStore(storage), model = makeModel(store, { online });
  const screens = { home: ['Home', (c) => (store.state.examMode ? examHome : homeScreen)(c)], calendar: ['Calendar', calendarScreen], notes: ['Notes', notesScreen], classes: ['Classes', classesScreen], exams: ['Exams', examsScreen], settings: ['Settings', settingsScreen] };
  const main = document.getElementById('screen'), rail = document.getElementById('rail'), root = document.documentElement;
  const reminded = new Set(); let current, name, updates, folder, tips = '';
  const go = (to) => { if (to === 'notes') folder?.look(); name = screens[to] ? to : 'home'; const at = location.hash; location.hash = name === 'home' ? '' : name; if (location.hash === at) open(); };

  const fill = s('rect', { class: 'fill', x: 4, y: 4, width: 26, height: 10, rx: 2.5, fill: '#2fe07d' }), pct = h('div');
  const cell = h('div', { id: 'battery', hidden: true }, s('svg', { width: 40, height: 18, viewBox: '0 0 40 18', 'aria-hidden': 'true' }, s('rect', { x: 1, y: 1, width: 32, height: 16, rx: 5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }), s('path', { d: 'M36 6v6', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round' }), fill), pct);
  const power = makePower({
    model,
    onBattery({ level, plugged }) {
      cell.hidden = false; pct.replaceChildren(`${level}%`, h('div', null, plugged ? 'Charging' : ''));
      fill.style.transform = `scaleX(${level / 100})`; fill.setAttribute('fill', level <= 20 ? '#ff7468' : '#2fe07d');
      const tip = plugged && level >= 80 ? 'full' : !plugged && level <= 20 ? 'low' : '';
      if (tip && tip !== tips && store.state.batteryTips && !power.asleep()) { banner(tip === 'full' ? `Battery at ${level}%. You can unplug it.` : `Battery at ${level}%. Time to charge.`, { stay: 20000 }); tips = tip; } else if (!tip) tips = '';
    },
    onWake() { open(); current.ignite?.(); tick(); },
    onSleep() { document.getElementById('banner').replaceChildren(); current?.leave?.(); main.replaceChildren(); current = null; setTimeout(() => updates?.onSleep(), 1500); }, // free the screen's memory
  });
  const ctx = { model, go, notify: banner, power, wanted: '', wantedCourse: '', openNote(id) { ctx.wanted = id; go('notes'); }, openCourse(id) { ctx.wantedCourse = id || ''; go('notes'); } };

  const vtop = ctx.vtop = vtopSync({ model, notify: banner, go, review: (text) => importSheet(ctx, text) });

  const tabs = Object.entries(screens).map(([k, [label]]) => h('button', { type: 'button', 'data-k': k, onclick: () => go(k) }, icon(k), label));
  rail.append(...tabs, h('button', { type: 'button', class: 'last', onclick: () => power.sleep({ manual: true }) }, s('svg', { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, s('path', { d: 'M20 14.500A8.500 8.500 0 019.500 4 8.500 8.500 0 1020 14.500z' })), 'Standby'),
    h('button', { type: 'button', onclick: () => power.sleep({ off: true }) }, icon('off'), 'Screen off'), cell);

  function open() {
    name = screens[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
    current?.leave?.(); current = screens[name][1](ctx); ctx.wanted = ctx.wantedCourse = '';
    tabs.forEach((b) => (b.dataset.k === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    main.replaceChildren(current.el); current.update();
  }
  let queued = false;
  store.onChange(() => { root.classList.toggle('calm', !store.state.effects); if (queued || power.asleep()) return; queued = true; queueMicrotask(() => { queued = false; current?.update(); }); });
  addEventListener('hashchange', () => { if (!power.asleep()) open(); });

  let timer, minute = '', synced = 0;
  function remind(t) {
    const lead = store.state.remindMinutes, all = model.entries(t); if (!lead) return;
    const due = [...dueReminders(all.filter((e) => e.kind !== 'exam' && !String(e.id).startsWith('own:')), t, lead, reminded), ...dueReminders(all.filter((e) => e.kind === 'exam'), t, Math.max(60, lead), reminded)]; // an hour for exams
    for (const e of due) {
      reminded.add(e.id);
      if (power.dark()) continue; // Screen off means nothing lights it up again
      power.wake(); current?.pulse?.();
      banner(`${e.title} in ${span(e.start - t)}${e.place ? `, ${e.place}` : ''}`, { stay: 60000 });
    }
  }
  // Your own reminders. With Screen off they wait on the dashboard until you wake it; the app rings by itself.
  function ownReminders(t) {
    if (power.dark()) return;
    const due = dueNow(model.reminders(), t, store.cache.reminded); if (!due.length) return;
    model.reminded(due); power.wake(); current?.pulse?.(); banner(due.map((r) => (r.text === 'To-do' ? r.title : `${r.title}, ${r.text}`)).join('; '), { stay: 300000 });
  }
  let sent = '', sending;
  const handOver = () => { const list = JSON.stringify(model.reminders().filter((r) => r.at > Date.now() - 120000).slice(0, 60)); if (list !== sent && tablet()?.setReminders) { sent = list; tablet().setReminders(list); } };
  store.onChange(() => { clearTimeout(sending); sending = setTimeout(handOver, 300); });
  function tick() {
    clearTimeout(timer);
    const t = now(), key = hhmm(t);
    if (key !== minute) {
      minute = key; remind(t); ownReminders(t); vtop.tick(!power.asleep()); if (!power.asleep()) current?.update();
      const every = power.asleep() || power.battery.plugged === false ? 30 : 10;
      if (t - synced >= every * 60000 && !document.hidden) { synced = +t; model.sync(); model.weather(); }
    }
    power.tick();
    const left = 60000 - (now() % 60000) + 30;
    timer = setTimeout(tick, power.asleep() ? left : Math.min(left, 15000));
  }
  document.addEventListener('visibilitychange', () => { root.classList.toggle('away', document.hidden); if (!document.hidden) tick(); });
  addEventListener('online', () => { model.sync(); model.weather(); });
  // Another window of the app saved something: read it again rather than overwrite it.
  addEventListener('storage', (e) => { if (e.key?.startsWith('td.')) location.reload(); });

  root.classList.toggle('calm', !store.state.effects);
  keepFitted(document.getElementById('app'));
  open(); if (online) receive((text) => { power.wake(); importSheet(ctx, text); }); current.ignite?.(); power.start(); tick();
  addEventListener('td-vtop', (e) => { power.wake(); vtop.take(e.detail); });
  updates = watchUpdates({ power, notify: banner }); tablet()?.ready(); handOver();
  watchPictures(async (file, courseId) => { power.wake(); try { ctx.openNote((await importFile(file, courseId)).id); } catch { banner('The picture could not be saved. Storage may be full.'); } });
  folder = watchFolder({ store, notify: (text, more) => { if (!power.asleep()) banner(text, more); } });
  watchFiles(async (file, last) => { power.wake(); const n = await importFile(file); if (last) { ctx.wantedCourse = ''; ctx.openNote(n.id); } }, (text) => { power.wake(); banner(text); });
  return { store, model, power, tick };
}
if (!globalThis.DASH_DEMO) {
  start();
  if (!tablet()) if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(() => {});
}
