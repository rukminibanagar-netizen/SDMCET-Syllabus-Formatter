/**
 * Configuration, defaults, and helpers for Scheme 2026 ONLY.
 * 2022 (and 'upcoming') behavior remains completely untouched where it lives.
 */

export function isScheme2026(schemeIdOrCourse) {
  if (!schemeIdOrCourse) return false;
  if (typeof schemeIdOrCourse === 'object') {
    const sid = schemeIdOrCourse.schemeId ?? schemeIdOrCourse.scheme ?? '';
    return isScheme2026(sid);
  }
  const s = String(schemeIdOrCourse).trim().toLowerCase();
  return s === '2026' || s === '2026 scheme';
}

export const COURSE_CATEGORIES_2026 = [
  { value: 'ASC (IC)', label: 'ASC (IC) - Applied Science Course (Integrated)' },
  { value: 'ESC', label: 'ESC - Engineering Science Course' },
  { value: 'ESC-I', label: 'ESC-I - Engineering Science Course - I' },
  { value: 'ESC-II', label: 'ESC-II - Engineering Science Course - II' },
  { value: 'ETC', label: 'ETC - Emerging Technology Course' },
  { value: 'PLC (IC)', label: 'PLC (IC) - Programming Language Course (Integrated)' },
  { value: 'HSMC', label: 'HSMC - Humanities, Social Sciences & Management Course' },
  { value: 'AEC', label: 'AEC - Ability Enhancement Course' },
  // Later-year / existing categories so upper-semester 2026 courses continue to work
  { value: 'PCC', label: 'PCC - Professional Core Course' },
  { value: 'PCCL', label: 'PCCL - Professional Core Course Lab' },
  { value: 'PEC', label: 'PEC - Program Elective Course' },
  { value: 'OEC', label: 'OEC - Open Elective Course' },
  { value: 'PROJ', label: 'PROJ - Project Course' },
  { value: 'MC', label: 'MC - Mandatory Course (Audit)' },
  { value: 'UHV', label: 'UHV - Universal Human Values' },
  { value: 'HSMS', label: 'HSMS - Humanity and Management Science Course' },
];

export const COURSE_CATEGORY_MAP_2026 = Object.fromEntries(
  COURSE_CATEGORIES_2026.map((c) => [c.value, c.label.replace(/^[^-]+-\s*/, '')])
);

export const DEFAULT_POS_2026 = [
  'PO1: Engineering Knowledge: Apply knowledge of mathematics, natural science, computing, engineering fundamentals and an engineering specialization as specified in WK1 to WK4 respectively to develop to the solution of complex engineering problems.',
  'PO2: Problem Analysis: Identify, formulate, review research literature and analyze complex engineering problems reaching substantiated conclusions with consideration for sustainable development. (WK1 to WK4)',
  'PO3: Design/Development of Solutions: Design creative solutions for complex engineering problems and design/develop systems/components/processes to meet identified needs with consideration for the public health and safety, whole-life cost, net zero carbon, culture, society and environment as required. (WK5)',
  'PO4: Conduct Investigations of Complex Problems: Conduct investigations of complex engineering problems using research-based knowledge including design of experiments, modelling, analysis & interpretation of data to provide valid conclusions. (WK8).',
  'PO5: Engineering Tool Usage: Create, select and apply appropriate techniques, resources and modern engineering & IT tools, including prediction and modelling recognizing their limitations to solve complex engineering problems. (WK2 and WK6)',
  'PO6: The Engineer and The World: Analyze and evaluate societal and environmental aspects while solving complex engineering problems for its impact on sustainability with reference to economy, health, safety, legal framework, culture and environment. (WK1, WK5, and WK7).',
  'PO7: Ethics: Apply ethical principles and commit to professional ethics, human values, diversity and inclusion; adhere to national & international laws. (WK9)',
  'PO8: Individual and Collaborative Team work: Function effectively as an individual, and as a member or leader in diverse/multi-disciplinary teams.',
  'PO9: Communication: Communicate effectively and inclusively within the engineering community and society at large, such as being able to comprehend and write effective reports and design documentation, make effective presentations considering cultural, language, and learning differences',
  "PO10: Project Management and Finance: Apply knowledge and understanding of engineering management principles and economic decision-making and apply these to one's own work, as a member and leader in a team, and to manage projects and in multidisciplinary environments.",
  'PO11: Life-Long Learning: Recognize the need for, and have the preparation and ability for i) independent and life-long learning ii) adaptability to new and emerging technologies and iii) critical thinking in the broadest context of technological change. (WK8)',
];

