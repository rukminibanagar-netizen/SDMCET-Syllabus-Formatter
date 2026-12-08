const express = require('express');
const mongoose = require('mongoose');
const SyllabusSubmission = require('../models/SyllabusSubmission');
const DepartmentBook = require('../models/DepartmentBook');
const CourseAssignment = require('../models/CourseAssignment');
const User = require('../models/User');
const { requireAuth, requireHOD, requireAdmin } = require('../middleware/auth');
const {
  ALL_DEPARTMENTS,
  SCIENCE_HUMANITIES_IDS,
  escapeRegex,
  getCanonicalDeptId,
  doDepartmentsMatch,
  isScienceHumanitiesDept,
} = require('../utils/deptHelper');
const {
  computePriorElectiveOffsets,
  matchesBookOrSubScheme,
  resolveCourseSemNumber,
} = require('../utils/electiveHelper');

const router = express.Router();

function getDeptMetaById(rawDept) {
  const canonical = getCanonicalDeptId(rawDept);
  if (!canonical) return null;
  return ALL_DEPARTMENTS.find((d) => d.id === canonical) || null;
}

function isScheme2026Id(schemeId) {
  return String(schemeId || '').trim().toLowerCase() === '2026';
}

function normalizeSyllabus2026(rawData) {
  if (!rawData || typeof rawData !== 'object') return rawData;
  const hasAnyHours =
    rawData.lectureHours !== undefined ||
    rawData.tutorialHours !== undefined ||
    rawData.practicalHours !== undefined ||
    rawData.selfLearningHours !== undefined ||
    rawData.ltpsl !== undefined;
  let l = rawData.lectureHours;
  let t = rawData.tutorialHours;
  let p = rawData.practicalHours;
  let sl = rawData.selfLearningHours;

  if (
    l === undefined &&
    t === undefined &&
    p === undefined &&
    sl === undefined &&
    typeof rawData.ltpsl === 'string'
  ) {
    const parts = rawData.ltpsl
      .replace(/[()]/g, '')
      .split(/[-–:]/)
      .map((v) => Math.max(0, Number(v) || 0));
    [l, t, p, sl] = [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts[3] || 0];
  }

  const next = { ...rawData, schemeId: '2026' };
  if (hasAnyHours) {
    const lNum = Math.max(0, Number(l) || 0);
    const tNum = Math.max(0, Number(t) || 0);
    const pNum = Math.max(0, Number(p) || 0);
    const slNum = Math.max(0, Number(sl) || 0);
    const total = lNum + tNum + pNum + slNum;
    next.lectureHours = lNum;
    next.tutorialHours = tNum;
    next.practicalHours = pNum;
    next.selfLearningHours = slNum;
    next.totalHours = total;
    next.ltpsl = `${lNum}-${tNum}-${pNum}-${slNum}`;
    next.ltp = `(${next.ltpsl})`;
    next.contactHours = total;
  }
  return next;
}

function validateSyllabus2026Submission(syllabusData) {
  if (!syllabusData || typeof syllabusData !== 'object') {
    return 'Syllabus data is required.';
  }
  const cos = Array.isArray(syllabusData.cos) ? syllabusData.cos : [];
  if (cos.length > 5) {
    return `In 2026 Scheme, a course can have at most 5 Course Outcomes (found ${cos.length}).`;
  }
  const invalidPos = new Set();
  for (const co of cos) {
    if (!co || typeof co !== 'object') continue;
    for (const field of ['substantial', 'moderate', 'slight']) {
      const raw = String(co[field] ?? '').trim();
      if (!raw || raw === '-' || raw.toLowerCase() === 'none') continue;
      const tokens = raw.split(/[,;\s]+/).filter(Boolean);
      for (const tok of tokens) {
        const cleaned = tok.replace(/^(?:PSO|PO)/i, '');
        const num = Number(cleaned);
        if (!Number.isInteger(num) || num < 1 || num > 11) {
          invalidPos.add(tok);
        }
      }
    }
  }
  if (invalidPos.size > 0) {
    return `In 2026 Scheme, only PO1 to PO11 are supported (invalid mapping: ${[...invalidPos].join(', ')}). PSOs (13-15) and PO12 are not allowed.`;
  }
  return null;
}

function buildDepartmentFilter(rawDept) {
  const input = String(rawDept || '').trim();
  if (!input) return null;
  const meta = getDeptMetaById(input);
  const tokens = Array.from(
    new Set([input, meta?.id, meta?.code, meta?.name].filter(Boolean))
  );
  return {
    $or: tokens.flatMap((t) => {
      const rx = new RegExp(`^${escapeRegex(t)}$`, 'i');
      return [{ department: rx }, { departmentName: rx }];
    }),
  };
}

function resolveCanonicalDepartment(rawDept, category = 'ug') {
  const input = String(rawDept || '').trim();
  if (!input) return { id: '', name: '' };

  const catList = ALL_DEPARTMENTS.filter((d) =>
    category === 'pg' ? d.id.startsWith('pg-') : !d.id.startsWith('pg-')
  );

  const matchInCat = catList.find(
    (d) =>
      doDepartmentsMatch(d.id, input) ||
      doDepartmentsMatch(d.name, input) ||
      doDepartmentsMatch(d.code, input)
  );
  if (matchInCat) return { id: matchInCat.id, name: matchInCat.name };

  const matchAny = ALL_DEPARTMENTS.find(
    (d) =>
      doDepartmentsMatch(d.id, input) ||
      doDepartmentsMatch(d.name, input) ||
      doDepartmentsMatch(d.code, input)
  );
  if (matchAny) return { id: matchAny.id, name: matchAny.name };

  return { id: input.toLowerCase(), name: input };
}

function resolveTargetBranch(rawBranch) {
  const input = String(rawBranch || '').trim();
  if (!input) return { id: '', name: '' };
  const match = ALL_DEPARTMENTS.find(
    (d) =>
      doDepartmentsMatch(d.id, input) ||
      doDepartmentsMatch(d.name, input) ||
      doDepartmentsMatch(d.code, input)
  );
  if (!match) return null;
  return { id: match.id, name: match.name };
}

function findMatchingSubmissionForAssignment(assignment, submissions) {
  if (assignment._id) {
    const byAssignId = submissions.find(
      (sub) => sub.assignmentId && String(sub.assignmentId) === String(assignment._id)
    );
    if (byAssignId) return byAssignId;
  }

  const targetCode = String(assignment.courseCode || '').trim().toUpperCase();
  const targetSem = Number(assignment.semester);
  const targetFacultyId = String(assignment.facultyId);
  const targetSchemeId = String(assignment.schemeId || '');
  const targetBranchId = getCanonicalDeptId(assignment.targetBranch || '');

  const matches = submissions.filter((sub) => {
    if (Number(sub.semester) !== targetSem) return false;
    if (String(sub.courseCode || '').trim().toUpperCase() !== targetCode) return false;
    if (String(sub.facultyId?._id || sub.facultyId) !== targetFacultyId) return false;
    const subScheme = String(sub.schemeId || '');
    if (subScheme && targetSchemeId && subScheme !== targetSchemeId) return false;
    const subBranchId = getCanonicalDeptId(sub.targetBranch || '');
    if (targetBranchId !== subBranchId) return false;
    return (
      doDepartmentsMatch(sub.department, assignment.department) ||
      doDepartmentsMatch(sub.departmentName, assignment.department) ||
      (assignment.departmentName && doDepartmentsMatch(sub.department, assignment.departmentName))
    );
  });

  if (matches.length === 0) return null;
  return matches.find((m) => String(m.schemeId || '') === targetSchemeId) || matches[0];
}

// -------------------------------------------------------------
// FACULTY ENDPOINTS
// -------------------------------------------------------------

