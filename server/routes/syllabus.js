const express = require('express');
const mongoose = require('mongoose');
const SyllabusSubmission = require('../models/SyllabusSubmission');
const DepartmentBook = require('../models/DepartmentBook');
const CourseAssignment = require('../models/CourseAssignment');
const User = require('../models/User');
const { requireAuth, requireHOD, requireAdmin } = require('../middleware/auth');
const {
  ALL_DEPARTMENTS,
  getCanonicalDeptId,
  doDepartmentsMatch,
  isTeachingDepartment,
} = require('../utils/deptHelper');

const router = express.Router();

function resolveCanonicalDepartment(rawDept, category = 'ug') {
  const input = String(rawDept || '').trim();
  if (!input) return { id: '', name: '', code: '' };

  const catList = ALL_DEPARTMENTS.filter((d) =>
    category === 'pg' ? d.id.startsWith('pg-') : !d.id.startsWith('pg-')
  );

  const matchInCat = catList.find(
    (d) =>
      doDepartmentsMatch(d.id, input) ||
      doDepartmentsMatch(d.name, input) ||
      doDepartmentsMatch(d.code, input)
  );
  if (matchInCat) return { id: matchInCat.id, name: matchInCat.name, code: matchInCat.code };

  const matchAny = ALL_DEPARTMENTS.find(
    (d) =>
      doDepartmentsMatch(d.id, input) ||
      doDepartmentsMatch(d.name, input) ||
      doDepartmentsMatch(d.code, input)
  );
  if (matchAny) return { id: matchAny.id, name: matchAny.name, code: matchAny.code };

  return { id: input.toLowerCase(), name: input, code: input.toUpperCase() };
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
      submission = await SyllabusSubmission.findOne({
        facultyId: req.user._id,
        department,
        semester,
        courseCode: trimmedCode,
      });
    }

    let finalCourseCode = trimmedCode;
    let finalCourseTitle = courseTitle || 'Untitled Course';
    let finalSyllabusData = syllabusData;
    let assignmentCommonMeta = null;

    // Assignment enforcement: a faculty creating a NEW submission must have an HOD assignment
    if (!submission && req.user.role === 'faculty') {
      const upperCode = trimmedCode.toUpperCase();
      const assignFilter = {
        facultyId: req.user._id,
        category,
        semester: Number(semester),
        courseCode: upperCode,
      };
      if (schemeId) {
        assignFilter.schemeId = schemeId;
      }

      const candidateAssignments = await CourseAssignment.find(assignFilter);
      const matchedAssignment = candidateAssignments.find(
        (a) =>
          doDepartmentsMatch(a.department, department) ||
          doDepartmentsMatch(a.departmentName, department) ||
          (departmentName && doDepartmentsMatch(a.department, departmentName))
      );

      if (!matchedAssignment) {
        return res.status(403).json({
          message: 'This subject is not assigned to you. Only your HOD can assign subjects.',
        });
      }

      finalCourseCode = matchedAssignment.courseCode;
      finalCourseTitle = matchedAssignment.courseTitle;
      finalSyllabusData = {
        ...syllabusData,
        code: matchedAssignment.courseCode,
        title: matchedAssignment.courseTitle,
      };
      assignmentCommonMeta = {
        ownerDepartment: matchedAssignment.ownerDepartment || matchedAssignment.department || department,
        isCommon: Boolean(matchedAssignment.isCommon),
        appliesTo: Array.isArray(matchedAssignment.appliesTo) ? matchedAssignment.appliesTo : [],
        teachingDeptCode: matchedAssignment.teachingDeptCode || '',
        reviewerHodId: matchedAssignment.reviewerHodId || matchedAssignment.assignedBy || undefined,
      };
    }

    const newStatus = submitToHOD ? 'submitted_to_hod' : submission?.status === 'revision_requested' ? 'revision_requested' : 'draft';

    if (submission) {
      submission.category = category;
      submission.departmentName = departmentName || submission.departmentName;
      submission.scheme = scheme || submission.scheme;
      submission.schemeId = schemeId || submission.schemeId;
      submission.year = year;
      submission.courseCode = trimmedCode;
      submission.courseTitle = courseTitle || submission.courseTitle;
      submission.syllabusData = syllabusData;
      submission.status = newStatus;
      if (submitToHOD) {
        submission.submittedAt = new Date();
        submission.hodRemarks = ''; // reset remarks on fresh submission
      }
      await submission.save();
    } else {
      const resolvedOwnerDept =
        assignmentCommonMeta?.ownerDepartment ||
        (req.user.role === 'hod' && isTeachingDepartment(department)
          ? resolveCanonicalDepartment(department, category).id
          : department);
      const resolvedIsCommon =
        assignmentCommonMeta ? assignmentCommonMeta.isCommon : false;
      const resolvedAppliesTo =
        assignmentCommonMeta ? assignmentCommonMeta.appliesTo : [];
      const resolvedTeachingDeptCode =
        assignmentCommonMeta ? assignmentCommonMeta.teachingDeptCode : '';
      const resolvedReviewerHodId =
        assignmentCommonMeta?.reviewerHodId || undefined;

      submission = await SyllabusSubmission.create({
        category,
        department,
        departmentName: departmentName || '',
        scheme,
        schemeId,
        year,
        semester,
        courseCode: finalCourseCode,
        courseTitle: finalCourseTitle,
        facultyId: req.user._id,
        facultyName: req.user.name,
        facultyEmail: req.user.email,
        syllabusData: finalSyllabusData,
        status: newStatus,
        submittedAt: submitToHOD ? new Date() : null,
        ownerDepartment: resolvedOwnerDept,
        isCommon: resolvedIsCommon,
        appliesTo: resolvedAppliesTo,
        teachingDeptCode: resolvedTeachingDeptCode,
        reviewerHodId: resolvedReviewerHodId,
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
      filter.$or = [
        { department: new RegExp(`^${deptId}$`, 'i') },
        { departmentName: new RegExp(deptId, 'i') },
      ];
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
      });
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

    const allowOtherDepartment = Boolean(req.body?.allowOtherDepartment);
    const facultyIsSameDept = doDepartmentsMatch(req.user.department, faculty.department);

    if (
      req.user.role !== 'admin' &&
      !facultyIsSameDept &&
      !allowOtherDepartment
    ) {
      return res.status(400).json({
        message: `Faculty member belongs to "${faculty.department || 'another department'}", not "${req.user.department}". Enable "Include faculty from other departments" to assign across departments.`,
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

    const isTeachingHod = isTeachingDepartment(req.user.department);
    const hodDeptMeta = resolveCanonicalDepartment(req.user.department, cat);
    const serverIsCommon = isTeachingHod ? true : false;
    const serverOwnerDepartment = isTeachingHod ? hodDeptMeta.id : resolvedDept.id;
    const serverTeachingDeptCode = isTeachingHod ? hodDeptMeta.code : '';
    const serverAppliesTo = isTeachingHod && Array.isArray(req.body?.appliesTo)
      ? Array.from(
          new Set(
            req.body.appliesTo
              .map((b) => getCanonicalDeptId(b))
              .filter(Boolean)
          )
        )
      : [];
    const serverIsCrossDept = req.user.role === 'admin'
      ? !doDepartmentsMatch(resolvedDept.id, faculty.department)
      : !facultyIsSameDept;
    const serverFacultyDepartment = faculty.department || '';

    const existingList = await CourseAssignment.find({
      category: cat,
      schemeId: normSchemeId,
      semester: semNum,
      courseCode: { $in: Array.from(seenCodes) },
    });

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
          facultyId: faculty._id,
          facultyName: faculty.name,
          facultyEmail: faculty.email,
          assignedBy: req.user._id,
          assignedByName: req.user.name,
          seenByFaculty: false,
          ownerDepartment: serverOwnerDepartment,
          isCommon: serverIsCommon,
          appliesTo: serverAppliesTo,
          teachingDeptCode: serverTeachingDeptCode,
          facultyDepartment: serverFacultyDepartment,
          isCrossDepartment: serverIsCrossDept,
          reviewerHodId: req.user._id,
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
    const { facultyId } = req.body || {};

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
    const allowOtherDepartment = Boolean(req.body?.allowOtherDepartment);
    const facultyIsSameDept = doDepartmentsMatch(req.user.department, newFaculty.department);
    if (
      req.user.role !== 'admin' &&
      !facultyIsSameDept &&
      !allowOtherDepartment
    ) {
      return res.status(400).json({
        message: `Faculty member belongs to "${newFaculty.department || 'another department'}", not "${req.user.department}". Enable "Include faculty from other departments" to reassign across departments.`,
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

    if (submission) {
      submission.facultyId = newFaculty._id;
      submission.facultyName = newFaculty.name;
      submission.facultyEmail = newFaculty.email;
      submission.reviewerHodId = req.user._id;
      await submission.save();
    }

    assignment.facultyId = newFaculty._id;
    assignment.facultyName = newFaculty.name;
    assignment.facultyEmail = newFaculty.email;
    assignment.facultyDepartment = newFaculty.department || '';
    assignment.isCrossDepartment = req.user.role === 'admin'
      ? !doDepartmentsMatch(assignment.ownerDepartment || assignment.department, newFaculty.department)
      : !facultyIsSameDept;
    assignment.reviewerHodId = req.user._id;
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

// GET /api/syllabus/hod/approved-faculty - Approved faculty in HOD's department (or all if ?includeOther=true)
router.get('/hod/approved-faculty', requireAuth, requireHOD, async (req, res) => {
  try {
    const dept = req.user.department;
    const includeOther = req.query.includeOther === 'true';
    if (!dept && req.user.role !== 'admin' && !includeOther) {
      return res.json([]);
    }
    const allApproved = await User.find({ role: 'faculty', status: 'approved' })
      .select('-password')
      .sort({ approvedAt: -1, name: 1 });

    const deptApproved =
      req.user.role === 'admin' || includeOther
        ? allApproved
        : allApproved.filter((f) => doDepartmentsMatch(f.department, dept));

    res.json(deptApproved);
  } catch (err) {
    res.status(500).json({ message: 'Error loading approved faculty.' });
  }
});

// GET /api/syllabus/hod/outgoing-assignments - Own-dept faculty assigned subjects in other departments (read-only)
router.get('/hod/outgoing-assignments', requireAuth, requireHOD, async (req, res) => {
  try {
    const hodDept = req.user.department;
    if (!hodDept) {
      return res.json([]);
    }

    const allAssignments = await CourseAssignment.find({}).sort({ createdAt: -1 });
    if (allAssignments.length === 0) {
      return res.json([]);
    }

    const missingFacDeptIds = Array.from(
      new Set(
        allAssignments
          .filter((a) => !a.facultyDepartment && a.facultyId)
          .map((a) => String(a.facultyId))
      )
    );
    const facUserMap = new Map();
    if (missingFacDeptIds.length > 0) {
      const facUsers = await User.find({ _id: { $in: missingFacDeptIds } }).select('_id department');
      for (const u of facUsers) {
        facUserMap.set(String(u._id), u.department || '');
      }
    }

    const outgoing = allAssignments.filter((a) => {
      const facDept = a.facultyDepartment || facUserMap.get(String(a.facultyId)) || '';
      if (!facDept || !doDepartmentsMatch(facDept, hodDept)) return false;
      const ownerDept = a.ownerDepartment || a.department;
      return !doDepartmentsMatch(ownerDept, hodDept);
    });

    if (outgoing.length === 0) {
      return res.json([]);
    }

    const facultyIds = Array.from(new Set(outgoing.map((a) => String(a.facultyId))));
    const semesters = Array.from(new Set(outgoing.map((a) => Number(a.semester))));
    const candidateSubs = await SyllabusSubmission.find({
      facultyId: { $in: facultyIds },
      semester: { $in: semesters },
    }).select('_id department departmentName semester schemeId courseCode facultyId status');

    const enriched = outgoing.map((a) => {
      const sub = findMatchingSubmissionForAssignment(a, candidateSubs);
      const targetDeptStr = a.ownerDepartment || a.department;
      const targetMeta = ALL_DEPARTMENTS.find(
        (d) => d.id === targetDeptStr || doDepartmentsMatch(d.id, targetDeptStr)
      );
      return {
        ...a.toObject(),
        targetDepartment: {
          id: targetMeta?.id || targetDeptStr,
          code: targetMeta?.code || String(targetDeptStr || '').toUpperCase(),
          name: a.departmentName || targetMeta?.name || targetDeptStr,
        },
        status: sub ? sub.status : 'not_started',
        submissionId: sub ? sub._id : null,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Error loading outgoing assignments:', err);
    res.status(500).json({ message: 'Error loading outgoing cross-department assignments.' });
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

// GET /api/syllabus/hod/submissions - Get all faculty submissions for HOD's department
router.get('/hod/submissions', requireAuth, requireHOD, async (req, res) => {
  try {
    const { department, semester, schemeId, year } = req.query;
    const dept = department || req.user.department;
    const callerIsTeachingHod = isTeachingDepartment(req.user.department);

    // A branch HOD cannot inspect teaching-department submissions via this endpoint
    if (req.user.role === 'hod' && !callerIsTeachingHod && department && isTeachingDepartment(department)) {
      return res.json([]);
    }

    const filter = {};
    if (semester && semester !== 'all') {
      filter.semester = Number(semester);
    } else if (year) {
      const yr = Number(year);
      const sems = yr === 1 ? [1, 2] : yr === 2 ? [3, 4] : yr === 4 ? [7, 8] : [5, 6];
      filter.semester = { $in: sems };
    }
    if (schemeId) filter.schemeId = schemeId;

    const allSubs = await SyllabusSubmission.find(filter)
      .populate('facultyId', 'name email department')
      .sort({ semester: 1, courseCode: 1 });

    const filtered = allSubs.filter((s) => {
      if (req.user.role === 'hod' && !callerIsTeachingHod) {
        if (s.isCommon || isTeachingDepartment(s.ownerDepartment || s.department)) {
          return false;
        }
      }
      const isReviewerHod =
        s.reviewerHodId && String(s.reviewerHodId) === String(req.user._id);
      if (!dept) {
        return req.user.role === 'admin' || isReviewerHod;
      }
      return (
        doDepartmentsMatch(s.department, dept) ||
        doDepartmentsMatch(s.departmentName, dept) ||
        (isReviewerHod && doDepartmentsMatch(req.user.department, dept))
      );
    });

    res.json(filtered);
  } catch (err) {
    console.error('Error loading HOD submissions:', err);
    res.status(500).json({ message: 'Error loading department submissions.' });
  }
});

// GET /api/syllabus/hod/common-courses - Approved common subjects applicable to a branch HOD
router.get('/hod/common-courses', requireAuth, requireHOD, async (req, res) => {
  try {
    if (isTeachingDepartment(req.user.department)) {
      return res.json([]);
    }

    const targetDept = req.query.department || req.user.department;
    if (!targetDept || isTeachingDepartment(targetDept)) {
      return res.json([]);
    }
    const targetCanonId = getCanonicalDeptId(targetDept);

    const { category, semester, semesters, schemeId, year } = req.query;
    const filter = {
      isCommon: true,
      status: 'approved_by_hod',
    };
    if (category && category !== 'all') filter.category = category;
    if (schemeId && schemeId !== 'all') filter.schemeId = schemeId;

    if (semesters) {
      const semNums = String(semesters)
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (semNums.length > 0) filter.semester = { $in: semNums };
    } else if (semester && semester !== 'all') {
      filter.semester = Number(semester);
    } else if (year) {
      const yr = Number(year);
      const sems = yr === 1 ? [1, 2] : yr === 2 ? [3, 4] : yr === 4 ? [7, 8] : [5, 6];
      filter.semester = { $in: sems };
    }

    const commonSubs = await SyllabusSubmission.find(filter).sort({ semester: 1, courseCode: 1 });

    const applicable = commonSubs
      .filter((sub) => {
        if (!sub.appliesTo || sub.appliesTo.length === 0) return true;
        return sub.appliesTo.some(
          (b) => doDepartmentsMatch(b, targetDept) || getCanonicalDeptId(b) === targetCanonId
        );
      })
      .map((sub) => {
        const ownerDeptStr = sub.ownerDepartment || sub.department;
        const ownerCanonId = getCanonicalDeptId(ownerDeptStr);
        const ownerMeta = ALL_DEPARTMENTS.find(
          (d) => d.id === ownerDeptStr || d.id === ownerCanonId
        ) || {
          id: ownerCanonId || ownerDeptStr,
          name: sub.departmentName || ownerDeptStr,
          code: sub.teachingDeptCode || String(ownerDeptStr || '').toUpperCase(),
        };
        return {
          submissionId: sub._id,
          courseCode: sub.courseCode,
          courseTitle: sub.courseTitle,
          ownerDepartment: {
            id: ownerMeta.id,
            name: ownerMeta.name,
            code: sub.teachingDeptCode || ownerMeta.code,
          },
          semester: sub.semester,
          facultyName: sub.facultyName,
          ltp: sub.syllabusData?.ltp || '',
          credits: sub.syllabusData?.credits,
        };
      });

    res.json(applicable);
  } catch (err) {
    console.error('Error loading common courses:', err);
    res.status(500).json({ message: 'Error loading common subjects.' });
  }
});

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

    // HOD cannot review or approve their own submission
    if (
      req.user.role !== 'admin' &&
      submission.facultyId &&
      String(submission.facultyId) === String(req.user._id)
    ) {
      return res.status(403).json({
        message: 'You cannot review or approve your own syllabus submission.',
      });
    }

    // Strict reviewer & department authorization:
    // Assigning reviewer HOD or owning-department HOD can approve/reject; home HOD of cross-dept faculty cannot.
    const isReviewerHod =
      submission.reviewerHodId &&
      String(submission.reviewerHodId) === String(req.user._id);
    const isAuthorized =
      req.user.role === 'admin' ||
      isReviewerHod ||
      doDepartmentsMatch(req.user.department, submission.department) ||
      doDepartmentsMatch(req.user.department, submission.departmentName);

    if (!isAuthorized) {
      return res.status(403).json({
        message: `Permission denied: As HOD of ${req.user.department}, you only have approval and rejection permissions for your own department's syllabus or courses you assigned.`,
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
      $or: [
        { department: new RegExp(`^${department}$`, 'i') },
        { departmentName: new RegExp(department, 'i') },
      ],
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

    const skipOwnCourses =
      Array.isArray(req.body.selectedCodes) &&
      req.body.selectedCodes.length === 0 &&
      Array.isArray(req.body.commonSubmissionIds) &&
      req.body.commonSubmissionIds.length > 0;

    const approvedCourses = skipOwnCourses
      ? []
      : await SyllabusSubmission.find(filter).sort({ semester: 1, courseCode: 1 });

    // Validate optional commonSubmissionIds
    let validCommonSubs = [];
    if (req.body.commonSubmissionIds !== undefined) {
      if (!Array.isArray(req.body.commonSubmissionIds)) {
        return res.status(400).json({ message: 'commonSubmissionIds must be an array.' });
      }
      const uniqueIds = Array.from(new Set(req.body.commonSubmissionIds.map(String).filter(Boolean)));
      for (const cid of uniqueIds) {
        if (!mongoose.Types.ObjectId.isValid(cid)) {
          return res.status(400).json({ message: `Invalid common submission ID: ${cid}` });
        }
        const commonSub = await SyllabusSubmission.findById(cid);
        if (!commonSub) {
          return res.status(400).json({ message: `Common course submission not found: ${cid}` });
        }
        if (!commonSub.isCommon) {
          return res.status(400).json({ message: `Submission ${commonSub.courseCode || cid} is not a common subject.` });
        }
        if (commonSub.status !== 'approved_by_hod') {
          return res.status(400).json({ message: `Common subject ${commonSub.courseCode} must be approved by its HOD before import.` });
        }
        if (category && commonSub.category !== category) {
          return res.status(400).json({ message: `Common subject ${commonSub.courseCode} does not match category ${category}.` });
        }
        if (schemeId && commonSub.schemeId && commonSub.schemeId !== schemeId) {
          return res.status(400).json({ message: `Common subject ${commonSub.courseCode} does not match scheme ${schemeId}.` });
        }
        if (!targetSemesters.includes(Number(commonSub.semester))) {
          return res.status(400).json({ message: `Common subject ${commonSub.courseCode} (Semester ${commonSub.semester}) is outside selected semester(s).` });
        }
        if (
          Array.isArray(commonSub.appliesTo) &&
          commonSub.appliesTo.length > 0 &&
          !commonSub.appliesTo.some(
            (b) =>
              doDepartmentsMatch(b, department) ||
              (departmentName && doDepartmentsMatch(b, departmentName))
          )
        ) {
          return res.status(400).json({ message: `Common subject ${commonSub.courseCode} does not apply to department ${department}.` });
        }
        validCommonSubs.push(commonSub);
      }
    }

    if ((!approvedCourses || approvedCourses.length === 0) && validCommonSubs.length === 0) {
      return res.status(400).json({
        message: 'No approved course syllabi found for the selected semester(s). Please approve faculty submissions first.',
      });
    }

    const courseIds = approvedCourses.map((c) => c._id);
    const ownMergedData = approvedCourses.map((c) => ({
      ...c.syllabusData,
      semester: c.semester,
      courseCode: c.courseCode,
      code: c.courseCode,
      courseTitle: c.courseTitle,
      title: c.courseTitle,
    }));

    const commonMergedData = validCommonSubs.map((c) => {
      const snapshot = c.syllabusData ? JSON.parse(JSON.stringify(c.syllabusData)) : {};
      const ownerDeptId = c.ownerDepartment || c.department;
      const ownerMeta = ALL_DEPARTMENTS.find(
        (d) => d.id === ownerDeptId || doDepartmentsMatch(d.id, ownerDeptId)
      );
      const teachingDept = c.teachingDeptCode || ownerMeta?.code || String(ownerDeptId || '').toUpperCase();
      return {
        ...snapshot,
        semester: c.semester,
        courseCode: c.courseCode,
        code: c.courseCode,
        courseTitle: c.courseTitle,
        title: c.courseTitle,
        teachingDept,
        isCommon: true,
        ownerDepartment: ownerDeptId,
      };
    });

    const mergedData =
      validCommonSubs.length > 0
        ? [...ownMergedData, ...commonMergedData].sort(
            (a, b) => Number(a.semester || 0) - Number(b.semester || 0)
          )
        : ownMergedData;
    const importedCommon = validCommonSubs.map((c) => ({
      submissionId: c._id,
      courseCode: c.courseCode,
      ownerDepartment: c.ownerDepartment || c.department,
    }));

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
      book.preContent = { ...book.preContent, ...preContent };
      book.courseSubmissions = courseIds;
      book.mergedSyllabusData = mergedData;
      book.importedCommon = importedCommon;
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
        importedCommon,
        status: 'draft',
      });
    }

    const totalCount = mergedData.length;
    res.json({
      success: true,
      book,
      courseCount: totalCount,
      message: `Successfully compiled ${totalCount} subjects with pre-content into Department Syllabus Book.`,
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

// GET /api/syllabus/hod/department-book - Fetch current book for HOD
router.get('/hod/department-book', requireAuth, requireHOD, async (req, res) => {
  try {
    const { department, semester, schemeId, year } = req.query;
    const filter = {};
    if (department) {
      filter.$or = [
        { department: new RegExp(`^${department}$`, 'i') },
        { departmentName: new RegExp(department, 'i') },
      ];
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

    res.json(book || null);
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

// -------------------------------------------------------------
// GENERAL / PUBLISHED VIEW
// -------------------------------------------------------------

// GET /api/syllabus/published - View approved published book for any user
router.get('/published', requireAuth, async (req, res) => {
  try {
    const { department, semester, schemeId } = req.query;
    const filter = { status: 'approved_by_admin' };
    if (department) filter.department = department;
    if (semester) filter.semester = Number(semester);
    if (schemeId) filter.schemeId = schemeId;

    const book = await DepartmentBook.findOne(filter);
    res.json(book || null);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching published syllabus.' });
  }
});

module.exports = router;
