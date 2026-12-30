// The Android app's side of things. In a browser there is no Tablet, and all of this stands aside.
export const tablet = () => globalThis.Tablet;
export const about = () => { try { return JSON.parse(tablet().about()); } catch { return {}; } };

// Saves a file to Downloads. The app takes it in pieces so a large backup does not fill the memory.
export async function saveFile(name, blob) {
  const t = tablet();
  if (!t) {
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return;
  }
  let ok = t.saveStart(name);
  for (let at = 0; ok && at < blob.size; at += 393216) {
    const bytes = new Uint8Array(await blob.slice(at, at + 393216).arrayBuffer()); let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    ok = t.savePart(btoa(s));
  }
  if (!t.saveEnd(ok)) throw new Error('The file could not be saved.');
}

// Updates arrive by themselves. They are used at once in standby, and otherwise when you say so or next open the app.
export function watchUpdates({ power, notify }) {
  const t = tablet(); if (!t) return;
  const use = () => { sessionStorage.setItem('td.asleep', power.hidden() ? 'hide' : power.asleep() ? 'yes' : ''); t.applyUpdate(); };
  addEventListener('td-update', (e) => { if (e.detail !== 'new') return; if (power.asleep()) use(); else notify('A dashboard update is ready.', { action: use, label: 'Update', stay: 20000 }); });
  const was = sessionStorage.getItem('td.asleep'); sessionStorage.removeItem('td.asleep');
  if (was) power.sleep({ hidden: was === 'hide', manual: true });
  return { onSleep: () => { if (about().pending) use(); } };
}
