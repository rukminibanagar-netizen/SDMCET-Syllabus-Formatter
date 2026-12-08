const express = require('express');
const mongoose = require('mongoose');
const SyllabusSubmission = require('../models/SyllabusSubmission');
const DepartmentBook = require('../models/DepartmentBook');
const CourseAssignment = require('../models/CourseAssignment');
const User = require('../models/User');
const { requireAuth, requireHOD, requireAdmin } = require('../middleware/auth');
const {
  ALL_DEPARTMENTS,
  COMMON_DEPARTMENT,
  BSH_ID,
  BSH_CODE,
  BSH_NAME,
  escapeRegex,
  getCanonicalDeptId,
  doDepartmentsMatch,
  isTeachingDepartment,
} = require('../utils/deptHelper');
const {
  computePriorElectiveOffsets,
  matchesBookOrSubScheme,
  resolveCourseSemNumber,
} = require('../utils/electiveHelper');

const router = express.Router();

const UG_BRANCH_IDS = ALL_DEPARTMENTS
  .filter((d) => !d.id.startsWith('pg-') && d.id !== BSH_ID)
  .map((d) => d.id);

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

  if (isTeachingDepartment(input)) {
    return { id: BSH_ID, name: BSH_NAME };
  }

  const catList = ALL_DEPARTMENTS.filter((d) =>
    category === 'pg' ? d.id.startsWith('pg-') : !d.id.startsWith('pg-') && d.id !== BSH_ID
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

function findMatchingSubmissionForAssignment(assignment, submissions) {
  const targetCode = String(assignment.courseCode || '').trim().toUpperCase();
  const targetSem = Number(assignment.semester);
  const targetFacultyId = String(assignment.facultyId);
  const targetSchemeId = String(assignment.schemeId || '');

  const matches = submissions.filter((sub) => {
    if (Number(sub.semester) !== targetSem) return false;
    if (String(sub.courseCode || '').trim().toUpperCase() !== targetCode) return false;
    if (String(sub.facultyId?._id || sub.facultyId) !== targetFacultyId) return false;
    const subScheme = String(sub.schemeId || '');
    if (subScheme && targetSchemeId && subScheme !== targetSchemeId) return false;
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
      category = 'ug',
      department,
      departmentName,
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

    // If not found by ID, check if an existing submission exists for this faculty, department, semester, course
    if (!submission) {
      const upperCode = trimmedCode.toUpperCase();
      const candidateSubs = await SyllabusSubmission.find({
        facultyId: req.user._id,
        semester: Number(semester),
      });
      submission =
        candidateSubs.find(
          (s) =>
            String(s.courseCode || '').trim().toUpperCase() === upperCode &&
            (!schemeId || !s.schemeId || String(s.schemeId) === String(schemeId)) &&
            (doDepartmentsMatch(s.department, department) ||
              doDepartmentsMatch(s.departmentName, department))
        ) || null;
    }

    if (submission && submission.status === 'approved_by_hod' && req.user.role === 'faculty') {
      return res.status(403).json({
        message: 'Approved syllabi are locked and cannot be edited unless the HOD sends them back for revision.',
      });
    }

    let matchedAssignment = null;
    if (req.user.role === 'faculty') {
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
      matchedAssignment =
        deptMatched.find((a) => schemeId && String(a.schemeId) === String(schemeId)) ||
        deptMatched[0] ||
        null;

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

    const newStatus = submitToHOD ? 'submitted_to_hod' : submission?.status === 'revision_requested' ? 'revision_requested' : 'draft';

    if (submission) {
      submission.category = category;
      submission.departmentName = departmentName || submission.departmentName;
      submission.scheme = scheme || submission.scheme;
      submission.schemeId = schemeId || submission.schemeId;
      submission.year = year;

      if (req.user.role === 'faculty' && (matchedAssignment || submission.isCommon)) {
        if (matchedAssignment) {
          submission.courseCode = matchedAssignment.courseCode;
          submission.courseTitle = matchedAssignment.courseTitle;
          submission.ownerDepartment = matchedAssignment.ownerDepartment || matchedAssignment.department;
          submission.isCommon = Boolean(matchedAssignment.isCommon);
          submission.appliesTo = Array.isArray(matchedAssignment.appliesTo)
            ? [...matchedAssignment.appliesTo]
            : [];
          submission.teachingDeptCode =
            matchedAssignment.teachingDeptCode || (submission.isCommon ? BSH_CODE : '');
          submission.branchVariants = Array.isArray(matchedAssignment.branchVariants)
            ? matchedAssignment.branchVariants.map((v) => ({
                departmentId: v.departmentId,
                courseCode: v.courseCode,
                courseTitle: v.courseTitle,
              }))
            : [];
          if (matchedAssignment.reviewerHodId || matchedAssignment.assignedBy) {
            submission.reviewerHodId =
              matchedAssignment.reviewerHodId || matchedAssignment.assignedBy;
          }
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
        isCommon: matchedAssignment ? Boolean(matchedAssignment.isCommon) : false,
        appliesTo:
          matchedAssignment?.isCommon && Array.isArray(matchedAssignment.appliesTo)
            ? [...matchedAssignment.appliesTo]
            : [],
        teachingDeptCode: matchedAssignment?.teachingDeptCode || deptMeta?.code || '',
        branchVariants:
          matchedAssignment?.isCommon && Array.isArray(matchedAssignment.branchVariants)
            ? matchedAssignment.branchVariants.map((v) => ({
                departmentId: v.departmentId,
                courseCode: v.courseCode,
                courseTitle: v.courseTitle,
              }))
            : [],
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

    const fallbackHodBranch =
      !req.query.branch &&
      req.user?.role === 'hod' &&
      req.user?.department &&
      !isTeachingDepartment(req.user.department)
        ? req.user.department
        : '';
    const branchId = getCanonicalDeptId(req.query.branch || fallbackHodBranch);
    if (branchId && submission.isCommon && Array.isArray(submission.branchVariants)) {
      const variant = submission.branchVariants.find(
        (v) => getCanonicalDeptId(v.departmentId) === branchId
      );
      if (variant) {
        const resolved = submission.toObject ? submission.toObject() : { ...submission };
        resolved.courseCode = variant.courseCode || resolved.courseCode;
        resolved.courseTitle = variant.courseTitle || resolved.courseTitle;
        resolved.syllabusData = {
          ...(resolved.syllabusData || {}),
          code: variant.courseCode || resolved.syllabusData?.code || resolved.courseCode,
          title: variant.courseTitle || resolved.syllabusData?.title || resolved.courseTitle,
        };
        return res.json(resolved);
      }
    }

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
    const { category, deptId, sem, schemeId, courseCode } = req.query;
    const query = {
      department: deptId,
      semester: Number(sem),
    };
    if (courseCode) query.courseCode = String(courseCode).trim();
    else query.facultyId = req.user._id;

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
    }).select('_id department departmentName semester schemeId courseCode facultyId status');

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

function validateAndNormalizeBranchVariants(rawApplies, rawVariants, validTargetIds, courseCode) {
  if (!Array.isArray(rawApplies) || rawApplies.length === 0) {
    return {
      error: `Common subject ${courseCode} requires at least one target branch in appliesTo.`,
    };
  }

  const normalizedAppliesTo = [];
  const seenTargets = new Set();
  for (const rawTarget of rawApplies) {
    const canonTarget = getCanonicalDeptId(rawTarget);
    if (!canonTarget || !validTargetIds.includes(canonTarget)) {
      return {
        error: `Invalid target branch departmentId "${rawTarget}" for common subject ${courseCode}.`,
      };
    }
    if (!seenTargets.has(canonTarget)) {
      seenTargets.add(canonTarget);
      normalizedAppliesTo.push(canonTarget);
    }
  }

  if (!Array.isArray(rawVariants)) {
    return {
      error: `Common subject ${courseCode} requires branchVariants for every applicable branch.`,
    };
  }

  const variantsByDept = new Map();
  const seenVariantCodes = new Set();
  for (const v of rawVariants) {
    const vDept = getCanonicalDeptId(v?.departmentId);
    if (!vDept || !validTargetIds.includes(vDept)) {
      return {
        error: `Invalid departmentId "${v?.departmentId || ''}" in branchVariants for ${courseCode}.`,
      };
    }
    if (!seenTargets.has(vDept)) {
      return {
        error: `branchVariants contains "${vDept}" which is not in appliesTo for ${courseCode}.`,
      };
    }
    if (variantsByDept.has(vDept)) {
      return {
        error: `Duplicate branchVariants entry for "${vDept}" in ${courseCode}.`,
      };
    }
    const vCode = String(v?.courseCode || '').trim().toUpperCase();
    const vTitle = String(v?.courseTitle || '').trim();
    if (!vCode || !vTitle) {
      return {
        error: `branchVariants for "${vDept}" must include non-empty courseCode and courseTitle.`,
      };
    }
    if (seenVariantCodes.has(vCode)) {
      return {
        error: `Duplicate variant course code "${vCode}" within assignment ${courseCode}.`,
      };
    }
    seenVariantCodes.add(vCode);
    variantsByDept.set(vDept, {
      departmentId: vDept,
      courseCode: vCode,
      courseTitle: vTitle,
    });
  }

  for (const targetId of normalizedAppliesTo) {
    if (!variantsByDept.has(targetId)) {
      return {
        error: `Missing branchVariants entry for target branch "${targetId}" in ${courseCode}.`,
      };
    }
  }

  return {
    appliesTo: normalizedAppliesTo,
    branchVariants: normalizedAppliesTo.map((targetId) => variantsByDept.get(targetId)),
  };
}

// POST /api/syllabus/hod/assignments - Assign one or more subjects to one approved faculty
router.post('/hod/assignments', requireAuth, requireHOD, async (req, res) => {
  try {
    const {
      category = 'ug',
      department: reqDept,
      scheme,
      schemeId,
      year,
      semester,
      facultyId,
      courses,
      appliesTo: topAppliesTo,
      branchVariants: topBranchVariants,
      isCommon: reqIsCommon,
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
    const isCommonDept = isTeachingDepartment(resolvedDept.id);
    if (reqIsCommon === true && !isCommonDept) {
      return res.status(400).json({
        message: `Only a common teaching department (${BSH_NAME}) can create common subject assignments.`,
      });
    }

    const validTargetIds =
      cat === 'pg'
        ? ALL_DEPARTMENTS.filter((d) => d.id.startsWith('pg-')).map((d) => d.id)
        : UG_BRANCH_IDS;

    const normalizedCourses = [];
    const seenCodes = new Set();
    for (const row of courses) {
      const courseCode = String(row?.courseCode || '').trim().toUpperCase();
      const courseTitle = String(row?.courseTitle || '').trim();
      if (!courseCode || !courseTitle) {
        return res.status(400).json({ message: 'Every subject row must include both courseCode and courseTitle.' });
      }
      if (seenCodes.has(courseCode)) {
        return res.status(400).json({ message: `Duplicate course code in request: ${courseCode}.` });
      }
      seenCodes.add(courseCode);

      let normalizedAppliesTo = [];
      let normalizedBranchVariants = [];

      if (isCommonDept) {
        const rawApplies = row?.appliesTo ?? topAppliesTo;
        const rawVariants = row?.branchVariants ?? topBranchVariants;
        const validated = validateAndNormalizeBranchVariants(
          rawApplies,
          rawVariants,
          validTargetIds,
          courseCode
        );
        if (validated.error) {
          return res.status(400).json({ message: validated.error });
        }
        normalizedAppliesTo = validated.appliesTo;
        normalizedBranchVariants = validated.branchVariants;
      }

      const rawCredits = row?.credits;
      const parsedCredits =
        rawCredits !== undefined && rawCredits !== '' && rawCredits !== null && !isNaN(Number(rawCredits))
          ? Number(rawCredits)
          : undefined;

      normalizedCourses.push({
        courseCode,
        courseTitle,
        ltp: row?.ltp !== undefined ? String(row.ltp).trim() : '',
        credits: parsedCredits,
        appliesTo: normalizedAppliesTo,
        branchVariants: normalizedBranchVariants,
      });
    }

    const existingList = await CourseAssignment.find({
      category: cat,
      schemeId: normSchemeId,
      semester: semNum,
      courseCode: { $in: Array.from(seenCodes) },
    });

    const deptMeta = getDeptMetaById(resolvedDept.id);
    const defaultTeachingCode = isCommonDept
      ? BSH_CODE
      : deptMeta?.code || resolvedDept.id.toUpperCase();

    const created = [];
    const skipped = [];

    for (const c of normalizedCourses) {
      const existing = existingList.find(
        (ex) =>
          ex.courseCode === c.courseCode &&
          (doDepartmentsMatch(ex.department, resolvedDept.id) ||
            doDepartmentsMatch(ex.departmentName, resolvedDept.id))
      );

      if (existing) {
        skipped.push({
          courseCode: c.courseCode,
          courseTitle: c.courseTitle,
          reason: `already assigned to ${existing.facultyName || 'another faculty'}; use Reassign`,
        });
        continue;
      }

      try {
        const createdDoc = await CourseAssignment.create({
          category: cat,
          department: resolvedDept.id,
          departmentName: resolvedDept.name || resolvedDept.id,
          scheme: normScheme,
          schemeId: normSchemeId,
          year: Number(year) || Math.ceil(semNum / 2),
          semester: semNum,
          courseCode: c.courseCode,
          courseTitle: c.courseTitle,
          ltp: c.ltp,
          credits: c.credits,
          ownerDepartment: resolvedDept.id,
          isCommon: isCommonDept,
          appliesTo: isCommonDept ? c.appliesTo : [],
          teachingDeptCode: defaultTeachingCode,
          branchVariants: isCommonDept ? c.branchVariants : [],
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
            category: cat,
            schemeId: normSchemeId,
            semester: semNum,
            courseCode: c.courseCode,
          });
          skipped.push({
            courseCode: c.courseCode,
            courseTitle: c.courseTitle,
            reason: `already assigned to ${dup?.facultyName || 'another faculty'}; use Reassign`,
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

// PATCH /api/syllabus/hod/assignments/:id/variants - Update branch variants for a common subject
router.patch('/hod/assignments/:id/variants', requireAuth, requireHOD, async (req, res) => {
  try {
    const { id } = req.params;
    const { appliesTo, branchVariants } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid assignment ID.' });
    }

    const assignment = await CourseAssignment.findById(id);
    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    if (!assignment.isCommon && !isTeachingDepartment(assignment.ownerDepartment || assignment.department)) {
      return res.status(400).json({ message: 'Branch variants are only applicable to common subjects.' });
    }

    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, assignment.department) ||
      doDepartmentsMatch(req.user.department, assignment.departmentName);
    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you can only edit assignments in your own department.`,
      });
    }

    const validTargetIds =
      assignment.category === 'pg'
        ? ALL_DEPARTMENTS.filter((d) => d.id.startsWith('pg-')).map((d) => d.id)
        : UG_BRANCH_IDS;

    const validated = validateAndNormalizeBranchVariants(
      appliesTo,
      branchVariants,
      validTargetIds,
      assignment.courseCode
    );
    if (validated.error) {
      return res.status(400).json({ message: validated.error });
    }

    assignment.appliesTo = validated.appliesTo;
    assignment.branchVariants = validated.branchVariants;
    await assignment.save();

    const candidateSubs = await SyllabusSubmission.find({
      facultyId: assignment.facultyId,
      semester: assignment.semester,
    });
    const submission = findMatchingSubmissionForAssignment(assignment, candidateSubs);
    if (submission) {
      submission.appliesTo = validated.appliesTo;
      submission.branchVariants = validated.branchVariants;
      await submission.save();
    }

    res.json({
      success: true,
      assignment: {
        ...assignment.toObject(),
        status: submission ? submission.status : 'not_started',
        submissionId: submission ? submission._id : null,
      },
      message: `Branch codes and titles updated for ${assignment.courseCode}.`,
    });
  } catch (err) {
    console.error('Error updating common branch variants:', err);
    res.status(500).json({ message: err.message || 'Error updating branch variants.' });
  }
});

// PATCH /api/syllabus/hod/common-preview/:submissionId - Allow HOD to edit BSH/common subject (or branch variant) in preview
router.patch('/hod/common-preview/:submissionId', requireAuth, requireHOD, async (req, res) => {
  try {
    const { submissionId } = req.params;
    const { branch, courseCode, courseTitle, syllabusData } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(submissionId)) {
      return res.status(400).json({ message: 'Invalid submission ID.' });
    }

    const submission = await SyllabusSubmission.findById(submissionId);
    if (!submission) {
      return res.status(404).json({ message: 'Course submission not found.' });
    }

    const isCommonSub =
      Boolean(submission.isCommon) ||
      isTeachingDepartment(submission.ownerDepartment || submission.department);
    if (!isCommonSub) {
      return res.status(403).json({
        message: 'Only BSH (common) subjects can be edited from the official preview.',
      });
    }

    const trimmedCode = String(courseCode || '').trim().toUpperCase();
    const trimmedTitle = String(courseTitle || '').trim();
    if (!trimmedCode || !trimmedTitle) {
      return res.status(400).json({ message: 'Course Code and Course Title are required.' });
    }

    const isBshHod =
      req.user.role === 'admin' || isTeachingDepartment(req.user.department);
    const reqBranchId = branch ? getCanonicalDeptId(branch) : '';

    if (!isBshHod) {
      const targetBranchId = getCanonicalDeptId(req.user.department);
      if (!targetBranchId) {
        return res.status(403).json({ message: 'Department not resolved for your HOD account.' });
      }
      if (reqBranchId && reqBranchId !== targetBranchId) {
        return res.status(403).json({
          message: 'Permission denied: you can only edit your own branch code and title.',
        });
      }
      const applies = (submission.appliesTo || []).map(getCanonicalDeptId);
      if (!applies.includes(targetBranchId)) {
        return res.status(403).json({
          message: 'This common subject does not apply to your department.',
        });
      }

      const nextVariants = (submission.branchVariants || []).map((v) => ({
        departmentId: getCanonicalDeptId(v.departmentId),
        courseCode: String(v.courseCode || '').trim().toUpperCase(),
        courseTitle: String(v.courseTitle || '').trim(),
      }));
      const duplicateOther = nextVariants.find(
        (v) => v.departmentId !== targetBranchId && v.courseCode === trimmedCode
      );
      if (duplicateOther) {
        return res.status(400).json({
          message: `Duplicate course code "${trimmedCode}" already used by branch "${duplicateOther.departmentId}".`,
        });
      }

      const idx = nextVariants.findIndex((v) => v.departmentId === targetBranchId);
      if (idx >= 0) {
        nextVariants[idx] = {
          departmentId: targetBranchId,
          courseCode: trimmedCode,
          courseTitle: trimmedTitle,
        };
      } else {
        nextVariants.push({
          departmentId: targetBranchId,
          courseCode: trimmedCode,
          courseTitle: trimmedTitle,
        });
      }

      submission.branchVariants = nextVariants;
      await submission.save();

      const relatedAssignments = await CourseAssignment.find({
        facultyId: submission.facultyId,
        semester: submission.semester,
        isCommon: true,
      });
      for (const a of relatedAssignments) {
        if (findMatchingSubmissionForAssignment(a, [submission])) {
          a.branchVariants = nextVariants;
          await a.save();
        }
      }

      const resolvedObj = submission.toObject ? submission.toObject() : { ...submission };
      resolvedObj.courseCode = trimmedCode;
      resolvedObj.courseTitle = trimmedTitle;
      resolvedObj.syllabusData = {
        ...(resolvedObj.syllabusData || {}),
        code: trimmedCode,
        title: trimmedTitle,
      };
      return res.json({
        success: true,
        submission: resolvedObj,
        message: `Updated ${targetBranchId.toUpperCase()} course details to ${trimmedCode} — ${trimmedTitle}.`,
      });
    }

    // BSH HOD (or Admin): if targeting a specific branch, update that variant; otherwise update base common submission
    if (reqBranchId && !isTeachingDepartment(reqBranchId)) {
      const nextVariants = (submission.branchVariants || []).map((v) => ({
        departmentId: getCanonicalDeptId(v.departmentId),
        courseCode: String(v.courseCode || '').trim().toUpperCase(),
        courseTitle: String(v.courseTitle || '').trim(),
      }));
      const idx = nextVariants.findIndex((v) => v.departmentId === reqBranchId);
      if (idx >= 0) {
        nextVariants[idx] = {
          departmentId: reqBranchId,
          courseCode: trimmedCode,
          courseTitle: trimmedTitle,
        };
      } else {
        nextVariants.push({
          departmentId: reqBranchId,
          courseCode: trimmedCode,
          courseTitle: trimmedTitle,
        });
      }
      submission.branchVariants = nextVariants;
      await submission.save();

      const relatedAssignments = await CourseAssignment.find({
        facultyId: submission.facultyId,
        semester: submission.semester,
        isCommon: true,
      });
      for (const a of relatedAssignments) {
        if (findMatchingSubmissionForAssignment(a, [submission])) {
          a.branchVariants = nextVariants;
          await a.save();
        }
      }

      const resolvedObj = submission.toObject ? submission.toObject() : { ...submission };
      resolvedObj.courseCode = trimmedCode;
      resolvedObj.courseTitle = trimmedTitle;
      resolvedObj.syllabusData = {
        ...(resolvedObj.syllabusData || {}),
        code: trimmedCode,
        title: trimmedTitle,
      };
      return res.json({
        success: true,
        submission: resolvedObj,
        message: `Updated ${reqBranchId.toUpperCase()} variant to ${trimmedCode} — ${trimmedTitle}.`,
      });
    }

    const oldCode = submission.courseCode;
    const baseData =
      syllabusData && typeof syllabusData === 'object'
        ? isScheme2026Id(submission.schemeId)
          ? normalizeSyllabus2026(syllabusData)
          : syllabusData
        : submission.syllabusData || {};
    submission.courseCode = trimmedCode;
    submission.courseTitle = trimmedTitle;
    submission.syllabusData = {
      ...baseData,
      code: trimmedCode,
      title: trimmedTitle,
    };
    await submission.save();

    const relatedAssignments = await CourseAssignment.find({
      facultyId: submission.facultyId,
      semester: submission.semester,
      isCommon: true,
    });
    const matchedAssignment = relatedAssignments.find(
      (a) => String(a.courseCode || '').trim().toUpperCase() === String(oldCode || '').trim().toUpperCase()
    );
    if (matchedAssignment) {
      matchedAssignment.courseTitle = trimmedTitle;
      if (trimmedCode !== oldCode) {
        matchedAssignment.courseCode = trimmedCode;
      }
      try {
        await matchedAssignment.save();
      } catch {
        // Ignore unique index collision if another assignment already holds trimmedCode
      }
    }

    res.json({
      success: true,
      submission,
      message: `Updated common subject ${trimmedCode} — ${trimmedTitle}.`,
    });
  } catch (err) {
    console.error('Error updating common subject in preview:', err);
    res.status(500).json({ message: err.message || 'Error updating common subject.' });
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
    }).select('_id department departmentName semester schemeId courseCode facultyId status');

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

    let submissions = await SyllabusSubmission.find(filter)
      .populate('facultyId', 'name email department')
      .sort({ semester: 1, courseCode: 1 });

    if (dept && !isTeachingDepartment(dept)) {
      submissions = submissions.filter(
        (s) => !(s.isCommon && isTeachingDepartment(s.ownerDepartment || s.department))
      );
    }

    res.json(submissions);
  } catch (err) {
    console.error('Error loading HOD submissions:', err);
    res.status(500).json({ message: 'Error loading department submissions.' });
  }
});

// GET /api/syllabus/hod/common-courses - Approved common courses applicable to branch HOD
router.get('/hod/common-courses', requireAuth, requireHOD, async (req, res) => {
  try {
    const { category = 'ug', schemeId, semester, year, department } = req.query;
    const rawDept = department || req.user.department;
    const targetDeptId = getCanonicalDeptId(rawDept);

    if (!targetDeptId || isTeachingDepartment(targetDeptId)) {
      return res.json([]);
    }

    const filter = {
      isCommon: true,
      status: 'approved_by_hod',
    };
    if (category && category !== 'all') filter.category = category;
    if (schemeId && schemeId !== 'all') filter.schemeId = schemeId;
    if (semester && semester !== 'all' && !isNaN(Number(semester))) {
      filter.semester = Number(semester);
    } else if (year && year !== 'all' && !isNaN(Number(year))) {
      const yr = Number(year);
      const sems = yr === 1 ? [1, 2] : yr === 2 ? [3, 4] : yr === 4 ? [7, 8] : [5, 6];
      filter.semester = { $in: sems };
    }

    const commonSubs = await SyllabusSubmission.find(filter)
      .populate('facultyId', 'name email department')
      .sort({ semester: 1, courseCode: 1 });

    const applicable = commonSubs
      .filter((sub) => {
        if (!isTeachingDepartment(sub.ownerDepartment || sub.department)) return false;
        const targets = Array.isArray(sub.appliesTo) ? sub.appliesTo : [];
        return targets.some((t) => getCanonicalDeptId(t) === targetDeptId);
      })
      .map((sub) => {
        const variant = (sub.branchVariants || []).find(
          (v) => getCanonicalDeptId(v.departmentId) === targetDeptId
        );
        const resolvedCode = (variant && variant.courseCode) || sub.courseCode;
        const resolvedTitle = (variant && variant.courseTitle) || sub.courseTitle;
        const teachingDept = sub.teachingDeptCode || BSH_CODE;

        return {
          _id: sub._id,
          category: sub.category,
          department: targetDeptId,
          ownerDepartment: sub.ownerDepartment || BSH_ID,
          teachingDeptCode: teachingDept,
          teachingDept,
          isCommon: true,
          scheme: sub.scheme,
          schemeId: sub.schemeId,
          year: sub.year,
          semester: sub.semester,
          courseCode: resolvedCode,
          courseTitle: resolvedTitle,
          baseCourseCode: sub.courseCode,
          baseCourseTitle: sub.courseTitle,
          facultyId: sub.facultyId,
          facultyName: sub.facultyName,
          facultyEmail: sub.facultyEmail,
          status: sub.status,
          syllabusData: {
            ...sub.syllabusData,
            code: resolvedCode,
            title: resolvedTitle,
            teachingDept,
          },
        };
      })
      .sort((a, b) => Number(a.semester) - Number(b.semester) || (a.courseCode || '').localeCompare(b.courseCode || ''));

    res.json(applicable);
  } catch (err) {
    console.error('Error loading common courses:', err);
    res.status(500).json({ message: 'Error loading common courses.' });
  }
});

function isSubmissionAuthorizedForHod(reqUser, submission) {
  if (reqUser.role === 'admin') return true;
  if (submission.reviewerHodId) {
    return String(submission.reviewerHodId) === String(reqUser._id);
  }
  return (
    doDepartmentsMatch(reqUser.department, submission.department) ||
    doDepartmentsMatch(reqUser.department, submission.departmentName)
  );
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

    if (
      isTeachingDepartment(department) ||
      isTeachingDepartment(departmentName) ||
      (req.user.role !== 'admin' && isTeachingDepartment(req.user.department))
    ) {
      return res.status(403).json({
        message: 'Common teaching departments do not compile department syllabus books. Branch HODs import common subjects into their branch books.',
      });
    }

    const canonicalDeptId = resolveCanonicalDepartment(department, category).id;
    const isYearWise = semester === 'all' || semester === 0 || semester === '0' || Array.isArray(req.body.semesters);
    const yrNum = Number(year) || 1;
    const semsForYear = yrNum === 1 ? [1, 2] : yrNum === 2 ? [3, 4] : yrNum === 4 ? [7, 8] : [5, 6];
    const targetSemesters = Array.isArray(req.body.semesters) && req.body.semesters.length > 0
      ? req.body.semesters.map(Number)
      : isYearWise
        ? semsForYear
        : [Number(semester)];

    // Validate optional commonSubmissionIds
    const hasCommonParam = req.body.commonSubmissionIds !== undefined;
    let commonDocs = [];
    if (hasCommonParam) {
      if (!Array.isArray(req.body.commonSubmissionIds)) {
        return res.status(400).json({ message: 'commonSubmissionIds must be an array.' });
      }
      const uniqueCommonIds = Array.from(new Set(req.body.commonSubmissionIds.map(String)));
      for (const cid of uniqueCommonIds) {
        if (!mongoose.Types.ObjectId.isValid(cid)) {
          return res.status(400).json({ message: `Invalid common submission ID: ${cid}` });
        }
      }
      if (uniqueCommonIds.length > 0) {
        commonDocs = await SyllabusSubmission.find({ _id: { $in: uniqueCommonIds } }).sort({
          semester: 1,
          courseCode: 1,
        });
        if (commonDocs.length !== uniqueCommonIds.length) {
          return res.status(400).json({ message: 'One or more selected common subjects were not found.' });
        }
        for (const c of commonDocs) {
          if (c.status !== 'approved_by_hod') {
            return res.status(400).json({
              message: `Common subject ${c.courseCode} must be approved by its HOD before importing.`,
            });
          }
          if (!c.isCommon || !isTeachingDepartment(c.ownerDepartment || c.department)) {
            return res.status(400).json({
              message: `Submission ${c.courseCode} is not a common teaching-department course.`,
            });
          }
          if (category && c.category && c.category !== category) {
            return res.status(400).json({
              message: `Common subject ${c.courseCode} category (${c.category}) does not match book category (${category}).`,
            });
          }
          if (schemeId && c.schemeId && String(c.schemeId) !== String(schemeId)) {
            return res.status(400).json({
              message: `Common subject ${c.courseCode} belongs to scheme ${c.schemeId}, not ${schemeId}.`,
            });
          }
          if (!targetSemesters.includes(Number(c.semester))) {
            return res.status(400).json({
              message: `Common subject ${c.courseCode} (Semester ${c.semester}) does not belong to target semester(s) ${targetSemesters.join(', ')}.`,
            });
          }
          const appliesToTarget = (c.appliesTo || []).some(
            (d) => getCanonicalDeptId(d) === canonicalDeptId
          );
          if (!appliesToTarget) {
            return res.status(400).json({
              message: `Common subject ${c.courseCode} does not apply to department ${department}.`,
            });
          }
        }
      }
    }

    // 1. Fetch courses approved by HOD for this department + semester(s)
    const explicitEmptyOwnWithCommon =
      Array.isArray(req.body.selectedCodes) &&
      req.body.selectedCodes.length === 0 &&
      commonDocs.length > 0;

    let approvedCourses = [];
    if (!explicitEmptyOwnWithCommon) {
      const filter = {
        ...(buildDepartmentFilter(department) || {}),
        status: 'approved_by_hod',
      };
      if (Array.isArray(req.body.selectedCodes) && req.body.selectedCodes.length > 0) {
        filter.courseCode = { $in: req.body.selectedCodes };
      }
      if (isYearWise) {
        filter.semester = { $in: targetSemesters };
      } else {
        filter.semester = Number(semester);
      }
      approvedCourses = await SyllabusSubmission.find(filter).sort({ semester: 1, courseCode: 1 });
      approvedCourses = approvedCourses.filter(
        (c) => !(c.isCommon && isTeachingDepartment(c.ownerDepartment || c.department))
      );
    }

    if (approvedCourses.length === 0 && commonDocs.length === 0) {
      return res.status(400).json({
        message: 'No approved course syllabi found for the selected semester(s). Please approve faculty submissions first.',
      });
    }

    const is2026Book = isScheme2026Id(schemeId);
    const ownCourseIds = approvedCourses.map((c) => c._id);
    const ownMerged = approvedCourses.map((c) => {
      const base = {
        ...c.syllabusData,
        semester: c.semester,
        courseCode: c.courseCode,
        code: c.courseCode,
        courseTitle: c.courseTitle,
        title: c.courseTitle,
      };
      if (!is2026Book) return base;
      const ownerId = c.ownerDepartment || c.department;
      const ownerMeta = getDeptMetaById(ownerId);
      return {
        ...base,
        schemeId: c.schemeId || schemeId,
        ownerDepartment: ownerId,
        teachingDeptName:
          ownerMeta?.name || c.departmentName || departmentName || '',
      };
    });

    const importedCommon = [];
    const commonMerged = commonDocs.map((c) => {
      const variant = (c.branchVariants || []).find(
        (v) => getCanonicalDeptId(v.departmentId) === canonicalDeptId
      );
      const resolvedCode = (variant && variant.courseCode) || c.courseCode;
      const resolvedTitle = (variant && variant.courseTitle) || c.courseTitle;
      const resolvedTeachingDept = c.teachingDeptCode || BSH_CODE;
      const ownerMeta = getDeptMetaById(c.ownerDepartment || BSH_ID);

      importedCommon.push({
        submissionId: c._id,
        courseCode: resolvedCode,
        ownerDepartment: c.ownerDepartment || BSH_ID,
      });

      const baseCommon = {
        ...c.syllabusData,
        semester: c.semester,
        courseCode: resolvedCode,
        code: resolvedCode,
        courseTitle: resolvedTitle,
        title: resolvedTitle,
        teachingDept: resolvedTeachingDept,
        isCommon: true,
        ownerDepartment: c.ownerDepartment || BSH_ID,
      };
      if (!is2026Book) return baseCommon;
      return {
        ...baseCommon,
        schemeId: c.schemeId || schemeId,
        teachingDeptName: ownerMeta?.name || c.departmentName || BSH_NAME,
      };
    });

    const courseIds = [...ownCourseIds, ...commonDocs.map((c) => c._id)];
    const mergedData = [...ownMerged, ...commonMerged].sort(
      (a, b) => Number(a.semester) - Number(b.semester)
    );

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
      book.importedCommon = importedCommon;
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
        importedCommon,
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
      message: `Successfully compiled ${totalCourses} subjects${importedCommon.length > 0 ? ` (including ${importedCommon.length} common)` : ''} with pre-content into Department Syllabus Book.`,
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

    if (
      isTeachingDepartment(book.department) ||
      isTeachingDepartment(book.departmentName) ||
      (req.user.role !== 'admin' && isTeachingDepartment(req.user.department))
    ) {
      return res.status(403).json({
        message: 'Common teaching departments do not submit syllabus books to Admin.',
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
    isTeachingDepartment,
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
      isTeachingDepartment,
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
