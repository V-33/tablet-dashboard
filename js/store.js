// Everything here stays in this browser. The Google key and cached Google data sit under
// separate names so a backup can never pick them up by accident.
const EMPTY = { name: '', place: null, defaultMin: 75, remindMinutes: 10,
  standbyMinutes: 5, standbyScreen: 'auto', standbyNext: true, nightFrom: '23:00', nightTo: '06:30', effects: true, batteryTips: true,
  courses: [], slots: [], marks: [], localTasks: [], exams: [], topics: [], ownEvents: [], todoReminders: [], diffs: [], vtopAt: 0, vtopTerm: '', days: {}, daysFrom: '', daysTo: '', examMode: false };
const NAMES = { state: 'td.state', bridge: 'td.bridge', cache: 'td.cache' };

export function openStore(storage = localStorage) {
  const read = (name, fallback) => {
    try { return { ...fallback, ...JSON.parse(storage.getItem(name) || '{}') }; } catch { return { ...fallback }; }
  };
  const listeners = new Set();
  const store = {
    state: read(NAMES.state, EMPTY),
    bridge: read(NAMES.bridge, { url: '', key: '' }),
    cache: read(NAMES.cache, { events: [], tasks: [], queue: [], syncedAt: 0, weather: null, reminded: [] }),
    save(part, change) {
      const next = { ...store[part], ...change };
      storage.setItem(NAMES[part], JSON.stringify(next)); // throws when full, before memory changes
      store[part] = next;
      listeners.forEach((f) => f(part));
    },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    forgetGoogle() {
      storage.removeItem(NAMES.bridge);
      store.bridge = { url: '', key: '' };
      store.save('cache', { events: [], tasks: [], queue: [], syncedAt: 0 });
    },
    restore(state) { store.save('state', { ...EMPTY, ...Object.fromEntries(Object.entries(state).filter(([k]) => k in EMPTY)) }); },
  };
  return store;
}
