// Notes, PDFs and pictures live in IndexedDB on the tablet. File contents are kept apart
// from the list, so showing the list never loads them into memory.
let opened;
const open = () => (opened ??= new Promise((ok, no) => {
  const r = indexedDB.open('td-notes', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('notes', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { opened = undefined; no(r.error); };
}));
async function run(mode, work) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(['notes', 'files'], mode); let result;
    work(tx.objectStore('notes'), tx.objectStore('files'), (r) => { r.onsuccess = () => { result = r.result; }; });
    tx.oncomplete = () => ok(result); tx.onerror = tx.onabort = () => no(tx.error);
  });
}
export const listNotes = async () => (await run('readonly', (n, f, out) => out(n.getAll()))).sort((a, b) => b.changed - a.changed);
export const getFile = (id) => run('readonly', (n, f, out) => out(f.get(id)));
const saved = (r) => { dispatchEvent(new Event('td-note-saved')); return r; };
export const deleteNote = (id) => run('readwrite', (n, f) => { n.delete(id); f.delete(id); }).then(saved);
// note: {id, kind: 'text' | 'pdf' | 'image', title, text, thumb, changed}
export const saveNote = (note, blob) => run('readwrite', (n, f) => { n.put(note); if (blob) f.put(blob, note.id); }).then(saved);
// Asks the browser not to clear this data when space runs low.
export const keepSafe = async () => (await navigator.storage?.persist?.()) ?? false;
