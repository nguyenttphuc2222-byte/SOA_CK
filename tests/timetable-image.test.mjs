import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { timetableFixture } from '../scripts/timetable-fixture.mjs';
import { analyzeTimetable } from '../src/timetable-image.mjs';

const detect = (bytes) => analyzeTimetable({ base64: bytes.toString('base64') });

test('timetable images use real boundaries, detect partial pale blocks and ignore period 16', async () => {
  const source = await timetableFixture();
  const cells = [
    { day: 1, period: 4 },
    { day: 1, period: 5 },
    { day: 1, period: 6 },
    { day: 4, period: 8 },
    { day: 4, period: 9 },
  ];
  assert.deepEqual(await detect(source), cells);
  assert.deepEqual(await detect(await sharp(source).jpeg({ quality: 80 }).toBuffer()), cells);
  const { width, height } = await sharp(source).metadata();
  assert.deepEqual(
    await detect(
      await sharp(source)
        .extract({ left: 12, top: 43, width: width - 24, height: height - 53 })
        .png()
        .toBuffer(),
    ),
    cells,
  );
  assert.deepEqual(await detect(await timetableFixture({ blank: true })), []);
});

test('missing headers, incomplete periods and unrelated images are rejected distinctly', async () => {
  const source = await timetableFixture();
  const { width, height } = await sharp(source).metadata();
  const crop = (left, top, w, h) =>
    sharp(source).extract({ left, top, width: w, height: h }).png().toBuffer();
  await assert.rejects(detect(await crop(0, 82, width, height - 82)), /Ảnh thiếu hàng tiêu đề/);
  await assert.rejects(detect(await crop(88, 0, width - 88, height)), /Ảnh thiếu cột số tiết/);
  await assert.rejects(detect(await crop(0, 0, width, height - 75)), /Ảnh thiếu cột số tiết/);
  const other = await sharp({ create: { width, height, channels: 3, background: '#eeffee' } })
    .png()
    .toBuffer();
  await assert.rejects(detect(other), /Ảnh không hợp lệ/);
});
