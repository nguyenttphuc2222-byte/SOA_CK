import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const directory = mkdtempSync(join(tmpdir(), 'tdtu-ver2-persistence-'));
const base = 'http://127.0.0.1:31382';
const env = { ...process.env, DATA_DIR: directory, BASE_URL: base, PORT: '31382',
  HOST: '127.0.0.1', DEMO_ENABLED: 'true', REMINDER_MODE: 'mock' };

async function launch() {
  const child = spawn(process.execPath, ['scripts/start-node.mjs'], { env, windowsHide: true });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output += data; });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (output.includes('Tệp SQLite') && (await fetch(base+'/api/health').catch(()=>null))?.ok) {
      assert(output.includes(directory));
      return child;
    }
    if (child.exitCode !== null || output.includes('EADDRINUSE')) break;
    await sleep(100);
  }
  if (child.exitCode === null) stop(child);
  throw new Error(output || 'Không khởi động được tiến trình Node.js kiểm thử');
}

function stop(child) {
  if (child.exitCode === null) execFileSync('taskkill.exe',['/PID', String(child.pid),'/T','/F'],{windowsHide:true});
}

async function observe(write) {
  const client = async (userId) => {
    const response = await fetch(base+'/api/auth/demo',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({userId})});
    assert(response.ok);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    return async (route, method='GET', body) => {
      const r = await fetch(base+route,{method,headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
      const result = await r.json();
      assert(r.ok, JSON.stringify(result));
      return result;
    };
  };
  const admin = await client('demo-coordinator');
  const student = await client('3456h003');
  const endpoint = '/api/coordinator/assessments/3456h003';
  if (write) {
    const row = await admin(endpoint);
    await admin(endpoint,'PUT',{...row.assessment,semesterId:row.semester.id,complianceConfirmed:true});
  }
  const overview = await admin('/api/coordinator/overview');
  const activities = await admin('/api/coordinator/activities');
  const grade = await student('/api/student/overview');
  return { count:overview.total, score:grade.official, semester:grade.semester.id,
    activities:[...activities.active,...activities.awaiting].map(row => row.activityID).sort() };
}

assert.equal(process.platform,'win32');
let child = await launch();
try {
  const before = await observe(true);
  assert.equal(before.count,25);
  assert.equal(before.score.categories.compliance,20);
  assert(before.activities.length > 0);
  stop(child);
  child = await launch();
  assert.deepEqual(await observe(false),before);
  console.log(JSON.stringify(before));
} finally {
  stop(child);
}
