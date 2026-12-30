// Builds the sample version: made-up data, nothing saved, no network. See tools/build-sample.mjs.
import { startAt } from '../js/clock.js';
import { readForecast } from '../js/weather.js';
import { seedData, rawWeather } from './seed.js';
globalThis.DASH_DEMO = true;
const at = new Date(); at.setHours(10, 42, 20, 0); startAt(at);
const { state, events, tasks } = seedData(at), mem = new Map();
mem.set('td.state', JSON.stringify({ ...state, batteryTips: false, localTasks: tasks }));
mem.set('td.cache', JSON.stringify({ events, weather: readForecast(rawWeather(+at), +at) }));
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
import('../js/main.js').then(({ start }) => start({ storage, online: false }));
