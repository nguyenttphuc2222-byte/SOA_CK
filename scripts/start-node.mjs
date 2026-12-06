import { fork } from 'node:child_process';
import { once } from 'node:events';
const run = (name, env) =>
  fork(new URL('../src/' + name, import.meta.url), [], {
    env,
    execArgv: [],
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  });
let report, app;
try {
  let url = process.env.REPORT_SERVICE_URL;
  if (!url) {
    report = run('report-service.mjs', {
      SystemRoot: process.env.SystemRoot,
      PATH: process.env.PATH,
      REPORT_PORT: '0',
    });
    const [{ port }] = await Promise.race([
      once(report, 'message'),
      once(report, 'exit').then(() => {
        throw new Error('Report service exited before startup');
      }),
    ]);
    url = 'http://127.0.0.1:' + port;
  }
  app = run('server.mjs', { ...process.env, REPORT_SERVICE_URL: url });
  for (const sig of ['SIGINT', 'SIGTERM'])
    process.once(sig, () => {
      app.kill();
      report?.kill();
    });
  const [code] = await once(app, 'exit');
  process.exitCode = code ?? 0;
} finally {
  report?.kill();
}
