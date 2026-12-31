// Keeps a copy of every note in a folder you pick, with one folder per subject, and turns files put there into notes.
// The notes in the app stay the originals: a file that disappears from the folder is written again, never deleted here.
import { getFile, listNotes, saveNote } from './notes-db.js';
import { importFile, thumbOf } from './notes.js';
import { about, pieces, tablet } from './tablet.js';

const KEY = 'td.folder', NONE = 'No subject', KINDS = { pdf: 'pdf', txt: 'text', jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', gif: 'image', bmp: 'image' };
const safe = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 80).trim();
const ending = (f) => (/\.([a-z0-9]+)$/i.exec(f)?.[1] || '').toLowerCase();
const stem = (f) => f.replace(/\.[^.]+$/, '');
const imageEnd = (type = '') => { const e = type.split('/')[1]; return e !== 'jpeg' && KINDS[e] === 'image' ? e : 'jpg'; };
const bytes = (n) => (n.kind === 'text' ? new Blob([n.text]).size : n.size);

// Where each note belongs, as "Subject/Title.pdf". Two notes with one title get a number.
export function places(notes, courses) {
  const dirs = new Map(), used = new Set(), out = new Map();
  for (const c of courses) { const d = safe(c.name) || 'Subject'; let x = d; for (let i = 2; [...dirs.values(), NONE].some((v) => v.toLowerCase() === x.toLowerCase()); i++) x = `${d} ${i}`; dirs.set(c.id, x); }
  for (const n of [...notes].sort((a, b) => a.id.localeCompare(b.id))) {
    const dir = dirs.get(n.courseId) || NONE, name = safe(n.title || (n.text || '').trim().split('\n')[0].slice(0, 60)) || 'Note', end = n.kind === 'text' ? 'txt' : n.kind === 'pdf' ? 'pdf' : imageEnd(n.type);
    let file = `${name}.${end}`; for (let i = 2; used.has(`${dir}/${file}`.toLowerCase()); i++) file = `${name} ${i}.${end}`;
    used.add(`${dir}/${file}`.toLowerCase()); out.set(n.id, { dir, name: file });
  }
  return { at: out, subject: (dir) => [...dirs].find(([, d]) => d.toLowerCase() === dir.toLowerCase())?.[0] || '' };
}

// What has to happen, worked out before anything is touched.
// files: [{id, dir, name, size, time}]. known: file id -> {note, size, time, changed, want} from the last time.
export function plan(notes, files, known, courses) {
  const { at, subject } = places(notes, courses), byId = new Map(notes.map((n) => [n.id, n])), now = new Map(files.map((f) => [f.id, f])), todo = [], has = new Map(), taken = new Set();
  const want = (id) => { const p = at.get(id); return `${p.dir}/${p.name}`; };
  const lost = Object.entries(known).filter(([id, k]) => !now.has(id) && byId.has(k.note));
  for (const f of files) {
    const k = known[f.id], same = k && k.size === f.size && k.time === f.time;
    if (!k) {
      // Moved or renamed on the laptop: same size and time as a file that is gone.
      const from = lost.find(([id, x]) => !taken.has(id) && x.size === f.size && x.time === f.time && ending(x.want) === ending(f.name));
      if (from) { taken.add(from[0]); has.set(from[1].note, f.id); todo.push({ do: 'moved', file: f, old: from[0], note: from[1].note, courseId: subject(f.dir), title: stem(f.name) }); continue; }
      const twin = notes.find((n) => !has.has(n.id) && !Object.values(known).some((x) => x.note === n.id) && want(n.id).toLowerCase() === `${f.dir || NONE}/${f.name}`.toLowerCase() && bytes(n) === f.size);
      if (twin) { has.set(twin.id, f.id); todo.push({ do: 'same', file: f, note: twin.id, want: want(twin.id) }); } else if (KINDS[ending(f.name)]) todo.push({ do: 'add', file: f, courseId: subject(f.dir) });
    } else if (k.bad) { if (!same) todo.push({ do: 'add', file: f, courseId: subject(f.dir) }); }
    else if (!byId.has(k.note)) todo.push(same ? { do: 'remove', file: f } : { do: 'add', file: f, courseId: subject(f.dir) });
    else if (!same) { if (byId.get(k.note).changed === k.changed) { has.set(k.note, f.id); todo.push({ do: 'edited', file: f, note: k.note }); } else todo.push({ do: 'add', file: f, courseId: subject(f.dir) }); } // changed on both sides: keep both
    else has.set(k.note, f.id);
  }
  for (const n of notes) {
    const id = has.get(n.id), k = known[id]; if (todo.some((t) => t.note === n.id)) continue;
    if (!id) todo.push({ do: 'write', note: n.id, ...at.get(n.id) });
    else if (k.want !== want(n.id)) todo.push({ do: 'write', note: n.id, ...at.get(n.id), old: id });
    else if (k.changed !== n.changed) todo.push({ do: 'write', note: n.id, ...at.get(n.id), over: id });
  }
  return todo;
}

