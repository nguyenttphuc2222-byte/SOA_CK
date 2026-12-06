import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { FACULTIES } from '../src/school.mjs';
import { createApp } from '../src/server.mjs';
import { createVer2Store } from '../src/ver2-store.mjs';
import { timetableFixture } from '../scripts/timetable-fixture.mjs';

import { endpoint, pipeFetch, reportProcess } from '../scripts/report-test-helper.mjs';

async function fixture(t, { dbPath = ':memory:', cleanup, withReport = false } = {}) {
  let now = new Date('2026-12-01T03:00:00Z');
  let app;
  t.after(async () => {
    try {
      await app?.close();
    } finally {
      cleanup?.();
    }
  });
  const report = withReport ? await reportProcess(t) : null;
  app = await createApp({
    reportUrl: report?.url,
    reportSocket: report?.socketPath,
    dbPath,
    port: 0,
    config: { demoEnabled: true, reminderMode: 'mock' },
    clock: () => now,
    startReminders: false,
  });
  const address = endpoint();
  app.server.listen(...(address ? [address] : [0, '127.0.0.1']));
  await once(app.server, 'listening');
  const origin = 'http://127.0.0.1:' + app.server.address().port;
  async function request(path, { method = 'GET', data, cookie, status = 200, binary } = {}) {
    const response = await (
      address ? (opts) => pipeFetch(address, path, opts) : (opts) => fetch(origin + path, opts)
    )({
      method,
      headers: {
        ...(cookie && { Cookie: cookie }),
        ...(data && { 'Content-Type': 'application/json' }),
      },
      ...(data && { body: JSON.stringify(data) }),
    });
    const value = binary ? await response.arrayBuffer() : await response.json();
    assert.equal(response.status, status, method + ' ' + path + ': ' + JSON.stringify(value));
    return { value, response };
  }
  async function client(userId) {
    const { response } = await request('/api/auth/demo', { method: 'POST', data: { userId } });
    const cookies = response.headers.getSetCookie();
    const cookie = cookies.at(-1).split(';')[0];
    return async (path, options) => (await request(path, { cookie, ...options })).value;
  }
  const coordinator = await client('demo-coordinator');
  const student = await client('3456h003');
  return {
    app,
    coordinator,
    student,
    request,
    signIn: client,
    report,
    setTime: (value) => {
      now = new Date(value);
    },
  };
}

async function sheetFile(header, rows) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Dữ liệu');
  sheet.addRow(header);
  for (const row of rows) sheet.addRow(row);
  return {
    fileName: 'data.xlsx',
    base64: Buffer.from(await book.xlsx.writeBuffer()).toString('base64'),
  };
}

test('weekly sync uses Vietnam current Monday and stops at the configured semester end', async (t) => {
  const { student, coordinator, setTime, signIn } = await fixture(t);
  setTime('2026-12-02T18:00:00Z');
  const schedule = '/api/student/schedule';
  const semesters = '/api/coordinator/semesters';
  const { semester } = await coordinator(semesters);
  const command = (data) => coordinator(semesters, { method: 'POST', data });
  await command({
    id: semester.id,
    action: 'schedule-dates',
    startDate: '2026-11-16',
    endDate: '2026-12-27',
  });
  const read = (week) => student(schedule + '?week=' + week);
  const put = (week, cells, state = 'busy', sync = false, status = 200) =>
    student(schedule, {
      method: 'PUT',
      status,
      data: { week, cells, state, sync, semesterId: semester.id },
    });
  const past = '2026-11-23',
    current = '2026-11-30',
    next = '2026-12-07',
    view = '2026-12-14',
    end = '2026-12-21';
  const cells = [
    { day: 3, period: 4 },
    { day: 3, period: 5 },
    { day: 3, period: 6 },
    ...[1, 2, 3, 4, 5].map((period) => ({ day: 4, period })),
  ];
  const busy = cells.map((cell) => ({ ...cell, state: 'busy' }));
  await put(past, [cells[0]]);
  assert.equal((await read(past)).canSync, false);
  await put(past, cells, 'busy', true, 409);
  await put(view, cells, 'busy', true);
  for (const week of [current, next, view, end]) {
    const data = await read(week);
    assert.equal(data.currentWeek, current);
    assert.deepEqual(data.cells, busy);
  }
  assert.equal((await read(past)).cells.length, 1);
  assert.deepEqual((await read('2026-12-28')).cells, []);
  await put(next, [cells[1]], 'free');
  assert.equal((await read(next)).cells.length, 7);
  assert.deepEqual((await read(view)).cells, busy);
  await put(next, [cells[1]], 'busy', true);
  assert.deepEqual((await read(next)).cells, busy);
  await put(view, [cells[0], { day: 1, period: 1 }], 'free', true);
  assert.deepEqual((await read(end)).cells, busy.slice(1));
  assert.deepEqual((await (await signIn('523h0082'))(schedule + '?week=' + view)).cells, []);
  const clear = (week, remaining) =>
    student(schedule + '/clear-week', { method: 'POST', data: { week, remaining } });
  await clear(view, false);
  assert.deepEqual((await read(view)).cells, []);
  assert.equal((await read(current)).cells.length, 7);
  await clear(view, true);
  for (const week of [current, next, view, end]) assert.deepEqual((await read(week)).cells, []);
  assert.equal((await read(past)).cells.length, 1);
  await put(view, cells, 'busy', true);
  assert.deepEqual((await read(end)).cells, busy);
  await command({ id: 'next-term', action: 'create', name: 'Kỳ sau' });
  await command({
    id: 'next-term',
    action: 'schedule-dates',
    startDate: '2026-12-28',
    endDate: '2027-01-24',
  });
  await command({ id: semester.id, action: 'review' });
  await put(view, cells, 'busy', false, 409);
  await command({ id: 'next-term', action: 'activate' });
  assert.deepEqual((await read('2026-12-28')).cells, []);
});

test('image preview is read-only and image apply only sets selected cells in its scope', async (t) => {
  const { student, coordinator } = await fixture(t);
  const path = '/api/student/schedule';
  const first = '2026-11-30',
    next = '2026-12-07';
  const input = { week: first, base64: (await timetableFixture()).toString('base64') };
  await coordinator(path + '/image-preview', { method: 'POST', status: 403, data: input });
  const before = await student(path + '?week=' + first);
  const preview = await student(path + '/image-preview', { method: 'POST', data: input });
  assert.equal(preview.cells.length, 5);
  assert.deepEqual(await student(path + '?week=' + first), before);
  const extra = { day: 7, period: 15 };
  await student(path, { method: 'PUT', data: { week: first, state: 'busy', cells: [extra] } });
  const cells = preview.cells.slice(0, -1);
  const apply = (sync) =>
    student(path + '/image-apply', { method: 'PUT', data: { week: first, cells, sync } });
  await apply(false);
  assert.equal((await student(path + '?week=' + first)).cells.length, 5);
  assert.deepEqual((await student(path + '?week=' + next)).cells, []);
  await apply(true);
  assert.deepEqual(
    (await student(path + '?week=' + next)).cells,
    cells.map((cell) => ({ ...cell, state: 'busy' })),
  );
  assert.deepEqual((await student(path + '?week=' + first)).cells.at(-1), {
    ...extra,
    state: 'busy',
  });
});