// POST /api/syllabus/save - Save or update draft or submit to HOD
router.post('/save', requireAuth, async (req, res) => {
  try {
    const {
      courseId,
      submissionId,
      assignmentId,
      category = 'ug',
      department,
      departmentName,
      targetBranch = '',
      targetBranchName = '',
      scheme,
      schemeId,
      year = 1,
      semester,
      courseCode,
      courseTitle,
      syllabusData,
      submitToHOD = false,
    } = req.body;

    if (!department || !semester || !courseCode || !syllabusData) {
      return res.status(400).json({ message: 'Department, semester, course code, and syllabus data are required.' });
    }

    const resolvedReqBranch = resolveTargetBranch(targetBranch);
    const reqTargetBranchId = resolvedReqBranch ? resolvedReqBranch.id : '';

    const trimmedCode = String(courseCode).trim();
    const idToUpdate = courseId || submissionId;
    let submission = null;

    if (idToUpdate && idToUpdate !== 'new') {
      submission = await SyllabusSubmission.findById(idToUpdate);
      if (submission) {
        // Enforce ownership: only the respective faculty or admin can edit
        const isOwner =
          submission.facultyId &&
          (submission.facultyId.toString() === req.user._id.toString() ||
            submission.facultyEmail === req.user.email);
        const isAdmin = req.user.role === 'admin';

        if (!isOwner && !isAdmin) {
          return res.status(403).json({
            message: 'Only the respective authoring faculty of this course can edit and save changes.',
          });
        }
      }
    }

    // If not found by ID, check if an existing submission exists for this faculty, assignment / branch, department, semester, course
    if (!submission) {
      const upperCode = trimmedCode.toUpperCase();
      const candidateSubs = await SyllabusSubmission.find({
        facultyId: req.user._id,
        semester: Number(semester),
      });
      if (assignmentId && mongoose.Types.ObjectId.isValid(assignmentId)) {
        submission =
          candidateSubs.find(
            (s) => s.assignmentId && String(s.assignmentId) === String(assignmentId)
          ) || null;
      }
      if (!submission) {
        submission =
          candidateSubs.find(
            (s) =>
              String(s.courseCode || '').trim().toUpperCase() === upperCode &&
              (!schemeId || !s.schemeId || String(s.schemeId) === String(schemeId)) &&
              getCanonicalDeptId(s.targetBranch || '') === reqTargetBranchId &&
              (doDepartmentsMatch(s.department, department) ||
                doDepartmentsMatch(s.departmentName, department))
          ) || null;
      }
    }

    if (submission && submission.status === 'approved_by_hod' && req.user.role === 'faculty') {
      return res.status(403).json({
        message: 'Approved syllabi are locked and cannot be edited unless the HOD sends them back for revision.',
      });
    }

    let matchedAssignment = null;
    if (req.user.role === 'faculty') {
      const assignLookupId =
        (assignmentId && mongoose.Types.ObjectId.isValid(assignmentId) && assignmentId) ||
        submission?.assignmentId;
      if (assignLookupId) {
        const directAssign = await CourseAssignment.findById(assignLookupId);
        if (directAssign && String(directAssign.facultyId) === String(req.user._id)) {
          matchedAssignment = directAssign;
        }
      }

      if (!matchedAssignment) {
        const lookupCode = String(submission ? submission.courseCode : trimmedCode)
          .trim()
          .toUpperCase();
        const candidateAssignments = await CourseAssignment.find({
          facultyId: req.user._id,
          category,
          semester: Number(semester),
          courseCode: lookupCode,
        });
        const deptMatched = candidateAssignments.filter(
          (a) =>
            doDepartmentsMatch(a.department, department) ||
            doDepartmentsMatch(a.departmentName, department) ||
            (departmentName && doDepartmentsMatch(a.department, departmentName)) ||
            (submission &&
              (doDepartmentsMatch(a.department, submission.department) ||
                doDepartmentsMatch(a.departmentName, submission.department)))
        );
        const branchMatched = deptMatched.filter((a) => {
          const targetId = getCanonicalDeptId(a.targetBranch || '');
          const desiredBranch = reqTargetBranchId || getCanonicalDeptId(submission?.targetBranch || '');
          return desiredBranch ? targetId === desiredBranch : targetId === '';
        });
        const pool = branchMatched.length > 0 ? branchMatched : deptMatched;
        matchedAssignment =
          pool.find((a) => schemeId && String(a.schemeId) === String(schemeId)) ||
          pool[0] ||
          null;
      }

      if (!submission && !matchedAssignment) {
        return res.status(403).json({
          message: 'This subject is not assigned to you. Only your HOD can assign subjects.',
        });
      }
    }

    const canonicalDept = resolveCanonicalDepartment(
      matchedAssignment?.department || department,
      category
    );
    const deptMeta = getDeptMetaById(canonicalDept.id);

    const is2026Save = isScheme2026Id(schemeId || submission?.schemeId);
    const effectiveSyllabusData = is2026Save
      ? normalizeSyllabus2026(syllabusData)
      : syllabusData;

    if (is2026Save && submitToHOD) {
      const validationErr = validateSyllabus2026Submission(effectiveSyllabusData);
      if (validationErr) {
        return res.status(400).json({ message: validationErr });
      }
    }

    let finalCourseCode = trimmedCode;
    let finalCourseTitle = courseTitle || 'Untitled Course';
    let finalSyllabusData = effectiveSyllabusData;

    if (matchedAssignment) {
      finalCourseCode = matchedAssignment.courseCode;
      finalCourseTitle = matchedAssignment.courseTitle;
      finalSyllabusData = {
        ...effectiveSyllabusData,
        code: matchedAssignment.courseCode,
        title: matchedAssignment.courseTitle,
      };
    }

    const effectiveBranch = matchedAssignment
      ? {
          id: matchedAssignment.targetBranch || '',
          name:
            matchedAssignment.targetBranchName ||
            resolveTargetBranch(matchedAssignment.targetBranch)?.name ||
            '',
        }
      : {
          id: reqTargetBranchId || submission?.targetBranch || '',
          name:
            (resolvedReqBranch && resolvedReqBranch.name) ||
            targetBranchName ||
            submission?.targetBranchName ||
            '',
        };

    const newStatus = submitToHOD ? 'submitted_to_hod' : submission?.status === 'revision_requested' ? 'revision_requested' : 'draft';

    if (submission) {
      submission.category = category;
      submission.departmentName = departmentName || submission.departmentName;
      submission.scheme = scheme || submission.scheme;
      submission.schemeId = schemeId || submission.schemeId;
      submission.year = year;

      if (req.user.role === 'faculty' && matchedAssignment) {
        submission.assignmentId = matchedAssignment._id;
        submission.courseCode = matchedAssignment.courseCode;
        submission.courseTitle = matchedAssignment.courseTitle;
        submission.ownerDepartment = matchedAssignment.ownerDepartment || matchedAssignment.department;
        submission.targetBranch = effectiveBranch.id;
        submission.targetBranchName = effectiveBranch.name;
        submission.teachingDeptCode =
          matchedAssignment.teachingDeptCode || deptMeta?.code || submission.teachingDeptCode || '';
        if (matchedAssignment.reviewerHodId || matchedAssignment.assignedBy) {
          submission.reviewerHodId =
            matchedAssignment.reviewerHodId || matchedAssignment.assignedBy;
        }
        submission.syllabusData = {
          ...effectiveSyllabusData,
          code: submission.courseCode,
          title: submission.courseTitle,
        };
      } else {
        submission.courseCode = trimmedCode;
        submission.courseTitle = courseTitle || submission.courseTitle;
        submission.syllabusData = effectiveSyllabusData;
        if (!submission.ownerDepartment) {
          submission.ownerDepartment = canonicalDept.id || submission.department;
        }
        if (effectiveBranch.id && !submission.targetBranch) {
          submission.targetBranch = effectiveBranch.id;
          submission.targetBranchName = effectiveBranch.name;
        }
      }

      submission.status = newStatus;
      if (submitToHOD) {
        submission.submittedAt = new Date();
        submission.hodRemarks = ''; // reset remarks on fresh submission
      }
      await submission.save();
    } else {
      submission = await SyllabusSubmission.create({
        category,
        department,
        departmentName: departmentName || canonicalDept.name || '',
        scheme,
        schemeId,
        year,
        semester,
        courseCode: finalCourseCode,
        courseTitle: finalCourseTitle,
        ownerDepartment: matchedAssignment?.ownerDepartment || canonicalDept.id || department,
        assignmentId: matchedAssignment?._id || undefined,
        targetBranch: effectiveBranch.id,
        targetBranchName: effectiveBranch.name,
        teachingDeptCode: matchedAssignment?.teachingDeptCode || deptMeta?.code || '',
        reviewerHodId:
          matchedAssignment?.reviewerHodId || matchedAssignment?.assignedBy || undefined,
        facultyId: req.user._id,
        facultyName: req.user.name,
        facultyEmail: req.user.email,
        syllabusData: finalSyllabusData,
        status: newStatus,
        submittedAt: submitToHOD ? new Date() : null,
      });
    }

    res.json({
      success: true,
      submission,
      message: submitToHOD
        ? 'Syllabus successfully submitted to your Department HOD!'
        : 'Syllabus draft saved successfully.',
    });
  } catch (err) {
    console.error('Error saving syllabus:', err);
    res.status(500).json({ message: err.message || 'Server error saving syllabus.' });
  }
});

