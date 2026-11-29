import React from 'react';
import SyllabusDocument from './SyllabusDocument';
import { Printer, Download } from 'lucide-react';
import { API_URL } from '../api';

// Roman numerals for semesters & years
const ROMAN_SEMS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

// Helper to determine Year in Roman (I, II, III, IV)
function getYearRoman(sem) {
  const n = Number(sem) || 1;
  if (n <= 2) return 'I';
  if (n <= 4) return 'II';
  if (n <= 6) return 'III';
  return 'IV';
}

// Compute footer text matching official SDMCET syllabus: e.g. "III Year B. E. (CSE): 2026-27"
function computeFooterText(book, myDept) {
  const sem = book?.semester || 5;
  const yearRoman = getYearRoman(sem);
  const category = book?.category || 'ug';
  const degree = category === 'pg' ? 'M. Tech.' : 'B. E.';
  const deptCode = myDept?.code || book?.department?.toUpperCase() || 'CSE';

  let ay = '2026-27';
  if (book?.schemeId && /20\d{2}/.test(book.schemeId)) {
    const yr = parseInt(book.schemeId.match(/20\d{2}/)[0], 10);
    ay = `${yr}-${String(yr + 1).slice(2)}`;
  } else if (book?.academicYear && /20\d{2}/.test(book.academicYear)) {
    const yr = parseInt(book.academicYear.match(/20\d{2}/)[0], 10);
    ay = `${yr}-${String(yr + 1).slice(2)}`;
  }
  return `${yearRoman} Year ${degree} (${deptCode}): ${ay}`;
}

