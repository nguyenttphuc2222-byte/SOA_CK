import http from 'node:http';
import { exportMetrics } from './export-metrics.mjs';
import { realpathSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createVer2Auth, parseBaseUrl } from './ver2-auth.mjs';
import { createVer2Store } from './ver2-store.mjs';
import { createReminders } from './ver2-reminders.mjs';
import { fetchReport } from './report-client.mjs';
import { makeTemplate, parseWorkbook } from './files.mjs';
import { RULE_SOURCE, RULE_VERSION } from './regulations.mjs';
import { analyzeTimetable } from './timetable-image.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BODY = 12 * 1024 * 1024;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const assets = new Map([
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['public/index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public/app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['public/styles.css', 'text/css; charset=utf-8']],
  ['/favicon.svg', ['public/favicon.svg', 'image/svg+xml']],
  ['/tdtu-logo.jpg', ['public/tdtu-logo.jpg', 'image/jpeg']],
  [RULE_SOURCE.url, ['docs/quy-che-ren-luyen-tdtu.pdf', 'application/pdf']],
]);

function error(status, message) {
  return Object.assign(new Error(message), { status });
}

function send(res, status, content, headers) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(content);
}

function json(res, status, value) {
  send(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8' });
}

function download(res, buffer, name) {
  send(res, 200, Buffer.from(buffer), {
    'Content-Type': XLSX,
    'Content-Disposition': 'attachment; filename="' + name + '"',
  });
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw error(415, 'Yêu cầu cần dùng application/json.');
  if (Number(req.headers['content-length']) > MAX_BODY)
    throw error(413, 'Dữ liệu vượt quá giới hạn 12 MB.');
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw error(413, 'Dữ liệu vượt quá giới hạn 12 MB.');
    parts.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw error(400, 'Nội dung JSON không hợp lệ.');
  }
}