// GET /api/syllabus/scheme-courses - List all courses for a department, semester, scheme
router.get('/scheme-courses', requireAuth, async (req, res) => {
  try {
    const { category = 'ug', deptId, sem, schemeId } = req.query;
    const filter = {};
    if (sem) filter.semester = Number(sem);
    if (category) filter.category = category;
    if (schemeId) filter.schemeId = schemeId;
    if (deptId) {
      const deptFilter = buildDepartmentFilter(deptId);
      if (deptFilter) Object.assign(filter, deptFilter);
    }

    const courses = await SyllabusSubmission.find(filter)
      .populate('facultyId', 'name email department')
      .sort({ updatedAt: -1 });

    res.json(courses);
  } catch (err) {
    console.error('Error fetching scheme courses:', err);
    res.status(500).json({ message: 'Error loading courses.' });
  }
});

// GET /api/syllabus/submission/:id - Get a specific course submission by ID
router.get('/submission/:id', requireAuth, async (req, res) => {
  try {
    const submission = await SyllabusSubmission.findById(req.params.id)
      .populate('facultyId', 'name email department');
    if (!submission) return res.status(404).json({ message: 'Course submission not found.' });

    res.json(submission);
  } catch (err) {
    res.status(500).json({ message: 'Error loading course submission.' });
  }
});

// DELETE /api/syllabus/course/:id - Delete a course submission (only authoring faculty or admin)
router.delete('/course/:id', requireAuth, async (req, res) => {
  try {
    const submission = await SyllabusSubmission.findById(req.params.id);
    if (!submission) return res.status(404).json({ message: 'Course not found.' });

    const isOwner =
      submission.facultyId &&
      (submission.facultyId.toString() === req.user._id.toString() ||
        submission.facultyEmail === req.user.email);
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Only the respective authoring faculty can delete this course syllabus.' });
    }

    if (submission.status === 'approved_by_hod' && req.user.role === 'faculty') {
      return res.status(403).json({
        message: 'Approved syllabi cannot be deleted unless the HOD sends them back for revision.',
      });
    }

    await SyllabusSubmission.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Course syllabus deleted successfully.' });
  } catch (err) {
    res.status(500).json({ message: 'Error deleting course.' });
  }
});

// GET /api/syllabus/my-submissions - List all submissions created by current faculty
router.get('/my-submissions', requireAuth, async (req, res) => {
  try {
    const submissions = await SyllabusSubmission.find({ facultyId: req.user._id })
      .sort({ updatedAt: -1 });
    res.json(submissions);
  } catch (err) {
    res.status(500).json({ message: 'Error loading submissions.' });
  }
});

// GET /api/syllabus/get-course - Load course data for studio
router.get('/get-course', requireAuth, async (req, res) => {
  try {
    const { category, deptId, sem, schemeId, courseCode, branch, targetBranch } = req.query;
    const query = {
      department: deptId,
      semester: Number(sem),
    };
    if (category) query.category = category;
    if (schemeId) query.schemeId = schemeId;
    if (courseCode) query.courseCode = String(courseCode).trim();
    else query.facultyId = req.user._id;
    const rawBranch = targetBranch || branch;
    if (rawBranch) {
      const resolvedBranch = resolveTargetBranch(rawBranch);
      if (resolvedBranch?.id) query.targetBranch = resolvedBranch.id;
    }

    const submission = await SyllabusSubmission.findOne(query).sort({ updatedAt: -1 });
    res.json(submission || null);
  } catch (err) {
    res.status(500).json({ message: 'Error loading course.' });
  }
});

// -------------------------------------------------------------
// FACULTY ASSIGNMENT ENDPOINTS (Requires role 'faculty')
// -------------------------------------------------------------

