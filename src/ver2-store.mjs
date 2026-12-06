import { randomInt, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DAY_MS,
  PERIODS,
  activityWeeks,
  findScheduleConflicts,
  isCalendarDate,
  mondayOf,
  parseVietnamDateTime,
  vietnamDate,
} from './activity-time.mjs';
import {
  CATEGORIES,
  CLASSIFICATIONS,
  CRITERIA,
  RULE_SOURCE,
  RULE_VERSION,
  classifyScore,
  normalizeEntry,
  offlinePoints,
} from './regulations.mjs';
import { FACULTIES, facultyFor } from './school.mjs';
import {
  defaultAssessment,
  receivesDirectVisit,
  semesterScore,
  validateAssessment,
} from './semester-scoring.mjs';

import { createWeeklySchedule, demoDates, weeklySchema } from './weekly-schedule.mjs';

const APPLICATION_ID = 0x54445232;
const CATEGORY_THRESHOLD = 15;
const PAGE_SIZE = 20;
const SCHEDULE_TEXT = {
  unknown: 'Chưa có giờ tổ chức để đối chiếu',
  clear: 'Không trùng lịch bận',
  conflict: 'Trùng lịch bận',
};
const CATEGORY_IDS = ['academic', 'community', 'movement'];
const MAX_POINTS = 100;
const CRITERIA_TRACKED = CRITERIA.filter(
  ({ categoryId, unit, points }) =>
    CATEGORY_IDS.includes(categoryId) && unit === 'occurrence' && Number.isFinite(points),
);
const CRITERIA_BY_ID = new Map(CRITERIA_TRACKED.map((criterion) => [criterion.id, criterion]));
const RETIRED_ACTIVITY_CRITERIA = new Set([
  'academic_publication_wos_scopus',
  'academic_publication_recognized',
]);
const ACTIVITY_CRITERIA = CRITERIA_TRACKED.filter(({ id }) => !RETIRED_ACTIVITY_CRITERIA.has(id));
const MANUAL_CRITERIA = CRITERIA.filter(
  ({ id }) =>
    !ACTIVITY_CRITERIA.some((row) => row.id === id) &&
    !['academic_gpa', 'compliance_clean', 'pioneer_offline_participation'].includes(id),
);
const REMINDER_SCHEDULE_DEFAULTS = { weekday: 7, time: '20:00' };
const REMINDER_SCHEDULE_COLUMNS = {
  weekday: `INTEGER NOT NULL DEFAULT ${REMINDER_SCHEDULE_DEFAULTS.weekday} CHECK(weekday BETWEEN 1 AND 7)`,
  time: `TEXT NOT NULL DEFAULT '${REMINDER_SCHEDULE_DEFAULTS.time}' CHECK(time GLOB '[0-2][0-9]:[0-5][0-9]' AND time<'24:00')`,
};
const GROUPS = ['Kém', 'Yếu', 'Trung bình', 'Khá', 'Tốt', 'Xuất sắc'];
const ALL_GROUPS = [...GROUPS, 'Không đánh giá'];

function fail(message, status = 400, details) {
  const error = Object.assign(new Error(message), { status });
  if (details) error.details = details;
  throw error;
}