function appConfig(options) {
  const env = process.env;
  const port = Number(options.port ?? env.PORT ?? 3020);
  const config = {
    port,
    host: env.HOST || '127.0.0.1',
    baseUrl: env.BASE_URL || 'http://localhost:' + port,
    demoEnabled: env.DEMO_ENABLED === 'true',
    authAudience: env.GOOGLE_AUTH_AUDIENCE ?? 'external',
    googleClientId: env.GOOGLE_CLIENT_ID || '',
    googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
    coordinatorEmails: String(env.COORDINATOR_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
    gmailClientId: env.GMAIL_CLIENT_ID || '',
    gmailClientSecret: env.GMAIL_CLIENT_SECRET || '',
    reminderMode: env.REMINDER_MODE || 'off',
    reminderTokenKey: env.REMINDER_TOKEN_KEY || '',
    semesterId: env.ACTIVE_SEMESTER_ID || '2026-2027-1',
    semesterName: env.ACTIVE_SEMESTER_NAME || 'Học kỳ 1 __ 2026–2027',
    ...options.config,
  };
  const base = parseBaseUrl(config.baseUrl);
  const local = LOOPBACK.includes(base.hostname);
  if (base.protocol !== 'https:' && !local)
    throw error(500, 'BASE_URL cần là địa chỉ gốc HTTPS hoặc HTTP trên localhost.');
  if (config.demoEnabled && !local)
    throw error(500, 'Tài khoản demo chỉ dùng với BASE_URL trên localhost.');
  if (!config.demoEnabled && (!config.googleClientId || !config.googleClientSecret))
    throw error(500, 'Hãy cấu hình Google OAuth trong .env hoặc bật chế độ demo cục bộ.');
  if (!['off', 'mock', 'gmail'].includes(config.reminderMode))
    throw error(500, 'REMINDER_MODE phải là off, mock hoặc gmail.');
  if (
    (!config.demoEnabled && config.reminderMode === 'mock') ||
    (config.demoEnabled && config.reminderMode === 'gmail')
  )
    throw error(500, 'Dùng chế độ gửi mock cho demo và gmail cho tài khoản thật.');
  config.baseUrl = base.origin;
  return { config, base, local };
}

export async function createApp(options = {}) {
  const metrics = exportMetrics();
  const { config, base, local } = appConfig(options);
  const dataDir = path.resolve(
    ROOT,
    process.env.DATA_DIR || (config.demoEnabled ? 'data-ver2-demo' : 'data-ver2'),
  );
  const dbPath = options.dbPath ?? path.join(dataDir, 'tdtu-drl-ver2.sqlite');
  if (dbPath !== ':memory:') await mkdir(path.dirname(dbPath), { recursive: true });
  const store = createVer2Store({
    dbPath,
    now: options.clock,
    demoEnabled: config.demoEnabled,
    semesterId: config.semesterId,
    semesterName: config.semesterName,
  });
  let reminders, auth;
  try {
    reminders = createReminders({ store, config, send: options.sendEmail, clock: options.clock });
    auth = createVer2Auth({ store, config, reminders, makeClient: options.makeGoogleClient });
  } catch (cause) {
    store.close();
    throw cause;
  }
  const signInAttempts = new Map();
  function rateLimit(req) {
    const ip = req.socket.remoteAddress || 'local';
    const now = Date.now();
    const entry = signInAttempts.get(ip);
    if (!entry || entry.expiresAt <= now) {
      signInAttempts.set(ip, { count: 1, expiresAt: now + 60_000 });
    } else if (++entry.count > 40) {
      throw error(429, 'Bạn thao tác đăng nhập quá nhanh. Hãy thử lại sau một phút.');
    }
    if (signInAttempts.size > 1000)
      for (const [address, attempt] of signInAttempts)
        if (attempt.expiresAt <= now) signInAttempts.delete(address);
  }

  function requireUser(req, role) {
    const user = auth.getUser(req);
    if (!user) throw error(401, 'Vui lòng đăng nhập để tiếp tục.');
    if (role && user.role !== role)
      throw error(403, 'Tài khoản không có quyền dùng chức năng này.');
    return user;
  }

  async function route(req, res, url) {
    store.refreshSemester();
    const method = req.method;
    const pathname = url.pathname;
    if (method === 'GET' && pathname === '/api/health')
      return json(res, 200, {
        ok: true,
        version: '2.0.0',
        storage: 'SQLite',
        ruleVersion: RULE_VERSION,
      });
    if (method === 'GET' && pathname === '/api/session')
      return json(res, 200, auth.sessionData(req));
    if (method === 'POST' && pathname === '/api/auth/demo') {
      rateLimit(req);
      return json(res, 200, await auth.demoLogin(req, res, await readJson(req)));
    }
    if (method === 'POST' && pathname === '/api/auth/logout')
      return json(res, 200, auth.logout(req, res) ?? { ok: true });
    if (method === 'GET' && ['/auth/google', '/auth/gmail'].includes(pathname)) {
      rateLimit(req);
      if (pathname === '/auth/google') return auth.startGoogle(req, res);
      return auth.startGmail(req, res);
    }
    if (method === 'GET' && pathname === '/auth/google/callback')
      return auth.finishGoogle(req, res, url);
    if (method === 'GET' && pathname === '/auth/gmail/callback')
      return auth.finishGmail(req, res, url);
    if (method === 'GET' && pathname === '/api/catalog') {
      requireUser(req);
      return json(res, 200, { ...store.getCatalog(), settings: store.getSettings() });
    }
    if (method === 'PUT' && pathname === '/api/rules') {
      requireUser(req, 'COORDINATOR');
      return json(res, 200, store.updateRules(await readJson(req)));
    }
    if (pathname.startsWith('/api/coordinator/')) {
      const actor = requireUser(req, 'COORDINATOR');
      const query = Object.fromEntries(url.searchParams);
      if (method === 'GET' && pathname === '/api/coordinator/semesters')
        return json(res, 200, store.semesterList());
      if (method === 'POST' && pathname === '/api/coordinator/semesters')
        return json(res, 200, store.manageSemester(await readJson(req), actor.email));
      if (method === 'GET' && pathname === '/api/coordinator/assessment-roster')
        return json(res, 200, store.assessmentRoster(query.semesterId));
      const assessment = /^\/api\/coordinator\/assessments\/([^/]+)$/.exec(pathname);
      if (assessment && method === 'GET')
        return json(
          res,
          200,
          store.getAssessment(decodeURIComponent(assessment[1]), query.semesterId),
        );
      if (assessment && method === 'PUT')
        return json(
          res,
          200,
          store.saveAssessment(decodeURIComponent(assessment[1]), await readJson(req)),
        );
      if (method === 'POST' && pathname === '/api/coordinator/manual-entries')
        return json(res, 201, store.addManualEntry(await readJson(req), actor.email));
      if (method === 'GET' && pathname === '/api/coordinator/overview')
        return json(res, 200, store.overview(query));
      if (method === 'GET' && pathname === '/api/coordinator/group-suggestion')
        return json(res, 200, store.groupSuggestionDetails(query));
      if (method === 'GET' && pathname === '/api/coordinator/reports.xlsx') {
        const groups = store.report(query.group, query.semesterId);
        const done = metrics.start();
        let bytes;
        try {
          bytes = await fetchReport(
            options.reportUrl || process.env.REPORT_SERVICE_URL || 'http://127.0.0.1:3031',
            groups,
            options.reportSocket,
          );
          done(true);
        } catch (err) {
          done(false);
          throw err;
        }
        return download(
          res,
          bytes,
          'tdtu-drl-' +
            (query.group
              ? 'nhom-' +
                (['Kém', 'Yếu', 'Trung bình', 'Khá', 'Tốt', 'Xuất sắc', 'Không đánh giá'].indexOf(
                  query.group,
                ) +
                  1)
              : 'bao-cao-tong') +
            '.xlsx',
        );
      }
      const template =
        /^\/api\/coordinator\/templates\/(students|results|attendance|manual|exception)\.xlsx$/.exec(
          pathname,
        );
      if (method === 'GET' && template) {
        const kind = template[1];
        return download(
          res,
          await makeTemplate(kind, store.getCatalog().faculties, store.getCatalog()),
          'mau-' + kind + '.xlsx',
        );
      }
      const manual = /^\/api\/coordinator\/import\/(manual|exception)$/.exec(pathname);
      if (method === 'POST' && manual) {
        const kind = manual[1];
        return json(
          res,
          200,
          store.importManualEntries(
            await parseWorkbook(await readJson(req), kind),
            kind,
            query.semesterId,
            actor.email,
          ),
        );
      }
      if (method === 'POST' && pathname === '/api/coordinator/import/students')
        return json(
          res,
          200,
          store.importStudents(
            await parseWorkbook(await readJson(req), 'students'),
            query.semesterId,
          ),
        );
      if (method === 'POST' && pathname === '/api/coordinator/import/results')
        return json(
          res,
          200,
          store.importResults(
            await parseWorkbook(await readJson(req), 'results'),
            undefined,
            query.semesterId,
          ),
        );
      if (method === 'GET' && pathname === '/api/coordinator/activities')
        return json(res, 200, store.activities());
      if (method === 'POST' && pathname === '/api/coordinator/activities/preview')
        return json(res, 200, store.previewActivity(await readJson(req)));
      if (method === 'POST' && pathname === '/api/coordinator/activities')
        return json(res, 201, store.createActivity(await readJson(req)));
      const activityTime = /^\/api\/coordinator\/activities\/([^/]+)\/time$/.exec(pathname);
      if (method === 'PUT' && activityTime)
        return json(res, 200, store.setActivityTime(activityTime[1], await readJson(req)));
      const attendance = /^\/api\/coordinator\/activities\/([^/]+)\/attendance$/.exec(pathname);
      if (method === 'POST' && attendance)
        return json(
          res,
          200,
          store.importResults(
            await parseWorkbook(await readJson(req), 'attendance'),
            attendance[1],
            query.semesterId,
          ),
        );
    }
    if (pathname.startsWith('/api/student/')) {
      const user = requireUser(req, 'STUDENT');
      const mssv = user.studentId;
      if (method === 'GET' && pathname === '/api/student/overview')
        return json(res, 200, store.studentOverview(mssv, url.searchParams.get('semesterId')));
      if (method === 'GET' && pathname === '/api/student/activities')
        return json(res, 200, store.studentActivities(mssv));
      const note = /^\/api\/student\/notes\/([^/]+)$/.exec(pathname);
      if (method === 'PUT' && note) {
        const { selected } = await readJson(req);
        if (typeof selected !== 'boolean') throw error(400, 'Hãy chọn trạng thái ghi chú.');
        return json(res, 200, store.setNote(mssv, note[1], selected));
      }
      if (method === 'GET' && pathname === '/api/student/schedule')
        return json(res, 200, store.getSchedule(mssv, url.searchParams.get('week') || undefined));
      if (method === 'PUT' && pathname === '/api/student/schedule')
        return json(res, 200, store.setSchedule(mssv, await readJson(req)));
      if (method === 'POST' && pathname === '/api/student/schedule/image-preview') {
        const input = await readJson(req);
        if (typeof input?.week !== 'string' || !input.week)
          throw error(400, 'Chọn tuần sẽ áp dụng.');
        const { week } = store.getSchedule(mssv, input.week);
        return json(res, 200, { week, cells: await analyzeTimetable(input) });
      }
      if (method === 'PUT' && pathname === '/api/student/schedule/image-apply')
        return json(res, 200, store.applyScheduleImage(mssv, await readJson(req)));
      if (method === 'POST' && pathname === '/api/student/schedule/clear-week')
        return json(res, 200, store.clearScheduleWeek(mssv, await readJson(req)));
      if (method === 'GET' && pathname === '/api/student/reminders')
        return json(res, 200, await reminders.checkStatus(user));
      if (method === 'PUT' && pathname === '/api/student/reminders')
        return json(res, 200, reminders.setEnabled(user, (await readJson(req)).enabled));
      if (method === 'PUT' && pathname === '/api/student/reminders/schedule')
        return json(res, 200, reminders.saveSchedule(user, await readJson(req)));
      if (method === 'POST' && pathname === '/api/student/reminders/mock-connect')
        return json(res, 200, reminders.connectMock(user));
    }
    if (method === 'GET') {
      const asset =
        assets.get(pathname) ||
        (/^\/regulations\/page-(0[1-9]|10)\.png$/.test(pathname)
          ? ['public' + pathname, 'image/png']
          : null);
      if (asset)
        return send(res, 200, await readFile(path.join(ROOT, asset[0])), {
          'Content-Type': asset[1],
        });
    }
    throw error(404, 'Không tìm thấy đường dẫn.');
  }

  const server = http.createServer(
    { maxHeaderSize: 16_384, requestTimeout: 30_000, headersTimeout: 15_000 },
    async (req, res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'same-origin');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      );
      let url;
      const callbackErrors = {
        '/auth/google/callback': 'authError',
        '/auth/gmail/callback': 'gmailError',
        '/auth/google': 'authError',
        '/auth/gmail': 'gmailError',
      };
      try {
        if (req.method === 'GET' && req.url === '/metrics') {
          if (!local && (req.headers.host !== 'app:3020' || req.headers['x-forwarded-for'])) {
            return json(res, 404, { error: 'Not found' });
          }
          return metrics.send(res);
        }
        const boundPort = server.address()?.port ?? config.port;
        const localOrigins = LOOPBACK.map((host) => 'http://' + host + ':' + boundPort);
        const allowedOrigins = local ? [base.origin, ...localOrigins] : [base.origin];
        if (!allowedOrigins.some((origin) => new URL(origin).host === req.headers.host))
          throw error(403, 'Hãy mở đúng địa chỉ được cấu hình trong BASE_URL.');
        url = new URL(req.url, base);
        if (url.origin !== base.origin || !req.url.startsWith('/'))
          throw error(400, 'Đường dẫn không hợp lệ.');
        if (
          req.method !== 'GET' &&
          (req.headers['sec-fetch-site'] === 'cross-site' ||
            (req.headers.origin && !allowedOrigins.includes(req.headers.origin)))
        )
          throw error(403, 'Yêu cầu khác nguồn đã bị từ chối.');
        if (
          url.pathname.startsWith('/auth/') &&
          req.headers.host !== base.host &&
          (config.googleClientId || config.gmailClientId)
        )
          return send(res, 303, '', { Location: base.origin + url.pathname + url.search });
        await route(req, res, url);
      } catch (cause) {
        if (res.writableEnded || res.destroyed) return;
        const status =
          Number.isInteger(cause.status) && cause.status >= 400 && cause.status < 600
            ? cause.status
            : 500;
        const message =
          status < 500 || cause.code === 'REPORT_UNAVAILABLE'
            ? cause.message
            : 'Ứng dụng gặp lỗi. Hãy thử lại hoặc kiểm tra cửa sổ máy chủ.';
        if (status >= 500)
          console.error('[ver2]', cause.name, cause.code || '', url?.pathname || '');
        const errorQuery =
          req.method === 'GET' &&
          (cause.oauthPurpose === 'gmail' ? 'gmailError' : callbackErrors[url?.pathname]);
        if (errorQuery)
          return send(res, 303, '', {
            Location: '/?' + errorQuery + '=' + encodeURIComponent(message),
          });
        json(res, status, {
          error: message,
          ...(status < 500 && cause.details ? { details: cause.details } : {}),
        });
      }
    },
  );

  if (options.startReminders !== false) reminders.start();
  return {
    dbPath,
    server,
    config,
    store,
    auth,
    reminders,
    async close() {
      await reminders.stop();
      await new Promise((resolve) => server.close(resolve));
      auth.close?.();
      store.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const app = await createApp();
    let closing = false;
    const close = async () => {
      if (closing) return;
      closing = true;
      await app.close();
    };
    app.server.once('error', (cause) => {
      console.error('Không mở được máy chủ:', cause.message);
      process.exitCode = 1;
      void close();
    });
    app.server.listen(app.config.port, app.config.host, () => {
      console.log('TDTU ĐRL ver2 __ ' + app.config.baseUrl);
      console.log('SQLite __ ' + (app.config.demoEnabled ? 'Dữ liệu demo' : 'Google OAuth'));
      console.log('Tệp SQLite __ ' + app.dbPath);
      console.log('Học kỳ __ ' + app.store.getSettings().semester.name);
    });
    process.once('SIGINT', close);
    process.once('SIGTERM', close);
  } catch (cause) {
    console.error('Không khởi động được:', cause.message);
    process.exitCode = 1;
  }
}
