const $ = (selector, root = document) => root.querySelector(selector);
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  );

const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  calendar:
    'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2',
  upload: 'M12 16V3 m-5 5 5-5 5 5 M3 15v5a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-5',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  chart: 'M4 3v18h17 M8 16v-5 M13 16V7 M18 16v-8',
  settings: 'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',
  logout: 'M9 3H4v18h5 M14 8l5 4-5 4 M8 12h12',
  arrow: 'M5 12h14 m-6-6 6 6-6 6',
  plus: 'M12 5v14 M5 12h14',
  download: 'M12 3v12 m-5-5 5 5 5-5 M3 16v5h18v-5',
  search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  menu: 'M3 6h18 M3 12h18 M3 18h18',
  book: 'M4 3h6a3 3 0 0 1 3 3v15a3 3 0 0 0-3-3H4z M20 3h-4a3 3 0 0 0-3 3v15a3 3 0 0 1 3-3h4z',
  academic: 'm2 10 10-5 10 5-10 5z M6 12v5a12 12 0 0 0 12 0v-5 M22 10v5',
  community:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  movement: 'm13 2-9 12h7l-1 8 10-12h-7z',
  mail: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M3 7l9 6 9-6',
  left: 'm14 5-7 7 7 7',
  right: 'm10 5 7 7-7 7',
  check: 'm5 12 4 4L19 6',
  lock: 'M7 11V8a5 5 0 1 1 10 0v3 M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2 M12 15v2',
  unlock:
    'M7 11V8a5 5 0 0 1 9-3 M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2 M12 15v2',
  copy: 'M8 8h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2 M3 15V5a2 2 0 0 1 2-2h10',
  bookmark: 'M6 4h12v17l-6-4-6 4z',
};
const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.chart}"></path></svg>`;
const labels = {
  academic: 'Học thuật',
  community: 'Tình nguyện',
  movement: 'Phong trào',
  compliance: 'Chấp hành nội quy',
  pioneer: 'Tiên phong gương mẫu',
  bonus: 'Điểm thưởng',
};
const groups = ['Kém', 'Yếu', 'Trung bình', 'Khá', 'Tốt', 'Xuất sắc', 'Không đánh giá'];
const weekdays = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const number = new Intl.NumberFormat('vi-VN');
const vietnamDateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'short',
});
const dayMonth = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
});
const dateWithYear = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const regulationPdf = '/docs/quy-che-ren-luyen-tdtu.pdf';
const state = {
  session: null,
  catalog: null,
  view: '',
  viewVersion: 0,
  overviewVersion: 0,
  overview: { query: '', faculty: '', group: '', page: 1 },
  overviewTimer: null,
  activityTimer: null,
  activityRequestVersion: 0,
  activityFilters: {},
  assessmentSemester: null,
  assessmentPeriods: [],
  assessmentStudents: [],
  week: null,
  scheduleVersion: 0,
  scheduleSaving: false,
  scheduleSync: false,
  scheduleDrag: null,
  schedule: null,
  timetableDraft: null,
  timetableVersion: 0,
  authError: '',
  gmailMessage: null,
};

const coordinator = () => state.session?.user?.role === 'COORDINATOR';
const roleName = (role) => (role === 'COORDINATOR' ? 'Điều phối viên' : 'Sinh viên');
const pretty = (value) => number.format(Number(value) || 0);
const totalMax = () => state.catalog.settings.maxPoints;
const initials = (name) =>
  String(name || '')
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
const nameForCategory = (id) =>
  state.catalog.categories.find((category) => category.id === id)?.name || labels[id] || '';
const groupLabel = (id) => id;
const timestamp = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : vietnamDateTime.format(date);
};

async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(
      data?.error || data?.message || `Không thể hoàn tất yêu cầu (${response.status}).`,
    );
    error.details = data?.details;
    throw error;
  }
  return data;
}

function safeLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function toast(message, error = false) {
  const item = document.createElement('div');
  item.className = `toast${error ? ' error' : ''}`;
  item.textContent = message;
  $('#toast-region').append(item);
  setTimeout(() => item.remove(), error ? 8000 : 5000);
}

const empty = (message) => `<p class="empty">${escape(message)}</p>`;
const loading = () =>
  '<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Đang tải…</div>';
const pill = (label, tone = '') => `<span class="pill ${tone}">${escape(label)}</span>`;
const download = (path, label, options = '') =>
  `<a href="${path}" class="btn ${options}" download>${icon('download')}${escape(label)}</a>`;
const brand = () => `<a class="brand" href="./" aria-label="TDTU ĐRL – Trang đầu">
  <img src="/tdtu-logo.jpg" width="47" height="47" alt="Logo Đại học Tôn Đức Thắng">
  <span><strong>TDTU ĐRL</strong><small>Điểm rèn luyện sinh viên</small></span></a>`;
const pageHeading = (title, description = '', actions = '') =>
  `<header class="page-head"><div><h1>${escape(title)}</h1>${description ? `<p>${escape(description)}</p>` : ''}</div>${actions ? `<div class="button-row">${actions}</div>` : ''}</header>`;
const formFeedback = () =>
  '<div class="form-error" role="alert"></div><div class="form-result" role="status"></div>';

function viewError(error) {
  return `<section class="card"><div class="card-head"><h2>Không tải được dữ liệu</h2></div>
    <div class="card-body stack"><p class="notice danger" role="alert">${escape(error.message)}</p>
    <div><button type="button" class="btn" data-action="retry-view">Thử lại</button></div></div></section>`;
}

function formError(form, error) {
  const output = $('.form-error', form);
  if (!output) return toast(error.message, true);
  const details = Array.isArray(error.details) ? error.details : [];
  output.innerHTML = `<p>${escape(error.message)}</p>${
    details.length
      ? `<ul>${details.map((item) => `<li>Dòng ${escape(item.row)} — ${escape(item.message || item.reason)}</li>`).join('')}</ul>`
      : ''
  }`;
}

function renderLogin() {
  const { auth, demoUsers = [] } = state.session;
  $('#app').innerHTML = `<main class="login">
    <section class="login-content" aria-labelledby="login-title">
      ${brand()}
      <h1 id="login-title">Đăng nhập</h1>
      <p>Sinh viên sử dụng tài khoản Google do Trường cấp.</p>
      <div class="login-actions">
        ${state.authError ? `<p class="notice danger" role="alert">${escape(state.authError)}</p>` : ''}
        ${
          auth.googleConfigured
            ? '<a class="btn" href="/auth/google"><span class="google-mark" aria-hidden="true">G</span>Tiếp tục với Google</a>'
            : '<button type="button" class="btn" disabled><span class="google-mark" aria-hidden="true">G</span>Tiếp tục với Google</button><p class="small">Đăng nhập Google cần được cấu hình.</p>'
        }
        ${
          auth.demoEnabled && demoUsers.length
            ? `<div class="demo-options"><p>Tài khoản dùng thử</p>
            ${demoUsers
              .map(
                (
                  user,
                ) => `<button class="btn" type="button" data-action="demo-login" data-id="${escape(user.id)}">
              ${icon(user.role === 'COORDINATOR' ? 'grid' : 'academic')}
              <span><strong>${roleName(user.role)}</strong><small>${escape(user.role === 'COORDINATOR' ? user.email || user.id : user.name || user.email || user.id)}</small></span>${icon('arrow')}
            </button>`,
              )
              .join('')}</div>`
            : ''
        }
      </div>
    </section>
    <aside class="login-aside"><div><h2>Theo dõi điểm rèn luyện</h2>
      <p>Xem các nội dung còn thiếu điểm và tìm hoạt động phù hợp với Khoa của bạn.</p></div></aside>
  </main>`;
}

function routes() {
  const main = [
    ['dashboard', 'Tổng quan', 'grid'],
    ['activities', 'Hoạt động', 'calendar'],
  ];
  return [
    ...main,
    coordinator() ? ['import', 'Nhập dữ liệu', 'upload'] : ['notifications', 'Thông báo', 'mail'],
    ...(!coordinator() ? [['history', 'Lịch sử', 'book']] : []),
    ...(coordinator()
      ? [
          ['assessment', 'Đánh giá', 'book'],
          ['semesters', 'Năm học và học kỳ', 'calendar'],
        ]
      : []),
    ['regulations', 'Quy chế Điểm rèn luyện', 'book'],
    ['rules', 'Quy tắc điểm', 'settings'],
  ];
}

function renderShell() {
  const { user } = state.session;
  const name = user.name || user.email || roleName(user.role);
  const accountLabel =
    user.provider === 'demo' && name === roleName(user.role)
      ? 'Tài khoản dùng thử'
      : roleName(user.role);
  $('#app').innerHTML = `<div class="shell">
    <button class="nav-scrim" data-action="menu" type="button" aria-label="Đóng điều hướng" tabindex="-1"></button>
    <aside class="sidebar">${brand()}
      <nav class="sidebar-nav" id="sidebar-nav" aria-label="Điều hướng chính">
        ${routes()
          .map(
            ([id, label, glyph], index) =>
              `${index === 3 ? '<div class="sidebar-divider" aria-hidden="true"></div>' : ''}<a class="nav-link" href="#${id}" data-route="${id}">${icon(glyph)}${escape(label)}</a>`,
          )
          .join('')}
      </nav>
      <div class="account"><span class="avatar" aria-hidden="true">${escape(initials(name))}</span>
        <div><strong title="${escape(user.email || name)}">${escape(name)}</strong><small>${accountLabel}</small></div>
        <button class="btn icon-only" type="button" data-action="logout" aria-label="Đăng xuất" title="Đăng xuất">${icon('logout')}</button>
      </div>
    </aside>
    <div>
      <header class="topbar"><div class="topbar-left">
        <button class="btn icon-only mobile-menu" type="button" data-action="menu" aria-label="Mở điều hướng" aria-controls="sidebar-nav" aria-expanded="false">${icon('menu')}</button>
        <span class="hidden-mobile">TDTU ĐRL</span><span class="crumb-sep hidden-mobile" aria-hidden="true">/</span><strong id="current-title"></strong>
      </div><div class="semester">${icon('calendar')}${escape(state.catalog.settings.semester.name)}</div></header>
      <main class="content" id="content" tabindex="-1"></main>
    </div>
  </div>`;
}

function toggleMenu(open) {
  const shell = $('.shell');
  if (!shell) return;
  shell.classList.toggle('menu-open', open);
  const button = $('.mobile-menu');
  button.setAttribute('aria-expanded', String(open));
  button.setAttribute('aria-label', open ? 'Đóng điều hướng' : 'Mở điều hướng');
  if (open) $('.nav-link[aria-current="page"]')?.focus();
}

const readView = () => location.hash.slice(1) || 'dashboard';

