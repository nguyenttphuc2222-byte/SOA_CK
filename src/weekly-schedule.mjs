import { DAY_MS, isCalendarDate, mondayOf, vietnamDate } from './activity-time.mjs';

const dateAt = (date, offset) =>
  new Date(Date.parse(date) + offset * DAY_MS).toISOString().slice(0, 10);

export const weeklySchema = `
  CREATE TABLE IF NOT EXISTS semester_schedule_ranges (
    semesterId TEXT PRIMARY KEY REFERENCES semesters(id),
    startDate TEXT NOT NULL, endDate TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS semester_busy_cells (
    semesterId TEXT NOT NULL REFERENCES semesters(id),
    mssv TEXT NOT NULL REFERENCES students(mssv), week TEXT NOT NULL,
    day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 7),
    period INTEGER NOT NULL CHECK(period BETWEEN 1 AND 15),
    PRIMARY KEY(semesterId,mssv,week,day,period)
  ) STRICT;
`;

export function forWeeks(first, last, action) {
  for (let week = first; week <= last; week = dateAt(week, 7)) action(week);
}

export function demoDates(instant) {
  const monday = mondayOf(vietnamDate(instant));
  return { startDate: dateAt(monday, -42), endDate: dateAt(monday, 62) };
}

export function createWeeklySchedule({ one, all, run, fail, clock }) {
  const legacyOrigin = (id) =>
    Boolean(one('SELECT 1 FROM app_metadata WHERE key=?', 'weekly-legacy:' + id));
  const legacySpans = (mssv, first, last) =>
    all(
      `
    SELECT week AS fromWeek,NULL AS untilWeek,day,period,'busy' AS state
    FROM schedule_busy WHERE mssv=? AND week BETWEEN ? AND ?
    UNION ALL
    SELECT fromWeek,untilWeek,day,period,'locked' AS state FROM (
      SELECT week AS fromWeek, LEAD(week) OVER (PARTITION BY day,period ORDER BY week) AS untilWeek,
        day,period,locked FROM schedule_lock_changes WHERE mssv=?
    ) WHERE locked=1 AND fromWeek<=? AND (untilWeek IS NULL OR untilWeek>?)`,
      mssv,
      first,
      last,
      mssv,
      last,
      first,
    );
  const range = (id) =>
    one('SELECT startDate,endDate FROM semester_schedule_ranges WHERE semesterId=?', id);
  const within = (week, day, bounds) => {
    const date = dateAt(week, day - 1);
    return date >= bounds.startDate && date <= bounds.endDate;
  };
  const insert = (id, mssv, week, day, period) =>
    run('INSERT OR IGNORE INTO semester_busy_cells VALUES(?,?,?,?,?)', id, mssv, week, day, period);

  function configure(id, { startDate, endDate }) {
    if (
      !isCalendarDate(startDate) ||
      !isCalendarDate(endDate) ||
      endDate < startDate ||
      Date.parse(endDate) - Date.parse(startDate) > 370 * DAY_MS
    )
      fail('Nhập khoảng ngày học kỳ hợp lệ, tối đa 371 ngày.');
    const bounds = { startDate, endDate };
    if (!range(id) && legacyOrigin(id)) {
      const first = mondayOf(startDate),
        last = mondayOf(endDate);
      const students = all(
        'SELECT mssv FROM schedule_busy UNION SELECT mssv FROM schedule_lock_changes',
      );
      for (const { mssv } of students)
        for (const span of legacySpans(mssv, first, last)) {
          const begin = span.fromWeek > first ? span.fromWeek : first;
          const end = span.state === 'busy' ? span.fromWeek : last;
          forWeeks(begin, end, (week) => {
            if ((!span.untilWeek || week < span.untilWeek) && within(week, span.day, bounds))
              insert(id, mssv, week, span.day, span.period);
          });
        }
    }
    run(
      `INSERT INTO semester_schedule_ranges VALUES(?,?,?) ON CONFLICT(semesterId)
      DO UPDATE SET startDate=excluded.startDate,endDate=excluded.endDate`,
      id,
      startDate,
      endDate,
    );
  }

  function spans(id, mssv, first, last) {
    const bounds = range(id);
    if (!bounds) return legacyOrigin(id) ? legacySpans(mssv, first, last) : [];
    return all(
      `SELECT week AS fromWeek,day,period,'busy' AS state FROM semester_busy_cells
      WHERE semesterId=? AND mssv=? AND week BETWEEN ? AND ? ORDER BY day,period`,
      id,
      mssv,
      first,
      last,
    ).filter((row) => within(row.fromWeek, row.day, bounds));
  }

  function context(id, week, open) {
    const bounds = range(id);
    const currentWeek = mondayOf(vietnamDate(clock()));
    const firstWeek = bounds ? mondayOf(bounds.startDate) : null;
    const lastWeek = bounds ? mondayOf(bounds.endDate) : null;
    const syncFirst = firstWeek && currentWeek < firstWeek ? firstWeek : currentWeek;
    const editable = Boolean(open && bounds && week >= firstWeek && week <= lastWeek);
    const canClearRemaining = Boolean(open && bounds && currentWeek <= lastWeek);
    return {
      week,
      currentWeek,
      ...bounds,
      firstWeek,
      lastWeek,
      syncFirst,
      syncStart: bounds && syncFirst < bounds.startDate ? bounds.startDate : syncFirst,
      editable,
      canSync: editable && canClearRemaining && week >= currentWeek,
      canClearRemaining,
    };
  }

  function write(id, mssv, ctx, cells, busy, sync) {
    if (!ctx.editable || (sync && !ctx.canSync)) fail('Phạm vi chỉnh lịch không khả dụng.', 409);
    forWeeks(sync ? ctx.syncFirst : ctx.week, sync ? ctx.lastWeek : ctx.week, (week) => {
      for (const { day, period } of cells) {
        if (!within(week, day, ctx)) continue;
        if (busy) insert(id, mssv, week, day, period);
        else
          run(
            'DELETE FROM semester_busy_cells WHERE semesterId=? AND mssv=? AND week=? AND day=? AND period=?',
            id,
            mssv,
            week,
            day,
            period,
          );
      }
    });
  }

  function clear(id, mssv, ctx, remaining) {
    if (remaining ? !ctx.canClearRemaining : !ctx.editable)
      fail('Phạm vi chỉnh lịch không khả dụng.', 409);
    run(
      `DELETE FROM semester_busy_cells WHERE semesterId=? AND mssv=?
      AND week BETWEEN ? AND ? AND date(week,printf('+%d days',day-1)) BETWEEN ? AND ?`,
      id,
      mssv,
      remaining ? ctx.syncFirst : ctx.week,
      remaining ? ctx.lastWeek : ctx.week,
      ctx.startDate,
      ctx.endDate,
    );
  }

  return { configure, range, spans, context, write, clear };
}
