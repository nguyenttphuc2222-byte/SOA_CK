import ExcelJS from 'exceljs';
import { inflateRawSync } from 'node:zlib';

const LIMIT = 5000;
const MAX_BYTES = 8 * 1024 * 1024;
const layouts = {
  students: [
    { header: 'MSSV', key: 'mssv', width: 18 },
    { header: 'Họ và Tên', key: 'name', width: 38 },
    { header: 'Khoa', key: 'faculty', width: 43 },
  ],
  results: [
    { header: 'MSSV', key: 'mssv', width: 18 },
    { header: 'activityID', key: 'activityID', width: 22 },
  ],
  attendance: [{ header: 'MSSV', key: 'mssv', width: 18 }],
  manual: [
    { header: 'MSSV', key: 'mssv', width: 18 },
    { header: 'Tiêu chí', key: 'criterionId', width: 41 },
    { header: 'Số lượng', key: 'quantity', width: 15 },
    { header: 'Căn cứ hoặc số hiệu văn bản', key: 'reference', width: 39 },
  ],
  exception: [
    { header: 'MSSV', key: 'mssv', width: 18 },
    { header: 'Mục điểm', key: 'categoryId', width: 25 },
    { header: 'Điểm', key: 'points', width: 15 },
    { header: 'Căn cứ hoặc số hiệu văn bản', key: 'reference', width: 39 },
  ],
};

function fail(message, details) {
  throw Object.assign(new Error(message), { status: 400, details });
}

// Check the ZIP before ExcelJS allocates worksheet structures. Keep uploads bounded
// by actual decompressed bytes as well as the compressed request body.
function validateXlsxArchive(buffer) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (
      buffer.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + buffer.readUInt16LE(i + 20) === buffer.length
    ) {
      end = i;
      break;
    }
  }
  if (end < 0) fail('Tệp XLSX không có cấu trúc ZIP hợp lệ.');
  const count = buffer.readUInt16LE(end + 10),
    directorySize = buffer.readUInt32LE(end + 12),
    directoryStart = buffer.readUInt32LE(end + 16);
  if (
    buffer.readUInt16LE(end + 4) !== 0 ||
    buffer.readUInt16LE(end + 6) !== 0 ||
    count !== buffer.readUInt16LE(end + 8) ||
    count > 300 ||
    directoryStart + directorySize > end
  )
    fail('Cấu trúc XLSX vượt giới hạn hỗ trợ.');
  let offset = directoryStart,
    total = 0;
  const names = new Set();
  try {
    for (let i = 0; i < count; i++) {
      if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50)
        fail('Cấu trúc XLSX không hợp lệ.');
      const flags = buffer.readUInt16LE(offset + 8),
        method = buffer.readUInt16LE(offset + 10),
        compressed = buffer.readUInt32LE(offset + 20),
        size = buffer.readUInt32LE(offset + 24);
      const nameLength = buffer.readUInt16LE(offset + 28),
        extraLength = buffer.readUInt16LE(offset + 30),
        commentLength = buffer.readUInt16LE(offset + 32),
        local = buffer.readUInt32LE(offset + 42);
      const next = offset + 46 + nameLength + extraLength + commentLength;
      if (
        next > directoryStart + directorySize ||
        flags & 1 ||
        ![0, 8].includes(method) ||
        size > 16 * 1024 * 1024 ||
        total + size > 64 * 1024 * 1024
      )
        fail('XLSX quá lớn sau giải nén hoặc dùng định dạng không hỗ trợ.');
      const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
      if (names.has(name) || name.includes('..') || name.startsWith('/'))
        fail('XLSX có đường dẫn thành phần không hợp lệ.');
      names.add(name);
      if (local + 30 > directoryStart || buffer.readUInt32LE(local) !== 0x04034b50)
        fail('Thành phần XLSX không hợp lệ.');
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      if (start + compressed > directoryStart) fail('Thành phần XLSX vượt phạm vi tệp.');
      const data = buffer.subarray(start, start + compressed);
      const decoded =
        method === 0 ? data : inflateRawSync(data, { maxOutputLength: 16 * 1024 * 1024 });
      if (decoded.length !== size) fail('Kích thước thành phần XLSX không hợp lệ.');
      total += decoded.length;
      offset = next;
    }
    if (offset !== directoryStart + directorySize) fail('Danh mục thành phần XLSX không hợp lệ.');
  } catch (error) {
    if (error.status === 400) throw error;
    fail('Không đọc được cấu trúc XLSX hoặc tệp vượt giới hạn giải nén.');
  }
}