test('legacy busy and recurring rows are projected once into explicit semester weeks', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'tdtu-weekly-migration-'));
  const dbPath = join(tmp, 'legacy.sqlite');
  const options = { dbPath, now: () => new Date('2026-12-02T18:00:00Z') };
  let store = createVer2Store(options);
  t.after(() => {
    store.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  const id = store.getSettings().semester.id;
  store.manageSemester({ id, action: 'activate' }, 'test');
  store.importStudents([{ mssv: 'migration', name: 'Kiểm thử', faculty: 'IT' }]);
  store.close();
  const db = new DatabaseSync(dbPath);
  db.exec(`DELETE FROM app_metadata WHERE key='weekly-schedule-v1';
    INSERT INTO schedule_busy VALUES('migration','2026-12-07',4,5);
    INSERT INTO schedule_lock_changes(mssv,day,period,week,locked,cleared) VALUES
     ('migration',3,4,'2026-11-16',1,0),('migration',3,4,'2026-12-14',0,0);`);
  db.close();
  store = createVer2Store(options);
  assert.equal(store.getSchedule('migration', '2026-12-07').editable, false);
  store.manageSemester(
    { id, action: 'schedule-dates', startDate: '2026-11-23', endDate: '2026-12-20' },
    'test',
  );
  const read = (week) => store.getSchedule('migration', week).cells;
  assert.deepEqual(read('2026-11-23'), [{ day: 3, period: 4, state: 'busy' }]);
  assert.equal(read('2026-12-07').length, 2);
  assert.deepEqual(read('2026-12-14'), []);
  store.setSchedule('migration', {
    week: '2026-12-07',
    cells: [{ day: 3, period: 4 }],
    state: 'free',
  });
  store.close();
  store = createVer2Store(options);
  assert.deepEqual(read('2026-12-07'), [{ day: 4, period: 5, state: 'busy' }]);
  assert.deepEqual(read('2026-12-21'), []);
});

async function readWorkbook(bytes) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(bytes));
  return book;
}

const rosterHeader = ['MSSV', 'Họ và Tên', 'Khoa'];
const resultHeader = ['MSSV', 'activityID'];
const attendanceHeader = ['MSSV'];

function publish(coordinator, attrs, status = 201) {
  return coordinator('/api/coordinator/activities', {
    method: 'POST',
    status,
    data: {
      title: 'Sinh hoạt thử nghiệm',
      facultyIds: ['IT'],
      criterionId: 'academic_seminar',
      registrationOpensAt: '2026-11-30T09:00',
      registrationClosesAt: '2026-12-01T10:30',
      startsAt: '2026-12-02T07:05',
      endsAt: '2026-12-02T08:00',
      facebookUrl: 'https://www.facebook.com/TDTUniversity/posts/123',
      ...attrs,
    },
  });
}

test('activity preview validates without inserting and confirmation is idempotent', async (t) => {
  const { coordinator } = await fixture(t);
  const path = '/api/coordinator/activities';
  const data = {
    title: 'Xem trước hoạt động thử',
    facultyIds: ['IT'],
    criterionId: 'academic_seminar',
    registrationOpensAt: '2026-11-30T09:00',
    registrationClosesAt: '2026-12-01T18:00',
    startsAt: '2026-12-02T07:05',
    endsAt: '2026-12-02T07:30',
    facebookUrl: 'https://facebook.com/example',
    requestId: 'eeeabbbb-1234-4567-8888-012345678901',
  };
  const before = await coordinator(path);
  assert.equal((await coordinator(path + '/preview', { method: 'POST', data })).title, data.title);
  assert.deepEqual(await coordinator(path), before);
  const saved = await Promise.all(
    [1, 2].map(() => coordinator(path, { method: 'POST', data, status: 201 })),
  );
  assert.equal(saved[0].activityID, saved[1].activityID);
  assert.equal(
    (await coordinator(path)).active.filter((row) => row.title === data.title).length,
    1,
  );
});

test('roster template, validated upserts, 20-row pagination and exact report sheets', async (t) => {
  const { coordinator, student, request } = await fixture(t, { withReport: true });
  const overview = '/api/coordinator/overview';
  await request(overview, { status: 401 });
  await student(overview, { status: 403 });
  assert.equal((await coordinator(overview)).students.length, 20);
  const lastPage = await coordinator(overview + '?page=2');
  assert.equal(lastPage.page, 2);
  assert.equal(lastPage.students.length, 5);
  const template = await readWorkbook(
    await coordinator('/api/coordinator/templates/students.xlsx', { binary: true }),
  );
  const rows = template.worksheets[0];
  assert.equal(rows.rowCount, 1);
  assert.deepEqual(rows.getRow(1).values.slice(1), rosterHeader);
  assert.equal(rows.getCell('C2').dataValidation.type, 'list');
  assert.equal(rows.getCell('C5001').dataValidation.formulae[0], 'DanhSachKhoa');
  assert.equal(template.worksheets[1].state, 'veryHidden');
  assert.equal(template.worksheets[1].rowCount, 16);
  const facultyOptions = template.worksheets[1].getColumn(1).values.slice(1);
  assert.deepEqual(
    facultyOptions,
    FACULTIES.map(({ name }) => name.slice('Khoa '.length)),
  );
  assert(facultyOptions.includes('Khoa học ứng dụng'));

  const importRows = (data, status) =>
    coordinator('/api/coordinator/import/students', { method: 'POST', data, status });
  const rejected = await importRows(
    await sheetFile(rosterHeader, [
      ['123H9000', 'Sinh viên mới', 'Khoa Luật'],
      ['123H9001', 'Sinh viên khác', 'Khoa lạ'],
    ]),
    400,
  );
  assert.deepEqual(
    rejected.details.map(({ row }) => row),
    [3],
  );
  assert.equal((await coordinator(overview + '?query=123h90')).total, 0);
  rows.getRow(2).values = ['  3456H003  ', 'Nguyễn Tên Mới', 'Luật'];
  rows.getRow(3).values = ['3456h003', 'Nguyễn Tên Mới', 'Khoa Luật'];
  const roster = {
    fileName: 'mau-sinh-vien.xlsx',
    base64: Buffer.from(await template.xlsx.writeBuffer()).toString('base64'),
  };
  assert.deepEqual(await importRows(roster), { inserted: 0, updated: 1, skipped: 1 });
  assert.deepEqual(await importRows(roster), { inserted: 0, updated: 0, skipped: 2 });
  const updated = await coordinator(overview + '?query=nguyen+ten+moi&faculty=LAW');
  assert.equal(updated.total, 1);
  assert.equal(updated.students[0].mssv, '3456h003');
  const { student: profile } = await student('/api/student/overview');
  assert.equal(profile.faculty, 'Khoa Luật');
  assert.equal(profile.name, 'Nguyễn Tên Mới');

  const reportPath = '/api/coordinator/reports.xlsx';
  const report = await readWorkbook(await coordinator(reportPath, { binary: true }));
  assert.equal(report.worksheets.length, 6);
  for (const sheet of report.worksheets) {
    assert.deepEqual(sheet.getRow(1).values.slice(1), rosterHeader);
  }
  assert(report.getWorksheet('Kém').getColumn(1).values.includes('523h0080'));
  const single = await readWorkbook(
    await coordinator(reportPath + '?group=' + encodeURIComponent('Kém'), { binary: true }),
  );
  assert.equal(single.worksheets.length, 1);
  assert(single.worksheets[0].getColumn(1).values.includes('3456h003'));
});

