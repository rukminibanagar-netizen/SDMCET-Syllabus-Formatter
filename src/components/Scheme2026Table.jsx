import React from 'react';
import {
  SCHEME_2026_COLUMNS,
  SCHEME_2026_CONFIG,
  parseLtpsl2026,
} from '../constants/schemeConfigs';
import { getAnyDepartmentById } from '../data/departments';

// Reuse landscape page height budgets from the shared A4 landscape layout
const SCHEME_USABLE_HEIGHT_MM = 155;
const SCHEME_2026_HEADER_BLOCK_HEIGHT_MM = 42;
const SCHEME_2026_TABLE_HEADER_ONLY_MM = 15;
const SCHEME_ROW_PADDING_MM = 3.0;
const SCHEME_LINE_HEIGHT_MM = 3.8;
const SCHEME_GROUP_HEADER_HEIGHT_MM = 7.5;
const SCHEME_TOTAL_AND_AICTE_HEIGHT_MM = 15.0;
const SCHEME_2026_CHARS_PER_LINE_TITLE = 35;
const SCHEME_2026_CHARS_PER_LINE_DEPT = 22;
const SCHEME_NOTE_HEIGHT_MM = 10.0;
const SCHEME_SAFETY_MARGIN_MM = 4.0;

const ROMAN_SEMS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const ROMAN_NUMERALS_LIST = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * Resolves full Teaching Department / Question Paper Setting Board name
 * from course/department data (never hardcoding department names or short codes).
 */
export function resolveFullTeachingDeptName(course = {}, bookDeptName = '') {
  const explicitName = String(course.teachingDeptName || '').trim();
  if (explicitName) {
    const matched = getAnyDepartmentById(explicitName);
    return matched ? matched.name : explicitName;
  }

  const candidate = course.ownerDepartment || course.teachingDept || '';
  if (candidate) {
    const matched = getAnyDepartmentById(candidate);
    if (matched) return matched.name;
    if (/[\/,]/.test(String(candidate))) {
      return String(candidate)
        .split(/([\/,])/)
        .map((part) => {
          const trimmed = part.trim();
          if (!trimmed || trimmed === '/' || trimmed === ',') return part;
          const m = getAnyDepartmentById(trimmed);
          return m ? m.name : trimmed;
        })
        .join('');
    }
    return String(candidate);
  }

  return bookDeptName || '';
}

function getCourseCategoryLabel2026(course = {}) {
  const explicit = String(course.category || '').trim();
  if (explicit) return explicit;
  const code = String(course.code || course.courseCode || '').toUpperCase();
  const title = String(course.title || course.courseTitle || '').toLowerCase();
  if (code.includes('UCSL') || code.includes('LAB') || title.includes('lab') || title.includes('laboratory')) {
    return 'PCCL';
  }
  if (code.includes('UCSE') || title.includes('elective')) return 'PEC';
  if (code.includes('UCSO')) return 'OEC';
  if (code.includes('PROJ') || title.includes('project')) return 'PROJ';
  if (code.includes('MC') || title.includes('audit')) return 'MC';
  return 'PCC';
}

function getSchemeKind2026(course = {}) {
  const cred = course.credits !== undefined ? course.credits : course.courseCredits;
  const isAudit =
    cred === 0 ||
    cred === '0' ||
    String(cred).trim().toLowerCase() === 'audit' ||
    Boolean(course.isAudit);
  if (isAudit) return 'audit';

  const cat = getCourseCategoryLabel2026(course);
  const upperCat = cat.toUpperCase();
  if (upperCat === 'PEC') return 'PEC';
  if (upperCat === 'OEC') return 'OEC';
  if (upperCat === 'PCCL') return 'PCCL';
  if (upperCat === 'PROJ') return 'PROJ';
  if (upperCat === 'MC') return 'MC';
  return cat;
}

