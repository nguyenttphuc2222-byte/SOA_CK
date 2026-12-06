import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVer2Auth, gmailScope } from '../src/ver2-auth.mjs';
import { createReminders, reminderWeek } from '../src/ver2-reminders.mjs';
import { createVer2Store } from '../src/ver2-store.mjs';

const baseUrl = 'https://v2.example.test';
const due = new Date('2026-12-06T13:00:00Z');
const student = {
  mssv: '3456h003',
  name: 'Nguyễn Văn A',
  faculty: 'Công nghệ thông tin',
  facultyId: 'IT',
};
const studentEmail = '3456H003@student.tdtu.edu.vn';
const studentUser = {
  ...student,
  studentId: student.mssv,
  role: 'STUDENT',
  provider: 'google',
  email: studentEmail.toLowerCase(),
};
const googleConfig = {
  baseUrl,
  authAudience: 'external',
  googleClientId: 'test-login-id',
  googleClientSecret: 'test-login-secret',
  gmailClientId: 'test-gmail-id',
  gmailClientSecret: 'test-gmail-secret',
  coordinatorEmails: ['dieu-phoi@tdtu.edu.vn'],
  reminderMode: 'gmail',
};

function fakeStore({ schools = new Map([[student.mssv, { ...student }]]), recipients = [] } = {}) {
  const settings = new Map();
  const claimed = new Set();
  return {
    getStudent: (mssv) => schools.get(mssv),
    getReminder(studentId) {
      return {
        studentId,
        enabled: false,
        connection: 'disconnected',
        kind: null,
        email: null,
        sub: null,
        credential: null,
        weekday: 7,
        time: '20:00',
        ...settings.get(studentId),
      };
    },
    saveReminder(studentId, fields, expectedCredential) {
      const record = this.getReminder(studentId);
      if (expectedCredential !== undefined && record.credential !== expectedCredential) return null;
      settings.set(studentId, { ...record, ...fields });
      return this.getReminder(studentId);
    },
    listReminderRecipients() {
      return recipients
        .map(({ studentId, ...details }) => ({ ...this.getReminder(studentId), ...details }))
        .filter(
          (record) => record.enabled && record.connection === 'connected' && record.missing.length,
        );
    },
    claimReminder(studentId, week, expectedCredential, expectedSchedule) {
      const current = this.getReminder(studentId);
      if (
        !current.enabled ||
        current.connection !== 'connected' ||
        current.credential !== expectedCredential ||
        current.weekday !== expectedSchedule.weekday ||
        current.time !== expectedSchedule.time
      )
        return false;
      const key = `${studentId}_${week}_${current.weekday}_${current.time}`;
      if (claimed.has(key)) return false;
      claimed.add(key);
      return true;
    },
  };
}