test('official classification distribution, list and workbook agree for all seven groups', async (t) => {
  const { coordinator } = await fixture(t, { withReport: true });
  const path = '/api/coordinator/overview';
  const id = (await coordinator(path)).semester.id;
  const assess = '/api/coordinator/assessments/3456h003';
  const { assessment } = await coordinator(assess);
  await coordinator(assess, {
    method: 'PUT',
    data: { ...assessment, semesterId: id, discipline: 'suspended' },
  });
  const distribution = await coordinator(path);
  assert.equal(distribution.studentCount, 25);
  assert.equal(
    Object.values(distribution.counts).reduce((a, b) => a + b, 0),
    25,
  );
  assert.equal(distribution.counts['Không đánh giá'], 1);
  const report = '/api/coordinator/reports.xlsx';
  const full = await readWorkbook(await coordinator(report, { binary: true }));
  assert.equal(full.worksheets.length, 6);
  for (const [group, count] of Object.entries(distribution.counts)) {
    const query = '?group=' + encodeURIComponent(group);
    assert.equal((await coordinator(path + query)).total, count);
    const sheet =
      full.getWorksheet(group) ||
      (await readWorkbook(await coordinator(report + query, { binary: true }))).worksheets[0];
    assert.equal(sheet.rowCount - 1, count);
  }
});

test('scope, expiration, atomic imports and deduplication across both upload paths', async (t) => {
  const { coordinator, student, setTime } = await fixture(t);
  const open = await publish(coordinator, { title: 'Cơ hội đúng khoa' });
  const wrong = await publish(coordinator, { title: 'Cơ hội khoa khác', facultyIds: ['LAW'] });
  assert.notEqual(open.activityID, wrong.activityID);
  const opportunities = () => student('/api/student/activities');
  const { activities: visible } = await opportunities();
  const selected = visible.find(({ title }) => title === open.title);
  assert.equal(selected.status, 'open');
  assert.equal(selected.recommended, true);
  assert.equal(selected.scheduleStatus, 'clear');
  assert.equal(selected.startsAt, '2026-12-02T00:05:00.000Z');
  assert.equal(selected.endsAt, '2026-12-02T01:00:00.000Z');
  assert.equal(Object.hasOwn(selected, 'activityID'), false);
  assert.equal(
    visible.some(({ title }) => title === wrong.title),
    false,
  );

  const bookmarkPath = '/api/student/notes/' + selected.key;
  const note = await student(bookmarkPath, { method: 'PUT', data: { selected: true } });
  assert.equal(note.projected.total - note.official.total, 5);
  assert.equal(note.notes.find(({ key }) => key === selected.key).official, false);

  const importResults = (data, status) =>
    coordinator('/api/coordinator/import/results', { method: 'POST', data, status });
  const errors = await importResults(
    await sheetFile(resultHeader, [
      ['523h0080', open.activityID],
      ['does-not-exist', open.activityID],
      ['523h0080', '999'],
      ['523h0080', wrong.activityID],
    ]),
    400,
  );
  assert.deepEqual(
    errors.details.map(({ row }) => row),
    [2, 3, 4, 5],
  );
  assert.match(errors.details[0].message, /chưa kết thúc/i);
  assert.equal(
    (await coordinator('/api/coordinator/overview?query=523h0080')).students[0].official.total,
    0,
  );
  await importResults(
    await sheetFile(['MSSV', 'acyivityID'], [['523h0080', open.activityID]]),
    400,
  );

  setTime('2026-12-01T03:30:00Z');
  assert.equal(
    (await opportunities()).activities.some(({ key }) => key === selected.key),
    false,
  );
  assert(
    (await coordinator('/api/coordinator/activities')).active.some(
      ({ activityID }) => activityID === open.activityID,
    ),
  );
  assert.equal((await student('/api/student/overview')).projected.categories.academic, 20);

  const combined = await sheetFile(resultHeader, [
    ['3456h003', Number(open.activityID)],
    ['3456H003', open.activityID],
  ]);
  const single = await sheetFile(attendanceHeader, [['3456H003']]);
  const importAttendance = () =>
    coordinator('/api/coordinator/activities/' + open.activityID + '/attendance', {
      method: 'POST',
      data: single,
    });
  setTime('2026-12-02T01:00:00Z');
  assert.deepEqual(await importResults(combined), { inserted: 1, skipped: 1 });
  assert.deepEqual(await importAttendance(), { inserted: 0, skipped: 1 });
  assert.deepEqual(await importResults(combined), { inserted: 0, skipped: 2 });
  const updated = await student('/api/student/overview');
  assert.deepEqual(updated.official, updated.projected);
  assert.equal(updated.official.categories.academic, 20);
  assert.equal(updated.notes.find(({ key }) => key === selected.key).official, true);

  const other = await publish(coordinator, { title: 'Nhập từ Hoạt động trước' });
  assert.deepEqual(
    await coordinator('/api/coordinator/activities/' + other.activityID + '/attendance', {
      method: 'POST',
      data: single,
    }),
    { inserted: 1, skipped: 0 },
  );
  assert.deepEqual(
    await importResults(await sheetFile(resultHeader, [['3456h003', other.activityID]])),
    { inserted: 0, skipped: 1 },
  );
  assert.equal((await student('/api/student/overview')).official.categories.academic, 20);
});

