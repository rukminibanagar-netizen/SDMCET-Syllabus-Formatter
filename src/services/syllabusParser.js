/**
 * Syllabus helpers for the SDMCET portal:
 *  - blank syllabus template
 *  - PO/PSO average calculation from the CO mapping
 *  - best-effort parser for pasted syllabus text
 */

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export const toRoman = (n) => ROMAN[n] || String(n);

const ROMAN_TO_NUM = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };

export const COURSE_CATEGORIES = {
  PCC: 'Professional Core Course',
  PCCL: 'Professional Core Course Lab',
  PEC: 'Program Elective Course',
  OEC: 'Open Elective Course',
  PROJ: 'Project Course',
  HSMS: 'Humanity and Management Science Course',
  ASC: 'Applied Science Course',
  ESC: 'Engineering Science Course',
  UHV: 'Universal Human Values',
  AEC: 'Ability Enhancement Course',
  MC: 'Mandatory Course (Audit)',
  PLC: 'Program Leader Course',
};

// "III Semester B.E." / "II Semester M.Tech"
export function semesterLabel(sem, degree) {
  return `${toRoman(Number(sem))} Semester ${degree}`;
}

// "II Year B.E. (CSE)" for UG, "I Year M.Tech CSE" for PG; a semester pair makes one year
export function yearLabel({ category, sem, dept }) {
  const year = toRoman(Math.ceil(Number(sem) / 2));
  return category === 'pg'
    ? `${year} Year ${dept.code}`
    : `${year} Year ${dept.degree} (${dept.code})`;
}