async function renderView({ moveFocus = false } = {}) {
  if (!state.session?.user) return;
  const route = routes().find(([id]) => id === readView()) || routes()[0];
  const [view, title] = route;
  const previous = state.view;
  state.scheduleSync = false;
  cancelScheduleDrag();
  const version = ++state.viewVersion;
  state.view = view;
  clearTimeout(state.overviewTimer);
  clearTimeout(state.activityTimer);
  toggleMenu(false);
  if (moveFocus && previous !== view) window.scrollTo(0, 0);
  $('#current-title').textContent = title;
  document.title = `${title} __ TDTU ĐRL`;
  document.querySelectorAll('[data-route]').forEach((link) => {
    if (link.dataset.route === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  const content = $('#content');
  content.innerHTML = loading();
  if (moveFocus) content.focus({ preventScroll: true });
  try {
    let markup;
    let visibleActivities;
    if (coordinator()) state.catalog = await api('/api/catalog');
    switch (view) {
      case 'dashboard':
        if (coordinator()) {
          const data = await api(overviewPath());
          markup = renderCoordinatorOverview(data);
        } else {
          markup = renderStudentOverview(
            await api(
              '/api/student/overview' +
                (state.studentSemester
                  ? '?semesterId=' + encodeURIComponent(state.studentSemester)
                  : ''),
            ),
          );
        }
        break;
      case 'activities':
        if (coordinator()) {
          const data = await api('/api/coordinator/activities');
          markup = renderCoordinatorActivities(data);
          visibleActivities = [...data.active, ...data.awaiting];
        } else {
          const [activities, schedule] = await Promise.all([
            api('/api/student/activities'),
            api(schedulePath(state.week)),
          ]);
          if (version !== state.viewVersion) return;
          state.week = schedule.week;
          state.schedule = schedule;
          state.timetableDraft = null;
          markup = renderStudentActivities(
            activities.activities,
            schedule,
            activities.pioneerNote,
            activities.readOnly,
          );
          visibleActivities = activities.activities;
        }
        break;
      case 'import':
        markup = renderImports();
        break;
      case 'semesters':
        markup = renderSemesters(await api('/api/coordinator/semesters'));
        break;
      case 'assessment': {
        const { periods, semester } = await api('/api/coordinator/semesters');
        if (version !== state.viewVersion) return;
        state.assessmentPeriods = periods.filter((row) => row.started);
        if (!state.assessmentPeriods.some((row) => row.id === state.assessmentSemester))
          state.assessmentSemester =
            state.assessmentPeriods.find((row) => row.id === semester.id)?.id ||
            state.assessmentPeriods[0]?.id;
        if (state.assessmentSemester) {
          const data = await api(
            '/api/coordinator/assessment-roster?semesterId=' +
              encodeURIComponent(state.assessmentSemester),
          );
          if (version !== state.viewVersion) return;
          state.assessmentStudents = data.students;
        } else state.assessmentStudents = [];
        markup = renderAssessment();
        break;
      }
      case 'history':
        markup = renderHistory(
          await api(
            '/api/student/overview' +
              (state.studentSemester
                ? '?semesterId=' + encodeURIComponent(state.studentSemester)
                : ''),
          ),
        );
        break;
      case 'notifications':
        markup = renderReminders(await api('/api/student/reminders'));
        break;
      case 'regulations':
        markup = renderRegulations();
        break;
      case 'rules':
        markup = renderRules();
        break;
    }
    if (version !== state.viewVersion) return;
    content.innerHTML = markup;
    fitDistributionChart();
    alignScoreCardTitles();
    if (visibleActivities) watchActivityBoundaries(visibleActivities, version);
  } catch (error) {
    if (version === state.viewVersion) content.innerHTML = viewError(error);
  }
}

function overviewPath() {
  const params = new URLSearchParams({ page: String(state.overview.page) });
  for (const key of ['query', 'faculty', 'group']) {
    if (state.overview[key]) params.set(key, state.overview[key]);
  }
  return `/api/coordinator/overview?${params}`;
}

function renderMetrics(counts, total, semesterId) {
  const colors = ['#23836f', '#73ae96', '#acc99d', '#e0c377', '#d39575', '#f12131', '#d8e3dc'];
  const order = [...groups.slice(0, 6).reverse(), groups[6]];
  let offset = 0;
  const segments = order.map((id, index) => {
    const share = total ? (counts[id] * 100) / total : 0;
    const start = offset;
    offset += share;
    return { id, share, start, color: colors[index] };
  });
  const track = '<circle cx="110" cy="110" r="88" fill="none" stroke="#eaf0ed" stroke-width="22"/>';
  return `<div class="distribution-chart" aria-hidden="true">
    <svg viewBox="11 11 198 198">${track}${segments
      .filter((row) => row.share > 0)
      .map(
        (row) =>
          `<circle cx="110" cy="110" r="88" pathLength="100" transform="rotate(-90 110 110)"
        fill="none" stroke="${row.color}" stroke-width="22" stroke-dasharray="${row.share} 100"
        stroke-dashoffset="${-row.start}"/>`,
      )
      .join('')}</svg>
    <div><strong>${pretty(total)}</strong><span>Tổng sinh viên</span></div>
  </div><div class="distribution-legend"><table aria-label="Phân bố của ${pretty(total)} sinh viên">
    <thead><tr><th scope="col">Xếp loại</th><th scope="col">Số sinh viên</th><th scope="col">Tỷ lệ</th><th scope="col" aria-label="Tải báo cáo"></th></tr></thead>
    <tbody>${segments
      .map(
        ({ id, share, color }) =>
          `<tr class="distribution-row">
      <th scope="row"><button class="distribution-label" type="button" data-action="filter-metric" data-group="${id}"
        aria-pressed="${state.overview.group === id}"><svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" rx="2" fill="${color}"/></svg>${id}</button></th>
      <td>${pretty(counts[id])}</td><td>${pretty(Math.round(share * 10) / 10)}%</td>
      <td>${groupDownload(id, counts[id], semesterId)}</td>
    </tr>`,
      )
      .join('')}</tbody></table></div>`;
}

function reportUrl(semesterId, group) {
  const query = new URLSearchParams({ semesterId });
  if (group) query.set('group', group);
  return '/api/coordinator/reports.xlsx?' + query;
}

let distributionObserver;

function fitDistributionChart() {
  distributionObserver?.disconnect();
  const layout = $('#overview-metrics');
  const table = layout?.querySelector('.distribution-legend');
  if (!table) return;
  const fit = () =>
    layout.style.setProperty(
      '--distribution-diameter',
      `${table.getBoundingClientRect().height}px`,
    );
  fit();
  distributionObserver = new ResizeObserver(fit);
  distributionObserver.observe(table, { box: 'border-box' });
}

function groupDownload(id, count, semesterId) {
  const label = `Tải báo cáo nhóm ${id}`;
  const attrs = `class="btn compact icon-only distribution-download" title="${escape(label)}" aria-label="${escape(label)}"`;
  return count
    ? `<a ${attrs} href="${escape(reportUrl(semesterId, id))}" download>${icon('download')}</a>`
    : `<button ${attrs} type="button" disabled>${icon('download')}</button>`;
}

function renderGroupSuggestions(suggestions, semesterId) {
  return suggestions
    .map(
      ({ group, next, target, total, types, activities }) =>
        `<section class="group-suggestion" data-group-suggestion="${escape(group)}" data-semester-id="${escape(semesterId)}">
    <div class="group-suggestion-head"><h3>${group} → ${next} (${target} điểm)</h3>
    <button class="btn compact" type="button" data-action="suggestion-open" aria-expanded="false" aria-controls="suggestion-detail-${groups.indexOf(group)}" ${total ? '' : 'disabled'}>Xem danh sách (${pretty(total)})</button></div>
    <p>${
      !total
        ? 'Chưa có sinh viên trong nhóm.'
        : types.length
          ? 'Nên tìm hoạt động: ' + types.map((id) => labels[id]).join(', ')
          : 'Các hoạt động hiện có chưa giúp bổ sung điểm cho nhóm.'
    }</p>
    ${
      activities.length
        ? `<ul>${activities
            .map(
              (row) =>
                `<li>${escape(row.title)} __
                <button class="suggestion-count" type="button" data-action="suggestion-scope" data-id="${escape(row.activityID)}" data-scope="eligible">${row.eligible}/${total} đủ điều kiện tham gia</button>,
                <button class="suggestion-count" type="button" data-action="suggestion-scope" data-id="${escape(row.activityID)}" data-scope="promoted" ${row.promoted ? '' : 'disabled'}>${row.promoted}/${total} có thể lên ${next} nếu hoàn thành</button>.</li>`,
            )
            .join('')}</ul>`
        : total
          ? '<p>Chưa có hoạt động đang mở phù hợp.</p>'
          : ''
    }<div class="group-suggestion-detail stack" id="suggestion-detail-${groups.indexOf(group)}" hidden></div></section>`,
    )
    .join('');
}

const suggestionPanels = new WeakMap();

async function openSuggestion(section, scope) {
  const detail = $('.group-suggestion-detail', section);
  const toggle = $('[data-action="suggestion-open"]', section);
  if (!scope && !detail.hidden) {
    detail.hidden = true;
    suggestionPanels.delete(section);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = toggle.dataset.closedLabel;
    return;
  }
  toggle.dataset.closedLabel ||= toggle.textContent;
  toggle.textContent = 'Thu gọn';
  toggle.setAttribute('aria-expanded', 'true');
  detail.hidden = false;
  const existing = suggestionPanels.get(section);
  if (existing?.data) {
    existing.scope = scope;
    existing.page = 1;
    existing.student = '';
    existing.query = '';
    existing.faculty = '';
    renderSuggestionPanel(section, existing);
    return;
  }
  const panel = { scope, page: 1, query: '', faculty: '', student: '' };
  suggestionPanels.set(section, panel);
  detail.innerHTML = '<p role="status">Đang tải danh sách sinh viên…</p>';
  try {
    const params = new URLSearchParams({
      group: section.dataset.groupSuggestion,
      semesterId: section.dataset.semesterId,
    });
    panel.data = await api('/api/coordinator/group-suggestion?' + params);
    if (section.isConnected && suggestionPanels.get(section) === panel)
      renderSuggestionPanel(section, panel);
  } catch (error) {
    if (section.isConnected && suggestionPanels.get(section) === panel)
      detail.innerHTML = `<p role="alert">${escape(error.message)}</p>`;
  }
}

function renderSuggestionPanel(section, panel) {
  const { data, scope } = panel;
  const activity = scope && data.activities.find(({ activityID }) => activityID === scope.id);
  const scopeLabel =
    scope?.type === 'promoted' ? `Có thể lên ${data.next}` : 'Đủ điều kiện tham gia';
  $('.group-suggestion-detail', section).innerHTML = `
    <h4>Sinh viên trong nhóm ${escape(data.group)}</h4>
    ${
      scope
        ? `<div class="group-suggestion-head"><p>${activity ? escape(activity.title) + ' __ ' + scopeLabel : 'Hoạt động hiện không còn trong danh sách gợi ý.'}</p>
    <button class="btn compact" type="button" data-action="suggestion-all">Xem cả nhóm</button></div>`
        : ''
    }
    <div class="group-suggestion-filters">
      <label class="field">Tìm kiếm<input type="search" data-suggestion-filter="query" placeholder="Nhập MSSV hoặc họ tên" value="${escape(panel.query)}"></label>
      <label class="field">Khoa<select data-suggestion-filter="faculty"><option value="">Tất cả Khoa</option>
        ${state.catalog.faculties.map(({ id, name }) => `<option value="${escape(id)}" ${id === panel.faculty ? 'selected' : ''}>${escape(name)}</option>`).join('')}</select></label>
    </div><div class="suggestion-student-results"></div><div class="suggestion-activity-results"></div>`;
  renderSuggestionStudents(section, panel);
  renderSuggestionActivities(section, panel);
}

function renderSuggestionStudents(section, panel) {
  const { data, scope } = panel;
  const activity = scope && data.activities.find(({ activityID }) => activityID === scope.id);
  const matchesScope = new Set(
    activity?.forecasts
      .filter(({ canAdvance }) => scope.type === 'eligible' || canAdvance)
      .map(({ mssv }) => mssv),
  );
  const term = criterionSearchText(panel.query.trim());
  const matches = data.students
    .filter(
      ({ mssv, name, facultyId }) =>
        (!scope || matchesScope.has(mssv)) &&
        (!panel.faculty || facultyId === panel.faculty) &&
        (criterionSearchText(mssv).includes(term) || criterionSearchText(name).includes(term)),
    )
    .sort((a, b) => b.total - a.total || a.mssv.localeCompare(b.mssv));
  const page = paginate(matches, panel.page);
  panel.page = page.page;
  $('.suggestion-student-results', section).innerHTML = `
    ${
      page.items.length
        ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Danh sách sinh viên trong nhóm"><table class="data-table">
    <thead><tr>${['MSSV', 'Họ và tên', 'Khoa', 'Điểm /100', 'Còn thiếu', 'Chi tiết'].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${page.items
      .map(
        (student) => `<tr>
      <td class="col-code">${escape(student.mssv)}</td><td>${escape(student.name)}</td><td>${escape(student.faculty)}</td>
      <td>${pretty(student.total)}</td><td>${pretty(Math.max(0, data.target - student.total))} điểm
      ${student.classificationLimited ? '<small>Giới hạn xếp loại do kỷ luật</small>' : ''}</td>
      <td><button class="btn compact" type="button" data-action="suggestion-student" data-id="${escape(student.mssv)}"
        aria-pressed="${panel.student === student.mssv}">${panel.student === student.mssv ? 'Đang xem' : 'Xem hoạt động'}</button></td>
    </tr>`,
      )
      .join('')}</tbody></table></div>`
        : empty('Không có sinh viên phù hợp.')
    }
    ${renderPagination({ ...page, action: 'suggestion-page' })}`;
}

function renderSuggestionActivities(section, panel) {
  const student = panel.data.students.find(({ mssv }) => mssv === panel.student);
  const region = $('.suggestion-activity-results', section);
  if (!student) {
    region.innerHTML = '';
    return;
  }
  const activities = panel.data.activities.flatMap((activity) => {
    const forecast = activity.forecasts.find(({ mssv }) => mssv === student.mssv);
    return forecast ? [{ ...activity, forecast }] : [];
  });
  region.innerHTML = `<h4>Hoạt động gợi ý cho ${escape(student.name)} (${escape(student.mssv)})</h4>
    <p>Số điểm có thể tăng nếu hoàn thành hoạt động, sau khi áp dụng trần của mục điểm.</p>
    ${
      activities.length
        ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Hoạt động gợi ý cho sinh viên"><table class="data-table">
    <thead><tr>${['Tên hoạt động', 'Mục điểm', 'Số điểm cộng thực tế', 'Link Facebook'].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${activities
      .map(({ title, categoryId, points, facebookUrl, forecast }) => {
        const link = safeLink(facebookUrl);
        return `<tr><td>${escape(title)}</td>
        <td>${escape(labels[categoryId])}<small>Hiện có ${pretty(forecast.current)}/${pretty(forecast.max)}</small></td>
        <td><strong>${forecast.gain > 0 ? '+' : ''}${pretty(forecast.gain)} điểm</strong><small>Định mức ${pretty(points)} điểm</small></td>
        <td>${link ? `<a href="${escape(link)}" target="_blank" rel="noopener noreferrer">Xem trên Facebook</a>` : '—'}</td></tr>`;
      })
      .join('')}</tbody></table></div>`
        : empty('Chưa có hoạt động đang mở phù hợp với sinh viên này.')
    }`;
}

function suggestionFilterChange(event) {
  const key = event.target.dataset.suggestionFilter;
  if (!key || event.type !== (key === 'query' ? 'input' : 'change')) return;
  const section = event.target.closest('[data-group-suggestion]');
  const panel = suggestionPanels.get(section);
  panel[key] = event.target.value;
  panel.page = 1;
  panel.student = '';
  renderSuggestionStudents(section, panel);
  renderSuggestionActivities(section, panel);
}

function renderOverviewTable(data) {
  const { students, page, pageSize, total } = data;
  const pageCount = Math.max(data.pageCount || 0, 1);
  state.overview.page = page;
  return `${
    students.length
      ? `<div class="table-scroll" role="region" aria-label="Danh sách sinh viên có thể cuộn ngang" tabindex="0"><table class="data-table">
    <thead><tr><th scope="col">MSSV</th><th scope="col">Họ và Tên</th><th scope="col">Khoa</th>
    ${Object.values(labels)
      .map((name) => `<th scope="col" class="score-col">${name}</th>`)
      .join('')}
    <th scope="col" class="score-col">Tổng / ${totalMax()}</th><th scope="col">Xếp loại</th></tr></thead>
    <tbody>${students
      .map(
        (student) => `<tr>
      <td class="col-code">${escape(student.mssv)}</td>
      <td class="person-name">${escape(student.name)}</td><td>${escape(String(student.faculty ?? '').replace(/^Khoa\s+/u, ''))}</td>
      ${Object.keys(labels)
        .map((key) => `<td class="score-col">${pretty(student.official?.categories?.[key])}</td>`)
        .join('')}
      <td class="score-col"><strong>${student.official.total === null ? '—' : pretty(student.official.total)}</strong></td>
      <td>${escape(student.official.classification)}</td></tr>`,
      )
      .join('')}
    </tbody></table></div>`
      : empty('Không tìm thấy sinh viên phù hợp.')
  }
    ${renderPagination({ page, pageSize, pageCount, total, count: students.length, action: 'overview-page' })}`;
}

function paginate(rows, page) {
  const pageSize = 10;
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  page = Math.min(page, pageCount);
  const items = rows.slice((page - 1) * pageSize, page * pageSize);
  return { items, page, pageSize, pageCount, total, count: items.length };
}

function renderPagination({
  page,
  pageSize,
  pageCount,
  total,
  count,
  action,
  id = '',
  noun = 'sinh viên',
}) {
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = total ? first + count - 1 : 0;
  return `<footer class="pagination"><span aria-live="polite">${pretty(first)}–${pretty(last)} trong ${pretty(total)} ${noun}</span>
      <div class="pagination-controls">
        <button class="btn compact" type="button" data-action="${action}" data-id="${id}" data-offset="-1" ${page <= 1 ? 'disabled' : ''}>${icon('left')}Trang trước</button>
        <output aria-label="Trang hiện tại">${pretty(page)} / ${pretty(pageCount)}</output>
        <button class="btn compact" type="button" data-action="${action}" data-id="${id}" data-offset="1" ${page >= pageCount ? 'disabled' : ''}>Trang sau${icon('right')}</button>
      </div>
    </footer>`;
}

function renderCoordinatorOverview(data) {
  const { query, faculty, group } = state.overview;
  return (
    pageHeading('Tổng quan', data.semester.name) +
    `<section class="card"><div class="card-head"><div><h2>Phân bố kết quả rèn luyện</h2><p>${escape(data.semester.name)} __ Theo điểm chính thức</p></div>${download(reportUrl(data.semester.id), 'Tải báo cáo tổng', 'primary')}</div>
    <div class="card-body distribution-layout" id="overview-metrics">${renderMetrics(data.counts, data.studentCount, data.semester.id)}</div></section>
  <section class="card" aria-labelledby="student-list-title">
    <div class="card-head"><div><h2 id="student-list-title">Danh sách sinh viên</h2><p>Điểm chính thức trên thang 100.</p></div></div>
    <div class="filters">
      <label class="field">Tìm sinh viên<span class="search-input">${icon('search')}<input type="search" id="overview-query" placeholder="Nhập MSSV hoặc họ tên" value="${escape(query)}"></span></label>
      <label class="field">Khoa<select id="overview-faculty"><option value="">Tất cả Khoa</option>
        ${state.catalog.faculties.map((item) => `<option value="${escape(item.id)}" ${faculty === item.id ? 'selected' : ''}>${escape(item.name)}</option>`).join('')}</select></label>
      <label class="field">Nhóm xếp loại<select id="overview-group"><option value="">Tất cả sinh viên</option>
        ${groups.map((id) => `<option value="${id}" ${group === id ? 'selected' : ''}>${escape(groupLabel(id))}</option>`).join('')}</select></label>
    </div>
    <div id="overview-results">${renderOverviewTable(data)}</div>
  </section>
  ${
    data.suggestions.length
      ? `<section class="card"><div class="card-head"><h2>Gợi ý hoạt động theo nhóm</h2></div>
    <div class="card-body stack">${renderGroupSuggestions(data.suggestions, data.semester.id)}</div></section>`
      : ''
  }`
  );
}

async function loadOverviewResults() {
  const results = $('#overview-results');
  if (!results) return;
  const version = ++state.overviewVersion;
  results.setAttribute('aria-busy', 'true');
  try {
    const data = await api(overviewPath());
    if (!results.isConnected || version !== state.overviewVersion) return;
    results.innerHTML = renderOverviewTable(data);
    const metrics = $('#overview-metrics');
    if (metrics) {
      const focused = document.activeElement?.dataset?.group;
      metrics.innerHTML = renderMetrics(data.counts, data.studentCount, data.semester.id);
      fitDistributionChart();
      if (groups.includes(focused))
        $(`[data-action="filter-metric"][data-group="${focused}"]`, metrics)?.focus({
          preventScroll: true,
        });
    }
  } catch (error) {
    if (results.isConnected && version === state.overviewVersion) toast(error.message, true);
  } finally {
    if (version === state.overviewVersion) results.removeAttribute('aria-busy');
  }
}

function resultUpload(kind, activityID = '') {
  return `<form data-form="upload" data-kind="${kind}" data-activity-id="${escape(activityID)}">
    <div class="upload-actions">
      <label class="field">Tệp Excel<input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required></label>
      <button class="btn primary" type="submit">${icon('upload')}${kind === 'students' ? 'Nhập danh sách' : ['manual', 'exception'].includes(kind) ? 'Nhập khoản điểm' : 'Nhập và ghi điểm'}</button>
    </div>
    ${formFeedback()}
  </form>`;
}

function renderImports() {
  return (
    pageHeading('Nhập dữ liệu', escape(state.catalog.settings.semester.name)) +
    `<div class="two-col">
      <section class="card" aria-labelledby="student-import-title"><div class="card-head"><div>
        <h2 id="student-import-title">Danh sách sinh viên</h2>
        <p>Cột MSSV, Họ và Tên, Khoa. Nhập lại cùng MSSV để cập nhật họ tên hoặc Khoa.</p></div></div>
        <div class="card-body stack"><div>${download('/api/coordinator/templates/students.xlsx', 'Tải mẫu danh sách')}</div>${resultUpload('students')}</div>
      </section>
      <section class="card" aria-labelledby="activity-import-title"><div class="card-head"><div>
        <h2 id="activity-import-title">Kết quả nhiều hoạt động</h2>
        <p>Cột MSSV và activityID. Mỗi sinh viên được ghi điểm một lần cho mỗi hoạt động.</p></div></div>
        <div class="card-body stack"><div>${download('/api/coordinator/templates/results.xlsx', 'Tải mẫu kết quả')}</div>${resultUpload('results')}</div>
      </section>
    </div>` +
    renderManualEntry()
  );
}

function renderManualEntry() {
  return [
    [
      'manual',
      'Khoản điểm ngoài hoạt động',
      'Tiêu chí, số lượng lũy kế và căn cứ nếu có. Để trống được tính là 1 lần.',
    ],
    [
      'exception',
      'Khoản điểm cho sinh viên có hoàn cảnh đặc biệt',
      'Theo Điều 12.11, nhập mục điểm, số điểm lũy kế được duyệt và căn cứ nếu có.',
    ],
  ]
    .map(
      ([
        kind,
        title,
        description,
      ]) => `<section class="card"><div class="card-head"><div><h2>${title}</h2>
      <p>${description}</p></div></div><div class="card-body stack">
      <div>${download('/api/coordinator/templates/' + kind + '.xlsx', 'Tải mẫu Excel')}</div>
      ${resultUpload(kind)}</div></section>`,
    )
    .join('');
}

const periodStates = { open: 'Mở', review: 'Tổng hợp', closed: 'Chốt' };
const disciplineLabels = {
  none: 'Không có',
  reprimand: 'Khiển trách',
  warning: 'Cảnh cáo',
  warning2: 'Cảnh cáo lần hai',
  suspended: 'Đình chỉ học tập',
  expelled: 'Buộc thôi học',
};

function renderSemesters({ semester, periods, history, systemOpen }) {
  return (
    pageHeading(
      'Năm học và học kỳ',
      systemOpen ? 'Đang sinh hoạt __ ' + semester.name : 'Sinh viên đang ở chế độ chỉ đọc.',
    ) +
    `<section class="card"><form class="card-body stack" data-form="semester">
      <input type="hidden" name="action" value="create">
      <label class="field">Mã học kỳ<input name="id" placeholder="2026-2027-2" required></label>
      <label class="field">Tên học kỳ<input name="name" placeholder="Học kỳ 2 __ 2026–2027" required></label>
      <div><button type="submit" class="btn primary">Tạo học kỳ</button></div>${formFeedback()}</form></section>
    <section class="card"><div class="card-head"><h2>Danh sách học kỳ</h2></div><div class="card-body stack">
    ${periods
      .map(
        (row) => `<form class="stack" data-form="semester">
      <input type="hidden" name="id" value="${escape(row.id)}">
      <h3>${escape(row.name)} __ ${periodStates[row.state]}${row.active && systemOpen ? ' __ Đang sinh hoạt' : ''}</h3>
      ${
        row.state === 'closed'
          ? ''
          : `<div class="button-row">
        <label class="field">Ngày bắt đầu học kỳ<input type="date" name="startDate" value="${escape(row.startDate || '')}"></label>
        <label class="field">Ngày kết thúc học kỳ<input type="date" name="endDate" value="${escape(row.endDate || '')}"></label>
        <button class="btn compact" type="submit" name="action" value="schedule-dates">Lưu phạm vi</button>
      </div>`
      }
      ${row.state === 'closed' ? '<label class="field">Lý do mở lại<input name="reason" maxlength="500"></label>' : ''}
      <div>${!systemOpen && !row.started && row.state === 'open' ? '<button type="submit" name="action" value="activate" class="btn">Chọn xử lý</button>' : ''}
      ${row.active && systemOpen ? '<button type="submit" name="action" value="review" class="btn primary">Tổng hợp</button>' : ''}
      ${row.state === 'review' ? '<button type="submit" name="action" value="closed" class="btn primary">Chốt kết quả</button>' : ''}
      ${row.state === 'closed' ? '<button type="submit" name="action" value="open" class="btn primary">Mở lại để tổng hợp</button>' : ''}</div>
      ${formFeedback()}</form>`,
      )
      .join('')}
    </div></section>
    ${
      history.length
        ? `<section class="card"><div class="card-head"><h2>Lịch sử trạng thái</h2></div><div class="card-body stack">
      ${history.map((item) => `<p>${escape(item.semesterId)} __ ${periodStates[item.state]} __ ${timestamp(item.at)}${item.reason ? ' __ ' + escape(item.reason) : ''}</p>`).join('')}
      </div></section>`
        : ''
    }`
  );
}

function renderAssessmentRoster() {
  const term = criterionSearchText((state.assessmentQuery || '').trim());
  const matches = state.assessmentStudents.filter(
    ({ mssv, name }) =>
      criterionSearchText(mssv).includes(term) || criterionSearchText(name).includes(term),
  );
  const data = paginate(matches, state.assessmentPage || 1);
  state.assessmentPage = data.page;
  return `${
    data.items.length
      ? `<div class="table-scroll" role="region" aria-label="Danh sách sinh viên có thể cuộn ngang" tabindex="0"><table class="data-table">
    <thead><tr>${['MSSV', 'Họ và tên', 'Khoa', 'Tổng/100', 'Xếp loại', 'Đánh giá'].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${data.items
      .map(
        ({ mssv, name, faculty, official }) => `<tr>
      <td class="col-code">${escape(mssv)}</td><td class="person-name">${escape(name)}</td>
      <td>${escape(String(faculty ?? '').replace(/^Khoa\s+/u, ''))}</td>
      <td class="score-col">${official.total === null ? '—' : pretty(official.total)}</td>
      <td>${escape(official.classification)}</td><td><button class="btn compact" type="button" data-action="assessment-open" data-id="${escape(mssv)}" aria-label="Đánh giá ${escape(name)} (${escape(mssv)})">Đánh giá</button></td>
      </tr>`,
      )
      .join('')}</tbody></table></div>`
      : empty('Không tìm thấy sinh viên phù hợp.')
  }
    ${renderPagination({ ...data, action: 'assessment-page' })}`;
}

function renderAssessment() {
  const period = state.assessmentPeriods.find((row) => row.id === state.assessmentSemester);
  if (!period) return pageHeading('Đánh giá học kỳ', 'Chưa có học kỳ được chọn xử lý.');
  return (
    pageHeading('Đánh giá học kỳ', escape(period.name)) +
    `<section class="card"><div class="card-body filters">
      <label class="field">Học kỳ<select id="assessment-semester">${state.assessmentPeriods
        .map(
          (item) =>
            `<option value="${escape(item.id)}" ${item.id === period.id ? 'selected' : ''}>${escape(item.name)} __ ${periodStates[item.state]}</option>`,
        )
        .join('')}</select></label>
      <label class="field">Tìm kiếm<input type="search" id="assessment-query" value="${escape(state.assessmentQuery || '')}" placeholder="MSSV hoặc họ tên"></label>
      </div><div id="assessment-results">${renderAssessmentRoster()}</div></section>
      <div id="assessment-detail"></div>`
  );
}

function renderAssessmentEditor(row) {
  const a = row.assessment;
  const numericField = (
    key,
    label,
    step,
    max,
    disabled = false,
  ) => `<label class="field">${label}<input type="number"
    name="${key}" min="0" max="${max}" step="${step}" value="${escape(a[key] ?? '')}" ${disabled ? 'disabled' : ''}></label>`;
  const check = (key, label) =>
    `<label class="checkbox-field"><input type="checkbox" name="${key}" ${a[key] ? 'checked' : ''}>${label}</label>`;
  return `<section class="card"><div class="card-head"><div><h2>${escape(row.name)}</h2>
      <p>${escape(row.faculty)} __ ${row.official.total === null ? '' : pretty(row.official.total) + '/100 __ '}${escape(row.official.classification)}</p></div></div>
      <form class="card-body stack" data-form="assessment-save" id="assessment-editor">
      <input type="hidden" name="mssv" value="${escape(row.mssv)}">
      <input type="hidden" name="semesterId" value="${escape(row.semester.id)}">
      <fieldset class="stack" ${row.semester.state === 'closed' ? 'disabled' : ''}>
      <label class="field">Chế độ học kỳ<select name="mode" id="assessment-mode">
      ${Object.entries({
        normal: 'Bình thường',
        internship: 'Tập sự',
        overseas: 'Học tập tại nước ngoài',
      })
        .map(
          ([id, label]) =>
            `<option value="${id}" ${a.mode === id ? 'selected' : ''}>${label}</option>`,
        )
        .join('')}</select></label>
      <div class="stack" data-assessment-mode="normal" ${a.mode !== 'normal' ? 'hidden' : ''}>
        ${numericField('gpa', 'Điểm trung bình học kỳ', 0.01, 10)}
        ${row.official.directVisits ?? 0} lượt trực tiếp đã được ghi nhận</div>
      <div class="stack" data-assessment-mode="special" ${a.mode === 'normal' ? 'hidden' : ''}>
        ${numericField('placementGrade', 'Điểm tập sự hoặc học tập tại nước ngoài', 0.01, 10)}
        ${numericField('monthsAbroad', 'Số tháng học ở nước ngoài', 'any', 120, a.mode !== 'overseas')}
        <label class="field">Quyết định hoặc phê duyệt<input name="approvalReference" value="${escape(a.approvalReference)}"></label>
        ${check('finalSemester', 'Học kỳ cuối')}${check('specialApproved', 'Đã xác nhận đủ điều kiện áp dụng chế độ đặc biệt')}</div>
      ${check('complianceConfirmed', 'Đã xác nhận dữ liệu chấp hành nội quy trong học kỳ')}
      <label class="field">Kỷ luật có quyết định<select name="discipline">
        ${Object.entries(disciplineLabels)
          .filter(([id]) => ['none', 'suspended', 'expelled', a.discipline].includes(id))
          .map(
            ([id, label]) =>
              `<option value="${id}" ${a.discipline === id ? 'selected' : ''}>${label}</option>`,
          )
          .join('')}</select></label>
      <div><button type="submit" class="btn primary">Lưu đánh giá</button></div></fieldset>${formFeedback()}
      </form></section>`;
}

function activityTimeFields() {
  return `<label class="field">Bắt đầu hoạt động<input type="datetime-local" name="startsAt" required><small>Giờ Việt Nam</small></label>
    <label class="field">Kết thúc hoạt động<input type="datetime-local" name="endsAt" required><small>Giờ Việt Nam</small></label>`;
}

function activityForm() {
  const { categories, activityCriteria, faculties } = state.catalog;
  return `<details class="card activity-form" id="activity-form-panel">
    <summary>${icon('plus')}Tạo hoạt động</summary>
    <form class="card-body" data-form="activity">
      <div class="form-grid">
        <label class="field wide">Tên hoạt động<input name="title" maxlength="200" required></label>
        <fieldset class="faculty-fieldset wide">
          <legend>Các Khoa được tham gia</legend>
          <label class="check-option faculty-select-all"><input type="checkbox" data-select-all-faculties>Chọn tất cả các Khoa</label>
          <div class="faculty-options">${faculties
            .map(
              (faculty) => `<label class="check-option">
            <input name="facultyIds" type="checkbox" value="${escape(faculty.id)}">${escape(faculty.name)}
          </label>`,
            )
            .join('')}</div>
        </fieldset>
        <label class="field wide">Tiêu chí quy chế<select name="criterionId" required>
          <option value="">Chọn tiêu chí tính điểm</option>
          ${categories
            .map((category) => {
              const choices = activityCriteria.filter((item) => item.categoryId === category.id);
              return choices.length
                ? `<optgroup label="${escape(category.name)}">${choices.map((item) => `<option value="${escape(item.id)}">${escape(item.name)} __ ${pretty(item.points)} điểm</option>`).join('')}</optgroup>`
                : '';
            })
            .join('')}
        </select></label>
        <label class="field">Mở đăng ký<input type="datetime-local" name="registrationOpensAt" required><small>Giờ Việt Nam</small></label>
        <label class="field">Đóng đăng ký<input type="datetime-local" name="registrationClosesAt" required><small>Giờ Việt Nam</small></label>
        ${activityTimeFields()}
        <label class="field wide">Link Facebook<input type="url" name="facebookUrl" placeholder="https://www.facebook.com/…" required></label>
      </div>
      ${formFeedback()}
      <div class="form-actions"><button class="btn primary" type="submit">${icon('plus')}Đăng hoạt động</button></div>
    </form>
  </details>`;
}

function syncFacultySelection(form) {
  const all = $('[data-select-all-faculties]', form);
  const choices = Array.from(form.querySelectorAll('input[name="facultyIds"]'));
  const selected = choices.filter((choice) => choice.checked).length;
  all.checked = choices.length > 0 && selected === choices.length;
  all.indeterminate = selected > 0 && selected < choices.length;
}

function activityFacultyChange({ target }) {
  const form = target.form;
  if (form?.dataset.form !== 'activity') return;
  if (target.hasAttribute('data-select-all-faculties')) {
    form.querySelectorAll('input[name="facultyIds"]').forEach((choice) => {
      choice.checked = target.checked;
    });
  } else if (target.name !== 'facultyIds') {
    return;
  }
  syncFacultySelection(form);
}

const activityStatus = {
  upcoming: ['Sắp mở đăng ký', 'warning'],
  open: ['Đang mở đăng ký', 'success'],
  closed: ['Đã đóng đăng ký', 'neutral'],
};
const unknownActivityTime = 'Chưa có giờ tổ chức để đối chiếu';

const conflictWeekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'UTC' });

function renderActivitySchedule(activity) {
  const { scheduleStatus, conflicts = [] } = activity;
  if (scheduleStatus === 'clear') return pill('Không trùng lịch bận', 'success');
  if (scheduleStatus !== 'conflict') return pill(unknownActivityTime, 'neutral');
  const periodsByDate = new Map();
  for (const { date, period } of conflicts) {
    if (!periodsByDate.has(date)) periodsByDate.set(date, new Set());
    periodsByDate.get(date).add(period);
  }
  return `<div class="activity-conflicts">${pill('Trùng lịch', 'danger')}${
    periodsByDate.size
      ? `<ul>${Array.from(
          [...periodsByDate].sort(([a], [b]) => a.localeCompare(b)),
          ([date, periods]) =>
            `<li><time datetime="${escape(date)}">${conflictWeekday
              .format(weekDate(date))
              .toLocaleLowerCase('vi-VN')
              .replace(/^./u, (letter) =>
                letter.toLocaleUpperCase('vi-VN'),
              )} - ${dateWithYear.format(weekDate(date))}</time> - Tiết ${[...periods]
              .sort((a, b) => a - b)
              .map(pretty)
              .join(', ')}</li>`,
        ).join('')}</ul>`
      : ''
  }</div>`;
}

function editActivityTime(activity) {
  const id = escape(activity.activityID);
  return `<details class="attendance-form" data-preserve-activity-form="time:${id}">
    <summary>Bổ sung giờ tổ chức</summary>
    <form data-form="activity-time" data-activity-id="${id}">
      <div class="form-grid">${activityTimeFields()}</div>${formFeedback()}
      <div class="form-actions"><button class="btn primary compact" type="submit">Lưu giờ tổ chức</button></div>
    </form>
  </details>`;
}

const organizationTime = (activity) =>
  `<div>${icon('clock')}<span>Bắt đầu hoạt động <strong><time datetime="${escape(activity.startsAt)}">${escape(timestamp(activity.startsAt))}</time></strong><br>Kết thúc hoạt động <strong><time datetime="${escape(activity.endsAt)}">${escape(timestamp(activity.endsAt))}</time></strong></span></div>`;

function bookmarkLabel(bookmarked) {
  return bookmarked ? 'Bỏ đánh dấu' : 'Đánh dấu dự kiến';
}

function renderBookmark(activity) {
  const selected = Boolean(activity.bookmarked);
  return `<button class="btn icon-only bookmark-button" type="button" data-action="bookmark-activity" data-key="${escape(activity.key)}"
    aria-pressed="${selected}" aria-label="${bookmarkLabel(selected)}" title="${bookmarkLabel(selected)}">${icon('bookmark')}</button>`;
}

function activityStatusBadge(activity, forCoordinator) {
  if (forCoordinator && activity.lifecycle === 'awaiting') return pill('Đã kết thúc', 'neutral');
  if (forCoordinator && activity.status === 'closed' && activity.endsAt) {
    return pill('Đã đóng đăng ký – Chưa kết thúc', 'warning');
  }
  return pill(...(activityStatus[activity.status] || ['Đã công bố', 'neutral']));
}

function renderActivity(activity, forCoordinator, suggested = false, preview = false) {
  const facebook = safeLink(activity.facebookUrl);
  const hasOrganizationTime = activity.startsAt && activity.endsAt;
  const facultyNames = (activity.facultyIds || []).map(
    (id) => state.catalog.faculties.find((faculty) => faculty.id === id)?.name || id,
  );
  const description = `<div class="activity-meta">
      <div>${icon(activity.categoryId)}<span><strong>${escape(labels[activity.categoryId])} __ ${pretty(activity.points)} điểm</strong><br>${escape(activity.criterionName)}</span></div>
      <div>${icon('calendar')}<span>Mở đăng ký <strong>${escape(timestamp(activity.registrationOpensAt))}</strong><br>Đóng đăng ký <strong>${escape(timestamp(activity.registrationClosesAt))}</strong></span></div>
      ${hasOrganizationTime ? organizationTime(activity) : forCoordinator ? `<div>${icon('clock')}<span>Chưa có giờ kết thúc</span></div>` : ''}
      ${
        forCoordinator
          ? `<div>${icon('community')}<span>${escape(facultyNames.join(', '))}</span></div>`
          : ''
      }
    </div>${forCoordinator ? '' : renderActivitySchedule(activity)}`;
  const facebookLink = facebook
    ? `<div class="card-foot"><a class="btn compact" href="${escape(facebook)}" target="_blank" rel="noopener noreferrer">${icon('link')}Xem trên Facebook</a></div>`
    : '';
  return `<article class="card activity-card${suggested ? ' suggested-activity' : ''}" ${forCoordinator ? `data-lifecycle="${escape(activity.lifecycle)}"` : `data-activity-key="${escape(activity.key)}" data-schedule-status="${escape(activity.scheduleStatus || 'unknown')}"`}>
    <div class="activity-card-header">${activityStatusBadge(activity, forCoordinator)}
      ${!forCoordinator && activity.status === 'open' ? renderBookmark(activity) : ''}
    </div>
    <h3>${escape(activity.title)}</h3>
    ${
      suggested
        ? `<p class="activity-suggestion-summary">${escape(labels[activity.categoryId])} __ ${pretty(activity.points)} điểm</p>
      <details class="activity-details"><summary class="btn compact">Xem chi tiết</summary><div class="stack">${description}${activity.guidance?.explanation ? `<p>${escape(activity.guidance.explanation)}</p>` : ''}${facebookLink}</div></details>`
        : description + facebookLink
    }
    ${
      forCoordinator && !preview
        ? `<div class="activity-code">Mã hoạt động
      <code>${escape(activity.activityID)}</code><button class="btn compact" data-action="copy-activity" type="button"
      data-id="${escape(activity.activityID)}" aria-label="Sao chép mã hoạt động ${escape(activity.title)}">${icon('copy')}Sao chép</button></div>`
        : ''
    }
    ${forCoordinator && !preview && !hasOrganizationTime ? editActivityTime(activity) : ''}
    ${
      forCoordinator && !preview && activity.lifecycle === 'awaiting'
        ? `<details class="attendance-form" data-attendance-id="${escape(activity.activityID)}" data-preserve-activity-form="attendance:${escape(activity.activityID)}"><summary>Nhập dữ liệu</summary>
      <div class="button-row">${download('/api/coordinator/templates/attendance.xlsx', 'Tải mẫu MSSV', 'compact')}</div>
      ${resultUpload('attendance', activity.activityID)}</details>`
        : ''
    }
  </article>`;
}

function renderCoordinatorActivities(data) {
  return (
    pageHeading(
      'Hoạt động',
      'Công bố hoạt động, theo dõi phiên đăng ký và ghi điểm cho sinh viên đã tham gia.',
    ) +
    activityForm() +
    `<div id="live-activities" class="stack">${renderCoordinatorActivityGroups(data)}</div>`
  );
}

const activityCategoryFilters = [
  ['academic', 'Học thuật'],
  ['movement', 'Phong trào'],
  ['community', 'Tình nguyện'],
];
function activityFilter(id) {
  return (state.activityFilters[id] ??= { query: '', category: '', faculties: [], page: 1 });
}
function activityMatches(id, row) {
  const filter = activityFilter(id);
  return (
    criterionSearchText(row.title).includes(criterionSearchText(filter.query.trim())) &&
    (!filter.category || row.categoryId === filter.category) &&
    (!filter.faculties.length || row.facultyIds.some((id) => filter.faculties.includes(id)))
  );
}
function activityFilterFields(id, admin) {
  const filter = activityFilter(id);
  return `<div class="filters activity-filters" data-list-filter="${id}">
      <label class="field">Tìm kiếm<input type="search" data-activity-filter="query" value="${escape(filter.query)}"></label>
      <label class="field">Nội dung<select data-activity-filter="category"><option value="">Tất cả</option>
        ${activityCategoryFilters.map(([id, name]) => `<option value="${id}" ${filter.category === id ? 'selected' : ''}>${name}</option>`).join('')}
      </select></label>
      ${
        admin
          ? `<div class="field"><span id="${id}-faculty-label">Khoa</span>
            <details class="faculty-filter">
              <summary aria-labelledby="${id}-faculty-label ${id}-faculty-value"><span id="${id}-faculty-value">${escape(activityFacultyLabel(filter))}</span></summary>
              <div class="faculty-filter-options">
                <button type="button" class="btn compact" data-action="activity-all-faculties" data-id="${id}">Tất cả</button>
                ${state.catalog.faculties.map((item) => `<label class="checkbox-field"><input type="checkbox" data-activity-filter="faculties" value="${escape(item.id)}" ${filter.faculties.includes(item.id) ? 'checked' : ''}>${escape(item.name)}</label>`).join('')}
              </div>
            </details></div>`
          : ''
      }
    </div>`;
}
function activityFacultyLabel(filter) {
  if (!filter.faculties.length) return 'Tất cả';
  if (filter.faculties.length === 1)
    return state.catalog.faculties.find(({ id }) => id === filter.faculties[0]).name;
  return `Đã chọn ${filter.faculties.length} khoa`;
}

function activityCards(id, rows, admin, suggested) {
  const matches = rows.filter((row) => activityMatches(id, row));
  const filter = activityFilter(id);
  const page = admin ? paginate(matches, filter.page) : null;
  if (page) filter.page = page.page;
  const items = page?.items ?? matches;
  const cards = items.length
    ? `<div class="activity-list">${items.map((row) => renderActivity(row, admin, suggested)).join('')}</div>`
    : `<div class="card">${empty('Không có hoạt động phù hợp.')}</div>`;
  return (
    cards +
    (page ? renderPagination({ ...page, action: 'activity-page', id, noun: 'hoạt động' }) : '')
  );
}
function activitySection(id, title, rows, admin, suggested = false, description = '') {
  state.activityRows ??= {};
  state.activityRows[id] = rows;
  return `<section aria-labelledby="${id}"><div class="section-title"><h2 id="${id}">${title}</h2></div>
    ${description}
    ${activityFilterFields(id, admin)}
    <div data-activity-results="${id}">${activityCards(id, rows, admin, suggested)}</div></section>`;
}
function renderCoordinatorActivityGroups(data) {
  return (
    activitySection('current-activities', 'Hoạt động đang công bố', data.active, true) +
    activitySection(
      'attendance-activities',
      'Chờ nhập dữ liệu',
      data.awaiting,
      true,
      false,
      '<p>Nhập tệp Excel chỉ có cột MSSV cho từng hoạt động đã kết thúc.</p>',
    )
  );
}
function updateActivityFilter(event) {
  const input = event.target;
  const key = input.dataset.activityFilter;
  if (!key || (key === 'query' ? event.type !== 'input' : event.type !== 'change')) return;
  const id = input.closest('[data-list-filter]').dataset.listFilter;
  const filter = activityFilter(id);
  if (key === 'faculties') {
    filter.faculties = [...input.closest('.faculty-filter').querySelectorAll('input:checked')].map(
      ({ value }) => value,
    );
    document.getElementById(`${id}-faculty-value`).textContent = activityFacultyLabel(filter);
  } else filter[key] = input.value;
  filter.page = 1;
  updateActivityResults(id);
}

function updateActivityResults(id) {
  $(`[data-activity-results="${id}"]`).innerHTML = activityCards(
    id,
    state.activityRows[id],
    coordinator(),
    id === 'suggestions-title',
  );
}

let scoreTitleObserver;

function alignScoreCardTitles() {
  scoreTitleObserver?.disconnect();
  const grid = $('.overview-score-cards');
  if (!grid) return;
  const titles = [...grid.querySelectorAll('.category-card h3 > span')];
  const align = () => {
    const height = Math.max(...titles.map((title) => title.getBoundingClientRect().height));
    grid.style.setProperty('--score-title-height', `${height}px`);
  };
  align();
  scoreTitleObserver = new ResizeObserver(align);
  for (const title of titles) scoreTitleObserver.observe(title);
}

function categoryCard(category, official, detail, semester) {
  const categoryId = category.id;
  const points = Number(official.categories[categoryId]) || 0;
  return `<article class="card category-card"><span class="metric-icon ${categoryId}">${icon(categoryId)}</span>
    <h3><span>${escape(category.name)}</span></h3>
    <div class="category-score">${pretty(points)}<small> / ${pretty(category.maxPoints)} điểm chính thức</small></div>
    <div class="category-progress" aria-hidden="true"><progress max="${Number(category.maxPoints)}" value="${Math.max(0, points)}"></progress></div>
    <details class="score-detail"><summary class="btn compact">Xem chi tiết</summary>
      <div class="stack">
        <p><strong>${escape(semester.name)}</strong></p>
        ${detail.reason ? `<p>${escape(detail.reason)}</p>` : ''}
        ${
          detail.items.length
            ? `<ul class="score-detail-list">${detail.items
                .map(
                  (item) =>
                    `<li><strong>${escape(item.title)}</strong><span>${escape(item.source)} __ ${item.points > 0 ? '+' : ''}${pretty(item.points)} điểm${item.reference ? ' __ ' + escape(item.reference) : ''}</span></li>`,
                )
                .join('')}</ul>`
            : empty('Chưa có khoản điểm chính thức cho nội dung này.')
        }
        ${
          detail.visits?.length
            ? `<div><h4>${pretty(detail.visits.length)} lượt trực tiếp → ${pretty(detail.visitPoints)} điểm</h4>
          <ul>${detail.visits.map((title) => `<li>${escape(title)}</li>`).join('')}</ul></div>`
            : ''
        }
      </div>
    </details>
  </article>`;
}

function semesterPicker(data) {
  return `<label class="field">Học kỳ<select id="student-semester">
    ${data.periods.map((row) => `<option value="${escape(row.id)}" ${row.id === data.semester.id ? 'selected' : ''}>${escape(row.name)}${row.state === 'closed' ? ' __ Đã chốt' : ''}</option>`).join('')}
    </select></label>`;
}

function renderHistory(data) {
  return (
    pageHeading('Lịch sử', data.semester.name) +
    semesterPicker(data) +
    `<section class="card"><div class="card-head"><h2>Hoạt động đã đánh dấu</h2></div>
    <div class="card-body stack">${
      data.notes.length
        ? data.notes
            .map(
              (row) =>
                `<div class="button-row"><strong>${escape(row.title)}</strong>
      ${pill(row.official ? 'Đã ghi điểm' : 'Dự kiến')}
      ${
        data.semester.state !== 'open' || !data.semester.active
          ? ''
          : `<button type="button" class="btn compact" data-action="bookmark-activity"
      data-key="${escape(row.key)}" aria-pressed="true">Bỏ dấu</button>`
      }</div>`,
            )
            .join('')
        : empty('Chưa có hoạt động đã đánh dấu.')
    }</div></section>`
  );
}

function confirmActivity(activity) {
  const dialog = document.createElement('dialog');
  dialog.className = 'activity-preview';
  dialog.setAttribute('aria-label', 'Xem trước hoạt động');
  dialog.innerHTML = `<div class="stack"><h2>Xem trước hoạt động</h2>
    ${renderActivity(activity, true, false, true)}
    <form method="dialog" class="button-row">
      <button class="btn" value="back" autofocus>Quay lại chỉnh sửa</button>
      <button class="btn primary" value="publish">Xác nhận đăng</button>
    </form></div>`;
  document.body.append(dialog);
  const confirmed = new Promise((resolve) =>
    dialog.addEventListener(
      'close',
      () => {
        resolve(dialog.returnValue === 'publish');
        dialog.remove();
      },
      { once: true },
    ),
  );
  dialog.showModal();
  return confirmed;
}

function confirmAction(message, context = '') {
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<form method="dialog" class="card-body stack"><p>${context ? `<strong>${escape(context)}</strong>` : ''}</p>
    <p>${escape(message)}</p><div class="button-row"><button class="btn" value="no" autofocus>Không</button><button class="btn primary" value="yes">Có</button></div></form>`;
  document.body.append(dialog);
  const confirmed = new Promise((resolve) =>
    dialog.addEventListener(
      'close',
      () => {
        resolve(dialog.returnValue === 'yes');
        dialog.remove();
      },
      { once: true },
    ),
  );
  dialog.showModal();
  return confirmed;
}

function renderStudentOverview(data) {
  const { student, official, projected } = data;
  const { categories } = state.catalog;
  return (
    pageHeading(
      'Tổng quan',
      'Xem điểm chính thức và dự kiến theo học kỳ.',
      `<a href="#activities" class="btn primary">${icon('calendar')}Xem hoạt động${icon('arrow')}</a>`,
    ) +
    semesterPicker(data) +
    (data.semester.state !== 'open'
      ? '<p class="notice">Bạn đang xem kết quả học kỳ ở chế độ chỉ đọc.</p>'
      : '') +
    `<section class="score-hero" aria-label="Điểm rèn luyện của sinh viên">
    <div class="hero-profile"><h2>${escape(student.name)}</h2><p>${escape(student.mssv)} __ ${escape(student.faculty)}</p>
      <p class="hero-scope">${escape(official.classification)}${official.directVisits === undefined ? '' : ' __ ' + official.directVisits + ' lượt trực tiếp'}</p></div>
    <div class="hero-scores">
      <div class="hero-score"><span>Điểm chính thức</span><strong>${official.total === null ? '—' : pretty(official.total)}</strong><small>/ ${totalMax()}</small></div>
      <dl class="hero-projected">${categories
        .map(
          ({ id }) => `<div data-projected-category="${escape(id)}">
        <dt>Điểm dự kiến ${escape(labels[id])}</dt><dd><strong>${pretty(projected.categories[id])}</strong><small> / ${pretty(projected.maxima[id])}</small></dd></div>`,
        )
        .join('')}</dl>
    </div>
  </section>
  <section class="student-categories overview-score-cards" aria-label="Sáu nội dung điểm rèn luyện">
    ${categories.map((item) => categoryCard({ ...item, maxPoints: official.maxima[item.id] }, official, data.details[item.id], data.semester)).join('')}
  </section>`
  );
}

const schedulePath = (week) =>
  '/api/student/schedule' + (week ? `?week=${encodeURIComponent(week)}` : '');
function weekDate(week, offset = 0) {
  const date = new Date(`${week}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date;
}

function slotMarkup(day, period, busy, disabled) {
  const description = `${weekdays[day - 1]}, tiết ${period}`;
  return `<div class="schedule-slot ${busy ? 'busy' : 'free'}">
    <button class="slot-toggle" type="button" data-action="schedule-cell" data-day="${day}" data-period="${period}"
      data-state="${busy ? 'free' : 'busy'}" aria-pressed="${busy}" ${disabled ? 'disabled' : ''}
      aria-label="${escape((busy ? 'Bỏ bận ' : 'Đánh dấu bận ') + description)}">${busy ? 'Bận' : ''}</button>
  </div>`;
}

function renderScheduleBoard(schedule, draft = null) {
  const { week, cells, editable, startDate, endDate } = schedule;
  const bySlot = new Map(cells.map((cell) => [`${cell.day}:${cell.period}`, cell.state]));
  return `<table class="schedule-table">
    <thead><tr><th scope="col">Tiết học</th>${weekdays
      .map(
        (day, index) =>
          `<th scope="col">${day}<small>${dayMonth.format(weekDate(week, index))}</small></th>`,
      )
      .join('')}</tr></thead>
    <tbody>${state.catalog.periods
      .map(({ period, startsAt, endsAt }) => {
        return `<tr><th scope="row">Tiết ${period}<small>${escape(startsAt)}–${escape(endsAt)}</small></th>
        ${weekdays
          .map((_, dayIndex) => {
            const day = dayIndex + 1;
            const key = `${day}:${period}`;
            const current = bySlot.get(key) || 'free';
            return `<td id="slot-${day}-${period}">${
              draft
                ? `<button class="preview-slot ${current}" type="button" data-action="timetable-cell"
                data-key="${key}" aria-label="${weekdays[day - 1]}, tiết ${period}" aria-pressed="${draft.has(key)}" ${!scheduleDayInRange(week, day, startDate, endDate) ? 'disabled' : ''}>${draft.has(key) ? '✓' : current === 'busy' ? 'Bận' : ''}</button>`
                : slotMarkup(
                    day,
                    period,
                    current === 'busy',
                    !editable || !scheduleDayInRange(week, day, startDate, endDate),
                  )
            }</td>`;
          })
          .join('')}</tr>`;
      })
      .join('')}</tbody>
  </table>`;
}

function scheduleRange(week) {
  return `${dayMonth.format(weekDate(week))} – ${dateWithYear.format(weekDate(week, 6))}`;
}

function scheduleDayInRange(week, day, start, end) {
  const date = weekDate(week, day - 1)
    .toISOString()
    .slice(0, 10);
  return date >= start && date <= end;
}

function scheduleRangeLabel(schedule, remaining = false) {
  if (!remaining) return scheduleRange(schedule.week);
  return (
    dateWithYear.format(weekDate(schedule.syncStart)) +
    ' – ' +
    dateWithYear.format(weekDate(schedule.endDate))
  );
}

function scheduleSyncOn() {
  return Boolean(state.schedule?.canSync && state.scheduleSync);
}

function scheduleControls(schedule) {
  return `<button class="btn compact" type="button" data-action="schedule-sync"
    aria-pressed="${scheduleSyncOn()}" ${schedule.canSync ? '' : 'disabled'}>Đồng bộ: ${scheduleSyncOn() ? 'Bật' : 'Tắt'}</button>
    <button class="btn compact" type="button" data-action="timetable-open" aria-controls="timetable-import"
      aria-expanded="${$('#timetable-import')?.open || false}" ${schedule.editable ? '' : 'disabled'}>Nhập thời khóa biểu từ ảnh</button>
    <button class="btn compact danger" type="button" data-action="schedule-clear" ${schedule.editable ? '' : 'disabled'}>Bỏ đánh dấu tuần này</button>
    <button class="btn compact danger" type="button" data-action="schedule-clear-all" ${schedule.canClearRemaining ? '' : 'disabled'}>Bỏ đánh dấu toàn bộ</button>`;
}

function scheduleInstruction(schedule) {
  if (!schedule.startDate) return 'Chờ Điều phối viên thiết lập ngày bắt đầu và kết thúc học kỳ.';
  if (!schedule.editable) return 'Tuần này nằm ngoài phạm vi chỉnh sửa của học kỳ.';
  if (schedule.week < schedule.currentWeek)
    return 'Tuần đã qua. Thao tác chỉ áp dụng cho tuần đang xem.';
  return 'Bấm một ô hoặc kéo chuột để chọn vùng. Bật Đồng bộ để áp dụng từ tuần hiện tại đến hết học kỳ.';
}

function renderSchedule(schedule) {
  return `<section class="card" aria-labelledby="schedule-title">
    <header class="card-head schedule-head"><h2 id="schedule-title">Lịch bận theo tuần</h2>
      <div class="schedule-actions">
        <button class="btn compact icon-only" data-action="schedule-week" data-offset="-7" type="button" aria-label="Tuần trước" title="Tuần trước">${icon('left')}</button>
        <output class="schedule-range" id="schedule-range" aria-live="polite">${scheduleRange(schedule.week)}</output>
        <button class="btn compact icon-only" data-action="schedule-week" data-offset="7" type="button" aria-label="Tuần sau" title="Tuần sau">${icon('right')}</button>
        <button class="btn compact" data-action="schedule-week" type="button">Tuần này</button>
      </div>
    </header>
    <p class="schedule-instruction" id="schedule-instruction">${scheduleInstruction(schedule)}</p>
    <div class="timetable-actions button-row" id="schedule-controls">${scheduleControls(schedule)}</div>
    <details class="timetable-import" id="timetable-import">
      <summary hidden>Nhập thời khóa biểu từ ảnh</summary>
      <div class="stack timetable-panel">
        <p>Phạm vi áp dụng <strong id="timetable-range">${scheduleRangeLabel(schedule, scheduleSyncOn())}</strong></p>
        <form data-form="timetable-preview">
          <div class="upload-actions">
            <label class="field">Ảnh PNG hoặc JPEG<input required name="file" type="file" accept="image/png,image/jpeg"></label>
            <button class="btn" type="submit">Phân tích ảnh</button>
          </div>${formFeedback()}
        </form>
        <div id="timetable-confirm" hidden>
          <p>Chọn hoặc bỏ chọn các ô được tô sáng trên lưới trước khi áp dụng.</p>
          <div class="button-row">
            <button id="timetable-apply" class="btn primary" type="button" data-action="timetable-apply"></button>
            <span id="timetable-confirm-range">${scheduleRangeLabel(schedule, scheduleSyncOn())}</span>
            <button class="btn" type="button" data-action="timetable-cancel">Hủy xem trước</button>
          </div>
        </div>
      </div>
    </details>
    <div class="schedule-legend"><span class="legend-item"><span class="legend-swatch"></span>Trống</span>
      <span class="legend-item"><span class="legend-swatch busy"></span>Bận</span>
    </div>
    <div id="schedule-board" class="schedule-board table-scroll" role="region" aria-label="Lịch bận, có thể cuộn ngang" tabindex="0">${renderScheduleBoard(schedule)}</div>
    <p class="schedule-foot">Giờ Việt Nam<span class="schedule-scroll-hint"> __ Vuốt ngang để xem các ngày còn lại</span></p>
  </section>`;
}

function renderOpportunities(activities, pioneerNote) {
  return (
    activitySection(
      'suggestions-title',
      'Gợi ý hoạt động',
      activities.filter((row) => row.recommended),
      false,
      true,
      '<p>Hoạt động đang mở đăng ký phù hợp với Khoa và nội dung bạn còn thiếu</p>' +
        (pioneerNote ? `<p>${escape(pioneerNote)}</p>` : ''),
    ) +
    activitySection(
      'opportunities-title',
      'Hoạt động đang mở đăng ký',
      activities.filter((row) => !row.recommended),
      false,
    )
  );
}

function renderStudentActivities(activities, schedule, pioneerNote, readOnly) {
  return (
    pageHeading(
      'Hoạt động',
      'Tìm cơ hội phù hợp với Khoa và các nội dung còn thiếu điểm chính thức.',
    ) +
    `${readOnly ? '<p class="notice">Học kỳ đang ở chế độ chỉ đọc. Xem hoạt động đã đánh dấu trong <a href="#history">Lịch sử</a>.</p>' : renderSchedule(schedule)}<div id="live-activities" class="stack">${renderOpportunities(activities, pioneerNote)}</div>`
  );
}

function watchActivityBoundaries(activities, version) {
  const times = activities
    .map((activity) => Date.parse(activity.nextTransitionAt))
    .filter(Number.isFinite);
  if (!times.length) return;
  const delay = Math.min(Math.max(250, Math.min(...times) - Date.now()), 2_147_483_647);
  state.activityTimer = setTimeout(() => refreshActivityLists(version), delay);
}

async function refreshActivityLists(version) {
  if (version !== state.viewVersion) return;
  clearTimeout(state.activityTimer);
  const requestVersion = ++state.activityRequestVersion;
  const admin = coordinator();
  const region = $('#live-activities');
  try {
    const data = await api(admin ? '/api/coordinator/activities' : '/api/student/activities');
    if (
      version !== state.viewVersion ||
      requestVersion !== state.activityRequestVersion ||
      !region?.isConnected
    )
      return;
    if (admin) {
      const focused = region.contains(document.activeElement) ? document.activeElement : null;
      const previousForms = new Map(
        Array.from(region.querySelectorAll('[data-preserve-activity-form]'), (form) => [
          form.dataset.preserveActivityForm,
          form,
        ]),
      );
      const template = document.createElement('template');
      template.innerHTML = renderCoordinatorActivityGroups(data);
      template.content.querySelectorAll('[data-preserve-activity-form]').forEach((form) => {
        const previous = previousForms.get(form.dataset.preserveActivityForm);
        if (previous) form.replaceWith(previous);
      });
      region.replaceChildren(template.content);
      if (focused?.isConnected) focused.focus({ preventScroll: true });
    } else {
      const openDetails = new Set(
        Array.from(
          region.querySelectorAll('.activity-details[open]'),
          (details) => details.closest('article').dataset.activityKey,
        ),
      );
      region.innerHTML = renderOpportunities(data.activities, data.pioneerNote);
      for (const details of region.querySelectorAll('.activity-details')) {
        details.open = openDetails.has(details.closest('article').dataset.activityKey);
      }
    }
    watchActivityBoundaries(admin ? [...data.active, ...data.awaiting] : data.activities, version);
  } catch {
    if (version === state.viewVersion && requestVersion === state.activityRequestVersion)
      state.activityTimer = setTimeout(() => refreshActivityLists(version), 30_000);
  }
}

async function loadSchedule(week) {
  const board = $('#schedule-board');
  if (!board || state.scheduleSaving) return;
  cancelScheduleDrag();
  const version = ++state.scheduleVersion;
  const panel = $('#timetable-import');
  if (panel) panel.open = false;
  resetTimetable();
  board.setAttribute('aria-busy', 'true');
  try {
    const schedule = await api(schedulePath(week));
    if (!board.isConnected || version !== state.scheduleVersion) return;
    state.week = schedule.week;
    state.schedule = schedule;
    board.innerHTML = renderScheduleBoard(schedule);
    $('#schedule-range').textContent = scheduleRange(schedule.week);
    $('#schedule-controls').innerHTML = scheduleControls(schedule);
    $('#schedule-instruction').textContent = scheduleInstruction(schedule);
    updateTimetableRange();
  } finally {
    if (version === state.scheduleVersion) board.removeAttribute('aria-busy');
  }
}

function resetTimetable() {
  state.timetableVersion++;
  if (state.timetableDraft) {
    state.timetableDraft = null;
    const board = $('#schedule-board');
    if (board) board.innerHTML = renderScheduleBoard(state.schedule);
  }
  const confirm = $('#timetable-confirm');
  if (confirm) confirm.hidden = true;
}

function updateTimetableRange() {
  const label = scheduleRangeLabel(state.schedule, scheduleSyncOn());
  $('#timetable-range').textContent = label;
  $('#timetable-confirm-range').textContent = label;
}

function updateTimetableCount() {
  const button = $('#timetable-apply');
  const count = state.timetableDraft.size;
  button.textContent = `Áp dụng ${count} ô bận`;
  button.disabled = !count || state.scheduleSaving;
}

async function previewTimetable(form, file) {
  if (state.scheduleSaving || $('#schedule-board').getAttribute('aria-busy') === 'true')
    throw new Error('Hãy đợi lịch tải xong rồi thử lại.');
  resetTimetable();
  const week = state.week;
  const panel = form.closest('details');
  const version = state.timetableVersion;
  const result = await api('/api/student/schedule/image-preview', {
    method: 'POST',
    body: { week, base64: await fileToBase64(file) },
  });
  if (
    !form.isConnected ||
    !panel.open ||
    version !== state.timetableVersion ||
    result.week !== state.week
  )
    return;
  if (!result.cells.length) {
    $('.form-result', form).textContent = 'Không phát hiện tiết bận trong ảnh';
    return;
  }
  const { startDate, endDate } = state.schedule;
  const validCells = result.cells.filter(({ day }) =>
    scheduleDayInRange(week, day, startDate, endDate),
  );
  state.timetableDraft = new Set(validCells.map(({ day, period }) => `${day}:${period}`));
  $('#schedule-board').innerHTML = renderScheduleBoard(state.schedule, state.timetableDraft);
  $('#timetable-confirm').hidden = false;
  updateTimetableCount();
}

async function applyTimetable() {
  if (!state.timetableDraft?.size || state.scheduleSaving) return;
  const panel = $('#timetable-import');
  const week = state.week;
  const version = state.viewVersion;
  const cells = [...state.timetableDraft].map((key) => {
    const [day, period] = key.split(':').map(Number);
    return { day, period };
  });
  state.scheduleSaving = true;
  updateTimetableCount();
  try {
    const schedule = await api('/api/student/schedule/image-apply', {
      method: 'PUT',
      body: { week, cells, sync: scheduleSyncOn(), semesterId: state.schedule.semesterId },
    });
    if (!panel.isConnected) return;
    state.schedule = schedule;
    resetTimetable();
    $('#schedule-board').innerHTML = renderScheduleBoard(schedule);
    panel.open = false;
    toast(`Đã áp dụng ${cells.length} ô bận.`);
    void refreshActivityLists(version);
  } finally {
    state.scheduleSaving = false;
    if (state.timetableDraft) updateTimetableCount();
  }
}

async function clearSchedule(remaining) {
  const board = $('#schedule-board');
  if (state.scheduleSaving || board.getAttribute('aria-busy') === 'true') return;
  const week = state.week;
  if (
    !(await confirmAction(
      'Bỏ tất cả dấu bận trong khoảng ngày này?',
      scheduleRangeLabel(state.schedule, remaining),
    ))
  )
    return;
  if (!board.isConnected || week !== state.week || state.scheduleSaving) return;
  const version = state.viewVersion;
  state.scheduleSaving = true;
  try {
    const schedule = await api('/api/student/schedule/clear-week', {
      method: 'POST',
      body: { week, remaining, semesterId: state.schedule.semesterId },
    });
    if (!board.isConnected) return;
    state.schedule = schedule;
    $('#timetable-import').open = false;
    resetTimetable();
    board.innerHTML = renderScheduleBoard(schedule);
    toast('Đã bỏ đánh dấu trong phạm vi đã chọn.');
    void refreshActivityLists(version);
  } finally {
    state.scheduleSaving = false;
  }
}

function scheduleCanEdit() {
  return (
    state.schedule?.editable &&
    !state.scheduleSaving &&
    !state.timetableDraft &&
    $('#schedule-board')?.getAttribute('aria-busy') !== 'true' &&
    $('[data-form="timetable-preview"]')?.getAttribute('aria-busy') !== 'true'
  );
}

async function updateSchedule(cells, next) {
  if (!scheduleCanEdit()) return;
  const board = $('#schedule-board');
  const week = state.week;
  const version = state.viewVersion;
  const focused = document.activeElement?.dataset;
  state.scheduleSaving = true;
  board.setAttribute('aria-busy', 'true');
  try {
    const schedule = await api('/api/student/schedule', {
      method: 'PUT',
      body: {
        week,
        cells,
        state: next,
        sync: scheduleSyncOn(),
        semesterId: state.schedule.semesterId,
      },
    });
    if (!board.isConnected || state.week !== week) return;
    state.schedule = schedule;
    board.innerHTML = renderScheduleBoard(schedule);
    if (focused?.day && focused.period)
      $(`#slot-${focused.day}-${focused.period} button`, board)?.focus({ preventScroll: true });
    void refreshActivityLists(version);
  } finally {
    state.scheduleSaving = false;
    board.removeAttribute('aria-busy');
  }
}

function paintScheduleDrag(to) {
  const drag = state.scheduleDrag;
  drag.cells = [];
  for (const button of drag.board.querySelectorAll('.slot-toggle')) {
    const day = Number(button.dataset.day),
      period = Number(button.dataset.period);
    const selected =
      !button.disabled &&
      day >= Math.min(drag.from.day, to.day) &&
      day <= Math.max(drag.from.day, to.day) &&
      period >= Math.min(drag.from.period, to.period) &&
      period <= Math.max(drag.from.period, to.period);
    button.classList.toggle('drag-target', selected);
    if (selected) drag.cells.push({ day, period });
  }
}

function cancelScheduleDrag() {
  const drag = state.scheduleDrag;
  if (!drag) return;
  state.scheduleDrag = null;
  for (const button of drag.board.querySelectorAll('.drag-target'))
    button.classList.remove('drag-target');
  if (drag.board.hasPointerCapture(drag.pointer)) drag.board.releasePointerCapture(drag.pointer);
}

function schedulePointerDown(event) {
  const button = event.target.closest('.slot-toggle');
  const board = button?.closest('#schedule-board');
  if (
    !board ||
    event.pointerType !== 'mouse' ||
    event.button !== 0 ||
    button.disabled ||
    !scheduleCanEdit()
  )
    return;
  event.preventDefault();
  const from = { day: Number(button.dataset.day), period: Number(button.dataset.period) };
  state.scheduleDrag = { board, from, next: button.dataset.state, pointer: event.pointerId };
  board.setPointerCapture(event.pointerId);
  paintScheduleDrag(from);
}

function schedulePointerMove(event) {
  const drag = state.scheduleDrag;
  if (!drag || drag.pointer !== event.pointerId) return;
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest('td[id^="slot-"]');
  if (!cell || !drag.board.contains(cell)) return;
  const [, day, period] = cell.id.split('-').map(Number);
  paintScheduleDrag({ day, period });
}

function schedulePointerUp(event) {
  const drag = state.scheduleDrag;
  if (!drag || drag.pointer !== event.pointerId) return;
  schedulePointerMove(event);
  cancelScheduleDrag();
  void updateSchedule(drag.cells, drag.next).catch((error) => toast(error.message, true));
}

function reminderScheduleText(weekday, time) {
  return `${weekdays[weekday - 1]} __ ${time} (giờ Việt Nam)`;
}

function renderReminders(data) {
  const { enabled, connection, mode, weekday = 7, time = '20:00' } = data;
  const connected = connection === 'connected';
  const reconnect = connection === 'reconnect';
  const mock = mode === 'mock' || mode === 'simulated';
  const available = data.configured ?? state.session.auth.gmailConfigured;
  const email = state.session.user.email;
  const notice = state.gmailMessage;
  return (
    pageHeading('Thông báo', 'Cài đặt email nhắc khi một nội dung có điểm chính thức dưới 20.') +
    `${notice ? `<p class="notice ${notice.error ? 'danger' : 'success'}" role="status">${escape(notice.message)}</p>` : ''}
      <section class="card" aria-labelledby="reminder-title">
        <div class="card-head"><div><h2 id="reminder-title">Nhắc qua email</h2>
          <p>Có thể lưu ngày hoặc giờ khác để nhận thêm email trong cùng tuần.</p></div>
          ${pill(enabled ? 'Đang bật' : 'Đã tắt', enabled ? 'success' : 'neutral')}
        </div>
        <div class="card-body">
          <div class="reminder-status">
            <p>Email liệt kê các nội dung dưới 20 điểm và các hoạt động đang mở đăng ký phù hợp với Khoa của bạn.</p>
            <button class="btn ${enabled ? '' : 'primary'}" type="button" data-action="reminder-toggle" data-enabled="${!enabled}" ${available ? '' : 'disabled'}>
              ${icon('mail')}${enabled ? 'Tắt nhắc qua email' : 'Bật nhắc qua email'}
            </button>
          </div>
          <div class="reminder-status">
            <h3>Quyền gửi qua Gmail</h3>
            ${email ? `<p>Địa chỉ gửi và nhận <strong>${escape(email)}</strong></p>` : ''}
            ${pill(connected ? 'Đã kết nối Gmail' : reconnect ? 'Cần kết nối lại Gmail' : 'Chưa kết nối Gmail', connected ? 'success' : 'warning')}
            <p>Hãy cấp quyền gửi thư cho cùng tài khoản Google đang đăng nhập.</p>
            ${
              mock
                ? `<p class="notice">Chế độ dùng thử ghi nhận email gửi giả lập.</p>
              ${!connected ? `<button class="btn primary" type="button" data-action="gmail-mock-connect">${icon('link')}${reconnect ? 'Cấp quyền lại Gmail giả lập' : 'Cấp quyền Gmail giả lập'}</button>` : ''}`
                : !connected && available
                  ? `<a class="btn primary" href="/auth/gmail">${icon('link')}${reconnect ? 'Cấp quyền lại Gmail' : 'Cấp quyền Gmail'}</a>`
                  : !available
                    ? `<button class="btn" type="button" disabled>${icon('link')}Cấp quyền Gmail</button><p class="notice warning">Quyền gửi qua Gmail cần được cấu hình.</p>`
                    : ''
            }
          </div>
        </div>
      </section>
      <section class="card" aria-labelledby="reminder-schedule-title">
        <div class="card-head"><div><h2 id="reminder-schedule-title">Lịch gửi email</h2>
          <p>Lịch đã lưu <strong id="reminder-schedule-value">${escape(reminderScheduleText(weekday, time))}</strong></p></div></div>
        <form class="card-body" data-form="reminder-schedule">
          <div class="reminder-fields">
            <label class="field">Ngày gửi<select name="weekday" required>${weekdays
              .map(
                (day, index) =>
                  `<option value="${index + 1}" ${weekday === index + 1 ? 'selected' : ''}>${day}</option>`,
              )
              .join('')}</select></label>
            <label class="field">Giờ gửi theo giờ Việt Nam<input type="time" name="time" value="${escape(time)}" required></label>
            <button class="btn primary" type="submit">Lưu lịch gửi</button>
          </div>${formFeedback()}
        </form>
      </section>`
  );
}

function renderRegulations() {
  return (
    pageHeading(
      'Quy chế Điểm rèn luyện',
      'Quy chế đánh giá kết quả rèn luyện của sinh viên trình độ đại học hệ chính quy.',
      `<a class="btn" href="${regulationPdf}" target="_blank" rel="noopener noreferrer">${icon('book')}Mở PDF</a>${download(regulationPdf, 'Tải PDF', 'primary')}`,
    ) +
    `<section class="card" aria-label="Tài liệu quy chế">
    <div class="card-head"><div><h2>Quy chế đánh giá kết quả rèn luyện</h2><p>Hiệu lực từ năm học 2025–2026</p></div></div>
    <div class="regulation-pages" tabindex="0" role="region" aria-label="10 trang quy chế điểm rèn luyện">
      ${Array.from({ length: 10 }, (_, index) => {
        const page = index + 1;
        const image = String(page).padStart(2, '0');
        return `<figure><img src="/regulations/page-${image}.png" alt="Quy chế Điểm rèn luyện – trang ${page}" loading="lazy" decoding="async"><figcaption>Trang ${page} / 10</figcaption></figure>`;
      }).join('')}
    </div>
  </section>`
  );
}

function criterionRateDescription(c) {
  if (c.unit === 'gpa') return 'TBHK <5: 0; 5–<6: 5; 6–<7: 6; 7–<8: 7; 8–<9: 8; 9–10: 10 điểm';
  if (c.unit === 'offline') return '7–10 hoạt động: 8; 11–14: 10; từ 15: 12 điểm';
  if (c.unit === 'approved') return 'Theo văn bản phê duyệt';
  return `${c.points > 0 ? '+' : ''}${pretty(c.points)} điểm / ${c.unit === 'semester' ? 'học kỳ' : 'lần'}`;
}
function renderRules() {
  const s = { ...state.catalog.settings, ...state.catalog, source: state.catalog.ruleSource };
  return (
    pageHeading(
      'Quy tắc điểm',
      coordinator()
        ? 'Quy tắc cố định theo bản PDF được cung cấp; chỉ ngưỡng hỗ trợ có thể thay đổi.'
        : 'Tra cứu giới hạn điểm, xếp loại và tiêu chí theo quy chế.',
      `<a class="btn" href="/docs/quy-che-ren-luyen-tdtu.pdf" target="_blank" rel="noopener">${icon('book')}Mở PDF quy chế</a>`,
    ) +
    `<div class="source-panel"><strong>${escape(s.source?.title || 'Quy chế đánh giá kết quả rèn luyện của sinh viên trình độ đại học hệ chính quy')}</strong><p>${escape(s.source?.institution || 'Trường Đại học Tôn Đức Thắng')} __ Hiệu lực từ năm học ${escape(s.source?.effectiveFrom || '2025-2026')} __ ${escape(s.ruleVersion || s.versionName)}</p><p>${escape(s.source?.provenance || 'Bản PDF do người dùng cung cấp.')} Dữ liệu sinh viên minh họa được ghi nhãn riêng với nguồn quy tắc.</p></div><section class="category-cards rules-categories student-categories">${s.categories.map((c) => `<article class="card category-card"><h3>${escape(c.name)}</h3><div class="category-score">${pretty(c.maxPoints)}<small> điểm tối đa</small></div></article>`).join('')}</section><div class="two-col"><section class="card"><div class="card-head"><h2>Giới hạn & nguyên tắc</h2>${pill('Theo PDF', 'success')}</div><div class="card-body rule-notes"><p>Mỗi nội dung tối đa 20 điểm; tổng tối đa 100 điểm.</p><p>Tiêu chí tính theo lần dùng số lần thực tế. Tiêu chí theo học kỳ chỉ ghi nhận một lần mỗi kỳ.</p><p>GPA do khoa đánh giá. Lượt trực tiếp được đếm từ danh sách tham gia đã ghi điểm. Điều 12.11 dùng số điểm đã được phê duyệt theo mục điểm.</p><p>Khiển trách giới hạn xếp loại Khá; cảnh cáo giới hạn Trung bình. Đình chỉ hoặc buộc thôi học không đánh giá. Giới hạn xếp loại không sửa số điểm tính được.</p><p>Điểm năm học là trung bình hai học kỳ đủ dữ liệu; học kỳ thiếu chưa được thay bằng 0. Điểm toàn khóa là trung bình các kỳ thuộc khung chương trình.</p><p>Điểm học tập bình thường và thang quy đổi tập sự/học tập nước ngoài được trình bày riêng; không cộng đồng thời.</p></div></section><section class="card"><div class="card-head"><h2>Phân loại rèn luyện</h2></div><div class="table-scroll legacy-rules-table"><table><thead><tr><th>XẾP LOẠI</th><th>TỪ ĐIỂM</th></tr></thead><tbody>${s.classifications.map((c) => `<tr><td>${pill(c.label)}</td><td>${c.label === 'Kém' ? 'Dưới 35' : pretty(c.min)}</td></tr>`).join('')}</tbody></table></div>${coordinator() ? `<form class="card-body" style="padding-top:18px" data-form="rules"><label>Ngưỡng cảnh báo cần hỗ trợ<input type="number" name="riskThreshold" min="0" max="100" step="1" required value="${escape(s.riskThreshold ?? 50)}"><small>Chỉ phục vụ theo dõi, không thay đổi điểm và ngưỡng xếp loại theo quy chế.</small></label>${formFeedback()}<div class="form-actions"><button class="btn primary" type="submit">Lưu ngưỡng hỗ trợ</button></div></form>` : `<div class="card-body"><p>Ngưỡng cảnh báo cần hỗ trợ: <strong>${pretty(s.riskThreshold ?? 50)} điểm</strong>.</p><p class="inline-note">Đây là ngưỡng theo dõi, không thay đổi điểm hoặc xếp loại theo quy chế.</p></div>`}</section></div>` +
    criteriaCatalogueHtml(s)
  );
}
function criterionSearchText(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
}
function criteriaCatalogueHtml(settings) {
  const criteria = settings.criteria;
  const categories = [...settings.categories, { id: null, name: 'Theo văn bản phê duyệt' }];
  return `<section class="card criterion-catalog">
    <div class="card-head criterion-catalog-head">
      <div><h2>Danh mục tiêu chí</h2><p data-criterion-count aria-live="polite">${pretty(criteria.length)} tiêu chí</p></div>
      <label>Tìm tiêu chí<input data-criterion-search type="search" placeholder="Tên, mã tiêu chí hoặc loại điểm"></label>
    </div>
    ${categories
      .map((category) => {
        const entries = criteria.filter((criterion) => criterion.categoryId === category.id);
        if (!entries.length) return '';
        return `<section data-criterion-group>
        <header class="criterion-group-heading">
          <h3>${escape(category.name)}</h3>
          ${category.id ? `<code>${escape(category.id)}</code>` : '<p>Chọn loại điểm theo văn bản.</p>'}
        </header>
        <div class="table-scroll legacy-rules-table"><table>
          <thead><tr><th>TIÊU CHÍ</th><th>ĐỊNH MỨC</th><th>THẨM QUYỀN / NGUỒN</th></tr></thead>
          <tbody>${entries
            .map((criterion) => {
              const search = [
                criterion.name,
                criterion.id,
                category.name,
                category.id,
                criterion.reference,
              ].join(' ');
              return `<tr data-criterion-text="${escape(criterionSearchText(search))}">
              <td><strong>${escape(criterion.name)}</strong><code class="sub">${escape(criterion.id)}</code></td>
              <td>${escape(criterionRateDescription(criterion))}</td>
              <td>${criterion.studentAllowed ? pill('Sinh viên có thể kê khai', 'success') : pill('Cán bộ đánh giá')}<span class="sub">${escape(criterion.reference)}</span></td>
            </tr>`;
            })
            .join('')}</tbody>
        </table></div>
      </section>`;
      })
      .join('')}
    <p data-criterion-empty class="card-body" hidden>Không tìm thấy tiêu chí phù hợp.</p>
  </section>`;
}
document.addEventListener('input', (event) => {
  if (!event.target.matches('[data-criterion-search]')) return;
  const catalog = event.target.closest('.criterion-catalog');
  const terms = criterionSearchText(event.target.value).trim().split(/\s+/);
  let count = 0;
  for (const group of catalog.querySelectorAll('[data-criterion-group]')) {
    let groupCount = 0;
    for (const row of group.querySelectorAll('[data-criterion-text]')) {
      row.hidden = !terms.every((term) => row.dataset.criterionText.includes(term));
      if (!row.hidden) groupCount++;
    }
    group.hidden = groupCount === 0;
    count += groupCount;
  }
  $('[data-criterion-count]', catalog).textContent = `${pretty(count)} tiêu chí`;
  $('[data-criterion-empty]', catalog).hidden = count !== 0;
});

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result).split(',', 2)[1]));
    reader.addEventListener('error', () => reject(new Error('Không đọc được tệp Excel.')));
    reader.readAsDataURL(file);
  });
}