function fakeBrowser() {
  const cookies = new Map();
  return {
    req: () => ({
      headers: {
        cookie: [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; '),
      },
    }),
    res() {
      const headers = new Map();
      return {
        headers,
        getHeader: (name) => headers.get(name),
        setHeader(name, values) {
          headers.set(name, values);
          if (name !== 'Set-Cookie') return;
          for (const value of values) {
            const pair = value.split(';')[0];
            const split = pair.indexOf('=');
            const [key, val] = [pair.slice(0, split), pair.slice(split + 1)];
            if (val) cookies.set(key, val);
            else cookies.delete(key);
          }
        },
        writeHead(status, fields) {
          this.status = status;
          for (const [key, value] of Object.entries(fields)) headers.set(key, value);
        },
        end() {},
      };
    },
  };
}

function testAuth(store, config = googleConfig) {
  const clients = {};
  const makeClient = (options, purpose) => {
    const stub = {
      options,
      claims: {},
      generateAuthUrl(params) {
        this.params = params;
        return `https://accounts.google.com/?state=${params.state}`;
      },
      async getToken({ code, codeVerifier }) {
        assert.equal(code, `valid-${purpose}`);
        assert.equal(typeof codeVerifier, 'string');
        return {
          tokens: {
            id_token: 'mock-id-token',
            refresh_token: 'synthetic-refresh-where-explicit',
            scope: this.scope,
          },
        };
      },
      async verifyIdToken({ idToken, audience }) {
        assert.equal(idToken, 'mock-id-token');
        assert.equal(audience, options.clientId);
        return {
          getPayload: () => ({
            iss: 'https://accounts.google.com',
            aud: audience,
            nonce: this.params.nonce,
            exp: Date.now() / 1000 + 60,
            sub: 'student-google-sub',
            email_verified: true,
            email: studentEmail,
            hd: 'student.tdtu.edu.vn',
            name: 'Tên từ Google',
            ...this.claims,
          }),
        };
      },
    };
    clients[purpose] = stub;
    return stub;
  };
  const reminders = createReminders({ store, config });
  const auth = createVer2Auth({ store, config, reminders, makeClient });
  return { auth, clients, reminders };
}

function begin({ auth, clients }, browser, purpose = 'login') {
  const start = purpose === 'gmail' ? auth.startGmail : auth.startGoogle;
  const response = browser.res();
  start(browser.req(), response);
  assert.equal(response.status, 303);
  const client = clients[purpose];
  const callback = new URL(client.options.redirectUri);
  callback.searchParams.set('state', client.params.state);
  callback.searchParams.set('code', `valid-${purpose}`);
  return callback;
}

function complete(env, browser, purpose = 'login', response = browser.res()) {
  const callback = begin(env, browser, purpose);
  const finish =
    callback.pathname === '/auth/gmail/callback' ? env.auth.finishGmail : env.auth.finishGoogle;
  return finish(browser.req(), response, callback);
}

test('Google sign-in requests account selection and only Internal requests a Workspace hint', () => {
  for (const [authAudience, hostedDomainHint] of [
    ['external', null],
    ['internal', '*'],
  ]) {
    const auth = createVer2Auth({
      store: fakeStore(),
      config: { ...googleConfig, authAudience, reminderMode: 'off' },
    });
    const browser = fakeBrowser();
    const response = browser.res();
    auth.startGoogle(browser.req(), response);
    const redirect = new URL(response.headers.get('Location'));
    assert.equal(response.status, 303);
    assert.equal(redirect.origin, 'https://accounts.google.com');
    assert.equal(redirect.searchParams.get('prompt'), 'select_account');
    assert.equal(redirect.searchParams.has('login_hint'), false);
    assert.equal(redirect.searchParams.get('hd'), hostedDomainHint);
    assert.equal(redirect.searchParams.get('redirect_uri'), baseUrl + '/auth/google/callback');
  }
});

test('Google login checks verified student domain and requires a roster entry', async () => {
  const schools = new Map([[student.mssv, { ...student }]]);
  const env = testAuth(fakeStore({ schools }));
  const browser = fakeBrowser();
  const callback = begin(env, browser);
  assert.ok(!env.clients.login.params.scope.includes(gmailScope));
  assert.equal(env.clients.login.params.access_type, 'online');
  const response = browser.res();
  await env.auth.finishGoogle(browser.req(), response, callback);
  assert.equal(response.headers.get('Location'), '/');
  assert.equal(env.auth.getUser(browser.req()).studentId, student.mssv);
  assert.equal(env.auth.getUser(browser.req()).name, student.name);
  schools.get(student.mssv).name = 'Tên mới trong danh sách';
  assert.equal(env.auth.getUser(browser.req()).name, 'Tên mới trong danh sách');
  await assert.rejects(
    env.auth.finishGoogle(browser.req(), browser.res(), callback),
    /hết hạn hoặc không hợp lệ/,
  );

  env.auth.logout(browser.req(), browser.res());
  env.clients.login.claims = { email: '0000H001@student.tdtu.edu.vn' };
  await assert.rejects(complete(env, browser), /liên hệ Nhà trường/);
  assert.equal(env.auth.getUser(browser.req()), null);
  env.clients.login.claims = { email_verified: false };
  await assert.rejects(complete(env, browser), /chưa xác minh/);
  env.clients.login.claims = { email: '3456h003@gmail.com', hd: undefined };
  await assert.rejects(complete(env, browser), /email Sinh viên/);
});

test('coordinator is a direct role granted only by the configured allowlist', async () => {
  const env = testAuth(fakeStore());
  const browser = fakeBrowser();
  env.clients.login.claims = { email: 'DIEU-PHOI@tdtu.edu.vn', hd: 'tdtu.edu.vn' };
  await complete(env, browser);
  assert.equal(env.auth.getUser(browser.req()).role, 'COORDINATOR');
  env.auth.logout(browser.req(), browser.res());
  env.clients.login.claims = { email: 'giang-vien@tdtu.edu.vn', hd: 'tdtu.edu.vn' };
  await assert.rejects(complete(env, browser), /được cấp quyền/);
});

test('External allows an approved Gmail coordinator while Internal requires TDTU Workspace', async () => {
  const email = 'coordinator@gmail.com';
  for (const authAudience of ['external', 'internal']) {
    const env = testAuth(fakeStore(), {
      ...googleConfig,
      authAudience,
      coordinatorEmails: [email],
    });
    const browser = fakeBrowser();
    env.clients.login.claims = { email, hd: undefined };
    if (authAudience === 'internal') {
      await assert.rejects(complete(env, browser), /Google Workspace TDTU/);
      env.clients.login.claims = {};
      await complete(env, browser);
      assert.equal(env.auth.getUser(browser.req()).role, 'STUDENT');
    } else {
      await complete(env, browser);
      assert.equal(env.auth.getUser(browser.req()).role, 'COORDINATOR');
      env.auth.logout(browser.req(), browser.res());
      env.clients.login.claims = { ...env.clients.login.claims, email: 'other@gmail.com' };
      await assert.rejects(complete(env, browser), /được cấp quyền/);
    }
  }
});

test('Gmail consent checks the active Google subject, Gmail scope and durable credential', async () => {
  const store = fakeStore();
  const env = testAuth(store);
  const browser = fakeBrowser();
  await complete(env, browser);
  assert.equal(env.reminders.status(env.auth.getUser(browser.req())).connection, 'disconnected');
  env.clients.gmail.scope = gmailScope;
  env.clients.gmail.claims = { sub: 'different-google-sub' };
  await assert.rejects(complete(env, browser, 'gmail'), /đúng tài khoản/);
  env.clients.gmail.claims = {};
  env.clients.gmail.scope = 'openid email';
  await assert.rejects(complete(env, browser, 'gmail'), /cấp quyền gửi Gmail/);
  env.clients.gmail.scope = `openid ${gmailScope}`;
  const response = browser.res();
  await complete(env, browser, 'gmail', response);
  assert.equal(response.headers.get('Location'), '/?gmailConnected=1');
  assert.equal(env.clients.gmail.params.access_type, 'offline');
  assert.equal(env.clients.gmail.options.redirectUri, baseUrl + '/auth/gmail/callback');
  assert.equal(env.clients.gmail.params.login_hint, studentEmail.toLowerCase());
  assert.equal(env.reminders.status(env.auth.getUser(browser.req())).connection, 'connected');
  const grant = store.getReminder(student.mssv);
  assert.equal(grant.enabled, false);
  assert.notEqual(grant.credential, 'synthetic-refresh-where-explicit');
  assert.ok(!JSON.stringify(env.auth.sessionData(browser.req())).includes(grant.credential));
});

test('the same Google client routes Gmail consent through its registered callback', async () => {
  const env = testAuth(fakeStore(), { ...googleConfig, gmailClientId: '', gmailClientSecret: '' });
  const browser = fakeBrowser();
  await complete(env, browser);
  env.clients.gmail.scope = gmailScope;
  const consent = begin(env, browser, 'gmail');
  assert.equal(consent.pathname, '/auth/google/callback');
  assert.equal(env.clients.gmail.options.clientId, env.clients.login.options.clientId);
  assert.equal(env.clients.gmail.params.prompt, 'consent');
  assert.ok(env.clients.gmail.params.scope.includes(gmailScope));

  const anotherBrowser = fakeBrowser();
  await assert.rejects(env.auth.finishGoogle(anotherBrowser.req(), anotherBrowser.res(), consent), {
    status: 400,
    oauthPurpose: 'gmail',
  });
  const login = begin(env, browser);
  assert.ok(!env.clients.login.params.scope.includes(gmailScope));
  const response = browser.res();
  await env.auth.finishGoogle(browser.req(), response, consent);
  assert.equal(response.headers.get('Location'), '/?gmailConnected=1');
  assert.equal(env.reminders.status(env.auth.getUser(browser.req())).connection, 'connected');

  login.searchParams.set('error', 'access_denied');
  await assert.rejects(
    env.auth.finishGoogle(browser.req(), browser.res(), login),
    (cause) =>
      cause.status === 400 &&
      cause.oauthPurpose === undefined &&
      /Đăng nhập Google chưa hoàn tất/.test(cause.message),
  );
  const denied = begin(env, browser, 'gmail');
  denied.searchParams.set('error', 'access_denied');
  await assert.rejects(env.auth.finishGoogle(browser.req(), browser.res(), denied), {
    status: 400,
    oauthPurpose: 'gmail',
  });
});

test('Sunday reminders open at 20:00 Vietnam time and send once per scheduled occurrence', async () => {
  const mockConfig = { reminderMode: 'mock' };
  const missing = [{ id: 'academic', name: 'Học tập', points: 10 }];
  const activities = [
    {
      title: 'Tọa đàm phù hợp',
      facebookUrl: 'https://www.facebook.com/fit',
      categoryId: 'academic',
    },
  ];
  const recipients = [{ studentId: student.mssv, name: student.name, missing, activities }];
  const store = fakeStore({ recipients });
  const sent = [];
  const reminders = createReminders({
    store,
    config: mockConfig,
    send: async (message) => sent.push(message),
  });
  reminders.connectMock(studentUser);
  reminders.setEnabled(studentUser, true);
  assert.equal(reminderWeek(new Date('2026-12-06T12:59:59Z')), null);
  assert.equal(reminderWeek(new Date('2026-12-06T17:00:00Z')), null);
  assert.equal(reminderWeek(due), '2026-11-30');
  assert.equal((await reminders.runDue(new Date('2026-12-06T12:59:59Z'))).sent, 0);
  assert.equal((await reminders.runDue(due)).sent, 1);
  assert.equal((await createReminders({ store, config: mockConfig }).runDue(due)).sent, 0);
  assert.equal(sent[0].from, studentEmail.toLowerCase());
  assert.equal(sent[0].from, sent[0].to);
  assert.match(sent[0].text, /Học tập — 10\/20 điểm/);
  assert.match(sent[0].text, /facebook\.com\/fit/);
  reminders.setEnabled(studentUser, false);
  assert.equal((await reminders.runDue(new Date('2026-12-13T13:00:00Z'))).sent, 0);
});

test('a chosen Vietnam date and minute drive Gmail self-sending with additional sends after rescheduling', async () => {
  const recipients = [
    {
      studentId: student.mssv,
      name: student.name,
      missing: [{ id: 'academic', name: 'Học tập', points: 5 }],
      activities: [],
    },
  ];
  const store = fakeStore({ recipients });
  const sent = [];
  const fetchImpl = async (url, request) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      assert.equal(request.body.get('refresh_token'), 'scheduled-self-send');
      return Response.json({ access_token: 'mock-access', scope: gmailScope });
    }
    assert.equal(url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    assert.equal(request.headers.Authorization, 'Bearer mock-access');
    sent.push(Buffer.from(JSON.parse(request.body).raw, 'base64url').toString());
    return Response.json({ id: 'mock-message' });
  };
  const reminders = createReminders({ store, config: googleConfig, fetchImpl });
  assert.equal(reminders.status(studentUser).weekday, 7);
  assert.equal(reminders.status(studentUser).time, '20:00');
  for (const schedule of [
    { weekday: '2', time: '09:05' },
    { weekday: 0, time: '09:05' },
    { weekday: 2, time: '9:05' },
    { weekday: 2, time: '24:00' },
    { weekday: 2, time: '09:60' },
  ])
    assert.throws(() => reminders.saveSchedule(studentUser, schedule), { status: 400 });
  assert.throws(
    () => reminders.saveSchedule({ role: 'COORDINATOR' }, { weekday: 1, time: '00:05' }),
    { status: 403 },
  );

  const monday = { weekday: 1, time: '00:05' };
  const saved = reminders.saveSchedule(studentUser, monday);
  assert.equal(saved.connection, 'disconnected');
  assert.equal(saved.weekday, 1);
  assert.equal(saved.time, '00:05');
  reminders.setEnabled(studentUser, true);
  const mondayMinute = new Date('2026-12-06T17:05:00Z');
  assert.equal(reminderWeek(mondayMinute, monday), '2026-12-07');
  assert.equal((await reminders.runDue(mondayMinute)).sent, 0);
  reminders.connectGoogle(studentUser, {
    sub: 'subject-1',
    email: studentUser.email,
    refreshToken: 'scheduled-self-send',
  });
  assert.equal((await reminders.runDue(new Date('2026-12-06T17:04:59Z'))).sent, 0);
  assert.equal((await reminders.runDue(mondayMinute)).sent, 1);
  assert.match(sent[0], /^From: <3456h003@student\.tdtu\.edu\.vn>$/m);
  assert.match(sent[0], /^To: <3456h003@student\.tdtu\.edu\.vn>$/m);

  reminders.saveSchedule(studentUser, { weekday: 4, time: '22:10' });
  assert.equal((await reminders.runDue(new Date('2026-12-10T15:10:00Z'))).sent, 1);
  assert.equal((await reminders.runDue(new Date('2026-12-17T15:10:00Z'))).sent, 1);
  assert.equal(sent.length, 3);
});

