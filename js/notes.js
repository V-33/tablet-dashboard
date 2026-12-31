import { h, button, confirmSheet } from './ui.js';
import { listNotes, getFile, deleteNote, saveNote, keepSafe } from './notes-db.js';
import { newId } from './model.js';
import { takePicture, canShare, shareFile, about } from './tablet.js';

const MAX_EDGE = 2560, MAX_MB = 100;
async function shrink(blob, edge, always) {
  const bmp = await createImageBitmap(blob), k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  if (k === 1 && !always) { bmp.close(); return blob; }
  const c = h('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const out = await new Promise((ok) => c.toBlob(ok, blob.type === 'image/png' && !always ? 'image/png' : 'image/jpeg', 0.86)); c.width = c.height = 0; return out;
}
const dataUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });

export const thumbOf = async (blob) => dataUrl(await shrink(blob, 144, true));
export async function importFile(file, courseId = '') {
  if (file.type === 'text/plain' || (!file.type && /\.txt$/i.test(file.name))) {
    if (file.size > 1e6) throw new Error('is too long for a note');
    const note = { id: newId(), kind: 'text', title: file.name.replace(/\.txt$/i, ''), text: await file.text(), courseId, changed: Date.now() }; await saveNote(note); return note;
  }
  const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!pdf && !file.type.startsWith('image/')) throw new Error('is not a PDF or a picture');
  if (file.size > MAX_MB * 1e6) throw new Error(`is larger than ${MAX_MB} MB`);
  const blob = pdf ? file : await shrink(file, MAX_EDGE);
  const thumb = pdf ? '' : await thumbOf(blob);
  const note = { id: newId(), kind: pdf ? 'pdf' : 'image', type: pdf ? 'application/pdf' : blob.type, title: file.name.replace(/\.[^.]+$/, ''), text: '', thumb, courseId, size: blob.size, changed: Date.now() };
  await saveNote(note, new Blob([blob], { type: pdf ? 'application/pdf' : blob.type })); keepSafe();
  return note;
}

