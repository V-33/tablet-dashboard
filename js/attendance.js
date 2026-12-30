// Mark: {id, courseId, status: 'attended' | 'missed' | 'cancelled'}
// Course: {id, name, min, startAttended, startHeld, total}. Percentages are whole numbers.
export function courseStats(course, log, defaultMin) {
  const min = course.min ?? defaultMin;
  const mine = log.filter((m) => m.courseId === course.id);
  const attended = (course.startAttended || 0) + mine.filter((m) => m.status === 'attended').length;
  const missed = (course.startHeld || 0) - (course.startAttended || 0)
    + mine.filter((m) => m.status === 'missed').length;
  const held = attended + missed;
  const out = { min, attended, missed, held, percent: held ? (attended * 100) / held : null };
  if (!held && !course.total) return { ...out, canMiss: null, mustAttend: 0, reachable: true };

  const ok = attended * 100 >= min * held;
  if (course.total) {
    // The whole term is known, so count against its full number of classes.
    const total = Math.max(course.total, held);
    const canMiss = Math.floor((total * (100 - min)) / 100) - missed;
    return { ...out, canMiss: Math.max(0, canMiss), mustAttend: ok ? 0 : toRecover(attended, held, min), reachable: canMiss >= 0 };
  }
  // Otherwise: how many in a row could be missed from today before dropping below the minimum.
  const canMiss = !ok ? 0 : min === 0 ? Infinity : Math.floor((attended * 100) / min) - held;
  const mustAttend = ok ? 0 : toRecover(attended, held, min);
  return { ...out, canMiss, mustAttend, reachable: mustAttend !== Infinity };
}

function toRecover(attended, held, min) {
  return min >= 100 ? Infinity : Math.ceil((min * held - attended * 100) / (100 - min));
}

// The headline is the course closest to trouble, since an average can hide it.
export function tightest(courses, log, defaultMin) {
  return courses.map((course) => ({ course, ...courseStats(course, log, defaultMin) }))
    .filter((s) => s.percent !== null)
    .sort((a, b) => a.reachable - b.reachable || a.canMiss - b.canMiss
      || b.mustAttend - a.mustAttend || a.percent - b.percent)[0] || null;
}
