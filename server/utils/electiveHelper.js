const ROMAN_VALUES = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

function parseElectiveRomanNumber(rawLabel) {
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

function isAuditCourse(course) {
  if (!course) return false;
  const cred = course.credits !== undefined ? course.credits : course.courseCredits;
  return (
    cred === 0 ||
    cred === '0' ||
    String(cred).trim().toLowerCase() === 'audit' ||
    Boolean(course.isAudit)
  );
}

function getElectiveCategoryFromCourse(course, is2026 = false) {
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

function getElectiveGroupKey(course) {
  const code = String(course?.code || course?.courseCode || '').trim();
  if (course?.electiveGroup) return String(course.electiveGroup).trim();
  return code.length > 1 ? code.slice(0, -1) : code;
}

function computeNextElectiveHighest(semCourses, startOffsets = { PEC: 0, OEC: 0 }, is2026 = false) {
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
      const firstCourse = grp[0];
      let numericValue = baseOffset + idx + 1;
      if (firstCourse?.electiveGroup) {
        const egStr = String(firstCourse.electiveGroup).trim();
        const m = egStr.match(/(?:Program|Open)?\s*Elective\s*(?:Course)?\s*[–-]?\s*([IVXLCDM\d]+)$/i);
        const parsed = parseElectiveRomanNumber(m ? m[1] : egStr);
        if (parsed > 0) numericValue = parsed;
      }
      if (numericValue > highest) highest = numericValue;
    });

    result[type] = highest;
  }

  return result;
}

function matchesBookOrSubScheme(doc, schemeId) {
  const target = String(schemeId || '').trim().toLowerCase();
  if (!target || target === 'all') return true;
  const sid = String(doc?.schemeId || '').trim().toLowerCase();
  const sLabel = String(doc?.scheme || '').trim().toLowerCase();
  if (target === '2026') {
    return sid === '2026' || sLabel.startsWith('2026');
  }
  if (target === '2022') {
    return sid === '2022' || (!sid && (!sLabel || sLabel.startsWith('2022')));
  }
  return sid === target;
}

function resolveCourseSemNumber(course, is2026) {
  if (course?.semester) return Number(course.semester);
  if (course?.syllabusData?.semester) return Number(course.syllabusData.semester);
  const code = String(course?.code || course?.courseCode || '');
  const m = code.match(/22[A-Z0-9]{3,5}([1-8])\d{2}/i);
  if (m) return parseInt(m[1], 10);
  return is2026 ? 1 : 5;
}

/**
 * Computes prior elective highest offsets for Semesters 5, 6, and 7 of a department + scheme
 * from saved DepartmentBook and approved SyllabusSubmission records.
 * Returns { 5: { PEC: 0, OEC: 0 }, 6: { PEC, OEC }, 7: { PEC, OEC } }.
 */
async function computePriorElectiveOffsets({
  department,
  schemeId,
  category,
  publishedOnly = false,
  DepartmentBook,
  SyllabusSubmission,
  buildDepartmentFilter,
  isTeachingDepartment,
}) {
  const emptyOffsets = {
    5: { PEC: 0, OEC: 0 },
    6: { PEC: 0, OEC: 0 },
    7: { PEC: 0, OEC: 0 },
  };
  if (!department) return emptyOffsets;

  const is2026 =
    String(schemeId || '').trim().toLowerCase() === '2026' ||
    String(schemeId || '').trim().toLowerCase() === '2026 scheme';

  const deptFilter = buildDepartmentFilter(department) || {};
  const catFilter = category && category !== 'all' ? { category } : {};

  const [allBooks, allApprovedSubs] = await Promise.all([
    DepartmentBook.find({ ...deptFilter, ...catFilter }).sort({ updatedAt: -1 }),
    SyllabusSubmission.find({
      ...deptFilter,
      ...catFilter,
      semester: { $in: [5, 6] },
      status: 'approved_by_hod',
    }),
  ]);

  const schemeBooks = (allBooks || []).filter((b) => matchesBookOrSubScheme(b, schemeId));
  const schemeSubs = (allApprovedSubs || []).filter(
    (s) =>
      matchesBookOrSubScheme(s, schemeId) &&
      !(s.isCommon && isTeachingDepartment(s.ownerDepartment || s.department))
  );

  const pickCoursesForPriorSem = (semNum) => {
    const subsForSem = schemeSubs.filter((s) => Number(s.semester) === semNum);
    const mapSub = (s) => ({
      ...(s.syllabusData || {}),
      semester: s.semester,
      courseCode: s.courseCode,
      code: s.courseCode,
      courseTitle: s.courseTitle,
      title: s.courseTitle,
    });

    const booksWithSem = schemeBooks
      .map((b) => {
        const semItems = (b.mergedSyllabusData || []).filter(
          (c) => resolveCourseSemNumber(c, is2026) === semNum
        );
        return { book: b, semItems };
      })
      .filter((entry) => entry.semItems.length > 0);

    if (publishedOnly) {
      const publishedMatch = booksWithSem.find((e) => e.book.status === 'approved_by_admin');
      if (publishedMatch) return publishedMatch.semItems;
    }

    const latestBookEntry = booksWithSem[0] || null;
    if (latestBookEntry) {
      const latestBookTime = new Date(latestBookEntry.book.updatedAt || 0).getTime();
      const latestSubTime = subsForSem.reduce(
        (maxT, s) => Math.max(maxT, new Date(s.updatedAt || s.reviewedAt || 0).getTime()),
        0
      );
      if (latestBookTime >= latestSubTime || subsForSem.length === 0) {
        return latestBookEntry.semItems;
      }
    }

    return subsForSem.map(mapSub);
  };

  const sem5Courses = pickCoursesForPriorSem(5);
  const highestAfter5 = computeNextElectiveHighest(sem5Courses, { PEC: 0, OEC: 0 }, is2026);

  const sem6Courses = pickCoursesForPriorSem(6);
  const highestAfter6 = computeNextElectiveHighest(sem6Courses, highestAfter5, is2026);

  return {
    5: { PEC: 0, OEC: 0 },
    6: highestAfter5,
    7: highestAfter6,
  };
}

module.exports = {
  getElectiveCategoryFromCourse,
  computeNextElectiveHighest,
  computePriorElectiveOffsets,
  matchesBookOrSubScheme,
  resolveCourseSemNumber,
};
