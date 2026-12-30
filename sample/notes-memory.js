const notes = new Map([['n2', { id: 'n2', kind: 'text', courseId: 'os', title: 'Deadlock conditions', text: 'Mutual exclusion, hold and wait, no preemption, circular wait.', changed: Date.now() - 1 }], ['n3', { id: 'n3', kind: 'text', courseId: 'os', title: 'Page replacement', text: 'FIFO, LRU, optimal. Practise two of each.', changed: Date.now() - 2 }], ['n1', { id: 'n1', kind: 'text', title: 'Lab record', text: 'Ask which experiments need graphs.\nBring the signed index page.', changed: Date.now() }]]), files = new Map();
export const listNotes = async () => [...notes.values()].sort((a, b) => b.changed - a.changed);
export const getFile = async (id) => files.get(id);
export const deleteNote = async (id) => { notes.delete(id); files.delete(id); };
export const saveNote = async (n, blob) => { if (n.kind === 'pdf') throw new Error('is a PDF. PDFs open in the real app, not in this sample'); notes.set(n.id, n); if (blob) files.set(n.id, blob); };
export const keepSafe = async () => false;
