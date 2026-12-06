export const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

export const PERIODS = Object.freeze(
  [
    ['06:50', '07:40'],
    ['07:40', '08:30'],
    ['08:30', '09:20'],
    ['09:30', '10:20'],
    ['10:20', '11:10'],
    ['11:10', '12:00'],
    ['12:45', '13:35'],
    ['13:35', '14:25'],
    ['14:25', '15:15'],
    ['15:25', '16:15'],
    ['16:15', '17:05'],
    ['17:05', '17:55'],
    ['18:05', '18:55'],
    ['18:55', '19:45'],
    ['19:45', '20:35'],
  ].map(([startsAt, endsAt], index) => Object.freeze({ period: index + 1, startsAt, endsAt })),
);

function millisecondsAfterMidnight(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours * 60 + minutes) * 60 * 1000;
}

const PERIOD_OFFSETS = PERIODS.map(({ startsAt, endsAt }) => [
  millisecondsAfterMidnight(startsAt) - VIETNAM_OFFSET_MS,
  millisecondsAfterMidnight(endsAt) - VIETNAM_OFFSET_MS,
]);
const dateTimestamp = (date) => Date.parse(`${date}T00:00:00.000Z`);
const isoDate = (timestamp) => new Date(timestamp).toISOString().split('T')[0];

// The app's scheduling forms use Vietnam time (UTC+7).
export function vietnamLocalTime(instant) {
  return new Date(Date.parse(instant) + VIETNAM_OFFSET_MS).toISOString().slice(0, 16);
}

export function vietnamDate(instant) {
  return vietnamLocalTime(instant).slice(0, 10);
}

export function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = dateTimestamp(value);
  return Number.isFinite(timestamp) && isoDate(timestamp) === value;
}

export function parseVietnamDateTime(value) {
  const match =
    /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.exec(
      value,
    );
  if (!match || !isCalendarDate(match[1])) return null;
  const timestamp = Date.parse(match[2] ? value : `${value}+07:00`);
  if (!Number.isFinite(timestamp)) return null;
  const instant = new Date(timestamp).toISOString();
  return instant.length === 24 && isCalendarDate(vietnamDate(instant)) ? instant : null;
}

export function mondayOf(date) {
  const midnight = dateTimestamp(date);
  const dayOffset = (new Date(midnight).getUTCDay() + 6) % 7;
  return isoDate(midnight - dayOffset * DAY_MS);
}

export function activityWeeks({ startsAt, endsAt }) {
  const start = parseVietnamDateTime(startsAt ?? '');
  const end = parseVietnamDateTime(endsAt ?? '');
  if (!start || !end || end <= start) return null;
  const lastInstant = new Date(Date.parse(end) - 1).toISOString();
  return {
    firstWeek: mondayOf(vietnamDate(start)),
    lastWeek: mondayOf(vietnamDate(lastInstant)),
    start: Date.parse(start),
    end: Date.parse(end),
  };
}

export function findScheduleConflicts({ firstWeek, lastWeek, start, end }, spans) {
  const first = dateTimestamp(firstWeek);
  const last = dateTimestamp(lastWeek);
  const conflicts = new Map();

  for (const { fromWeek, untilWeek, day, period, state } of spans) {
    const from = dateTimestamp(fromWeek);
    const until =
      state === 'busy' ? from + WEEK_MS : untilWeek ? dateTimestamp(untilWeek) : Infinity;
    const [slotStart, slotEnd] = PERIOD_OFFSETS[period - 1];
    for (let week = Math.max(first, from); week <= last && week < until; week += WEEK_MS) {
      const dateMs = week + (day - 1) * DAY_MS;
      if (start < dateMs + slotEnd && end > dateMs + slotStart) {
        const date = isoDate(dateMs);
        conflicts.set(`${date}:${period}`, { date, period });
      }
    }
  }

  return [...conflicts.values()].sort(
    (first, second) => first.date.localeCompare(second.date) || first.period - second.period,
  );
}
