const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');

const MASTER_PDF_PATH = path.join(__dirname, '../data/master_cse_syllabus.pdf');

// Exact 1-based page mapping from master_cse_syllabus.pdf
const MASTER_PAGE_MAP = {
  cover: [1],
  certification: [2],
  collegeVisionMission: [3],
  deptVisionMission: [4],
  pos: [5],
  psosAndBos: [6],
  scheme: {
    5: [7, 8],
    6: [9, 10, 11],
  },
  courses: {
    // Semester 5
    '22UCSC500': [12, 13, 14],
    '22UCSC501': [15, 16],
    '22UCSC502': [17, 18],
    '22UCSL503': [19, 20],
    '22UCSL504': [21],
    '22UCSL505': [22, 23, 24],
    '22URMK506': [25, 26],
    '22UESK507': [27, 28],
    '22USSK508': [29],
    '22UPYK509': [30],
    '22UCSE521': [31, 32],
    '22UCSE522': [33, 34],
    '22UCSE523': [35, 36],
    // Semester 6
    '22UCSC600': [37, 38],
    '22UCSC601': [39, 40],
    '22UCSC602': [41, 42],
    '22UCSL603': [43, 44],
    '22UCSL604': [45],
    '22UCSL605': [46, 47, 48, 49],
    '22USSK606': [50],
    '22UPYK607': [51, 52],
    '22UCSE620': [53, 54],
    '22UCSE621': [55, 56],
    '22UCSE630': [57, 58],
    '22UCSE631': [59],
    '22UCSE632': [60, 61],
    '22UCSO640': [62, 63],
    '22UCSO641': [64, 65, 66],
    '22UCSO642': [67, 68],
    '22UCSO643': [69, 70, 71],
  },
  evaluation: [72, 73, 74],
};

/**
 * Assemble the complete official PDF book for a semester
 * @param {number|string} semester - 5 or 6
 * @param {string[]} selectedCodes - optional array of course codes to include
 * @returns {Promise<Buffer>} - assembled PDF binary buffer
 */
async function assembleBookPdf(semester, selectedCodes = null) {
  const semNum = Number(semester) || 5;
  if (!fs.existsSync(MASTER_PDF_PATH)) {
    throw new Error('Master syllabus reference PDF not found on server.');
  }

  const masterBytes = fs.readFileSync(MASTER_PDF_PATH);
  const masterDoc = await PDFDocument.load(masterBytes);
  const outDoc = await PDFDocument.create();

  // 1. Front matter pages (1 to 6)
  const pageIndices = [0, 1, 2, 3, 4, 5];

  // 2. Scheme of Teaching and Examination for this semester
  const schemePages = MASTER_PAGE_MAP.scheme[semNum] || MASTER_PAGE_MAP.scheme[5];
  schemePages.forEach((p) => pageIndices.push(p - 1));

  // 3. Determine course pages to include
  const allCodesForSem = Object.keys(MASTER_PAGE_MAP.courses).filter((code) => {
    const m = code.match(/[A-Za-z]+(\d)\d{2}/);
    if (m) return Number(m[1]) === semNum;
    if (semNum === 5) return code.includes('5');
    if (semNum === 6) return code.includes('6');
    return false;
  });

  const codesToInclude = Array.isArray(selectedCodes) && selectedCodes.length > 0
    ? selectedCodes.filter((c) => MASTER_PAGE_MAP.courses[c])
    : allCodesForSem;

  codesToInclude.forEach((code) => {
    const coursePages = MASTER_PAGE_MAP.courses[code] || [];
    coursePages.forEach((p) => pageIndices.push(p - 1));
  });

  // Copy pages from masterDoc
  const copiedPages = await outDoc.copyPages(masterDoc, pageIndices);
  copiedPages.forEach((p) => outDoc.addPage(p));

  const outBytes = await outDoc.save();
  return Buffer.from(outBytes);
}

