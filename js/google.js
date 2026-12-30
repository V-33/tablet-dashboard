// Talks to the owner's own Apps Script (see bridge/). The key goes in the request
// body, never in the address, so it stays out of history and server logs.
export function checkBridgeUrl(url) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url);
}

export async function callBridge({ url, key }, body, fetcher = fetch) {
  if (!checkBridgeUrl(url)) throw new Error('That is not an Apps Script web app address');
  const r = await fetcher(url, {
    method: 'POST', redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // keeps it a simple request: no preflight
    body: JSON.stringify({ ...body, key }),
  });
  if (!r.ok) throw new Error(`Google answered ${r.status}`);
  let data;
  try { data = await r.json(); } catch { throw new Error('Google sent a page instead of data. Check who has access to the script.'); }
  if (!data.ok) throw new Error(data.error || 'The script refused the request');
  return data;
}

// Changes made offline wait here and are sent in order at the next sync.
export function applyQueue(tasks, queue) {
  let out = tasks.map((t) => ({ ...t }));
  for (const op of queue) {
    if (op.type === 'add') out.push({ id: op.opId, title: op.title, done: false, waiting: true });
    if (op.type === 'done') out = out.map((t) => (t.id === op.taskId ? { ...t, done: op.done, waiting: true } : t));
  }
  return out;
}

export async function sync(bridge, queue, fetcher = fetch) {
  const data = await callBridge(bridge, { action: 'sync', ops: queue }, fetcher);
  const sent = new Set(data.applied);
  return { events: data.events, tasks: data.tasks, queue: queue.filter((op) => !sent.has(op.opId)), syncedAt: Date.now() };
}