test('Wednesday registration closes separately from Saturday 11:00 attendance', async (t) => {
  const { coordinator, student, setTime } = await fixture(t);
  const wednesday = await publish(coordinator, {
    title: 'Hoạt động đã kết thúc thứ Tư',
    registrationClosesAt: '2026-12-02T18:00',
    startsAt: '2026-12-02T18:30',
    endsAt: '2026-12-02T19:00',
  });
  const saturday = await publish(coordinator, {
    title: 'Hoạt động kết thúc thứ Bảy',
    registrationClosesAt: '2026-12-02T20:00',
    startsAt: '2026-12-05T10:00',
    endsAt: '2026-12-05T11:00',
  });
  const opportunities = async () => (await student('/api/student/activities')).activities;
  const coordinatorActivities = () => coordinator('/api/coordinator/activities');
  const isSaturday = ({ activityID }) => activityID === saturday.activityID;

  setTime('2026-12-02T12:59:00Z');
  assert((await opportunities()).some(({ title }) => title === saturday.title));
  setTime('2026-12-02T13:00:00Z');
  assert(!(await opportunities()).some(({ title }) => title === saturday.title));
  const afterRegistration = (await coordinatorActivities()).active.find(isSaturday);
  assert.equal(afterRegistration.status, 'closed');
  assert.equal(afterRegistration.lifecycle, 'active');
  assert.equal(afterRegistration.nextTransitionAt, '2026-12-05T04:00:00.000Z');

  const attendance = await sheetFile(attendanceHeader, [['523h0080']]);
  const bulk = await sheetFile(resultHeader, [
    ['523h0080', wednesday.activityID],
    ['523h0080', saturday.activityID],
  ]);
  const post = (url, data, status = 200) => coordinator(url, { method: 'POST', data, status });
  const attendancePath = '/api/coordinator/activities/' + saturday.activityID + '/attendance';
  const bulkPath = '/api/coordinator/import/results';
  setTime('2026-12-05T03:59:00Z');
  assert(!(await coordinatorActivities()).awaiting.some(isSaturday));
  for (const [url, data, badRow] of [
    [attendancePath, attendance, 2],
    [bulkPath, bulk, 3],
  ]) {
    const { details } = await post(url, data, 400);
    assert.equal(details.length, 1);
    assert.equal(details[0].row, badRow);
    assert(details[0].message.includes(saturday.title));
    assert.match(details[0].message, /chưa kết thúc/i);
  }
  const overview = '/api/coordinator/overview?query=523h0080';
  assert.equal((await coordinator(overview)).students[0].official.total, 0);
  setTime('2026-12-05T04:00:00Z');
  const groups = await coordinatorActivities();
  assert.equal(groups.awaiting.find(isSaturday).lifecycle, 'awaiting');
  assert(!groups.active.some(isSaturday));
  assert.deepEqual(await post(attendancePath, attendance), { inserted: 1, skipped: 0 });
  assert.deepEqual(await post(bulkPath, bulk), { inserted: 1, skipped: 1 });
});

test('bookmarks persist only for eligible registrations and change the matching forecast', async (t) => {
  const { coordinator, student, signIn, setTime } = await fixture(t);
  const create = (title, attrs) =>
    publish(coordinator, { title, criterionId: 'community_volunteer', ...attrs });
  const first = await create('Đánh dấu cộng đồng một');
  const second = await create('Đánh dấu cộng đồng hai');
  const future = await create('Sắp mở cộng đồng', {
    registrationOpensAt: '2026-12-01T10:15',
  });
  const activities = async (as = student) => (await as('/api/student/activities')).activities;
  const options = await activities();
  const firstKey = options.find(({ title }) => title === first.title).key;
  const secondKey = options.find(({ title }) => title === second.title).key;
  const futureKey = options.find(({ title }) => title === future.title).key;
  const bookmark = (key, selected, status = 200, as = student) =>
    as('/api/student/notes/' + key, { method: 'PUT', data: { selected }, status });
  const original = (await student('/api/student/overview')).official.categories;
  assert.equal(options.find(({ key }) => key === firstKey).bookmarked, false);
  await bookmark(futureKey, true, 400);
  await bookmark(firstKey, true, 404, await signIn('523h0082'));
  const marked = await bookmark(firstKey, true);
  assert.deepEqual(marked.projected.categories, { ...original, community: original.community + 7 });
  assert.deepEqual((await bookmark(firstKey, true)).projected, marked.projected);
  assert.equal((await bookmark(secondKey, true)).projected.categories.community, 20);
  assert.deepEqual((await bookmark(secondKey, false)).projected, marked.projected);
  const signedInAgain = await activities(await signIn('3456h003'));
  assert.equal(signedInAgain.find(({ key }) => key === firstKey).bookmarked, true);
  assert.equal(signedInAgain.find(({ key }) => key === secondKey).bookmarked, false);

  setTime('2026-12-01T03:30:00Z');
  assert(!(await activities()).some(({ key }) => key === firstKey));
  await bookmark(secondKey, true, 400);
  assert.deepEqual((await student('/api/student/overview')).projected, marked.projected);

  setTime('2026-12-02T01:00:00Z');
  await coordinator('/api/coordinator/import/results', {
    method: 'POST',
    data: await sheetFile(resultHeader, [['3456h003', first.activityID]]),
  });
  const recorded = await student('/api/student/overview');
  assert.equal(recorded.notes.find(({ key }) => key === firstKey).official, true);
  assert.deepEqual(recorded.projected, recorded.official);
  assert.deepEqual(recorded.projected.categories, marked.projected.categories);
  assert.equal(recorded.official.directVisits, marked.official.directVisits + 1);
  const removed = await bookmark(firstKey, false);
  assert.equal(
    removed.notes.some((row) => row.key === firstKey),
    false,
  );
  assert.deepEqual(removed.official, recorded.official);
});

test('the activity chooser excludes publications and students can save a weekly reminder time', async (t) => {
  const { coordinator, student, signIn } = await fixture(t);
  const { criteria, activityCriteria } = await coordinator('/api/catalog');
  for (const id of ['academic_publication_wos_scopus', 'academic_publication_recognized']) {
    assert(criteria.some((criterion) => criterion.id === id));
    assert(!activityCriteria.some((criterion) => criterion.id === id));
    await publish(coordinator, { criterionId: id }, 400);
  }
  const settings = '/api/student/reminders';
  const standard = await student(settings);
  assert.equal(standard.weekday, 7);
  assert.equal(standard.time, '20:00');
  const custom = { weekday: 3, time: '10:45' };
  await coordinator(settings + '/schedule', { method: 'PUT', data: custom, status: 403 });
  await student(settings + '/schedule', {
    method: 'PUT',
    data: { weekday: 8, time: '25:00' },
    status: 400,
  });
  const saved = await student(settings + '/schedule', { method: 'PUT', data: custom });
  assert.equal(saved.weekday, custom.weekday);
  assert.equal(saved.time, custom.time);
  assert.deepEqual(await (await signIn('3456h003'))(settings), saved);
});

test('official scores determine the classification', async (t) => {
  const { coordinator, student, setTime } = await fixture(t);
  const targets = await Promise.all([
    publish(coordinator, { criterionId: 'academic_competition_city' }),
    publish(coordinator, { criterionId: 'community_campaign_good' }),
    publish(coordinator, { criterionId: 'movement_competition_university' }),
  ]);
  const uploaded = await sheetFile(
    resultHeader,
    targets.map(({ activityID }) => ['523h0080', activityID]),
  );
  setTime('2026-12-02T01:00:00Z');
  await coordinator('/api/coordinator/import/results', { method: 'POST', data: uploaded });
  const overview = await coordinator(
    '/api/coordinator/overview?query=523h0080&group=' + encodeURIComponent('Trung bình'),
  );
  assert.equal(overview.total, 1);
  assert.equal(overview.students[0].official.total, 50);
  await student('/api/rules', { method: 'PUT', data: { riskThreshold: 52 }, status: 403 });
});

