import React from 'react';
import SyllabusDocument from './SyllabusDocument';
import { Printer, Download } from 'lucide-react';
import { API_URL } from '../api';
import { BOS_DEFAULT_FORMATTING } from '../constants/bosFormatting';
import {
  isScheme2026,
  DEFAULT_POS_2026,
  DEFAULT_WKS_2026,
  DEFAULT_SDGS_2026,
  parseLtpsl2026,
} from '../constants/schemeConfigs';
import Scheme2026TablePage, { buildScheme2026Pages } from './Scheme2026Table';
import {
  extractElectiveGroupLabel,
  getElectiveGroupKey,
  computeNextElectiveHighest,
  getElectiveCategoryFromCourse,
} from '../utils/electiveNumbering';

// Roman numerals for semesters & years
const ROMAN_SEMS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

// ============================================================================
// Scheme of Teaching and Examinations: Height & Flow Constants (tunable)
// ============================================================================
export const SCHEME_USABLE_HEIGHT_MM = 155;          // Usable vertical body height in mm per A4 landscape page
export const SCHEME_HEADER_BLOCK_HEIGHT_MM = 30;     // Title block (4 lines) + 2-row table header on first page
export const SCHEME_ROW_PADDING_MM = 3.0;            // Cell vertical padding + 1px border
export const SCHEME_LINE_HEIGHT_MM = 3.8;            // Height per line of text in table cells
export const SCHEME_GROUP_HEADER_HEIGHT_MM = 7.5;    // Full-width elective group title bar
export const SCHEME_TOTAL_ROW_HEIGHT_MM = 7.0;       // Total summary row
export const SCHEME_CHARS_PER_LINE_TITLE = 45;       // Chars per line in Course Title column (26% width landscape)
export const SCHEME_NOTE_ROW_PADDING_MM = 3.5;       // Padding for each note box row
export const SCHEME_NOTE_LINE_HEIGHT_MM = 3.6;       // Line height for note text (~0.6em)
export const SCHEME_CHARS_PER_LINE_NOTE = 180;       // Chars per line across full-width landscape note row
export const SCHEME_SAFETY_MARGIN_MM = 4.0;          // Safety buffer to guarantee zero overflow

// Scheme-only helper to classify courses
export function getSchemeKind(course) {
  if (!course) return 'PCC';
  const cred = course.credits !== undefined ? course.credits : course.courseCredits;
  const isAudit =
    cred === 0 ||
    cred === '0' ||
    String(cred).trim().toLowerCase() === 'audit' ||
    Boolean(course.isAudit);
  if (isAudit) return 'audit';

  const electiveCat = getElectiveCategoryFromCourse(course, false);
  if (electiveCat === 'PEC' || electiveCat === 'OEC') {
    return electiveCat;
  }

  return getCourseTypeCategory(course);
}

// Scheme-only helper to compute row values
function computeSchemeRowValues(course, kind, deptFallback) {
  const ltp = parseLtp(course.ltp);
  const teachingDept = course.teachingDept || deptFallback || 'CSE';

  if (kind === 'audit') {
    return {
      ltp,
      teachingDept,
      duration: course.duration !== undefined ? String(course.duration) : '-',
      cie: course.cieMarks !== undefined ? course.cieMarks : 50,
      see: course.seeMarks !== undefined ? course.seeMarks : '-',
      total: course.totalMarks !== undefined ? Number(course.totalMarks) : 50,
      creditsDisplay: 'Audit',
      numericCredits: 0,
    };
  }

  const rawCred = course.credits !== undefined ? course.credits : course.courseCredits;
  const numCredits = Number(rawCred) || (rawCred === 0 ? 0 : 3);

  if (kind === 'PROJ') {
    return {
      ltp,
      teachingDept,
      duration: course.duration !== undefined ? String(course.duration) : '-',
      cie: course.cieMarks !== undefined ? Number(course.cieMarks) : 50,
      see: course.seeMarks !== undefined ? Number(course.seeMarks) : 50,
      total: course.totalMarks !== undefined ? Number(course.totalMarks) : 100,
      creditsDisplay: numCredits,
      numericCredits: numCredits,
    };
  }

  if (kind === 'PCCL') {
    return {
      ltp,
      teachingDept,
      duration: course.duration !== undefined ? String(course.duration) : '03',
      cie: course.cieMarks !== undefined ? Number(course.cieMarks) : 50,
      see: course.seeMarks !== undefined ? Number(course.seeMarks) : 50,
      total: course.totalMarks !== undefined ? Number(course.totalMarks) : 100,
      creditsDisplay: numCredits,
      numericCredits: numCredits,
    };
  }

  let defaultDuration = '03';
  if (numCredits === 2) defaultDuration = '02';
  else if (numCredits === 1) defaultDuration = '01';
  else if (numCredits >= 3) defaultDuration = '03';

  return {
    ltp,
    teachingDept,
    duration: course.duration !== undefined ? String(course.duration) : defaultDuration,
    cie: course.cieMarks !== undefined ? Number(course.cieMarks) : 50,
    see: course.seeMarks !== undefined ? Number(course.seeMarks) : 100,
    total: course.totalMarks !== undefined ? Number(course.totalMarks) : 100,
    creditsDisplay: numCredits,
    numericCredits: numCredits,
  };
}

// Scheme-only helper to build elective group baskets
function buildElectiveGroupsList(courses, type, deptFallback, startOffset = 0) {
  if (!courses || courses.length === 0) return [];

  const groupsMap = new Map();
  courses.forEach((c) => {
    const groupKey = getElectiveGroupKey(c);
    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, []);
    }
    groupsMap.get(groupKey).push(c);
  });

  const sortedKeys = Array.from(groupsMap.keys()).sort();

  return sortedKeys.map((key, idx) => {
    const groupCourses = groupsMap.get(key).slice().sort((a, b) =>
      (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || '')
    );

    const firstCourse = groupCourses[0];
    const { label } = extractElectiveGroupLabel(firstCourse, idx, startOffset);

    const title = type === 'PEC'
      ? `Program Elective Course – ${label}`
      : `Open Elective Course – ${label}`;

    const firstCode = (firstCourse.code || firstCourse.courseCode || '').trim();
    const slotCode = firstCode.length >= 2 ? `${firstCode.slice(0, -2)}XX` : `${firstCode}XX`;
    const firstVals = computeSchemeRowValues(firstCourse, type, deptFallback);

    const slotRow = {
      isSlot: true,
      courseType: type,
      code: slotCode,
      title: title,
      teachingDept: firstVals.teachingDept,
      ltp: firstVals.ltp,
      duration: firstVals.duration,
      cie: firstVals.cie,
      see: firstVals.see,
      total: firstVals.total,
      creditsDisplay: firstVals.creditsDisplay,
      numericCredits: firstVals.numericCredits,
    };

    const coursesInGroup = groupCourses.map((c) => {
      const cVals = computeSchemeRowValues(c, type, deptFallback);
      return {
        isGroupItem: true,
        groupLabel: label,
        courseType: `${type}-${label}`,
        code: c.code || c.courseCode || '',
        title: c.title || c.courseTitle || '',
        teachingDept: cVals.teachingDept,
        ltp: cVals.ltp,
        duration: cVals.duration,
        cie: cVals.cie,
        see: cVals.see,
        total: cVals.total,
        creditsDisplay: cVals.creditsDisplay,
        numericCredits: cVals.numericCredits,
      };
    });

    return {
      groupKey: key,
      label,
      title,
      slotRow,
      courses: coursesInGroup,
    };
  });
}