export const DEFAULT_WKS_2026 = [
  'WK1: A systematic, theory-based understanding of the natural sciences applicable to the discipline and awareness of relevant social sciences.',
  'WK2: Conceptually-based mathematics, numerical analysis, data analysis, statistics and formal aspects of computer and information science to support detailed analysis and modelling applicable to the discipline.',
  'WK3: A systematic, theory-based formulation of engineering fundamentals required in the engineering discipline.',
  'WK4: Engineering specialist knowledge that provides theoretical frameworks and bodies of knowledge for the accepted practice areas in the engineering discipline; much is at the forefront of the discipline.',
  'WK5: Knowledge, including efficient resource use, environmental impacts, whole-life cost, re-use of resources, net zero carbon, and similar concepts, that supports engineering design and operations in a practice area.',
  'WK6: Knowledge of engineering practice (technology) in the practice areas in the engineering discipline.',
  'WK7: Knowledge of the role of engineering in society and identified issues in engineering practice in the discipline, such as the professional responsibility of an engineer to public safety and sustainable development.',
  'WK8: Engagement with selected knowledge in the current research literature of the discipline, awareness of the power of critical thinking and creative approaches to evaluate emerging issues.',
  'WK9: Ethics, inclusive behaviour and conduct. Knowledge of professional ethics, responsibilities, and norms of engineering practice. Awareness of the need for diversity by reason of ethnicity, gender, age, physical ability etc. with mutual understanding and respect, and of inclusive attitudes.',
];

export const DEFAULT_SDGS_2026 = [
  'SDG1: No Poverty',
  'SDG2: Zero Hunger',
  'SDG3: Good Health and Well-being',
  'SDG4: Quality Education',
  'SDG5: Gender Equality',
  'SDG6: Clean Water and Sanitation',
  'SDG7: Affordable and Clean Energy',
  'SDG8: Decent Work and Economic Growth',
  'SDG9: Industry, Innovation, and Infrastructure',
  'SDG10: Reduced Inequalities',
  'SDG11: Sustainable Cities and Communities',
  'SDG12: Responsible Consumption and Production',
  'SDG13: Climate Action',
  'SDG14: Life Below Water',
  'SDG15: Life on Land',
  'SDG16: Peace, Justice, and Strong Institutions',
  'SDG17: Partnerships for the Goals',
];

export const SCHEME_2026_COLUMNS = [
  { key: 'slNo', label: 'Sl. No', width: '4.5%' },
  { key: 'courseType', label: 'Course', width: '6.5%' },
  { key: 'code', label: 'Course Code', width: '9.5%' },
  { key: 'title', label: 'Course Title', width: '21%' },
  { key: 'teachingDept', label: 'Teaching Department (TD) and Question Paper Setting Board (PSB)', width: '13%' },
  { key: 'l', label: 'L', group: 'CI', width: '3.5%' },
  { key: 't', label: 'T', group: 'CI', width: '3.5%' },
  { key: 'p', label: 'P', group: 'LI', width: '3.5%' },
  { key: 'sl', label: 'SL', group: 'TW & SL', width: '4.5%' },
  { key: 'ths', label: 'TH/S', group: 'Teaching & Learning Scheme', width: '4.5%' },
  { key: 'duration', label: 'Duration in hours', group: 'Examination', width: '5.5%' },
  { key: 'cie', label: 'CIE Marks', group: 'Examination', width: '5%' },
  { key: 'see', label: 'SEE Marks', group: 'Examination', width: '5%' },
  { key: 'total', label: 'Total Marks', group: 'Examination', width: '5.5%' },
  { key: 'credits', label: 'Credits', width: '5.5%' },
];

