import { randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

export function endpoint() {
  if (!process.env.REPORT_TEST_IPC) return 0;
  const id = 'tdtu-' + randomUUID();
  return process.platform === 'win32' ? '//./pipe/' + id : path.join(tmpdir(), id + '.sock');
}
export async function reportProcess(t, reuse) {
  const address = reuse?.socketPath || (reuse ? 0 : endpoint());
  const child = fork(new URL('../src/report-service.mjs', import.meta.url), [], {
    env: {
      SystemRoot: process.env.SystemRoot,
      PATH: process.env.PATH,
      REPORT_PORT: reuse ? new URL(reuse.url).port : '0',
      ...(address && { REPORT_SOCKET: address }),
    },
    execArgv: [],
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  const exit = once(child, 'exit');
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exit;
  }
  t.after(stop);
  const [{ port }] = await Promise.race([
    once(child, 'message'),
    exit.then(() => {
      throw Error('report-service exited');
    }),
  ]);
  return { url: 'http://127.0.0.1:' + (port || 3031), socketPath: address || undefined, stop };
}
export function pipeFetch(socketPath, path, { method, headers, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { socketPath, path, method, headers: { host: 'localhost:0', ...headers } },
      async (res) => {
        try {
          const chunks = [];
          for await (const chunk of res) chunks.push(chunk);
          const h = new Headers();
          for (let i = 0; i < res.rawHeaders.length; i += 2)
            h.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
          resolve(
            new Response(chunks.length ? Buffer.concat(chunks) : null, {
              status: res.statusCode,
              headers: h,
            }),
          );
        } catch (e) {
          reject(e);
        }
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
