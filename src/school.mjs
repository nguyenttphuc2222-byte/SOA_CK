export const FACULTIES = Object.freeze(
  [
    {
      id: 'IT',
      name: 'Khoa Công nghệ thông tin',
    },
    {
      id: 'FoP',
      name: 'Khoa Dược',
    },
    {
      id: 'FEEE',
      name: 'Khoa Điện - Điện tử',
    },
    {
      id: 'AAF',
      name: 'Khoa Kế toán',
    },
    {
      id: 'FSS',
      name: 'Khoa Khoa học thể thao',
    },
    {
      id: 'FAS',
      name: 'Khoa Khoa học ứng dụng',
    },
    {
      id: 'SSH',
      name: 'Khoa Khoa học xã hội và Nhân văn',
    },
    {
      id: 'CIVIL',
      name: 'Khoa Kỹ thuật công trình',
    },
    {
      id: 'LRTU',
      name: 'Khoa Lao động và Công đoàn',
    },
    {
      id: 'LAW',
      name: 'Khoa Luật',
    },
    {
      id: 'ENLABSAFE',
      name: 'Khoa Môi trường và Bảo hộ lao động',
    },
    {
      id: 'IFA',
      name: 'Khoa Mỹ thuật công nghiệp',
    },
    {
      id: 'FFL',
      name: 'Khoa Ngoại ngữ',
    },
    {
      id: 'FBA',
      name: 'Khoa Quản trị kinh doanh',
    },
    {
      id: 'FINANCE',
      name: 'Khoa Tài chính - Ngân hàng',
    },
    {
      id: 'FMS',
      name: 'Khoa Toán - Thống kê',
    },
  ].map(Object.freeze),
);

export function facultyFor(value) {
  return FACULTIES.find((faculty) => faculty.id === value || faculty.name === value) || null;
}
export function normalizeFaculties(values = []) {
  if (!Array.isArray(values) || values.length > FACULTIES.length)
    throw Object.assign(new Error('Chọn khoa trong danh mục 16 khoa của trường.'), { status: 400 });
  return [
    ...new Set(
      values.map((value) => {
        const faculty = facultyFor(value);
        if (!faculty)
          throw Object.assign(new Error('Khoa được tham gia phải thuộc danh mục 16 khoa.'), {
            status: 400,
          });
        return faculty.name;
      }),
    ),
  ];
}
