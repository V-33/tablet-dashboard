// Small DOM helpers. Text is always set as text, never as markup.
const SVG = 'http://www.w3.org/2000/svg';
function build(node, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) node.style.setProperty(p, x);
    else if (k === 'value') node.value = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return node;
}
export const h = (tag, props, ...kids) => build(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => build(document.createElementNS(SVG, tag), props, kids);
const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', notes: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7',
  classes: 'M4 20V10M10 20V4M16 20v-8M21 20H3', exams: 'M5 4h14v16H5zM8 9l1.5 1.5 3-3M8 15l1.5 1.5 3-3M15 9.500h1.500M15 15.500h1.500',
  bell: 'M6 17h12l-1.500-2.500V10a4.500 4.500 0 00-9 0v4.500zM10.500 20h3',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', off: 'M12 3v9M6.500 6.500a8 8 0 1011 0',
};
export const icon = (name) => s('svg', { 'aria-hidden': 'true', width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, s('path', { d: ICONS[name] }));
export const button = (text, onclick, cls = '', more = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...more }, text);
export const calm = () => document.documentElement.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function sheet(title, fill) {
  const d = h('dialog', { 'aria-label': title }, h('h2', null, title));
  const close = () => d.close();
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.append(fill(close)); document.body.append(d); d.showModal();
  if (!calm()) d.animate([{ opacity: 0, transform: 'translateY(24px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
  return close;
}
export const confirmSheet = (title, text, yes, act) => sheet(title, (close) => h('div', { class: 'form' }, h('p', { class: 'dim' }, text),
  h('div', { class: 'acts' }, button('Keep', close, 'push'), button(yes, () => { close(); act(); }, 'danger'))));

let timer;
export function banner(text, { action, label = 'OK', stay = 6000 } = {}) {
  const box = document.getElementById('banner');
  const gone = () => { clearTimeout(timer); box.replaceChildren(); };
  const el = h('div', null, h('span', null, text), button(label, () => { gone(); action?.(); }));
  box.replaceChildren(el); clearTimeout(timer);
  if (!calm()) el.animate([{ transform: 'translate(-50%,90px)' }, { transform: 'translate(-50%,0)' }], { duration: 420, easing: 'cubic-bezier(.2,1.2,.3,1)' });
  if (stay) timer = setTimeout(gone, stay);
}
export function countTo(node, to, unit = '%') {
  const from = parseInt(node.textContent, 10);
  if (from === to) return;
  if (Number.isNaN(from) || calm()) { node.textContent = to + unit; return; }
  const t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / 600); node.textContent = Math.round(from + (to - from) * (1 - (1 - p) ** 3)) + unit; if (p < 1 && node.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