test('revoked Gmail grant requests reconnection without retaining the refresh token', async () => {
  const recipients = [
    {
      studentId: student.mssv,
      name: student.name,
      missing: [{ id: 'academic', name: 'Học tập', points: 5 }],
      activities: [],
    },
  ];
  const store = fakeStore({ recipients });
  const reminders = createReminders({
    store,
    config: googleConfig,
    send: async (message) => {
      assert.equal(message.refreshToken, 'test-refresh');
      throw Object.assign(new Error('test revoked'), { reconnect: true });
    },
  });
  reminders.setEnabled(studentUser, true);
  reminders.connectGoogle(studentUser, {
    sub: 'subject-1',
    email: studentUser.email,
    refreshToken: 'test-refresh',
  });
  assert.equal((await reminders.runDue(due)).reconnect, 1);
  assert.deepEqual(reminders.status(studentUser), {
    enabled: true,
    connection: 'reconnect',
    mode: 'gmail',
    configured: true,
    weekday: 7,
    time: '20:00',
  });
  assert.equal(store.getReminder(student.mssv).credential, null);
});

test('opening email settings verifies a real grant without sending and throttles transient errors', async () => {
  const store = fakeStore();
  let now = new Date('2026-12-01T03:00:00Z');
  let calls = 0;
  let refreshResponse = () => Response.json({ error: 'temporarily_unavailable' }, { status: 503 });
  const fetchImpl = async (url, request) => {
    calls++;
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    assert.equal(request.method, 'POST');
    assert.ok(request.signal instanceof AbortSignal);
    assert.equal(request.body.get('grant_type'), 'refresh_token');
    assert.equal(request.body.get('refresh_token'), 'settings-check-token');
    return refreshResponse();
  };
  const reminders = createReminders({ store, config: googleConfig, fetchImpl, clock: () => now });
  reminders.connectGoogle(studentUser, {
    sub: 'subject-1',
    email: studentUser.email,
    refreshToken: 'settings-check-token',
  });
  const checked = await Promise.all([
    reminders.checkStatus(studentUser),
    reminders.checkStatus(studentUser),
  ]);
  assert.ok(checked.every((state) => state.connection === 'connected'));
  assert.equal(calls, 1);
  refreshResponse = () => Response.json({ error: 'invalid_grant' }, { status: 400 });
  assert.equal((await reminders.checkStatus(studentUser)).connection, 'connected');
  assert.equal(calls, 1);
  now = new Date(now.getTime() + 10 * 60_000);
  assert.equal((await reminders.checkStatus(studentUser)).connection, 'reconnect');
  assert.equal(calls, 2);
  assert.equal(store.getReminder(student.mssv).credential, null);

  const mock = createReminders({ store, config: { reminderMode: 'mock' }, fetchImpl });
  mock.connectMock(studentUser);
  assert.equal((await mock.checkStatus(studentUser)).connection, 'connected');
  const off = createReminders({ store, config: { reminderMode: 'off' }, fetchImpl });
  assert.equal((await off.checkStatus(studentUser)).connection, 'disconnected');
  assert.equal(calls, 2);
});