// GET /api/syllabus/my-assignments - Logged-in faculty's HOD-assigned subjects
router.get('/my-assignments', requireAuth, async (req, res) => {
  try {
    if (req.user.role !== 'faculty') {
      return res.status(403).json({ message: 'Faculty access required.' });
    }

    const [assignments, mySubmissions] = await Promise.all([
      CourseAssignment.find({ facultyId: req.user._id }).sort({ createdAt: -1 }),
      SyllabusSubmission.find({ facultyId: req.user._id }),
    ]);

    const enriched = assignments.map((a) => {
      const sub = findMatchingSubmissionForAssignment(a, mySubmissions);
      return {
        ...a.toObject(),
        status: sub ? sub.status : 'not_started',
        submissionId: sub ? sub._id : null,
        isNew: !a.seenByFaculty,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Error fetching faculty assignments:', err);
    res.status(500).json({ message: 'Error loading assigned subjects.' });
  }
});

// PATCH /api/syllabus/my-assignments/seen - Mark all faculty's assignments as seen
router.patch('/my-assignments/seen', requireAuth, async (req, res) => {
  try {
    if (req.user.role !== 'faculty') {
      return res.status(403).json({ message: 'Faculty access required.' });
    }

    await CourseAssignment.updateMany(
      { facultyId: req.user._id, seenByFaculty: false },
      { $set: { seenByFaculty: true } }
    );

    res.json({ success: true, message: 'Assignments marked as seen.' });
  } catch (err) {
    console.error('Error marking assignments as seen:', err);
    res.status(500).json({ message: 'Error updating assignment status.' });
  }
});

// -------------------------------------------------------------
// HOD ENDPOINTS (Requires role 'hod')
// -------------------------------------------------------------

// GET /api/syllabus/hod/assignments - All subject assignments in HOD's department
router.get('/hod/assignments', requireAuth, requireHOD, async (req, res) => {
  try {
    const dept = req.user.department;
    if (!dept && req.user.role !== 'admin') {
      return res.json([]);
    }

    const { category, semester, schemeId } = req.query;
    const filter = {};
    if (category && category !== 'all') filter.category = category;
    if (semester && semester !== 'all' && !isNaN(Number(semester))) {
      filter.semester = Number(semester);
    }
    if (schemeId && schemeId !== 'all') filter.schemeId = schemeId;

    const allAssignments = await CourseAssignment.find(filter).sort({ semester: 1, courseCode: 1 });
    const deptAssignments =
      req.user.role === 'admin'
        ? allAssignments
        : allAssignments.filter(
            (a) =>
              doDepartmentsMatch(dept, a.department) ||
              doDepartmentsMatch(dept, a.departmentName)
          );

    if (deptAssignments.length === 0) {
      return res.json([]);
    }

    const facultyIds = Array.from(new Set(deptAssignments.map((a) => String(a.facultyId))));
    const semesters = Array.from(new Set(deptAssignments.map((a) => Number(a.semester))));

    const candidateSubs = await SyllabusSubmission.find({
      facultyId: { $in: facultyIds },
      semester: { $in: semesters },
    }).select('_id assignmentId department departmentName targetBranch targetBranchName semester schemeId courseCode facultyId status');

    const enriched = deptAssignments.map((a) => {
      const sub = findMatchingSubmissionForAssignment(a, candidateSubs);
      return {
        ...a.toObject(),
        status: sub ? sub.status : 'not_started',
        submissionId: sub ? sub._id : null,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Error loading HOD assignments:', err);
    res.status(500).json({ message: 'Error loading department course assignments.' });
  }
});

// POST /api/syllabus/hod/assignments - Assign one or more subjects to one approved faculty
router.post('/hod/assignments', requireAuth, requireHOD, async (req, res) => {
  try {
    const {
      category = 'ug',
      department: reqDept,
      targetBranch: topTargetBranch = '',
      scheme,
      schemeId,
      year,
      semester,
      facultyId,
      courses,
      allowOtherDepartment = false,
    } = req.body || {};

    const cat = category === 'pg' ? 'pg' : 'ug';
    const semNum = Number(semester);
    const maxSem = cat === 'pg' ? 4 : 8;
    if (!Number.isInteger(semNum) || semNum < 1 || semNum > maxSem) {
      return res.status(400).json({ message: `Semester must be between 1 and ${maxSem} for ${cat.toUpperCase()}.` });
    }

    const normSchemeId = String(schemeId || '').trim();
    const normScheme = String(scheme || (normSchemeId ? `${normSchemeId} Scheme` : '2022 Scheme')).trim();
    if (!normScheme) {
      return res.status(400).json({ message: 'Scheme is required.' });
    }

    if (!facultyId || !mongoose.Types.ObjectId.isValid(facultyId)) {
      return res.status(400).json({ message: 'Valid facultyId is required.' });
    }

    if (!Array.isArray(courses) || courses.length === 0) {
      return res.status(400).json({ message: 'At least one course is required.' });
    }

    const faculty = await User.findById(facultyId);
    if (!faculty) {
      return res.status(400).json({ message: 'Selected faculty account not found.' });
    }
    if (faculty.role !== 'faculty') {
      return res.status(400).json({ message: 'Subjects can only be assigned to accounts with faculty role.' });
    }
    if (faculty.status !== 'approved') {
      return res.status(400).json({ message: 'Selected faculty account is not approved yet.' });
    }

    const isSameDeptFaculty = doDepartmentsMatch(req.user.department, faculty.department);
    if (
      req.user.role !== 'admin' &&
      !isSameDeptFaculty &&
      !allowOtherDepartment
    ) {
      return res.status(400).json({
        message: `Faculty member belongs to "${faculty.department || 'another department'}", not "${req.user.department}". Enable "Include faculty from other departments" to assign cross-department.`,
      });
    }

    if (
      reqDept &&
      req.user.role !== 'admin' &&
      !doDepartmentsMatch(req.user.department, reqDept)
    ) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only assign subjects for your own department.`,
      });
    }

    const resolvedDept = resolveCanonicalDepartment(
      reqDept || req.user.department || faculty.department,
      cat
    );
    const facultyResolvedDept = resolveCanonicalDepartment(faculty.department, cat);
    const facultyDeptValue = facultyResolvedDept.id || faculty.department || '';
    const isCrossDepartment =
      !doDepartmentsMatch(resolvedDept.id, faculty.department) &&
      !doDepartmentsMatch(resolvedDept.name, faculty.department);
    const requiresTargetBranch = isScienceHumanitiesDept(resolvedDept.id);

    const normalizedCourses = [];
    const seenKeys = new Set();
    const uniqueCodes = new Set();
    for (const row of courses) {
      const courseCode = String(row?.courseCode || '').trim().toUpperCase();
      const courseTitle = String(row?.courseTitle || '').trim();
      if (!courseCode || !courseTitle) {
        return res.status(400).json({ message: 'Every subject row must include both courseCode and courseTitle.' });
      }

      const rawTargetBranch = row?.targetBranch !== undefined ? row.targetBranch : topTargetBranch;
      const resolvedBranch = resolveTargetBranch(rawTargetBranch);
      if (resolvedBranch === null) {
        return res.status(400).json({
          message: `Invalid target branch "${rawTargetBranch}" for ${courseCode}.`,
        });
      }
      if (requiresTargetBranch && (!resolvedBranch.id || isScienceHumanitiesDept(resolvedBranch.id))) {
        return res.status(400).json({
          message: `Please select a valid target engineering/programme branch (e.g. CSE, ISE, ECE, EEE, Mechanical, Civil, Chemical, AIML) for ${courseCode}.`,
        });
      }

      const dedupKey = `${courseCode}::${resolvedBranch.id}`;
      if (seenKeys.has(dedupKey)) {
        return res.status(400).json({
          message: resolvedBranch.id
            ? `Duplicate assignment in request: ${courseCode} for ${resolvedBranch.name || resolvedBranch.id}.`
            : `Duplicate course code in request: ${courseCode}.`,
        });
      }
      seenKeys.add(dedupKey);
      uniqueCodes.add(courseCode);

      const rawCredits = row?.credits;
      const parsedCredits =
        rawCredits !== undefined && rawCredits !== '' && rawCredits !== null && !isNaN(Number(rawCredits))
          ? Number(rawCredits)
          : undefined;

      normalizedCourses.push({
        courseCode,
        courseTitle,
        targetBranch: resolvedBranch.id,
        targetBranchName: resolvedBranch.name,
        ltp: row?.ltp !== undefined ? String(row.ltp).trim() : '',
        credits: parsedCredits,
      });
    }

    const existingList = await CourseAssignment.find({
      category: cat,
      schemeId: normSchemeId,
      semester: semNum,
      courseCode: { $in: Array.from(uniqueCodes) },
    });

    const deptMeta = getDeptMetaById(resolvedDept.id);
    const defaultTeachingCode = deptMeta?.code || resolvedDept.id.toUpperCase();

    const created = [];
    const skipped = [];

    for (const c of normalizedCourses) {
      const existing = existingList.find(
        (ex) =>
          ex.courseCode === c.courseCode &&
          getCanonicalDeptId(ex.targetBranch || '') === c.targetBranch &&
          (doDepartmentsMatch(ex.department, resolvedDept.id) ||
            doDepartmentsMatch(ex.departmentName, resolvedDept.id))
      );

      if (existing) {
        const branchNote = c.targetBranch ? ` for ${c.targetBranchName || c.targetBranch.toUpperCase()}` : '';
        skipped.push({
          courseCode: c.courseCode,
          courseTitle: c.courseTitle,
          targetBranch: c.targetBranch,
          targetBranchName: c.targetBranchName,
          reason: `already assigned${branchNote} to ${existing.facultyName || 'another faculty'}; use Reassign`,
        });
        continue;
      }

      try {
        const createdDoc = await CourseAssignment.create({
          category: cat,
          department: resolvedDept.id,
          departmentName: resolvedDept.name || resolvedDept.id,
          targetBranch: c.targetBranch,
          targetBranchName: c.targetBranchName,
          scheme: normScheme,
          schemeId: normSchemeId,
          year: Number(year) || Math.ceil(semNum / 2),
          semester: semNum,
          courseCode: c.courseCode,
          courseTitle: c.courseTitle,
          ltp: c.ltp,
          credits: c.credits,
          ownerDepartment: resolvedDept.id,
          teachingDeptCode: defaultTeachingCode,
          facultyId: faculty._id,
          facultyName: faculty.name,
          facultyEmail: faculty.email,
          facultyDepartment: facultyDeptValue,
          isCrossDepartment,
          reviewerHodId: req.user._id,
          assignedBy: req.user._id,
          assignedByName: req.user.name,
          seenByFaculty: false,
        });
        created.push(createdDoc);
      } catch (insertErr) {
        if (insertErr?.code === 11000) {
          const dup = await CourseAssignment.findOne({
            department: resolvedDept.id,
            targetBranch: c.targetBranch,
            category: cat,
            schemeId: normSchemeId,
            semester: semNum,
            courseCode: c.courseCode,
          });
          const branchNote = c.targetBranch ? ` for ${c.targetBranchName || c.targetBranch.toUpperCase()}` : '';
          skipped.push({
            courseCode: c.courseCode,
            courseTitle: c.courseTitle,
            targetBranch: c.targetBranch,
            targetBranchName: c.targetBranchName,
            reason: `already assigned${branchNote} to ${dup?.facultyName || 'another faculty'}; use Reassign`,
          });
        } else {
          throw insertErr;
        }
      }
    }

    res.json({ created, skipped });
  } catch (err) {
    console.error('Error assigning subjects:', err);
    res.status(500).json({ message: err.message || 'Error assigning subjects.' });
  }
});

// PATCH /api/syllabus/hod/assignments/:id/reassign - Reassign an unsubmitted/draft/revision subject
router.patch('/hod/assignments/:id/reassign', requireAuth, requireHOD, async (req, res) => {
  try {
    const { id } = req.params;
    const { facultyId, allowOtherDepartment = false } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid assignment ID.' });
    }
    if (!facultyId || !mongoose.Types.ObjectId.isValid(facultyId)) {
      return res.status(400).json({ message: 'Valid facultyId is required.' });
    }

    const assignment = await CourseAssignment.findById(id);
    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, assignment.department) ||
      doDepartmentsMatch(req.user.department, assignment.departmentName);
    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only reassign subjects in your own department.`,
      });
    }

    const newFaculty = await User.findById(facultyId);
    if (!newFaculty) {
      return res.status(400).json({ message: 'Selected faculty account not found.' });
    }
    if (newFaculty.role !== 'faculty') {
      return res.status(400).json({ message: 'Subjects can only be assigned to approved faculty accounts.' });
    }
    if (newFaculty.status !== 'approved') {
      return res.status(400).json({ message: 'Selected faculty account is not approved yet.' });
    }
    const isSameDeptReassign =
      doDepartmentsMatch(req.user.department, newFaculty.department) ||
      doDepartmentsMatch(assignment.department, newFaculty.department);
    if (
      req.user.role !== 'admin' &&
      !isSameDeptReassign &&
      !allowOtherDepartment
    ) {
      return res.status(400).json({
        message: `Faculty member belongs to "${newFaculty.department || 'another department'}", not "${req.user.department}". Enable "Include faculty from other departments" to reassign cross-department.`,
      });
    }

    const candidateSubs = await SyllabusSubmission.find({
      facultyId: assignment.facultyId,
      semester: assignment.semester,
    });
    const submission = findMatchingSubmissionForAssignment(assignment, candidateSubs);

    if (submission && !['draft', 'revision_requested'].includes(submission.status)) {
      return res.status(409).json({
        message: `Cannot reassign: faculty already submitted this syllabus (${submission.status}).`,
      });
    }

    const newFacResolved = resolveCanonicalDepartment(newFaculty.department, assignment.category);
    const newIsCross =
      !doDepartmentsMatch(assignment.department, newFaculty.department) &&
      !doDepartmentsMatch(assignment.departmentName, newFaculty.department);
    const reviewerId = assignment.reviewerHodId || assignment.assignedBy || req.user._id;

    if (submission) {
      submission.facultyId = newFaculty._id;
      submission.facultyName = newFaculty.name;
      submission.facultyEmail = newFaculty.email;
      submission.reviewerHodId = reviewerId;
      await submission.save();
    }

    assignment.facultyId = newFaculty._id;
    assignment.facultyName = newFaculty.name;
    assignment.facultyEmail = newFaculty.email;
    assignment.facultyDepartment = newFacResolved.id || newFaculty.department || '';
    assignment.isCrossDepartment = newIsCross;
    assignment.reviewerHodId = reviewerId;
    assignment.seenByFaculty = false;
    await assignment.save();

    res.json({
      success: true,
      assignment: {
        ...assignment.toObject(),
        status: submission ? submission.status : 'not_started',
        submissionId: submission ? submission._id : null,
      },
      message: `Subject ${assignment.courseCode} reassigned to ${newFaculty.name}.`,
    });
  } catch (err) {
    console.error('Error reassigning assignment:', err);
    res.status(500).json({ message: err.message || 'Error reassigning subject.' });
  }
});

// DELETE /api/syllabus/hod/assignments/:id - Remove assignment only if faculty has not started
router.delete('/hod/assignments/:id', requireAuth, requireHOD, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid assignment ID.' });
    }

    const assignment = await CourseAssignment.findById(id);
    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, assignment.department) ||
      doDepartmentsMatch(req.user.department, assignment.departmentName);
    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only remove assignments in your own department.`,
      });
    }

    const candidateSubs = await SyllabusSubmission.find({
      facultyId: assignment.facultyId,
      semester: assignment.semester,
    });
    const submission = findMatchingSubmissionForAssignment(assignment, candidateSubs);

    if (submission) {
      return res.status(409).json({
        message: 'Faculty already started; reassign instead.',
      });
    }

    await CourseAssignment.findByIdAndDelete(id);
    res.json({ success: true, message: `Assignment ${assignment.courseCode} removed.` });
  } catch (err) {
    console.error('Error deleting assignment:', err);
    res.status(500).json({ message: err.message || 'Error removing assignment.' });
  }
});

// GET /api/syllabus/hod/faculty-requests - Pending faculty signup requests for HOD's department ONLY
router.get('/hod/faculty-requests', requireAuth, requireHOD, async (req, res) => {
  try {
    const dept = req.user.department;
    if (!dept && req.user.role !== 'admin') {
      return res.json([]);
    }
    const allPending = await User.find({ role: 'faculty', status: 'pending' })
      .select('-password')
      .sort({ createdAt: -1 });

    // Strict filter: only requests matching the logged-in HOD's department
    const deptPending = req.user.role === 'admin'
      ? allPending
      : allPending.filter((f) => doDepartmentsMatch(f.department, dept));

    res.json(deptPending);
  } catch (err) {
    res.status(500).json({ message: 'Error loading faculty requests.' });
  }
});

// GET /api/syllabus/hod/approved-faculty - Approved faculty (own dept by default; all when includeAll=true)
router.get('/hod/approved-faculty', requireAuth, requireHOD, async (req, res) => {
  try {
    const dept = req.user.department;
    if (!dept && req.user.role !== 'admin') {
      return res.json([]);
    }
    const includeAll = req.query.includeAll === 'true';
    const allApproved = await User.find({ role: 'faculty', status: 'approved' })
      .select('-password')
      .sort({ approvedAt: -1, name: 1 });

    const result =
      req.user.role === 'admin' || includeAll
        ? allApproved
        : allApproved.filter((f) => doDepartmentsMatch(f.department, dept));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: 'Error loading approved faculty.' });
  }
});

// GET /api/syllabus/hod/outgoing-assignments - Read-only FYI: home faculty teaching other departments
router.get('/hod/outgoing-assignments', requireAuth, requireHOD, async (req, res) => {
  try {
    const dept = req.user.department;
    if (!dept && req.user.role !== 'admin') {
      return res.json([]);
    }

    const allAssignments = await CourseAssignment.find({})
      .populate('facultyId', 'name email department')
      .sort({ semester: 1, courseCode: 1 });

    const outgoing = allAssignments.filter((a) => {
      const belongsToHome =
        doDepartmentsMatch(dept, a.facultyDepartment) ||
        (a.facultyId?.department && doDepartmentsMatch(dept, a.facultyId.department));
      if (!belongsToHome) return false;

      const isOtherSubjectDept =
        !doDepartmentsMatch(dept, a.department) &&
        !(a.departmentName && doDepartmentsMatch(dept, a.departmentName));
      return isOtherSubjectDept;
    });

    if (outgoing.length === 0) {
      return res.json([]);
    }

    const facultyIds = Array.from(
      new Set(outgoing.map((a) => String(a.facultyId?._id || a.facultyId)))
    );
    const semesters = Array.from(new Set(outgoing.map((a) => Number(a.semester))));
    const candidateSubs = await SyllabusSubmission.find({
      facultyId: { $in: facultyIds },
      semester: { $in: semesters },
    }).select('_id assignmentId department departmentName targetBranch targetBranchName semester schemeId courseCode facultyId status');

    const enriched = outgoing.map((a) => {
      const normalized = {
        ...a.toObject(),
        facultyId: a.facultyId?._id || a.facultyId,
        facultyName: a.facultyId?.name || a.facultyName,
        facultyEmail: a.facultyId?.email || a.facultyEmail,
      };
      const sub = findMatchingSubmissionForAssignment(normalized, candidateSubs);
      return {
        ...normalized,
        status: sub ? sub.status : 'not_started',
        submissionId: sub ? sub._id : null,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Error loading outgoing faculty assignments:', err);
    res.status(500).json({ message: 'Error loading outgoing assignments.' });
  }
});

// PATCH /api/syllabus/hod/faculty-requests/:id/:action - HOD approves or rejects faculty signup
router.patch('/hod/faculty-requests/:id/:action', requireAuth, requireHOD, async (req, res) => {
  try {
    const { id, action } = req.params;
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ message: 'Invalid action.' });
    }

    const facultyUser = await User.findById(id);
    if (!facultyUser || facultyUser.role !== 'faculty') {
      return res.status(404).json({ message: 'Faculty request not found.' });
    }

    // STRICT CHECK: facultyUser's department MUST match the logged-in HOD's department
    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, facultyUser.department);

    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only approve or reject faculty account requests for your own department.`,
      });
    }

    if (action === 'reject') {
      facultyUser.status = 'rejected';
      await facultyUser.save();
      return res.json({ message: 'Faculty registration request rejected.' });
    }

    facultyUser.status = 'approved';
    facultyUser.approvedAt = new Date();
    await facultyUser.save();

    res.json({
      success: true,
      user: facultyUser,
      message: `Faculty account for ${facultyUser.name} (${facultyUser.department}) has been approved.`,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error reviewing faculty request.' });
  }
});