export async function parseWorkbook({ fileName, base64 }, kind) {
  if (typeof fileName !== 'string' || !/\.xlsx$/i.test(fileName) || typeof base64 !== 'string')
    fail('Hãy chọn một tệp Excel .xlsx.');
  if (base64.length > Math.ceil(MAX_BYTES / 3) * 4) fail('Tệp vượt quá giới hạn 8 MB.');
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length || buffer.length > MAX_BYTES) fail('Tệp rỗng hoặc vượt quá giới hạn 8 MB.');
  validateXlsxArchive(buffer);

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer, { ignoreNodes: ['dataValidations'] });
  } catch {
    fail('Không đọc được tệp XLSX. Hãy kiểm tra định dạng hoặc lưu lại tệp.');
  }
  const sheets = workbook.worksheets.filter(
    (sheet) =>
      sheet.state === 'visible' &&
      (!['manual', 'exception'].includes(kind) || sheet.name !== 'Quy tắc điểm'),
  );
  if (sheets.length !== 1) fail('Tệp nhập cần có đúng một trang tính hiển thị.');
  const [sheet] = sheets;
  if (sheet.rowCount > LIMIT + 1 || sheet.columnCount > 40)
    fail('Mỗi tệp nhập hỗ trợ tối đa 5.000 dòng dữ liệu. Hãy sử dụng đúng cấu trúc mẫu.');
  const columns = layouts[kind];
  const header = sheet.getRow(1);
  const hasValue = (value) => value !== null && value !== undefined && String(value).trim() !== '';
  const unexpectedCells = (row) =>
    row.values.some((value, index) => index > columns.length && hasValue(value));
  if (
    columns.some(({ header: title }, index) => header.getCell(index + 1).value !== title) ||
    unexpectedCells(header)
  )
    fail('Hàng 1 phải có đúng các cột: ' + columns.map(({ header }) => header).join(' | ') + '.');

  const rows = [];
  const details = [];
  sheet.eachRow((row, index) => {
    if (index === 1 || !row.values.some(hasValue)) return;
    if (unexpectedCells(row))
      details.push({ row: index, message: 'Có dữ liệu ngoài các cột của mẫu.' });
    const record = { row: index };
    columns.forEach(({ key, header: title }, column) => {
      const value = row.getCell(column + 1).value;
      if (value && typeof value === 'object' && !Array.isArray(value.richText)) {
        details.push({
          row: index,
          message: 'Cột ' + title + ' cần giá trị văn bản hoặc số, không dùng công thức.',
        });
      } else {
        record[key] = Array.isArray(value?.richText)
          ? value.richText.map((part) => part.text).join('')
          : (value ?? '');
      }
    });
    rows.push(record);
  });
  if (details.length) fail('Kiểm tra các dòng lỗi trong tệp Excel.', details);
  if (!rows.length) fail('Tệp chỉ có tiêu đề, chưa có dòng dữ liệu.');
  return rows;
}

function addTable(workbook, name, kind, rows = []) {
  const layout = layouts[kind];
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = layout.map((column) => ({ ...column, style: { numFmt: '@' } }));
  for (const row of rows) sheet.addRow(row);
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF174B5A' } };
  header.alignment = { vertical: 'middle' };
  header.height = 24;
  return sheet;
}

export async function makeTemplate(kind, faculties, catalog) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TDTU ĐRL';
  const names = {
    students: 'Danh sách sinh viên',
    results: 'Kết quả hoạt động',
    attendance: 'Danh sách tham gia',
    manual: 'Khoản ngoài hoạt động',
    exception: 'Điều 12.11',
  };
  const sheet = addTable(workbook, names[kind], kind);
  if (kind === 'students') {
    const lookup = workbook.addWorksheet('DanhMucKhoa', { state: 'veryHidden' });
    faculties.forEach(({ name }, index) => {
      lookup.getCell(index + 1, 1).value = name.replace(/^Khoa /, '');
    });
    workbook.definedNames.add('DanhMucKhoa!$A$1:$A$' + faculties.length, 'DanhSachKhoa');
    sheet.dataValidations.add('C2:C' + (LIMIT + 1), {
      type: 'list',
      allowBlank: true,
      showErrorMessage: true,
      errorStyle: 'stop',
      errorTitle: 'Khoa không hợp lệ',
      error: 'Hãy chọn Khoa trong danh sách.',
      formulae: ['DanhSachKhoa'],
    });
  }
  if (['manual', 'exception'].includes(kind)) {
    const rules = workbook.addWorksheet('Quy tắc điểm', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    const standard = kind === 'manual';
    const entries = standard
      ? catalog.manualCriteria.filter((row) => ['occurrence', 'semester'].includes(row.unit))
      : catalog.categories;
    rules.addRow(
      standard
        ? ['Tiêu chí', 'Tên đầy đủ', 'Mục điểm', 'Định mức', 'Nguồn']
        : ['Mục điểm', 'Tên đầy đủ', 'Hướng dẫn'],
    );
    for (const row of entries)
      rules.addRow(
        standard
          ? [
              row.id,
              row.name,
              catalog.categories.find((item) => item.id === row.categoryId)?.name,
              row.points + (row.unit === 'semester' ? ' điểm / học kỳ' : ' điểm / lần'),
              row.reference,
            ]
          : [row.id, row.name, 'Chọn ID này và điền số điểm lũy kế được duyệt.'],
      );
    if (standard) rules.addRow(['Số lượng', 'Để trống được tính là 1 lần']);
    [40, 75, 60, 24, 22].forEach((width, i) => {
      rules.getColumn(i + 1).width = width;
    });
    rules.getRow(1).font = { bold: true };
    workbook.definedNames.add("'Quy tắc điểm'!$A$2:$A$" + (entries.length + 1), 'DanhMucDiem');
    sheet.dataValidations.add('B2:B' + (LIMIT + 1), {
      type: 'list',
      formulae: ['DanhMucDiem'],
      showErrorMessage: true,
      errorStyle: 'stop',
      errorTitle: standard ? 'Tiêu chí không hợp lệ' : 'Mục điểm không hợp lệ',
    });
  }
  return workbook.xlsx.writeBuffer();
}
