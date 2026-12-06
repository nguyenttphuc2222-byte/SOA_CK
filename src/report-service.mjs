import http from 'node:http';
import { exportMetrics } from './export-metrics.mjs';
import { pathToFileURL } from 'node:url';
import ExcelJS from 'exceljs';

const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const names = ['Kém', 'Yếu', 'Trung bình', 'Khá', 'Tốt', 'Xuất sắc', 'Không đánh giá'];
const fail = (status) => {
  throw Object.assign(new Error(), { status });
};

export async function renderReport(groups) {
  if (
    !Array.isArray(groups) ||
    !groups.length ||
    groups.length > names.length ||
    new Set(groups.map((g) => g?.name)).size !== groups.length
  )
    fail(400);
  const book = new ExcelJS.Workbook();
  book.creator = 'TDTU DRL';
  for (const group of groups) {
    if (!names.includes(group?.name) || !Array.isArray(group.students)) fail(400);
    const sheet = book.addWorksheet(group.name, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = [
      { header: 'MSSV', key: 'mssv', width: 18 },
      { header: 'Họ và Tên', key: 'name', width: 38 },
      { header: 'Khoa', key: 'faculty', width: 43 },
    ].map((c) => ({ ...c, style: { numFmt: '@' } }));
    for (const row of group.students) {
      if (!row || !['mssv', 'name', 'faculty'].every((k) => typeof row[k] === 'string')) fail(400);
      sheet.addRow([row.mssv, row.name, row.faculty]);
    }
    const head = sheet.getRow(1);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF174B5A' } };
    head.alignment = { vertical: 'middle' };
    head.height = 24;
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
export function createReportServer() {
  const metrics = exportMetrics();
  return http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.end('ok');
      return;
    }
    if (req.method === 'GET' && req.url === '/metrics') return metrics.send(res);
    const done = req.method === 'POST' && req.url === '/v1/reports/xlsx' ? metrics.start() : null;
    const id = String(req.headers['x-request-id'] || '')
      .replace(/[^0-9a-f-]/gi, '')
      .slice(0, 36);
    try {
      if (req.method !== 'POST' || req.url !== '/v1/reports/xlsx') fail(404);
      if (req.headers['content-type'] !== 'application/json') fail(415);
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) fail(413);
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        fail(400);
      }
      const bytes = await renderReport(body?.groups);
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
      res.end(bytes);
      done(true);
      console.info('[report-service]', id, 'POST /v1/reports/xlsx 200');
    } catch (e) {
      done?.(false);
      res.writeHead(e.status || 500);
      res.end('Report request failed');
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createReportServer();
  server.listen(
    ...(process.env.REPORT_SOCKET
      ? [process.env.REPORT_SOCKET]
      : [Number(process.env.REPORT_PORT || 3031), process.env.REPORT_HOST || '127.0.0.1']),
    () => {
      console.info('[report-service] listening', server.address().port);
      process.send?.({ port: server.address().port });
    },
  );
  process.once('disconnect', () => server.close());
}