// DELETE /api/syllabus/hod/faculty/:id - HOD removes an active faculty member in their department
router.delete('/hod/faculty/:id', requireAuth, requireHOD, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid faculty ID.' });
    }

    const facultyUser = await User.findById(id);
    if (!facultyUser) {
      return res.status(404).json({ message: 'Faculty member not found.' });
    }
    if (String(facultyUser._id) === String(req.user._id)) {
      return res.status(400).json({ message: 'You cannot delete your own account.' });
    }
    if (facultyUser.role !== 'faculty') {
      return res.status(400).json({ message: 'Only faculty accounts can be deleted from this list.' });
    }

    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, facultyUser.department);
    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only remove faculty members in your own department.`,
      });
    }

    await CourseAssignment.deleteMany({ facultyId: facultyUser._id });
    await User.findByIdAndDelete(id);

    res.json({
      success: true,
      message: `Faculty member ${facultyUser.name} has been removed.`,
    });
  } catch (err) {
    console.error('Error deleting department faculty:', err);
    res.status(500).json({ message: 'Error deleting faculty member.' });
  }
});

// GET /api/syllabus/hod/submissions - Get all faculty submissions for HOD's department
router.get('/hod/submissions', requireAuth, requireHOD, async (req, res) => {
  try {
    const { department, semester, schemeId, year } = req.query;
    const dept = department || req.user.department;

    const filter = {};
    if (dept) {
      const deptFilter = buildDepartmentFilter(dept);
      if (deptFilter) Object.assign(filter, deptFilter);
    }
    if (semester && semester !== 'all') {
      filter.semester = Number(semester);
    } else if (year && year !== 'all') {
      const yr = Number(year);
      const sems = yr === 1 ? [1, 2] : yr === 2 ? [3, 4] : yr === 4 ? [7, 8] : [5, 6];
      filter.semester = { $in: sems };
    }
    if (schemeId && schemeId !== 'all') filter.schemeId = schemeId;

    const submissions = await SyllabusSubmission.find(filter)
      .populate('facultyId', 'name email department')
      .sort({ semester: 1, courseCode: 1 });

    res.json(submissions);
  } catch (err) {
    console.error('Error loading HOD submissions:', err);
    res.status(500).json({ message: 'Error loading department submissions.' });
  }
});

function isSubmissionAuthorizedForHod(reqUser, submission) {
  if (reqUser.role === 'admin') return true;
  if (
    doDepartmentsMatch(reqUser.department, submission.department) ||
    doDepartmentsMatch(reqUser.department, submission.departmentName)
  ) {
    return true;
  }
  if (!submission.department && !submission.departmentName && submission.reviewerHodId) {
    return String(submission.reviewerHodId) === String(reqUser._id);
  }
  return false;
}

// PATCH /api/syllabus/hod/review/:id - HOD approves or requests revision
router.patch('/hod/review/:id', requireAuth, requireHOD, async (req, res) => {
  try {
    const { id } = req.params;
    const { action, remarks } = req.body; // action: 'approve' | 'reject'

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ message: 'Action must be approve or reject.' });
    }

    const submission = await SyllabusSubmission.findById(id);
    if (!submission) return res.status(404).json({ message: 'Submission not found.' });

    // Reviewer rule: if reviewerHodId is set on a submission, ONLY the assigning HOD (or admin) can review it;
    // otherwise fall back to matching department HOD for backward compatibility.
    const isAuthorized = isSubmissionAuthorizedForHod(req.user, submission);

    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you only have approval and rejection permissions for your own department's syllabus. Other department subjects are view-only.`,
      });
    }

    if (action === 'approve') {
      submission.status = 'approved_by_hod';
      submission.hodRemarks = remarks || 'Approved by HOD';
      submission.reviewedAt = new Date();
    } else {
      submission.status = 'revision_requested';
      submission.hodRemarks = remarks || 'Revision requested. Please review and resubmit.';
      submission.reviewedAt = new Date();
    }

    await submission.save();
    res.json({
      success: true,
      submission,
      message: action === 'approve' ? 'Course syllabus approved.' : 'Revision requested from faculty.',
    });
  } catch (err) {
    res.status(500).json({ message: 'Error reviewing submission.' });
  }
});