function resolveExamDuration2026(course, seeVal, numCredits, kind) {
  if (course.duration !== undefined && course.duration !== '') {
    return String(course.duration);
  }
  if (kind === 'audit' || seeVal === '-' || seeVal === '--' || seeVal === 0 || seeVal === '0') {
    return '--';
  }
  if (course.examDuration) {
    const raw = String(course.examDuration).trim();
    if (/no\s*see|none|--|-/i.test(raw)) return '--';
    const numMatch = raw.match(/(\d+)/);
    if (numMatch) {
      const n = parseInt(numMatch[1], 10);
      return n < 10 ? `0${n}` : String(n);
    }
    return raw;
  }
  if (kind === 'PROJ') return '--';
  if (numCredits === 1) return '01';
  if (numCredits === 2) return '02';
  return '03';
}

function computeRowValues2026(course, kind, bookDeptName) {
  const ltpsl = parseLtpsl2026(course);
  const teachingDept = resolveFullTeachingDeptName(course, bookDeptName);
  const rawCred = course.credits !== undefined ? course.credits : course.courseCredits;

  if (kind === 'audit') {
    const cie = course.cieMarks !== undefined ? course.cieMarks : 50;
    const see = course.seeMarks !== undefined && Number(course.seeMarks) > 0 ? course.seeMarks : '-';
    const total =
      course.totalMarks !== undefined
        ? Number(course.totalMarks)
        : (Number(cie) || 0) + (see === '-' ? 0 : Number(see) || 0);
    return {
      ltpsl,
      teachingDept,
      duration: resolveExamDuration2026(course, see, 0, kind),
      cie,
      see,
      total,
      creditsDisplay: 'Audit',
      numericCredits: 0,
    };
  }

  const numCredits = rawCred !== undefined && rawCred !== '' ? Number(rawCred) || 0 : 3;
  const cie = course.cieMarks !== undefined ? Number(course.cieMarks) : 50;
  const see = course.seeMarks !== undefined ? Number(course.seeMarks) : 100;
  let total;
  if (course.totalMarks !== undefined && course.totalMarks !== '') {
    total = Number(course.totalMarks) || 0;
  } else if (cie === 50 && see === 100) {
    total = 100;
  } else {
    total = (Number(cie) || 0) + (Number(see) || 0);
  }

  return {
    ltpsl,
    teachingDept,
    duration: resolveExamDuration2026(course, see, numCredits, kind),
    cie,
    see: see === 0 ? '-' : see,
    total,
    creditsDisplay: numCredits,
    numericCredits: numCredits,
  };
}

function createScheme2026Row(course, displayType, bookDeptName, kindOverride) {
  const kind = kindOverride || getSchemeKind2026(course);
  const vals = computeRowValues2026(course, kind, bookDeptName);
  return {
    raw: course,
    courseType: displayType,
    code: course.code || course.courseCode || '',
    title: course.title || course.courseTitle || '',
    teachingDept: vals.teachingDept,
    ltpsl: vals.ltpsl,
    duration: vals.duration,
    cie: vals.cie,
    see: vals.see,
    total: vals.total,
    creditsDisplay: vals.creditsDisplay,
    numericCredits: vals.numericCredits,
  };
}

