// The university's calendar: which days have no classes, and which follow another weekday's timetable.
// Only the exceptions are kept: {"2027-01-15": {off: true, note: "Pongal"}, "2027-01-23": {order: 5}}.
import { DAYS } from './clock.js';
import { dayKey } from './schedule.js';

const NAMES = 'sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?';
const ORDER = [new RegExp(`\\b(${NAMES})\\s*'?s?\\s*(?:day)?\\s*(?:order|time\\s*table)`, 'i'), new RegExp(`day\\s*order\\s*(?:of|is|as|[-:])*\\s*(${NAMES})\\b`, 'i')];
const NOT = /\bno[nt]?[-\s]*(?:an?\s+)?(?:instruction\w*|working)(?:[-\s]*days?)?/gi;
const OFF = /holiday|vacation|\bno\s+class/i, ON = /instruct\w*[-\s]*days?|working[-\s]*days?/i;
const tidy = (s) => s.replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim();

// What the words in one day of VTOP's calendar mean. Null is an ordinary teaching day.
export function readDay(texts) {
  const all = texts.map(tidy).filter(Boolean).join(', '), hit = ORDER.map((re) => re.exec(all)?.[1]).find(Boolean);
  const without = all.replace(NOT, ' '), on = ON.test(without), off = OFF.test(without) || without !== all;
  if (hit && (on || !off)) return { order: DAYS.findIndex((d) => d.slice(0, 3).toLowerCase() === hit.slice(0, 3).toLowerCase()) };
  if (on && !off) return null;
  // The name is what is left once VTOP's own labels are taken away.
  const note = [...new Set(without.replace(ON, ' ').replace(/general\s*\(?\s*semester\s*\)?/gi, ' ').split(',').map((p) => p.replace(/\bholidays?\b/gi, ' ').replace(new RegExp(`^\\s*(${NAMES})\\s*$`, 'i'), ' ').replace(/^[\s:-]+|[\s:-]+$/g, '').replace(/\s+/g, ' ')).filter(Boolean))].join(', ').slice(0, 80);
  return { off: true, ...(note ? { note } : {}), ...(/holiday/i.test(all) ? { holiday: true } : {}) };
}

// rows: [date, words...] for each day of each month that VTOP listed.
export function readCalendar(rows) {
  const good = rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r[0])).sort((a, b) => (a[0] < b[0] ? -1 : 1)), days = {}; let taught = 0;
  for (const [date, ...texts] of good) { const x = readDay(texts); if (texts.some((t) => t.trim()) && (!x || x.order !== undefined)) taught++; }
  if (taught < 10) return null; // not a calendar this can trust to cancel classes
  for (const [date, ...texts] of good) { const x = readDay(texts); if (x) days[date] = x; }
  return { from: good[0][0], to: good.at(-1)[0], days };
}
// Days you set yourself stay as you set them.
export const mergeDays = (old, got) => ({ ...got.days, ...Object.fromEntries(Object.entries(old).filter(([k, x]) => x.mine || k < got.from || k > got.to)) });

export const weekdayFor = (day, days = {}) => { const x = days[dayKey(day)]; return x?.off ? -1 : x?.order ?? day.getDay(); };
export function dayTitle(day, days = {}) {
  const x = days[dayKey(day)]; if (!x) return '';
  if (x.off) return x.note ? (x.holiday ? `Holiday: ${x.note}` : x.note) : [0, 6].includes(day.getDay()) && !x.mine ? '' : x.holiday ? 'Holiday' : 'No classes';
  return x.order === undefined || x.order === day.getDay() ? '' : `${DAYS[x.order]} timetable`;
}
export function countDays(days) {
  const all = Object.entries(days).filter(([k]) => ![0, 6].includes(new Date(`${k}T12:00`).getDay()) || days[k].order !== undefined).map(([, x]) => x);
  return { off: all.filter((x) => x.off).length, swapped: all.filter((x) => x.order !== undefined).length };
}
