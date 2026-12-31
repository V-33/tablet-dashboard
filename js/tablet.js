// The Android app's side of things. In a browser there is no Tablet, and all of this stands aside.
export const tablet = () => globalThis.Tablet;
export const about = () => { try { return JSON.parse(tablet().about()); } catch { return {}; } };

export async function pieces(blob, give) {
  for (let at = 0; at < blob.size; at += 393216) {
    const bytes = new Uint8Array(await blob.slice(at, at + 393216).arrayBuffer()); let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    if (!give(btoa(s))) return false;
  }
  return true;
}

// Android's share menu: Quick Share to a phone or laptop, or any app you pick.
export const canShare = () => !!tablet()?.shareStart;
export async function shareFile(name, blob) {
  const t = tablet(); if (!t.shareStart(name, blob.type || 'application/octet-stream') || !await pieces(blob, (x) => t.sharePart(x))) throw new Error('not shared'); t.shareEnd();
}
// What other apps shared to the dashboard, one file at a time. Each is removed from the waiting place once it is a note.
export function watchFiles(use, failed) {
  if (!tablet()?.incoming) return;
  let busy = false;
  const get = async () => {
    if (busy) return; busy = true;
    try {
      for (let list; (list = JSON.parse(tablet().incoming())).length;) {
        const x = list[0];
        try { const r = await fetch(`__in/${x.id}`); if (!r.ok) throw new Error('could not be opened'); await use(new File([await r.blob()], x.name, { type: x.type }), list.length === 1); } catch (e) { failed(`${x.name || 'That file'} ${/^is /.test(e.message) ? e.message : 'could not be opened'}.`); }
        tablet().incomingDone(x.id);
      }
    } finally { busy = false; }
  };
  addEventListener('td-files', (e) => { if (e.detail) failed(e.detail); get(); }); get();
}

// Saves a file to Downloads. The app takes it in pieces so a large backup does not fill the memory.
export async function saveFile(name, blob) {
  const t = tablet();
  if (!t) {
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return;
  }
  if (!t.saveEnd(t.saveStart(name) && await pieces(blob, (x) => t.savePart(x)))) throw new Error('The file could not be saved.');
}

// Updates arrive by themselves. They are used at once in standby, and otherwise when you say so or next open the app.
export function watchUpdates({ power, notify }) {
  const t = tablet(); if (!t) return;
  const use = () => { sessionStorage.setItem('td.asleep', power.dark() ? 'off' : power.asleep() ? 'yes' : ''); t.applyUpdate(); };
  addEventListener('td-update', (e) => { if (e.detail !== 'new') return; if (power.asleep()) use(); else notify('A dashboard update is ready.', { action: use, label: 'Update', stay: 20000 }); });
  const was = sessionStorage.getItem('td.asleep'); sessionStorage.removeItem('td.asleep');
  if (was) power.sleep({ off: was === 'off' });
  return { onSleep: () => { if (about().pending) use(); } };
}

// The app's camera hands the picture to this page only. It never enters the gallery.
export function takePicture(courseId, input) {
  if (!tablet()?.takePhoto) { input.click(); return; }
  localStorage.setItem('td-photo-subject', courseId); tablet().takePhoto(); // Android may close the app while the camera is open
}
export function watchPictures(use) {
  if (!tablet()?.takePhoto) return;
  let busy = false;
  const get = async () => {
    if (busy || !about().photo) return; busy = true; const r = await fetch('__photo'), blob = await r.blob(), t = new Date();
    const name = `Picture ${t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${t.getHours()}.${String(t.getMinutes()).padStart(2, '0')}`, subject = localStorage.getItem('td-photo-subject') || '';
    if (r.ok && blob.size) await use(new File([blob], `${name}.jpg`, { type: 'image/jpeg' }), subject);
    tablet().photoDone(); localStorage.removeItem('td-photo-subject'); busy = false;
  };
  addEventListener('td-photo', get); get();
}