function buildElectiveGroupsList2026(courses, type, bookDeptName) {
  if (!courses || courses.length === 0) return [];
  const groupsMap = new Map();
  courses.forEach((c) => {
    const code = (c.code || c.courseCode || '').trim();
    const groupKey = c.electiveGroup
      ? String(c.electiveGroup).trim()
      : code.length > 1
        ? code.slice(0, -1)
        : code;
    if (!groupsMap.has(groupKey)) groupsMap.set(groupKey, []);
    groupsMap.get(groupKey).push(c);
  });

  const sortedKeys = Array.from(groupsMap.keys()).sort();
  return sortedKeys.map((key, idx) => {
    const groupCourses = groupsMap
      .get(key)
      .slice()
      .sort((a, b) =>
        (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || '')
      );
    const firstCourse = groupCourses[0];
    let label = ROMAN_NUMERALS_LIST[idx] || String(idx + 1);
    if (firstCourse.electiveGroup) {
      const egStr = String(firstCourse.electiveGroup).trim();
      const m = egStr.match(/(?:Program|Open)?\s*Elective\s*(?:Course)?\s*[–-]?\s*([IVXLCDM\d]+)$/i);
      label = m ? m[1] : egStr;
    }
    const title =
      type === 'PEC'
        ? `Program Elective Course – ${label}`
        : `Open Elective Course – ${label}`;
    const firstCode = (firstCourse.code || firstCourse.courseCode || '').trim();
    const slotCode = firstCode.length >= 2 ? `${firstCode.slice(0, -2)}XX` : `${firstCode}XX`;
    const firstVals = computeRowValues2026(firstCourse, type, bookDeptName);

    const slotRow = {
      isSlot: true,
      courseType: type,
      code: slotCode,
      title,
      teachingDept: firstVals.teachingDept,
      ltpsl: firstVals.ltpsl,
      duration: firstVals.duration,
      cie: firstVals.cie,
      see: firstVals.see,
      total: firstVals.total,
      creditsDisplay: firstVals.creditsDisplay,
      numericCredits: firstVals.numericCredits,
    };

    const coursesInGroup = groupCourses.map((c) => {
      const cVals = computeRowValues2026(c, type, bookDeptName);
      return {
        isGroupItem: true,
        groupLabel: label,
        courseType: `${type}-${label}`,
        code: c.code || c.courseCode || '',
        title: c.title || c.courseTitle || '',
        teachingDept: cVals.teachingDept,
        ltpsl: cVals.ltpsl,
        duration: cVals.duration,
        cie: cVals.cie,
        see: cVals.see,
        total: cVals.total,
        creditsDisplay: cVals.creditsDisplay,
        numericCredits: cVals.numericCredits,
      };
    });

    return { groupKey: key, label, title, slotRow, courses: coursesInGroup };
  });
}

function getRowHeight2026(row) {
  const titleLines = Math.max(
    1,
    Math.ceil((row.title || '').length / SCHEME_2026_CHARS_PER_LINE_TITLE)
  );
  const deptLines = Math.max(
    1,
    Math.ceil((row.teachingDept || '').length / SCHEME_2026_CHARS_PER_LINE_DEPT)
  );
  return Math.max(titleLines, deptLines) * SCHEME_LINE_HEIGHT_MM + SCHEME_ROW_PADDING_MM;
}

/**
 * Pure pagination builder for Scheme 2026 landscape Teaching & Examination tables.
 * Guarantees rows never clip or split across A4 landscape boundaries.
 */