function cellText(value) {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

export function normalizeMssv(value) {
  return cellText(value).toLowerCase();
}

function normalizedSearch(value) {
  return cellText(value)
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd');
}

function catalogFaculty(value) {
  const name = cellText(value).normalize('NFC');
  return facultyFor(name) || FACULTIES.find((faculty) => faculty.name.slice(5) === name);
}

function publicStudent(row) {
  const { mssv, name, facultyId } = row;
  return { studentId: mssv, mssv, name, facultyId, faculty: facultyFor(facultyId).name };
}

function checkGroup(value) {
  const group = cellText(value);
  if (group && !ALL_GROUPS.includes(group)) fail('Nhóm điểm không hợp lệ.');
  return group;
}

function registrationTime(value) {
  const instant = parseVietnamDateTime(cellText(value));
  if (!instant) fail('Thời gian đăng ký không hợp lệ.');
  return instant;
}

function organizationTimes(input) {
  const startsAt = parseVietnamDateTime(cellText(input.startsAt));
  const endsAt = parseVietnamDateTime(cellText(input.endsAt));
  if (!startsAt || !endsAt) fail('Nhập giờ bắt đầu và giờ kết thúc tổ chức hợp lệ.');
  if (endsAt <= startsAt) fail('Giờ kết thúc tổ chức phải sau giờ bắt đầu tổ chức.');
  return { startsAt, endsAt };
}

function facebookLink(value) {
  let url;
  try {
    url = new URL(cellText(value));
  } catch {
    fail('Nhập đường dẫn Facebook hợp lệ.');
  }
  const facebookHost =
    url.hostname === 'facebook.com' ||
    url.hostname.endsWith('.facebook.com') ||
    ['fb.watch', 'fb.me'].includes(url.hostname);
  if (!facebookHost || url.protocol !== 'https:' || url.username || url.password || url.port)
    fail('Đường dẫn phải dùng HTTPS và thuộc Facebook.');
  return url.href;
}

function activityStatus(row, instant) {
  if (instant < row.registrationOpensAt) return 'upcoming';
  return instant < row.registrationClosesAt ? 'open' : 'closed';
}

const guidanceCategories = CATEGORIES.filter((row) =>
  [...CATEGORY_IDS, 'pioneer'].includes(row.id),
);
const fullName = (id) => guidanceCategories.find((row) => row.id === id).name;
const scoreNames = { academic: 'Học thuật', movement: 'Phong trào', community: 'Tình nguyện' };
const pioneerLimitNote = (score) =>
  score.pioneerEligible && score.directVisits >= 15 && score.categories.pioneer < 20
    ? 'Bạn đã đạt tối đa 12 điểm từ tiêu chí số lượt trực tiếp.'
    : '';

function activityGuidance(row, score) {
  if (score.total === null || !score.activityEligible || !CATEGORY_IDS.includes(row.categoryId))
    return null;
  const id = row.categoryId;
  const points = score.categories[id];
  const rate = row.title + ' – ' + row.points + ' điểm ' + scoreNames[id];
  if (points < 20) {
    const gain = Math.min(20 - points, row.points);
    return {
      group: id,
      groupName: fullName(id),
      rate,
      explanation:
        gain < row.points
          ? `Bạn đang có ${points}/20, hoạt động này có thể giúp tăng thêm ${gain} điểm ${scoreNames[id]}.`
          : '',
    };
  }
  if (
    !score.pioneerEligible ||
    score.categories.pioneer >= 20 ||
    score.directVisits >= 15 ||
    !receivesDirectVisit({ ...row, participation: true })
  )
    return null;
  const visits = score.directVisits;
  const next = offlinePoints(visits + 1);
  return {
    group: 'pioneer',
    groupName: fullName('pioneer'),
    rate,
    explanation:
      `${scoreNames[id]} đã đủ 20/20. Bạn đang có ${visits} lượt trực tiếp. ` +
      (next > score.directPoints
        ? `Nếu được ghi nhận tham gia, bạn đạt mốc ${visits + 1} lượt và được ${next} điểm từ tiêu chí này.`
        : `Nếu được ghi nhận tham gia, bạn có ${visits + 1} lượt. Mốc tiếp theo là ${[7, 11, 15].find((n) => n > visits + 1)} lượt.`),
  };
}

function viewActivity(row, instant, studentView) {
  const {
    activityID,
    key,
    title,
    criterionId,
    categoryId,
    points,
    registrationOpensAt,
    registrationClosesAt,
    facebookUrl,
  } = row;
  const startsAt = parseVietnamDateTime(cellText(row.startsAt));
  const endsAt = parseVietnamDateTime(cellText(row.endsAt));
  const status = activityStatus(row, instant);
  const nextRegistration =
    status === 'upcoming' ? registrationOpensAt : status === 'open' ? registrationClosesAt : null;
  const fields = {
    title,
    criterionId,
    categoryId,
    points,
    registrationOpensAt,
    registrationClosesAt,
    startsAt,
    endsAt,
    facebookUrl,
    status,
    facultyIds: JSON.parse(row.facultyIds),
    criterionName: CRITERIA_BY_ID.get(criterionId)?.name ?? criterionId,
  };
  if (!studentView) {
    const finished = endsAt && endsAt <= instant;
    const nextTransitionAt =
      endsAt && !finished && (!nextRegistration || endsAt < nextRegistration)
        ? endsAt
        : nextRegistration;
    return { activityID, ...fields, lifecycle: finished ? 'awaiting' : 'active', nextTransitionAt };
  }
  const { official, facultyId, schedule } = studentView;
  const { scheduleStatus, conflicts } = schedule(row);
  const guidance =
    status === 'open' &&
    !row.official &&
    scheduleStatus === 'clear' &&
    fields.facultyIds.includes(facultyId)
      ? activityGuidance(row, official)
      : null;
  return {
    key,
    ...fields,
    nextTransitionAt: nextRegistration,
    bookmarked: Boolean(row.bookmarked),
    guidance,
    recommended: Boolean(guidance),
    scheduleStatus,
    scheduleText: SCHEDULE_TEXT[scheduleStatus],
    conflicts,
  };
}

function scheduleWeek(value, instant) {
  const week = cellText(value);
  const date = week || vietnamDate(instant);
  if (!isCalendarDate(date)) fail('Tuần phải là ngày Thứ Hai hợp lệ.');
  const monday = mondayOf(date);
  if (week && date !== monday) fail('Tuần phải bắt đầu vào Thứ Hai.');
  return monday;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS semesters (
    id TEXT PRIMARY KEY, active INTEGER UNIQUE CHECK(active=1), name TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','review','closed'))
  );
  CREATE TABLE IF NOT EXISTS semester_events (
    id INTEGER PRIMARY KEY, semesterId TEXT NOT NULL REFERENCES semesters(id),
    state TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS semester_snapshots (
    id INTEGER PRIMARY KEY, semesterId TEXT NOT NULL REFERENCES semesters(id),
    at TEXT NOT NULL, payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS assessments (
    mssv TEXT NOT NULL REFERENCES students(mssv), semesterId TEXT NOT NULL REFERENCES semesters(id),
    payload TEXT NOT NULL, PRIMARY KEY(mssv,semesterId)
  );
  CREATE TABLE IF NOT EXISTS manual_entries (
    id INTEGER PRIMARY KEY, mssv TEXT NOT NULL REFERENCES students(mssv),
    semesterId TEXT NOT NULL REFERENCES semesters(id), criterionId TEXT NOT NULL,
    categoryId TEXT NOT NULL, points REAL NOT NULL, quantity REAL NOT NULL,
    approvalReference TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL,
    identity TEXT NOT NULL, UNIQUE(mssv,semesterId,identity)
  );
  CREATE TABLE IF NOT EXISTS rules (
    id INTEGER PRIMARY KEY CHECK(id=1), riskThreshold REAL NOT NULL CHECK(riskThreshold BETWEEN 0 AND 100)
  );
  CREATE TABLE IF NOT EXISTS students (
    mssv TEXT PRIMARY KEY, name TEXT NOT NULL, facultyId TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS semester_roster (
    semesterId TEXT NOT NULL REFERENCES semesters(id), mssv TEXT NOT NULL REFERENCES students(mssv),
    name TEXT NOT NULL, facultyId TEXT NOT NULL, PRIMARY KEY(semesterId,mssv)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS roster_initialized (
    semesterId TEXT PRIMARY KEY REFERENCES semesters(id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS activities (
    key TEXT PRIMARY KEY, activityID TEXT NOT NULL UNIQUE,
    semesterId TEXT NOT NULL REFERENCES semesters(id), title TEXT NOT NULL,
    criterionId TEXT NOT NULL, categoryId TEXT NOT NULL, points REAL NOT NULL,
    registrationOpensAt TEXT NOT NULL, registrationClosesAt TEXT NOT NULL, facebookUrl TEXT NOT NULL,
    startsAt TEXT, endsAt TEXT
  ) STRICT;
  CREATE INDEX IF NOT EXISTS activities_semester_times ON activities(semesterId, registrationClosesAt, registrationOpensAt);
  CREATE TABLE IF NOT EXISTS activity_faculties (
    activityKey TEXT NOT NULL REFERENCES activities(key), facultyId TEXT NOT NULL,
    PRIMARY KEY(activityKey, facultyId)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS activities_by_faculty ON activity_faculties(facultyId, activityKey);
  CREATE TABLE IF NOT EXISTS awards (
    mssv TEXT NOT NULL REFERENCES students(mssv), activityKey TEXT NOT NULL REFERENCES activities(key),
    recordedAt TEXT NOT NULL, PRIMARY KEY(mssv, activityKey)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS notes (
    mssv TEXT NOT NULL REFERENCES students(mssv), activityKey TEXT NOT NULL REFERENCES activities(key),
    PRIMARY KEY(mssv, activityKey)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS schedule_busy (
    mssv TEXT NOT NULL REFERENCES students(mssv), week TEXT NOT NULL,
    day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 7), period INTEGER NOT NULL CHECK(period BETWEEN 1 AND 15),
    PRIMARY KEY(mssv, week, day, period)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS schedule_lock_changes (
    mssv TEXT NOT NULL REFERENCES students(mssv), day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 7),
    period INTEGER NOT NULL CHECK(period BETWEEN 1 AND 15), week TEXT NOT NULL,
    locked INTEGER NOT NULL CHECK(locked IN (0, 1)), PRIMARY KEY(mssv, day, period, week)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS reminders (
    mssv TEXT PRIMARY KEY REFERENCES students(mssv), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
    connection TEXT NOT NULL CHECK(connection IN ('disconnected','connected','reconnect')),
    kind TEXT CHECK(kind IN ('mock','gmail')), sub TEXT, email TEXT, credential TEXT,
    weekday ${REMINDER_SCHEDULE_COLUMNS.weekday}, time ${REMINDER_SCHEDULE_COLUMNS.time}
  ) STRICT;
  CREATE TABLE IF NOT EXISTS reminder_occurrences (
    mssv TEXT NOT NULL REFERENCES students(mssv), week TEXT NOT NULL,
    weekday INTEGER NOT NULL, time TEXT NOT NULL,
    PRIMARY KEY(mssv, week, weekday, time)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS app_metadata (key TEXT PRIMARY KEY) STRICT;
`;

const ACTIVITY_FIELDS = `a.*,
  (SELECT json_group_array(facultyId ORDER BY facultyId) FROM activity_faculties WHERE activityKey=a.key) AS facultyIds`;
const ACTIVITY_SELECT = `SELECT ${ACTIVITY_FIELDS} FROM activities a`;

function displaySemesterName(name) {
  return name.replace(
    /[^\S\r\n]*(?:\u00b7|&middot;|&#0*183;|&#x0*b7;|\\u00b7)[^\S\r\n]*/gi,
    ' __ ',
  );
}

function displaySemester(period) {
  return { ...period, name: displaySemesterName(period.name) };
}

export function createVer2Store({
  dbPath = 'data/tdtu-drl-ver2.sqlite',
  now = () => new Date(),
  demoEnabled = false,
  semesterId = '2026-2027-HK1',
  semesterName = 'Học kỳ 1 __ Năm học 2026–2027',
} = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const clock = () => new Date(now()).toISOString();
  let transactionActive = false;

  function transaction(work) {
    if (transactionActive) return work();
    db.exec('BEGIN IMMEDIATE');
    transactionActive = true;
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    } finally {
      transactionActive = false;
    }
  }

  const weekly = createWeeklySchedule({ one, all, run, fail, clock });

  try {
    db.exec('PRAGMA busy_timeout=5000');
    db.exec('PRAGMA foreign_keys=OFF');
    transaction(() => {
      const { application_id: appId } = one('PRAGMA application_id');
      if (
        appId !== APPLICATION_ID &&
        (appId ||
          one(
            "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' LIMIT 1",
          ))
      )
        throw new Error('DB_PATH phải trỏ đến SQLite riêng của TDTU ĐRL ver2.');
      db.exec(`PRAGMA application_id=${APPLICATION_ID}`);
      const columns = all('PRAGMA table_info(semesters)');
      if (columns.length && !columns.some((column) => column.name === 'state'))
        db.exec(`
          CREATE TABLE semester_upgrade (
            id TEXT PRIMARY KEY, active INTEGER UNIQUE CHECK(active=1), name TEXT NOT NULL,
            state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','review','closed'))
          );
          INSERT INTO semester_upgrade(id,active,name) SELECT id,active,name FROM semesters;
          DROP TABLE semesters;
          ALTER TABLE semester_upgrade RENAME TO semesters;
        `);
      db.exec(SCHEMA);
      db.exec(weeklySchema);
      if (!one("SELECT 1 FROM app_metadata WHERE key='weekly-schedule-v1'")) {
        const active = one('SELECT id FROM semesters WHERE active=1');
        if (active) run('INSERT INTO app_metadata VALUES(?)', 'weekly-legacy:' + active.id);
        run("INSERT INTO app_metadata VALUES('weekly-schedule-v1')");
      }
      if (one("SELECT sql FROM sqlite_schema WHERE name='rules'").sql.includes('BETWEEN 0 AND 60'))
        db.exec(`ALTER TABLE rules RENAME TO old_rules;
          CREATE TABLE rules (id INTEGER PRIMARY KEY CHECK(id=1),riskThreshold REAL NOT NULL CHECK(riskThreshold BETWEEN 0 AND 100));
          INSERT INTO rules SELECT * FROM old_rules;
          DROP TABLE old_rules;`);
      const requestedMode = demoEnabled ? 'storage-mode-demo' : 'storage-mode-real';
      const mode = one(
        "SELECT key FROM app_metadata WHERE key IN ('storage-mode-demo','storage-mode-real')",
      );
      const seeded = one("SELECT 1 FROM app_metadata WHERE key='demo-roster-seeded'");
      const inheritedMode = seeded ? 'storage-mode-demo' : 'storage-mode-real';
      const existingMode = mode?.key ?? (appId === APPLICATION_ID ? inheritedMode : requestedMode);
      if (existingMode !== requestedMode || (!demoEnabled && seeded))
        throw new Error(
          'Đặt DATA_DIR riêng cho chế độ demo và chế độ dữ liệu thật của TDTU ĐRL ver2.',
        );
      for (const [table, definitions] of [
        ['activities', { startsAt: 'TEXT', endsAt: 'TEXT' }],
        ['reminders', REMINDER_SCHEDULE_COLUMNS],
      ]) {
        const existingColumns = new Set(all(`PRAGMA table_info(${table})`).map(({ name }) => name));
        for (const [column, definition] of Object.entries(definitions)) {
          if (!existingColumns.has(column))
            db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        }
      }
      if (one("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='reminder_claims'")) {
        // Legacy claims did not store a slot. Preserve them against the saved schedule.
        db.exec(`
          INSERT OR IGNORE INTO reminder_occurrences(mssv,week,weekday,time)
          SELECT c.mssv,c.week,r.weekday,r.time
          FROM reminder_claims c JOIN reminders r ON r.mssv=c.mssv;
          DROP TABLE reminder_claims;
        `);
      }
      run('INSERT OR IGNORE INTO app_metadata(key) VALUES(?)', requestedMode);
      const periodColumns = all('PRAGMA table_info(semesters)').map((column) => column.name);
      if (!periodColumns.includes('started')) {
        db.exec(`ALTER TABLE semesters ADD COLUMN started INTEGER NOT NULL DEFAULT 0 CHECK(started IN (0,1));
          UPDATE semesters SET started=1 WHERE active=1 OR state<>'open'
            OR EXISTS (SELECT 1 FROM semester_events WHERE semesterId=semesters.id)
            OR EXISTS (SELECT 1 FROM activities WHERE semesterId=semesters.id)
            OR EXISTS (SELECT 1 FROM assessments WHERE semesterId=semesters.id)
            OR EXISTS (SELECT 1 FROM manual_entries WHERE semesterId=semesters.id);`);
      }
      if (
        !all('PRAGMA table_info(schedule_lock_changes)').some((column) => column.name === 'cleared')
      )
        db.exec(
          'ALTER TABLE schedule_lock_changes ADD COLUMN cleared INTEGER NOT NULL DEFAULT 0 CHECK(cleared IN (0,1))',
        );
      run(
        'INSERT INTO semesters(active,id,name,started) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM semesters)',
        demoEnabled ? 1 : null,
        semesterId,
        displaySemesterName(semesterName),
        Number(demoEnabled),
      );
      run('INSERT OR IGNORE INTO rules(id,riskThreshold) VALUES(1,50)');
      if (!one("SELECT 1 FROM app_metadata WHERE key='semester-roster-migrated'")) {
        db.exec(`INSERT INTO semester_roster SELECT p.id,s.mssv,s.name,s.facultyId FROM semesters p CROSS JOIN students s;
          INSERT INTO roster_initialized SELECT id FROM semesters;
          INSERT INTO app_metadata VALUES('semester-roster-migrated');`);
      }
      if (demoEnabled) {
        const active = one('SELECT id FROM semesters WHERE active=1');
        if (active && !weekly.range(active.id)) weekly.configure(active.id, demoDates(clock()));
      }
      if (all('PRAGMA foreign_key_check').length) fail('SQLite có liên kết dữ liệu không hợp lệ.');
    });
    db.exec('PRAGMA foreign_keys=ON');
    db.exec('PRAGMA journal_mode=WAL');
  } catch (error) {
    db.close();
    throw error;
  }

  const selectedSemester = () =>
    one('SELECT * FROM semesters ORDER BY COALESCE(active,0) DESC,started DESC,id LIMIT 1');
  let semester = selectedSemester();
  const systemOpen = () =>
    Boolean(semester.active && semester.started && semester.state === 'open');
  function requireStudentOpen() {
    semester = selectedSemester();
    if (!systemOpen()) fail('Học kỳ hiện ở chế độ chỉ đọc.', 409);
  }
  function writableSemester(expectedId) {
    semester = selectedSemester();
    if (expectedId !== undefined && expectedId !== semester.id)
      fail('Học kỳ đã thay đổi. Hãy tải lại trang.', 409);
    if (semester.state === 'closed' || !semester.started)
      fail('Học kỳ chưa được xử lý hoặc đã chốt kết quả.', 409);
  }

  function semesterList() {
    return {
      semester: displaySemester(semester),
      systemOpen: systemOpen(),
      periods: all(
        'SELECT p.*,r.startDate,r.endDate FROM semesters p LEFT JOIN semester_schedule_ranges r ON r.semesterId=p.id ORDER BY p.id DESC',
      ).map(displaySemester),
      history: all('SELECT * FROM semester_events ORDER BY id DESC'),
    };
  }

  function manageSemester(input, actor) {
    const id = cellText(input.id);
    transaction(() => {
      semester = selectedSemester();
      if (input.action === 'create') {
        const name = cellText(input.name);
        if (!/^[\w-]{1,60}$/.test(id) || !name || name.length > 150)
          fail('Mã hoặc tên kỳ không hợp lệ.');
        if (one('SELECT 1 FROM semesters WHERE id=?', id)) fail('Mã học kỳ đã tồn tại.', 409);
        run('INSERT INTO semesters(id,name) VALUES(?,?)', id, name);
        return;
      }
      const period = one('SELECT * FROM semesters WHERE id=?', id);
      if (!period) fail('Học kỳ không tồn tại.', 404);
      if (input.action === 'schedule-dates') {
        if (period.state === 'closed') fail('Không đổi phạm vi của kỳ đã chốt.', 409);
        weekly.configure(id, {
          startDate: cellText(input.startDate),
          endDate: cellText(input.endDate),
        });
        return;
      }
      if (input.action === 'activate') {
        if (systemOpen() || period.state !== 'open' || period.started)
          fail('Chỉ bắt đầu kỳ mới khi hệ thống chưa có học kỳ đang sinh hoạt.', 409);
        if (semester.id !== id) {
          run(
            `INSERT OR IGNORE INTO semester_roster
            SELECT ?,mssv,name,facultyId FROM semester_roster WHERE semesterId=?`,
            id,
            semester.id,
          );
        }
        run('INSERT OR IGNORE INTO roster_initialized VALUES(?)', id);
        run('UPDATE semesters SET active=NULL WHERE active=1');
        run('UPDATE semesters SET active=1,started=1 WHERE id=?', id);
        run(
          'INSERT INTO semester_events(semesterId,state,reason,at,actor) VALUES(?,?,?,?,?)',
          id,
          'open',
          'Bắt đầu xử lý',
          clock(),
          actor,
        );
        return;
      }
      const target = period.state === 'closed' && input.action === 'open' ? 'review' : input.action;
      const reason = cellText(input.reason);
      if (!(
        (period.active && period.started && period.state === 'open' && target === 'review') ||
        (period.started && period.state === 'review' && target === 'closed') ||
        (period.state === 'closed' && target === 'review' && reason)
      ))
        fail('Chỉ chuyển Mở → Tổng hợp → Chốt. Mở lại kỳ đã chốt cần lý do.');
      const at = clock();
      if (target === 'closed')
        run(
          'INSERT INTO semester_snapshots(semesterId,at,payload) VALUES(?,?,?)',
          id,
          at,
          JSON.stringify(
            all('SELECT * FROM semester_roster WHERE semesterId=? ORDER BY mssv', id).map((row) =>
              summarize(publicStudent(row), id, unrecordedNotes(row.mssv, id), true),
            ),
          ),
        );
      run('UPDATE semesters SET state=? WHERE id=?', target, id);
      run(
        'INSERT INTO semester_events(semesterId,state,reason,at,actor) VALUES(?,?,?,?,?)',
        id,
        target,
        reason,
        at,
        actor,
      );
    });
    semester = selectedSemester();
    return semesterList();
  }

  function getSettings() {
    const { riskThreshold } = one('SELECT riskThreshold FROM rules WHERE id=1');
    return {
      semester: displaySemester(semester),
      systemOpen: systemOpen(),
      riskThreshold,
      categoryThreshold: CATEGORY_THRESHOLD,
      maxPoints: MAX_POINTS,
    };
  }

  function updateRules({ riskThreshold } = {}) {
    if (
      !['string', 'number'].includes(typeof riskThreshold) ||
      !cellText(riskThreshold) ||
      !Number.isFinite(Number(riskThreshold)) ||
      Number(riskThreshold) < 0 ||
      Number(riskThreshold) > 100
    )
      fail(`Ngưỡng cảnh báo phải từ 0 đến ${MAX_POINTS} điểm.`);
    run('UPDATE rules SET riskThreshold=? WHERE id=1', Number(riskThreshold));
    return getSettings();
  }

  const getCatalog = () => ({
    categories: CATEGORIES,
    classifications: CLASSIFICATIONS,
    criteria: CRITERIA,
    activityCriteria: ACTIVITY_CRITERIA,
    manualCriteria: MANUAL_CRITERIA,
    faculties: FACULTIES,
    periods: PERIODS,
    ruleSource: RULE_SOURCE,
    ruleVersion: RULE_VERSION,
  });

  function getStudent(mssv) {
    const row = one(
      'SELECT * FROM semester_roster WHERE semesterId=? AND mssv=?',
      semester.id,
      normalizeMssv(mssv),
    );
    return row ? publicStudent(row) : null;
  }

  function requireStudent(mssv) {
    const student = getStudent(mssv);
    if (!student) fail('MSSV chưa có trong danh sách. Vui lòng liên hệ Nhà trường.', 404);
    return student;
  }

  function importStudents(rows, expectedId) {
    writableSemester(expectedId);
    const errors = [];
    const prepared = rows.map((entry, index) => {
      const row = entry.row ?? index + 2;
      const mssv = normalizeMssv(entry.mssv);
      const name = cellText(entry.name).normalize('NFC');
      const faculty = catalogFaculty(entry.faculty);
      const problems = [];
      if (!/^[a-z0-9][a-z0-9._+-]{0,63}$/.test(mssv)) problems.push('MSSV không hợp lệ');
      if (!name) problems.push('Thiếu Họ và Tên');
      if (!faculty) problems.push('Khoa không thuộc danh mục');
      if (problems.length) errors.push({ row, message: problems.join('. ') });
      return { mssv, name, facultyId: faculty?.id };
    });
    if (errors.length) fail('Danh sách Sinh viên có dòng chưa hợp lệ.', 400, errors);

    return transaction(() => {
      const result = { inserted: 0, updated: 0, skipped: 0 };
      for (const { mssv, name, facultyId } of prepared) {
        const existing = getStudent(mssv);
        if (existing?.name === name && existing.facultyId === facultyId) {
          result.skipped++;
          continue;
        }
        run(
          'INSERT OR IGNORE INTO students(mssv,name,facultyId) VALUES(?,?,?)',
          mssv,
          name,
          facultyId,
        );
        run(
          `INSERT INTO semester_roster VALUES(?,?,?,?) ON CONFLICT(semesterId,mssv)
          DO UPDATE SET name=excluded.name,facultyId=excluded.facultyId`,
          semester.id,
          mssv,
          name,
          facultyId,
        );
        result[existing ? 'updated' : 'inserted']++;
      }
      return result;
    });
  }

  function assessmentFor(mssv, id = semester.id) {
    const saved = one('SELECT payload FROM assessments WHERE mssv=? AND semesterId=?', mssv, id);
    return saved ? JSON.parse(saved.payload) : defaultAssessment;
  }

  function scoreEntries(mssv, id) {
    return all(
      `SELECT a.categoryId,a.criterionId,a.points,1 AS participation,a.title,'' AS reference FROM awards p
      JOIN activities a ON a.key=p.activityKey WHERE p.mssv=? AND a.semesterId=?
      UNION ALL SELECT categoryId,criterionId,points,0 AS participation,NULL AS title,approvalReference AS reference FROM manual_entries WHERE mssv=? AND semesterId=?`,
      mssv,
      id,
      mssv,
      id,
    );
  }

  function unrecordedNotes(mssv, id) {
    return all(
      `SELECT a.categoryId,a.points FROM notes n JOIN activities a ON a.key=n.activityKey
      WHERE n.mssv=? AND a.semesterId=? AND NOT EXISTS
      (SELECT 1 FROM awards p WHERE p.mssv=n.mssv AND p.activityKey=n.activityKey)`,
      mssv,
      id,
    );
  }

  function scoreDetails(assessment, entries) {
    const details = {};
    semesterScore(
      assessment,
      entries.map((row) => ({
        ...row,
        title:
          row.title ||
          CRITERIA.find((item) => item.id === row.criterionId)?.name ||
          row.criterionId,
        source: row.participation
          ? 'Tham gia hoạt động'
          : row.criterionId === 'approved_adjustment'
            ? 'Điều 12.11'
            : 'Khoản ngoài hoạt động',
      })),
      [],
      details,
    );
    return details;
  }

  function summarize(student, id, extra = [], includeDetails = false) {
    const assessment = assessmentFor(student.mssv, id);
    const entries = scoreEntries(student.mssv, id);
    return {
      ...student,
      assessment,
      official: semesterScore(assessment, entries),
      projected: semesterScore(assessment, entries, extra),
      ...(includeDetails ? { details: scoreDetails(assessment, entries) } : {}),
    };
  }

  function scoredStudents(period = semester) {
    if (period.state === 'closed') {
      const row = one(
        'SELECT payload FROM semester_snapshots WHERE semesterId=? ORDER BY id DESC LIMIT 1',
        period.id,
      );
      return JSON.parse(row.payload);
    }
    return all('SELECT * FROM semester_roster WHERE semesterId=? ORDER BY mssv', period.id).map(
      (row) => summarize(publicStudent(row), period.id),
    );
  }

  function assessmentPeriod(id) {
    const period = one('SELECT * FROM semesters WHERE id=? AND started=1', id ?? semester.id);
    if (!period) fail('Học kỳ chưa được chọn xử lý.', 404);
    return period;
  }

  function assessmentRoster(id) {
    const period = assessmentPeriod(id);
    return {
      semester: displaySemester(period),
      students: scoredStudents(period).map(({ mssv, name, faculty, official }) => ({
        mssv,
        name,
        faculty,
        official: { total: official.total, classification: official.classification },
      })),
    };
  }

  function getAssessment(mssv, id) {
    const period = assessmentPeriod(id);
    const row = scoredStudents(period).find((row) => row.mssv === normalizeMssv(mssv));
    if (!row) fail('Không tìm thấy sinh viên trong học kỳ.', 404);
    return { ...row, semester: displaySemester(period) };
  }

  function saveAssessment(mssv, input) {
    if (typeof input?.semesterId !== 'string' || !input.semesterId) fail('Chọn học kỳ đánh giá.');
    return transaction(() => {
      const period = assessmentPeriod(input.semesterId);
      if (period.state === 'closed') fail('Học kỳ đã chốt kết quả.', 409);
      const student = getAssessment(mssv, period.id);
      if (
        !['none', 'suspended', 'expelled', student.assessment.discipline].includes(input.discipline)
      )
        fail('Ghi Khiển trách hoặc Cảnh cáo qua mẫu Excel ngoài hoạt động.');
      const profile = validateAssessment(input, student.faculty, fail);
      run(
        `INSERT INTO assessments(mssv,semesterId,payload) VALUES(?,?,?)
        ON CONFLICT(mssv,semesterId) DO UPDATE SET payload=excluded.payload`,
        student.mssv,
        period.id,
        JSON.stringify(profile),
      );
      return getAssessment(mssv, period.id);
    });
  }

  function addManualEntry(input, actor) {
    writableSemester(input.semesterId ?? '');
    const student = requireStudent(input.mssv);
    const criterion = MANUAL_CRITERIA.find((row) => row.id === input.criterionId);
    if (!criterion) fail('Tiêu chí không dành cho nhập khoản ngoài hoạt động.');
    const entry = normalizeEntry(input);
    const reference = entry.approvalReference || cellText(input.reference);
    if (criterion.unit !== 'semester' && !reference)
      fail('Nhập căn cứ hoặc mã tham chiếu của khoản điểm.');
    const identity = JSON.stringify([
      criterion.exclusiveGroup || criterion.id,
      criterion.unit === 'semester' ? '' : normalizedSearch(reference),
      entry.categoryId,
    ]);
    const saved = run(
      `INSERT INTO manual_entries(mssv,semesterId,criterionId,categoryId,points,quantity,
      approvalReference,at,actor,identity) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(mssv,semesterId,identity) DO NOTHING`,
      student.mssv,
      semester.id,
      entry.criterionId,
      entry.categoryId,
      entry.points,
      entry.quantity,
      reference,
      clock(),
      actor,
      identity,
    );
    if (!saved.changes) fail('Khoản điểm đã được ghi trong kỳ.', 409);
    return getAssessment(student.mssv);
  }

  function importManualEntries(rows, kind, expectedId, actor) {
    writableSemester(expectedId);
    const special = kind === 'exception';
    return transaction(() => {
      const errors = [];
      const prepared = new Map();
      for (const input of rows) {
        try {
          const mssv = requireStudent(input.mssv).mssv;
          const reference = cellText(input.reference);
          const criterionId = special ? 'approved_adjustment' : cellText(input.criterionId);
          const categoryId = cellText(input.categoryId);
          if (special && !CATEGORIES.some((item) => item.id === categoryId))
            fail('Mục điểm không hợp lệ.');
          if (
            special &&
            (!cellText(input.points) ||
              !Number.isFinite(Number(input.points)) ||
              Number(input.points) < 0)
          )
            fail('Điểm phải là số không âm.');
          if (
            !special &&
            !MANUAL_CRITERIA.some(
              (item) => item.id === criterionId && ['occurrence', 'semester'].includes(item.unit),
            )
          )
            fail('Tiêu chí không hợp lệ cho mẫu thường.');
          const quantity =
            input.quantity == null || (typeof input.quantity === 'string' && !input.quantity.trim())
              ? 1
              : cellText(input.quantity);
          if (!special && !/^[1-9]\d*$/.test(String(quantity)))
            fail('Số lượng phải là số nguyên dương.');
          const entry = normalizeEntry(
            special
              ? {
                  criterionId,
                  categoryId,
                  points: input.points,
                  approvalReference: reference || 'Điều 12.11',
                }
              : { criterionId, quantity },
          );
          const key = JSON.stringify([mssv, special ? categoryId : criterionId, reference]);
          const previous = prepared.get(key);
          if (
            previous &&
            (previous.points !== entry.points || previous.quantity !== entry.quantity)
          )
            fail('Giá trị xung đột với dòng ' + previous.row + ' cho cùng khóa.');
          const existing = all(
            `SELECT id,points,quantity FROM manual_entries
            WHERE mssv=? AND semesterId=? AND criterionId=? AND categoryId=? AND approvalReference=?`,
            mssv,
            semester.id,
            criterionId,
            entry.categoryId,
            reference,
          );
          if (existing.length > 1) fail('Có nhiều khoản lịch sử cùng khóa. Cần đối chiếu riêng.');
          prepared.set(key, { ...entry, mssv, reference, row: input.row, existing: existing[0] });
        } catch (cause) {
          if (![400, 404].includes(cause.status)) throw cause;
          errors.push({ row: input.row, message: cause.message });
        }
      }
      if (errors.length) fail('Kiểm tra các dòng lỗi trong tệp Excel.', 400, errors);
      const result = { inserted: 0, updated: 0, skipped: rows.length - prepared.size };
      for (const [key, entry] of prepared) {
        if (entry.existing) {
          if (
            entry.points === entry.existing.points &&
            entry.quantity === entry.existing.quantity
          ) {
            result.skipped++;
          } else {
            run(
              'UPDATE manual_entries SET points=?,quantity=?,at=?,actor=? WHERE id=?',
              entry.points,
              entry.quantity,
              clock(),
              actor,
              entry.existing.id,
            );
            result.updated++;
          }
          continue;
        }
        run(
          `INSERT INTO manual_entries(mssv,semesterId,criterionId,categoryId,points,quantity,approvalReference,at,actor,identity)
          VALUES(?,?,?,?,?,?,?,?,?,?)`,
          entry.mssv,
          semester.id,
          entry.criterionId,
          entry.categoryId,
          entry.points,
          entry.quantity,
          entry.reference,
          clock(),
          actor,
          kind + key,
        );
        result.inserted++;
      }
      return result;
    });
  }

  function groupSuggestions(students, detailGroup) {
    const instant = clock();
    const open = all(
      `${ACTIVITY_SELECT} WHERE semesterId=? AND registrationOpensAt<=? AND registrationClosesAt>?`,
      semester.id,
      instant,
      instant,
    );
    return [35, 50, 65, 80]
      .map((target, index) => {
        const group = GROUPS[index];
        if (detailGroup && group !== detailGroup) return null;
        const members = students.filter((row) => row.official.classification === group);
        const entriesByStudent = new Map();
        const types = CATEGORY_IDS.filter((id) =>
          members.some(
            (row) =>
              row.assessment.mode === 'normal' &&
              row.official.categories[id] < row.official.maxima[id],
          ),
        );
        const activities = open
          .filter((row) => types.includes(row.categoryId))
          .map((row) => {
            const faculties = JSON.parse(row.facultyIds);
            const eligible = members.filter(
              (student) =>
                faculties.includes(student.facultyId) &&
                !one('SELECT 1 FROM awards WHERE mssv=? AND activityKey=?', student.mssv, row.key),
            );
            let promoted = 0;
            const forecasts = [];
            for (const student of eligible) {
              if (!entriesByStudent.has(student.mssv))
                entriesByStudent.set(student.mssv, scoreEntries(student.mssv, semester.id));
              const result = semesterScore(student.assessment, entriesByStudent.get(student.mssv), [
                row,
              ]);
              const canAdvance =
                result.total >= target && GROUPS.indexOf(result.classification) > index;
              if (canAdvance) promoted++;
              if (detailGroup) {
                const current = student.official.categories[row.categoryId];
                forecasts.push({
                  mssv: student.mssv,
                  current,
                  max: student.official.maxima[row.categoryId],
                  gain: Math.max(0, result.categories[row.categoryId] - current),
                  canAdvance,
                });
              }
            }
            return {
              title: row.title,
              activityID: row.activityID,
              eligible: eligible.length,
              promoted,
              ...(detailGroup && {
                categoryId: row.categoryId,
                points: row.points,
                facebookUrl: row.facebookUrl,
                forecasts,
              }),
            };
          })
          .filter((row) => row.eligible);
        return {
          group,
          next: GROUPS[index + 1],
          target,
          total: members.length,
          types,
          activities,
          ...(detailGroup && {
            students: members.map(({ mssv, name, faculty, facultyId, official }) => ({
              mssv,
              name,
              faculty,
              facultyId,
              total: official.total,
              classificationLimited:
                GROUPS.indexOf(
                  classifyScore(
                    target,
                    official.discipline === 'warning2' ? 'warning' : official.discipline,
                  ),
                ) <= index,
            })),
          }),
        };
      })
      .filter(Boolean);
  }

  function groupSuggestionDetails({ group, semesterId }) {
    if (!GROUPS.slice(0, 4).includes(group)) fail('Nhóm gợi ý không hợp lệ.');
    const current = selectedSemester();
    if (semesterId !== current.id || current.state === 'closed')
      fail('Học kỳ đã thay đổi hoặc đã chốt. Hãy tải lại Tổng quan.', 409);
    semester = current;
    return groupSuggestions(scoredStudents(), group)[0];
  }

  function overview({ query, faculty, group, page } = {}) {
    const term = normalizedSearch(query);
    const selectedFaculty = cellText(faculty) ? catalogFaculty(faculty) : null;
    if (cellText(faculty) && !selectedFaculty) fail('Khoa không thuộc danh mục.');
    group = checkGroup(group);
    const requestedPage = cellText(page) ? Number(page) : 1;
    if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) fail('Số trang không hợp lệ.');
    const students = scoredStudents();
    const counts = Object.fromEntries(
      ALL_GROUPS.map((key) => [
        key,
        students.filter((row) => row.official.classification === key).length,
      ]),
    );
    const filtered = students.filter(
      (row) =>
        (!term || normalizedSearch(row.name).includes(term) || row.mssv.includes(term)) &&
        (!selectedFaculty || selectedFaculty.id === row.facultyId) &&
        (!group || row.official.classification === group),
    );
    const total = filtered.length;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
    page = Math.min(requestedPage, pageCount);
    return {
      counts,
      semester: displaySemester(semester),
      studentCount: students.length,
      suggestions: semester.state === 'closed' ? [] : groupSuggestions(students),
      students: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      total,
      page,
      pageCount,
      pageSize: PAGE_SIZE,
    };
  }

  function report(group, id) {
    const period = id && id !== semester.id ? assessmentPeriod(id) : semester;
    group = checkGroup(group);
    const students = scoredStudents(period);
    return (group ? [group] : GROUPS).map((key) => ({
      group: key,
      name: key,
      students: students.filter((row) => row.official.classification === key),
    }));
  }

  function validateActivity(input, { startsAt, endsAt }) {
    const title = cellText(input.title);
    if (!title) fail('Nhập tên hoạt động.');
    if (
      !Array.isArray(input.facultyIds) ||
      input.facultyIds.length === 0 ||
      input.facultyIds.length > FACULTIES.length
    )
      fail('Chọn ít nhất một Khoa trong danh mục.');
    const faculties = input.facultyIds.map(catalogFaculty);
    if (faculties.some((faculty) => !faculty)) fail('Khoa được tham gia phải thuộc danh mục.');
    const facultyIds = [...new Set(faculties.map(({ id }) => id))];
    const criterionId = cellText(input.criterionId);
    if (!CRITERIA_BY_ID.has(criterionId) || RETIRED_ACTIVITY_CRITERIA.has(criterionId))
      fail('Chọn tiêu chí có điểm cố định cho một lượt tham gia thuộc ba nội dung theo dõi.');
    const { categoryId, points } = normalizeEntry({ criterionId });
    const registrationOpensAt = registrationTime(input.registrationOpensAt);
    const registrationClosesAt = registrationTime(input.registrationClosesAt);
    if (registrationClosesAt <= registrationOpensAt)
      fail('Thời gian đóng đăng ký phải sau thời gian mở.');
    const facebookUrl = facebookLink(input.facebookUrl);

    return {
      title,
      facultyIds,
      criterionId,
      categoryId,
      points,
      registrationOpensAt,
      registrationClosesAt,
      facebookUrl,
      startsAt,
      endsAt,
    };
  }

  function previewActivity(input) {
    writableSemester(input.semesterId);
    if (!systemOpen()) fail('Chỉ công bố hoạt động ở học kỳ đang sinh hoạt.', 409);
    const row = validateActivity(input, organizationTimes(input));
    return viewActivity({ ...row, facultyIds: JSON.stringify(row.facultyIds) }, clock());
  }

  function insertActivity(input, dates) {
    const row = validateActivity(input, dates);
    const {
      title,
      facultyIds,
      criterionId,
      categoryId,
      points,
      registrationOpensAt,
      registrationClosesAt,
      facebookUrl,
      startsAt,
      endsAt,
    } = row;
    return transaction(() => {
      const key = input.requestId ?? randomUUID();
      if (
        input.requestId !== undefined &&
        (typeof key !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key))
      )
        fail('Mã yêu cầu đăng không hợp lệ.');
      const existing = one(`${ACTIVITY_SELECT} WHERE key=?`, key);
      if (existing) {
        if (existing.semesterId !== semester.id)
          fail('Mã yêu cầu đã được dùng ở học kỳ khác.', 409);
        return viewActivity(existing, clock());
      }
      let activityID;
      do activityID = String(randomInt(10000000, 100000000));
      while (one('SELECT 1 FROM activities WHERE activityID=?', activityID));
      run(
        `INSERT INTO activities(key,activityID,semesterId,title,criterionId,categoryId,points,
          registrationOpensAt,registrationClosesAt,facebookUrl,startsAt,endsAt)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        key,
        activityID,
        semester.id,
        title,
        criterionId,
        categoryId,
        points,
        registrationOpensAt,
        registrationClosesAt,
        facebookUrl,
        startsAt,
        endsAt,
      );
      const registerFaculty = db.prepare(
        'INSERT INTO activity_faculties(activityKey,facultyId) VALUES(?,?)',
      );
      for (const facultyId of facultyIds) registerFaculty.run(key, facultyId);
      return viewActivity(
        {
          key,
          activityID,
          title,
          criterionId,
          categoryId,
          points,
          registrationOpensAt,
          registrationClosesAt,
          startsAt,
          endsAt,
          facebookUrl,
          facultyIds: JSON.stringify(facultyIds),
        },
        clock(),
      );
    });
  }

  function createActivity(input) {
    writableSemester(input.semesterId);
    if (!systemOpen()) fail('Chỉ công bố hoạt động ở học kỳ đang sinh hoạt.', 409);
    return insertActivity(input, organizationTimes(input));
  }

  function setActivityTime(activityID, input) {
    writableSemester(input.semesterId);
    const { startsAt, endsAt } = organizationTimes(input);
    return transaction(() => {
      const { changes } = run(
        'UPDATE activities SET startsAt=?,endsAt=? WHERE activityID=? AND semesterId=?',
        startsAt,
        endsAt,
        activityID,
        semester.id,
      );
      if (!changes) fail('Hoạt động không tồn tại trong học kỳ.', 404);
      const row = one(
        `${ACTIVITY_SELECT} WHERE activityID=? AND semesterId=?`,
        activityID,
        semester.id,
      );
      return viewActivity(row, clock());
    });
  }

  function activities() {
    const instant = clock();
    const rows = all(
      `${ACTIVITY_SELECT} WHERE semesterId=? ORDER BY registrationClosesAt,activityID`,
      semester.id,
    ).map((row) => viewActivity(row, instant));
    return {
      active: rows.filter((row) => row.lifecycle === 'active'),
      awaiting: rows
        .filter((row) => row.lifecycle === 'awaiting')
        .sort((first, second) => second.endsAt.localeCompare(first.endsAt)),
    };
  }

  function importResults(rows, activityID, expectedId) {
    writableSemester(expectedId);
    return transaction(() => {
      const timestamp = clock();
      const errors = [];
      const students = new Map();
      const activitiesById = new Map();
      const prepared = rows.map((entry, index) => {
        const row = entry.row ?? index + 2;
        const mssv = normalizeMssv(entry.mssv);
        const code = cellText(activityID ?? entry.activityID);
        if (!students.has(mssv)) students.set(mssv, getStudent(mssv));
        if (!activitiesById.has(code)) {
          const activity = one(
            `${ACTIVITY_SELECT} WHERE activityID=? AND semesterId=?`,
            code,
            semester.id,
          );
          activitiesById.set(
            code,
            activity
              ? {
                  ...activity,
                  endsAt: parseVietnamDateTime(cellText(activity.endsAt)),
                  facultyIds: JSON.parse(activity.facultyIds),
                }
              : null,
          );
        }
        const student = students.get(mssv);
        const activity = activitiesById.get(code);
        const problems = [];
        if (!student) problems.push(mssv ? `MSSV ${mssv} chưa có trong danh sách` : 'Thiếu MSSV');
        if (!activity)
          problems.push(
            code ? `activityID ${code} không tồn tại trong học kỳ` : 'Thiếu activityID',
          );
        else if (!activity.endsAt || activity.endsAt > timestamp) {
          const reason = activity.endsAt ? 'chưa kết thúc' : 'chưa có giờ kết thúc';
          problems.push(`Hoạt động ${activity.title} (activityID ${code}) ${reason}`);
        }
        if (student && activity && !activity.facultyIds.includes(student.facultyId))
          problems.push(`${student.faculty} không thuộc phạm vi tham gia hoạt động`);
        if (problems.length) errors.push({ row, message: problems.join('. ') });
        return { mssv, key: activity?.key };
      });
      if (errors.length) fail('Danh sách tham gia có dòng chưa hợp lệ.', 400, errors);

      const insert = db.prepare(
        'INSERT INTO awards(mssv,activityKey,recordedAt) VALUES(?,?,?) ON CONFLICT(mssv,activityKey) DO NOTHING',
      );
      let inserted = 0;
      for (const { mssv, key } of prepared)
        inserted += Number(insert.run(mssv, key, timestamp).changes);
      return { inserted, skipped: prepared.length - inserted };
    });
  }

  function scoreFor(mssv) {
    return semesterScore(assessmentFor(mssv), scoreEntries(mssv, semester.id));
  }

  function opportunities(student, instant) {
    return all(
      `SELECT ${ACTIVITY_FIELDS},EXISTS(SELECT 1 FROM notes n WHERE n.mssv=? AND n.activityKey=a.key) AS bookmarked, EXISTS(SELECT 1 FROM awards p WHERE p.mssv=? AND p.activityKey=a.key) AS official
      FROM activities a
      WHERE semesterId=? AND EXISTS (SELECT 1 FROM activity_faculties WHERE activityKey=a.key AND facultyId=?)
      AND registrationClosesAt>? ORDER BY registrationClosesAt,title,activityID
    `,
      student.mssv,
      student.mssv,
      semester.id,
      student.facultyId,
      instant,
    );
  }

  function activityViewForStudent(student, rows, id = semester.id) {
    const official = semesterScore(assessmentFor(student.mssv, id), scoreEntries(student.mssv, id));
    const weeksByActivity = new Map();
    let firstWeek, lastWeek;
    for (const activity of rows) {
      const weeks = activityWeeks(activity);
      if (!weeks) continue;
      weeksByActivity.set(activity.key, weeks);
      if (!firstWeek || weeks.firstWeek < firstWeek) firstWeek = weeks.firstWeek;
      if (!lastWeek || weeks.lastWeek > lastWeek) lastWeek = weeks.lastWeek;
    }
    const spans = firstWeek ? weekly.spans(id, student.mssv, firstWeek, lastWeek) : [];

    return {
      official,
      facultyId: student.facultyId,
      schedule(activity) {
        const weeks = weeksByActivity.get(activity.key);
        if (!weeks) return { scheduleStatus: 'unknown', conflicts: [] };
        const conflicts = findScheduleConflicts(weeks, spans);
        return { scheduleStatus: conflicts.length ? 'conflict' : 'clear', conflicts };
      },
    };
  }

  function historyNotes(mssv, id) {
    return all(
      `SELECT ${ACTIVITY_FIELDS},1 AS bookmarked,
      EXISTS(SELECT 1 FROM awards p WHERE p.mssv=n.mssv AND p.activityKey=a.key) AS official
      FROM activities a JOIN notes n ON n.activityKey=a.key
      WHERE n.mssv=? AND a.semesterId=? ORDER BY a.registrationClosesAt DESC,a.title
    `,
      mssv,
      id,
    );
  }

  function studentOverview(mssv, semesterId) {
    let student = requireStudent(mssv);
    const period = semesterId ? one('SELECT * FROM semesters WHERE id=?', semesterId) : semester;
    if (!period || !period.started || (period.id !== semester.id && period.state === 'open'))
      fail('Học kỳ không khả dụng.', 404);
    const rosterRow = one(
      'SELECT * FROM semester_roster WHERE semesterId=? AND mssv=?',
      period.id,
      student.mssv,
    );
    if (!rosterRow && period.state !== 'closed')
      fail('Sinh viên chưa có kết quả ở học kỳ này.', 404);
    if (rosterRow) student = publicStudent(rosterRow);
    const periods = all(
      "SELECT id,name,state FROM semesters WHERE started=1 AND (active=1 OR state IN ('review','closed')) ORDER BY id DESC",
    ).map(displaySemester);
    if (period.state === 'closed') {
      const snapshot = one(
        'SELECT payload FROM semester_snapshots WHERE semesterId=? ORDER BY id DESC LIMIT 1',
        period.id,
      );
      const result = JSON.parse(snapshot.payload).find((row) => row.mssv === student.mssv);
      if (!result) fail('Sinh viên chưa có kết quả ở học kỳ này.', 404);
      const details =
        result.details || scoreDetails(result.assessment, scoreEntries(student.mssv, period.id));
      for (const [id, detail] of Object.entries(details)) {
        if (detail.official !== result.official.categories[id]) {
          detail.reason += ' Điểm chính thức lấy theo bản đã chốt.';
        }
        detail.official = result.official.categories[id];
        detail.max = result.official.maxima[id];
      }
      return {
        student: publicStudent(result),
        details,
        official: result.official,
        projected: result.projected,
        semester: displaySemester(period),
        periods,
        notes: historyNotes(student.mssv, period.id).map((row) => ({
          key: row.key,
          title: row.title,
          points: row.points,
          categoryId: row.categoryId,
          official: Boolean(row.official),
        })),
        noteOptions: [],
      };
    }
    const instant = clock();
    const noteRows = historyNotes(student.mssv, period.id);
    const options =
      !systemOpen() || period.id !== semester.id
        ? []
        : opportunities(student, instant).filter((row) => activityStatus(row, instant) === 'open');
    const studentView = activityViewForStudent(student, [...noteRows, ...options], period.id);
    const { official } = studentView;
    const notes = noteRows.map((row) => ({
      ...viewActivity(row, instant, studentView),
      official: Boolean(row.official),
    }));
    const { projected, details } = summarize(
      student,
      period.id,
      notes.filter((note) => !note.official),
      true,
    );
    return {
      student,
      details,
      official,
      projected,
      semester: displaySemester(period),
      periods,
      notes,
      noteOptions: options.map((row) => viewActivity(row, instant, studentView)),
    };
  }

  function studentActivities(mssv) {
    const student = requireStudent(mssv);
    if (!systemOpen()) return { activities: [], pioneerNote: '', readOnly: true };
    const instant = clock();
    const rows = opportunities(student, instant);
    const studentView = activityViewForStudent(student, rows);
    const rank = (row) => (row.recommended ? 0 : row.status === 'open' ? 1 : 2);
    const activities = rows
      .map((row) => viewActivity(row, instant, studentView))
      .sort((first, second) => rank(first) - rank(second));
    return { activities, pioneerNote: pioneerLimitNote(studentView.official) };
  }

  function setNote(mssv, activityKey, selected) {
    requireStudentOpen();
    const student = requireStudent(mssv);
    if (typeof selected !== 'boolean') fail('Trạng thái đánh dấu không hợp lệ.');
    const key = cellText(activityKey);
    return transaction(() => {
      if (!selected) {
        run(
          `DELETE FROM notes WHERE mssv=? AND activityKey=? AND EXISTS
          (SELECT 1 FROM activities WHERE key=? AND semesterId=?)`,
          student.mssv,
          key,
          key,
          semester.id,
        );
        return studentOverview(student.mssv);
      }
      const activity = one(
        `SELECT a.registrationOpensAt,a.registrationClosesAt FROM activities a
        JOIN activity_faculties af ON af.activityKey=a.key
        JOIN semester_roster s ON s.facultyId=af.facultyId AND s.semesterId=a.semesterId
        WHERE a.key=? AND a.semesterId=? AND s.mssv=?`,
        key,
        semester.id,
        student.mssv,
      );
      if (!activity) fail('Hoạt động không có trong danh sách dành cho Khoa của bạn.', 404);
      if (activityStatus(activity, clock()) !== 'open')
        fail('Chỉ có thể đánh dấu hoặc bỏ đánh dấu khi hoạt động đang mở đăng ký.');
      if (selected) {
        run(
          'INSERT INTO notes(mssv,activityKey) VALUES(?,?) ON CONFLICT(mssv,activityKey) DO NOTHING',
          student.mssv,
          key,
        );
      }
      return studentOverview(student.mssv);
    });
  }

  function getSchedule(mssv, value) {
    const student = requireStudent(mssv);
    const week = scheduleWeek(value, clock());
    const ctx = weekly.context(semester.id, week, systemOpen());
    const cells = new Map();
    for (const { day, period } of weekly.spans(semester.id, student.mssv, week, week))
      cells.set(day + ':' + period, { day, period, state: 'busy' });
    return { ...ctx, semesterId: semester.id, cells: [...cells.values()] };
  }

  function setSchedule(mssv, { week: value, state, sync = false, cells, semesterId }) {
    if (typeof value !== 'string' || !value) fail('Chọn tuần cần chỉnh lịch.');
    if (
      typeof sync !== 'boolean' ||
      !['free', 'busy'].includes(state) ||
      !Array.isArray(cells) ||
      cells.length > 105 ||
      cells.some(
        (cell) =>
          !cell ||
          !Number.isInteger(cell.day) ||
          cell.day < 1 ||
          cell.day > 7 ||
          !Number.isInteger(cell.period) ||
          cell.period < 1 ||
          cell.period > PERIODS.length,
      )
    )
      fail('Danh sách ô hoặc trạng thái lịch không hợp lệ.');
    return transaction(() => {
      requireStudentOpen();
      if (semesterId !== undefined && semesterId !== semester.id) fail('Học kỳ đã thay đổi.', 409);
      const student = requireStudent(mssv);
      const week = scheduleWeek(value, clock());
      const ctx = weekly.context(semester.id, week, true);
      weekly.write(semester.id, student.mssv, ctx, cells, state === 'busy', sync);
      return getSchedule(student.mssv, week);
    });
  }

  function applyScheduleImage(mssv, input) {
    return setSchedule(mssv, { ...input, state: 'busy' });
  }

  function clearScheduleWeek(mssv, { week: value, remaining = false, semesterId }) {
    if (typeof value !== 'string' || !value || typeof remaining !== 'boolean')
      fail('Chọn phạm vi cần bỏ đánh dấu.');
    return transaction(() => {
      requireStudentOpen();
      if (semesterId !== undefined && semesterId !== semester.id) fail('Học kỳ đã thay đổi.', 409);
      const student = requireStudent(mssv);
      const week = scheduleWeek(value, clock());
      weekly.clear(semester.id, student.mssv, weekly.context(semester.id, week, true), remaining);
      return getSchedule(student.mssv, week);
    });
  }

  const readReminder = (mssv) => {
    const row = one(
      'SELECT enabled,connection,kind,sub,email,credential,weekday,time FROM reminders WHERE mssv=?',
      mssv,
    );
    return row
      ? { ...row, studentId: mssv, enabled: Boolean(row.enabled) }
      : {
          studentId: mssv,
          enabled: false,
          connection: 'disconnected',
          kind: null,
          sub: null,
          email: null,
          credential: null,
          ...REMINDER_SCHEDULE_DEFAULTS,
        };
  };

  function getReminder(mssv) {
    return readReminder(requireStudent(mssv).mssv);
  }

  function saveReminder(mssv, fields, expectedCredential) {
    mssv = requireStudent(mssv).mssv;
    return transaction(() => {
      const existing = readReminder(mssv);
      if (expectedCredential !== undefined && existing.credential !== expectedCredential)
        return null;
      const next = { ...existing, ...fields };
      if (!Number.isInteger(next.weekday) || next.weekday < 1 || next.weekday > 7)
        fail('Chọn ngày nhắc hợp lệ trong tuần.');
      if (typeof next.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(next.time))
        fail('Nhập giờ nhắc theo định dạng HH:mm.');
      run(
        `INSERT INTO reminders(mssv,enabled,connection,kind,sub,email,credential,weekday,time) VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(mssv) DO UPDATE SET enabled=excluded.enabled,connection=excluded.connection,kind=excluded.kind,
          sub=excluded.sub,email=excluded.email,credential=excluded.credential,weekday=excluded.weekday,time=excluded.time
      `,
        mssv,
        Number(next.enabled),
        next.connection,
        next.kind,
        next.sub,
        next.email,
        next.credential,
        next.weekday,
        next.time,
      );
      return readReminder(mssv);
    });
  }

  function listReminderRecipients(instant = clock(), due) {
    if (!systemOpen()) return [];
    const recipients = all(
      `SELECT mssv FROM reminders WHERE enabled=1 AND connection='connected'
      ${
        due
          ? `AND weekday=? AND time<=? AND NOT EXISTS
        (SELECT 1 FROM reminder_occurrences rc WHERE rc.mssv=reminders.mssv AND rc.week=?
          AND rc.weekday=reminders.weekday AND rc.time=reminders.time)`
          : ''
      }`,
      ...(due ? [due.weekday, due.time, due.week] : []),
    );
    if (!recipients.length) return [];
    const timestamp = new Date(instant).toISOString();
    const open = all(
      `${ACTIVITY_SELECT} WHERE semesterId=? AND registrationOpensAt<=? AND registrationClosesAt>? ORDER BY registrationClosesAt,title`,
      semester.id,
      timestamp,
      timestamp,
    ).map((row) => ({ ...row, facultyIds: JSON.parse(row.facultyIds) }));
    return recipients.flatMap(({ mssv }) => {
      const student = getStudent(mssv);
      if (!student) return [];
      const { name, facultyId } = student;
      const official = scoreFor(mssv);
      if (official.total === null) return [];
      const missing = guidanceCategories
        .filter(({ id }) => official.categories[id] < 20)
        .map(({ id, name }) => ({ id, name, points: official.categories[id] }));
      if (!missing.length) return [];
      const activities = open.flatMap((row) => {
        if (
          !row.facultyIds.includes(facultyId) ||
          one('SELECT 1 FROM awards WHERE mssv=? AND activityKey=?', mssv, row.key)
        )
          return [];
        const guidance = activityGuidance(row, official);
        return guidance
          ? [
              {
                ...guidance,
                title: row.title,
                facebookUrl: row.facebookUrl,
                categoryId: row.categoryId,
              },
            ]
          : [];
      });
      return [
        {
          ...readReminder(mssv),
          mssv,
          name,
          missing,
          activities,
          pioneerNote: pioneerLimitNote(official),
        },
      ];
    });
  }

  function claimReminder(mssv, week, expectedCredential, expectedSchedule) {
    mssv = normalizeMssv(mssv);
    week = scheduleWeek(week, clock());
    const checkCredential = expectedCredential === undefined ? '' : 'AND credential IS ?';
    const checkSchedule = expectedSchedule ? 'AND weekday=? AND time=?' : '';
    const args = [
      ...(expectedCredential === undefined ? [] : [expectedCredential]),
      ...(expectedSchedule ? [expectedSchedule.weekday, expectedSchedule.time] : []),
    ];
    const result = run(
      `INSERT INTO reminder_occurrences(mssv,week,weekday,time)
      SELECT mssv,?,weekday,time FROM reminders WHERE mssv=? AND enabled=1 AND connection='connected' ${checkCredential} ${checkSchedule}
      ON CONFLICT(mssv,week,weekday,time) DO NOTHING`,
      week,
      mssv,
      ...args,
    );
    return Boolean(result.changes);
  }

  const store = {
    importManualEntries,
    semesterList,
    manageSemester,
    getAssessment,
    assessmentRoster,
    systemOpen,
    refreshSemester: () => {
      semester = selectedSemester();
    },
    saveAssessment,
    addManualEntry,
    getSettings,
    updateRules,
    getCatalog,
    getStudent,
    importStudents,
    importResults,
    overview,
    groupSuggestionDetails,
    report,
    createActivity,
    previewActivity,
    setActivityTime,
    activities,
    studentOverview,
    studentActivities,
    setNote,
    getSchedule,
    setSchedule,
    applyScheduleImage,
    clearScheduleWeek,
    getReminder,
    saveReminder,
    listReminderRecipients,
    claimReminder,
    close: () => db.close(),
  };

  try {
    if (demoEnabled)
      transaction(() => {
        if (one("SELECT 1 FROM app_metadata WHERE key='demo-roster-seeded'")) return;
        seedDemo(store, clock(), (input) =>
          insertActivity(input, { startsAt: null, endsAt: null }),
        );
        run("INSERT INTO app_metadata(key) VALUES('demo-roster-seeded')");
      });
  } catch (error) {
    db.close();
    throw error;
  }
  return store;
}

function seedDemo(store, instant, createLegacyActivity) {
  const examples = [
    ['3456h003', 'Nguyễn Minh Anh', 'IT'],
    ['523h0080', 'Nguyễn Trần Trọng Phúc', 'IT'],
    ['523h0081', 'Nguyễn Văn B', 'FEEE'],
    ['523h0082', 'Nguyễn Văn C', 'LAW'],
    ['523h0083', 'Nguyễn Văn D', 'FMS'],
  ];
  const firstNames = ['An', 'Bảo', 'Chi', 'Dương', 'Giang', 'Hà', 'Hân', 'Khánh', 'Linh', 'Minh'];
  const surnames = ['Trần Minh', 'Lê Thanh'];
  const remaining = surnames.flatMap((surname, group) =>
    firstNames.map((first, index) => [
      `525h${String(101 + group * 10 + index).padStart(4, '0')}`,
      `${surname} ${first}`,
      FACULTIES[(group * 10 + index) % FACULTIES.length].id,
    ]),
  );
  store.importStudents(
    [...examples, ...remaining].map(([mssv, name, faculty]) => ({ mssv, name, faculty })),
  );

  const date = (offset) => new Date(Date.parse(instant) + offset * DAY_MS).toISOString();
  const make = (title, facultyIds, criterionId, opens, closes, { legacy = false } = {}) => {
    const input = {
      title,
      facultyIds,
      criterionId,
      registrationOpensAt: date(opens),
      registrationClosesAt: date(closes),
      facebookUrl: 'https://www.facebook.com/tonducthanguniversity',
    };
    if (legacy) return createLegacyActivity(input);
    const eventDay = vietnamDate(date(closes + 1));
    return store.createActivity({
      ...input,
      startsAt: `${eventDay}T10:00`,
      endsAt: `${eventDay}T11:00`,
    });
  };
  make('Chủ nhật xanh tại khuôn viên trường', ['IT', 'FMS'], 'community_volunteer', -2, 5);
  make('Tọa đàm nghề nghiệp ngành Công nghệ thông tin', ['IT'], 'academic_seminar', -1, 4, {
    legacy: true,
  });
  make('Giao lưu văn nghệ Sinh viên', ['IT', 'LAW', 'FEEE'], 'movement_cultural_exchange', 2, 8);
  make('Ngày hội thể thao Khoa Luật', ['LAW'], 'movement_competition_local', -1, 6);
  const academic = make(
    'Cuộc thi học thuật cấp Trường',
    ['IT', 'FEEE'],
    'academic_competition_university',
    -12,
    -4,
  );
  const movement = make(
    'Tham quan và tìm hiểu di tích lịch sử',
    FACULTIES.map(({ id }) => id),
    'movement_heritage_education',
    -10,
    -3,
  );
  const community = make('Dọn vệ sinh khu dân cư', ['IT', 'FMS'], 'community_volunteer', -14, -6);
  store.importResults([
    { mssv: '3456h003', activityID: academic.activityID },
    { mssv: '3456h003', activityID: community.activityID },
    { mssv: '523h0081', activityID: academic.activityID },
    { mssv: '523h0082', activityID: movement.activityID },
  ]);
}
