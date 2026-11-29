const express = require('express');
const SyllabusSubmission = require('../models/SyllabusSubmission');
const DepartmentBook = require('../models/DepartmentBook');
const User = require('../models/User');
const { requireAuth, requireHOD, requireAdmin } = require('../middleware/auth');
const { assembleBookPdf, assembleYearPdf, extractCoursePdf } = require('../utils/pdfAssembler');
const { doDepartmentsMatch } = require('../utils/deptHelper');

const router = express.Router();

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
      submission = await SyllabusSubmission.create({
        category,
        department,
        departmentName: departmentName || '',
        scheme,
        schemeId,
        year,
        semester,
        courseCode: trimmedCode,
        courseTitle: courseTitle || 'Untitled Course',
        facultyId: req.user._id,
        facultyName: req.user.name,
        facultyEmail: req.user.email,
        syllabusData,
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
// HOD ENDPOINTS (Requires role 'hod')
// -------------------------------------------------------------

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

// GET /api/syllabus/hod/approved-faculty - Approved faculty in HOD's department ONLY
router.get('/hod/approved-faculty', requireAuth, requireHOD, async (req, res) => {
  try {
    const dept = req.user.department;
    if (!dept && req.user.role !== 'admin') {
      return res.json([]);
    }
    const allApproved = await User.find({ role: 'faculty', status: 'approved' })
      .select('-password')
      .sort({ approvedAt: -1, name: 1 });

    const deptApproved = req.user.role === 'admin'
      ? allApproved
      : allApproved.filter((f) => doDepartmentsMatch(f.department, dept));

    res.json(deptApproved);
  } catch (err) {
    res.status(500).json({ message: 'Error loading approved faculty.' });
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

    const filter = {};
    if (dept) {
      // match by department code or name
      filter.$or = [
        { department: new RegExp(`^${dept}$`, 'i') },
        { departmentName: new RegExp(dept, 'i') },
      ];
    }
    if (semester && semester !== 'all') {
      filter.semester = Number(semester);
    } else if (year) {
      const yr = Number(year);
      const sems = yr === 1 ? [1, 2] : yr === 2 ? [3, 4] : yr === 4 ? [7, 8] : [5, 6];
      filter.semester = { $in: sems };
    }
    if (schemeId) filter.schemeId = schemeId;

    const submissions = await SyllabusSubmission.find(filter)
      .populate('facultyId', 'name email department')
      .sort({ semester: 1, courseCode: 1 });

    res.json(submissions);
  } catch (err) {
    console.error('Error loading HOD submissions:', err);
    res.status(500).json({ message: 'Error loading department submissions.' });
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

    // Strict department authorization: HOD can only approve/reject subjects of their own department
    const isAuthorized =
      req.user.role === 'admin' ||
      doDepartmentsMatch(req.user.department, submission.department) ||
      doDepartmentsMatch(req.user.department, submission.departmentName);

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

    // 1. Fetch courses approved by HOD for this department + semester
    const filter = {
      $or: [
        { department: new RegExp(`^${department}$`, 'i') },
        { departmentName: new RegExp(department, 'i') },
      ],
      semester: Number(semester),
      status: 'approved_by_hod',
    };
    if (Array.isArray(req.body.selectedCodes) && req.body.selectedCodes.length > 0) {
      filter.courseCode = { $in: req.body.selectedCodes };
    }

    const approvedCourses = await SyllabusSubmission.find(filter).sort({ courseCode: 1 });

    if (!approvedCourses || approvedCourses.length === 0) {
      return res.status(400).json({
        message: 'No approved course syllabi found for this semester. Please approve faculty submissions first.',
      });
    }

    const courseIds = approvedCourses.map((c) => c._id);
    const mergedData = approvedCourses.map((c) => c.syllabusData);

    // 2. Check for existing DepartmentBook
    let book = await DepartmentBook.findOne({
      department,
      semester: Number(semester),
      schemeId: schemeId || '',
    });

    if (book) {
      book.category = category;
      book.departmentName = departmentName || book.departmentName;
      book.scheme = scheme || book.scheme;
      book.academicYear = academicYear;
      book.year = year;
      book.hodId = req.user._id;
      book.hodName = req.user.name;
      book.preContent = { ...book.preContent, ...preContent };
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
        year,
        semester: Number(semester),
        hodId: req.user._id,
        hodName: req.user.name,
        preContent,
        courseSubmissions: courseIds,
        mergedSyllabusData: mergedData,
        status: 'draft',
      });
    }

    res.json({
      success: true,
      book,
      courseCount: approvedCourses.length,
      message: `Successfully compiled ${approvedCourses.length} subjects with pre-content into Department Syllabus Book.`,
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
    const { department, semester, schemeId } = req.query;
    const filter = {};
    if (department) {
      filter.$or = [
        { department: new RegExp(`^${department}$`, 'i') },
        { departmentName: new RegExp(department, 'i') },
      ];
    }
    if (semester) filter.semester = Number(semester);
    if (schemeId) filter.schemeId = schemeId;

    const book = await DepartmentBook.findOne(filter).populate('courseSubmissions');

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

// -------------------------------------------------------------
// OFFICIAL VECTOR PDF EXPORT ENDPOINTS (Archive Master Reference)
// -------------------------------------------------------------

// GET & POST /api/syllabus/export-book-pdf - Download exact BoS Vector PDF for semester (Requires Auth)
const handleExportBookPdf = async (req, res) => {
  try {
    const sem = req.query.semester || req.body?.semester || 5;
    const dept = req.query.department || req.body?.department || 'cse';
    const deptStr = String(dept).toLowerCase().trim();

    if (deptStr !== 'cse') {
      return res.status(400).json({
        message: `Archived master PDF slicing is only available for CSE AY 2026-27. For department "${dept}", please use the Print / Save as PDF button in the Merged Syllabus Book view, which formats the official curriculum directly from the live database.`,
      });
    }

    let codes = req.query.courseCodes
      ? req.query.courseCodes.split(',').map((c) => c.trim()).filter(Boolean)
      : (req.body?.selectedCodes || null);

    const isInline = req.query.view === 'inline';
    const pdfBuffer = await assembleBookPdf(sem, codes);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename="SDMCET_${String(dept).toUpperCase()}_Semester_${sem}_Official_Syllabus_Book.pdf"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Error assembling PDF book:', err);
    res.status(500).json({ message: err.message || 'Error generating official PDF book.' });
  }
};

router.get('/export-book-pdf', requireAuth, handleExportBookPdf);
router.post('/export-book-pdf', requireAuth, handleExportBookPdf);

// GET & POST /api/syllabus/export-year-pdf - Download exact BoS Vector PDF for an entire year (Requires Auth)
const handleExportYearPdf = async (req, res) => {
  try {
    const year = req.query.year || req.body?.year || 3;
    const dept = req.query.department || req.body?.department || 'cse';
    const deptStr = String(dept).toLowerCase().trim();

    if (deptStr !== 'cse') {
      return res.status(400).json({
        message: `Archived master PDF slicing is only available for CSE AY 2026-27. For department "${dept}", please use the Print / Save as PDF button in the Merged Syllabus Book view, which formats the official curriculum directly from the live database.`,
      });
    }

    let codes = req.query.courseCodes
      ? req.query.courseCodes.split(',').map((c) => c.trim()).filter(Boolean)
      : (req.body?.selectedCodes || null);

    const isInline = req.query.view === 'inline';
    const pdfBuffer = await assembleYearPdf(year, codes);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename="SDMCET_${String(dept).toUpperCase()}_Year_${year}_Official_Syllabus_Book.pdf"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Error assembling Year PDF book:', err);
    res.status(500).json({ message: err.message || 'Error generating official Year PDF book.' });
  }
};

router.get('/export-year-pdf', requireAuth, handleExportYearPdf);
router.post('/export-year-pdf', requireAuth, handleExportYearPdf);

// GET /api/syllabus/export-course-pdf/:courseCode - Download exact vector PDF for a single course (Requires Auth)
router.get('/export-course-pdf/:courseCode', requireAuth, async (req, res) => {
  try {
    const { courseCode } = req.params;
    const pdfBuffer = await extractCoursePdf(courseCode);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${courseCode.toUpperCase()}_Official_Syllabus.pdf"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Error extracting course PDF:', err);
    res.status(500).json({ message: err.message || 'Error generating course PDF. Please use the Print PDF option in Syllabus Studio.' });
  }
});

module.exports = router;
