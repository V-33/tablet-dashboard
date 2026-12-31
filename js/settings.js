import { h, button, sheet, confirmSheet } from './ui.js';
import { findPlace } from './weather.js';
import { checkBridgeUrl, callBridge } from './google.js';
import { listNotes, getFile, saveNote } from './notes-db.js';
import { lock, unlock } from './backup.js';
import { now, hhmm } from './clock.js';
import { dayKey } from './schedule.js';
import { tablet, about, saveFile } from './tablet.js';

const mb = (n) => `${Math.max(0.1, n / 1e6).toFixed(1)} MB`;
export function settingsScreen({ model, notify, power }) {
  const { store } = model, st = () => store.state;
  const put = (k) => (v) => store.save('state', { [k]: v });
  const row = (label, note, ctl) => { ctl.setAttribute('aria-label', label); return h('div', { class: 'set' }, h('span', null, label), ctl, note ? h('small', null, note) : ''); };
  const toggle = (k, label, note) => { const b = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(st()[k]), onclick: () => { put(k)(!st()[k]); b.setAttribute('aria-checked', st()[k]); } }); return row(label, note, b); };
  const pick = (k, label, options, note) => { const x = h('select', { class: 'field', onchange: () => put(k)(typeof st()[k] === 'number' ? +x.value : x.value) }, options.map(([v, t]) => h('option', { value: v }, t))); x.value = st()[k]; return row(label, note, x); };
  const type = (k, label, props, read = (v) => v) => { const x = h('input', { class: 'field', value: st()[k], onchange: () => { put(k)(read(x.value)); x.value = st()[k]; }, ...props }); return row(label, '', x); };

  const place = h('button', { type: 'button', class: 'btn', onclick: placeSheet }), google = h('div', { class: 'stack' });
  function placeSheet() {
    sheet('Choose town', (close) => {
      const q = h('input', { class: 'field', 'aria-label': 'Town', placeholder: 'Town name', enterkeyhint: 'search', onkeydown: (e) => { if (e.key === 'Enter') look(); } }), out = h('div', { role: 'status' });
      const look = async () => {
        if (q.value.trim().length < 2) return; out.textContent = 'Searching';
        try { const found = await findPlace(q.value.trim()); out.replaceChildren(...(found.length ? found.map((p) => h('button', { type: 'button', class: 'line', onclick: () => { store.save('state', { place: p }); store.save('cache', { weather: null }); model.weather(true); close(); } }, p.label)) : ['No town with that name.'])); } catch { out.textContent = 'The search is not answering. Check the Wi-Fi.'; }
      };
      return h('div', { class: 'form' }, h('div', { class: 'addrow' }, q, button('Search', look, 'main')), h('p', { class: 'dim' }, 'Only the town, rounded to about 11 km, is sent to Open-Meteo.'), out, h('div', { class: 'acts' }, button('Cancel', close)));
    });
  }
  function linkSheet() {
    sheet('Link Google', (close) => {
      const url = h('input', { class: 'field', autocomplete: 'off', placeholder: 'https://script.google.com/macros/s/…/exec' }), key = h('input', { class: 'field', type: 'password', autocomplete: 'off' }), err = h('p', { class: 'warn', role: 'alert' });
      const go = async () => {
        const b = { url: url.value.trim(), key: key.value.trim() };
        if (!checkBridgeUrl(b.url)) { err.textContent = 'The address should start with script.google.com/macros/s/ and end with /exec.'; return; }
        err.textContent = 'Checking';
        try { await callBridge(b, { action: 'sync', ops: [] }); store.save('bridge', b); close(); model.sync(); notify('Google is linked'); } catch (e) { err.textContent = e.message === 'Failed to fetch' ? 'Google did not answer. Check the Wi-Fi and the address.' : e.message; }
      };
      return h('div', { class: 'form' }, h('p', { class: 'dim' }, 'Paste the web app address and key from your own script. The setup guide shows where they are.'), h('label', null, 'Web app address', url), h('label', null, 'Key', key), err, h('div', { class: 'acts' }, button('Cancel', close), button('Link', go, 'main')));
    });
  }
  async function exportSheet() {
    const notes = await listNotes(), size = notes.reduce((a, n) => a + (n.size || 0), 0);
    sheet('Save a backup', (close) => {
      const a = h('input', { class: 'field', type: 'password', autocomplete: 'new-password' }), b = h('input', { class: 'field', type: 'password', autocomplete: 'new-password' }), err = h('p', { class: 'warn', role: 'alert' });
      const files = h('select', { class: 'field' }, h('option', { value: 'y' }, `Yes, ${mb(size)}`), h('option', { value: '' }, 'No, text only')); if (size > 150e6) files.value = '';
      const go = async () => {
        if (a.value.length < 8) { err.textContent = 'Use at least 8 characters.'; return; } if (a.value !== b.value) { err.textContent = 'The two passphrases differ.'; return; }
        err.textContent = 'Locking the backup';
        try {
          const full = []; for (const n of notes) { if (n.kind === 'text') full.push(n); else if (files.value) { const f = await getFile(n.id); if (f) full.push({ ...n, type: f.type, data: await f.arrayBuffer() }); } }
          await saveFile(`dashboard-${dayKey(now())}.tdb`, new Blob([await lock({ state: st(), notes: full }, a.value)], { type: 'application/octet-stream' })); close(); notify('Backup saved to Downloads');
        } catch { err.textContent = 'The backup could not be made. Try again without PDFs and pictures.'; }
      };
      return h('div', { class: 'form' }, h('label', null, 'Passphrase', a), h('label', null, 'Passphrase again', b), size ? h('label', null, 'Include PDFs and pictures', files) : '', h('p', { class: 'dim' }, 'Without the passphrase nobody can open the backup, including you. The Google key is left out.'), err, h('div', { class: 'acts' }, button('Cancel', close), button('Save backup', go, 'main')));
    });
  }
  function importSheet() {
    sheet('Open a backup', (close) => {
      const f = h('input', { type: 'file', class: 'field', accept: '.tdb,application/octet-stream' }), p = h('input', { class: 'field', type: 'password', autocomplete: 'off' }), err = h('p', { class: 'warn', role: 'alert' });
      const go = async () => {
        if (!f.files[0]) { err.textContent = 'Choose the backup file.'; return; } err.textContent = 'Opening';
        try {
          const got = await unlock(new Uint8Array(await f.files[0].arrayBuffer()), p.value);
          for (const { data, type: kind, ...n } of got.notes) await saveNote(n, data && new Blob([data], { type: kind }));
          store.restore(got.state); close(); notify('Backup opened'); location.hash = ''; model.weather(true);
        } catch (e) { err.textContent = e.message; }
      };
      return h('div', { class: 'form' }, h('label', null, 'Backup file', f), h('label', null, 'Passphrase', p), h('p', { class: 'dim' }, 'Courses, times and settings here are replaced. Notes are added.'), err, h('div', { class: 'acts' }, button('Cancel', close), button('Open', go, 'main')));
    });
  }
  const erase = () => confirmSheet('Erase everything on this tablet?', `Notes, courses, attendance and the Google link are removed from this tablet.${about().folder ? ' Files in your notes folder stay.' : ''} Your Google account is not touched. This cannot be undone.`, 'Erase', async () => {
    tablet()?.forget(); localStorage.clear(); indexedDB.deleteDatabase('td-notes'); for (const k of await caches?.keys?.() || []) await caches.delete(k); location.reload();
  });
  const flip = (label, note, key, set) => { const b = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(!!about()[key]), onclick: () => { const on = b.getAttribute('aria-checked') !== 'true'; set(on); b.setAttribute('aria-checked', String(on)); } }); return row(label, note, b); };
  const version = h('p', { class: 'dim pad', role: 'status' });
  const app = () => box('App', flip('Update by itself', 'Looks for a new version of the code on GitHub every 6 hours. Nothing of yours is sent.', 'auto', (on) => tablet().setAuto(on)),
    flip('Cable testing', 'Lets a computer on the USB cable show its own copy and look inside. Turns off when the app restarts.', 'cable', (on) => tablet().setCable(on)),
    h('div', { class: 'acts' }, button('Look for an update', () => { version.textContent = 'Looking'; tablet().lookForUpdate(); })), version);
  const folderRow = h('div'), drawFolder = () => { const f = about().folder; folderRow.replaceChildren(row('Notes folder', f ? `Your notes are copied to "${f}", with a folder for each subject. Files you put there become notes. Other apps on this tablet may see them.` : 'Copies your notes to a folder you pick, sorted by subject, so a laptop can open them over the cable.', button(f ? 'Stop' : 'Choose', () => (f ? confirmSheet('Stop using this folder?', 'Notes stay in the dashboard and the files stay in the folder. They are no longer kept the same.', 'Stop', () => { tablet().folderDrop(); setTimeout(drawFolder, 300); }) : tablet().folderPick())))); };
  if (tablet()?.folderPick) { drawFolder(); addEventListener('td-folder', drawFolder); addEventListener('td-folder-off', drawFolder); }
  const said = () => { const a = about(); version.textContent = `Version ${a.app}, update ${a.build}. ${a.status || ''}`; };
  if (tablet()) addEventListener('td-update', said);
  const box = (title, ...k) => h('section', { class: 'panel pad' }, h('h2', null, title), ...k);
  const mins = (list, zero) => list.map((n) => [n, n ? `${n} min` : zero]);
  const el = h('div', { class: 'page rise' }, h('header', null, h('h1', null, 'Settings')), h('div', { class: 'two' },
    h('div', { class: 'stack scroll' },
      box('Standby', pick('standbyMinutes', 'Start when idle for', mins([1, 2, 5, 10, 30, 0], 'Never')),
        pick('standbyScreen', 'Screen in standby', [['auto', 'Automatic'], ['dim', 'Dim clock'], ['off', 'Off']], 'Automatic shows the dim clock while charging and lets the screen turn off on battery.'),
        toggle('standbyNext', 'Show what is next'), type('nightFrom', 'Dark from', { type: 'time', required: true }, (v) => v || st().nightFrom), type('nightTo', 'Dark until', { type: 'time', required: true }, (v) => v || st().nightTo),
        h('div', { class: 'set' }, h('small', null, tablet() ? 'The app lowers the brightness in standby. When off, the screen goes dark after the Screen timeout set in Android.' : power.canControl() ? 'Fully Kiosk controls the brightness and the screen.' : 'This browser cannot change the brightness. The setup guide shows how.'))),
      box('Display', toggle('effects', 'Animations', 'Off also saves a little battery.'), type('name', 'Your name', { maxlength: 40, placeholder: 'For the greeting' }, (v) => v.trim()))),
    h('div', { class: 'stack scroll' },
      box('Google Calendar and Tasks', google),
      box('Classes and weather', row('Town', '', place), pick('remindMinutes', 'Remind me before', mins([0, 5, 10, 15, 30], 'Never')), type('defaultMin', 'Minimum attendance %', { type: 'number', inputmode: 'numeric', min: 0, max: 100 }, (v) => Math.min(100, Math.max(0, Math.round(+v) || 0)))),
      box('Battery', toggle('batteryTips', 'Charging reminders', 'Asks you to unplug at 80% and plug in at 20%.')),
      tablet() ? app() : '', box('Data on this tablet', folderRow, h('div', { class: 'acts' }, button('Save backup', exportSheet), button('Open backup', importSheet), button('Erase', erase, 'danger')), h('p', { class: 'dim pad' }, 'Notes and attendance leave this tablet only when you share them.')))));
  function update() {
    if (tablet()) said();
    place.textContent = st().place?.label.split(',')[0] || 'Choose';
    google.replaceChildren(...(model.linked() ? [h('p', { class: model.problem ? 'warn' : 'dim' }, model.problem ? `Not synced: ${model.problem}` : `Linked. Last synced ${store.cache.syncedAt ? hhmm(new Date(store.cache.syncedAt)) : 'not yet'}.`),
      h('div', { class: 'acts' }, button('Sync now', () => model.sync()), button('Unlink', () => confirmSheet('Unlink Google?', store.cache.queue.length ? 'Changes that are still waiting to sync will be lost. The key and Google copies are removed from this tablet.' : 'The key and Google copies are removed from this tablet.', 'Unlink', () => store.forgetGoogle()), 'danger'))]
      : [h('p', { class: 'dim' }, 'Not linked. To-dos are kept on this tablet.'), h('div', { class: 'acts' }, button('Link Google', linkSheet))]));
  }
  return { el, update, leave: () => { removeEventListener('td-update', said); removeEventListener('td-folder', drawFolder); removeEventListener('td-folder-off', drawFolder); } };
}
