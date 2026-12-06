import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { mondayOf, vietnamLocalTime } from './activity-time.mjs';
import { gmailClientConfig, gmailScope } from './ver2-auth.mjs';

const googleTokenUrl = 'https://oauth2.googleapis.com/token';
const gmailSendUrl = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const studentDomain = 'student.tdtu.edu.vn';
const statusCheckInterval = 10 * 60 * 1000;
const defaultSchedule = { weekday: 7, time: '20:00' };

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function reminderSlot(now) {
  const [date, time] = vietnamLocalTime(new Date(now).toISOString()).split('T');
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
  return { weekday, time, week: mondayOf(date) };
}

function scheduleIsDue(schedule, slot) {
  return schedule.weekday === slot.weekday && schedule.time <= slot.time;
}

export function reminderWeek(now, schedule = defaultSchedule) {
  const slot = reminderSlot(now);
  return scheduleIsDue(schedule, slot) ? slot.week : null;
}

function credentialKey(configuredKey, secret) {
  if (!configuredKey) {
    return Buffer.from(hkdfSync('sha256', secret, 'TDTU ĐRL ver2', 'Gmail refresh token', 32));
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(configuredKey))
    throw new Error('REMINDER_TOKEN_KEY phải là khóa 32 byte ở định dạng base64url.');
  return Buffer.from(configuredKey, 'base64url');
}

function credentialContext({ studentId, sub, email }) {
  return Buffer.from(JSON.stringify([studentId, sub, email]));
}