test('two coordinators cannot start different semesters concurrently', async (t) => {
  const { coordinator, signIn } = await fixture(t);
  const another = await signIn('demo-coordinator');
  const path = '/api/coordinator/semesters';
  const { semester } = await coordinator(path);
  for (const id of ['next-a', 'next-b'])
    await coordinator(path, { method: 'POST', data: { action: 'create', id, name: id } });
  await coordinator(path, { method: 'POST', data: { action: 'review', id: semester.id } });
  const results = await Promise.allSettled(
    [
      [coordinator, 'next-a'],
      [another, 'next-b'],
    ].map(([client, id]) => client(path, { method: 'POST', data: { action: 'activate', id } })),
  );
  assert.equal(results.filter((row) => row.status === 'fulfilled').length, 1);
  assert.match(results.find((row) => row.status === 'rejected').reason.message, /409/);
  const next = await coordinator(path);
  assert(next.systemOpen);
  assert.equal(next.periods.filter((period) => period.active && period.state === 'open').length, 1);
});

test('assessment, compliance confirmation, independent semester closing and student history', async (t) => {
  const { coordinator, student } = await fixture(t);
  const periods = '/api/coordinator/semesters';
  const current = (await coordinator(periods)).semester.id;
  const assessment = '/api/coordinator/assessments/3456h003';
  const save = (data) =>
    coordinator(assessment, {
      method: 'PUT',
      data: {
        ...(data.profile || {}),
        semesterId: current,
        complianceConfirmed: data.confirmed ?? true,
        discipline: data.discipline || 'none',
      },
    });
  const before = await coordinator(assessment);
  assert.equal(before.official.categories.compliance, 0);
  const confirmed = await save({ profile: before.assessment });
  assert.equal(confirmed.official.categories.compliance, 20);
  await save({ profile: before.assessment, confirmed: false });
  const manual = '/api/coordinator/manual-entries';
  const violation = {
    mssv: '3456h003',
    semesterId: current,
    criterionId: 'compliance_reminder',
    approvalReference: 'BB-01',
  };
  assert.equal(
    (await coordinator(manual, { method: 'POST', data: violation, status: 201 })).official
      .categories.compliance,
    0,
  );
  assert.equal((await save({ profile: before.assessment })).official.categories.compliance, 15);
  for (const discipline of ['suspended', 'expelled']) {
    const excluded = await save({ profile: before.assessment, discipline });
    assert.equal(excluded.official.classification, 'Không đánh giá');
    assert.equal(excluded.official.total, null);
  }
  await save({ profile: before.assessment });
  const live = await student('/api/student/overview');
  assert.equal(live.details.compliance.official, 15);
  assert(
    live.details.compliance.items.some((row) => row.reference === 'BB-01' && row.points === -5),
  );
  assert(
    live.details.compliance.items.some(
      (row) => row.source === 'Đánh giá học kỳ' && row.points === 20,
    ),
  );
  const move = (action, id, extra = {}) =>
    coordinator(periods, { method: 'POST', data: { action, id, ...extra } });
  await student(periods, { status: 403 });
  await move('create', 'hk2', { name: 'Học kỳ 2' });
  await move('create', 'hk3', { name: 'Học kỳ 3' });
  await coordinator(periods, {
    method: 'POST',
    data: { action: 'activate', id: 'hk2' },
    status: 409,
  });
  await coordinator('/api/coordinator/assessment-roster?semesterId=hk3', { status: 404 });
  await move('review', current);
  assert.equal((await student('/api/student/activities')).readOnly, true);
  await student('/api/student/schedule', {
    method: 'PUT',
    status: 409,
    data: { week: '2026-11-30', cells: [{ day: 1, period: 1 }], state: 'busy' },
  });
  await move('activate', 'hk2');
  const prior = await coordinator(assessment + '?semesterId=' + current);
  await save({ profile: prior.assessment });
  await move('closed', current);
  await coordinator(assessment, {
    method: 'PUT',
    data: { ...prior.assessment, semesterId: current },
    status: 409,
  });
  const overview = '/api/student/overview';
  assert.equal((await student(overview)).official.total, 0);
  assert.equal(
    (await student(overview + '?semesterId=' + current)).official.categories.compliance,
    15,
  );
  assert.deepEqual((await student(overview + '?semesterId=' + current)).details, live.details);
  assert.equal((await coordinator(periods)).semester.id, 'hk2');
  await coordinator(periods, {
    method: 'POST',
    data: { action: 'open', id: current },
    status: 400,
  });
  await move('open', current, { reason: 'Kiểm tra hồ sơ bổ sung' });
  assert.equal((await coordinator(periods)).semester.id, 'hk2');
  assert.equal((await student(overview + '?semesterId=' + current)).semester.state, 'review');
});

test('classification recommendations respect category caps and individual faculty eligibility', async (t) => {
  const { coordinator, student } = await fixture(t);
  const current = (await coordinator('/api/coordinator/semesters')).semester.id;
  for (const [categoryId, points] of [
    ['academic', 19],
    ['community', 14],
  ]) {
    await coordinator('/api/coordinator/manual-entries', {
      method: 'POST',
      status: 201,
      data: {
        mssv: '3456h003',
        semesterId: current,
        criterionId: 'approved_adjustment',
        categoryId,
        points,
        approvalReference: 'QD-' + categoryId,
      },
    });
  }
  // The fixture student already has demo awards. Use a zero-point classmate for this boundary.
  for (const [categoryId, points] of [
    ['academic', 19],
    ['community', 14],
  ]) {
    await coordinator('/api/coordinator/manual-entries', {
      method: 'POST',
      status: 201,
      data: {
        mssv: '523h0080',
        semesterId: current,
        criterionId: 'approved_adjustment',
        categoryId,
        points,
        approvalReference: 'QD-' + categoryId,
      },
    });
  }
  const capped = await publish(coordinator, { criterionId: 'academic_seminar' });
  const promoted = await publish(coordinator, { criterionId: 'community_volunteer' });
  const wrong = await publish(coordinator, {
    facultyIds: ['LAW'],
    criterionId: 'community_volunteer',
  });
  const data = await coordinator('/api/coordinator/overview');
  const group = data.suggestions.find((row) => row.group === 'Kém');
  const path =
    '/api/coordinator/group-suggestion?' +
    new URLSearchParams({ semesterId: current, group: 'Kém' });
  await student(path, { status: 403 });
  await coordinator(path.replace(current, 'different-semester'), { status: 409 });
  const detail = await coordinator(path);
  assert.equal(detail.students.length, group.total);
  assert(detail.students.some(({ mssv, total }) => mssv === '523h0080' && total === 33));
  const cappedDetail = detail.activities.find(({ activityID }) => activityID === capped.activityID);
  assert.deepEqual(
    cappedDetail.forecasts.find(({ mssv }) => mssv === '523h0080'),
    {
      mssv: '523h0080',
      current: 19,
      max: 20,
      gain: 1,
      canAdvance: false,
    },
  );
  assert.equal(cappedDetail.facebookUrl, capped.facebookUrl);
  assert(
    !detail.activities
      .find(({ activityID }) => activityID === wrong.activityID)
      ?.forecasts.some(({ mssv }) => mssv === '523h0080'),
  );
  for (const row of detail.activities) {
    assert.equal(row.forecasts.length, row.eligible);
    assert.equal(row.forecasts.filter(({ canAdvance }) => canAdvance).length, row.promoted);
  }
  assert.equal(group.activities.find((row) => row.activityID === capped.activityID).promoted, 0);
  assert.equal(group.activities.find((row) => row.activityID === promoted.activityID).promoted, 1);
  assert.equal(
    group.activities.find((row) => row.activityID === wrong.activityID)?.promoted ?? 0,
    0,
  );
});

