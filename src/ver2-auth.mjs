import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

const loginCookie = 'tdtu_drl_v2_login';
const gmailCookie = 'tdtu_drl_v2_gmail';
const sessionCookie = 'tdtu_drl_v2_session';
const loginPath = '/auth/google/callback';
const gmailPath = '/auth/gmail/callback';
const sessionLifetime = 8 * 60 * 60 * 1000;
const attemptLifetime = 10 * 60 * 1000;
const studentDomain = 'student.tdtu.edu.vn';
const schoolDomains = new Set([studentDomain, 'tdtu.edu.vn']);
const identityScopes = ['openid', 'email'];
export const gmailScope = 'https://www.googleapis.com/auth/gmail.send';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function token() {
  return randomBytes(32).toString('base64url');
}

function equalTokens(first, second) {
  if (typeof first !== 'string' || typeof second !== 'string') return false;
  const a = Buffer.from(first);
  const b = Buffer.from(second);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readCookie(req, name) {
  const raw = req.headers?.cookie;
  if (typeof raw !== 'string' || raw.length > 16_384) return null;
  const matches = raw
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
  const value = matches.length === 1 ? matches[0].slice(name.length + 1) : '';
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

export function parseBaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('BASE_URL phải là địa chỉ gốc HTTP hoặc HTTPS hợp lệ.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.href !== `${url.origin}/`)
    throw new Error('BASE_URL phải là địa chỉ gốc HTTP hoặc HTTPS, không kèm đường dẫn.');
  return url;
}

export function gmailClientConfig(config) {
  if (config.gmailClientId || config.gmailClientSecret) {
    if (!config.gmailClientId || !config.gmailClientSecret)
      throw new Error('Hãy cấu hình cả GMAIL_CLIENT_ID và GMAIL_CLIENT_SECRET.');
    return { clientId: config.gmailClientId, clientSecret: config.gmailClientSecret };
  }
  return { clientId: config.googleClientId, clientSecret: config.googleClientSecret };
}

function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)
    ? email
    : '';
}

function studentUser(profile, email, provider) {
  return {
    id: profile.mssv,
    studentId: profile.mssv,
    mssv: profile.mssv,
    name: profile.name,
    faculty: profile.faculty,
    facultyId: profile.facultyId,
    email,
    role: 'STUDENT',
    provider,
  };
}

function coordinatorUser(email, provider, name = 'Điều phối viên') {
  return {
    id: provider === 'demo' ? 'demo-coordinator' : email,
    studentId: null,
    name,
    email,
    role: 'COORDINATOR',
    provider,
  };
}

