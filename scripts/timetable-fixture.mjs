import sharp from 'sharp';

export function timetableFixture({ blank = false } = {}) {
  const widths = [76, 135, 94, 101, 122, 103, 96, 110];
  const heights = [25, 26, 21, 22, 34, 30, 26, 24, 30, 25, 22, 27, 31, 22, 30, 24];
  const xs = widths.reduce((a, w) => [...a, a.at(-1) + w], [12]);
  const ys = heights.reduce((a, h) => [...a, a.at(-1) + h], [82]);
  const rect = (x, y, w, h, color) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}"/>`;
  const blue = '#3b5998';
  const header = widths.map((w, x) => rect(xs[x], 43, w - 1, 38, blue)).join('');
  const periods = heights.map((h, y) => rect(xs[0], ys[y], widths[0] - 1, h - 1, blue)).join('');
  const lines = ys.map((y) => rect(xs[1], y - 1, xs.at(-1) - xs[1], 1, '#ccc')).join('');
  const blocks = blank
    ? ''
    : rect(xs[1], ys[3], widths[1] * 0.4, ys[6] - ys[3] - 1, '#eeeeee') +
      rect(xs[4], ys[7], widths[4] - 1, ys[9] - ys[7] - 1, '#bbbbbb') +
      rect(xs[7], ys[15], widths[7] - 1, heights[15] - 1, '#ff4040');
  const width = xs.at(-1) + 12,
    height = ys.at(-1) + 10;
  return sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    ${rect(0, 0, width, height, '#fff')}${rect(500, 5, 75, 14, '#0066bb')}
    ${header}${periods}${lines}${blocks}</svg>`),
  )
    .png()
    .toBuffer();
}