export function buildScheme2026Pages({
  semesterVal,
  semCourses,
  deptName,
  currentAy,
  preContent = {},
}) {
  const classified = (semCourses || []).map((c) => ({
    raw: c,
    kind: getSchemeKind2026(c),
  }));

  const pecCourses = classified.filter((item) => item.kind === 'PEC').map((item) => item.raw);
  const oecCourses = classified.filter((item) => item.kind === 'OEC').map((item) => item.raw);

  const pecGroups = buildElectiveGroupsList2026(pecCourses, 'PEC', deptName);
  const oecGroups = buildElectiveGroupsList2026(oecCourses, 'OEC', deptName);

  const sortByCode = (a, b) =>
    (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || '');

  const bucket1 = classified
    .filter((item) => item.kind !== 'audit' && !['PEC', 'OEC', 'PCCL', 'PROJ', 'MC'].includes(item.kind))
    .map((item) => item.raw)
    .sort(sortByCode)
    .map((c) => createScheme2026Row(c, getCourseCategoryLabel2026(c), deptName));

  const pecSlotRows = pecGroups.map((g) => g.slotRow);
  const oecSlotRows = oecGroups.map((g) => g.slotRow);

  const bucket3 = classified
    .filter((item) => item.kind === 'PCCL' && item.kind !== 'audit')
    .map((item) => item.raw)
    .sort(sortByCode)
    .map((c) => createScheme2026Row(c, 'PCCL', deptName));

  const bucket4 = classified
    .filter((item) => item.kind === 'PROJ' && item.kind !== 'audit')
    .map((item) => item.raw)
    .sort(sortByCode)
    .map((c) => createScheme2026Row(c, 'PROJ', deptName));

  const bucket5a = classified
    .filter((item) => item.kind === 'MC' && item.kind !== 'audit')
    .map((item) => item.raw)
    .sort(sortByCode)
    .map((c) => createScheme2026Row(c, 'MC', deptName));

  const bucket5b = classified
    .filter((item) => item.kind === 'audit')
    .map((item) => item.raw)
    .sort(sortByCode)
    .map((c) => createScheme2026Row(c, getCourseCategoryLabel2026(c), deptName, 'audit'));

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

  const totalThs = mainRows.reduce((sum, r) => sum + (Number(r.ltpsl?.total) || 0), 0);
  const totalMarks = mainRows.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const totalCredits = mainRows.reduce((sum, r) => sum + (Number(r.numericCredits) || 0), 0);

  let nextSlNo = mainRows.length + 1;
  const allElectiveGroups = [...pecGroups, ...oecGroups];
  allElectiveGroups.forEach((g) => {
    g.courses.forEach((cRow) => {
      cRow.slNo = nextSlNo++;
    });
  });

  const s26Meta = preContent?.scheme2026 || {};
  const cycleLabel = String(s26Meta.cyclesBySemester?.[semesterVal] || '').trim();
  const aicteTitle = s26Meta.aicteActivityTitle || SCHEME_2026_CONFIG.aicteActivityTitle;
  const aicteRequirement =
    s26Meta.aicteActivityRequirement || SCHEME_2026_CONFIG.aicteActivityRequirement;
  const footnoteText = s26Meta.footnoteText || SCHEME_2026_CONFIG.footnoteText;

  const pages = [];
  const maxHeight = SCHEME_USABLE_HEIGHT_MM - SCHEME_SAFETY_MARGIN_MM;

  let currentPage = {
    isFirstPage: true,
    hasMainHeader: true,
    mainRows: [],
    showTotalRow: false,
    showAicteRow: false,
    totalThs,
    totalMarks,
    totalCredits,
    aicteTitle,
    aicteRequirement,
    cycleLabel,
    electiveSections: [],
    footnoteText: '',
  };
  let currentHeight = SCHEME_2026_HEADER_BLOCK_HEIGHT_MM;

  const startNewPage = () => {
    pages.push(currentPage);
    currentPage = {
      isFirstPage: false,
      hasMainHeader: true,
      mainRows: [],
      showTotalRow: false,
      showAicteRow: false,
      totalThs,
      totalMarks,
      totalCredits,
      aicteTitle,
      aicteRequirement,
      cycleLabel,
      electiveSections: [],
      footnoteText: '',
    };
    currentHeight = SCHEME_2026_TABLE_HEADER_ONLY_MM;
  };

  if (mainRows.length === 0) {
    currentHeight += 12 + SCHEME_TOTAL_AND_AICTE_HEIGHT_MM;
    currentPage.showTotalRow = true;
    currentPage.showAicteRow = true;
  } else {
    for (let i = 0; i < mainRows.length; i++) {
      const row = mainRows[i];
      const rHeight = getRowHeight2026(row);
      if (currentHeight + rHeight > maxHeight && currentPage.mainRows.length > 0) {
        startNewPage();
      }
      currentPage.mainRows.push(row);
      currentHeight += rHeight;
    }

    if (currentHeight + SCHEME_TOTAL_AND_AICTE_HEIGHT_MM > maxHeight && currentPage.mainRows.length > 0) {
      startNewPage();
    }
    currentPage.showTotalRow = true;
    currentPage.showAicteRow = true;
    currentHeight += SCHEME_TOTAL_AND_AICTE_HEIGHT_MM;
  }

  for (const group of allElectiveGroups) {
    let sectionForGroup = { title: group.title, showHeader: true, rows: [] };
    const firstRowHeight = group.courses.length > 0 ? getRowHeight2026(group.courses[0]) : 7;
    if (currentHeight + SCHEME_GROUP_HEADER_HEIGHT_MM + firstRowHeight > maxHeight) {
      startNewPage();
    }
    currentHeight += SCHEME_GROUP_HEADER_HEIGHT_MM;

    for (let j = 0; j < group.courses.length; j++) {
      const cRow = group.courses[j];
      const rHeight = getRowHeight2026(cRow);
      if (currentHeight + rHeight > maxHeight) {
        if (sectionForGroup.rows.length > 0 || sectionForGroup.showHeader) {
          currentPage.electiveSections.push(sectionForGroup);
        }
        startNewPage();
        sectionForGroup = { title: group.title, showHeader: false, rows: [] };
      }
      sectionForGroup.rows.push(cRow);
      currentHeight += rHeight;
    }

    if (sectionForGroup.rows.length > 0) {
      currentPage.electiveSections.push(sectionForGroup);
    }
  }

  if (footnoteText) {
    if (
      currentHeight + SCHEME_NOTE_HEIGHT_MM > maxHeight &&
      (currentPage.mainRows.length > 0 || currentPage.electiveSections.length > 0)
    ) {
      startNewPage();
      currentPage.hasMainHeader = false;
    }
    currentPage.footnoteText = footnoteText;
  }

  pages.push(currentPage);
  return { pages, currentAy };
}