// Helper to calculate pages per course
function getCoursePageCount(course) {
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

export default function MergedSyllabusBook({
  book,
  myDept,
  preContent = {},
  selectedYear,
}) {
  if (!book) return null;

  // Render all courses sorted by course code as the single source of truth from database
  const courses = (book.mergedSyllabusData || [])
    .slice()
    .sort((a, b) => (a.code || a.courseCode || '').localeCompare(b.code || b.courseCode || ''));

  const footerText = computeFooterText(book, myDept);
  const semNum = book.semester || 5;
  const currentYear = selectedYear || Math.ceil(semNum / 2) || 3;
  const semRoman = ROMAN_SEMS[semNum] || String(semNum);
  const degree = (book.category === 'pg' ? 'M. Tech.' : 'B. E.');
  const programType = book.category === 'pg' ? 'PG' : 'UG';
  const deptName = myDept?.name || book.departmentName || 'Computer Science & Engineering';
  const isCse = (book?.department || '').toLowerCase() === 'cse' || (myDept?.code || '').toLowerCase() === 'cse';

  // Compute sequential start page for every course (front matter = 7 pages, courses start at Page 8)
  const courseStartPages = [];
  let nextStart = 8;
  courses.forEach((c) => {
    courseStartPages.push(nextStart);
    nextStart += getCoursePageCount(c);
  });

  // Top header capsule component
  const renderBookHeader = () => (
    <div className="relative flex items-center justify-center my-2 mb-4 print:my-0 print:mb-2 shrink-0">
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
        className="bg-white px-6 py-0.5 border border-black rounded-full font-bold shrink-0 text-black leading-tight flex items-center justify-center"
        style={{ fontSize: '0.82em', fontFamily: '"Century Gothic", Arial, sans-serif' }}
      >
        {footerText}
      </div>
      <div className="flex-1 border-t-[3px] border-double border-black" />
      <div
        className="pl-4 font-normal shrink-0 text-black leading-tight"
        style={{ fontSize: '0.85em', fontFamily: 'Arial, sans-serif' }}
      >
        {pgNum}
      </div>
    </div>
  );

  // Calculate totals for Scheme table
  const totalCredits = courses.reduce(
    (sum, c) => sum + (Number(c.credits) || (c.courseCredits !== undefined ? Number(c.courseCredits) : 3)),
    0
  );
  const totalMarks = courses.length * 100;

  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  const authParam = token ? `&token=${encodeURIComponent(token)}` : '';

  const handleDownloadPdf = async (e, url, filename) => {
    if (e && e.preventDefault) e.preventDefault();
    try {
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || `Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
    } catch (err) {
      alert(err.message || 'Failed to download PDF.');
    }
  };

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
    <div className="space-y-8 print:space-y-0">
      {/* Action Bar (hidden on print) */}
      <div className="no-print bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <span>Official Merged Syllabus Book</span>
            <span className="text-xs px-2.5 py-0.5 bg-orange-100 text-orange-700 font-bold rounded-md">
              Semester {semNum} • {courses.length} Courses
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete formatted Board of Studies (BoS) curriculum matching official SDMCET book layout with continuous page numbering.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Primary High-Fidelity Print & Save PDF (Single Source of Truth) */}
          <button
            type="button"
            onClick={handlePrintBook}
            title="Export official SDMCET A4 PDF directly from the database formatted preview."
            className="px-5 py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-2 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4 text-white" />
            <span>Print / Save Book as PDF</span>
          </button>

          {/* Archived Master PDF Slice options shown ONLY for CSE where file exists */}
          {isCse && (
            <>
              <a
                href={`${API_URL}/syllabus/export-year-pdf?year=${currentYear}&department=cse&courseCodes=${courses.map((c) => c.code || c.courseCode).filter(Boolean).join(',')}${authParam}`}
                onClick={(e) =>
                  handleDownloadPdf(
                    e,
                    `${API_URL}/syllabus/export-year-pdf?year=${currentYear}&department=cse&courseCodes=${courses.map((c) => c.code || c.courseCode).filter(Boolean).join(',')}${authParam}`,
                    `SDMCET_CSE_Year_${currentYear}_Official_Syllabus.pdf`
                  )
                }
                download={`SDMCET_CSE_Year_${currentYear}_Official_Syllabus.pdf`}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer"
                title="Download archived static CSE AY 2026-27 master scan"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>CSE Year {currentYear} Master PDF</span>
              </a>

              <a
                href={`${API_URL}/syllabus/export-book-pdf?semester=${semNum}&department=cse&courseCodes=${courses.map((c) => c.code || c.courseCode).filter(Boolean).join(',')}${authParam}`}
                onClick={(e) =>
                  handleDownloadPdf(
                    e,
                    `${API_URL}/syllabus/export-book-pdf?semester=${semNum}&department=cse&courseCodes=${courses.map((c) => c.code || c.courseCode).filter(Boolean).join(',')}${authParam}`,
                    `SDMCET_CSE_Semester_${semNum}_Official_Syllabus.pdf`
                  )
                }
                download={`SDMCET_CSE_Semester_${semNum}_Official_Syllabus.pdf`}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer"
                title="Download archived static CSE AY 2026-27 master scan"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>CSE Sem {semNum} Master PDF</span>
              </a>
            </>
          )}
        </div>
      </div>

      {/* =========================================================================
          PAGE 1: Official SDMCET Title / Cover Page (exact reference PDF Page 1)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 1 — Official Department Cover Page
      </div>
      <div className="sdmcet-page bg-white sdmcet-doc-font text-black max-w-4xl mx-auto p-8 sm:p-12 border border-slate-300 shadow-xl rounded-sm">
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 flex flex-col justify-between items-center text-center py-6">
          {/* Top Title Group */}
          <div className="space-y-2 mt-4">
            <div className="text-lg font-bold tracking-wide">
              Academic Program - {programType}
            </div>
            <div className="text-base font-bold text-slate-800">
              Syllabus 2026-27
            </div>
            <div className="text-xl font-black text-slate-900 uppercase tracking-tight pt-1">
              {semRoman} Semester {degree}
            </div>
            <div className="text-lg font-extrabold text-orange-600 pt-1">
              Department of {deptName}
            </div>
          </div>

          {/* Emblem Logo */}
          <div className="my-8">
            <img
              src="/sdmcet-logo.png"
              alt="SDMCET Emblem"
              className="w-32 h-32 mx-auto object-contain drop-shadow-sm"
            />
          </div>

          {/* College Information & Footer Maroon Contact Box */}
          <div className="space-y-4 max-w-2xl">
            <h2 className="text-base font-black text-slate-900 uppercase tracking-wide leading-snug">
              Shri Dharmasthala Manjunatheshwara College of Engineering & Technology, Dharwad – 580 002
            </h2>
            <p className="text-xs font-bold text-slate-700 tracking-wide">
              (An Autonomous Institution approved by AICTE & Affiliated to VTU, Belagavi)
            </p>

            {/* Address Box */}
            <div className="mt-6 border-2 border-slate-800 px-6 py-2.5 rounded-lg text-xs font-semibold text-slate-800 space-x-4 inline-block">
              <span>Ph: 0836-2447465</span>
              <span>•</span>
              <span>Fax: 0836-2464638</span>
              <span>•</span>
              <span>Web: www.sdmcet.ac.in</span>
            </div>
          </div>
        </div>
        {renderBookFooter(1)}
      </div>

      {/* =========================================================================
          PAGE 2: Board of Studies & Academic Council Approval Certificate (Page 2)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 2 — BoS & Academic Council Approval Certificate
      </div>
      <div className="sdmcet-page bg-white sdmcet-doc-font text-black max-w-4xl mx-auto p-8 sm:p-12 border border-slate-300 shadow-xl rounded-sm">
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 flex flex-col justify-between py-6">
          <div className="space-y-6">
            <div className="text-center">
              <h3 className="text-base font-bold text-slate-900">
                SDM College of Engineering & Technology, Dharwad
              </h3>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider mt-1">
                Department of {deptName}
              </p>
            </div>

            <div className="pt-12 px-6 sm:px-12">
              <p className="text-justify text-sm sm:text-base leading-loose text-slate-900">
                It is certified that the scheme and syllabus for{' '}
                <strong className="font-bold">{semRoman} Semester</strong> of{' '}
                <strong className="font-bold">{programType}</strong> program in{' '}
                <strong className="font-bold">{deptName}</strong> is recommended by the Board of Studies of{' '}
                <strong className="font-bold">{deptName}</strong> Department and approved by the Academic Council, SDM College of Engineering & Technology, Dharwad. This scheme and syllabus will be in force from the academic year <strong className="font-bold">2026-27</strong> till further revision.
              </p>
            </div>
          </div>

          {/* Signatures */}
          <div className="flex justify-between items-end px-8 sm:px-16 pb-12 pt-24 font-bold text-sm text-slate-900">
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
      <div className="sdmcet-page bg-white sdmcet-doc-font text-black max-w-4xl mx-auto p-8 sm:p-12 border border-slate-300 shadow-xl rounded-sm">
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 text-xs sm:text-sm space-y-4 py-2 leading-relaxed">
          <div className="font-bold text-sm text-slate-900 mb-1">
            Department of {deptName}
          </div>

          <div>
            <h4 className="font-bold text-sm text-slate-900 mb-1 underline">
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
      <div className="sdmcet-page bg-white sdmcet-doc-font text-black max-w-4xl mx-auto p-8 sm:p-12 border border-slate-300 shadow-xl rounded-sm">
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 text-xs sm:text-sm space-y-4 py-2 leading-relaxed">
          <div className="font-bold text-sm text-slate-900 uppercase">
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

      {/* =========================================================================
          PAGE 5: Programme Outcomes (POs 1 to 10) (Page 5)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 5 — Programme Outcomes (POs 1 to 10)
      </div>
      <div className="sdmcet-page bg-white sdmcet-doc-font text-black max-w-4xl mx-auto p-8 sm:p-12 border border-slate-300 shadow-xl rounded-sm">
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 text-xs sm:text-[13px] space-y-2 py-1 leading-normal">
          <div className="font-bold text-sm text-slate-900 mb-1">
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
      <div className="sdmcet-page bg-white sdmcet-doc-font text-black max-w-4xl mx-auto p-8 sm:p-12 border border-slate-300 shadow-xl rounded-sm">
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 text-xs sm:text-[13px] space-y-3 py-1 leading-normal">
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

      {/* =========================================================================
          PAGE 7: Scheme of Teaching and Examinations Table (Page 7)
          ========================================================================= */}
      <div className="no-print text-xs text-slate-400 font-bold uppercase tracking-wider mb-2">
        Page 7 — Scheme of Teaching and Examinations
      </div>
      <div className={`sdmcet-page bg-white sdmcet-doc-font text-black max-w-4xl mx-auto p-6 sm:p-10 border border-slate-300 shadow-xl rounded-sm ${courses.length === 0 ? 'sdmcet-page-last' : ''}`}>
        {renderBookHeader()}
        <div className="sdmcet-page-body flex-1 flex flex-col justify-between py-1 text-xs">
          <div>
            <div className="text-center space-y-0.5 mb-3">
              <div className="font-bold text-xs uppercase tracking-wide">
                SDM COLLEGE OF ENGINEERING AND TECHNOLOGY, DHARWAD
              </div>
              <div className="font-semibold text-xs">
                Department of {deptName}
              </div>
              <div className="font-bold text-sm text-slate-900">
                {semRoman} Semester
              </div>
              <div className="text-[11px] font-semibold text-slate-700">
                Scheme of Teaching and Examinations 2026 – 27
              </div>
            </div>

            {/* Teaching Scheme Table */}
            <div className="overflow-x-auto mb-3">
              <table className="w-full border-collapse border border-black text-[10px] leading-tight text-center">
                <thead className="bg-slate-100 font-bold text-black">
                  <tr>
                    <th rowSpan="2" className="border border-black p-1 w-6">Sl No</th>
                    <th rowSpan="2" className="border border-black p-1 w-12">Course</th>
                    <th rowSpan="2" className="border border-black p-1 w-18 font-mono">Course Code</th>
                    <th rowSpan="2" className="border border-black p-1 text-left">Course Title</th>
                    <th rowSpan="2" className="border border-black p-1 w-12">Teaching Dept</th>
                    <th colSpan="3" className="border border-black p-0.5">Teaching Hrs/Week</th>
                    <th colSpan="4" className="border border-black p-0.5">Examination</th>
                    <th rowSpan="2" className="border border-black p-1 w-8">Credits</th>
                  </tr>
                  <tr>
                    <th className="border border-black p-0.5 w-5">L</th>
                    <th className="border border-black p-0.5 w-5">T</th>
                    <th className="border border-black p-0.5 w-5">P</th>
                    <th className="border border-black p-0.5 w-12">Duration in Hrs</th>
                    <th className="border border-black p-0.5 w-8">CIE Marks</th>
                    <th className="border border-black p-0.5 w-8">SEE Marks</th>
                    <th className="border border-black p-0.5 w-8">Total Marks</th>
                  </tr>
                </thead>
                <tbody>
                  {courses.length === 0 ? (
                    <tr>
                      <td colSpan="13" className="border border-black p-4 text-center text-slate-500 italic">
                        No approved courses compiled for this semester scheme yet.
                      </td>
                    </tr>
                  ) : (
                    courses.map((course, idx) => {
                      const ltp = parseLtp(course.ltp);
                      const cType = getCourseTypeCategory(course);
                      const cred = course.credits !== undefined ? course.credits : (course.courseCredits || 3);
                      const isLab = cType === 'PCCL' || cType === 'PROJ';
                      const duration = isLab ? '-' : '03';
                      const cie = 50;
                      const see = isLab ? 50 : 100;
                      const tot = isLab ? 100 : 100;

                      return (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="border border-black p-1 font-bold">{idx + 1}</td>
                          <td className="border border-black p-1 font-bold">{cType}</td>
                          <td className="border border-black p-1 font-mono font-bold">{course.code || course.courseCode}</td>
                          <td className="border border-black p-1 text-left font-semibold">{course.title || course.courseTitle}</td>
                          <td className="border border-black p-1 font-bold">{myDept?.code || 'CSE'}</td>
                          <td className="border border-black p-1">{ltp.l}</td>
                          <td className="border border-black p-1">{ltp.t}</td>
                          <td className="border border-black p-1">{ltp.p}</td>
                          <td className="border border-black p-1">{duration}</td>
                          <td className="border border-black p-1">{cie}</td>
                          <td className="border border-black p-1">{see}</td>
                          <td className="border border-black p-1">{tot}</td>
                          <td className="border border-black p-1 font-bold">{cred}</td>
                        </tr>
                      );
                    })
                  )}
                  {/* Totals Row */}
                  <tr className="bg-slate-100 font-bold border-t-2 border-black">
                    <td colSpan="11" className="border border-black p-1 text-right pr-3 uppercase">
                      Total
                    </td>
                    <td className="border border-black p-1">{totalMarks}</td>
                    <td className="border border-black p-1 font-black">{totalCredits}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Scheme Notes & Abbreviations */}
          <div className="border-t border-slate-300 pt-2 text-[9.5px] leading-snug text-justify text-slate-800 space-y-1">
            <p>
              <strong className="font-bold">HSMS:</strong> Humanity and management Science course, <strong className="font-bold">PCC:</strong> Professional Core Course, <strong className="font-bold">PCCL:</strong> Professional Core Course laboratory, <strong className="font-bold">AEC:</strong> Ability Enhancement course, <strong className="font-bold">MC:</strong> Mandatory Course, <strong className="font-bold">L:</strong> Lecture, <strong className="font-bold">T:</strong> Tutorial, <strong className="font-bold">P:</strong> Practical, <strong className="font-bold">CIE:</strong> Continuous Internal Evaluation, <strong className="font-bold">SEE:</strong> Semester End Evaluation. <strong className="font-bold">PEC:</strong> Program elective course, <strong className="font-bold">PROJ:</strong> Project. <strong className="font-bold">TD:</strong> Teaching department.
            </p>
            <p>
              <strong className="font-bold">Professional Elective Courses (PEC):</strong> A professional elective course is intended to enhance the depth and breadth of educational experience in the curriculum. Multidisciplinary courses are added to supplement latest trends and technologies in engineering.
            </p>
            <p>
              <strong className="font-bold">Evaluation Norms:</strong> Continuous Internal Evaluation (CIE) and Semester End Examination (SEE) are conducted adhering to autonomous regulations of SDMCET Dharwad approved by VTU, Belagavi.
            </p>
          </div>
        </div>
        {renderBookFooter(7)}
      </div>

      {/* =========================================================================
          PAGES 8 ONWARDS: Full Official Syllabus Copy for Every Compiled Subject
          ========================================================================= */}
      <div className="space-y-8 print:space-y-0">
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
                footerLeft={footerText}
                pageNumber={startPg}
                editable={false}
                isLastCourse={isLast}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
