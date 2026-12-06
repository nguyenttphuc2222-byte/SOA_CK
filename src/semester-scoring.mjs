import {
  CATEGORIES,
  academicPoints,
  classifyScore,
  disciplineForEntries,
  offlinePoints,
  placementPoints,
} from './regulations.mjs';

export const activityCategories = ['academic', 'movement', 'community'];
export const receivesDirectVisit = (entry) =>
  entry.participation &&
  activityCategories.includes(entry.categoryId) &&
  !['academic_online', 'movement_online'].includes(entry.criterionId);

export const disciplines = ['none', 'reprimand', 'warning', 'warning2', 'suspended', 'expelled'];
export const defaultAssessment = {
  mode: 'normal',
  discipline: 'none',
  complianceConfirmed: false,
  gpa: null,
  placementGrade: null,
  monthsAbroad: null,
  finalSemester: false,
  specialApproved: false,
  approvalReference: '',
};

export function validateAssessment(input, faculty, fail) {
  const result = {};
  for (const [key, max] of Object.entries({
    gpa: 10,
    placementGrade: 10,
    monthsAbroad: 120,
  })) {
    const raw = input[key];
    const value = raw === '' || raw == null ? null : Number(raw);
    if (
      value !== null &&
      (!['string', 'number'].includes(typeof raw) ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > max)
    )
      fail('Giá trị đánh giá ngoài giới hạn.');
    result[key] = value;
  }
  for (const key of ['complianceConfirmed', 'finalSemester', 'specialApproved']) {
    if (typeof input[key] !== 'boolean') fail('Xác nhận phải là giá trị đúng/sai.');
    result[key] = input[key];
  }
  if (
    !disciplines.includes(input.discipline) ||
    !['normal', 'internship', 'overseas'].includes(input.mode)
  )
    fail('Kỷ luật hoặc chế độ không hợp lệ.');
  result.discipline = input.discipline;
  result.mode = input.mode;
  result.approvalReference =
    typeof input.approvalReference === 'string'
      ? input.approvalReference.trim().slice(0, 1500)
      : '';
  if (result.mode !== 'normal') {
    if (!result.specialApproved || !result.approvalReference)
      fail('Cần xác nhận và văn bản phê duyệt.');
    const name = faculty.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd');
    if (/cong nghe thong tin|dien|khoa hoc ung dung|duoc/.test(name) && !result.finalSemester)
      fail('Khoa này chỉ áp dụng chế độ đặc biệt ở học kỳ cuối.');
    if (result.mode === 'overseas' && !(result.monthsAbroad >= 2))
      fail('Học tập nước ngoài phải từ hai tháng trở lên.');
  }
  return result;
}

export function semesterScore(assessment, entries, extra = [], details) {
  const directVisits = entries.filter(receivesDirectVisit).length;
  const discipline =
    disciplines[
      Math.max(
        disciplines.indexOf(assessment.discipline),
        disciplines.indexOf(disciplineForEntries(entries)),
      )
    ];
  const special = assessment.mode !== 'normal';
  const categories = {};
  const maxima = {};
  for (const { id, maxPoints } of CATEGORIES) {
    maxima[id] = special && id === 'academic' ? 80 : maxPoints;
    const points = [...entries, ...extra]
      .filter((row) => row.categoryId === id)
      .reduce((total, row) => total + row.points, 0);
    let raw = points;
    let reason = '';
    let derived;
    if (id === 'academic' && special && assessment.placementGrade !== null)
      derived = {
        title: 'Quy đổi điểm học kỳ đặc biệt',
        points: placementPoints(assessment.placementGrade),
        reference: assessment.approvalReference,
      };
    if (id === 'academic' && !special && assessment.gpa !== null)
      derived = {
        title: `Điểm trung bình học kỳ (${assessment.gpa})`,
        points: academicPoints(assessment.gpa),
      };
    if (id === 'compliance' && assessment.complianceConfirmed)
      derived = { title: 'Điểm nền sau xác nhận chấp hành nội quy', points: 20 };
    if (id === 'pioneer' && directVisits)
      derived = {
        title: `${directVisits} lượt trực tiếp → ${offlinePoints(directVisits)} điểm`,
        points: offlinePoints(directVisits),
      };
    if (id === 'academic') raw = special ? (derived?.points ?? 0) : points + (derived?.points ?? 0);
    if (id === 'compliance') raw = derived ? derived.points + points : 0;
    if (id === 'pioneer') raw = discipline === 'none' ? points + (derived?.points ?? 0) : 0;
    if (special && !['academic', 'compliance', 'bonus'].includes(id)) raw = 0;
    categories[id] = Math.round(Math.min(maxima[id], raw) * 100) / 100;
    if (details) {
      if (special && id === 'academic')
        reason = 'Chế độ học kỳ đặc biệt dùng điểm quy đổi thay cho điểm học thuật thông thường.';
      if (special && !['academic', 'compliance', 'bonus'].includes(id))
        reason = 'Nội dung này không tính điểm trong chế độ học kỳ đặc biệt.';
      if (id === 'compliance' && !assessment.complianceConfirmed)
        reason = 'Điểm Chấp hành bằng 0 đến khi Điều phối viên xác nhận.';
      if (id === 'pioneer' && discipline !== 'none')
        reason = 'Kỷ luật từ Khiển trách trở lên không được tính điểm Tiên phong.';
      if (['suspended', 'expelled'].includes(discipline))
        reason +=
          (reason ? ' ' : '') + 'Kết quả học kỳ thuộc diện Không đánh giá theo quyết định kỷ luật.';
      const items = entries.filter((row) => row.categoryId === id);
      if (derived) items.push({ ...derived, source: 'Đánh giá học kỳ' });
      const sum = items.reduce((total, row) => total + row.points, 0);
      details[id] = {
        items,
        reason,
        sum: Math.round(sum * 100) / 100,
        max: maxima[id],
        official: categories[id],
      };
      if (id === 'pioneer') {
        details[id].visits = entries.filter(receivesDirectVisit).map(({ title }) => title);
        details[id].visitPoints =
          discipline === 'none' && !special ? offlinePoints(directVisits) : 0;
      }
    }
  }
  const total = Math.min(
    100,
    Math.round(Object.values(categories).reduce((a, b) => a + b, 0) * 100) / 100,
  );
  const classification = classifyScore(total, discipline === 'warning2' ? 'warning' : discipline);
  return {
    activityEligible: !special,
    directVisits,
    directPoints: discipline === 'none' && !special ? offlinePoints(directVisits) : 0,
    pioneerEligible: discipline === 'none' && !special,
    categories,
    maxima,
    total: classification === 'Không đánh giá' ? null : total,
    classification,
    discipline,
  };
}