function createSchemeRow(course, displayType, deptFallback, kindOverride) {
  const kind = kindOverride || getSchemeKind(course);
  const vals = computeSchemeRowValues(course, kind, deptFallback);
  return {
    raw: course,
    courseType: displayType,
    code: course.code || course.courseCode || '',
    title: course.title || course.courseTitle || '',
    teachingDept: vals.teachingDept,
    ltp: vals.ltp,
    duration: vals.duration,
    cie: vals.cie,
    see: vals.see,
    total: vals.total,
    creditsDisplay: vals.creditsDisplay,
    numericCredits: vals.numericCredits,
  };
}

function getSemesterNotes(hasPEC) {
  const notes = [
    {
      id: 'abbr',
      lead: 'HSMS:',
      text: ' Humanity and management Science course, PCC: Professional Core Course, PCCL: Professional Core Course laboratory, AEC: Ability Enhancement course, MC: Mandatory Course, L: Lecture, T: Tutorial, P: Practical, CIE: Continuous Internal Evaluation, SEE: Semester End Evaluation. PEC: Program elective course, PROJ: Project. TD: Teaching department.',
    },
  ];

  if (hasPEC) {
    notes.push({
      id: 'pec',
      lead: 'Professional Elective Courses (PEC):',
      text: ' A professional elective course is intended to enhance the depth and breadth of educational experience in the curriculum. Multidisciplinary courses are added to supplement latest trends and technologies in engineering.',
    });
  }

  notes.push({
    id: 'eval',
    lead: 'Evaluation Norms:',
    text: ' Continuous Internal Evaluation (CIE) and Semester End Examination (SEE) are conducted adhering to autonomous regulations of SDMCET Dharwad approved by VTU, Belagavi.',
  });

  return notes;
}

function getSchemeRowHeight(title) {
  const lines = Math.max(1, Math.ceil((title || '').length / SCHEME_CHARS_PER_LINE_TITLE));
  return lines * SCHEME_LINE_HEIGHT_MM + SCHEME_ROW_PADDING_MM;
}

function getSchemeNoteHeight(lead, text) {
  const fullText = (lead || '') + (text || '');
  const lines = Math.max(1, Math.ceil(fullText.length / SCHEME_CHARS_PER_LINE_NOTE));
  return lines * SCHEME_NOTE_LINE_HEIGHT_MM + SCHEME_NOTE_ROW_PADDING_MM;
}

// Pure helper to paginate scheme of teaching and examinations blocks across pages
export function buildSchemePages({
  semesterVal,
  semCourses,
  deptName,
  currentAy,
  deptFallback,
  electiveOffsets = { PEC: 0, OEC: 0 },
}) {
  const classified = (semCourses || []).map((c) => ({
    raw: c,
    kind: getSchemeKind(c),
  }));

  const pecCourses = classified.filter((item) => item.kind === 'PEC').map((item) => item.raw);
  const oecCourses = classified.filter((item) => item.kind === 'OEC').map((item) => item.raw);
  const hasPEC = pecCourses.length > 0;

  const pecGroups = buildElectiveGroupsList(
    pecCourses,
    'PEC',
    deptFallback,
    Number(electiveOffsets?.PEC) || 0
  );
  const oecGroups = buildElectiveGroupsList(
    oecCourses,
    'OEC',
    deptFallback,
    Number(electiveOffsets?.OEC) || 0
  );

  // Main table buckets
  const bucket1 = classified
    .filter((item) => item.kind !== 'audit' && !['PEC', 'OEC', 'PCCL', 'PROJ', 'MC'].includes(item.kind))
    .map((item) => item.raw)
    .sort((a, b) => (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || ''))
    .map((c) => createSchemeRow(c, getCourseTypeCategory(c), deptFallback));

  const pecSlotRows = pecGroups.map((g) => g.slotRow);
  const oecSlotRows = oecGroups.map((g) => g.slotRow);

  const bucket3 = classified
    .filter((item) => item.kind === 'PCCL' && item.kind !== 'audit')
    .map((item) => item.raw)
    .sort((a, b) => (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || ''))
    .map((c) => createSchemeRow(c, 'PCCL', deptFallback));

  const bucket4 = classified
    .filter((item) => item.kind === 'PROJ' && item.kind !== 'audit')
    .map((item) => item.raw)
    .sort((a, b) => (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || ''))
    .map((c) => createSchemeRow(c, 'PROJ', deptFallback));

  const bucket5a = classified
    .filter((item) => item.kind === 'MC' && item.kind !== 'audit')
    .map((item) => item.raw)
    .sort((a, b) => (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || ''))
    .map((c) => createSchemeRow(c, 'MC', deptFallback));

  const bucket5b = classified
    .filter((item) => item.kind === 'audit')
    .map((item) => item.raw)
    .sort((a, b) => (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || ''))
    .map((c) => createSchemeRow(c, getCourseTypeCategory(c), deptFallback, 'audit'));

  const mainRows = [
    ...bucket1,
    ...pecSlotRows,
    ...oecSlotRows,
    ...bucket3,
    ...bucket4,
    ...bucket5a,
    ...bucket5b,
  ];

  mainRows.forEach((r, i) => {
    r.slNo = i + 1;
  });

  const totalMarks = mainRows.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const totalCredits = mainRows.reduce((sum, r) => sum + (Number(r.numericCredits) || 0), 0);

  let nextSlNo = mainRows.length + 1;
  const allElectiveGroups = [...pecGroups, ...oecGroups];
  allElectiveGroups.forEach((g) => {
    g.courses.forEach((cRow) => {
      cRow.slNo = nextSlNo++;
    });
  });

  const notes = getSemesterNotes(hasPEC);

  const pages = [];
  const maxHeight = SCHEME_USABLE_HEIGHT_MM - SCHEME_SAFETY_MARGIN_MM;

  let currentPage = {
    isFirstPage: true,
    hasMainHeader: true,
    mainRows: [],
    showTotalRow: false,
    totalMarks,
    totalCredits,
    electiveSections: [],
    notes: [],
  };
  let currentHeight = SCHEME_HEADER_BLOCK_HEIGHT_MM;

  const startNewPage = () => {
    pages.push(currentPage);
    currentPage = {
      isFirstPage: false,
      hasMainHeader: false,
      mainRows: [],
      showTotalRow: false,
      totalMarks,
      totalCredits,
      electiveSections: [],
      notes: [],
    };
    currentHeight = 0;
  };

  if (mainRows.length === 0) {
    currentHeight += 12;
    currentPage.showTotalRow = true;
    currentHeight += SCHEME_TOTAL_ROW_HEIGHT_MM;
  } else {
    for (let i = 0; i < mainRows.length; i++) {
      const row = mainRows[i];
      const rHeight = getSchemeRowHeight(row.title);
      if (currentHeight + rHeight > maxHeight && currentPage.mainRows.length > 0) {
        startNewPage();
      }
      currentPage.mainRows.push(row);
      currentHeight += rHeight;
    }

    if (currentHeight + SCHEME_TOTAL_ROW_HEIGHT_MM > maxHeight && currentPage.mainRows.length > 0) {
      startNewPage();
    }
    currentPage.showTotalRow = true;
    currentHeight += SCHEME_TOTAL_ROW_HEIGHT_MM;
  }

  for (const group of allElectiveGroups) {
    let sectionForGroup = {
      title: group.title,
      showHeader: true,
      rows: [],
    };

    const firstRowHeight = group.courses.length > 0 ? getSchemeRowHeight(group.courses[0].title) : 7;
    const minHeightNeeded = SCHEME_GROUP_HEADER_HEIGHT_MM + firstRowHeight;

    if (currentHeight + minHeightNeeded > maxHeight) {
      startNewPage();
    }

    currentHeight += SCHEME_GROUP_HEADER_HEIGHT_MM;

    for (let j = 0; j < group.courses.length; j++) {
      const cRow = group.courses[j];
      const rHeight = getSchemeRowHeight(cRow.title);

      if (currentHeight + rHeight > maxHeight) {
        if (sectionForGroup.rows.length > 0 || sectionForGroup.showHeader) {
          currentPage.electiveSections.push(sectionForGroup);
        }
        startNewPage();
        sectionForGroup = {
          title: group.title,
          showHeader: false,
          rows: [],
        };
      }

      sectionForGroup.rows.push(cRow);
      currentHeight += rHeight;
    }

    if (sectionForGroup.rows.length > 0) {
      currentPage.electiveSections.push(sectionForGroup);
    }
  }

  const notesMargin = 4;
  for (let k = 0; k < notes.length; k++) {
    const note = notes[k];
    const nHeight = getSchemeNoteHeight(note.lead, note.text);
    const addedMargin = currentPage.notes.length === 0 ? notesMargin : 0;

    if (currentHeight + nHeight + addedMargin > maxHeight && (currentPage.mainRows.length > 0 || currentPage.electiveSections.length > 0 || currentPage.notes.length > 0)) {
      startNewPage();
    }
    currentPage.notes.push(note);
    currentHeight += nHeight + addedMargin;
  }

  pages.push(currentPage);

  return pages;
}

