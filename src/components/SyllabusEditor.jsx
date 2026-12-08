import React, { useState } from 'react';
import {
  Plus, Trash2, Eye, AlertCircle, Sparkles,
  FlaskConical, FolderKanban, BookOpen, Layers,
  Globe, FileText, CheckCircle2, ListOrdered
} from 'lucide-react';
import { calculatePoPsoAverages } from '../services/syllabusParser';
import {
  isScheme2026,
  SCHEME_2026_CONFIG,
  COURSE_CATEGORIES_2026,
  COURSE_CATEGORY_MAP_2026,
  calculatePoAverages2026,
  sanitizePoInput2026,
  findInvalidPoEntries2026,
  parseLtpsl2026,
} from '../constants/schemeConfigs';

const CAT_MAP = {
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

// TAB 1: dynamic authoring form (100% user-provided data)
export default function SyllabusEditor({ course, setCourse, onPreview, schemeId }) {
  const update = (patch) => setCourse((c) => ({ ...c, ...patch }));
  const is2026 = isScheme2026(schemeId || course?.schemeId || course?.scheme);
  const ltpsl2026 = is2026 ? parseLtpsl2026(course) : null;
  const [poWarning2026, setPoWarning2026] = useState('');

  // Content mode: theory, practical (Image 2), project (Images 3-6), modular (Image 7)
  const [contentMode, setContentMode] = useState(() => {
    if (
      is2026 &&
      Array.isArray(course.units) &&
      course.units.length > 0 &&
      course.category !== 'PCCL' &&
      course.category !== 'PROJ' &&
      course.category !== 'AEC'
    ) {
      return 'theory';
    }
    if (course.category === 'PCCL' || (course.practicalList && course.practicalList.length > 0)) {
      return 'practical';
    }
    if (course.category === 'PROJ' || (course.conductionList && course.conductionList.length > 0) || (course.assessmentParameters && course.assessmentParameters.length > 0)) {
      return 'project';
    }
    if (course.category === 'AEC' || (course.nonUnitContents && course.nonUnitContents.length > 0)) {
      return 'modular';
    }
    return 'theory';
  });

  // ---- COs: PO/PSO matrix is recalculated whenever the COs change ----
  const withCos = (cos) =>
    update({
      cos,
      poPsoMapping: is2026 ? calculatePoAverages2026(cos) : calculatePoPsoAverages(cos),
    });

  const handleCoChange = (index, field, value) => {
    let nextValue = value;
    if (is2026 && ['substantial', 'moderate', 'slight'].includes(field)) {
      const { cleaned, rejected } = sanitizePoInput2026(value);
      if (rejected.length > 0) {
        nextValue = cleaned;
        setPoWarning2026(
          `PO12 and PSOs (13–15) are not used in 2026 Scheme (ignored: ${rejected.join(', ')}). Only POs 1 to ${SCHEME_2026_CONFIG.poCount} are allowed.`
        );
      } else {
        setPoWarning2026('');
      }
    }
    withCos(course.cos.map((co, i) => (i === index ? { ...co, [field]: nextValue } : co)));
  };

  const addCo = () => {
    if (is2026 && (course.cos || []).length >= SCHEME_2026_CONFIG.maxCos) return;
    withCos([
      ...course.cos,
      { id: `CO-${course.cos.length + 1}`, text: '', substantial: '', moderate: '', slight: '' },
    ]);
  };

  const updateHour2026 = (field, rawVal) => {
    const val = Math.max(0, parseInt(rawVal, 10) || 0);
    const cur = ltpsl2026 || parseLtpsl2026(course);
    const next = {
      lectureHours: field === 'lectureHours' ? val : cur.l,
      tutorialHours: field === 'tutorialHours' ? val : cur.t,
      practicalHours: field === 'practicalHours' ? val : cur.p,
      selfLearningHours: field === 'selfLearningHours' ? val : cur.sl,
    };
    const total =
      next.lectureHours + next.tutorialHours + next.practicalHours + next.selfLearningHours;
    const ltpsl = `${next.lectureHours}-${next.tutorialHours}-${next.practicalHours}-${next.selfLearningHours}`;
    update({
      ...next,
      schemeId: '2026',
      totalHours: total,
      ltpsl,
      ltp: `(${ltpsl})`,
      contactHours: total,
    });
  };

  const removeCo = (index) => {
    if (course.cos.length <= 1) return;
    withCos(course.cos.filter((_, i) => i !== index).map((co, i) => ({ ...co, id: `CO-${i + 1}` })));
  };

  // ---- CLOs ----
  const handleCloChange = (index, value) =>
    update({ clos: course.clos.map((c, i) => (i === index ? value : c)) });
  const addClo = () => update({ clos: [...course.clos, ''] });
  const removeClo = (index) => {
    if (course.clos.length <= 1) return;
    update({ clos: course.clos.filter((_, i) => i !== index) });
  };

  // ---- Units ----
  const handleUnitChange = (index, field, value) =>
    update({
      units: course.units.map((u, i) =>
        i === index ? { ...u, [field]: field === 'hours' ? parseInt(value, 10) || 0 : value } : u
      ),
    });

  const addUnit = () => {
    const unitLabels = ['Unit - I', 'Unit - II', 'Unit - III', 'Unit - IV', 'Unit - V', 'Unit - VI'];
    const nextIndex = (course.units || []).length;
    const nextLabel = unitLabels[nextIndex] || `Unit - ${nextIndex + 1}`;
    update({ units: [...(course.units || []), { unit: nextLabel, title: '', content: '', hours: 8 }] });
  };

  const removeUnit = (index) => {
    if ((course.units || []).length <= 1) return;
    update({ units: course.units.filter((_, i) => i !== index) });
  };

  // ---- Practical / Laboratory Sessions (Image 2) ----
  const practicalList = course.practicalList || [];
  const handlePracticalChange = (index, value) => {
    const next = [...practicalList];
    next[index] = value;
    update({ practicalList: next });
  };
  const addPractical = () => update({ practicalList: [...practicalList, ''] });
  const removePractical = (index) => {
    if (practicalList.length <= 1) {
      update({ practicalList: [] });
      return;
    }
    update({ practicalList: practicalList.filter((_, i) => i !== index) });
  };

  // ---- Additional External Web Resources (Image 2) ----
  const webResources = course.webResources || [];
  const handleWebResourceChange = (index, value) => {
    const next = [...webResources];
    next[index] = value;
    update({ webResources: next });
  };
  const addWebResource = () => update({ webResources: [...webResources, ''] });
  const removeWebResource = (index) => {
    if (webResources.length <= 1) {
      update({ webResources: [] });
      return;
    }
    update({ webResources: webResources.filter((_, i) => i !== index) });
  };

  // ---- Project: Guidelines for Conduction (Image 3) ----
  const conductionList = course.conductionList || [];
  const handleConductionChange = (index, value) => {
    const next = [...conductionList];
    next[index] = value;
    update({ conductionList: next });
  };
  const addConduction = () => update({ conductionList: [...conductionList, ''] });
  const removeConduction = (index) => {
    if (conductionList.length <= 1) {
      update({ conductionList: [] });
      return;
    }
    update({ conductionList: conductionList.filter((_, i) => i !== index) });
  };

  // ---- Project: General Instructions to Students (Image 4) ----
  const generalInstructions = course.generalInstructions || [];
  const handleGeneralInstructionChange = (index, value) => {
    const next = [...generalInstructions];
    next[index] = value;
    update({ generalInstructions: next });
  };
  const addGeneralInstruction = () => update({ generalInstructions: [...generalInstructions, ''] });
  const removeGeneralInstruction = (index) => {
    if (generalInstructions.length <= 1) {
      update({ generalInstructions: [] });
      return;
    }
    update({ generalInstructions: generalInstructions.filter((_, i) => i !== index) });
  };

  // ---- Project: Evaluation Procedures (Images 4 & 5) ----
  const evaluationProcedures = course.evaluationProcedures || [];
  const handleEvaluationProcedureChange = (index, value) => {
    const next = [...evaluationProcedures];
    next[index] = value;
    update({ evaluationProcedures: next });
  };
  const addEvaluationProcedure = () => update({ evaluationProcedures: [...evaluationProcedures, ''] });
  const removeEvaluationProcedure = (index) => {
    if (evaluationProcedures.length <= 1) {
      update({ evaluationProcedures: [] });
      return;
    }
    update({ evaluationProcedures: evaluationProcedures.filter((_, i) => i !== index) });
  };

  // ---- Project: Marks Weightage & Assessment Parameters (Image 5) ----
  const assessmentParameters = course.assessmentParameters || [];
  const handleAssessmentParamChange = (index, field, value) => {
    const next = [...assessmentParameters];
    next[index] = { ...next[index], [field]: value };
    update({ assessmentParameters: next });
  };
  const addAssessmentParam = () => {
    const nextSl = assessmentParameters.length + 1;
    update({
      assessmentParameters: [
        ...assessmentParameters,
        { slNo: String(nextSl), parameter: '', marks: '05' }
      ]
    });
  };
  const removeAssessmentParam = (index) => {
    if (assessmentParameters.length <= 1) {
      update({ assessmentParameters: [] });
      return;
    }
    update({ assessmentParameters: assessmentParameters.filter((_, i) => i !== index) });
  };

  // ---- Project: Notes (Image 6) ----
  const projectNotes = course.projectNotes || [];
  const handleProjectNoteChange = (index, value) => {
    const next = [...projectNotes];
    next[index] = value;
    update({ projectNotes: next });
  };
  const addProjectNote = () => update({ projectNotes: [...projectNotes, ''] });
  const removeProjectNote = (index) => {
    if (projectNotes.length <= 1) {
      update({ projectNotes: [] });
      return;
    }
    update({ projectNotes: projectNotes.filter((_, i) => i !== index) });
  };

  // ---- Non-Unit / Modular Contents (Image 7) ----
  const nonUnitContents = course.nonUnitContents || [];
  const handleNonUnitChange = (index, field, value) => {
    const next = [...nonUnitContents];
    next[index] = { ...next[index], [field]: value };
    update({ nonUnitContents: next });
  };
  const addNonUnit = () =>
    update({ nonUnitContents: [...nonUnitContents, { content: '', hours: '12' }] });
  const removeNonUnit = (index) => {
    if (nonUnitContents.length <= 1) {
      update({ nonUnitContents: [] });
      return;
    }
    update({ nonUnitContents: nonUnitContents.filter((_, i) => i !== index) });
  };

  // ---- Reference books ----
  const handleRefChange = (index, value) =>
    update({ references: course.references.map((r, i) => (i === index ? value : r)) });
  const addRef = () => update({ references: [...course.references, ''] });
  const removeRef = (index) => {
    if (course.references.length <= 1) return;
    update({ references: course.references.filter((_, i) => i !== index) });
  };

  // ---- Template Autofill Handlers ----
  const loadPythonLabTemplate = () => {
    update({
      category: 'PCCL',
      categoryName: 'Professional Core Course Lab',
      suggestedPlatforms: 'Python IDLE, Jupyter notebooks',
      practicalIntro: 'Practical sessions shall include Python programs on the following:',
      practicalList: [
        'Basic syntax and semantics of Python language [Textbook-1: Chapters-1 to 8]',
        'Work with lists, tuples and dictionary to demonstrate various use cases [Textbook-1: Chapter-9]',
        'Work with files, manipulate files, file operations on CSV files and create & modify PDF files [Textbook-1: Chapter-12, Chapter-14]',
        'Explore numpy and matplotlib libraries to use arrays and visualize the data in the form of plots [Textbook-1: Chapter-17]',
        'Parse website data using parsers and interact with forms and other website components [Textbook-1: Chapter-16]',
        'Create simple GUI with EasyGUI and fully-featured GUI with Tkinter [Textbook-1: Chapter-18]',
      ],
      references: [
        'Fletcher Heisler, et. al., "A practical introduction to Python 3", 4th edition, Real Python (https://realpython.com/), 2020, ISBN: 9781775093329 (paperback), ISBN: 9781775093336 (electronic)',
        'Hans-Petter Halvorsen, "Python Programming", 2019, https://www.halvorsen.blog, ISBN:978-82-691106-4-7',
        'Fabrizo Romano, "Learning Python", 2015, Packt Publishing, ISBN 978-1-78355-171-2',
        'Igor Milovanović, et. al., "Python Data Visualization Cookbook", 2nd edition, Packt Publishing, ISBN 978-1-78439-669-5',
      ],
      webResources: [
        '"Learn Python - Free Interactive Python Tutorial," Learnpython.org, 2019. https://www.learnpython.org/',
        '"Learn Python Tutorials," www.kaggle.com. https://www.kaggle.com/learn/python/',
        '"Tutorial - Visualization with Python," www.mit.edu., https://www.mit.edu/~amidi/teaching/data-science-tools/tutorial/data-visualization-with-python/ (accessed May 06, 2024).',
      ],
    });
    setContentMode('practical');
  };

  const loadProjectTemplate = () => {
    update({
      category: 'PROJ',
      categoryName: 'Project Course',
      conductionIntro: 'A project may belong to any of the following categories:',
      conductionList: [
        '1. Learning Centric: Here the output of the project activity is enhancement of the student\'s knowledge. Here the student chooses a work with the intension to gain the knowledge.',
        '2. Application: Traditional Software Engineering project, with appreciable complexity. Scenario of demonstration had to be made clear and Completeness is important.',
        '3. Product Base: The final output is a novel one which may be the assembly of several existing subsystems. Completeness is important till the user manual.',
      ],
      generalInstructions: [
        'Students are expected to perform extensive literature survey, identify problem statements and prepare synopsis in consultation with project guide/supervisor. Students are expected to submit Synopsis- Initial approved by project guide, to the project coordinator as per the schedule notified. A copy is to be maintained with students and the guide. This registration/ Initial synopsis contains the description of the project concept created and acts as a base line for design and Implementation of the system.',
        'Notification/schedules and evaluation procedures will be sent to all students in the Google groups created in the department.',
        'Batch size is of maximum 4 students. Mixing of divisions is not permitted unless it is the sponsored/research project and request is initiated by project supervisor/guide.',
        'Students may approach the faculty members of CSE department for choosing them as project guide/supervisor.',
        'A teacher can guide/supervise maximum of 2 UG project groups. However in special case, a DUGC (Project Coordinating Team, PCT, working on the behalf of DUGC) may assign additional project groups to a given teacher.',
        'The department will financially support presentations of publication of paper only for reputed conference publications.',
        'DUGC/Project coordinating team (PCT) may be consulted for any other/ missing information.',
      ],
      evaluationProcedures: [
        'a) CIE Marks for the project is to be awarded by project guide/supervisor and SEE marks are to be awarded by examiners (appointed by DUGC) and PCT based on the overall guidelines and project classifications/rubrics by looking into Software Engineering aspects & usefulness w.r.t research/innovation/technology/industry trends through formal interactions and presentations. However, each team is expected to give a formal complete presentation of their work at the end of each phase to project coordinating team (PCT).',
        'b) PCT evaluates the work and suggest the corrections and observation. All project teams are expected to incorporate these changes in their work. These observations will be made available to Project guides and SEE examiners, which will help them to evaluate and award marks during assessment process.',
        'c) Project guides should keep track of all interactions they do with project team members on weekly basis.',
        'd) All Projects are evaluated and individual students are awarded a grade development phases like: requirements, design, implementation, testing including standards like: use of design/architectural patterns, coding standards, use of tools for design/testing, programming practices, documentation and reporting etc...In a special case, innovative or sponsored business applications with focus on recent technological trends / industry trends catering for societal needs may be considered.',
        'h) If project work contribution/ output is not at satisfactory level, then the assessment results @ appropriate lower grades. All grades/marks are awarded based on individual contributions evaluated from software engineering perspectives specified in the rubrics.',
        'i) Expected important features:\n--Report preparation using Latex\n--Online plagiarism check report is to be enclosed in the report.\n--Use of IEEE standard. Ex: reference listing and use of PPTs for presentation etc...\n--Use of software tools. Ex: for Design, version control, UI design, Testing etc...\n--Conduction of workshop/ training on technology/domain to students and - Preparation of training material/manual (.doc & .pdf).\n--Publication of paper based on outcome of the project.\n--Submission of proposal to KSCST (Govt. of Karnataka) or other agencies for funding.\n--Any other features suggested by guides/coordinators from time to time.',
      ],
      assessmentParameters: [
        { slNo: '1', parameter: 'Requirements Analysis (SRS): Abstract and Detailed', marks: '10' },
        { slNo: '2', parameter: 'Design Specification: Use of: UML diagrams, architecture diagram, ER diagram, Patterns etc...Proper cohesiveness and coupling of various components in the system design.', marks: '10' },
        { slNo: '3', parameter: 'Use of Tools and standards.', marks: '05' },
        { slNo: '4', parameter: 'Implementation: Code documentation, style, robustness, maintainability, Testability, Usability (User Experience) etc', marks: '10' },
        { slNo: '5', parameter: 'Testing: for every scenario of all use cases identified.', marks: '05' },
        { slNo: '6', parameter: 'Final Oral Presentation (viva-voce) (IEEE Standards for slides, oral presentation techniques etc...)', marks: '05' },
        { slNo: '7', parameter: 'Project Reports- Final and Intermediate if any: preparation using LATEX and plagiarism check', marks: '05' },
      ],
      projectNotes: [
        '1. Sufficiency and completeness of each parameter is to be seen while awarding marks for individual students.',
        '2. Marks for individual students in a given project team may vary based on individual learning outcomes.',
        'All project teams are expected to participate in the project exhibition arranged at department level. Project teams are expected to share their project experience to all their juniors and motivate them to take-up challenging work as their project work. During project exhibition, Top 2 projects from the batch will be awarded with a certificate of appreciation at the end of academic year.',
      ],
    });
    setContentMode('project');
  };

  const loadAptitudeTemplate = () => {
    update({
      category: 'AEC',
      categoryName: 'Ability Enhancement Course',
      nonUnitContents: [
        {
          content: 'Number System, Linear Equations + Assessment Test • HCF and LCM, Ratios & Proportions + Assessment Test • Percentage, Profit & Loss + Assessment Test • Time, Work & Distance + Assessment Test • Simple and compound Interest, Averages and Mixtures + Assessment Test • Permutations, Probability + Assessment Test • Data analysis',
          hours: '14'
        },
        {
          content: 'Cyptarithmetic • Analytical Puzzles • Classification Puzzles • Mathematical Puzzles • Human Relations • Directional tests • Coding and decoding • Series completion – Verbal and Non-verbal • Questions from recent recruitment tests.',
          hours: '12'
        }
      ],
      evaluationScheme: 'Both the internal and external resource persons shall be engaged in imparting the related knowledge and shall have only CIE as the evaluation component. There shall be one test conducted at the end for 25 marks in Aptitude testing and there shall be one presentation by the student for 25 marks or any other suitable testing components. The arrangement for CIE evaluation is to be done by the department and maintain the relevant documents.',
    });
    setContentMode('modular');
  };

  // ---- CTA Assignments ----
  const defaultCtaIntro =
    'Following are the list of assignments to be used for CTA assessment. However, course teachers, with written permission from DUGC may design higher level assignments.';
  const defaultCtaNotes =
    'Students are expected to do the work in a group of two. They are expected to maintain all their documents in GitHub repository and prepare report in the standard format suggested by the course teacher.\n\nProblem scenario/ requirements, design, coding standard/style, robustness of the code ensured through test cases/scripts, proper UI design and report preparation are the basic parameters to be used to evaluate the performance of each student.';

  const getCtaData = () => {
    let intro = course.ctaIntro;
    let list = course.ctaList;
    let notes = course.ctaNotes;

    if ((!list || list.length === 0) && course.ctaAssignments) {
      const lines = String(course.ctaAssignments).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const parsedList = [];
      const introLines = [];
      const notesLines = [];
      let state = 'intro';

      lines.forEach((l) => {
        const numMatch = l.match(/^\d+[\)\.]\s*(.+)/);
        if (numMatch) {
          state = 'list';
          parsedList.push(numMatch[1].trim());
        } else if (state === 'intro') {
          introLines.push(l);
        } else {
          notesLines.push(l);
        }
      });
      if (intro === undefined && introLines.length) intro = introLines.join(' ');
      if ((!list || list.length === 0) && parsedList.length) list = parsedList;
      if (notes === undefined && notesLines.length) notes = notesLines.join('\n\n');
    }

    return {
      intro: intro !== undefined ? intro : defaultCtaIntro,
      list: list && list.length ? list : [''],
      notes: notes !== undefined ? notes : defaultCtaNotes,
    };
  };

  const { intro: currentCtaIntro, list: currentCtaList, notes: currentCtaNotes } = getCtaData();

  const syncCta = (newIntro, newList, newNotes) => {
    const parts = [];
    if (newIntro && newIntro.trim()) parts.push(newIntro.trim());
    if (newList && newList.length) {
      const listFormatted = newList.filter((item) => item && item.trim()).map((item, i) => `${i + 1}) ${item}`).join('\n');
      if (listFormatted) parts.push(listFormatted);
    }
    if (newNotes && newNotes.trim()) parts.push(newNotes.trim());
    update({
      ctaIntro: newIntro,
      ctaList: newList,
      ctaNotes: newNotes,
      ctaAssignments: parts.join('\n\n'),
    });
  };

  const handleCtaIntroChange = (value) => syncCta(value, currentCtaList, currentCtaNotes);
  const handleCtaNotesChange = (value) => syncCta(currentCtaIntro, currentCtaList, value);
  const handleCtaItemChange = (index, value) => {
    const updated = currentCtaList.map((item, i) => (i === index ? value : item));
    syncCta(currentCtaIntro, updated, currentCtaNotes);
  };
  const addCtaItem = () => syncCta(currentCtaIntro, [...currentCtaList, ''], currentCtaNotes);
  const removeCtaItem = (index) => {
    if (currentCtaList.length <= 1) {
      syncCta(currentCtaIntro, [''], currentCtaNotes);
      return;
    }
    syncCta(currentCtaIntro, currentCtaList.filter((_, i) => i !== index), currentCtaNotes);
  };

  const totalUnitHours = (course.units || []).reduce((sum, u) => sum + (parseInt(u.hours, 10) || 0), 0);

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-8 shadow-sm no-print max-w-4xl mx-auto">
      {/* SECTION 1: COURSE METADATA */}
      <div>
        <div className="flex flex-wrap items-center justify-between mb-4 pb-2 border-b border-slate-100 gap-2">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <span>1. Course Metadata & Scheme Prescriptions</span>
          </h3>
          <span className="text-[11px] font-normal text-slate-400">Prescribed by SDMCET Scheme</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Course Code *</label>
            <input
              type="text"
              placeholder={is2026 ? 'e.g. 26UCS101 or course code' : 'e.g. 22UCSC300 or 22UCSL503'}
              value={course.code}
              onChange={(e) => update({ code: e.target.value.toUpperCase() })}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">Course Title *</label>
            <input
              type="text"
              placeholder="e.g. Data Structures and Applications"
              value={course.title}
              onChange={(e) => update({ title: e.target.value })}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Course Category</label>
            <select
              value={course.category}
              onChange={(e) => {
                const cat = e.target.value;
                update({
                  category: cat,
                  categoryName: is2026
                    ? COURSE_CATEGORY_MAP_2026[cat] || CAT_MAP[cat] || 'Departmental Course'
                    : CAT_MAP[cat] || 'Departmental Course',
                });
                if (cat === 'PCCL') setContentMode('practical');
                else if (cat === 'PROJ') setContentMode('project');
                else if (cat === 'AEC' && !is2026) setContentMode('modular');
              }}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 font-semibold"
            >
              {is2026 ? (
                COURSE_CATEGORIES_2026.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))
              ) : (
                <>
                  <option value="PCC">PCC - Professional Core Course</option>
                  <option value="PCCL">PCCL - Professional Core Course Lab</option>
                  <option value="PEC">PEC - Program Elective Course</option>
                  <option value="OEC">OEC - Open Elective Course</option>
                  <option value="PROJ">PROJ - Project Course</option>
                  <option value="HSMS">HSMS - Humanity and Management Science Course</option>
                  <option value="ASC">ASC - Applied Science Course</option>
                  <option value="ESC">ESC - Engineering Science Course</option>
                  <option value="UHV">UHV - Universal Human Values</option>
                  <option value="AEC">AEC - Ability Enhancement Course</option>
                  <option value="MC">MC - Mandatory Course (Audit)</option>
                  <option value="PLC">PLC - Program Leader Course</option>
                </>
              )}
            </select>
          </div>

          {is2026 ? (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  L-T-P-SL Hours (per Semester) &amp; Credits
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  <div>
                    <span className="block text-[9px] font-bold text-slate-500 text-center">L</span>
                    <input
                      type="number"
                      min="0"
                      aria-label="Lecture Hours (L)"
                      value={ltpsl2026.l}
                      onChange={(e) => updateHour2026('lectureHours', e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <span className="block text-[9px] font-bold text-slate-500 text-center">T</span>
                    <input
                      type="number"
                      min="0"
                      aria-label="Tutorial Hours (T)"
                      value={ltpsl2026.t}
                      onChange={(e) => updateHour2026('tutorialHours', e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <span className="block text-[9px] font-bold text-slate-500 text-center">P</span>
                    <input
                      type="number"
                      min="0"
                      aria-label="Practical Hours (P)"
                      value={ltpsl2026.p}
                      onChange={(e) => updateHour2026('practicalHours', e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <span className="block text-[9px] font-bold text-slate-500 text-center">SL</span>
                    <input
                      type="number"
                      min="0"
                      aria-label="Self Learning Hours (SL)"
                      value={ltpsl2026.sl}
                      onChange={(e) => updateHour2026('selfLearningHours', e.target.value)}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div>
                    <span className="block text-[9px] font-bold text-slate-500 text-center">Credits</span>
                    <input
                      type="number"
                      min="0"
                      aria-label="Credits"
                      placeholder="Credits"
                      value={course.credits}
                      onChange={(e) => update({ credits: Number(e.target.value) || 0 })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-center font-bold"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Total Hours (L + T + P + SL)
                </label>
                <input
                  type="number"
                  readOnly
                  aria-readonly="true"
                  value={ltpsl2026.total}
                  className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl text-xs text-center font-bold text-slate-700 cursor-not-allowed"
                />
                <span className="block text-[10px] text-slate-500 mt-0.5 text-center font-mono">
                  ({ltpsl2026.ltpsl}) • Auto-computed
                </span>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">L-T-P Scheme &amp; Credits</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="(4-0-0) or (0-0-2)"
                    value={course.ltp}
                    onChange={(e) => update({ ltp: e.target.value })}
                    className="w-1/2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-center font-bold"
                  />
                  <input
                    type="number"
                    placeholder="Credits"
                    value={course.credits}
                    onChange={(e) => update({ credits: parseInt(e.target.value, 10) || 0 })}
                    className="w-1/2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-center font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Prescribed Contact Hours *</label>
                <input
                  type="number"
                  placeholder="52 or 26"
                  value={course.contactHours}
                  onChange={(e) => update({ contactHours: parseInt(e.target.value, 10) || 0 })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-center font-bold"
                />
              </div>
            </>
          )}

          {/* Scheme Examination Details */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">CIE Marks</label>
            <input
              type="number"
              placeholder="50"
              value={course.cieMarks ?? 50}
              onChange={(e) => update({ cieMarks: parseInt(e.target.value, 10) || 0 })}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-center font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">SEE Marks</label>
            <input
              type="number"
              placeholder="50"
              value={course.seeMarks ?? 50}
              onChange={(e) => update({ seeMarks: parseInt(e.target.value, 10) || 0 })}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-center font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Exam Duration</label>
            <input
              type="text"
              placeholder="e.g. 3 Hours (or No SEE)"
              value={course.examDuration || '3 Hours'}
              onChange={(e) => update({ examDuration: e.target.value })}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-center font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Academic Year (footer)</label>
            <input
              type="text"
              placeholder={format.academicYear}
              value={course.academicYear ?? format.academicYear}
              onChange={(e) => update({ academicYear: e.target.value })}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-center font-bold"
            />
          </div>

          {format.mapping.psoOptional && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">PO / PSO Mapping</label>
              <select
                value={course.mappingMode || 'popso'}
                onChange={(e) => {
                  const mode = e.target.value;
                  const next = mappingSpec(format, { ...course, mappingMode: mode });
                  update({ mappingMode: mode, poPsoMapping: calculatePoPsoAverages(course.cos, next.total) });
                }}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              >
                <option value="popso">POs 1-12 and PSOs 13-16</option>
                <option value="po">POs 1-12 only</option>
              </select>
            </div>
          )}
        </div>

        {/* Pre-requisites & PDF Placement */}
        <div className="mt-4">
          <div className="flex flex-wrap justify-between items-center mb-1 gap-2">
            <label className="block text-xs font-bold text-slate-700">Pre-requisites</label>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 text-[11px]">Placement in PDF:</span>
              <select
                value={course.prereqPlacement || 'auto'}
                onChange={(e) => update({ prereqPlacement: e.target.value })}
                className="p-1 bg-slate-50 border border-slate-200 rounded text-[11px] font-semibold text-slate-700"
              >
                <option value="auto">Auto (BoS Standard: Page 1 for ≤5 COs, Page 2 for 6+ COs)</option>
                <option value="page1">Page 1 (Continuous under PO/PSO table)</option>
                <option value="page2">Page 2 (Top of Contents)</option>
              </select>
            </div>
          </div>
          <input
            type="text"
            placeholder="e.g. Knowledge of any programming language (or None)"
            value={course.prerequisites}
            onChange={(e) => update({ prerequisites: e.target.value })}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
          />
        </div>

        {/* Suggested Platforms (Image 2) */}
        <div className="mt-4">
          <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
            <span>Suggested Platforms (For Laboratory & Practical Courses)</span>
            <span className="text-[10px] text-orange-600 font-normal">As in official SDMCET Syllabus (Image 2)</span>
          </label>
          <input
            type="text"
            placeholder="e.g. Python IDLE, Jupyter notebooks OR Oracle 19c, MySQL Workbench"
            value={course.suggestedPlatforms || ''}
            onChange={(e) => update({ suggestedPlatforms: e.target.value })}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
          />
        </div>
      </div>

      {/* SECTION 2: COURSE LEARNING OBJECTIVES (CLOs) */}
      <div>
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
            2. Course Learning Objectives (CLOs)
          </h3>
          <button
            type="button"
            onClick={addClo}
            className="px-3 py-1 bg-orange-50 text-orange-600 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-orange-100 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add CLO
          </button>
        </div>

        <div className="mb-3">
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Introduction line (optional)</label>
          <input
            type="text"
            placeholder="This course focuses on the following learning perspectives:"
            value={course.cloIntro ?? ''}
            onChange={(e) => update({ cloIntro: e.target.value })}
            className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
          />
        </div>

        <div className="space-y-2">
          {course.clos.map((clo, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400 w-6 text-center">{idx + 1}.</span>
              <input
                type="text"
                placeholder={`Enter Course Learning Objective #${idx + 1}`}
                value={clo}
                onChange={(e) => handleCloChange(idx, e.target.value)}
                className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-orange-500"
              />
              {course.clos.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeClo(idx)}
                  className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 3: COURSE OUTCOMES (COs) & NBA/OBE MAPPING */}
      <div>
        <div className="flex justify-between items-center mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              3. Course Outcomes (COs) & NBA/OBE Mapping
            </h3>
            <p className="text-[11px] text-slate-500">
              {is2026
                ? `Enter PO (1–11) mapped numbers (up to ${SCHEME_2026_CONFIG.maxCos} COs). Average row calculates automatically. PSOs (13–15) are not used.`
                : 'Enter PO (1–12) and PSO (13–15) mapped numbers. Average row calculates automatically.'}
            </p>
          </div>
          <button
            type="button"
            onClick={addCo}
            disabled={is2026 && (course.cos || []).length >= SCHEME_2026_CONFIG.maxCos}
            className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 ${
              is2026 && (course.cos || []).length >= SCHEME_2026_CONFIG.maxCos
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-orange-50 text-orange-600 hover:bg-orange-100 cursor-pointer'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />{' '}
            {is2026 && (course.cos || []).length >= SCHEME_2026_CONFIG.maxCos ? 'Add CO (Max 5)' : 'Add CO'}
          </button>
        </div>

        {is2026 && (poWarning2026 || findInvalidPoEntries2026(course.cos).length > 0 || (course.cos || []).length > SCHEME_2026_CONFIG.maxCos) && (
          <div className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              {poWarning2026 && <div>{poWarning2026}</div>}
              {findInvalidPoEntries2026(course.cos).length > 0 && (
                <div>
                  Invalid PO numbers found ({findInvalidPoEntries2026(course.cos).join(', ')}). Only POs 1 to 11 are allowed in 2026 Scheme.
                </div>
              )}
              {(course.cos || []).length > SCHEME_2026_CONFIG.maxCos && (
                <div>
                  2026 Scheme allows at most {SCHEME_2026_CONFIG.maxCos} COs. Please remove extra CO rows before submitting.
                </div>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {course.cos.map((co, idx) => (
            <div key={idx} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-orange-600 font-mono bg-white px-2 py-0.5 rounded border border-orange-200">
                  {co.id}
                </span>
                {course.cos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeCo(idx)}
                    className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove {co.id}
                  </button>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Outcome Description (At the end of the course the student will be able to:)
                </label>
                <textarea
                  rows="2"
                  placeholder={`Enter outcome description for ${co.id}...`}
                  value={co.text}
                  onChange={(e) => handleCoChange(idx, 'text', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Substantial Level (3)</label>
                  <input
                    type="text"
                    placeholder={is2026 ? 'e.g. 1, 2, 11' : 'e.g. 1, 2, 13'}
                    value={co.substantial}
                    onChange={(e) => handleCoChange(idx, 'substantial', e.target.value)}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Moderate Level (2)</label>
                  <input
                    type="text"
                    placeholder={is2026 ? 'e.g. 5' : 'e.g. 15'}
                    value={co.moderate}
                    onChange={(e) => handleCoChange(idx, 'moderate', e.target.value)}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Slight Level (1)</label>
                  <input
                    type="text"
                    placeholder={is2026 ? 'e.g. 3, 8' : 'e.g. 3, 14'}
                    value={co.slight}
                    onChange={(e) => handleCoChange(idx, 'slight', e.target.value)}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-center"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 4: COURSE CONTENT TYPE SELECTOR (THEORY, LAB, PROJECT, MODULAR) */}
      <div className="pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between mb-3 gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              4. Syllabus Content Distribution
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Select the appropriate syllabus structure for this course (as shown in your college syllabus copies):
            </p>
          </div>

          {/* Quick template helpers */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={loadPythonLabTemplate}
              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
              title="Autofill Python Lab sample structure from Image 2"
            >
              <FlaskConical className="w-3 h-3 text-amber-600" />
              <span>Fill Lab Sample (Image 2)</span>
            </button>
            <button
              type="button"
              onClick={loadProjectTemplate}
              className="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
              title="Autofill Minor Project sample structure from Images 3-6"
            >
              <FolderKanban className="w-3 h-3 text-sky-600" />
              <span>Fill Project Sample (Images 3–6)</span>
            </button>
            <button
              type="button"
              onClick={loadAptitudeTemplate}
              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
              title="Autofill Aptitude sample structure from Image 7"
            >
              <ListOrdered className="w-3 h-3 text-purple-600" />
              <span>Fill Aptitude Sample (Image 7)</span>
            </button>
          </div>
        </div>

        {/* Content Mode Navigation Tabs */}
        <div className="flex flex-wrap p-1.5 bg-slate-100 rounded-2xl gap-1 mb-5">
          <button
            type="button"
            onClick={() => setContentMode('theory')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${contentMode === 'theory'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-orange-600" />
            <span>Theory Units (Five Units)</span>
            {(course.units || []).length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 bg-slate-200 rounded-full font-mono">
                {course.units.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setContentMode('practical')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${contentMode === 'practical'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
            <span>Practical Sessions & Lab (Image 2)</span>
            {practicalList.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 bg-amber-100 text-amber-800 rounded-full font-mono">
                {practicalList.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setContentMode('project')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${contentMode === 'project'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <FolderKanban className="w-3.5 h-3.5 text-sky-600" />
            <span>Project Guidelines & Rubrics (Images 3–6)</span>
            {assessmentParameters.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 bg-sky-100 text-sky-800 rounded-full font-mono">
                {assessmentParameters.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setContentMode('modular')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${contentMode === 'modular'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            <ListOrdered className="w-3.5 h-3.5 text-purple-600" />
            <span>Modular / Non-Unit Contents (Image 7)</span>
            {nonUnitContents.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 bg-purple-100 text-purple-800 rounded-full font-mono">
                {nonUnitContents.length}
              </span>
            )}
          </button>
        </div>

        {/* MODE A: THEORY UNITS */}
        {contentMode === 'theory' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center mb-2">
              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                <span>
                  Total Unit Hours: <strong className="text-slate-800">{totalUnitHours} Hrs</strong>
                </span>
                <span>|</span>
                {is2026 ? (
                  <span>
                    Total Hours: <strong className="text-slate-800">{ltpsl2026.total} Hrs</strong>{' '}
                    (L+T: {ltpsl2026.l + ltpsl2026.t} Hrs)
                  </span>
                ) : (
                  <>
                    <span>
                      Prescribed Contact Hours: <strong className="text-slate-800">{course.contactHours} Hrs</strong>
                    </span>
                    {totalUnitHours !== course.contactHours && (
                      <span className="text-amber-600 font-semibold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" /> (Mismatch by{' '}
                        {Math.abs(course.contactHours - totalUnitHours)} hrs)
                      </span>
                    )}
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={addUnit}
                className="px-3 py-1 bg-orange-50 text-orange-600 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-orange-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Unit
              </button>
            </div>

            {(course.units || []).map((unit, idx) => (
              <div key={idx} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <input
                    type="text"
                    value={unit.unit}
                    onChange={(e) => handleUnitChange(idx, 'unit', e.target.value)}
                    className="w-28 p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold font-mono text-center"
                  />
                  <input
                    type="text"
                    placeholder="Unit Title (e.g. Stacks & Queues)"
                    value={unit.title}
                    onChange={(e) => handleUnitChange(idx, 'title', e.target.value)}
                    className="flex-1 p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={unit.hours}
                      onChange={(e) => handleUnitChange(idx, 'hours', e.target.value)}
                      className="w-16 p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-center"
                    />
                    <span className="text-xs text-slate-500">Hrs</span>
                  </div>
                  {course.units.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeUnit(idx)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <textarea
                  rows="3"
                  placeholder="Enter detailed syllabus topics covered in this unit..."
                  value={unit.content}
                  onChange={(e) => handleUnitChange(idx, 'content', e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs leading-relaxed"
                />
              </div>
            ))}

            {/* 2026 Integrated Course Practical / Experiments Section (when P > 0) */}
            {is2026 && ltpsl2026 && ltpsl2026.p > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                      <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                      Integrated Practical / Laboratory Experiments (P = {ltpsl2026.p} Hrs)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Added below the theory units in integrated 2026 Scheme syllabi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addPractical}
                    className="px-3 py-1 bg-amber-50 text-amber-700 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-amber-100 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Experiment
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Practical Heading / Introductory Line
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. List of Laboratory Experiments:"
                    value={course.practicalIntro || ''}
                    onChange={(e) => update({ practicalIntro: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                  />
                </div>

                <div className="space-y-2">
                  {practicalList.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <span className="text-xs font-bold text-slate-400 w-6 pt-2.5 text-center">{idx + 1}.</span>
                      <textarea
                        rows="2"
                        placeholder={`Experiment ${idx + 1} description...`}
                        value={item}
                        onChange={(e) => handlePracticalChange(idx, e.target.value)}
                        className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs leading-relaxed"
                      />
                      <button
                        type="button"
                        onClick={() => removePractical(idx)}
                        className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer pt-2.5"
                        title="Remove experiment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {practicalList.length === 0 && (
                    <div className="p-3 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-xs text-slate-500 text-center">
                      No laboratory experiments added yet. Click &quot;Add Experiment&quot; if this integrated course includes lab tasks.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODE B: PRACTICAL SESSIONS & LAB (IMAGE 2) */}
        {contentMode === 'practical' && (
          <div className="space-y-5">
            {/* Introductory instructions */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Conduction of Practical Sessions (Introductory Statement)
              </label>
              <input
                type="text"
                placeholder="e.g. Practical sessions shall include Python programs on the following:"
                value={course.practicalIntro || ''}
                onChange={(e) => update({ practicalIntro: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
              />
            </div>

            {/* List of Practical Programs / Experiments */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="block text-xs font-bold text-slate-700">
                  Practical Programs / Experiments List (Numbered 1 to N, as in Image 2)
                </label>
                <button
                  type="button"
                  onClick={addPractical}
                  className="px-3 py-1 bg-amber-50 text-amber-700 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-amber-100 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Program / Experiment
                </button>
              </div>

              <div className="space-y-2">
                {practicalList.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-xs font-bold text-slate-400 w-6 pt-2.5 text-center">{idx + 1})</span>
                    <textarea
                      rows="2"
                      placeholder={`Experiment ${idx + 1} description (e.g. Basic syntax and semantics of Python language [Textbook-1: Chapters-1 to 8])`}
                      value={item}
                      onChange={(e) => handlePracticalChange(idx, e.target.value)}
                      className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs leading-relaxed"
                    />
                    <button
                      type="button"
                      onClick={() => removePractical(idx)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer pt-2.5"
                      title="Remove experiment"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {practicalList.length === 0 && (
                  <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-xs text-slate-500 text-center">
                    No practical experiments entered yet. Click "Add Program / Experiment" or use "Fill Lab Sample" above.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* MODE C: PROJECT GUIDELINES & RUBRICS (IMAGES 3, 4, 5, 6) */}
        {contentMode === 'project' && (
          <div className="space-y-6">
            {/* 1. Guidelines for Conduction (Image 3) */}
            <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-bold text-slate-800">
                  1. Guidelines for Conduction (Image 3)
                </label>
                <button
                  type="button"
                  onClick={addConduction}
                  className="px-2.5 py-0.5 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-sky-600" /> Add Guideline
                </button>
              </div>

              <input
                type="text"
                placeholder="e.g. A project may belong to any of the following categories:"
                value={course.conductionIntro || ''}
                onChange={(e) => update({ conductionIntro: e.target.value })}
                className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs"
              />

              <div className="space-y-2">
                {conductionList.map((g, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-xs font-bold text-slate-400 w-6 pt-2 text-center">{idx + 1}.</span>
                    <textarea
                      rows="2"
                      placeholder="e.g. Learning Centric: Here the output of the project activity is enhancement of student's knowledge..."
                      value={g}
                      onChange={(e) => handleConductionChange(idx, e.target.value)}
                      className="flex-1 p-2 bg-white border border-slate-200 rounded-xl text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeConduction(idx)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer pt-2"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 2. General Instructions to Students (Image 4) */}
            <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-bold text-slate-800">
                  2. General Instructions to Students (Image 4)
                </label>
                <button
                  type="button"
                  onClick={addGeneralInstruction}
                  className="px-2.5 py-0.5 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-sky-600" /> Add Instruction
                </button>
              </div>

              <div className="space-y-2">
                {generalInstructions.map((inst, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-sm font-bold text-slate-400 w-4 pt-1.5 text-center">•</span>
                    <textarea
                      rows="2"
                      placeholder="e.g. Students are expected to perform extensive literature survey..."
                      value={inst}
                      onChange={(e) => handleGeneralInstructionChange(idx, e.target.value)}
                      className="flex-1 p-2 bg-white border border-slate-200 rounded-xl text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeGeneralInstruction(idx)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer pt-2"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Evaluation Procedures (Images 4 & 5) */}
            <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-bold text-slate-800">
                  3. Evaluation Procedures & Important Features (Images 4 & 5)
                </label>
                <button
                  type="button"
                  onClick={addEvaluationProcedure}
                  className="px-2.5 py-0.5 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-sky-600" /> Add Procedure
                </button>
              </div>

              <div className="space-y-2">
                {evaluationProcedures.map((proc, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-xs font-bold text-slate-400 w-6 pt-2 text-center">#{idx + 1}</span>
                    <textarea
                      rows="3"
                      placeholder="e.g. a) CIE Marks for the project is to be awarded by project guide/supervisor..."
                      value={proc}
                      onChange={(e) => handleEvaluationProcedureChange(idx, e.target.value)}
                      className="flex-1 p-2 bg-white border border-slate-200 rounded-xl text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeEvaluationProcedure(idx)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer pt-2"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 4. Marks Weightage & Assessment Parameters Table (Image 5) */}
            <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
              <div className="flex justify-between items-center">
                <div>
                  <label className="block text-xs font-bold text-slate-800">
                    4. Marks Weightage and Various Parameters Table (Image 5)
                  </label>
                  <span className="text-[10px] text-slate-500">For both CIE and SEE Level</span>
                </div>
                <button
                  type="button"
                  onClick={addAssessmentParam}
                  className="px-2.5 py-0.5 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-sky-600" /> Add Parameter
                </button>
              </div>

              <div className="space-y-2">
                {assessmentParameters.map((param, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-white p-2 border border-slate-200 rounded-xl">
                    <input
                      type="text"
                      placeholder="Sl No"
                      value={param.slNo || String(idx + 1)}
                      onChange={(e) => handleAssessmentParamChange(idx, 'slNo', e.target.value)}
                      className="w-14 p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-center font-bold"
                    />
                    <input
                      type="text"
                      placeholder="Parameter for assessment (e.g. Requirements Analysis (SRS): Abstract and Detailed)"
                      value={param.parameter}
                      onChange={(e) => handleAssessmentParamChange(idx, 'parameter', e.target.value)}
                      className="flex-1 p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Marks"
                      value={param.marks}
                      onChange={(e) => handleAssessmentParamChange(idx, 'marks', e.target.value)}
                      className="w-16 p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-center font-bold font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => removeAssessmentParam(idx)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 5. Project Notes & Exhibition Requirements (Image 6) */}
            <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-bold text-slate-800">
                  5. Project Notes & Exhibition Requirements (Image 6)
                </label>
                <button
                  type="button"
                  onClick={addProjectNote}
                  className="px-2.5 py-0.5 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-sky-600" /> Add Note
                </button>
              </div>

              <div className="space-y-2">
                {projectNotes.map((note, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-xs font-bold text-slate-400 w-6 pt-2 text-center">#{idx + 1}</span>
                    <textarea
                      rows="2"
                      placeholder="e.g. 1. Sufficiency and completeness of each parameter is to be seen..."
                      value={note}
                      onChange={(e) => handleProjectNoteChange(idx, e.target.value)}
                      className="flex-1 p-2 bg-white border border-slate-200 rounded-xl text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeProjectNote(idx)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer pt-2"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* MODE D: MODULAR / NON-UNIT CONTENTS (IMAGE 7) */}
        {contentMode === 'modular' && (
          <div className="space-y-5">
            <div className="flex justify-between items-center mb-2">
              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Modular Syllabus Topics with Hours (Image 7)
                </label>
                <span className="text-[10px] text-slate-500">For Aptitude, Soft Skills, Audit or Non-Unit Courses</span>
              </div>
              <button
                type="button"
                onClick={addNonUnit}
                className="px-3 py-1 bg-purple-50 text-purple-700 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-purple-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Topic / Module
              </button>
            </div>

            <div className="space-y-3">
              {nonUnitContents.map((item, idx) => (
                <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-purple-700 font-mono">Module #{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        placeholder="Hours"
                        value={item.hours || ''}
                        onChange={(e) => handleNonUnitChange(idx, 'hours', e.target.value)}
                        className="w-16 p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-center"
                      />
                      <span className="text-xs text-slate-500">Hrs</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNonUnit(idx)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea
                    rows="3"
                    placeholder="e.g. Number System, Linear Equations + Assessment Test • HCF and LCM, Ratios & Proportions..."
                    value={item.content || item.text || ''}
                    onChange={(e) => handleNonUnitChange(idx, 'content', e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs leading-relaxed"
                  />
                </div>
              ))}
              {nonUnitContents.length === 0 && (
                <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-xs text-slate-500 text-center">
                  No modular topics entered yet. Click "Add Topic / Module" or "Fill Aptitude Sample" above.
                </div>
              )}
            </div>

            {/* Course Evaluation Scheme (Image 7) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Course Evaluation Component / Scheme (Image 7)
              </label>
              <textarea
                rows="3"
                placeholder="e.g. Both the internal and external resource persons shall be engaged in imparting the related knowledge and shall have only CIE as the evaluation component..."
                value={course.evaluationScheme || ''}
                onChange={(e) => update({ evaluationScheme: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs leading-relaxed"
              />
            </div>
          </div>
        )}
      </div>

      {/* SECTION 5: REFERENCE BOOKS & ADDITIONAL EXTERNAL WEB RESOURCES */}
      <div className="pt-2 border-t border-slate-100 space-y-6">
        {/* Reference Books */}
        <div>
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              5. Reference Books (IEEE Format)
            </h3>
            <button
              type="button"
              onClick={addRef}
              className="px-3 py-1 bg-orange-50 text-orange-600 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-orange-100 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Book
            </button>
          </div>

          <div className="space-y-2">
            {course.references.map((ref, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400 w-6 text-center">{idx + 1}.</span>
                <input
                  type="text"
                  placeholder="Author: 'Book Title', Edition, Publisher, Year."
                  value={ref}
                  onChange={(e) => handleRefChange(idx, e.target.value)}
                  className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
                {course.references.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRef(idx)}
                    className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Additional External Web Resources (Image 2) */}
        <div>
          <div className="flex justify-between items-center mb-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                Additional External Web Resources (Image 2)
              </h3>
              <p className="text-[11px] text-slate-500">
                Online tutorials, interactive platforms, and web documentation (e.g. Learnpython.org, Kaggle, MIT)
              </p>
            </div>
            <button
              type="button"
              onClick={addWebResource}
              className="px-3 py-1 bg-orange-50 text-orange-600 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-orange-100 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Web Link
            </button>
          </div>

          <div className="space-y-2">
            {webResources.map((res, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400 w-6 text-center">{idx + 1})</span>
                <input
                  type="text"
                  placeholder="e.g. 'Learn Python - Free Interactive Python Tutorial,' Learnpython.org, 2019. https://www.learnpython.org/"
                  value={res}
                  onChange={(e) => handleWebResourceChange(idx, e.target.value)}
                  className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
                <button
                  type="button"
                  onClick={() => removeWebResource(idx)}
                  className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            {webResources.length === 0 && (
              <div className="text-slate-400 italic text-xs">
                No external web resources added. Click "Add Web Link" to include web resources.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 6: SUGGESTED ASSIGNMENTS FOR CTA ASSESSMENT */}
      <div className="pt-2 border-t border-slate-100">
        <div className="flex justify-between items-center mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              6. Suggested Assignments for CTA Assessment
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Appears directly after Reference Books in the official formatted syllabus (Image 4 format).
            </p>
          </div>
          <button
            type="button"
            onClick={addCtaItem}
            className="px-3 py-1 bg-orange-50 text-orange-600 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-orange-100 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Assignment
          </button>
        </div>

        {/* Preamble / Intro text */}
        <div className="mb-3">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Introductory Instruction / Preamble
          </label>
          <input
            type="text"
            placeholder="Following are the list of assignments to be used for CTA assessment..."
            value={currentCtaIntro}
            onChange={(e) => handleCtaIntroChange(e.target.value)}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
          />
        </div>

        {/* Numbered Assignments List */}
        <div className="space-y-2 mb-3">
          <label className="block text-[11px] font-bold text-slate-600">
            Suggested Assignment Topics (Numbered 1 to N, use **keyword** for bold)
          </label>
          {currentCtaList.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400 w-6 text-center">{idx + 1})</span>
              <input
                type="text"
                placeholder={`Assignment ${idx + 1} description (e.g. Use of **Software tool** to explore UML design models.)`}
                value={item}
                onChange={(e) => handleCtaItemChange(idx, e.target.value)}
                className="flex-1 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
              {currentCtaList.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeCtaItem(idx)}
                  className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                  title="Remove assignment"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Guidelines / Evaluation Notes */}
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Student Guidelines & Evaluation Notes (Closing Paragraphs)
          </label>
          <textarea
            rows="3"
            placeholder="Students are expected to do the work in a group of two... Problem scenario/ requirements, design..."
            value={currentCtaNotes}
            onChange={(e) => handleCtaNotesChange(e.target.value)}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs leading-relaxed"
          />
        </div>
      </div>

      {/* Navigation Action */}
      <div className="pt-4 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          onClick={onPreview}
          className="px-6 py-3 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-orange-500/20 cursor-pointer transition-all"
        >
          <Eye className="w-4 h-4" />
          <span>View SDMCET Formatted Syllabus &rarr;</span>
        </button>
      </div>
    </div>
  );
}