// DELETE /api/syllabus/hod/submissions/:id - HOD deletes a faculty submission in their department
router.delete('/hod/submissions/:id', requireAuth, requireHOD, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid submission ID.' });
    }

    const submission = await SyllabusSubmission.findById(id);
    if (!submission) {
      return res.status(404).json({ message: 'Submission not found.' });
    }

    if (!isSubmissionAuthorizedForHod(req.user, submission)) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only delete submissions in your own department.`,
      });
    }

    await SyllabusSubmission.findByIdAndDelete(id);
    res.json({
      success: true,
      message: `Course submission ${submission.courseCode} deleted.`,
    });
  } catch (err) {
    console.error('Error deleting submission by HOD:', err);
    res.status(500).json({ message: 'Error deleting submission.' });
  }
});

// POST /api/syllabus/hod/merge-book - HOD merges approved subjects and pre-content
router.post('/hod/merge-book', requireAuth, requireHOD, async (req, res) => {
  try {
    const {
      category = 'ug',
      department,
      departmentName,
      scheme,
      schemeId,
      academicYear = '2024-2025',
      year = 1,
      semester,
      preContent = {},
    } = req.body;

    if (!department || !semester) {
      return res.status(400).json({ message: 'Department and semester are required.' });
    }

    // Strict department authorization: HOD can only compile/merge books for their own department
    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, department) ||
      doDepartmentsMatch(req.user.department, departmentName);

    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only compile syllabus books for your own department.`,
      });
    }

    const isYearWise = semester === 'all' || semester === 0 || semester === '0' || Array.isArray(req.body.semesters);
    const yrNum = Number(year) || 1;
    const semsForYear = yrNum === 1 ? [1, 2] : yrNum === 2 ? [3, 4] : yrNum === 4 ? [7, 8] : [5, 6];
    const targetSemesters = Array.isArray(req.body.semesters) && req.body.semesters.length > 0
      ? req.body.semesters.map(Number)
      : isYearWise
        ? semsForYear
        : [Number(semester)];

    // 1. Fetch courses approved by HOD for this department + semester(s)
    const filter = {
      ...(buildDepartmentFilter(department) || {}),
      status: 'approved_by_hod',
    };
    if (Array.isArray(req.body.selectedSubmissionIds) && req.body.selectedSubmissionIds.length > 0) {
      const validIds = req.body.selectedSubmissionIds.filter((id) =>
        mongoose.Types.ObjectId.isValid(id)
      );
      if (validIds.length > 0) {
        filter._id = { $in: validIds };
      }
    } else if (Array.isArray(req.body.selectedCodes) && req.body.selectedCodes.length > 0) {
      filter.courseCode = { $in: req.body.selectedCodes };
    }
    if (isYearWise) {
      filter.semester = { $in: targetSemesters };
    } else {
      filter.semester = Number(semester);
    }
    const approvedCourses = await SyllabusSubmission.find(filter).sort({ semester: 1, courseCode: 1 });

    if (approvedCourses.length === 0) {
      return res.status(400).json({
        message: 'No approved course syllabi found for the selected semester(s). Please approve faculty submissions first.',
      });
    }

    const is2026Book = isScheme2026Id(schemeId);
    const courseIds = approvedCourses.map((c) => c._id);
    const mergedData = approvedCourses
      .map((c) => {
        const ownerId = c.ownerDepartment || c.department;
        const ownerMeta = getDeptMetaById(ownerId);
        const base = {
          ...c.syllabusData,
          semester: c.semester,
          courseCode: c.courseCode,
          code: c.courseCode,
          courseTitle: c.courseTitle,
          title: c.courseTitle,
          targetBranch: c.targetBranch || '',
          targetBranchName: c.targetBranchName || '',
          teachingDept: ownerMeta?.code || c.teachingDeptCode || '',
        };
        if (!is2026Book) return base;
        return {
          ...base,
          schemeId: c.schemeId || schemeId,
          ownerDepartment: ownerId,
          teachingDeptName:
            ownerMeta?.name || c.departmentName || departmentName || '',
        };
      })
      .sort((a, b) => Number(a.semester) - Number(b.semester));

    // 2. Check for existing DepartmentBook
    const bookLookup = {
      department,
      schemeId: schemeId || '',
    };
    if (isYearWise) {
      bookLookup.year = yrNum;
      bookLookup.semester = 0;
    } else {
      bookLookup.semester = Number(semester);
    }

    let book = await DepartmentBook.findOne(bookLookup);

    if (book) {
      book.category = category;
      book.departmentName = departmentName || book.departmentName;
      book.scheme = scheme || book.scheme;
      book.academicYear = academicYear;
      book.year = yrNum;
      book.semester = isYearWise ? 0 : Number(semester);
      book.semesters = targetSemesters;
      book.isYearWise = isYearWise;
      book.hodId = req.user._id;
      book.hodName = req.user.name;
      if (is2026Book) {
        const existingPre = book.preContent?.toObject
          ? book.preContent.toObject()
          : book.preContent || {};
        const incomingPre = preContent || {};
        book.preContent = {
          ...existingPre,
          ...incomingPre,
          ...(existingPre.scheme2026 || incomingPre.scheme2026
            ? {
                scheme2026: {
                  ...(existingPre.scheme2026 || {}),
                  ...(incomingPre.scheme2026 || {}),
                },
              }
            : {}),
        };
        book.markModified('preContent');
      } else {
        book.preContent = { ...book.preContent, ...preContent };
      }
      book.courseSubmissions = courseIds;
      book.mergedSyllabusData = mergedData;
      // keep draft status unless explicitly submitted to admin
      await book.save();
    } else {
      book = await DepartmentBook.create({
        category,
        department,
        departmentName: departmentName || department,
        scheme,
        schemeId: schemeId || '',
        academicYear,
        year: yrNum,
        semester: isYearWise ? 0 : Number(semester),
        semesters: targetSemesters,
        isYearWise,
        hodId: req.user._id,
        hodName: req.user.name,
        preContent,
        courseSubmissions: courseIds,
        mergedSyllabusData: mergedData,
        status: 'draft',
      });
    }

    const totalCourses = mergedData.length;
    const enrichedBook = await withPriorElectiveOffsets(book, {
      department,
      schemeId,
      category,
    });
    res.json({
      success: true,
      book: enrichedBook,
      courseCount: totalCourses,
      message: `Successfully compiled ${totalCourses} subjects with pre-content into Department Syllabus Book.`,
    });
  } catch (err) {
    console.error('Error merging department book:', err);
    res.status(500).json({ message: err.message || 'Error merging syllabus book.' });
  }
});