// Helper to determine Year in Roman (I, II, III, IV)
function getYearRoman(sem) {
  const n = Number(sem) || 1;
  if (n <= 2) return 'I';
  if (n <= 4) return 'II';
  if (n <= 6) return 'III';
  return 'IV';
}

// Academic year based on current date/year: e.g. in 2026 -> "2026-27"
export function getCurrentAcademicYear() {
  const now = new Date();
  const yr = now.getFullYear();
  const startYr = now.getMonth() >= 5 ? yr : yr - 1;
  return `${startYr}-${String(startYr + 1).slice(2)}`;
}

// Compute footer text matching official SDMCET syllabus: e.g. "III Year B. E. (ECE): 2026-27"
function computeFooterText(book, myDept, selectedYear) {
  const currentYear = selectedYear || book?.year || Math.ceil((book?.semester || 5) / 2) || 3;
  const yearRoman = ROMAN_SEMS[currentYear] || 'III';
  const category = book?.category || 'ug';
  const degree = category === 'pg' ? 'M. Tech.' : 'B. E.';
  const deptCode = myDept?.code || book?.department?.toUpperCase() || 'CSE';
  const ay = getCurrentAcademicYear();

  return `${yearRoman} Year ${degree} (${deptCode}): ${ay}`;
}

// Helper to determine a course's semester reliably
function getCourseSem(c, schemeId) {
  if (c?.semester) return Number(c.semester);
  if (c?.syllabusData?.semester) return Number(c.syllabusData.semester);
  if (isScheme2026(schemeId || c?.schemeId || c?.scheme)) return 1;
  const code = c?.code || c?.courseCode || '';
  const m = code.match(/22[A-Z0-9]{3,5}([1-8])\d{2}/i);
  if (m) return parseInt(m[1], 10);
  return 5;
}

// Helper to calculate pages per course
function getCoursePageCount(course, schemeId) {
  if (isScheme2026(schemeId || course?.schemeId || course?.scheme)) {
    const hasUnits = Boolean(course?.units && course.units.length > 0);
    const hasPractical = Boolean(course?.practicalList && course.practicalList.length > 0);
    const hasProject = Boolean(
      (course?.conductionList && course.conductionList.length > 0) ||
      (course?.assessmentParameters && course.assessmentParameters.length > 0)
    );
    const hasNonUnit = Boolean(course?.nonUnitContents && course.nonUnitContents.length > 0);
    const isLabCourse =
      (hasPractical || (course?.code && String(course.code).toUpperCase().includes('L'))) &&
      !hasUnits &&
      !hasProject;
    const totalContentLength =
      (course?.units || []).reduce((sum, u) => sum + (u.content || '').length + (u.title || '').length, 0) +
      (course?.practicalList || []).reduce((sum, p) => sum + (p || '').length, 0) +
      (course?.conductionList || []).reduce((sum, g) => sum + (g || '').length, 0) +
      (course?.generalInstructions || []).reduce((sum, i) => sum + (i || '').length, 0);
    const isHeavyContent = (course?.units || []).length >= 3 || hasProject || totalContentLength > 550;
    const hasPage3Content = Boolean(
      (course?.references && course.references.filter(Boolean).length > 0) ||
      (course?.webResources && course.webResources.length > 0) ||
      (course?.evaluationProcedures && course.evaluationProcedures.length > 0) ||
      (course?.assessmentParameters && course.assessmentParameters.length > 0) ||
      course?.ctaAssignments ||
      (course?.ctaList && course.ctaList.length > 0) ||
      course?.evaluationScheme
    );
    const hasPage3 =
      !isLabCourse &&
      (hasProject ||
        (hasUnits && isHeavyContent && hasPage3Content) ||
        (hasNonUnit && totalContentLength > 600 && hasPage3Content));
    return hasPage3 ? 3 : hasUnits || hasPractical || hasProject || hasNonUnit || hasPage3Content ? 2 : 1;
  }

  const hasUnits = Boolean(course?.units && course.units.length > 0);
  const totalUnitLength = (course?.units || []).reduce(
    (sum, u) => sum + (u.content || '').length + (u.title || '').length,
    0
  );
  const isHeavyUnits = (course?.units || []).length >= 3 || totalUnitLength > 550;
  const hasPage3Content = Boolean(
    (course?.references && course.references.length > 0) ||
    course?.ctaAssignments ||
    (course?.ctaList && course.ctaList.length > 0) ||
    course?.evaluationScheme
  );
  return hasUnits && isHeavyUnits && hasPage3Content ? 3 : (hasUnits || hasPage3Content ? 2 : 1);
}

// Normalize course fields so SyllabusDocument displays all information properly
function normalizeCourse(c, book, myDept) {
  if (!c) return {};
  if (isScheme2026(book?.schemeId || c.schemeId || c.scheme)) {
    const ltpsl = parseLtpsl2026(c);
    return {
      ...c,
      code: c.code || c.courseCode || '',
      title: c.title || c.courseTitle || '',
      credits: c.credits !== undefined ? c.credits : (c.courseCredits !== undefined ? c.courseCredits : 3),
      lectureHours: ltpsl.l,
      tutorialHours: ltpsl.t,
      practicalHours: ltpsl.p,
      selfLearningHours: ltpsl.sl,
      totalHours: ltpsl.total,
      ltpsl: ltpsl.ltpsl,
      ltp: ltpsl.parenLtpsl,
      contactHours: ltpsl.total,
      semester: c.semester || book?.semester || 1,
      schemeId: '2026',
      department: myDept?.name || book?.departmentName || book?.department || '',
      departmentCode: myDept?.code || '',
      clos: c.clos || [],
      cos: c.cos || [],
      poPsoMapping: c.poPsoMapping || {},
      prerequisites: c.prerequisites || 'None',
      units: c.units || [],
      references: c.references || [],
      ctaAssignments: c.ctaAssignments || '',
      ctaIntro: c.ctaIntro,
      ctaList: c.ctaList,
      ctaNotes: c.ctaNotes,
      evaluationScheme: c.evaluationScheme,
      prereqPlacement: c.prereqPlacement || 'auto',
    };
  }
  return {
    ...c,
    code: c.code || c.courseCode || '',
    title: c.title || c.courseTitle || '',
    credits: c.credits !== undefined ? c.credits : (c.courseCredits !== undefined ? c.courseCredits : 3),
    ltp: c.ltp || '(3-0-0) 3',
    contactHours: c.contactHours || 39,
    semester: c.semester || book?.semester || 5,
    schemeId: c.schemeId || book?.schemeId || '2022',
    department: myDept?.name || book?.departmentName || book?.department || '',
    clos: c.clos || [],
    cos: c.cos || [],
    poPsoMapping: c.poPsoMapping || {},
    prerequisites: c.prerequisites || 'None',
    units: c.units || [],
    references: c.references || [],
    ctaAssignments: c.ctaAssignments || '',
    ctaIntro: c.ctaIntro,
    ctaList: c.ctaList,
    ctaNotes: c.ctaNotes,
    evaluationScheme: c.evaluationScheme,
    prereqPlacement: c.prereqPlacement || 'auto',
  };
}