export function notesScreen({ notify, model, wanted, wantedCourse }) {
  let notes = [], current = null, clean = () => {}, gone = false, timer = 0, pending = null, openRun = 0;
  const list = h('section', { class: 'panel pad scroll' }), view = h('section', { class: 'panel viewer' });
  const input = h('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, hidden: true, onchange: () => bring([...input.files]) });
  const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: () => { bring([...camera.files]); camera.value = ''; } }); // browsers only; the app has its own
  const courses = model.store.state.courses, known = (n) => (courses.some((c) => c.id === n.courseId) ? n.courseId : '');
  // Which subject is listed. New notes and pictures go into it.
  const pick = h('select', { class: 'field', 'aria-label': 'Show subject', onchange: () => { notesScreen.pick = pick.value; const first = listed()[0]; if (current && !listed().includes(current)) show(first || null); else drawList(); } },
    h('option', { value: 'all' }, 'All subjects'), courses.map((c) => h('option', { value: c.id }, c.name)), h('option', { value: '' }, 'No subject'));
  const choose = (v) => { pick.value = v; if (pick.selectedIndex < 0) pick.value = 'all'; notesScreen.pick = pick.value; };
  choose(wantedCourse || (notesScreen.pick ?? 'all')); pick.hidden = !courses.length;
  const subject = () => (pick.value === 'all' ? '' : pick.value), listed = () => (pick.value === 'all' ? notes : notes.filter((n) => known(n) === pick.value));
  const el = h('div', { class: 'page rise' }, h('header', null, h('h1', null, 'Notes'), input, camera, button('Take picture', () => takePicture(subject(), camera)), button('Import PDF or picture', () => input.click()), button('New note', fresh, 'main')), h('div', { class: 'notes' }, list, view));

  const flush = async () => { clearTimeout(timer); const n = pending; pending = null; if (n) try { await saveNote(n); } catch { notify('The note could not be saved. Storage may be full.'); } };
  const later = (n) => { n.changed = Date.now(); pending = n; clearTimeout(timer); timer = setTimeout(flush, 500); drawList(); };
  async function fresh() { await flush(); const n = { id: newId(), kind: 'text', title: '', text: '', courseId: subject(), changed: Date.now() }; notes.unshift(n); show(n); view.querySelector('textarea')?.focus(); }
  async function bring(files) {
    input.value = '';
    for (const f of files) { try { const n = await importFile(f, subject()); notes.unshift(n); show(n); } catch (e) { notify(`${f.name} ${/^is /.test(e.message) ? e.message : 'could not be opened'}.`); } }
  }
  const nameOf = (n) => n.title || n.text.trim().split('\n')[0].slice(0, 60) || 'New note';
  function drawList() {
    const shown = listed(), item = (n) => h('button', { type: 'button', class: 'item', 'aria-current': n === current ? 'true' : null, onclick: () => show(n) },
      n.thumb ? h('img', { src: n.thumb, alt: '' }) : h('span', { class: 'ph' }, n.kind === 'pdf' ? 'PDF' : 'Text'), h('span', { class: 'g' }, h('div', { class: 'n' }, nameOf(n)), h('div', { class: 'dim' }, new Date(n.changed).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))));
    const groups = [...courses.map((c) => [c.name, shown.filter((n) => known(n) === c.id)]), ['No subject', shown.filter((n) => !known(n))]].filter(([, l]) => l.length);
    const heads = pick.value === 'all' && groups.some(([name]) => name !== 'No subject');
    list.replaceChildren(pick, ...(shown.length ? groups.flatMap(([name, l]) => [heads ? h('h3', null, name) : '', ...l.map(item)]).filter(Boolean) : [h('p', { class: 'dim pad' }, notes.length ? 'No notes for this subject yet.' : 'No notes yet. They stay on this tablet.')]));
  }
  async function share(n) {
    const name = nameOf(n).replace(/[\\/:*?"<>|]/g, ' ');
    try { const b = n.kind === 'text' ? new Blob([n.text], { type: 'text/plain' }) : await getFile(n.id); await shareFile(`${name}.${n.kind === 'text' ? 'txt' : n.kind === 'pdf' ? 'pdf' : b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg'}`, n.kind === 'pdf' ? new Blob([b], { type: 'application/pdf' }) : b); } catch { notify('This note could not be shared.'); }
  }
  // The folder on the tablet changed something: show it, but never pull text away while you type.
  const fresher = async () => { if (gone) return; await flush(); const l = await listNotes(); if (gone || pending) return; const was = current, now = l.find((n) => n.id === was?.id); notes = l.map((n) => (was && n.id === was.id && n.changed === was.changed ? was : n)); if (was && now?.changed !== was.changed) show(now || listed()[0] || null); else drawList(); };
  addEventListener('td-notes', fresher);
  const remove = (n) => confirmSheet('Delete this note?', about().folder ? 'Its copy in your notes folder goes too. This cannot be undone.' : 'This cannot be undone.', 'Delete', async () => { pending = null; clearTimeout(timer); await deleteNote(n.id); notes = notes.filter((x) => x !== n); show(listed()[0] || null); });
  async function show(n) {
    const run = ++openRun; if (pending && pending !== n) await flush();
    if (run !== openRun) return;
    clean(); clean = () => {}; current = n; drawList();
    if (!n) return view.replaceChildren(h('p', { class: 'dim pad' }, 'Pick a note, or start a new one.'));
    const title = h('input', { class: 'field title', value: n.title, placeholder: 'Title', 'aria-label': 'Title', oninput: () => { n.title = title.value; later(n); } });
    const about = h('select', { class: 'field about', 'aria-label': 'Subject', onchange: () => { n.courseId = about.value; if (!listed().includes(n)) choose('all'); later(n); } }, h('option', { value: '' }, 'No subject'), courses.map((c) => h('option', { value: c.id }, c.name)));
    about.value = n.courseId || ''; if (about.selectedIndex < 0) about.value = '';
    const bar = h('div', { class: 'row' }, title, about), del = button('Delete', () => remove(n), 'danger');
    if (canShare()) bar.append(button('Share', () => share(n)));
    if (n.kind === 'text') {
      const text = h('textarea', { class: 'field', placeholder: 'Write here', 'aria-label': 'Note', oninput: () => { n.text = text.value; later(n); } }); text.value = n.text;
      bar.append(del); return view.replaceChildren(bar, text);
    }
    const stage = h('div', { class: 'stage' }, h('p', { class: 'dim' }, 'Opening')); const turnRow = h('div', { class: 'row pages' }); view.replaceChildren(bar, stage, n.kind === 'pdf' ? turnRow : '');
    try {
      const blob = await getFile(n.id); if (run !== openRun || gone) return;
      if (!blob) throw new Error('missing');
      n.kind === 'pdf' ? await showPdf(blob, stage, turnRow, run) : showImage(blob, stage, bar, n);
    } catch (e) { if (run === openRun) stage.replaceChildren(h('p', { class: 'warn' }, e?.name === 'PasswordException' ? 'This PDF is locked with a password.' : 'This file could not be opened.')); }
    if (run === openRun) bar.append(del);
  }
  function showImage(blob, stage, bar, n) {
    const url = URL.createObjectURL(blob); clean = () => URL.revokeObjectURL(url);
    const zoom = button('Actual size', () => { zoom.textContent = stage.classList.toggle('full') ? 'Fit' : 'Actual size'; });
    stage.replaceChildren(h('img', { src: url, alt: n.title })); bar.append(zoom);
  }
  // One page is drawn at a time and the worker is shut down on leaving, to stay light on memory.
  async function showPdf(blob, stage, bar, run) {
    const lib = await import(new URL('../vendor/pdf/pdf.min.mjs', import.meta.url).href), base = new URL('../vendor/pdf/', import.meta.url).href;
    lib.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;
    const task = lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), standardFontDataUrl: `${base}standard_fonts/`, wasmUrl: `${base}wasm/`, isEvalSupported: false, disableAutoFetch: true });
    const stop = () => task.destroy(); if (run !== openRun || gone) return stop(); clean = stop;
    const doc = await task.promise; if (run !== openRun) return;
    let page = 1, zoom = 1, busy = null;
    const where = h('span', { class: 'dim' });
    const draw = async () => {
      busy?.cancel(); where.textContent = `${page} of ${doc.numPages}`;
      const want = page, p = await doc.getPage(page); if (want !== page || run !== openRun) return;
      const one = p.getViewport({ scale: 1 }), dpr = Math.min(devicePixelRatio || 1, 2), fit = Math.min((stage.clientWidth - 8) / one.width, (stage.clientHeight - 8) / one.height);
      let scale = fit * zoom * dpr; scale = Math.min(scale, Math.sqrt(6e6 / (one.width * one.height))); // at most 6 million pixels
      const vp = p.getViewport({ scale }), c = h('canvas', { role: 'img', 'aria-label': `Page ${page}` }); c.width = vp.width; c.height = vp.height;
      c.style.width = `${one.width * fit * zoom}px`; c.style.height = `${one.height * fit * zoom}px`;
      busy = p.render({ canvas: c, viewport: vp });
      try { await busy.promise; if (run === openRun) { const old = stage.querySelector('canvas'); stage.replaceChildren(c); if (old) old.width = old.height = 0; stage.scrollTop = 0; } } catch (e) { if (e.name !== 'RenderingCancelledException') throw e; } finally { p.cleanup(); }
    };
    const turn = (d) => () => { const to = Math.min(doc.numPages, Math.max(1, page + d)); if (to !== page) { page = to; draw(); } };
    const z = button('Zoom in', () => { zoom = zoom === 1 ? 2 : 1; z.textContent = zoom === 1 ? 'Zoom in' : 'Fit'; draw(); });
    bar.append(z, button('Back', turn(-1)), where, button('Next', turn(1))); await draw();
  }
  listNotes().then((l) => { if (!gone) { notes = l; const open = notes.find((n) => n.id === wanted); if (open && !listed().includes(open)) choose('all'); drawList(); if (!current) show(open || listed()[0] || null); } }).catch(() => { list.replaceChildren(h('p', { class: 'warn' }, 'Notes cannot be opened in this browser.')); });
  return { el, update() {}, leave() { gone = true; removeEventListener('td-notes', fresher); openRun++; clean(); flush(); } };
}
