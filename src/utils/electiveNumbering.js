const ROMAN_PAIRS = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

const ROMAN_VALUES = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

export function toRomanNumeral(num) {
  let n = Math.floor(Number(num) || 0);
  if (n <= 0) return String(num || '');
  let out = '';
  for (const [val, sym] of ROMAN_PAIRS) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

export function parseElectiveRomanNumber(rawLabel) {
  const s = String(rawLabel || '').trim().toUpperCase();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return parseInt(s, 10) || 0;
  if (!/^[IVXLCDM]+$/.test(s)) return 0;
  let total = 0;
  let prev = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    const val = ROMAN_VALUES[s[i]] || 0;
    if (val < prev) total -= val;
    else {
      total += val;
      prev = val;
    }
  }
  return total;
}

export function extractElectiveGroupLabel(firstCourse, indexInSem, startOffset = 0) {
  if (firstCourse?.electiveGroup) {
    const egStr = String(firstCourse.electiveGroup).trim();
    const m = egStr.match(/(?:Program|Open)?\s*Elective\s*(?:Course)?\s*[–-]?\s*([IVXLCDM\d]+)$/i);
    const label = m ? m[1] : egStr;
    return {
      label,
      numericValue: parseElectiveRomanNumber(label),
    };
  }
  const num = (Number(startOffset) || 0) + indexInSem + 1;
  return {
    label: toRomanNumeral(num),
    numericValue: num,
  };
}

export function getElectiveGroupKey(course) {
  const code = String(course?.code || course?.courseCode || '').trim();
  if (course?.electiveGroup) return String(course.electiveGroup).trim();
  return code.length > 1 ? code.slice(0, -1) : code;
}

export function isAuditCourse(course) {
  if (!course) return false;
  const cred = course.credits !== undefined ? course.credits : course.courseCredits;
  return (
    cred === 0 ||
    cred === '0' ||
    String(cred).trim().toLowerCase() === 'audit' ||
    Boolean(course.isAudit)
  );
}

export function getElectiveCategoryFromCourse(course, is2026 = false) {
  if (!course || isAuditCourse(course)) return '';
  const code = String(course.code || course.courseCode || '').trim();
  const upperCode = code.toUpperCase();
  const titleLower = String(course.title || course.courseTitle || '').toLowerCase();
  const explicitCat = String(course.category || '').trim().toUpperCase();

  if (is2026) {
    if (explicitCat === 'PEC') return 'PEC';
    if (explicitCat === 'OEC') return 'OEC';
    if (explicitCat) return '';
    if (upperCode.includes('UCSL') || upperCode.includes('LAB') || titleLower.includes('lab') || titleLower.includes('laboratory')) {
      return '';
    }
    if (upperCode.includes('UCSE') || titleLower.includes('elective')) return 'PEC';
    if (upperCode.includes('UCSO')) return 'OEC';
    return '';
  }

  // Legacy/2022 scheme classification
  if (upperCode.includes('UCSL') || upperCode.includes('LAB') || titleLower.includes('lab') || titleLower.includes('laboratory')) {
    return '';
  }
  if (/^\d{2}U[A-Z]{2}O\d{3}$/i.test(code) || upperCode.includes('UCSO') || explicitCat === 'OEC') {
    return 'OEC';
  }
  if (/^\d{2}U[A-Z]{2}E\d{3}$/i.test(code) || upperCode.includes('UCSE') || explicitCat === 'PEC' || titleLower.includes('elective')) {
    return 'PEC';
  }
  return '';
}

export function computeNextElectiveHighest(semCourses, startOffsets = { PEC: 0, OEC: 0 }, is2026 = false) {
  const result = {
    PEC: Number(startOffsets?.PEC) || 0,
    OEC: Number(startOffsets?.OEC) || 0,
  };
  if (!Array.isArray(semCourses) || semCourses.length === 0) return result;

  for (const type of ['PEC', 'OEC']) {
    const typeCourses = semCourses.filter((c) => getElectiveCategoryFromCourse(c, is2026) === type);
    if (typeCourses.length === 0) continue;

    const groupsMap = new Map();
    typeCourses.forEach((c) => {
      const key = getElectiveGroupKey(c);
      if (!groupsMap.has(key)) groupsMap.set(key, []);
      groupsMap.get(key).push(c);
    });

    const sortedKeys = Array.from(groupsMap.keys()).sort();
    const baseOffset = Number(startOffsets?.[type]) || 0;
    let highest = baseOffset;

    sortedKeys.forEach((key, idx) => {
      const grp = groupsMap.get(key).slice().sort((a, b) =>
        String(a.code || a.courseCode || '').localeCompare(String(b.code || b.courseCode || ''))
      );
      const { numericValue } = extractElectiveGroupLabel(grp[0], idx, baseOffset);
      if (numericValue > highest) {
        highest = numericValue;
      }
    });

    result[type] = highest;
  }

  return result;
}
