/**
 * Syllabus helpers for the SDMCET portal:
 *  - blank syllabus template
 *  - PO/PSO average calculation from the CO mapping
 *  - ROBUST parser for pasted syllabus text (handles any spacing / alignment)
 */

import { getFormat } from '../data/schemeFormats';

// ─── Roman numerals ──────────────────────────────────────────────────────────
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
export function semesterShort(sem) {
  return `${toRoman(Number(sem))} Semester`;
}
export function yearLabel({ category, sem, dept }) {
  const year = toRoman(Math.ceil(Number(sem) / 2));
  return category === 'pg'
    ? `${year} Year ${dept.code}`
    : `${year} Year ${dept.degree} (${dept.code})`;
}

// ─── PO / PSO average calculation (unchanged) ────────────────────────────────
export function calculatePoPsoAverages(cosList, count = 16) {
  const mapping = {};
  for (let i = 1; i <= count; i++) mapping[i] = '-';
  if (!cosList || cosList.length === 0) return mapping;

  const parse = (str) =>
    !str || str === '-'
      ? []
      : str
          .split(/[, ]+/)
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !isNaN(n));

  for (let po = 1; po <= count; po++) {
    let sum = 0;
    let cnt = 0;
    cosList.forEach((co) => {
      [
        [co.substantial, 3],
        [co.moderate, 2],
        [co.slight, 1],
      ].forEach(([levelStr, weight]) => {
        if (parse(levelStr).includes(po)) {
          sum += weight;
          cnt += 1;
        }
      });
    });
    if (cnt > 0) mapping[po] = (sum / cnt).toFixed(1);
  }
  return mapping;
}

// ─── Blank syllabus template (unchanged) ─────────────────────────────────────
export function createBlankSyllabus({ department = '', semester = '', scheme = '', schemeId } = {}) {
  const f = getFormat(schemeId);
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
    units: f.units.defaultHours.map((hours, i) => ({
      unit: f.units.label(i + 1),
      title: '',
      content: '',
      hours,
    })),
    labTitle: f.lab.defaultTitle,
    labExperiments: [],
    suggestedSoftware: '',
    softwareUsed: '',
    references: [''],
    evaluationScheme: '',
  };
}


// ═══════════════════════════════════════════════════════════════════════════════
//  ROBUST TEXT PARSER — handles any spacing, alignment, or format variation
// ═══════════════════════════════════════════════════════════════════════════════

// ─── Whitespace normalisation ────────────────────────────────────────────────

/** Collapse horizontal whitespace (but keep tabs for table detection) and trim each line. */
function normalizeText(raw) {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')             // non-breaking space → space
    .replace(/\u200b/g, '')              // zero-width space → gone
    .replace(/\n{4,}/g, '\n\n\n');       // limit blank runs to 2
}

/** Clean a single line: collapse all whitespace to single space, trim. */
function clean(line) {
  return line.replace(/\s+/g, ' ').trim();
}

// ─── First-match helper ──────────────────────────────────────────────────────
/** Try multiple regex patterns against a string; return first match or null. */
function firstMatch(str, patterns) {
  for (const p of patterns) {
    const m = str.match(p);
    if (m) return m;
  }
  return null;
}

// ─── Flexible separator: handles ": ", " : ", " = ", "  ", " - " between label and value ─
const SEP = '[\\s:_.,\\-–=]+';

// ─── Section-boundary detector ───────────────────────────────────────────────
const SECTION_HEAD = new RegExp(
  '^(?:' +
    'course\\s*learning\\s*obj|' +
    'clo\\b|' +
    'course\\s*outcome|' +
    'co\\s*[-:.]|' +
    'pre[\\s\\-]*requi|' +
    'contents?\\b|' +
    'unit\\b|module\\b|chapter\\b|' +
    'referenc|text\\s*books?|' +
    'assessment|evaluation|' +
    'lab(?:oratory)?\\b|experiment|' +
    'list\\s*of\\s*(?:experiment|lab)' +
  ')',
  'i'
);

