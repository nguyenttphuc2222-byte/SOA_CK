import sharp from 'sharp';

const INVALID =
  'Ảnh không hợp lệ. Vui lòng tải ảnh chụp thời khóa biểu theo tuần có đủ hàng thứ và cột tiết.';
const HEADER =
  'Ảnh thiếu hàng tiêu đề từ Thứ 2 đến Chủ nhật. Vui lòng chụp lại phần trên của bảng thời khóa biểu.';
const PERIODS =
  'Ảnh thiếu cột số tiết hoặc phần bảng từ tiết 1 đến 15. Vui lòng chụp lại đầy đủ cột số tiết bên trái và toàn bộ các hàng đến hết tiết 15.';
const MAX_BYTES = 8 * 1024 * 1024;

function invalid(message = INVALID) {
  throw Object.assign(new Error(message), { status: 400 });
}

function runs(length, matches, minimum) {
  const spans = [];
  let start = 0;
  for (let i = 0; i <= length; i++) {
    if (i < length && matches(i)) continue;
    if (i - start >= minimum) spans.push([start, i]);
    start = i + 1;
  }
  return spans;
}

export async function analyzeTimetable({ base64 } = {}) {
  if (typeof base64 !== 'string' || base64.length > Math.ceil(MAX_BYTES / 3) * 4)
    invalid('Hãy chọn ảnh PNG hoặc JPEG tối đa 8 MB.');
  const input = Buffer.from(base64, 'base64');
  if (!input.length || input.length > MAX_BYTES) invalid();
  let decoded;
  try {
    const img = sharp(input, { limitInputPixels: 12_000_000, failOn: 'error' });
    const { format, pages } = await img.metadata();
    if (!['png', 'jpeg'].includes(format) || (pages ?? 1) !== 1) invalid();
    decoded = await img
      .rotate()
      .flatten({ background: '#fff' })
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    invalid();
  }
  const {
    data,
    info: { width, height, channels },
  } = decoded;
  if (width < 350 || height < 200) invalid();
  const at = (x, y) => (y * width + x) * channels;
  const blue = (x, y) => {
    const i = at(x, y);
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    return Math.abs(r - 59) + Math.abs(g - 89) + Math.abs(b - 152) <= 37;
  };
  const coverage = (from, to, step, matches) => {
    let count = 0,
      total = 0;
    for (let i = from; i < to; i += step) {
      total++;
      if (matches(i)) count++;
    }
    return count / total;
  };
  const headerBands = runs(height, (y) => coverage(0, width, 4, (x) => blue(x, y)) > 0.52, 15);
  const candidates = headerBands.flatMap(([top, bottom]) =>
    [top + 3, bottom - 7].map((strip) => ({
      bottom,
      columns: runs(width, (x) => coverage(strip, strip + 5, 1, (y) => blue(x, y)) > 0.6, 22),
    })),
  );
  const header = candidates.find((row) => row.columns.length === 8);
  if (!header) {
    if (candidates.some((row) => row.columns.length === 7)) invalid(PERIODS);
    for (let x = 0; x < width * 0.24; x += 8) {
      const rail = runs(height, (y) => blue(x, y), 7);
      if (
        rail.length >= 10 &&
        rail.length <= 17 &&
        rail.slice(1).every(([a], i) => a - rail[i][1] <= 5)
      )
        invalid(HEADER);
    }
    if (candidates.some((row) => row.columns.length >= 4 && row.columns.length < 7))
      invalid(HEADER);
    invalid();
  }
  const [[left, right], ...days] = header.columns;
  const edge = Math.round((right - left) * 0.15);
  const rows = runs(
    height,
    (y) =>
      y >= header.bottom - 2 && coverage(left + edge, right - edge, 2, (x) => blue(x, y)) > 0.65,
    7,
  );
  if (
    rows.length < 15 ||
    rows.length > 16 ||
    rows[0][0] - header.bottom > 8 ||
    rows.slice(1).some(([a], i) => a - rows[i][1] > 8) ||
    rows[14][1] === height
  )
    invalid(PERIODS);

  const cells = [];
  for (const [d, [x0, x1]] of days.entries()) {
    for (const [p, [y0, y1]] of rows.slice(0, 15).entries()) {
      if (hasFill(data, at, x0, x1, y0, y1)) cells.push({ day: d + 1, period: p + 1 });
    }
  }
  return cells;
}

// Require a patch of similar nonwhite pixels across several rows and columns.
// Thin borders, text strokes and isolated JPEG artifacts cannot form this patch.
function hasFill(data, at, x0, x1, y0, y1) {
  const cols = 42,
    rows = 13;
  const xInset = Math.max(4, Math.round((x1 - x0) * 0.025));
  const yInset = Math.max(4, Math.round((y1 - y0) * 0.22));
  const sample = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) =>
      at(
        Math.round(x0 + xInset + (x * (x1 - x0 - 2 * xInset - 1)) / (cols - 1)),
        Math.round(y0 + yInset + (y * (y1 - y0 - 2 * yInset - 1)) / (rows - 1)),
      ),
    ),
  );
  for (let y = 0; y < rows - 3; y++)
    for (let x = 0; x < cols - 3; x++) {
      const first = sample[y][x];
      if (Math.min(data[first], data[first + 1], data[first + 2]) >= 247) continue;
      let alike = 0;
      for (let dy = 0; dy < 4; dy++)
        for (let dx = 0; dx < 4; dx++) {
          const next = sample[y + dy][x + dx];
          if (
            Math.min(data[next], data[next + 1], data[next + 2]) < 247 &&
            [0, 1, 2].every((c) => Math.abs(data[first + c] - data[next + c]) <= 12)
          )
            alike++;
        }
      if (alike >= 12) return true;
    }
  return false;
}