test('official direct visits cross 7, 11 and 15 despite the category cap', async (t) => {
  const { coordinator, signIn, setTime } = await fixture(t);
  const mssv = '3456h003';
  const student = await signIn(mssv);
  const activities = [];
  for (let i = 0; i < 15; i++)
    activities.push(
      await publish(coordinator, { title: 'Cùng tên', criterionId: 'academic_seminar' }),
    );
  const online = await publish(coordinator, { title: 'Cùng tên', criterionId: 'academic_online' });
  assert.equal(
    (await student('/api/student/activities')).activities.find(
      (row) => row.criterionId === 'academic_online' && row.title === 'Cùng tên',
    ).guidance.group,
    'academic',
  );
  setTime('2026-12-02T01:00:00Z');
  const bulk = (rows) =>
    sheetFile(
      resultHeader,
      rows.map((row) => [mssv, row.activityID]),
    ).then((data) => coordinator('/api/coordinator/import/results', { method: 'POST', data }));
  const already = (await student('/api/student/overview')).official.directVisits;
  await bulk([online, ...activities.slice(already, 6)]);
  for (const [before, points, nextPoints] of [
    [6, 0, 8],
    [10, 8, 10],
    [14, 10, 12],
  ]) {
    const previous = (await student('/api/student/overview')).official;
    assert.equal(previous.directVisits, before);
    assert.equal(previous.directPoints, points);
    assert.equal(previous.categories.academic, 20);
    await coordinator(
      '/api/coordinator/activities/' + activities[before].activityID + '/attendance',
      { method: 'POST', data: await sheetFile(['MSSV'], [[mssv]]) },
    );
    assert.equal((await bulk([activities[before]])).inserted, 0);
    const next = (await student('/api/student/overview')).official;
    assert.equal(next.directVisits, before + 1);
    assert.equal(next.categories.pioneer, nextPoints);
    const detail = (await student('/api/student/overview')).details.pioneer;
    assert.equal(detail.visits.length, before + 1);
    assert.equal(detail.visitPoints, nextPoints);
    assert.equal(detail.items.length, 1);
    if (before < 14) await bulk(activities.slice(before + 1, before + 4));
  }
});

test('manual Excel templates, cumulative imports, atomic conflicts and semester-specific roster', async (t) => {
  const { coordinator, student } = await fixture(t);
  const base = '/api/coordinator/';
  const id = (await coordinator(base + 'semesters')).semester.id;
  const headers = {
    manual: ['MSSV', 'Tiêu chí', 'Số lượng', 'Căn cứ hoặc số hiệu văn bản'],
    exception: ['MSSV', 'Mục điểm', 'Điểm', 'Căn cứ hoặc số hiệu văn bản'],
  };
  for (const [kind, header] of Object.entries(headers)) {
    const book = await readWorkbook(
      await coordinator(base + 'templates/' + kind + '.xlsx', { binary: true }),
    );
    assert.deepEqual(book.worksheets[0].getRow(1).values.slice(1), header);
    assert.ok(book.getWorksheet('Quy tắc điểm'));
    assert.equal(book.worksheets[0].getCell('B2').dataValidation.type, 'list');
  }
  const upload = async (kind, rows, status = 200) =>
    coordinator(base + 'import/' + kind + '?semesterId=' + id, {
      method: 'POST',
      status,
      data: await sheetFile(headers[kind], rows),
    });
  const mssv = '3456h003';
  const violation = [mssv, 'compliance_reminder', 1, ''];
  assert.equal((await upload('manual', [[mssv, 'compliance_reminder', '', '']])).inserted, 1);
  assert.equal((await upload('manual', [[mssv, 'compliance_reminder', '  ', '']])).skipped, 1);
  assert.equal((await upload('manual', [violation])).skipped, 1);
  for (const value of [0, -1, 1.5, 'abc']) {
    const rejected = await upload(
      'manual',
      [
        [mssv, 'compliance_reminder', 3, ''],
        [mssv, 'compliance_reminder', value, 'QD'],
      ],
      400,
    );
    assert.deepEqual(rejected.details, [{ row: 3, message: 'Số lượng phải là số nguyên dương.' }]);
  }
  const missing = await upload('manual', [[mssv, '', '', 'QD']], 400);
  assert.equal(missing.details[0].row, 2);
  assert.equal((await upload('manual', [violation])).skipped, 1);
  assert.equal((await upload('manual', [[mssv, 'compliance_reminder', 2, ' ']])).updated, 1);
  const assessment = await coordinator(base + 'assessments/' + mssv);
  const confirmed = await coordinator(base + 'assessments/' + mssv, {
    method: 'PUT',
    data: { ...assessment.assessment, semesterId: id, complianceConfirmed: true },
  });
  assert.equal(confirmed.official.categories.compliance, 10);
  await coordinator(base + 'manual-entries', {
    method: 'POST',
    status: 201,
    data: {
      mssv,
      semesterId: id,
      criterionId: 'compliance_criticism',
      approvalReference: 'BB-cu',
    },
  });
  assert.equal((await upload('manual', [[mssv, 'compliance_criticism', 1, ' BB-cu ']])).skipped, 1);
  assert.equal((await upload('manual', [[mssv, 'compliance_criticism', 2, 'BB-cu']])).updated, 1);
  assert.equal((await student('/api/student/overview')).official.categories.compliance, -4);
  await upload('exception', [[mssv, 'bonus', 3, '']]);
  assert.equal((await upload('exception', [[mssv, 'bonus', 5, '']])).updated, 1);
  await upload(
    'exception',
    [
      [mssv, 'bonus', 7, ''],
      [mssv, 'bonus', 8, ''],
    ],
    400,
  );
  assert.equal((await student('/api/student/overview')).official.categories.bonus, 5);
  await upload('exception', [[mssv, 'academic', 8, 'QD-12']]);
  const capped = (await student('/api/student/overview')).details.academic;
  assert.equal(capped.sum, 23);
  assert.equal(capped.official, 20);
  assert(capped.items.some((row) => row.source === 'Điều 12.11' && row.reference === 'QD-12'));
  const periods = base + 'semesters';
  const move = (action, id, name) =>
    coordinator(periods, { method: 'POST', data: { action, id, name } });
  await move('create', 'hk2', 'Học kỳ 2');
  await move('review', id);
  await move('activate', 'hk2');
  assert.equal((await student('/api/student/overview')).official.total, 0);
  await coordinator(base + 'import/students', {
    method: 'POST',
    data: await sheetFile(['MSSV', 'Họ và Tên', 'Khoa'], [[mssv, 'Tên mới', 'LAW']]),
  });
  assert.equal(
    (await coordinator(base + 'assessments/' + mssv + '?semesterId=' + id)).facultyId,
    'IT',
  );
  assert.equal((await student('/api/student/overview')).student.facultyId, 'LAW');
});

