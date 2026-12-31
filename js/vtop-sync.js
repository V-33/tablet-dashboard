// Keeps attendance in step with VTOP. You sign in on VTOP's own page; the app then reads attendance every
// 15 minutes until VTOP signs you out, which it does after about an hour. No password or captcha is touched.
import { now, shortDate } from './clock.js';
import { dayKey } from './schedule.js';
import { about, tablet } from './tablet.js';
import { appReader, applyVtop, readVtop, SIGNED_IN, tablesFromText, VTOP } from './vtop.js';

const EVERY = 15 * 60000, MOST = 70 * 60000, WEEK = 7 * 86400000;
// Older versions of the app only know the button at the top of the VTOP screen.
export const openVtop = () => { const t = tablet(); if (t.syncVtop) t.syncVtop(VTOP, SIGNED_IN, appReader()); else t.openVtop(VTOP, appReader()); };

export function vtopSync({ model, notify, go, review }) {
  const { store } = model; let asked = false, tried = 0;
  const since = () => (tablet()?.syncVtop ? about().vtop || 0 : 0);
  let live = since();
  const end = () => { live = 0; tablet()?.closeVtop?.(); store.save('cache', {}); };
  const refresh = () => { tried = Date.now(); tablet().refreshVtop(appReader(store.state.vtopTerm)); };
  const v = {
    ready: () => !!tablet()?.syncVtop && !!store.state.vtopAt,
    live: () => !!live,
    // The Sync button: at once while signed in, otherwise VTOP's sign-in page.
    start() { if (live && store.state.vtopTerm) { asked = true; notify('Reading VTOP', { stay: 60000 }); refresh(); } else openVtop(); },
    // Saves at once when only attendance and exams moved. A first import or a new timetable is shown for you to check.
    take(text, quiet) {
      live = since(); tried = Date.now(); let got;
      try { got = readVtop(tablesFromText(text)); } catch { review(text); return; }
      const mine = new Set(store.state.slots.map((s) => s.id).filter((id) => id.startsWith('v:'))), theirs = new Set(got.slots.map((s) => `v:${s.code}${s.lab ? 'L' : ''}:${s.day}:${s.start}`));
      const same = mine.size > 0 && mine.size === theirs.size && [...mine].every((id) => theirs.has(id));
      if (!got.attendance.length || (!quiet && !same)) { if (!quiet) review(text); return; }
      const old = new Set(store.state.diffs.map((d) => d.id));
      store.save('state', { ...applyVtop(store.state, { ...got, slots: [] }, dayKey(now())), vtopAt: +now() });
      const fresh = store.state.diffs.filter((d) => !old.has(d.id)).length;
      if (fresh) notify(`VTOP says otherwise about ${fresh === 1 ? 'one class' : `${fresh} classes`} you marked.`, { action: () => go('classes'), label: 'Show', stay: 60000 });
      else if (!quiet || asked) notify('Synced with VTOP', { stay: 3000 });
      asked = false;
    },
    tick(awake) {
      if (live && Date.now() - live > MOST) end();
      else if (live && store.state.vtopTerm && Date.now() - tried >= EVERY) refresh();
      const t = +now(), hour = now().getHours();
      if (awake && !live && v.ready() && hour >= 8 && hour < 22 && t - Math.max(store.state.vtopAt, store.cache.vtopNudge || 0) > WEEK) {
        store.save('cache', { vtopNudge: t }); notify(`Attendance was last synced on ${shortDate(new Date(store.state.vtopAt))}.`, { action: v.start, label: 'Sync', stay: 60000 });
      }
    },
  };
  // What a refresh in the background found.
  addEventListener('td-vtop-quiet', (e) => {
    const text = String(e.detail || '');
    if (text.startsWith('TDV1')) { v.take(text, true); return; }
    const was = asked; asked = false;
    if (text === '!out') { end(); if (was) openVtop(); } else if (was) notify('VTOP did not answer. Check the Wi-Fi and try again.');
  });
  return v;
}