export const SCHEME_2026_CONFIG = {
  schemeId: '2026',
  maxCos: 5,
  defaultCoCount: 5,
  poCount: 11,
  categories: COURSE_CATEGORIES_2026,
  categoryMap: COURSE_CATEGORY_MAP_2026,
  columns: SCHEME_2026_COLUMNS,
  defaultPos: DEFAULT_POS_2026,
  defaultWks: DEFAULT_WKS_2026,
  defaultSdgs: DEFAULT_SDGS_2026,
  aicteActivityTitle: 'AICTE Activity Points (Students have to earn 100 Activity points between 1-8 semester)',
  aicteActivityRequirement: 'Compulsory requirement for the award of the Degree',
  footnoteText: '# TH/S- Total Hours per Semester, TW & SL- Term Work & Self Learning, CI- Course Instructions, LI- Laboratory Instructions.',
  subtitleObe: 'Outcome-Based Education (OBE) and Choice-Based Credit System (CBCS)',
};

export function createDefaultCos2026(count = SCHEME_2026_CONFIG.defaultCoCount) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `CO-${idx + 1}`,
    text: '',
    substantial: '',
    moderate: '',
    slight: '',
  }));
}

export function createBlankSyllabus2026(baseBlank) {
  return {
    ...baseBlank,
    schemeId: '2026',
    category: 'ASC (IC)',
    categoryName: COURSE_CATEGORY_MAP_2026['ASC (IC)'] || 'Applied Science Course (Integrated)',
    lectureHours: 42,
    tutorialHours: 0,
    practicalHours: 28,
    selfLearningHours: 50,
    totalHours: 120,
    ltpsl: '42-0-28-50',
    ltp: '(42-0-28-50)',
    credits: 4,
    contactHours: 120,
    cos: createDefaultCos2026(SCHEME_2026_CONFIG.defaultCoCount),
    poPsoMapping: calculatePoAverages2026([]),
  };
}

export function parseLtpsl2026(course = {}) {
  const hasExplicit =
    course.lectureHours !== undefined ||
    course.tutorialHours !== undefined ||
    course.practicalHours !== undefined ||
    course.selfLearningHours !== undefined;

  let l;
  let t;
  let p;
  let sl;

  if (hasExplicit) {
    l = Math.max(0, parseInt(course.lectureHours, 10) || 0);
    t = Math.max(0, parseInt(course.tutorialHours, 10) || 0);
    p = Math.max(0, parseInt(course.practicalHours, 10) || 0);
    sl = Math.max(0, parseInt(course.selfLearningHours, 10) || 0);
  } else {
    const rawStr = String(course.ltpsl || course.ltp || '').trim();
    const m4 = rawStr.match(/\(?\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*\)?/);
    if (m4) {
      l = parseInt(m4[1], 10) || 0;
      t = parseInt(m4[2], 10) || 0;
      p = parseInt(m4[3], 10) || 0;
      sl = parseInt(m4[4], 10) || 0;
    } else {
      const m3 = rawStr.match(/\(?\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*\)?/);
      if (m3) {
        l = parseInt(m3[1], 10) || 0;
        t = parseInt(m3[2], 10) || 0;
        p = parseInt(m3[3], 10) || 0;
        sl = 0;
      } else {
        l = 0;
        t = 0;
        p = 0;
        sl = 0;
      }
    }
  }

  const computedTotal = l + t + p + sl;
  const total =
    hasExplicit
      ? computedTotal
      : course.totalHours !== undefined && course.totalHours !== null
        ? Number(course.totalHours) || computedTotal
        : computedTotal > 0
          ? computedTotal
          : Number(course.contactHours) || 0;

  return {
    l,
    t,
    p,
    sl,
    total,
    ltpsl: `${l}-${t}-${p}-${sl}`,
    parenLtpsl: `(${l}-${t}-${p}-${sl})`,
  };
}