// ─── CO line detector — many variations ──────────────────────────────────────
const CO_PATTERNS = [
  // CO-1: text, CO - 1: text, CO 1: text, CO1: text, CO.1 text
  /^C\.?O\.?\s*[-–:.\s]?\s*(\d+)\s*[-–:.)]\s*(.+)/i,
  // "Course Outcome 1: text"
  /^Course\s*Outcome\s*[-–:.]?\s*(\d+)\s*[-–:.)]\s*(.+)/i,
];

// ─── Unit heading detector — many variations ─────────────────────────────────
const UNIT_PATTERNS = [
  // Unit - I: Title, Unit-I: Title, Unit I Title, Unit:I Title
  /^(?:Unit|Module|Chapter)\s*[-–:.]?\s*([IVXivx]+|\d+)\s*[-–:.)]*\s*(.*)/i,
  // UNIT 1 : Title
  /^(?:UNIT|MODULE|CHAPTER)\s+([IVXivx]+|\d+)\s*[-–:.)]*\s*(.*)/i,
];

// ─── Extract PO/PSO mapping values from the tail of a CO line ────────────────
function extractCoParts(raw) {
  const trimmed = raw.trim();

  // Method 1: pipe-separated (CO text | 1,2 | 14,15 | 3)
  const pipeCols = trimmed.split(/\s*\|\s*/);
  if (pipeCols.length >= 4) {
    const last3 = pipeCols.slice(-3);
    const desc  = pipeCols.slice(0, -3).join(' ').trim();
    if (last3.every(c => /^[\d,\s\-]*$/.test(c.trim())) && desc.length > 3) {
      return { text: desc, substantial: last3[0].trim(), moderate: last3[1].trim(), slight: last3[2].trim() };
    }
  }

  // Method 2: tab-separated
  const tabCols = trimmed.split(/\t+/);
  if (tabCols.length >= 2) {
    const last3 = tabCols.slice(-3);
    const desc  = tabCols.slice(0, Math.max(1, tabCols.length - 3)).join(' ').trim();
    if (last3.length === 3 && last3.every(c => /^[\d,\s\-]*$/.test(c.trim())) && desc.length > 3) {
      return { text: desc, substantial: last3[0].trim(), moderate: last3[1].trim(), slight: last3[2].trim() };
    }
  }

  // Method 3: 3+ spaces between groups
  const spaceCols = trimmed.split(/\s{3,}/);
  if (spaceCols.length >= 4) {
    const last3 = spaceCols.slice(-3);
    const desc  = spaceCols.slice(0, -3).join(' ').trim();
    if (last3.every(c => /^[\d,\s\-]*$/.test(c.trim())) && desc.length > 3) {
      return { text: desc, substantial: last3[0].trim(), moderate: last3[1].trim(), slight: last3[2].trim() };
    }
  }

  // No mapping values found — the whole string is the description
  return { text: trimmed, substantial: '', moderate: '', slight: '' };
}

// ─── Detect trailing hours in unit content ───────────────────────────────────
const TRAILING_HOURS = /[-–]?\s*(\d{1,3})\s*(?:hrs?|hours?)\.?\s*$/i;

// ─── Detect course category from text ────────────────────────────────────────
function detectCategory(text) {
  const t = text.toUpperCase();
  for (const key of Object.keys(COURSE_CATEGORIES)) {
    if (t.includes(key)) return key;
  }
  if (/professional\s*core.*lab/i.test(text)) return 'PCCL';
  if (/professional\s*core/i.test(text))      return 'PCC';
  if (/applied\s*science/i.test(text))        return 'ASC';
  if (/engineering\s*science/i.test(text))     return 'ESC';
  if (/human\s*values?/i.test(text))           return 'UHV';
  if (/ability\s*enhancement/i.test(text))     return 'AEC';
  if (/mandatory/i.test(text))                 return 'MC';
  return null;
}