// Mathematically compute PO 1-12 and PSO 13-16 averages from the entered COs
export function calculatePoPsoAverages(cosList) {
  const mapping = {};
  for (let i = 1; i <= 16; i++) mapping[i] = '-';
  if (!cosList || cosList.length === 0) return mapping;

  const parse = (str) =>
    !str || str === '-'
      ? []
      : str
          .split(/[, ]+/)
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !isNaN(n));

  for (let po = 1; po <= 16; po++) {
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

// Blank template for a faculty member starting a fresh syllabus
export function createBlankSyllabus({ department = '', semester = '', scheme = '' } = {}) {
  return {
    code: '',
    title: '',
    category: 'PCC',
    categoryName: COURSE_CATEGORIES.PCC,
    semester,
    department,
    scheme,
    ltp: '(3-0-0)',
    credits: 3,
    contactHours: 39,
    cieMarks: 50,
    seeMarks: 50,
    examDuration: '3 Hours',
    totalMarks: 100,
    prerequisites: '',
    prereqPlacement: 'auto',
    clos: [''],
    cos: [{ id: 'CO-1', text: '', substantial: '', moderate: '', slight: '' }],
    units: [
      { unit: 'Unit - I', title: '', content: '', hours: 8 },
      { unit: 'Unit - II', title: '', content: '', hours: 8 },
      { unit: 'Unit - III', title: '', content: '', hours: 8 },
      { unit: 'Unit - IV', title: '', content: '', hours: 8 },
      { unit: 'Unit - V', title: '', content: '', hours: 7 },
    ],
    // Practical / Laboratory course fields (Image 2)
    suggestedPlatforms: '',
    practicalIntro: 'Practical sessions shall include Python programs on the following:',
    practicalList: [],
    webResources: [],
    // Project / Seminar / Internship course fields (Images 3, 4, 5, 6)
    conductionIntro: 'A project may belong to any of the following categories:',
    conductionList: [],
    generalInstructions: [],
    evaluationProcedures: [],
    assessmentParameters: [],
    projectNotes: [],
    // Non-Unit / Modular course fields (Image 7)
    nonUnitContents: [],
    evaluationScheme: '',
    references: [''],
    ctaIntro:
      'Following are the list of assignments to be used for CTA assessment. However, course teachers, with written permission from DUGC may design higher level assignments.',
    ctaList: [],
    ctaNotes:
      'Students are expected to do the work in a group of two. They are expected to maintain all their documents in GitHub repository and prepare report in the standard format suggested by the course teacher.\n\nProblem scenario/ requirements, design, coding standard/style, robustness of the code ensured through test cases/scripts, proper UI design and report preparation are the basic parameters to be used to evaluate the performance of each student.',
    ctaAssignments: '',
    poPsoMapping: {},
  };
}

const SECTION_START =
  /^(course\s+learning\s+objectives|clos?\b|course\s+outcomes|cos?\b|pre-?requisites?|contents?\b|unit\b|reference|text\s*books?|assessment|evaluation)/i;

const TAB_OR_PIPE_CO_MAPPING_RE =
  /^(.*?)(?:[ \t]+|\s*\|\s*)(\d+(?:,[ ]*\d+)*|[-–—]{1,2})\s*(?:\t+|\s*\|\s*)(\d+(?:[ ,]+\d+)*|[-–—]{1,2})\s*(?:\t+|\s*\|\s*)(\d+(?:[ ,]+\d+)*|[-–—]{1,2})\s*$/;
const STRICT_DELIM_CO_MAPPING_RE =
  /^(.*?)(?:\t|\s*\|\s*)(\d+(?:[ ,]+\d+)*|[-–—]{1,2}|)[ \t]*(?:\t|\s*\|\s*)(\d+(?:[ ,]+\d+)*|[-–—]{1,2}|)[ \t]*(?:\t|\s*\|\s*)(\d+(?:[ ,]+\d+)*|[-–—]{1,2}|)[ \t]*$/;
const SPACE_SEPARATED_CO_MAPPING_RE =
  /^(.*?)\s+(\d+(?:,[ \t]*\d+)*|[-–—]{1,2})\s+(\d+(?:,[ \t]*\d+)*|[-–—]{1,2})\s+(\d+(?:,[ \t]*\d+)*|[-–—]{1,2})\s*$/;

function normalizeMappingCell(rawCell) {
  const trimmed = String(rawCell || '').trim();
  if (/^[-–—]{1,2}$/.test(trimmed)) return '-';
  return trimmed;
}

export function splitTrailingCoMapping(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  let m = text.match(TAB_OR_PIPE_CO_MAPPING_RE);
  if (!m) {
    const strictMatch = text.match(STRICT_DELIM_CO_MAPPING_RE);
    if (
      strictMatch &&
      strictMatch[1].trim() &&
      [strictMatch[2], strictMatch[3], strictMatch[4]].some((c) => String(c || '').trim().length > 0)
    ) {
      m = strictMatch;
    }
  }
  if (!m) {
    m = text.match(SPACE_SEPARATED_CO_MAPPING_RE);
  }
  if (!m) return null;

  return {
    text: m[1].trim(),
    substantial: normalizeMappingCell(m[2]),
    moderate: normalizeMappingCell(m[3]),
    slight: normalizeMappingCell(m[4]),
  };
}

// Parse unstructured text pasted by faculty into the editor's fields.
// `base` is the blank syllabus (keeps department / semester / scheme).
export function parseRawSyllabusText(rawText, base) {
  const result = { ...base };
  if (!rawText || !rawText.trim()) return result;

  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const codeMatch = rawText.match(/(?:Course Code|Code)[\s:]*([0-9A-Z]{7,10})/i);
  if (codeMatch) result.code = codeMatch[1].toUpperCase();

  const titleMatch = rawText.match(/(?:Course Title|Subject|Title)[\s:]*([^\n\r]+)/i);
  if (titleMatch) result.title = titleMatch[1].trim();

  const hoursMatch = rawText.match(/(?:Contact Hours|Hours)[\s:]*(\d+)/i);
  if (hoursMatch) result.contactHours = parseInt(hoursMatch[1], 10);

  const ltpMatch = rawText.match(/(\(\d+-\d+-\d+\))\s*(\d+)?/);
  if (ltpMatch) {
    result.ltp = ltpMatch[1];
    if (ltpMatch[2]) result.credits = parseInt(ltpMatch[2], 10);
  }

  const prereqMatch = rawText.match(/(?:Pre-requisites|Prerequisites)[\s:]*([^\n\r]+)/i);
  if (prereqMatch) result.prerequisites = prereqMatch[1].trim();

  const catMatch = rawText.match(/(?:Course Category|Category)[\s:]*([^\n\r]+)/i);
  if (catMatch) {
    const rawCat = catMatch[1].trim();
    const key = Object.keys(COURSE_CATEGORIES).find(
      (k) => k.toLowerCase() === rawCat.toLowerCase() || rawCat.toUpperCase().includes(k)
    );
    if (key) {
      result.category = key;
      result.categoryName = COURSE_CATEGORIES[key];
    }
  }

  // ---- CLOs: lines under the "Course Learning Objectives" heading, else bullets before any CO/Unit line
  const bullet = /^[•\-*]\s*/;
  const clos = [];
  const cloHead = lines.findIndex((l) => /^course\s+learning\s+objectives/i.test(l));
  if (cloHead >= 0) {
    for (let i = cloHead + 1; i < lines.length; i++) {
      if (SECTION_START.test(lines[i]) && !bullet.test(lines[i])) break;
      const text = lines[i].replace(bullet, '').trim();
      if (text.length > 5) clos.push(text);
    }
  } else {
    const firstSection = lines.findIndex((l) => /^(CO[\s-]?\d|unit\b)/i.test(l));
    const limit = firstSection >= 0 ? firstSection : lines.length;
    for (let i = 0; i < limit && clos.length < 5; i++) {
      if (bullet.test(lines[i])) {
        const text = lines[i].replace(bullet, '').trim();
        if (text.length > 10) clos.push(text);
      }
    }
  }
  if (clos.length) result.clos = clos;

  // ---- COs: "CO-1: text", "CO1. text", "CO 2 - text"
  const cos = [];
  lines.forEach((l) => {
    const m = l.match(/^CO[\s-]?(\d+)\s*[:.)\-–]?\s*(.+)$/i);
    if (m && m[2].length > 5) {
      let fullText = m[2].trim();
      let sub = '';
      let mod = '';
      let sli = '';

      // Check if text ends with 3 mapping column tokens (e.g. "1,2 6 -" or "- 11 -" or "8 12 7")
      const mapMatch = splitTrailingCoMapping(fullText);
      if (mapMatch) {
        fullText = mapMatch.text;
        sub = mapMatch.substantial;
        mod = mapMatch.moderate;
        sli = mapMatch.slight;
      }

      cos.push({
        id: `CO-${cos.length + 1}`,
        text: fullText,
        substantial: sub,
        moderate: mod,
        slight: sli,
      });
    }
  });
  if (cos.length) result.cos = cos;

  // ---- Units: "Unit - I: Title: content ... 8 Hrs."  (content may continue on following lines)
  const units = [];
  let current = null;
  const finish = () => {
    if (!current) return;
    const allText = current.lines.join('\n').trim();
    const hrs = allText.match(/(\d+)\s*Hrs?\.?\s*$/i);
    if (hrs) current.hours = parseInt(hrs[1], 10);
    let body = allText.replace(/\s*\d+\s*Hrs?\.?\s*$/i, '').trim();

    if (current.headerTitle && current.lines.length > 0) {
      current.title = current.headerTitle.trim();
      current.content = body;
    } else {
      const colon = body.indexOf(':');
      if (colon > 0 && colon < 80) {
        current.title = body.slice(0, colon).trim();
        current.content = body.slice(colon + 1).trim();
      } else {
        current.title = current.headerTitle || '';
        current.content = body;
      }
    }

    // Clean up content so unit title is not repeated at start of content
    if (current.title) {
      const escaped = current.title.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
      current.content = current.content.replace(new RegExp(`^${escaped}\\s*:\\s*`, 'i'), '');
    }

    units.push({ unit: current.unit, title: current.title, content: current.content, hours: current.hours });
    current = null;
  };

  lines.forEach((l) => {
    const head = l.match(/^(Unit)\s*[-–:]?\s*([IVX]+|\d+)\b\s*[:.\-–]?\s*(.*)$/i);
    if (head) {
      finish();
      const id = head[2].toUpperCase();
      const n = ROMAN_TO_NUM[id] || parseInt(id, 10) || units.length + 1;
      current = {
        unit: `Unit - ${toRoman(n)}`,
        title: '',
        content: '',
        hours: 8,
        headerTitle: head[3] || '',
        lines: [],
      };
      return;
    }
    if (current) {
      if (/^(reference|text\s*books?|assessment|evaluation|suggested\s+assignments)/i.test(l)) {
        finish();
      } else if (l.trim()) {
        current.lines.push(l.trim());
      }
    }
  });
  finish();
  if (units.length) result.units = units;

  // ---- Suggested Assignments for CTA assessment (extracted before references so items 1-6 don't leak into books)
  const ctaMatch = rawText.match(/Suggested\s+Assignments\s+for\s+CTA\s+assessment\s*:?([\s\S]*?)(?:(?:Continuous\s+Internal\s+Evaluation|CIE|SEE\b|Semester\s+End\s+Examination|$))/i);
  if (ctaMatch) {
    const rawCta = ctaMatch[1].trim();
    result.ctaAssignments = rawCta;
    const ctaLines = rawCta.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsedList = [];
    const introLines = [];
    const notesLines = [];
    let state = 'intro';

    ctaLines.forEach((l) => {
      const isNum = /^\d+[\)\.]\s*(.+)/.test(l);
      if (isNum) {
        state = 'list';
        parsedList.push(l.replace(/^\d+[\)\.]\s*/, '').trim());
      } else if (state === 'intro') {
        introLines.push(l);
      } else {
        notesLines.push(l);
      }
    });

    if (introLines.length) result.ctaIntro = introLines.join(' ');
    if (parsedList.length) result.ctaList = parsedList;
    if (notesLines.length) result.ctaNotes = notesLines.join('\n\n');
  }

  // ---- Reference books: Look for references before CTA section
  const ctaPos = rawText.search(/Suggested\s+Assignments\s+for\s+CTA/i);
  const textForRefs = ctaPos > 0 ? rawText.slice(0, ctaPos) : rawText;

  const refMatch = textForRefs.match(/(?:Reference\s+Books?|Text\s+Books?)[\s:]*([\s\S]*?)$/i);
  if (refMatch) {
    const refLines = refMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const refs = [];
    refLines.forEach((l) => {
      if (/^\d+[).]\s*(.+)/.test(l)) {
        refs.push(l.replace(/^\d+[).]\s*/, '').trim());
      } else if (l.length > 15 && !/^(contents?|unit|course|evaluated|assessment|suggested)/i.test(l)) {
        refs.push(l);
      }
    });
    if (refs.length) result.references = refs;
  } else {
    // Fallback: search lines before ctaPos
    const refs = [];
    const targetLines = (ctaPos > 0 ? textForRefs : rawText).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    targetLines.forEach((l) => {
      if (/^\d+[).]\s*(.+)/.test(l)) refs.push(l.replace(/^\d+[).]\s*/, '').trim());
    });
    if (refs.length) result.references = refs;
  }

  // ---- Suggested Platforms (Image 2)
  const platMatch = rawText.match(/(?:Suggested\s+Platforms?|Platforms?)[\s:]*([^\n\r]+)/i);
  if (platMatch) result.suggestedPlatforms = platMatch[1].trim();

  // ---- Conduction of Practical Sessions (Image 2)
  const pracMatch = rawText.match(/Conduction\s+of\s+Practical\s+Sessions\s*:?([\s\S]*?)(?:(?:Reference\s+Books?|Additional\s+external\s+web\s+resources|Suggested\s+Assignments|CIE|$))/i);
  if (pracMatch) {
    const pLines = pracMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const pList = [];
    let pIntro = '';
    pLines.forEach((l) => {
      const isNum = /^\d+[\)\.]\s*(.+)/.test(l);
      if (isNum) {
        pList.push(l.replace(/^\d+[\)\.]\s*/, '').trim());
      } else if (!pIntro) {
        pIntro = l;
      }
    });
    if (pIntro) result.practicalIntro = pIntro;
    if (pList.length) result.practicalList = pList;
  }

  // ---- Additional external web resources (Image 2)
  const webMatch = rawText.match(/Additional\s+external\s+web\s+resources\s*:?([\s\S]*?)(?:(?:Suggested\s+Assignments|CIE|SEE|$))/i);
  if (webMatch) {
    const wLines = webMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const wList = [];
    wLines.forEach((l) => {
      if (/^\d+[\)\.]\s*(.+)/.test(l)) {
        wList.push(l.replace(/^\d+[\)\.]\s*/, '').trim());
      } else if (l.length > 10) {
        wList.push(l);
      }
    });
    if (wList.length) result.webResources = wList;
  }

  // ---- Guidelines for conduction (Image 3)
  const condMatch = rawText.match(/Guidelines\s+for\s+conduction\s*:?([\s\S]*?)(?:(?:General\s+Instructions|Evaluation\s+Procedures|$))/i);
  if (condMatch) {
    const cLines = condMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const cList = [];
    let cIntro = '';
    cLines.forEach((l) => {
      if (/^\d+[\)\.]\s*(.+)/.test(l)) {
        cList.push(l.trim());
      } else if (!cIntro) {
        cIntro = l;
      }
    });
    if (cIntro) result.conductionIntro = cIntro;
    if (cList.length) result.conductionList = cList;
  }

  // ---- General Instructions to Students (Image 4)
  const genMatch = rawText.match(/General\s+Instructions\s+to\s+Students\s*:?([\s\S]*?)(?:(?:Evaluation\s+Procedures|Marks\s+Weightage|$))/i);
  if (genMatch) {
    const gLines = genMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const gList = [];
    gLines.forEach((l) => {
      const clean = l.replace(/^[•\-*]\s*/, '').trim();
      if (clean.length > 10) gList.push(clean);
    });
    if (gList.length) result.generalInstructions = gList;
  }

  // ---- Evaluation Procedures (Image 4 & 5)
  const evalProcMatch = rawText.match(/Evaluation\s+Procedures\s*:?([\s\S]*?)(?:(?:Marks\s+Weightage|Note\s*:|$))/i);
  if (evalProcMatch) {
    const epLines = evalProcMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (epLines.length) result.evaluationProcedures = epLines;
  }

  // ---- Assessment Parameters Table (Image 5)
  const marksMatch = rawText.match(/Marks\s+Weightage\s+and\s+Various\s+parameters[\s\S]*?(?:Sl\.?\s*No[\s\S]*?)(?:Note\s*:|$)/i);
  if (marksMatch) {
    const tableLines = marksMatch[0].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const params = [];
    tableLines.forEach((tl) => {
      const rowMatch = tl.match(/^(\d+)\s*\|\s*(.+?)\s*\|\s*(\d+)\s*$/);
      if (rowMatch) {
        params.push({
          slNo: rowMatch[1],
          parameter: rowMatch[2],
          marks: rowMatch[3],
        });
      }
    });
    if (params.length) result.assessmentParameters = params;
  }

  // ---- Project Notes (Image 6)
  const noteMatch = rawText.match(/\bNote\s*:([\s\S]*?)(?:(?:22U|Course|$))/i);
  if (noteMatch) {
    const nLines = noteMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (nLines.length) result.projectNotes = nLines;
  }

  // ---- Non-Unit Contents (Image 7)
  if (!result.units || result.units.length === 0) {
    const contMatch = rawText.match(/Contents\s*:([\s\S]*?)(?:(?:Evaluation\s*:|Reference|$))/i);
    if (contMatch) {
      const cLines = contMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const items = [];
      cLines.forEach((cl) => {
        const hrsM = cl.match(/(\d+)\s*Hrs?\.?\s*$/i);
        const hours = hrsM ? hrsM[1] : '';
        const text = cl.replace(/\s*\d+\s*Hrs?\.?\s*$/i, '').trim();
        if (text) items.push({ content: text, hours });
      });
      if (items.length) result.nonUnitContents = items;
    }
  }

  // ---- Evaluation Scheme (Image 7)
  const evalMatch = rawText.match(/Evaluation\s*:([\s\S]*?)(?:(?:Reference|$))/i);
  if (evalMatch && !result.evaluationScheme) {
    result.evaluationScheme = evalMatch[1].trim();
  }

  result.poPsoMapping = calculatePoPsoAverages(result.cos);
  return result;
}