test('SQLite reminder selects faculty and open registration using official points at the boundary', async (t) => {
  let now = due;
  const store = createVer2Store({ dbPath: ':memory:', now: () => now });
  t.after(() => store.close());
  store.manageSemester({ action: 'activate', id: store.getSettings().semester.id }, 'test');
  store.importStudents([{ mssv: student.mssv, name: student.name, faculty: 'IT' }]);
  const activity = (
    slug,
    criterionId,
    faculty = 'IT',
    opensHours = -3,
    closesHours = 3,
    endsHours = 5,
  ) =>
    store.createActivity({
      title: `Hoạt động ${slug}`,
      facultyIds: [faculty],
      criterionId,
      registrationOpensAt: new Date(due.getTime() + opensHours * 3_600_000).toISOString(),
      registrationClosesAt: new Date(due.getTime() + closesHours * 3_600_000).toISOString(),
      startsAt: new Date(due.getTime() + (endsHours - 1) * 3_600_000).toISOString(),
      endsAt: new Date(due.getTime() + endsHours * 3_600_000).toISOString(),
      facebookUrl: `https://www.facebook.com/${slug}`,
    });
  const awarded = activity('awarded', 'academic_competition_university', 'IT', -3, -1, -1);
  store.importResults([{ mssv: student.mssv, activityID: awarded.activityID }]);
  activity('academic-at-fifteen', 'academic_seminar');
  activity('wrong-faculty', 'community_volunteer', 'LAW');
  activity('starts-later', 'community_volunteer', 'IT', 1, 2);
  const expired = activity('closed-exactly-now', 'community_blood_hair_donation', 'IT', -3, 1 / 60);
  const eligible = activity('fits-faculty-and-gap', 'community_volunteer');
  now = new Date(due.getTime() - 30 * 60_000);
  const { noteOptions } = store.studentOverview(student.mssv);
  for (const { title } of [eligible, expired]) {
    store.setNote(student.mssv, noteOptions.find((option) => option.title === title).key, true);
  }
  assert.equal(store.studentOverview(student.mssv).projected.categories.community, 17);
  now = due;

  const sent = [];
  const reminders = createReminders({
    store,
    config: { reminderMode: 'mock' },
    send: async (message) => sent.push(message),
  });
  reminders.connectMock(studentUser);
  reminders.setEnabled(studentUser, true);
  assert.equal(reminders.saveSchedule(studentUser, { weekday: 7, time: '20:01' }).time, '20:01');
  assert.equal((await reminders.runDue(due)).sent, 0);
  const selectedTime = new Date(due.getTime() + 60_000);
  assert.equal((await reminders.runDue(selectedTime)).sent, 1);
  assert.equal((await reminders.runDue(selectedTime)).sent, 0);
  assert.match(sent[0].text, /công tác xã hội[^\r\n]*0\/20 điểm/i);
  assert.deepEqual(sent[0].text.match(/https[^\s]+/g), [
    'https://www.facebook.com/academic-at-fifteen',
    eligible.facebookUrl,
  ]);
  assert.match(sent[0].text, /academic-at-fifteen – 5 điểm Học thuật/);
  assert.doesNotMatch(sent[0].text, /định mức/);
  assert.match(
    sent[0].text,
    /Việc tham gia học tập và tham gia các hoạt động chuyên môn học thuật/,
  );
  reminders.saveSchedule(studentUser, { weekday: 7, time: '20:02' });
  assert.equal((await reminders.runDue(selectedTime)).sent, 0);
  const nextTime = new Date(due.getTime() + 120_000);
  assert.equal((await reminders.runDue(nextTime)).sent, 1);
  assert.equal((await reminders.runDue(nextTime)).sent, 0);
  reminders.saveSchedule(studentUser, { weekday: 7, time: '20:01' });
  assert.equal((await reminders.runDue(nextTime)).sent, 0);
  assert.equal(sent.length, 2);
});

