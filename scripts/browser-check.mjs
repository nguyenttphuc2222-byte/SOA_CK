import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import ExcelJS from 'exceljs';
import { createApp } from '../src/server.mjs';
import { timetableFixture } from './timetable-fixture.mjs';

let instant = new Date('2026-12-01T03:00:00Z');
const app = await createApp({
  port: 0,
  dbPath: ':memory:',
  config: { demoEnabled: true, reminderMode: 'mock', semesterName: 'Học kỳ 1 __ 2026–2027' },
  clock: () => instant,
  startReminders: false,
});
let browser;
try {
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  browser = await chromium.launch({
    ...(process.env.VER2_BROWSER_CHANNEL
      ? { channel: process.env.VER2_BROWSER_CHANNEL }
      : process.platform === 'win32'
        ? { channel: 'msedge' }
        : {}),
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1040 },
    acceptDownloads: true,
    timezoneId: 'America/Los_Angeles',
  });
  await page.clock.install({ time: instant });
  const advanceTo = async (dateTime) => {
    instant = new Date(dateTime);
    const clientTime = await page.evaluate(() => Date.now());
    await page.clock.fastForward(instant.getTime() - clientTime + 500);
  };
  const errors = [];
  page.on('pageerror', (cause) => errors.push(cause.message));
  page.on('console', (message) => {
    const expectedImportRejection =
      message.location().url.split('?')[0].endsWith('/api/coordinator/import/results') &&
      message.text().includes('status of 400');
    if (message.type() === 'error' && !expectedImportRejection) errors.push(message.text());
  });
  const capture = async (name) => {
    if (!process.env.VER2_SCREENSHOTS) return;
    await mkdir(process.env.VER2_SCREENSHOTS, { recursive: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: process.env.VER2_SCREENSHOTS + '/' + name + '.png',
      fullPage: true,
      animations: 'disabled',
    });
  };

  await page.goto('http://127.0.0.1:' + app.server.address().port);
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tiếp tục với Google' })).toBeVisible();
  const loginBrand = page.locator('.login-content > .brand');
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 1040 });
    await expect(loginBrand).toBeVisible();
    const position = await loginBrand.boundingBox();
    assert(position.x >= 0 && position.x <= 40 && position.y >= 0 && position.y <= 24);
  }
  await page.setViewportSize({ width: 1440, height: 1040 });
  await capture('dang-nhap');
  await page.locator('[data-action="demo-login"][data-id="demo-coordinator"]').click();
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible();
  const studentRows = page.locator('#overview-results tbody tr');
  await expect(studentRows).toHaveCount(20);
  await expect(page.locator('#overview-metrics .distribution-row')).toHaveCount(7);
  await expect(page.locator('.distribution-chart strong')).toHaveText('25');
  const distribution = page.locator('#overview-metrics');
  const distributionTable = distribution.getByRole('table');
  const distributionBounds = () =>
    distribution.evaluate((layout) => {
      const chart = layout.querySelector('.distribution-chart').getBoundingClientRect();
      const table = layout.querySelector('.distribution-legend').getBoundingClientRect();
      const container = layout.getBoundingClientRect();
      return {
        chartWidth: chart.width,
        tableHeight: table.height,
        tableWidth: table.width,
        gap: table.left - chart.right,
        center: (chart.left + table.right - container.left - container.right) / 2,
        verticalOffset: (chart.top + chart.bottom - table.top - table.bottom) / 2,
        stacked: chart.bottom <= table.top,
        overflow:
          layout.scrollWidth > layout.clientWidth ||
          layout.querySelector('table').scrollWidth > table.width,
      };
    });
  const desktopDistribution = await distributionBounds();
  assert(Math.abs(desktopDistribution.chartWidth - desktopDistribution.tableHeight) < 1);
  assert(desktopDistribution.tableWidth >= 420 && desktopDistribution.tableWidth <= 500);
  assert.equal(desktopDistribution.gap, 32);
  assert(
    Math.abs(desktopDistribution.center) < 1 && Math.abs(desktopDistribution.verticalOffset) < 1,
  );
  await page.setViewportSize({ width: 320, height: 800 });
  const narrowDistribution = await distributionBounds();
  assert(narrowDistribution.stacked && !narrowDistribution.overflow);
  const populated = distributionTable
    .locator('tbody tr')
    .filter({ has: page.locator('a[download]') })
    .first();
  await expect(populated).toBeVisible();
  const groupLink = populated.getByRole('link');
  const groupUrl = new URL(await groupLink.getAttribute('href'), page.url());
  const totalUrl = new URL(
    await page.getByRole('link', { name: 'Tải báo cáo tổng' }).getAttribute('href'),
    page.url(),
  );
  assert.equal(groupUrl.searchParams.get('semesterId'), totalUrl.searchParams.get('semesterId'));
  const groupDownload = page.waitForEvent('download');
  await groupLink.click();
  const groupReport = new ExcelJS.Workbook();
  await groupReport.xlsx.readFile(await (await groupDownload).path());
  assert.equal(groupReport.worksheets.length, 1);
  assert.equal(groupReport.worksheets[0].name, groupUrl.searchParams.get('group'));
  assert.equal(
    groupReport.worksheets[0].rowCount - 1,
    Number(await populated.locator('td').first().textContent()),
  );
  const emptyGroup = distributionTable
    .locator('tbody tr')
    .filter({ has: page.locator('button[disabled]') })
    .first();
  await expect(emptyGroup.locator('button[disabled]')).toBeDisabled();
  await expect(emptyGroup.locator('td').nth(1)).toHaveText('0%');
  await page.setViewportSize({ width: 1440, height: 1040 });
  const lowGroup = page.locator('[data-group-suggestion="Kém"]');
  const groupToggle = lowGroup.getByRole('button', { name: /^Xem danh sách/ });
  const groupDetails = lowGroup.locator('.group-suggestion-detail');
  await expect(groupDetails).toBeHidden();
  await groupToggle.click();
  const roster = groupDetails.locator('.suggestion-student-results');
  await expect(roster.locator('tbody tr')).toHaveCount(10);
  await roster.getByRole('button', { name: 'Trang sau' }).click();
  await expect(roster.locator('output')).toContainText('2 / ');
  const groupSearch = groupDetails.getByRole('searchbox', { name: 'Tìm kiếm' });
  await groupSearch.fill('3456H003');
  await expect(roster.locator('tbody tr')).toHaveCount(1);
  await expect(roster.locator('tbody tr')).toContainText('3456h003');
  await groupDetails.getByLabel('Khoa').selectOption('LAW');
  await expect(roster.locator('tbody tr')).toHaveCount(0);
  await groupDetails.getByLabel('Khoa').selectOption('');
  await roster.getByRole('button', { name: 'Xem hoạt động' }).click();
  const suggestedActivities = groupDetails.locator('.suggestion-activity-results');
  await expect(suggestedActivities.getByRole('heading')).toContainText('3456h003');
  await expect(
    suggestedActivities.getByRole('columnheader', { name: 'Số điểm cộng thực tế' }),
  ).toBeVisible();
  await expect(
    suggestedActivities.getByRole('link', { name: 'Xem trên Facebook' }).first(),
  ).toHaveAttribute('href', /facebook\.com/);
  await groupDetails.getByRole('searchbox').fill('');
  const eligibleCount = lowGroup.locator('[data-scope="eligible"]').first();
  const eligible = Number((await eligibleCount.textContent()).trim().split('/')[0]);
  await eligibleCount.click();
  await expect(roster.locator('.pagination')).toContainText(`trong ${eligible} sinh viên`);
  await groupDetails.getByRole('button', { name: 'Xem cả nhóm' }).click();
  await expect(roster.locator('tbody tr')).toHaveCount(10);
  await lowGroup.getByRole('button', { name: 'Thu gọn' }).click();
  await expect(groupDetails).toBeHidden();
  await capture('dieu-phoi-vien');
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await expect(studentRows).toHaveCount(5);
  await page.locator('#overview-query').fill('3456H003');
  await expect(studentRows).toHaveCount(1);
  const report = page.waitForEvent('download');
  await page
    .locator('a[href^="/api/coordinator/reports.xlsx?semesterId="]:not([aria-label])')
    .click();
  const downloadedReport = await report;
  assert.match(downloadedReport.suggestedFilename(), /bao-cao-tong\.xlsx$/);
  const exportedReport = new ExcelJS.Workbook();
  await exportedReport.xlsx.readFile(await downloadedReport.path());
  assert.equal(exportedReport.worksheets.length, 6);
  for (const sheet of exportedReport.worksheets) {
    assert(!sheet.name.includes('·'));
    assert.deepEqual(sheet.getRow(1).values.slice(1), ['MSSV', 'Họ và Tên', 'Khoa']);
  }
  await page.locator('[data-route="activities"]').click();
  await expect(page.getByRole('heading', { name: 'Chờ nhập dữ liệu' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sao chép mã hoạt động/ }).first()).toBeVisible();
  const legacy = page.locator('.activity-card').filter({
    has: page.getByRole('heading', { name: 'Tọa đàm nghề nghiệp ngành Công nghệ thông tin' }),
  });
  await expect(legacy).toContainText('Chưa có giờ kết thúc');
  await expect(legacy.locator('[data-attendance-id]')).toHaveCount(0);
  await legacy.getByText('Bổ sung giờ tổ chức', { exact: true }).click();
  const legacyForm = legacy.locator('[data-form="activity-time"]');
  await legacyForm.locator('[name="startsAt"]').fill('2026-12-08T10:05');
  await legacyForm.locator('[name="endsAt"]').fill('2026-12-08T11:00');
  await legacyForm.getByRole('button', { name: 'Lưu giờ tổ chức' }).click();
  await expect(legacy).toContainText('10:05');
  await expect(legacyForm).toHaveCount(0);
  const activityTitle = 'Tình nguyện kiểm thử';
  await page.locator('#activity-form-panel summary').click();
  const activityForm = page.locator('[data-form="activity"]');
  await activityForm.locator('[name="title"]').fill(activityTitle);
  await expect(activityForm.getByText('Giờ tổ chức', { exact: true })).toHaveCount(0);
  await expect(activityForm.locator('[value="academic_publication_wos_scopus"]')).toHaveCount(0);
  await expect(activityForm.locator('[value="academic_publication_recognized"]')).toHaveCount(0);
  const allFaculties = activityForm.locator('[data-select-all-faculties]');
  await allFaculties.check();
  await expect(activityForm.locator('[name="facultyIds"]:checked')).toHaveCount(16);
  await activityForm.locator('[name="facultyIds"][value="LAW"]').uncheck();
  await expect(allFaculties).toHaveJSProperty('indeterminate', true);
  await allFaculties.click();
  await expect(activityForm.locator('[name="facultyIds"]:checked')).toHaveCount(16);
  await allFaculties.uncheck();
  await expect(activityForm.locator('[name="facultyIds"]:checked')).toHaveCount(0);
  await activityForm.locator('[name="facultyIds"][value="IT"]').check();
  await activityForm.locator('[name="criterionId"]').selectOption('community_volunteer');
  await activityForm.locator('[name="registrationOpensAt"]').fill('2026-11-30T09:00');
  await activityForm.locator('[name="registrationClosesAt"]').fill('2026-12-01T19:00');
  await activityForm.locator('[name="startsAt"]').fill('2026-12-02T07:05');
  await activityForm.locator('[name="endsAt"]').fill('2026-12-02T07:30');
  await activityForm
    .locator('[name="facebookUrl"]')
    .fill('https://www.facebook.com/TDTUniversity/posts/123');
  await activityForm.getByRole('button', { name: 'Đăng hoạt động' }).click();
  const preview = page.getByRole('dialog', { name: 'Xem trước hoạt động' });
  await expect(preview).toContainText(activityTitle);
  await preview.getByRole('button', { name: 'Quay lại chỉnh sửa' }).click();
  await expect(activityForm.locator('[name="title"]')).toHaveValue(activityTitle);
  await expect(activityForm.locator('[name="facultyIds"][value="IT"]')).toBeChecked();
  await activityForm.getByRole('button', { name: 'Đăng hoạt động' }).click();
  await preview.getByRole('button', { name: 'Xác nhận đăng' }).click();

  const created = page
    .locator('.activity-card')
    .filter({ has: page.getByRole('heading', { name: activityTitle }) });
  await expect(created).toContainText('Đang mở đăng ký');
  await expect(created).toContainText('07:05');
  await expect(created).toContainText('07:30');
  const liveFilters = page.locator('[data-list-filter="current-activities"]');
  const waitingFilters = page.locator('[data-list-filter="attendance-activities"]');
  await waitingFilters.getByRole('searchbox').fill('không tìm thấy');
  const facultyMenu = liveFilters.locator('.faculty-filter');
  await facultyMenu.locator('summary').click();
  await facultyMenu.locator('input[value="IT"]').check();
  await facultyMenu.locator('input[value="LAW"]').check();
  await expect(facultyMenu.locator('summary')).toHaveText('Đã chọn 2 khoa');
  await liveFilters.locator('[data-activity-filter="category"]').selectOption('community');
  await liveFilters.getByRole('searchbox').fill(activityTitle);
  await expect(created).toBeVisible();
  await expect(waitingFilters.getByRole('searchbox')).toHaveValue('không tìm thấy');
  await liveFilters.getByRole('searchbox').fill('');
  await liveFilters.locator('[data-activity-filter="category"]').selectOption('');
  await liveFilters.getByRole('searchbox').click();
  await facultyMenu.locator('summary').click();
  await facultyMenu.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await expect(facultyMenu.locator('summary')).toHaveText('Tất cả');
  await waitingFilters.getByRole('searchbox').fill('');
  const activityID = await created.locator('code').textContent();
  assert.match(activityID, /^\d+$/);

  const batchActivity = (title, facultyIds, closed) =>
    app.store.createActivity({
      title,
      facultyIds,
      criterionId: 'community_volunteer',
      registrationOpensAt: '2026-11-01T08:00',
      registrationClosesAt: closed ? '2026-11-29T19:00' : '2026-12-08T19:00',
      startsAt: closed ? '2026-11-30T09:00' : '2026-12-09T09:00',
      endsAt: closed ? '2026-11-30T11:00' : '2026-12-09T11:00',
      facebookUrl: 'https://www.facebook.com/TDTUniversity/posts/123',
    });
  for (let index = 0; index < 11; index++) {
    const facultyIds = [index % 2 ? 'LAW' : 'FEEE'];
    batchActivity(
      index < 10 ? 'Bộ phân trang kiểm thử ' + index : 'Bộ phân trang ngoài nhóm 10',
      facultyIds,
      false,
    );
    batchActivity('Bộ lịch sử kiểm thử ' + index, facultyIds, true);
  }
  await page.reload();
  const activeResults = page.locator('[data-activity-results="current-activities"]');
  const waitingResults = page.locator('[data-activity-results="attendance-activities"]');
  await liveFilters.getByRole('searchbox').fill('Bộ phân trang kiểm thử');
  await expect(activeResults.locator('.activity-card')).toHaveCount(10);
  await expect(activeResults.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
  await liveFilters.getByRole('searchbox').fill('Bộ phân trang');
  await expect(activeResults.locator('.activity-card')).toHaveCount(10);
  await activeResults.getByRole('button', { name: 'Trang sau' }).click();
  await expect(activeResults.locator('.activity-card')).toHaveCount(1);
  await waitingFilters.getByRole('searchbox').fill('Bộ lịch sử kiểm thử');
  await waitingResults.getByRole('button', { name: 'Trang sau' }).click();
  await expect(waitingResults.locator('.activity-card')).toHaveCount(1);
  await facultyMenu.locator('summary').click();
  await facultyMenu.locator('input[value="LAW"]').check();
  await facultyMenu.locator('input[value="FEEE"]').check();
  await expect(activeResults.locator('.activity-card')).toHaveCount(10);
  await expect(waitingResults.locator('output')).toHaveText('2 / 2');
  await expect(waitingFilters.getByRole('searchbox')).toHaveValue('Bộ lịch sử kiểm thử');
  await facultyMenu.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await liveFilters.getByRole('searchbox').fill('');
  await waitingFilters.getByRole('searchbox').fill('');

  await page.locator('[data-route="import"]').click();
  const workbook = new ExcelJS.Workbook();
  const input = workbook.addWorksheet('Kết quả hoạt động');
  input.addRows([
    ['MSSV', 'activityID'],
    ['523h0080', activityID],
  ]);
  const importForm = page.locator('[data-form="upload"][data-kind="results"]');
  await importForm.locator('input[type="file"]').setInputFiles({
    name: 'ket-qua.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
  });
  const rejectedImport = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/coordinator/import/results',
  );
  await importForm.getByRole('button', { name: 'Nhập và ghi điểm' }).click();
  assert.equal((await rejectedImport).status(), 400);
  await expect(importForm.locator('.form-error')).toContainText('chưa kết thúc');
  await page.locator('[data-route="assessment"]').click();
  const assessmentResults = page.locator('#assessment-results');
  await expect(assessmentResults.locator('tbody tr')).toHaveCount(10);
  await assessmentResults.getByRole('button', { name: 'Trang sau' }).click();
  const laterRow = assessmentResults.locator('tbody tr').first();
  const laterMssv = await laterRow.locator('td').nth(0).textContent();
  const laterName = await laterRow.locator('td').nth(1).textContent();
  const assessmentSearch = page.getByRole('searchbox', { name: 'Tìm kiếm' });
  await assessmentSearch.fill(
    laterName.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd'),
  );
  await expect(assessmentResults.getByText(laterMssv, { exact: true })).toBeVisible();
  await assessmentSearch.fill(laterMssv.toUpperCase());
  await assessmentResults.getByRole('button', { name: /^Đánh giá/ }).click();
  await expect(page.locator('#assessment-editor [name="mssv"]')).toHaveValue(laterMssv);
  await expect(page.locator('#assessment-editor [name="semesterId"]')).toHaveValue(
    await page.locator('#assessment-semester').inputValue(),
  );
  await expect(page.locator('#assessment-editor')).toBeVisible();
  const assessmentMode = page.locator('#assessment-mode');
  const monthsAbroad = page.locator('#assessment-editor [name="monthsAbroad"]');
  await assessmentMode.selectOption('internship');
  await expect(monthsAbroad).toBeVisible();
  await expect(monthsAbroad).toBeDisabled();
  await assessmentMode.selectOption('overseas');
  await expect(monthsAbroad).toBeEnabled();
  await monthsAbroad.fill('3');
  await assessmentMode.selectOption('internship');
  await expect(monthsAbroad).toBeDisabled();
  await assessmentMode.selectOption('normal');
  await page.getByLabel('Đã xác nhận dữ liệu chấp hành nội quy trong học kỳ').check();
  await page.getByRole('button', { name: 'Lưu đánh giá' }).click();
  await expect(page.getByText('Đã lưu đánh giá.')).toBeVisible();
  await expect(assessmentSearch).toHaveValue(laterMssv.toUpperCase());
  const updatedScore = await assessmentResults.locator('tbody td').nth(3).textContent();
  const updatedClass = await assessmentResults.locator('tbody td').nth(4).textContent();
  await page.locator('[data-route="dashboard"]').click();
  await page.locator('#overview-query').fill(laterMssv);
  await expect(studentRows).toHaveCount(1);
  await expect(studentRows.locator('td').nth(9)).toHaveText(updatedScore);
  await expect(studentRows.locator('td').nth(10)).toHaveText(updatedClass);
  app.store.manageSemester(
    { action: 'create', id: 'legacy-separator', name: 'Kỳ cũ&middot; Bản thử &#183; 2025' },
    'demo',
  );
  app.store.importManualEntries(
    [
      { mssv: '3456h003', categoryId: 'bonus', points: 3, reference: 'ABCZ' },
      { mssv: '3456h003', categoryId: 'bonus', points: 1, reference: 'Giữ · nguyên' },
    ],
    'exception',
    app.store.getSettings().semester.id,
    'demo',
  );
  await page.locator('[data-route="semesters"]').click();
  await expect(page.getByRole('heading', { name: 'Năm học và học kỳ', exact: true })).toBeVisible();
  const activeSemesterHeading = page.getByRole('heading', {
    name: 'Học kỳ 1 __ 2026–2027 __ Mở __ Đang sinh hoạt',
    exact: true,
  });
  assert.equal(
    await activeSemesterHeading.textContent(),
    'Học kỳ 1 __ 2026–2027 __ Mở __ Đang sinh hoạt',
  );
  await expect(
    page.getByRole('heading', { name: 'Kỳ cũ __ Bản thử __ 2025 __ Mở', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Đăng xuất' }).click();

  await page.locator('[data-action="demo-login"][data-id="3456h003"]').click();
  await expect(page.getByText('Điểm chính thức', { exact: true })).toBeVisible();
  await expect(page.getByText('Điểm dự kiến Học thuật', { exact: true })).toBeVisible();
  await expect(page.getByText('Điểm dự kiến Tình nguyện', { exact: true })).toBeVisible();
  await expect(page.getByText('Điểm dự kiến Phong trào', { exact: true })).toBeVisible();
  await expect(page.getByText('Ghi chú điểm dự kiến', { exact: true })).toHaveCount(0);
  const communityProjection = page.locator('[data-projected-category="community"] dd');
  await expect(communityProjection).toHaveText('7 / 20');
  const scores = page.locator('.student-categories');
  await expect(scores.getByText('Xem chi tiết', { exact: true })).toHaveCount(6);
  const cards = scores.locator('.category-card');
  const cardBounds = () =>
    cards.evaluateAll((elements) =>
      elements.map((el) => ({
        top: el.getBoundingClientRect().top + window.scrollY,
        height: el.getBoundingClientRect().height,
        title: el.querySelector('h3').getBoundingClientRect().top + window.scrollY,
        score: el.querySelector('.category-score').getBoundingClientRect().top + window.scrollY,
        progress: el.querySelector('progress').getBoundingClientRect().top + window.scrollY,
        button: el.querySelector('summary').getBoundingClientRect().top + window.scrollY,
      })),
    );
  const initial = await cardBounds();
  for (const card of initial) assert.equal(card.height, initial[0].height);
  assert.deepEqual(initial[1], initial[0]);
  assert.deepEqual(initial[2], initial[0]);
  assert.deepEqual(initial[4], initial[3]);
  assert.deepEqual(initial[5], initial[3]);
  assert.equal(
    await cards
      .first()
      .locator('.category-progress')
      .evaluate((el) => getComputedStyle(el, '::after').content),
    'none',
  );
  await cards.nth(0).getByText('Xem chi tiết', { exact: true }).click();
  const expanded = await cardBounds();
  assert(expanded[0].height > initial[0].height);
  assert.deepEqual(expanded[1], initial[1]);
  assert.deepEqual(expanded[2], initial[2]);
  assert(expanded[3].top > initial[3].top);
  assert.equal(expanded[3].top, expanded[5].top);
  await cards.nth(1).getByText('Xem chi tiết', { exact: true }).click();
  assert((await cardBounds())[1].height > initial[1].height);
  await cards.nth(0).getByText('Xem chi tiết', { exact: true }).click();
  await cards.nth(1).getByText('Xem chi tiết', { exact: true }).click();
  assert.deepEqual(await cardBounds(), initial);
  const community = scores
    .locator('.category-card')
    .filter({ hasText: 'Việc tham gia các hoạt động cộng đồng' });
  await community.getByText('Xem chi tiết', { exact: true }).click();
  await expect(community.locator('.score-detail')).toBeVisible();
  await expect(community.locator('.score-detail')).toContainText('Tham gia hoạt động');
  await expect(community).not.toContainText('Tổng các khoản');
  const bonus = cards.nth(5);
  await bonus.getByText('Xem chi tiết', { exact: true }).click();
  const approved = bonus.locator('.score-detail-list span').filter({ hasText: 'ABCZ' });
  assert.equal(await approved.textContent(), 'Điều 12.11 __ +3 điểm __ ABCZ');
  await expect(bonus.locator('.score-detail-list')).toContainText(
    'Điều 12.11 __ +1 điểm __ Giữ · nguyên',
  );
  await bonus.getByText('Xem chi tiết', { exact: true }).click();
  await capture('sinh-vien');

  await page.getByRole('link', { name: 'Xem hoạt động', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hoạt động đang mở đăng ký', exact: true })).toBeVisible();
  await expect(page.locator('.schedule-table tbody tr')).toHaveCount(15);
  await expect(page.locator('.schedule-table thead th')).toHaveCount(8);
  await expect(page.locator('.activity-code')).toHaveCount(0);
  const suggestions = page.locator('[aria-labelledby="suggestions-title"]');
  const opportunities = page.locator('[aria-labelledby="opportunities-title"]');
  const scheduleFirst = await page.locator('#schedule-board').evaluate((element) => {
    const headings = ['suggestions-title', 'opportunities-title'];
    return headings.every((id) => {
      const heading = document.getElementById(id);
      return (
        heading &&
        Boolean(element.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    });
  });
  assert.equal(scheduleFirst, true);
  const suggested = suggestions.locator('.activity-card').filter({ hasText: activityTitle });
  const filters = suggestions.locator('[data-list-filter]');
  const otherFilters = opportunities.locator('[data-list-filter]');
  await otherFilters.getByRole('searchbox').fill('Tọa đàm');
  await filters.locator('select').selectOption('academic');
  await expect(suggested).toHaveCount(0);
  await filters.locator('select').selectOption('community');
  await expect(suggested).toBeVisible();
  await expect(otherFilters.getByRole('searchbox')).toHaveValue('Tọa đàm');
  await filters.locator('select').selectOption('');
  await otherFilters.getByRole('searchbox').fill('');
  const candidate = opportunities.locator('.activity-card').filter({ hasText: activityTitle });
  await expect(suggested).toHaveAttribute('data-schedule-status', 'clear');
  await expect(candidate).toHaveCount(0);
  await expect(
    suggestions.getByText('Đang mở đăng ký, đúng Khoa, giúp bổ sung điểm và không trùng lịch bận.'),
  ).toHaveCount(0);
  await suggested.getByText('Xem chi tiết', { exact: true }).click();
  await expect(suggested.getByRole('link', { name: 'Xem trên Facebook' })).toBeVisible();
  await expect(suggested.getByText('Không trùng lịch bận', { exact: true })).toBeVisible();
  await suggested.getByRole('button', { name: 'Đánh dấu dự kiến' }).click();
  await expect(suggested.getByRole('button', { name: 'Bỏ đánh dấu' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await capture('goi-y-va-danh-dau');
  await page.locator('[data-route="dashboard"]').click();
  await expect(communityProjection).toHaveText('14 / 20');
  await page.locator('[data-route="activities"]').click();
  await expect(suggested.getByRole('button', { name: 'Bỏ đánh dấu' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const recurring = page.locator('#slot-1-1');
  const weekly = page.locator('#slot-3-1');
  await weekly.locator('.slot-toggle').click();
  await expect(weekly.locator('.schedule-slot')).toHaveClass(/busy/);
  await expect(candidate).toHaveAttribute('data-schedule-status', 'conflict');
  await expect(candidate).toContainText('Trùng lịch');
  await expect(candidate.locator('time[datetime="2026-12-02"]')).toBeVisible();
  await expect(candidate).toContainText('Tiết 1');
  await expect(suggested).toHaveCount(0);
  await candidate.getByRole('button', { name: 'Bỏ đánh dấu' }).click();
  await page.getByRole('button', { name: 'Không', exact: true }).click();
  await expect(candidate.getByRole('button', { name: 'Bỏ đánh dấu' })).toBeVisible();
  await page.locator('[data-route="history"]').click();
  await expect(page.getByRole('heading', { name: 'Hoạt động đã đánh dấu' })).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ dấu', exact: true }).click();
  await page.getByRole('button', { name: 'Có', exact: true }).click();
  await expect(page.getByText('Chưa có hoạt động đã đánh dấu.')).toBeVisible();
  await page.locator('[data-route="activities"]').click();
  await expect(candidate.getByRole('button', { name: 'Đánh dấu dự kiến' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await capture('hoat-dong-trung-lich');
  await weekly.locator('.slot-toggle').click();
  await expect(candidate).toHaveCount(0);
  await expect(suggested).toHaveAttribute('data-schedule-status', 'clear');
  await weekly.locator('.slot-toggle').click();
  await expect(candidate).toHaveAttribute('data-schedule-status', 'conflict');
  const syncOn = page.getByRole('button', { name: 'Đồng bộ: Bật', exact: true });
  const syncOff = page.getByRole('button', { name: 'Đồng bộ: Tắt', exact: true });
  await syncOff.click();
  await recurring.locator('.slot-toggle').click();
  await expect(recurring.locator('.schedule-slot')).toHaveClass(/busy/);
  await page.getByRole('button', { name: 'Tuần sau' }).click();
  await expect(weekly.locator('.schedule-slot')).toHaveClass(/free/);
  await expect(recurring.locator('.schedule-slot')).toHaveClass(/busy/);
  await expect(syncOn).toBeVisible();
  await capture('hoat-dong-va-lich');
  await syncOn.click();
  await recurring.locator('.slot-toggle').click();
  await expect(recurring.locator('.schedule-slot')).toHaveClass(/free/);
  await page.getByRole('button', { name: 'Tuần sau' }).click();
  await expect(recurring.locator('.schedule-slot')).toHaveClass(/busy/);

  await page.locator('[data-route="notifications"]').click();
  const reminderSchedule = page.locator('[data-form="reminder-schedule"]');
  await expect(reminderSchedule.locator('[name="weekday"]')).toHaveValue('7');
  await expect(reminderSchedule.locator('[name="time"]')).toHaveValue('20:00');
  await reminderSchedule.locator('[name="weekday"]').selectOption('4');
  await reminderSchedule.locator('[name="time"]').fill('16:25');
  await reminderSchedule.getByRole('button', { name: 'Lưu lịch gửi' }).click();
  await expect(page.locator('#reminder-schedule-value')).toContainText('Thứ Năm __ 16:25');
  await page.locator('[data-action="gmail-mock-connect"]').click();
  await expect(page.getByText('Đã kết nối Gmail giả lập.')).toBeVisible();
  const reminder = page.locator('[data-action="reminder-toggle"]');
  await reminder.click();
  await expect(reminder).toHaveAttribute('data-enabled', 'false');
  await reminder.click();
  await expect(reminder).toHaveAttribute('data-enabled', 'true');
  await expect(reminderSchedule.locator('[name="weekday"]')).toHaveValue('4');
  await expect(reminderSchedule.locator('[name="time"]')).toHaveValue('16:25');
  await capture('lich-nhac-gmail');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Mở điều hướng' }).click();
  await page.locator('[data-route="dashboard"]').click();
  await expect(communityProjection).toHaveText('7 / 20');
  assert(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
  await capture('tong-quan-dien-thoai');
  const mobileGrid = page.locator('.overview-score-cards');
  assert.equal(
    await mobileGrid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
    1,
  );
  for (const i of [0, 1]) await mobileGrid.locator('summary').nth(i).click();
  await expect(mobileGrid.locator('details[open]')).toHaveCount(2);
  assert(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
  await page.getByRole('button', { name: 'Mở điều hướng' }).click();
  await page.locator('[data-route="activities"]').click();
  await expect(page.getByRole('heading', { name: 'Hoạt động', exact: true })).toBeVisible();
  const board = page.locator('#schedule-board');
  await expect(board).toBeVisible();
  assert(await board.evaluate((el) => el.scrollWidth > el.clientWidth));
  assert(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
  await capture('dien-thoai');
  await page.setViewportSize({ width: 1440, height: 1040 });
  const panel = page.locator('#timetable-import');
  const openTimetable = page.getByRole('button', { name: 'Nhập thời khóa biểu từ ảnh' });
  const uploadTimetable = async (buffer) => {
    await openTimetable.click();
    await panel.locator('input[type=file]').setInputFiles({
      name: 'timetable.png',
      mimeType: 'image/png',
      buffer,
    });
    await panel.getByRole('button', { name: 'Phân tích ảnh' }).click();
  };
  await uploadTimetable(await timetableFixture({ blank: true }));
  await expect(panel).toContainText('Không phát hiện tiết bận trong ảnh');
  await openTimetable.click();
  const image = await timetableFixture();
  const slot = board.locator('#slot-1-4');
  const apply = (count) => panel.getByRole('button', { name: 'Áp dụng ' + count + ' ô bận' });
  const range = page.locator('#schedule-range');
  const step = async (name) => {
    const before = await range.textContent();
    await page.getByRole('button', { name, exact: true }).click();
    await expect(range).not.toHaveText(before);
  };
  await uploadTimetable(image);
  await expect(apply(5)).toBeVisible();
  await panel.getByRole('button', { name: 'Hủy xem trước' }).click();
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot free');
  await uploadTimetable(image);
  await expect(apply(5)).toBeVisible();
  await board.locator('#slot-4-9 button').click();
  await apply(4).click();
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot busy');
  await expect(board.locator('#slot-4-9 .schedule-slot')).toHaveClass('schedule-slot free');
  await step('Tuần sau');
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot free');
  await syncOff.click();
  await uploadTimetable(image);
  await expect(apply(5)).toBeVisible();
  await board.locator('#slot-4-9 button').click();
  await apply(4).click();
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot busy');
  await expect(board.locator('#slot-4-9 .schedule-slot')).toHaveClass('schedule-slot free');

  const drag = async (from, to, cancel = false) => {
    const a = board.locator('#slot-' + from + ' .slot-toggle');
    const b = board.locator('#slot-' + to + ' .slot-toggle');
    await a.scrollIntoViewIfNeeded();
    await b.scrollIntoViewIfNeeded();
    const A = await a.boundingBox(),
      B = await b.boundingBox();
    await page.mouse.move(A.x + A.width / 2, A.y + A.height / 2);
    await page.mouse.down();
    await page.mouse.move(B.x + B.width / 2, B.y + B.height / 2, { steps: 6 });
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
  };
  await syncOn.click();
  const dragSlots = ['2-2', '2-3', '3-2', '3-3'].map((id) =>
    board.locator('#slot-' + id + ' .schedule-slot'),
  );
  await drag('3-3', '2-2', true);
  for (const cell of dragSlots) await expect(cell).toHaveClass('schedule-slot free');
  await board.locator('#slot-2-2 .slot-toggle').click();
  await expect(dragSlots[0]).toHaveClass('schedule-slot busy');
  await drag('3-3', '2-2');
  for (const cell of dragSlots) await expect(cell).toHaveClass('schedule-slot busy');
  await drag('2-2', '3-3');
  for (const cell of dragSlots) await expect(cell).toHaveClass('schedule-slot free');

  const remove = async (name, answer) => {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: answer, exact: true }).click();
  };
  await remove('Bỏ đánh dấu tuần này', 'Không');
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot busy');
  await remove('Bỏ đánh dấu tuần này', 'Có');
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot free');
  await step('Tuần trước');
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot busy');
  await step('Tuần sau');
  await remove('Bỏ đánh dấu toàn bộ', 'Có');
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot free');
  await page.reload();
  await expect(syncOff).toBeVisible();
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot free');
  await slot.locator('.slot-toggle').click();
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot busy');
  await page.reload();
  await expect(slot.locator('.schedule-slot')).toHaveClass('schedule-slot busy');
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await page.locator('[data-action="demo-login"][data-id="demo-coordinator"]').click();
  await page.locator('[data-route="activities"]').click();
  await expect(created).toHaveAttribute('data-lifecycle', 'active');
  await advanceTo('2026-12-01T12:00:00Z');
  await expect(created).toContainText('Đã đóng đăng ký – Chưa kết thúc');
  await expect(created).toHaveAttribute('data-lifecycle', 'active');
  await expect(created.locator('[data-attendance-id]')).toHaveCount(0);
  await page.locator('#activity-form-panel summary').click();
  await activityForm.locator('[name="title"]').fill('Hoạt động đang soạn');
  await advanceTo('2026-12-02T00:30:00Z');
  await expect(created).toHaveAttribute('data-lifecycle', 'awaiting');
  await expect(activityForm.locator('[name="title"]')).toHaveValue('Hoạt động đang soạn');
  await created.getByText('Nhập dữ liệu', { exact: true }).click();
  const attendance = created.locator('[data-form="upload"][data-kind="attendance"]');
  const attendanceWorkbook = new ExcelJS.Workbook();
  attendanceWorkbook.addWorksheet('Tham gia').addRows([['MSSV'], ['523h0080']]);
  await attendance.locator('input[type="file"]').setInputFiles({
    name: 'tham-gia.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await attendanceWorkbook.xlsx.writeBuffer()),
  });
  await attendance.getByRole('button', { name: 'Nhập và ghi điểm' }).click();
  await expect(attendance.locator('.form-result')).toContainText('Đã ghi điểm 1');

  const terms = new URL('/api/coordinator/semesters', page.url()).href;
  const { semester } = await (await page.request.get(terms)).json();
  assert(
    (
      await page.request.post(terms, {
        data: {
          action: 'schedule-dates',
          id: semester.id,
          startDate: '2026-11-16',
          endDate: '2026-12-27',
        },
      })
    ).ok(),
  );
  await advanceTo('2026-12-02T18:00:00Z'); // 03/12 in Vietnam.
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await page.locator('[data-action="demo-login"][data-id="3456h003"]').click();
  await page.locator('[data-route="activities"]').click();
  await expect(syncOff).toBeVisible();
  await remove('Bỏ đánh dấu toàn bộ', 'Có');
  await expect(page.getByText('Đã bỏ đánh dấu trong phạm vi đã chọn.')).toBeVisible();
  await step('Tuần sau');
  await step('Tuần sau');
  await expect(range).toContainText('14/12');
  await syncOff.click();
  await drag('3-4', '3-6');
  await expect(board.locator('#slot-3-6 .schedule-slot')).toHaveClass('schedule-slot busy');
  await drag('4-1', '4-5');
  await expect(board.locator('#slot-4-5 .schedule-slot')).toHaveClass('schedule-slot busy');
  for (const week of ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']) {
    const endpoint = new URL('/api/student/schedule?week=' + week, page.url());
    const data = await (await page.request.get(endpoint.href)).json();
    assert.deepEqual(
      data.cells.map((row) => [row.day, row.period]),
      [
        [3, 4],
        [3, 5],
        [3, 6],
        [4, 1],
        [4, 2],
        [4, 3],
        [4, 4],
        [4, 5],
      ],
    );
  }
  app.store.createActivity({
    title: 'Hoạt động trùng hai ngày',
    criterionId: 'academic_seminar',
    facultyIds: ['IT'],
    registrationOpensAt: '2026-12-01T08:00',
    registrationClosesAt: '2026-12-13T19:00',
    startsAt: '2026-12-14T20:00',
    endsAt: '2026-12-16T12:01',
    facebookUrl: 'https://www.facebook.com/TDTUniversity/posts/123',
  });
  app.store.setSchedule('3456h003', {
    week: '2026-12-14',
    semesterId: semester.id,
    state: 'busy',
    cells: [6, 4, 3, 5].map((period) => ({ day: 2, period })),
  });
  await page.reload();
  const conflictLines = page
    .locator('.activity-card')
    .filter({ hasText: 'Hoạt động trùng hai ngày' })
    .locator('.activity-conflicts li');
  await expect(conflictLines).toHaveText([
    'Thứ ba - 15/12/2026 - Tiết 3, 4, 5, 6',
    'Thứ tư - 16/12/2026 - Tiết 4, 5, 6',
  ]);
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await page.locator('[data-action="demo-login"][data-id="demo-coordinator"]').click();
  for (const action of ['review', 'closed']) {
    assert((await page.request.post(terms, { data: { action, id: semester.id } })).ok());
  }
  await page.locator('[data-route="assessment"]').click();
  await assessmentSearch.fill(laterMssv);
  await assessmentResults.getByRole('button', { name: /^Đánh giá/ }).click();
  await expect(page.locator('#assessment-editor [name="mssv"]')).toHaveValue(laterMssv);
  await expect(page.getByRole('button', { name: 'Lưu đánh giá' })).toBeDisabled();
  assert.deepEqual(errors, []);
  console.log(
    'Browser QA passed for both roles, bookmarks, Excel, activity lifecycle, schedule recommendations and email settings.',
  );
} finally {
  await browser?.close();
  await app.close();
}