// ─── Detect academic year ────────────────────────────────────────────────────
function detectAcademicYear(text) {
  const m = text.match(/(?:a\.?y\.?|academic\s*year)?\s*[-:.]?\s*(20\d{2}\s*[-–]\s*\d{2,4})/i);
  return m ? m[1].replace(/\s+/g, '') : null;
}


// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN PARSER
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Parse unstructured / variably-formatted text pasted by faculty.
 * Handles:
 *  - any spacing or tab alignment
 *  - labels with or without colons
 *  - COs with embedded PO-mapping columns (tab / multi-space / pipe separated)
 *  - units as "Unit I", "UNIT-I", "Module 1", "Chapter IV", etc.
 *  - hours as "8 Hrs", "8hrs", "8 Hours", "08 Hrs.", etc.
 *  - reference books as "1) ...", "1. ...", "[1] ...", or plain author lines
 *  - LTP as "(3-0-0) 3", "3-0-0", "(42-0-28-50)4", "L:3 T:0 P:0"
 *
 * `base` is the blank syllabus (keeps department / semester / scheme).
 */
export function parseRawSyllabusText(rawText, base) {
  const result = { ...base };
  if (!rawText || !rawText.trim()) return result;

  const normalized = normalizeText(rawText);

  // rawLines keeps tabs (for CO table detection); cleanLines collapses everything
  const rawLines   = normalized.split('\n');
  const cleanLines = rawLines.map(clean).filter(Boolean);
  const fullClean  = cleanLines.join('\n');  // single-space version for regex scans

  // ── 1. COURSE CODE ─────────────────────────────────────────────────────────
  const codeMatch = firstMatch(fullClean, [
    new RegExp(`(?:course\\s*code|sub(?:ject)?\\s*code|code)${SEP}([A-Z0-9]{5,12})`, 'i'),
  ]);
  if (codeMatch) {
    result.code = codeMatch[1].toUpperCase();
  } else {
    // Fallback: standalone SDMCET-style course code (e.g. 22UCSC300, 26UMATCS11)
    const bare = fullClean.match(/\b(\d{2}[A-Z]{2,6}\d{2,4})\b/);
    if (bare) result.code = bare[1].toUpperCase();
  }

  // ── 2. COURSE TITLE ────────────────────────────────────────────────────────
  const titleMatch = firstMatch(fullClean, [
    new RegExp(`(?:course\\s*(?:title|name)|sub(?:ject)?\\s*(?:title|name)|title|subject)${SEP}([^\\n]+)`, 'i'),
  ]);
  if (titleMatch) {
    // Remove trailing LTP or code from the title
    result.title = titleMatch[1]
      .replace(/\(?\d+[-–]\d+[-–]\d+.*$/, '')
      .replace(/\b\d{2}[A-Z]{2,6}\d{2,4}\b.*$/, '')
      .trim();
  } else if (result.code) {
    // Fallback: look for a substantial line near the code
    const codeIdx = cleanLines.findIndex((l) => l.includes(result.code));
    if (codeIdx >= 0) {
      // Try the same line after the code
      const afterCode = cleanLines[codeIdx].split(result.code).slice(1).join('').trim();
      const candidate = afterCode
        .replace(/\(?\d+[-–]\d+[-–]\d+.*$/, '')
        .replace(/\s*\d+\s*$/, '')
        .trim();
      if (candidate.length > 3 && !/^\d+$/.test(candidate)) {
        result.title = candidate;
      } else if (codeIdx + 1 < cleanLines.length) {
        // Or the next line
        const next = cleanLines[codeIdx + 1]
          .replace(/\(?\d+[-–]\d+[-–]\d+.*$/, '')
          .trim();
        if (next.length > 3 && !SECTION_HEAD.test(next)) {
          result.title = next;
        }
      }
    }
  }

  // ── 3. CONTACT / TOTAL HOURS ───────────────────────────────────────────────
  const hoursMatch = firstMatch(fullClean, [
    new RegExp(`(?:total|contact|teaching)\\s*(?:hours?|hrs?)${SEP}(\\d+)`, 'i'),
    /(?:hours?|hrs?)\s*[:=]\s*(\d+)/i,
  ]);
  if (hoursMatch) result.contactHours = parseInt(hoursMatch[1], 10);

  // ── 4. L-T-P and CREDITS ──────────────────────────────────────────────────
  const ltpMatch = firstMatch(fullClean, [
    // (3-0-0) 3  or  (42-0-28-50)4  — with or without parentheses
    /\(?\s*(\d+\s*[-–]\s*\d+\s*[-–]\s*\d+(?:\s*[-–]\s*\d+)?)\s*\)?\s*(\d+)?/,
    // L:3 T:0 P:0  or  L=3 T=0 P=0
    /L\s*[:=]\s*(\d+)\s*T\s*[:=]\s*(\d+)\s*P\s*[:=]\s*(\d+)/i,
  ]);
  if (ltpMatch) {
    if (/L\s*[:=]/i.test(ltpMatch[0])) {
      // L:T:P format
      result.ltp = `(${ltpMatch[1]}-${ltpMatch[2]}-${ltpMatch[3]})`;
    } else {
      // Parenthesised format
      const inner = ltpMatch[1].replace(/\s+/g, '');
      result.ltp = `(${inner})`;
      if (ltpMatch[2]) result.credits = parseInt(ltpMatch[2], 10);
    }
  }

  // ── 5. PREREQUISITES ──────────────────────────────────────────────────────
  const prereqMatch = firstMatch(fullClean, [
    new RegExp(`(?:pre[\\s\\-]*requisit(?:es?)?|prerequisites?)${SEP}([^\\n]+)`, 'i'),
  ]);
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

  const cloHead = cleanLines.findIndex((l) =>
    /^(?:course\s*learning\s*obj|clos?\s*[:.\-])/i.test(l)
  );

  if (cloHead >= 0) {
    for (let i = cloHead + 1; i < cleanLines.length; i++) {
      const cl = cleanLines[i];
      // Stop at the next section
      if (SECTION_HEAD.test(cl) && !bullet.test(cl) && !/^\d+[).]\s/.test(cl)) break;
      const text = cl
        .replace(bullet, '')
        .replace(/^\d+[).]\s*/, '')  // remove numbered prefix
        .trim();
      if (text.length > 5) clos.push(text);
    }
  } else {
    // Fallback: bullets that appear before any CO or Unit line
    const firstSection = cleanLines.findIndex((l) => /^(?:c\.?o\.?\s*(?:-|:)|unit\b|module\b)/i.test(l));
    const limit = firstSection >= 0 ? firstSection : cleanLines.length;
    for (let i = 0; i < limit && clos.length < 8; i++) {
      if (bullet.test(cleanLines[i])) {
        const text = cleanLines[i].replace(bullet, '').trim();
        if (text.length > 10) clos.push(text);
      }
    }
  }
  if (clos.length) result.clos = clos;

  // ── 9. COs (with optional PO/PSO mapping values) ─────────────────────────
  const cos = [];
  lines.forEach((l) => {
    const m = l.match(/^CO[\s-]?(\d+)\s*[:.)\-–]?\s*(.+)$/i);
    if (m && m[2].length > 5) {
      let fullText = m[2].trim();
      let sub = '';
      let mod = '';
      let sli = '';

      // Check if text ends with 3 mapping column tokens (e.g. "1,2 6 -" or "- 11 -" or "8 12 7")
      const mapMatch = fullText.match(/^(.*?)\s+((?:[0-9, ]+)|-)\s+((?:[0-9, ]+)|-)\s+((?:[0-9, ]+)|-)\s*$/);
      if (mapMatch) {
        fullText = mapMatch[1].trim();
        sub = mapMatch[2].trim();
        mod = mapMatch[3].trim();
        sli = mapMatch[4].trim();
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

  // Fallback: numbered lines under a "Course Outcomes" heading
  if (cos.length === 0) {
    const coHead = cleanLines.findIndex((l) => /^course\s*outcomes?\b/i.test(l));
    if (coHead >= 0) {
      for (let i = coHead + 1; i < cleanLines.length; i++) {
        const cl = cleanLines[i];
        if (SECTION_HEAD.test(cl) && !/^co\b/i.test(cl) && !/^\d+[).]/i.test(cl)) break;
        const numMatch = cl.match(/^\d+[).]\s*(.+)/);
        if (numMatch && numMatch[1].trim().length > 5) {
          cos.push({
            id: `CO-${cos.length + 1}`,
            text: numMatch[1].trim(),
            substantial: '',
            moderate: '',
            slight: '',
          });
        }
      }
    }
  }
  if (cos.length) result.cos = cos;

  // ── 10. UNITS (the most complex part) ─────────────────────────────────────
  const units = [];
  let current = null;

  const finishUnit = () => {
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

  cleanLines.forEach((cl) => {
    // Try unit heading patterns
    let unitMatch = null;
    for (const pattern of UNIT_PATTERNS) {
      unitMatch = cl.match(pattern);
      if (unitMatch) break;
    }

    if (unitMatch) {
      finishUnit();
      const id = unitMatch[1].toUpperCase();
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

    // If we're inside a unit, accumulate content (unless it's a new section)
    if (current) {
      if (/^(reference|text\s*books?|assessment|evaluation|suggested\s+assignments)/i.test(l)) {
        finish();
      } else if (l.trim()) {
        current.lines.push(l.trim());
      }
    }
  });
  finishUnit();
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

  // ── 12. LABORATORY EXPERIMENTS ─────────────────────────────────────────────
  const labHead = cleanLines.findIndex((l) =>
    /^(?:list\s*of\s*(?:experiment|lab)|lab(?:oratory)?\s*(?:experiment|work)|experiment)/i.test(l)
  );
  if (labHead >= 0) {
    const exps = [];
    for (let i = labHead + 1; i < cleanLines.length; i++) {
      const cl = cleanLines[i];
      if (/^(?:referenc|text\s*books?|assessment|evaluation|unit\b|module\b|suggest|software)/i.test(cl)) break;
      const stripped = cl.replace(/^\s*\d+\s*[).:\-]\s*/, '').trim();
      if (stripped.length > 3) exps.push(stripped);
    }
    if (exps.length) result.labExperiments = exps;
  }

  // ── 13. SOFTWARE ──────────────────────────────────────────────────────────
  const swMatch = firstMatch(fullClean, [
    /(?:suggested\s*software|software\s*suggested)[\s:_.\-=]+([^\n]+)/i,
  ]);
  if (swMatch) result.suggestedSoftware = swMatch[1].trim();

  const swUsedMatch = firstMatch(fullClean, [
    /(?:software\s*used)[\s:_.\-=]+([^\n]+)/i,
  ]);
  if (swUsedMatch) result.softwareUsed = swUsedMatch[1].trim();

  // ── 14. EVALUATION / ASSESSMENT ────────────────────────────────────────────
  const evalHead = cleanLines.findIndex((l) =>
    /^(?:assessment|evaluation)\s*(and|&|pattern|scheme)?/i.test(l)
  );
  if (evalHead >= 0) {
    const evalLines = [];
    for (let i = evalHead + 1; i < cleanLines.length; i++) {
      const cl = cleanLines[i];
      if (/^(?:referenc|text\s*books?|unit\b|module\b|course\s*outcome|co\s*(?:-|:))/i.test(cl)) break;
      evalLines.push(cl);
    }
    if (evalLines.length) result.evaluationScheme = evalLines.join('\n');
  }

  // ── 15. Recalculate PO/PSO mapping ────────────────────────────────────────
  result.poPsoMapping = calculatePoPsoAverages(result.cos);

  return result;
}