// POST /api/syllabus/hod/submit-to-admin/:bookId - HOD submits compiled book to Admin
router.post('/hod/submit-to-admin/:bookId', requireAuth, requireHOD, async (req, res) => {
  try {
    const { bookId } = req.params;
    const book = await DepartmentBook.findById(bookId);
    if (!book) return res.status(404).json({ message: 'Syllabus book not found.' });

    // Strict department authorization: HOD can only submit books for their own department
    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, book.department) ||
      doDepartmentsMatch(req.user.department, book.departmentName);

    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only submit syllabus books for your own department.`,
      });
    }

    book.status = 'submitted_to_admin';
    book.submittedToAdminAt = new Date();
    book.adminRemarks = '';
    await book.save();

    res.json({
      success: true,
      book,
      message: 'Department Syllabus Book has been submitted to Admin for institutional approval.',
    });
  } catch (err) {
    res.status(500).json({ message: 'Error submitting book to admin.' });
  }
});

async function withPriorElectiveOffsets(
  bookDoc,
  { department, schemeId, category, publishedOnly = false } = {}
) {
  if (!bookDoc) return null;
  const plain = typeof bookDoc.toObject === 'function' ? bookDoc.toObject() : { ...bookDoc };
  plain.priorElectiveOffsets = await computePriorElectiveOffsets({
    department: plain.department || department,
    schemeId: plain.schemeId || schemeId,
    category: plain.category || category,
    publishedOnly,
    DepartmentBook,
    SyllabusSubmission,
    buildDepartmentFilter,
  });
  return plain;
}

// GET /api/syllabus/hod/elective-offsets - Compute prior-semester elective counts for department & scheme
router.get('/hod/elective-offsets', requireAuth, requireHOD, async (req, res) => {
  try {
    const { department, schemeId, category } = req.query;
    const dept = department || req.user.department;
    const offsets = await computePriorElectiveOffsets({
      department: dept,
      schemeId: schemeId || '',
      category: category || '',
      publishedOnly: false,
      DepartmentBook,
      SyllabusSubmission,
      buildDepartmentFilter,
    });
    res.json(offsets);
  } catch (err) {
    console.error('Error computing elective offsets:', err);
    res.status(500).json({ message: 'Error computing elective offsets.' });
  }
});

// GET /api/syllabus/hod/department-book - Fetch current book for HOD
router.get('/hod/department-book', requireAuth, requireHOD, async (req, res) => {
  try {
    const { department, semester, schemeId, year } = req.query;
    const filter = {};
    if (department) {
      const deptFilter = buildDepartmentFilter(department);
      if (deptFilter) Object.assign(filter, deptFilter);
    }
    if (schemeId) filter.schemeId = schemeId;

    let book = null;
    if (semester === 'all' || semester === '0' || Number(semester) === 0) {
      const yr = Number(year) || 3;
      book = await DepartmentBook.findOne({
        ...filter,
        year: yr,
        semester: 0,
      }).populate('courseSubmissions');

      if (!book) {
        const primarySem = yr === 1 ? 1 : yr === 2 ? 3 : yr === 4 ? 7 : 5;
        book = await DepartmentBook.findOne({
          ...filter,
          semester: primarySem,
        }).populate('courseSubmissions');
      }
    } else if (semester) {
      book = await DepartmentBook.findOne({
        ...filter,
        semester: Number(semester),
      }).populate('courseSubmissions');
    } else {
      book = await DepartmentBook.findOne(filter).populate('courseSubmissions');
    }

    if (!book) return res.json(null);
    const enrichedBook = await withPriorElectiveOffsets(book, { department, schemeId });
    res.json(enrichedBook);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching department book.' });
  }
});

// -------------------------------------------------------------
// ADMIN ENDPOINTS (Requires role 'admin')
// -------------------------------------------------------------

// GET /api/syllabus/admin/books - List all department books for admin
router.get('/admin/books', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const books = await DepartmentBook.find(filter)
      .populate('hodId', 'name email department')
      .populate('courseSubmissions', 'courseCode courseTitle facultyName')
      .sort({ updatedAt: -1 });

    res.json(books);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching books for admin.' });
  }
});

// PATCH /api/syllabus/admin/review-book/:id - Admin approves or requests revision
router.patch('/admin/review-book/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { action, remarks } = req.body; // action: 'approve' | 'reject'

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ message: 'Action must be approve or reject.' });
    }

    const book = await DepartmentBook.findById(id);
    if (!book) return res.status(404).json({ message: 'Department book not found.' });

    if (action === 'approve') {
      book.status = 'approved_by_admin';
      book.approvedByAdminAt = new Date();
      book.adminRemarks = remarks || 'Approved by Institutional Admin.';
    } else {
      book.status = 'revision_requested';
      book.adminRemarks = remarks || 'Changes requested by Admin.';
    }

    await book.save();

    res.json({
      success: true,
      book,
      message: action === 'approve'
        ? 'Department Syllabus Book has been officially Approved and Published!'
        : 'Revision request sent back to the HOD.',
    });
  } catch (err) {
    res.status(500).json({ message: 'Error reviewing department book.' });
  }
});

// DELETE /api/syllabus/admin/books/:id - Admin deletes a compiled DepartmentBook
router.delete('/admin/books/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid department book ID.' });
    }

    const deleted = await DepartmentBook.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ message: 'Department book not found.' });
    }

    res.json({
      success: true,
      message: 'Department syllabus book deleted successfully.',
    });
  } catch (err) {
    console.error('Error deleting department book:', err);
    res.status(500).json({ message: 'Error deleting department book.' });
  }
});

// -------------------------------------------------------------
// GENERAL / PUBLISHED VIEW
// -------------------------------------------------------------

function isYearWiseBook(book) {
  if (!book) return false;
  if (Boolean(book.isYearWise)) return true;
  if (Number(book.semester) === 0) return true;
  const semArr = Array.isArray(book.semesters)
    ? book.semesters.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : [];
  return semArr.length > 1;
}

function matchesPublishedBookYear(book, targetYear) {
  if (!targetYear) return true;
  const is2026 = isScheme2026Id(book?.schemeId || book?.scheme);
  const courses = Array.isArray(book?.mergedSyllabusData) ? book.mergedSyllabusData : [];
  const explicitCourseSems = courses
    .map((c) => Number(c?.semester || c?.syllabusData?.semester))
    .filter((n) => Number.isInteger(n) && n > 0);

  if (explicitCourseSems.length > 0) {
    return courses.some((c) => Math.ceil(resolveCourseSemNumber(c, is2026) / 2) === targetYear);
  }

  const semArr = Array.isArray(book?.semesters)
    ? book.semesters.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : [];
  if (semArr.length > 0) {
    return semArr.some((s) => Math.ceil(s / 2) === targetYear);
  }

  return Number(book?.year) === targetYear;
}

function matchesPublishedBookSemester(book, targetSem) {
  if (!targetSem) return true;
  if (Number(book?.semester) === targetSem) return true;

  const is2026 = isScheme2026Id(book?.schemeId || book?.scheme);
  const courses = Array.isArray(book?.mergedSyllabusData) ? book.mergedSyllabusData : [];
  const hasExplicitCourseSem = courses.some(
    (c) => Number(c?.semester || c?.syllabusData?.semester) > 0
  );

  if (courses.length > 0) {
    if (courses.some((c) => resolveCourseSemNumber(c, is2026) === targetSem)) {
      return true;
    }
    if (hasExplicitCourseSem) return false;
  }

  const semArr = Array.isArray(book?.semesters)
    ? book.semesters.map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : [];
  if (semArr.length > 0) {
    return semArr.includes(targetSem);
  }

  return Number(book?.semester) === 0 && Number(book?.year) === Math.ceil(targetSem / 2);
}

// GET /api/syllabus/published - View approved published book for any user
router.get('/published', requireAuth, async (req, res) => {
  try {
    const { department, semester, year, schemeId, category } = req.query;
    const rawDept = String(department || '').trim();
    const resolvedCat =
      category === 'pg' ||
      rawDept.toLowerCase().startsWith('pg-') ||
      /^m\.?\s*tech|^mba$/i.test(rawDept)
        ? 'pg'
        : category === 'ug' || rawDept
          ? 'ug'
          : '';

    const filter = { status: 'approved_by_admin' };
    if (rawDept) {
      const deptFilter = buildDepartmentFilter(rawDept);
      if (deptFilter) Object.assign(filter, deptFilter);
    }

    const candidates = await DepartmentBook.find(filter).sort({
      approvedByAdminAt: -1,
      updatedAt: -1,
    });

    const targetYear = year ? Number(year) : 0;
    const targetSem = !targetYear && semester ? Number(semester) : 0;
    const matchingBooks = candidates.filter((b) => {
      const bookIsPg =
        b.category === 'pg' ||
        String(b.department || '').toLowerCase().startsWith('pg-');
      if (resolvedCat === 'pg' && !bookIsPg) return false;
      if (resolvedCat === 'ug' && bookIsPg) return false;
      if (schemeId && !matchesBookOrSubScheme(b, schemeId)) return false;
      if (targetYear > 0) {
        return isYearWiseBook(b) && matchesPublishedBookYear(b, targetYear);
      }
      return matchesPublishedBookSemester(b, targetSem);
    });

    const getBookTimestamp = (doc) => {
      const ts = new Date(doc?.approvedByAdminAt || doc?.updatedAt || 0).getTime();
      return Number.isFinite(ts) ? ts : 0;
    };
    const topTime = getBookTimestamp(matchingBooks[0]);
    const book =
      (targetYear
        ? matchingBooks.find(
            (b) =>
              Number(b.semester) === 0 &&
              getBookTimestamp(b) >= topTime
          )
        : targetSem &&
          matchingBooks.find(
            (b) =>
              Number(b.semester) === targetSem &&
              getBookTimestamp(b) >= topTime
          )) ||
      matchingBooks[0] ||
      null;

    if (!book) return res.json(null);
    const enrichedBook = await withPriorElectiveOffsets(book, {
      department: book.department || rawDept,
      schemeId: book.schemeId || schemeId,
      category: book.category || resolvedCat,
      publishedOnly: true,
    });
    if (enrichedBook && !enrichedBook.schemeId && schemeId) {
      enrichedBook.schemeId = schemeId;
    }
    res.json(enrichedBook);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching published syllabus.' });
  }
});

module.exports = router;