/**
 * Extract a single course syllabus from master PDF
 * @param {string} courseCode - e.g. '22UCSC500'
 * @returns {Promise<Buffer>} - extracted course PDF binary buffer
 */
async function extractCoursePdf(courseCode) {
  if (!fs.existsSync(MASTER_PDF_PATH)) {
    throw new Error('Master syllabus reference PDF not found on server.');
  }

  const code = String(courseCode || '').trim().toUpperCase();
  const pages = MASTER_PAGE_MAP.courses[code];
  if (!pages || pages.length === 0) {
    throw new Error(`Course code ${code} not found in master syllabus reference.`);
  }

  const masterBytes = fs.readFileSync(MASTER_PDF_PATH);
  const masterDoc = await PDFDocument.load(masterBytes);
  const outDoc = await PDFDocument.create();

  const pageIndices = pages.map((p) => p - 1);
  const copiedPages = await outDoc.copyPages(masterDoc, pageIndices);
  copiedPages.forEach((p) => outDoc.addPage(p));

  const outBytes = await outDoc.save();
  return Buffer.from(outBytes);
}

/**
 * Assemble a complete official Year-wise PDF combining both semesters of that year
 * @param {number|string} year - 1, 2, 3, or 4
 * @param {string[]} selectedCodes - optional array of course codes to include across both semesters
 * @returns {Promise<Buffer>} - assembled PDF binary buffer
 */
async function assembleYearPdf(year, selectedCodes = null) {
  const yr = Number(year) || 3;
  // Year mapping: Year 1 -> [1, 2], Year 2 -> [3, 4], Year 3 -> [5, 6], Year 4 -> [7, 8]
  const sems = yr === 1 ? [1, 2] : yr === 2 ? [3, 4] : yr === 4 ? [7, 8] : [5, 6];

  if (!fs.existsSync(MASTER_PDF_PATH)) {
    throw new Error('Master syllabus reference PDF not found on server.');
  }

  const masterBytes = fs.readFileSync(MASTER_PDF_PATH);
  const masterDoc = await PDFDocument.load(masterBytes);
  const outDoc = await PDFDocument.create();

  // 1. Front matter pages (1 to 6)
  const pageIndices = [0, 1, 2, 3, 4, 5];

  // 2. Scheme of Teaching and Examination for each semester in that year
  for (const s of sems) {
    const schemePages = MASTER_PAGE_MAP.scheme[s];
    if (schemePages) {
      schemePages.forEach((p) => pageIndices.push(p - 1));
    }
  }

  // 3. Courses for each semester in that year in order
  for (const s of sems) {
    const allCodesForSem = Object.keys(MASTER_PAGE_MAP.courses).filter((code) => {
      const m = code.match(/[A-Za-z]+(\d)\d{2}/);
      if (m) return Number(m[1]) === s;
      return code.includes(String(s));
    });

    const codesToInclude = Array.isArray(selectedCodes) && selectedCodes.length > 0
      ? selectedCodes.filter((c) => allCodesForSem.includes(c) && MASTER_PAGE_MAP.courses[c])
      : allCodesForSem;

    codesToInclude.forEach((code) => {
      const coursePages = MASTER_PAGE_MAP.courses[code] || [];
      coursePages.forEach((p) => pageIndices.push(p - 1));
    });
  }

  // 4. If Year 3 (or master syllabus), append evaluation guidelines (pages 72-74)
  if (yr === 3 && MASTER_PAGE_MAP.evaluation) {
    MASTER_PAGE_MAP.evaluation.forEach((p) => pageIndices.push(p - 1));
  }

  // Copy pages from masterDoc
  const copiedPages = await outDoc.copyPages(masterDoc, pageIndices);
  copiedPages.forEach((p) => outDoc.addPage(p));

  const outBytes = await outDoc.save();
  return Buffer.from(outBytes);
}

module.exports = {
  MASTER_PAGE_MAP,
  assembleBookPdf,
  assembleYearPdf,
  extractCoursePdf,
};