// Parse LTP string into numbers
function parseLtp(ltpStr) {
  if (!ltpStr) return { l: 3, t: 0, p: 0 };
  const m = String(ltpStr).match(/\(?\s*(\d+)\s*[-:]\s*(\d+)\s*[-:]\s*(\d+)\s*\)?/);
  if (m) {
    return { l: Number(m[1]), t: Number(m[2]), p: Number(m[3]) };
  }
  return { l: 3, t: 0, p: 0 };
}

// Helper for course category in scheme table (HSMS, PCC, PCCL, PEC, OEC, PROJ, MC)
function getCourseTypeCategory(course) {
  const code = (course.code || course.courseCode || '').toUpperCase();
  const title = (course.title || course.courseTitle || '').toLowerCase();
  if (code.includes('UCSL') || code.includes('LAB') || title.includes('lab') || title.includes('laboratory')) {
    return 'PCCL';
  }
  if (code.includes('UCSE') || title.includes('elective')) {
    return 'PEC';
  }
  if (code.includes('UCSO')) {
    return 'OEC';
  }
  if (code.includes('PROJ') || title.includes('project')) {
    return 'PROJ';
  }
  if (code.includes('USSK') || code.includes('UECC') || title.includes('management') || title.includes('economics')) {
    return 'HSMS';
  }
  if (code.includes('URMK') || code.includes('UPYK') || code.includes('UESK') || code.includes('MC')) {
    return 'MC';
  }
  return 'PCC';
}

function renderPrefixedLine2026(text, twoColons = false) {
  const str = String(text || '');
  const firstColon = str.indexOf(':');
  if (firstColon === -1) return str;
  if (twoColons) {
    const secondColon = str.indexOf(':', firstColon + 1);
    if (secondColon !== -1 && secondColon < 65) {
      return (
        <>
          <strong className="font-bold">{str.slice(0, secondColon + 1)}</strong>
          {str.slice(secondColon + 1)}
        </>
      );
    }
  }
  return (
    <>
      <strong className="font-bold">{str.slice(0, firstColon + 1)}</strong>
      {str.slice(firstColon + 1)}
    </>
  );
}

