// Runs in your own Google account. It can read your calendar and change your tasks,
// and it answers only requests that carry the key made by makeKey().
var DAYS_AHEAD = 14;

// Run once from the editor, then copy the key from the log to the tablet.
// Running it again makes a new key and locks out the old one.
function makeKey() {
  var key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('KEY', key);
  console.log(key);
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || !same_(String(req.key || ''), key)) return reply_({ ok: false, error: 'Wrong key' });
    if (req.action !== 'sync') return reply_({ ok: false, error: 'Unknown action' });
    var applied = runOps_(req.ops || []);
    return reply_({ ok: true, applied: applied, events: events_(), tasks: tasks_() });
  } catch (err) {
    return reply_({ ok: false, error: 'The script failed. Open its Executions page for the reason.' });
  }
}

function runOps_(ops) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var seen = CacheService.getScriptCache();
    var applied = [];
    ops.slice(0, 50).forEach(function (op) {
      if (!seen.get(op.opId)) { // a repeat after a lost answer must not add the task twice
        try {
          if (op.type === 'add') Tasks.Tasks.insert({ title: String(op.title).slice(0, 500) }, '@default');
          if (op.type === 'done') Tasks.Tasks.patch({ status: op.done ? 'completed' : 'needsAction' }, '@default', op.taskId);
        } catch (err) {
          if (!/not found/i.test(String(err))) return; // keep it queued; a deleted task is dropped
        }
        seen.put(op.opId, '1', 21600);
      }
      applied.push(op.opId);
    });
    return applied;
  } finally { lock.releaseLock(); }
}

function events_() {
  var from = new Date(); from.setHours(from.getHours() - 24);
  var to = new Date(); to.setDate(to.getDate() + DAYS_AHEAD);
  var out = [];
  (Calendar.CalendarList.list().items || []).filter(function (c) { return c.selected; }).forEach(function (c) {
    var res = Calendar.Events.list(c.id, {
      timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: true, orderBy: 'startTime', maxResults: 200
    });
    (res.items || []).forEach(function (ev) {
      if (ev.status === 'cancelled') return;
      // Guests, descriptions and meeting links are left out on purpose.
      out.push({ id: ev.id, title: ev.summary || '', place: ev.location || '', allDay: !!ev.start.date,
        start: ev.start.date || ev.start.dateTime, end: ev.end.date || ev.end.dateTime });
    });
  });
  return out;
}

function tasks_() {
  var res = Tasks.Tasks.list('@default', { showCompleted: false, maxResults: 100 });
  return (res.items || []).filter(function (t) { return t.title; }).map(function (t) {
    return { id: t.id, title: t.title, due: t.due ? t.due.slice(0, 10) : null, done: false };
  });
}

function same_(a, b) {
  var diff = a.length ^ b.length;
  for (var i = 0; i < b.length; i++) diff |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return diff === 0;
}

function reply_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
