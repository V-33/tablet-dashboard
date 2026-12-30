import { s, h, calm } from './ui.js';
import { hhmm } from './clock.js';
const A0 = 140, SWEEP = 260;
const at = (r, a) => [r * Math.cos(a * Math.PI / 180), r * Math.sin(a * Math.PI / 180)].map((n) => n.toFixed(1));
const arc = (r, a, b) => `M${at(r, a).join(' ')}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(r, b).join(' ')}`;
const hour = (d, day) => (d - day) / 3600000;

// The scale covers 8 to 20, and stretches when the day starts earlier or ends later.
export function dayRange(entries, now) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const timed = entries.filter((e) => !e.allDay);
  const lo = Math.min(8, Math.floor(hour(now, day)), ...timed.map((e) => Math.floor(hour(e.start, day))));
  const hi = Math.max(20, Math.ceil(hour(now, day) + 0.01), ...timed.map((e) => Math.ceil(hour(e.end, day))));
  return { day, lo: Math.max(0, lo - (lo % 2)), hi: Math.min(24, hi + (hi % 2)) };
}

export function makeDial() {
  const scale = s('g'), arcs = s('g');
  const needle = s('g', { class: 'needle' }, s('path', { d: 'M78 -1.500L131 -4V4L78 1.500z', fill: '#ff7a1c' }), s('path', { d: 'M78 -1.500L131 -4v2.500z', fill: '#ffc090' }));
  const time = h('div', { class: 'time' });
  const el = h('div', { class: 'dial', role: 'img' }, h('div', { class: 'face' },
    s('svg', { viewBox: '-141 -141 282 282', fill: 'none', 'font-family': 'Geist Mono', 'font-weight': 500, 'aria-hidden': 'true' }, scale, arcs, needle), time, h('div', { class: 'gloss' })));
  let key = '', angle = A0;
  const spin = (a) => `rotate(${a.toFixed(2)}deg)`;
  return {
    el,
    update(entries, now) {
      const { day, lo, hi } = dayRange(entries, now);
      const ang = (t) => A0 + SWEEP * (Math.min(hi, Math.max(lo, t)) - lo) / (hi - lo);
      const timed = entries.filter((e) => !e.allDay);
      const k = `${lo}-${hi}|${timed.map((e) => `${+e.start}-${+e.end}-${e.end <= now}`)}`;
      if (k !== key) {
        key = k;
        const n = (hi - lo) * 4;
        scale.replaceChildren(...Array.from({ length: n + 1 }, (_, i) => {
          const a = A0 + SWEEP * i / n, big = i % 4 === 0;
          return s('path', { d: `M${at(125, a).join(' ')}L${at(big ? 113 : 119, a).join(' ')}`, stroke: '#f1efe8', 'stroke-opacity': big ? 1 : 0.5, 'stroke-width': big ? 2.5 : 1.2 });
        }), ...Array.from({ length: (hi - lo) / 2 + 1 }, (_, i) => {
          const [x, y] = at(96, ang(lo + i * 2));
          return s('text', { x, y: +y + 6, 'text-anchor': 'middle', 'font-size': 17, fill: '#f1efe8' }, String(lo + i * 2));
        }));
        arcs.replaceChildren(...timed.map((e) => s('path', { d: arc(133, ang(hour(e.start, day)), Math.max(ang(hour(e.start, day)) + 1, ang(hour(e.end, day)))), 'stroke-width': 7, stroke: { class: '#ffd43a', exam: '#ff8a3a' }[e.kind] || '#62c8ff', 'stroke-opacity': e.end <= now ? 0.4 : 1 })));
      }
      angle = ang(hour(now, day)); needle.style.transform = spin(angle);
      time.textContent = hhmm(now); el.setAttribute('aria-label', `Time ${hhmm(now)}`);
    },
    // The needle swings to full scale and back, like switching on a car.
    ignite() {
      if (calm()) return;
      needle.animate([{ transform: spin(A0), easing: 'cubic-bezier(.4,0,.3,1)' }, { transform: spin(A0 + SWEEP), offset: 0.48, easing: 'cubic-bezier(.4,0,.2,1)' }, { transform: spin(angle + 4), offset: 0.92 }, { transform: spin(angle) }], { duration: 1700 });
      [...scale.children].forEach((t, i) => t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: Math.min(i, 60) * 12, fill: 'backwards' }));
      [...arcs.children].forEach((t, i) => t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 800 + i * 110, fill: 'backwards' }));
      time.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 500, fill: 'backwards' });
    },
    pulse() { if (!calm()) arcs.animate([{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 700, iterations: 3 }); },
  };
}