function renderColgroup2026() {
  return (
    <colgroup>
      {SCHEME_2026_COLUMNS.map((col) => (
        <col key={col.key} style={{ width: col.width }} />
      ))}
    </colgroup>
  );
}

function renderRowCells2026(row) {
  return (
    <>
      <td className="scheme-td scheme-td-center font-bold">{row.slNo}</td>
      <td className="scheme-td scheme-td-center font-bold">{row.courseType}</td>
      <td className="scheme-td scheme-td-center font-mono font-bold">{row.code}</td>
      <td className="scheme-td scheme-td-left font-semibold">{row.title}</td>
      <td className="scheme-td scheme-td-left">{row.teachingDept}</td>
      <td className="scheme-td scheme-td-center">{row.ltpsl?.l ?? 0}</td>
      <td className="scheme-td scheme-td-center">{row.ltpsl?.t ?? 0}</td>
      <td className="scheme-td scheme-td-center">{row.ltpsl?.p ?? 0}</td>
      <td className="scheme-td scheme-td-center">{row.ltpsl?.sl ?? 0}</td>
      <td className="scheme-td scheme-td-center font-semibold">{row.ltpsl?.total ?? 0}</td>
      <td className="scheme-td scheme-td-center">{row.duration}</td>
      <td className="scheme-td scheme-td-center">{row.cie}</td>
      <td className="scheme-td scheme-td-center">{row.see}</td>
      <td className="scheme-td scheme-td-center">{row.total}</td>
      <td className="scheme-td scheme-td-center font-bold">{row.creditsDisplay}</td>
    </>
  );
}