async function submitUpload(form, fields) {
  const file = fields.get('file');
  if (!file?.name) throw new Error('Chọn tệp Excel trước khi nhập.');
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Chọn tệp Excel có đuôi .xlsx.');
  const { kind, activityId } = form.dataset;
  const path =
    kind === 'attendance'
      ? `/api/coordinator/activities/${encodeURIComponent(activityId)}/attendance`
      : `/api/coordinator/import/${kind}`;
  const query = '?semesterId=' + encodeURIComponent(state.catalog.settings.semester.id);
  const data = await api(path + query, {
    method: 'POST',
    body: {
      fileName: file.name,
      base64: await fileToBase64(file),
    },
  });
  form.reset();
  const message = ['students', 'manual', 'exception'].includes(kind)
    ? `Đã thêm ${pretty(data.inserted)}, cập nhật ${pretty(data.updated)}, bỏ qua ${pretty(data.skipped)} dòng trùng.`
    : `Đã ghi điểm ${pretty(data.inserted)} lượt tham gia. Bỏ qua ${pretty(data.skipped)} lượt đã ghi điểm hoặc bị trùng.`;
  $('.form-result', form).innerHTML = `<p class="notice success">${escape(message)}</p>`;
}

async function submitForm(event) {
  const form = event.target;
  const action = form.dataset.form;
  if (!action) return;
  event.preventDefault();
  if (form.getAttribute('aria-busy') === 'true') return;
  const fields = new FormData(form);
  const button = event.submitter || $('button[type="submit"]', form);
  form.setAttribute('aria-busy', 'true');
  button.disabled = true;
  $('.form-error', form).textContent = '';
  $('.form-result', form).textContent = '';
  try {
    switch (action) {
      case 'timetable-preview': {
        const file = fields.get('file');
        if (file.size > 8 * 1024 * 1024) throw new Error('Ảnh vượt quá giới hạn 8 MB.');
        await previewTimetable(form, file);
        break;
      }
      case 'semester': {
        const body = Object.fromEntries(fields);
        body.action = event.submitter?.value || body.action;
        await api('/api/coordinator/semesters', { method: 'POST', body });
        await renderView();
        break;
      }
      case 'assessment-save': {
        const body = Object.fromEntries(fields);
        for (const key of ['complianceConfirmed', 'finalSemester', 'specialApproved'])
          body[key] = fields.has(key);
        const result = await api(
          '/api/coordinator/assessments/' +
            encodeURIComponent(body.mssv.trim()) +
            '?semesterId=' +
            encodeURIComponent(body.semesterId),
          { method: 'PUT', body },
        );
        if (
          state.view === 'assessment' &&
          body.semesterId === state.assessmentSemester &&
          $('#assessment-results')
        ) {
          const student = state.assessmentStudents.find(({ mssv }) => mssv === result.mssv);
          if (student) student.official = result.official;
          $('#assessment-results').innerHTML = renderAssessmentRoster();
          if (form.isConnected) $('#assessment-detail').innerHTML = renderAssessmentEditor(result);
        }
        toast('Đã lưu đánh giá.');
        break;
      }
      case 'upload':
        await submitUpload(form, fields);
        break;
      case 'activity': {
        const body = {
          semesterId: state.catalog.settings.semester.id,
          title: fields.get('title'),
          facultyIds: fields.getAll('facultyIds'),
          criterionId: fields.get('criterionId'),
          registrationOpensAt: fields.get('registrationOpensAt'),
          registrationClosesAt: fields.get('registrationClosesAt'),
          startsAt: fields.get('startsAt'),
          endsAt: fields.get('endsAt'),
          facebookUrl: fields.get('facebookUrl'),
        };
        if (!body.facultyIds.length) throw new Error('Chọn ít nhất một Khoa được tham gia.');
        const preview = await api('/api/coordinator/activities/preview', { method: 'POST', body });
        if (!form.isConnected || !(await confirmActivity(preview))) break;
        await api('/api/coordinator/activities', {
          method: 'POST',
          body: { ...body, requestId: crypto.randomUUID() },
        });
        toast('Đã công bố hoạt động.');
        if (form.isConnected) {
          form.reset();
          syncFacultySelection(form);
          form.closest('details').open = false;
          await refreshActivityLists(state.viewVersion);
        }
        break;
      }
      case 'activity-time': {
        await api(
          `/api/coordinator/activities/${encodeURIComponent(form.dataset.activityId)}/time`,
          {
            method: 'PUT',
            body: { startsAt: fields.get('startsAt'), endsAt: fields.get('endsAt') },
          },
        );
        toast('Đã lưu giờ tổ chức.');
        if (form.isConnected) await refreshActivityLists(state.viewVersion);
        break;
      }
      case 'reminder-schedule': {
        const result = await api('/api/student/reminders/schedule', {
          method: 'PUT',
          body: { weekday: Number(fields.get('weekday')), time: fields.get('time') },
        });
        if (form.isConnected) {
          $('#reminder-schedule-value').textContent = reminderScheduleText(
            result.weekday,
            result.time,
          );
          $('.form-result', form).innerHTML =
            '<p class="notice success">Đã lưu lịch gửi email.</p>';
        }
        break;
      }
      case 'rules':
        await api('/api/rules', {
          method: 'PUT',
          body: { riskThreshold: Number(fields.get('riskThreshold')) },
        });
        state.catalog = await api('/api/catalog');
        $('.form-result', form).innerHTML = '<p class="notice success">Đã lưu ngưỡng cảnh báo.</p>';
        break;
    }
  } catch (error) {
    formError(form, error);
  } finally {
    button.disabled = false;
    form.removeAttribute('aria-busy');
  }
}

