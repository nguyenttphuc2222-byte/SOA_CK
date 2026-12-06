import http from 'node:http';
import { randomUUID } from 'node:crypto';

export async function fetchReport(base, groups, socketPath) {
  const id = randomUUID();
  const body = JSON.stringify({
    groups: groups.map(({ name, students }) => ({
      name,
      students: students.map(({ mssv, name, faculty }) => ({ mssv, name, faculty })),
    })),
  });
  try {
    const bytes = await new Promise((resolve, reject) => {
      const req = http.request(
        new URL('/v1/reports/xlsx', base),
        {
          socketPath,
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-request-id': id },
          signal: AbortSignal.timeout(15000),
        },
        async (res) => {
          try {
            if (
              res.statusCode !== 200 ||
              res.headers['content-type'] !==
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            ) {
              res.resume();
              throw new Error('invalid report response');
            }
            const chunks = [];
            for await (const chunk of res) chunks.push(chunk);
            resolve(Buffer.concat(chunks));
          } catch (e) {
            reject(e);
          }
        },
      );
      req.on('error', reject);
      req.end(body);
    });
    console.info('[app]', id, 'report-service 200');
    return bytes;
  } catch {
    console.warn('[app]', id, 'report-service unavailable');
    throw Object.assign(
      new Error('Dịch vụ báo cáo chưa sẵn sàng. Vui lòng thử xuất Excel lại sau.'),
      { status: 503, code: 'REPORT_UNAVAILABLE' },
    );
  }
}