function seal(key, context, refreshToken) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(credentialContext(context));
  const encrypted = Buffer.concat([cipher.update(refreshToken, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

function unseal(key, context) {
  const [iv, tag, encrypted] = context.credential
    .split('.')
    .map((part) => Buffer.from(part, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(credentialContext(context));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

function needsReconnect() {
  return Object.assign(new Error('Quyền gửi Gmail cần được kết nối lại.'), { reconnect: true });
}

function messageFor(recipient) {
  const subject = 'TDTU ĐRL __ Nhắc điểm rèn luyện';
  const lines = [
    `Chào ${recipient.name},`,
    '',
    'Điểm chính thức của bạn đang dưới 20 ở các nội dung sau:',
    ...recipient.missing.map(({ name, points }) => `• ${name} — ${points}/20 điểm.`),
  ];
  if (recipient.activities.length) {
    lines.push('', 'Hoạt động đang mở đăng ký phù hợp với Khoa và nội dung bạn còn thiếu:');
    const groups = new Map();
    for (const activity of recipient.activities) {
      const name = activity.groupName || activity.categoryId;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(activity);
    }
    for (const [name, activities] of groups) {
      lines.push('', name);
      for (const { title, facebookUrl, rate, explanation } of activities)
        lines.push(`• ${rate || title}`, ...(explanation ? [explanation] : []), facebookUrl);
    }
  }
  if (recipient.pioneerNote) lines.push('', recipient.pioneerNote);
  lines.push('', 'Bạn có thể thay đổi cài đặt nhắc email trong mục Thông báo của TDTU ĐRL.');
  return { from: recipient.email, to: recipient.email, subject, text: lines.join('\r\n') };
}

function rawMessage({ from, to, subject, text }) {
  const body =
    Buffer.from(text)
      .toString('base64')
      .match(/.{1,76}/g)
      ?.join('\r\n') ?? '';
  const lines = [
    `Date: ${new Date().toUTCString()}`,
    `From: <${from}>`,
    `To: <${to}>`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ];
  return Buffer.from(lines.join('\r\n')).toString('base64url');
}

async function refreshGmailAccessToken(options, refreshToken, fetchImpl, timeout) {
  const response = await fetchImpl(googleTokenUrl, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: options.clientId,
      client_secret: options.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(timeout),
  });
  const data = await response.json().catch(() => null);
  if (['invalid_grant', 'invalid_token'].includes(data?.error)) throw needsReconnect();
  if (!response.ok || typeof data?.access_token !== 'string' || !data.access_token)
    throw new Error('Google không cấp được mã truy cập Gmail.');
  if (typeof data.scope === 'string' && !data.scope.split(/\s+/).includes(gmailScope))
    throw needsReconnect();
  return data.access_token;
}

async function sendWithGmail(options, message, fetchImpl) {
  const token = await refreshGmailAccessToken(options, message.refreshToken, fetchImpl, 20_000);
  const response = await fetchImpl(gmailSendUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: rawMessage(message) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return;
  const data = await response.json().catch(() => null);
  const reasons = [...(data?.error?.errors || []), ...(data?.error?.details || [])].map(
    (item) => item.reason,
  );
  if (
    response.status === 401 ||
    reasons.includes('insufficientPermissions') ||
    reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')
  )
    throw needsReconnect();
  throw new Error('Gmail không chấp nhận email nhắc.');
}

export function createReminders({
  store,
  config,
  send,
  clock = () => new Date(),
  fetchImpl = fetch,
}) {
  const mode = config.reminderMode ?? 'off';
  if (!['off', 'mock', 'gmail'].includes(mode))
    throw new Error('REMINDER_MODE phải là off, mock hoặc gmail.');
  const options = gmailClientConfig(config);
  const gmailConfigured =
    mode === 'gmail' &&
    Boolean(
      options.clientId &&
      options.clientSecret &&
      config.googleClientId &&
      config.googleClientSecret,
    );
  const key = gmailConfigured ? credentialKey(config.reminderTokenKey, options.clientSecret) : null;
  const deliver =
    send ??
    ((message) =>
      mode === 'gmail' ? sendWithGmail(options, message, fetchImpl) : Promise.resolve());
  const statusChecks = new Map();
  let interval;
  let pending;

  function requireStudent(user) {
    if (user?.role !== 'STUDENT' || !user.studentId)
      throw fail(403, 'Cài đặt email nhắc dành cho Sinh viên.');
    return user.studentId;
  }

  function status(user) {
    const record = store.getReminder(requireStudent(user));
    const configured = mode === 'mock' || (gmailConfigured && user.provider === 'google');
    return {
      enabled: configured && record.enabled,
      connection: configured && record.kind === mode ? record.connection : 'disconnected',
      mode,
      configured,
      weekday: record.weekday,
      time: record.time,
    };
  }

  async function checkStatus(user) {
    const saved = status(user);
    if (mode !== 'gmail' || saved.connection !== 'connected') return saved;
    const record = store.getReminder(user.studentId);
    const now = new Date(clock()).getTime();
    const prior = statusChecks.get(record.studentId);
    if (
      prior &&
      prior.credential === record.credential &&
      (prior.pending || prior.nextCheck > now)
    ) {
      await prior.pending;
      return status(user);
    }

    let refreshToken;
    try {
      refreshToken = unseal(key, record);
    } catch {
      recordReconnect(record);
      return status(user);
    }

    const check = { credential: record.credential, nextCheck: now + statusCheckInterval };
    check.pending = refreshGmailAccessToken(options, refreshToken, fetchImpl, 4_000)
      .catch((error) => {
        if (error?.reconnect) recordReconnect(record);
      })
      .finally(() => {
        check.pending = null;
      });
    statusChecks.set(record.studentId, check);
    await check.pending;
    return status(user);
  }

  function setEnabled(user, enabled) {
    const studentId = requireStudent(user);
    if (typeof enabled !== 'boolean') throw fail(400, 'Trạng thái nhắc email không hợp lệ.');
    if (mode === 'gmail' && user.provider !== 'google')
      throw fail(403, 'Vui lòng đăng nhập bằng tài khoản Google Sinh viên để cài đặt Gmail.');
    if (enabled && mode !== 'mock' && !gmailConfigured)
      throw fail(400, 'Email nhắc chưa được cấu hình trên máy chủ.');
    store.saveReminder(studentId, { enabled });
    return status(user);
  }

  function saveSchedule(user, { weekday, time } = {}) {
    const studentId = requireStudent(user);
    if (
      !Number.isInteger(weekday) ||
      weekday < 1 ||
      weekday > 7 ||
      typeof time !== 'string' ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
    )
      throw fail(400, 'Chọn ngày trong tuần và giờ Việt Nam theo định dạng HH:mm.');
    store.saveReminder(studentId, { weekday, time });
    return status(user);
  }

  function connectMock(user) {
    const studentId = requireStudent(user);
    if (mode !== 'mock') throw fail(403, 'Kết nối Gmail giả lập đang tắt.');
    store.saveReminder(studentId, {
      connection: 'connected',
      kind: 'mock',
      sub: null,
      email: `${studentId}@${studentDomain}`,
      credential: null,
    });
    return status(user);
  }

  function connectGoogle(user, { sub, email, refreshToken }) {
    const studentId = requireStudent(user);
    if (
      !gmailConfigured ||
      user.provider !== 'google' ||
      email !== user.email ||
      email !== `${studentId}@${studentDomain}`
    )
      throw fail(403, 'Hãy cấp quyền Gmail bằng đúng tài khoản Google Sinh viên đang đăng nhập.');
    const prior = store.getReminder(studentId);
    const sameAccount =
      prior.kind === 'gmail' &&
      prior.connection === 'connected' &&
      prior.sub === sub &&
      prior.email === email;
    let credential =
      typeof refreshToken === 'string' && refreshToken
        ? seal(key, { studentId, sub, email }, refreshToken)
        : null;
    if (!credential && sameAccount && prior.credential) {
      try {
        unseal(key, prior);
        credential = prior.credential;
      } catch {
        // A token encrypted before a key change requires renewed consent.
      }
    }
    if (!credential)
      throw fail(
        403,
        'Google chưa cấp quyền gửi khi bạn không mở ứng dụng. Vui lòng cấp lại quyền Gmail.',
      );
    store.saveReminder(studentId, {
      connection: 'connected',
      kind: 'gmail',
      sub,
      email,
      credential,
    });
    return status(user);
  }

  function observeLogin(user, sub) {
    const record = store.getReminder(requireStudent(user));
    if (
      record.kind === 'gmail' &&
      record.connection === 'connected' &&
      (record.sub !== sub || record.email !== user.email)
    )
      recordReconnect(record);
  }

  function recordReconnect(record) {
    const updated = store.saveReminder(
      record.studentId,
      { connection: 'reconnect', credential: null },
      record.credential,
    );
    if (updated) statusChecks.delete(record.studentId);
    return updated;
  }

  async function processDue(now) {
    const slot = reminderSlot(now);
    const { week } = slot;
    const result = { week, sent: 0, reconnect: 0, failed: 0 };
    if (mode !== 'mock' && !gmailConfigured) return result;
    for (const recipient of store.listReminderRecipients(now, slot)) {
      if (recipient.kind !== mode || recipient.email !== `${recipient.studentId}@${studentDomain}`)
        continue;
      const current = store.getReminder(recipient.studentId);
      if (
        !current.enabled ||
        !scheduleIsDue(current, slot) ||
        current.connection !== 'connected' ||
        current.kind !== mode ||
        current.credential !== recipient.credential
      )
        continue;
      let refreshToken;
      if (mode === 'gmail') {
        try {
          refreshToken = unseal(key, recipient);
        } catch {
          recordReconnect(recipient);
          result.reconnect++;
          continue;
        }
      }
      const { weekday, time } = current;
      if (!store.claimReminder(recipient.studentId, week, recipient.credential, { weekday, time }))
        continue;
      try {
        await deliver({
          ...messageFor(recipient),
          mode,
          ...(refreshToken ? { refreshToken } : {}),
        });
        result.sent++;
      } catch (error) {
        if (error?.reconnect && mode === 'gmail') {
          recordReconnect(recipient);
          result.reconnect++;
        } else result.failed++;
      }
    }
    return result;
  }

  function runDue(now = clock()) {
    pending ??= processDue(now).finally(() => {
      pending = null;
    });
    return pending;
  }

  function start() {
    if (interval || (mode !== 'mock' && !gmailConfigured)) return;
    const tick = () =>
      runDue().catch(() => console.warn('TDTU ĐRL: không thể xử lý lịch email nhắc.'));
    interval = setInterval(tick, 30_000).unref();
    tick();
  }

  async function stop() {
    clearInterval(interval);
    interval = null;
    await pending;
  }

  return {
    status,
    checkStatus,
    setEnabled,
    saveSchedule,
    connectMock,
    connectGoogle,
    observeLogin,
    runDue,
    start,
    stop,
  };
}