async function toggleBookmark(button) {
  if (button.getAttribute('aria-busy') === 'true') return;
  const version = state.viewVersion;
  const requestVersion = state.activityRequestVersion;
  const { key } = button.dataset;
  const selected = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-busy', 'true');
  try {
    if (!selected && !(await confirmAction('Bỏ dấu hoạt động này?'))) return;
    await api(`/api/student/notes/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: { selected },
    });
    if (state.view === 'history') {
      await renderView();
      return;
    }
    const current = $('[data-action="bookmark-activity"][data-key="' + CSS.escape(key) + '"]');
    if (current) {
      const label = bookmarkLabel(selected);
      current.setAttribute('aria-pressed', String(selected));
      current.setAttribute('aria-label', label);
      current.title = label;
    }
    if (requestVersion !== state.activityRequestVersion) void refreshActivityLists(version);
    toast(selected ? 'Đã đánh dấu dự kiến.' : 'Đã bỏ đánh dấu dự kiến.');
  } finally {
    button.removeAttribute('aria-busy');
  }
}

async function copyCode(code) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(code);
      toast('Đã sao chép mã hoạt động.');
      return;
    } catch {
      // Clipboard write is available only when the browser grants access.
    }
  }
  const field = document.createElement('textarea');
  field.value = code;
  field.className = 'sr-only';
  document.body.append(field);
  const focused = document.activeElement;
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } finally {
    field.remove();
    focused?.focus();
  }
  if (!copied) throw new Error('Hãy chọn mã hoạt động và sao chép thủ công.');
  toast('Đã sao chép mã hoạt động.');
}

async function clickAction(event) {
  const link = event.target.closest('[data-route]');
  if (link) {
    if (link.dataset.route === state.view) toggleMenu(false);
    return;
  }
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id, group, offset, enabled } = button.dataset;
  try {
    switch (action) {
      case 'demo-login':
        button.disabled = true;
        await api('/api/auth/demo', { method: 'POST', body: { userId: id } });
        state.authError = '';
        await initialize();
        break;
      case 'logout':
        await api('/api/auth/logout', { method: 'POST', body: {} });
        window.location.assign('./');
        break;
      case 'menu':
        toggleMenu(!$('.shell').classList.contains('menu-open'));
        break;
      case 'retry-view':
        await renderView();
        break;
      case 'retry-start':
        await initialize();
        break;
      case 'suggestion-open':
      case 'suggestion-scope': {
        const section = button.closest('[data-group-suggestion]');
        await openSuggestion(
          section,
          action === 'suggestion-scope' ? { id, type: button.dataset.scope } : null,
        );
        break;
      }
      case 'suggestion-all':
      case 'suggestion-page':
      case 'suggestion-student': {
        const section = button.closest('[data-group-suggestion]');
        const panel = suggestionPanels.get(section);
        if (action === 'suggestion-all') {
          panel.scope = null;
          panel.page = 1;
          panel.student = '';
          renderSuggestionPanel(section, panel);
        } else if (action === 'suggestion-page') {
          panel.page += Number(offset);
          renderSuggestionStudents(section, panel);
        } else {
          panel.student = id;
          renderSuggestionStudents(section, panel);
          renderSuggestionActivities(section, panel);
          const heading = $('.suggestion-activity-results h4', section);
          heading.tabIndex = -1;
          heading.focus();
        }
        break;
      }
      case 'filter-metric':
        state.overview.group = state.overview.group === group ? '' : group;
        $('#overview-group').value = state.overview.group;
        state.overview.page = 1;
        await loadOverviewResults();
        break;
      case 'overview-page':
        state.overview.page = Math.max(1, state.overview.page + Number(offset));
        await loadOverviewResults();
        break;
      case 'activity-page':
        activityFilter(id).page += Number(offset);
        updateActivityResults(id);
        break;
      case 'activity-all-faculties': {
        const dropdown = button.closest('details');
        activityFilter(id).faculties = [];
        activityFilter(id).page = 1;
        for (const input of dropdown.querySelectorAll('input:checked')) input.checked = false;
        document.getElementById(`${id}-faculty-value`).textContent = 'Tất cả';
        dropdown.open = false;
        dropdown.querySelector('summary').focus();
        updateActivityResults(id);
        break;
      }
      case 'assessment-page':
        state.assessmentPage += Number(offset);
        $('#assessment-results').innerHTML = renderAssessmentRoster();
        break;
      case 'assessment-open': {
        const semester = state.assessmentSemester;
        const version = state.viewVersion;
        const detail = $('#assessment-detail');
        const request = (state.assessmentRequest || 0) + 1;
        state.assessmentRequest = request;
        const row = await api(
          `/api/coordinator/assessments/${encodeURIComponent(id)}?semesterId=${encodeURIComponent(semester)}`,
        );
        if (
          version === state.viewVersion &&
          request === state.assessmentRequest &&
          detail.isConnected
        ) {
          detail.innerHTML = renderAssessmentEditor(row);
          const heading = detail.querySelector('h2');
          heading.tabIndex = -1;
          heading.focus();
        }
        break;
      }
      case 'copy-activity':
        await copyCode(id);
        break;
      case 'bookmark-activity':
        await toggleBookmark(button);
        break;
      case 'schedule-week': {
        const week = offset
          ? weekDate(state.week, Number(offset)).toISOString().slice(0, 10)
          : null;
        await loadSchedule(week);
        break;
      }
      case 'timetable-open': {
        const panel = $('#timetable-import');
        panel.open = !panel.open;
        break;
      }
      case 'schedule-clear':
      case 'schedule-clear-all':
        await clearSchedule(action === 'schedule-clear-all');
        break;
      case 'schedule-sync':
        if (state.schedule?.canSync && !state.scheduleSaving) {
          state.scheduleSync = !state.scheduleSync;
          $('#schedule-controls').innerHTML = scheduleControls(state.schedule);
          $('[data-action="schedule-sync"]').focus();
          updateTimetableRange();
        }
        break;
      case 'schedule-cell':
        if (event.detail === 0 || event.pointerType !== 'mouse')
          await updateSchedule(
            [{ day: Number(button.dataset.day), period: Number(button.dataset.period) }],
            button.dataset.state,
          );
        break;
      case 'timetable-cell': {
        if (!state.timetableDraft || state.scheduleSaving) break;
        const key = button.dataset.key;
        if (state.timetableDraft.has(key)) state.timetableDraft.delete(key);
        else state.timetableDraft.add(key);
        const selected = state.timetableDraft.has(key);
        button.setAttribute('aria-pressed', String(selected));
        button.textContent = selected ? '✓' : '';
        if (!selected && button.classList.contains('busy')) button.textContent = 'Bận';
        updateTimetableCount();
        break;
      }
      case 'timetable-apply':
        await applyTimetable();
        break;
      case 'timetable-cancel':
        $('#timetable-import').open = false;
        resetTimetable();
        break;
      case 'reminder-toggle':
        button.disabled = true;
        await api('/api/student/reminders', {
          method: 'PUT',
          body: { enabled: enabled === 'true' },
        });
        state.gmailMessage = null;
        if (button.isConnected) await renderView();
        break;
      case 'gmail-mock-connect':
        button.disabled = true;
        await api('/api/student/reminders/mock-connect', { method: 'POST', body: {} });
        state.gmailMessage = { message: 'Đã kết nối Gmail giả lập.' };
        if (button.isConnected) await renderView();
        break;
    }
  } catch (error) {
    button.disabled = false;
    toast(error.message, true);
  }
}

function overviewChange(event) {
  const key = {
    'overview-query': 'query',
    'overview-faculty': 'faculty',
    'overview-group': 'group',
  }[event.target.id];
  if (
    !key ||
    (key === 'query' && event.type !== 'input') ||
    (key !== 'query' && event.type !== 'change')
  )
    return;
  state.overview[key] = event.target.value;
  state.overview.page = 1;
  clearTimeout(state.overviewTimer);
  if (key === 'query') state.overviewTimer = setTimeout(loadOverviewResults, 220);
  else loadOverviewResults();
}

function readAuthMessage() {
  const url = new URL(window.location.href);
  const authError = url.searchParams.get('authError');
  const gmailError = url.searchParams.get('gmailError');
  const gmailConnected = url.searchParams.get('gmailConnected') === '1';
  if (!authError && !gmailError && !gmailConnected) return;
  if (authError) state.authError = authError;
  if (gmailError || gmailConnected) {
    state.gmailMessage = {
      message: gmailError || 'Đã cấp quyền gửi qua Gmail.',
      error: Boolean(gmailError),
    };
    url.hash = 'notifications';
  }
  for (const key of ['authError', 'gmailError', 'gmailConnected']) url.searchParams.delete(key);
  history.replaceState(null, '', url);
}

async function initialize() {
  try {
    state.session = await api('/api/session');
    if (!state.session.user) {
      document.title = 'Đăng nhập __ TDTU ĐRL';
      renderLogin();
      return;
    }
    state.catalog = await api('/api/catalog');
    renderShell();
    await renderView();
  } catch (error) {
    $('#app').innerHTML = `<main class="boot"><div class="stack" role="alert">
      <p>${escape(error.message)}</p><button class="btn" type="button" data-action="retry-start">Thử lại</button>
      </div></main>`;
  }
}

document.addEventListener('pointerdown', schedulePointerDown);
document.addEventListener('pointermove', schedulePointerMove);
document.addEventListener('pointerup', schedulePointerUp);
document.addEventListener('pointercancel', cancelScheduleDrag);
document.addEventListener('lostpointercapture', cancelScheduleDrag);
document.addEventListener('click', clickAction);
document.addEventListener(
  'toggle',
  (event) => {
    if (event.target.id !== 'timetable-import' || !event.target.isConnected) return;
    $('[data-action="timetable-open"]').setAttribute('aria-expanded', String(event.target.open));
    if (!event.target.open) {
      resetTimetable();
      const form = $('form', event.target);
      form.reset();
      $('.form-error', form).textContent = '';
      $('.form-result', form).textContent = '';
    }
  },
  true,
);
document.addEventListener('submit', submitForm);
document.addEventListener('input', overviewChange);
document.addEventListener('input', suggestionFilterChange);
document.addEventListener('change', suggestionFilterChange);
document.addEventListener('input', (event) => {
  if (event.target.id !== 'assessment-query') return;
  state.assessmentQuery = event.target.value;
  state.assessmentPage = 1;
  $('#assessment-results').innerHTML = renderAssessmentRoster();
});
document.addEventListener('click', (event) => {
  for (const dropdown of document.querySelectorAll('.faculty-filter[open]'))
    if (!dropdown.contains(event.target)) dropdown.open = false;
});
document.addEventListener('input', updateActivityFilter);
document.addEventListener('change', updateActivityFilter);
document.addEventListener('change', overviewChange);
document.addEventListener('change', activityFacultyChange);
document.addEventListener('change', (event) => {
  const { id, value } = event.target;
  if (id === 'student-semester') {
    state.studentSemester = value;
    void renderView();
  }
  if (id === 'assessment-semester') {
    state.assessmentSemester = value;
    state.assessmentPage = 1;
    void renderView();
  }
  if (id === 'assessment-mode') {
    event.target.form.elements.monthsAbroad.disabled = value !== 'overseas';
    for (const field of event.target.form.querySelectorAll('[data-assessment-mode]'))
      field.hidden = field.dataset.assessmentMode !== (value === 'normal' ? 'normal' : 'special');
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    cancelScheduleDrag();
    const dropdown = event.target.closest?.('.faculty-filter[open]');
    if (dropdown) {
      dropdown.open = false;
      dropdown.querySelector('summary').focus();
    }
  }
  if (event.key === 'Escape' && $('.shell')?.classList.contains('menu-open')) {
    toggleMenu(false);
    $('.mobile-menu').focus();
  }
});
window.addEventListener('hashchange', () => renderView({ moveFocus: true }));
readAuthMessage();
initialize();

document.addEventListener('click', async (event) => {
  const link = event.target.closest?.('a[download][href^="/api/coordinator/reports.xlsx"]');
  if (!link) return;
  event.preventDefault();
  try {
    const response = await fetch(link.href);
    if (!response.ok) throw new Error((await response.json()).error);
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download =
      /filename="([^"]+)"/.exec(response.headers.get('content-disposition'))?.[1] ||
      'tdtu-drl.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (error) {
    toast(error.message || 'Không tải được báo cáo.', true);
  }
});