export default function MergedSyllabusBook({
  book,
  myDept,
  preContent = {},
  selectedYear,
  selectedSem,
}) {
  if (!book) return null;

  const is2026 = isScheme2026(book.schemeId);

  // Render all courses sorted by semester then course code as the single source of truth from database
  const courses = (book.mergedSyllabusData || [])
    .slice()
    .sort((a, b) => Number(a.semester || (is2026 ? 1 : 5)) - Number(b.semester || (is2026 ? 1 : 5)) || (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || ''));

  const semNum = book.semester || (is2026 ? (courses[0]?.semester || 1) : 5);
  const currentYear = selectedYear || book.year || Math.ceil(semNum / 2) || (is2026 ? 1 : 3);
  const footerText = computeFooterText(book, myDept, currentYear);
  const currentAy = getCurrentAcademicYear();

  // Determine semesters to display on Cover Page, Certificate, Scheme Table, etc.
  const semsForYear = currentYear === 1 ? [1, 2] : currentYear === 2 ? [3, 4] : currentYear === 4 ? [7, 8] : [5, 6];
  const distinctCourseSems = Array.from(
    new Set(
      courses
        .map((c) => Number(c.semester))
        .filter((n) => !isNaN(n) && n > 0)
    )
  ).sort((a, b) => a - b);

  let targetSems = [];
  if (selectedSem && selectedSem !== 'all') {
    targetSems = [Number(selectedSem)];
  } else if (distinctCourseSems.length > 0) {
    targetSems = distinctCourseSems;
  } else if (Array.isArray(book?.semesters) && book.semesters.length > 0) {
    targetSems = book.semesters;
  } else {
    targetSems = semsForYear;
  }

  const semRoman = targetSems.map((s) => ROMAN_SEMS[s] || String(s)).join(' & ');
  const semNumText = targetSems.join(' & ');
  const degree = (book.category === 'pg' ? 'M. Tech.' : 'B. E.');
  const programType = book.category === 'pg' ? 'PG' : 'UG';
  const deptName = myDept?.name || book.departmentName || 'Computer Science & Engineering';
  const isCse = (book?.department || '').toLowerCase() === 'cse' || (myDept?.code || '').toLowerCase() === 'cse';

  const F = BOS_DEFAULT_FORMATTING;
  const pageFont = { fontFamily: F.fontFamily, fontSize: F.fontSize, lineHeight: F.lineSpacing };

  // Helper to render shared column widths so continuation pages align
  const renderSchemeColgroup = () => (
    <colgroup>
      <col style={{ width: '5%' }} />
      <col style={{ width: '7%' }} />
      <col style={{ width: '10%' }} />
      <col style={{ width: '26%' }} />
      <col style={{ width: '8%' }} />
      <col style={{ width: '5%' }} />
      <col style={{ width: '5%' }} />
      <col style={{ width: '5%' }} />
      <col style={{ width: '6%' }} />
      <col style={{ width: '5%' }} />
      <col style={{ width: '5%' }} />
      <col style={{ width: '6%' }} />
      <col style={{ width: '7%' }} />
    </colgroup>
  );

  // Front-matter page count: 7 for 2026 Scheme (Cover, Cert, College, Dept, POs 1-11, WK1-9, SDG1-17), 6 for 2022 Scheme
  const frontMatterPages = is2026 ? 7 : 6;
  let currentSchemePageNum = frontMatterPages + 1;
  const savedPriorOffsets = book?.priorElectiveOffsets || {};
  const runningElectiveHighest = { PEC: 0, OEC: 0 };
  const numericTargetSet = new Set(targetSems.map(Number));

  const allSemesterSchemePages = targetSems.map((semVal) => {
    const sNum = Number(semVal);
    const semCourses = targetSems.length === 1
      ? courses
      : courses.filter((c) => getCourseSem(c, book.schemeId) === sNum);

    const prevSem = sNum - 1;
    let semStartOffsets = { PEC: 0, OEC: 0 };
    if (sNum === 6 || sNum === 7) {
      semStartOffsets = numericTargetSet.has(prevSem)
        ? { ...runningElectiveHighest }
        : {
            PEC:
              Number(
                savedPriorOffsets[sNum]?.PEC ??
                  savedPriorOffsets[String(sNum)]?.PEC ??
                  runningElectiveHighest.PEC
              ) || 0,
            OEC:
              Number(
                savedPriorOffsets[sNum]?.OEC ??
                  savedPriorOffsets[String(sNum)]?.OEC ??
                  runningElectiveHighest.OEC
              ) || 0,
          };
    }

    const pages = is2026
      ? buildScheme2026Pages({
          semesterVal: semVal,
          semCourses,
          deptName,
          currentAy,
          preContent,
          electiveOffsets: semStartOffsets,
        }).pages
      : buildSchemePages({
          semesterVal: semVal,
          semCourses,
          deptName,
          currentAy,
          deptFallback: myDept?.code || book?.department?.toUpperCase() || 'CSE',
          electiveOffsets: semStartOffsets,
        });

    if (sNum >= 5 && sNum <= 7) {
      const nextHighest = computeNextElectiveHighest(semCourses, semStartOffsets, is2026);
      runningElectiveHighest.PEC = nextHighest.PEC;
      runningElectiveHighest.OEC = nextHighest.OEC;
    }

    const numberedPages = pages.map((p) => {
      const pNum = currentSchemePageNum++;
      return { ...p, pageNum: pNum, semVal };
    });
    return { semVal, pages: numberedPages };
  });

  const totalSchemePages = currentSchemePageNum - (frontMatterPages + 1);
  const courseStartPages = [];
  let nextStart = frontMatterPages + 1 + totalSchemePages;
  courses.forEach((c) => {
    courseStartPages.push(nextStart);
    nextStart += getCoursePageCount(c, book.schemeId);
  });

  // Top header capsule component
  const renderBookHeader = () => (
    <div className="relative flex items-center justify-center my-2 mb-4 shrink-0">
      <div className="absolute inset-0 flex items-center pointer-events-none" aria-hidden="true">
        <div className="w-full border-t-[3px] border-double border-black" />
      </div>
      <div className="relative bg-white p-[2.5px] border border-black rounded-full">
        <div
          className="px-8 py-0.5 border border-black rounded-full font-bold text-center tracking-wider text-black bg-white"
          style={{ fontSize: '0.9em', fontFamily: 'Arial, "Arial MT", sans-serif' }}
        >
          SDMCET: Syllabus
        </div>
      </div>
    </div>
  );

  // Bottom footer component
  const renderBookFooter = (pgNum) => (
    <div className="sdmcet-page-footer flex items-center mt-auto pt-3 w-full text-black shrink-0">
      <div className="w-8 border-t-[3px] border-double border-black shrink-0" />
      <div
        className="bg-white px-6 py-0.5 border border-black rounded-full font-bold shrink-0 text-black flex items-center justify-center"
        style={{ fontSize: '0.82em', fontFamily: '"Century Gothic", Arial, sans-serif', lineHeight: 1 }}
      >
        {footerText}
      </div>
      <div className="flex-1 border-t-[3px] border-double border-black" />
      <div
        className="pl-4 font-normal shrink-0 text-black"
        style={{ fontSize: '0.85em', fontFamily: 'Arial, sans-serif', lineHeight: 1 }}
      >
        {pgNum}
      </div>
    </div>
  );

  const handlePrintBook = () => {
    const prevTitle = document.title;
    document.title = '';
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.title = prevTitle;
      }, 1000);
    }, 200);
  };

  return (
    <div className="space-y-8">
      {/* Action Bar (hidden on print) */}
      <div className="no-print bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="no-print">
          <h3 className="no-print text-base font-extrabold text-slate-900 flex items-center gap-2">
            <span>Official Merged Syllabus Book</span>
            <span className="no-print text-xs px-2.5 py-0.5 bg-orange-100 text-orange-700 font-bold rounded-md">
              {targetSems.length > 1 ? 'Semesters ' : 'Semester '}{semNumText} • {courses.length} Courses
            </span>
          </h3>
          <p className="no-print text-xs text-slate-500 mt-0.5">
            Complete formatted Board of Studies (BoS) curriculum matching official SDMCET book layout with continuous page numbering.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-3">
          {/* Primary High-Fidelity Print & Save PDF (Single Source of Truth) */}
          <button
            type="button"
            onClick={handlePrintBook}
            title="Export official SDMCET A4 PDF directly from the database formatted preview."
            className="no-print px-5 py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-2 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4 text-white" />
            <span>Print / Save Book as PDF</span>
          </button>
        </div>
      </div>

      {/* =========================================================================
          PAGE 1: Official SDMCET Title / Cover Page (exact reference PDF Page 1)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 1 — Official Department Cover Page
      </div>
      <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 flex flex-col justify-between items-center text-center py-6">
          {/* Top Title Group */}
          <div className="space-y-2 mt-4">
            <div className="bos-h2 tracking-wide">
              Academic Program - {programType}
            </div>
            <div className="bos-h2 text-slate-800">
              Syllabus {currentAy}
            </div>
            <div className="bos-h1 text-slate-900 uppercase tracking-tight pt-1">
              {semRoman} Semester {degree}
            </div>
            {is2026 ? (
              <div className="s26-cover-stream-branch space-y-1 pt-2">
                <div>
                  <span className="s26-cover-label">Stream:</span>
                  <strong className="font-bold">
                    {preContent?.scheme2026?.stream || deptName}
                  </strong>
                </div>
                <div>
                  <span className="s26-cover-label">Branch:</span>
                  <strong className="font-bold">
                    {preContent?.scheme2026?.branch || deptName}
                  </strong>
                </div>
              </div>
            ) : (
              <div className="bos-h2 text-orange-600 pt-1">
                Department of {deptName}
              </div>
            )}
          </div>

          {/* Emblem Logo */}
          <div className="my-8">
            <img
              src="/sdmcet-logo.png"
              alt="SDMCET Emblem"
              className="w-32 h-32 mx-auto object-contain drop-shadow-sm"
            />
          </div>

          {/* College Information & Footer Contact Box */}
          {is2026 ? (
            <div className="s26-cover-college-box space-y-2 text-center">
              <h2 className="bos-h2 text-slate-900 uppercase tracking-wide">
                Shri Dharmasthala Manjunatheshwara College of Engineering & Technology, Dharwad – 580 002
              </h2>
              <p className="bos-small font-bold text-slate-700 tracking-wide">
                (An Autonomous Institution approved by AICTE & Affiliated to VTU, Belagavi)
              </p>
              <div className="bos-small pt-1 font-semibold text-slate-800 space-x-4">
                <span>Ph: 0836-2447465</span>
                <span>•</span>
                <span>Fax: 0836-2464638</span>
                <span>•</span>
                <span>Web: www.sdmcet.ac.in</span>
              </div>
            </div>
          ) : (
            <div className="space-y-4 max-w-2xl">
              <h2 className="bos-h2 text-slate-900 uppercase tracking-wide">
                Shri Dharmasthala Manjunatheshwara College of Engineering & Technology, Dharwad – 580 002
              </h2>
              <p className="bos-small font-bold text-slate-700 tracking-wide">
                (An Autonomous Institution approved by AICTE & Affiliated to VTU, Belagavi)
              </p>

              {/* Address Box */}
              <div className="bos-small mt-6 border-2 border-slate-800 px-6 py-2.5 rounded-lg font-semibold text-slate-800 space-x-4 inline-block">
                <span>Ph: 0836-2447465</span>
                <span>•</span>
                <span>Fax: 0836-2464638</span>
                <span>•</span>
                <span>Web: www.sdmcet.ac.in</span>
              </div>
            </div>
          )}
        </div>
        {renderBookFooter(1)}
      </div>

      {/* =========================================================================
          PAGE 2: Board of Studies & Academic Council Approval Certificate (Page 2)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 2 — BoS & Academic Council Approval Certificate
      </div>
      <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 flex flex-col justify-between py-6">
          <div className="space-y-6">
            <div className="text-center">
              <h3 className="bos-h2 text-slate-900">
                SDM College of Engineering & Technology, Dharwad
              </h3>
              <p className="bos-small font-semibold text-slate-600 uppercase tracking-wider mt-1">
                Department of {deptName}
              </p>
            </div>

            <div className="pt-12 px-6 sm:px-12">
              <p className="text-justify text-slate-900">
                It is certified that the scheme and syllabus for{' '}
                <strong className="font-bold">{semRoman} Semester</strong> of{' '}
                <strong className="font-bold">{programType}</strong> program in{' '}
                <strong className="font-bold">{deptName}</strong> is recommended by the Board of Studies of{' '}
                <strong className="font-bold">{deptName}</strong> Department and approved by the Academic Council, SDM College of Engineering & Technology, Dharwad. This scheme and syllabus will be in force from the academic year <strong className="font-bold">{currentAy}</strong> till further revision.
              </p>
            </div>
          </div>

          {/* Signatures */}
          <div className="flex justify-between items-end px-8 sm:px-16 pb-12 pt-24 font-bold text-slate-900">
            <div className="text-center">
              <div className="h-10"></div>
              <div className="border-t border-slate-900 pt-1.5 px-4">
                Principal
              </div>
            </div>
            <div className="text-center">
              <div className="h-10"></div>
              <div className="border-t border-slate-900 pt-1.5 px-4">
                Chairman BoS & HoD
              </div>
            </div>
          </div>
        </div>
        {renderBookFooter(2)}
      </div>

      {/* =========================================================================
          PAGE 3: College Vision, Mission, Quality Policy, Core Values (Page 3)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 3 — College Vision, Mission, Quality Policy & Core Values
      </div>
      <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 space-y-4 py-2">
          <div className="bos-h2 text-slate-900 mb-1">
            Department of {deptName}
          </div>

          <div>
            <h4 className="bos-h2 text-slate-900 mb-1 underline">
              College Vision and Mission
            </h4>
          </div>

          <div>
            <div className="font-bold text-slate-900 mb-0.5">Vision</div>
            <p className="text-justify pl-4 text-slate-800">
              {preContent.collegeVision || 'To develop competent professions with human values'}
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900 mb-1">Mission</div>
            <ul className="list-disc pl-8 space-y-1 text-slate-800">
              <li>To have contextually relevant Curricula.</li>
              <li>To promote effective Teaching Learning Practices supported by Modern Educational Tools and Techniques.</li>
              <li>To enhance Research Culture.</li>
              <li>To involve the Industrial Expertise for connecting Classroom contents to real-life situations.</li>
              <li>To inculcate Ethics and soft-skills leading to overall personality development.</li>
            </ul>
          </div>

          <div className="pt-2">
            <div className="font-bold text-slate-900 mb-0.5 uppercase tracking-wide">
              Quality Policy:
            </div>
            <p className="text-justify text-slate-800">
              In its quest to be a role model institution, committed to meet or exceed the utmost interest of all the stake holders.
            </p>
          </div>

          <div className="pt-2">
            <div className="font-bold text-slate-900 mb-1">
              Core Values:
            </div>
            <ul className="list-disc pl-8 space-y-0.5 text-slate-800">
              <li>Competency</li>
              <li>Commitment</li>
              <li>Equity</li>
              <li>Team work and</li>
              <li>Trust</li>
            </ul>
          </div>
        </div>
        {renderBookFooter(3)}
      </div>

      {/* =========================================================================
          PAGE 4: Department Vision, Mission, PEOs (Page 4)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 4 — Department Vision, Mission & PEOs
      </div>
      <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 space-y-4 py-2">
          <div className="bos-h2 text-slate-900 uppercase">
            DEPARTMENT OF {deptName.toUpperCase()}
          </div>

          <div>
            <div className="font-bold text-slate-900 uppercase mb-0.5">VISION</div>
            <p className="text-justify pl-4 text-slate-800">
              {preContent.deptVision || `To develop competent professionals in the field of ${deptName} with human values.`}
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900 uppercase mb-1">MISSION</div>
            {preContent.deptMission ? (
              <p className="text-justify pl-4 text-slate-800 whitespace-pre-line">
                {preContent.deptMission}
              </p>
            ) : (
              <ol className="list-decimal pl-8 space-y-1 text-slate-800">
                <li>To have contextually relevant curricula in line with industry trends and body of knowledge stated by IEEE/ACM.</li>
                <li>To promote OBE based effective Teaching Learning Practices supported by modern educational tools and techniques.</li>
                <li>To enhance research.</li>
                <li>To involve the industrial expertise for connecting classroom contents to real-life situations.</li>
                <li>To inculcate ethics and soft-skills leading to overall personality development.</li>
              </ol>
            )}
          </div>

          <div className="pt-2">
            <div className="font-bold text-slate-900 mb-1">
              Program Educational Objectives (PEO)
            </div>
            <div className="space-y-1.5 pl-4 text-slate-800">
              <p>
                <strong className="font-bold mr-1.5">I.</strong> To prepare students for successful careers in Industry, Research and Institutions of higher learning.
              </p>
              <p>
                <strong className="font-bold mr-1.5">II.</strong> To encourage students to work in teams to address industrial and socially relevant problems / projects.
              </p>
              <p>
                <strong className="font-bold mr-1.5">III.</strong> To provide students with a sound mathematical, scientific and engineering fundamental necessary to formulate, analyse and solve engineering problems.
              </p>
              <p>
                <strong className="font-bold mr-1.5">IV.</strong> To promote student awareness and commitment to lifelong learning and professional ethics during the course of professional practice.
              </p>
            </div>
          </div>
        </div>
        {renderBookFooter(4)}
      </div>

      {is2026 ? (
        <>
          {/* =========================================================================
              PAGE 5 (2026): Programme Outcomes (PO1 to PO11 only)
              ========================================================================= */}
          <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
            Page 5 — Program Outcomes (PO1 to PO11)
          </div>
          <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
            {renderBookHeader()}
            <div className="sdmcet-page-body flex-1 space-y-2 py-1 s26-po-page">
              <div className="bos-h2 text-slate-900 mb-1">
                Program Outcomes (POs):
              </div>
              <div className="space-y-1.5 text-justify text-slate-900">
                {(preContent?.scheme2026?.pos?.length
                  ? preContent.scheme2026.pos
                  : DEFAULT_POS_2026
                ).map((poLine, idx) => (
                  <p key={idx}>{renderPrefixedLine2026(poLine, true)}</p>
                ))}
              </div>
            </div>
            {renderBookFooter(5)}
          </div>

          {/* =========================================================================
              PAGE 6 (2026): Knowledge and Attitude Profile (WK1 to WK9)
              ========================================================================= */}
          <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
            Page 6 — Knowledge and Attitude Profile (WK)
          </div>
          <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
            {renderBookHeader()}
            <div className="sdmcet-page-body flex-1 space-y-2.5 py-1 s26-po-page">
              <div className="bos-h2 text-slate-900 mb-1">
                Knowledge and Attitude Profile (WK)
              </div>
              <div className="space-y-2 text-justify text-slate-900">
                {(preContent?.scheme2026?.wks?.length
                  ? preContent.scheme2026.wks
                  : DEFAULT_WKS_2026
                ).map((wkLine, idx) => (
                  <p key={idx}>{renderPrefixedLine2026(wkLine, false)}</p>
                ))}
              </div>
            </div>
            {renderBookFooter(6)}
          </div>

          {/* =========================================================================
              PAGE 7 (2026): Sustainable Development Goals (SDG1 to SDG17)
              ========================================================================= */}
          <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
            Page 7 — Sustainable Development Goals
          </div>
          <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
            {renderBookHeader()}
            <div className="sdmcet-page-body flex-1 space-y-2.5 py-1">
              <div className="bos-h2 text-slate-900 mb-2">
                Sustainable Development Goals
              </div>
              <div className="s26-sdg-grid text-slate-900">
                {(preContent?.scheme2026?.sdgs?.length
                  ? preContent.scheme2026.sdgs
                  : DEFAULT_SDGS_2026
                ).map((sdgLine, idx) => (
                  <p key={idx}>{renderPrefixedLine2026(sdgLine, false)}</p>
                ))}
              </div>
            </div>
            {renderBookFooter(7)}
          </div>
        </>
      ) : (
        <>
          {/* =========================================================================
              PAGE 5: Programme Outcomes (POs 1 to 10) (Page 5)
              ========================================================================= */}
          <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
            Page 5 — Programme Outcomes (POs 1 to 10)
          </div>
          <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
            {renderBookHeader()}
            <div className="sdmcet-page-body flex-1 space-y-2 py-1">
              <div className="bos-h2 text-slate-900 mb-1">
                PROGRAMME OUTCOMES (POs) and Programme Specific Outcomes (PSOs)
              </div>
              <div className="font-bold text-slate-900 mb-1">
                Program Outcomes (POs):
              </div>

              <div className="space-y-1.5 text-justify text-slate-900">
                <p>
                  <strong className="font-bold">1. Engineering knowledge:</strong> Apply the knowledge of mathematics, science, engineering fundamentals, and an engineering specialization to the solution of complex engineering problems.
                </p>
                <p>
                  <strong className="font-bold">2. Problem analysis:</strong> Identify, formulate, review research literature, and analyze complex engineering problems reaching substantiated conclusions using first principles of mathematics, natural sciences, and engineering sciences.
                </p>
                <p>
                  <strong className="font-bold">3. Design/development of solutions:</strong> Design solutions for complex engineering problems and design system components or processes that meet the specified needs with appropriate consideration for the public health and safety, and the cultural, societal, and environmental considerations.
                </p>
                <p>
                  <strong className="font-bold">4. Conduct investigations of complex problems:</strong> Use research-based knowledge and research methods including design of experiments, analysis and interpretation of data, and synthesis of the information to provide valid conclusions.
                </p>
                <p>
                  <strong className="font-bold">5. Modern tool usage:</strong> Create, select, and apply appropriate techniques, resources, and modern engineering and IT tools including prediction and modeling to complex engineering activities with an understanding of the limitations.
                </p>
                <p>
                  <strong className="font-bold">6. The engineer and society:</strong> Apply reasoning informed by the contextual knowledge to assess societal, health, safety, legal and cultural issues and the consequent responsibilities relevant to the professional engineering practice.
                </p>
                <p>
                  <strong className="font-bold">7. Environment and sustainability:</strong> Understand the impact of the professional engineering solutions in societal and environmental contexts, and demonstrate the knowledge of, and need for sustainable development.
                </p>
                <p>
                  <strong className="font-bold">8. Ethics:</strong> Apply ethical principles and commit to professional ethics and responsibilities and norms of the engineering practice.
                </p>
                <p>
                  <strong className="font-bold">9. Individual and team work:</strong> Function effectively as an individual, and as a member or leader in diverse teams, and in multidisciplinary settings.
                </p>
                <p>
                  <strong className="font-bold">10. Communication:</strong> Communicate effectively on complex engineering activities with the engineering community and with society at large, such as, being able to comprehend and write effective reports and design documentation, make effective presentations, and give and receive clear instructions.
                </p>
              </div>
            </div>
            {renderBookFooter(5)}
          </div>

          {/* =========================================================================
              PAGE 6: POs 11-12, PSOs 13-15, Board of Studies Committee (Page 6)
              ========================================================================= */}
          <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
            Page 6 — POs 11-12, PSOs 13-15 & BoS Committee
          </div>
          <div className="sdmcet-page sdmcet-doc-font" style={pageFont}>
            {renderBookHeader()}
            <div className="sdmcet-page-body flex-1 space-y-3 py-1">
              <div className="space-y-2 text-justify text-slate-900">
                <p>
                  <strong className="font-bold">11. Project management and finance:</strong> Demonstrate knowledge and understanding of the engineering and management principles and apply these to one's own work, as a member and leader in a team, to manage projects and in multidisciplinary environments.
                </p>
                <p>
                  <strong className="font-bold">12. Life-long learning:</strong> Recognize the need for and have the preparation and ability to engage in independent and life-long learning in the broadest context of technological change.
                </p>
              </div>

              <div className="pt-2">
                <div className="font-bold text-slate-900 mb-1">
                  Program Specific outcomes (PSOs):
                </div>
                <div className="space-y-2 text-justify text-slate-900">
                  <p>
                    <strong className="font-bold">13. System Inception and Elaboration to Build Smart Space:</strong> Conceptualize the smart real time system with appropriate software and/or hardware systems, system components and process/procedures through requirement analysis, modeling /design of the system using various architectural / design patterns, standard notations, procedures and algorithms.
                  </p>
                  <p>
                    <strong className="font-bold">14. System Construction:</strong> Implement the systems, procedures and processes using the state-of-the-art technologies, standards, tools and programming paradigms.
                  </p>
                  <p>
                    <strong className="font-bold">15. System Testing and Deployment:</strong> Verify and validate the systems, procedures and processes using various testing and verification techniques and tools.
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <div className="font-bold text-slate-900 mb-1">
                  Board of Studies (BoS) Committee:
                </div>
                <div className="pl-4 space-y-1 text-slate-800">
                  {(preContent.bosMembers && preContent.bosMembers.length > 0) ? (
                    preContent.bosMembers.map((m, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-slate-700 rounded-full"></span>
                        <span>{m}</span>
                      </div>
                    ))
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-slate-700 rounded-full"></span>
                        <span>Head of the Department, Chairman - Board of Studies</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-slate-700 rounded-full"></span>
                        <span>Subject Matter Experts & University Nominees (VTU Belagavi)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-slate-700 rounded-full"></span>
                        <span>Industry Advisory Board Members & Alumni Nominees</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-slate-700 rounded-full"></span>
                        <span>Faculty Members of Department of {deptName}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            {renderBookFooter(6)}
          </div>
        </>
      )}

      {/* =========================================================================
          SCHEME OF TEACHING AND EXAMINATIONS (Dynamic pages per semester)
          ========================================================================= */}
      {allSemesterSchemePages.map(({ semVal, pages }) => {
        if (is2026) {
          return pages.map((page, pageIdx) => (
            <Scheme2026TablePage
              key={`scheme2026-sem-${semVal}-p-${pageIdx}`}
              page={page}
              pageIdx={pageIdx}
              totalSemPages={pages.length}
              semVal={semVal}
              deptName={deptName}
              category={book.category || 'ug'}
              currentAy={currentAy}
              isLastSchemePageInBook={
                page.pageNum === frontMatterPages + totalSchemePages && courses.length === 0
              }
              pageFont={pageFont}
              renderBookHeader={renderBookHeader}
              renderBookFooter={renderBookFooter}
            />
          ));
        }
        const semRomanSingle = ROMAN_SEMS[semVal] || String(semVal);
        return pages.map((page, pageIdx) => {
          const isFirstPageOfSem = pageIdx === 0;
          const isLastSchemePageInBook = page.pageNum === 6 + totalSchemePages && courses.length === 0;

          return (
            <React.Fragment key={`scheme-sem-${semVal}-p-${pageIdx}`}>
              <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
                Page {page.pageNum} — Scheme of Teaching and Examinations ({semRomanSingle} Semester{pages.length > 1 ? ` - Page ${pageIdx + 1}` : ''})
              </div>
              <div
                className={`sdmcet-page sdmcet-doc-font scheme-landscape ${isLastSchemePageInBook ? 'sdmcet-page-last' : ''}`}
                style={pageFont}
              >
                {renderBookHeader()}
                <div className="sdmcet-page-body flex-1 flex flex-col justify-between py-1">
                  <div>
                    {/* Title block on first page of each semester */}
                    {isFirstPageOfSem && (
                      <div className="scheme-title-block">
                        <div className="scheme-title-line uppercase tracking-wide">
                          SDM COLLEGE OF ENGINEERING AND TECHNOLOGY, DHARWAD
                        </div>
                        <div className="scheme-title-line">
                          Department of {deptName}
                        </div>
                        <div className="scheme-title-line">
                          {semRomanSingle} Semester
                        </div>
                        <div className="scheme-title-line">
                          Scheme of Teaching and Examinations {currentAy}
                        </div>
                      </div>
                    )}

                    {/* Table: render if there are main rows, empty message, or elective sections on this page */}
                    {(page.hasMainHeader || page.mainRows.length > 0 || page.showTotalRow || page.electiveSections.length > 0) && (
                      <table className="scheme-table">
                        {renderSchemeColgroup()}
                        {page.hasMainHeader && (
                          <thead>
                            <tr>
                              <th rowSpan="2" className="scheme-th">Sl No</th>
                              <th rowSpan="2" className="scheme-th">Course</th>
                              <th rowSpan="2" className="scheme-th font-mono">Course Code</th>
                              <th rowSpan="2" className="scheme-th">Course Title</th>
                              <th rowSpan="2" className="scheme-th">Teaching Department</th>
                              <th colSpan="3" className="scheme-th">Teaching Hrs/Week</th>
                              <th colSpan="4" className="scheme-th">Examination</th>
                              <th rowSpan="2" className="scheme-th">Credits</th>
                            </tr>
                            <tr>
                              <th className="scheme-th">
                                <div>Lecture</div>
                                <div>L</div>
                              </th>
                              <th className="scheme-th">
                                <div>Tutorial</div>
                                <div>T</div>
                              </th>
                              <th className="scheme-th">
                                <div>Practical</div>
                                <div>P</div>
                              </th>
                              <th className="scheme-th">Duration in Hrs</th>
                              <th className="scheme-th">CIE Marks</th>
                              <th className="scheme-th">SEE Marks</th>
                              <th className="scheme-th">Total Marks</th>
                            </tr>
                          </thead>
                        )}
                        <tbody>
                          {page.hasMainHeader && page.mainRows.length === 0 && (
                            <tr>
                              <td colSpan="13" className="scheme-td scheme-td-center italic py-4 text-slate-500">
                                No approved courses compiled for Semester {semVal} scheme yet.
                              </td>
                            </tr>
                          )}

                          {page.mainRows.map((row) => (
                            <tr key={`${row.code || row.title}-${row.slNo}`}>
                              <td className="scheme-td scheme-td-center font-bold">{row.slNo}</td>
                              <td className="scheme-td scheme-td-center font-bold">{row.courseType}</td>
                              <td className="scheme-td scheme-td-center font-mono font-bold">{row.code}</td>
                              <td className="scheme-td scheme-td-left font-semibold">{row.title}</td>
                              <td className="scheme-td scheme-td-center font-bold">{row.teachingDept}</td>
                              <td className="scheme-td scheme-td-center">{row.ltp.l}</td>
                              <td className="scheme-td scheme-td-center">{row.ltp.t}</td>
                              <td className="scheme-td scheme-td-center">{row.ltp.p}</td>
                              <td className="scheme-td scheme-td-center">{row.duration}</td>
                              <td className="scheme-td scheme-td-center">{row.cie}</td>
                              <td className="scheme-td scheme-td-center">{row.see}</td>
                              <td className="scheme-td scheme-td-center">{row.total}</td>
                              <td className="scheme-td scheme-td-center font-bold">{row.creditsDisplay}</td>
                            </tr>
                          ))}

                          {page.showTotalRow && (
                            <tr>
                              <td colSpan="11" className="scheme-total-label uppercase">
                                Total
                              </td>
                              <td className="scheme-total-val">{page.totalMarks}</td>
                              <td className="scheme-total-val">{page.totalCredits}</td>
                            </tr>
                          )}

                          {page.electiveSections.map((sec, secIdx) => (
                            <React.Fragment key={`${sec.title}-${secIdx}`}>
                              {sec.showHeader && (
                                <tr>
                                  <td colSpan="13" className="scheme-group-header">
                                    {sec.title}
                                  </td>
                                </tr>
                              )}
                              {sec.rows.map((row) => (
                                <tr key={`${row.code || row.title}-${row.slNo}`}>
                                  <td className="scheme-td scheme-td-center font-bold">{row.slNo}</td>
                                  <td className="scheme-td scheme-td-center font-bold">{row.courseType}</td>
                                  <td className="scheme-td scheme-td-center font-mono font-bold">{row.code}</td>
                                  <td className="scheme-td scheme-td-left font-semibold">{row.title}</td>
                                  <td className="scheme-td scheme-td-center font-bold">{row.teachingDept}</td>
                                  <td className="scheme-td scheme-td-center">{row.ltp.l}</td>
                                  <td className="scheme-td scheme-td-center">{row.ltp.t}</td>
                                  <td className="scheme-td scheme-td-center">{row.ltp.p}</td>
                                  <td className="scheme-td scheme-td-center">{row.duration}</td>
                                  <td className="scheme-td scheme-td-center">{row.cie}</td>
                                  <td className="scheme-td scheme-td-center">{row.see}</td>
                                  <td className="scheme-td scheme-td-center">{row.total}</td>
                                  <td className="scheme-td scheme-td-center font-bold">{row.creditsDisplay}</td>
                                </tr>
                              ))}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {/* Notes box on this page (if any) */}
                    {page.notes.length > 0 && (
                      <div className="scheme-notes-box">
                        {page.notes.map((note) => (
                          <div key={note.id} className="scheme-note-row">
                            <strong>{note.lead}</strong>{note.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {renderBookFooter(page.pageNum)}
                </div>
              </div>
            </React.Fragment>
          );
        });
      })}

      {/* =========================================================================
          PAGES 8 ONWARDS: Full Official Syllabus Copy for Every Compiled Subject
          ========================================================================= */}
      <div className="space-y-8">
        {courses.map((course, idx) => {
          const norm = normalizeCourse(course, book, myDept);
          const startPg = courseStartPages[idx];
          const isLast = idx === courses.length - 1;
          return (
            <div key={norm.code || idx} className="sdmcet-course-start">
              <div className="no-print text-xs text-orange-600 font-bold uppercase tracking-wider mb-2 mt-6 flex items-center justify-between">
                <span>Course {idx + 1} of {courses.length} — {norm.code} {norm.title}</span>
                <span className="font-mono text-slate-500">Starts on Page {startPg}</span>
              </div>
              <SyllabusDocument
                course={norm}
                schemeId={book.schemeId}
                footerLeft={footerText}
                pageNumber={startPg}
                editable={false}
                formatting={F}
                isLastCourse={isLast}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