export function watchFolder({ store, notify }) {
  const on = () => !!tablet()?.folderList && !!about().folder;
  let busy = false, again = false, timer, seen = new Map();
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const blobOf = async (n) => (n.kind === 'text' ? new Blob([n.text], { type: 'text/plain' }) : getFile(n.id));
  const fetchFile = async (f) => { const r = await fetch(`__dir/${encodeURIComponent(f.id)}`); if (!r.ok) throw new Error('could not be read'); const end = ending(f.name), b = await r.blob(); if (b.size !== f.size) throw new Error('busy'); return new File([b], f.name, { type: { pdf: 'application/pdf', text: 'text/plain' }[KINDS[end]] || `image/${end === 'jpg' ? 'jpeg' : end}` }); };
  async function run() {
    if (busy) { again = true; return; } if (!on() || document.hidden) return;
    busy = true; let added = 0, changed = false, waiting = false; const bad = [];
    try {
      const files = JSON.parse(tablet().folderList()); if (!files) return; // the folder cannot be reached: touch nothing
      const old = read(), notes = await listNotes();
      for (const n of notes) if (n.kind === 'image' && !n.type) n.type = (await getFile(n.id))?.type; // pictures from before version 1.4
      // Notes gone all at once means something broke, not that you deleted them: read the folder back in.
      const known = !notes.length && Object.keys(old).length > 1 ? {} : old, keep = () => localStorage.setItem(KEY, JSON.stringify(known)), courses = store.state.courses, find = (id) => notes.find((n) => n.id === id);
      for (const id of Object.keys(known)) if (known[id].bad && !files.some((f) => f.id === id)) delete known[id];
      const todo = plan(notes, files, known, courses), many = todo.filter((t) => t.do === 'add').length;
      if (many > 20 && !Object.keys(old).length) { tablet().folderDrop(); notify(`That folder already has ${many} files. Pick or make an empty one.`, { stay: 15000 }); setTimeout(() => dispatchEvent(new Event('td-folder-off')), 300); return; }
      const size = new Map(files.map((f) => [f.id, `${f.size} ${f.time}`]));
      const spot = (n) => { const p = places([...notes.filter((x) => x.id !== n.id), n], courses).at.get(n.id); return `${p.dir}/${p.name}`; };
      for (const t of todo) {
        const f = t.file, n = find(t.note);
        // A file still being copied over the cable grows, so it has to look the same twice.
        if ((t.do === 'add' || t.do === 'edited') && seen.get(f.id) !== size.get(f.id)) { waiting = true; continue; }
        try {
          if (t.do === 'add') { const got = await importFile(await fetchFile(f), t.courseId); notes.push(got); known[f.id] = { note: got.id, size: f.size, time: f.time, changed: got.changed, want: spot(got) }; added++; changed = true; }
          else if (t.do === 'moved') { const next = { ...n, courseId: t.courseId, title: t.title === stem(known[t.old].want.split('/')[1]) ? n.title : t.title, changed: Date.now() }; await saveNote(next); notes[notes.indexOf(n)] = next; delete known[t.old]; known[f.id] = { note: n.id, size: f.size, time: f.time, changed: next.changed, want: spot(next) }; changed = true; }
          else if (t.do === 'edited') { const file = await fetchFile(f), next = n.kind === 'text' ? { ...n, text: await file.text(), changed: Date.now() } : { ...n, size: file.size, ...(n.kind === 'image' ? { thumb: await thumbOf(file) } : {}), changed: Date.now() }; await saveNote(next, n.kind === 'text' ? undefined : new Blob([file], { type: file.type })); notes[notes.indexOf(n)] = next; known[f.id] = { ...known[f.id], size: f.size, time: f.time, changed: next.changed }; changed = true; }
          else if (t.do === 'same') known[f.id] = { note: n.id, size: f.size, time: f.time, changed: n.changed, want: t.want };
          else if (t.do === 'remove') { tablet().folderDelete(f.id); delete known[f.id]; }
          else {
            const blob = await blobOf(n); if (!blob) continue;
            const w = tablet().folderStart(t.dir, t.name, blob.type || 'application/octet-stream', t.over || ''), ok = w && await pieces(blob, (x) => tablet().folderPart(x)), got = JSON.parse(tablet().folderEnd(!!ok) || 'null');
            if (!got) throw new Error('write'); for (const id of Object.keys(known)) if (known[id].note === n.id && id !== got.id) delete known[id];
            if (t.old && t.old !== got.id) tablet().folderDelete(t.old); known[got.id] = { note: n.id, size: got.size, time: got.time, changed: n.changed, want: `${t.dir}/${t.name}` };
          }
          keep();
        } catch (e) {
          if (t.do === 'write') { notify('Notes could not be copied to your folder. Storage may be full.'); break; }
          if (e.message === 'busy') { waiting = true; continue; } if (t.do === 'add') { known[f.id] = { bad: true, size: f.size, time: f.time }; keep(); bad.push(f.name); }
        }
      }
      seen = size;
    } catch { /* tried again next time */ } finally { busy = false; }
    if (changed) dispatchEvent(new Event('td-notes'));
    if (added) notify(added === 1 ? 'One new note from your folder' : `${added} new notes from your folder`, { stay: 4000 }); else if (bad.length) notify(`${bad[0]} could not be opened, so it stays only in the folder.`);
    if (waiting || again) { again = false; soon(4000); }
  }
  const soon = (ms = 3000) => { clearTimeout(timer); timer = setTimeout(run, ms); };
  addEventListener('td-note-saved', () => { if (!busy) soon(); else again = true; });
  addEventListener('td-folder', () => { localStorage.removeItem(KEY); seen = new Map(); soon(100); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(1000); });
  setInterval(() => { if (location.hash === '#notes') soon(100); }, 30000); // a laptop may be adding files right now
  soon(5000);
  return { look: () => { if (on()) soon(300); } };
}