export function calculatePoAverages2026(cosList) {
  const poCount = SCHEME_2026_CONFIG.poCount;
  const mapping = {};
  for (let i = 1; i <= poCount; i++) mapping[i] = '-';
  if (!cosList || cosList.length === 0) return mapping;

  const parse = (str) =>
    !str || str === '-'
      ? []
      : String(str)
          .split(/[, ]+/)
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !isNaN(n) && n >= 1 && n <= poCount);

  for (let po = 1; po <= poCount; po++) {
    let sum = 0;
    let count = 0;
    cosList.forEach((co) => {
      [
        [co.substantial, 3],
        [co.moderate, 2],
        [co.slight, 1],
      ].forEach(([levelStr, weight]) => {
        if (parse(levelStr).includes(po)) {
          sum += weight;
          count += 1;
        }
      });
    });
    if (count > 0) mapping[po] = (sum / count).toFixed(1);
  }
  return mapping;
}

export function findInvalidPoEntries2026(cosList) {
  const maxPo = SCHEME_2026_CONFIG.poCount;
  const invalid = new Set();
  (cosList || []).forEach((co) => {
    ['substantial', 'moderate', 'slight'].forEach((lvl) => {
      const raw = String(co?.[lvl] || '').trim();
      if (!raw || raw === '-') return;
      raw.split(/[, ]+/).forEach((tok) => {
        const clean = tok.trim();
        if (!clean || clean === '-') return;
        const num = parseInt(clean, 10);
        if (!isNaN(num) && (num < 1 || num > maxPo)) {
          invalid.add(num);
        }
      });
    });
  });
  return Array.from(invalid).sort((a, b) => a - b);
}

export function sanitizePoInput2026(rawValue) {
  const str = String(rawValue ?? '');
  const maxPo = SCHEME_2026_CONFIG.poCount;
  const rejected = [];
  // Only strip completed numeric tokens outside 1..11; allow in-progress delimiters
  const parts = str.split(',').map((part) => {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '-') return part;
    const nums = trimmed.split(/\s+/).filter(Boolean);
    const kept = [];
    nums.forEach((tok) => {
      if (!/^\d+$/.test(tok)) {
        kept.push(tok);
        return;
      }
      const n = parseInt(tok, 10);
      if (n >= 1 && n <= maxPo) {
        kept.push(tok);
      } else {
        rejected.push(n);
      }
    });
    return kept.join(' ');
  });
  return {
    cleaned: rejected.length > 0 ? parts.filter((p) => p !== '').join(', ') : str,
    rejected,
  };
}

export function validateCourse2026(course) {
  const cos = Array.isArray(course?.cos) ? course.cos : [];
  if (cos.length > SCHEME_2026_CONFIG.maxCos) {
    return `In 2026 Scheme, a course may have at most ${SCHEME_2026_CONFIG.maxCos} Course Outcomes (found ${cos.length}). Please remove extra CO rows before submitting.`;
  }
  const invalidPos = findInvalidPoEntries2026(cos);
  if (invalidPos.length > 0) {
    return `In 2026 Scheme, only POs 1 to ${SCHEME_2026_CONFIG.poCount} are valid (PO12 and PSOs 13-15 are not used). Please remove: ${invalidPos.join(', ')}.`;
  }
  return '';
}

export function buildDefaultPreContent2026(deptName = '') {
  return {
    stream: deptName,
    branch: deptName,
    cyclesBySemester: {},
    pos: [...DEFAULT_POS_2026],
    wks: [...DEFAULT_WKS_2026],
    sdgs: [...DEFAULT_SDGS_2026],
    aicteActivityTitle: SCHEME_2026_CONFIG.aicteActivityTitle,
    aicteActivityRequirement: SCHEME_2026_CONFIG.aicteActivityRequirement,
    footnoteText: SCHEME_2026_CONFIG.footnoteText,
  };
}

