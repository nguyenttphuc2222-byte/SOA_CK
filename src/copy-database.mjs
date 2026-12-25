import { DatabaseSync, backup } from 'node:sqlite';
import { constants, copyFileSync, existsSync, linkSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const [source, destination] = process.argv.slice(2);
if (!source || !destination) throw new Error('Expected source and destination paths');
const sidecars = ['-wal', '-shm', '-journal'];
if (existsSync(destination)) {
  if (process.env.TDTU_IMPORT === '1') {
    console.log('Existing database retained.');
    process.exit(0);
  }
  throw new Error('Destination already exists. Move the previous export first.');
}
if (sidecars.some(suffix => existsSync(destination + suffix)))
  throw new Error('Found SQLite recovery files at destination. Check the volume.');
const temp = destination + '-' + randomUUID();
const db = new DatabaseSync(source, { readOnly: true });
try {
  if (db.prepare('PRAGMA application_id').get().application_id !== 0x54445232 ||
      !db.prepare("SELECT 1 FROM app_metadata WHERE key='storage-mode-real'").get())
    throw new Error('Expected a real-mode TDTU DRL ver2 database.');
  await backup(db, temp);
  const copy = new DatabaseSync(temp);
  try {
    copy.exec('PRAGMA journal_mode=DELETE');
    if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
        copy.prepare('PRAGMA foreign_key_check').get()) throw new Error('Invalid SQLite backup');
    for (const table of ['students','activities','semesters','awards','assessments'])
      copy.prepare('SELECT 1 FROM ' + table + ' LIMIT 1').get();
  } finally { copy.close(); }
  if (process.env.TDTU_IMPORT === '1') linkSync(temp, destination);
  else copyFileSync(temp, destination, constants.COPYFILE_EXCL);
  console.log('SQLite copy ready:', destination);
} finally {
  db.close();
  for (const suffix of ['', ...sidecars])
    if (existsSync(temp + suffix)) unlinkSync(temp + suffix);
}