export function createVer2Auth({
  store,
  config,
  reminders,
  makeClient = (options) => new OAuth2Client(options),
}) {
  const base = parseBaseUrl(config.baseUrl || 'http://localhost:3000');
  const secure = base.protocol === 'https:';
  const authAudience = String(config.authAudience ?? 'external')
    .trim()
    .toLowerCase();
  if (authAudience !== 'internal' && authAudience !== 'external')
    throw new Error('GOOGLE_AUTH_AUDIENCE phải là internal hoặc external.');
  const coordinators = new Set((config.coordinatorEmails || []).map(emailAddress).filter(Boolean));
  const demoEnabled = config.demoEnabled === true;
  const demoIds = config.demoStudentIds ?? ['3456h003', '523h0082'];
  const googleClient =
    config.googleClientId && config.googleClientSecret
      ? makeClient(
          {
            clientId: config.googleClientId,
            clientSecret: config.googleClientSecret,
            redirectUri: `${base.origin}${loginPath}`,
          },
          'login',
        )
      : null;
  const gmailOptions = gmailClientConfig(config);
  const sharedGmailCallback = !config.gmailClientId;
  const gmailCallbackPath = sharedGmailCallback ? loginPath : gmailPath;
  const gmailClient =
    config.reminderMode === 'gmail' &&
    googleClient &&
    gmailOptions.clientId &&
    gmailOptions.clientSecret
      ? makeClient({ ...gmailOptions, redirectUri: `${base.origin}${gmailCallbackPath}` }, 'gmail')
      : null;
  const sessions = new Map();
  const attempts = new Map();

  function cookie(res, name, value, maxAge) {
    const existing = res.getHeader('Set-Cookie');
    const header = `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
    res.setHeader('Set-Cookie', [
      ...(Array.isArray(existing) ? existing : existing ? [String(existing)] : []),
      header,
    ]);
  }

  function prune() {
    const now = Date.now();
    for (const [key, session] of sessions) if (session.expiresAt <= now) sessions.delete(key);
    for (const [key, attempt] of attempts) if (attempt.expiresAt <= now) attempts.delete(key);
  }

  function session(req) {
    const key = readCookie(req, sessionCookie);
    const current = sessions.get(key);
    if (current?.expiresAt <= Date.now()) {
      sessions.delete(key);
      return null;
    }
    return current || null;
  }

  function getUser(req) {
    const current = session(req);
    if (!current) return null;
    if (current.user.role === 'COORDINATOR') return current.user;
    const profile = store.getStudent(current.user.studentId);
    return profile ? studentUser(profile, current.user.email, current.user.provider) : null;
  }

  function demoUsers() {
    if (!demoEnabled) return [];
    const students = [...new Set(demoIds.map((id) => String(id).trim().toLowerCase()))]
      .map((id) => store.getStudent(id))
      .filter(Boolean)
      .map((profile) => studentUser(profile, `${profile.mssv}@${studentDomain}`, 'demo'));
    return [coordinatorUser('dieu-phoi-vien@demo.tdtu.edu.vn', 'demo'), ...students];
  }

  function snapshot(user) {
    return {
      user,
      auth: {
        authAudience,
        googleConfigured: Boolean(googleClient),
        demoEnabled,
        gmailConfigured: Boolean(gmailClient),
      },
      demoUsers: demoUsers(),
    };
  }

  function createSession(req, res, user, sub = null) {
    prune();
    sessions.delete(readCookie(req, sessionCookie));
    const key = token();
    sessions.set(key, { user, sub, expiresAt: Date.now() + sessionLifetime });
    cookie(res, sessionCookie, key, sessionLifetime / 1000);
  }

  function demoLogin(req, res, { userId } = {}) {
    if (!demoEnabled) throw fail(403, 'Đăng nhập minh họa đang tắt.');
    const user = demoUsers().find((item) => item.id === userId);
    if (!user) throw fail(403, 'Vui lòng chọn tài khoản minh họa hợp lệ.');
    createSession(req, res, user);
    return snapshot(user);
  }

  function logout(req, res) {
    sessions.delete(readCookie(req, sessionCookie));
    for (const name of [sessionCookie, loginCookie, gmailCookie]) cookie(res, name, '', 0);
    const bindings = [readCookie(req, loginCookie), readCookie(req, gmailCookie)].filter(Boolean);
    for (const [state, attempt] of attempts)
      if (bindings.includes(attempt.binding)) attempts.delete(state);
    return { ok: true };
  }

  function gmailIdentity(req) {
    const current = session(req);
    const user = getUser(req);
    if (!user) throw fail(401, 'Vui lòng đăng nhập bằng tài khoản Google.');
    if (user.role !== 'STUDENT' || user.provider !== 'google' || !current.sub)
      throw fail(403, 'Hãy cấp quyền Gmail bằng tài khoản Google Sinh viên đang đăng nhập.');
    return { user, sub: current.sub, sessionToken: readCookie(req, sessionCookie) };
  }

  function redirect(res, target) {
    res.writeHead(303, { Location: target, 'Cache-Control': 'no-store' });
    res.end();
  }

  function start(req, res, client, cookieName) {
    const gmail = cookieName === gmailCookie;
    if (!client)
      throw fail(
        400,
        gmail
          ? 'Gmail chưa được cấu hình trên máy chủ.'
          : 'Đăng nhập Google chưa được cấu hình trên máy chủ.',
      );
    const identity = gmail ? gmailIdentity(req) : null;
    prune();
    const previous = readCookie(req, cookieName);
    for (const [state, attempt] of attempts)
      if (previous && attempt.binding === previous) attempts.delete(state);
    while (attempts.size >= 1000) attempts.delete(attempts.keys().next().value);
    const state = token();
    const binding = token();
    const nonce = token();
    const verifier = token();
    attempts.set(state, {
      binding,
      nonce,
      verifier,
      cookieName,
      identity,
      expiresAt: Date.now() + attemptLifetime,
    });
    cookie(res, cookieName, binding, attemptLifetime / 1000);
    redirect(
      res,
      client.generateAuthUrl({
        scope: gmail ? [...identityScopes, gmailScope] : [...identityScopes, 'profile'],
        access_type: gmail ? 'offline' : 'online',
        prompt: gmail ? 'consent' : 'select_account',
        ...(identity ? { login_hint: identity.user.email } : {}),
        ...(!gmail && authAudience === 'internal' ? { hd: '*' } : {}),
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        state,
        nonce,
      }),
    );
  }

  async function finish(req, res, callback, client, clientId, cookieName) {
    const gmail = cookieName === gmailCookie;
    if (!client)
      throw fail(
        400,
        gmail
          ? 'Gmail chưa được cấu hình trên máy chủ.'
          : 'Đăng nhập Google chưa được cấu hình trên máy chủ.',
      );
    const url = callback instanceof URL ? callback : new URL(callback, base);
    const states = url.searchParams.getAll('state');
    const attempt = attempts.get(states[0]);
    if (
      states.length !== 1 ||
      !attempt ||
      attempt.cookieName !== cookieName ||
      attempt.expiresAt <= Date.now() ||
      !equalTokens(attempt.binding, readCookie(req, cookieName))
    )
      throw fail(400, 'Phiên xác thực Google đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.');
    attempts.delete(states[0]);
    cookie(res, cookieName, '', 0);
    if (url.searchParams.has('error'))
      throw fail(
        400,
        gmail
          ? 'Bạn chưa cấp quyền gửi Gmail. Bạn có thể kết nối lại trong Thông báo.'
          : 'Đăng nhập Google chưa hoàn tất. Vui lòng thử lại.',
      );
    const codes = url.searchParams.getAll('code');
    if (codes.length !== 1 || !codes[0] || codes[0].length > 4096)
      throw fail(400, 'Google chưa cung cấp mã xác thực hợp lệ.');

    let claims, tokens;
    try {
      ({ tokens } = await client.getToken({ code: codes[0], codeVerifier: attempt.verifier }));
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
      claims = ticket.getPayload();
    } catch {
      throw fail(400, 'Không thể xác minh tài khoản Google. Vui lòng thử lại.');
    }
    const email = emailAddress(claims?.email);
    if (
      !claims ||
      !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) ||
      claims.aud !== clientId ||
      typeof claims.sub !== 'string' ||
      !claims.sub ||
      claims.email_verified !== true ||
      !Number.isFinite(claims.exp) ||
      claims.exp * 1000 <= Date.now() ||
      !equalTokens(claims.nonce, attempt.nonce) ||
      !email
    )
      throw fail(403, 'Google chưa xác minh được địa chỉ email của tài khoản này.');

    if (gmail) {
      const identity = gmailIdentity(req);
      if (
        identity.sessionToken !== attempt.identity.sessionToken ||
        claims.sub !== identity.sub ||
        email !== identity.user.email
      )
        throw fail(403, 'Hãy cấp quyền bằng đúng tài khoản Google Sinh viên đang đăng nhập.');
      if (typeof tokens.scope !== 'string' || !tokens.scope.split(/\s+/).includes(gmailScope))
        throw fail(403, 'Hãy cấp quyền gửi Gmail để nhận email nhắc.');
      reminders.connectGoogle(identity.user, {
        sub: claims.sub,
        email,
        refreshToken: tokens.refresh_token,
      });
      return redirect(res, '/?gmailConnected=1');
    }

    const [mssv, domain] = email.split('@');
    const hostedDomain = String(claims.hd ?? '')
      .trim()
      .toLowerCase();
    const schoolWorkspace = schoolDomains.has(domain) && schoolDomains.has(hostedDomain);
    if (authAudience === 'internal' && !schoolWorkspace)
      throw fail(403, 'Ứng dụng chỉ dành cho tài khoản Google Workspace TDTU được phép.');
    if (coordinators.has(email) && (domain === 'gmail.com' || hostedDomain)) {
      const name =
        typeof claims.name === 'string' && claims.name.trim()
          ? claims.name.trim()
          : 'Điều phối viên';
      createSession(req, res, coordinatorUser(email, 'google', name), claims.sub);
      return redirect(res, '/');
    }
    if (domain !== studentDomain || !schoolWorkspace)
      throw fail(
        403,
        'Vui lòng sử dụng email Sinh viên @student.tdtu.edu.vn đã xác minh hoặc tài khoản Điều phối viên được cấp quyền.',
      );
    const profile = store.getStudent(mssv);
    if (!profile)
      throw fail(
        403,
        'MSSV chưa có trong danh sách. Vui lòng liên hệ Nhà trường để kiểm tra và bổ sung hồ sơ.',
      );
    const user = studentUser(profile, email, 'google');
    reminders.observeLogin(user, claims.sub);
    createSession(req, res, user, claims.sub);
    return redirect(res, '/');
  }

  async function finishGoogle(req, res, callback) {
    const url = callback instanceof URL ? callback : new URL(callback, base);
    const states = url.searchParams.getAll('state');
    if (
      sharedGmailCallback &&
      states.length === 1 &&
      attempts.get(states[0])?.cookieName === gmailCookie
    ) {
      try {
        return await finish(req, res, url, gmailClient, gmailOptions.clientId, gmailCookie);
      } catch (cause) {
        cause.oauthPurpose = 'gmail';
        throw cause;
      }
    }
    return finish(req, res, url, googleClient, config.googleClientId, loginCookie);
  }

  return {
    getUser,
    sessionData: (req) => snapshot(getUser(req)),
    demoLogin,
    logout,
    startGoogle: (req, res) => start(req, res, googleClient, loginCookie),
    finishGoogle,
    startGmail: (req, res) => start(req, res, gmailClient, gmailCookie),
    finishGmail: (req, res, url) =>
      finish(
        req,
        res,
        url,
        sharedGmailCallback ? null : gmailClient,
        gmailOptions.clientId,
        gmailCookie,
      ),
    close: () => {
      sessions.clear();
      attempts.clear();
    },
  };
}