const KNOWN_CATEGORY_CODES = [
  'ASC (IC)',
  'PLC (IC)',
  'ESC-I',
  'ESC-II',
  'HSMC',
  'PCCL',
  'PROJ',
  'HSMS',
  'ASC',
  'ESC',
  'ETC',
  'AEC',
  'PCC',
  'PEC',
  'OEC',
  'UHV',
  'PLC',
  'MC',
].sort((a, b) => b.length - a.length);

function normalizeCategoryToken(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return '';
  const upper = raw.toUpperCase();
  for (const key of KNOWN_CATEGORY_CODES) {
    if (upper === key || upper.startsWith(key)) return key;
    const escaped = key.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    if (new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`, 'i').test(upper)) {
      return key;
    }
  }
  return '';
}

export function applyAssignmentPrescriptions(courseObj, assignment, is2026) {
  if (!courseObj || !assignment) return courseObj;
  const next = {
    ...courseObj,
    code: assignment.courseCode || courseObj.code,
    title: assignment.courseTitle || courseObj.title,
  };

  if (assignment.ltp) {
    if (is2026) {
      const parsedLtp = parseLtpsl2026({ ltp: assignment.ltp });
      next.schemeId = '2026';
      next.lectureHours = parsedLtp.l;
      next.tutorialHours = parsedLtp.t;
      next.practicalHours = parsedLtp.p;
      next.selfLearningHours = parsedLtp.sl;
      next.totalHours = parsedLtp.total;
      next.ltpsl = parsedLtp.ltpsl;
      next.ltp = parsedLtp.parenLtpsl;
      next.contactHours = parsedLtp.total;
    } else {
      const rawLtp = String(assignment.ltp).trim();
      next.ltp = rawLtp.startsWith('(') ? rawLtp : `(${rawLtp})`;
    }
  }

  if (assignment.credits !== undefined && assignment.credits !== null && assignment.credits !== '') {
    next.credits = Number(assignment.credits);
  }

  if (assignment.courseCategory) {
    next.category = assignment.courseCategory;
    next.categoryName =
      COURSE_CATEGORY_MAP_2026[assignment.courseCategory] ||
      assignment.categoryName ||
      next.categoryName;
  }

  return next;
}

export function normalizeImportTextForParser(rawText) {
  return String(rawText || '').replace(
    /(^|\n)([ \t]*)Module(?=\s*[-–:]?\s*(?:[IVX]+|\d+)\b)/gi,
    '$1$2Unit'
  );
}

export function detectImportedSchemeValues(rawText) {
  const text = String(rawText || '');
  const detected = {
    ltpsl: '',
    ltp: '',
    credits: undefined,
    totalHours: undefined,
    category: '',
  };
  if (!text.trim()) return detected;

  const ltpslParenMatch = text.match(
    /\(\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*\)(?:[ \t]*(\d+)\b)?/
  );
  const ltpslLabeledMatch = text.match(
    /(?:L\s*[-:]\s*T\s*[-:]\s*P\s*[-:]\s*SL|LTPSL)\s*[:=-]\s*\(?(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\)?(?:[ \t]+(\d+)\b)?/i
  );
  const m4 = ltpslParenMatch || ltpslLabeledMatch;
  if (m4) {
    const l = parseInt(m4[1], 10) || 0;
    const t = parseInt(m4[2], 10) || 0;
    const p = parseInt(m4[3], 10) || 0;
    const sl = parseInt(m4[4], 10) || 0;
    detected.ltpsl = `${l}-${t}-${p}-${sl}`;
    detected.totalFromLtpsl = l + t + p + sl;
    if (m4[5] !== undefined) detected.credits = parseInt(m4[5], 10);
  } else {
    const ltpParenMatch = text.match(
      /\(\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*\)(?:[ \t]*(\d+)\b)?/
    );
    const ltpLabeledMatch = text.match(
      /(?:L\s*[-:]\s*T\s*[-:]\s*P|LTP)\s*[:=-]\s*\(?(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\)?(?:[ \t]+(\d+)\b)?/i
    );
    const m3 = ltpParenMatch || ltpLabeledMatch;
    if (m3) {
      const l = parseInt(m3[1], 10) || 0;
      const t = parseInt(m3[2], 10) || 0;
      const p = parseInt(m3[3], 10) || 0;
      detected.ltp = `(${l}-${t}-${p})`;
      if (m3[4] !== undefined) detected.credits = parseInt(m3[4], 10);
    }
  }

  const creditsLineMatch = text.match(/(?:Course\s+Credits?|Credits?)\s*[:=-]\s*(\d+)/i);
  if (creditsLineMatch) {
    detected.credits = parseInt(creditsLineMatch[1], 10);
  }

  const totalHoursMatch = text.match(
    /(?:Total\s+Hours(?:\s*\([^)]*\))?|Contact\s+Hours)\s*[:=-]\s*(\d+)/i
  );
  if (totalHoursMatch) {
    detected.totalHours = parseInt(totalHoursMatch[1], 10);
  }

  const catMatch = text.match(/(?:Course\s+Category|Category)\s*[:=-]\s*([^\n\r]+)/i);
  if (catMatch) {
    detected.category = normalizeCategoryToken(catMatch[1]);
  }

  return detected;
}

export function mergeImportedSyllabusContent({
  currentCourse,
  parsedCourse,
  rawText,
  is2026,
  lockedAssignment,
}) {
  const shouldPreserveScheme = Boolean(is2026 || lockedAssignment);
  if (!shouldPreserveScheme) {
    return { course: parsedCourse, schemeValuesDiffer: false };
  }

  const curr = currentCourse || {};
  let merged = {
    ...parsedCourse,
    schemeId: curr.schemeId || parsedCourse.schemeId,
    scheme: curr.scheme || parsedCourse.scheme,
    department: curr.department || parsedCourse.department,
    semester: curr.semester || parsedCourse.semester,
    code: lockedAssignment?.courseCode || (curr.code ? curr.code : parsedCourse.code),
    title: lockedAssignment?.courseTitle || (curr.title ? curr.title : parsedCourse.title),
    category: curr.category || parsedCourse.category,
    categoryName: curr.categoryName || parsedCourse.categoryName,
    prereqPlacement: curr.prereqPlacement || parsedCourse.prereqPlacement,
    cieMarks:
      curr.cieMarks !== undefined && curr.cieMarks !== null && curr.cieMarks !== ''
        ? curr.cieMarks
        : parsedCourse.cieMarks,
    seeMarks:
      curr.seeMarks !== undefined && curr.seeMarks !== null && curr.seeMarks !== ''
        ? curr.seeMarks
        : parsedCourse.seeMarks,
    examDuration: curr.examDuration || parsedCourse.examDuration,
    totalMarks:
      curr.totalMarks !== undefined && curr.totalMarks !== null && curr.totalMarks !== ''
        ? curr.totalMarks
        : parsedCourse.totalMarks,
    credits:
      curr.credits !== undefined && curr.credits !== null && curr.credits !== ''
        ? curr.credits
        : parsedCourse.credits,
    ltp: curr.ltp || parsedCourse.ltp,
    contactHours:
      curr.contactHours !== undefined && curr.contactHours !== null && curr.contactHours !== ''
        ? curr.contactHours
        : parsedCourse.contactHours,
  };

  if (is2026) {
    const retainedLtpsl = parseLtpsl2026(curr);
    merged.schemeId = '2026';
    merged.lectureHours = retainedLtpsl.l;
    merged.tutorialHours = retainedLtpsl.t;
    merged.practicalHours = retainedLtpsl.p;
    merged.selfLearningHours = retainedLtpsl.sl;
    merged.totalHours = retainedLtpsl.total;
    merged.ltpsl = retainedLtpsl.ltpsl;
    merged.ltp = retainedLtpsl.parenLtpsl;
    merged.contactHours = retainedLtpsl.total;
    merged.poPsoMapping = calculatePoAverages2026(merged.cos);
  }

  if (lockedAssignment) {
    merged = applyAssignmentPrescriptions(merged, lockedAssignment, is2026);
  }

  const docValues = detectImportedSchemeValues(rawText);
  let schemeValuesDiffer = false;

  if (is2026) {
    const currentLtpsl = merged.ltpsl || parseLtpsl2026(merged).ltpsl;
    if (docValues.ltpsl && docValues.ltpsl !== currentLtpsl) {
      schemeValuesDiffer = true;
    } else if (docValues.ltp && docValues.ltp !== merged.ltp) {
      schemeValuesDiffer = true;
    }
    if (
      docValues.totalHours !== undefined &&
      merged.totalHours !== undefined &&
      Number(docValues.totalHours) !== Number(merged.totalHours)
    ) {
      schemeValuesDiffer = true;
    }
  } else if (docValues.ltp && merged.ltp) {
    const normDocLtp = docValues.ltp.replace(/\s+/g, '');
    const normMergedLtp = String(merged.ltp).trim().replace(/\s+/g, '');
    const wrappedMergedLtp = normMergedLtp.startsWith('(') ? normMergedLtp : `(${normMergedLtp})`;
    if (normDocLtp !== wrappedMergedLtp) {
      schemeValuesDiffer = true;
    }
  }

  if (
    docValues.credits !== undefined &&
    merged.credits !== undefined &&
    merged.credits !== null &&
    merged.credits !== '' &&
    Number(docValues.credits) !== Number(merged.credits)
  ) {
    schemeValuesDiffer = true;
  }

  if (
    docValues.category &&
    merged.category &&
    docValues.category.toUpperCase() !== String(merged.category).trim().toUpperCase()
  ) {
    schemeValuesDiffer = true;
  }

  return { course: merged, schemeValuesDiffer };
}

const COURSE_CODE_INLINE_REGEX = /(?:^|[^A-Z0-9])(\d{2}[A-Z]{2,6}\d{1,4}[A-Z]?(?:-[A-Z0-9]{2,8})?)(?=$|[^A-Z0-9])/i;

function isValidCourseCodeToken(token) {
  const s = String(token || '').trim().toUpperCase();
  if (!/^[0-9A-Z]{5,14}(?:-[0-9A-Z]{2,8})?$/.test(s)) return false;
  return /[A-Z]/.test(s) && /\d/.test(s);
}

function cleanDetectedTitle(raw) {
  return String(raw || '')
    .replace(/\|.*$/, '')
    .replace(/\(\s*\d+\s*[-:]\s*\d+\s*[-:]\s*\d+(?:\s*[-:]\s*\d+)?\s*\).*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectCourseCodeFromFilename(filename) {
  const name = String(filename || '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
  const match = name.match(COURSE_CODE_INLINE_REGEX);
  return match && isValidCourseCodeToken(match[1]) ? match[1].toUpperCase() : '';
}

export function detectImportedSubjectIdentity(rawText) {
  const text = String(rawText || '');
  let detectedCode = '';
  let detectedTitle = '';

  const labeledCodeMatch = text.match(
    /(?:^|\n)[ \t]*(?:Course|Subject)?[ \t]*Code[ \t]*[:=\-–]?[ \t]*([0-9A-Z]{5,14}(?:-[0-9A-Z]{2,8})?)/im
  );
  if (labeledCodeMatch && isValidCourseCodeToken(labeledCodeMatch[1])) {
    detectedCode = labeledCodeMatch[1].trim().toUpperCase();
  }

  const labeledTitleMatch = text.match(
    /(?:^|\n)[ \t]*(?:Course\s+Title|Subject\s+Title|Subject\s+Name|Course\s+Name|Subject|Title)[ \t]*[:=\-–][ \t]*([^\n\r]+)/im
  );
  if (labeledTitleMatch) {
    detectedTitle = cleanDetectedTitle(labeledTitleMatch[1]);
  }

  if (!detectedCode) {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < Math.min(lines.length, 15); i++) {
      const line = lines[i];
      if (
        /^(?:unit|module|co[\s-]?\d|course\s+learning|course\s+outcomes|pre-?requisites?|text\s*books?|references?)/i.test(
          line
        )
      ) {
        break;
      }
      if (/^(?:academic\s+year|sdmcet\s*:)/i.test(line)) {
        continue;
      }
      const m = line.match(COURSE_CODE_INLINE_REGEX);
      if (m && isValidCourseCodeToken(m[1])) {
        detectedCode = m[1].trim().toUpperCase();
        if (!detectedTitle) {
          const afterCode = line
            .slice((m.index || 0) + m[0].length)
            .replace(/^[\s|\-–:]+/, '');
          const candidateTitle = cleanDetectedTitle(afterCode);
          if (candidateTitle && candidateTitle.length >= 3) {
            detectedTitle = candidateTitle;
          }
        }
        break;
      }
    }
  }

  return {
    code: detectedCode,
    title: detectedTitle,
  };
}

export function validateImportedSubject({
  rawText = '',
  parsedCourse = null,
  expectedCode = '',
  expectedTitle = '',
  branchVariants = [],
  isCommon = false,
  filename = '',
} = {}) {
  const norm = (s) => String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  const cleanExpectedCode = String(expectedCode || '').trim().toUpperCase();
  if (!cleanExpectedCode) {
    return { valid: true, reason: '', detectedCode: '', detectedTitle: '', errorMessage: '' };
  }

  const expectedLabel = expectedTitle
    ? `${cleanExpectedCode} \u2013 ${String(expectedTitle).trim()}`
    : cleanExpectedCode;

  const { code: textCode, title: docTitle } = detectImportedSubjectIdentity(
    rawText,
    parsedCourse
  );
  const fileCode = detectCourseCodeFromFilename(filename);
  const detectedCode = textCode || fileCode;

  if (!detectedCode) {
    const titleHint = docTitle ? ` (detected title: "${docTitle}")` : '';
    return {
      valid: false,
      reason: 'missing_code',
      detectedCode: '',
      detectedTitle: docTitle,
      errorMessage: `No detectable Course Code was found in this document${titleHint}. Your assigned subject is ${expectedLabel}. Please include the matching Course Code (e.g., Course Code: ${cleanExpectedCode}) and try again.`,
    };
  }

  const allowedCodes = new Set([norm(cleanExpectedCode)]);
  if (isCommon && Array.isArray(branchVariants)) {
    branchVariants.forEach((v) => {
      if (v?.courseCode) allowedCodes.add(norm(v.courseCode));
    });
    const baseExpected = norm(cleanExpectedCode).split('-')[0];
    if (baseExpected) allowedCodes.add(baseExpected);
  }

  const normDetected = norm(detectedCode);
  const matchesAllowed =
    allowedCodes.has(normDetected) ||
    (isCommon && allowedCodes.has(normDetected.split('-')[0]));

  if (!matchesAllowed) {
    const detectedLabel = docTitle
      ? `${detectedCode} \u2013 ${docTitle}`
      : detectedCode;
    return {
      valid: false,
      reason: 'mismatch',
      detectedCode,
      detectedTitle: docTitle,
      errorMessage: `This document belongs to ${detectedLabel}, but your assigned subject is ${expectedLabel}. Please upload the correct document.`,
    };
  }

  return {
    valid: true,
    reason: '',
    detectedCode,
    detectedTitle: docTitle,
    errorMessage: '',
  };
}