export default function Scheme2026TablePage({
  page,
  pageIdx,
  totalSemPages,
  semVal,
  deptName,
  category = 'ug',
  currentAy,
  isLastSchemePageInBook = false,
  pageFont,
  renderBookHeader,
  renderBookFooter,
}) {
  const semRomanSingle = ROMAN_SEMS[semVal] || String(semVal);
  const programHeading =
    category === 'pg' ? `M.Tech. in ${deptName},` : `B.E. in ${deptName},`;
  const hasTableContent =
    page.hasMainHeader ||
    page.mainRows.length > 0 ||
    page.showTotalRow ||
    page.showAicteRow ||
    page.electiveSections.length > 0;

  return (
    <React.Fragment>
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page {page.pageNum} — Scheme of Teaching and Examinations ({semRomanSingle} Semester
        {totalSemPages > 1 ? ` - Page ${pageIdx + 1}` : ''})
      </div>
      <div
        className={`sdmcet-page sdmcet-doc-font scheme-landscape s26-scheme-page ${
          isLastSchemePageInBook ? 'sdmcet-page-last' : ''
        }`}
        style={pageFont}
      >
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 flex flex-col justify-between py-1">
          <div>
            {page.isFirstPage && (
              <div className="scheme-title-block s26-scheme-title-block">
                <div className="scheme-title-line">
                  SDM College of Engineering and Technology, Dharwad
                </div>
                <div className="scheme-title-line">{programHeading}</div>
                <div className="scheme-title-line">
                  Scheme of Teaching and Examinations {currentAy}
                </div>
                <div className="s26-scheme-subtitle">
                  {SCHEME_2026_CONFIG.subtitleObe}
                </div>
                <div className="s26-scheme-subtitle">
                  (Effective from the academic year {currentAy})
                </div>
                <div className="scheme-title-line mt-0.5">
                  {semRomanSingle} SEMESTER
                  {page.cycleLabel ? ` (${page.cycleLabel})` : ''}
                </div>
              </div>
            )}

            {hasTableContent && (
              <table className="scheme-table s26-scheme-table">
                {renderColgroup2026()}
                {page.hasMainHeader && (
                  <thead>
                    <tr>
                      <th rowSpan="3" className="scheme-th">Sl. No</th>
                      <th rowSpan="3" className="scheme-th">Course</th>
                      <th rowSpan="3" className="scheme-th">Course Code</th>
                      <th rowSpan="3" className="scheme-th">Course Title</th>
                      <th rowSpan="3" className="scheme-th">
                        Teaching Department (TD) and Question Paper Setting Board (PSB)
                      </th>
                      <th colSpan="5" className="scheme-th">Teaching &amp; Learning Scheme</th>
                      <th colSpan="4" className="scheme-th">Examination</th>
                      <th rowSpan="3" className="scheme-th">Credits</th>
                    </tr>
                    <tr>
                      <th colSpan="2" className="scheme-th">CI</th>
                      <th className="scheme-th">LI</th>
                      <th className="scheme-th">TW &amp; SL</th>
                      <th rowSpan="2" className="scheme-th">TH/S#</th>
                      <th rowSpan="2" className="scheme-th">Duration in hours</th>
                      <th rowSpan="2" className="scheme-th">CIE Marks</th>
                      <th rowSpan="2" className="scheme-th">SEE Marks</th>
                      <th rowSpan="2" className="scheme-th">Total Marks</th>
                    </tr>
                    <tr>
                      <th className="scheme-th">L</th>
                      <th className="scheme-th">T</th>
                      <th className="scheme-th">P</th>
                      <th className="scheme-th">SL</th>
                    </tr>
                  </thead>
                )}
                <tbody>
                  {page.hasMainHeader && page.mainRows.length === 0 && (
                    <tr>
                      <td colSpan="15" className="scheme-td scheme-td-center italic py-4 text-slate-500">
                        No approved courses compiled for Semester {semVal} scheme yet.
                      </td>
                    </tr>
                  )}

                  {page.mainRows.map((row) => (
                    <tr key={`${row.code || row.title}-${row.slNo}`}>
                      {renderRowCells2026(row)}
                    </tr>
                  ))}

                  {page.showTotalRow && (
                    <tr>
                      <td colSpan="9" className="scheme-total-label uppercase">
                        Total
                      </td>
                      <td className="scheme-total-val">{page.totalThs}</td>
                      <td colSpan="3" className="scheme-total-val"></td>
                      <td className="scheme-total-val">{page.totalMarks}</td>
                      <td className="scheme-total-val">{page.totalCredits}</td>
                    </tr>
                  )}

                  {page.showAicteRow && page.aicteTitle && (
                    <tr>
                      <td colSpan="11" className="scheme-td scheme-td-left s26-aicte-cell">
                        <strong>{page.aicteTitle}</strong>
                      </td>
                      <td colSpan="4" className="scheme-td scheme-td-center s26-aicte-cell font-semibold">
                        {page.aicteRequirement || ''}
                      </td>
                    </tr>
                  )}

                  {page.electiveSections.map((sec, secIdx) => (
                    <React.Fragment key={`${sec.title}-${secIdx}`}>
                      {sec.showHeader && (
                        <tr>
                          <td colSpan="15" className="scheme-group-header">
                            {sec.title}
                          </td>
                        </tr>
                      )}
                      {sec.rows.map((row) => (
                        <tr key={`${row.code || row.title}-${row.slNo}`}>
                          {renderRowCells2026(row)}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}

            {page.footnoteText && (
              <div className="s26-footnote">
                {page.footnoteText}
              </div>
            )}
          </div>
          {renderBookFooter(page.pageNum)}
        </div>
      </div>
    </React.Fragment>
  );
}
