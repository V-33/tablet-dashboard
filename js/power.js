// Battery, brightness and standby. Uses Fully Kiosk's controls when it offers them.
import { h, calm } from './ui.js';
import { makeDial } from './dial.js';
import { upcoming, examStart, dayWord } from './exams.js';
import { now, hhmm, shortDate } from './clock.js';
import { nowNext } from './schedule.js';
import { tablet } from './tablet.js';

const fully = () => globalThis.fully || tablet(); // the Android app answers the same battery questions
const ask = (name, ...args) => { try { return fully()?.[name]?.(...args); } catch { return undefined; } };
export const isNight = (t, from, to) => { const x = hhmm(t).padStart(5, '0'); return from === to ? false : from < to ? x >= from && x < to : x >= from || x < to; };

// What standby should do with the screen: 'clock' (dim) or 'off'.
export function screenPlan({ choice, night, plugged }) {
  if (night || choice === 'off') return 'off';
  return choice === 'dim' || plugged !== false ? 'clock' : 'off';
}

export function makePower({ model, onBattery, onWake, onSleep }) {
  const { store } = model, box = document.getElementById('standby'), app = document.getElementById('app');
  const dial = makeDial(), info = h('div', { class: 'info' });
  const drift = h('div', { class: 'drift' }, dial.el, info); box.append(drift); box.setAttribute('role', 'button'); box.setAttribute('aria-label', 'Standby. Tap to wake'); box.tabIndex = 0;
  let asleep = false, dark = false, byHand = false, since = 0, touched = Date.now(), brightness = null, wakeLock = null, screenOff = false;
  const battery = { level: null, plugged: null };

  async function watchBattery() {
    if (fully()?.getBatteryLevel) { const read = () => { battery.level = Math.round(ask('getBatteryLevel')); battery.plugged = !!ask('isPlugged'); onBattery(battery); }; read(); watchBattery.read = read; return; }
    const b = await navigator.getBattery?.().catch(() => null); if (!b) return;
    const read = () => { battery.level = Math.round(b.level * 100); battery.plugged = b.charging; onBattery(battery); hold(); };
    b.addEventListener('levelchange', read); b.addEventListener('chargingchange', read); read();
  }
  const night = () => isNight(now(), store.state.nightFrom, store.state.nightTo);
  // Standby pressed by hand shows the clock for 10 minutes even at night or on battery. Screen off is dark at once.
  const plan = () => dark ? 'off' : byHand && store.state.standbyScreen !== 'off' && Date.now() - since < 600000 ? 'clock' : screenPlan({ choice: store.state.standbyScreen, night: night(), plugged: battery.plugged });
  // Keeps the screen on while in use. Letting go lets Android turn it off by itself.
  let mode = '', wasAway = false;
  async function hold() {
    if (tablet()) {
      if (document.hidden) { wasAway = true; return; }
      if (wasAway) { wasAway = false; if (asleep && mode === 'off') { wake(); return; } } // the power button was pressed, so show the dashboard
      const next = !asleep ? 'use' : plan() === 'clock' ? 'dim' : 'off'; if (next !== mode) tablet().screen(mode = next); return;
    }
    const want = !document.hidden && (!asleep || plan() === 'clock');
    if (want && !wakeLock) { try { wakeLock = 'asking'; const l = await navigator.wakeLock.request('screen'); wakeLock = l; l.addEventListener('release', () => { if (wakeLock === l) wakeLock = null; }); if (asleep && plan() !== 'clock') l.release(); } catch { wakeLock = null; } }
    else if (!want && wakeLock?.release) { const l = wakeLock; wakeLock = null; l.release().catch(() => {}); }
  }
  function draw() {
    const t = now(), entries = !store.state.standbyNext ? [] : model.entries(t), off = plan() === 'off';
    box.classList.toggle('off', off);
    if (off && !screenOff) { screenOff = true; ask('turnScreenOff'); } else if (!off && screenOff) { screenOff = false; ask('turnScreenOn'); }
    if (off) return;
    dial.update(entries, t);
    const { now: cur, next } = nowNext(entries, t);
    const exam = store.state.standbyNext && store.state.examMode && !next && upcoming(store.state.exams, t).find((x) => examStart(x) > t);
    const examName = exam && store.state.courses.find((c) => c.id === exam.courseId)?.name;
    const lines = [exam && !cur ? `${examName || ''} exam, ${dayWord(exam.date, t) || shortDate(examStart(exam))} at ${hhmm(examStart(exam))}`.trim() : next ? `${next.title} at ${hhmm(next.start)}${next.place ? `, ${next.place}` : ''}` : cur ? `${cur.title} until ${hhmm(cur.end)}` : ''];
    if (battery.level !== null && battery.level <= 20 && !battery.plugged) lines.push(`Battery ${battery.level}%`);
    info.replaceChildren(...lines.filter(Boolean).map((x) => h('div', null, x)));
    // A few pixels of drift each minute, so nothing sits on the same spot all day.
    const m = t.getHours() * 60 + t.getMinutes(); drift.style.transform = `translate(${(m % 13) * 3 - 18}px, ${(m % 7) * 3 - 9}px)`;
  }
  function sleep({ off = false, manual = false } = {}) {
    if (asleep) return; asleep = true; dark = off; byHand = manual; since = Date.now();
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    document.documentElement.classList.add('asleep'); onSleep();
    draw(); box.hidden = false; app.inert = true;
    if (!calm()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600 });
    setTimeout(() => { if (asleep) app.hidden = true; }, calm() ? 0 : 620); // drop the whole home screen from drawing
    const b = Number(ask('getScreenBrightness')); if (Number.isFinite(b) && b > 8) { brightness = b; ask('setScreenBrightness', 8); }
    hold(); box.focus({ preventScroll: true });
  }
  function wake() {
    touched = Date.now(); if (!asleep) return; asleep = false;
    if (screenOff) { screenOff = false; ask('turnScreenOn'); }
    if (brightness !== null) { ask('setScreenBrightness', brightness); brightness = null; }
    app.hidden = false; app.inert = false; box.hidden = true; document.documentElement.classList.remove('asleep', 'idle'); hold(); onWake();
  }
  box.addEventListener('click', wake); addEventListener('keydown', (e) => { if (asleep) { e.preventDefault(); wake(); } });
  const touch = () => { touched = Date.now(); document.documentElement.classList.remove('idle'); };
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, touch, { passive: true, capture: true });
  document.addEventListener('visibilitychange', hold);
  return {
    battery, sleep, wake, touch, start: () => { watchBattery(); hold(); }, asleep: () => asleep, dark: () => asleep && dark,
    canControl: () => typeof fully()?.setScreenBrightness === 'function',
    // Called every 15 seconds while awake and once a minute in standby.
    tick() {
      watchBattery.read?.();
      if (asleep) { draw(); hold(); return; }
      const idle = (Date.now() - touched) / 60000, limit = store.state.standbyMinutes;
      document.documentElement.classList.toggle('idle', idle >= 1); // rain and flashes pause after a minute without a touch
      if (limit && !document.querySelector('dialog[open]') && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) && idle >= (night() ? Math.min(limit, 1) : limit)) sleep();
      else if (limit && idle >= limit * 2) sleep(); // a forgotten sheet or keyboard does not keep it awake forever
    },
  };
}