test('Gmail preview explains capped gains and direct-visit milestones without duplicate links', async (t) => {
  const store = createVer2Store({ dbPath: ':memory:', now: () => due });
  t.after(() => store.close());
  store.manageSemester({ action: 'activate', id: store.getSettings().semester.id }, 'test');
  store.importStudents([{ mssv: student.mssv, name: student.name, faculty: 'IT' }]);
  const when = (hours) => new Date(due.getTime() + hours * 3_600_000).toISOString();
  const activity = (slug, criterionId, ended = false, faculty = 'IT') =>
    store.createActivity({
      title: slug,
      criterionId,
      facultyIds: [faculty],
      registrationOpensAt: when(-6),
      registrationClosesAt: when(ended ? -3 : 4),
      startsAt: when(ended ? -2 : 5),
      endsAt: when(ended ? -1 : 6),
      facebookUrl: 'https://www.facebook.com/' + slug,
    });
  const completed = Array.from({ length: 6 }, (_, i) =>
    activity('completed-' + i, 'academic_seminar', true),
  );
  store.importResults(completed.map((row) => ({ mssv: student.mssv, activityID: row.activityID })));
  const semesterId = store.getSettings().semester.id;
  store.importManualEntries(
    [{ row: 2, mssv: student.mssv, categoryId: 'community', points: 18 }],
    'exception',
    semesterId,
    'demo',
  );
  const eligible = activity('direct-fit', 'academic_seminar');
  const gain = activity('real-gain', 'community_volunteer');
  activity('online-full', 'academic_online');
  activity('wrong-faculty', 'academic_seminar', false, 'LAW');
  const sent = [];
  const reminders = createReminders({
    store,
    config: { reminderMode: 'mock' },
    send: async (mail) => sent.push(mail),
  });
  reminders.connectMock(studentUser);
  reminders.setEnabled(studentUser, true);
  assert.equal((await reminders.runDue(due)).sent, 1);
  assert.equal(sent[0].subject, 'TDTU ĐRL __ Nhắc điểm rèn luyện');
  assert.match(sent[0].text, /đạt mốc 7 lượt và được 8 điểm/);
  assert.match(sent[0].text, /real-gain – 7 điểm Tình nguyện/);
  assert.match(sent[0].text, /đang có 18\/20.*tăng thêm 2 điểm/);
  assert.deepEqual(
    sent[0].text.match(/https[^\s]+/g).sort(),
    [eligible.facebookUrl, gain.facebookUrl].sort(),
  );
});