test('organization times match Vietnam periods across exact boundaries, days and recurring weeks', async (t) => {
  const { coordinator, student } = await fixture(t);
  const invalidCases = [
    { startsAt: undefined },
    { endsAt: undefined },
    { startsAt: '2026-02-30T07:15' },
    { startsAt: '2026-12-02T07:30', endsAt: '2026-12-02T07:30' },
    { startsAt: '2026-12-02T09:00', endsAt: '2026-12-02T08:00' },
  ];
  for (const data of invalidCases) {
    const rejected = await publish(coordinator, data, 400);
    assert.equal(typeof rejected.error, 'string');
  }

  async function timed(title, startsAt, endsAt, registration = {}) {
    return publish(coordinator, {
      title,
      startsAt,
      endsAt,
      criterionId: 'community_volunteer',
      registrationClosesAt: '2026-12-08T12:00',
      ...registration,
    });
  }
  const partial = await timed('Giao một phần tiết 1', '2026-12-02T07:35', '2026-12-02T07:45');
  const boundary = await timed('Chạm hai ranh giới', '2026-12-02T07:40', '2026-12-02T08:30');
  const multiDay = await timed('Qua hai ngày', '2026-12-01T19:50', '2026-12-02T07:15');
  const recurring = await timed(
    'Gặp khóa tuần sau',
    '2026-12-08T00:45:00Z',
    '2026-12-08T01:10:00Z',
  );
  const weekly = await timed('Ô bận tuần trước', '2026-12-09T07:00', '2026-12-09T07:10');
  const upcoming = await timed('Chưa mở đăng ký', '2026-12-02T07:40', '2026-12-02T08:30', {
    registrationOpensAt: '2026-12-01T10:01',
  });
  const wrong = await timed('Cơ hội ngoài Khoa', '2026-12-02T07:40', '2026-12-02T08:30', {
    facultyIds: ['LAW'],
  });
  const expired = await timed('Vừa hết đăng ký', '2026-12-02T07:40', '2026-12-02T08:30', {
    registrationClosesAt: '2026-12-01T10:00',
  });
  assert.equal(partial.startsAt, '2026-12-02T00:35:00.000Z');
  assert.equal(partial.endsAt, '2026-12-02T00:45:00.000Z');

  async function opportunities() {
    const { activities } = await student('/api/student/activities');
    return Object.fromEntries(activities.map((entry) => [entry.title, entry]));
  }
  const before = await opportunities();
  assert.equal(before[partial.title].recommended, true);
  assert.equal(before[upcoming.title].recommended, false);
  assert.equal(before[wrong.title], undefined);
  assert.equal(before[expired.title], undefined);

  const change = (week, day, period, state, sync = false) =>
    student('/api/student/schedule', {
      method: 'PUT',
      data: { week, cells: [{ day, period }], state, sync },
    });
  await change('2026-11-30', 2, 15, 'busy');
  await change('2026-11-30', 3, 1, 'busy');
  await change('2026-11-30', 3, 3, 'busy');
  await change('2026-11-30', 2, 2, 'busy', true);
  const rows = await opportunities();
  assert.equal(rows[partial.title].scheduleStatus, 'conflict');
  assert.deepEqual(rows[partial.title].conflicts, [{ date: '2026-12-02', period: 1 }]);
  assert.equal(rows[partial.title].recommended, false);
  assert.equal(rows[boundary.title].scheduleStatus, 'clear');
  assert.deepEqual(rows[boundary.title].conflicts, []);
  assert.equal(rows[boundary.title].recommended, true);
  assert.deepEqual(rows[multiDay.title].conflicts, [
    { date: '2026-12-01', period: 15 },
    { date: '2026-12-02', period: 1 },
  ]);
  assert.equal(rows[recurring.title].recommended, false);
  assert.deepEqual(rows[recurring.title].conflicts, [{ date: '2026-12-08', period: 2 }]);
  assert.equal(rows[weekly.title].scheduleStatus, 'clear');
  assert.equal(rows[weekly.title].recommended, true);

  await change('2026-12-07', 2, 2, 'free');
  const updated = await opportunities();
  assert.equal(updated[recurring.title].scheduleStatus, 'clear');
  assert.equal(updated[recurring.title].recommended, true);
});

test('legacy activities retain existing notes and accept organization time from a coordinator', async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'tdtu-ver2-time-migration-'));
  const dbPath = join(temp, 'legacy.sqlite');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
      PRAGMA application_id=0x54445232;
      CREATE TABLE semesters (active INTEGER PRIMARY KEY CHECK(active=1), id TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
      CREATE TABLE students (mssv TEXT PRIMARY KEY, name TEXT NOT NULL, facultyId TEXT NOT NULL) STRICT;
      CREATE TABLE activities (
        key TEXT PRIMARY KEY, activityID TEXT NOT NULL UNIQUE,
        semesterId TEXT NOT NULL REFERENCES semesters(id), title TEXT NOT NULL,
        criterionId TEXT NOT NULL, categoryId TEXT NOT NULL, points REAL NOT NULL,
        registrationOpensAt TEXT NOT NULL, registrationClosesAt TEXT NOT NULL, facebookUrl TEXT NOT NULL
      ) STRICT;
      CREATE TABLE activity_faculties (
        activityKey TEXT NOT NULL REFERENCES activities(key), facultyId TEXT NOT NULL,
        PRIMARY KEY(activityKey,facultyId)
      ) STRICT;
      CREATE TABLE notes (
        mssv TEXT NOT NULL REFERENCES students(mssv), activityKey TEXT NOT NULL REFERENCES activities(key),
        PRIMARY KEY(mssv,activityKey)
      ) STRICT;
      CREATE TABLE app_metadata (key TEXT PRIMARY KEY) STRICT;
      INSERT INTO app_metadata (key) VALUES ('storage-mode-demo'), ('demo-roster-seeded');
      INSERT INTO semesters VALUES (1,'2026-2027-1','Học kỳ thử');
      INSERT INTO students VALUES ('3456h003','Sinh viên dữ liệu cũ','IT');
      INSERT INTO activities VALUES (
        'legacy-key','432123','2026-2027-1','Hoạt động cũ', 'community_volunteer','community',7,
        '2026-11-30T00:00:00.000Z','2026-12-02T22:00:00.000Z','https://www.facebook.com/TDTUniversity/posts/123'
      );
      INSERT INTO activity_faculties VALUES ('legacy-key','IT');
      INSERT INTO notes VALUES ('3456h003','legacy-key');
    `);
  } finally {
    db.close();
  }
  const { coordinator, student } = await fixture(t, {
    dbPath,
    cleanup: () => rmSync(temp, { recursive: true, force: true }),
  });
  const endpoint = '/api/student/activities';
  const { activities: before } = await student(endpoint);
  assert.equal(before.length, 1);
  assert.equal(before[0].key, 'legacy-key');
  assert.equal(before[0].startsAt, null);
  assert.equal(before[0].endsAt, null);
  assert.equal(before[0].recommended, false);
  assert.equal(before[0].bookmarked, true);
  assert.equal(before[0].scheduleStatus, 'unknown');
  assert.equal(before[0].scheduleText, 'Chưa có giờ tổ chức để đối chiếu');
  assert.deepEqual(before[0].conflicts, []);
  assert.equal((await student('/api/student/overview')).notes[0].key, 'legacy-key');
  const groups = await coordinator('/api/coordinator/activities');
  assert.equal(groups.active.find(({ activityID }) => activityID === '432123').endsAt, null);
  assert.equal(groups.awaiting.length, 0);
  const importWithoutEnd = await coordinator('/api/coordinator/activities/432123/attendance', {
    method: 'POST',
    data: await sheetFile(attendanceHeader, [['3456h003']]),
    status: 400,
  });
  assert.equal(importWithoutEnd.details[0].row, 2);
  assert.match(importWithoutEnd.details[0].message, /chưa có giờ kết thúc/i);

  const url = '/api/coordinator/activities/432123/time';
  const data = { startsAt: '2026-12-02T07:00', endsAt: '2026-12-02T07:30' };
  await student(url, { method: 'PUT', data, status: 403 });
  await coordinator(url, { method: 'PUT', data: { ...data, endsAt: data.startsAt }, status: 400 });
  await coordinator(url, { method: 'PUT', data });
  const { activities: after } = await student(endpoint);
  assert.equal(after[0].key, before[0].key);
  assert.equal(after[0].registrationClosesAt, before[0].registrationClosesAt);
  assert.equal(after[0].startsAt, '2026-12-02T00:00:00.000Z');
  assert.equal(after[0].endsAt, '2026-12-02T00:30:00.000Z');
  assert.equal(after[0].scheduleStatus, 'clear');
  assert.equal(after[0].recommended, true);
  assert.equal((await student('/api/student/overview')).projected.categories.community, 7);
});

test('report outage is isolated, student denied, coordinator gets an actionable 503', async (t) => {
  const { report, coordinator, student, request } = await fixture(t, { withReport: true });
  const url = '/api/coordinator/reports.xlsx';
  await request(url, { status: 401 });
  await student(url, { status: 403 });
  await report.stop();
  const result = await coordinator(url, { status: 503 });
  assert.match(result.error, /Dịch vụ báo cáo/);
  assert((await coordinator('/api/coordinator/overview')).studentCount > 0);
  await reportProcess(t, report);
  const recovered = await readWorkbook(await coordinator(url, { binary: true }));
  assert.equal(recovered.worksheets.length, 6);
});

test('Prometheus scrapes both export counters, denied requests and scrapes do not inflate totals', async (t) => {
  const { report, coordinator, student, request } = await fixture(t, { withReport: true });
  const appMetrics = async () =>
    Buffer.from((await request('/metrics', { binary: true })).value).toString();
  const serviceMetrics = async () =>
    await (
      report.socketPath
        ? await pipeFetch(report.socketPath, '/metrics', { method: 'GET' })
        : await fetch(report.url + '/metrics')
    ).text();
  const check = (text, success, error) => {
    assert(text.includes('tdtu_report_exports_total{result="success"} ' + success + '\n'));
    assert(text.includes('tdtu_report_exports_total{result="error"} ' + error + '\n'));
    assert(text.includes('tdtu_report_export_duration_seconds_count ' + (success + error) + '\n'));
    assert(!text.includes('3456h003'));
  };
  const url = '/api/coordinator/reports.xlsx';
  await student(url, { status: 403 });
  check(await appMetrics(), 0, 0);
  check(await serviceMetrics(), 0, 0);
  await coordinator(url, { binary: true });
  check(await appMetrics(), 1, 0);
  check(await serviceMetrics(), 1, 0);
  await report.stop();
  await coordinator(url, { status: 503 });
  check(await appMetrics(), 1, 1);
});

test('public origin permits health and Google login, hides metrics and rejects demo login', async (t) => {
  const host = 'example.ngrok.app';
  const app = await createApp({
    dbPath: ':memory:',
    port: 0,
    config: {
      baseUrl: 'https://' + host,
      demoEnabled: false,
      googleClientId: 'test-client',
      googleClientSecret: 'test-secret',
      coordinatorEmails: ['test@example.com'],
      reminderMode: 'off',
    },
    startReminders: false,
  });
  t.after(() => app.close());
  const address = endpoint();
  app.server.listen(...(address ? [address] : [0, '127.0.0.1']));
  await once(app.server, 'listening');
  const get = (path, authority = host, method = 'GET') =>
    address
      ? pipeFetch(address, path, { method, headers: { host: authority } })
      : new Promise((resolve, reject) => {
          import('node:http')
            .then(({ request }) => {
              const req = request(
                {
                  host: '127.0.0.1',
                  port: app.server.address().port,
                  path,
                  method,
                  headers: { host: authority },
                },
                (res) => {
                  const chunks = [];
                  res.on('data', (x) => chunks.push(x));
                  res.on('end', () =>
                    resolve(
                      new Response(Buffer.concat(chunks), {
                        status: res.statusCode,
                        headers: res.headers,
                      }),
                    ),
                  );
                },
              );
              req.on('error', reject);
              req.end();
            })
            .catch(reject);
        });
  assert((await (await get('/api/health')).json()).ok);
  assert.equal((await get('/api/health', 'another.invalid')).status, 403);
  assert.equal((await get('/metrics')).status, 404);
  assert.equal((await get('/metrics', 'app:3020')).status, 200);
  assert((await get('/api/auth/demo', host, 'POST')).status >= 400);
  const redirect = await get('/auth/google');
  assert.equal(
    new URL(redirect.headers.get('location')).searchParams.get('redirect_uri'),
    'https://' + host + '/auth/google/callback',
  );
});
